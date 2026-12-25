// Writes src/signs.rs from the tables of ../src/index.ts, and copies what the JavaScript version answers to tests/cases.json.
// Run: node rust/make.mjs, after node test/swift-cases.mjs
import { copyFileSync, readFileSync, writeFileSync } from "node:fs";
const root = new URL("../", import.meta.url);
const tables = new Function("return " + /const TABLES = (\{[\s\S]*?\n\}) as const;/.exec(readFileSync(new URL("src/index.ts", root), "utf8"))[1])();
// Arabic letters turn the line around in an editor, and marks and spaces can't be seen: those are written by number.
const rust = (s) => [...s].map((c) => (/[\p{L}\p{N}\p{S}\p{P}]/u.test(c) && !/[\u0600-\u06FF\uF8FF"\\]/.test(c) ? c : `\\u{${c.codePointAt(0).toString(16).toUpperCase()}}`)).join("");
const shapes = (name, from, to) => {
  const all = [];
  for (let c = from; c <= to; c++) all.push(`"${[...String.fromCharCode(c).normalize("NFKC")].map((x) => `\\u{${x.codePointAt(0).toString(16).toUpperCase()}}`).join("")}"`);
  return `/// The letters of the shapes ${from.toString(16).toUpperCase()} to ${to.toString(16).toUpperCase()}.\n#[rustfmt::skip]\npub(crate) static ${name}: [&str; ${all.length}] = [\n${all.reduce((rows, x, i) => (i % 8 ? (rows[rows.length - 1] += " " + x + ",") : rows.push("    " + x + ","), rows), []).join("\n")}\n];\n`;
};
writeFileSync(new URL("rust/src/signs.rs", root), `//! Written by make.mjs from the tables of the JavaScript version.

/// Bytes 80 to FF of every table, in the order of \`Table\`. \\0 is an unused byte.
#[rustfmt::skip]
pub(crate) static UPPER: [&str; ${Object.keys(tables).length}] = [
${Object.entries(tables).map(([k, v]) => `    // ${k}\n    "${rust(v)}",`).join("\n")}
];

${shapes("SHAPES_A", 0xfb50, 0xfdc7)}
${shapes("SHAPES_B", 0xfe70, 0xfefc)}`);
copyFileSync(new URL("Tests/FixArabicTextTests/cases.json", root), new URL("rust/tests/cases.json", root));
