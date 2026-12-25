// Command cpanel-deploy puts a built site on a cPanel hosting account from a CI pipeline. It needs an API token of the
// account and nothing else: no SSH, no FTP and no agent on the server.
//
// It runs as a GitHub action, as a Woodpecker or Drone plugin, and as a plain command.
package main

import (
	"context"
	"errors"
	"fmt"
	"os"
	"os/signal"
	"path"
	"strings"
	"time"
)

const limit = 20 * time.Minute

type settings struct {
	Host     string
	Username string
	Token    string
	Source   string
	Target   string
	Exclude  []string
	Clean    bool
}

func main() {
	ctx, stop := signal.NotifyContext(context.Background(), os.Interrupt)
	defer stop()
	ctx, cancel := context.WithTimeout(ctx, limit)
	defer cancel()

	s, err := read(os.Getenv)
	if err == nil {
		err = deploy(ctx, s, os.Stdout)
	}
	if err != nil {
		fmt.Fprintln(os.Stderr, "cpanel-deploy:", err)
		os.Exit(1)
	}
}

// read takes each setting from the name the CI system gives it: PLUGIN_HOST in Woodpecker and Drone, INPUT_HOST in a
// GitHub action, CPANEL_HOST anywhere else.
func read(env func(string) string) (settings, error) {
	get := func(name string) string {
		for _, prefix := range []string{"PLUGIN_", "INPUT_", "CPANEL_"} {
			if value := strings.TrimSpace(env(prefix + name)); value != "" {
				return value
			}
		}

		return ""
	}

	s := settings{Host: get("HOST"), Username: get("USERNAME"), Token: get("TOKEN"), Source: get("SOURCE"), Exclude: list(get("EXCLUDE"))}
	for name, value := range map[string]string{"host": s.Host, "username": s.Username, "token": s.Token} {
		if value == "" {
			return s, fmt.Errorf("the setting %q is missing", name)
		}
	}
	if s.Source == "" {
		s.Source = "."
	}

	switch strings.ToLower(get("CLEAN")) {
	case "", "false", "no", "0":
	case "true", "yes", "1":
		s.Clean = true
	default:
		return s, fmt.Errorf("the setting \"clean\" is true or false, not %q", get("CLEAN"))
	}

	var err error
	s.Target, err = folder(get("TARGET"))

	return s, err
}

// folder keeps the target inside the account's home: "public_html" when nothing is given, and never the home itself,
// where mail and settings live.
func folder(target string) (string, error) {
	if target == "" {
		return "public_html", nil
	}
	target = strings.TrimPrefix(strings.TrimPrefix(target, "~"), "/")
	for _, part := range strings.Split(target, "/") {
		if part == ".." {
			return "", errors.New(`the target may not contain ".."`)
		}
	}
	target = path.Clean(target)
	if target == "." {
		return "", errors.New("the target is the account's home folder: name a folder in it, such as public_html")
	}
	if strings.HasPrefix(target, "home/") {
		return "", errors.New("the target starts inside the account's home folder: write public_html, not /home/user/public_html")
	}
	if strings.ContainsAny(target, "\\,\n\r\x00") {
		return "", errors.New("the target holds a character that cPanel does not take in a folder name")
	}

	return target, nil
}

// list reads "a, b" or one value a line.
func list(value string) []string {
	var items []string
	for _, item := range strings.FieldsFunc(value, func(r rune) bool { return r == ',' || r == '\n' }) {
		if item = strings.TrimSpace(item); item != "" {
			items = append(items, item)
		}
	}

	return items
}
