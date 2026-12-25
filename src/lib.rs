#![doc = include_str!("../README.md")]
#![doc(html_logo_url = "https://arabyhost.com/icon-512.png")]
#![forbid(unsafe_code)]
#![warn(missing_docs)]

mod shapes;
mod signs;
mod table;
mod written;

use shapes::{is_shape, letters};
use std::fmt;
pub use table::Table;

/// What happened to a piece of text.
#[derive(Clone, Copy, Debug, PartialEq, Eq, Hash)]
#[non_exhaustive]
pub enum Step {
    /// UTF-8 read with a one-byte table.
    Utf8 {
        /// The table it was read with by mistake.
        read_as: Table,
    },
    /// One-byte Arabic read as a Western table.
    OneByte {
        /// [`Table::Win1256`] or [`Table::Iso6`].
        saved_as: Table,
        /// The table it was read with by mistake.
        read_as: Table,
    },
    /// Written as `&#1587;`.
    Entities,
    /// Written as `\u0633` or `%u0633`.
    Escapes,
    /// Written as `%D8%B3`, the way links are.
    Percent,
    /// Written as `=D8=B3`, the way the source of e-mails is.
    Quoted,
    /// Written as `=?utf-8?B?…?=`, the way the subject of an e-mail is.
    Header,
    /// Ready-made letter shapes, as copied from many PDF files.
    Shapes,
    /// Stored from left to right.
    Reversed,
}

impl fmt::Display for Step {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        match self {
            Step::Utf8 { read_as } => write!(f, "UTF-8 read as {read_as}"),
            Step::OneByte { saved_as, read_as } => write!(f, "{saved_as} read as {read_as}"),
            Step::Entities => f.write_str("HTML entities"),
            Step::Escapes => f.write_str("JSON escapes"),
            Step::Percent => f.write_str("percent signs of a link"),
            Step::Quoted => f.write_str("quoted-printable e-mail text"),
            Step::Header => f.write_str("encoded e-mail header"),
            Step::Shapes => f.write_str("ready-made letter shapes"),
            Step::Reversed => f.write_str("stored from left to right"),
        }
    }
}

/// A repaired text, with what had happened to it.
#[derive(Clone, Debug, PartialEq, Eq)]
#[non_exhaustive]
pub struct Fixed {
    /// The text as it was before the damage.
    pub text: String,
    /// What had happened, in the order it was undone. Empty means there was nothing to repair.
    pub steps: Vec<Step>,
    /// Letters whose second byte was missing and that were put back by what fits best (ف, ح).
    pub guessed: usize,
    /// What no tool can bring back: runs of `???` and the replacement character.
    pub lost: usize,
}

/// The text as it was, with what had happened to it.
///
/// Good text beside the damage stays as it is, and so does good text on its own.
///
/// ```
/// use fix_arabic_text::{fix, Step, Table};
///
/// let fixed = fix("Ø§Ù„Ø³Ù„Ø§Ù… Ø¹Ù„ÙŠÙƒÙ…");
/// assert_eq!(fixed.text, "السلام عليكم");
/// assert_eq!(fixed.steps, [Step::Utf8 { read_as: Table::Win1252 }]);
///
/// assert!(fix("Café à Paris").steps.is_empty());
/// ```
pub fn fix(input: &str) -> Fixed {
    let mut fixed = Fixed {
        text: input.to_owned(),
        steps: Vec::new(),
        guessed: 0,
        lost: 0,
    };
    // Text can be damaged several times over, so every round undoes one step.
    for _ in 0..6 {
        match repair(&fixed.text) {
            Some(next) if next.text != fixed.text => {
                fixed.text = next.text;
                fixed.steps.push(next.step);
                fixed.guessed += next.guessed;
            }
            _ => break,
        }
    }
    fixed.lost = lost(&fixed.text);
    fixed
}

