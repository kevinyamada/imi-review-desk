// Local build from the competition archive. Nothing leaves this computer.
//   node tools/build.mjs "C:/path/to/task2-data.zip"
// Writes private/ranked.csv (every client, for analysis; never published) and the
// encrypted display snapshot team/snapshot.mjs. The key stays in private/team-key.txt.
//   --rank-only  writes private/ranked.csv and stops (used by analysis/run_all.py)
//   --reuse      keeps the saved validation when the ranking has not changed
import {readFileSync, writeFileSync, existsSync, mkdirSync, rmSync} from 'node:fs';
import {webcrypto as crypto} from 'node:crypto';
import {readClients, rankAll, snapshot} from '../release.mjs';
import {validate, forDashboard, followup, fingerprint, report} from './validate.mjs';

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
if (example || process.argv.includes('--rank-only')) process.exit(0);   // --rank-only: no validation, nothing sealed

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
writeFileSync(here('../private/validation.md'), report(result, 'December release'));   // always rewritten, so the note cannot fall behind the numbers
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
    if (test.fingerprint === mark && test.same_pick !== false) shot.checks.followup.heldout = {candidates: test.candidates, tests: test.tests};
    else if (test.same_pick === false) console.log('The held-out halves did not agree on the pattern; the test is left off the page.');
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
// The same counts by business sector and by the year the client joined, from the file analysis/framework.py writes beside
// portfolio.json (private/task3/portfolio.csv: one row per group, with the range chance alone gives), and the shuffle tests of
// analysis/trend_tests.py, so the page's headings say what the tests say. Counts only.
const cutsFile = here('../private/task3/portfolio.csv'), testsFile = here('../private/work/trend_tests.json');
if (shot.portfolio && existsSync(cutsFile) && existsSync(testsFile)) {
  const split = line => line.match(/("([^"]|"")*"|[^,]*)(,|$)/g).slice(0, -1).map(c => c.replace(/,$/, '').replace(/^"|"$/g, '').replaceAll('""', '"'));
  const [head, ...lines] = readFileSync(cutsFile, 'utf8').trim().split(/\r?\n/).map(split), t = JSON.parse(readFileSync(testsFile, 'utf8'));
  const of = view => lines.map(c => Object.fromEntries(head.map((k, i) => [k, c[i]]))).filter(r => r.view === view);
  const groups = view => of(view).filter(r => Number(r.clients) >= 30).map(r => ({name: r.group, clients: +r.clients, flagged: +r.flagged, low: +r.chance_low, high: +r.chance_high}));
  const sum = (list, key) => list.reduce((s, r) => s + Number(r[key]), 0);
  if (sum(of('Province'), 'flagged') === sum(shot.portfolio.places, 'flagged') && sum(of('Province'), 'clients') === sum(shot.portfolio.places, 'clients')) {
    shot.portfolio.place_test = {single_p: t.province.p, uneven_p: t.province.uneven_p};
    shot.portfolio.cuts = [
      {key: 'sector', label: 'Business sector', one: 'business sector', many: 'business sectors', single_p: t.sector.p, uneven_p: t.sector.uneven_p, groups: groups('Business sector').sort((a, b) => b.clients - a.clients)},
      {key: 'year', label: 'Year joined', one: 'joining year', many: 'joining years', trend_p: t.join_year.p, groups: groups('Year the client joined').filter(g => /^\d{4}$/.test(g.name))}];
    console.log('Whole-bank view, more cuts:', shot.portfolio.cuts.map(c => `${c.label} ${c.groups.length} groups`).join(', '));
    // Drill-down for those two views: each display row gets the client's sector and joining year from analysis/framework.py
    // (private/task3/client_scores.csv). The display rows are the ranked rows release.mjs keeps, in the same order.
    const scoreFile = here('../private/task3/client_scores.csv');
    if (existsSync(scoreFile)) {
      const [h2, ...l2] = readFileSync(scoreFile, 'utf8').trim().split(/\r?\n/).map(split), at = k => h2.indexOf(k);
      const about = new Map(l2.map(c => [c[at('client_id')], {sector: c[at('sector_name')], joined: c[at('onboard_year')]}]));
      const kept = rows.filter(r => Math.min(r.pattern_rank, r.balanced_rank) <= 50);
      const same = kept.length === shot.rows.length && kept.every((r, i) => r.kind === shot.rows[i].kind && r.credits === shot.rows[i].credits && r.pattern_rank === shot.rows[i].pattern_rank && about.has(r.client_id));
      if (same) { shot.rows.forEach((d, i) => { const a = about.get(kept[i].client_id); d.sector = a.sector; d.joined = a.joined; }); console.log('Drill-down by sector and year: on', shot.rows.length, 'display rows'); }
      else console.log('The display rows could not be matched to private/task3/client_scores.csv; sector and year stay views only.');
    }
  } else console.log('private/task3/portfolio.csv is for a different ranking; the sector and year views were left out. Run analysis/framework.py again.');
}
// The monitors from analysis/monitor.py: how many clients sit above the fixed December line, the range chance gives,
// the alert line, and the planted-wave drill. Counts only.
const watch = here('../private/work/monitor.json');
if (shot.portfolio && existsSync(watch)) {
  const m = JSON.parse(readFileSync(watch, 'utf8')), d = m.drill.find(x => x.province_monitor === 'TRIPS'), side = x => ({now: x.at_or_above_the_line, low: x.chance_range_95[0], high: x.chance_range_95[1], alarm: x.trips_above});
  shot.portfolio.monitor = {count: m.monitors, people: side(m.People), businesses: side(m.Businesses),
    drill: d && {wave: d.clients_in_the_wave, crossed: d.of_the_wave_now_above_the_line, place: {before: d.province_count - d.of_the_wave_now_above_the_line, after: d.province_count, alarm: d.province_trips_above},
      bank: {before: d.whole_bank_count - d.of_the_wave_now_above_the_line, after: d.whole_bank_count, alarm: d.whole_bank_trips_above}}};
  console.log('Monitors:', JSON.stringify(shot.portfolio.monitor));
}
// Links to listed actors (analysis/known_links.py) and the story check (analysis/story_check.py).
// Counts and the public names of the sanctioned networks only: no client, and no name from the data.
const linkFile = here('../private/work/known_links.json'), storyFile = here('../private/work/story_check.json');
if (existsSync(linkFile)) {
  const k = JSON.parse(readFileSync(linkFile, 'utf8')), s = existsSync(storyFile) ? JSON.parse(readFileSync(storyFile, 'utf8')) : null;
  const first = name => k.listed.find(x => x.network === name) || {};
  shot.actfirst = {clients: k.clients_linked, strong: k.strong, possible: k.possible, rejected: k.lookalikes_rejected,
    networks: Object.entries(k.networks).map(([name, clients]) => ({name, clients, by: first(name).sanctioned_by, link: first(name).source_link})),
    story: s && {asked: s.clients, documents: s.documents_on_file, word: s.explanation_only}};
  console.log('Act first:', JSON.stringify(shot.actfirst));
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
