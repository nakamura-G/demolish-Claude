// 現場のライン。解体している敷地にコンベアを敷き、瓦礫を回収口まで自動で運ばせる。瓦礫は本物の破片がそのままベルトに乗って流れる
import * as THREE from 'three';
import { $, clamp, rand, wrap, scene, camera, M, stage, dust, snd, view, look, saveZoom } from './core.js';
import { SV, on, emit, pay, earn, touch, flush, lotOf, gear } from './state.js';
import { LINE, GEAR, MAT_OF, yenS } from './data.js';
import { SITES } from './sites.js';
import { S, NY } from './physics.js';
import { kit, chamfer } from './kit.js';
import { mergeStatic, label } from './looks.js';
import { Truck } from './truck.js';
import * as World from './world.js';
import * as Play from './play.js';
import * as Fac from './factory.js';
import { say } from './ui.js';

const N = 18, TS = 2.1, O = -18.9, DX = [1, 0, -1, 0], DZ = [0, 1, 0, -1], ctr = (x, w = 1) => O + (x + w / 2) * TS, pit = stage.pit, idx = v => Math.floor((v - O) / TS), inside = (x, z) => x >= 0 && z >= 0 && x < N && z < N;
const flowing = e => e.t === 'belt' || LINE[e.t].gate, cost = t => { const v = LINE[t].price * (SITES[id < 0 ? 0 : id].u / .62) ** 2.35, k = 10 ** Math.max(0, Math.floor(Math.log10(v)) - 1); return Math.round(v / k) * k; };
const speed = () => [2.4, 3.5, 4.8, 6.4, 8.2][gear('speed')], quick = () => 1 + gear('speed') * .4;
let id = -1, ents = [], grid = new Array(N * N).fill(null), shut = new Uint8Array(N * N), rev = 0, built = -1, fr = 0, mode = null, sel = null, open = false; const solids = [];
const MAX = Play.D.max, rk = new Uint8Array(MAX), tg = new Uint8Array(MAX), gt = new Uint8Array(MAX), win = { n: 0, y: 0, t: 0, rn: 0, ry: 0 };
const at = (x, z) => inside(x, z) ? grid[x + z * N] : null;
// 回収口と、右手の搬出コンベアの下には置けない
const pitTile = (x, z) => { const a = ctr(x), b = ctr(z); return pit.dist(a, b) < TS / 2 - .15 || (a > pit.x + pit.hx - .5 && Math.abs(b - pit.z) < pit.hz + 1.9); };
// 置いた物の履歴（ひとつ戻す用）。1回の操作（1本のなぞり・おまかせ・1個）が1まとまり
let hist = [], rec = null;
const log = b => { if (b.length) { hist.push(b); if (hist.length > 60) hist.shift(); } };
const act = f => { rec = []; try { return f(); } finally { log(rec); rec = null; } };
const stroke = () => { if (rec) log(rec); rec = null; };
function survey() { shut.fill(0); const C = Play.C; for (let z = 0; z < N; z++) for (let x = 0; x < N; x++) if (pitTile(x, z)) shut[x + z * N] = 2; for (let i = 0; i < C.n; i++) if (C.state[i] === 1 && C.gy[i] * S < 2) { const a = idx(C.x[i]), b = idx(C.z[i]); if (inside(a, b) && !shut[a + b * N]) shut[a + b * N] = 1; } }
const free = (x, z) => inside(x, z) && !shut[x + z * N] && !grid[x + z * N];
const side = (x, z) => x === N - 2 ? 0 : z === N - 2 ? 1 : x === 0 ? 2 : z === 0 ? 3 : -1;
function can(t, x, z) { const F = LINE[t]; if (F.gate) { const q = at(x, z); return !!q && q.t === 'belt'; } for (let a = 0; a < F.s; a++) for (let b = 0; b < F.s; b++) if (!free(x + a, z + b)) return false; return !F.edge || side(x, z) >= 0; }
function put(t, x, z, r, quiet) { let was = null; if (LINE[t].gate) { const q = at(x, z); if (q) { r = q.r; was = q; drop(q); } } const s = LINE[t].s, e = { t, x, z, r, s, spin: Math.random() * 6, was }; if (t === 'crane') Object.assign(e, { yaw: 0, rad: 5, h: 3, s0: 0, T: 0, load: [] }); if (t === 'dump') Object.assign(e, { r: side(x, z), n: 0, st: 'here', T: 0, d: 0 }); for (let a = 0; a < s; a++) for (let b = 0; b < s; b++) grid[x + a + (z + b) * N] = e; ents.push(e); if (rec) rec.push(e); if (!quiet) changed(); return e; }
// ひとつ戻す: 直前の操作で置いた物を外し、代金を戻す（ゲートは下のコンベアを戻す）
function undo() {
  let b, v = 0, n = 0; while (!n && (b = hist.pop())) for (const e of b) { if (!ents.includes(e)) continue; v += cost(e.t); n++; const was = e.was; drop(e); if (was) put('belt', was.x, was.z, was.r, true); }
  if (!n) { say('戻せるものはありません', 2); return; } earn(v, 0, 0, 'sell'); changed(); snd.tick(); bar(); palette(); say(`ひとつ戻しました。<b>${yenS(v)}</b> が戻りました`, 3);
}
// ぜんぶ撤去: ラインの設備をすべて外し、全額戻す
function clearAll() { const v = refund(); if (!v) return; earn(v, 0, 0, 'sell'); reset(); changed(); snd.metal(.5); bar(); palette(); say(`ラインの設備をぜんぶ撤去しました。<b>${yenS(v)}</b> が戻りました`, 4); }
function drop(e) { for (let a = 0; a < e.s; a++) for (let b = 0; b < e.s; b++) grid[e.x + a + (e.z + b) * N] = null; ents.splice(ents.indexOf(e), 1); if (e.load) for (const f of e.load) letGo(f.i); }
function changed() { rev++; if (id >= 0) { lotOf(id).line = ents.map(e => [e.t, e.x, e.z, e.r]); touch(); } link(); }
// どこへ流れるか。回収口・ダンプ積み場まで続いている物だけが動く
const sinkTile = (x, z) => inside(x, z) && shut[x + z * N] === 2 && ctr(x) < pit.x + pit.hx && Math.abs(ctr(z) - pit.z) < pit.hz + 1;
function ahead(e) { const x = e.x + DX[e.r], z = e.z + DZ[e.r]; if (sinkTile(x, z)) return 'pit'; const q = at(x, z); return q && (q.t === 'dump' || (flowing(q) && q.r !== ((e.r + 2) & 3))) ? q : null; }
function outOf(e) { const L = []; for (let k = 0; k < 2; k++) L.push(e.r === 0 ? [e.x + 2, e.z + k] : e.r === 2 ? [e.x - 1, e.z + k] : e.r === 1 ? [e.x + k, e.z + 2] : [e.x + k, e.z - 1]); return L; }
function link() {
  for (const e of ents) e.live = 0; const go = (e, n) => { if (e.t === 'dump') return true; if (e.live) return e.live === 2; e.live = 1; const q = ahead(e); const ok = q === 'pit' || (q && n < 400 && go(q, n + 1)); e.live = ok ? 2 : 3; return ok; }; for (const e of ents) if (flowing(e)) go(e, 0); for (const e of ents) if (flowing(e)) e.live = e.live === 2; else if (e.t === 'dump' || e.t === 'crane') e.live = true;
  for (const e of ents) if (e.t === 'rake') { e.live = false; e.to = null; for (const [x, z] of outOf(e)) { const q = at(x, z); if (!e.live && (sinkTile(x, z) || (q && ((flowing(q) && q.live) || q.t === 'dump')))) { e.live = true; e.to = [ctr(x), ctr(z)]; } } }
  solids.length = 0; for (const e of ents) if (e.t === 'crane') solids.push([ctr(e.x, 2), ctr(e.z, 2), 1.2, 1.2]); else if (LINE[e.t].gate) solids.push([ctr(e.x), ctr(e.z), 1.0, 1.0]);
}

