// Package standin is a small stand-in for the part of cPanel's API that cpanel-deploy uses. It keeps the account's home
// in a folder on the disk and answers the way a real server does, refusals included. Only the tests use it.
package standin

import (
	"archive/tar"
	"compress/gzip"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"net/http"
	"net/url"
	"os"
	"path"
	"path/filepath"
	"strings"
)

// Username and Token are what the stand-in lets in.
const (
	Username = "demo"
	Token    = "TESTTOKEN"
)

// Server is one account.
type Server struct {
	Home string
	// Output is what tar prints while it unpacks, for a server where something goes wrong.
	Output string
	// Calls lists the operations, in order.
	Calls []string
}

func (s *Server) ServeHTTP(w http.ResponseWriter, r *http.Request) {
	if r.Header.Get("Authorization") != "cpanel "+Username+":"+Token {
		w.WriteHeader(http.StatusUnauthorized)

		return
	}
	switch r.URL.Path {
	case "/execute/Fileman/upload_files":
		s.upload(w, r)
	case "/execute/Fileman/list_files", "/execute/Fileman/get_file_content", "/execute/Fileman/save_file_content":
		s.files(w, r, path.Base(r.URL.Path))
	case "/json-api/cpanel":
		s.operation(w, r)
	default:
		w.WriteHeader(http.StatusNotFound)
	}
}

func (s *Server) upload(w http.ResponseWriter, r *http.Request) {
	s.Calls = append(s.Calls, "upload")
	if r.ContentLength <= 0 {
		w.WriteHeader(http.StatusLengthRequired)

		return
	}
	file, header, err := r.FormFile("file-1")
	if err == nil {
		defer file.Close()
		err = write(filepath.Join(s.Home, r.FormValue("dir"), header.Filename), file)
	}
	if err != nil {
		answer(w, map[string]any{"status": 0, "errors": []string{err.Error()}, "data": nil})

		return
	}
	answer(w, map[string]any{"status": 1, "errors": nil, "data": map[string]any{"succeeded": 1, "failed": 0, "uploads": []any{}}})
}

// files are the functions that look at a folder, and read and write a text file.
func (s *Server) files(w http.ResponseWriter, r *http.Request, function string) {
	s.Calls = append(s.Calls, function)
	folder := filepath.Join(s.Home, r.FormValue("dir"))
	name := filepath.Join(folder, r.FormValue("file"))
	var data any
	var err error
	switch function {
	case "list_files":
		var entries []os.DirEntry
		entries, err = os.ReadDir(folder)
		if err != nil {
			err = fmt.Errorf("The directory “%s” does not exist.", folder)
		}
		rows := []any{}
		for _, entry := range entries {
			kind := "file"
			if entry.IsDir() {
				kind = "dir"
			}
			rows = append(rows, map[string]any{"file": entry.Name(), "type": kind, "path": folder})
		}
		data = rows
	case "get_file_content":
		var text []byte
		text, err = os.ReadFile(name)
		data = map[string]any{"filename": r.FormValue("file"), "content": string(text)}
	case "save_file_content":
		err = write(name, strings.NewReader(r.FormValue("content")))
		data = map[string]any{"path": name}
	}
	if err != nil {
		answer(w, map[string]any{"status": 0, "errors": []string{err.Error()}, "data": nil})

		return
	}
	answer(w, map[string]any{"status": 1, "errors": nil, "data": data})
}

func (s *Server) operation(w http.ResponseWriter, r *http.Request) {
	name := r.FormValue("cpanel_jsonapi_func")
	if name == "fileop" {
		name = r.FormValue("op")
	}
	s.Calls = append(s.Calls, name)

	row, message := map[string]any{"result": 1}, ""
	switch name {
	case "mkdir":
		if err := os.Mkdir(filepath.Join(s.Home, r.FormValue("path"), r.FormValue("name")), 0o755); errors.Is(err, os.ErrExist) {
			message = "File exists"
		} else if err != nil {
			message = err.Error()
		}
	case "extract":
		// a target without a leading slash counts from the archive's own folder, as it does on a real server
		source, target := r.FormValue("sourcefiles"), r.FormValue("destfiles")
		if !strings.HasPrefix(target, "/") {
			target = path.Join(path.Dir(source), target)
		}
		row["output"] = s.Output
		if err := unpack(filepath.Join(s.Home, source), filepath.Join(s.Home, target)); err != nil {
			row["output"] = fmt.Sprintf("tar: %v\ntar: Exiting with failure status due to previous errors\n", err)
		}
	case "trash":
		// the names are cut at the commas first and decoded after it, and the first one that fails ends the work
		for _, name := range strings.Split(r.FormValue("sourcefiles"), ",") {
			name, _ = url.QueryUnescape(name)
			_ = os.Mkdir(filepath.Join(s.Home, ".trash"), 0o700)
			if err := os.Rename(filepath.Join(s.Home, name), filepath.Join(s.Home, ".trash", fmt.Sprintf("%d-%s", len(s.Calls), path.Base(name)))); err != nil {
				message = fmt.Sprintf("Failed to move '%s' to trash (System Error: No such file or directory)\n", path.Base(name))

				break
			}
		}
	case "unlink":
		if err := os.Remove(filepath.Join(s.Home, r.FormValue("sourcefiles"))); err != nil {
			row = map[string]any{"result": 0, "err": err.Error()}
		}
	}
	result := map[string]any{"data": []any{row}, "event": map[string]any{"result": 1}}
	if message != "" {
		result["error"] = message
	}
	answer(w, map[string]any{"cpanelresult": result})
}

func answer(w http.ResponseWriter, value any) {
	w.Header().Set("Content-Type", "application/json")
	_ = json.NewEncoder(w).Encode(value)
}

func write(name string, content io.Reader) error {
	file, err := os.Create(name)
	if err != nil {
		return err
	}
	_, err = io.Copy(file, content)

	return errors.Join(err, file.Close())
}

func unpack(source, target string) error {
	file, err := os.Open(source)
	if err != nil {
		return err
	}
	defer file.Close()
	zipped, err := gzip.NewReader(file)
	if err != nil {
		return err
	}
	for archive := tar.NewReader(zipped); ; {
		header, err := archive.Next()
		if errors.Is(err, io.EOF) {
			return nil
		}
		if err != nil {
			return err
		}
		name := filepath.Join(target, filepath.FromSlash(path.Clean("/"+header.Name)))
		if header.Typeflag == tar.TypeDir {
			err = os.MkdirAll(name, 0o755)
		} else {
			err = write(name, archive)
		}
		if err != nil {
			return err
		}
	}
}
