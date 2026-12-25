'use strict';
/* ---------- Mapa de Faerûn: base do LoreMaps + marcadores da campanha ---------- */
const MAP_W = 4763, MAP_H = 3185;
const MPP = 1287.473;                 // metros por pixel (escala definida pelo LoreMaps)
const MILE = 1609.344, MI_DAY = 24;   // D&D 3.5: velocidade 30 pés = 24 milhas por dia
const TILE_URL = 'https://loremaps.github.io/LoreMaps-Faerun-Tiles/Tiles';
const POI_URL = 'https://raw.githubusercontent.com/loremaps/LoreMaps/master/public/data/faerun';
const OFFICIAL = [['capitals','Capitais'],['portcapitals','Portos e capitais'],['cities','Cidades'],['ports','Portos'],['fortresses','Fortalezas'],['temples','Templos'],['sites','Locais notáveis'],['ruins','Ruínas']];
const OFF_FILL = {capitals:'#f4d35e', portcapitals:'#f4d35e', cities:'#ffffff', ports:'#9ad1ff', fortresses:'#ff9e80', temples:'#d7b8ff', sites:'#a5e6a0', ruins:'#cfcfcf'};
const TYPES = {
  monstro:{n:'Monstro', c:'#c0392b', k:'MO', g:'point'},
  bandidos:{n:'Bandidos / inimigos', c:'#8e44ad', k:'BD', g:'point'},
  perigo:{n:'Perigo / armadilha', c:'#e67e22', k:'PE', g:'point'},
  caverna:{n:'Caverna / masmorra', c:'#7f6a58', k:'CV', g:'point'},
  base:{n:'Base / acampamento', c:'#2e86c1', k:'BA', g:'point'},
  floresta:{n:'Floresta / região', c:'#2e8b57', k:'FL', g:'area'},
  trilha:{n:'Trilha / rota', c:'#d4ac0d', k:'TR', g:'line'},
  ruina:{n:'Ruína', c:'#95a5a6', k:'RU', g:'point'},
  povoado:{n:'Povoado / estalagem', c:'#d35400', k:'PV', g:'point'},
  templo:{n:'Templo / santuário', c:'#b7950b', k:'TE', g:'point'},
  tesouro:{n:'Tesouro / item', c:'#f39c12', k:'TS', g:'point'},
  pnj:{n:'PNJ', c:'#16a085', k:'PN', g:'point'},
  missao:{n:'Missão / gancho', c:'#3498db', k:'MI', g:'point'},
  outro:{n:'Outro', c:'#7f8c8d', k:'OU', g:'point'}
};
const GEOMS = {point:'Ponto', line:'Trilha (linha)', area:'Área'};
const STATUS = {ativo:'Ativo', neutralizado:'Neutralizado', aliado:'Aliado', evitado:'Evitado'};

const mNorm = s => String(s ?? '').normalize('NFD').replace(/[̀-ͯ]/g,'').replace(/[’‘]/g,"'").toLowerCase().trim();
const mKey = name => 'poi:' + mNorm(name);
const mDay = d => `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}-${String(d.getDate()).padStart(2,'0')}`;
const mToday = () => mDay(new Date());
const mDate = iso => iso ? String(iso).split('-').reverse().join('/') : '';
const mLen = pts => pts.slice(1).reduce((s,p,i) => s + Math.hypot(p[0]-pts[i][0], p[1]-pts[i][1]), 0);
const mMiles = pts => mLen(pts) * MPP / MILE;
const mTravel = pts => { const mi = mMiles(pts); return `${Math.round(mi).toLocaleString('pt-BR')} milhas (${Math.round(mi*1.609).toLocaleString('pt-BR')} km), cerca de ${(mi/MI_DAY).toLocaleString('pt-BR',{maximumFractionDigits:1})} dias a pé, a ${MI_DAY} milhas por dia`; };
const mSessions = async () => (await campSessions()).reverse();
const mLayerName = id => (OFFICIAL.find(o => o[0] === id) || [])[1] || id;
const mTileBase = () => (cfg.tilesUrl || TILE_URL).replace(/\/$/, '');

const M = {
  ready:null, map:null, z:5, rc:null, tiles:null, tileBase:'', tileOk:0, tileErr:0,
  places:new Map(), official:[], offByKey:new Map(), offMarkers:[], layers:new Map(),
  mode:null, cur:null, draft:null, pending:null, lastIngame:'',
  filters:{layers:new Set(OFFICIAL.map(o => o[0])), types:new Set(Object.keys(TYPES)), visitedOnly:false}
};
const px2ll = p => M.map.unproject(p, M.z);
const ll2px = ll => { const p = M.map.project(ll, M.z); return [Math.round(p.x*10)/10, Math.round(p.y*10)/10]; };
const mSheet = () => $('#msheet');

