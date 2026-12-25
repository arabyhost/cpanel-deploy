package main

import (
	"archive/tar"
	"compress/gzip"
	"errors"
	"fmt"
	"io"
	"io/fs"
	"os"
	"path"
	"path/filepath"
	"strings"
)

// always stays out of a deploy: the history of the code, and the file that holds passwords.
var always = []string{".git", ".env"}

type packed struct {
	Files int
	// Names are the paths of those files, from the source folder.
	Names []string
	Bytes int64
	// Links are the symbolic links that were left out.
	Links []string
}

// pack writes the source folder as a tar.gz. Paths are relative to the source, so its content lands in the target.
func pack(source string, exclude []string, into io.Writer) (packed, error) {
	var done packed
	info, err := os.Stat(source)
	if err != nil {
		return done, fmt.Errorf("the source folder %q cannot be read: %w", source, err)
	}
	if !info.IsDir() {
		return done, fmt.Errorf("the source %q is not a folder", source)
	}

	zipped := gzip.NewWriter(into)
	archive := tar.NewWriter(zipped)
	err = filepath.WalkDir(source, func(name string, entry fs.DirEntry, err error) error {
		if err != nil {
			return err
		}
		relative, err := filepath.Rel(source, name)
		if err != nil || relative == "." {
			return err
		}
		relative = filepath.ToSlash(relative)
		if skipped(relative, exclude) {
			if entry.IsDir() {
				return filepath.SkipDir
			}

			return nil
		}

		info, err := entry.Info()
		if err != nil {
			return err
		}
		switch {
		case entry.IsDir():
			return archive.WriteHeader(&tar.Header{Typeflag: tar.TypeDir, Name: relative + "/", Mode: 0o755, ModTime: info.ModTime()})
		case entry.Type()&fs.ModeSymlink != 0:
			done.Links = append(done.Links, relative)

			return nil
		case !entry.Type().IsRegular():
			return nil
		}

		mode := int64(0o644)
		if info.Mode()&0o100 != 0 {
			mode = 0o755
		}
		if err := archive.WriteHeader(&tar.Header{Typeflag: tar.TypeReg, Name: relative, Mode: mode, Size: info.Size(), ModTime: info.ModTime()}); err != nil {
			return err
		}
		file, err := os.Open(name)
		if err != nil {
			return err
		}
		defer file.Close()
		written, err := io.Copy(archive, file)
		done.Files++
		done.Names = append(done.Names, relative)
		done.Bytes += written

		return err
	})
	if err = errors.Join(err, archive.Close(), zipped.Close()); err != nil {
		return done, fmt.Errorf("the source could not be packed: %w", err)
	}
	if done.Files == 0 {
		return done, fmt.Errorf("the source folder %q has no files to deploy: did the build run before this step?", source)
	}

	return done, nil
}

// skipped tells whether a path stays out. A pattern without a slash matches a name at any depth, and one with a slash
// matches from the source folder, the way .gitignore reads them.
func skipped(relative string, exclude []string) bool {
	base := path.Base(relative)
	for _, name := range always {
		if base == name {
			return true
		}
	}
	for _, pattern := range exclude {
		subject := base
		pattern = strings.TrimSuffix(pattern, "/")
		if strings.Contains(pattern, "/") {
			subject, pattern = relative, strings.TrimPrefix(pattern, "/")
		}
		if matched, _ := path.Match(pattern, subject); matched {
			return true
		}
	}

	return false
}
