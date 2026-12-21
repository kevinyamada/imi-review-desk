import {loadRelease} from './release.mjs';
import {display} from './view.mjs';
const el=id=>document.getElementById(id);
let busy=false;
async function openZip(file) {
  if (!file || busy) return;
  busy=true;
  el('choose').disabled=true;
  el('status').className='';
  el('status').textContent='Checking the file and building the review lists…';
  try {
    if (!window.DecompressionStream || !crypto.subtle) throw Error('Use a current Chrome, Edge, Safari or Firefox browser over HTTPS.');
    if (file.size>6000000 || !file.name.toLowerCase().endsWith('.zip')) throw Error('Choose the original task2-data.zip from Quercus.');
    const result=await loadRelease(await file.arrayBuffer());
    display(result);
    el('intro').hidden=true;
    el('privacy').hidden=true;
    el('close').hidden=false;
  } catch(err) {
    el('status').className='error';
    el('status').textContent=err.message;
  } finally {
    el('file').value='';
    el('choose').disabled=false;
    busy=false;
  }
}
el('close').onclick=()=>location.reload();
el('choose').onclick=()=>el('file').click();
el('file').onchange=e=>openZip(e.target.files[0]);
for(const name of ['dragover','drop','dragleave']) {
  window.addEventListener(name,e=>{
    e.preventDefault();
    if(el('intro').hidden) return;
    el('drop').classList.toggle('active',name==='dragover');
    if(name==='drop') openZip(e.dataTransfer.files[0]);
  });
}

const shops = ['Bakery', 'Florist', 'Café'];
const rules = [
  {amounts:[9000,6000,4500], unit:'Money received', why:'The bakery took in the most money. A busy week could explain it.'},
  {amounts:[30,90,40], unit:'Payments received', why:'The florist received the most payments. Many small orders add up.'},
  {amounts:[500,200,3000], sent:[150,400,2600], unit:'Cash received', why:'The café took in the most cash and sent the most by email. A supplier bill could explain both. What does the invoice say?'}
];

function example(index) {
  const rule = rules[index];
  const max = Math.max(...rule.amounts);
  function bar(label, amount, color) {
    const value = (index === 1 ? '' : '$') + amount.toLocaleString('en-CA');
    return `<div class="measure"><span>${label}</span><progress class="${color}" value="${amount}" max="${max}" aria-label="${label}"></progress><b>${value}</b></div>`;
  }
  el('shops').innerHTML = shops.map((name, i) => {
    const chosen = i === index;
    return `<div class="shop ${chosen ? 'chosen' : ''}"><div><strong>${name}</strong>${chosen ? '<small>First to review</small>' : ''}</div>
      <div>${bar(rule.unit, rule.amounts[i], 'incoming')}${rule.sent ? bar('Sent by email', rule.sent[i], 'outgoing') : ''}</div></div>`;
  }).join('');
  el('lesson').textContent = rule.why;
  el('rules').querySelectorAll('button').forEach((button, i) => button.setAttribute('aria-pressed', i === index));
}
el('rules').querySelectorAll('button').forEach((button, i) => button.onclick = () => example(i));
example(0);
