package com.arabyhost.spark;

import java.util.HashMap;
import java.util.Map;

/** The public suffix list, https://publicsuffix.org/list/, as it was when this version was made. */
final class PublicSuffixes {
    private static final int EXACT = 1;
    private static final int WILDCARD = 2;
    private static final int EXCEPTION = 4;
    /** The same three, for the part of the list that companies such as GitHub asked for. */
    private static final int PRIVATE = 3;

    private static final Map<String, Integer> RULES = new HashMap<>();

    static {
        int part = 0;
        for (String line : Resource.lines("public_suffix_list.dat")) {
            if (line.contains("===BEGIN PRIVATE DOMAINS===")) {
                part = PRIVATE;
            }
            if (line.isEmpty() || line.startsWith("//")) {
                continue;
            }
            String rule = line.split("\\s")[0];
            int kind = rule.startsWith("*.") ? WILDCARD : rule.startsWith("!") ? EXCEPTION : EXACT;
            String name = rule.substring(kind == WILDCARD ? 2 : kind == EXCEPTION ? 1 : 0);
            RULES.merge(DomainNames.ascii(name), kind << part, (a, b) -> a | b);
        }
    }

    private PublicSuffixes() {
    }

    /** How many labels the ending of this name has. The name is in the form of DNS; an ending that is not in the list counts as one. */
    static int length(String name, boolean privateSuffixes) {
        int longest = 1;
        int labels = 1;
        for (int dot = name.lastIndexOf('.');; dot = name.lastIndexOf('.', dot - 1)) {
            int rule = RULES.getOrDefault(name.substring(dot + 1), 0);
            rule = privateSuffixes ? rule | rule >> PRIVATE : rule;
            if ((rule & EXCEPTION) != 0) {
                return labels - 1;
            }
            if ((rule & EXACT) != 0) {
                longest = labels;
            }
            if ((rule & WILDCARD) != 0 && dot >= 0) {
                longest = labels + 1;
            }
            if (dot < 0) {
                return longest;
            }
            labels++;
        }
    }
}
