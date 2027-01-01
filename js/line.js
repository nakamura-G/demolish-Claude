// 現場のライン。解体している敷地にコンベアを敷き、瓦礫を回収口まで自動で運ばせる。瓦礫は本物の破片がそのままベルトに乗って流れる
import * as THREE from 'three';
import { $, clamp, rand, wrap, scene, camera, M, stage, dust, snd, view, frameOf } from './core.js';
import { SV, on, emit, touch, flush, lotOf, gear } from './state.js';
import { LINE, GEAR, MAT_OF } from './data.js';
import { SITES } from './sites.js';
import { S, NY } from './physics.js';
import { kit, chamfer } from './kit.js';
import { mergeStatic, label } from './looks.js';
import { Truck } from './truck.js';
import * as World from './world.js';
import * as Play from './play.js';
import * as Fac from './factory.js';

// N=奥行きのマス数, NW=今の敷地の横のマス数（巨大廃墟だけ横に長い）, NS=表の1行の長さ
const N = 18, NS = 98, TS = 2.1, O = -18.9, DX = [1, 0, -1, 0], DZ = [0, 1, 0, -1], ctr = (x, w = 1) => O + (x + w / 2) * TS, pit = stage.pit, idx = v => Math.floor((v - O) / TS), inside = (x, z) => x >= 0 && z >= 0 && x < NW && z < N; let NW = N; const wideX = () => (NW - N) * TS;
const flowing = e => e.t === 'belt' || LINE[e.t].gate;
const speed = () => [2.4, 3.5, 4.8, 6.4, 8.2][gear('speed')], quick = () => 1 + gear('speed') * .4;
let id = -1, ents = [], grid = new Array(NS * N).fill(null), shut = new Uint8Array(NS * N), rev = 0, built = -1, fr = 0, mode = null, open = false; const solids = [];
const MAX = Play.D.max, rk = new Uint16Array(MAX), tg = new Uint8Array(MAX), gt = new Uint8Array(MAX), fd = new Uint16Array(MAX), ft = new Float32Array(MAX), ra = new Float32Array(MAX), win = { n: 0, y: 0, t: 0, rn: 0, ry: 0 };
const at = (x, z) => inside(x, z) ? grid[x + z * NS] : null;
// 回収口と、右手の搬出コンベアの下には置けない
const pitTile = (x, z) => { const a = ctr(x), b = ctr(z); return pit.dist(a, b) < TS / 2 - .15 || (a > pit.x + pit.hx - .5 && Math.abs(b - pit.z) < pit.hz + 1.9); };
// 敷いている物は [種類,x,z,向き] の一覧で表す。apply で一覧どおりに直す（変わらない物には触らない）
const item = e => [e.t, e.x, e.z, e.r], list = () => ents.map(item), same = (a, b) => a.length === b.length && a.map(String).sort().join(';') === b.map(String).sort().join(';');
function apply(L) { const want = new Set(L.map(String)); for (const e of [...ents]) if (!want.has(String(item(e)))) drop(e); const have = new Set(ents.map(e => String(item(e)))); for (const q of L) if (!have.has(String(q))) put(...q, true); changed(); }
// 「完成」を押すまでの履歴。1回の操作ごとに、その前の一覧を丸ごと覚える（上限なし）
let before = null, sure = 0; const commit = () => { bar(); palette(); };
const owned = t => gear(t), left = t => owned(t) - ents.filter(e => e.t === t).length;
function survey() { shut.fill(0); const C = Play.C; for (let z = 0; z < N; z++) for (let x = 0; x < NW; x++) if (pitTile(x, z)) shut[x + z * NS] = 2; for (let i = 0; i < C.n; i++) if (C.state[i] === 1 && C.gy[i] * S < 2) { const a = idx(C.x[i]), b = idx(C.z[i]); if (inside(a, b) && !shut[a + b * NS]) shut[a + b * NS] = 1; } }
const free = (x, z) => inside(x, z) && !shut[x + z * NS] && !grid[x + z * NS];
const side = (x, z) => x === NW - 2 ? 0 : z === N - 2 ? 1 : x === 0 ? 2 : z === 0 ? 3 : -1;
function can(t, x, z) { const F = LINE[t]; if (F.gate) { const q = at(x, z); return !!q && q.t === 'belt'; } for (let a = 0; a < F.s; a++) for (let b = 0; b < F.s; b++) if (!free(x + a, z + b)) return false; return !F.edge || side(x, z) >= 0; }
function put(t, x, z, r, quiet) { if (LINE[t].gate) { const q = at(x, z); if (q) { r = q.r; drop(q); } } const s = LINE[t].s, e = { t, x, z, r, s, spin: Math.random() * 6 }; if (t === 'crane') Object.assign(e, { yaw: 0, rad: 5, h: 3, s0: 0, T: 0, load: [] }); if (t === 'dump') Object.assign(e, { r: side(x, z), n: 0, st: 'here', T: 0, d: 0, px: ctr(x, 2), pz: ctr(z, 2) }); for (let a = 0; a < s; a++) for (let b = 0; b < s; b++) grid[x + a + (z + b) * NS] = e; ents.push(e); if (!quiet) changed(); return e; }
function drop(e) { for (let a = 0; a < e.s; a++) for (let b = 0; b < e.s; b++) grid[e.x + a + (e.z + b) * NS] = null; ents.splice(ents.indexOf(e), 1); if (e.load) for (const f of e.load) letGo(f.i); }
function changed() { rev++; if (id >= 0) { lotOf(id).line = ents.map(e => [e.t, e.x, e.z, e.r]); touch(); } link(); }
// どこへ流れるか。回収口・ダンプ積み場まで続いている物だけが動く
const sinkTile = (x, z) => inside(x, z) && shut[x + z * NS] === 2 && ctr(x) < pit.x + pit.hx && Math.abs(ctr(z) - pit.z) < pit.hz + 1;
function ahead(e) { const x = e.x + DX[e.r], z = e.z + DZ[e.r]; if (sinkTile(x, z)) return 'pit'; const q = at(x, z); return q && (q.t === 'dump' || (flowing(q) && q.r !== ((e.r + 2) & 3))) ? q : null; }
function outOf(e) { const L = []; for (let k = 0; k < 2; k++) L.push(e.r === 0 ? [e.x + 2, e.z + k] : e.r === 2 ? [e.x - 1, e.z + k] : e.r === 1 ? [e.x + k, e.z + 2] : [e.x + k, e.z - 1]); return L; }
function link() {
  for (const e of ents) e.live = 0; const go = (e, n) => { if (e.t === 'dump') return true; if (e.live) return e.live === 2; e.live = 1; const q = ahead(e); const ok = q === 'pit' || (q && n < 400 && go(q, n + 1)); e.live = ok ? 2 : 3; return ok; }; for (const e of ents) if (flowing(e)) go(e, 0); for (const e of ents) if (flowing(e)) e.live = e.live === 2; else if (e.t === 'dump' || e.t === 'crane') e.live = true;
  for (const e of ents) if (e.t === 'rake') { e.live = false; e.to = null; e.outs = []; for (const [x, z] of outOf(e)) { const q = at(x, z); if ((sinkTile(x, z) || (q && ((flowing(q) && q.live) || q.t === 'dump')))) { e.live = true; e.outs.push([ctr(x), ctr(z)]); e.to = e.outs[0]; } } }
  solids.length = 0; for (const e of ents) if (e.t === 'crane') solids.push([ctr(e.x, 2), ctr(e.z, 2), 1.2, 1.2]); else if (LINE[e.t].gate) solids.push([ctr(e.x), ctr(e.z), 1.0, 1.0]);
}

