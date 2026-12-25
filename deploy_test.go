package main

import (
	"bytes"
	"context"
	"net/http"
	"net/http/httptest"
	"os"
	"path/filepath"
	"reflect"
	"strings"
	"testing"

	"github.com/arabyhost/cpanel-deploy/internal/standin"
)

func write(t *testing.T, root string, files map[string]string) string {
	t.Helper()
	for name, content := range files {
		name = filepath.Join(root, name)
		if err := os.MkdirAll(filepath.Dir(name), 0o755); err != nil {
			t.Fatal(err)
		}
		if err := os.WriteFile(name, []byte(content), 0o644); err != nil {
			t.Fatal(err)
		}
	}

	return root
}

func has(t *testing.T, root, name, content string) {
	t.Helper()
	if text, err := os.ReadFile(filepath.Join(root, name)); err != nil || string(text) != content {
		t.Errorf("%s holds %q (%v), not %q", name, text, err, content)
	}
}

func start(t *testing.T, handler http.Handler) string {
	t.Helper()
	server := httptest.NewTLSServer(handler)
	t.Cleanup(server.Close)
	// the tool has no way to skip certificate checks, so the test's certificate goes in Go's default list
	before := http.DefaultTransport
	http.DefaultTransport = server.Client().Transport
	t.Cleanup(func() { http.DefaultTransport = before })

	return server.URL
}

func TestDeploysAndLeavesTheRestAlone(t *testing.T) {
	account := &standin.Server{Home: write(t, t.TempDir(), map[string]string{
		"public_html/index.html": "old", "public_html/uploads/photo.jpg": "photo",
	})}
	source := write(t, t.TempDir(), map[string]string{
		"index.html": "new", "assets/app.js": "app", "assets/app.js.map": "map", "أهلا/a b,c.txt": "hello",
		".well-known/x": "x", ".env": "SECRET=1", "api/.env": "SECRET=2", ".git/HEAD": "ref",
	})
	if err := os.Symlink("/etc/passwd", filepath.Join(source, "link")); err != nil {
		t.Fatal(err)
	}

	var log bytes.Buffer
	s := settings{Host: start(t, account), Username: standin.Username, Token: standin.Token, Source: source, Target: "public_html", Exclude: []string{"*.map"}}
	if err := deploy(context.Background(), s, &log); err != nil {
		t.Fatal(err)
	}

	site := filepath.Join(account.Home, "public_html")
	has(t, site, "index.html", "new")
	has(t, site, "assets/app.js", "app")
	has(t, site, "أهلا/a b,c.txt", "hello")
	has(t, site, ".well-known/x", "x")
	has(t, site, "uploads/photo.jpg", "photo")
	for _, name := range []string{".env", "api/.env", ".git", "assets/app.js.map", "link"} {
		if _, err := os.Lstat(filepath.Join(site, name)); err == nil {
			t.Errorf("%s was deployed", name)
		}
	}
	if left, _ := os.ReadDir(filepath.Join(account.Home, parking)); len(left) != 0 {
		t.Errorf("the archive is still on the server: %v", left)
	}
	if !strings.Contains(log.String(), "left out, a symbolic link: link") || strings.Contains(log.String(), standin.Token) {
		t.Errorf("the log is wrong:\n%s", log.String())
	}
}

func TestMakesADeepTarget(t *testing.T) {
	account := &standin.Server{Home: t.TempDir()}
	s := settings{Host: start(t, account), Username: standin.Username, Token: standin.Token, Source: write(t, t.TempDir(), map[string]string{"a": "1"}), Target: "sites/shop/web"}
	if err := deploy(context.Background(), s, &bytes.Buffer{}); err != nil {
		t.Fatal(err)
	}
	has(t, account.Home, "sites/shop/web/a", "1")
}

