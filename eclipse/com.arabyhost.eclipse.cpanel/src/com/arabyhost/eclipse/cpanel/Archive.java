package com.arabyhost.eclipse.cpanel;

import java.io.BufferedOutputStream;
import java.io.Closeable;
import java.io.File;
import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.Arrays;
import java.util.Locale;
import java.util.zip.GZIPOutputStream;

/** Writes a tar.gz with plain folders and files. Long names and names in other alphabets travel in pax headers. */
final class Archive implements Closeable {

    private static final int BLOCK = 512;

    private final OutputStream out;

    Archive(File file) throws IOException {
        out = new GZIPOutputStream(new BufferedOutputStream(Files.newOutputStream(file.toPath())));
    }

    void folder(String name, long seconds) throws IOException {
        entry(name.endsWith("/") ? name : name + "/", '5', 0755, 0, seconds);
    }

    void file(String name, Path from) throws IOException {
        long size = Files.size(from);
        entry(name, '0', 0644, size, Files.getLastModifiedTime(from).toMillis() / 1000);
        long left = size;
        byte[] part = new byte[65536];
        try (InputStream in = Files.newInputStream(from)) {
            while (left > 0) {
                int n = in.read(part, 0, (int) Math.min(part.length, left));
                if (n < 0) {
                    throw new IOException(name + " became shorter while it was read");
                }
                out.write(part, 0, n);
                left -= n;
            }
        }
        pad(size);
    }

    private void entry(String name, char kind, int mode, long size, long seconds) throws IOException {
        byte[] path = name.getBytes(StandardCharsets.UTF_8);
        if (path.length > 100 || path.length != name.length() || size > 077777777777L) {
            byte[] more = (record("path", name) + (size > 077777777777L ? record("size", String.valueOf(size)) : ""))
                    .getBytes(StandardCharsets.UTF_8);
            header("././@PaxHeader".getBytes(StandardCharsets.US_ASCII), 'x', 0644, more.length, 0);
            out.write(more);
            pad(more.length);
            path = ("file" + (kind == '5' ? "/" : "")).getBytes(StandardCharsets.US_ASCII);
        }
        header(path, kind, mode, size > 077777777777L ? 0 : size, seconds);
    }

    /** One line of a pax header. It begins with its own length, which counts the digits of that number too. */
    static String record(String key, String value) {
        int body = (" " + key + "=" + value + "\n").getBytes(StandardCharsets.UTF_8).length;
        int length = body + String.valueOf(body).length();
        if (String.valueOf(length).length() != String.valueOf(body).length()) {
            length = body + String.valueOf(length).length();
        }
        return length + " " + key + "=" + value + "\n";
    }

    private void header(byte[] name, char kind, int mode, long size, long seconds) throws IOException {
        byte[] head = new byte[BLOCK];
        System.arraycopy(name, 0, head, 0, name.length);
        octal(head, 100, 8, mode);
        octal(head, 108, 8, 0);
        octal(head, 116, 8, 0);
        octal(head, 124, 12, size);
        octal(head, 136, 12, Math.max(0, seconds));
        head[156] = (byte) kind;
        put(head, 257, "ustar\00000");
        Arrays.fill(head, 148, 156, (byte) ' ');
        int sum = 0;
        for (byte one : head) {
            sum += one & 0xFF;
        }
        put(head, 148, String.format(Locale.ROOT, "%06o\0 ", sum));
        out.write(head);
    }

    private static void octal(byte[] head, int at, int length, long value) {
        put(head, at, String.format(Locale.ROOT, "%0" + (length - 1) + "o", value));
    }

    private static void put(byte[] head, int at, String text) {
        byte[] bytes = text.getBytes(StandardCharsets.US_ASCII);
        System.arraycopy(bytes, 0, head, at, bytes.length);
    }

    private void pad(long size) throws IOException {
        out.write(new byte[(int) ((BLOCK - size % BLOCK) % BLOCK)]);
    }

    @Override
    public void close() throws IOException {
        try (out) {
            out.write(new byte[2 * BLOCK]);
        }
    }
}
