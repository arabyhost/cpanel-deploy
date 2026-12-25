package com.arabyhost.spark;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.junit.jupiter.api.Assertions.assertTrue;

import java.io.BufferedReader;
import java.io.InputStreamReader;
import java.nio.charset.StandardCharsets;
import java.util.ArrayList;
import java.util.Collections;
import java.util.List;
import java.util.regex.Matcher;
import java.util.regex.Pattern;
import java.util.stream.Collectors;
import org.junit.jupiter.api.Test;

class DomainNamesTest {
    @Test
    void findsTheDomainInWhatPeoplePaste() {
        for (String text : new String[] {"https://www.Example.com:443/a?b", "sales@example.com", "mailto:sales@example.com", "example.com.",
            "example.com:8080", "//example.com/a", " example.com ", "\u200fexample.com\u200f", "https://user:pw@example.com/", "EXAMPLE.com"}) {
            String expected = text.startsWith("//") ? null : "example.com";
            assertEquals(expected, DomainNames.from(text), text);
        }
        assertEquals("shop.example.co.uk", DomainNames.from("https://shop.example.co.uk/"));
        for (String text : new String[] {"hello", "", " ", "@", ":", "http://", "http://localhost/", "192.168.1.10", "http://[::1]/", "a@", "https:///a"}) {
            assertNull(DomainNames.from(text), text);
        }
    }

    @Test
    void cutsANameToWhatSomebodyCanRegister() {
        assertEquals("example.co.uk", DomainNames.registrable("https://www.shop.example.co.uk/cart"));
        assertEquals("example.com.eg", DomainNames.registrable("info@mail.example.com.eg"));
        assertEquals("example.com", DomainNames.registrable("_dmarc.example.com"));
        assertEquals("arabyhost.github.io", DomainNames.registrable("https://arabyhost.github.io/tools/"));
        assertEquals("github.io", DomainNames.registry("https://arabyhost.github.io/tools/"));
        assertEquals("www.com", DomainNames.registrable("http://www.com/"));
        assertEquals("www.co.uk", DomainNames.registrable("http://www.co.uk/"));
        assertNull(DomainNames.registrable("co.uk"));
        assertEquals("co.uk", DomainNames.suffix("https://www.example.co.uk/"));
        assertEquals("github.io", DomainNames.suffix("arabyhost.github.io"));
        assertEquals("co.uk", DomainNames.suffix("co.uk"));
        assertEquals("مثال.السعودية", DomainNames.registrable("https://متجر.مثال.السعودية/"));
        assertEquals("xn--mgbh0fb.xn--mgberp4a5d4ar", DomainNames.registrable("www.xn--mgbh0fb.xn--mgberp4a5d4ar"));
    }

    /** The test cases of the list itself. They want nothing for a name that begins with a dot; here a dot at either end is dropped. */
    @Test
    void agreesWithTheTestsOfThePublicSuffixList() {
        Pattern call = Pattern.compile("^checkPublicSuffix\\((null|'[^']*'), (null|'[^']*')\\);");
        int count = 0;
        for (String line : lines("test_psl.txt")) {
            Matcher match = call.matcher(line);
            if (match.find() && !match.group(1).startsWith("'.")) {
                assertEquals(value(match.group(2)), DomainNames.registrable(value(match.group(1))), line);
                count++;
            }
        }
        assertTrue(count > 60, count + " cases");
    }

    /** 7,000 random names and links. The answers come from Python, whose Punycode codec was written apart from this one. */
    @Test
    void agreesWithPython() {
        List<String> wrong = new ArrayList<>();
        int domains = 0;
        for (String line : lines("cases.tsv")) {
            String[] parts = line.split("\t", -1);
            String written = unescape(parts[1]);
            String expected = unescape(parts[2]);
            String got = parts[0].equals("from") ? DomainNames.from(written)
                : parts[0].equals("ascii") ? DomainNames.ascii(written)
                : parts[0].equals("unicode") ? DomainNames.unicode(written) : DomainNames.arabCountry(written);
            got = got == null ? "-" : got;
            domains += parts[0].equals("from") && !got.equals("-") ? 1 : 0;
            if (!got.equals(expected)) {
                wrong.add(line + " | got " + got);
            }
        }
        assertEquals(Collections.emptyList(), wrong.stream().limit(20).collect(Collectors.toList()), wrong.size() + " differ");
        assertTrue(domains > 1500, domains + " domains");
    }

