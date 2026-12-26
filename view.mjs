const el = id => document.getElementById(id);
const number = new Intl.NumberFormat('en-CA', {maximumFractionDigits: 0});
const count = value => number.format(value);
const money = value => '$' + number.format(value);
const whole = share => Math.round(share * 100) + '%';
const percent = share => String(Math.floor(share * 1000) / 10) + '%';   // rounds down, so never a false 100%

// Small DOM builder. Widths are set through the style object because the page's
// content security policy does not allow style attributes in markup.
function h(tag, props, ...children) {
  const node = document.createElement(tag);
  for (const [key, value] of Object.entries(props || {})) {
    if (value == null || value === false) continue;
    if (key === 'class') node.className = value;
    else if (key === 'text') node.textContent = value;
    else if (key === 'css') for (const [name, x] of Object.entries(value)) node.style.setProperty(name, x);
    else if (key.startsWith('on')) node[key] = value;
    else node.setAttribute(key, value === true ? '' : value);
  }
  node.append(...children.flat(Infinity).filter(child => child != null && child !== false));
  return node;
}

function svg(tag, props, ...children) {
  const node = document.createElementNS('http://www.w3.org/2000/svg', tag);
  for (const [key, value] of Object.entries(props || {})) if (value != null) node.setAttribute(key, value);
  node.append(...children.flat(Infinity).filter(child => child != null && child !== false));
  return node;
}

const bulletin = ['FINTRAC special bulletin on extortion, 2026', 'https://fintrac-canafe.canada.ca/intel/bulletins/csad-dsac-eng'];
const alert = ['FINTRAC operational alert on trade, 2018', 'https://fintrac-canafe.canada.ca/intel/operation/oai-ml-eng'];
const fraud = ['FINTRAC special bulletin on fraud, 2020', 'https://fintrac-canafe.canada.ca/intel/operation/covid-eng'];
const romance = ['FINTRAC operational alert on romance fraud, 2019', 'https://fintrac-canafe.canada.ca/intel/operation/rf-eng'];
const provinces = {ON: 'Ontario', QC: 'Quebec', BC: 'British Columbia', AB: 'Alberta', MB: 'Manitoba', SK: 'Saskatchewan', NS: 'Nova Scotia', NB: 'New Brunswick', NL: 'Newfoundland and Labrador'};
const region = row => provinces[row.province] || 'Smaller provinces and territories';
// `unconfirmed` lists the client types for which the pattern rests on its public source alone: staff calls neither
// support nor refute it. It mirrors the verdict column of private/task3/gate.csv (analysis/gate.py).
const patterns = {
  'Cash and EMT': {
    slot: 'p1', title: 'Cash in, email transfers out',
    fields: [['Cash received', 'cash_in', money], ['Sent by email transfer', 'emt_out', money]],
    why: 'Cash sales could cover ordinary bills.',
    ask: 'Do the dates and recipients match the bills?',
    unconfirmed: ['Business'],
    source: bulletin
  },
  'Two-way EMT': {
    slot: 'p2', title: 'Email transfers in and out',
    fields: [['Received by email transfer', 'emt_in', money], ['Sent by email transfer', 'emt_out', money],
             ['Transfers received', 'emt_in_n', count], ['Transfers sent', 'emt_out_n', count]],
    why: 'Shared bills or customer payments could explain this.',
    ask: 'Who sent and received the money, and why?',
    unconfirmed: ['Individual', 'Business'],
    source: bulletin
  },
  'International wires': {
    slot: 'p3', title: 'International transfers in and out',
    fields: [['Received from abroad', 'wire_in', money], ['Sent abroad', 'wire_out', money]],
    why: 'The business may import and export goods.',
    ask: 'Do the invoices match the trading partners and dates?',
    unconfirmed: ['Business'],
    source: alert
  },
  'Cash withdrawn': {
    slot: 'p4', title: 'Unusual cash withdrawals',
    fields: [['Cash withdrawn', 'cash_out', money], ['Share of money received', 'cash_out_share', whole]],
    why: 'A savings circle, shared household costs, or wages and tips paid in cash.',
    ask: 'Who was the cash for, and whose money came in? Did anyone press the client to pay?',
    extra: row => row.cash_out_n ? `Taken out in ${count(row.cash_out_n)} withdrawals. The largest was ${money(row.cash_out_max)}.` : null,
    source: fraud, more: [romance, bulletin]
  }
};
const several = {slot: 'p5', title: 'More than one pattern'};
const kinds = [
  {key: 'Individual', one: 'Person', many: 'People', peers: 'people with similar income', all: 'all 5,000 people'},
  {key: 'Business', one: 'Business', many: 'Small businesses', peers: 'businesses with similar sales', all: 'all 5,000 businesses'}
];

