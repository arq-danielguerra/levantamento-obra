(function () {
'use strict';
const C = window.Core, L = C.LET;
const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const $ = s => document.querySelector(s);
const wall = () => ({ len: '', thick: '', height: '', reflex: false });
const newRoom = k => ({ id: uid(), name: 'Cômodo ' + k, height: '', walls: [wall(), wall(), wall(), wall()], diags: [{ a: 0, b: 2, len: '' }, { a: 1, b: 3, len: '' }], openings: [], link: null, photos: [] });
const fresh = () => ({ name: 'Minha obra', floors: [{ name: 'Térreo', rooms: [newRoom(1)] }] });
let P = fresh(), fi = 0, ri = 0, tab = 'desenho', db = null, sel = 0, strokes = [], strokesFor = '', editing = null, before = null, view = { x: 0, y: 0, k: 1 }, maxZoom = 1, dl = null;
const mem = {};
const floor = () => P.floors[fi], room = () => floor().rooms[ri];

function openDB() {
  return new Promise(res => {
    try {
      const q = indexedDB.open('levantamento', 1);
      q.onupgradeneeded = () => q.result.createObjectStore('kv');
      q.onsuccess = () => res(q.result); q.onerror = () => res(null);
    } catch (e) { res(null); }
  });
}
function kv(mode, fn) {
  return new Promise((res, rej) => {
    const t = db.transaction('kv', mode), q = fn(t.objectStore('kv'));
    t.oncomplete = () => res(q.result); t.onerror = t.onabort = () => rej(t.error);
  });
}
const get = k => db ? kv('readonly', s => s.get(k)) : Promise.resolve(mem[k]);
const set = (k, v) => db ? kv('readwrite', s => s.put(v, k)) : Promise.resolve(mem[k] = v);
const save = () => set('project', P).catch(() => say('Não consegui salvar. Exporte um backup agora.'));
let timer;
function say(t) { const m = $('#msg'); m.textContent = t; m.style.display = 'block'; clearTimeout(timer); timer = setTimeout(() => m.style.display = 'none', 4500); }

const field = (label, path, value, mode) => `<label>${label}<input data-p="${path}" value="${esc(value)}" ${mode === 'text' ? '' : 'inputmode="decimal" placeholder="m"'} autocomplete="off"></label>`;
const options = (list, sel) => list.map(([v, t]) => `<option value="${v}" ${String(v) === String(sel) ? 'selected' : ''}>${esc(t)}</option>`).join('');
const corners = n => Array.from({ length: n }, (_, i) => [i, 'canto ' + (i + 1) + ' (' + L[(i + n - 1) % n] + '/' + L[i] + ')']);
const camera = w => `<label class="btn cam">📷 Foto${w === -1 ? ' geral ou canto' : ' da parede ' + L[w]}<input type="file" accept="image/*" capture="environment" data-photo="${w}"></label>
  <label class="btn cam">🖼 Da galeria<input type="file" accept="image/*" multiple data-photo="${w}"></label>`;
const thumbs = w => `<div class="thumbs">${room().photos.filter(p => p.wall === w).map(p => `<button data-act="view" data-id="${p.id}"><img data-img="${p.id}" alt="foto"></button>`).join('')}</div>`;

function statusHTML() {
  const s = C.solveRoom(room(), P.thick);
  if (!s.ok) return `<h2>Falta medir</h2><ul class="miss">${s.missing.map(x => `<li>${x}</li>`).join('')}</ul>`;
  const bad = s.warn.length, miss = s.missing.length;
  return `<h2 class="${bad ? 'bad' : miss ? 'miss' : 'ok'}">${bad ? 'Conferir' : miss ? 'Pendências' : 'Tudo fecha ✓'}</h2>
  <ul class="bad">${s.warn.map(x => `<li>${esc(x)}</li>`).join('')}</ul><ul class="miss">${s.missing.map(x => `<li>${esc(x)}</li>`).join('')}</ul>`;
}

const KINDS = { door: 'Porta', window: 'Janela', gap: 'Vão' };
function openingCard(o, i) {
  const r = room();
  return `<div class="card"><div class="row"><b style="flex:1">${KINDS[o.type] || 'Abertura'} ${i + 1}</b><label>Parede<select data-open="${i}">${options(r.walls.map((_, k) => [k, L[k]]), o.wall)}</select></label><button class="del" data-act="delOpen" data-i="${i}" aria-label="Apagar abertura">✕</button></div>
  <div class="row">${Object.entries(KINDS).map(([k, t]) => `<button class="full ${o.type === k ? 'pri' : ''}" data-act="kind" data-i="${i}" data-k="${k}">${t}</button>`).join('')}</div>
  <div class="row">${field('Do canto esquerdo', `R.openings.${i}.dist`, o.dist)}${field('Largura', `R.openings.${i}.width`, o.width)}</div><div class="row">${field('Altura', `R.openings.${i}.height`, o.height)}${o.type === 'window' ? field('Peitoril', `R.openings.${i}.sill`, o.sill) : ''}</div></div>`;
}

function viewMeasure() {
  const r = room(), n = r.walls.length, others = floor().rooms.filter(x => x.id !== r.id);
  let h = `<div class="card"><div class="row">${field('Obra', 'P.name', P.name, 'text')}</div>
  <div class="row"><label>Pavimento<select data-sel="floor">${options(P.floors.map((f, i) => [i, f.name]), fi)}</select></label><button data-act="addFloor">+ Pav.</button></div>
  <div class="row"><label>Cômodo<select data-sel="room">${options(floor().rooms.map((f, i) => [i, f.name]), ri)}</select></label><button data-act="addRoom">+ Cômodo</button></div>
  <div class="row">${field('Nome do cômodo', 'R.name', r.name, 'text')}${field('Pé-direito', 'R.height', r.height)}<button class="del" data-act="delRoom" aria-label="Apagar cômodo">🗑</button></div><div class="row">${generalField()}</div></div>
  <div class="card">As paredes seguem em <b>sentido horário</b>, vistas de dentro. A é a primeira; canto 1 é onde ela começa, à sua esquerda.</div>`;
  r.walls.forEach((w, i) => {
    h += `<div class="card"><h2>Parede ${L[i]}</h2><div class="row">${field('Comprimento', `R.walls.${i}.len`, w.len)}${field('Outra espessura', `R.walls.${i}.thick`, w.thick).replace('placeholder="m"', 'placeholder="geral"')}${field('Meia parede: altura', `R.walls.${i}.height`, w.height)}</div>
    <label class="chk"><input type="checkbox" data-p="R.walls.${i}.reflex" ${w.reflex ? 'checked' : ''}>O canto onde ela começa é para fora (quina, cômodo em L)</label>
    ${camera(i)}${thumbs(i)}</div>`;
  });
  h += `<div class="row"><button class="full" data-act="addWall">+ Parede</button>${n > 3 ? '<button class="full" data-act="delWall">− Última parede</button>' : ''}</div>
  <div class="card"><h2>Diagonais</h2>${r.diags.map((d, i) => `<div class="row"><label>De<select data-diag="${i}.a">${options(corners(n), d.a)}</select></label><label>Até<select data-diag="${i}.b">${options(corners(n), d.b)}</select></label>${field('Medida', `R.diags.${i}.len`, d.len)}<button class="del" data-act="delDiag" data-i="${i}" aria-label="Apagar diagonal">✕</button></div>`).join('')}<button class="full" data-act="addDiag">+ Diagonal</button></div>
  <div class="card"><h2>Portas e janelas</h2>${r.openings.map(openingCard).join('')}
    <div class="row"><button class="full" data-act="addDoor">+ Porta</button><button class="full" data-act="addWindow">+ Janela</button></div></div>`;
  if (others.length) {
    const l = r.link, t = l && others.find(x => x.id === l.room);
    h += `<div class="card"><h2>Encostar em outro cômodo</h2><label>Cômodo vizinho<select data-link="room">${options([['', 'nenhum (fica solto ao lado)'], ...others.map(x => [x.id, x.name])], t ? l.room : '')}</select></label>
    ${t ? `<div class="row"><label>Minha parede<select data-link="myWall">${options(r.walls.map((_, k) => [k, L[k]]), l.myWall)}</select></label><label>Parede dele<select data-link="theirWall">${options(t.walls.map((_, k) => [k, L[k]]), l.theirWall)}</select></label>${field('Recuo', 'R.link.offset', l.offset)}</div><small>Recuo: distância do canto esquerdo da parede dele até onde a minha parede começa a encostar.</small>` : ''}</div>`;
  }
  return h + `<div class="card">${camera(-1)}${thumbs(-1)}</div><div class="card" id="status">${statusHTML()}</div>`;
}

const generalField = () => `<label>Espessura geral das paredes<input data-p="P.thick" value="${esc(P.thick)}" inputmode="decimal" placeholder="cm, ex.: 15" autocomplete="off"></label>`;
const drawn = () => room().walls.every(w => w.sk > 0);
function sketchSVG() {
  const s = C.fit(room());
  const xs = s.pts.map(p => p[0]), ys = s.pts.map(p => p[1]);
  const x0 = Math.min(...xs), x1 = Math.max(...xs), y0 = Math.min(...ys), y1 = Math.max(...ys);
  const size = Math.max(x1 - x0, y1 - y0), pad = size * 0.2, fs = size / 20;
  const X = x => x - x0 + pad, Y = y => y1 - y + pad, n = s.pts.length;
  let h = `<polygon points="${s.pts.map(p => X(p[0]) + ',' + Y(p[1])).join(' ')}" fill="#eceae2"/>`;
  s.pts.forEach((p, i) => {
    const q = s.pts[(i + 1) % n], dx = q[0] - p[0], dy = q[1] - p[1], l = Math.hypot(dx, dy) || 1;
    const off = fs * (1.2 + 1.6 * Math.abs(dy / l)), mx = (p[0] + q[0]) / 2 - dy / l * off, my = (p[1] + q[1]) / 2 + dx / l * off;
    const line = `x1="${X(p[0])}" y1="${Y(p[1])}" x2="${X(q[0])}" y2="${Y(q[1])}"`;
    const col = i === sel ? '#d2691e' : s.known[i] ? '#1f6f5c' : '#1d2327';
    h += `<g data-wall="${i}" style="cursor:pointer"><line ${line} stroke="transparent" stroke-width="${fs * 2.5}"/><line ${line} stroke="${col}" stroke-width="${fs * 0.3}" stroke-linecap="round"/>
      <text x="${X(mx)}" y="${Y(my) + fs * 0.35}" font-size="${fs}" text-anchor="middle" fill="${col}">${L[i]} ${s.known[i] ? s.L[i].toFixed(2) : '?'}</text></g>`;
  });
  room().openings.forEach((o, k) => {
    const p = s.pts[o.wall], q = s.pts[(o.wall + 1) % n]; if (!p) return;
    const l = s.L[o.wall], d = C.num(o.dist), w = C.num(o.width);
    const a = d !== null ? d / l : o.fa, b = d !== null && w ? (d + w) / l : o.fb;
    if (a == null || b == null) return;
    const at = t => [p[0] + (q[0] - p[0]) * Math.min(t, 1), p[1] + (q[1] - p[1]) * Math.min(t, 1)];
    const u = at(a), v = at(b), m = at((a + b) / 2), dx = (q[0] - p[0]) / l, dy = (q[1] - p[1]) / l;
    h += `<line x1="${X(u[0])}" y1="${Y(u[1])}" x2="${X(v[0])}" y2="${Y(v[1])}" stroke="#fff" stroke-width="${fs * 0.55}" pointer-events="none"/>
      <text x="${X(m[0] + dy * fs * 1.3)}" y="${Y(m[1] - dx * fs * 1.3) + fs * 0.3}" font-size="${fs * 0.8}" text-anchor="middle" fill="#2463a8" pointer-events="none">${KINDS[o.type] || 'Abertura'} ${k + 1}</text>`;
  });
  const bad = s.known.every(Boolean) && s.gap > 0.02 ? `<p class="bad">As medidas não fecham: sobra ${(s.gap * 100).toFixed(1).replace('.', ',')} cm. Confira.</p>` : '';
  return `<svg viewBox="0 0 ${x1 - x0 + 2 * pad} ${y1 - y0 + 2 * pad}" width="100%" style="max-height:55vh">${h}</svg>${bad}`;
}
const editingThis = () => editing && editing.id === room().id;
function viewEdit() {
  return `<div class="card"><h2>Redesenhe o trecho vermelho</h2><p>Puxe linhas retas de uma ponta até a outra. Falha na linha vira abertura.</p>
  <svg id="pad" aria-label="Área de desenho"><g id="base" fill="none" stroke-width="4" stroke-linecap="round"></g><g id="ink" fill="none" stroke="#1d2327" stroke-width="4" stroke-linecap="round" stroke-linejoin="round"></g></svg>
  <button class="full" data-act="eraseMore">Apagar também a parede vizinha</button>
  <button class="full" data-act="resetZoom">Voltar o zoom ao normal</button>
  <div class="row"><button class="full" data-act="undoStroke">Desfazer linha</button><button class="full" data-act="cancelEdit">Cancelar</button></div><button class="pri full" data-act="finish">Concluir</button></div>`;
}
function paintBase() {
  const g = $('#base'), el = $('#pad'); if (!g || !editingThis()) return;
  if (!editing.screen) editing.screen = C.template(room(), el.clientWidth, el.clientHeight);
  const s = editing.screen, n = s.length;
  g.innerHTML = s.map((p, i) => {
    const q = s[(i + 1) % n], off = editing.erased.includes(i);
    return `<line x1="${p[0]}" y1="${p[1]}" x2="${q[0]}" y2="${q[1]}" stroke="${off ? '#e59a8a' : '#9aa0a4'}" ${off ? 'stroke-dasharray="6 8"' : ''}/><circle cx="${p[0]}" cy="${p[1]}" r="6" fill="#1f6f5c"/><text x="${(p[0] + q[0]) / 2 - (q[1] - p[1]) / (Math.hypot(q[0] - p[0], q[1] - p[1]) || 1) * 16}" y="${(p[1] + q[1]) / 2 + (q[0] - p[0]) / (Math.hypot(q[0] - p[0], q[1] - p[1]) || 1) * 16 + 5}" stroke="none" font-size="14" text-anchor="middle" fill="#667">${L[i]}</text>`;
  }).join('');
}
async function finishEdit() {
  const r = room(), res = C.redrawPart(r, editing.screen, editing.erased, strokes, 22 / maxZoom);
  if (!res) return say('Não consegui fechar. Ligue as duas pontas do trecho e toque em Concluir.');
  before = JSON.parse(JSON.stringify(r)); floor().rooms[ri] = res.room;
  editing = null; strokes = []; sel = 0; await save(); render();
  say(res.lost ? 'Ajustado. ' + res.lost + ' parede(s) mudaram de tamanho: meça de novo.' : 'Ajustado. O resto do cômodo foi mantido.');
}

function viewSketch() {
  const r = room();
  let h = `<div class="card"><div class="row"><label>Cômodo<select data-sel="room">${options(floor().rooms.map((f, i) => [i, f.name]), ri)}</select></label><button data-act="addRoom">+ Cômodo</button></div><div class="row">${generalField()}</div></div>`;
  if (editingThis()) return h + viewEdit();
  if (!drawn()) return h + `<div class="card"><h2>Desenhe o cômodo</h2><p>Arraste o dedo do início ao fim de cada parede: sai uma linha reta, que gruda na ponta da anterior. Com dois dedos você aproxima, afasta e move. Para porta ou janela, deixe um espaço e continue na mesma linha. Feche o contorno e toque em Concluir.</p><svg id="pad" aria-label="Área de desenho"><g id="ink" fill="none" stroke="#1d2327" stroke-width="4" stroke-linecap="round" stroke-linejoin="round"></g></svg>
  <div class="row"><button class="full" data-act="undoStroke">Desfazer linha</button><button class="full del" data-act="clearInk">Limpar</button></div><button class="full" data-act="resetZoom">Voltar o zoom ao normal</button><button class="pri full" data-act="finish">Concluir</button></div>`;
  sel = Math.min(sel, r.walls.length - 1);
  return h + `<div class="card"><h2>Toque numa parede e digite a medida</h2><div id="sk">${sketchSVG()}</div></div>
  <div class="card"><div class="row">${r.walls.map((w, i) => field('Parede ' + L[i], `R.walls.${i}.len`, w.len)).slice(sel, sel + 1).join('')}${field('Espessura só da ' + L[sel], `R.walls.${sel}.thick`, r.walls[sel].thick).replace('placeholder="m"', 'placeholder="geral"')}<button data-act="nextWall">Próxima ›</button></div>
  <div class="row">${field('Pé-direito', 'R.height', r.height)}</div>
  ${r.openings.length ? '<h2>Aberturas: escolha o que é cada uma</h2>' + r.openings.map(openingCard).join('') : ''}
  <button class="pri full" data-act="to3d">Ver em 3D</button>${floor().rooms.length > 1 ? '<button class="full" data-act="toJoin">Juntar com os outros cômodos</button>' : ''}<button class="full" data-act="toMeasure">Portas, janelas, diagonais e fotos</button><button class="full" data-act="editWall">Redesenhar só a parede ${L[sel]}</button>${before && before.id === r.id ? '<button class="full" data-act="undoEdit">Desfazer o último ajuste</button>' : ''}<button class="full del" data-act="redraw">Apagar o cômodo todo e desenhar de novo</button></div>`;
}
const paintInk = () => {
  const g = $('#ink'); if (!g) return;
  g.innerHTML = strokes.map(s => `<polyline points="${s.map(p => p.join(',')).join(' ')}"/>` + s.map(p => `<circle cx="${p[0]}" cy="${p[1]}" r="${5 / view.k}" fill="#1f6f5c" stroke="none"/>`).join('')).join('');
};
// ímã: pontas de linhas já feitas (e cantos do cômodo, no ajuste de parede)
const targets = skip => strokes.filter(s => s !== skip).flat().concat(editingThis() && editing.screen ? editing.screen : []);
const nearest = (p, list, max) => list.map(q => [Math.hypot(q[0] - p[0], q[1] - p[1]), q]).filter(x => x[0] <= max).sort((x, y) => x[0] - y[0])[0];
const align = (v, list, max) => list.reduce((best, t) => Math.abs(t - v) <= max && (best === null || Math.abs(t - v) < Math.abs(best - v)) ? t : best, null) ?? v;
function startPoint(p, skip) {
  const t = targets(skip), hit = nearest(p, t, 18 / view.k);
  return hit ? hit[1].slice() : [align(p[0], t.map(q => q[0]), 14 / view.k), align(p[1], t.map(q => q[1]), 14 / view.k)];
}
// a linha trava em horizontal ou vertical; só fica a 45 graus se for claramente inclinada
function endPoint(a, p, skip) {
  const t = targets(skip), deg = Math.atan2(p[1] - a[1], p[0] - a[0]) * 180 / Math.PI;
  const axis = Math.round(deg / 90) * 90, ang = (Math.abs(deg - axis) <= 30 ? axis : Math.round(deg / 45) * 45) * Math.PI / 180;
  const u = [Math.cos(ang), Math.sin(ang)], l = Math.max(0, (p[0] - a[0]) * u[0] + (p[1] - a[1]) * u[1]);
  let q = [a[0] + u[0] * l, a[1] + u[1] * l];
  if (Math.abs(u[1]) < 0.01) q = [align(q[0], t.map(x => x[0]), 14 / view.k), a[1]];
  else if (Math.abs(u[0]) < 0.01) q = [a[0], align(q[1], t.map(x => x[1]), 14 / view.k)];
  const hit = nearest(q, t, 18 / view.k);
  return hit ? hit[1].slice() : q;
}
const resetView = () => { view = { x: 0, y: 0, k: 1 }; };
function applyView() {
  const el = $('#pad'); if (!el || !el.clientWidth) return;
  el.setAttribute('viewBox', `${view.x} ${view.y} ${el.clientWidth / view.k} ${el.clientHeight / view.k}`);
}
// um dedo puxa uma linha reta; dois dedos aproximam, afastam e arrastam, sem riscar
function bindPad() {
  const el = $('#pad'); if (!el) return;
  const key = room().id + (editingThis() ? ':ajuste' : '');
  if (strokesFor !== key) { strokes = []; strokesFor = key; maxZoom = 1; resetView(); }
  const fingers = new Map();
  let cur = null, pinch = null, pinching = false;
  const local = e => { const b = el.getBoundingClientRect(); return [e.clientX - b.left, e.clientY - b.top]; };
  const world = p => [Math.round((view.x + p[0] / view.k) * 10) / 10, Math.round((view.y + p[1] / view.k) * 10) / 10];
  const two = () => { const [a, b] = [...fingers.values()]; return { d: Math.hypot(a[0] - b[0], a[1] - b[1]) || 1, m: [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2] }; };
  const drop = () => { if (cur) strokes.splice(strokes.indexOf(cur), 1); cur = null; };
  el.onpointerdown = e => {
    el.setPointerCapture(e.pointerId); fingers.set(e.pointerId, local(e));
    if (fingers.size === 1 && !pinching) { const p = startPoint(world(local(e))); cur = [p, p.slice()]; strokes.push(cur); }
    else if (fingers.size === 2) { drop(); pinching = true; const t = two(); pinch = { d: t.d, k: view.k, anchor: world(t.m) }; }
    paintInk();
  };
  el.onpointermove = e => {
    if (!fingers.has(e.pointerId)) return;
    fingers.set(e.pointerId, local(e));
    if (pinching) {
      if (fingers.size < 2) return;
      const t = two(), k = Math.min(4, Math.max(0.5, pinch.k * t.d / pinch.d));
      view = { k, x: pinch.anchor[0] - t.m[0] / k, y: pinch.anchor[1] - t.m[1] / k }; return applyView();
    }
    if (cur) { cur[1] = endPoint(cur[0], world(local(e)), cur); paintInk(); }
  };
  const lift = (e, cancel) => {
    if (!fingers.delete(e.pointerId)) return;
    if (cur) {
      // toque ou risco curto não vira linha
      if (cancel || Math.hypot(cur[1][0] - cur[0][0], cur[1][1] - cur[0][1]) * view.k < 24) drop();
      else maxZoom = Math.max(maxZoom, view.k);
      cur = null;
    }
    if (!fingers.size) pinching = false;
    paintInk();
  };
  el.onpointerup = e => lift(e, false);
  el.onpointercancel = e => lift(e, true);
  el.addEventListener('gesturestart', e => e.preventDefault());
  paintBase(); paintInk(); applyView();
}
async function finishDrawing() {
  if (editingThis()) return finishEdit();
  const flip = p => [p[0], -p[1]], line = C.join(strokes, 22 / maxZoom);
  const walls = C.straighten(line.map(flip));
  if (!walls) return say(strokes.length ? 'O contorno ainda não fecha. Complete o que falta e toque em Concluir.' : 'Desenhe o cômodo primeiro.');
  const r = room(), n = walls.length;
  r.walls = walls.map(w => ({ ...wall(), sk: w.sk, turn: w.turn, reflex: w.turn > 0 }));
  r.diags = n < 4 ? [] : Array.from({ length: n - 3 }, (_, i) => ({ a: 0, b: i + 2, len: '' })).concat({ a: 1, b: n - 1, len: '' });
  r.openings = r.openings.filter(o => o.wall < n && o.fa == null)
    .concat(C.locateGaps(walls, line.gaps.map(g => g.map(flip))).map(o => ({ type: '', ...o, dist: '', width: '', height: '', sill: '' })));
  r.photos.forEach(p => { if (p.wall >= n) p.wall = -1; });
  strokes = []; sel = 0; await save(); render();
}

let joinSel = '';
const placedRooms = () => C.placeFloor(C.preview(P).project.floors[fi], P.thick);
function viewJoin() {
  if (floor().rooms.length < 2) return '';
  return `<div class="card"><h2>Juntar cômodos</h2><label>Pavimento<select data-sel="floor">${options(P.floors.map((f, i) => [i, f.name]), fi)}</select></label>
  <p>Arraste um cômodo com o dedo até perto do outro: as paredes grudam.</p><div id="join"></div><button class="full" data-act="rotate">Girar o cômodo marcado</button></div>`;
}
// fixa a posição atual de todos, para que só o arrastado se mexa
function pin() {
  for (const r of placedRooms()) {
    const real = floor().rooms.find(x => x.id === r.room.id);
    if (real.pos) continue;
    real.rot = Math.round(Math.atan2(r.pts[1][1] - r.pts[0][1], r.pts[1][0] - r.pts[0][0]) * 180 / Math.PI);
    real.pos = r.pts[0].slice(); real.link = null;
  }
}
function drawJoin() {
  const el = $('#join'); if (!el) return;
  const rooms = placedRooms();
  if (!rooms.length) { el.textContent = 'Desenhe ou meça os cômodos primeiro.'; return; }
  const all = rooms.flatMap(r => r.outer), xs = all.map(p => p[0]), ys = all.map(p => p[1]), pad = 1.5;
  const x0 = Math.min(...xs) - pad, y1 = Math.max(...ys) + pad, W = Math.max(...xs) + pad - x0, H = y1 - Math.min(...ys) + pad;
  const path = ring => 'M' + ring.map(p => (p[0] - x0).toFixed(3) + ' ' + (y1 - p[1]).toFixed(3)).join('L') + 'Z';
  el.innerHTML = `<svg viewBox="0 0 ${W} ${H}" width="100%" style="height:50vh;touch-action:none">${rooms.map(r => {
    const n = r.pts.length, cx = r.pts.reduce((s, p) => s + p[0], 0) / n, cy = r.pts.reduce((s, p) => s + p[1], 0) / n, on = r.room.id === joinSel;
    return `<g data-room="${esc(r.room.id)}" style="cursor:move"><path d="${path(r.outer)}" fill="${on ? '#d2691e' : '#4a5258'}"/><path d="${path(r.pts)}" fill="${on ? '#fbe9d8' : '#eceae2'}"/>
    <text x="${cx - x0}" y="${y1 - cy}" font-size="${Math.max(W, H) / 28}" text-anchor="middle">${esc(r.room.name)}</text></g>`;
  }).join('')}</svg>`;
  const svg = el.firstElementChild;
  let drag = null;
  const at = e => new DOMPoint(e.clientX, e.clientY).matrixTransform(svg.getScreenCTM().inverse());
  svg.onpointerdown = e => {
    const g = e.target.closest('[data-room]'); if (!g || drag) return;
    svg.setPointerCapture(e.pointerId); joinSel = g.dataset.room; svg.appendChild(g);
    drag = { g, from: at(e), dx: 0, dy: 0 };
  };
  svg.onpointermove = e => { if (!drag) return; const p = at(e); drag.dx = p.x - drag.from.x; drag.dy = p.y - drag.from.y; drag.g.setAttribute('transform', `translate(${drag.dx} ${drag.dy})`); };
  svg.onpointercancel = () => { drag = null; drawJoin(); };
  svg.onpointerup = async () => {
    if (!drag) return; const { dx, dy } = drag; drag = null;
    if (Math.hypot(dx, dy) < 0.05) return render();
    pin();
    const real = floor().rooms.find(x => x.id === joinSel);
    real.pos = [real.pos[0] + dx, real.pos[1] - dy];
    const now = placedRooms(), me = now.find(r => r.room.id === joinSel);
    const m = C.snap(me, now.filter(r => r !== me), 0.35);
    real.pos = [real.pos[0] + m[0], real.pos[1] + m[1]];
    await save(); render();
  };
}
async function rotateRoom() {
  pin();
  const me = placedRooms().find(r => r.room.id === joinSel);
  if (!me) return say('Toque num cômodo para marcar e depois gire.');
  const real = floor().rooms.find(x => x.id === joinSel), n = me.pts.length;
  const cx = me.pts.reduce((s, p) => s + p[0], 0) / n, cy = me.pts.reduce((s, p) => s + p[1], 0) / n;
  real.pos = [cx - (real.pos[1] - cy), cy + (real.pos[0] - cx)]; real.rot = ((real.rot || 0) + 90) % 360;
  await save(); render();
}

function viewPlan() {
  return viewJoin() + `<div class="card"><h2>Planta</h2>${C.preview(P).provisional ? '<p class="miss">Provisória: há medidas tiradas só do desenho.</p>' : ''}<div id="plan"></div></div><div class="card" id="status">${statusHTML()}</div>`;
}
function view3D() { return `<div class="card"><h2>3D</h2>${C.preview(P).provisional ? '<p class="miss">Provisório: o que falta medir vem do desenho (pé-direito de 2,70 se não informado).</p>' : ''}<canvas id="c3d"></canvas><small>Arraste para girar. Use os botões para aproximar.</small><div class="row"><button class="full" data-act="zoomOut">−</button><button class="full" data-act="zoomIn">+</button></div></div>`; }
function viewExport() {
  return `<div class="card"><h2>Exportar</h2><button class="pri full" data-act="dxf">Exportar DXF</button><button class="full" data-act="photos">Exportar DXF + fotos (.zip)</button></div>
  <div class="card"><h2>Backup</h2><p>Os dados ficam só neste aparelho. Exporte um backup ao fim de cada visita.</p><button class="full" data-act="backup">Salvar backup (com fotos)</button>
  <label class="btn cam">Restaurar backup ou importar cômodo<input type="file" accept=".json,.zip,application/json" id="restore"></label></div>
  <div class="card"><button class="full del" data-act="reset">Começar obra nova</button></div>`;
}

function drawPlan() {
  const el = $('#plan'); if (!el) return;
  const d = C.drawing(C.preview(P).project);
  const pts = d.walls.flat().concat(d.floors.flat());
  if (!pts.length) { el.textContent = 'Preencha os comprimentos das paredes para ver a planta.'; return; }
  const xs = pts.map(p => p[0]), ys = pts.map(p => p[1]);
  const x0 = Math.min(...xs) - 0.5, x1 = Math.max(...xs) + 0.5, y0 = Math.min(...ys) - 0.5, y1 = Math.max(...ys) + 0.9;
  const X = x => (x - x0).toFixed(3), Y = y => (y1 - y).toFixed(3);
  const ln = (s, c, w) => s.map(([a, b]) => `<line x1="${X(a[0])}" y1="${Y(a[1])}" x2="${X(b[0])}" y2="${Y(b[1])}" stroke="${c}" stroke-width="${w}"/>`).join('');
  let s = d.floors.map(f => `<polygon points="${f.map(p => X(p[0]) + ',' + Y(p[1])).join(' ')}" fill="#eceae2"/>`).join('');
  s += ln(d.walls, '#1d2327', 0.03) + ln(d.windows, '#2463a8', 0.02);
  for (const o of d.doors) {
    const tip = [o.hinge[0] + o.n[0] * o.w, o.hinge[1] + o.n[1] * o.w];
    const sweep = (o.end[0] - o.hinge[0]) * o.n[1] - (o.end[1] - o.hinge[1]) * o.n[0] > 0 ? 1 : 0;
    s += ln([[o.hinge, tip]], '#1f6f5c', 0.025) + `<path d="M${X(tip[0])} ${Y(tip[1])}A${o.w} ${o.w} 0 0 ${sweep} ${X(o.end[0])} ${Y(o.end[1])}" fill="none" stroke="#1f6f5c" stroke-width="0.012"/>`;
  }
  s += d.texts.map(t => `<text transform="translate(${X(t.p[0])} ${Y(t.p[1])}) rotate(${-(t.rot || 0)})" font-size="${t.h * 1.3}" ${t.center ? 'text-anchor="middle"' : ''} fill="#444">${esc(t.s)}</text>`).join('');
  el.innerHTML = `<svg viewBox="0 0 ${(x1 - x0).toFixed(3)} ${(y1 - y0).toFixed(3)}" width="100%" style="max-height:60vh">${s}</svg>`;
}

const cam = { a: -0.6, e: 0.9, z: 1 };
function draw3D() {
  const c = $('#c3d'); if (!c) return;
  const r = window.devicePixelRatio || 1, W = c.clientWidth, H = c.clientHeight;
  c.width = W * r; c.height = H * r;
  const g = c.getContext('2d'); g.scale(r, r);
  const F = C.faces3D(C.preview(P).project);
  if (!F.length) { g.fillText('Sem paredes medidas ainda.', 16, 24); return; }
  const all = F.flatMap(f => f.v), mid = [0, 1, 2].map(i => (Math.max(...all.map(v => v[i])) + Math.min(...all.map(v => v[i]))) / 2);
  const rad = Math.max(...all.map(v => Math.hypot(v[0] - mid[0], v[1] - mid[1], v[2] - mid[2])));
  const k = Math.min(W, H) / 2 / rad * cam.z, ca = Math.cos(cam.a), sa = Math.sin(cam.a), ce = Math.cos(cam.e), se = Math.sin(cam.e);
  const pr = v => {
    const x = v[0] - mid[0], y = v[1] - mid[1], z = v[2] - mid[2];
    const xx = x * ca - y * sa, yy = x * sa + y * ca;
    return [W / 2 + xx * k, H / 2 - (yy * se + z * ce) * k, yy * ce - z * se];
  };
  F.map(f => { const q = f.v.map(pr); return { f, q, d: f.kind === 'floor' ? 1e9 : q.reduce((s, p) => s + p[2], 0) / q.length }; })
    .sort((a, b) => b.d - a.d).forEach(({ f, q }) => {
      g.beginPath(); q.forEach((p, i) => i ? g.lineTo(p[0], p[1]) : g.moveTo(p[0], p[1])); g.closePath();
      g.fillStyle = f.kind === 'floor' ? '#d8d2c0' : f.kind === 'top' ? '#4a5258' : '#f1efe9'; g.fill();
      g.strokeStyle = '#7b8288'; g.lineWidth = 0.6; g.stroke();
    });
}
function bind3D() {
  const c = $('#c3d'); let last = null;
  c.onpointerdown = e => { last = [e.clientX, e.clientY]; c.setPointerCapture(e.pointerId); };
  c.onpointermove = e => { if (!last) return; cam.a += (e.clientX - last[0]) * 0.01; cam.e = Math.max(0.15, Math.min(1.55, cam.e + (e.clientY - last[1]) * 0.008)); last = [e.clientX, e.clientY]; draw3D(); };
  c.onpointerup = c.onpointercancel = () => last = null;
}

async function loadThumbs() {
  for (const img of document.querySelectorAll('[data-img]')) get('photo:' + img.dataset.img).then(b => { if (b) img.src = b; });
}
function render() {
  fi = Math.min(fi, P.floors.length - 1); ri = Math.min(ri, floor().rooms.length - 1);
  $('#view').innerHTML = { desenho: viewSketch, medir: viewMeasure, planta: viewPlan, d3: view3D, exportar: viewExport }[tab]();
  document.querySelectorAll('nav button').forEach(b => b.classList.toggle('on', b.dataset.tab === tab));
  if (tab === 'medir') loadThumbs();
  if (tab === 'desenho') bindPad();
  if (tab === 'planta') { drawJoin(); drawPlan(); }
  if (tab === 'd3') { bind3D(); draw3D(); }
}

function shrink(file) {
  return new Promise((res, rej) => {
    const url = URL.createObjectURL(file), img = new Image();
    img.onload = () => {
      const k = Math.min(1, 1600 / Math.max(img.width, img.height)), c = document.createElement('canvas');
      c.width = img.width * k; c.height = img.height * k;
      c.getContext('2d').drawImage(img, 0, 0, c.width, c.height); URL.revokeObjectURL(url);
      res(c.toDataURL('image/jpeg', 0.8));
    };
    img.onerror = () => { URL.revokeObjectURL(url); rej(new Error('imagem')); };
    img.src = url;
  });
}
const bytes = dataURL => Uint8Array.from(atob(dataURL.split(',')[1]), c => c.charCodeAt(0));
const safe = s => String(s).normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^\w-]+/g, '_') || 'obra';

