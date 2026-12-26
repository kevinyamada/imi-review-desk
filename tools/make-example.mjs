// Builds an invented release in the same file format as the competition archive,
// runs it through the same ranking code, and writes example.mjs for the public page.
// Every client here is made up by this script. No competition data is read.
import {deflateRawSync, crc32} from 'node:zlib';
import {writeFileSync, mkdirSync, readFileSync, existsSync} from 'node:fs';
import {readClients, rankAll, snapshot} from '../release.mjs';
import {validate, forDashboard, followup} from './validate.mjs';

let seed = 20261221;
const rand = () => {                       // mulberry32
  seed |= 0; seed = seed + 0x6D2B79F5 | 0;
  let t = Math.imul(seed ^ seed >>> 15, 1 | seed);
  t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t;
  return ((t ^ t >>> 14) >>> 0) / 4294967296;
};
const normal = () => Math.sqrt(-2 * Math.log(1 - rand())) * Math.cos(2 * Math.PI * rand());
const lognormal = (median, sigma) => median * Math.exp(sigma * normal());
const cents = x => Math.round(x * 100) / 100;
const money = x => x.toLocaleString('en-CA', {minimumFractionDigits: 2, maximumFractionDigits: 2});

function line(direction, total, count) {
  count = Math.max(1, Math.round(count));
  total = cents(Math.max(total, count * 5));
  const mean = total / count;
  const max = count === 1 ? total : cents(Math.min(total, mean * (1.4 + rand() * 2)));
  const min = count === 1 ? total : cents(mean * (0.1 + rand() * 0.5));
  return `(${direction}) Total: ${money(total)}, Max: ${money(max)}, Min: ${money(min)}, Count: ${count.toLocaleString('en-CA')}`;
}

const called = new Set();                    // invented clients that invented bank staff phoned about payments
function summary(kind, profile, id) {
  const base = profile > 0 ? profile : (kind === 'Individual' ? 30000 : 150000);
  const person = kind === 'Individual';
  const blocks = [];
  const add = (name, credit, debit) => {
    const lines = [credit && line('C', ...credit), debit && line('D', ...debit)].filter(Boolean);
    if (lines.length) blocks.push(name + ':\n' + lines.join('\n'));
  };
  const story = rand();                     // a small share of clients carry one of the four patterns
  add('EFT', [base * (0.6 + rand() * 0.45), person ? 26 + rand() * 30 : 60 + rand() * 300],
             [base * (0.4 + rand() * 0.4), 40 + rand() * 200]);
  let cash = rand() < (person ? 0.35 : 0.45) && [base * lognormal(person ? 0.03 : 0.05, 0.7), 2 + rand() * 30];
  let emtIn = rand() < (person ? 0.8 : 0.6) && [base * lognormal(person ? 0.05 : 0.03, 0.7), 3 + rand() * 40];
  let emtOut = rand() < (person ? 0.85 : 0.55) && [base * lognormal(person ? 0.06 : 0.03, 0.6), 4 + rand() * 50];
  let wireIn = rand() < (person ? 0.02 : 0.12) && [base * lognormal(0.08, 0.8), 1 + rand() * 12];
  let wireOut = rand() < (person ? 0.03 : 0.15) && [base * lognormal(0.08, 0.8), 1 + rand() * 12];
  let cashOut = rand() < 0.5 && [base * lognormal(0.02, 0.6), 2 + rand() * 20];
  let marked = true;                        // the invented stories vary widely in size, as real ones would
  const size = () => base * lognormal(0.22, 0.6);
  if (story < 0.003) {                      // cash in, email transfers out
    const amount = size();
    cash = [amount, 20 + rand() * 60];
    emtOut = [amount * (0.75 + rand() * 0.2), 25 + rand() * 80];
  } else if (story < 0.005) {               // email transfers both ways, many payments
    const amount = size();
    emtIn = [amount, 150 + rand() * 400];
    emtOut = [amount * (0.8 + rand() * 0.18), 120 + rand() * 350];
  } else if (!person && story < 0.007) {    // international transfers both ways
    const amount = size();
    wireIn = [amount, 10 + rand() * 40];
    wireOut = [amount * (0.8 + rand() * 0.18), 10 + rand() * 40];
  } else if (story >= 0.007 && story < 0.011) cashOut = [size(), 15 + rand() * 40];   // much of the money received leaves as cash
  else marked = false;
  add('Cash', cash, cashOut);
  if (rand() < (marked ? 0.7 : 0.07)) called.add(id);
  add('EMT', emtIn, emtOut);
  add('Wire - International', wireIn, wireOut);
  return blocks.join('\n');
}