// One whole split into labelled parts. Each part prints its number when it has room.
function bar(parts, total) {
  const shown = parts.filter(part => part.value > 0);
  return h('div', {class: 'bar', role: 'img', 'aria-label': shown.map(p => `${p.label}: ${p.value}`).join(', ')},
    shown.map(part => h('i', {class: part.slot, css: {'flex-grow': part.value}, title: `${part.label}: ${part.value}`},
      part.value / total >= 0.06 ? String(part.value) : '')));
}
const key = parts => h('div', {class: 'keys'},
  parts.map(part => h('span', null, h('i', {class: part.slot}), `${part.label} · ${part.value}`)));

// Planted-case test: share of test cases each list reaches, by size of the planted activity.
const marks = {
  ours: (x, y) => svg('circle', {cx: x, cy: y, r: 5}),
  value: (x, y) => svg('rect', {x: x - 4.5, y: y - 4.5, width: 9, height: 9}),
  count: (x, y) => svg('path', {d: `M${x} ${y - 6}L${x + 6} ${y + 4.5}H${x - 6}Z`})
};
function lineChart(box, checks, n, method) {
  const series = [['ours', 'Our picks', checks.found[n][method]],
                  ['value', 'Biggest accounts', checks.found[n].value],
                  ['count', 'Busiest accounts', checks.found[n].count]];
  const share = (found, i) => found[i] / checks.planted[i];
  const width = Math.max(box.clientWidth, 280), height = 266, left = 46, right = 44, top = 30, bottom = 58;
  const x = i => left + i * (width - left - right) / (checks.doses.length - 1);
  const y = v => top + (1 - v) * (height - top - bottom);
  const label = dose => dose * 100 + '%';
  const chart = svg('svg', {width, height, viewBox: `0 0 ${width} ${height}`, role: 'img',
    'aria-label': series.map(([, name, found]) => `${name}: ` + checks.doses.map((d, i) => `${Math.round(share(found, i) * 100)}% at ${label(d)}`).join(', ')).join('. ')},
    [0, 0.5, 1].map(v => [svg('line', {class: 'grid', x1: left, x2: width - right, y1: y(v), y2: y(v)}),
      svg('text', {class: 'axis', x: left - 8, y: y(v) + 5, 'text-anchor': 'end'}, v * 100 + '%')]),
    checks.doses.map((d, i) => svg('text', {class: 'axis', x: x(i), y: height - bottom + 22, 'text-anchor': 'middle'}, label(d))),
    svg('text', {class: 'axis', x: (left + width - right) / 2, y: height - 8, 'text-anchor': 'middle'},
      width < 480 ? 'Size, share of income or sales' : 'Size of the fake case, as a share of the client’s income or sales'),
    [...series].reverse().map(([id, name, found]) => svg('g', {class: 'series ' + id},
      svg('polyline', {points: found.map((_, i) => `${x(i)},${y(share(found, i))}`).join(' ')}),
      found.map((count, i) => { const mark = marks[id](x(i), y(share(found, i)));
        mark.append(svg('title', null, `${name}: ${count} of ${checks.planted[i]} found at ${label(checks.doses[i])}`)); return mark; }))),
    (() => { const found = series[0][2], last = found.length - 1;
      return svg('text', {class: 'end', x: x(last), y: y(share(found, last)) - 12, 'text-anchor': 'middle'}, Math.round(share(found, last) * 100) + '%'); })());
  const legend = h('div', {class: 'keys'}, series.map(([id, name]) => {
    const icon = svg('svg', {width: 16, height: 16, viewBox: '0 0 16 16', class: 'series ' + id, 'aria-hidden': 'true'}, marks[id](8, 8));
    return h('span', null, icon, name);
  }));
  box.replaceChildren(legend, chart);
}

// One line in the accent colour: a public series over the years, last point and peak labelled.
function trendChart(box, years, values) {
  const width = Math.max(box.clientWidth, 280), height = 210, left = 40, right = 30, top = 26, bottom = 30;
  const max = Math.ceil(Math.max(...values) / 10) * 10, last = values.length - 1, peak = values.indexOf(Math.max(...values));
  const x = i => left + i * (width - left - right) / last, y = v => top + (1 - v / max) * (height - top - bottom);
  const every = width < 520 ? 3 : 1;
  box.replaceChildren(svg('svg', {width, height, viewBox: `0 0 ${width} ${height}`, role: 'img',
    'aria-label': years.map((year, i) => `${year}: ${values[i]}`).join(', ')},
    [0, max / 2, max].map(v => [svg('line', {class: 'grid', x1: left, x2: width - right, y1: y(v), y2: y(v)}),
      svg('text', {class: 'axis', x: left - 8, y: y(v) + 5, 'text-anchor': 'end'}, String(v))]),
    years.map((year, i) => (last - i) % every === 0 && svg('text', {class: 'axis', x: x(i), y: height - 8, 'text-anchor': 'middle'}, String(year))),
    svg('g', {class: 'series ours'},
      svg('polyline', {points: values.map((v, i) => `${x(i)},${y(v)}`).join(' ')}),
      values.map((v, i) => { const dot = svg('circle', {cx: x(i), cy: y(v), r: 4.5}); dot.append(svg('title', null, `${years[i]}: ${v} per 100,000 people`)); return dot; })),
    [...new Set([peak, last])].map(i => svg('text', {class: 'end', x: x(i), y: y(values[i]) - 11, 'text-anchor': i === last ? 'end' : 'middle'}, String(values[i])))));
}

