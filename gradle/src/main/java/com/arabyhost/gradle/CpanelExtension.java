package com.arabyhost.gradle;

import javax.inject.Inject;
import org.gradle.api.Action;
import org.gradle.api.NamedDomainObjectContainer;
import org.gradle.api.provider.Property;

/** The block {@code cpanel}: whose account it is, and what goes there. */
public abstract class CpanelExtension {

    private final NamedDomainObjectContainer<Deployment> deployments;

    /** Gradle makes it. */
    @Inject
    public CpanelExtension(NamedDomainObjectContainer<Deployment> deployments) {
        this.deployments = deployments;
    }

    /** The server's own name, the one in the address of your cPanel. Port 2083, or write name:port. */
    public abstract Property<String> getHost();

    /** The cPanel username. */
    public abstract Property<String> getUsername();

    /**
     * The API token. It comes from the environment variable CPANEL_TOKEN, or from the Gradle property cpanelToken in the
     * file gradle.properties of your home folder. Do not write it into a build file.
     */
    public abstract Property<String> getToken();

    /** What to publish. */
    public NamedDomainObjectContainer<Deployment> getDeployments() {
        return deployments;
    }

    /** What to publish. */
    public void deployments(Action<? super NamedDomainObjectContainer<Deployment>> action) {
        action.execute(deployments);
    }
}