/* ---------- ciclo de vida ---------- */
async function mapShow(){
  const host = $('#mapHost');
  view().innerHTML = '';
  host.style.top = document.querySelector('header').offsetHeight + 'px';
  host.style.bottom = document.querySelector('nav').offsetHeight + 'px';
  host.hidden = false;
  await ensureMap();
  M.map.invalidateSize();
  if (M.tileBase !== mTileBase()){ M.tileBase = mTileBase(); M.tiles.setUrl(`${M.tileBase}/{z}/{x}/{y}.png`); M.tileErr = M.tileOk = 0; }
  if (M.pending){ const p = M.pending; M.pending = null; mapPending(p); }
}
function mapHide(){ const h = $('#mapHost'); if (h) h.hidden = true; }

function ensureMap(){
  if (M.ready) return M.ready;
  return M.ready = (async () => {
    const host = $('#mapHost');
    host.innerHTML = `<div id="map"></div>
      <div class="mbar"><input id="msq" type="search" placeholder="Buscar lugar no mapa" autocomplete="off">
        <div class="row"><button id="mnew" class="primary">Novo marcador</button><button id="mlay">Camadas</button><button id="mjrn">Diário</button></div>
        <div id="msres" class="msres" hidden></div></div>
      <div id="mnote" class="mnote" hidden></div>
      <div id="mban" class="mban" hidden></div><div id="msheet" class="sheet" hidden></div>`;
    M.lastIngame = (await get('kv','lastIngame')) || '';
    const saved = await get('kv','mapfilters');
    if (saved){ M.filters.layers = new Set(saved.layers); M.filters.types = new Set(saved.types); M.filters.visitedOnly = !!saved.visitedOnly; }

    const map = M.map = L.map('map', {zoomControl:false, minZoom:0, zoomSnap:0.25, attributionControl:true});
    M.z = Math.ceil(Math.log2(Math.max(MAP_W, MAP_H) / 256));
    const bounds = L.latLngBounds(px2ll([0,0]), px2ll([MAP_W, MAP_H]));
    map.setMaxZoom(M.z + 1); map.setMaxBounds(bounds.pad(0.1)); map.fitBounds(bounds, {animate:false});
    L.control.zoom({position:'topright'}).addTo(map);
    map.attributionControl.setPrefix('<a href="https://leafletjs.com">Leaflet</a>');
    map.attributionControl.addAttribution('Mapa: <a href="http://www.pocketplane.net/">Pocket Plane Group</a> · blocos e marcadores: <a href="https://loremaps.net/maps/faerun/">LoreMaps</a>');
    M.tileBase = mTileBase();
    M.tiles = L.tileLayer(`${M.tileBase}/{z}/{x}/{y}.png`, {noWrap:true, bounds, maxNativeZoom:M.z, maxZoom:M.z + 1}).addTo(map);
    M.tiles.on('tileload', () => { M.tileOk++; });
    M.tiles.on('tileerror', () => { if (++M.tileErr >= 6 && !M.tileOk) mNote('Não consegui carregar as imagens do mapa. Verifique a conexão ou o endereço dos blocos em Ajustes.'); });
    M.tiles.on('tileload', () => { if (M.tileOk === 1) mNote(''); });
    map.on('zoomend', mZoom); mZoom();
    map.on('click', e => { if (M.mode) return drawClick(e.latlng); closeSheet(); $('#msres').hidden = true; });

    $('#mnew').onclick = () => sheetForm(null);
    $('#mlay').onclick = sheetLayers;
    $('#mjrn').onclick = sheetJournal;
    $('#msq').oninput = mSearch;

    await loadOfficial();
    await mReload();
  })();
}
function mNote(t){ const n = $('#mnote'); if (!n) return; n.textContent = t; n.hidden = !t; }
function mZoom(){
  const z = M.map.getZoom();
  $('#map').classList.toggle('nolabels', z < 3);
  const r = Math.max(3, Math.min(7, z + 1));
  M.offMarkers.forEach(o => o.m.setRadius(o.visited ? r + 2 : r));
}

/* ---------- dados oficiais (LoreMaps) ---------- */
async function loadOfficial(){
  const base = (cfg.poiUrl || POI_URL).replace(/\/$/, '');
  const cache = (await get('kv','poi')) || {data:{}};
  const got = await Promise.allSettled(OFFICIAL.map(async ([id]) => {
    const r = await fetch(`${base}/${id}.json`); if (!r.ok) throw new Error(r.status);
    return [id, JSON.parse((await r.text()).replace(/^﻿/, ''))];
  }));
  const fresh = Object.fromEntries(got.filter(g => g.status === 'fulfilled').map(g => g.value));
  const data = {...cache.data, ...fresh};
  if (Object.keys(fresh).length) await put('kv', {data, at:Date.now()}, 'poi');
  if (!Object.keys(data).length) mNote('Não consegui carregar os marcadores oficiais. Os marcadores da campanha continuam disponíveis.');
  M.official = [];
  for (const [layer] of OFFICIAL) for (const f of (data[layer]?.features || [])){
    const c = f.geometry?.coordinates, name = f.properties?.name;
    if (name && Array.isArray(c) && Number.isFinite(c[0]) && Number.isFinite(c[1])) M.official.push({layer, name:String(name), x:c[0], y:c[1], wiki:f.properties.wiki ? String(f.properties.wiki) : ''});
  }
}
function wikiUrl(o){ return 'https://forgottenrealms.fandom.com/wiki/' + encodeURIComponent((o.wiki || o.name).replace(/ /g, '_')).replace(/%2F/g, '/'); }

