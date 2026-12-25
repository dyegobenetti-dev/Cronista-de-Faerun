'use strict';
/* Cópia da campanha entre aparelhos: pacote de arquivo (sempre disponível) e repositório privado no GitHub (opcional). */
const byId = (a, b) => a.id < b.id ? -1 : a.id > b.id ? 1 : 0;
const cNum = (v, d = 0) => Number.isFinite(+v) ? +v : d;
const cUtt = u => ({t:cNum(u && u.t), end:cNum(u && u.end), voice:cStr(u && u.voice, 60), person:u && u.person ? cStr(u.person, 60) : null, label:cStr(u && u.label, 120), text:cStr(u && u.text, 5000)});
const cMem = m => m && m.data && typeof m.data === 'object'
  ? {data:coerce(MEM_SCHEMA, m.data), sources:Object.fromEntries(Object.entries(m.sources && typeof m.sources === 'object' ? m.sources : {}).slice(0, 1000).map(([k, v]) => [cStr(k, 60), cNum(v)])), at:cNum(m.at)} : null;

/* ---------- serialização (determinística, para comparar versões) ---------- */
async function campaignObj(cid){
  const c = await get('campaigns', cid), people = (await peopleOf(cid, true)).sort(byId);
  return {campaign:{id:c.id, name:c.name, glossary:c.glossary || '', notes:c.notes || '', memory:cMem(c.memory), createdAt:c.createdAt || 1, updatedAt:c.updatedAt || 1, deleted:!!c.deleted},
    people:people.map(p => ({id:p.id, name:p.name, role:p.role, character:p.character || '', klass:p.klass || '', createdAt:p.createdAt || 1, updatedAt:p.updatedAt || 1, deleted:!!p.deleted}))};
}
async function sessionObj(id){
  const s = await get('sessions', id), segs = s.deleted ? [] : await segmentsOf(id);
  return {session:{id:s.id, campaignId:s.campaignId, title:s.title, date:s.date, duration:s.duration || 0, marks:(s.marks || []).map(m => ({t:cNum(m.t), note:cStr(m.note, 500)})), analysis:s.analysis ? coerce(SCHEMA, s.analysis) : null, analysisAt:s.analysisAt || 0, updatedAt:s.updatedAt || 1, deleted:!!s.deleted},
    segments:segs.map(g => ({id:g.id, idx:g.idx, offset:g.offset || 0, mime:g.mime || '', done:!!g.done, utterances:(g.utterances || []).map(cUtt)}))};
}
const mapObj = async cid => ({places:(await placesRaw(cid)).map(cPlace).filter(Boolean).sort(byId)});