/// A file as text: UTF-16 or UTF-8 when it is that, and Windows-1256, the old Arabic table, when it isn't.
///
/// Damage inside the text is left for [`fix`].
///
/// ```
/// let old_subtitles = [0xC7, 0xE1, 0xD3, 0xE1, 0xC7, 0xE3];
/// assert_eq!(fix_arabic_text::decode(&old_subtitles), "السلام");
/// ```
pub fn decode(bytes: &[u8]) -> String {
    let wide = |join: fn([u8; 2]) -> u16| {
        let units: Vec<u16> = bytes[2..]
            .chunks_exact(2)
            .map(|pair| join([pair[0], pair[1]]))
            .collect();
        String::from_utf16_lossy(&units)
    };
    match bytes {
        [0xFF, 0xFE, ..] => wide(u16::from_le_bytes),
        [0xFE, 0xFF, ..] => wide(u16::from_be_bytes),
        _ => utf8_text(bytes).unwrap_or_else(|| Table::Win1256.text(bytes)),
    }
}

/// The other direction, for tests: how a text looks after its bytes were read with the wrong table.
///
/// `saved_as` is the table the text was saved with, or `None` for UTF-8. A sign that table lacks becomes `?`.
///
/// ```
/// use fix_arabic_text::{garble, Table};
///
/// assert_eq!(garble("سلام", Table::Win1252, None), "Ø³Ù„Ø§Ù…");
/// assert_eq!(garble("سلام", Table::Win1252, Some(Table::Win1256)), "ÓáÇã");
/// ```
pub fn garble(text: &str, read_as: Table, saved_as: Option<Table>) -> String {
    match saved_as {
        None => read_as.text(text.as_bytes()),
        Some(table) => {
            let bytes: Vec<u8> = text
                .chars()
                .map(|c| {
                    if c.is_ascii() {
                        c as u8
                    } else {
                        table.byte(c).unwrap_or(b'?')
                    }
                })
                .collect();
            read_as.text(&bytes)
        }
    }
}

struct Repair {
    text: String,
    step: Step,
    guessed: usize,
}

/// One round: the last thing that happened to the text, undone.
fn repair(text: &str) -> Option<Repair> {
    if let Some((plain, step)) = written::read(text).filter(|(plain, _)| plain != text) {
        return Some(Repair {
            text: plain,
            step,
            guessed: 0,
        });
    }

    let signs: Vec<char> = text.chars().collect();
    let mut best: Option<(f64, Repair)> = None;
    let mut consider = |score: f64, made: Vec<char>, step: Step, guessed: usize| {
        if best.as_ref().map_or(true, |(top, _)| score > *top) {
            best = Some((
                score,
                Repair {
                    text: made.into_iter().collect(),
                    step,
                    guessed,
                },
            ));
        }
    };
    let mut found = false;
    for read_as in [
        Table::Win1252,
        Table::Win1256,
        Table::Mac,
        Table::Dos437,
        Table::Dos850,
        Table::Dos720,
    ] {
        if let Some((made, guessed, used)) = utf8(&signs, read_as) {
            // No letters yet can still be right: it was damaged more than once, and the next round goes on.
            let gained = made.iter().any(|&c| is_arabic(c) || is_shape(c));
            found = true;
            consider(
                used as f64 - guessed as f64 + if gained { 1.0 } else { 0.0 },
                made,
                Step::Utf8 { read_as },
                guessed,
            );
        }
    }
    if !found {
        for read_as in [Table::Win1252, Table::Mac] {
            for saved_as in [Table::Win1256, Table::Iso6] {
                if let Some((made, left)) = one_byte(&signs, saved_as, read_as) {
                    let usual = if saved_as == Table::Win1256 { 0.4 } else { 0.0 };
                    consider(
                        likely(&made) - left as f64 * 2.0 + usual,
                        made,
                        Step::OneByte { saved_as, read_as },
                        0,
                    );
                }
            }
        }
    }
    if let Some((_, repair)) = best {
        return Some(repair);
    }

    let (made, step) = if signs.iter().any(|&c| is_shape(c)) {
        if shapes::are_backwards(&signs) {
            (letters(&shapes::turn_lines(&signs)), Step::Reversed)
        } else {
            (letters(&signs), Step::Shapes)
        }
    } else if shapes::are_backwards_plain(&signs) {
        (shapes::turn_lines(&signs), Step::Reversed)
    } else {
        return None;
    };
    Some(Repair {
        text: made.into_iter().collect(),
        step,
        guessed: 0,
    })
}