// ================= 動き =================
const V = { v: 0 };
function collide(D, i) {   // 1個ごと。1/120秒ずつ
  if (id < 0 || !ents.length) return; const x = D.x[i], z = D.z[i], r = D.r[i], y = D.y[i]; if (y > r + 1.5) return; const a = idx(x), b = idx(z), e = at(a, b), h = V.v / 120, mv = (dx, dz) => { D.x[i] += dx; D.ox[i] += dx; D.z[i] += dz; D.oz[i] += dz; D.still[i] = 0; if (D.loose[i] < 4) D.loose[i] = 4; };
  if (e && flowing(e)) {
    if (y < r + .12) { D.y[i] = r + .12; D.touch[i] = 1; } if (!e.live) return; const cx = ctr(e.x), cz = ctr(e.z), w = Math.max(.012, h * 1.1), ox = DX[e.r] ? 0 : clamp(cx - x, -w, w), oz = DZ[e.r] ? 0 : clamp(cz - z, -w, w); mv(DX[e.r] * h + ox, DZ[e.r] * h + oz); tg[i] = 1; rk[i] = 0;
    if (LINE[e.t].gate) { const k = e.t === 'crush' ? 1 : e.t === 'mag' ? 2 : 4; if (!(gt[i] & k)) { gt[i] |= k; if (LINE[e.t].mats.includes(MAT_OF[D.shape[i]])) { D.value[i] += LINE[e.t].bonus; e.act = 1; } } } return;
  }
  if (e && e.t === 'dump') { const cx = ctr(e.x, 2), cz = ctr(e.z, 2), dx = cx - x, dz = cz - z, d = Math.hypot(dx, dz); if (e.st !== 'here') return; if (d < .8 && y < r + .9) e.q.push(i); else mv(dx / d * h, dz / d * h); return; }
  if (tg[i] && shut[a + b * N] === 2) { const d = pit.dist(x, z); if (d > -.1 && d < 1.8) { const dx = clamp(pit.x - x, -1, 1), dz = clamp(pit.z - z, -1, 1), l = Math.hypot(dx, dz) || 1; mv(dx / l * h, dz / l * h); return; } }
  if (rk[i]) { const q = ents[rk[i] - 1]; if (!q || q.t !== 'rake' || !q.live) { rk[i] = 0; return; } const cx = ctr(q.x, 2), cz = ctr(q.z, 2), dx = cx - x, dz = cz - z, d = Math.hypot(dx, dz) || 1, k = h * .75; if (Math.max(Math.abs(dx), Math.abs(dz)) > TS * .95) mv(dx / d * k, dz / d * k); else { const X = q.to[0] - x, Z = q.to[1] - z, l = Math.hypot(X, Z) || 1; mv(X / l * h, Z / l * h); } }
}
const letGo = i => { const D = Play.D; if (D.held[i] !== 201) return; D.held[i] = 0; D.nHeld--; D.inB[i] = 0; D.awake[i] = 1; D.still[i] = 0; D.vx[i] = D.vz[i] = 0; D.vy[i] = -1; };
function step(dt) {
  if (id < 0) return; fr++; V.v = speed(); if ((win.t += dt) > 5) { const k = .5; win.rn += (win.n / win.t * 60 - win.rn) * k; win.ry += (win.y / win.t * 60 - win.ry) * k; win.n = win.y = win.t = 0; } if (!ents.length || Play.G.done) return; const D = Play.D;
  if (fr % 14 === 0) {   // 眠っている瓦礫を、必要な分だけ起こす
    const R = ents.filter(e => e.t === 'rake' && e.live), cand = R.map(() => []); rk.fill(0);
    for (let i = 0; i < D.hi; i++) { if (!D.alive[i] || D.held[i] || D.y[i] > 2.2) continue; const x = D.x[i], z = D.z[i], q = at(idx(x), idx(z)); if (q && ((flowing(q) && q.live) || (q.t === 'dump' && q.st === 'here'))) { D.wake(i); continue; } if (tg[i] && pit.dist(x, z) < 1.8) D.wake(i); for (let k = 0; k < R.length; k++) { const d = Math.hypot(x - ctr(R[k].x, 2), z - ctr(R[k].z, 2)); if (d < 6.2) { cand[k].push([d, i]); break; } } }
    R.forEach((e, k) => { const L = cand[k].sort((a, b) => a[0] - b[0]), n = Math.min(L.length, 16 + gear('speed') * 14), w = ents.indexOf(e) + 1; e.act = n ? 1 : 0; for (let j = 0; j < n; j++) { rk[L[j][1]] = w; D.wake(L[j][1]); } });
  }
  for (const e of ents) { if (e.t === 'crane') crane(e, dt, D); else if (e.t === 'dump') lorry(e, dt, D); }
}
// 自動グラップル: 濃い所を選ぶ → 旋回 → つかむ → コンベアの上で放す
function dropAt(e) { const cx = ctr(e.x, 2), cz = ctr(e.z, 2); let b = null, bd = 99; for (const q of ents) if ((flowing(q) && q.live) || q.t === 'dump') { const x = ctr(q.x, q.s), z = ctr(q.z, q.s), d = Math.hypot(x - cx, z - cz); if (d > 2 && d < 9.6 && Math.abs(d - 4) < bd) { bd = Math.abs(d - 4); b = [x, z]; } } if (!b && Math.hypot(pit.x - cx, pit.z - cz) < 9.6) b = [pit.x, pit.z]; return b; }
function crane(e, dt, D) {
  const cx = ctr(e.x, 2), cz = ctr(e.z, 2), q = quick(), aim = (p, h) => { const w = Math.atan2(-(p[1] - cz), p[0] - cx), da = wrap(w - e.yaw), R = clamp(Math.hypot(p[0] - cx, p[1] - cz), 1.8, 9.6), v = 1.7 * q * dt; e.yaw = wrap(e.yaw + clamp(da, -v, v)); e.rad += clamp(R - e.rad, -5 * q * dt, 5 * q * dt); const near = Math.abs(da) < .1 && Math.abs(R - e.rad) < .3; e.h += clamp((near ? h : 3) - e.h, -5 * q * dt, 5 * q * dt); return near && Math.abs(e.h - h) < .15; };
  const X = cx + Math.cos(e.yaw) * e.rad, Z = cz - Math.sin(e.yaw) * e.rad; e.T -= dt; e.act = e.s0 ? 1 : 0;
  if (e.s0 === 0) { if (e.T > 0) return; e.T = .8; e.out = dropAt(e); if (!e.out) return; const H = new Map(); for (let i = 0; i < D.hi; i++) { if (!D.alive[i] || D.held[i] || D.y[i] < 0 || rk[i]) continue; const x = D.x[i], z = D.z[i], d = Math.hypot(x - cx, z - cz); if (d < 2 || d > 9.4 || on_(x, z) || pit.dist(x, z) < .5) continue; const k = (x / 1.5 | 0) + 40 + ((z / 1.5 | 0) + 40) * 99, h = H.get(k) || [0, 0, 0, 0]; h[0]++; h[1] += x; h[2] += z; h[3] = Math.max(h[3], D.y[i]); H.set(k, h); } let b = null, bv = 0; for (const h of H.values()) { const v = h[0] * rand(.7, 1.2); if (v > bv) { bv = v; b = h; } } if (!b) return; e.p = [b[1] / b[0], b[2] / b[0]]; e.y = Math.min(2.6, b[3] + .2); e.s0 = 1; }
  else if (e.s0 === 1) { if (aim(e.p, e.y)) { const L = []; for (let i = 0; i < D.hi; i++) if (D.alive[i] && !D.held[i] && D.y[i] > -.05) { const d = Math.hypot(D.x[i] - X, D.z[i] - Z); if (d < 1.7) L.push([d - D.y[i], i]); } L.sort((a, b) => a[0] - b[0]); e.load = L.slice(0, 14 + gear('speed') * 5).map(([, i], k) => { D.wakeRegion(D.x[i], D.y[i] + .4, D.z[i], .8); D.held[i] = 201; D.nHeld++; D.awake[i] = 0; const a = k * 2.4, w = .5 * Math.sqrt((k % 9 + .5) / 9); return { i, x: D.x[i] - X, y: D.y[i] - e.h, z: D.z[i] - Z, X: Math.cos(a) * w, Y: -.15 + (k / 9 | 0) * .35, Z: Math.sin(a) * w }; }); snd.clank(); e.s0 = 2; e.T = .35; } }
  else if (e.s0 === 2) { e.h += 4 * q * dt; if (e.T < 0 && e.h > 2.8) e.s0 = 3; }
  else if (e.s0 === 3) { if (aim(e.out, 1.5)) { for (const f of e.load) { letGo(f.i); tg[f.i] = 1; } e.load = []; e.s0 = 0; e.T = .3; } }
  for (const f of e.load) { if (D.held[f.i] !== 201) continue; const k = Math.min(1, dt * 7); f.x += (f.X - f.x) * k; f.y += (f.Y - f.y) * k; f.z += (f.Z - f.z) * k; D.x[f.i] = D.ox[f.i] = X + f.x; D.y[f.i] = D.oy[f.i] = e.h + f.y; D.z[f.i] = D.oz[f.i] = Z + f.z; D.dirty[f.i] = 1; }
}
// ダンプ積み場: いっぱいになったら走り去り、空で戻ってくる
function lorry(e, dt, D) {
  e.q = e.q || []; const cap = 90 * quick(); if (e.st === 'here') { let k = 0; for (const i of new Set(e.q)) { if (!D.alive[i] || ++k > 6) continue; Play.sell(i, 1.3); if (Math.random() < .3) dust.add(D.x[i], .5, D.z[i], 1, .25, 1, 0, .6, 0); Play.eat(i); e.n++; e.act = 1; } if (k) snd.gulp(.2); e.idle = k ? 0 : (e.idle || 0) + dt; if (e.n >= cap || (e.idle > 14 && e.n > 12)) { e.st = 'out'; e.d = 0; e.v = 0; } }
  else { e.v = Math.min(11, (e.v || 0) + 7 * dt); e.d += e.v * dt; if (e.st === 'out' && e.d > 24) { e.st = 'in'; e.d = 0; e.n = 0; e.v = 9; } else if (e.st === 'in') { const L = 24 - e.d; e.v = Math.min(10, Math.sqrt(Math.max(0, L) * 7) + .3); if (L < .1) { e.st = 'here'; e.idle = 0; } } } e.q.length = 0;
}
const on_ = (x, z) => { const e = at(idx(x), idx(z)); return !!e && ((flowing(e) && e.live) || e.t === 'dump'); };
const nearLive = (x, z, R) => ents.some(e => ((flowing(e) && e.live) || e.t === 'dump') && Math.hypot(ctr(e.x, e.s) - x, ctr(e.z, e.s) - z) < R + 1);
let trunkOn = false; Play.env.line = { solids, collide, step, on: on_, near: nearLive, forget(i) { rk[i] = tg[i] = gt[i] = 0; }, sold(i, y) { if (tg[i]) { win.n++; win.y += y; } }, trunk: () => trunkOn ? 1.2 : 1, busy: () => ents.some(e => e.live && e.t !== 'dump') };