/* ---------- aplicação (mescla) ---------- */
async function applyCampaign(d){
  const c = d && d.campaign; if (!c || typeof c !== 'object' || !c.id) return false;
  const id = cStr(c.id, 60); let ch = false, local = await get('campaigns', id);
  if (!local || (local.updatedAt || 0) < cNum(c.updatedAt)){
    local = {id, name:cStr(c.name, 150) || 'Campanha', glossary:cStr(c.glossary, 20000), notes:cStr(c.notes, 20000), memory:cMem(c.memory), createdAt:cNum(c.createdAt, 1), updatedAt:cNum(c.updatedAt, 1), deleted:!!c.deleted};
    await put('campaigns', local); ch = true; if (id === activeId) camp = local;
  }
  const mine = new Map((await peopleOf(id, true)).map(p => [p.id, p]));
  for (const r of (Array.isArray(d.people) ? d.people : []).slice(0, 100)){
    if (!r || !r.id) continue;
    const pid = cStr(r.id, 60), old = mine.get(pid), nu = cNum(r.updatedAt, 1);
    if (old && (old.updatedAt || 0) >= nu) continue;
    const p = {...(old || {sample:null}), id:pid, campaignId:id, name:cStr(r.name, 120), role:r.role === 'Mestre' ? 'Mestre' : 'Jogador', character:cStr(r.character, 120), klass:cStr(r.klass, 120), createdAt:cNum(r.createdAt, 1), updatedAt:nu, deleted:!!r.deleted};
    if (p.deleted) p.sample = null;
    await put('people', p); ch = true;
  }
  return ch;
}
async function applySession(d, cid){
  const x = d && d.session; if (!x || typeof x !== 'object' || !x.id) return false;
  const id = cStr(x.id, 60), nu = cNum(x.updatedAt, 1), local = await get('sessions', id);
  if ((rec && rec.session.id === id) || (local && (local.updatedAt || 0) >= nu)) return false;
  if (!(await get('campaigns', cid))) return false;
  const s = {id, campaignId:cid, title:cStr(x.title, 150) || 'Sessão', date:isNaN(new Date(x.date)) ? new Date().toISOString() : cStr(x.date, 40), duration:cNum(x.duration), deleted:!!x.deleted,
    marks:(Array.isArray(x.marks) ? x.marks : []).slice(0, 500).map(m => ({t:cNum(m && m.t), note:cStr(m && m.note, 500)})),
    analysis:x.analysis && typeof x.analysis === 'object' ? coerce(SCHEMA, x.analysis) : null, analysisAt:cNum(x.analysisAt), updatedAt:nu};
  await put('sessions', s);
  const have = new Map((await segmentsOf(id)).map(g => [g.id, g]));
  if (s.deleted){ for (const g of have.values()){ if (g.file) await audioRemove(g.file); await del('segments', g.id); } await audioRemoveSession(cid, id); return true; }
  const keep = new Set();
  for (const r of (Array.isArray(d.segments) ? d.segments : []).slice(0, 200)){
    if (!r || !r.id) continue;
    const sid = cStr(r.id, 60), old = have.get(sid); keep.add(sid);
    const seg = {...(old || {blob:null, file:null, size:0, remoteOnly:true}), id:sid, sessionId:id, idx:cNum(r.idx), offset:cNum(r.offset), mime:cStr(r.mime, 80), done:!!r.done, utterances:(Array.isArray(r.utterances) ? r.utterances : []).slice(0, 50000).map(cUtt)};
    await put('segments', seg);
  }
  for (const g of have.values()) if (!keep.has(g.id) && !hasAudio(g)) await del('segments', g.id);
  return true;
}
async function applyMap(d, cid){
  if (!d || !Array.isArray(d.places)) return false;
  const have = new Map((await placesRaw(cid)).map(p => [p.id, p])); let ch = false;
  for (const raw of d.places.slice(0, 5000)){
    const p = cPlace(raw); if (!p) continue;
    const old = have.get(p.id); if (old && (old.updatedAt || 0) >= p.updatedAt) continue;
    await placePut(p, {cid, keep:true}); ch = true;
  }
  return ch;
}

/* ---------- pacote da campanha (arquivo) ---------- */
async function exportPackage(){
  const c = await get('campaigns', activeId), list = (await all('sessions')).filter(s => s.campaignId === activeId);
  const pkg = {formato:'cronista-pacote', versao:1, exportado:new Date().toISOString(), campanha:await campaignObj(activeId), sessoes:[], mapa:await mapObj(activeId)};
  for (const s of list) pkg.sessoes.push(await sessionObj(s.id));
  const base = String(c.name).replace(/[^\p{L}\p{N} ._-]/gu, '').trim().slice(0, 50) || 'campanha';
  await share(`Campanha ${base}.json`, JSON.stringify(pkg), 'application/json');
  toast('Pacote gerado: transcrições, análises, memória, mesa e mapa. O áudio não vai junto.', 7000);
}
async function importPackage(file){
  if (file.size > 150e6) return toast('Arquivo grande demais.');
  let d; try { d = JSON.parse((await file.text()).replace(/^\uFEFF/, '')); } catch { return toast('O arquivo está corrompido.'); }
  if (!d || d.formato !== 'cronista-pacote' || !d.campanha) return toast('Este arquivo não é um pacote de campanha do Cronista.');
  const cid = d.campanha.campaign && cStr(d.campanha.campaign.id, 60); if (!cid) return toast('Pacote sem campanha.');
  let n = 0; await dropPristine(new Set([cid])); await applyCampaign(d.campanha);
  for (const e of (Array.isArray(d.sessoes) ? d.sessoes : []).slice(0, 2000)) if ((await applySession(e, cid)) && !(e.session && e.session.deleted)) n++;
  const m = await applyMap(d.mapa, cid);
  const c = await get('campaigns', cid); if (c && c.deleted){ c.deleted = false; await saveCampaign(c); }
  await setActive(cid); current = null; render();
  toast(`Campanha "${(await get('campaigns', cid)).name}": ${n} sessão(ões) novas ou atualizadas${m ? ' e mapa mesclado' : ''}.`, 7000);
}

