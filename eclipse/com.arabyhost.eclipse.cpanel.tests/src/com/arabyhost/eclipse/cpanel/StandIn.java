package com.arabyhost.eclipse.cpanel;

import com.sun.net.httpserver.HttpExchange;
import com.sun.net.httpserver.HttpsConfigurator;
import com.sun.net.httpserver.HttpsServer;
import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.net.InetAddress;
import java.net.InetSocketAddress;
import java.net.URLDecoder;
import java.nio.charset.StandardCharsets;
import java.nio.file.FileAlreadyExistsException;
import java.nio.file.Files;
import java.nio.file.Path;
import java.security.KeyStore;
import java.util.HashMap;
import java.util.Map;
import java.util.stream.Stream;
import javax.net.ssl.HttpsURLConnection;
import javax.net.ssl.KeyManagerFactory;
import javax.net.ssl.SSLContext;
import javax.net.ssl.TrustManagerFactory;

/** The part of cPanel's API that the plug-in uses, for one account whose home is a folder on the disk. */
final class StandIn {

    static final String TOKEN = "TESTTOKEN1234567890";

    private final Path home;
    private static Path keys;
    private final HttpsServer server;
    volatile String output = "";

    StandIn(Path home) throws Exception {
        this.home = home;
        if (keys == null) {
            makeKeys();
        }
        KeyStore store = KeyStore.getInstance("PKCS12");
        try (InputStream in = Files.newInputStream(keys)) {
            store.load(in, "changeit".toCharArray());
        }
        KeyManagerFactory managers = KeyManagerFactory.getInstance(KeyManagerFactory.getDefaultAlgorithm());
        managers.init(store, "changeit".toCharArray());
        SSLContext context = SSLContext.getInstance("TLS");
        context.init(managers.getKeyManagers(), null, null);
        TrustManagerFactory trusted = TrustManagerFactory.getInstance(TrustManagerFactory.getDefaultAlgorithm());
        KeyStore known = KeyStore.getInstance("PKCS12");
        try (InputStream in = Files.newInputStream(Path.of(trust()))) {
            known.load(in, "changeit".toCharArray());
        }
        trusted.init(known);
        SSLContext visitor = SSLContext.getInstance("TLS");
        visitor.init(null, trusted.getTrustManagers(), null);
        HttpsURLConnection.setDefaultSSLSocketFactory(visitor.getSocketFactory());
        server = HttpsServer.create(new InetSocketAddress(InetAddress.getByName("localhost"), 0), 0);
        server.setHttpsConfigurator(new HttpsConfigurator(context));
        server.createContext("/", this::answer);
        server.start();
    }

    private static void makeKeys() throws IOException {
        keys = Files.createTempDirectory("keys").resolve("keys.p12");
        String crt = keys.resolveSibling("crt").toString();
        run(System.getProperty("java.home") + "/bin/keytool", "-genkeypair", "-alias", "test", "-keyalg", "RSA", "-validity", "2", "-dname", "CN=localhost",
                "-ext", "SAN=dns:localhost", "-storetype", "PKCS12", "-keystore", keys.toString(), "-storepass", "changeit");
        run(System.getProperty("java.home") + "/bin/keytool", "-exportcert", "-alias", "test", "-keystore", keys.toString(), "-storepass", "changeit", "-file", crt);
        run(System.getProperty("java.home") + "/bin/keytool", "-importcert", "-noprompt", "-alias", "test", "-file", crt, "-keystore", trust(), "-storepass", "changeit");
    }

    String name() {
        return "localhost:" + server.getAddress().getPort();
    }

    static String trust() {
        return keys.resolveSibling("trust.p12").toString();
    }

    void stop() {
        server.stop(0);
    }

    /** How many archives still lie on the server. */
    long parked() throws IOException {
        Path folder = home.resolve(".cpanel-deploy");
        if (!Files.exists(folder)) {
            return 0;
        }
        try (Stream<Path> files = Files.list(folder)) {
            return files.count();
        }
    }

    private void answer(HttpExchange exchange) throws IOException {
        byte[] body = exchange.getRequestBody().readAllBytes();
        int status = 200;
        String text;
        if (!("cpanel demo:" + TOKEN).equals(exchange.getRequestHeaders().getFirst("Authorization"))) {
            status = 401;
            text = "no";
        } else if (exchange.getRequestURI().getPath().equals("/execute/Fileman/upload_files")) {
            upload(exchange.getRequestHeaders().getFirst("Content-Type"), body);
            text = "{\"status\":1,\"errors\":null,\"data\":{\"succeeded\":1,\"failed\":0,\"uploads\":[]}}";
        } else {
            text = operation(new String(body, StandardCharsets.UTF_8));
        }
        byte[] bytes = text.getBytes(StandardCharsets.UTF_8);
        exchange.sendResponseHeaders(status, bytes.length);
        exchange.getResponseBody().write(bytes);
        exchange.close();
    }

    private void upload(String type, byte[] body) throws IOException {
        String cut = "--" + type.substring(type.indexOf("boundary=") + 9);
        String all = new String(body, StandardCharsets.ISO_8859_1); // one character for each byte
        Map<String, String> fields = new HashMap<>();
        String name = null;
        for (String part : all.split(java.util.regex.Pattern.quote(cut))) {
            int head = part.indexOf("\r\n\r\n");
            if (head < 0) {
                continue;
            }
            String field = part.replaceFirst("(?s).*?name=\"([^\"]*)\".*", "$1");
            if (part.substring(0, head).contains("filename=")) {
                name = part.replaceFirst("(?s).*?filename=\"([^\"]*)\".*", "$1");
            }
            fields.put(field, part.substring(head + 4, part.length() - 2));
        }
        Files.write(home.resolve(fields.get("dir")).resolve(name), fields.get("file-1").getBytes(StandardCharsets.ISO_8859_1));
    }

    private String operation(String body) throws IOException {
        Map<String, String> form = new HashMap<>();
        for (String pair : body.split("&")) {
            int cut = pair.indexOf('=');
            form.put(pair.substring(0, cut), URLDecoder.decode(pair.substring(cut + 1), StandardCharsets.UTF_8));
        }
        String what = form.get("cpanel_jsonapi_func").equals("fileop") ? form.get("op") : form.get("cpanel_jsonapi_func");
        String error = "";
        String told = "";
        switch (what) {
            case "mkdir" -> {
                try {
                    Files.createDirectory(home.resolve(form.get("path")).resolve(form.get("name")));
                } catch (FileAlreadyExistsException e) {
                    error = "\"error\":\"File exists\",";
                }
            }
            case "extract" -> {
                run("tar", "-xzf", home.resolve(form.get("sourcefiles")).toString(), "-C", home.resolve(form.get("destfiles").substring(1)).toString());
                told = output;
            }
            case "unlink" -> Files.delete(home.resolve(form.get("sourcefiles")));
            default -> throw new IOException(what);
        }
        return "{\"cpanelresult\":{" + error + "\"data\":[{\"result\":1,\"output\":\"" + told + "\"}],\"event\":{\"result\":1}}}";
    }

    private static void run(String... command) throws IOException {
        Process process = new ProcessBuilder(command).redirectErrorStream(true).start();
        ByteArrayOutputStream told = new ByteArrayOutputStream();
        process.getInputStream().transferTo(told);
        try {
            if (process.waitFor() != 0) {
                throw new IOException(String.join(" ", command) + ": " + told);
            }
        } catch (InterruptedException e) {
            throw new IOException(e);
        }
    }
}