// ================= 見た目 =================
const root = new THREE.Group(); scene.add(root); let stat = null, top = null, dead = null; const models = new Map(), sheets = {};
const board = (t, c) => sheets[t] || (sheets[t] = new THREE.MeshStandardMaterial({ map: label(t, 512, 120, '#e9e4d2', c, '900 78px "Hiragino Sans","Noto Sans JP","Yu Gothic",sans-serif'), roughness: .7 }));
export function build(t) {
  const g = new THREE.Group(), { V, CY, tube, EX, add } = kit(M, g), { paint, green, dark, steel, worn, hazard, rubber, red, lamp } = M, an = {}, keep = [], part = (fn, x, y, z, p = g) => { const q = new THREE.Group(); q.position.set(x, y, z); p.add(q); fn(q); mergeStatic(q); keep.push(q); return q; };
  if (LINE[t].gate) {
    const c = t === 'crush' ? green : t === 'mag' ? paint : steel; for (const s of [-1, 1]) { V(1.1, 2.0, .16, c, 0, 1.0, s * .98, g, .02); V(1.3, .12, .3, dark, 0, .06, s * .98); for (const x of [-.42, .42]) V(.1, 2.0, .24, c, x, 1.0, s * .98); } V(1.5, .8, 2.2, c, 0, 2.1, 0, g, .06); V(1.55, .07, 2.24, hazard, 0, 1.74, 0, g, .01);
    if (t === 'crush') { an.roll = [-1, 1].map(s => part(q => { CY(.3, .3, 1.5, steel, 0, 0, 0, q, 'z', 16); for (let i = 0; i < 24; i++) { const a = i * 1.05, o = V(.1, .16, .12, worn, Math.cos(a) * .33, Math.sin(a) * .33, -.65 + (i % 8) * .185, q, .02); o.rotation.z = a; } }, s * .36, 1.42, 0)); V(.7, .5, .7, dark, 0, 2.7, .5, g, .04); CY(.24, .24, .6, paint, 0, 2.7, -.5, g, 'z', 16); }
    if (t === 'mag') { V(1.0, .4, 1.5, dark, 0, 1.5, 0, g, .05); for (let i = 0; i < 6; i++) CY(.52, .52, .1, M.rust, 0, 2.62 + i * .1, 0, g, 'y', 20); CY(.3, .3, .75, steel, 0, 2.8, 0, g, 'y', 14); }
    if (t === 'scan') { for (let i = 0; i < 5; i++) V(.05, .05, 1.5, lamp, -.4 + i * .2, 1.68, 0, g, .01); V(.5, .4, .9, dark, 0, 2.7, 0, g, .04); CY(.03, .03, .9, dark, .3, 3.1, .3, g, 'y', 8); }
    const sg = new THREE.Mesh(new THREE.PlaneGeometry(1.6, .38), board({ crush: '破 砕', mag: '磁 選', scan: '選 別' }[t], t === 'scan' ? '#1f4a63' : '#27483a')); sg.position.set(0, 2.15, 1.12); g.add(sg); keep.push(sg);
  } else if (t === 'rake') {   // 前(+x)が出口
    EX([[-2.0, 0], [2.05, 0], [2.05, .1], [-1.7, .16], [-2.0, .03]], 4.0, worn, g, .01); for (const s of [-1, 1]) V(3.0, .22, .12, green, .5, .16, s * 1.98, g, .02); an.arm = [-1, 1].map(s => part(q => { CY(.34, .4, .3, paint, 0, .12, 0, q, 'y', 18); for (let k = 0; k < 4; k++) { const a = k * 1.571, o = new THREE.Group(); o.rotation.y = a; q.add(o); EX([[.2, -.12], [1.15, -.1], [1.42, .18], [1.3, .3], [1.0, .1], [.2, .12]], .2, steel, o, .02).rotation.x = -Math.PI / 2; } CY(.2, .2, .12, steel, 0, .34, 0, q, 'y', 12); }, -.35, .16, s * 1.0)); V(.8, .5, 1.0, paint, 1.2, .42, -1.75, g, .05); CY(.12, .12, .5, dark, 1.2, .8, -1.75, g, 'y', 12);
  } else if (t === 'crane') {
    V(2.4, .3, 2.4, M.conc, 0, .15, 0, g, .04); V(1.7, .4, 1.7, dark, 0, .5, 0, g, .05); CY(.42, .5, 2.6, paint, 0, 1.9, 0, g, 'y', 20); for (let i = 0; i < 8; i++) V(.4, .03, .05, steel, .5, .9 + i * .28, 0, g, .006);
    const H = an.head = new THREE.Group(); H.position.y = 3.3; g.add(H); keep.push(H); part(q => { CY(.62, .62, .25, steel, 0, 0, 0, q, 'y', 22); V(1.6, .9, 1.3, paint, -.7, .55, 0, q, .06); V(.8, .7, 1.4, dark, -1.9, .5, 0, q, .05); for (const s of [-1, 1]) { V(10.2, .16, .14, paint, 5.0, 1.0, s * .34, q, .02); V(10.2, .1, .1, paint, 5.0, .55, s * .34, q, .015); for (let i = 0; i < 12; i++) V(.06, .48, .06, paint, .4 + i * .85, .78, s * .34, q, .01).rotation.z = i & 1 ? .7 : -.7; } V(.2, .6, .9, hazard, 10.1, .8, 0, q, .02); CY(.05, .05, 1.2, dark, -.6, 1.6, 0, q, 'y', 8); tube([[-.6, 2.2, 0], [3.5, 1.5, 0], [7.5, 1.06, 0]], .03, dark, q, 10); }, 0, 0, 0, H);
    an.car = part(q => { V(.8, .3, 1.0, dark, 0, .45, 0, q, .03); for (const s of [-1, 1]) CY(.12, .12, .1, steel, 0, .5, s * .45, q, 'z', 12); }, 5, 0, 0, H); an.rope = part(q => { CY(.03, .03, 1, dark, 0, -.5, .1, q, 'y', 6); CY(.03, .03, 1, dark, 0, -.5, -.1, q, 'y', 6); }, 5, .3, 0, H);
    an.claw = part(q => { CY(.26, .32, .5, dark, 0, .75, 0, q, 'y', 16); CY(.4, .4, .14, steel, 0, .5, 0, q, 'y', 18); for (let k = 0; k < 6; k++) { const a = k * 1.047, c = Math.cos(a), s = Math.sin(a); tube([[c * .32, .5, s * .32], [c * .85, .25, s * .85], [c * .85, -.2, s * .85], [c * .35, -.55, s * .35]], .07, worn, q, 10); } }, 5, -2, 0, H);
  } else if (t === 'dump') {   // 前(+x)が敷地の外。ホッパーから上がって荷台へ
    V(4.1, .1, 4.1, worn, 0, .03, 0, g, .02); for (const s of [-1, 1]) V(4.2, .07, .2, hazard, 0, .06, s * 2.0, g, .01); V(.2, .07, 4.2, hazard, -2.0, .06, 0, g, .01); CY(.9, .9, .06, dark, 0, .08, 0, g, 'y', 24); for (let i = 0; i < 5; i++) V(1.5, .05, .06, steel, 0, .13, -.5 + i * .25, g, .008);
    const a = Math.atan2(2.6, 3.2), l = Math.hypot(2.6, 3.2); for (const s of [-1, 1]) V(l, .34, .09, green, 1.75, 1.55, s * .62, g, .02).rotation.z = a; V(l, .07, 1.15, rubber, 1.75, 1.6, 0, g, .01).rotation.z = a; for (let i = 0; i < 7; i++) V(.06, .1, 1.1, dark, .35 + i * .45, .5 + i * .366, 0, g, .01).rotation.z = a; for (const s of [-1, 1]) V(.14, 2.5, .14, dark, 2.4, 1.25, s * .68); V(1.1, .6, 1.2, green, .35, .4, 0, g, .04); V(.7, .5, 1.3, green, 3.4, 2.75, 0, g, .04); const sg = new THREE.Mesh(new THREE.PlaneGeometry(1.8, .42), board('処 理 場 行', '#27483a')); sg.position.set(-1.9, 1.7, -1.7); sg.rotation.y = -Math.PI / 2; g.add(sg); keep.push(sg); V(.08, 1.7, .08, dark, -1.86, .85, -1.7);
  }
  mergeStatic(g, keep); return { g, an };
}
const lampOn = new THREE.MeshBasicMaterial({ color: 0xffc36a }); void lampOn; void NY; void chamfer;
function rebuild() {
  built = rev; for (const [e, m] of models) if (!ents.includes(e)) { root.remove(m.g); if (m.T) root.remove(m.T.root); models.delete(e); }
  for (const e of ents) if (e.t !== 'belt' && !models.has(e)) { const m = build(e.t); m.g.position.set(ctr(e.x, e.s), 0, ctr(e.z, e.s)); if (e.t === 'dump') m.T = new Truck(M, root, M.green); root.add(m.g); models.set(e, m); } for (const [e, m] of models) if (e.t !== 'crane') m.g.rotation.y = -e.r * Math.PI / 2;
  for (const q of [stat, top, dead]) if (q) { root.remove(q); q.traverse(k => k.geometry && k.geometry.dispose()); } stat = new THREE.Group(); const P = [[], []], U = [[], []], I = [[], []], box = (w, h, d, m, x, y, z, ry = 0) => { const q = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), m); q.position.set(x, y, z); q.rotation.y = ry; q.castShadow = q.receiveShadow = true; stat.add(q); };
  for (const e of ents) if (flowing(e)) {
    const x = ctr(e.x), z = ctr(e.z), k = e.live ? 0 : 1, w = .86, from = (r) => { const q = at(e.x - DX[r], e.z - DZ[r]); return q && flowing(q) && q.r === r; }; let ext = ahead(e) === 'pit' ? Math.max(0, pit.dist(x, z) - TS / 2 + .35) : 0; const l0 = -TS / 2 - (from(e.r) ? 0 : 0), l1 = TS / 2 + ext, c = P[k].length / 3;
    for (const [a, s] of [[l0, -1], [l0, 1], [l1, -1], [l1, 1]]) { P[k].push(x + DX[e.r] * a - DZ[e.r] * s * w, .115, z + DZ[e.r] * a + DX[e.r] * s * w); U[k].push((a + TS / 2) / TS); } I[k].push(c, c + 1, c + 2, c + 1, c + 3, c + 2);
    const ry = -e.r * Math.PI / 2, len = l1 - l0, mx = (l0 + l1) / 2; for (const s of [-1, 1]) { const side2 = (e.r + (s > 0 ? 1 : 3)) & 3, q = at(e.x + DX[side2], e.z + DZ[side2]), into = q && ((flowing(q) && q.r === ((side2 + 2) & 3)) || (q.t === 'rake' && q.r === ((side2 + 2) & 3))); if (into) continue; box(len, .17, .1, e.live ? M.green : M.rust, x + DX[e.r] * mx - DZ[e.r] * s * .93, .085, z + DZ[e.r] * mx + DX[e.r] * s * .93, ry); } box(len, .06, 1.8, M.dark, x + DX[e.r] * mx, .04, z + DZ[e.r] * mx, ry);
  }
  mergeStatic(stat); root.add(stat); const mk = (k, mat) => { if (!I[k].length) return null; const g = new THREE.BufferGeometry(), n = P[k].length / 3; g.setAttribute('position', new THREE.Float32BufferAttribute(P[k], 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(Array.from({ length: n * 3 }, (_, i) => i % 3 === 1 ? 1 : 0), 3)); g.setAttribute('aU', new THREE.Float32BufferAttribute(U[k], 1)); g.setIndex(I[k]); const m = new THREE.Mesh(g, mat); m.receiveShadow = true; m.frustumCulled = false; root.add(m); return m; }; top = mk(0, Fac.beltMat); dead = mk(1, deadMat);
}
const deadMat = new THREE.MeshStandardMaterial({ color: 0x3a2320, roughness: .95 });
function draw(dt, time) {
  root.visible = id >= 0 && !(Play.G.done && !(Play.G.shut > 0)); if (!root.visible) return; if (built !== rev) rebuild();
  for (const [e, m] of models) {
    const a = m.an; e.act = Math.max(0, (e.act || 0) - dt * 1.5); e.spin += dt * (e.live ? 1 + e.act * 3 : 0) * quick(); if (a.roll) { a.roll[0].rotation.z = -e.spin * 2; a.roll[1].rotation.z = e.spin * 2; if (e.act > .9 && Math.random() < .2) dust.add(ctr(e.x), 1.2, ctr(e.z), rand(.7, 1.3), .25, 1, 0, .5, 0); } if (a.arm) { a.arm[0].rotation.y = -e.spin * 1.6; a.arm[1].rotation.y = e.spin * 1.6 + .78; }
    if (a.head) { a.head.rotation.y = e.yaw; a.car.position.x = a.rope.position.x = a.claw.position.x = e.rad; const y = e.h - 3.3; a.claw.position.y = y; a.rope.scale.y = Math.max(.05, .3 - y - .9); }
    if (m.T) { const s = e.r, o2 = 19.95, c = [ctr(e.x, 2), ctr(e.z, 2)], d = e.st === 'here' ? 0 : e.st === 'out' ? e.d : -(24 - e.d), X = s & 1 ? c[0] + d : DX[s] * o2, Z = s & 1 ? DZ[s] * o2 : c[1] + d, k = .82; m.T.setFill(e.st === 'in' ? 0 : clamp(e.n / (90 * quick()), 0, 1)); m.T.root.visible = Math.abs(d) < 23.5; m.T.place(X + (s & 1 ? 1.0 : 0), 0, Z + (s & 1 ? 0 : 1.0), s & 1 ? 0 : -Math.PI / 2, k, e.st === 'here' ? 0 : (e.v || 0) * dt); }
  }
  if (ghost) ghost.position.y = .02 + Math.sin(time * 5) * .03;
}