/* ---------- GitHub ---------- */
const b64enc = t => { const u = new TextEncoder().encode(t); let s = ''; for (let i = 0; i < u.length; i += 0x8000) s += String.fromCharCode.apply(null, u.subarray(i, i + 0x8000)); return btoa(s); };
const b64dec = b => { const s = atob(b.replace(/\s/g, '')), u = new Uint8Array(s.length); for (let i = 0; i < s.length; i++) u[i] = s.charCodeAt(i); return new TextDecoder().decode(u); };
const hash = t => { let a = 0x811c9dc5, b = 5381; for (let i = 0; i < t.length; i++){ const c = t.charCodeAt(i); a ^= c; a = Math.imul(a, 16777619); b = (Math.imul(b, 33) ^ c) >>> 0; } return (a >>> 0).toString(36) + b.toString(36) + '.' + t.length; };
async function gh(method, path, body, accept){
  const s = cfg.sync; let res;
  try { res = await fetch(s.base.replace(/\/$/, '') + path, {method, cache:'no-store', headers:{Authorization:'Bearer ' + s.token.trim(), Accept:accept || 'application/vnd.github+json', ...(body ? {'Content-Type':'application/json'} : {})}, body:body ? JSON.stringify(body) : undefined}); }
  catch { throw new Error('Sem conexão com o GitHub.'); }
  return res;
}
async function ghErr(res){
  const m = (await res.json().catch(() => ({}))).message || res.statusText;
  const e = new Error(res.status === 401 ? 'Token do GitHub inválido ou expirado.' : res.status === 403 ? `O GitHub recusou. Confira se o token tem a permissão Contents (leitura e escrita) neste repositório. (${m})` : res.status === 404 ? 'Repositório, branch ou arquivo não encontrado. Confira "usuário/repositório" e o acesso do token.' : `GitHub respondeu ${res.status}: ${m}`);
  e.status = res.status; return e;
}
const ghRepo = () => '/repos/' + cfg.sync.repo.trim();
const ghBranch = () => cfg.sync.branch.trim() || 'main';
async function ghTree(){
  const res = await gh('GET', `${ghRepo()}/git/trees/${encodeURIComponent(ghBranch())}?recursive=1`);
  if (res.status === 409) return new Map();               // repositório vazio
  if (!res.ok) throw await ghErr(res);
  const j = await res.json(); if (j.truncated) throw new Error('O repositório tem arquivos demais para sincronizar. Use um repositório só para o Cronista.');
  return new Map((j.tree || []).filter(t => t.type === 'blob' && t.path.startsWith('cronista/')).map(t => [t.path, t.sha]));
}
const ghPath = p => p.split('/').map(encodeURIComponent).join('/');
async function ghGet(path){
  const res = await gh('GET', `${ghRepo()}/contents/${ghPath(path)}?ref=${encodeURIComponent(ghBranch())}`);
  if (res.status === 404) return null; if (!res.ok) throw await ghErr(res);
  const j = await res.json();
  if (j.encoding === 'base64' && j.content) return {sha:j.sha, text:b64dec(j.content)};
  const raw = await gh('GET', `${ghRepo()}/contents/${ghPath(path)}?ref=${encodeURIComponent(ghBranch())}`, null, 'application/vnd.github.raw+json');
  if (!raw.ok) throw await ghErr(raw); return {sha:j.sha, text:await raw.text()};
}
async function ghPut(path, text, sha){
  const res = await gh('PUT', `${ghRepo()}/contents/${ghPath(path)}`, {message:'Cronista: sincronização ' + new Date().toISOString(), content:b64enc(text), branch:ghBranch(), ...(sha ? {sha} : {})});
  if (!res.ok) throw await ghErr(res); return (await res.json()).content.sha;
}

