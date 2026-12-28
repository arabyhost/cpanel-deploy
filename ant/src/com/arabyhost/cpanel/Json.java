package com.arabyhost.cpanel;

import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

/** Reads JSON into maps, lists, strings, numbers and booleans. Neither Java nor Ant brings a JSON reader, and this code brings no other library. */
final class Json {

    private final String text;
    private int at;

    private Json(String text) {
        this.text = text;
    }

    /** The value, or null when the text is not JSON. */
    static Object read(String text) {
        Json json = new Json(text);
        try {
            Object value = json.value(0);
            json.space();
            return json.at == text.length() ? value : null;
        } catch (IllegalArgumentException | IndexOutOfBoundsException e) {
            return null;
        }
    }

    private Object value(int depth) {
        space();
        char c = text.charAt(at);
        if (depth > 60) {
            throw new IllegalArgumentException("too deep");
        }
        if (c == '{') {
            Map<String, Object> map = new LinkedHashMap<>();
            at++;
            for (boolean first = true; !ends('}', first); first = false) {
                space();
                String name = string();
                space();
                expect(':');
                map.put(name, value(depth + 1));
            }
            return map;
        }
        if (c == '[') {
            List<Object> list = new ArrayList<>();
            at++;
            for (boolean first = true; !ends(']', first); first = false) {
                list.add(value(depth + 1));
            }
            return list;
        }
        if (c == '"') {
            return string();
        }
        int from = at;
        while (at < text.length() && ",]} \t\r\n".indexOf(text.charAt(at)) < 0) {
            at++;
        }
        String word = text.substring(from, at);
        switch (word) {
            case "null":
                return null;
            case "true":
                return Boolean.TRUE;
            case "false":
                return Boolean.FALSE;
            default:
                return new java.math.BigDecimal(word);
        }
    }

    /** Steps over the comma between two members, or over the closing sign. */
    private boolean ends(char close, boolean first) {
        space();
        if (text.charAt(at) == close) {
            at++;
            return true;
        }
        if (!first) {
            expect(',');
        }
        return false;
    }

    private String string() {
        expect('"');
        StringBuilder value = new StringBuilder();
        for (char c = text.charAt(at++); c != '"'; c = text.charAt(at++)) {
            if (c != '\\') {
                value.append(c);
                continue;
            }
            c = text.charAt(at++);
            if (c == 'u') {
                value.append((char) Integer.parseInt(text.substring(at, at + 4), 16));
                at += 4;
            } else {
                int known = "bfnrt".indexOf(c);
                value.append(known < 0 ? c : "\b\f\n\r\t".charAt(known));
            }
        }
        return value.toString();
    }

    private void expect(char c) {
        if (text.charAt(at++) != c) {
            throw new IllegalArgumentException("not JSON");
        }
    }

    private void space() {
        while (at < text.length() && Character.isWhitespace(text.charAt(at))) {
            at++;
        }
    }
}
