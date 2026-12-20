import {loadRelease} from './release.mjs';
const data = {rows:[],rules:[
  {
    "rule": "Cash and EMT",
    "source_id": "EXT26",
    "section": "Financial transaction indicators",
    "test": "Cash credits and EMT debits",
    "missing_evidence": "Timing and beneficiary identity unknown",
    "alternative": "Cash receipts and routine supplier or household payments",
    "next_step": "Check deposit purpose and ask for dated transfers and beneficiaries"
  },
  {
    "rule": "Two-way EMT",
    "source_id": "EXT26",
    "section": "Financial transaction indicators",
    "test": "Incoming and outgoing EMT counts and values",
    "missing_evidence": "No distinct payers or linked transfers",
    "alternative": "Shared bills or ordinary customer receipts",
    "next_step": "Compare stated use with recurring senders and recipients"
  },
  {
    "rule": "International wires",
    "source_id": "TRADE18",
    "section": "Trade-based money laundering",
    "test": "International wire credits and debits for a business",
    "missing_evidence": "No proof of pass-through or invoice mismatch",
    "alternative": "Legitimate imports and exports",
    "next_step": "Check dated invoices and actual trading partners"
  }
]};
const el=id=>document.getElementById(id), groups=['Individual','Business'], fmt=x=>Number(x).toLocaleString('en-CA');
let pick=[0,0], lists=[], n, method;
const outside=r=>+r.value_rank>n&&+r.count_rank>n;
function reason(r){return method==='pattern'?r.rule:r.balanced_rule}
function detail(g){
 const r=lists[g][pick[g]], rule=data.rules.find(t=>reason(r).startsWith(t.rule));
 const measures=rule.rule==='Cash and EMT'?[['Cash in',r.cash_in],['EMT out',r.emt_out]]:rule.rule==='Two-way EMT'?[['EMT in · '+r.emt_in_n+' receipts',r.emt_in],['EMT out · '+r.emt_out_n+' payments',r.emt_out]]:[['International wires in',r.wire_in],['International wires out',r.wire_out]];
 const lines=measures.concat([['Rank by incoming value',r.value_rank],['Rank by incoming count',r.count_rank],['Peer group size',r.comparison_n]]);
 el('d'+g).innerHTML='<small>Slot '+(pick[g]+1)+' of '+n+' · '+(outside(r)?'Outside both baselines':'Also selected by a baseline')+'</small><br><strong>'+reason(r)+'</strong><dl>'+lines.map(([k,v])=>'<dt>'+k+'</dt><dd>'+fmt(v)+'</dd>').join('')+'</dl><p><b>Alternative</b> &nbsp;'+rule.alternative+'.</p><p><b>Next check</b> &nbsp;'+rule.next_step+'.</p><small>'+rule.missing_evidence+'. &nbsp; Source '+rule.source_id+'</small>';
 el('s'+g).querySelectorAll('button').forEach((b,i)=>b.setAttribute('aria-pressed',pick[g]===i))
}
function draw(){
 n=+el('budget').value;method=el('mode').value;pick=[0,0];
 lists=groups.map(k=>data.rows.filter(r=>r.kind===k&&+r[method+'_rank']<=n).sort((a,b)=>a[method+'_rank']-b[method+'_rank']));
 const cases=lists.flat(), differ=cases.filter(outside).length, same=cases.filter(r=>+r.pattern_rank<=n&&+r.balanced_rank<=n).length;
 el('answer').innerHTML='<b>'+differ+' of '+(2*n)+'</b> cases appear on neither the value nor the count list. This measures disagreement. Accuracy remains unknown.';
 el('panels').innerHTML=lists.map((rows,g)=>'<article><div class="flex"><h2>'+['Individuals','Small businesses'][g]+'</h2><small>'+rows.filter(outside).length+' outside both</small></div><div class="slots" id="s'+g+'">'+rows.map((r,i)=>{const code=reason(r).startsWith('Cash')?'C':reason(r).startsWith('Two')?'E':'W';return '<button class="'+code+'" aria-label="'+groups[g]+' slot '+(i+1)+' '+reason(r)+'">'+code+'</button>'}).join('')+'</div><div aria-live="polite" class="detail" id="d'+g+'"></div></article>').join('');
 lists.forEach((rows,g)=>{el('s'+g).querySelectorAll('button').forEach((b,i)=>b.onclick=()=>{pick[g]=i;detail(g)});detail(g)});
 const old=data.rows.filter(r=>+r.pattern_rank<=n);
 el('scenario').textContent='Switching methods replaces '+(2*n-same)+' of '+(2*n)+' cases. Removing the cash rule from the original method replaces '+old.filter(r=>+r.no_cash_rank>n).length+'. Using only client type for peer comparisons replaces '+old.filter(r=>+r.broad_rank>n).length+'.';
}
el('budget').onchange=el('mode').onchange=draw;
el('next').onclick=()=>lists.forEach((rows,g)=>{for(let j=1;j<=n;j++){let i=(pick[g]+j)%n;if(outside(rows[i])){pick[g]=i;detail(g);break}}});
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
    data.rows=result.rows;
    el('lead').textContent=result.businessCount+' of the 50 largest incoming totals belong to businesses. Split the review budget equally and see which cases surface when we look at how money moves.';
    draw();
    el('intro').hidden=true;
    el('privacy').hidden=true;
    el('dashboard').hidden=false;
    el('close').hidden=false;
    el('heading').focus();
    window.scrollTo(0,0);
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
