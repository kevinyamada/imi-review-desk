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
const patterns = {
  'Cash and EMT': {
    slot: 'p1', title: 'Cash in, email transfers out',
    fields: [['Cash received', 'cash_in', money], ['Sent by email transfer', 'emt_out', money]],
    why: 'Cash sales could cover ordinary bills.',
    ask: 'Do the dates and recipients match the bills?',
    source: bulletin
  },
  'Two-way EMT': {
    slot: 'p2', title: 'Email transfers in and out',
    fields: [['Received by email transfer', 'emt_in', money], ['Sent by email transfer', 'emt_out', money],
             ['Transfers received', 'emt_in_n', count], ['Transfers sent', 'emt_out_n', count]],
    why: 'Shared bills or customer payments could explain this.',
    ask: 'Who sent and received the money, and why?',
    source: bulletin
  },
  'International wires': {
    slot: 'p3', title: 'International transfers in and out',
    fields: [['Received from abroad', 'wire_in', money], ['Sent abroad', 'wire_out', money]],
    why: 'The business may import and export goods.',
    ask: 'Do the invoices match the trading partners and dates?',
    source: alert
  },
  'Cash withdrawn': {
    slot: 'p4', title: 'Large cash withdrawals',
    fields: [['Cash withdrawn', 'cash_out', money], ['Share of money received', 'cash_out_share', whole]],
    why: 'Wages, tips or a large purchase could be paid in cash.',
    ask: 'What was the cash for, and did anyone press the client to withdraw it?',
    source: bulletin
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
const verdicts = {confirmed: 'Passed', 'source only': 'Kept on its source alone', 'not adopted': 'Not added', 'cannot test': 'Too rare to test', 'does not apply': '–'};

// The whole bank: where the flagged clients are, which money they move, one outside trend, and the test for new patterns.
function bank(p) {
  const share = Math.round(p.base * 100) + '%';
  const top = Math.ceil(Math.max(...p.places.map(x => Math.max(x.high, x.flagged) / x.clients * 1000)) / 20) * 20;
  const outside = p.places.filter(x => x.flagged < x.low || x.flagged > x.high).length;
  el('wherehead').textContent = outside ? `${outside} of ${p.places.length} regions stand out` : 'No province stands out';
  el('where').replaceChildren(
    h('div', {class: 'keys'}, h('span', null, h('i', {class: 'dotkey'}), 'Flagged per 1,000 clients'), h('span', null, h('i', {class: 'bandkey'}), 'What chance alone gives')),
    ...p.places.map(x => { const rate = x.flagged / x.clients * 1000, at = v => v / x.clients * 1000 / top * 100 + '%';
      return h('div', {class: 'measure', title: `${x.name}: ${x.flagged} of ${count(x.clients)} clients flagged; chance alone gives ${x.low} to ${x.high}`},
        h('span', {text: x.name}),
        h('div', {class: 'track', 'aria-hidden': 'true'},
          h('i', {class: 'band', css: {left: at(x.low), width: `calc(${at(x.high)} - ${at(x.low)})`}}), h('i', {class: 'dot', css: {left: at(x.flagged)}})),
        h('b', {text: Math.round(rate)})); }));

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
  const state = {n: 25, method: 'pattern', filter: null, chosen: [0, 0]};
  const calls = data.checks?.followup;
  const quarter = data.checks ? data.checks.doses.indexOf(0.25) : -1, tested = quarter >= 0;

  el('badge').textContent = source === 'team' ? 'December 2026 · Simulated data' : 'Example data';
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
        h('p', {class: 'peers', text: !detailed ? `Compared with ${peers}.`
          : weakest >= 1 ? `The highest of ${peers}.`
          : `Higher than ${percent(weakest)} of ${peers}.`}),
        h('dl', {class: 'review'},
          h('dt', {text: 'Could be innocent'}), h('dd', {text: pattern.why}),
          h('dt', {text: 'What to ask'}), h('dd', {text: pattern.ask}))
      ];
    });
    // One score: how far the client stands above similar clients on the weaker side of its strongest pattern.
    const score = detailed && names.length ? Math.floor(Math.max(...names.map(name =>
      Math.min(...patterns[name].fields.map(([, field]) => row['p_' + field])))) * 100) : null;
    return [
      h('div', {class: 'who'}, h('strong', {text: `${kind.one} ${position + 1}`}),
        score != null && h('span', {class: 'score', title: 'Both sides of the pattern are higher than this share of similar clients'}, 'Risk score ', h('b', {text: score}), ' of 100')),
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
    const match = r => !state.filter || group(r) === state.filter;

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
    el('panels').replaceChildren(...panels.map(p => p.panel));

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
      lines(el('followup'), [['Our picks', f[method]], ['Biggest accounts', f.value], ['Random picks', f.luck]], total, of);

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
  if (data.portfolio) bank(data.portfolio);
  el('more').hidden = !tested;
  draw();
  let width = el('planted').clientWidth;
  new ResizeObserver(() => {
    if (!data.checks || el('planted').clientWidth === width) return;
    width = el('planted').clientWidth;
    if (width) lineChart(el('planted'), data.checks, state.n, state.method);
  }).observe(el('planted'));
}
