package com.arabyhost.gradle;

import org.gradle.api.tasks.bundling.Tar;
import org.gradle.util.GradleVersion;

/** A web server must be able to read the files, whatever rights they have on the machine that builds. */
final class Permissions {

    private Permissions() {
    }

    /** Stands in a class of its own, because Gradle before 8.3 does not know the types of the first branch. */
    @SuppressWarnings("deprecation")
    static void readable(Tar tar) {
        if (GradleVersion.current().getBaseVersion().compareTo(GradleVersion.version("8.3")) >= 0) {
            tar.filePermissions(p -> p.unix("0644"));
            tar.dirPermissions(p -> p.unix("0755"));
        } else {
            tar.setFileMode(0644);
            tar.setDirMode(0755);
        }
    }
}
