// Local build from the competition archive. Nothing leaves this computer.
//   node tools/build.mjs "C:/path/to/task2-data.zip"
// Writes private/ranked.csv (every client, for analysis; never published) and the
// encrypted display snapshot team/snapshot.mjs. The key stays in private/team-key.txt.
import {readFileSync, writeFileSync, existsSync, mkdirSync, rmSync} from 'node:fs';
import {webcrypto as crypto} from 'node:crypto';
import {readClients, rankAll, snapshot} from '../release.mjs';
import {validate, forDashboard, followup, fingerprint} from './validate.mjs';

const here = path => new URL(path, import.meta.url);
const source = process.argv[2];
if (!source) { console.error('Give the path to the original task2-data.zip.'); process.exit(1); }
const example = process.argv.includes('--example');   // invented archive: skips the release check, publishes nothing
mkdirSync(here('../private/'), {recursive: true});

const file = readFileSync(source);
const clients = await readClients(file.buffer.slice(file.byteOffset, file.byteOffset + file.byteLength), {verify: !example});
const rows = rankAll([...clients.entries()].map(([client_id, row]) => Object.assign(row, {client_id})));

const skip = new Set(['tie']);
const columns = Object.keys(rows[0]).filter(k => !skip.has(k)).sort((a, b) => (b === 'client_id') - (a === 'client_id'));
const cell = v => typeof v === 'number' && !Number.isInteger(v) ? String(Math.round(v * 1e6) / 1e6) : /[",\n]/.test(v) ? `"${String(v).replaceAll('"', '""')}"` : String(v);
writeFileSync(here(`../private/${example ? 'example-' : ''}ranked.csv`),
  columns.join(',') + '\n' + rows.map(r => columns.map(k => cell(r[k])).join(',')).join('\n') + '\n');
console.log(`Ranked ${rows.length} clients -> private/${example ? 'example-' : ''}ranked.csv`);
if (example) process.exit(0);

const shot = snapshot(rows);
console.log('Running the validation checks (a few minutes)...');
// --reuse keeps the last validation when only the page or the note checks changed, not the ranking.
// It is refused when the saved validation belongs to a different ranking.
const mark = await fingerprint(rows);
const saved = process.argv.includes('--reuse') && existsSync(here('../private/validation.json'))
  ? JSON.parse(readFileSync(here('../private/validation.json'), 'utf8')) : null;
if (saved && saved.fingerprint !== mark) console.log('The saved validation is for a different ranking. Running it again.');
const reuse = saved?.fingerprint === mark;
const result = reuse ? saved : Object.assign(validate(rows), {fingerprint: mark});
if (!reuse) writeFileSync(here('../private/validation.json'), JSON.stringify(result, null, 1));
shot.checks = forDashboard(result);
// Staff follow-up check. private/work/note_flags.csv comes from analysis/enrichment.py, which sorts the
// branch notes without reading any ranking. Only counts go into the snapshot.
const flagFile = here('../private/work/note_flags.csv');
if (existsSync(flagFile)) {
  const [head, ...lines] = readFileSync(flagFile, 'utf8').trim().split(/\r?\n/);
  const at = head.split(',').indexOf('P');
  const called = new Set(lines.map(l => l.split(',')).filter(c => c[at] === 'True').map(c => c[0]));
  shot.checks.followup = followup(rows, called);
  // Held-out test from analysis/holdout.py: a fixed rule picks the extra pattern on one half of the clients, the other half tests it.
  const held = here('../private/work/holdout.json');
  if (existsSync(held)) {
    const test = JSON.parse(readFileSync(held, 'utf8'));
    if (test.fingerprint === mark) shot.checks.followup.heldout = {candidates: test.candidates, tests: test.tests};
    else console.log('private/work/holdout.json is for a different ranking and was left out. Run analysis/holdout.py again.');
  }
  console.log('Staff follow-up check:', JSON.stringify(shot.checks.followup.found), JSON.stringify(shot.checks.followup.card), JSON.stringify(shot.checks.followup.heldout));
}
// Whole-bank view from analysis/framework.py and analysis/gate.py: counts by province and money product,
// the test every pattern must pass, and one public Statistics Canada series. No client rows.
const whole = here('../private/work/portfolio.json');
if (existsSync(whole)) {
  const {fingerprint: made, ...view} = JSON.parse(readFileSync(whole, 'utf8'));
  if (made === mark) { shot.portfolio = view; console.log(`Whole-bank view: ${view.places.length} places, ${view.products.length} products, ${view.gate?.length ?? 0} patterns tested`); }
  else console.log('private/work/portfolio.json is for a different ranking and was left out. Run analysis/framework.py again.');
}
const round = v => typeof v === 'number' && !Number.isInteger(v) ? Math.round(v * 1e6) / 1e6 : v;
shot.rows = shot.rows.map(r => Object.fromEntries(Object.entries(r).map(([k, v]) => [k, round(v)])));

// With the team's existing key in private/team-key.txt the published snapshot is rebuilt.
// Without it, a key made here seals a copy that only the local preview serves, so the
// published snapshot and the team's link are left alone.
const shared = existsSync(here('../private/team-key.txt'));
const keyFile = here(shared ? '../private/team-key.txt' : '../private/local-key.txt');
let key;
if (existsSync(keyFile)) key = readFileSync(keyFile, 'utf8').trim();
else {
  key = Buffer.from(crypto.getRandomValues(new Uint8Array(32))).toString('hex');
  writeFileSync(keyFile, key + '\n');
}
if (!/^[0-9a-f]{64}$/.test(key)) { console.error('The key file must hold 64 hex characters.'); process.exit(1); }
const iv = crypto.getRandomValues(new Uint8Array(12));
const secret = await crypto.subtle.importKey('raw', Buffer.from(key, 'hex'), 'AES-GCM', false, ['encrypt']);
const sealed = Buffer.concat([iv, Buffer.from(await crypto.subtle.encrypt({name: 'AES-GCM', iv}, secret, Buffer.from(JSON.stringify(shot))))]);
const page = readFileSync(here('../team/snapshot.mjs'), 'utf8').replace(/const sealed = '[^']*';/, `const sealed = '${sealed.toString('base64')}';`);
const local = here('../private/snapshot.local.mjs');
if (shared) {
  writeFileSync(here('../team/snapshot.mjs'), page);
  if (existsSync(local)) rmSync(local);
  console.log(`Sealed ${shot.rows.length} display rows -> team/snapshot.mjs with the team key.`);
} else {
  writeFileSync(local, page);
  console.log(`Sealed ${shot.rows.length} display rows -> private/snapshot.local.mjs (local preview only; team/snapshot.mjs untouched).`);
}
console.log('Open http://localhost:4173/#<key> with the key from ' + (shared ? 'private/team-key.txt' : 'private/local-key.txt'));