/* ---------- camadas no mapa ---------- */
async function mReload(){
  M.places = new Map((await placesAll()).map(p => [p.id, p]));
  M.offMarkers.forEach(o => o.m.remove()); M.offMarkers = []; M.offByKey.clear();
  const renderer = L.canvas({padding:0.5, tolerance:10});
  for (const o of M.official){
    let key = mKey(o.name);
    const dup = M.offByKey.get(key);
    if (dup){ if (Math.hypot(dup.x - o.x, dup.y - o.y) < 12) continue; key += '@' + o.layer; }
    o.key = key; M.offByKey.set(key, o);
    const m = L.circleMarker(px2ll([o.x, o.y]), {renderer, radius:5, weight:1.5, color:'#1b1410', fillColor:OFF_FILL[o.layer], fillOpacity:.95});
    m.on('click', e => { if (M.mode) return drawClick(e.latlng); L.DomEvent.stopPropagation(e); focusKey(key); });
    M.offMarkers.push({m, o, key, visited:false});
  }
  for (const l of M.layers.values()) l.remove();
  M.layers.clear();
  for (const p of M.places.values()) if (p.source !== 'official') mDrawPlace(p);
  mStyle(); mZoom();
}
function mPinIcon(p, t, visited){
  return L.divIcon({className:'', iconSize:[30,30], iconAnchor:[15,15],
    html:`<div class="pin ${visited ? '' : 'nv'} ${p.status === 'neutralizado' ? 'done' : ''}" style="background:${t.c}">${t.k}</div>`});
}
function mDrawPlace(p){
  const t = TYPES[p.type] || TYPES.outro, visited = (p.visits || []).length > 0, ll = (p.pts || []).map(px2ll);
  if (!ll.length) return;
  let lyr;
  if (p.geom === 'line') lyr = L.polyline(ll, {color:t.c, weight:5, opacity:.95, dashArray: visited ? null : '9 9'});
  else if (p.geom === 'area') lyr = L.polygon(ll, {color:t.c, weight:2, fillColor:t.c, fillOpacity:.25, dashArray: visited ? null : '6 6'});
  else lyr = L.marker(ll[0], {icon:mPinIcon(p, t, visited), keyboard:false});
  const tip = document.createElement('span'); tip.textContent = p.name;
  lyr.bindTooltip(tip, p.geom === 'point' ? {permanent:true, direction:'top', offset:[0,-14], className:'ptip'} : {sticky:true, className:'ptip'});
  lyr.on('click', e => { if (M.mode) return drawClick(e.latlng); L.DomEvent.stopPropagation(e); focusKey(p.id); });
  M.layers.set(p.id, lyr);
}
function mStyle(){
  const f = M.filters;
  for (const o of M.offMarkers){
    const rec = M.places.get(o.key), visited = !!(rec && rec.visits && rec.visits.length);
    o.visited = visited;
    o.m.setStyle(visited ? {color:'#fff', weight:2, fillColor:'#d4380d', fillOpacity:1} : {color:'#1b1410', weight:1.5, fillColor:OFF_FILL[o.o.layer], fillOpacity:.95});
    const show = f.layers.has(o.o.layer) && (!f.visitedOnly || visited);
    if (show) o.m.addTo(M.map); else o.m.remove();
    if (visited) o.m.bringToFront();
  }
  for (const [id, lyr] of M.layers){
    const p = M.places.get(id);
    const show = f.types.has(p.type) && (!f.visitedOnly || (p.visits || []).length);
    if (show) lyr.addTo(M.map); else lyr.remove();
  }
}
const mSaveFilters = () => put('kv', {layers:[...M.filters.layers], types:[...M.filters.types], visitedOnly:M.filters.visitedOnly}, 'mapfilters');