const products = {cash_in: 'Cash deposited', cash_out: 'Cash withdrawn', emt_in: 'Email transfers received', emt_out: 'Email transfers sent',
  wintl_in: 'Received from abroad', wintl_out: 'Sent abroad', card_in: 'Card payments received', card_out: 'Card payments made',
  cheque_in: 'Cheques deposited', cheque_out: 'Cheques written', payroll_in: 'Pay received', other_in: 'Other money in', other_out: 'Other money out',
  wdom_in: 'Wires received in Canada', wdom_out: 'Wires sent in Canada', eft_in: 'Electronic transfers received'};
const verdicts = {confirmed: 'Passed', 'source only': 'Kept on its source alone', 'not adopted': 'Not added', 'backed, not added': 'Backed, adds no one new', 'cannot test': 'Too rare to test', 'does not apply': '–'};

// The whole bank: where the flagged clients are, which money they move, one outside trend, and the test for new patterns.
function bank(p, pick) {
  const share = Math.round(p.base * 100) + '%';
  // Where the flagged clients are: by province, and, when the build gives them, by business sector and by the year the client joined.
  // Each group is set against the range chance alone gives; the heading follows the shuffle test, not the count of dots outside a band.
  const cuts = [{key: 'place', label: 'Province', one: 'province', many: 'provinces', groups: p.places, ...p.place_test}, ...(p.cuts || [])]
    .map(c => ({...c, pick: pick && pick(c.key)}));
  const two = v => v < 0.01 ? 'under 0.01' : v.toFixed(2);
  const where = cut => {
    const g = cut.groups, top = Math.ceil(Math.max(...g.map(x => Math.max(x.high, x.flagged) / x.clients * 1000)) / 20) * 20;
    const outside = g.filter(x => x.flagged < x.low || x.flagged > x.high).length, byChance = Math.max(1, Math.round(g.length * 0.05));
    const tested = cut.trend_p != null || cut.single_p != null;
    el('wherehead').textContent = cut.trend_p != null ? (cut.trend_p < 0.05 ? `The flag rate moves with the ${cut.one}` : `No trend by ${cut.one}`)
      : cut.uneven_p != null && cut.uneven_p < 0.05 ? `Flags are uneven across ${cut.many}`
      : tested ? (cut.single_p < 0.05 ? `One ${cut.one} stands out` : `No ${cut.one} stands out`)
      : outside ? `${outside} of ${g.length} regions stand out` : 'No province stands out';
    const note = cut.trend_p != null ? `Flag rate against the year: shuffle test, p ${two(cut.trend_p)}.`
      : cut.uneven_p != null && cut.uneven_p < 0.05 ? `Uneven as a whole (shuffle test, p ${two(cut.uneven_p)}). The furthest ${cut.one} alone: p ${two(cut.single_p)}.`
      : tested ? `Shuffle test for the furthest ${cut.one}: p ${two(cut.single_p)}.` : '';
    el('where').replaceChildren(...[
      cuts.length > 1 && h('div', {class: 'chips', role: 'group', 'aria-label': 'Group the clients by'},
        cuts.map(c => h('button', {type: 'button', 'aria-pressed': String(c === cut), onclick: () => where(c), text: c.label}))),
      h('div', {class: 'keys'}, h('span', null, h('i', {class: 'dotkey'}), 'Flagged per 1,000 clients'), h('span', null, h('i', {class: 'bandkey'}), 'What chance alone gives')),
      cut.pick && h('p', {class: 'hint', text: `Select a ${cut.one} to see its picks.`}),
      h('div', {class: g.length > 14 ? 'tight' : null}, g.map(x => { const rate = x.flagged / x.clients * 1000, at = v => v / x.clients * 1000 / top * 100 + '%';
        return h(cut.pick ? 'button' : 'div', {class: 'measure', type: cut.pick && 'button', onclick: cut.pick && (() => cut.pick(x.name)),
          title: `${x.name}: ${x.flagged} of ${count(x.clients)} clients flagged; chance alone gives ${x.low} to ${x.high}` + (cut.pick ? '. Select to see the picks here.' : '')},
          h('span', {text: x.name}),
          h('div', {class: 'track', 'aria-hidden': 'true'},
            h('i', {class: 'band', css: {left: at(x.low), width: `calc(${at(x.high)} - ${at(x.low)})`}}), h('i', {class: 'dot', css: {left: at(x.flagged)}})),
          h('b', {text: Math.round(rate)})); })),
      (note || outside > 0) && h('small', {text: [note, outside && tested ? `${outside} of ${g.length} ${outside === 1 ? 'sits' : 'sit'} outside the range; about ${byChance} would by chance.` : ''].filter(Boolean).join(' ')})].filter(Boolean));
  };
  where(cuts[0]);

  const lead = [...p.products].sort((a, b) => b.share - a.share)[0];
  el('moneyhead').replaceChildren(h('span', {class: 'number', text: whole(lead.share)}),
    ` of ${products[lead.key].toLowerCase()} by ${lead.kind === 'Business' ? 'businesses' : 'people'} runs through the ${share} we flag`);
  const widest = Math.max(...p.products.map(x => x.share));
  el('money').replaceChildren(...kinds.map(kind => h('div', {class: 'depth'}, h('h4', {text: kind.many}),
    p.products.filter(x => x.kind === kind.key).map(x => h('div', {class: 'measure', title: `${count(x.users)} clients use it`},
      h('span', {text: products[x.key] || x.key}),
      h('div', {class: 'track', 'aria-hidden': 'true'}, h('i', {class: 'fill', css: {width: x.share / widest * 100 + '%'}}), h('i', {class: 'tick', css: {left: p.base / widest * 100 + '%'}})),
      h('b', {text: whole(x.share)}))))),
    h('small', null, h('i', {class: 'tickkey'}), `${share}: their share of clients`));

  const t = p.trend, last = t.rate.length - 1, back = Math.max(0, last - 6);
  el('trendhead').replaceChildren(h('span', {class: 'number', text: (t.rate[last] / t.rate[back]).toFixed(1) + '×'}),
    ` the ${t.years[back]} rate: extortion reported to police in Canada, ${t.years[last]}`);
  trendChart(el('trend'), t.years, t.rate);
  let width = el('trend').clientWidth;
  new ResizeObserver(() => { if (el('trend').clientWidth && el('trend').clientWidth !== width) { width = el('trend').clientWidth; trendChart(el('trend'), t.years, t.rate); } }).observe(el('trend'));

  // Would the bank see risk rise? The count above a fixed line, the range chance gives, the alert line, and one drill.
  el('risebox').hidden = !p.monitor;
  if (p.monitor) {
    const m = p.monitor, row = (label, x, title) => { const from = Math.min(x.low ?? Infinity, x.before ?? x.now) * 0.85, top = Math.max(x.alarm, x.after ?? x.now, x.high ?? 0) * 1.06, at = v => (v - from) / (top - from) * 100 + '%';
      return h('div', {class: 'measure', title},
        h('span', {text: label}),
        h('div', {class: 'track', 'aria-hidden': 'true'},
          x.low != null && h('i', {class: 'band', css: {left: at(x.low), width: `calc(${at(x.high)} - ${at(x.low)})`}}),
          x.before != null && h('i', {class: 'dot was', css: {left: at(x.before)}}),
          h('i', {class: 'tick', css: {left: at(x.alarm)}}), h('i', {class: 'dot' + ((x.after ?? x.now) > x.alarm ? ' over' : ''), css: {left: at(x.after ?? x.now)}})),
        h('b', {text: x.after != null ? `${count(x.before)} to ${count(x.after)}` : count(x.now)})); };
    el('risehead').textContent = `${m.count} alarms watch for a rise or a fall`;
    el('rise').replaceChildren(
      h('div', {class: 'keys'}, h('span', null, h('i', {class: 'dotkey'}), 'Clients above the line'), h('span', null, h('i', {class: 'bandkey'}), 'Normal range'), h('span', null, h('i', {class: 'tickkey'}), 'Alarm')),
      row('People, today', m.people, `${m.people.now} people above the line; chance alone gives ${m.people.low} to ${m.people.high}; the alarm sounds above ${m.people.alarm}`),
      row('Businesses, today', m.businesses, `${m.businesses.now} businesses above the line; chance alone gives ${m.businesses.low} to ${m.businesses.high}; the alarm sounds above ${m.businesses.alarm}`),
      m.drill && h('h4', {text: `Drill: ${m.drill.wave} invented cases in one province, before and after`}),
      m.drill && row('That province', m.drill.place, `The province count goes from ${m.drill.place.before} to ${m.drill.place.after}; its alarm sounds above ${m.drill.place.alarm}`),
      m.drill && row('The whole bank', m.drill.bank, `The whole-bank count goes from ${m.drill.bank.before} to ${m.drill.bank.after}; its alarm sounds above ${m.drill.bank.alarm}`),
      m.drill && h('small', {text: m.drill.place.after > m.drill.place.alarm && m.drill.bank.after <= m.drill.bank.alarm
        ? 'The province alarm sounds. The whole-bank alarm does not. That is why the bank should watch by place as well.'
        : 'Each alarm sounds only when its count passes its own line.'}));
  }

  el('gatebox').hidden = !p.gate;
  if (p.gate) {
    const tried = p.gate.filter(g => !g.listed), added = tried.filter(g => g.people === 'confirmed' || g.businesses === 'confirmed').length;
    el('gatehead').textContent = `New patterns must pass a test: ${tried.length} tried, ${added} added`;
    el('gate').replaceChildren(
      h('thead', null, h('tr', null, ['Pattern', 'In the list', 'People', 'Businesses'].map(text => h('th', {scope: 'col', text})))),
      h('tbody', null, p.gate.map(g => h('tr', null, h('th', {scope: 'row', text: g.method}), h('td', {text: g.listed ? 'Yes' : 'No'}),
        [g.people, g.businesses].map(v => h('td', {class: v === 'confirmed' ? 'pass' : null, text: verdicts[v] || v}))))));
  }
}