// ---------- 幹線コンベア: 回収口から、いちばん近い自分の工場まで高架でつなぐ ----------
let tk = null, tkey = '', lumps = null, path = null; const o3 = new THREE.Object3D();
function trunk(dt) {
  const q = id >= 0 ? SITES[id] : null; let f = null; if (q && gear('trunk') && lotOf(id).st === 'ruin') for (const s of SITES) if (lotOf(s.id).st === 'fac' && s.id !== id) { const d = Math.hypot(s.x - q.x, s.z - q.z); if (!f || d < f.d) f = { d, s }; } trunkOn = !!f; const key = f ? id + '>' + f.s.id : ''; if (key !== tkey) {
    tkey = key; if (tk) { World.W.remove(tk); tk.traverse(k => k.geometry && k.geometry.dispose()); tk = null; } if (!f) return; const R = World.route(id, f.s.id, 7), P = [[q.x + (pit.x + 9) * q.u, q.z + pit.z * q.u], ...R.slice(1), [f.s.x, f.s.z]], g = tk = new THREE.Group(); path = [0]; const y = p => World.ground(p[0], p[1]) + 6.2; let py = P.map(y);
    for (let i = 1; i < P.length; i++) { const a = P[i - 1], b = P[i], l = Math.hypot(b[0] - a[0], b[1] - a[1]) || .1, ry = -Math.atan2(b[1] - a[1], b[0] - a[0]), n = Math.max(1, Math.ceil(l / 14)); path.push(path[i - 1] + l); for (let k = 0; k < n; k++) { const t0 = k / n, t1 = (k + 1) / n, h0 = py[i - 1] + (py[i] - py[i - 1]) * t0, h1 = py[i - 1] + (py[i] - py[i - 1]) * t1, x = a[0] + (b[0] - a[0]) * (t0 + t1) / 2, z = a[1] + (b[1] - a[1]) * (t0 + t1) / 2, L = Math.hypot(l / n, h1 - h0) + .3, put2 = (w, h, d, m, dy, s = 0) => { const o = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), m); o.position.set(x + Math.sin(ry) * s, (h0 + h1) / 2 + dy, z + Math.cos(ry) * s); o.rotation.set(0, ry, Math.atan2(h1 - h0, l / n), 'YXZ'); o.castShadow = true; g.add(o); }; put2(L, .14, 1.7, M.rubber, 0); for (const s of [-1, 1]) { put2(L, .7, .12, M.green, .05, s * .92); put2(L, .06, .06, M.hazard, 1.0, s * 1.1); } const gy = World.ground(x, z), H = (h0 + h1) / 2 - gy; if (g.px === undefined || Math.hypot(x - g.px, z - g.pz) > 11) for (const s of [-1, 1]) { const o = new THREE.Mesh(new THREE.BoxGeometry(.32, H, .32), M.dark); o.position.set(x + Math.sin(ry) * s, gy + H / 2, z + Math.cos(ry) * s); o.castShadow = true; g.add(o); g.px = x; g.pz = z; } } }
    mergeStatic(g); path.P = P; path.y = py; lumps = new THREE.InstancedMesh(new THREE.IcosahedronGeometry(.42, 0), M.conc, 260); lumps.frustumCulled = false; lumps.castShadow = true; g.add(lumps); World.W.add(g); lumps.t = 0; g.updateMatrixWorld(true);
  }
  if (!tk) return; const L = path[path.length - 1], n = Math.min(260, Math.floor(L / 2.6)), run = clamp((lumps.run || 0) + (pit.active > .05 ? dt * .5 : -dt * .06), 0, 1); lumps.run = run; lumps.t += dt * 5; lumps.count = Math.round(n * run); for (let i = 0, s = 1; i < lumps.count; i++) { const d = (i * 2.6 + lumps.t) % L; while (s < path.length - 1 && path[s] < d) s++; if (path[s - 1] > d) { s = 1; while (path[s] < d) s++; } const t = (d - path[s - 1]) / (path[s] - path[s - 1]), a = path.P[s - 1], b = path.P[s]; o3.position.set(a[0] + (b[0] - a[0]) * t + (i % 3 - 1) * .3, path.y[s - 1] + (path.y[s] - path.y[s - 1]) * t + .36, a[1] + (b[1] - a[1]) * t + (i % 5 - 2) * .15); o3.rotation.set(i, i * 2, 0); o3.updateMatrix(); lumps.setMatrixAt(i, o3.matrix); } lumps.instanceMatrix.needsUpdate = true;
}
export function update(dt, time) { draw(dt, time); trunk(dt); }