/* ---------- lugares ---------- */
function placeOf(key){
  if (M.places.has(key)) return M.places.get(key);
  const o = M.offByKey.get(key); if (!o) return null;
  return {id:key, source:'official', name:o.name, layer:o.layer, pts:[[o.x, o.y]], geom:'point', notes:'', status:'', visits:[]};
}
function focusKey(key, opt = {}){
  const p = placeOf(key); if (!p) return;
  const f = M.filters;
  if (p.source === 'official'){
    const o = M.offByKey.get(key);
    if (!f.layers.has(o.layer) || (f.visitedOnly && !(p.visits || []).length)){ f.layers.add(o.layer); f.visitedOnly = false; mSaveFilters(); mStyle(); }
  } else if (!f.types.has(p.type) || (f.visitedOnly && !(p.visits || []).length)){ f.types.add(p.type); f.visitedOnly = false; mSaveFilters(); mStyle(); }
  if (p.geom === 'point') M.map.setView(px2ll(p.pts[0]), Math.max(M.map.getZoom(), 4));
  else M.map.fitBounds(L.latLngBounds(p.pts.map(px2ll)).pad(0.3));
  sheetPlace(key, opt);
}
function mapPending(p){
  if (p.key){ if (placeOf(p.key)) focusKey(p.key, {visit:!!p.visit, sessionId:p.sessionId}); else toast('Lugar não encontrado no mapa.'); }
  else sheetForm(null, {name:p.name, sessionId:p.sessionId});
}
function mapOpen(a){ M.pending = a; tab = 'mapa'; current = null; render(); }

/* ---------- busca ---------- */
function mSearch(){
  const q = mNorm($('#msq').value), box = $('#msres');
  if (q.length < 2){ box.hidden = true; return; }
  const res = [];
  for (const p of M.places.values()) if (p.source !== 'official' && mNorm(p.name).includes(q)) res.push({key:p.id, name:p.name, sub:(TYPES[p.type] || TYPES.outro).n});
  for (const [key, o] of M.offByKey) if (mNorm(o.name).includes(q)) res.push({key, name:o.name, sub:mLayerName(o.layer)});
  res.sort((a,b) => (mNorm(b.name).startsWith(q) - mNorm(a.name).startsWith(q)) || a.name.localeCompare(b.name));
  box.innerHTML = res.slice(0, 8).map(r => `<div data-k="${esc(r.key)}"><b>${esc(r.name)}</b> <span class="dim">${esc(r.sub)}</span></div>`).join('') || '<div class="dim">Nada encontrado.</div>';
  box.hidden = false;
  box.querySelectorAll('[data-k]').forEach(d => d.onclick = () => { box.hidden = true; $('#msq').value = ''; focusKey(d.dataset.k); });
}

/* ---------- painel inferior ---------- */
function closeSheet(){ const s = mSheet(); if (s) s.hidden = true; M.cur = null; }
function showSheet(html){ const s = mSheet(); s.innerHTML = html; s.hidden = false; s.scrollTop = 0; return s; }
const sessionOptions = (sess, sid) => `<option value="">Sem sessão</option>${sess.map(s => `<option value="${s.id}" ${s.id === sid ? 'selected' : ''}>${esc(s.title)} · ${mDate(mDay(new Date(s.date)))}</option>`).join('')}`;
async function defaultSession(sess){
  if (rec) return rec.session.id;
  const last = await get('kv','lastSession');
  return sess.some(s => s.id === last) ? last : (sess[0] && sess[0].id) || '';
}
function wireSessionDate(sess){
  const s = $('#vs'); if (!s) return;
  s.onchange = () => { const x = sess.find(z => z.id === s.value); if (x) $('#vd').value = mDay(new Date(x.date)); };
}
function visitFields(v, sess, sid, date, ingame){
  return `<label>Data da visita</label><input id="vd" type="date" value="${esc(date)}">
   <label>Sessão</label><select id="vs">${sessionOptions(sess, sid)}</select>
   <label>Data em Faerûn (opcional)</label><input id="vi" value="${esc(ingame)}" placeholder="ex.: 12 de Mirtul, 1372 CV">`;
}
const sessLabel = (v, sessMap) => v.sessionId ? (sessMap.get(v.sessionId) ? sessMap.get(v.sessionId).title : (v.sessionTitle || 'sessão') + ' (excluída)') : 'sem sessão';