// No Claude, o .dxf vai dentro de um .zip; no app instalado, sai pelo menu do iPhone.
async function deliver(name, data, inner) {
  try {
    if (dl) {
      if (inner) { name = name.replace(/\.\w+$/, '.zip'); data = C.zip([{ name: inner, data }]); }
      await dl.save({ filename: name, data });
    } else {
      const file = new File([data], name, { type: 'application/octet-stream' });
      if (navigator.canShare && navigator.canShare({ files: [file] })) await navigator.share({ files: [file] });
      else { const a = document.createElement('a'); a.href = URL.createObjectURL(file); a.download = name; document.body.appendChild(a); a.click(); a.remove(); }
    }
  } catch (e) { if (e.name !== 'AbortError' && e.code !== 'declined') say('Não consegui salvar o arquivo (' + (e.code || e.name) + ').'); }
}
const allPhotos = () => P.floors.flatMap(f => f.rooms.flatMap(r => r.photos.map(p => ({ f, r, p }))));

async function exportAct(act) {
  const name = safe(P.name);
  if (act === 'backup') {
    const photos = {};
    for (const { p } of allPhotos()) photos[p.id] = await get('photo:' + p.id);
    return deliver(name + '_backup.json', JSON.stringify({ app: 'levantamento', project: P, photos }));
  }
  if (!C.placeProject(P).length) return say('Ainda não há cômodo com todas as paredes medidas.');
  const pend = P.floors.flatMap(f => f.rooms).filter(r => { const s = C.solveRoom(r, P.thick); return !s.ok || s.missing.length || s.warn.length; });
  if (pend.length) say('Atenção: há pendências em ' + pend.map(r => r.name).join(', '));
  if (act === 'dxf') return deliver(name + '.dxf', C.toDXF(P), name + '.dxf');
  const files = [{ name: name + '.dxf', data: C.toDXF(P) }];
  let k = 0;
  for (const { f, r, p } of allPhotos()) {
    const b = await get('photo:' + p.id);
    if (b) files.push({ name: `fotos/${safe(f.name)}_${safe(r.name)}_${p.wall < 0 ? 'geral' : 'parede_' + L[p.wall]}_${++k}.jpg`, data: bytes(b) });
  }
  return deliver(name + '.zip', C.zip(files));
}

