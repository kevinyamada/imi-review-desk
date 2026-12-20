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
