package com.arabyhost.ant;

import com.arabyhost.cpanel.Account;
import com.arabyhost.cpanel.NotDone;
import java.io.BufferedInputStream;
import java.io.BufferedOutputStream;
import java.io.ByteArrayOutputStream;
import java.io.File;
import java.io.FileInputStream;
import java.io.IOException;
import java.io.InputStream;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.TreeMap;
import java.util.TreeSet;
import java.util.zip.GZIPOutputStream;
import org.apache.tools.ant.BuildException;
import org.apache.tools.ant.Project;
import org.apache.tools.ant.Task;
import org.apache.tools.ant.types.ArchiveFileSet;
import org.apache.tools.ant.types.Resource;
import org.apache.tools.ant.types.ResourceCollection;
import org.apache.tools.tar.TarConstants;
import org.apache.tools.tar.TarEntry;
import org.apache.tools.tar.TarOutputStream;

/**
 * {@code <deploy>}: puts files on a cPanel hosting account. The files travel as one archive through cPanel's API and
 * are unpacked there, so the account needs neither SSH nor FTP.
 */
public class DeployTask extends Task {

    private static final String TOKEN_VARIABLE = "CPANEL_TOKEN";

    private final List<ResourceCollection> collections = new ArrayList<>();
    private String host = "";
    private String username = "";
    private File tokenFile;
    private String target = "public_html";
    private boolean failOnError = true;

    /** The server's own name, the one in the address of your cPanel. Port 2083, or write name:port. */
    public void setHost(String host) {
        this.host = host.trim();
    }

    /** The cPanel username. */
    public void setUsername(String username) {
        this.username = username.trim();
    }

    /** The file that holds the API token. Without it the token comes from the environment variable CPANEL_TOKEN. */
    public void setTokenfile(File tokenFile) {
        this.tokenFile = tokenFile;
    }

    /** The folder that receives the files, inside the account's home. The default is public_html. */
    public void setTarget(String target) {
        this.target = target;
    }

    /** Whether the build stops when the files do not arrive. The default is true. */
    public void setFailonerror(boolean failOnError) {
        this.failOnError = failOnError;
    }

    /** A fileset, a zipfileset, or any other collection of resources. */
    public void add(ResourceCollection collection) {
        collections.add(collection);
    }

    @Override
    public void execute() {
        if (host.isEmpty() || username.isEmpty()) {
            throw new BuildException("Give <deploy> the host and the username of the cPanel account.", getLocation());
        }
        try {
            target = Account.folder(target);
        } catch (NotDone e) {
            throw new BuildException(e.getMessage(), getLocation());
        }
        try {
            deploy();
        } catch (NotDone e) {
            if (failOnError) {
                throw new BuildException("The deploy failed. " + e.getMessage(), getLocation());
            }
            log("The deploy failed. " + e.getMessage(), Project.MSG_WARN);
        }
    }

    private void deploy() throws NotDone {
        Account account = new Account(host, username, readToken(tokenFile), "ant-cpanel");
        File archive = null;
        try {
            archive = File.createTempFile("cpanel-deploy-", ".tar.gz");
            pack(archive);
            account.deploy(archive, target, why -> log(why, Project.MSG_WARN));
        } catch (IOException e) {
            throw new NotDone("The archive could not be written: " + e.getMessage());
        } finally {
            if (archive != null && !archive.delete()) {
                archive.deleteOnExit();
            }
        }
        log("Deployed to " + target + " on " + account.name());
    }

    /** Writes the files into a tar.gz, by the names they have in their collections. */
    private void pack(File archive) throws NotDone, IOException {
        TreeMap<String, Resource> found = new TreeMap<>();
        Set<String> left = new TreeSet<>();
        for (ResourceCollection collection : collections) {
            for (Resource file : collection) {
                if (!file.isDirectory()) {
                    take(file, place(collection, file), found, left);
                }
            }
        }
        if (found.isEmpty()) {
            throw new NotDone("There are no files to deploy. Did the build run before this target, and does the fileset name its folder?");
        }
        for (String name : left) {
            log("Left out, it holds passwords: " + name);
        }
        write(archive, found);
    }