/// UTF-8 read with a one-byte table. Only whole, valid sequences are put back, so good text beside the signs stays
/// as it is. A word has to be made of nothing else: "فقط،" is not one of them.
fn utf8(text: &[char], table: Table) -> Option<(Vec<char>, usize, usize)> {
    // These two tables hold Arabic letters themselves, so one letter that doesn't fit means it is real text.
    let arabic_table = matches!(table, Table::Win1256 | Table::Dos720);
    let (mut out, mut guessed, mut hits, mut longest) =
        (Vec::with_capacity(text.len()), 0, 0, 0usize);
    for (run, high) in runs(text, |c| !c.is_ascii()) {
        if !high {
            out.extend_from_slice(run);
            continue;
        }
        let bytes: Vec<u8> = run.iter().map(|&c| table.byte(c).unwrap_or(0)).collect();
        let (mut made, mut good, mut used, mut bad, mut filled, mut i) =
            (Vec::with_capacity(run.len()), 0usize, 0, 0, 0, 0);
        while i < bytes.len() {
            if let Some((sign, size)) = sequence(&bytes[i..]) {
                made.push(sign);
                good += 1;
                used += size;
                i += size;
                continue;
            }
            // The second byte of ف (81) and of ح (AD) has no visible sign, and is often lost when text is copied.
            match bytes[i] {
                0xD9 => made.push('ف'),
                0xD8 => made.push('ح'),
                _ => made.push(run[i]),
            }
            if matches!(bytes[i], 0xD8 | 0xD9) {
                filled += 1;
            } else {
                bad += 1;
            }
            i += 1;
        }
        if good == 0 || bad * 2 > used || (arabic_table && (bad > 0 || filled > good)) {
            out.extend_from_slice(run);
            continue;
        }
        hits += used;
        longest = longest.max(good);
        guessed += filled;
        out.append(&mut made);
    }
    // A lone "ط،" in good text looks like one damaged letter, and a few signs can fit by chance.
    if hits == 0 || (arabic_table && longest < 2) || hits * 2 < foreign(text) {
        return None;
    }
    Some((out, guessed, hits))
}

/// The sign that the first bytes spell in UTF-8, with their number, when it is one that a repaired text can hold.
fn sequence(bytes: &[u8]) -> Option<(char, usize)> {
    let (size, mask) = match bytes[0] {
        0xC2..=0xDF => (2, 31),
        0xE0..=0xEF => (3, 15),
        0xF0..=0xF4 => (4, 7),
        _ => return None,
    };
    let point = bytes.get(1..size)?.iter().try_fold(
        u32::from(bytes[0] & mask),
        |point, &byte| match byte {
            0x80..=0xBF => Some(point << 6 | u32::from(byte & 63)),
            _ => None,
        },
    )?;
    char::from_u32(point)
        .filter(|&sign| table::is_expected(sign))
        .map(|sign| (sign, size))
}

/// One-byte Arabic read as a Western table: "ÇáÓáÇã". Gives the text and how many signs were left.
fn one_byte(text: &[char], saved_as: Table, read_as: Table) -> Option<(Vec<char>, usize)> {
    // In Arabic text with « » or » signs, the signs are the only thing that fits.
    if text.iter().filter(|&&c| is_arabic(c)).count() >= foreign(text) {
        return None;
    }
    let (mut out, mut hits, mut left) = (Vec::with_capacity(text.len()), 0, 0);
    for (run, high) in runs(text, |c| !c.is_ascii()) {
        let made: Option<Vec<char>> = if high {
            run.iter()
                .map(|&c| read_as.byte(c).and_then(|b| saved_as.sign(b)))
                .collect()
        } else {
            None
        };
        match made {
            Some(made) => {
                hits += made.iter().filter(|&&c| is_arabic(c)).count();
                out.extend(made);
            }
            None => {
                left += if high { width(run) } else { 0 };
                out.extend_from_slice(run);
            }
        }
    }
    // French and Spanish have such letters too, but always beside plain ones: "déjà", never whole words of them.
    let (mut words, mut whole) = (0, 0);
    for (word, matches) in runs(text, |c| c.is_ascii_alphabetic() || !c.is_ascii()) {
        if matches && width(word) > 1 && word.iter().any(|c| !c.is_ascii()) {
            words += 1;
            whole += usize::from(!word.iter().any(char::is_ascii_alphabetic));
        }
    }
    (hits >= 2 && whole > 0 && whole * 2 >= words).then_some((out, left))
}

