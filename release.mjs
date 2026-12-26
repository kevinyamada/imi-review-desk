// Reads the December archive and ranks every client. Runs locally (Node tools); nothing is uploaded.
const release = '5ebb4bbd18574728573537fff938b9f3a71dde500a00244fb04300d46c75654c';
const encoder = new TextEncoder();
const decoder = new TextDecoder('utf-8', { fatal: true });

async function digest(bytes) {
  const hash = await crypto.subtle.digest('SHA-256', bytes);
  return Array.from(new Uint8Array(hash), x => x.toString(16).padStart(2, '0')).join('');
}

async function readArchive(buffer, verify) {
  if (verify && await digest(buffer) !== release) {
    throw Error('This file does not match the December release. Choose the original task2-data.zip from Quercus, without extracting or repacking it.');
  }
  const view = new DataView(buffer);
  const u16 = i => view.getUint16(i, true);
  const u32 = i => view.getUint32(i, true);
  let end = buffer.byteLength - 22;
  while (end > 0 && u32(end) !== 0x06054b50) end--;
  let entry = u32(end + 16);
  const files = {};
  for (let i = 0; i < u16(end + 10); i++) {
    const name = decoder.decode(new Uint8Array(buffer, entry + 46, u16(entry + 28)));
    const local = u32(entry + 42);
    const start = local + 30 + u16(local + 26) + u16(local + 28);
    if (name !== 'branch_notes.csv') {
      const compressed = new Blob([buffer.slice(start, start + u32(entry + 20))]);
      const stream = compressed.stream().pipeThrough(new DecompressionStream('deflate-raw'));
      files[name] = decoder.decode(await new Response(stream).arrayBuffer());
    }
    entry += 46 + u16(entry + 28) + u16(entry + 30) + u16(entry + 32);
  }
  return files;
}

function* records(text) {
  let row = [], quoted = false, value = '', headers;
  for (let i = 0; i <= text.length; i++) {
    const c = text[i] ?? '\n';
    if (c === '"') {
      if (quoted && text[i+1] === '"') { value += '"'; i++; }
      else quoted = !quoted;
    } else if (!quoted && (c === ',' || c === '\n')) {
      row.push(value);
      value = '';
      if (c === ',') continue;
      if (!headers) headers = row;
      else if (row.length > 1) yield Object.fromEntries(headers.map((k, j) => [k, row[j]]));
      row = [];
    } else if (c !== '\r') value += c;
  }
}

const fields = ['cash_in','emt_in','emt_out','emt_in_n','emt_out_n','wire_in','wire_out','cash_out','cash_out_share'];
const number = s => Number(s.replaceAll(',', ''));
function totals(text) {
  const out = Object.fromEntries(fields.map(k => [k, 0]));
  const shown = {cash_out_n: 0, cash_out_max: 0};   // shown on the card only; never ranked
  let channel = '', cents = 0, count = 0;
  for (const raw of text.split('\n')) {
    const line = raw.trim();
    if (!line) continue;
    if (!line.startsWith('(') && line.endsWith(':')) {
      channel = line.slice(0,-1).toLowerCase();
      continue;
    }
    const match = line.match(/^\(([CD])\) Total: ([\d.,]+), Max: ([\d.,]+), Min: [\d.,]+, Count: ([\d,]+)/);
    if (!match) throw Error('Unexpected summary format. Use the original December ZIP.');
    const incoming = match[1] === 'C', amount = number(match[2]), n = number(match[4]);
    if (incoming) { cents += Math.round(amount * 100); count += n; }
    const direction = incoming ? 'in' : 'out';
    if (channel === 'cash') out[incoming ? 'cash_in' : 'cash_out'] += amount;
    if (channel === 'cash' && !incoming) { shown.cash_out_n += n; shown.cash_out_max = Math.max(shown.cash_out_max, number(match[3])); }
    if (channel === 'emt') {
      out['emt_'+direction] += amount;
      out['emt_'+direction+'_n'] += n;
    }
    if (channel === 'wire - international') out['wire_'+direction] += amount;
  }
  return {...out, ...shown, credits: cents/100, credit_count: count};
}

// Match MySQL PERCENT_RANK, including the lowest rank for a tie.
function percentile(group, key, dest) {
  const sorted = [...group].sort((a,b) => a[key] - b[key]);
  let rank = 0;
  sorted.forEach((r,i) => {
    if (i && r[key] !== sorted[i-1][key]) rank = i;
    r[dest] = rank / (group.length - 1);
  });
}

function median(group, key) {
  const v = group.map(r => r[key]).sort((a,b) => a-b), m = v.length >> 1;
  return v.length % 2 ? v[m] : (v[m-1] + v[m]) / 2;
}

function assignScores(group) {
  for (const f of fields) percentile(group, f, 'p_'+f);
  const typical = Object.fromEntries(fields.map(f => [f, median(group, f)]));
  for (const r of group) {
    for (const f of fields) r['med_'+f] = typical[f];
    r.comparison_n = group.length;
    r.cash = Math.min(r.p_cash_in, r.p_emt_out);
    r.emt = Math.min(r.p_emt_in, r.p_emt_out, r.p_emt_in_n, r.p_emt_out_n);
    r.wire = r.kind === 'Business' ? Math.min(r.p_wire_in, r.p_wire_out) : 0;
    r.out = Math.min(r.p_cash_out, r.p_cash_out_share);
    r.pattern = Math.max(r.cash, r.emt, r.wire, r.out);
  }
}