// ================= 敷地の出入り =================
function reset() { hist = []; rec = null; for (const e of ents) if (e.load) for (const f of e.load) letGo(f.i); ents = []; grid.fill(null); rk.fill(0); tg.fill(0); gt.fill(0); solids.length = 0; win.rn = win.ry = win.n = win.y = 0; rev++; }
on('site', i => { reset(); id = i; const l = lotOf(i); if (l.st !== 'ruin') return; survey(); for (const [t, x, z, r] of l.line || []) if (LINE[t]) { const F = LINE[t]; let ok = true; for (let a = 0; a < F.s; a++) for (let b = 0; b < F.s; b++) if (!inside(x + a, z + b) || at(x + a, z + b)) ok = false; if (ok) { const g = F.gate; if (g) { const e = { t, x, z, r, s: 1, spin: 0 }; grid[x + z * N] = e; ents.push(e); } else put(t, x, z, r, true); } } rev++; link(); });
const refund = () => ents.reduce((s, e) => s + cost(e.t) + (LINE[e.t].gate ? cost('belt') : 0), 0);
on('clear', () => { if (!ents.length) return; const v = refund(); earn(v, 0, 0, 'sell'); delete lotOf(id).line; touch(); setTimeout(() => { reset(); say(`ラインの設備を回収しました。<b>${yenS(v)}</b> が戻りました`, 6); }, 2300); });
export const count = () => ents.length, value = refund, cells = () => ents;