// ================= 動き =================
const V = { v: 0 };
function collide(D, i) {   // 1個ごと。1/120秒ずつ
  if (id < 0 || !ents.length) return; const x = D.x[i], z = D.z[i], r = D.r[i], y = D.y[i]; if (y > r + 1.5) return; const a = idx(x), b = idx(z), e = at(a, b), h = V.v / 120, mv = (dx, dz) => { D.x[i] += dx; D.ox[i] += dx; D.z[i] += dz; D.oz[i] += dz; D.still[i] = 0; if (D.loose[i] < 4) D.loose[i] = 4; };
  if (fd[i]) { const k = fd[i] - 1, X = ctr(k % NS), Z = ctr(k / NS | 0); if ((ft[i] -= 1 / 120) < 0 || (e && a + b * NS === k)) { if (ft[i] > 0) tg[i] = 1; fd[i] = 0; } else { const l = Math.hypot(X - x, Z - z) || 1, s = Math.min(l, 4.5 / 120); mv((X - x) / l * s, (Z - z) / l * s); return; } }   // 機械があけた分は、狙ったコンベアへ寄せる
  if (e && flowing(e)) {
    if (y < r + .12) { D.y[i] = r + .12; D.touch[i] = 1; } if (!e.live) return; const cx = ctr(e.x), cz = ctr(e.z), w = Math.max(.012, h * 1.1), ox = DX[e.r] ? 0 : clamp(cx - x, -w, w), oz = DZ[e.r] ? 0 : clamp(cz - z, -w, w); mv(DX[e.r] * h + ox, DZ[e.r] * h + oz); tg[i] = 1; rk[i] = 0;
    if (LINE[e.t].gate) { const k = e.t === 'crush' ? 1 : e.t === 'mag' ? 2 : 4; if (!(gt[i] & k)) { gt[i] |= k; if (LINE[e.t].mats.includes(MAT_OF[D.shape[i]])) { D.value[i] += LINE[e.t].bonus; e.act = 1; } } } return;
  }
  if (e && e.t === 'dump') { const cx = ctr(e.x, 2), cz = ctr(e.z, 2), dx = cx - x, dz = cz - z, d = Math.hypot(dx, dz); if (e.st !== 'here') return; if (d < .8 && y < r + .9) e.q.push(i); else mv(dx / d * h, dz / d * h); return; }
  if (tg[i] && shut[a + b * NS] === 2) { const d = pit.dist(x, z); if (d > -.1 && d < 1.8) { const dx = clamp(pit.x - x, -1, 1), dz = clamp(pit.z - z, -1, 1), l = Math.hypot(dx, dz) || 1; mv(dx / l * h, dz / l * h); return; } }
  if (rk[i]) { const q = ents[rk[i] - 1]; if (!q || q.t !== 'rake' || !q.live) { rk[i] = 0; return; } const cx = ctr(q.x, 2), cz = ctr(q.z, 2), dx = cx - x, dz = cz - z, d = Math.hypot(dx, dz) || 1, k = h * .75, al = -(dx * DX[q.r] + dz * DZ[q.r]), la = Math.abs(dx * DZ[q.r] - dz * DX[q.r]); if (al < TS && (al < -TS * .95 || la > TS * .95)) mv(dx / d * k, dz / d * k); else { let o = q.to; for (const w of q.outs) if (Math.hypot(w[0] - x, w[1] - z) < Math.hypot(o[0] - x, o[1] - z) - .3) o = w; const X = o[0] - x, Z = o[1] - z, l = Math.hypot(X, Z) || 1; mv(X / l * h, Z / l * h); } }
}
const letGo = i => { const D = Play.D; if (D.held[i] !== 201) return; D.held[i] = 0; D.nHeld--; D.inB[i] = 0; D.awake[i] = 1; D.still[i] = 0; D.vx[i] = D.vz[i] = 0; D.vy[i] = -1; };
function step(dt) {
  if (id < 0) return; fr++; V.v = speed(); if ((win.t += dt) > 5) { const k = .5; win.rn += (win.n / win.t * 60 - win.rn) * k; win.ry += (win.y / win.t * 60 - win.ry) * k; win.n = win.y = win.t = 0; } if (!ents.length || Play.G.done) return; const D = Play.D;
  if (fr % 14 === 0) {   // 眠っている瓦礫を、必要な分だけ起こす
    const R = ents.filter(e => e.t === 'rake' && e.live), cand = R.map(() => []); rk.fill(0);
    for (let i = 0; i < D.hi; i++) { if (!D.alive[i] || D.held[i] || D.y[i] > 2.2) continue; const x = D.x[i], z = D.z[i], q = at(idx(x), idx(z)); if (q && ((flowing(q) && q.live) || (q.t === 'dump' && q.st === 'here'))) { D.wake(i); continue; } if (tg[i] && pit.dist(x, z) < 1.8) D.wake(i); for (let k = 0; k < R.length; k++) { const d = Math.hypot(x - ctr(R[k].x, 2), z - ctr(R[k].z, 2)); if (d < 6.2) { cand[k].push([d, i]); break; } } }
    R.forEach((e, k) => { const L = cand[k].sort((a, b) => a[0] - b[0]), n = Math.min(L.length, 16 + gear('speed') * 14), w = ents.indexOf(e) + 1; e.act = n ? 1 : 0; for (let j = 0; j < n; j++) { rk[L[j][1]] = w; D.wake(L[j][1]); } if (!L.length) return; for (const [d, i] of L) { if (d > TS * 1.7) break; ra[i] += 14 / 60; } });
    for (let i = 0; i < D.hi; i++) if (ra[i] && !rk[i]) ra[i] = Math.max(0, ra[i] - .1);
  }
  for (const e of ents) { if (e.t === 'crane') crane(e, dt, D); else if (e.t === 'rake') fling(e, dt, D); else if (e.t === 'dump') lorry(e, dt, D); }
}
// かき込み機: 台の上で詰まって動けない瓦礫を、腕ですくってコンベアへ放り込む。上に積もった物・大きい物から
function fling(e, dt, D) {
  const F = e.load || (e.load = []), q = quick(); for (let k = F.length - 1; k >= 0; k--) { const f = F[k], i = f.i; if (!D.alive[i] || D.held[i] !== 201) { F.splice(k, 1); continue; } f.t = Math.min(1, f.t + dt * 2.6 * q); const t = f.t; D.x[i] = D.ox[i] = f.s[0] + (f.e[0] - f.s[0]) * t; D.z[i] = D.oz[i] = f.s[2] + (f.e[1] - f.s[2]) * t; D.y[i] = D.oy[i] = f.s[1] + (D.r[i] + .35 - f.s[1]) * t + Math.sin(t * Math.PI) * 1.0; D.dirty[i] = 1; if (t >= 1) { F.splice(k, 1); letGo(i); tg[i] = 1; ra[i] = 0; } }
  if (!e.live || (e.T = (e.T || 0) - dt) > 0) return; e.T = .16 / q; const cx = ctr(e.x, 2), cz = ctr(e.z, 2); let b = -1, bv = 0; for (let i = 0; i < D.hi; i++) if (ra[i] > 1.1 && D.alive[i] && !D.held[i] && Math.hypot(D.x[i] - cx, D.z[i] - cz) < TS * 1.75) { const v = ra[i] + D.y[i] * 2; if (v > bv) { bv = v; b = i; } } if (b < 0) return;
  let o = null, on = 5; for (const w of e.outs) { let n = 0; for (let i = 0; i < D.hi; i++) if (D.alive[i] && !D.held[i] && Math.abs(D.x[i] - w[0]) < TS / 2 && Math.abs(D.z[i] - w[1]) < TS / 2 && D.y[i] > -.1) n++; for (const f of F) if (f.e === w) n++; if (n < on) { on = n; o = w; } } if (!o) return;   // 送り先が混んでいる間は待つ
  D.wakeRegion(D.x[b], D.y[b] + .4, D.z[b], .8); D.held[b] = 201; D.nHeld++; D.awake[b] = 0; F.push({ i: b, t: 0, s: [D.x[b], D.y[b], D.z[b]], e: o }); e.act = 1;
}
// 自動回収車などが、あけた瓦礫を載せる先。(x,z) に近い、動いているコンベアのマスを返す
function goalOf(x, z) { let b = null, bd = 1e9; for (const e of ents) if ((e.t === 'belt' && e.live) || (e.t === 'dump' && e.st === 'here')) { const X = ctr(e.x, e.s), Z = ctr(e.z, e.s), d = Math.hypot(X - x, Z - z); if (d < bd) { bd = d; b = { x: X, z: Z, d, e }; } } return b; }
function feed(i, g, n) { const L = [g.e]; if (g.e.t === 'belt') for (let k = 0; k < 4; k++) { const q = at(g.e.x + DX[k], g.e.z + DZ[k]); if (q && q.t === 'belt' && q.live) L.push(q); } const q = L[n % L.length]; fd[i] = q.x + q.z * NS + 1; ft[i] = 4; }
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
  e.q = e.q || []; const cap = 90 * quick(); if (e.st === 'here') { let k = 0; for (const i of new Set(e.q)) { if (!D.alive[i] || ++k > 6) continue; Play.sell(i, 1.3, e); if (Math.random() < .3) dust.add(D.x[i], .5, D.z[i], 1, .25, 1, 0, .6, 0); Play.eat(i); e.n++; e.act = 1; } if (k) snd.gulp(.2); e.idle = k ? 0 : (e.idle || 0) + dt; if (e.n >= cap || (e.idle > 14 && e.n > 12)) { e.st = 'out'; e.d = 0; e.v = 0; } }
  else { e.v = Math.min(11, (e.v || 0) + 7 * dt); e.d += e.v * dt; if (e.st === 'out' && e.d > 24) { e.st = 'in'; e.d = 0; e.n = 0; e.v = 9; } else if (e.st === 'in') { const L = 24 - e.d; e.v = Math.min(10, Math.sqrt(Math.max(0, L) * 7) + .3); if (L < .1) { e.st = 'here'; e.idle = 0; } } } e.q.length = 0;
}
const on_ = (x, z) => { const e = at(idx(x), idx(z)); return !!e && ((flowing(e) && e.live) || e.t === 'dump'); };
const nearLive = (x, z, R) => ents.some(e => ((flowing(e) && e.live) || e.t === 'dump') && Math.hypot(ctr(e.x, e.s) - x, ctr(e.z, e.s) - z) < R + 1);
Play.env.line = { solids, collide, step, on: on_, near: nearLive, forget(i) { rk[i] = tg[i] = gt[i] = fd[i] = ra[i] = 0; }, goal: goalOf, feed, sold(i, y) { if (tg[i]) { win.n++; win.y += y; } }, busy: () => ents.some(e => e.live && e.t !== 'dump') };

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
    if (m.T) { const s = e.r, o2 = 19.95, c = [ctr(e.x, 2), ctr(e.z, 2)], d = e.st === 'here' ? 0 : e.st === 'out' ? e.d : -(24 - e.d), X = s & 1 ? c[0] + d : DX[s] * o2 + (s ? 0 : wideX()), Z = s & 1 ? DZ[s] * o2 : c[1] + d, k = .82; m.T.setFill(e.st === 'in' ? 0 : clamp(e.n / (90 * quick()), 0, 1)); m.T.root.visible = Math.abs(d) < 23.5; m.T.place(X + (s & 1 ? 1.0 : 0), 0, Z + (s & 1 ? 0 : 1.0), s & 1 ? 0 : -Math.PI / 2, k, e.st === 'here' ? 0 : (e.v || 0) * dt); }
  }
  if (markRev !== rev) marks();
}