async function sheetPlace(key, opt = {}){
  const p = placeOf(key); if (!p) return;
  M.cur = key;
  const o = M.offByKey.get(key), custom = p.source !== 'official', t = TYPES[p.type] || TYPES.outro;
  const sess = await mSessions(), sessMap = new Map(sess.map(s => [s.id, s]));
  const visits = (p.visits || []).slice().sort((a,b) => (b.date || '').localeCompare(a.date || ''));
  const sub = custom ? `${t.n}${p.status ? ' · ' + STATUS[p.status] : ''}` : mLayerName(p.layer);
  const found = custom && p.found && (p.found.date || p.found.sessionId) ? `<div class="dim">Descoberto em ${mDate(p.found.date)}${p.found.sessionId ? ' · ' + esc(sessLabel(p.found, sessMap)) : ''}${p.found.ingame ? ' · ' + esc(p.found.ingame) : ''}</div>` : '';
  const dv = opt.editVisit ? visits.find(v => v.id === opt.editVisit) : null;
  let vf = '';
  if (opt.visit || dv){
    const sid = dv ? dv.sessionId : (opt.sessionId || await defaultSession(sess)), sx = sess.find(s => s.id === sid);
    vf = `<div class="card" id="vf"><b>${dv ? 'Editar visita' : 'Registrar visita'}</b>
      ${visitFields(dv, sess, sid, dv ? dv.date : (sx ? mDay(new Date(sx.date)) : mToday()), dv ? dv.ingame : M.lastIngame)}
      <label>Nota</label><textarea id="vn" rows="2">${esc(dv ? dv.note : '')}</textarea>
      <div class="row"><button id="vsv" class="primary">Salvar visita</button><button id="vcc">Cancelar</button></div></div>`;
  }
  const s = showSheet(`<div class="hd"><div style="flex:1;min-width:0"><b style="font:700 18px Georgia,serif">${esc(p.name)}</b><div class="dim">${esc(sub)}</div>${found}</div><button id="shx">Fechar</button></div>
    ${o ? `<p><a style="color:var(--ac)" href="${esc(wikiUrl(o))}" target="_blank" rel="noopener">Abrir no Forgotten Realms Wiki</a></p>` : ''}
    ${p.geom === 'line' ? `<p class="dim">Extensão aproximada: ${esc(mTravel(p.pts))}. Escala do mapa definida pelo LoreMaps; ajuste pelo terreno.</p>` : ''}
    <h3>Visitas do grupo (${visits.length})</h3>
    ${visits.map(v => `<div class="card"><b>${mDate(v.date)}</b> · ${esc(sessLabel(v, sessMap))}${v.ingame ? ' · ' + esc(v.ingame) : ''}${v.note ? `<div>${esc(v.note)}</div>` : ''}
      <div class="row"><button data-ve="${esc(v.id)}">Editar</button>${sessMap.has(v.sessionId) ? `<button data-vo="${esc(v.sessionId)}">Abrir sessão</button>` : ''}<button data-vd="${esc(v.id)}">Excluir</button></div></div>`).join('') || '<p class="dim">O grupo ainda não esteve aqui.</p>'}
    ${vf || '<button id="addv" class="primary">Registrar visita</button>'}
    <label style="display:block;margin-top:12px">Notas da campanha</label><textarea id="pn" rows="3">${esc(p.notes || '')}</textarea>
    ${custom ? `<div class="row"><button id="ped">Editar dados</button><button id="prd">${p.geom === 'point' ? 'Reposicionar' : 'Redesenhar'}</button><button id="pdl" class="danger">Excluir</button></div>` : ''}`);
  s.querySelector('#shx').onclick = closeSheet;
  const add = s.querySelector('#addv'); if (add) add.onclick = () => sheetPlace(key, {visit:true, sessionId:opt.sessionId});
  wireSessionDate(sess);
  const cancel = s.querySelector('#vcc'); if (cancel) cancel.onclick = () => sheetPlace(key);
  const save = s.querySelector('#vsv'); if (save) save.onclick = () => saveVisit(key, dv && dv.id, sess);
  s.querySelectorAll('[data-ve]').forEach(b => b.onclick = () => sheetPlace(key, {editVisit:b.dataset.ve}));
  s.querySelectorAll('[data-vo]').forEach(b => b.onclick = () => { tab = 'sessoes'; openSession(b.dataset.vo); });
  s.querySelectorAll('[data-vd]').forEach(b => b.onclick = async () => {
    if (!confirm('Excluir esta visita?')) return;
    const r = placeOf(key); r.visits = r.visits.filter(v => v.id !== b.dataset.vd); await mSavePlace(r); sheetPlace(key);
  });
  s.querySelector('#pn').onchange = async e => {
    const r = placeOf(key); if (!r.notes && !e.target.value.trim()) return;
    r.notes = e.target.value.trim(); await mSavePlace(r); toast('Notas salvas.');
  };
  if (custom){
    s.querySelector('#ped').onclick = () => sheetForm(p);
    s.querySelector('#prd').onclick = () => startDraw({geom:p.geom, onDone: async pts => { const r = placeOf(key); r.pts = pts; await mSavePlace(r); focusKey(key); }, onCancel: () => sheetPlace(key)});
    s.querySelector('#pdl').onclick = async () => {
      if (!confirm('Excluir este marcador e suas visitas?')) return;
      await placeDel(key); closeSheet(); await mReload();
    };
  }
}
async function mSavePlace(p){
  if (!p.createdAt) p.createdAt = Date.now();
  await placePut(p); M.places.set(p.id, p);
  const l = M.layers.get(p.id); if (l){ l.remove(); M.layers.delete(p.id); }
  if (p.source !== 'official') mDrawPlace(p);
  mStyle(); mZoom();
}
async function saveVisit(key, vid, sess){
  const r = placeOf(key), sid = $('#vs').value, sx = sess.find(s => s.id === sid);
  const v = {id:vid || uid(), date:$('#vd').value || mToday(), sessionId:sid, sessionTitle:sx ? sx.title : '', ingame:$('#vi').value.trim(), note:$('#vn').value.trim()};
  r.visits = vid ? r.visits.map(x => x.id === vid ? v : x) : [...(r.visits || []), v];
  await mSavePlace(r);
  await put('kv', sid, 'lastSession'); await put('kv', v.ingame, 'lastIngame'); M.lastIngame = v.ingame;
  toast('Visita registrada.'); sheetPlace(key);
}

