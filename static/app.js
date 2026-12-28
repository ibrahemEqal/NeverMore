'use strict';
const $ = id => document.getElementById(id);
let token = sessionStorage.getItem('nevermore-token') || '', active = null, busy = false, attachment = '';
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
  $('model').replaceChildren(...choices.map(name => new Option(name,name)));
  if(choices.includes(localStorage.getItem('nm-model'))) $('model').value=localStorage.getItem('nm-model');
  if(choices.length) { data.installed=true; data.model=$('model').value; }
  $('model').onchange=()=>{localStorage.setItem('nm-model',$('model').value); $('status').textContent='● '+$('model').value;};
  $('status').textContent = data.online && data.installed ? '● ' + data.model : data.online ? 'Model not installed' : 'Ollama offline';
  $('status').classList.toggle('offline', !data.online || !data.installed);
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
  busy=true; $('send').disabled=true; $('hint').textContent='Generating locally…';
  const doc=attachment;
  try{
    if(!active){const data=await(await api('/conversations',{method:'POST'})).json();active=data.id;$('chat').replaceChildren();}
    $('prompt').value=''; clearFile();
    message('user',prompt+(doc?'\n[Text document attached]':''));
    const output=message('assistant','');
    const response=await api('/conversations/'+active+'/chat',{method:'POST',body:JSON.stringify({message:prompt,attachment:doc,model:$('model').value,deep:$('deep').checked})});
    const reader=response.body.getReader(), decoder=new TextDecoder();let buffer='',done=false,truncated=false;
    function handle(line){if(!line.trim())return;const event=JSON.parse(line);if(event.error)throw new Error(event.error);if(event.delta){output.textContent+=event.delta;$('chat').scrollTop=$('chat').scrollHeight;}if(event.done){done=true;truncated=event.truncated;}}
    try{while(true){const chunk=await reader.read();if(chunk.done)break;buffer+=decoder.decode(chunk.value,{stream:true});const rows=buffer.split('\n');buffer=rows.pop();rows.forEach(handle);}buffer+=decoder.decode();if(buffer)handle(buffer);if(!done)throw new Error('Incomplete response.');}finally{await reader.cancel().catch(()=>{});}
    $('hint').textContent=truncated?'Output limit reached. Ask to continue.':'';await refresh();
  }catch(err){showError(err);$('prompt').value=prompt;if(doc){attachment=doc;$('attached').hidden=false;$('attached').textContent='Text attachment retained for retry';} if(active){const saved=await api('/conversations/'+active).then(r=>r.json()).catch(()=>null);if(saved){$('chat').replaceChildren();saved.forEach(m=>message(m.role,m.content));}}}
  finally{busy=false;$('send').disabled=false;}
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
