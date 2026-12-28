package com.arabyhost.gradle;

import javax.inject.Inject;
import org.gradle.api.Action;
import org.gradle.api.Named;
import org.gradle.api.file.CopySpec;
import org.gradle.api.provider.Property;

/** One set of files and the folder of the account that receives it. */
public abstract class Deployment implements Named {

    private final String name;
    private final CopySpec files;

    /** Gradle makes it. */
    @Inject
    public Deployment(String name, CopySpec files) {
        this.name = name;
        this.files = files;
    }

    @Override
    public String getName() {
        return name;
    }

    /** The folder inside the account's home. The default is public_html. */
    public abstract Property<String> getTarget();

    CopySpec getFiles() {
        return files;
    }

    /** The files, in any form that Gradle's {@code from} takes: a folder, a task, a file tree. */
    public void from(Object... paths) {
        files.from(paths);
    }

    /** The files, with rules of their own, such as {@code into} or {@code exclude}. */
    public void from(Object path, Action<? super CopySpec> rules) {
        files.from(path, rules);
    }

    /** Leaves files out, by patterns such as {@code **}{@code /*.map}. */
    public void exclude(String... patterns) {
        files.exclude(patterns);
    }

    /** Takes only the files that match. */
    public void include(String... patterns) {
        files.include(patterns);
    }
}
