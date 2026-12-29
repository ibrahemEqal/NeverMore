'use strict';
const $ = id => document.getElementById(id);
let token = sessionStorage.getItem('nevermore-token') || '', active = null, busy = false, attachment = '';
let cloudApproved=false;
const isCloud = model => model.startsWith('openai:');
const welcome = $('chat').innerHTML;
async function api(path, options = {}) {
  const res = await fetch('/api' + path, {...options, headers: {'Authorization': 'Bearer ' + token, 'Content-Type':'application/json', ...options.headers}});
  if (!res.ok) {
    const data = await res.json().catch(() => ({}));
    throw new Error(data.detail || 'Request failed');
  }
  return res;
}
async function status() {
  const data = await (await api('/status')).json();
  const choices = data.models || [];
  const cloud = data.cloud_models || [];
  const picker = $('model');
  picker.replaceChildren(new Option('Select model',''));
  if(choices.length) {
    const group=document.createElement('optgroup'); group.label='Local · Private';
    for(const name of choices) group.append(new Option(name,name));
    picker.append(group);
  }
  if(cloud.length) {
    const group=document.createElement('optgroup');group.label='Cloud · Paid API';
    for(const model of cloud) group.append(new Option(model.label,model.id));
    picker.append(group);
  }
  const saved=localStorage.getItem('nm-model');
  picker.value=choices.includes(saved)?saved:choices[0]||'';
  function update() {
    const model=picker.value;
    const cloudSelected=isCloud(model);
    $('status').textContent=model ? (cloudSelected ? 'Cloud · '+picker.selectedOptions[0].textContent : 'Local · '+model) : cloud.length ? 'Select a cloud model' : data.online ? 'Model not installed' : 'Ollama offline';
    $('status').classList.toggle('offline', !model);
    $('provider-note').textContent=cloudSelected ? 'Cloud: sends prompt, relevant chat history, attachments and memory to OpenAI. API charges may apply.' : 'Local: your model runs on this device.';
    if(model&&!cloudSelected) localStorage.setItem('nm-model',model);
  }
  picker.onchange=update;
  update();
}
async function refresh() {
  const items = await (await api('/conversations')).json();
  $('history').replaceChildren();
  for (const item of items) {
    const row = document.createElement('div');
    row.className = 'history-item' + (item.id === active ? ' active' : '');
    const open = document.createElement('button'); open.textContent = item.title; open.dir = 'auto';
    open.onclick = () => { if (!busy) load(item.id).catch(showError); };
    const del = document.createElement('button'); del.className='delete'; del.textContent='×'; del.title='Delete conversation';
    del.onclick = async () => {
      if (busy || !confirm('Delete this conversation permanently?')) return;
      try { await api('/conversations/' + item.id, {method:'DELETE'}); if (active === item.id) reset(); await refresh(); } catch (e) { showError(e); }
    };
    row.append(open, del); $('history').append(row);
  }
}
function reset() { active = null; $('chat').innerHTML=welcome; $('name').textContent='NeverMore'; $('prompt').value=''; clearFile(); }
function message(role, content) {
  const block = document.createElement('article'); block.className='message ' + role;
  const label = document.createElement('span'); label.className='role'; label.textContent=role === 'user' ? 'YOU' : 'NEVERMORE';
  const body = document.createElement('div'); body.dir='auto'; body.textContent=content;
  block.append(label,body); $('chat').append(block); $('chat').scrollTop=$('chat').scrollHeight; return body;
}
async function load(id) {
  const data = await (await api('/conversations/' + id)).json();
  active=id; $('chat').replaceChildren(); $('name').textContent='Conversation'; clearFile();
  for (const m of data) message(m.role,m.content);
  await refresh();
}
function showError(e) { $('hint').textContent=e.message || String(e); }
function clearFile(){ attachment=''; $('file').value=''; $('attached').hidden=true; $('attached').replaceChildren(); }
$('file').onchange=async () => {
  const f=$('file').files[0]; if(!f) return;
  try {
    if(f.size>100000 || !/\.(txt|md|csv|json|log)$/i.test(f.name)) throw new Error('Choose a supported text file under 100 KB.');
    attachment=await f.text();
    if(attachment.length>20000 || attachment.includes('\0')) throw new Error('Text must be under 20,000 characters.');
    $('attached').hidden=false; $('attached').textContent=f.name + ' ';
    const b=document.createElement('button'); b.type='button'; b.textContent='×'; b.onclick=clearFile; $('attached').append(b);
  } catch(e){clearFile(); showError(e);}
};
$('chat').onclick=e=>{const b=e.target.closest('[data-prompt]'); if(b){$('prompt').value=b.dataset.prompt; $('prompt').focus();}};
$('new').onclick=()=>{if(!busy){reset();refresh().catch(showError);}};
$('composer').onsubmit=async e=>{
  e.preventDefault(); if(busy) return;
  const prompt=$('prompt').value.trim(); if(!prompt) return;
  const model=$('model').value;
  if(!model){showError(new Error('Select an available model first.'));return;}
  const cloud=isCloud(model);
  if(cloud&&!cloudApproved){
    if(!confirm('Send this conversation context, attached text and memory to OpenAI? Your API account may be charged. This consent lasts until you reload the page.'))return;
    cloudApproved=true;
  }
  const started=performance.now();
  let firstToken=null;
  busy=true; $('send').disabled=true; $('model').disabled=true; $('deep').disabled=true;
  $('hint').textContent=cloud?'Connecting to OpenAI…':'Generating locally…';
  const doc=attachment;
  try{
    if(!active){const data=await(await api('/conversations',{method:'POST'})).json();active=data.id;$('chat').replaceChildren();}
    $('prompt').value=''; clearFile();
    message('user',prompt+(doc?'\n[Text document attached]':''));
    const output=message('assistant','');
    const response=await api('/conversations/'+active+'/chat',{method:'POST',body:JSON.stringify({message:prompt,attachment:doc,model,deep:$('deep').checked,cloud_ack:cloud&&cloudApproved})});
    const reader=response.body.getReader(), decoder=new TextDecoder();let buffer='',done=false,truncated=false,usage=null;
    function handle(line){if(!line.trim())return;const event=JSON.parse(line);if(event.error)throw new Error(event.error);if(event.delta){if(firstToken===null){firstToken=performance.now();$('hint').textContent='Responding…';}output.textContent+=event.delta;$('chat').scrollTop=$('chat').scrollHeight;}if(event.done){done=true;truncated=event.truncated;usage=event.usage;}}
    try{while(true){const chunk=await reader.read();if(chunk.done)break;buffer+=decoder.decode(chunk.value,{stream:true});const rows=buffer.split('\n');buffer=rows.pop();rows.forEach(handle);}buffer+=decoder.decode();if(buffer)handle(buffer);if(!done)throw new Error('Incomplete response.');}finally{await reader.cancel().catch(()=>{});}
    const stats=firstToken===null?'':((firstToken-started)/1000).toFixed(1)+'s to first text';
    const tokens=usage&&Number.isInteger(usage.input_tokens)&&Number.isInteger(usage.output_tokens)?' · '+usage.input_tokens+' in / '+usage.output_tokens+' out':'';
    $('hint').textContent=(truncated?'Output limit reached. ':'')+stats+tokens;await refresh();
  }catch(err){showError(err);$('prompt').value=prompt;if(doc){attachment=doc;$('attached').hidden=false;$('attached').textContent='Text attachment retained for retry';} if(active){const saved=await api('/conversations/'+active).then(r=>r.json()).catch(()=>null);if(saved){$('chat').replaceChildren();saved.forEach(m=>message(m.role,m.content));}}}
  finally{busy=false;$('send').disabled=false;$('model').disabled=false;$('deep').disabled=false;}
};
$('prompt').onkeydown=e=>{if(e.key==='Enter'&&!e.shiftKey&&!e.isComposing){e.preventDefault();$('composer').requestSubmit();}};
$('settings').onclick=async()=>{try{const p=await(await api('/preferences')).json();$('style').value=p.style;$('memory').value=p.memory;$('prefs').showModal();}catch(e){showError(e);}};
$('close-prefs').onclick=()=>$('prefs').close();
$('pref-form').onsubmit=async e=>{e.preventDefault();try{await api('/preferences',{method:'PUT',body:JSON.stringify({style:$('style').value,memory:$('memory').value})});$('prefs').close();}catch(err){showError(err);}};
$('logout').onclick=()=>{if(!busy){sessionStorage.removeItem('nevermore-token');location.reload();}};
async function unlock(){await status();await refresh();if($('login').open)$('login').close();}
$('login').addEventListener('cancel',e=>e.preventDefault());
$('login-form').onsubmit=async e=>{e.preventDefault();token=$('token').value;try{await unlock();sessionStorage.setItem('nevermore-token',token);$('token').value='';$('login-error').textContent='';}catch(err){$('login-error').textContent=err.message;}};
if(token)unlock().catch(()=>{$('login').showModal();});else $('login').showModal();
