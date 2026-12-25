package com.arabyhost.spark;

import java.text.Normalizer;
import java.util.function.IntPredicate;

/** Domain names in every alphabet. Nothing of Apache Spark in here: text in, text out, and null where there is no answer. */
public final class DomainNames {
    private static final int LABEL = 63;
    private static final int NAME = 253;

    private DomainNames() {
    }

    /** The domain in an address, a link or an email address, without a www. at the beginning. */
    public static String from(String text) {
        String host = host(text);
        boolean www = host != null && host.startsWith("www.") && host.indexOf('.', 4) > 0;
        return www ? host.substring(4) : host;
    }

    /** The domain that somebody can register, by the whole public suffix list: github.io counts as an ending. */
    public static String registrable(String text) {
        return registrable(text, true);
    }

    /** The domain as it was bought at a registry: arabyhost.github.io gives github.io. */
    public static String registry(String text) {
        return registrable(text, false);
    }

    /** The ending under which domains are registered: com, co.uk, com.eg, github.io. */
    public static String suffix(String text) {
        String host = host(text);
        return host == null ? null : lastLabels(host, PublicSuffixes.length(ascii(host), true));
    }

    /** The name as DNS keeps it, in small letters. */
    public static String ascii(String text) {
        if (text == null) {
            return null;
        }
        String name = Letters.fold(text);
        if (Letters.isAscii(name)) {
            return name;
        }
        StringBuilder result = new StringBuilder();
        String[] labels = labels(name);
        for (int i = 0; i < labels.length; i++) {
            result.append(i == 0 ? "" : ".");
            result.append(Letters.isAscii(labels[i]) ? labels[i] : "xn--" + Punycode.encode(labels[i]));
        }
        return result.toString();
    }

    /** The name in its own letters, in small letters. */
    public static String unicode(String text) {
        if (text == null) {
            return null;
        }
        String name = Letters.fold(text);
        if (!name.contains("xn--")) {
            return name;
        }
        String[] labels = labels(name);
        for (int i = 0; i < labels.length; i++) {
            String letters = labels[i].startsWith("xn--") ? Punycode.decode(labels[i].substring(4)) : null;
            labels[i] = letters == null ? labels[i] : letters;
        }
        return String.join(".", labels);
    }

    /** What is wrong with a name, or null when nothing is. */
    public static String problem(String text) {
        if (text == null) {
            return null;
        }
        String name = Letters.fold(text);
        String[] labels = labels(name);
        if (name.isEmpty()) {
            return "it is empty";
        }
        if (labels.length < 2) {
            return "there is no dot in it";
        }
        for (String label : labels) {
            String wrong = labelProblem(label);
            if (wrong != null) {
                return wrong;
            }
        }
        if (labels[labels.length - 1].chars().allMatch(DomainNames::digit)) {
            return "it ends with a number";
        }
        return ascii(name).length() > NAME ? "it is longer than 253 letters in DNS" : null;
    }

    /** The Arab country whose ending the name has, as SA, or null. */
    public static String arabCountry(String text) {
        if (text == null) {
            return null;
        }
        String name = ascii(trim(text, c -> c == '.' || c == ' '));
        int dot = name.lastIndexOf('.');
        return dot < 0 ? null : Letters.ARAB_ENDINGS.get(name.substring(dot + 1));
    }

    private static String registrable(String text, boolean privateSuffixes) {
        String host = host(text);
        if (host == null) {
            return null;
        }
        return lastLabels(host, PublicSuffixes.length(ascii(host), privateSuffixes) + 1);
    }

    /** The whole name in what people paste, or null when it is no name that DNS could hold. */
    private static String host(String text) {
        if (text == null) {
            return null;
        }
        String name = trim(Letters.withoutInvisible(text), Letters::isBlank);
        name = name.substring(schemeEnd(name));
        int end = 0;
        while (end < name.length() && "/?#\\".indexOf(name.charAt(end)) < 0 && !Letters.isBlank(name.charAt(end))) {
            end++;
        }
        name = name.substring(name.lastIndexOf('@', end - 1) + 1, end);
        int port = name.length();
        while (port > 0 && digit(name.charAt(port - 1))) {
            port--;
        }
        if (port > 0 && name.charAt(port - 1) == ':') {
            name = name.substring(0, port - 1);
        }
        name = trim(Letters.fold(name), c -> c == '.');
        return problem(name) == null ? name : null;
    }

    /** Where the name begins after https:// or mailto:, but not after the example.com: of example.com:8080. */
    private static int schemeEnd(String text) {
        int colon = text.indexOf(':');
        if (colon < 1 || !letter(text.charAt(0))) {
            return 0;
        }
        for (int i = 1; i < colon; i++) {
            char c = text.charAt(i);
            if (!letter(c) && !digit(c) && c != '+' && c != '.' && c != '-') {
                return 0;
            }
        }
        int after = colon + 1;
        while (after < text.length() && digit(text.charAt(after))) {
            after++;
        }
        boolean port = after > colon + 1 && (after == text.length() || text.charAt(after) == '/');
        if (port) {
            return 0;
        }
        return text.startsWith("//", colon + 1) ? colon + 3 : colon + 1;
    }

    private static String labelProblem(String label) {
        if (label.isEmpty()) {
            return "a dot has nothing on one side";
        }
        for (int i = 0; i < label.length(); i += Character.charCount(label.codePointAt(i))) {
            int sign = label.codePointAt(i);
            if (Letters.isSign(sign)) {
                return "\"" + new String(Character.toChars(sign)) + "\" is not allowed in a name";
            }
        }
        if (label.startsWith("-") || label.endsWith("-")) {
            return "\"" + label + "\" begins or ends with a hyphen";
        }
        if (label.startsWith("xn--") && Punycode.decode(label.substring(4)) == null) {
            return "\"" + label + "\" does not stand for any letters";
        }
        return ascii(label).length() > LABEL ? "\"" + label + "\" is longer than 63 letters in DNS" : null;
    }

    private static String[] labels(String name) {
        return name.split("\\.", -1);
    }

    /** The last labels of a name, or null when it does not have that many. */
    private static String lastLabels(String name, int count) {
        int at = name.length();
        for (int i = 0; i < count; i++) {
            if (at < 0) {
                return null;
            }
            at = name.lastIndexOf('.', at - 1);
        }
        return name.substring(at + 1);
    }

    private static String trim(String text, IntPredicate what) {
        int first = 0;
        int last = text.length();
        while (first < last && what.test(text.charAt(first))) {
            first++;
        }
        while (last > first && what.test(text.charAt(last - 1))) {
            last--;
        }
        return text.substring(first, last);
    }

    private static boolean letter(int c) {
        return c >= 'a' && c <= 'z' || c >= 'A' && c <= 'Z';
    }

    private static boolean digit(int c) {
        return c >= '0' && c <= '9';
    }

    static String compatible(String text) {
        return Normalizer.normalize(text, Normalizer.Form.NFKC);
    }
}
