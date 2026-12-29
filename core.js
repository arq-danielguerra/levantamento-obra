// Geometria, DXF e ZIP. Sem dependências; roda no navegador e no Node (testes).
(function (g) {
'use strict';
const LET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ';
const num = v => {
  const s = String(v == null ? '' : v).trim().replace(',', '.');
  if (!/^\d*\.?\d+\.?$/.test(s)) return null;
  const n = parseFloat(s); return n >= 0 ? n : null;
};
// Espessura em metros; a partir de 1 só pode ter sido digitada em centímetros.
const thickness = v => { const n = num(v); return n >= 1 ? n / 100 : n; };
const add = (a, b) => [a[0] + b[0], a[1] + b[1]];
const sub = (a, b) => [a[0] - b[0], a[1] - b[1]];
const mul = (a, k) => [a[0] * k, a[1] * k];
const len = a => Math.hypot(a[0], a[1]);
const unit = a => { const l = len(a) || 1; return [a[0] / l, a[1] / l]; };
const left = u => [-u[1], u[0]];
const dotp = (a, b) => a[0] * b[0] + a[1] * b[1];
const cross = (a, b) => a[0] * b[1] - a[1] * b[0];

function linsolve(A, b) {
  const n = b.length;
  for (let i = 0; i < n; i++) {
    let p = i; for (let r = i + 1; r < n; r++) if (Math.abs(A[r][i]) > Math.abs(A[p][i])) p = r;
    [A[i], A[p]] = [A[p], A[i]]; [b[i], b[p]] = [b[p], b[i]];
    if (Math.abs(A[i][i]) < 1e-14) continue;
    for (let r = i + 1; r < n; r++) {
      const f = A[r][i] / A[i][i];
      for (let c = i; c < n; c++) A[r][c] -= f * A[i][c];
      b[r] -= f * b[i];
    }
  }
  const x = new Array(n).fill(0);
  for (let i = n - 1; i >= 0; i--) {
    let s = b[i]; for (let c = i + 1; c < n; c++) s -= A[i][c] * x[c];
    x[i] = Math.abs(A[i][i]) < 1e-14 ? 0 : s / A[i][i];
  }
  return x;
}

const turnOf = w => w.turn != null ? Number(w.turn) : w.reflex ? 90 : -90;

// Vários traços, em qualquer ordem e sentido, viram um contorno só.
function join(strokes, minGap = 22) {
  const rest = strokes.filter(s => s.length > 1).map(s => s.flatMap((p, i) => i ? densify(s[i - 1], p).slice(1) : [p]));
  if (!rest.length) return [];
  let chain = rest.shift(), cuts = [];
  while (rest.length) {
    let best = null;
    rest.forEach((s, i) => {
      const a = s[0], b = s[s.length - 1], head = chain[0], tail = chain[chain.length - 1];
      for (const [d, atHead, flip] of [[len(sub(a, tail)), false, false], [len(sub(b, tail)), false, true], [len(sub(b, head)), true, false], [len(sub(a, head)), true, true]])
        if (!best || d < best.d) best = { d, i, atHead, flip };
    });
    const s = rest.splice(best.i, 1)[0]; if (best.flip) s.reverse();
    chain = best.atHead ? s.concat(chain) : chain.concat(s);
    cuts = best.atHead ? [s.length].concat(cuts.map(c => c + s.length)) : cuts.concat(chain.length - s.length);
  }
  // falha na mesma linha dos dois lados = abertura; canto que não encostou não conta
  const near = (i, step, stop) => { let j = i; while (j + step >= 0 && j + step < chain.length && !stop(j + step) && len(sub(chain[j], chain[i])) < 30) j += step; return chain[j]; };
  const straight = (a0, a, b, b1) => {
    const g = sub(b, a); if (len(g) < minGap) return false;
    const u = unit(g), ok = v => len(v) < 1 || (v[0] * u[0] + v[1] * u[1]) / len(v) > 0.85;
    return ok(sub(a, a0)) && ok(sub(b1, b));
  };
  const gaps = [];
  for (const c of cuts) {
    const a = chain[c - 1], b = chain[c];
    if (straight(near(c - 1, -1, j => cuts.includes(j + 1)), a, b, near(c, 1, j => cuts.includes(j)))) gaps.push([a, b]);
  }
  const z = chain.length - 1, closing = straight(near(z, -1, j => cuts.includes(j + 1)), chain[z], chain[0], near(0, 1, j => cuts.includes(j)));
  if (closing) { gaps.push([chain[z], chain[0]]); chain = chain.concat([chain[0]]); }
  // preenche os saltos para o ajuste enxergar linhas contínuas
  const out = [chain[0]];
  for (let i = 1; i < chain.length; i++) {
    const p = chain[i - 1], q = chain[i], n = Math.ceil(len(sub(q, p)) / 4);
    for (let k = 1; k <= n; k++) out.push(add(p, mul(sub(q, p), k / n)));
  }
  out.gaps = gaps;
  return out;
}

// Traço à mão (coordenadas com y para cima) -> paredes retas, em sentido horário.
function straighten(raw) {
  const pts = raw.filter((p, i) => !i || len(sub(p, raw[i - 1])) > 0);
  if (pts.length < 8) return null;
  const xs = pts.map(p => p[0]), ys = pts.map(p => p[1]);
  const size = Math.hypot(Math.max(...xs) - Math.min(...xs), Math.max(...ys) - Math.min(...ys));
  if (len(sub(pts[0], pts[pts.length - 1])) > size * 0.2) return null;
  const rdp = (a, b, keep) => {
    let max = 0, k = -1; const u = unit(sub(pts[b], pts[a]));
    for (let i = a + 1; i < b; i++) { const d = Math.abs(cross(u, sub(pts[i], pts[a]))); if (d > max) { max = d; k = i; } }
    if (max > size * 0.035) { rdp(a, k, keep); keep.push(k); rdp(k, b, keep); }
  };
  let far = 0; pts.forEach((p, i) => { if (len(sub(p, pts[0])) > len(sub(pts[far], pts[0]))) far = i; });
  const keep = [0]; rdp(0, far, keep); keep.push(far); rdp(far, pts.length - 1, keep); keep.push(pts.length - 1);
  // direção de cada trecho, presa a 0/90 graus (45 só quando claramente inclinado)
  const snap = v => { const a = Math.atan2(v[1], v[0]) * 180 / Math.PI, q = Math.round(a / 90) * 90; return ((Math.abs(a - q) <= 30 ? q : Math.round(a / 45) * 45) + 360) % 360; };
  let seg = [];
  for (let i = 0; i + 1 < keep.length; i++) {
    const A = pts[keep[i]], B = pts[keep[i + 1]], v = sub(B, A), l = len(v);
    if (l > 0) seg.push({ d: snap(v), l, m: mul(add(A, B), 0.5) });
  }
  const merge = () => {
    for (let i = 0; seg.length > 1 && i < seg.length;) {
      const j = (i + 1) % seg.length, a = seg[i], b = seg[j];
      if (a.d === b.d) { a.m = mul(add(mul(a.m, a.l), mul(b.m, b.l)), 1 / (a.l + b.l)); a.l += b.l; seg.splice(j, 1); if (j < i) i--; } else i++;
    }
  };
  merge();
  for (;;) {
    let k = -1; seg.forEach((s, i) => { if (s.l < size * 0.07 && (k < 0 || s.l < seg[k].l)) k = i; });
    if (k < 0 || seg.length <= 3) break;
    seg.splice(k, 1); merge();
  }
  // ida e volta na mesma linha (tremor no fechamento): fica o trecho maior
  for (let i = 0; seg.length > 3 && i < seg.length;) {
    const j = (i + 1) % seg.length;
    if (Math.abs(seg[i].d - seg[j].d) === 180) { seg.splice(seg[i].l < seg[j].l ? i : j, 1); merge(); i = 0; } else i++;
  }
  const n = seg.length; if (n < 3 || n > 26) return null;
  const dir = d => [Math.cos(d * Math.PI / 180), Math.sin(d * Math.PI / 180)];
  let v = seg.map((s, i) => { const p = seg[(i + n - 1) % n]; return lineX(p.m, dir(p.d), s.m, dir(s.d)); });
  if (v.some(p => !p)) return null;
  const area = v.reduce((s, p, i) => s + cross(p, v[(i + 1) % n]), 0);
  if (area > 0) v.reverse();
  // parede A = a horizontal mais alta, indo para a direita
  let start = -1;
  v.forEach((p, i) => { const q = v[(i + 1) % n], e = sub(q, p); if (e[0] > 0 && Math.abs(e[1]) < 1e-6 * size && (start < 0 || p[1] > v[start][1])) start = i; });
  if (start > 0) v = v.slice(start).concat(v.slice(0, start));
  return v.map((p, i) => {
    const e = sub(v[(i + 1) % n], p), b = sub(p, v[(i + n - 1) % n]);
    const turn = Math.round(Math.atan2(cross(b, e), b[0] * e[0] + b[1] * e[1]) * 180 / Math.PI / 45) * 45;
    return { sk: len(e), turn, p };
  });
}

// Em que parede do contorno ajustado cai cada abertura (posição em fração da parede).
function locateGaps(walls, gaps) {
  return gaps.map(([a, b]) => {
    const m = mul(add(a, b), 0.5);
    let best = null;
    walls.forEach((w, i) => {
      const p = w.p, e = sub(walls[(i + 1) % walls.length].p, p), l2 = e[0] * e[0] + e[1] * e[1];
      const t = q => Math.max(0, Math.min(1, ((q[0] - p[0]) * e[0] + (q[1] - p[1]) * e[1]) / l2));
      const d = len(sub(m, add(p, mul(e, t(m)))));
      if (!best || d < best.d) best = { d, wall: i, fa: Math.min(t(a), t(b)), fb: Math.max(t(a), t(b)) };
    });
    return { wall: best.wall, fa: best.fa, fb: best.fb };
  }).filter(o => o.fb - o.fa > 0.02);
}

// Contorno atual em coordenadas da tela de desenho (y para baixo).
function template(room, W, H) {
  const s = fit(room); if (!s) return null;
  const xs = s.pts.map(p => p[0]), ys = s.pts.map(p => p[1]);
  const dx = Math.max(...xs) - Math.min(...xs), dy = Math.max(...ys) - Math.min(...ys);
  const k = Math.min((W - 80) / dx, (H - 80) / dy), ox = (W - dx * k) / 2, oy = (H - dy * k) / 2;
  return s.pts.map(p => [ox + (p[0] - Math.min(...xs)) * k, oy + (Math.max(...ys) - p[1]) * k]);
}
const densify = (a, b) => { const n = Math.max(1, Math.ceil(len(sub(b, a)) / 4)); return Array.from({ length: n + 1 }, (_, i) => add(a, mul(sub(b, a), i / n))); };

// Troca só o trecho apagado: o que não mudou mantém medidas, aberturas e fotos.
function redrawPart(room, screen, erased, strokes, minGap) {
  if (!strokes.length) return null;
  const n = screen.length, flip = p => [p[0], -p[1]];
  const kept = room.walls.map((_, i) => i).filter(i => !erased.includes(i));
  const line = join(kept.map(i => densify(screen[i], screen[(i + 1) % n])).concat(strokes), minGap);
  const walls = straighten(line.map(flip)); if (!walls) return null;
  const m = walls.length, pairs = [];
  for (const i of kept) {
    const a = flip(screen[i]), e = sub(flip(screen[(i + 1) % n]), a), u = unit(e), l = len(e);
    walls.forEach((w, j) => {
      const p = w.p, f = sub(walls[(j + 1) % m].p, p);
      if (dotp(unit(f), u) < 0.9 || Math.abs(cross(u, sub(p, a))) > 22) return;
      const t0 = dotp(sub(p, a), u), overlap = Math.min(l, t0 + len(f)) - Math.max(0, t0);
      if (overlap > 0) pairs.push({ i, j, overlap, same: Math.abs(len(f) - l) / l < 0.1 });
    });
  }
  const to = {}, from = {};
  pairs.sort((x, y) => y.overlap - x.overlap).forEach(q => { if (to[q.i] === undefined && from[q.j] === undefined) { to[q.i] = q.j; from[q.j] = q; } });
  let lost = 0;
  const newWalls = walls.map((w, j) => {
    const q = from[j], old = q && room.walls[q.i];
    if (old && !q.same && num(old.len)) lost++;
    return { len: old && q.same ? old.len : '', thick: old ? old.thick : '', height: old ? old.height : '', reflex: w.turn > 0, turn: w.turn, sk: w.sk };
  });
  const openings = [];
  for (const o of room.openings) {
    const j = to[o.wall]; if (j === undefined) continue;
    const copy = { ...o, wall: j };
    if (o.fa != null) {
      const a = flip(screen[o.wall]), e = sub(flip(screen[(o.wall + 1) % n]), a);
      const g = locateGaps(walls, [[add(a, mul(e, o.fa)), add(a, mul(e, o.fb))]])[0];
      if (g) Object.assign(copy, { wall: g.wall, fa: g.fa, fb: g.fb });
    }
    openings.push(copy);
  }
  locateGaps(walls, line.gaps.map(g => g.map(flip))).forEach(o => openings.push({ type: '', ...o, dist: '', width: '', height: '', sill: '' }));
  const same = m === n && kept.every(i => to[i] === i);
  const diags = same ? room.diags : m < 4 ? [] : Array.from({ length: m - 3 }, (_, i) => ({ a: 0, b: i + 2, len: '' })).concat({ a: 1, b: m - 1, len: '' });
  const next = { ...room, walls: newWalls, openings, diags, photos: room.photos.map(p => ({ ...p, wall: to[p.wall] === undefined ? -1 : to[p.wall] })) };
  // cômodo já encaixado continua no lugar: um canto preservado serve de âncora
  const anchor = Object.keys(to)[0];
  if (room.pos && anchor !== undefined) {
    const r = (room.rot || 0) * Math.PI / 180, rot = p => [p[0] * Math.cos(r) - p[1] * Math.sin(r), p[0] * Math.sin(r) + p[1] * Math.cos(r)];
    next.pos = add(room.pos, sub(rot(fit(room).pts[anchor]), rot(fit(next).pts[to[anchor]])));
  }
  return { room: next, lost };
}

// Forma para mostrar na tela: medidas digitadas valem; as outras vêm do desenho até fechar.
function fit(room) {
  const W = room.walls, n = W.length;
  if (!W.every(w => w.sk > 0)) return null;
  const dirs = []; let ang = 0;
  for (let i = 0; i < n; i++) { if (i) ang += turnOf(W[i]) * Math.PI / 180; dirs.push([Math.cos(ang), Math.sin(ang)]); }
  const known = W.map(w => num(w.len) || null);
  const ks = known.map((v, i) => v ? v / W[i].sk : null).filter(Boolean);
  // sem nenhuma medida: escala arbitrária, parede média com 3 m
  const k = ks.length ? ks.reduce((a, b) => a + b) / ks.length : 3 * n / W.reduce((s, w) => s + w.sk, 0);
  const L = known.map((v, i) => v || W[i].sk * k);
  const A = [[0, 0], [0, 0]], r = [0, 0];
  L.forEach((l, i) => { r[0] += l * dirs[i][0]; r[1] += l * dirs[i][1]; if (!known[i]) for (let a = 0; a < 2; a++) for (let b = 0; b < 2; b++) A[a][b] += dirs[i][a] * dirs[i][b]; });
  const lam = linsolve(A, r.slice());
  L.forEach((l, i) => { if (!known[i]) L[i] = Math.max(0.05, l - dirs[i][0] * lam[0] - dirs[i][1] * lam[1]); });
  const pts = [[0, 0]]; for (let i = 0; i < n - 1; i++) pts.push(add(pts[i], mul(dirs[i], L[i])));
  const gap = len(add(pts[n - 1], mul(dirs[n - 1], L[n - 1])));
  return { pts, L, known: known.map(Boolean), gap };
}

// Cópia só para a tela: completa o que falta com o desenho. Nunca vai para o DXF.
function preview(project) {
  const p = JSON.parse(JSON.stringify(project));
  let provisional = false;
  for (const f of p.floors) for (const r of f.rooms) {
    const s = fit(r); if (!s) continue;
    r.walls.forEach((w, i) => { if (!num(w.len)) { w.len = s.L[i].toFixed(3); provisional = true; } });
    if (!num(r.height)) { r.height = '2.70'; provisional = true; }
    for (const o of r.openings || []) {
      if (o.fa == null) continue;
      const fill = (k, v) => { if (num(o[k]) === null) { o[k] = v.toFixed(3); provisional = true; } };
      fill('width', (o.fb - o.fa) * s.L[o.wall]); fill('dist', o.fa * s.L[o.wall]);
      fill('height', o.type === 'window' ? 1 : 2.1); if (o.type === 'window') fill('sill', 1.1);
    }
  }
  return { project: p, provisional };
}

// Paredes em sentido horário visto de dentro; o interior fica à direita do percurso.
function solveRoom(room, general) {
  const n = room.walls.length, missing = [], warn = [];
  const L = room.walls.map((w, i) => { const v = num(w.len); if (!v) missing.push('comprimento da parede ' + LET[i]); return v; });
  if (L.some(v => !v)) return { ok: false, missing, warn };
  // chute inicial em esquadro, seguindo o tipo de cada canto
  let p = [[0, 0]], ang = 0;
  for (let i = 0; i < n - 1; i++) {
    p.push(add(p[i], mul([Math.cos(ang), Math.sin(ang)], L[i])));
    ang += turnOf(room.walls[(i + 1) % n]) * Math.PI / 180;
  }
  const cons = L.map((d, i) => ({ i, j: (i + 1) % n, d, w: 1 }));
  const diags = (room.diags || []).map(d => ({ i: d.a, j: d.b, d: num(d.len) }))
    .filter(d => d.d && d.i !== d.j && d.i < n && d.j < n && (d.i + 1) % n !== d.j && (d.j + 1) % n !== d.i);
  diags.forEach(d => cons.push({ ...d, w: 1, diag: true }));
  // preferência fraquíssima pelo esquadro, só decide o que as medidas não decidem
  for (let i = 0; i < n; i++) {
    const a = (i + n - 1) % n, b = (i + 1) % n;
    cons.push({ i: a, j: b, d: len(sub(p[b], p[a])) || Math.hypot(L[a], L[i]), w: 0.002, prior: true });
  }
  for (let it = 0; it < 80; it++) {
    const m = 2 * n, A = Array.from({ length: m }, () => new Array(m).fill(0)), r = new Array(m).fill(0);
    for (const c of cons) {
      const v = sub(p[c.j], p[c.i]), l = len(v) || 1e-9, u = mul(v, 1 / l), e = l - c.d;
      const J = [[2 * c.i, -u[0]], [2 * c.i + 1, -u[1]], [2 * c.j, u[0]], [2 * c.j + 1, u[1]]];
      for (const [a, va] of J) { r[a] -= c.w * va * e; for (const [b, vb] of J) A[a][b] += c.w * va * vb; }
    }
    for (let k = 0; k < m; k++) A[k][k] += 1e-6;
    const dx = linsolve(A, r);
    for (let k = 0; k < n; k++) p[k] = [p[k][0] + dx[2 * k], p[k][1] + dx[2 * k + 1]];
    if (Math.max(...dx.map(Math.abs)) < 1e-7) break;
  }
  // parede A na horizontal, canto 1 na origem
  const u = unit(sub(p[1], p[0])), o = p[0];
  p = p.map(q => { const v = sub(q, o); return [v[0] * u[0] + v[1] * u[1], -v[0] * u[1] + v[1] * u[0]]; });
  const label = c => c.diag ? 'diagonal ' + (c.i + 1) + '–' + (c.j + 1) : 'parede ' + LET[c.i];
  let worst = 0;
  for (const c of cons) {
    if (c.prior) continue;
    const e = len(sub(p[c.j], p[c.i])) - c.d; worst = Math.max(worst, Math.abs(e));
    if (Math.abs(e) > 0.02) warn.push('Não fecha: ' + label(c) + ' difere ' + (Math.abs(e) * 100).toFixed(1).replace('.', ',') + ' cm');
  }
  const need = n - 3;
  if (diags.length < need) missing.push((need - diags.length) + ' diagonal(is): sem isso o esquadro é suposto, não medido');
  else if (diags.length === need) warn.push('Sem diagonal de conferência. Meça uma a mais.');
  const H = num(room.height); if (!H) missing.push('pé-direito');
  room.walls.forEach((w, i) => { if (!thickness(w.thick) && !thickness(general)) missing.push('espessura da parede ' + LET[i]); });
  L.forEach((v, i) => { if (v > 50) warn.push('Parede ' + LET[i] + ' com ' + v + ' m: confira se não digitou em centímetros'); });
  (room.openings || []).forEach((o, k) => {
    const nome = ({ door: 'porta ', window: 'janela ', gap: 'vão ' }[o.type] || 'abertura ') + (k + 1);
    if (!o.type) missing.push('tipo da ' + nome + ' (porta, janela ou vão)');
    const d = num(o.dist), w = num(o.width);
    if (d === null || !w) missing.push('posição/largura da ' + nome);
    if (!num(o.height)) missing.push('altura da ' + nome);
    if (o.type === 'window' && num(o.sill) === null) missing.push('peitoril da ' + nome);
    if (d !== null && w && d + w > L[o.wall] + 0.005) warn.push('A ' + nome + ' passa do fim da parede ' + LET[o.wall]);
  });
  return { ok: true, pts: p, L, diags: diags.length, worst, missing, warn };
}

function lineX(p, u, q, v) {
  const d = cross(u, v);
  if (Math.abs(d) < 1e-6) return null;
  return add(p, mul(u, cross(sub(q, p), v) / d));
}

// Contorno externo: cada parede deslocada pela sua espessura (só desenha se informada).
function outerRing(pts, thick) {
  const n = pts.length;
  return pts.map((p, i) => {
    const a = (i + n - 1) % n;
    const ua = unit(sub(p, pts[a])), ub = unit(sub(pts[(i + 1) % n], p));
    const pa = add(p, mul(left(ua), thick[a])), pb = add(p, mul(left(ub), thick[i]));
    return lineX(pa, ua, pb, ub) || pb;
  });
}

function placeFloor(floor, general) {
  const done = {}, out = [];
  let right = null;
  const solved = floor.rooms.map(r => ({ room: r, s: solveRoom(r) })).filter(x => x.s.ok);
  const pending = solved.filter(x => !x.room.pos);
  const put = (x, tf) => {
    const pts = x.s.pts.map(tf), thick = x.room.walls.map(w => thickness(w.thick) || thickness(general) || 0);
    const o = { room: x.room, s: x.s, pts, thick, outer: outerRing(pts, thick) };
    done[x.room.id] = o; out.push(o);
    const mx = Math.max(...o.outer.map(q => q[0]));
    right = right === null ? mx : Math.max(right, mx);
  };
  // cômodos posicionados à mão: canto 1 em room.pos, girado em room.rot graus
  for (const x of solved.filter(x => x.room.pos)) {
    const a = (x.room.rot || 0) * Math.PI / 180, cs = Math.cos(a), sn = Math.sin(a);
    put(x, q => [q[0] * cs - q[1] * sn + x.room.pos[0], q[0] * sn + q[1] * cs + x.room.pos[1]]);
  }
  while (pending.length) {
    let k = pending.findIndex(x => x.room.link && done[x.room.link.room]);
    if (k >= 0) {
      const x = pending.splice(k, 1)[0], l = x.room.link, t = done[l.room];
      const n = t.pts.length, j = Math.min(l.theirWall, n - 1), P = t.pts[j], Q = t.pts[(j + 1) % n];
      const u = unit(sub(Q, P)), th = t.thick[j] || thickness((x.room.walls[l.myWall] || {}).thick) || thickness(general) || 0;
      const m = Math.min(l.myWall, x.s.pts.length - 1), a = x.s.pts[m], b = x.s.pts[(m + 1) % x.s.pts.length];
      const end = add(add(P, mul(u, num(l.offset) || 0)), mul(left(u), th));
      const v = unit(sub(b, a)), w = mul(u, -1);
      const cs = v[0] * w[0] + v[1] * w[1], sn = cross(v, w);
      const rot = q => [q[0] * cs - q[1] * sn, q[0] * sn + q[1] * cs];
      const move = sub(end, rot(b));
      put(x, q => add(rot(q), move));
    } else {
      k = pending.findIndex(x => !x.room.link || !solved.some(y => y.room.id === x.room.link.room));
      const x = pending.splice(Math.max(k, 0), 1)[0];
      const xs = x.s.pts.map(q => q[0]), ys = x.s.pts.map(q => q[1]);
      const dx = (right === null ? 0 : right + 1) - Math.min(...xs), dy = -Math.max(...ys);
      put(x, q => [q[0] + dx, q[1] + dy]);
    }
  }
  return out;
}

// Ímã: quanto mover o cômodo solto para encostar paredes paralelas, separadas pela espessura.
function snap(moving, others, tol) {
  const edges = r => r.pts.map((p, i) => { const q = r.pts[(i + 1) % r.pts.length]; return { p, q, u: unit(sub(q, p)), t: r.thick[i] }; });
  const dot = (a, b) => a[0] * b[0] + a[1] * b[1];
  let pts = moving.pts, move = [0, 0];
  const used = [];
  for (let pass = 0; pass < 2; pass++) {
    let best = null;
    for (const m of edges({ pts, thick: moving.thick })) for (const o of others.flatMap(edges)) {
      if (dot(m.u, o.u) > -0.99 || used.some(u => Math.abs(cross(u, o.u)) < 0.2)) continue;
      const n = left(o.u), d = (o.t || m.t) - dot(sub(m.p, o.p), n);
      const lo = dot(sub(m.q, o.p), o.u), hi = dot(sub(m.p, o.p), o.u), l = len(sub(o.q, o.p));
      if (Math.abs(d) > tol || hi < -tol || lo > l + tol) continue;
      if (!best || Math.abs(d) < Math.abs(best.d)) best = { d, n, o, lo, hi, l };
    }
    if (!best) break;
    let step = mul(best.n, best.d);
    // cantos quase alinhados também se alinham
    const slide = [-best.lo, best.l - best.hi].filter(v => Math.abs(v) <= tol).sort((a, b) => Math.abs(a) - Math.abs(b))[0];
    if (slide !== undefined) step = add(step, mul(best.o.u, slide));
    used.push(best.o.u); move = add(move, step); pts = pts.map(p => add(p, step));
  }
  return move;
}

// Todos os pavimentos lado a lado, com o canto inferior esquerdo em 0,0.
function placeProject(project) {
  let x0 = 0; const floors = [];
  for (const f of project.floors) {
    const rooms = placeFloor(f, project.thick);
    if (!rooms.length) continue;
    const all = rooms.flatMap(r => r.outer.concat(r.pts));
    const minx = Math.min(...all.map(p => p[0])), miny = Math.min(...all.map(p => p[1]));
    const maxx = Math.max(...all.map(p => p[0]));
    const mv = p => [p[0] - minx + x0, p[1] - miny];
    rooms.forEach(r => { r.pts = r.pts.map(mv); r.outer = r.outer.map(mv); });
    floors.push({ name: f.name, rooms, x0 });
    x0 += maxx - minx + 3;
  }
  return floors;
}

function openingsOf(r, i) {
  const L = r.s.L[i];
  return (r.room.openings || []).filter(o => o.wall === i).map(o => {
    const d = num(o.dist), w = num(o.width);
    if (d === null || !w || d >= L) return null;
    return { o, a: d, b: Math.min(d + w, L) };
  }).filter(Boolean).sort((p, q) => p.a - q.a);
}

// Une trechos colineares e recorta os vãos: nada de linha duplicada ou atravessando vão.
function cleanSegments(segs, holes) {
  const lines = [];
  for (const [p, q] of segs) {
    if (len(sub(q, p)) < 1e-4) continue;
    let u = unit(sub(q, p));
    if (u[0] < -1e-6 || (Math.abs(u[0]) <= 1e-6 && u[1] < 0)) u = mul(u, -1);
    let l = lines.find(l => Math.abs(cross(l.u, u)) < 0.003 && Math.abs(cross(l.u, sub(p, l.p))) < 0.006 && Math.abs(cross(l.u, sub(q, l.p))) < 0.006);
    if (!l) lines.push(l = { p, u, iv: [] });
    const t = z => (z[0] - l.p[0]) * l.u[0] + (z[1] - l.p[1]) * l.u[1];
    l.iv.push([Math.min(t(p), t(q)), Math.max(t(p), t(q))]);
  }
  const out = [];
  for (const l of lines) {
    l.iv.sort((a, b) => a[0] - b[0]);
    let m = [];
    for (const v of l.iv) {
      const z = m[m.length - 1];
      if (z && v[0] <= z[1] + 0.002) z[1] = Math.max(z[1], v[1]); else m.push(v.slice());
    }
    for (const h of holes) {
      // h: retângulo do vão; recorta linhas paralelas que passam dentro dele (faces da parede)
      if (Math.abs(cross(l.u, h.u)) > 0.02) continue;
      const off = cross(h.u, sub(l.p, h.p));
      if (off < -0.006 || off > h.t + 0.006) continue;
      const t = z => (z[0] - l.p[0]) * l.u[0] + (z[1] - l.p[1]) * l.u[1];
      const a = t(h.p), b = t(add(h.p, mul(h.u, h.w))), lo = Math.min(a, b), hi = Math.max(a, b);
      m = m.flatMap(([s, e]) => [[s, Math.min(e, lo)], [Math.max(s, hi), e]].filter(v => v[1] - v[0] > 0.002));
    }
    for (const [s, e] of m) out.push([add(l.p, mul(l.u, s)), add(l.p, mul(l.u, e))]);
  }
  return out;
}

function drawing(project) {
  const walls = [], holes = [], jambs = [], doors = [], windows = [], floors = [], texts = [];
  for (const f of placeProject(project)) {
    const top = Math.max(...f.rooms.flatMap(r => r.outer.map(p => p[1])));
    texts.push({ layer: 'COTAS', p: [f.x0, top + 0.4], h: 0.2, s: f.name });
    for (const r of f.rooms) {
      const n = r.pts.length;
      floors.push(r.pts);
      const c = mul(r.pts.reduce(add), 1 / n);
      texts.push({ layer: 'COTAS', p: c, h: 0.14, s: r.room.name, center: true });
      for (let i = 0; i < n; i++) {
        const P = r.pts[i], Q = r.pts[(i + 1) % n], u = unit(sub(Q, P)), nl = left(u), t = r.thick[i];
        walls.push([P, Q]);
        if (t) walls.push([r.outer[i], r.outer[(i + 1) % n]]);
        let a = Math.atan2(u[1], u[0]) * 180 / Math.PI; if (a > 90.01) a -= 180; if (a < -89.99) a += 180;
        texts.push({ layer: 'COTAS', p: add(mul(add(P, Q), 0.5), mul(nl, -0.18)), h: 0.1, rot: a, center: true, s: LET[i] + ' ' + r.s.L[i].toFixed(2) });
        for (const { o, a: s, b: e } of openingsOf(r, i)) {
          const A = add(P, mul(u, s)), B = add(P, mul(u, e)), th = t || 0.15, w = e - s;
          holes.push({ p: A, u, w, t: th });
          jambs.push([A, add(A, mul(nl, th))], [B, add(B, mul(nl, th))]);
          if (o.type === 'door') doors.push({ hinge: A, end: B, n: mul(nl, -1), w });
          else if (o.type === 'window') for (const k of [0, 0.5, 1]) windows.push([add(A, mul(nl, th * k)), add(B, mul(nl, th * k))]);
        }
      }
    }
  }
  return { walls: cleanSegments(walls, holes).concat(cleanSegments(jambs, [])), windows: cleanSegments(windows, []), doors, floors, texts };
}

function toDXF(project) {
  const d = drawing(project), o = [];
  const w = (...a) => { for (let i = 0; i < a.length; i += 2) o.push(a[i], a[i + 1]); };
  const f = v => (Math.round(v * 10000) / 10000).toFixed(4);
  const ascii = s => String(s).replace(/[^\x20-\x7e]/g, c => '\\U+' + c.charCodeAt(0).toString(16).toUpperCase().padStart(4, '0'));
  w(0, 'SECTION', 2, 'HEADER', 9, '$ACADVER', 1, 'AC1009', 9, '$INSUNITS', 70, 6, 9, '$INSBASE', 10, 0, 20, 0, 30, 0, 0, 'ENDSEC');
  const layers = [['PAREDES', 7], ['PORTAS', 3], ['JANELAS', 5], ['PISO', 8], ['COTAS', 2]];
  w(0, 'SECTION', 2, 'TABLES', 0, 'TABLE', 2, 'LTYPE', 70, 1, 0, 'LTYPE', 2, 'CONTINUOUS', 70, 0, 3, 'Solid', 72, 65, 73, 0, 40, 0, 0, 'ENDTAB');
  w(0, 'TABLE', 2, 'LAYER', 70, layers.length);
  layers.forEach(([n, c]) => w(0, 'LAYER', 2, n, 70, 0, 62, c, 6, 'CONTINUOUS'));
  w(0, 'ENDTAB', 0, 'ENDSEC', 0, 'SECTION', 2, 'ENTITIES');
  const line = (layer, a, b) => w(0, 'LINE', 8, layer, 10, f(a[0]), 20, f(a[1]), 30, 0, 11, f(b[0]), 21, f(b[1]), 31, 0);
  d.walls.forEach(([a, b]) => line('PAREDES', a, b));
  d.windows.forEach(([a, b]) => line('JANELAS', a, b));
  for (const dr of d.doors) {
    const tip = add(dr.hinge, mul(dr.n, dr.w));
    line('PORTAS', dr.hinge, tip);
    const ang = v => (Math.atan2(v[1], v[0]) * 180 / Math.PI + 360) % 360;
    let a0 = ang(sub(dr.end, dr.hinge)), a1 = ang(dr.n);
    if (cross(sub(dr.end, dr.hinge), dr.n) < 0) [a0, a1] = [a1, a0];
    w(0, 'ARC', 8, 'PORTAS', 10, f(dr.hinge[0]), 20, f(dr.hinge[1]), 30, 0, 40, f(dr.w), 50, f(a0), 51, f(a1));
  }
  for (const ring of d.floors) {
    w(0, 'POLYLINE', 8, 'PISO', 66, 1, 70, 1, 10, 0, 20, 0, 30, 0);
    ring.forEach(p => w(0, 'VERTEX', 8, 'PISO', 10, f(p[0]), 20, f(p[1]), 30, 0));
    w(0, 'SEQEND', 8, 'PISO');
  }
  for (const t of d.texts) {
    w(0, 'TEXT', 8, t.layer, 10, f(t.p[0]), 20, f(t.p[1]), 30, 0, 40, t.h, 1, ascii(t.s), 50, f(t.rot || 0));
    if (t.center) w(72, 1, 11, f(t.p[0]), 21, f(t.p[1]), 31, 0);
  }
  w(0, 'ENDSEC', 0, 'EOF');
  return o.join('\r\n') + '\r\n';
}

// Faces 3D (paredes com vãos e piso) para a prévia.
function faces3D(project) {
  const F = [];
  for (const f of placeProject(project)) for (const r of f.rooms) {
    const n = r.pts.length, H = num(r.room.height);
    F.push({ kind: 'floor', v: r.pts.map(p => [p[0], p[1], 0]) });
    for (let i = 0; i < n; i++) {
      const P = r.pts[i], Q = r.pts[(i + 1) % n], u = unit(sub(Q, P)), nl = left(u), t = r.thick[i] || 0.02;
      const L = r.s.L[i], wh = num(r.room.walls[i].height) || H || 0.1;
      const box = (s, e, z0, z1, oa, ob) => {
        if (e - s < 0.005 || z1 - z0 < 0.005) return;
        const a = add(P, mul(u, s)), b = add(P, mul(u, e));
        const c = ob || add(b, mul(nl, t)), d = oa || add(a, mul(nl, t)), q = [a, b, c, d];
        const at = (p, z) => [p[0], p[1], z];
        for (let k = 0; k < 4; k++) F.push({ kind: 'wall', v: [at(q[k], z0), at(q[(k + 1) % 4], z0), at(q[(k + 1) % 4], z1), at(q[k], z1)] });
        F.push({ kind: 'top', v: q.map(p => at(p, z1)) });
      };
      const oa = r.thick[i] ? r.outer[i] : null, ob = r.thick[i] ? r.outer[(i + 1) % n] : null;
      let pos = 0;
      for (const { o, a, b } of openingsOf(r, i)) {
        const sill = o.type === 'window' ? (num(o.sill) || 0) : 0, head = Math.min(wh, sill + (num(o.height) || 0));
        box(pos, a, 0, wh, pos === 0 ? oa : null, null);
        box(a, b, 0, Math.min(sill, wh)); box(a, b, head > sill ? head : wh, wh);
        pos = b;
      }
      box(pos, L, 0, wh, pos === 0 ? oa : null, ob);
    }
  }
  return F;
}

const CRC = Array.from({ length: 256 }, (_, n) => { for (let k = 0; k < 8; k++) n = n & 1 ? 0xedb88320 ^ (n >>> 1) : n >>> 1; return n >>> 0; });
function zip(files) {
  const enc = new TextEncoder(), parts = [], dir = []; let off = 0;
  const head = (size, fields) => { const b = new DataView(new ArrayBuffer(size)); let p = 0; for (const [n, v] of fields) { n === 2 ? b.setUint16(p, v, true) : b.setUint32(p, v, true); p += n; } return new Uint8Array(b.buffer); };
  for (const file of files) {
    const name = enc.encode(file.name), data = typeof file.data === 'string' ? enc.encode(file.data) : file.data;
    let c = 0xffffffff; for (let i = 0; i < data.length; i++) c = CRC[(c ^ data[i]) & 255] ^ (c >>> 8); c = (c ^ 0xffffffff) >>> 0;
    const common = [[2, 20], [2, 0x800], [2, 0], [2, 0], [2, 0x21], [4, c], [4, data.length], [4, data.length], [2, name.length], [2, 0]];
    parts.push(head(30, [[4, 0x04034b50], ...common]), name, data);
    dir.push(head(46, [[4, 0x02014b50], [2, 20], ...common, [2, 0], [2, 0], [2, 0], [4, 0], [4, off]]), name);
    off += 30 + name.length + data.length;
  }
  const size = dir.reduce((s, a) => s + a.length, 0);
  const all = parts.concat(dir, head(22, [[4, 0x06054b50], [2, 0], [2, 0], [2, files.length], [2, files.length], [4, size], [4, off], [2, 0]]));
  const out = new Uint8Array(all.reduce((s, a) => s + a.length, 0)); let p = 0;
  for (const a of all) { out.set(a, p); p += a.length; }
  return out;
}

g.Core = { template, redrawPart, placeFloor, snap, thickness, locateGaps, join, straighten, fit, preview, LET, num, solveRoom, placeProject, drawing, toDXF, faces3D, zip };
})(typeof window !== 'undefined' ? window : globalThis);
