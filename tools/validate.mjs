// Checks on the ranking that need no outcome labels. Runs locally.
//   node tools/validate.mjs "C:/path/to/task2-data.zip"          (competition archive)
//   node tools/validate.mjs private/example-release.zip --example  (invented archive)
// Writes private/validation.json and private/validation.md. Aggregates only: no client ids.
import {readFileSync, writeFileSync, mkdirSync} from 'node:fs';
import {pathToFileURL} from 'node:url';
import {readClients, rankAll, rankGroup, peerGroups, measures, kinds} from '../release.mjs';

const raw = ['kind', 'profile', ...measures, 'credits', 'credit_count', 'tie'];
const copy = rows => rows.map(r => Object.fromEntries(raw.map(k => [k, r[k]])));
const lists = ['pattern', 'balanced', 'value', 'count'];
const budgets = [10, 25, 50];
const median = values => {
  const v = [...values].sort((a, b) => a - b), m = v.length >> 1;
  return v.length ? (v.length % 2 ? v[m] : (v[m - 1] + v[m]) / 2) : 0;
};
function random(seed) {
  return () => {
    seed |= 0; seed = seed + 0x6D2B79F5 | 0;
    let t = Math.imul(seed ^ seed >>> 15, 1 | seed);
    t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t;
    return ((t ^ t >>> 14) >>> 0) / 4294967296;
  };
}
function shuffle(items, rand) {
  const a = [...items];
  for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(rand() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; }
  return a;
}
const band = r => r.profile > 0 ? Math.floor(Math.log2(r.profile)) : 'none';

// The four patterns as money flows, so a test case can be written in dollars.
const flows = {
  cash: {label: 'Cash in, email transfers out', kinds: ['Individual', 'Business'], pair: [['cash_in'], ['emt_out']]},
  emt: {label: 'Email transfers in and out', kinds: ['Individual', 'Business'], pair: [['emt_in', 'emt_in_n'], ['emt_out', 'emt_out_n']]},
  wire: {label: 'International transfers in and out', kinds: ['Business'], pair: [['wire_in'], ['wire_out']]},
  // The two measures of this pattern share the cash figure, so the "peak together" test skips it.
  // Not planted for businesses: a share of sales is far more cash than a business normally withdraws,
  // so every planted case would be found and the totals would flatter the ranking.
  out: {label: 'Money in, cash withdrawn', kinds: ['Individual', 'Business'], planted: ['Individual'], pair: [['cash_out'], ['cash_out_share']], linked: true}
};

// 1. Detection threshold. Add one pattern to ordinary clients, sized as a share of their own
//    income or sales, with 90% passed on. Which list reaches them, and at what size?
function plant(row, flow, amount, typical, oneSided) {
  const out = oneSided ? 0 : amount * 0.9;
  if (flow === 'cash') {
    row.cash_in += amount; row.emt_out += out; row.emt_out_n += Math.ceil(out / typical.out);
  } else if (flow === 'emt') {
    row.emt_in += amount; row.emt_in_n += Math.ceil(amount / typical.in);
    row.emt_out += out; row.emt_out_n += Math.ceil(out / typical.out);
  } else if (flow === 'wire') {
    row.wire_in += amount; row.wire_out += out;
  } else {
    row.cash_out += out;              // the money arrives by an ordinary deposit and leaves as cash
  }
  row.credits += amount;
  row.credit_count += Math.max(1, Math.round(amount / (flow === 'emt' ? typical.in : typical.credit)));
}

