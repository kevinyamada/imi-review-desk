const el = id => document.getElementById(id);
const format = value => Number(value).toLocaleString('en-CA');
const groups = ['Individual', 'Business'];
const patterns = {
  'Cash and EMT': {
    title: 'Cash in and email transfers out',
    fields: [['Cash received', 'cash_in'], ['Sent by email', 'emt_out']],
    why: 'Cash sales could cover ordinary bills.',
    ask: 'Do the dates and recipients match the bills?'
  },
  'Two-way EMT': {
    title: 'Email transfers both ways',
    fields: [['Received by email', 'emt_in'], ['Sent by email', 'emt_out'], ['Payments in', 'emt_in_n'], ['Payments out', 'emt_out_n']],
    why: 'These could be shared expenses or customer payments.',
    ask: 'Who sent and received the money, and why?'
  },
  'International wires': {
    title: 'International transfers both ways',
    fields: [['Received from abroad', 'wire_in'], ['Sent abroad', 'wire_out']],
    why: 'The business could buy and sell goods abroad.',
    ask: 'Do the invoices match the trading partners and dates?'
  }
};

function strip(first, total, labels) {
  return `<div class="strip" aria-hidden="true">${Array.from({length:total}, (_, i) =>
    `<i class="${i < first ? 'blue' : 'mint'}"></i>`).join('')}</div>
    <div class="keys"><span><i class="blue"></i>${first} ${labels[0]}</span>
    <span><i class="mint"></i>${total-first} ${labels[1]}</span></div>`;
}

function caseText(row, method, n) {
  const reason = method === 'pattern' ? row.rule : row.balanced_rule;
  const checks = reason.split(' / ').map(key => patterns[key]).filter(Boolean);
  const ranks = [['By money received', row.value_rank], ['By payment count', row.count_rank]];
  const fields = items => '<dl>' + items.map(([label, value]) =>
    `<dt>${label}</dt><dd>${format(value)}</dd>`).join('') + '</dl>';
  return checks.map(check => `<h3>${check.title}</h3>
    ${fields(check.fields.map(([label, key]) => [label, row[key]]))}
    <p>${check.why}</p><p class="check">${check.ask}</p>`).join('') +
    `<details><summary>Where did the other lists rank this case?</summary>
    <p>Ranks 1 to ${n} get a review in this group.</p>${fields(ranks)}
    <small>Compared with a group of ${format(row.comparison_n)} clients.</small></details>`;
}

export function display(result) {
  const rows = result.rows;
  let current = 0;
  el('pooled').innerHTML = strip(result.businessCount, 50, ['businesses', 'people']);
  el('lead').textContent = `Businesses take ${result.businessCount} of the first 50 places.`;
  function draw() {
    const n = Number(el('budget').value);
    const method = el('mode').value;
    const total = n * 2;
    const rank = method + '_rank';
    const lists = groups.map(kind => rows.filter(r => r.kind === kind && +r[rank] <= n)
      .sort((a,b) => a[rank] - b[rank]));
    const selected = lists.flat();
    const unique = r => +r.value_rank > n && +r.count_rank > n;
    const count = selected.filter(unique).length;
    const overlap = selected.filter(r => +r.pattern_rank <= n && +r.balanced_rank <= n).length;
    const original = rows.filter(r => +r.pattern_rank <= n);
    el('split').innerHTML = strip(n, total, ['businesses', 'people']);
    el('answer').innerHTML = `<div class="number">${count}<span> / ${total}</span></div>
      <div><h2>Only the pattern check picked these cases</h2>
      <p>They fell outside both lists based on money received or number of payments. We still need reviewers to judge whether the extra checks are worthwhile.</p></div>`;
    el('legend').innerHTML = '<span><i class="only"></i>Pattern only</span><span><i class="shared"></i>Also on another list</span>';
    el('panels').innerHTML = lists.map((list,g) => `<article class="box"><div class="between">
      <h2>${g ? 'Small businesses' : 'People'}</h2><small>${list.filter(unique).length} of ${n} pattern only</small></div>
      <div class="slots">${list.map((r,i) => `<button class="${unique(r) ? 'only' : 'shared'}" aria-label="${groups[g]} ${i+1}, ${unique(r) ? 'pattern only' : 'also on another list'}" aria-pressed="false">${i+1}</button>`).join('')}</div>
      <section class="detail" aria-live="polite"></section></article>`).join('');
    const panels = [...el('panels').querySelectorAll('article')];
    function choose(g, i) {
      const panel = panels[g];
      panel.querySelectorAll('button').forEach((b,j) => b.setAttribute('aria-pressed', j === i));
      panel.querySelector('.detail').innerHTML = `<small>${g ? 'Business' : 'Person'} ${i+1} · ${unique(lists[g][i]) ? 'Pattern only' : 'Also on another list'}</small>` + caseText(lists[g][i], method, n);
      current = g * n + i;
    }
    panels.forEach((panel,g) => {
      panel.querySelectorAll('button').forEach((b,i) => b.onclick = () => choose(g,i));
      choose(g,0);
    });
    current = 0;
    el('next').disabled = count === 0;
    el('next').onclick = () => {
      for (let step=1; step<=total; step++) {
        const pos = (current + step) % total;
        if (unique(selected[pos])) {
          const group = Math.floor(pos/n);
          choose(group, pos % n);
          panels[group].querySelector('.detail').scrollIntoView({block:'nearest'});
          break;
        }
      }
    };
    const changes = [
      ['Drop the cash check', original.filter(r => +r.no_cash_rank > n).length],
      ['Ignore income and sales ranges', original.filter(r => +r.broad_rank > n).length],
      ['Rank each pattern first', total - overlap]
    ];
    el('scenario').innerHTML = '<p>Cases replaced out of ' + total + ' when we change one part of the original method.</p>' +
      changes.map(([label,value]) => `<div class="measure"><span>${label}</span><progress max="${total}" value="${value}" aria-label="${label}"></progress><b>${value}</b></div>`).join('');
  }
  el('budget').onchange = draw;
  el('mode').onchange = draw;
  draw();
  el('dashboard').hidden = false;
  el('heading').focus();
  window.scrollTo(0,0);
}
