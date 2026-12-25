//! Letters written out in plain signs: HTML, JSON, links and the source of e-mails.
//!
//! Every mark looked for here is ASCII, so the text is read byte by byte and whatever is not a mark is copied as it is.

use crate::{is_arabic, utf8_text, Step, Table};

pub(crate) fn read(text: &str) -> Option<(String, Step)> {
    let bytes = text.as_bytes();
    if any(bytes, arabic_entity) {
        return Some((replace(bytes, entity), Step::Entities));
    }
    if any(bytes, arabic_escape) {
        return Some((unescape(text), Step::Escapes));
    }
    if any(bytes, |s| encoded_word(s).map(|_| ())) {
        let made = headers(bytes);
        if made != text {
            return Some((made, Step::Header));
        }
    }
    if any(bytes, |s| arabic_pair(s, b'%')) {
        if let Some(made) = pairs(bytes, b'%') {
            return Some((made, Step::Percent));
        }
    }
    if any(bytes, |s| arabic_pair(s, b'=')) {
        let joined = replace(bytes, |s| {
            line_end(s.strip_prefix(b"=")?).map(|n| (String::new(), n + 1))
        });
        if let Some(made) = pairs(joined.as_bytes(), b'=') {
            return Some((made, Step::Quoted));
        }
    }
    None
}

// Looking and replacing

fn any(s: &[u8], test: impl Fn(&[u8]) -> Option<()>) -> bool {
    (0..s.len()).any(|i| test(&s[i..]).is_some())
}

/// `with` gives what stands in place of the first bytes, and how many of them it stands for.
fn replace(s: &[u8], with: impl Fn(&[u8]) -> Option<(String, usize)>) -> String {
    let (mut out, mut i) = (Vec::with_capacity(s.len()), 0);
    while i < s.len() {
        match with(&s[i..]) {
            Some((made, length)) => {
                out.extend_from_slice(made.as_bytes());
                i += length;
            }
            None => {
                out.push(s[i]);
                i += 1;
            }
        }
    }
    String::from_utf8_lossy(&out).into_owned()
}

/// How many of the first bytes pass, up to `most`.
fn run(s: &[u8], most: usize, test: impl Fn(u8) -> bool) -> usize {
    s.iter().take(most).take_while(|&&b| test(b)).count()
}

fn number(s: &[u8], radix: u32) -> Option<u32> {
    u32::from_str_radix(std::str::from_utf8(s).ok()?, radix).ok()
}

fn hex(s: &[u8]) -> Option<u32> {
    s.iter().all(u8::is_ascii_hexdigit).then(|| number(s, 16))?
}

/// The length of a line end at the start.
fn line_end(s: &[u8]) -> Option<usize> {
    match s {
        [b'\r', b'\n', ..] => Some(2),
        [b'\n', ..] => Some(1),
        _ => None,
    }
}

// &#1587; and &#x633;

/// `&#x6…`, `&#x06…` or `&#15…` to `&#17…`: an entity that is an Arabic letter.
fn arabic_entity(s: &[u8]) -> Option<()> {
    let s = s.strip_prefix(b"&#")?;
    match s {
        [b'x' | b'X', b'6', ..] | [b'x' | b'X', b'0', b'6', ..] => Some(()),
        [b'1', b'5'..=b'7', a, b, ..] if a.is_ascii_digit() && b.is_ascii_digit() => Some(()),
        _ => None,
    }
}

fn entity(s: &[u8]) -> Option<(String, usize)> {
    let body = s.strip_prefix(b"&")?;
    let end = body.iter().take(10).position(|&b| b == b';')?;
    let sign = match &body[..end] {
        [b'#', b'x' | b'X', digits @ ..] if (2..=6).contains(&digits.len()) => {
            char::from_u32(hex(digits)?)?
        }
        [b'#', digits @ ..]
            if (2..=7).contains(&digits.len()) && digits.iter().all(u8::is_ascii_digit) =>
        {
            char::from_u32(number(digits, 10)?)?
        }
        name => named(name)?,
    };
    (sign != '\0').then(|| (sign.to_string(), end + 2))
}