export function display(data, source) {
  const rows = data.rows;
  const detailed = rows.length > 0 && 'med_cash_in' in rows[0];
  const state = {n: 25, method: 'pattern', filter: null, place: null, chosen: [0, 0]};   // place: {key, name} of the group chosen in the whole-bank view
  const groupOf = {place: region, sector: r => r.sector, year: r => String(r.joined)}, inWords = {place: n => `in ${n}`, sector: n => `in the sector ${n}`, year: n => `clients who joined in ${n}`};
  const calls = data.checks?.followup;
  const quarter = data.checks ? data.checks.doses.indexOf(0.25) : -1, tested = quarter >= 0;

  el('badge').textContent = source === 'team' ? 'December 2026 · Simulated data' : 'Example data';
  // Act first: clients linked to a listed actor, then businesses whose story rests on their word alone. Counts only.
  const act = data.actfirst;
  el('actfirst').hidden = !act;
  if (act) {
    el('actfirsthead').textContent = `Act first: ${act.clients} clients linked to sanctioned networks`;
    el('actfirstbody').replaceChildren(
      ...act.networks.map(net => h('p', {class: 'peers'}, `${net.clients} ${net.clients === 1 ? 'client' : 'clients'} · ${net.name.replace(/^the /, '')} · ${net.by}`)),
      h('p', {}, `${act.strong} strong, ${act.possible} possible. ${act.rejected} look-alikes rejected. None is among the picks below: their behaviour scores are not high.`
        + (act.story ? ` Next: ${act.story.word} ${act.story.word === 1 ? 'business whose story rests on its' : 'businesses whose story rests on their'} word alone (${act.story.asked} asked, ${act.story.documents} showed documents).` : '')));
  }
  el('foot').textContent = source === 'team'
    ? 'These data are simulated and do not reflect real customers, transactions or business activity.'
    : 'Example clients invented for this page. They are not the competition data.';
  const lines = (box, list, total, text) => box.replaceChildren(...list.map(([label, value], i) =>
    h('div', {class: 'measure' + (i ? ' other' : '')},
      h('span', {text: label}),
      h('div', {class: 'track', 'aria-hidden': 'true'}, h('i', {class: 'fill', css: {width: value / total * 100 + '%'}})),
      h('b', {text: (label === 'Random picks' ? '~' : '') + text(value)}))));

  function measure(row, [label, field, format], top) {
    const value = row[field], typical = row['med_' + field];
    const scale = detailed ? Math.max(value, typical) : top;
    let note = null;
    if (detailed) {
      if (!typical) note = value ? 'Most similar clients have none' : null;
      else if (value >= typical) {
        const times = value / typical;
        note = `${times >= 10 ? count(times) : times.toFixed(1)}× the typical ${format(typical)}`;
      } else note = `Typical is ${format(typical)}`;
    }
    return h('div', {class: 'measure'},
      h('span', {text: label}),
      h('div', {class: 'track', 'aria-hidden': 'true'},
        h('i', {class: 'fill', css: {width: (scale ? value / scale * 100 : 0) + '%'}}),
        detailed && typical > 0 && h('i', {class: 'tick', css: {left: typical / scale * 100 + '%'}})),
      h('b', {text: format(value)}),
      note && h('small', null, typical > 0 && h('i', {class: 'tickkey'}), note));
  }

  function card(row, kind, position, list, ruleField) {
    const names = row[ruleField].split(' / ').filter(name => patterns[name]);
    const blocks = names.map(name => {
      const pattern = patterns[name];
      const weakest = Math.min(...pattern.fields.map(([, field]) => row['p_' + field]));
      const peers = row.comparison_n < 5000 ? `${count(row.comparison_n)} ${kind.peers}` : kind.all;
      return [
        h('h3', null, h('i', {class: 'swatch ' + pattern.slot}), pattern.title),
        pattern.fields.map(spec => measure(row, spec, Math.max(...list.map(r => r[spec[1]])))),
        pattern.extra?.(row) ? [h('p', {class: 'peers shape', text: pattern.extra(row)})] : [],
        h('p', {class: 'peers', text: !detailed ? `Compared with ${peers}.`
          : weakest >= 1 ? `The highest of ${peers}.`
          : `Higher than ${percent(weakest)} of ${peers}.`}),
        h('dl', {class: 'review'},
          h('dt', {text: 'Could be innocent'}), h('dd', {text: pattern.why}),
          h('dt', {text: 'What to ask'}), h('dd', {text: pattern.ask}),
          h('dt', {text: 'Evidence'}), h('dd', {text: (pattern.unconfirmed || []).includes(kind.key)
            ? 'Unconfirmed. This pattern rests on its public source alone.' : 'Backed by calls staff had already made.'}),
          h('dt', {text: 'Public source'}), h('dd', null, [pattern.source, ...(pattern.more || [])].map((s, i) => [i ? '; ' : null, h('a', {href: s[1], rel: 'noopener', text: s[0]})])))
      ];
    });
    // One score: how far the client stands above similar clients on the weaker side of its strongest pattern.
    const score = detailed && names.length ? Math.floor(Math.max(...names.map(name =>
      Math.min(...patterns[name].fields.map(([, field]) => row['p_' + field])))) * 100) : null;
    return [
      h('div', {class: 'who'}, h('strong', {text: `${kind.one} ${position + 1}`}),
        score != null && h('span', {class: 'score', title: 'Every measure of the pattern is higher than this share of similar clients'}, 'Risk score ', h('b', {text: score}), ' of 100')),
      blocks
    ];
  }

  function draw() {
    const {n, method} = state, total = n * 2, rank = method + '_rank';
    const ruleField = method === 'pattern' ? 'rule' : 'balanced_rule';
    const lists = kinds.map(kind => rows.filter(r => r.kind === kind.key && r[rank] <= n).sort((a, b) => a[rank] - b[rank]));
    const picks = lists.flat();
    const group = r => patterns[r[ruleField]] ? r[ruleField] : 'several';
    const tally = name => picks.filter(r => group(r) === name).length;
    const mix = [...Object.entries(patterns).map(([name, p]) => ({name, label: p.title, slot: p.slot, value: tally(name)})),
                 {name: 'several', label: several.title, slot: several.slot, value: tally('several')}].filter(part => part.value);
    if (!mix.some(part => part.name === state.filter)) state.filter = null;
    const match = r => (!state.filter || group(r) === state.filter) && (!state.place || groupOf[state.place.key](r) === state.place.name);
    const narrowed = picks.filter(match).length;

    el('mix').replaceChildren(bar(mix, total), h('div', {class: 'chips', role: 'group', 'aria-label': 'Show one pattern'},
      mix.map(part => h('button', {type: 'button', 'aria-pressed': String(state.filter === part.name),
        onclick: () => { state.filter = state.filter === part.name ? null : part.name; draw(); }},
        h('i', {class: 'swatch ' + part.slot}), `${part.label} · ${part.value}`))));

    const panels = kinds.map((kind, g) => {
      const list = lists[g];
      const detail = h('section', {class: 'detail', 'aria-live': 'polite'});
      const buttons = list.map((row, i) => h('button', {
        type: 'button', class: (patterns[group(row)] || several).slot + (match(row) ? '' : ' dim'), tabindex: '-1',
        'aria-pressed': 'false', text: i + 1,
        'aria-label': `${kind.one} ${i + 1}, ${patterns[group(row)]?.title || several.title}`,
        onclick: () => choose(i)
      }));
      function choose(i, focus) {
        state.chosen[g] = i;
        buttons.forEach((button, j) => {
          button.setAttribute('aria-pressed', String(j === i));
          button.tabIndex = j === i ? 0 : -1;
        });
        detail.replaceChildren(...card(list[i], kind, i, list, ruleField).flat(3));
        if (focus) buttons[i].focus();
      }
      const grid = h('div', {class: 'slots', role: 'group', 'aria-label': kind.many, onkeydown: event => {
        const top = buttons[0].offsetTop, columns = buttons.filter(b => b.offsetTop === top).length;
        const step = {ArrowRight: 1, ArrowLeft: -1, ArrowDown: columns, ArrowUp: -columns}[event.key];
        let to = step ? state.chosen[g] + step : event.key === 'Home' ? 0 : event.key === 'End' ? list.length - 1 : null;
        if (to == null) return;
        event.preventDefault();
        choose(Math.max(0, Math.min(list.length - 1, to)), true);
      }}, buttons);
      const first = list.findIndex(match);
      const keep = state.chosen[g] < list.length && match(list[state.chosen[g]]) ? state.chosen[g] : Math.max(first, 0);
      const panel = h('article', {class: 'box'},
        h('h2', {text: kind.many}), grid, detail);
      choose(keep);
      return {panel, choose, list};
    });
    el('panels').replaceChildren(
      ...(state.place ? [h('p', {class: 'narrow', role: 'status'}, narrowed ? `${narrowed} of the ${total} picks are ${inWords[state.place.key](state.place.name)}. ` : `None of the ${total} picks shown are ${inWords[state.place.key](state.place.name)}: the flagged clients of that group sit further down the list. `,
        h('button', {type: 'button', onclick: () => { state.place = null; draw(); }, text: 'Show all picks'}))] : []),
      ...panels.map(p => p.panel));

    const order = panels.flatMap((p, g) => p.list.map((row, i) => ({g, i, row}))).filter(x => match(x.row));
    el('next').disabled = order.length === 0;
    el('next').onclick = () => {
      const at = order.findIndex(x => x.g === state.last?.g && x.i === state.last?.i);
      const to = order[(at + 1) % order.length];
      state.last = to;
      panels[to.g].choose(to.i);
      panels[to.g].panel.scrollIntoView({block: 'nearest', behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth'});
    };
    state.last = null;

    const original = rows.filter(r => r.pattern_rank <= n);
    const both = rows.filter(r => r.pattern_rank <= n && r.balanced_rank <= n).length;
    const without = field => field in rows[0] && original.filter(r => r[field] > n).length;
    const changes = [
      ['Use the first version', without('v1_rank')],
      ['Ignore cash deposits', without('no_cash_rank')],
      ['Ignore income and sales', without('broad_rank')],
      ['Give each pattern an equal share', total - both]
    ].filter(change => change[1] !== false);
    el('shift').textContent = `If one rule changes: how many of the ${total} picks change`;
    el('scenario').replaceChildren(...changes.map(([label, value]) => h('div', {class: 'measure'},
      h('span', {text: label}),
      h('div', {class: 'track', 'aria-hidden': 'true'}, h('i', {class: 'fill', css: {width: value / total * 100 + '%'}})),
      h('b', {text: `${value} of ${total}`}))));

    // Fake cases hidden in ordinary accounts: share caught at one size up top, every size in the fold.
    if (tested) {
      const c = data.checks, at = quarter;
      const share = list => Math.round(c.found[n][list][at] / c.planted[at] * 100);
      el('testhead').replaceChildren(h('span', {class: 'number', text: share(method) + '%'}), ' of the fake cases we hid in ordinary accounts were caught');
      lines(el('caught'), [['Our picks', share(method)], ['Biggest accounts', share('value')]], 100, v => v + '%');
      lineChart(el('planted'), c, n, method);
    }

    // Each pattern on its own, for people and for businesses: staff calls among its strongest clients,
    // and fake cases caught at a quarter of income or sales.
    if (alone) {
      const names = {cash: 'Cash and EMT', emt: 'Two-way EMT', wire: 'International wires', out: 'Cash withdrawn'};
      const called = (kind, flow) => { const v = alone[kind][flow];
        return v == null ? '–' : Array.isArray(v) ? `${v[0]} of ${v[1]}` : flow === 'luck' ? `~${Math.round(v)} of 25` : `${v} of 25`; };
      const cells = data.checks.byFlow;
      const caught = (kind, flow) => { const c = cells?.find(c => c.kind === kind && c.flow === flow);
        return c ? Math.round(c.found[n] / c.planted * 100) + '%' : flow === 'luck' ? '' : names[flow] && alone[kind][flow] != null ? 'not tested' : '–'; };
      const groups = [['Called by staff', 'of its 25 strongest clients'], ...(cells ? [['Fake cases caught', 'at a quarter of income or sales']] : [])];
      el('card').replaceChildren(
        h('thead', null,
          h('tr', null, h('th', {scope: 'col', rowspan: 2, text: 'Pattern'}),
            groups.map(([text, note]) => h('th', {scope: 'colgroup', colspan: 2, class: 'num'}, text, h('small', {text: note})))),
          h('tr', null, groups.flatMap(() => ['People', 'Businesses']).map(text => h('th', {scope: 'col', class: 'num', text})))),
        h('tbody', null, [...Object.entries(names).map(([flow, name]) => [patterns[name].title, flow]), ['Random picks', 'luck']].map(([title, flow]) =>
          h('tr', null, h('th', {scope: 'row', text: title}),
            ['Individual', 'Business'].map(kind => h('td', {class: 'num', text: called(kind, flow)})),
            cells ? ['Individual', 'Business'].map(kind => h('td', {class: 'num', text: caught(kind, flow)})) : null))));
    }

    // Staff follow-up check: picks the bank's staff had already phoned about their payments.
    if (calls) {
      const f = calls.found[n];
      const of = value => `${Math.round(value)} of ${total}`;
      el('proofhead').replaceChildren(h('span', {class: 'number', text: f[method]}),
        ` of our ${total} picks had already been called by bank staff about their payments`);
      lines(el('followup'), [['Our picks', f[method]], ...(f.v1 == null ? [] : [['First version, three patterns', f.v1]]), ['Biggest accounts', f.value], ['Random picks', f.luck]], total, of);

    }

    const columns = [['Cash received', 'cash_in'], ['Email in', 'emt_in'], ['Email out', 'emt_out'],
                     ['From abroad', 'wire_in'], ['Sent abroad', 'wire_out'], ['Cash out', 'cash_out']].filter(c => c[1] in rows[0]);
    el('table').replaceChildren(
      h('thead', null, h('tr', null, ['Pick', 'Pattern', ...columns.map(c => c[0] + ' ($)'), 'Rank by money', 'Rank by payments']
        .map((text, i) => h('th', {scope: 'col', class: i > 1 ? 'num' : null, text})))),
      h('tbody', null, lists.flatMap((list, g) => list.map((row, i) => h('tr', null,
        h('th', {scope: 'row', text: `${kinds[g].one} ${i + 1}`}),
        h('td', {text: patterns[group(row)]?.title || several.title}),
        columns.map(([, field]) => h('td', {class: 'num', text: count(row[field])})),
        h('td', {class: 'num', text: count(row.value_rank)}),
        h('td', {class: 'num', text: count(row.count_rank)}))))));
  }

  el('budget').onchange = event => { state.n = Number(event.target.value); state.chosen = [0, 0]; draw(); };
  el('dashboard').hidden = false;
  el('test').hidden = !tested;
  el('proof').hidden = !calls;
  // Fixed results in the fold: the held-out test of the fourth pattern, and each pattern on its own.
  const held = calls?.heldout, alone = calls?.card;
  el('others').hidden = !held;
  if (held) {
    el('ncand').textContent = held.candidates;
    const tests = Object.values(held.tests), sum = field => tests.reduce((s, t) => s + t[field], 0), checks = sum('checks');
    lines(el('heldout'), [['Our picks', sum('ours')], ['Without the fourth pattern', sum('without')], ['Random picks', sum('luck')]],
      checks, value => `${Math.round(value)} of ${checks}`);
  }
  const depth = calls?.depth;
  el('depthbox').hidden = !depth;
  if (depth) el('depth').replaceChildren(...kinds.map(kind => {
    const box = h('div', {class: 'depth'});
    lines(box, [...depth[kind.key].map((value, i) => [`${i * 25 + 1} to ${i * 25 + 25}`, value]), ['Random picks', alone[kind.key].luck]], 25, value => `${Math.round(value)} of 25`);
    box.prepend(h('h4', {text: kind.many}));
    for (const row of box.querySelectorAll('.measure')) row.classList.toggle('other', row.firstChild.textContent === 'Random picks');
    return box;
  }));
  el('cardbox').hidden = !alone;
  el('bank').hidden = !data.portfolio;
  // Drill-down: choosing a province, a business sector or a joining year in the whole-bank view narrows the picks above to that group.
  // A view can be chosen from only when the display rows carry its field.
  const field = {place: 'province', sector: 'sector', year: 'joined'};
  if (data.portfolio) bank(data.portfolio, key => field[key] in (rows[0] || {}) && (name => {
    state.place = state.place?.key === key && state.place.name === name ? null : {key, name}; draw();
    el('cases').scrollIntoView({block: 'start', behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth'});
  }));
  el('more').hidden = !tested;
  draw();
  let width = el('planted').clientWidth;
  new ResizeObserver(() => {
    if (!data.checks || el('planted').clientWidth === width) return;
    width = el('planted').clientWidth;
    if (width) lineChart(el('planted'), data.checks, state.n, state.method);
  }).observe(el('planted'));
}
