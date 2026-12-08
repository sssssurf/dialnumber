// Deterministic consumers of the pinned numbering plans. Node samples the
// metadata grammar and checks the sampled strings with its own RegExp engine.
// The MoonBit program then tests the public APIs in a separate module.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const { regions } = JSON.parse(fs.readFileSync(path.join(root, 'data/numbering-plans.json'), 'utf8'));
const extended = process.argv.includes('--extended');
const directory = path.join(root, extended ? '.cache/national-roundtrips-extended' : '.cache/national-roundtrips');
const samples = extended ? 175 : 20;
let state = 405231;
function choose(count) {
  state = (Math.imul(1664525, state) + 1013904223) >>> 0;
  return Math.floor(state / 4294967296 * count);
}

// Supported metadata syntax is deliberately finite: digits, classes, groups,
// alternatives and bounded repetition. Reject an unsupported rule explicitly.
function sampler(pattern) {
  let cursor = 0;
  function alternatives() {
    const choices = [];
    do {
      const parts = [];
      while (cursor < pattern.length && !')|'.includes(pattern[cursor])) {
        parts.push(atom());
      }
      choices.push(parts);
      if (pattern[cursor] !== '|') break;
      cursor++;
    } while (true);
    return () => choices[choose(choices.length)].map(part => part()).join('');
  }
  function atom() {
    const token = pattern[cursor++];
    let emit;
    if (token === '(') {
      if (pattern.startsWith('?:', cursor)) cursor += 2;
      emit = alternatives();
      assert.equal(pattern[cursor++], ')', pattern);
    } else if (token === '[') {
      const digits = [];
      while (/^[0-9]$/.test(pattern[cursor] ?? '')) {
        const start = Number(pattern[cursor++]);
        if (pattern[cursor] === '-') {
          cursor++;
          const end = Number(pattern[cursor++]);
          assert.ok(end >= start && end <= 9, pattern);
          for (let digit = start; digit <= end; digit++) digits.push(digit);
        } else digits.push(start);
      }
      assert.ok(digits.length && pattern[cursor++] === ']', pattern);
      emit = () => String(digits[choose(digits.length)]);
    } else if (token === '\\') {
      assert.equal(pattern[cursor++], 'd', pattern);
      emit = () => String(choose(10));
    } else {
      assert.match(token, /^[0-9]$/, pattern);
      emit = () => token;
    }
    if (pattern[cursor] === '?') {
      cursor++;
      return () => choose(2) === 0 ? '' : emit();
    }
    if (pattern[cursor] !== '{') return emit;
    const match = /^\{(\d+)(?:,(\d+))?\}/.exec(pattern.slice(cursor));
    assert.ok(match, pattern);
    cursor += match[0].length;
    const minimum = Number(match[1]);
    const maximum = Number(match[2] ?? match[1]);
    assert.ok(maximum >= minimum && maximum <= 20, pattern);
    return () => Array.from({ length: minimum + choose(maximum - minimum + 1) }, emit).join('');
  }
  const emit = alternatives();
  assert.equal(cursor, pattern.length, pattern);
  return emit;
}

const anchors = new Map([
  ['BG', '008000542591'], ['GA', '2014669'], ['PA', '00800038456'],
  ['QA', '00800044989'], ['TH', '0018000006148'], ['CA', '3100400'],
  ['GB', '120462482'], ['AU', '16303'],
]);
const rows = [];
for (const region of regions) {
  const hints = regions.filter(plan => plan.calling_code === region.calling_code).map(plan => plan.code);
  const general = new RegExp('^(?:' + region.general + ')$');
  const digits = new Set();
  for (const type of region.types) {
    if (type.example) digits.add(type.example);
    const next = sampler(type.pattern);
    const reference = new RegExp('^(?:' + type.pattern + ')$');
    for (let i = 0; i < samples; i++) {
      const sample = next();
      assert.ok(reference.test(sample), `${region.code} ${type.pattern} generated ${sample}`);
      if (type.national.includes(sample.length) && general.test(sample)) digits.add(sample);
    }
  }
  const anchor = anchors.get(region.code);
  if (anchor) digits.add(anchor);
  for (const sample of digits) {
    const extension = sample === anchor ? '0042' : ['', '0', '0042'][rows.length % 3];
    rows.push([region.code, region.calling_code, sample, extension,
      sample === anchor ? 'required' : 'sample', ...hints].join(','));
  }
}