    /** Where a file goes under the target. A zipfileset or tarfileset may ask for another place with prefix or fullpath. */
    private String place(ResourceCollection collection, Resource file) {
        String name = file.getName();
        if (collection instanceof ArchiveFileSet) {
            String full = ((ArchiveFileSet) collection).getFullpath(getProject());
            String prefix = ((ArchiveFileSet) collection).getPrefix(getProject());
            if (!full.isEmpty()) {
                name = full;
            } else if (!prefix.isEmpty()) {
                name = prefix + "/" + name;
            }
        }
        return name.replace(File.separatorChar, '/').replaceAll("/{2,}", "/").replaceAll("^/", "");
    }

    private static void take(Resource file, String name, Map<String, Resource> found, Set<String> left) throws NotDone {
        if (!file.isExists()) {
            throw new NotDone("The file " + file + " is not there.");
        }
        if (("/" + name + "/").contains("/../")) {
            throw new NotDone("The file " + file + " would land outside the target.");
        }
        // The file that holds passwords never belongs on a website.
        if (name.equals(".env") || name.endsWith("/.env")) {
            left.add(name);
        } else {
            found.put(name, file);
        }
    }

    private void write(File archive, Map<String, Resource> found) throws IOException {
        long bytes = 0;
        try (TarOutputStream tar = new TarOutputStream(
                new GZIPOutputStream(new BufferedOutputStream(Files.newOutputStream(archive.toPath()))), "UTF-8")) {
            tar.setLongFileMode(TarOutputStream.LONGFILE_POSIX);
            tar.setBigNumberMode(TarOutputStream.BIGNUMBER_POSIX);
            tar.setAddPaxHeadersForNonAsciiNames(true);
            Set<String> folders = new TreeSet<>();
            for (String name : found.keySet()) {
                for (int cut = name.indexOf('/'); cut > 0; cut = name.indexOf('/', cut + 1)) {
                    folders.add(name.substring(0, cut + 1));
                }
            }
            for (String folder : folders) {
                TarEntry entry = new TarEntry(folder, TarConstants.LF_DIR);
                entry.setMode(0755);
                tar.putNextEntry(entry);
                tar.closeEntry();
            }
            for (Map.Entry<String, Resource> one : found.entrySet()) {
                byte[] part = new byte[65536];
                // The size of a file inside another archive may be unknown until it is read.
                ByteArrayOutputStream read = null;
                long size = one.getValue().getSize();
                if (size < 0) {
                    read = new ByteArrayOutputStream();
                    try (InputStream in = one.getValue().getInputStream()) {
                        for (int n = in.read(part); n >= 0; n = in.read(part)) {
                            read.write(part, 0, n);
                        }
                    }
                    size = read.size();
                }
                TarEntry entry = new TarEntry(one.getKey());
                entry.setSize(size);
                entry.setMode(0644);
                entry.setModTime(one.getValue().getLastModified());
                tar.putNextEntry(entry);
                if (read != null) {
                    read.writeTo(tar);
                } else {
                    try (InputStream in = new BufferedInputStream(one.getValue().getInputStream())) {
                        for (int n = in.read(part); n >= 0; n = in.read(part)) {
                            tar.write(part, 0, n);
                        }
                    }
                }
                tar.closeEntry();
                bytes += size;
            }
        }
        log("Packed " + found.size() + (found.size() == 1 ? " file, " : " files, ") + Account.human(bytes) + ", " + Account.human(archive.length()) + " to upload");
    }

    private static String readToken(File file) throws NotDone {
        String token = System.getenv(TOKEN_VARIABLE);
        if (file != null) {
            try (InputStream in = new FileInputStream(file)) {
                byte[] part = new byte[1024];
                int n = in.read(part);
                token = n < 1 ? "" : new String(part, 0, n, StandardCharsets.UTF_8);
            } catch (IOException e) {
                throw new NotDone("The token file " + file + " cannot be read.");
            }
        }
        token = token == null ? "" : token.trim();
        if (!token.matches("[A-Za-z0-9]{8,}")) {
            throw new NotDone(file == null
                    ? "There is no API token. Name a file with tokenfile, or set " + TOKEN_VARIABLE + "."
                    : "The token file " + file + " must hold one cPanel API token and nothing else.");
        }
        return token;
    }
}