// ================= 敷く =================
const focus = { x: 0, z: 0 }, ray = new THREE.Raycaster(), v2 = new THREE.Vector2(), ptr = new Map(); let one = null, ghost = null, net = null;
export const active = () => open;
export function enter() { open = true; survey(); view.yaw = 0; focus.x = 0; focus.z = 1.5; view.glide = 1.4; setMode(null); showNet(); hud(); say(ents.length ? '壊した所まで、ラインを<b>のばせます</b>' : '<b>おまかせ配線</b>なら、瓦礫の多い所から回収口まで一度につながります', 6); }
export function leave() { open = false; setMode(null); if (net) { root.remove(net); net = null; } view.glide = 1.4; $('pal').innerHTML = $('fbar').innerHTML = ''; flush(true); }
function showNet() { if (net) root.remove(net); const P = [], C = []; for (let z = 0; z < N; z++) for (let x = 0; x < N; x++) { const s = shut[x + z * N]; if (s === 2) continue; const a = O + x * TS + .06, b = O + z * TS + .06, w = TS - .12, y = .06, c = s ? [.75, .2, .12] : [.95, .9, .8]; for (const [p, q] of [[0, 0], [0, 1], [1, 0], [1, 0], [0, 1], [1, 1]]) { P.push(a + p * w, s ? .1 : y, b + q * w); C.push(...c, s ? .3 : .13); } } const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(C, 4)); net = new THREE.Mesh(g, new THREE.MeshBasicMaterial({ vertexColors: true, transparent: true, depthWrite: false })); net.renderOrder = 6; root.add(net); }
export function cam(dt) { if (open && (fr2 = (fr2 + 1) % 45) === 0) { const k = shut.join(''); survey(); if (shut.join('') !== k) showNet(); } view.base = 1.0; view.floor = null; look(dt || .016, focus.x, .6, focus.z, 40, 0, 0, true); view.trauma = 0; } let fr2 = 0;
const ground = (px, py) => { v2.set(px / view.w * 2 - 1, 1 - py / view.h * 2); ray.setFromCamera(v2, camera); const a = ray.ray.origin, d = ray.ray.direction, t = -a.y / d.y; return [a.x + d.x * t, a.z + d.z * t]; }, tile = (px, py, s = 1) => { const [x, z] = ground(px, py); return [Math.floor((x - O) / TS - (s - 1) / 2), Math.floor((z - O) / TS - (s - 1) / 2)]; };
const gMat = new THREE.MeshBasicMaterial({ color: 0xffc93c, transparent: true, opacity: .45, depthWrite: false }), arrow = new THREE.Shape([[-.9, -.28], [.2, -.28], [.2, -.7], [1.0, 0], [.2, .7], [.2, .28], [-.9, .28]].map(q => new THREE.Vector2(...q)));
function setMode(t) { mode = t; sel = null; if (ghost) { root.remove(ghost); ghost = null; } if (t && t !== 'belt') { const F = LINE[t], s = F.s * TS; ghost = new THREE.Group(); const p = new THREE.Mesh(new THREE.BoxGeometry(s - .1, 1.4, s - .1), gMat.clone()); p.position.y = .72; ghost.add(p); if (t === 'rake' || t === 'crane') { const c = new THREE.Mesh(new THREE.RingGeometry(t === 'rake' ? 6.0 : 9.3, t === 'rake' ? 6.2 : 9.6, 48).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: 0xffd35c, side: THREE.DoubleSide, transparent: true, opacity: .8, depthTest: false })); c.position.y = .2; ghost.add(c); } const a = new THREE.Mesh(new THREE.ShapeGeometry(arrow).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: 0x1d1a14, side: THREE.DoubleSide, depthTest: false })); a.position.y = 1.5; a.scale.setScalar(F.s === 1 ? .7 : 1.4); a.renderOrder = 9; a.visible = t !== 'crane' && !F.gate; ghost.add(a); ghost.u = { p, x: 0, z: 0, r: 0 }; root.add(ghost); const c = F.gate ? ents.find(e => e.t === 'belt') : null; moveGhost(...(c ? [c.x, c.z] : [idx(focus.x) - 1, idx(focus.z)])); } bar(); palette(); }
function moveGhost(x, z) { const u = ghost.u, F = LINE[mode]; x = clamp(x, 0, N - F.s); z = clamp(z, 0, N - F.s); if (F.edge) { const d = [N - 2 - x, N - 2 - z, x, z], k = d.indexOf(Math.min(...d)); if (k === 0) x = N - 2; else if (k === 1) z = N - 2; else if (k === 2) x = 0; else z = 0; u.r = side(x, z); } u.x = x; u.z = z; ghost.position.set(ctr(x, F.s), 0, ctr(z, F.s)); ghost.rotation.y = -u.r * Math.PI / 2; u.p.material.color.setHex(can(mode, x, z) ? 0xffc93c : 0xe0523a); bar(); }
export const touchIn = {
  down(e) { ptr.set(e.pointerId, { x: e.clientX, y: e.clientY }); one = ptr.size === 1 ? { id: e.pointerId, far: 0, last: mode === 'belt' ? tile(e.clientX, e.clientY) : null } : null; if (one && mode === 'belt') { rec = rec || []; lay(one.last, null); } },
  move(e) {
    const p = ptr.get(e.pointerId); if (!p) return; const dx = e.clientX - p.x, dy = e.clientY - p.y; if (ptr.size >= 2) { const q = [...ptr.entries()].find(a => a[0] !== e.pointerId)[1], a0 = Math.atan2(p.y - q.y, p.x - q.x), l0 = Math.hypot(p.x - q.x, p.y - q.y); p.x = e.clientX; p.y = e.clientY; view.yaw += wrap(Math.atan2(p.y - q.y, p.x - q.x) - a0); view.zoom = clamp(view.zoom * l0 / Math.max(20, Math.hypot(p.x - q.x, p.y - q.y)), .35, 1.6); saveZoom(); return; }
    const A = ground(p.x, p.y), B = ground(e.clientX, e.clientY); p.x = e.clientX; p.y = e.clientY; if (!one) return; one.far += Math.hypot(dx, dy);
    if (mode === 'belt') { const t = tile(p.x, p.y); while (t[0] !== one.last[0] || t[1] !== one.last[1]) { const l = one.last, ax = t[0] - l[0], az = t[1] - l[1], n = Math.abs(ax) >= Math.abs(az) ? [l[0] + Math.sign(ax), l[1]] : [l[0], l[1] + Math.sign(az)]; lay(l, n); one.last = n; } return; }
    if (ghost && one.far > 8) { moveGhost(...tile(p.x, p.y, LINE[mode].s)); return; } if (one.far > 6) { focus.x = clamp(focus.x + A[0] - B[0], -17, 17); focus.z = clamp(focus.z + A[1] - B[1], -17, 20); }
  },
  up(e) { ptr.delete(e.pointerId); if (!one || one.id !== e.pointerId) return; if (one.far < 9 && mode !== 'belt') { const t = tile(e.clientX, e.clientY, ghost ? LINE[mode].s : 1); if (ghost) moveGhost(...t); else { sel = at(...t); snd.tick(); bar(); } } one = null; if (mode === 'belt') { hud(); if (!ptr.size) stroke(); } }, clear() { ptr.clear(); one = null; stroke(); }, get n() { return ptr.size; },
};
function lay(a, b) {
  const r = b ? (b[0] > a[0] ? 0 : b[0] < a[0] ? 2 : b[1] > a[1] ? 1 : 3) : (one && one.dir) ?? 0, one2 = (x, z, d) => { const q = at(x, z); if (q) { if (flowing(q) && b && q.r !== d && one && one.was !== q) { q.r = d; changed(); } return; } if (!free(x, z)) return; if (!pay(cost('belt'))) { say('お金が足りません', 2); return; } put('belt', x, z, d); snd.clank(); }; if (one) one.dir = r; one2(a[0], a[1], r); if (b && !sinkTile(...b)) { const q = at(...b); if (!q) one2(b[0], b[1], r); }
}
// ---------- おまかせ配線: 瓦礫と建物の多い所を選び、回収口か今あるラインまで最短でつなぐ ----------
function plan() {
  const D = Play.D, C = Play.C, heat = new Float32Array(N * N), add = (x, z, v) => { const a = idx(x), b = idx(z); for (let j = -2; j <= 2; j++) for (let i = -2; i <= 2; i++) if (inside(a + i, b + j)) heat[a + i + (b + j) * N] += v / (1 + Math.hypot(i, j)); }; for (let i = 0; i < D.hi; i++) if (D.alive[i] && !D.held[i]) add(D.x[i], D.z[i], 1); for (let i = 0; i < C.n; i++) if (C.state[i] === 1 && C.gy[i] < 8) add(C.x[i], C.z[i], .5);
  for (const e of ents) if (e.t === 'rake' || flowing(e)) { const R = e.t === 'rake' ? 3 : 1; for (let j = -R; j <= R; j++) for (let i = -R; i <= R; i++) if (inside(e.x + i, e.z + j)) heat[e.x + i + (e.z + j) * N] *= e.t === 'rake' ? .5 : .7; }
  const dist = new Int16Array(N * N).fill(-1), dir = new Int8Array(N * N), Q = []; for (let z = 0; z < N; z++) for (let x = 0; x < N; x++) if (free(x, z)) for (let r = 0; r < 4; r++) { const X = x + DX[r], Z = z + DZ[r], q = at(X, Z); if (sinkTile(X, Z) || (q && ((flowing(q) && q.live && q.r !== ((r + 2) & 3)) || q.t === 'dump'))) { dist[x + z * N] = 1; dir[x + z * N] = r; Q.push([x, z]); break; } }
  for (let h = 0; h < Q.length; h++) { const [x, z] = Q[h]; for (let r = 0; r < 4; r++) { const X = x - DX[r], Z = z - DZ[r]; if (free(X, Z) && dist[X + Z * N] < 0) { dist[X + Z * N] = dist[x + z * N] + 1; dir[X + Z * N] = r; Q.push([X, Z]); } } }
  let best = null, bv = 6; for (const [x, z] of Q) { const v = heat[x + z * N] / (4 + dist[x + z * N] * .22); if (v > bv * .1 && (!best || v > best.v)) best = { v, x, z }; } if (!best) return null; const L = []; let { x, z } = best; for (let k = 0; k < 90 && free(x, z); k++) { const r = dir[x + z * N]; L.push(['belt', x, z, r]); const done = dist[x + z * N] === 1; x += DX[r]; z += DZ[r]; if (done) break; }
  const used = new Set(L.map(q => q[1] + ',' + q[2])); let rake = null, rv = -1; for (let r = 0; r < 4; r++) for (const [sx, sz] of [[0, 0], [0, 1]]) { const [bx, bz] = [best.x, best.z], X = r === 0 ? bx - 2 : r === 2 ? bx + 1 : bx - sx - sz, Z = r === 1 ? bz - 2 : r === 3 ? bz + 1 : bz - sx - sz; let ok = L[0][3] !== ((r + 2) & 3), h = 0; for (let a = 0; a < 2; a++) for (let b = 0; b < 2; b++) if (!free(X + a, Z + b) || used.has((X + a) + ',' + (Z + b))) ok = false; else h += heat[X + a + (Z + b) * N]; if (ok && h > rv) { rv = h; rake = ['rake', X, Z, r]; } }
  return { L, rake };
}
let plans = null; const bill = p => p ? p.L.length * cost('belt') + (p.rake ? cost('rake') : 0) : 0;
function auto() { survey(); let p = plan(); if (!p) { say('いま届く所には、もう瓦礫がありません。壊してから<b>のばして</b>ください', 4); return; } if (p.rake && SV.yen < bill(p)) p = { L: p.L, rake: null }; if (!pay(bill(p))) { snd.impact(.3); say(`あと <b>${yenS(bill(p) - SV.yen)}</b> 足りません`, 2.5); return; } act(() => { for (const q of p.L) put(...q, true); if (p.rake) put(...p.rake, true); }); changed(); snd.buy(); setMode(null); hud(); say(p.rake ? 'つながりました。<b>かき込み機</b>が周りの瓦礫を集めます' : 'つながりました。瓦礫を<b>ベルトに押し込む</b>と、勝手に流れます', 6); emit('lined'); }
function palette() { if (!open) return; plans = plan(); const b = (k, im, n, c, s) => `<button data-k="${k}" class="${s ? 'sel' : ''}"><img src="assets/${im}.webp" alt="">${n}<span class="num">${yenS(c)}</span></button>`, y = $('pal').scrollLeft, sp = GEAR.find(g => g.id === 'speed'), n = gear('speed'); $('pal').innerHTML = (plans ? b('+auto', 'f_plan', 'おまかせ配線', bill(plans)) : '') + Object.entries(LINE).map(([k, f]) => b(k, k === 'belt' ? 'f_belt' : 'l_' + k, f.name, cost(k), mode === k)).join('') + (n < sp.max ? b('+speed', 'f_tier', `高速化 ${n + 1}`, sp.price[n]) : ''); $('pal').scrollLeft = y; hud(); }
$('pal').addEventListener('click', e => { if (!open) return; const b = e.target.closest('button'); if (!b) return; snd.start(); snd.tick(); const k = b.dataset.k; if (k === '+auto') { auto(); return; } if (k === '+speed') { emit('buygear', 'speed'); palette(); return; } if (LINE[k].gate && !ents.some(q => q.t === 'belt')) { say('先に<b>コンベア</b>を敷いてください', 3); return; } setMode(mode === k ? null : k); if (mode) say(`<b>${LINE[k].name}</b>　${LINE[k].text}`, 6); });
function bar() {
  const f = $('fbar'); if (!open) return; if (mode === 'belt') { f.innerHTML = '<button class="btn go" data-a="done">できあがり</button>'; return; } if (mode) { const u = ghost.u, F = LINE[mode], ok = can(mode, u.x, u.z); f.innerHTML = `${F.edge || F.gate || mode === 'crane' ? '' : '<button class="btn" data-a="turn">回す</button>'}<button class="btn ${ok && SV.yen >= cost(mode) ? 'go' : 'no'}" data-a="put">ここに置く<span class="num">${yenS(cost(mode))}</span></button><button class="btn" data-a="done">やめる</button>`; return; }
  const bg = 'style="background:rgba(70,66,56,.95)"'; if (sel) { f.innerHTML = `<span class="btn" style="background:rgba(24,23,20,.9)">${LINE[sel.t].name}</span>${LINE[sel.t].edge || sel.t === 'crane' ? '' : `<button class="btn" data-a="rot" ${bg}>回す</button>`}<button class="btn" data-a="del" ${bg}>撤去<span class="num">+${yenS(cost(sel.t))}</span></button>`; return; } const last = hist[hist.length - 1], uv = last ? last.reduce((s, e) => s + (ents.includes(e) ? cost(e.t) : 0), 0) : 0; f.innerHTML = (last ? `<button class="btn" data-a="undo" ${bg}>ひとつ戻す<span class="num">+${yenS(uv)}</span></button>` : '') + (ents.length ? `<button class="btn" data-a="clearall" ${bg}>ぜんぶ撤去<span class="num">+${yenS(refund())}</span></button>` : '');
}
$('fbar').addEventListener('click', e => { if (!open) return; const b = e.target.closest('button'); if (!b) return; snd.start(); const a = b.dataset.a; if (a === 'done') { snd.tick(); setMode(null); } if (a === 'turn') { snd.tick(); ghost.u.r = (ghost.u.r + 1) & 3; moveGhost(ghost.u.x, ghost.u.z); } if (a === 'put') { const u = ghost.u; survey(); if (!can(mode, u.x, u.z)) { snd.impact(.3); say(LINE[mode].gate ? '<b>コンベアの上</b>に置けます' : LINE[mode].edge ? '敷地の<b>端の空き</b>に置けます' : 'ここには置けません', 2.5); return; } if (!pay(cost(mode))) { snd.impact(.3); say(`あと <b>${yenS(cost(mode) - SV.yen)}</b> 足りません`, 2.5); return; } const n = act(() => put(mode, u.x, u.z, u.r)); snd.metal(.7); snd.stamp(); if (mode === 'rake' && !n.live) say('矢印の先に<b>コンベア</b>をつないでください', 4); setMode(null); flush(); } if (a === 'undo') { undo(); } if (a === 'clearall') { snd.tick(); clearAll(); } if (a === 'rot' && sel) { snd.clank(); sel.r = (sel.r + 1) & 3; changed(); } if (a === 'del' && sel) { const g = LINE[sel.t].gate, { x, z, r } = sel; earn(cost(sel.t), 0, 0, 'sell'); drop(sel); if (g) put('belt', x, z, r, true); sel = null; changed(); snd.metal(.5); bar(); } palette(); });
export function hud() { if (!open) return; const off = ents.filter(e => flowing(e) && !e.live).length; $('fst').innerHTML = `<div><i>ラインの稼ぎ</i><br><span class="num">${yenS(win.ry)}</span><i>/分</i></div><div><i>流れた瓦礫</i> ${Math.round(win.rn)}個/分</div><div><i>残りの瓦礫</i> ${Play.D.count}個</div>${off ? `<div style="color:#ff9d7a">つながっていない ${off}マス</div>` : ''}`; for (const b of $('pal').children) { const k = b.dataset.k, c = k === '+auto' ? bill(plans) : k === '+speed' ? GEAR.find(g => g.id === 'speed').price[gear('speed')] : cost(k); b.style.opacity = SV.yen >= c ? 1 : .55; } }
export { put, changed, auto };
