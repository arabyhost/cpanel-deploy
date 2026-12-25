//! `fix-arabic-text [file]` prints a file with its Arabic repaired. What had happened to it goes to stderr, so the
//! output can be sent to a file.

use std::io::{Read, Write};
use std::process::ExitCode;

const HELP: &str =
    "fix-arabic-text [file]         print the file with its Arabic repaired, as UTF-8
fix-arabic-text --bom [file]   start with the mark Excel needs to open a CSV file as UTF-8
Without a file it reads standard input.";

fn main() -> ExitCode {
    let mut bom = false;
    let mut file = None;
    for arg in std::env::args_os().skip(1) {
        match arg.to_str() {
            Some("-h" | "--help") => {
                println!("{HELP}");
                return ExitCode::SUCCESS;
            }
            Some("-V" | "--version") => {
                println!("fix-arabic-text {}", env!("CARGO_PKG_VERSION"));
                return ExitCode::SUCCESS;
            }
            Some("--bom") => bom = true,
            _ if file.is_none() => file = Some(arg),
            _ => {
                eprintln!("{HELP}");
                return ExitCode::from(2);
            }
        }
    }
    let mut bytes = Vec::new();
    let read = match &file {
        Some(file) => std::fs::read(file).map(|content| bytes = content),
        None => std::io::stdin().lock().read_to_end(&mut bytes).map(|_| ()),
    };
    if let Err(error) = read {
        eprintln!("{}: {error}", file.unwrap_or_default().to_string_lossy());
        return ExitCode::FAILURE;
    }

    let fixed = fix_arabic_text::fix(&fix_arabic_text::decode(&bytes));
    let steps: Vec<String> = fixed.steps.iter().map(ToString::to_string).collect();
    eprintln!(
        "{}",
        if steps.is_empty() {
            "nothing to repair".to_owned()
        } else {
            steps.join(", then ")
        }
    );
    if fixed.guessed > 0 {
        eprintln!(
            "{} letter(s) had lost a byte and were filled in; check them",
            fixed.guessed
        );
    }
    if fixed.lost > 0 {
        eprintln!(
            "{} place(s) hold ??? or \u{FFFD}; those letters were never saved",
            fixed.lost
        );
    }
    let text = fixed.text.trim_start_matches('\u{FEFF}');
    let mut out = std::io::stdout().lock();
    let written = out
        .write_all(if bom { "\u{FEFF}".as_bytes() } else { b"" })
        .and_then(|()| out.write_all(text.as_bytes()))
        .and_then(|()| out.flush());
    // `| head` closes the pipe early, and that is not a failure.
    match written {
        Err(error) if error.kind() != std::io::ErrorKind::BrokenPipe => {
            eprintln!("{error}");
            ExitCode::FAILURE
        }
        _ => ExitCode::SUCCESS,
    }
}