async function restore(file) {
  try {
    const j = JSON.parse(await file.text());
    if (j.app !== 'levantamento' || !j.project.floors.length) throw new Error();
    if (j.add) {
      const rooms = j.project.floors.flatMap(f => f.rooms).map(x => {
        if (x.walls.length < 3 || !x.walls.every(w => Number(w.sk) > 0 && Number.isFinite(Number(w.turn)))) throw new Error();
        const n = x.walls.length;
        return { ...newRoom(1), name: String(x.name || 'Cômodo importado'),
          walls: x.walls.map(w => ({ ...wall(), sk: Number(w.sk), turn: Number(w.turn), reflex: Number(w.turn) > 0 })),
          diags: n < 4 ? [] : Array.from({ length: n - 3 }, (_, i) => ({ a: 0, b: i + 2, len: '' })).concat({ a: 1, b: n - 1, len: '' }),
          openings: (x.openings || []).filter(o => o.wall >= 0 && o.wall < n && o.fa >= 0 && o.fb > o.fa && o.fb <= 1)
            .map(o => ({ type: ['door', 'window', 'gap'].includes(o.type) ? o.type : '', wall: Number(o.wall), fa: Number(o.fa), fb: Number(o.fb), dist: '', width: '', height: '', sill: '' })) };
      });
      floor().rooms.push(...rooms); ri = floor().rooms.length - 1; sel = 0; await save(); tab = 'desenho'; render();
      return say('Cômodo importado. Agora digite as medidas.');
    }
    // o backup é um arquivo externo: aceita só ids e fotos no formato esperado
    for (const f of j.project.floors) for (const r of f.rooms) {
      r.photos = (r.photos || []).filter(p => /^\w+$/.test(p.id));
      r.openings.forEach(o => o.wall = Number(o.wall) || 0);
    }
    for (const [id, data] of Object.entries(j.photos || {})) if (/^\w+$/.test(id) && /^data:image\/jpeg;base64,/.test(data)) await set('photo:' + id, data);
    P = j.project; fi = ri = 0; await save(); tab = 'medir'; render(); say('Backup restaurado.');
  } catch (e) { say('Esse arquivo não é um backup válido.'); }
}