fn lost(text: &str) -> usize {
    let signs: Vec<char> = text.chars().collect();
    let gone = runs(&signs, |c| c == '\u{FFFD}')
        .filter(|(_, matches)| *matches)
        .count();
    gone + runs(&signs, |c| c == '?')
        .filter(|(run, matches)| *matches && run.len() > 2)
        .count()
}

/// Signs that are neither plain nor Arabic.
fn foreign(text: &[char]) -> usize {
    text.iter()
        .filter(|&&c| !c.is_ascii() && !('\u{600}'..='\u{6FF}').contains(&c))
        .map(|c| c.len_utf16())
        .sum()
}

/// How usual the letters are in Arabic. Tells two readings of the same bytes apart.
fn likely(text: &[char]) -> f64 {
    let (mut count, mut sum) = (0u32, 0.0);
    for &c in text
        .iter()
        .filter(|c| matches!(c, '\u{621}'..='\u{652}' | '\u{671}'..='\u{6D3}'))
    {
        count += 1;
        sum += (common(c) / 1000.0).ln();
    }
    let western = text.iter().filter(|c| matches!(c, 'À'..='ÿ')).count() as f64;
    let count = f64::from(count.max(1));
    (sum - 4.0 * western) / count + 2.0 * (articles(text) as f64 / count)
}

/// Words that begin with ال, with or without a joined و, ف, ب or ك.
fn articles(text: &[char]) -> usize {
    let end = |at: usize| {
        let word = text.get(at..)?;
        match word {
            ['و' | 'ف' | 'ب' | 'ك', 'ا', 'ل', ..] => Some(at + 3),
            ['ا', 'ل', ..] => Some(at + 2),
            _ => None,
        }
    };
    let (mut found, mut i) = (0, 0);
    while i < text.len() {
        let next = if i == 0 { end(0) } else { None };
        let letter = matches!(text[i], '\u{621}'..='\u{64A}');
        match next.or_else(|| if letter { None } else { end(i + 1) }) {
            Some(at) => {
                found += 1;
                i = at;
            }
            None => i += 1,
        }
    }
    found
}

/// How often each letter comes in Arabic, per thousand.
fn common(c: char) -> f64 {
    match c {
        'ا' => 150.0,
        'ل' => 115.0,
        'ي' => 80.0,
        'م' => 65.0,
        'ن' | 'و' => 60.0,
        'ر' | 'ت' => 50.0,
        'ب' => 40.0,
        'ة' => 38.0,
        'ع' => 35.0,
        'د' => 32.0,
        'س' => 30.0,
        'ف' | 'ه' => 28.0,
        'ك' | 'أ' | 'ق' => 22.0,
        'ح' => 20.0,
        'ج' => 15.0,
        'ش' => 12.0,
        'ص' | 'ى' => 11.0,
        'خ' | 'إ' | 'ط' => 9.0,
        'ز' => 7.0,
        'ض' | 'ث' => 6.0,
        'ذ' => 5.0,
        'غ' | 'ئ' | 'ء' => 4.0,
        'آ' | 'ظ' | 'ؤ' => 2.0,
        '\u{64B}'..='\u{652}' => 1.0,
        _ => 0.05,
    }
}

pub(crate) fn is_arabic(c: char) -> bool {
    matches!(c, '\u{621}'..='\u{64A}' | '\u{671}'..='\u{6D3}')
}

/// UTF-16 units, the way the JavaScript version counts.
fn width(text: &[char]) -> usize {
    text.iter().map(|c| c.len_utf16()).sum()
}

/// The text cut into stretches that match and stretches that don't.
pub(crate) fn runs<'a>(
    text: &'a [char],
    test: impl Fn(char) -> bool + 'a,
) -> impl Iterator<Item = (&'a [char], bool)> + 'a {
    let mut rest = text;
    std::iter::from_fn(move || {
        let matches = test(*rest.first()?);
        let end = rest
            .iter()
            .position(|&c| test(c) != matches)
            .unwrap_or(rest.len());
        let (run, after) = rest.split_at(end);
        rest = after;
        Some((run, matches))
    })
}

/// Bytes as UTF-8, or nothing when they are something else. A byte order mark is left out.
pub(crate) fn utf8_text(bytes: &[u8]) -> Option<String> {
    let body = bytes.strip_prefix(&[0xEF, 0xBB, 0xBF]).unwrap_or(bytes);
    std::str::from_utf8(body).ok().map(str::to_owned)
}
