package com.arabyhost.eclipse.cpanel;

import com.arabyhost.cpanel.Account;
import com.arabyhost.cpanel.NotDone;
import java.io.IOException;
import java.util.Locale;
import org.eclipse.core.resources.IContainer;
import org.eclipse.core.resources.IProject;
import org.eclipse.core.resources.ProjectScope;
import org.eclipse.core.runtime.IStatus;
import org.eclipse.core.runtime.Status;
import org.eclipse.core.runtime.preferences.IEclipsePreferences;
import org.eclipse.equinox.security.storage.ISecurePreferences;
import org.eclipse.equinox.security.storage.SecurePreferencesFactory;
import org.eclipse.equinox.security.storage.StorageException;
import org.osgi.service.prefs.BackingStoreException;

/**
 * Where one folder of a project goes. Everything but the token lies in the project's own settings, so a team shares it
 * through its repository. The token lies in Eclipse's secure storage and never in the project.
 */
final class Settings {

    static final String PLUGIN = "com.arabyhost.eclipse.cpanel";
    static final String LEFT_OUT = ".git, .settings, .project, .classpath, .DS_Store, node_modules, *.log";

    String host = "";
    String username = "";
    String target = "public_html";
    String leaveOut = LEFT_OUT;
    String token = "";
    boolean keepToken = true;

    static Settings of(IContainer folder) {
        IEclipsePreferences all = new ProjectScope(folder.getProject()).getNode(PLUGIN);
        Settings settings = new Settings();
        String at = key(folder);
        settings.host = all.get("host", "");
        settings.username = all.get("username", "");
        settings.target = all.get("target." + at, all.get("target", settings.target));
        settings.leaveOut = all.get("leaveOut." + at, LEFT_OUT);
        settings.token = settings.readToken();
        return settings;
    }

    void save(IContainer folder) throws NotDone {
        IProject project = folder.getProject();
        IEclipsePreferences all = new ProjectScope(project).getNode(PLUGIN);
        String at = key(folder);
        all.put("host", host);
        all.put("username", username);
        all.put("target." + at, target);
        if (leaveOut.equals(LEFT_OUT)) {
            all.remove("leaveOut." + at);
        } else {
            all.put("leaveOut." + at, leaveOut);
        }
        try {
            all.flush();
        } catch (BackingStoreException e) {
            throw new NotDone("The settings could not be written into the project: " + e.getMessage());
        }
    }

    /** The folder as a name for a setting: its path in the project, or a dot for the project itself. */
    private static String key(IContainer folder) {
        String path = folder.getProjectRelativePath().toString();
        return path.isEmpty() ? "." : path.replace('/', '|');
    }

    private ISecurePreferences vault() {
        ISecurePreferences all = SecurePreferencesFactory.getDefault();
        // One place for each account. A slash in a name would open a further level.
        return all == null || host.isEmpty() || username.isEmpty() ? null
                : all.node(PLUGIN).node((username + "@" + host.toLowerCase(Locale.ROOT)).replace('/', '_'));
    }

    String readToken() {
        try {
            ISecurePreferences vault = vault();
            return vault == null ? "" : vault.get("token", "");
        } catch (StorageException | IllegalArgumentException e) {
            return "";
        }
    }

    /** Keeps the token, or forgets the one kept earlier. */
    IStatus keepToken() {
        try {
            ISecurePreferences vault = vault();
            if (vault == null) {
                return Status.OK_STATUS;
            }
            if (keepToken) {
                vault.put("token", token, true);
            } else {
                vault.remove("token");
            }
            vault.flush();
            return Status.OK_STATUS;
        } catch (StorageException | IOException | IllegalArgumentException e) {
            return Status.warning(Texts.get("notKept") + " " + e.getMessage());
        }
    }

    /** What is wrong with the values, or null. */
    String trouble() {
        if (host.isEmpty() || username.isEmpty() || token.isEmpty()) {
            return "";
        }
        try {
            new Account(host, username, token, "eclipse-cpanel");
            Account.folder(target);
            return null;
        } catch (NotDone e) {
            return e.getMessage();
        }
    }
}