let armed = '';
function confirmTap(key) { if (armed === key) { armed = ''; return true; } armed = key; say('Toque de novo para confirmar.'); setTimeout(() => armed = '', 4000); return false; }

document.addEventListener('click', async e => {
  const b = e.target.closest('button'); if (!b) return;
  if (b.dataset.tab) { tab = b.dataset.tab; render(); window.scrollTo(0, 0); return; }
  const a = b.dataset.act, i = Number(b.dataset.i); if (!a) return;
  if (a === 'rotate') return rotateRoom();
  if (a === 'toJoin') { tab = 'planta'; render(); return window.scrollTo(0, 0); }
  if (a === 'editWall') { editing = { id: room().id, erased: [sel] }; strokes = []; strokesFor = room().id; return render(); }
  if (a === 'eraseMore') {
    const n = room().walls.length, next = (editing.erased[editing.erased.length - 1] + 1) % n;
    if (editing.erased.length >= n - 2) return say('Para mudar quase tudo, use “Apagar o cômodo todo”.');
    editing.erased.push(next); return paintBase();
  }
  if (a === 'cancelEdit') { editing = null; strokes = []; return render(); }
  if (a === 'undoEdit') { floor().rooms[ri] = before; before = null; sel = 0; await save(); return render(); }
  if (a === 'resetZoom') { resetView(); return applyView(); }
  if (a === 'finish') return finishDrawing();
  if (a === 'undoStroke') { strokes.pop(); return paintInk(); }
  if (a === 'clearInk') { strokes = []; return paintInk(); }
  if (a === 'nextWall') { sel = (sel + 1) % room().walls.length; return render(); }
  if (a === 'to3d' || a === 'toMeasure') { tab = a === 'to3d' ? 'd3' : 'medir'; render(); return window.scrollTo(0, 0); }
  if (['dxf', 'photos', 'backup'].includes(a)) return exportAct(a);
  if (a === 'zoomIn' || a === 'zoomOut') { cam.z *= a === 'zoomIn' ? 1.25 : 0.8; return draw3D(); }
  if (a === 'close') return $('dialog').close();
  if (a === 'view') { const d = $('dialog'); d.dataset.id = b.dataset.id; $('dialog img').src = await get('photo:' + b.dataset.id); return d.showModal(); }
  if (a === 'delPhoto') { if (!confirmTap('photo')) return; const id = $('dialog').dataset.id; allPhotos().forEach(({ r }) => r.photos = r.photos.filter(p => p.id !== id)); $('dialog').close(); }
  const r = room();
  if (a === 'addFloor') { P.floors.push({ name: 'Pavimento ' + (P.floors.length + 1), rooms: [newRoom(1)] }); fi = P.floors.length - 1; ri = 0; }
  if (a === 'addRoom') { floor().rooms.push(newRoom(floor().rooms.length + 1)); ri = floor().rooms.length - 1; }
  if (a === 'delRoom') { if (!confirmTap('room')) return; if (floor().rooms.length > 1) floor().rooms.splice(ri, 1); else if (P.floors.length > 1) P.floors.splice(fi, 1); else floor().rooms[0] = newRoom(1); ri = 0; }
  if (a === 'addWall') { if (r.walls.length < 26) r.walls.push(wall()); }
  if (a === 'delWall') {
    if (!confirmTap('wall')) return; r.walls.pop(); const n = r.walls.length;
    r.openings = r.openings.filter(o => o.wall < n); r.diags = r.diags.filter(d => d.a < n && d.b < n); r.photos.forEach(p => { if (p.wall >= n) p.wall = -1; });
  }
  if (a === 'addDiag') r.diags.push({ a: 0, b: 2, len: '' });
  if (a === 'delDiag') r.diags.splice(i, 1);
  if (a === 'addDoor' || a === 'addWindow') r.openings.push({ type: a === 'addDoor' ? 'door' : 'window', wall: 0, dist: '', width: '', height: '', sill: '' });
  if (a === 'kind') r.openings[i].type = b.dataset.k;
  if (a === 'delOpen') { if (!confirmTap('open' + i)) return; r.openings.splice(i, 1); }
  if (a === 'redraw') { if (!confirmTap('redraw')) return; r.walls = [wall(), wall(), wall(), wall()]; r.openings = []; r.diags = newRoom(1).diags; r.photos.forEach(p => p.wall = -1); }
  if (a === 'reset') { if (!confirmTap('reset')) return; P = fresh(); fi = ri = 0; tab = 'desenho'; }
  await save(); render();
});

