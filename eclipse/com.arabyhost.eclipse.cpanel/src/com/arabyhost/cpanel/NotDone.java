package com.arabyhost.cpanel;

/** Why the files did not arrive, in words for the build's log. */
public final class NotDone extends Exception {

    private static final long serialVersionUID = 1L;

    /**
     * A reason.
     *
     * @param why a whole sentence without the token
     */
    public NotDone(String why) {
        super(why);
    }
}
