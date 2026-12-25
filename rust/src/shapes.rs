//! Letters stored as finished shapes, which is how many PDF files and old programs keep Arabic, and lines stored
//! from left to right.

use crate::runs;
use crate::signs::{SHAPES_A, SHAPES_B};

#[derive(Clone, Copy, PartialEq)]
enum Form {
    Alone,
    Last,
    First,
    Middle,
}

/// Where a shape stands in its word, from the order of the block FE80 to FEFC.
fn form(c: char) -> Option<Form> {
    const FORMS: [Form; 4] = [Form::Alone, Form::Last, Form::First, Form::Middle];
    /// How many shapes each letter has, from ء to ي. The rest are the pairs of لا.
    const SIZES: [u32; 36] = [
        1, 2, 2, 2, 2, 4, 2, 4, 2, 4, 4, 4, 4, 4, 2, 2, 2, 2, 4, 4, 4, 4, 4, 4, 4, 4, 4, 4, 4, 4,
        4, 4, 4, 2, 2, 4,
    ];
    let mut at = match c {
        '\u{FE80}'..='\u{FEFC}' => u32::from(c) - 0xFE80,
        _ => return None,
    };
    for size in SIZES {
        if at < size {
            return Some(FORMS[at as usize]);
        }
        at -= size;
    }
    Some(FORMS[(at % 2) as usize])
}

pub(crate) fn is_shape(c: char) -> bool {
    matches!(c, '\u{FB50}'..='\u{FD3D}' | '\u{FD50}'..='\u{FDC7}' | '\u{FE70}'..='\u{FEFC}')
}

/// True when the shapes run backwards: words that begin with a last shape and end with a first one.
pub(crate) fn are_backwards(text: &[char]) -> bool {
    let (mut yes, mut no) = (0, 0);
    for (word, _) in runs(
        text,
        |c| matches!(c, '\u{FE80}'..='\u{FEFC}' | '\u{64B}'..='\u{652}'),
    )
    .filter(|(_, matches)| *matches)
    {
        let forms: Vec<Form> = word.iter().filter_map(|&c| form(c)).collect();
        for pair in forms.windows(2) {
            no += u32::from(matches!(
                pair,
                [Form::First | Form::Middle, Form::Middle | Form::Last]
            ));
            yes += u32::from(matches!(
                pair,
                [Form::Last | Form::Middle, Form::Middle | Form::First]
            ));
        }
    }
    yes > no
}

/// Plain letters in reverse: "ةبتكملا" for "المكتبة". No word begins with ة, and none of these ends with it.
pub(crate) fn are_backwards_plain(text: &[char]) -> bool {
    let (mut right, mut wrong, mut sure) = (0, 0, false);
    for (word, matches) in runs(text, |c| matches!(c, '\u{621}'..='\u{652}')) {
        if !matches || word.len() < 3 {
            continue;
        }
        right += u32::from(matches!(
            word,
            [.., 'ة'] | ['ا', 'ل', ..] | ['و' | 'ف' | 'ب' | 'ك', 'ا', 'ل', ..]
        ));
        wrong += u32::from(matches!(word, ['ة', ..] | [.., 'ل', 'ا']));
        sure |= word[0] == 'ة';
    }
    sure && wrong > right * 2
}

/// Lines written from left to right as they look, put back in reading order. Numbers and Latin words keep theirs.
pub(crate) fn turn_lines(text: &[char]) -> Vec<char> {
    let mut out = Vec::with_capacity(text.len());
    for (i, line) in text.split(|&c| c == '\n').enumerate() {
        if i > 0 {
            out.push('\n');
        }
        let start = out.len();
        out.extend(line.iter().rev().map(|&c| mirror(c)));
        turn_back(&mut out[start..]);
    }
    out
}

fn turn_back(line: &mut [char]) {
    let plain = |c: char| {
        c.is_ascii_alphanumeric() || matches!(c, '\u{660}'..='\u{669}' | '\u{6F0}'..='\u{6F9}')
    };
    let mut i = 0;
    while i < line.len() {
        if !plain(line[i]) {
            i += 1;
            continue;
        }
        let run = line[i..]
            .iter()
            .position(|&c| !plain(c) && !".,:/%@_+-".contains(c))
            .map_or(line.len(), |n| i + n);
        // The signs between two numbers belong to them, the ones after the last number do not.
        let end = line[i..run]
            .iter()
            .rposition(|&c| plain(c))
            .map_or(i + 1, |n| i + n + 1);
        line[i..end].reverse();
        i = end;
    }
}

fn mirror(c: char) -> char {
    match c {
        '(' => ')',
        ')' => '(',
        '[' => ']',
        ']' => '[',
        '«' => '»',
        '»' => '«',
        '<' => '>',
        '>' => '<',
        _ => c,
    }
}

/// Shapes to letters. A phrase kept as one sign (ﷺ, ﷻ, ﷽) is typed on purpose and stays; ﷲ among shapes is just a word
/// of the line.
pub(crate) fn letters(text: &[char]) -> Vec<char> {
    let mut out = Vec::with_capacity(text.len());
    for &c in text {
        let made = match c {
            '\u{FDF2}' => "الله",
            '\u{FB50}'..='\u{FDC7}' if is_shape(c) => SHAPES_A[c as usize - 0xFB50],
            '\u{FE70}'..='\u{FEFC}' => SHAPES_B[c as usize - 0xFE70],
            _ => {
                out.push(c);
                continue;
            }
        };
        out.extend(made.chars());
    }
    out
}
