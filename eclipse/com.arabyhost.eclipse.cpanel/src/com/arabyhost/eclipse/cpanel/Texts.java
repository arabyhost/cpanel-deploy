package com.arabyhost.eclipse.cpanel;

import java.text.MessageFormat;
import java.util.MissingResourceException;
import java.util.ResourceBundle;

/** The sentences of the plug-in in the language of Eclipse. */
final class Texts {

    private static final ResourceBundle ALL = ResourceBundle.getBundle("com.arabyhost.eclipse.cpanel.texts");

    private Texts() {
    }

    static String get(String key, Object... values) {
        try {
            return values.length == 0 ? ALL.getString(key) : MessageFormat.format(ALL.getString(key), values);
        } catch (MissingResourceException e) {
            return key;
        }
    }
}
