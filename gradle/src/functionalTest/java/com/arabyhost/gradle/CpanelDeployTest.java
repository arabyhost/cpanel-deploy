package com.arabyhost.gradle;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertTrue;

import java.io.IOException;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.ArrayList;
import java.util.List;
import java.util.stream.Stream;
import org.gradle.testkit.runner.BuildResult;
import org.gradle.testkit.runner.GradleRunner;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.io.TempDir;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.MethodSource;

/** Real builds on several versions of Gradle, against a stand-in for cPanel's API that unpacks what it gets. */
class CpanelDeployTest {

    private static final String BUILD = """
            plugins { id 'java-library'; id 'com.arabyhost.cpanel-deploy' }
            cpanel {
                host = 'HOST'
                username = 'demo'
                deployments {
                    docs {
                        from tasks.named('javadoc')
                        target = 'public_html/docs'
                    }
                    site {
                        from 'site'
                        from('extra') { into 'more' }
                        exclude '**/*.map'
                    }
                }
            }
            """;

    @TempDir Path work;
    private Path home;
    private Path project;
    private StandIn server;

    static Stream<String> versions() {
        return Stream.of(System.getProperty("gradleVersions").split(","));
    }

    @BeforeEach
    void start() throws Exception {
        home = Files.createDirectories(work.resolve("home"));
        project = Files.createDirectories(work.resolve("project"));
        server = new StandIn(home);
        write(home, "public_html/index.html", "old");
        write(home, "public_html/uploads/photo.jpg", "photo");
        write(project, "settings.gradle", "rootProject.name = 'shop'");
        write(project, "build.gradle", BUILD.replace("HOST", server.name()));
        write(project, "gradle.properties", "systemProp.javax.net.ssl.trustStore=" + StandIn.trust()
                + "\nsystemProp.javax.net.ssl.trustStorePassword=changeit\n");
        write(project, "src/main/java/com/example/Money.java", "package com.example;\n/** An amount. */\npublic class Money { /** One. */ public Money() { } }\n");
        write(project, "site/index.html", "new");
        write(project, "site/app.js.map", "map");
        write(project, "site/أهلا/صفحة.html", "مرحبا");
        write(project, "site/api/.env", "SECRET=1");
        write(project, "extra/a.txt", "a");
        project.resolve("site/index.html").toFile().setReadable(false, false);
        project.resolve("site/index.html").toFile().setReadable(true, true);
    }

    @AfterEach
    void stop() {
        server.stop();
    }

    @ParameterizedTest
    @MethodSource("versions")
    void publishesEverythingTwiceWithTheConfigurationCache(String version) throws IOException {
        BuildResult first = run(version, "deployToCpanel", "--configuration-cache").build();
        assertEquals("new", read("public_html/index.html"));
        assertEquals("a", read("public_html/more/a.txt"));
        assertEquals("مرحبا", read("public_html/أهلا/صفحة.html"));
        assertEquals("photo", read("public_html/uploads/photo.jpg"));
        assertTrue(Files.exists(home.resolve("public_html/docs/com/example/Money.html")));
        assertFalse(Files.exists(home.resolve("public_html/api/.env")));
        assertFalse(Files.exists(home.resolve("public_html/app.js.map")));
        assertEquals("rw-r--r--", java.nio.file.attribute.PosixFilePermissions.toString(Files.getPosixFilePermissions(home.resolve("public_html/index.html"))));
        assertTrue(first.getOutput().contains("Deployed to public_html/docs on localhost"), first.getOutput());

        write(project, "site/index.html", "newer");
        BuildResult second = run(version, "deploySiteToCpanel", "--configuration-cache").build();
        assertEquals("newer", read("public_html/index.html"));
        BuildResult third = run(version, "deploySiteToCpanel", "--configuration-cache").build();
        assertTrue(third.getOutput().contains("Reusing configuration cache"), third.getOutput());
        assertTrue(third.getOutput().contains("Deployed to public_html on localhost"), "a deploy runs every time: " + third.getOutput());
        for (BuildResult result : List.of(first, second, third)) {
            assertFalse(result.getOutput().contains(StandIn.TOKEN));
        }
        assertEquals(0, server.parked());
    }

    @ParameterizedTest
    @MethodSource("versions")
    void saysWhatWentWrong(String version) throws IOException {
        assertFails(version, "cPanel refused the username or the API token", "deploySiteToCpanel", "-PcpanelToken=ANOTHERTOKEN");
        assertFails(version, "There is no API token", "deploySiteToCpanel");
        write(project, "build.gradle", BUILD.replace("HOST", server.name()).replace("from 'site'", "from 'nowhere'").replace("from('extra') { into 'more' }", ""));
        assertFails(version, "There are no files to deploy", "deploySiteToCpanel", "-PcpanelToken=" + StandIn.TOKEN);
        write(project, "build.gradle", BUILD.replace("HOST", server.name()).replace("'public_html/docs'", "'../other'"));
        assertFails(version, "The target must be a folder inside the account's home", "deployDocsToCpanel", "-PcpanelToken=" + StandIn.TOKEN);
        server.output = "tar: index.html: Cannot write: Disk quota exceeded";
        assertFails(version, "Disk quota exceeded", "deploySiteToCpanel", "-PcpanelToken=" + StandIn.TOKEN);
        assertEquals(0, server.parked());
    }

    private void assertFails(String version, String words, String... arguments) {
        List<String> all = new ArrayList<>(List.of(arguments));
        BuildResult result = GradleRunner.create().withProjectDir(project.toFile()).withPluginClasspath().withGradleVersion(version).withArguments(all).buildAndFail();
        assertTrue(result.getOutput().contains(words), result.getOutput());
        assertFalse(result.getOutput().contains(StandIn.TOKEN));
    }

    private GradleRunner run(String version, String... arguments) {
        List<String> all = new ArrayList<>(List.of(arguments));
        all.add("-PcpanelToken=" + StandIn.TOKEN);
        all.add("--warning-mode=fail");
        return GradleRunner.create().withProjectDir(project.toFile()).withPluginClasspath().withGradleVersion(version).withArguments(all);
    }

    private String read(String name) throws IOException {
        return Files.readString(home.resolve(name));
    }

    static void write(Path root, String name, String text) throws IOException {
        Path file = root.resolve(name);
        Files.createDirectories(file.getParent());
        Files.writeString(file, text);
    }
}
