// The viewer accepts only the unmodified December archive. No file leaves this browser.
const release = '5ebb4bbd18574728573537fff938b9f3a71dde500a00244fb04300d46c75654c';
const encoder = new TextEncoder();
const decoder = new TextDecoder('utf-8', { fatal: true });

async function digest(bytes) {
  const hash = await crypto.subtle.digest('SHA-256', bytes);
  return Array.from(new Uint8Array(hash), x => x.toString(16).padStart(2, '0')).join('');
}

async function readArchive(buffer) {
  if (await digest(buffer) !== release) {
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

const fields = ['cash_in','emt_in','emt_out','emt_in_n','emt_out_n','wire_in','wire_out'];
const number = s => Number(s.replaceAll(',', ''));
function totals(text) {
  const out = Object.fromEntries(fields.map(k => [k, 0]));
  let channel = '', cents = 0, count = 0;
  for (const raw of text.split('\n')) {
    const line = raw.trim();
    if (!line) continue;
    if (!line.startsWith('(') && line.endsWith(':')) {
      channel = line.slice(0,-1).toLowerCase();
      continue;
    }
    const match = line.match(/^\(([CD])\) Total: ([\d.,]+), Max: [\d.,]+, Min: [\d.,]+, Count: ([\d,]+)/);
    if (!match) throw Error('Unexpected summary format. Use the original December ZIP.');
    const incoming = match[1] === 'C', amount = number(match[2]), n = number(match[3]);
    if (incoming) { cents += Math.round(amount * 100); count += n; }
    const direction = incoming ? 'in' : 'out';
    if (channel === 'cash' && incoming) out.cash_in += amount;
    if (channel === 'emt') {
      out['emt_'+direction] += amount;
      out['emt_'+direction+'_n'] += n;
    }
    if (channel === 'wire - international') out['wire_'+direction] += amount;
  }
  return {...out, credits: cents/100, credit_count: count};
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

function assignScores(group) {
  for (const f of fields) percentile(group, f, 'p_'+f);
  for (const r of group) {
    r.comparison_n = group.length;
    r.cash = Math.min(r.p_cash_in, r.p_emt_out);
    r.emt = Math.min(r.p_emt_in, r.p_emt_out, r.p_emt_in_n, r.p_emt_out_n);
    r.wire = r.kind === 'Business' ? Math.min(r.p_wire_in, r.p_wire_out) : 0;
    r.pattern = Math.max(r.cash, r.emt, r.wire);
  }
}

const labels = ['Cash and EMT','Two-way EMT','International wires'];
function reason(scores) {
  const best = Math.max(...scores);
  return best ? labels.filter((_,i) => scores[i] === best).join(' / ') : 'No covered combination';
}

function rankGroup(group) {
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
  for (const band of bands.values()) if (band.length >= 200) assignScores(band);
  for (const channel of ['cash','emt','wire']) percentile(group, channel, 'b_'+channel);
  for (const r of group) {
    r.rule = reason([r.cash,r.emt,r.wire]);
    r.balanced_rule = reason([r.b_cash,r.b_emt,r.b_wire]);
    r.balanced = Math.max(r.b_cash,r.b_emt,r.b_wire);
    r.no_cash = Math.max(r.emt,r.wire);
    r.no_wires = Math.max(r.cash,r.emt);
  }
  const ranks = {value:'credits',count:'credit_count',pattern:'pattern',balanced:'balanced',
                 broad:'broad',no_cash:'no_cash',no_wires:'no_wires'};
  for (const [name,key] of Object.entries(ranks)) {
    const order = [...group].sort((a,b) => b[key]-a[key] || (a.tie < b.tie ? -1 : 1));
    order.forEach((r,i) => r[name+'_rank'] = i+1);
  }
}

export async function loadRelease(buffer) {
  const files = await readArchive(buffer);
  const clients = new Map();
  for (const [kind,file,key] of [['Individual','kyc_individual.csv','annual_income_cad'],
                                 ['Business','kyc_smallbusiness.csv','annual_sales_cad']]) {
    for (const row of records(files[file])) clients.set(row.client_id, {kind, profile:Number(row[key])});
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
  const rows = [...clients.values()];
  for (const kind of ['Individual','Business']) {
    const group = rows.filter(r => r.kind === kind);
    if (group.length !== 5000 || group.some(r => !Number.isFinite(r.credits))) {
      throw Error('Could not reconstruct the full release. Try the original ZIP again.');
    }
    rankGroup(group);
  }
  const pooled = [...rows].sort((a,b) => b.credits-a.credits).slice(0,50);
  const businessCount = pooled.filter(r => r.kind === 'Business').length;
  const keep = [...fields, 'kind','credits','credit_count','comparison_n','rule','balanced_rule',
                'value_rank','count_rank','pattern_rank','balanced_rank','broad_rank','no_cash_rank','no_wires_rank'];
  const selected = rows.filter(r => Math.min(r.pattern_rank,r.balanced_rank) <= 50);
  return {businessCount, rows:selected.map(r => Object.fromEntries(keep.map(k => [k,r[k]])))};
}
