package com.arabyhost.eclipse.cpanel;

import com.arabyhost.cpanel.Account;
import com.arabyhost.cpanel.NotDone;
import java.io.File;
import java.io.IOException;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import java.util.function.Consumer;
import org.eclipse.core.filesystem.EFS;
import org.eclipse.core.resources.IContainer;
import org.eclipse.core.resources.IFile;
import org.eclipse.core.resources.IResource;
import org.eclipse.core.runtime.CoreException;
import org.eclipse.core.runtime.IProgressMonitor;
import org.eclipse.core.runtime.IStatus;
import org.eclipse.core.runtime.OperationCanceledException;
import org.eclipse.core.runtime.Status;
import org.eclipse.core.runtime.SubMonitor;
import org.eclipse.core.runtime.jobs.Job;

/** Packs a folder, sends it and unpacks it on the server, while the person goes on working. */
final class PublishJob extends Job {

    private final IContainer folder;
    private final Settings settings;
    private final Consumer<String> log;

    PublishJob(IContainer folder, Settings settings, Consumer<String> log) {
        super(Texts.get("job", folder.getName()));
        this.folder = folder;
        this.settings = settings;
        this.log = log;
        setUser(true);
    }

    @Override
    protected IStatus run(IProgressMonitor monitor) {
        SubMonitor steps = SubMonitor.convert(monitor, 100);
        File archive = null;
        try {
            folder.refreshLocal(IResource.DEPTH_INFINITE, steps.split(10));
            Selection selection = Selection.of(folder, settings.leaveOut);
            if (selection.files.isEmpty()) {
                return Status.error(Texts.get("empty", folder.getFullPath()));
            }
            for (String name : selection.secrets) {
                log.accept(Texts.get("secret", name));
            }
            archive = File.createTempFile("cpanel-deploy-", ".tar.gz");
            pack(selection, archive, steps.split(20));
            log.accept(Texts.get("packed", selection.files.size(), Selection.size(selection.bytes), Selection.size(archive.length())));
            if (steps.isCanceled()) {
                return Status.CANCEL_STATUS;
            }
            steps.subTask(Texts.get("sending", settings.host));
            Account account = new Account(settings.host, settings.username, settings.token, "eclipse-cpanel");
            List<String> warnings = new ArrayList<>();
            account.deploy(archive, settings.target, warnings::add);
            warnings.forEach(log);
            log.accept(Texts.get("done", settings.target, account.name()));
            return Status.OK_STATUS;
        } catch (OperationCanceledException e) {
            return Status.CANCEL_STATUS;
        } catch (NotDone | IOException e) {
            log.accept(Texts.get("failed") + " " + e.getMessage());
            return Status.error(Texts.get("failed") + " " + e.getMessage());
        } catch (CoreException e) {
            log.accept(Texts.get("failed") + " " + e.getStatus().getMessage());
            return e.getStatus();
        } finally {
            if (archive != null && !archive.delete()) {
                archive.deleteOnExit();
            }
        }
    }

    private static void pack(Selection selection, File archive, SubMonitor steps) throws IOException, CoreException {
        steps.setWorkRemaining(selection.files.size());
        try (Archive tar = new Archive(archive)) {
            long now = System.currentTimeMillis() / 1000;
            for (String name : selection.folders) {
                tar.folder(name, now);
            }
            for (Map.Entry<String, IFile> one : selection.files.entrySet()) {
                // Files of remote file systems get a local copy here.
                File local = EFS.getStore(one.getValue().getLocationURI()).toLocalFile(EFS.NONE, null);
                if (local == null) {
                    local = EFS.getStore(one.getValue().getLocationURI()).toLocalFile(EFS.CACHE, null);
                }
                tar.file(one.getKey(), local.toPath());
                steps.split(1);
            }
        }
    }
}
