package main

import (
	"context"
	"crypto/sha256"
	"encoding/hex"
	"errors"
	"fmt"
	"io"
	"net/url"
	"path"
	"sort"
	"strings"
)

// batch is how many files one request moves to the trash.
const batch = 50

// clean moves to cPanel's trash the files that an earlier deploy put in the target and this build no longer has, and
// the folders that became empty by it. It goes by the list the earlier deploy kept, so a file that came from anywhere
// else is never touched.
func clean(ctx context.Context, server *cpanel, s settings, now []string, log io.Writer) error {
	name := listing(s.Target)
	before, err := remembered(ctx, server, name)
	if err != nil {
		return fmt.Errorf("the list of the last deploy could not be read: %w", err)
	}
	stays := map[string]bool{}
	for _, file := range now {
		stays[file] = true
	}
	var gone []string
	for _, file := range before {
		if !stays[file] && !held(file, s.Exclude) {
			gone = append(gone, file)
		}
	}

	moved, err := trash(ctx, server, s.Target, gone, log)
	if err != nil {
		// what is still there stays on the list, so the next deploy tries again
		now = append(append([]string(nil), now...), gone...)
	}
	if saved := server.save(ctx, parking, name, encode(now)); saved != nil {
		err = errors.Join(err, fmt.Errorf("the list of this deploy could not be kept: %w", saved))
	}
	if err != nil {
		return fmt.Errorf("the site is deployed, but its old files are not all gone: %w", err)
	}
	if len(before) == 0 {
		fmt.Fprintln(log, "clean: the first deploy with it, so nothing to remove yet")
	} else {
		fmt.Fprintf(log, "clean: %d old files moved to cPanel's trash\n", moved)
	}

	return nil
}

// trash works from the deepest folder up. A folder that holds nothing else once its old files are gone counts as an old
// file of its parent, because an empty folder on a website is an open door or an error page. The target itself stays.
func trash(ctx context.Context, server *cpanel, target string, gone []string, log io.Writer) (int, error) {
	folders := map[string][]string{}
	for _, file := range gone {
		folders[path.Dir(file)] = append(folders[path.Dir(file)], path.Base(file))
	}
	moved := 0
	for len(folders) > 0 {
		folder := deepest(folders)
		old := map[string]bool{}
		for _, name := range folders[folder] {
			old[name] = true
		}
		delete(folders, folder)

		entries, err := server.list(ctx, path.Join(target, folder))
		var no refusal
		if errors.As(err, &no) {
			// somebody removed the folder by hand, or closed it
			fmt.Fprintf(log, "clean: %s left as it is: %v\n", path.Join(target, folder), err)

			continue
		}
		if err != nil {
			return moved, err
		}
		var sources []string
		others := 0
		for _, entry := range entries {
			if !old[entry.File] {
				others++

				continue
			}
			sources = append(sources, "/"+path.Join(target, folder, entry.File))
			if entry.Type != "dir" {
				moved++
			}
		}
		for len(sources) > 0 {
			part := sources[:min(batch, len(sources))]
			sources = sources[len(part):]
			if err := server.trash(ctx, part); err != nil {
				return moved, err
			}
		}
		if others == 0 && folder != "." {
			parent := path.Dir(folder)
			folders[parent] = append(folders[parent], path.Base(folder))
		}
	}

	return moved, nil
}

func deepest(folders map[string][]string) string {
	names := make([]string, 0, len(folders))
	for name := range folders {
		names = append(names, name)
	}
	depth := func(name string) int {
		if name == "." {
			return -1
		}

		return strings.Count(name, "/")
	}
	sort.Slice(names, func(i, j int) bool {
		if a, b := depth(names[i]), depth(names[j]); a != b {
			return a > b
		}

		return names[i] < names[j]
	})

	return names[0]
}

// held tells whether a path must be left alone: it is excluded now, itself or a folder above it, or it is not a plain
// path inside the target.
func held(file string, exclude []string) bool {
	if file == "" || file != path.Clean(file) || path.IsAbs(file) || file == ".." || strings.HasPrefix(file, "../") {
		return true
	}
	for part := file; part != "."; part = path.Dir(part) {
		if skipped(part, exclude) {
			return true
		}
	}

	return false
}

// listing names the list of one target: an account can receive several sites.
func listing(target string) string {
	sum := sha256.Sum256([]byte(target))

	return "files-" + hex.EncodeToString(sum[:8]) + ".txt"
}

func remembered(ctx context.Context, server *cpanel, name string) ([]string, error) {
	entries, err := server.list(ctx, parking)
	if err != nil {
		return nil, err
	}
	for _, entry := range entries {
		if entry.File == name {
			text, err := server.read(ctx, parking, name)

			return decode(text), err
		}
	}

	return nil, nil
}

// encode writes one path a line, in plain ASCII, so that no charset on the way changes a name.
func encode(files []string) string {
	files = append([]string(nil), files...)
	sort.Strings(files)
	var text strings.Builder
	last := ""
	for _, file := range files {
		if file != last {
			text.WriteString(url.PathEscape(file) + "\n")
		}
		last = file
	}

	return text.String()
}

func decode(text string) []string {
	var files []string
	for _, line := range strings.Split(text, "\n") {
		if file, err := url.PathUnescape(strings.TrimSpace(line)); err == nil && file != "" {
			files = append(files, file)
		}
	}

	return files
}