function detection(rows, rand, {doses, hosts, batch, oneSided = false}) {
  const cells = [];
  for (const kind of kinds) {
    const group = rows.filter(r => r.kind === kind);
    const typical = {
      in: median(group.filter(r => r.emt_in_n).map(r => r.emt_in / r.emt_in_n)) || 100,
      out: median(group.filter(r => r.emt_out_n).map(r => r.emt_out / r.emt_out_n)) || 100,
      credit: median(group.filter(r => r.credit_count).map(r => r.credits / r.credit_count)) || 100
    };
    // Hosts are ordinary clients: a recorded income or sales figure, and on no list of 100.
    const ordinary = group.map((r, i) => i).filter(i => group[i].profile > 0 && lists.every(l => group[i][l + '_rank'] > 50));
    for (const [flow, spec] of Object.entries(flows)) {
      if (!(spec.planted ?? spec.kinds).includes(kind)) continue;
      if (oneSided && spec.linked) continue;   // with nothing withdrawn this pattern has no one-sided form
      const chosen = shuffle(ordinary, rand).slice(0, hosts);
      for (const dose of doses) {
        const hit = Object.fromEntries(budgets.map(n => [n, Object.fromEntries(lists.map(l => [l, 0]))]));
        for (let start = 0; start < chosen.length; start += batch) {
          const trial = copy(group), ids = chosen.slice(start, start + batch);
          for (const i of ids) plant(trial[i], flow, dose * trial[i].profile, typical, oneSided);
          rankGroup(trial);
          for (const i of ids) for (const n of budgets) for (const l of lists) if (trial[i][l + '_rank'] <= n) hit[n][l]++;
        }
        cells.push({kind, flow, dose, planted: chosen.length, hit});
      }
    }
  }
  // Every planted case counts once in the totals.
  const total = Object.fromEntries(budgets.map(n => [n, Object.fromEntries(lists.map(l => [l, doses.map(() => 0)]))]));
  const planted = doses.map(() => 0);
  for (const cell of cells) {
    const d = doses.indexOf(cell.dose);
    planted[d] += cell.planted;
    for (const n of budgets) for (const l of lists) total[n][l][d] += cell.hit[n][l];
  }
  return {doses, planted, found: total, cells};
}

// 2. Do the two sides of a pattern peak together more often than if they were unrelated?
//    Shuffle the outgoing side among clients in the same income or sales range.
function together(rows, rand, {level, shuffles}) {
  const out = [];
  for (const kind of kinds) {
    const group = rows.filter(r => r.kind === kind);
    const byBand = new Map();
    group.forEach((r, i) => { const b = band(r); if (!byBand.has(b)) byBand.set(b, []); byBand.get(b).push(i); });
    for (const [flow, spec] of Object.entries(flows)) {
      if (!spec.kinds.includes(kind) || spec.linked) continue;
      const side = fields => group.map(r => Math.min(...fields.map(f => r['p_' + f])) >= level);
      const incoming = side(spec.pair[0]), outgoing = side(spec.pair[1]);
      const observed = group.filter((_, i) => incoming[i] && outgoing[i]).length;
      let sum = 0, atLeast = 0;
      for (let s = 0; s < shuffles; s++) {
        let joint = 0;
        for (const members of byBand.values()) {
          const mixed = shuffle(members, rand);
          members.forEach((i, k) => { if (incoming[i] && outgoing[mixed[k]]) joint++; });
        }
        sum += joint; if (joint >= observed) atLeast++;
      }
      const expected = sum / shuffles;
      out.push({kind, flow, level, observed, expected: +expected.toFixed(2),
                ratio: expected ? +(observed / expected).toFixed(1) : null, p: (atLeast + 1) / (shuffles + 1)});
    }
  }
  return out;
}

// 3. Stability. Re-rank on random 80% samples: how often does an original pick stay a pick?
function stability(rows, rand, {samples, share}) {
  const out = [];
  for (const kind of kinds) {
    const group = rows.filter(r => r.kind === kind);
    for (const list of ['pattern', 'balanced']) for (const n of budgets) {
      const picks = group.map((r, i) => i).filter(i => group[i][list + '_rank'] <= n);
      const seen = new Map(picks.map(i => [i, [0, 0]]));
      for (let s = 0; s < samples; s++) {
        const keep = shuffle(group.map((_, i) => i), rand).slice(0, Math.round(group.length * share));
        const trial = copy(keep.map(i => group[i]));
        rankGroup(trial);
        keep.forEach((i, k) => {
          const tally = seen.get(i);
          if (tally) { tally[1]++; if (trial[k][list + '_rank'] <= Math.ceil(n * share)) tally[0]++; }
        });
      }
      const kept = [...seen.values()].map(([stay, tries]) => stay / tries);
      out.push({kind, list, n, average: +(kept.reduce((a, b) => a + b, 0) / kept.length).toFixed(3),
                steady: kept.filter(x => x >= 0.9).length});
    }
  }
  return out;
}