/* ---------- formulário de novo marcador ---------- */
async function sheetForm(p, pre = {}){
  const sess = await mSessions(), isNew = !p, d = M.draft && isNew && !pre.name ? M.draft : null;
  const type = (p && p.type) || (d && d.type) || pre.type || 'monstro';
  const geom = (p && p.geom) || (d && d.geom) || TYPES[type].g;
  const sid = pre.sessionId || (d && d.sessionId) || (p && p.found && p.found.sessionId) || await defaultSession(sess), sx = sess.find(s => s.id === sid);
  const f = (p && p.found) || {};
  const s = showSheet(`<div class="hd"><b style="font:700 18px Georgia,serif">${isNew ? 'Novo marcador' : 'Editar marcador'}</b><button id="shx">Fechar</button></div>
    <label>Tipo</label><select id="ft">${Object.entries(TYPES).map(([k,t]) => `<option value="${k}" ${k === type ? 'selected' : ''}>${esc(t.n)}</option>`).join('')}</select>
    <label>Forma no mapa</label><select id="fg" ${isNew ? '' : 'disabled'}>${Object.entries(GEOMS).map(([k,n]) => `<option value="${k}" ${k === geom ? 'selected' : ''}>${n}</option>`).join('')}</select>
    <label>Nome</label><input id="fn" value="${esc((p && p.name) || (d && d.name) || pre.name || '')}" placeholder="Ex.: Covil dos Lobos Negros">
    <label>Situação</label><select id="fs"><option value="">Não se aplica</option>${Object.entries(STATUS).map(([k,n]) => `<option value="${k}" ${p && p.status === k ? 'selected' : ''}>${n}</option>`).join('')}</select>
    <label>Notas</label><textarea id="fo" rows="3">${esc((p && p.notes) || (d && d.notes) || '')}</textarea>
    <h3>${isNew ? 'Sessão e data' : 'Descoberta'}</h3>
    ${visitFields(null, sess, (p && f.sessionId) || (isNew ? sid : ''), f.date || (d && d.date) || (sx ? mDay(new Date(sx.date)) : mToday()), f.ingame || (d && d.ingame) || M.lastIngame)}
    ${isNew ? `<label style="display:flex;gap:8px;align-items:center;margin:8px 0"><input id="fv" type="checkbox" style="width:auto;margin:0" ${d && d.visited === false ? '' : 'checked'}> O grupo já esteve neste lugar</label>` : ''}
    <div class="row"><button id="fsv" class="primary">${isNew ? 'Marcar no mapa' : 'Salvar'}</button><button id="fcc">Cancelar</button></div>`);
  s.querySelector('#shx').onclick = s.querySelector('#fcc').onclick = () => { M.draft = null; p ? sheetPlace(p.id) : closeSheet(); };
  wireSessionDate(sess);
  if (isNew) s.querySelector('#ft').onchange = e => { s.querySelector('#fg').value = TYPES[e.target.value].g; };
  s.querySelector('#fsv').onclick = async () => {
    const name = s.querySelector('#fn').value.trim(); if (!name) return toast('Informe o nome do marcador.');
    const sidv = s.querySelector('#vs').value, sxx = sess.find(z => z.id === sidv);
    const found = {date:s.querySelector('#vd').value || mToday(), sessionId:sidv, sessionTitle:sxx ? sxx.title : '', ingame:s.querySelector('#vi').value.trim()};
    const base = {type:s.querySelector('#ft').value, name, status:s.querySelector('#fs').value, notes:s.querySelector('#fo').value.trim(), found};
    await put('kv', found.sessionId, 'lastSession'); await put('kv', found.ingame, 'lastIngame'); M.lastIngame = found.ingame;
    if (!isNew){ Object.assign(p, base); await mSavePlace(p); toast('Salvo.'); return sheetPlace(p.id); }
    const g = s.querySelector('#fg').value, visited = s.querySelector('#fv').checked;
    M.draft = {...base, geom:g, visited, date:found.date, sessionId:sidv, ingame:found.ingame};
    startDraw({geom:g, onCancel: () => sheetForm(null), onDone: async pts => {
      const np = {id:'c' + uid(), source:'custom', geom:g, pts, ...base, visits:[]};
      if (visited) np.visits.push({id:uid(), date:found.date, sessionId:sidv, sessionTitle:found.sessionTitle, ingame:found.ingame, note:''});
      M.draft = null; await mSavePlace(np); focusKey(np.id);
    }});
  };
}