func TestSaysWhatWentWrong(t *testing.T) {
	good := func(host string) settings {
		return settings{Host: host, Username: standin.Username, Token: standin.Token, Source: write(t, t.TempDir(), map[string]string{"a": "1"}), Target: "public_html"}
	}
	reply := func(status int, body string) http.Handler {
		return http.HandlerFunc(func(w http.ResponseWriter, _ *http.Request) {
			w.Header().Set("Location", "https://example.com/")
			w.WriteHeader(status)
			_, _ = w.Write([]byte(body))
		})
	}

	for name, c := range map[string]struct {
		server http.Handler
		change func(*settings)
		want   string
	}{
		"a wrong token":   {&standin.Server{Home: t.TempDir()}, func(s *settings) { s.Token = "OTHER" }, "refused the username or the API token"},
		"a proxy":         {reply(http.StatusFound, ""), nil, "use the server's own name"},
		"another service": {reply(http.StatusOK, "<html>"), nil, "is not cPanel's"},
		"a broken server": {reply(http.StatusBadGateway, ""), nil, "HTTP 502"},
		"no build":        {&standin.Server{Home: t.TempDir()}, func(s *settings) { s.Source = t.TempDir() }, "did the build run before this step?"},
		"no source":       {&standin.Server{Home: t.TempDir()}, func(s *settings) { s.Source = "/no/such" }, "cannot be read"},
		"no permission":   {&standin.Server{Home: t.TempDir(), Output: "a\ntar: ./f: Cannot open: Permission denied\n"}, nil, "tar: ./f: Cannot open: Permission denied"},
		"a full account":  {&standin.Server{Home: t.TempDir(), Output: "tar: f: Wrote only 512 of 10240 bytes: Disk quota exceeded"}, nil, "Disk quota exceeded"},
	} {
		t.Run(name, func(t *testing.T) {
			s := good(start(t, c.server))
			if c.change != nil {
				c.change(&s)
			}
			err := deploy(context.Background(), s, &bytes.Buffer{})
			if err == nil || !strings.Contains(err.Error(), c.want) || strings.Contains(err.Error(), standin.Token) {
				t.Errorf("got %v, want %q", err, c.want)
			}
			if account, ok := c.server.(*standin.Server); ok {
				if left, _ := os.ReadDir(filepath.Join(account.Home, parking)); len(left) != 0 {
					t.Errorf("the archive is still on the server: %v", left)
				}
			}
		})
	}
}

func TestReadsEachSystemsSettings(t *testing.T) {
	want := settings{Host: "h", Username: "u", Token: "t", Source: "dist", Target: "public_html/app", Exclude: []string{"*.map", "docs/"}}
	for _, prefix := range []string{"PLUGIN_", "INPUT_", "CPANEL_"} {
		values := map[string]string{"HOST": "h", "USERNAME": "u", "TOKEN": " t\n", "SOURCE": "dist", "TARGET": "/public_html/app/", "EXCLUDE": "*.map,\n docs/"}
		got, err := read(func(name string) string { return values[strings.TrimPrefix(name, prefix)] })
		if err != nil || !reflect.DeepEqual(got, want) {
			t.Errorf("%s: %+v, %v", prefix, got, err)
		}
	}
	if _, err := read(func(string) string { return "" }); err == nil {
		t.Error("nothing was set and nothing was said")
	}
}

func TestTheTargetStaysInTheAccount(t *testing.T) {
	for target, want := range map[string]string{"": "public_html", "~/shop": "shop", "a//b/": "a/b"} {
		if got, err := folder(target); err != nil || got != want {
			t.Errorf("%q became %q, %v", target, got, err)
		}
	}
	for _, target := range []string{"/", ".", "~", "../other", "public_html/../..", "/home/demo/public_html", "a,b"} {
		if got, err := folder(target); err == nil {
			t.Errorf("%q was taken as %q", target, got)
		}
	}
}

func TestTheHostIsAServerName(t *testing.T) {
	for host, want := range map[string]string{
		"server.example.com": "https://server.example.com:2083", "https://server.example.com:2083/": "https://server.example.com:2083", "server.example.com:8443": "https://server.example.com:8443",
	} {
		if got, err := connect(settings{Host: host}); err != nil || got.base != want {
			t.Errorf("%q: %+v, %v", host, got, err)
		}
	}
	for _, host := range []string{"http://server.example.com", "server.example.com/cpsess1", "user@server.example.com"} {
		if _, err := connect(settings{Host: host}); err == nil {
			t.Errorf("%q was taken", host)
		}
	}
}

