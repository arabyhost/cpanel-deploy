package com.arabyhost.ant;

import com.arabyhost.ant.DeployTask.NotDone;
import java.io.ByteArrayOutputStream;
import java.io.File;
import java.io.FileInputStream;
import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.net.URLEncoder;
import java.nio.charset.StandardCharsets;
import java.util.List;
import java.util.Map;
import java.util.UUID;

/** One hosting account, reached with its API token. */
final class Account {

    private final String host;
    private final String username;
    private final String token;

    Account(String host, String username, String token) throws NotDone {
        String name = host.replaceFirst("(?i)^https://", "").replaceFirst("/$", "");
        if (!name.matches("[A-Za-z0-9.-]+(:[0-9]{1,5})?")) {
            throw new NotDone("The host \"" + host + "\" is not a server name such as server.example.com.");
        }
        this.host = name.contains(":") ? name : name + ":2083";
        this.username = username;
        this.token = token;
    }

    String name() {
        return host;
    }

    /** Sends one file into a folder of the account's home, through UAPI's Fileman::upload_files. */
    void upload(String folder, String name, File file) throws NotDone {
        String cut = "ant" + UUID.randomUUID().toString().replace("-", "");
        byte[] head = ("--" + cut + "\r\nContent-Disposition: form-data; name=\"dir\"\r\n\r\n" + folder
                + "\r\n--" + cut + "\r\nContent-Disposition: form-data; name=\"file-1\"; filename=\"" + name
                + "\"\r\nContent-Type: application/octet-stream\r\n\r\n").getBytes(StandardCharsets.UTF_8);
        byte[] tail = ("\r\n--" + cut + "--\r\n").getBytes(StandardCharsets.UTF_8);
        Map<?, ?> answer = ask("/execute/Fileman/upload_files", "multipart/form-data; boundary=" + cut,
                head.length + file.length() + tail.length, out -> {
                    out.write(head);
                    try (InputStream in = new FileInputStream(file)) {
                        byte[] part = new byte[65536];
                        for (int n = in.read(part); n >= 0; n = in.read(part)) {
                            out.write(part, 0, n);
                        }
                    }
                    out.write(tail);
                });
        Object data = answer.get("data");
        if (one(answer.get("status")) && data instanceof Map && one(((Map<?, ?>) data).get("succeeded"))) {
            return;
        }
        String why = "";
        if (answer.get("errors") instanceof List && !((List<?>) answer.get("errors")).isEmpty()) {
            why = String.valueOf(((List<?>) answer.get("errors")).get(0));
        } else if (data instanceof Map && ((Map<?, ?>) data).get("uploads") instanceof List) {
            for (Object upload : (List<?>) ((Map<?, ?>) data).get("uploads")) {
                why = upload instanceof Map ? text(((Map<?, ?>) upload).get("reason")) : why;
            }
        }
        throw new NotDone(why.isEmpty() ? "cPanel did not take the file and gave no reason" : why);
    }

