use crate::signs::UPPER;
use std::fmt;
use std::sync::OnceLock;

/// A one-byte table that text is saved with, or read with by mistake.
#[derive(Clone, Copy, Debug, PartialEq, Eq, Hash)]
#[non_exhaustive]
pub enum Table {
    /// Windows-1252, Western Europe
    Win1252,
    /// Windows-1256, Arabic
    Win1256,
    /// Mac Roman
    Mac,
    /// CP437, the DOS window of an English Windows
    Dos437,
    /// CP850, Western Europe
    Dos850,
    /// CP720, Arabic
    Dos720,
    /// ISO-8859-6, Arabic
    Iso6,
}

struct Signs {
    /// Bytes 80 to FF. `\0` is an unused byte.
    upper: Vec<char>,
    /// The other way round, sorted by sign.
    bytes: Vec<(char, u8)>,
}

impl Table {
    /// Every table, in the order they are tried.
    pub const ALL: &'static [Table] = &[
        Table::Win1252,
        Table::Win1256,
        Table::Mac,
        Table::Dos437,
        Table::Dos850,
        Table::Dos720,
        Table::Iso6,
    ];

    fn signs(self) -> &'static Signs {
        static ALL: OnceLock<Vec<Signs>> = OnceLock::new();
        let all = ALL.get_or_init(|| {
            let signs = |text: &&str| {
                let upper: Vec<char> = text.chars().collect();
                let mut bytes: Vec<(char, u8)> = upper
                    .iter()
                    .copied()
                    .zip(128..=255)
                    .filter(|(sign, _)| *sign != '\0')
                    .collect();
                bytes.sort_unstable();
                Signs { upper, bytes }
            };
            UPPER.iter().map(signs).collect()
        });
        &all[self as usize]
    }

    /// The byte 80 or above that a sign stands for.
    pub(crate) fn byte(self, sign: char) -> Option<u8> {
        let bytes = &self.signs().bytes;
        bytes
            .binary_search_by_key(&sign, |&(sign, _)| sign)
            .ok()
            .map(|at| bytes[at].1)
    }

    /// The sign of a byte 80 or above. Nothing for an unused one.
    pub(crate) fn sign(self, byte: u8) -> Option<char> {
        Some(self.signs().upper[usize::from(byte) - 128]).filter(|&sign| sign != '\0')
    }

    /// Bytes read with this table.
    pub(crate) fn text(self, bytes: &[u8]) -> String {
        let upper = &self.signs().upper;
        bytes
            .iter()
            .map(|&b| {
                if b.is_ascii() {
                    char::from(b)
                } else {
                    upper[usize::from(b) - 128]
                }
            })
            .collect()
    }
}

impl fmt::Display for Table {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        f.write_str(match self {
            Table::Win1252 => "Windows-1252",
            Table::Win1256 => "Windows-1256",
            Table::Mac => "Mac Roman",
            Table::Dos437 => "CP437",
            Table::Dos850 => "CP850",
            Table::Dos720 => "CP720",
            Table::Iso6 => "ISO-8859-6",
        })
    }
}

/// What a repaired sign may be: Arabic, its marks and shapes, emoji, or a sign from the tables themselves (damaged twice).
pub(crate) fn is_expected(c: char) -> bool {
    match c {
        '\u{60C}'..='\u{60F}'
        | '\u{61B}'..='\u{6FF}'
        | '\u{2000}'..='\u{206F}'
        | '\u{20A0}'..='\u{20CF}' => true,
        '\u{2190}'..='\u{22FF}'
        | '\u{2500}'..='\u{25FF}'
        | '\u{2600}'..='\u{27BF}'
        | '\u{FB50}'..='\u{FDFF}' => true,
        '\u{FE0F}' | '\u{FE70}'..='\u{FEFF}' | '\u{FFFD}' | '\u{1F000}'..='\u{1FAFF}' => true,
        _ => !c.is_ascii() && Table::ALL.iter().any(|table| table.byte(c).is_some()),
    }
}