// 敷いている間だけ、流れる向きの矢印を出す。つながっていれば緑、途切れていれば赤
let mk = null, markRev = -1; function marks() {
  markRev = rev; if (!mk) { mk = new THREE.InstancedMesh(new THREE.ShapeGeometry(arrow).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ side: THREE.DoubleSide, depthTest: false, transparent: true }), NS * N); mk.renderOrder = 7; mk.frustumCulled = false; root.add(mk); } mk.visible = open; if (!open) return; let n = 0; const c = new THREE.Color(); for (const e of ents) if (flowing(e) || e.t === 'rake') { o3.position.set(ctr(e.x, e.s), .45, ctr(e.z, e.s)); o3.rotation.set(0, -e.r * Math.PI / 2, 0); o3.scale.setScalar(e.s === 1 ? .8 : 1.5); o3.updateMatrix(); mk.setMatrixAt(n, o3.matrix); mk.setColorAt(n++, c.setHex(e.live ? 0x6fe39a : 0xff5a36)); } o3.scale.setScalar(1); mk.count = n; mk.instanceMatrix.needsUpdate = true; if (mk.instanceColor) mk.instanceColor.needsUpdate = true;
}

const o3 = new THREE.Object3D();
export function update(dt, time) { draw(dt, time); }

// ================= 敷地の出入り =================
function reset() { for (const e of ents) if (e.load) for (const f of e.load) letGo(f.i); ents = []; grid.fill(null); rk.fill(0); tg.fill(0); gt.fill(0); fd.fill(0); ra.fill(0); solids.length = 0; win.rn = win.ry = win.n = win.y = 0; rev++; }
on('site', i => { reset(); id = i; NW = N + Math.round(SITES[i].xr / TS); const l = lotOf(i); if (l.st !== 'ruin') return; survey(); for (const [t, x, z, r] of l.line || []) if (LINE[t]) { const F = LINE[t]; let ok = true; for (let a = 0; a < F.s; a++) for (let b = 0; b < F.s; b++) if (!inside(x + a, z + b) || at(x + a, z + b)) ok = false; if (ok) { const g = F.gate; if (g) { const e = { t, x, z, r, s: 1, spin: 0 }; grid[x + z * NS] = e; ents.push(e); } else put(t, x, z, r, true); } } rev++; link(); });
on('clear', () => { if (!ents.length) return; delete lotOf(id).line; touch(); setTimeout(reset, 2300); });
export const count = () => ents.length, cells = () => ents;

