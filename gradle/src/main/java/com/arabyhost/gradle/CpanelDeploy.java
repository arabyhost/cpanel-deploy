package com.arabyhost.gradle;

import com.arabyhost.cpanel.Account;
import com.arabyhost.cpanel.NotDone;
import java.io.File;
import org.gradle.api.DefaultTask;
import org.gradle.api.GradleException;
import org.gradle.api.file.ConfigurableFileCollection;
import org.gradle.api.provider.Property;
import org.gradle.api.tasks.Input;
import org.gradle.api.tasks.InputFiles;
import org.gradle.api.tasks.Internal;
import org.gradle.api.tasks.PathSensitive;
import org.gradle.api.tasks.PathSensitivity;
import org.gradle.api.tasks.TaskAction;
import org.gradle.work.DisableCachingByDefault;

/** Uploads an archive to a cPanel hosting account and unpacks it there. */
@DisableCachingByDefault(because = "it changes a server, and leaves nothing on this machine")
public abstract class CpanelDeploy extends DefaultTask {

    /** A tar.gz whose names count from the target. */
    @InputFiles
    @PathSensitive(PathSensitivity.NONE)
    public abstract ConfigurableFileCollection getArchive();

    /** The server's own name, or name:port. */
    @Input
    public abstract Property<String> getHost();

    /** The cPanel username. */
    @Input
    public abstract Property<String> getUsername();

    /** The folder inside the account's home. */
    @Input
    public abstract Property<String> getTarget();

    /** The API token. */
    @Internal
    public abstract Property<String> getToken();

    /** Uploads and unpacks. */
    @TaskAction
    public void deploy() {
        File archive = getArchive().getSingleFile();
        if (!archive.isFile()) {
            throw new GradleException("There are no files to deploy. Does the deployment name a folder that the build writes, or better, the task that writes it?");
        }
        if (!getToken().isPresent()) {
            throw new GradleException("There is no API token. Set the environment variable CPANEL_TOKEN, or write cpanelToken=... "
                    + "into the file .gradle/gradle.properties of your home folder.");
        }
        try {
            Account account = new Account(getHost().get(), getUsername().get(), getToken().get(), "gradle-cpanel");
            getLogger().info("Uploading {}", Account.human(archive.length()));
            account.deploy(archive, getTarget().get(), why -> getLogger().warn(why));
            getLogger().lifecycle("Deployed to {} on {}", Account.folder(getTarget().get()), account.name());
        } catch (NotDone e) {
            throw new GradleException("The deploy failed. " + e.getMessage());
        }
    }
}
