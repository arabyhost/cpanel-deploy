//! cases.json holds what the JavaScript version answers. Both have to agree on the text and on what had happened to it.

use fix_arabic_text::{decode, fix, garble, Step, Table};

fn table(table: Table) -> &'static str {
    match table {
        Table::Win1252 => "win1252",
        Table::Win1256 => "win1256",
        Table::Mac => "mac",
        Table::Dos437 => "dos437",
        Table::Dos850 => "dos850",
        Table::Dos720 => "dos720",
        _ => "iso6",
    }
}

fn name(step: Step) -> String {
    match step {
        Step::Utf8 { read_as } => format!("utf8 {}", table(read_as)),
        Step::OneByte { saved_as, read_as } => format!("{} {}", table(saved_as), table(read_as)),
        other => format!("{other:?}").to_lowercase(),
    }
}

#[test]
fn same_as_javascript() {
    let cases: Vec<serde_json::Value> = serde_json::from_str(include_str!("cases.json")).unwrap();
    assert!(cases.len() > 400);
    let mut wrong = Vec::new();
    for case in &cases {
        let input = case["in"].as_str().unwrap();
        let fixed = fix(input);
        let steps: Vec<String> = fixed.steps.iter().copied().map(name).collect();
        let answer = serde_json::json!({ "in": input, "out": fixed.text, "steps": steps, "guessed": fixed.guessed, "lost": fixed.lost });
        if &answer != case {
            wrong.push(format!("mine {answer}\nJS   {case}"));
        }
    }
    assert!(
        wrong.is_empty(),
        "{} of {} differ:\n{}",
        wrong.len(),
        cases.len(),
        wrong[..wrong.len().min(20)].join("\n")
    );
}

#[test]
fn there_and_back() {
    let text = "الشركة المتحدة للتجارة، القاهرة (مصر)";
    for table in Table::ALL
        .iter()
        .copied()
        .filter(|&table| table != Table::Iso6)
    {
        assert_eq!(fix(&garble(text, table, None)).text, text, "{table}");
        assert_eq!(
            fix(&garble(&garble(text, table, None), Table::Win1252, None)).text,
            text,
            "{table}, twice"
        );
    }
    assert_eq!(
        fix(&garble(text, Table::Win1252, Some(Table::Win1256))).text,
        text
    );
    assert_eq!(
        garble("س 5 你", Table::Win1252, Some(Table::Win1256)),
        "Ó 5 ?"
    );
}

#[test]
fn files() {
    assert_eq!(decode(&[0xC7, 0xE1, 0xD3, 0xE1, 0xC7, 0xE3]), "السلام");
    assert_eq!(decode("\u{FEFF}السلام".as_bytes()), "السلام");
    assert_eq!(decode(&[0xFF, 0xFE, 0x33, 0x06]), "س");
    assert_eq!(decode(&[0xFE, 0xFF, 0x06, 0x33]), "س");
    assert_eq!(decode(&[]), "");
}

#[test]
fn what_happened_in_words() {
    assert_eq!(
        fix("Ø³Ù„Ø§Ù…").steps[0].to_string(),
        "UTF-8 read as Windows-1252"
    );
    assert_eq!(
        fix("ÓáÇã Úáíßã").steps[0].to_string(),
        "Windows-1256 read as Windows-1252"
    );
}

/// Cut and joined in every way, damaged text must never make it panic or run for ever.
#[test]
fn any_input() {
    let cases: Vec<serde_json::Value> = serde_json::from_str(include_str!("cases.json")).unwrap();
    for case in cases.iter().step_by(7) {
        let signs: Vec<char> = case["in"].as_str().unwrap().chars().collect();
        for cut in 0..signs.len() {
            let (a, b) = signs.split_at(cut);
            fix(&a.iter().collect::<String>());
            fix(&b.iter().chain(a).collect::<String>());
        }
    }
    for odd in [
        "\\",
        "\\u",
        "\\u06",
        "%u0",
        "&#",
        "&#x6",
        "&#x6;",
        "&#1599999999;",
        "&;",
        "=?",
        "=?a?b?",
        "=?utf-8?q?=?=",
        "=D8=",
        "=D8=\r\n",
        "%D8%",
        "%D8%8",
        "%D9%B\u{E9}",
        "\u{FEFF}",
        "\0",
    ] {
        fix(odd);
        fix(&format!("Ø³Ù„Ø§Ù… {odd}{odd}"));
    }
    fix(&"\\".repeat(200_000));
}

#[test]
fn long_text() {
    let text = "سارة,القاهرة,250\nplain,row,1\nCafé,Paris,2\n".repeat(3000);
    assert_eq!(fix(&garble(&text, Table::Win1252, None)).text, text);
}