// ================= 敷く（真上から見て、指で描く。お金はかからない。「完成」まで何度でも戻せる） =================
const focus = { x: 0, z: 0, px: 30, foot: 0 }, ptr = new Map(); let one = null, multi = false, from = null, hov = null, ghost = null, net = null, yaw0 = 0, fr2 = 0;
export const active = () => open;
export function enter() {
  open = true; survey(); yaw0 = view.yaw; let n = 0, x = 0, z = 0; const D = Play.D; for (let i = 0; i < D.hi; i++) if (D.alive[i]) { x += D.x[i]; z += D.z[i]; n++; }   // 瓦礫と回収口が両方入る所から始める
  focus.px = Math.max(fit(), 30); focus.x = NW > N ? Play.ex.x : n ? (x / n + pit.x) / 2 : 0; focus.z = n ? (z / n + pit.z) / 2 : 0; focus.foot = foot(); setMode(null); showNet(); rev++;
}
export function leave() { cancel(); open = false; setMode(null); if (net) { root.remove(net); net = null; } document.body.classList.remove('put'); view.cut = 0; view.yaw = yaw0; view.glide = 1.4; $('pal').innerHTML = $('fbar').innerHTML = ''; rev++; flush(true); }
const foot = () => mode ? 0 : view.h < 480 ? 84 : 178, fit = () => NW > N ? Math.min((view.w - 12) / (NW + .6), (view.h - 24) / 18.6) : Math.min(view.w - 12, view.h - 24) / 18.6, upp = () => TS / focus.px;   // px = 1マスが画面で何ピクセルか
function showNet() { if (net) { root.remove(net); net.geometry.dispose(); net.material.dispose(); } const P = [], C = []; for (let z = 0; z < N; z++) for (let x = 0; x < NW; x++) { const s = shut[x + z * NS], goal = sinkTile(x, z); if (s === 2 && !goal) continue; const a = O + x * TS + .06, b = O + z * TS + .06, w = TS - .12, y = goal ? .25 : s ? .1 : .06, c = goal ? [1, .72, .1, .5] : s ? [.75, .16, .1, .42] : [.95, .9, .8, .16]; for (const [p, q] of [[0, 0], [0, 1], [1, 0], [1, 0], [0, 1], [1, 1]]) { P.push(a + p * w, y, b + q * w); C.push(...c); } } const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(C, 4)); net = new THREE.Mesh(g, new THREE.MeshBasicMaterial({ vertexColors: true, transparent: true, depthWrite: false, depthTest: false })); net.renderOrder = 6; root.add(net); }
// 真上から敷地全体を映す。手前の切り取り面(near)を地面の少し上に置き、屋根や重機に隠れず間取り図のように見せる
export function cam(dt, fly) {
  if ((fr2 = (fr2 + 1) % 45) === 0 && !one) { const k = shut.join(''); survey(); if (shut.join('') !== k) showNet(); }
  focus.foot += (foot() - focus.foot) * Math.min(1, (dt || .016) * 9); if (NW > N) { const h = view.w * upp() / 2, lo = O - TS + h, hi = -O + TS + wideX() - h; focus.x = lo > hi ? wideX() / 2 : clamp(focus.x, lo, hi); } else focus.x = clamp(focus.x, -18, 18); focus.z = clamp(focus.z, -18, 18); const u = upp(), H = u * view.h / (2 * Math.tan(camera.fov * Math.PI / 360));
  camera.position.set(focus.x, H, focus.z + focus.foot / 2 * u); camera.rotation.set(-Math.PI / 2, 0, 0, 'YXZ'); view.dist = H; view.cut = fly ? 0 : H - 3.2; frameOf(H); camera.updateMatrixWorld(); view.trauma = 0;
}
const ground = (px, py) => { const u = upp(); return [focus.x + (px - view.w / 2) * u, focus.z + focus.foot / 2 * u + (py - view.h / 2) * u]; }, tile = (px, py, s = 1) => { const [x, z] = ground(px, py); return [Math.floor((x - O) / TS - (s - 1) / 2), Math.floor((z - O) / TS - (s - 1) / 2)]; };
const gMat = new THREE.MeshBasicMaterial({ color: 0xffc93c, transparent: true, opacity: .5, depthWrite: false, depthTest: false }), arrow = new THREE.Shape([[-.9, -.28], [.2, -.28], [.2, -.7], [1.0, 0], [.2, .7], [.2, .28], [-.9, .28]].map(q => new THREE.Vector2(...q)));
function setMode(t) { if (t === 'del' && mode !== 'del') before = mode; mode = t; from = null; if (open) { document.body.classList.toggle('put', !!t); bar(); } document.body.classList.toggle('del', open && t === 'del'); hover(null); if (ghost) { root.remove(ghost); ghost = null; } if (t && LINE[t] && t !== 'belt') { const F = LINE[t], s = F.s * TS; ghost = new THREE.Group(); const p = new THREE.Mesh(new THREE.PlaneGeometry(s - .1, s - .1).rotateX(-Math.PI / 2), gMat.clone()); p.position.y = .4; p.renderOrder = 8; ghost.add(p); if (t === 'rake' || t === 'crane') { const c = new THREE.Mesh(new THREE.RingGeometry(t === 'rake' ? 6.0 : 9.3, t === 'rake' ? 6.2 : 9.6, 48).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: 0xffd35c, transparent: true, opacity: .8, depthTest: false })); c.position.y = .3; c.renderOrder = 8; ghost.add(c); } const a = new THREE.Mesh(new THREE.ShapeGeometry(arrow).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: 0x1d1a14, side: THREE.DoubleSide, depthTest: false })); a.position.y = .5; a.scale.setScalar(1.4); a.renderOrder = 9; a.visible = t === 'rake'; ghost.add(a); ghost.visible = false; ghost.p = p; root.add(ghost); } bar(); palette(); }