fn named(name: &[u8]) -> Option<char> {
    Some(match name {
        b"amp" => '&',
        b"lt" => '<',
        b"gt" => '>',
        b"quot" => '"',
        b"apos" => '\'',
        b"nbsp" => '\u{A0}',
        b"laquo" => '«',
        b"raquo" => '»',
        b"zwnj" => '\u{200C}',
        b"zwj" => '\u{200D}',
        b"rlm" => '\u{200F}',
        b"lrm" => '\u{200E}',
        b"hellip" => '…',
        b"ndash" => '–',
        b"mdash" => '—',
        _ => return None,
    })
}

// \u0633 and %u0633

/// JSON inside JSON inside JSON doubles its slashes every time. A limit keeps a page of slashes from taking for ever.
const SLASHES: usize = 64;

/// The length of `\u`, `\\u` or `%u` at the start.
fn escape_mark(s: &[u8]) -> Option<usize> {
    let slashes = if s.first() == Some(&b'%') {
        1
    } else {
        run(s, SLASHES, |b| b == b'\\')
    };
    (slashes > 0 && matches!(s.get(slashes), Some(b'u' | b'U'))).then_some(slashes + 1)
}

/// An escape that is an Arabic letter or one of its shapes.
fn arabic_escape(s: &[u8]) -> Option<()> {
    let s = &s[escape_mark(s)?..];
    match s {
        [b'0', b'6', a, b, ..] | [b'6', a, b, ..] if hex(&[*a, *b]).is_some() => Some(()),
        [b'f' | b'F', b'b' | b'd' | b'e' | b'B' | b'D' | b'E', a, b, ..]
            if hex(&[*a, *b]).is_some() =>
        {
            Some(())
        }
        _ => None,
    }
}

/// One `\u0633`, `\u{0633}` or `%u0633`, with its length.
fn escape(s: &[u8]) -> Option<(u16, usize)> {
    let mark = escape_mark(s)?;
    // Only a small u starts an escape.
    if s[mark - 1] != b'u' {
        return None;
    }
    let open = usize::from(s.get(mark) == Some(&b'{'));
    let start = mark + open;
    let unit = hex(s.get(start..start + 4)?)?;
    Some((
        unit as u16,
        start + 4 + usize::from(s.get(start + 4) == Some(&b'}')),
    ))
}

fn unescape(text: &str) -> String {
    let (s, mut units, mut i) = (text.as_bytes(), Vec::with_capacity(text.len()), 0);
    while i < s.len() {
        if let Some((unit, length)) = escape(&s[i..]) {
            // An emoji is two of these, so they are put together only at the end.
            units.push(unit);
            i += length;
        } else {
            let end = (i + 1..s.len())
                .find(|&end| text.is_char_boundary(end))
                .unwrap_or(s.len());
            units.extend(text[i..end].encode_utf16());
            i = end;
        }
    }
    let made = String::from_utf16_lossy(&units);
    // \/ and \" lose their slash, and \n is a new line.
    let made = replace(made.as_bytes(), |s| {
        let slashes = run(s, SLASHES, |b| b == b'\\');
        match s.get(slashes) {
            Some(&sign @ (b'/' | b'"')) if slashes > 0 => {
                Some((char::from(sign).to_string(), slashes + 1))
            }
            _ => None,
        }
    });
    replace(made.as_bytes(), |s| match s {
        [b'\\', b'n', ..] => Some(("\n".to_owned(), 2)),
        [b'\\', b'r', b'n', ..] => Some(("\n".to_owned(), 3)),
        _ => None,
    })
}

// =?utf-8?B?…?=

/// The name of the table and the way of `=?utf-8?B?`, with its length.
fn encoded_word(s: &[u8]) -> Option<(&[u8], u8, usize)> {
    let s = s.strip_prefix(b"=?")?;
    let name = run(s, usize::MAX, |b| {
        b.is_ascii_alphanumeric() || b == b'_' || b == b'-'
    });
    match &s[name..] {
        [b'?', way @ (b'b' | b'B' | b'q' | b'Q'), b'?', ..] if name > 0 => {
            Some((&s[..name], way.to_ascii_lowercase(), name + 5))
        }
        _ => None,
    }
}

