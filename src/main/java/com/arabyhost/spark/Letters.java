package com.arabyhost.spark;

import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.Map;

/** Which letters are the same letter, and which signs no name may hold. The tables are files, so every Java gives the same answers. */
final class Letters {
    static final Map<String, String> ARAB_ENDINGS = new HashMap<>();
    private static final Map<Integer, Integer> SMALL = new HashMap<>();
    /** First and last sign of each range, in order. */
    private static final int[] SIGNS;

    static {
        for (String line : Resource.lines("arab-endings.txt")) {
            String[] parts = line.split(" ");
            ARAB_ENDINGS.put(parts[0], parts[1]);
        }
        for (String line : Resource.lines("capitals.txt")) {
            SMALL.put(line.codePointAt(0), line.codePointBefore(line.length()));
        }
        List<Integer> signs = new ArrayList<>();
        for (String line : Resource.lines("signs.txt")) {
            for (String sign : line.split("-")) {
                signs.add(Integer.parseInt(sign, 16));
            }
        }
        SIGNS = signs.stream().mapToInt(Integer::intValue).toArray();
    }

    private Letters() {
    }

    static boolean isAscii(String text) {
        for (int i = 0; i < text.length(); i++) {
            if (text.charAt(i) > 0x7F) {
                return false;
            }
        }
        return true;
    }

    /** Small letters, one form for a letter that can be written in two ways, and one kind of dot. */
    static String fold(String text) {
        boolean ascii = isAscii(text);
        String name = ascii ? text : DomainNames.compatible(text).replace('\u3002', '.').replace("\u0130", "i\u0307");
        StringBuilder result = new StringBuilder(name.length());
        for (int i = 0; i < name.length(); i += Character.charCount(name.codePointAt(i))) {
            int c = name.codePointAt(i);
            if (c >= 'A' && c <= 'Z') {
                c += 'a' - 'A';
            } else if (c > 0x7F) {
                c = SMALL.getOrDefault(c, c);
            }
            result.appendCodePoint(c);
        }
        return result.toString();
    }

    static boolean isSign(int c) {
        int low = 0;
        int high = SIGNS.length / 2 - 1;
        while (low <= high) {
            int middle = (low + high) >>> 1;
            if (c < SIGNS[2 * middle]) {
                high = middle - 1;
            } else if (c > SIGNS[2 * middle + 1]) {
                low = middle + 1;
            } else {
                return true;
            }
        }
        return false;
    }

    static boolean isBlank(int c) {
        return c == ' ' || c >= 0x09 && c <= 0x0D || c == 0x85 || c == 0xA0 || c == 0x1680 || c >= 0x2000 && c <= 0x200A
            || c == 0x2028 || c == 0x2029 || c == 0x202F || c == 0x205F || c == 0x3000;
    }

    /** Marks that come along when a name is copied out of Arabic or Hebrew text, and that nobody sees. */
    static String withoutInvisible(String text) {
        if (isAscii(text)) {
            return text;
        }
        StringBuilder result = new StringBuilder(text.length());
        for (int i = 0; i < text.length(); i++) {
            char c = text.charAt(i);
            boolean invisible = c == 0x200B || c == 0x200E || c == 0x200F || c >= 0x202A && c <= 0x202E || c == 0x2060
                || c >= 0x2066 && c <= 0x2069 || c == 0xFEFF;
            if (!invisible) {
                result.append(c);
            }
        }
        return result.toString();
    }
}