/* ---------- desenho ---------- */
function startDraw({geom, onDone, onCancel}){
  closeSheet(); $('#msres').hidden = true;
  M.mode = {geom, pts:[], onDone, onCancel, g:L.layerGroup().addTo(M.map)};
  drawUi();
}
function drawUi(){
  const m = M.mode, n = m.pts.length, need = m.geom === 'point' ? 1 : m.geom === 'line' ? 2 : 3, ban = $('#mban');
  const info = m.geom === 'point' ? 'Toque no mapa para posicionar o marcador.' : `Toque no mapa para adicionar pontos (${n}).${m.geom === 'line' && n > 1 ? ' ' + mTravel(m.pts) + '.' : ''}`;
  ban.innerHTML = `<div>${info}</div><div class="row">${m.geom === 'point' ? '' : `<button id="dun">Desfazer</button><button id="dok" class="primary" ${n < need ? 'disabled' : ''}>Concluir</button>`}<button id="dcx">Cancelar</button></div>`;
  ban.hidden = false;
  $('#dcx').onclick = () => endDraw(false);
  if (m.geom !== 'point'){
    $('#dun').onclick = () => { m.pts.pop(); drawPreview(); drawUi(); };
    $('#dok').onclick = () => endDraw(true);
  }
}
function drawPreview(){
  const m = M.mode; m.g.clearLayers();
  const ll = m.pts.map(px2ll);
  if (ll.length > 1) (m.geom === 'area' && ll.length > 2 ? L.polygon : L.polyline)(ll, {color:'#fff', weight:3, dashArray:'4 6', fillOpacity:.15}).addTo(m.g);
  ll.forEach(x => L.circleMarker(x, {radius:5, color:'#000', weight:1.5, fillColor:'#fff', fillOpacity:1, interactive:false}).addTo(m.g));
}
function drawClick(latlng){
  const m = M.mode; if (!m) return;
  m.pts.push(ll2px(latlng));
  if (m.geom === 'point') return endDraw(true);
  drawPreview(); drawUi();
}
function endDraw(ok){
  const m = M.mode; M.mode = null; m.g.remove(); $('#mban').hidden = true;
  if (ok) m.onDone(m.pts); else if (m.onCancel) m.onCancel();
}

/* ---------- camadas e diário ---------- */
function sheetLayers(){
  const f = M.filters;
  const s = showSheet(`<div class="hd"><b style="font:700 18px Georgia,serif">Camadas</b><button id="shx">Fechar</button></div>
    <h3>Mapa oficial (LoreMaps)</h3>
    ${OFFICIAL.map(([id,n]) => `<label class="chk"><input type="checkbox" data-l="${id}" ${f.layers.has(id) ? 'checked' : ''}><span class="sw" style="background:${OFF_FILL[id]}"></span>${n}</label>`).join('')}
    <h3>Marcadores da campanha</h3>
    ${Object.entries(TYPES).map(([k,t]) => `<label class="chk"><input type="checkbox" data-t="${k}" ${f.types.has(k) ? 'checked' : ''}><span class="sw" style="background:${t.c}"></span>${esc(t.n)}</label>`).join('')}
    <h3>Exibição</h3>
    <label class="chk"><input type="checkbox" id="lv" ${f.visitedOnly ? 'checked' : ''}>Mostrar apenas lugares já visitados</label>
    <p class="dim">Pontos vermelhos do mapa oficial e marcadores de linha contínua indicam lugares já visitados. Marcadores tracejados ainda não foram visitados.</p>`);
  s.querySelector('#shx').onclick = closeSheet;
  const upd = () => { mSaveFilters(); mStyle(); };
  s.querySelectorAll('[data-l]').forEach(c => c.onchange = () => { c.checked ? f.layers.add(c.dataset.l) : f.layers.delete(c.dataset.l); upd(); });
  s.querySelectorAll('[data-t]').forEach(c => c.onchange = () => { c.checked ? f.types.add(c.dataset.t) : f.types.delete(c.dataset.t); upd(); });
  s.querySelector('#lv').onchange = e => { f.visitedOnly = e.target.checked; upd(); };
}
async function sheetJournal(){
  const sess = new Map((await mSessions()).map(s => [s.id, s])), rows = [];
  for (const p of M.places.values()) for (const v of p.visits || []) rows.push({p, v});
  rows.sort((a,b) => (b.v.date || '').localeCompare(a.v.date || ''));
  const s = showSheet(`<div class="hd"><b style="font:700 18px Georgia,serif">Diário de viagem</b><button id="shx">Fechar</button></div>
    <p class="dim">${rows.length} visita(s) em ${new Set(rows.map(r => r.p.id)).size} lugar(es).</p>
    ${rows.map(({p,v}, i) => `<div class="card" data-j="${i}" role="button"><b>${esc(p.name)}</b><div class="dim">${mDate(v.date)} · ${esc(sessLabel(v, sess))}${v.ingame ? ' · ' + esc(v.ingame) : ''}</div>${v.note ? `<div>${esc(v.note)}</div>` : ''}</div>`).join('') || '<p class="dim">Nenhuma visita registrada ainda.</p>'}`);
  s.querySelector('#shx').onclick = closeSheet;
  s.querySelectorAll('[data-j]').forEach(c => c.onclick = () => focusKey(rows[+c.dataset.j].p.id));
}