func TestExcludes(t *testing.T) {
	for _, c := range []struct {
		path, pattern string
		want          bool
	}{
		{"a/b/x.map", "*.map", true}, {"a/x.js", "*.map", false}, {"node_modules", "node_modules/", true}, {"docs/a", "docs/a", true},
		{"x/docs/a", "docs/a", false}, {"docs", "/docs", true}, {".env", "", true}, {".env.example", "", false},
	} {
		if got := skipped(c.path, []string{c.pattern}); got != c.want {
			t.Errorf("%q with %q: %v", c.path, c.pattern, got)
		}
	}
}

func TestCleansOnlyWhatItBrought(t *testing.T) {
	account := &standin.Server{Home: write(t, t.TempDir(), map[string]string{
		"public_html/index.html": "old", "public_html/uploads/photo.jpg": "photo", "public_html/news/by-hand.html": "mine",
	})}
	host := start(t, account)
	site := filepath.Join(account.Home, "public_html")
	run := func(files map[string]string, exclude ...string) string {
		t.Helper()
		var log bytes.Buffer
		s := settings{Host: host, Username: standin.Username, Token: standin.Token, Source: write(t, t.TempDir(), files), Target: "public_html", Exclude: exclude, Clean: true}
		if err := deploy(context.Background(), s, &log); err != nil {
			t.Fatal(err)
		}

		return log.String()
	}
	gone := func(name string) {
		t.Helper()
		if _, err := os.Lstat(filepath.Join(site, name)); err == nil {
			t.Errorf("%s is still there", name)
		}
	}

	if log := run(map[string]string{
		"index.html": "1", "news/one/index.html": "1", "news/two/index.html": "2", "a b/x,y+100%.html": "odd", "مقالات/خبر/index.html": "ar",
		"docs/guide.pdf": "pdf", "deep/er/and/deeper.html": "d",
	}); !strings.Contains(log, "nothing to remove yet") {
		t.Errorf("the first log is wrong:\n%s", log)
	}
	if err := os.Remove(filepath.Join(site, "deep/er/and/deeper.html")); err != nil {
		t.Fatal(err)
	}
	log := run(map[string]string{"index.html": "2", "news/two/index.html": "2"}, "docs/")
	if !strings.Contains(log, "clean: 3 old files moved") {
		t.Errorf("the second log is wrong:\n%s", log)
	}

	has(t, site, "index.html", "2")
	has(t, site, "news/two/index.html", "2")
	has(t, site, "news/by-hand.html", "mine")
	has(t, site, "uploads/photo.jpg", "photo")
	has(t, site, "docs/guide.pdf", "pdf")
	for _, name := range []string{"news/one", "a b", "مقالات", "deep"} {
		gone(name)
	}
	if left, _ := os.ReadDir(filepath.Join(account.Home, parking)); len(left) != 1 || left[0].Name() != listing("public_html") {
		t.Errorf("the folder of the tool holds %v", left)
	}

	// without the setting nothing goes
	s := settings{Host: host, Username: standin.Username, Token: standin.Token, Source: write(t, t.TempDir(), map[string]string{"index.html": "3"}), Target: "public_html"}
	if err := deploy(context.Background(), s, &bytes.Buffer{}); err != nil {
		t.Fatal(err)
	}
	has(t, site, "news/two/index.html", "2")
	// and what stayed is still known the next time
	run(map[string]string{"index.html": "4"})
	gone("news/two")
	has(t, site, "news/by-hand.html", "mine")
}

func TestCleanNeverLeavesTheTarget(t *testing.T) {
	account := &standin.Server{Home: write(t, t.TempDir(), map[string]string{
		"mail/inbox": "mail", "public_html/.env": "SECRET=1",
		parking + "/" + listing("public_html"): "../mail/inbox\n/mail/inbox\n..%2Fmail%2Finbox\n.env\n./index.html\n\n%zz\n",
	})}
	s := settings{Host: start(t, account), Username: standin.Username, Token: standin.Token, Source: write(t, t.TempDir(), map[string]string{"index.html": "1"}), Target: "public_html", Clean: true}
	if err := deploy(context.Background(), s, &bytes.Buffer{}); err != nil {
		t.Fatal(err)
	}
	has(t, account.Home, "mail/inbox", "mail")
	has(t, account.Home, "public_html/.env", "SECRET=1")
	has(t, account.Home, "public_html/index.html", "1")
}