// 4. Does the size of the comparison group decide who is picked? A percentile tops out at
//    100% in every group, so a small group can fill the list faster than a large one.
function groupSize(rows) {
  const edges = [[0, 399, '200 to 399'], [400, 999, '400 to 999'], [1000, 1999, '1,000 to 1,999'], [2000, 4999, '2,000 to 4,999'], [5000, 5000, 'Whole client type']];
  return kinds.flatMap(kind => edges.map(([low, high, label]) => {
    const members = rows.filter(r => r.kind === kind && r.comparison_n >= low && r.comparison_n <= high);
    const rate = n => members.length ? +(members.filter(r => r.pattern_rank <= n).length / members.length * 1000).toFixed(1) : null;
    return {kind, group: label, clients: members.length, picks25: members.filter(r => r.pattern_rank <= 25).length,
            per1000at25: rate(25), picks50: members.filter(r => r.pattern_rank <= 50).length, per1000at50: rate(50)};
  }).filter(x => x.clients));
}

// 5. A different yardstick: how many times the typical similar client, instead of a percentile.
//    Uses log amounts against the peer median, scaled by the peer spread (median absolute deviation).
const scale = (f, v) => Math.log1p(f.endsWith('_share') ? v * 100 : v);   // shares in percentage points
function magnitude(rows) {
  const out = [];
  for (const kind of kinds) {
    const group = rows.filter(r => r.kind === kind);
    const big = peerGroups(group);
    const inBig = new Set(big.flat());
    const peers = [...big, group.filter(r => !inBig.has(r))];
    const whole = Object.fromEntries(measures.map(f => {
      const logs = group.map(r => scale(f, r[f])), mid = median(logs);
      return [f, [mid, Math.max(1.4826 * median(logs.map(x => Math.abs(x - mid))), 0.25)]];
    }));
    peers.forEach((members, index) => {
      for (const f of measures) {
        // The leftover clients are compared with the whole client type, as in the main ranking.
        const [mid, spread] = index === peers.length - 1 ? whole[f] : (() => {
          const logs = members.map(r => scale(f, r[f])), m = median(logs);
          return [m, Math.max(1.4826 * median(logs.map(x => Math.abs(x - m))), 0.25)];
        })();
        for (const r of members) r['z_' + f] = (scale(f, r[f]) - mid) / spread;
      }
    });
    for (const r of group) {
      const score = spec => Math.min(...spec.pair.flat().map(f => r['z_' + f]));
      r.z = Math.max(...Object.values(flows).filter(spec => spec.kinds.includes(kind)).map(score));
    }
    [...group].sort((a, b) => b.z - a.z || (a.tie < b.tie ? -1 : 1)).forEach((r, i) => r.z_rank = i + 1);
    for (const n of budgets) {
      out.push({kind, n, shared: group.filter(r => r.z_rank <= n && r.pattern_rank <= n).length,
                neitherSize: group.filter(r => r.z_rank <= n && r.value_rank > n && r.count_rank > n).length,
                wholeTypeShare: +(group.filter(r => r.z_rank <= n && r.comparison_n === 5000).length / n).toFixed(2)});
    }
  }
  return out;
}

// 6. Ties at the cut-off, settled by a fixed hash rather than by evidence.
function ties(rows) {
  return kinds.flatMap(kind => budgets.map(n => {
    const group = rows.filter(r => r.kind === kind);
    const last = group.find(r => r.pattern_rank === n).pattern;
    return {kind, n, tiedAtCut: group.filter(r => r.pattern === last).length,
            tiedInside: group.filter(r => r.pattern === last && r.pattern_rank <= n).length};
  }));
}