fn headers(s: &[u8]) -> String {
    // The space between two of them is only there to break the line.
    let joined = replace(s, |s| {
        let after = s.strip_prefix(b"?=")?;
        let spaces = run(after, usize::MAX, |b| b.is_ascii_whitespace() || b == 11);
        (spaces > 0 && after[spaces..].starts_with(b"=?")).then(|| ("?==?".to_owned(), spaces + 4))
    });
    replace(joined.as_bytes(), |s| {
        let (name, way, start) = encoded_word(s)?;
        let length = run(&s[start..], usize::MAX, |b| b != b'?');
        s[start + length..].starts_with(b"?=").then_some(())?;
        let body = &s[start..start + length];
        let bytes = if way == b'b' {
            base64(body)?
        } else {
            quoted(body)
        };
        let made = if name.eq_ignore_ascii_case(b"windows-1256") {
            Table::Win1256.text(&bytes)
        } else {
            utf8_text(&bytes)?
        };
        Some((made, start + length + 2))
    })
}

fn quoted(body: &[u8]) -> Vec<u8> {
    let (mut out, mut i) = (Vec::with_capacity(body.len()), 0);
    while i < body.len() {
        let byte = if body[i] == b'=' {
            body.get(i + 1..i + 3).and_then(hex)
        } else {
            None
        };
        out.push(
            byte.map_or(if body[i] == b'_' { b' ' } else { body[i] }, |byte| {
                byte as u8
            }),
        );
        i += if byte.is_some() { 3 } else { 1 };
    }
    out
}

fn base64(body: &[u8]) -> Option<Vec<u8>> {
    let mut signs: Vec<u8> = body
        .iter()
        .copied()
        .filter(|b| !b.is_ascii_whitespace())
        .collect();
    while signs.last() == Some(&b'=') {
        signs.pop();
    }
    if signs.len() % 4 == 1 {
        return None;
    }
    let (mut out, mut bits, mut held) = (Vec::with_capacity(signs.len()), 0u32, 0);
    for sign in signs {
        let value = match sign {
            b'A'..=b'Z' => sign - b'A',
            b'a'..=b'z' => sign - b'a' + 26,
            b'0'..=b'9' => sign - b'0' + 52,
            b'+' => 62,
            b'/' => 63,
            _ => return None,
        };
        bits = bits << 6 | u32::from(value);
        held += 6;
        if held >= 8 {
            held -= 8;
            out.push((bits >> held) as u8);
        }
    }
    Some(out)
}

// %D8%B3 and =D8=B3

fn pair(s: &[u8], mark: u8) -> Option<u8> {
    (s.first() == Some(&mark)).then(|| hex(s.get(1..3)?).map(|byte| byte as u8))?
}

/// `%D8%8…` to `%D9%B…`: two bytes that are an Arabic letter. In e-mails a line may end between them.
fn arabic_pair(s: &[u8], mark: u8) -> Option<()> {
    pair(s, mark).filter(|byte| matches!(byte, 0xD8 | 0xD9))?;
    let mut after = &s[3..];
    if mark == b'=' {
        // "=D8=\r\n=B3"
        if let Some(n) = after.strip_prefix(b"=").and_then(line_end) {
            after = &after[1 + n..];
        }
    }
    matches!(after, [first, b'8' | b'9' | b'a' | b'b' | b'A' | b'B', ..] if *first == mark)
        .then_some(())
}

/// Every run of pairs that is good UTF-8, when at least one of them holds Arabic.
fn pairs(s: &[u8], mark: u8) -> Option<String> {
    let done = std::cell::Cell::new(false);
    let made = replace(s, |s| {
        let bytes: Vec<u8> = s
            .chunks_exact(3)
            .map_while(|three| pair(three, mark))
            .collect();
        if bytes.is_empty() {
            return None;
        }
        let made = match utf8_text(&bytes) {
            Some(made) => {
                done.set(done.get() || made.chars().any(is_arabic));
                made
            }
            None => String::from_utf8_lossy(&s[..bytes.len() * 3]).into_owned(),
        };
        Some((made, bytes.len() * 3))
    });
    done.get().then_some(made)
}