    /**
     * Runs one of the File Manager's own operations. UAPI has none of them, so this is cPanel API 2.
     * What the server's own tools printed comes back as text.
     */
    String file(String function, String... values) throws NotDone {
        StringBuilder form = new StringBuilder();
        add(form, "cpanel_jsonapi_user", username);
        add(form, "cpanel_jsonapi_apiversion", "2");
        add(form, "cpanel_jsonapi_module", "Fileman");
        add(form, "cpanel_jsonapi_func", function);
        for (int i = 0; i < values.length; i += 2) {
            add(form, values[i], values[i + 1]);
        }
        byte[] body = form.toString().getBytes(StandardCharsets.UTF_8);
        Object result = ask("/json-api/cpanel", "application/x-www-form-urlencoded", body.length, out -> out.write(body)).get("cpanelresult");
        if (!(result instanceof Map)) {
            throw new NotDone("the answer is not cPanel's: check that the host is a cPanel server");
        }
        Map<?, ?> answer = (Map<?, ?>) result;
        if (!text(answer.get("error")).isEmpty()) {
            throw new NotDone(text(answer.get("error")));
        }
        StringBuilder told = new StringBuilder();
        if (answer.get("data") instanceof List) {
            for (Object entry : (List<?>) answer.get("data")) {
                if (!(entry instanceof Map)) {
                    continue;
                }
                Map<?, ?> row = (Map<?, ?>) entry;
                if (row.get("result") != null && !one(row.get("result"))) {
                    String why = text(row.get("err")).isEmpty() ? text(row.get("reason")) : text(row.get("err"));
                    throw new NotDone(why.isEmpty() ? "cPanel refused and gave no reason" : why);
                }
                told.append(text(row.get("output")));
            }
        }
        Object event = answer.get("event");
        if (!(event instanceof Map) || !one(((Map<?, ?>) event).get("result"))) {
            String why = event instanceof Map ? text(((Map<?, ?>) event).get("reason")) : "";
            throw new NotDone(why.isEmpty() ? "cPanel refused and gave no reason" : why);
        }
        return told.toString();
    }

    private interface Body {
        void write(OutputStream out) throws IOException;
    }

    private Map<?, ?> ask(String path, String type, long length, Body body) throws NotDone {
        HttpURLConnection http = null;
        int status;
        String answer;
        try {
            http = (HttpURLConnection) new URL("https://" + host + path).openConnection();
            http.setConnectTimeout(20000);
            http.setReadTimeout(600000); // a large archive takes the server a while to unpack
            http.setInstanceFollowRedirects(false); // a redirect would carry the token to another place
            http.setRequestMethod("POST");
            http.setDoOutput(true);
            http.setFixedLengthStreamingMode(length);
            http.setRequestProperty("Authorization", "cpanel " + username + ":" + token);
            http.setRequestProperty("Content-Type", type);
            http.setRequestProperty("Accept", "application/json");
            http.setRequestProperty("User-Agent", "ant-cpanel");
            try (OutputStream out = http.getOutputStream()) {
                body.write(out);
            }
            status = http.getResponseCode();
            answer = status == 200 ? read(http.getInputStream()) : "";
        } catch (IOException e) {
            throw new NotDone("there is no answer from the server " + host + " (" + e.getClass().getSimpleName()
                    + (e.getMessage() == null ? "" : ": " + e.getMessage().replace(token, "...")) + ")");
        } finally {
            if (http != null) {
                http.disconnect();
            }
        }
        if (status == 401 || status == 403) {
            throw new NotDone("cPanel refused the username or the API token");
        }
        if (status >= 300 && status < 400) {
            throw new NotDone("the server answers with a redirect: use the server's own name, not a site behind a proxy");
        }
        if (status != 200) {
            throw new NotDone("the server answered with HTTP " + status);
        }
        Object value = Json.read(answer);
        if (!(value instanceof Map)) {
            throw new NotDone("the answer is not cPanel's: check that the host is a cPanel server");
        }
        return (Map<?, ?>) value;
    }

    private static String read(InputStream in) throws IOException {
        ByteArrayOutputStream all = new ByteArrayOutputStream();
        byte[] part = new byte[8192];
        for (int n = in.read(part); n >= 0 && all.size() < 16 << 20; n = in.read(part)) {
            all.write(part, 0, n);
        }
        return new String(all.toByteArray(), StandardCharsets.UTF_8);
    }

    private static void add(StringBuilder form, String name, String value) {
        try {
            form.append(form.length() == 0 ? "" : "&").append(name).append('=').append(URLEncoder.encode(value, "UTF-8"));
        } catch (java.io.UnsupportedEncodingException e) {
            throw new IllegalStateException(e);
        }
    }

    /** cPanel writes its yes as 1, as "1" or as true. */
    private static boolean one(Object value) {
        return value != null && (value.equals(Boolean.TRUE) || value.toString().equals("1") || value.toString().equals("1.0"));
    }

    private static String text(Object value) {
        return value == null ? "" : value.toString().trim();
    }
}