/* ---------- integração com as sessões ---------- */
async function mapSessionPlaces(id){
  const out = [];
  for (const p of await placesAll()){
    const vs = (p.visits || []).filter(v => v.sessionId === id);
    vs.forEach(v => out.push({p, v, kind:'visita'}));
    if (p.found && p.found.sessionId === id && !vs.length) out.push({p, v:p.found, kind:'descoberto'});
  }
  return out.sort((a,b) => (a.v.date || '').localeCompare(b.v.date || ''));
}
async function mapMatch(names){
  const wanted = names.filter(Boolean).map(mNorm); if (!wanted.length) return null;
  for (const p of await placesAll()) if (p.source !== 'official' && wanted.includes(mNorm(p.name))) return p.id;
  const poi = await get('kv','poi'), seen = new Set();
  for (const [, c] of Object.entries((poi && poi.data) || {})) for (const f of (c.features || [])){
    const n = f.properties && f.properties.name;
    if (n && wanted.includes(mNorm(n)) && !seen.has(n)) return mKey(n);
  }
  return null;
}

/* ---------- exportar e importar ---------- */
async function mapExport(){
  const places = await placesAll();
  await share('mapa-da-campanha.json', JSON.stringify({formato:'cronista-mapa', versao:1, exportado:new Date().toISOString(), locais:places}, null, 2), 'application/json');
}
const cStr = (v, n) => String(v ?? '').slice(0, n);
const cVisit = v => ({id:cStr(v.id || uid(), 60), date:/^\d{4}-\d{2}-\d{2}$/.test(v.date) ? v.date : '', sessionId:cStr(v.sessionId, 60), sessionTitle:cStr(v.sessionTitle, 150), ingame:cStr(v.ingame, 150), note:cStr(v.note, 3000)});
function cPlace(p){
  if (!p || typeof p !== 'object' || !p.id) return null;
  const pts = (Array.isArray(p.pts) ? p.pts : []).slice(0, 2000).filter(q => Array.isArray(q) && Number.isFinite(+q[0]) && Number.isFinite(+q[1])).map(q => [Math.min(MAP_W, Math.max(0, +q[0])), Math.min(MAP_H, Math.max(0, +q[1]))]);
  if (!pts.length) return null;
  const off = p.source === 'official';
  const out = {id:cStr(p.id, 100), source:off ? 'official' : 'custom', name:cStr(p.name, 150) || 'Sem nome', pts, notes:cStr(p.notes, 6000), status:STATUS[p.status] ? p.status : '',
    visits:(Array.isArray(p.visits) ? p.visits : []).slice(0, 500).map(cVisit), updatedAt:Number(p.updatedAt) || 1, createdAt:Number(p.createdAt) || 1, deleted:!!p.deleted};
  if (off){ out.layer = cStr(p.layer, 30); out.geom = 'point'; }
  else { out.type = TYPES[p.type] ? p.type : 'outro'; out.geom = GEOMS[p.geom] ? p.geom : 'point'; out.found = p.found ? cVisit(p.found) : null; }
  return out;
}
async function mapImport(file){
  let data; try { data = JSON.parse(await file.text()); } catch { return toast('Arquivo inválido.'); }
  if (data.formato !== 'cronista-mapa' || !Array.isArray(data.locais)) return toast('Este arquivo não é um mapa exportado pelo Cronista.');
  const have = new Map((await placesRaw()).map(p => [p.id, p])); let n = 0;
  for (const raw of data.locais){
    const p = cPlace(raw); if (!p) continue;
    const old = have.get(p.id);
    if (old){
      const ids = new Set(old.visits.map(v => v.id));
      const merged = p.updatedAt > old.updatedAt ? {...old, ...p} : old;
      merged.visits = [...old.visits, ...p.visits.filter(v => !ids.has(v.id))];
      await placePut(merged, {keep:true});
    } else await placePut(p, {keep:true});
    n++;
  }
  if (M.ready) await mReload();
  toast(`${n} marcador(es) importado(s) ou mesclado(s).`);
}