/* ---------- algoritmo ---------- */
let syncing = false, syncMsg = '';
const setSyncMsg = m => { syncMsg = m; if ($('#symsg')) $('#symsg').textContent = m; };
const safeJSON = t => { try { return JSON.parse(t); } catch { return null; } };
async function applyRemote(path, text, cid){
  const d = safeJSON(text); if (!d) return false;
  if (path.endsWith('/campanha.json')) return d.campaign && d.campaign.id === cid ? applyCampaign(d) : false;
  if (path.endsWith('/mapa.json')) return applyMap(d, cid);
  return applySession(d, cid);
}
async function syncCampaign(cid, tree, st, rt){
  const pre = `cronista/${cid}/`; let changed = false;
  const rank = p => p.endsWith('/campanha.json') ? 0 : p.endsWith('/mapa.json') ? 1 : 2;
  for (const path of [...tree.keys()].filter(p => p.startsWith(pre)).sort((a, b) => rank(a) - rank(b) || (a < b ? -1 : 1))){
    if ((st[path] && st[path].sha === tree.get(path)) || rt[path] !== undefined) continue;
    const f = await ghGet(path); if (!f) continue;
    rt[path] = f.text; changed = (await applyRemote(path, f.text, cid)) || changed; st[path] = {sha:f.sha, h:null};
  }
  const files = [[pre + 'campanha.json', () => campaignObj(cid)], [pre + 'mapa.json', () => mapObj(cid)]];
  for (const s of (await all('sessions')).filter(x => x.campaignId === cid)) files.push([pre + `sessoes/${s.id}.json`, () => sessionObj(s.id)]);
  for (const [path, build] of files){
    for (let attempt = 0; attempt < 4; attempt++){
      const text = JSON.stringify(await build()), h = hash(text), cur = st[path], sha = (cur && cur.sha) || tree.get(path);
      if (cur && cur.h === h) break;
      if (sha && rt[path] === text){ st[path] = {sha, h}; break; }
      try { st[path] = {sha:await ghPut(path, text, sha), h}; break; }
      catch(e){
        if (e.status !== 409 && e.status !== 422) throw e;
        const f = await ghGet(path);
        if (f){ rt[path] = f.text; changed = (await applyRemote(path, f.text, cid)) || changed; st[path] = {sha:f.sha, h:null}; } else { delete st[path]; tree.delete(path); }
        if (attempt === 3) throw new Error('Conflito repetido ao enviar ' + path + '. Tente de novo.');
      }
    }
  }
  return changed;
}
async function dropPristine(remoteIds){
  const cs = await all('campaigns'); if (cs.length !== 1 || !remoteIds.size || remoteIds.has(cs[0].id)) return;
  const c = cs[0];
  if (c.notes || c.memory || c.glossary || (await all('sessions')).length || (await all('people')).length || (await placesRaw(c.id)).length) return;
  await del('campaigns', c.id);
}
async function syncNow(manual){
  const s = cfg.sync;
  if (syncing) return;
  if (!s.repo || !s.token){ if (manual) toast('Preencha repositório e token em Ajustes.'); return; }
  if (!navigator.onLine){ if (manual) toast('Sem internet.'); return; }
  if (rec){ if (manual) toast('Encerre a gravação antes de sincronizar.'); return; }
  syncing = true; setSyncMsg('Sincronizando…'); let changed = false;
  try {
    const tree = await ghTree(), key = `${s.repo.trim()}@${ghBranch()}`, all0 = (await get('kv', 'syncstate')) || {}, st = all0[key] || (all0[key] = {}), rt = {};
    const remoteIds = new Set([...tree.keys()].map(p => /^cronista\/([^/]+)\/campanha\.json$/.exec(p)).filter(Boolean).map(m => m[1]));
    await dropPristine(remoteIds);
    for (const id of remoteIds) if (!(await get('campaigns', id))){
      const path = `cronista/${id}/campanha.json`, f = await ghGet(path);
      if (f){ rt[path] = f.text; if (await applyRemote(path, f.text, id)) changed = true; st[path] = {sha:f.sha, h:null}; }
    }
    for (const c of await all('campaigns')) changed = (await syncCampaign(c.id, tree, st, rt)) || changed;
    await put('kv', all0, 'syncstate');
    const now = Date.now(); await put('kv', now, 'synclast');
    setSyncMsg('Sincronizado às ' + new Date(now).toLocaleTimeString('pt-BR') + (changed ? ' (dados novos recebidos)' : ''));
    if (manual) toast(changed ? 'Sincronizado: chegaram dados novos.' : 'Sincronizado.');
  } catch(e){ setSyncMsg('Falha: ' + e.message); if (manual) toast(e.message, 9000); }
  finally { syncing = false; }
  if (!(camp && !camp.deleted) || !(await get('campaigns', activeId))){ const cs = await campaigns(); await setActive(cs.length ? cs[0].id : (await newCampaign('Minha campanha')).id); changed = true; }
  else if (changed) camp = await get('campaigns', activeId);
  if (changed && !rec){ if (M.ready) mReload(); if (tab === 'sessoes' && current !== 'memoria') render(); }
}
function autoSync(){
  const s = cfg.sync; if (!s.auto || !s.repo || !s.token) return;
  if (busy || rec || syncing) return sched();
  syncNow(false);
}
function initSync(){
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') setTimeout(autoSync, 800); });
  setTimeout(autoSync, 2500);
}

