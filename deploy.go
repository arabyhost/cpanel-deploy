package main

import (
	"context"
	"crypto/rand"
	"encoding/hex"
	"errors"
	"fmt"
	"io"
	"net/url"
	"os"
	"path"
	"regexp"
	"strings"
)

// parking is where the archive waits: a folder of ours in the account's home, outside the website.
const parking = ".cpanel-deploy"

// broken finds what tar prints when a file did not reach its place, although cPanel calls the job done.
var broken = regexp.MustCompile(`(?i)[^\n]*(cannot |not in gzip format|unexpected end|quota exceeded|no space left|permission denied)[^\n]*`)

// deploy packs the source, uploads it once, unpacks it over the target and removes the archive. Files that the target
// has and the source lacks stay where they are, unless the settings ask to clean.
func deploy(ctx context.Context, s settings, log io.Writer) error {
	server, err := connect(s)
	if err != nil {
		return err
	}
	archive, err := os.CreateTemp("", "cpanel-deploy-*.tar.gz")
	if err != nil {
		return err
	}
	defer os.Remove(archive.Name())
	defer archive.Close()

	done, err := pack(s.Source, s.Exclude, archive)
	if err != nil {
		return err
	}
	for _, link := range done.Links {
		fmt.Fprintf(log, "left out, a symbolic link: %s\n", link)
	}
	size, err := archive.Seek(0, io.SeekEnd)
	if err != nil {
		return err
	}
	if _, err := archive.Seek(0, io.SeekStart); err != nil {
		return err
	}
	fmt.Fprintf(log, "packed %d files, %s, %s to upload\n", done.Files, human(done.Bytes), human(size))

	name, err := unique()
	if err != nil {
		return err
	}
	if err := folders(ctx, server, parking, "0700"); err != nil {
		return fmt.Errorf("the folder %s could not be made: %w", parking, err)
	}
	if err := server.upload(ctx, parking, name, archive, size); err != nil {
		return fmt.Errorf("the upload failed: %w", err)
	}
	defer func() {
		ctx, cancel := soon()
		defer cancel()
		if _, err := server.file(ctx, "fileop", url.Values{"op": {"unlink"}, "sourcefiles": {path.Join(parking, name)}, "doubledecode": {"0"}}); err != nil {
			fmt.Fprintf(log, "the archive %s could not be removed, remove it by hand: %v\n", path.Join(parking, name), err)
		}
	}()

	if err := folders(ctx, server, s.Target, "0755"); err != nil {
		return fmt.Errorf("the folder %s could not be made: %w", s.Target, err)
	}
	output, err := server.file(ctx, "fileop", url.Values{
		"op": {"extract"}, "sourcefiles": {path.Join(parking, name)}, "destfiles": {"/" + s.Target}, "doubledecode": {"0"},
	})
	if err == nil {
		if line := broken.FindString(output); line != "" {
			err = errors.New(strings.TrimSpace(line))
		}
	}
	if err != nil {
		return fmt.Errorf("the files could not be unpacked in %s: %w", s.Target, err)
	}
	fmt.Fprintf(log, "deployed to %s on %s\n", s.Target, strings.TrimPrefix(server.base, "https://"))
	if s.Clean {
		return clean(ctx, server, s, done.Names, log)
	}

	return nil
}

// folders makes a folder and its parents. One that is there already is fine.
func folders(ctx context.Context, server *cpanel, target, mode string) error {
	parent := ""
	for _, name := range strings.Split(target, "/") {
		_, err := server.file(ctx, "mkdir", url.Values{"path": {parent}, "name": {name}, "permissions": {mode}})
		if err != nil && !strings.Contains(strings.ToLower(err.Error()), "exist") {
			return err
		}
		parent = path.Join(parent, name)
	}

	return nil
}

func unique() (string, error) {
	random := make([]byte, 12)
	if _, err := rand.Read(random); err != nil {
		return "", err
	}

	return "cpanel-deploy-" + hex.EncodeToString(random) + ".tar.gz", nil
}

func human(bytes int64) string {
	if bytes < 1024*1024 {
		return fmt.Sprintf("%.1f KB", float64(bytes)/1024)
	}

	return fmt.Sprintf("%.1f MB", float64(bytes)/1024/1024)
}
