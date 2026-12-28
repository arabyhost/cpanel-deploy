package com.arabyhost.eclipse.cpanel;

import com.arabyhost.cpanel.Account;
import java.util.ArrayList;
import java.util.List;
import java.util.TreeMap;
import java.util.TreeSet;
import java.util.regex.Pattern;
import org.eclipse.core.filesystem.EFS;
import org.eclipse.core.resources.IContainer;
import org.eclipse.core.resources.IFile;
import org.eclipse.core.resources.IResource;
import org.eclipse.core.runtime.CoreException;

/** The files of a folder that go to the server, by the names they get there. */
final class Selection {

    final TreeMap<String, IFile> files = new TreeMap<>();
    final TreeSet<String> folders = new TreeSet<>();
    /** Files named .env, which usually hold passwords and never belong on a website. */
    final TreeSet<String> secrets = new TreeSet<>();
    long bytes;

    private Selection() {
    }

    static Selection of(IContainer folder, String leaveOut) throws CoreException {
        Selection selection = new Selection();
        List<Pattern> without = patterns(leaveOut);
        folder.accept(resource -> selection.take(folder, resource, without));
        return selection;
    }

    private boolean take(IContainer folder, IResource resource, List<Pattern> without) throws CoreException {
        if (resource.equals(folder)) {
            return true;
        }
        String name = resource.getFullPath().makeRelativeTo(folder.getFullPath()).toString();
        if (resource.getName().equals(".env")) {
            secrets.add(name);
            return false;
        }
        for (Pattern pattern : without) {
            if (pattern.matcher(name).matches()) {
                return false;
            }
        }
        if (resource instanceof IFile) {
            files.put(name, (IFile) resource);
            bytes += EFS.getStore(resource.getLocationURI()).fetchInfo().getLength();
            for (int cut = name.indexOf('/'); cut > 0; cut = name.indexOf('/', cut + 1)) {
                folders.add(name.substring(0, cut));
            }
        }
        return true;
    }

    /** A size for the dialog and the log. */
    static String size(long bytes) {
        return bytes < 1024 ? bytes + " B" : Account.human(bytes);
    }

    /**
     * A name such as node_modules or *.log is left out wherever it stands. One with a slash, such as docs/draft, counts
     * from the published folder.
     */
    static List<Pattern> patterns(String leaveOut) {
        List<Pattern> all = new ArrayList<>();
        for (String one : leaveOut.split(",")) {
            String name = one.trim().replaceAll("^/+|/+$", "");
            if (name.isEmpty()) {
                continue;
            }
            StringBuilder pattern = new StringBuilder(one.trim().replaceAll("/+$", "").contains("/") ? "" : "(?:.*/)?");
            for (char c : name.toCharArray()) {
                pattern.append(c == '*' ? "[^/]*" : c == '?' ? "[^/]" : Pattern.quote(String.valueOf(c)));
            }
            all.add(Pattern.compile(pattern.toString(), Pattern.DOTALL));
        }
        return all;
    }
}