// ---- コンベア: なぞった道を、回収口や動いているラインへ流れる向きに自動でそろえる ----
// g: 0 通れない / 1 空き / 2 今あるコンベア / 3 回収口
function begin(t) { const base = list(), g = new Uint8Array(NS * N), M = new Map(), hot = new Set(); for (let z = 0; z < N; z++) for (let x = 0; x < NW; x++) { const e = at(x, z), k = x + z * NS; g[k] = sinkTile(x, z) ? 3 : e ? flowing(e) ? 2 : 0 : shut[k] ? 0 : 1; if (g[k] === 2) { M.set(k, item(e)); if (e.live) hot.add(k); } if (g[k] === 3 || (e && e.t === 'dump')) hot.add(k); } return { base, g, M, hot, path: g[t[0] + t[1] * NS] && inside(...t) ? [t] : [] }; }
const K = t => t[0] + t[1] * NS;
function reach(st, from, stop, far, avoid) {   // from から stop を満たす最も近いマスまでの道。曲がりは少ない方を選ぶ
  const cost = new Float32Array(NS * N).fill(1e9), par = new Int16Array(NS * N).fill(-1), dir = new Int8Array(NS * N).fill(-1), Q = [K(from)]; cost[K(from)] = 0; while (Q.length) { let b = 0; for (let i = 1; i < Q.length; i++) if (cost[Q[i]] < cost[Q[b]]) b = i; const k = Q.splice(b, 1)[0]; if (k !== K(from) && stop(k)) { const P = []; for (let q = k; q !== K(from); q = par[q]) P.push([q % NS, q / NS | 0]); return P.reverse(); } if (cost[k] > far || (st.g[k] === 3 && k !== K(from))) continue; const x = k % NS, z = k / NS | 0; for (let r = 0; r < 4; r++) { const X = x + DX[r], Z = z + DZ[r], q = X + Z * NS; if (!inside(X, Z) || (!st.g[q] && !st.hot.has(q)) || avoid.has(q)) continue; if (!st.g[q] && !stop(q)) continue; const c = cost[k] + (st.g[q] === 2 ? 2.2 : 1) + (dir[k] >= 0 && dir[k] !== r ? .05 : 0); if (c < cost[q] - 1e-4) { if (cost[q] > 1e8) Q.push(q); cost[q] = c; par[q] = k; dir[q] = r; } } } return null;
}
function extend(st, t) { if (!inside(...t) || !(st.g[K(t)] || st.hot.has(K(t)))) return false; if (!st.path.length) { st.path = [t]; return true; } const i = st.path.findIndex(q => K(q) === K(t)); if (i >= 0) { if (i === st.path.length - 1) return false; st.path.length = i + 1; return true; } const l = st.path[st.path.length - 1]; if (st.g[K(l)] === 3 && st.path.length > 1) return false; const P = reach(st, l, st.g[K(t)] === 3 ? k => st.g[k] === 3 : k => k === K(t), Math.abs(t[0] - l[0]) + Math.abs(t[1] - l[1]) + 16, new Set(st.path.map(K))); if (!P) return false; st.path.push(...P); return true; }
const to = (a, b) => b[0] > a[0] ? 0 : b[0] < a[0] ? 2 : b[1] > a[1] ? 1 : 3;
function lines(st, end) {
  let P = st.path.slice(); if (!P.length) return st.base; const score = t => st.hot.has(K(t)) ? 2 : [0, 1, 2, 3].some(r => inside(t[0] + DX[r], t[1] + DZ[r]) && st.hot.has(t[0] + DX[r] + (t[1] + DZ[r]) * NS)) ? 1 : 0; if (P.length > 1 && score(P[0]) > score(P[P.length - 1])) P.reverse();
  const cutAt = P.findIndex((t, i) => i && st.hot.has(K(t))); if (cutAt > 0) P.length = cutAt + 1; let z = P[P.length - 1]; if (end && P.length > 1 && score(z) === 0) { const E = reach(st, z, k => st.hot.has(k), 4, new Set(P.map(K))); if (E) { P.push(...E); z = P[P.length - 1]; } }
  const out = new Map(st.base.map(q => [q[1] + q[2] * NS, q])); P.forEach((t, i) => {
    const k = K(t), old = st.M.get(k); if (st.g[k] === 3 || !st.g[k]) return; let r; if (i < P.length - 1) r = to(t, P[i + 1]); else { if (old) return; const come = i ? to(P[i - 1], t) : 0, ok = q => { const X = t[0] + DX[q], Z = t[1] + DZ[q], h = inside(X, Z) && st.hot.has(X + Z * NS), m = h && st.M.get(X + Z * NS); return h && !(i && q === ((come + 2) & 3)) && !(m && m[3] === ((q + 2) & 3)); }; r = [come, (come + 1) & 3, (come + 3) & 3, (come + 2) & 3].find(ok) ?? come; } out.set(k, old ? [old[0], old[1], old[2], r] : ['belt', t[0], t[1], r]);
  }); return [...out.values()];
}
// ---- 設備: 指の近くで、ちゃんとつながる所へ吸い付く ----
function snap(t, x, z) {
  const F = LINE[t]; x = clamp(x, 0, NW - F.s); z = clamp(z, 0, N - F.s); if (F.edge) { const d = [NW - 2 - x, N - 2 - z, x, z], k = d.indexOf(Math.min(...d)); if (k === 0) x = NW - 2; else if (k === 1) z = N - 2; else if (k === 2) x = 0; else z = 0; }
  let b = null, bv = 1e9; const W = F.gate || t === 'rake' ? 3 : 1; for (let j = -W; j <= W; j++) for (let i = -W; i <= W; i++) { const X = x + i, Z = z + j; if (!can(t, X, Z)) continue; const d = Math.hypot(i, j); for (let r = 0; r < (t === 'rake' ? 4 : 1); r++) { let v = d + r * .001; if (t === 'rake' && !outOf({ x: X, z: Z, r }).some(([a, c]) => { const q = at(a, c); return sinkTile(a, c) || (q && ((flowing(q) && q.live && q.r !== ((r + 2) & 3)) || q.t === 'dump')); })) v += 2.6; if (v < bv) { bv = v; b = [t, X, Z, F.edge ? side(X, Z) : F.gate ? at(X, Z).r : r]; } } } return b;
}
function showGhost(q, t) { const F = LINE[mode]; ghost.visible = true; ghost.q = q; const [x, z, r] = q ? [q[1], q[2], q[3]] : [t[0], t[1], 0]; ghost.position.set(ctr(x, F.s), 0, ctr(z, F.s)); ghost.rotation.y = -r * Math.PI / 2; ghost.p.material.color.setHex(q ? 0xffc93c : 0xe0523a); }
function rub(t) { const e = at(...t); if (!e) return; const L = list().filter(q => String(q) !== String(item(e))); if (LINE[e.t].gate) L.push(['belt', e.x, e.z, e.r]); apply(L); snd.tick(); }
function cancel() { one = null; hover(null); if (ghost) ghost.visible = false; }
// ---- 選んでいるマスの表示: 指で隠れないよう、マスの枠と、縦横の帯を敷地の端まで出す ----
let mark = null; const quad = (w, d, c, o) => { const m = new THREE.Mesh(new THREE.PlaneGeometry(w, d).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: c, transparent: true, opacity: o, depthTest: false, depthWrite: false })); m.renderOrder = 8; m.position.y = .5; return m; };
function hover(t) {
  hov = t; if (!mark) { mark = { g: new THREE.Group(), r: quad(NS * TS, TS, 0xffffff, .16), c: quad(TS, N * TS, 0xffffff, .16), k: new THREE.Group(), s: new THREE.Group(), p: new THREE.InstancedMesh(new THREE.PlaneGeometry(TS - .16, TS - .16).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: 0xffd35c, transparent: true, opacity: .6, depthTest: false, depthWrite: false }), NS * N) }; for (const [q, c] of [[mark.k, 0xffd35c], [mark.s, 0x5fd0ff]]) { q.add(quad(TS - .1, TS - .1, c, .5)); for (const s of [-1, 1]) { const a = quad(TS + .2, .2, c, 1), b = quad(.2, TS + .2, c, 1); a.position.z = s * TS / 2; b.position.x = s * TS / 2; q.add(a, b); } } mark.p.frustumCulled = false; mark.p.renderOrder = 7; mark.g.add(mark.r, mark.c, mark.k, mark.s, mark.p); root.add(mark.g); }
  mark.g.visible = open && !!mode; mark.s.visible = !!from; if (from) mark.s.position.set(ctr(from[0]), .02, ctr(from[1])); const on = !!t && inside(...t), solid = mode && mode !== 'belt' && mode !== 'del'; mark.r.visible = mark.c.visible = on; mark.k.visible = on && !solid; mark.p.count = 0; if (!on) return;
  mark.r.scale.x = NW / NS; mark.r.position.set(wideX() / 2, .5, ctr(t[1])); mark.c.position.set(ctr(t[0]), .5, 0); mark.k.position.set(ctr(t[0]), .02, ctr(t[1])); const st = mode === 'belt' ? begin(from || t) : null, ok = mode === 'del' ? !!at(...t) : st ? !!(st.g[K(t)] || st.hot.has(K(t))) : true, col = ok && mode !== 'del' ? 0xffd35c : 0xe0523a; for (const m of mark.k.children) m.material.color.setHex(col);
  if (from && ok && extend(st, t)) { const old = new Set(st.base.map(String)); let n = 0; for (const q of lines(st, true)) if (!old.has(String(q))) { o3.position.set(ctr(q[1]), .5, ctr(q[2])); o3.rotation.set(0, 0, 0); o3.scale.setScalar(1); o3.updateMatrix(); mark.p.setMatrixAt(n++, o3.matrix); } mark.p.count = n; mark.p.material.color.setHex(0xffd35c); mark.p.instanceMatrix.needsUpdate = true; }
}
// ---- 触った所で決まるのは、指を離した時だけ。2本目の指が触れたら、その操作はまるごと無かったことにする ----
// コンベア: 始点をタップ → 終点をタップ。間は自動でまっすぐ、曲がりを少なくつなぐ
function belt(t) {
  if (!inside(...t)) return; const st = begin(from || t), ok = st.g[K(t)] || st.hot.has(K(t)); if (!ok) { snd.impact(.3); return; } if (!from) { from = t; snd.tick(); hover(null); return; } if (K(from) === K(t)) { from = null; snd.tick(); hover(null); return; }
  if (!extend(st, t)) { snd.impact(.3); return; } const L = lines(st, true), old = new Set(st.base.map(String)); apply(L); snd.clank(); snd.stamp(); const add = ents.filter(e => !old.has(String(item(e)))); from = add.length && add.every(e => e.live) ? null : st.hot.has(K(t)) ? null : t; commit(st.base); hover(null);   // まだつながっていなければ、そこから続きを敷ける
}
function gear_(px, py) {
  const base = list(), g = tile(px, py, LINE[mode].s), h = at(...tile(px, py)); if (h && h.t === mode && mode === 'rake') { apply(base.map(k => String(k) === String(item(h)) ? [k[0], k[1], k[2], (k[3] + 1) & 3] : k)); snd.clank(); commit(); return; }   // かき込み機をタップ＝向きを変える
  const old = left(mode) > 0 ? null : ents.find(k => k.t === mode); if (old) { const L = base.filter(k => String(k) !== String(item(old))); if (LINE[mode].gate) L.push(['belt', old.x, old.z, old.r]); apply(L); } const q = snap(mode, ...g); if (q) { put(...q); snd.metal(.7); snd.stamp(); } else { apply(base); snd.impact(.3); } commit();
}
// 消すモードで長押ししてからなぞると、通った所をまとめて選ぶ。消えるのは指を離した時
function sweep(e) {
  const S = one.set || (one.set = new Map()), [x1, z1] = tile(e.clientX, e.clientY), [x0, z0] = one.last || tile(one.x, one.y), n = Math.max(Math.abs(x1 - x0), Math.abs(z1 - z0), 1); one.last = [x1, z1]; for (let i = 0; i <= n; i++) { const q = inside(Math.round(x0 + (x1 - x0) * i / n), Math.round(z0 + (z1 - z0) * i / n)) && at(Math.round(x0 + (x1 - x0) * i / n), Math.round(z0 + (z1 - z0) * i / n)); if (q) S.set(q, [q.x, q.z]); }
  hover([x1, z1]); let c = 0; for (const q of S.keys()) { o3.position.set(ctr(q.x, q.s), .55, ctr(q.z, q.s)); o3.rotation.set(0, 0, 0); o3.scale.set(q.s, 1, q.s); o3.updateMatrix(); mark.p.setMatrixAt(c++, o3.matrix); } mark.p.count = c; mark.p.material.color.setHex(0xe0523a); mark.p.instanceMatrix.needsUpdate = true;
}
const peek = e => { if (mode === 'del' && one && one.k === 'hold') { sweep(e); return; } const s = mode && LINE[mode] ? LINE[mode].s : 1, t = tile(e.clientX, e.clientY); hover(t); if (ghost) { const g = tile(e.clientX, e.clientY, s); showGhost(snap(mode, ...g), g); } };
export const touchIn = {
  down(e) { ptr.set(e.pointerId, { x: e.clientX, y: e.clientY }); if (ptr.size > 1) { multi = true; cancel(); return; } multi = false; one = { id: e.pointerId, x: e.clientX, y: e.clientY, t: performance.now(), k: 'tap' }; if (mode) { survey(); peek(e); } },
  move(e) {
    const p = ptr.get(e.pointerId); if (!p) return; if (ptr.size >= 2) { const q = [...ptr.entries()].find(a => a[0] !== e.pointerId)[1], l0 = Math.hypot(p.x - q.x, p.y - q.y), A = ground((p.x + q.x) / 2, (p.y + q.y) / 2); p.x = e.clientX; p.y = e.clientY; focus.px = clamp(focus.px * Math.max(20, Math.hypot(p.x - q.x, p.y - q.y)) / Math.max(20, l0), fit(), 80); const B = ground((p.x + q.x) / 2, (p.y + q.y) / 2); focus.x += A[0] - B[0]; focus.z += A[1] - B[1]; return; }
    const dx = e.clientX - p.x, dy = e.clientY - p.y; p.x = e.clientX; p.y = e.clientY; if (multi || !one) return; if (one.k === 'tap' && Math.hypot(p.x - one.x, p.y - one.y) > 11) { one.k = mode && performance.now() - one.t > 230 ? 'hold' : 'pan'; if (one.k === 'pan') { hover(null); if (ghost) ghost.visible = false; } }   // すぐ動かせば画面の移動、少し押さえてから動かせばマスの選び直し
    if (one.k === 'pan') { focus.x -= dx * upp(); focus.z -= dy * upp(); } else if (one.k === 'hold') peek(e);
  },
  up(e) {
    ptr.delete(e.pointerId); if (!one || one.id !== e.pointerId) return; const o = one; one = null; if (ghost) ghost.visible = false; if (multi || o.k === 'pan' || e.type === 'pointercancel' || !mode) { hover(null); return; } survey(); const x = o.k === 'tap' ? o.x : e.clientX, y = o.k === 'tap' ? o.y : e.clientY, t = tile(x, y);
    if (mode === 'belt') belt(t); else if (mode === 'del') { for (const [a, b] of o.set ? o.set.values() : [t]) rub([a, b]); commit(); hover(null); } else { hover(null); gear_(x, y); }
  },
  trim(n) { while (ptr.size > n) ptr.delete(ptr.keys().next().value); if (!ptr.size) multi = false; }, clear() { ptr.clear(); multi = false; cancel(); }, get n() { return ptr.size; },
};
// ---------- おまかせ配線: 瓦礫と建物の多い所を選び、回収口か今あるラインまで最短でつなぐ ----------
function plan() {
  const D = Play.D, C = Play.C, heat = new Float32Array(NS * N), add = (x, z, v) => { const a = idx(x), b = idx(z); for (let j = -2; j <= 2; j++) for (let i = -2; i <= 2; i++) if (inside(a + i, b + j)) heat[a + i + (b + j) * NS] += v / (1 + Math.hypot(i, j)); }; for (let i = 0; i < D.hi; i++) if (D.alive[i] && !D.held[i]) add(D.x[i], D.z[i], 1); for (let i = 0; i < C.n; i++) if (C.state[i] === 1 && C.gy[i] < 8) add(C.x[i], C.z[i], .5);
  for (const e of ents) if (e.t === 'rake' || flowing(e)) { const R = e.t === 'rake' ? 3 : 1; for (let j = -R; j <= R; j++) for (let i = -R; i <= R; i++) if (inside(e.x + i, e.z + j)) heat[e.x + i + (e.z + j) * NS] *= e.t === 'rake' ? .5 : .7; }
  const dist = new Int16Array(NS * N).fill(-1), dir = new Int8Array(NS * N), Q = []; for (let z = 0; z < N; z++) for (let x = 0; x < NW; x++) if (free(x, z)) for (let r = 0; r < 4; r++) { const X = x + DX[r], Z = z + DZ[r], q = at(X, Z); if (sinkTile(X, Z) || (q && ((flowing(q) && q.live && q.r !== ((r + 2) & 3)) || q.t === 'dump'))) { dist[x + z * NS] = 1; dir[x + z * NS] = r; Q.push([x, z]); break; } }
  for (let h = 0; h < Q.length; h++) { const [x, z] = Q[h]; for (let r = 0; r < 4; r++) { const X = x - DX[r], Z = z - DZ[r]; if (free(X, Z) && dist[X + Z * NS] < 0) { dist[X + Z * NS] = dist[x + z * NS] + 1; dir[X + Z * NS] = r; Q.push([X, Z]); } } }
  let best = null, bv = 6; for (const [x, z] of Q) { const v = heat[x + z * NS] / (4 + dist[x + z * NS] * .22); if (v > bv * .1 && (!best || v > best.v)) best = { v, x, z }; } if (!best) return null; const L = []; let { x, z } = best; for (let k = 0; k < NW + 90 && free(x, z); k++) { const r = dir[x + z * NS]; L.push(['belt', x, z, r]); const done = dist[x + z * NS] === 1; x += DX[r]; z += DZ[r]; if (done) break; }
  const used = new Set(L.map(q => q[1] + ',' + q[2])); let rake = null, rv = -1; for (let r = 0; r < 4; r++) for (const [sx, sz] of [[0, 0], [0, 1]]) { const [bx, bz] = [best.x, best.z], X = r === 0 ? bx - 2 : r === 2 ? bx + 1 : bx - sx - sz, Z = r === 1 ? bz - 2 : r === 3 ? bz + 1 : bz - sx - sz; let ok = L[0][3] !== ((r + 2) & 3), h = 0; for (let a = 0; a < 2; a++) for (let b = 0; b < 2; b++) if (!free(X + a, Z + b) || used.has((X + a) + ',' + (Z + b))) ok = false; else h += heat[X + a + (Z + b) * NS]; if (ok && h > rv) { rv = h; rake = ['rake', X, Z, r]; } }
  return { L, rake };
}
let plans = null;
function auto() { survey(); const p = plan(), base = list(); if (!p) { snd.impact(.3); return; } apply([...base, ...p.L, ...(p.rake && left('rake') > 0 ? [p.rake] : [])]); snd.buy(); commit(); emit('lined'); }
const ICON = { auto: 'M4 18h5a3 3 0 003-3V9a3 3 0 013-3h5M17 3l3 3-3 3M5 4l.8 2.2L8 7l-2.2.8L5 10l-.8-2.2L2 7l2.2-.8z', del: 'M9 19h11M4 14l9-10 7 6-8 9H8z', ok: 'M5 13l5 5L20 7' }, svg = k => `<svg viewBox="0 0 24 24">${`<path d="${ICON[k]}"/>`}</svg>`;
function palette() {
  if (!open) return; plans = plan(); const b = (k, im, n, c = '', off) => `<button data-k="${k}" class="${mode === k ? 'sel' : ''}" ${off ? 'style="opacity:.4"' : ''}>${im}<em>${n}${c}</em></button>`, img = k => `<img src="assets/${k}.webp" alt="">`, y = $('pal').scrollLeft;
  $('pal').innerHTML = b('auto', svg('auto'), 'おまかせ', '', !plans) + b('belt', img('f_belt'), 'コンベア') + Object.keys(LINE).filter(k => k !== 'belt' && owned(k)).map(k => b(k, img('l_' + k), LINE[k].name, ` ${left(k)}`)).join(''); $('pal').scrollLeft = y;
}
$('pal').addEventListener('click', e => { if (!open) return; const b = e.target.closest('button'); if (!b) return; snd.start(); snd.tick(); const k = b.dataset.k; if (k === 'auto') auto(); else setMode(k); });
function bar() { if (!open) return; sure = 0; const del = `<button class="btn del" data-a="del" ${ents.length || mode === 'del' ? '' : 'disabled'}>${svg('del')}消す</button>`; $('fbar').innerHTML = mode ? `${del}<button class="btn go" data-a="ok">${svg('ok')}OK</button>` : `${del}<button class="btn" data-a="none" ${ents.length ? '' : 'disabled'}>全部消す</button><button class="btn go" data-a="done">完成</button>`; }
$('fbar').addEventListener('click', e => { if (!open) return; const b = e.target.closest('button'); if (!b || b.disabled) return; snd.start(); snd.tick(); const a = b.dataset.a; if (a === 'done') { emit('endfac'); return; } if (a === 'ok') { setMode(null); return; } if (a === 'del') { setMode(mode === 'del' ? before : 'del'); return; } if (a === 'none') { if (performance.now() - sure < 3000) { apply([]); commit(); } else { bar(); sure = performance.now(); $('fbar').querySelector('[data-a=none]').textContent = '本当に全部消す'; setTimeout(() => { if (open && !mode && sure && performance.now() - sure >= 2900) bar(); }, 3000); } } });
export function hud() { }
// ---- 2.11 までの保存: 置くたびに払っていた代金を精算し、置いてあった設備は買った物として引き継ぐ ----
if (!SV.lineU) {
  const own = {}, seen = {}; let paid = 0; for (const [k, l] of Object.entries(SV.lots)) { if (!l.line || +k.split(':')[0] !== SV.gen) continue; const c = {}, q = SITES[+k.split(':')[1]]; for (const [t] of l.line) if (LINE[t]) { const f = (q.w / .62) ** 2.35; paid += (LINE[t].price + (LINE[t].gate ? LINE.belt.price : 0)) * f; c[t] = (c[t] || 0) + 1; } for (const t in c) own[t] = Math.max(own[t] || 0, c[t]); }
  for (const t in own) { const g = GEAR.find(q => q.id === t); if (!g) continue; const n = Math.min(g.max, own[t]); SV.gear[t] = Math.max(gear(t), n); seen[t] = n; for (let i = 0; i < n; i++) paid -= g.price[i]; } if (paid > 0) SV.yen += Math.round(paid); SV.lineU = 1; touch();
}
export { put, changed, auto };
