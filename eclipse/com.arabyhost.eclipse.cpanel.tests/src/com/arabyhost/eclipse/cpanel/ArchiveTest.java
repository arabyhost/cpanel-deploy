package com.arabyhost.eclipse.cpanel;

import static org.junit.jupiter.api.Assertions.assertArrayEquals;
import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertTrue;

import java.io.File;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.nio.file.attribute.PosixFilePermissions;
import java.util.List;
import java.util.regex.Pattern;
import org.junit.jupiter.api.Test;

class ArchiveTest {

    /** The archive is read by the same program that unpacks it on a hosting server. */
    @Test
    void tarReadsIt() throws Exception {
        Path place = Files.createTempDirectory("archive");
        List<String> names = List.of("index.html", "صور/شعار المتجر.txt", "a b/c'd.txt", "deep/" + "folder-name/".repeat(12) + "end.txt",
                "n".repeat(100), "m".repeat(101), "é.txt");
        File archive = place.resolve("all.tar.gz").toFile();
        try (Archive tar = new Archive(archive)) {
            tar.folder("صور", 1_700_000_000L);
            tar.folder("empty", 1_700_000_000L);
            for (String name : names) {
                Path from = place.resolve("in" + names.indexOf(name));
                Files.write(from, "x".repeat(511 + names.indexOf(name)).getBytes(StandardCharsets.UTF_8));
                tar.file(name, from);
            }
        }
        Path out = Files.createDirectory(place.resolve("out"));
        Process process = new ProcessBuilder("tar", "-xzvf", archive.getPath(), "-C", out.toString()).redirectErrorStream(true).start();
        String told = new String(process.getInputStream().readAllBytes(), StandardCharsets.UTF_8);
        assertEquals(0, process.waitFor(), told);
        for (String name : names) {
            assertArrayEquals(Files.readAllBytes(place.resolve("in" + names.indexOf(name))), Files.readAllBytes(out.resolve(name)), name);
            assertEquals("rw-r--r--", PosixFilePermissions.toString(Files.getPosixFilePermissions(out.resolve(name))), name);
        }
        assertTrue(Files.isDirectory(out.resolve("empty")));
        assertEquals(1_700_000_000L, Files.getLastModifiedTime(out.resolve("empty")).toMillis() / 1000);
    }

    @Test
    void aRecordCountsItself() {
        for (int length = 1; length < 1200; length++) {
            String record = Archive.record("path", "x".repeat(length));
            assertEquals(record.length(), Integer.parseInt(record.substring(0, record.indexOf(' '))));
        }
        String arabic = Archive.record("path", "صور");
        assertEquals(arabic.getBytes(StandardCharsets.UTF_8).length, Integer.parseInt(arabic.substring(0, arabic.indexOf(' '))));
    }

    @Test
    void sizes() {
        assertEquals("0 B, 1023 B, 1.0 KB, 2.5 MB", Selection.size(0) + ", " + Selection.size(1023) + ", " + Selection.size(1024) + ", " + Selection.size(2621440));
    }

    @Test
    void whatIsLeftOut() {
        assertEquals("node_modules, a/node_modules, x.log, b/x.log, docs/draft, .git, name+(1)",
                left("node_modules, *.log, docs/draft, .git, name+(?), ", "node_modules", "a/node_modules", "node_modules2", "x.log", "b/x.log",
                        "x.logs", "docs/draft", "a/docs/draft", "docs", ".git", ".github", "agit", "name+(1)"));
        assertEquals("top.txt", left("/top.txt", "top.txt", "a/top.txt"));
        assertEquals("build, a/build", left("build/", "build", "a/build"));
        assertEquals("", left(" , ", "a", ""));
    }

    private static String left(String leaveOut, String... names) {
        List<Pattern> all = Selection.patterns(leaveOut);
        return String.join(", ", List.of(names).stream().filter(name -> all.stream().anyMatch(one -> one.matcher(name).matches())).toList());
    }
}
