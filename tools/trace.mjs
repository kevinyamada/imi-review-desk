// Shows the ranking code at work on ONE client, so a person can follow it with a calculator.
// It runs the same release.mjs as the page and prints, for the client in a given place on the list:
// the money figures the code read, each figure's rank among similar clients, the four pattern scores
// (each the LOWEST of its measures) and the final score (the BEST pattern).
// It prints no client id and no name. The data are simulated and do not reflect real customers,
// transactions or business activity.
//   node tools/trace.mjs path/to/task2-data.zip            the first person on the list
//   node tools/trace.mjs path/to/task2-data.zip 7          the seventh person
//   node tools/trace.mjs path/to/task2-data.zip 3 business  the third business
import {readFileSync} from 'node:fs';
import {readClients, rankAll} from '../release.mjs';

const [zip, placeArg, kindArg] = process.argv.slice(2);
if (!zip) { console.error('usage: node tools/trace.mjs path/to/task2-data.zip [place] [business]'); process.exit(1); }
const place = Number(placeArg) || 1, kind = /^b/i.test(kindArg ?? '') ? 'Business' : 'Individual';

const bytes = readFileSync(zip);
const clients = await readClients(bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength));
const rows = rankAll([...clients.values()]);
const r = rows.find(x => x.kind === kind && x.pattern_rank === place);
if (!r) { console.error(`no ${kind} in place ${place}`); process.exit(1); }

const money = x => '$' + Math.round(x).toLocaleString('en-CA');
const rank = x => (100 * x).toFixed(1);
const MEASURES = {
  cash_in: ['Cash put in', money], cash_out: ['Cash taken out', money],
  emt_in: ['Email transfers received', money], emt_out: ['Email transfers sent', money],
  emt_in_n: ['Email transfers received, how many', String], emt_out_n: ['Email transfers sent, how many', String],
  wire_in: ['Received from abroad', money], wire_out: ['Sent abroad', money],
  cash_out_share: ['Cash taken out as a share of money received', x => (100 * x).toFixed(1) + '%'],
};
const PATTERNS = [
  ['cash', 'Cash in, email transfers out', ['cash_in', 'emt_out']],
  ['emt', 'Email transfers in and out', ['emt_in', 'emt_out', 'emt_in_n', 'emt_out_n']],
  ['wire', 'International transfers in and out (businesses only)', ['wire_in', 'wire_out']],
  ['out', 'Cash withdrawals', ['cash_out', 'cash_out_share']],
];

console.log(`${kind === 'Business' ? 'Business' : 'Person'} in place ${place} of 5,000 (no id or name is printed)`);
console.log(`Yearly ${kind === 'Business' ? 'sales' : 'income'} on file: ${money(r.profile)}. Compared with ${r.comparison_n.toLocaleString('en-CA')} clients of similar size (release.mjs, peerGroups).`);
console.log(`Money received in the extract: ${money(r.credits)}.\n`);
console.log('STEP 1  the figures the code read (release.mjs, totals), and where each stands among the similar clients');
console.log('        rank 0 = the lowest of the group, 100 = the highest (release.mjs, percentile)\n');
for (const [key, [label, show]] of Object.entries(MEASURES)) {
  console.log(`  ${label.padEnd(46)} ${show(r[key]).padStart(12)}   typical ${show(r['med_' + key]).padStart(10)}   rank ${rank(r['p_' + key]).padStart(5)}`);
}
console.log('\nSTEP 2  each pattern is the LOWEST rank among its measures (release.mjs, assignScores)\n');
for (const [key, label, parts] of PATTERNS) {
  const skipped = key === 'wire' && kind !== 'Business';
  const sum = skipped ? 'not scored for a person' : `lowest of ${parts.map(p => rank(r['p_' + p])).join(', ')}`;
  console.log(`  ${label.padEnd(54)} ${rank(r[key]).padStart(5)}   ${sum}`);
}
const best = PATTERNS.reduce((a, b) => (r[b[0]] > r[a[0]] ? b : a));
console.log(`\nSTEP 3  the score is the BEST pattern: ${rank(r.pattern)}  (${best[1]})`);
console.log(`        Sorted with the other ${kind === 'Business' ? 'businesses' : 'people'}, that is place ${r.pattern_rank}.`);
console.log(`        With the first three patterns only (the December 20 version) the score would be ${rank(r.v1)}, place ${r.v1_rank}.`);
console.log('\nCheck it by hand: open transaction_summary.csv, find this client, and add up the cash and email-transfer lines.');
