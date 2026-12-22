// Builds an invented release in the same file format as the competition archive,
// runs it through the same ranking code, and writes example.mjs for the public page.
// Every client here is made up by this script. No competition data is read.
import {deflateRawSync, crc32} from 'node:zlib';
import {writeFileSync, mkdirSync} from 'node:fs';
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
const people = [['client_id', 'annual_income_cad']], firms = [['client_id', 'annual_sales_cad']];
const activity = [['client_id', 'transaction_summary']];
for (let i = 1; i <= 5000; i++) {
  const id = 'EXAMPLE-P' + String(i).padStart(5, '0');
  const income = rand() < 0.04 ? 0 : Math.round(lognormal(58000, 0.55));
  people.push([id, income]);
  activity.push([id, summary('Individual', income, id)]);
}
for (let i = 1; i <= 5000; i++) {
  const id = 'EXAMPLE-B' + String(i).padStart(5, '0');
  const sales = rand() < 0.02 ? 0 : Math.round(lognormal(450000, 1));
  firms.push([id, sales]);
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
result.example = true;
writeFileSync(new URL('../example.mjs', import.meta.url),
  '// Invented clients made by tools/make-example.mjs. Not competition data.\nexport default ' + JSON.stringify(result) + ';\n');
console.log('example.mjs:', result.rows.length, 'rows; businesses in pooled top 50:', result.businessCount);