const version = fs.readFileSync(path.join(root, 'moon.mod'), 'utf8').match(/^version = "([^"]+)"/m)[1];
fs.mkdirSync(directory, { recursive: true });
fs.writeFileSync(path.join(directory, 'moon.mod'),
  `name = "acceptance/phone-roundtrips"\nimport { "sssssurf/dialnumber@${version}", }\n`);
fs.writeFileSync(path.join(directory, 'moon.pkg'),
  'import { "sssssurf/dialnumber", "moonbitlang/core/string", }\npkgtype(kind: "executable")\n');
fs.writeFileSync(path.join(directory, 'moon.work'),
  'members = ' + JSON.stringify(['.', root.replaceAll('\\', '/')]) + '\n');
fs.writeFileSync(path.join(directory, 'package.json'), '{"type":"commonjs"}\n');
fs.writeFileSync(path.join(directory, 'cases.txt'), rows.join('\n') + '\n');
fs.writeFileSync(path.join(directory, 'main.mbt'), String.raw`///|
extern "js" fn read_cases() -> String =
  #| () => require('node:fs').readFileSync('cases.txt', 'utf8')

///|
fn main {
  let mut eligible = 0
  let mut comparisons = 0
  let regions : Map[String, Int] = Map([])
  for line in read_cases().split("\n") {
    if line.is_empty() { continue }
    let row = line.split(",").map(fn(field) { field.to_owned() }).collect()
    let calling_code = @string.parse_int(row[1][:]) catch { _ => abort("invalid corpus calling code") }
    let number = @dialnumber.PhoneNumber::new(calling_code, row[2]).with_extension(row[3])
    if !@dialnumber.is_valid(number) || !@dialnumber.is_valid_in_region(number, row[0]) {
      if row[4] == "required" { abort("invalid required case: " + line.to_owned()) }
      continue
    }
    eligible += 1
    regions[row[0]] = 1
    let e164 = "+" + row[1] + row[2]
    for i in 5..<row.length() {
      let hint = row[i]
      guard @dialnumber.format_national(number, hint) is Some(formatted) else {
        abort("missing national display: " + e164 + " from " + hint)
      }
      guard @dialnumber.parse_national(formatted, hint) is Some(restored) &&
        @dialnumber.is_valid(restored) &&
        @dialnumber.format_e164(restored) == e164 &&
        restored.extension == row[3] &&
        @dialnumber.is_number_match(number, restored) == @dialnumber.ExactMatch else {
        abort("national display changed identity: " + e164 + " from " + hint + " → " + formatted)
      }
      comparisons += 1
    }
  }
  println("national round trips: \{eligible} valid numbers, \{regions.length()} regions, \{comparisons} region-hint comparisons")
}
`);
const result = spawnSync('moon', ['run', '--target', 'js', '--release', '.'], {
  cwd: directory, encoding: 'utf8', stdio: ['ignore', 'pipe', 'inherit'],
});
if (result.error) throw result.error;
assert.equal(result.status, 0, 'Numbering-plan round trips failed');
const totals = /national round trips: (\d+) valid numbers, (\d+) regions, (\d+) region-hint comparisons/.exec(result.stdout);
assert.ok(totals, 'Missing round-trip totals');
assert.equal(Number(totals[2]), regions.length, 'A numbered region was not exercised');
assert.ok(Number(totals[1]) >= regions.length * samples, 'Round-trip corpus was unexpectedly small');
console.log(totals[0]);