export function validate(rows, {seed = 58, quick = false} = {}) {
  const rand = random(seed);
  const result = {
    detection: detection(rows, rand, {doses: [0.05, 0.1, 0.25, 0.5, 1, 2], hosts: quick ? 40 : 120, batch: 4}),
    together: together(rows, rand, {level: 0.95, shuffles: quick ? 200 : 1000}),
    stability: stability(rows, rand, {samples: quick ? 30 : 100, share: 0.8}),
    groupSize: groupSize(rows),
    magnitude: magnitude(rows),
    ties: ties(rows)
  };
  // Control, run last so the numbers above do not depend on it: money arrives but none is passed on.
  // A list that needs both sides of a pattern should mostly ignore these.
  result.control = detection(rows, rand, {doses: [1, 2], hosts: quick ? 40 : 120, batch: 4, oneSided: true});
  return result;
}

// Staff calls: how many clients on each list of n per client type had already been phoned about
// their payments. `called` is a set of client ids; only counts leave this function.
export function followup(rows, called) {
  const found = {};
  for (const n of budgets) {
    found[n] = Object.fromEntries([...lists, 'v1'].map(l => [l, rows.filter(r => r[l + '_rank'] <= n && called.has(r.client_id)).length]));
    found[n].luck = Math.round(kinds.reduce((sum, kind) => { const group = rows.filter(r => r.kind === kind);
      return sum + n * group.filter(r => called.has(r.client_id)).length / group.length; }, 0) * 10) / 10;
  }
  // Each pattern alone: calls among the 25 clients of a type who score highest on it. Clients with
  // no score on the pattern are never counted, so a rare pattern reports fewer than 25: [calls, clients].
  const card = {};
  for (const kind of kinds) {
    const group = rows.filter(r => r.kind === kind);
    card[kind] = {luck: Math.round(25 * group.filter(r => called.has(r.client_id)).length / group.length * 10) / 10};
    for (const flow of Object.keys(flows).filter(flow => flows[flow].kinds.includes(kind))) {
      const top = group.filter(r => r[flow] > 0).sort((a, b) => b[flow] - a[flow] || a.pattern_rank - b.pattern_rank).slice(0, 25);
      card[kind][flow] = [top.filter(r => called.has(r.client_id)).length, top.length];
    }
  }
  // How deep the list stays useful: calls in each block of 25 ranks, per client type.
  const depth = Object.fromEntries(kinds.map(kind => [kind, [0, 25, 50, 75, 100, 125].map(from =>
    rows.filter(r => r.kind === kind && r.pattern_rank > from && r.pattern_rank <= from + 25 && called.has(r.client_id)).length)]));
  return {called: called.size, found, card, depth};
}

// The small part of the results the dashboard draws: found counts by dose, and for the main list
// the counts by pattern and client type at a quarter of income or sales.
export const forDashboard = result => {
  const d = result.detection;
  return {doses: d.doses, planted: d.planted, found: d.found,
    byFlow: d.cells.filter(c => c.dose === 0.25).map(c => ({kind: c.kind, flow: c.flow, planted: c.planted,
      found: Object.fromEntries(budgets.map(n => [n, c.hit[n].pattern]))}))};
};

// A short code for one ranking, so saved results are never joined to a different ranking.
export const fingerprint = async rows => {
  const text = rows.map(r => r.client_id + ',' + r.pattern_rank).sort().join('\n');
  const hash = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text));
  return [...new Uint8Array(hash)].map(b => b.toString(16).padStart(2, '0')).join('').slice(0, 16);
};

