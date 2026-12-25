package com.arabyhost.spark;

/** RFC 3492, for one label without its xn--. */
final class Punycode {
    private static final String DIGITS = "abcdefghijklmnopqrstuvwxyz0123456789";

    private Punycode() {
    }

    static String encode(String label) {
        int[] signs = label.codePoints().toArray();
        StringBuilder result = new StringBuilder();
        label.codePoints().filter(c -> c < 0x80).forEach(result::appendCodePoint);
        int first = result.length();
        if (first > 0) {
            result.append('-');
        }
        long delta = 0;
        int done = first;
        int n = 0x80;
        int bias = 72;
        while (done < signs.length) {
            int next = Integer.MAX_VALUE;
            for (int sign : signs) {
                next = sign >= n ? Math.min(next, sign) : next;
            }
            delta += (long) (next - n) * (done + 1);
            n = next;
            for (int sign : signs) {
                if (sign < n) {
                    delta++;
                } else if (sign == n) {
                    append(result, delta, bias);
                    bias = bias(delta, done + 1, done == first);
                    delta = 0;
                    done++;
                }
            }
            delta++;
            n++;
        }
        return result.toString();
    }

    /** The label in its own letters, or null when it is no Punycode. */
    static String decode(String label) {
        int hyphen = label.lastIndexOf('-');
        String rest = label.substring(hyphen + 1);
        if (label.length() > 59 || rest.isEmpty() || !label.chars().allMatch(c -> DIGITS.indexOf(c) >= 0 || c == '-' || c == '_')) {
            return null;
        }
        if (rest.indexOf('_') >= 0) {
            return null;
        }
        int[] letters = new int[label.length()];
        int count = 0;
        for (int i = 0; i < hyphen; i++) {
            letters[count++] = label.charAt(i);
        }
        long n = 0x80;
        long i = 0;
        int bias = 72;
        int at = 0;
        while (at < rest.length()) {
            long was = i;
            long weight = 1;
            for (int k = 36;; k += 36) {
                if (at == rest.length()) {
                    return null; // the label ends in the middle of a letter
                }
                int digit = DIGITS.indexOf(rest.charAt(at++));
                i += digit * weight;
                int t = threshold(k, bias);
                if (digit < t) {
                    break;
                }
                weight *= 36 - t;
                if (weight > Integer.MAX_VALUE || i > Integer.MAX_VALUE) {
                    return null;
                }
            }
            bias = bias(i - was, count + 1, was == 0);
            n += i / (count + 1);
            i %= count + 1;
            if (n > Character.MAX_CODE_POINT || n >= Character.MIN_SURROGATE && n <= Character.MAX_SURROGATE) {
                return null;
            }
            System.arraycopy(letters, (int) i, letters, (int) i + 1, count - (int) i);
            letters[(int) i] = (int) n;
            count++;
            i++;
        }
        String result = new String(letters, 0, count);
        return encode(result).equals(label) ? result : null; // xn--example- is no way to write example
    }

    private static void append(StringBuilder result, long delta, int bias) {
        long q = delta;
        for (int k = 36;; k += 36) {
            int t = threshold(k, bias);
            if (q < t) {
                result.append(DIGITS.charAt((int) q));
                return;
            }
            result.append(DIGITS.charAt((int) (t + (q - t) % (36 - t))));
            q = (q - t) / (36 - t);
        }
    }

    private static int threshold(int k, int bias) {
        return Math.min(Math.max(k - bias, 1), 26);
    }

    private static int bias(long delta, int signs, boolean first) {
        long rest = delta / (first ? 700 : 2);
        rest += rest / signs;
        int k = 0;
        while (rest > 455) {
            rest /= 35;
            k += 36;
        }
        return (int) (k + 36 * rest / (rest + 38));
    }
}
