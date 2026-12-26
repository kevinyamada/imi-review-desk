// Can the ranking score an extract that is not the December release? A test, not a result.
//   node tools/other-extract.mjs "C:/path/to/task2-data.zip"
// It draws a smaller book from the release (4,000 of the people and 3,000 of the businesses, chosen by a fixed
// seed over the sorted ids), ranks it with the same code and no fixed client count (rankAll(rows, 0)), and
// asks whether the picks of the full run that were drawn are still picked. Each client is compared with
// clients like them, so a smaller book moves the ranks a little: that movement is what this file measures.
// Writes private/task3/other_extract.json. Counts only: no client id or name.
import {readFileSync, writeFileSync, mkdirSync} from 'node:fs';
import {readClients, rankAll, kinds} from '../release.mjs';

const source = process.argv[2];
if (!source) { console.error('Give the path to the archive.'); process.exit(1); }
const file = readFileSync(source);
const buffer = () => file.buffer.slice(file.byteOffset, file.byteOffset + file.byteLength);
const load = async () => [...(await readClients(buffer())).entries()].map(([client_id, row]) => Object.assign(row, {client_id}));
function random(seed) {
  return () => {
    seed |= 0; seed = seed + 0x6D2B79F5 | 0;
    let t = Math.imul(seed ^ seed >>> 15, 1 | seed);
    t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t;
    return ((t ^ t >>> 14) >>> 0) / 4294967296;
  };
}

const full = rankAll(await load());
const fullRank = new Map(full.map(r => [r.client_id, r.pattern_rank]));
const keepN = {Individual: 4000, Business: 3000}, rand = random(20261226), drawn = new Set();
for (const kind of kinds) {
  const ids = full.filter(r => r.kind === kind).map(r => r.client_id).sort();
  for (let i = ids.length - 1; i > 0; i--) { const j = Math.floor(rand() * (i + 1)); [ids[i], ids[j]] = [ids[j], ids[i]]; }
  ids.slice(0, keepN[kind]).forEach(id => drawn.add(id));
}
const small = rankAll((await load()).filter(r => drawn.has(r.client_id)), 0);

const out = {seed: 20261226, note: 'A smaller book drawn from the release and ranked with no fixed client count. Counts only.'};
for (const kind of kinds) {
  const group = small.filter(r => r.kind === kind), share = keepN[kind] / 5000;
  const row = {clients_in_the_full_release: 5000, clients_drawn: group.length};
  for (const depth of [10, 25, 50]) {
    const picks = group.filter(r => fullRank.get(r.client_id) <= depth);     // full-run picks that were drawn
    const cut = Math.round(depth * share * 2);                                // twice the same share of the smaller book
    row[`top_${depth}`] = {
      full_run_picks_drawn: picks.length,
      still_in_the_same_number_of_places: picks.filter(r => r.pattern_rank <= picks.length).length,
      still_within_twice_the_share: picks.filter(r => r.pattern_rank <= cut).length,
      lowest_place_any_of_them_takes: Math.max(...picks.map(r => r.pattern_rank)),
    };
  }
  out[kind] = row;
}
mkdirSync(new URL('../private/task3/', import.meta.url), {recursive: true});
writeFileSync(new URL('../private/task3/other_extract.json', import.meta.url), JSON.stringify(out, null, 1));
console.log(JSON.stringify(out));