export function report(result, label) {
  const table = (head, body) => `| ${head.join(' | ')} |\n|${head.map(() => '---').join('|')}|\n` + body.map(r => `| ${r.join(' | ')} |`).join('\n') + '\n';
  const d = result.detection, pct = (x, of) => Math.round(x / of * 100) + '%';
  const names = {pattern: 'Against similar clients', balanced: 'Each pattern equally', value: 'By money received', count: 'By number of payments'};
  let text = `# Validation checks: ${label}\n\nNo outcome labels exist, so none of this measures accuracy.\n\n`;
  text += `## 1. Detection threshold\n\nOne pattern added to ordinary clients (on no list of 100), sized as a share of their own income or sales, 90% passed on. Share of planted cases reaching the list, all patterns and both client types, ${d.planted[0]} cases per size.\n\n`;
  for (const n of budgets) {
    text += `**${n * 2} reviews**\n\n` + table(['List', ...d.doses.map(x => x * 100 + '% of income or sales')],
      lists.map(l => [names[l], ...d.found[n][l].map((x, i) => pct(x, d.planted[i]))])) + '\n';
  }
  text += `By pattern and client type, 50 reviews, main ranking:\n\n` + table(['Client type', 'Pattern', ...d.doses.map(x => x * 100 + '%')],
    [...new Set(d.cells.map(c => c.kind + '|' + c.flow))].map(key => {
      const [kind, flow] = key.split('|');
      return [kind, flows[flow].label, ...d.doses.map(dose => { const c = d.cells.find(x => x.kind === kind && x.flow === flow && x.dose === dose); return pct(c.hit[25].pattern, c.planted); })];
    })) + '\n';
  const c = result.control;
  text += `One-sided control: the same money arrives but none is passed on. A list that needs both sides should rarely pick these.\n\n` +
    table(['List, 50 reviews', ...c.doses.map(x => x * 100 + '% of income or sales')], lists.map(l => [names[l], ...c.found[25][l].map((x, i) => pct(x, c.planted[i]))])) + '\n';
  text += `## 2. Do both sides peak together?\n\nClients in the top 5% of similar clients on both sides of a pattern, against the count expected if the two sides were unrelated within an income or sales range.\n\n` +
    table(['Client type', 'Pattern', 'Observed', 'Expected', 'Ratio', 'p'], result.together.map(t => [t.kind, flows[t.flow].label, t.observed, t.expected, t.ratio ?? 'n/a', t.p.toFixed(3)])) + '\n';
  text += `## 3. Stability on 80% samples\n\nAverage share of samples in which an original pick stays a pick, and how many picks stay in at least 90% of samples.\n\n` +
    table(['Client type', 'List', 'Reviews per type', 'Average kept', 'Steady picks'], result.stability.map(s => [s.kind, names[s.list], s.n, pct(s.average, 1), `${s.steady} of ${s.n}`])) + '\n';
  text += `## 4. Comparison group size\n\nPicks per 1,000 clients by the size of the comparison group. Equal rates would mean group size does not matter.\n\n` +
    table(['Client type', 'Comparison group', 'Clients', 'Picks of 25', 'Per 1,000', 'Picks of 50', 'Per 1,000'], result.groupSize.map(g => [g.kind, g.group, g.clients, g.picks25, g.per1000at25, g.picks50, g.per1000at50])) + '\n';
  text += `## 5. Multiples of the typical client instead of percentiles\n\n` +
    table(['Client type', 'Reviews per type', 'Shared with main list', 'On neither size list', 'Share compared with whole type'], result.magnitude.map(m => [m.kind, m.n, `${m.shared} of ${m.n}`, `${m.neitherSize} of ${m.n}`, pct(m.wholeTypeShare, 1)])) + '\n';
  text += `## 6. Ties at the cut-off\n\n` + table(['Client type', 'Reviews per type', 'Clients tied at the last score', 'Of them picked'], result.ties.map(t => [t.kind, t.n, t.tiedAtCut, t.tiedInside])) + '\n';
  return text;
}

if (import.meta.url === pathToFileURL(process.argv[1]).href) {
  const source = process.argv[2], example = process.argv.includes('--example');
  if (!source) { console.error('Give the path to the archive.'); process.exit(1); }
  const file = readFileSync(source);
  const clients = await readClients(file.buffer.slice(file.byteOffset, file.byteOffset + file.byteLength), {verify: !example});
  const started = Date.now();
  const result = validate(rankAll([...clients.values()]), {quick: process.argv.includes('--quick')});
  mkdirSync(new URL('../private/', import.meta.url), {recursive: true});
  const name = example ? 'example-validation' : 'validation';
  writeFileSync(new URL(`../private/${name}.json`, import.meta.url), JSON.stringify(result, null, 1));
  writeFileSync(new URL(`../private/${name}.md`, import.meta.url), report(result, example ? 'invented example archive' : 'December release'));
  console.log(`Wrote private/${name}.md and .json in ${Math.round((Date.now() - started) / 1000)} s`);
}