const csv = rows => rows.map(r => r.map(v => /[",\n]/.test(v) ? '"' + String(v).replaceAll('"', '""') + '"' : v).join(',')).join('\n') + '\n';
// Invented provinces, in rough proportion to population, so the whole-bank view and its drill-down can be tried without the team link.
const where = [['ON', 0.39], ['QC', 0.22], ['BC', 0.14], ['AB', 0.12], ['MB', 0.04], ['SK', 0.03], ['NS', 0.03], ['NB', 0.02], ['NL', 0.005], ['PE', 0.003], ['YT', 0.002]];
const province = () => { let u = rand(); for (const [code, share] of where) { if ((u -= share) < 0) return code; } return 'ON'; };
const people = [['client_id', 'annual_income_cad', 'province']], firms = [['client_id', 'annual_sales_cad', 'province']];
const activity = [['client_id', 'transaction_summary']];
for (let i = 1; i <= 5000; i++) {
  const id = 'EXAMPLE-P' + String(i).padStart(5, '0');
  const income = rand() < 0.04 ? 0 : Math.round(lognormal(58000, 0.55));
  people.push([id, income, province()]);
  activity.push([id, summary('Individual', income, id)]);
}
for (let i = 1; i <= 5000; i++) {
  const id = 'EXAMPLE-B' + String(i).padStart(5, '0');
  const sales = rand() < 0.02 ? 0 : Math.round(lognormal(450000, 1));
  firms.push([id, sales, province()]);
  activity.push([id, summary('Business', sales, id)]);
}
const files = {
  'kyc_individual.csv': csv(people),
  'kyc_smallbusiness.csv': csv(firms),
  'transaction_summary.csv': csv(activity),
  'branch_notes.csv': csv([['client_id', 'note'], ['EXAMPLE-P00001', 'Invented note. Not read by the ranking.']])
};

function zip(entries) {
  const parts = [], directory = [];
  let offset = 0;
  for (const [name, text] of Object.entries(entries)) {
    const raw = Buffer.from(text), data = deflateRawSync(raw), label = Buffer.from(name);
    const head = Buffer.alloc(30);
    head.writeUInt32LE(0x04034b50, 0); head.writeUInt16LE(20, 4); head.writeUInt16LE(8, 8);
    head.writeUInt32LE(crc32(raw), 14); head.writeUInt32LE(data.length, 18); head.writeUInt32LE(raw.length, 22);
    head.writeUInt16LE(label.length, 26);
    const entry = Buffer.alloc(46);
    entry.writeUInt32LE(0x02014b50, 0); entry.writeUInt16LE(20, 4); entry.writeUInt16LE(20, 6); entry.writeUInt16LE(8, 10);
    entry.writeUInt32LE(crc32(raw), 16); entry.writeUInt32LE(data.length, 20); entry.writeUInt32LE(raw.length, 24);
    entry.writeUInt16LE(label.length, 28); entry.writeUInt32LE(offset, 42);
    parts.push(head, label, data);
    directory.push(entry, label);
    offset += 30 + label.length + data.length;
  }
  const dir = Buffer.concat(directory), end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0); end.writeUInt16LE(Object.keys(entries).length, 8);
  end.writeUInt16LE(Object.keys(entries).length, 10); end.writeUInt32LE(dir.length, 12); end.writeUInt32LE(offset, 16);
  return Buffer.concat([...parts, dir, end]);
}

const archive = zip(files);
mkdirSync(new URL('../private/', import.meta.url), {recursive: true});
writeFileSync(new URL('../private/example-release.zip', import.meta.url), archive);
const buffer = archive.buffer.slice(archive.byteOffset, archive.byteOffset + archive.byteLength);
const rows = rankAll([...(await readClients(buffer, {verify: false})).entries()].map(([client_id, row]) => Object.assign(row, {client_id})));
const result = snapshot(rows);
result.checks = forDashboard(validate(rows, {quick: process.argv.includes('--quick')}));
result.checks.followup = followup(rows, called);
const round = v => typeof v === 'number' && !Number.isInteger(v) ? Math.round(v * 1e6) / 1e6 : v;
result.rows = result.rows.map(r => Object.fromEntries(Object.entries(r).map(([k, v]) => [k, round(v)])));
// The whole-bank view for the invented clients, made the way analysis/framework.py makes it for the real ones: flag rates by province
// against the range chance alone gives, and each product's share of money that runs through the flagged 5%. The trend is the public
// Statistics Canada series (table 35-10-0177-01) when intel/statcan has been built.
{
  const names = {ON: 'Ontario', QC: 'Quebec', BC: 'British Columbia', AB: 'Alberta', MB: 'Manitoba', SK: 'Saskatchewan', NS: 'Nova Scotia', NB: 'New Brunswick', NL: 'Newfoundland and Labrador'};
  const flagged = r => r.pattern_rank <= 250, base = rows.filter(flagged).length / rows.length, groups = new Map();
  for (const r of rows) { const g = names[r.province] || 'Smaller provinces and territories', x = groups.get(g) || {name: g, clients: 0, flagged: 0}; x.clients++; if (flagged(r)) x.flagged++; groups.set(g, x); }
  const places = [...groups.values()].filter(x => x.clients >= 20).sort((a, b) => (a.name.startsWith('Smaller') - b.name.startsWith('Smaller')) || b.clients - a.clients)
    .map(x => { const mean = x.clients * base, sd = Math.sqrt(x.clients * base * (1 - base)); return {...x, low: Math.max(0, Math.round(mean - 1.96 * sd)), high: Math.round(mean + 1.96 * sd)}; });
  const products = [];
  for (const kind of ['Individual', 'Business']) {
    const k = rows.filter(r => r.kind === kind), sum = (list, key) => list.reduce((s, r) => s + (r[key] || 0), 0);
    products.push(...['cash_in', 'cash_out', 'emt_in', 'emt_out', 'wire_in', 'wire_out'].map(key => ({kind, key: key.replace('wire_', 'wintl_'), share: Math.round(sum(k.filter(flagged), key) / Math.max(1, sum(k, key)) * 1e4) / 1e4, users: k.filter(r => r[key] > 0).length}))
      .filter(x => x.users >= 100).sort((a, b) => b.share - a.share).slice(0, 5));
  }
  const series = new URL('../intel/statcan/crime_by_province.csv', import.meta.url);
  if (existsSync(series)) {
    const lines = readFileSync(series, 'utf8').trim().split(/\r?\n/).map(l => l.split(',')).filter(c => c[0] === 'Canada' && c[1] === 'Extortion' && c[2] === 'rate_per_100k').sort((a, b) => a[3] - b[3]);
    if (lines.length > 6) result.portfolio = {base: Math.round(base * 1e4) / 1e4, places, products, trend: {years: lines.map(c => Number(c[3])), rate: lines.map(c => Math.round(Number(c[4]) * 10) / 10)}};
  }
  // The monitors, made the way analysis/monitor.py makes them: the count above a fixed line, the range chance gives (95%),
  // the alert line (99%), and a drill in which a wave of invented clients in one mid-sized province crosses the line.
  if (result.portfolio) {
    const side = kind => { const n = rows.filter(r => r.kind === kind).length, now = rows.filter(r => r.kind === kind && flagged(r)).length, sd = Math.sqrt(now * (1 - now / n));
      return {now, low: Math.round(now - 1.96 * sd), high: Math.round(now + 1.96 * sd), alarm: Math.round(now + 2.33 * sd)}; };
    const people = side('Individual'), big = [...places].sort((a, b) => Math.abs(a.flagged - 40) - Math.abs(b.flagged - 40))[0], sd = Math.sqrt(big.flagged * (1 - big.flagged / big.clients)), wave = 20, crossed = 16;
    result.portfolio.monitor = {count: 2 * (1 + 3 + places.length), people, businesses: side('Business'),
      drill: {wave, crossed, place: {before: big.flagged, after: big.flagged + crossed, alarm: Math.round(big.flagged + 2.33 * sd)}, bank: {before: people.now, after: people.now + crossed, alarm: people.alarm}}};
  }
  // Invented business sectors and joining years, so the example page shows those two views as well. The tests follow
  // analysis/trend_tests.py in outline: the flags are shuffled 500 times, and the furthest group, the whole table, or the link
  // with the year is compared with what the shuffles give.
  if (result.portfolio) {
    const sectors = ['Construction', 'Professional services', 'Retail', 'Personal and repair services', 'Food and lodging', 'Support services', 'Transport', 'Wholesale trade'];
    const extra = new Map(rows.map(r => [r, {sector: sectors[Math.min(sectors.length - 1, Math.floor(rand() ** 1.5 * sectors.length))], year: 2026 - Math.floor(rand() ** 2 * 26)}]));
    // The display rows carry the invented sector and year, so a click on either view narrows the picks (no random draw is added).
    const kept = rows.filter(r => Math.min(r.pattern_rank, r.balanced_rank) <= 50);
    if (kept.length === result.rows.length) result.rows.forEach((d, i) => { const x = extra.get(kept[i]); d.sector = kept[i].kind === 'Business' ? x.sector : ''; d.joined = String(x.year); });
    const table = (list, nameOf, flags) => { const g = new Map(); list.forEach((r, i) => { const n = nameOf(r), x = g.get(n) || {name: n, clients: 0, flagged: 0}; x.clients++; if (flags[i]) x.flagged++; g.set(n, x); }); return [...g.values()].filter(x => x.clients >= 30); };
    const shuffled = f => { for (let i = f.length - 1; i > 0; i--) { const j = Math.floor(rand() * (i + 1)); [f[i], f[j]] = [f[j], f[i]]; } return f; };
    const share = (as, n) => Math.round((as + 1) / (n + 1) * 1000) / 1000, N = 500;
    const test = (list, nameOf) => {
      const flags = list.map(flagged), b = flags.filter(Boolean).length / list.length;
      const stats = f => { const z = table(list, nameOf, f).map(x => (x.flagged - x.clients * b) / Math.sqrt(x.clients * b * (1 - b))); return [Math.max(...z.map(Math.abs)), z.reduce((s, v) => s + v * v, 0)]; };
      const [far, all] = stats(flags), f = [...flags]; let farAs = 0, allAs = 0;
      for (let n = 0; n < N; n++) { const [a, c] = stats(shuffled(f)); if (a >= far) farAs++; if (c >= all) allAs++; }
      const groups = table(list, nameOf, flags).map(x => { const mean = x.clients * b, sd = Math.sqrt(mean * (1 - b)); return {...x, low: Math.max(0, Math.round(mean - 1.96 * sd)), high: Math.round(mean + 1.96 * sd)}; });
      return {groups, single_p: share(farAs, N), uneven_p: share(allAs, N)}; };
    const place = test(rows, r => names[r.province] || 'Smaller provinces and territories');
    result.portfolio.place_test = {single_p: place.single_p, uneven_p: place.uneven_p};
    const firms = rows.filter(r => r.kind === 'Business'), sector = test(firms, r => extra.get(r).sector), year = test(rows, r => String(extra.get(r).year));
    const years = rows.map(r => extra.get(r).year), mid = years.reduce((s, v) => s + v, 0) / years.length, flags = rows.map(flagged);
    const lean = f => Math.abs(years.reduce((s, y, i) => s + (y - mid) * (f[i] ? 1 : 0), 0)), seen = lean(flags), f = [...flags]; let as = 0;
    for (let n = 0; n < N; n++) if (lean(shuffled(f)) >= seen) as++;
    result.portfolio.cuts = [
      {key: 'sector', label: 'Business sector', one: 'business sector', many: 'business sectors', single_p: sector.single_p, uneven_p: sector.uneven_p, groups: sector.groups.sort((a, b) => b.clients - a.clients)},
      {key: 'year', label: 'Year joined', one: 'joining year', many: 'joining years', trend_p: share(as, N), groups: year.groups.sort((a, b) => a.name - b.name)}];
  }
}
// An invented "act first" box, so the example page shows where linked clients and unsupported stories appear. No real name.
result.actfirst = {"clients":2,"strong":1,"possible":1,"rejected":3,"networks":[{"name":"An invented sanctioned network","clients":2,"by":"invented list, invented date","link":""}],"story":{"asked":4,"documents":3,"word":1}};
result.example = true;
writeFileSync(new URL('../example.mjs', import.meta.url),
  '// Invented clients made by tools/make-example.mjs. Not competition data.\nexport default ' + JSON.stringify(result) + ';\n');
console.log('example.mjs:', result.rows.length, 'rows; businesses in pooled top 50:', result.businessCount);