    @Test
    void writesANameBothWays() {
        assertEquals("xn--mgbh0fb.xn--wgbh1c", DomainNames.ascii("مثال.مصر"));
        assertEquals("مثال.مصر", DomainNames.unicode("XN--mgbh0fb.xn--wgbh1c"));
        assertEquals("xn--bcher-kva.de", DomainNames.ascii("BÜCHER.de"));
        assertEquals("xn--r8jz45g.jp", DomainNames.ascii("例え。JP"));
        assertEquals("xn--zz.com", DomainNames.unicode("xn--zz.com"));
        assertEquals("xn--example-.com", DomainNames.unicode("xn--example-.com"));
    }

    @Test
    void saysWhatIsWrong() {
        String[][] names = {
            {"example.com", null}, {"مثال.السعودية", null}, {"_dmarc.example.com", null},
            {"", "it is empty"}, {"localhost", "there is no dot in it"}, {"a..com", "a dot has nothing on one side"},
            {"my shop.com", "\" \" is not allowed in a name"}, {"-shop.com", "\"-shop\" begins or ends with a hyphen"},
            {"shop!.com", "\"!\" is not allowed in a name"}, {"a\u0000.com", "\"\u0000\" is not allowed in a name"},
            {"😀.com", "\"😀\" is not allowed in a name"}, {"192.168.1.10", "it ends with a number"},
            {"xn--zz.com", "\"xn--zz\" does not stand for any letters"}, {repeat("a", 63) + ".com", null},
            {repeat("a", 64) + ".com", "\"" + repeat("a", 64) + "\" is longer than 63 letters in DNS"},
            {repeat("abcdefghi.", 26) + "com", "it is longer than 253 letters in DNS"}};
        for (String[] name : names) {
            assertEquals(name[1], DomainNames.problem(name[0]), name[0]);
        }
    }

    @Test
    void knowsTheArabEndings() {
        assertEquals("EG", DomainNames.arabCountry("bank.com.eg"));
        assertEquals("EG", DomainNames.arabCountry("موقع.وزارة-الاتصالات.مصر"));
        assertEquals("SA", DomainNames.arabCountry("XN--MGBH0FB.XN--MGBERP4A5D4AR"));
        assertNull(DomainNames.arabCountry("example.com"));
        assertNull(DomainNames.arabCountry("eg"));
    }

    @Test
    void givesNothingForNothing() {
        for (Rule rule : Rule.values()) {
            assertNull(rule.apply(null), rule.sqlName());
        }
    }

    private static String repeat(String text, int times) {
        return String.join("", Collections.nCopies(times, text));
    }

    private static String value(String text) {
        return text.equals("null") ? null : text.substring(1, text.length() - 1);
    }

    /** The file is in the text format of COPY. */
    private static String unescape(String text) {
        StringBuilder result = new StringBuilder();
        for (int i = 0; i < text.length(); i++) {
            char c = text.charAt(i);
            if (c == '\\') {
                char next = text.charAt(++i);
                int at = "bfnrtv".indexOf(next);
                c = at < 0 ? next : "\b\f\n\r\t\u000b".charAt(at);
            }
            result.append(c);
        }
        return result.toString();
    }

    private static List<String> lines(String name) {
        InputStreamReader file = new InputStreamReader(DomainNamesTest.class.getResourceAsStream("/" + name), StandardCharsets.UTF_8);
        return new BufferedReader(file).lines().collect(Collectors.toList());
    }
}