document.addEventListener('click', e => {
  const g = e.target.closest('[data-wall]'); if (!g) return;
  sel = Number(g.dataset.wall); render();
  const f = $(`[data-p="R.walls.${sel}.len"]`); f.focus(); f.scrollIntoView({ block: 'center' });
});

document.addEventListener('input', e => {
  const path = e.target.dataset.p; if (!path) return;
  const k = path.split('.'); let o = k[0] === 'P' ? P : room();
  for (let i = 1; i < k.length - 1; i++) o = o[k[i]];
  if (k[k.length - 1] === 'reflex') delete o.turn;
  o[k[k.length - 1]] = e.target.type === 'checkbox' ? e.target.checked : e.target.value;
  save(); const s = $('#status'); if (s) s.innerHTML = statusHTML();
  const k2 = $('#sk'); if (k2) k2.innerHTML = sketchSVG();
});

document.addEventListener('change', async e => {
  const t = e.target, d = t.dataset, r = room();
  if (t.id === 'restore') { if (t.files[0]) await restore(t.files[0]); return; }
  if (d.photo !== undefined) {
    for (const file of t.files) {
      try { const id = uid(); await set('photo:' + id, await shrink(file)); r.photos.push({ id, wall: Number(d.photo) }); }
      catch (err) { say('Não consegui guardar essa foto.'); }
    }
  } else if (d.sel === 'floor') { fi = Number(t.value); ri = 0; }
  else if (d.sel === 'room') ri = Number(t.value);
  else if (d.diag) { const [i, k] = d.diag.split('.'); r.diags[i][k] = Number(t.value); }
  else if (d.open !== undefined) { const o = r.openings[d.open]; o.wall = Number(t.value); delete o.fa; delete o.fb; }
  else if (d.link === 'room') r.link = t.value ? { room: t.value, myWall: 0, theirWall: 0, offset: '' } : null;
  else if (d.link) r.link[d.link] = Number(t.value);
  else if (d.p === 'R.name' || /name/.test(d.p || '')) { /* atualiza a lista */ }
  else return;
  const y = window.scrollY; await save(); render(); window.scrollTo(0, y);
});

(async function () {
  db = await openDB();
  const p = await get('project').catch(() => null); if (p) P = p;
  render();
  if (!db) say('Este navegador não está guardando dados. Faça backup antes de fechar.');
  if (window.claude && window.claude.use) dl = await window.claude.use('downloads');
  else if ('serviceWorker' in navigator && location.protocol.startsWith('http')) {
    if (navigator.storage && navigator.storage.persist) navigator.storage.persist();
    navigator.serviceWorker.register('sw.js').catch(() => say('Modo offline não ativou.'));
  }
})();
})();