// Similar clients: income or sales ranges that double in size, with neighbouring ranges joined
// until each group holds at least 200 clients. Clients with no stated figure are not in a group.
export function peerGroups(group) {
  const bands = new Map();
  for (const row of group) {
    if (!(row.profile > 0)) continue;
    const band = Math.floor(Math.log2(row.profile));
    if (!bands.has(band)) bands.set(band, []);
    bands.get(band).push(row);
  }
  const blocks = [];
  let current = [];
  for (const band of [...bands.keys()].sort((a,b) => a-b)) {
    current.push(...bands.get(band));
    if (current.length >= 200) { blocks.push(current); current = []; }
  }
  if (current.length) blocks.length ? blocks.at(-1).push(...current) : blocks.push(current);
  return blocks.filter(block => block.length >= 200);
}

const labels = ['Cash and EMT','Two-way EMT','International wires','Cash withdrawn'];
function reason(scores) {
  const best = Math.max(...scores);
  return best ? labels.filter((_,i) => scores[i] === best).join(' / ') : 'No covered combination';
}

export function rankGroup(group) {
  for (const r of group) r.cash_out_share = r.credits > 0 ? r.cash_out / r.credits : 0;
  assignScores(group);
  const bands = new Map();
  for (const row of group) {
    row.broad = row.pattern;
    if (row.profile > 0) {
      const band = Math.floor(Math.log2(row.profile));
      if (!bands.has(band)) bands.set(band, []);
      bands.get(band).push(row);
    }
  }
  // The December 20 version, kept so that every change to the list can be counted: three patterns,
  // and a range with fewer than 200 clients compared with the whole client type.
  for (const band of bands.values()) if (band.length >= 200) assignScores(band);
  for (const r of group) r.v1 = Math.max(r.cash, r.emt, r.wire);
  // The current version: four patterns, small ranges joined with their neighbours.
  for (const block of peerGroups(group)) assignScores(block);
  for (const channel of ['cash','emt','wire','out']) percentile(group, channel, 'b_'+channel);
  for (const r of group) {
    r.rule = reason([r.cash,r.emt,r.wire,r.out]);
    r.balanced_rule = reason([r.b_cash,r.b_emt,r.b_wire,r.b_out]);
    r.balanced = Math.max(r.b_cash,r.b_emt,r.b_wire,r.b_out);
    r.no_cash = Math.max(r.emt,r.wire,r.out);
    r.no_wires = Math.max(r.cash,r.emt,r.out);
    r.no_out = Math.max(r.cash,r.emt,r.wire);
  }
  const ranks = {value:'credits',count:'credit_count',pattern:'pattern',balanced:'balanced',
                 broad:'broad',no_cash:'no_cash',no_wires:'no_wires',no_out:'no_out',v1:'v1'};
  for (const [name,key] of Object.entries(ranks)) {
    const order = [...group].sort((a,b) => b[key]-a[key] || (a.tie < b.tie ? -1 : 1));
    order.forEach((r,i) => r[name+'_rank'] = i+1);
  }
}

export const kinds = ['Individual','Business'];
export const measures = fields;

// Every client in the archive, keyed by id, with channel totals and a stable tie-break.
export async function readClients(buffer, {verify = true} = {}) {
  const files = await readArchive(buffer, verify);
  const clients = new Map();
  for (const [kind,file,key] of [['Individual','kyc_individual.csv','annual_income_cad'],
                                 ['Business','kyc_smallbusiness.csv','annual_sales_cad']]) {
    for (const row of records(files[file])) clients.set(row.client_id, {kind, profile:Number(row[key]), province:row.province ?? ''});
  }
  for (const row of records(files['transaction_summary.csv'])) {
    Object.assign(clients.get(row.client_id), totals(row.transaction_summary));
  }
  const ids = [...clients.keys()];
  for (let i=0; i<ids.length; i+=250) {
    await Promise.all(ids.slice(i,i+250).map(async id => {
      clients.get(id).tie = await digest(encoder.encode('IMI-2026-12-20/'+id));
    }));
  }
  return clients;
}

export function rankAll(rows, expect = 5000) { // expect: clients of each type in this release; pass 0 to rank another extract
  for (const kind of kinds) {
    const group = rows.filter(r => r.kind === kind);
    if ((expect && group.length !== expect) || group.length < 2 || group.some(r => !Number.isFinite(r.credits))) {
      throw Error('Could not reconstruct the full release. Try the original ZIP again.');
    }
    rankGroup(group);
  }
  return rows;
}

// Display fields only: no ids, names or notes leave this function.
export function snapshot(rows) {
  const pooled = [...rows].sort((a,b) => b.credits-a.credits).slice(0,50);
  const businessCount = pooled.filter(r => r.kind === 'Business').length;
  const keep = [...fields, ...fields.map(f => 'p_'+f), ...fields.map(f => 'med_'+f),
                'kind','province','cash_out_n','cash_out_max','credits','credit_count','comparison_n','rule','balanced_rule',
                'value_rank','count_rank','pattern_rank','balanced_rank','broad_rank','no_cash_rank','no_wires_rank','no_out_rank','v1_rank'];
  const selected = rows.filter(r => Math.min(r.pattern_rank,r.balanced_rank) <= 50);
  return {version:3, businessCount, rows:selected.map(r => Object.fromEntries(keep.map(k => [k,r[k]])))};
}

export async function loadRelease(buffer, options) {
  return snapshot(rankAll([...(await readClients(buffer, options)).values()], options?.expect));
}
