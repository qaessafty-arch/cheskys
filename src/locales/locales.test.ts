import fs from 'node:fs';
import path from 'node:path';

/** Every text the code asks for has to exist in all four languages, or readers see English. */
type Tree = { [k: string]: string | Tree };
const root = path.resolve('src'), LANGS = ['en', 'ar', 'ckb', 'kmr'];
const flat = (t: Tree, at = ''): [string, string][] => Object.entries(t).flatMap(([k, v]) => (typeof v === 'string' ? [[at + k, v] as [string, string]] : flat(v, `${at}${k}.`)));
const books = Object.fromEntries(LANGS.map(l => [l, new Map(flat(JSON.parse(fs.readFileSync(path.join(root, 'locales', `${l}.json`), 'utf8'))))]));

let passed = 0, failed = 0;
const check = (name: string, bad: string[]) => { if (!bad.length) passed++; else { failed++; console.log(`FAIL: ${name}\n  ${bad.slice(0, 40).join('\n  ')}`); } };

const files = (dir: string): string[] => fs.readdirSync(dir, { withFileTypes: true }).flatMap(e => (e.isDirectory() ? files(path.join(dir, e.name)) : /\.tsx?$/.test(e.name) && !/\.test\./.test(e.name) ? [path.join(dir, e.name)] : []));
const used = new Map<string, string>(), families = new Map<string, string>();
for (const f of files(root)) {
  const src = fs.readFileSync(f, 'utf8'), where = path.relative(root, f);
  for (const m of src.matchAll(/\bt\(\s*(['"`])([a-zA-Z][\w-]*(?:\.[\w-]+)+)\1/g)) used.set(m[2], where);
  for (const m of src.matchAll(/labelKey: '([\w.]+)'/g)) used.set(m[1], where);
  for (const m of src.matchAll(/\bt\(\s*`([a-zA-Z]\w*\.[\w.]*)\$\{/g)) families.set(m[1], where);
}
check('the scan finds the texts', used.size > 400 && families.size > 8 ? [] : [`${used.size} texts, ${families.size} families`]);
for (const l of LANGS) {
  const has = (k: string) => books[l].has(k) || books[l].has(`${k}_other`);
  check(`${l}: every text used in the code`, [...used].filter(([k]) => !has(k)).map(([k, f]) => `${k} (${f})`));
  check(`${l}: every family of texts`, [...families].filter(([k]) => ![...books[l].keys()].some(x => x.startsWith(k))).map(([k, f]) => `${k}* (${f})`));
  if (l === 'en') continue;
  // Plural endings differ between languages; everything else is the same set
  const base = (k: string) => k.replace(/_(zero|one|two|few|many|other)$/, '');
  const mine = new Set([...books[l].keys()].map(base)), en = new Set([...books.en.keys()].map(base));
  check(`${l}: the same texts as English`, [...en].filter(k => !mine.has(k)));
  const holes = (s: string) => [...new Set(s.match(/\{\{\s*\w+/g) ?? [])].map(x => x.replace(/\W/g, '')).filter(x => x !== 'count').sort().join();
  check(`${l}: the same blanks to fill`, [...books.en].filter(([k, v]) => books[l].has(k) && holes(v) !== holes(books[l].get(k)!)).map(([k]) => k));
}
console.log(`locales: ${passed} passed, ${failed} failed (${used.size} texts, ${LANGS.length} languages)`);
if (failed) process.exit(1);