/* ---------- tela de Ajustes ---------- */
function syncCardHtml(){
  const s = cfg.sync;
  return `<div class="card"><b>Continuar a campanha em outro aparelho (GitHub)</b>
   <p class="dim">Envia transcrições, análises, memória, mesa e mapa para um repositório privado seu, e traz o que os outros aparelhos enviaram. O áudio e as amostras de voz não são enviados. Crie um repositório privado com um README e um token "Fine-grained" restrito a ele, com a permissão Contents: leitura e escrita. O token fica gravado em texto simples neste aparelho. Sem GitHub, use Exportar e Importar campanha na lista de sessões.</p>
   <label>Repositório (usuário/nome)</label><input id="syr" value="${esc(s.repo)}" placeholder="seunome/cronista-dados" autocapitalize="off" autocorrect="off">
   <label>Branch</label><input id="syb" value="${esc(s.branch)}">
   <label>Token de acesso</label><input id="syt" type="password" autocomplete="off" value="${esc(s.token)}">
   <label>Endereço da API (avançado)</label><input id="syu" value="${esc(s.base)}">
   <label>Sincronizar sozinho (ao abrir e depois de salvar)</label><select id="sya"><option value="1" ${s.auto ? 'selected' : ''}>Sim</option><option value="0" ${s.auto ? '' : 'selected'}>Não</option></select>
   <div class="row"><button id="sys" class="primary">Salvar</button><button id="syn">Sincronizar agora</button></div><p id="symsg" class="dim">${esc(syncMsg)}</p></div>`;
}
function bindSync(){
  const save = async () => {
    const r = $('#syr').value.trim(), u = $('#syu').value.trim().replace(/\/$/, '') || DEFAULTS.sync.base;
    if (r && !/^[\w.-]+\/[\w.-]+$/.test(r)) { toast('Use o formato usuário/repositório.'); return false; }
    if (!/^https?:\/\//.test(u)) { toast('O endereço da API deve começar com https://'); return false; }
    cfg.sync = {repo:r, branch:$('#syb').value.trim() || 'main', token:$('#syt').value.trim(), base:u, auto:$('#sya').value === '1'};
    await saveCfg(); return true;
  };
  $('#sys').onclick = async () => { if (await save()){ toast('Salvo.'); sched(); } };
  $('#syn').onclick = async () => { if (await save()) syncNow(true); };
}
