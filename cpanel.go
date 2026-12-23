package main

import (
	"bytes"
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"mime/multipart"
	"net"
	"net/http"
	"net/url"
	"strings"
	"time"
)

const port = "2083"

// cpanel talks to one hosting account with its API token.
type cpanel struct {
	base     string
	username string
	token    string
	http     *http.Client
}

func connect(s settings) (*cpanel, error) {
	host := strings.TrimSuffix(strings.TrimPrefix(s.Host, "https://"), "/")
	if strings.ContainsAny(host, "/@?# ") {
		return nil, fmt.Errorf("the host %q is not a server name such as server.example.com", s.Host)
	}
	if _, _, err := net.SplitHostPort(host); err != nil {
		host = net.JoinHostPort(strings.Trim(host, "[]"), port)
	}

	return &cpanel{
		base: "https://" + host, username: s.Username, token: s.Token,
		// a redirect would carry the token to another place, so it is an error
		http: &http.Client{CheckRedirect: func(*http.Request, []*http.Request) error { return http.ErrUseLastResponse }},
	}, nil
}

// upload sends one file into a folder of the account's home, through UAPI's Fileman::upload_files.
func (c *cpanel) upload(ctx context.Context, dir, name string, content io.Reader, size int64) error {
	var form bytes.Buffer
	fields := multipart.NewWriter(&form)
	_ = fields.WriteField("dir", dir)
	if _, err := fields.CreateFormFile("file-1", name); err != nil {
		return err
	}
	// cPanel wants the length first, so the form is cut where the file belongs instead of being built in memory
	head := append([]byte(nil), form.Bytes()...)
	form.Reset()
	if err := fields.Close(); err != nil {
		return err
	}
	tail := form.Bytes()

	request, err := http.NewRequestWithContext(ctx, http.MethodPost, c.base+"/execute/Fileman/upload_files", io.MultiReader(bytes.NewReader(head), content, bytes.NewReader(tail)))
	if err != nil {
		return err
	}
	request.ContentLength = int64(len(head)) + size + int64(len(tail))
	request.Header.Set("Content-Type", fields.FormDataContentType())

	var answer struct {
		Status int      `json:"status"`
		Errors []string `json:"errors"`
		Data   struct {
			Succeeded int `json:"succeeded"`
			Uploads   []struct {
				Reason string `json:"reason"`
			} `json:"uploads"`
		} `json:"data"`
	}
	if err := c.send(request, &answer); err != nil {
		return err
	}
	if answer.Status == 1 && answer.Data.Succeeded == 1 {
		return nil
	}
	if len(answer.Errors) > 0 {
		return errors.New(strings.Join(answer.Errors, "; "))
	}
	if len(answer.Data.Uploads) > 0 && answer.Data.Uploads[0].Reason != "" {
		return errors.New(answer.Data.Uploads[0].Reason)
	}

	return errors.New("cPanel did not take the file and gave no reason")
}

// file runs one of the File Manager's own operations. UAPI has none of them, so this is cPanel API 2.
// What the server's own tools printed comes back as text.
func (c *cpanel) file(ctx context.Context, function string, values url.Values) (string, error) {
	values.Set("cpanel_jsonapi_user", c.username)
	values.Set("cpanel_jsonapi_apiversion", "2")
	values.Set("cpanel_jsonapi_module", "Fileman")
	values.Set("cpanel_jsonapi_func", function)
	request, err := http.NewRequestWithContext(ctx, http.MethodPost, c.base+"/json-api/cpanel", strings.NewReader(values.Encode()))
	if err != nil {
		return "", err
	}
	request.Header.Set("Content-Type", "application/x-www-form-urlencoded")

	var answer struct {
		Result struct {
			Error string          `json:"error"`
			Data  json.RawMessage `json:"data"`
			Event struct {
				Result *int   `json:"result"`
				Reason string `json:"reason"`
			} `json:"event"`
		} `json:"cpanelresult"`
	}
	if err := c.send(request, &answer); err != nil {
		return "", err
	}
	if answer.Result.Error != "" {
		return "", errors.New(answer.Result.Error)
	}
	var rows []struct {
		Result *int   `json:"result"`
		Err    string `json:"err"`
		Reason string `json:"reason"`
		Output string `json:"output"`
	}
	_ = json.Unmarshal(answer.Result.Data, &rows)
	var output strings.Builder
	for _, row := range rows {
		if row.Result != nil && *row.Result == 0 {
			return "", errors.New(first(row.Err, row.Reason, "cPanel refused and gave no reason"))
		}
		output.WriteString(row.Output)
	}
	if answer.Result.Event.Result == nil || *answer.Result.Event.Result != 1 {
		return "", errors.New(first(answer.Result.Event.Reason, "cPanel refused and gave no reason"))
	}

	return output.String(), nil
}

func (c *cpanel) send(request *http.Request, into any) error {
	request.Header.Set("Authorization", "cpanel "+c.username+":"+c.token)
	request.Header.Set("Accept", "application/json")
	request.Header.Set("User-Agent", "cpanel-deploy")
	response, err := c.http.Do(request)
	if err != nil {
		return fmt.Errorf("no answer from the server: %w", err)
	}
	defer response.Body.Close()
	text, err := io.ReadAll(io.LimitReader(response.Body, 4<<20))
	if err != nil {
		return fmt.Errorf("the server's answer was cut: %w", err)
	}

	switch code := response.StatusCode; {
	case code == http.StatusUnauthorized || code == http.StatusForbidden:
		return errors.New("cPanel refused the username or the API token")
	case code >= 300 && code < 400:
		return errors.New("the server answers with a redirect: use the server's own name, not a site behind a proxy")
	case code != http.StatusOK:
		return fmt.Errorf("the server answered with HTTP %d", code)
	}
	if err := json.Unmarshal(text, into); err != nil {
		return errors.New("the answer is not cPanel's: check that the host is a cPanel server")
	}

	return nil
}

func first(values ...string) string {
	for _, value := range values {
		if value = strings.TrimSpace(value); value != "" {
			return value
		}
	}

	return ""
}

// soon is for the clean-up, which must run even when the deploy ran out of time.
func soon() (context.Context, context.CancelFunc) {
	return context.WithTimeout(context.Background(), 30*time.Second)
}
