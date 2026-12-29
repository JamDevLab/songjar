// Compares the texts in the code with their translations.
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { ROOT } from "../tools/chrome.mjs";

export const read = (file) => fs.readFileSync(path.join(ROOT, file), "utf8");
const found = (text, pattern) => [...text.matchAll(pattern)].map((match) => match[1]);
const STRING = String.raw`"((?:[^"\\]|\\.)+)"`;

// "same" are texts that read the same in German, "known" are translated elsewhere.
export function checkTexts(german, { scripts, server, page, same = [], known = {} }) {
  const body = page.replace(/<(code|option value="..")[^>]*>[^<]*/g, "");
  const used = new Set([
    ...found(scripts, new RegExp(String.raw`\bt\(${STRING}`, "g")).map((text) => JSON.parse(`"${text}"`)),
    ...found(server, new RegExp(String.raw`(?:"error": |"waiting": |(?:ValueError|RuntimeError)\(|errors\[-1\] if errors else )${STRING}`, "g")),
    ...found(body, />([^<>]*[A-Za-z][^<>]*)</g).map((text) => text.trim()),
    ...found(body, /(?:aria-label|placeholder)="([^"]+)"/g),
  ]);
  assert.deepEqual([...used].filter((text) => !(text in german) && !(text in known) && !same.includes(text)), [], "not translated");
  assert.deepEqual(Object.keys(german).filter((text) => !used.has(text)), [], "translated but not used");
  const names = (text) => found(text, /\{(\w+)\}/g).sort();
  for (const [english, translation] of Object.entries(german)) assert.deepEqual(names(translation), names(english), english);
}
