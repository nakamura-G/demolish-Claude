// 工場。更地と道をひと続きの土地として使い、瓦礫を受け入れ、砕き、分け、固めて、第1面の発送口へ送る
// 流れ: 回収口に入れた瓦礫 → トラックが受入ホッパーへ運ぶ → 機械とコンベア → 発送口で売れる。入れた分しか流れない（無限には稼げない）
import * as THREE from 'three';
import { $, clamp, rand, wrap, scene, camera, M, dust, snd, view, frameOf, sunAt } from './core.js';
import { SV, earn, pay, touch, flush, lotOf, emit } from './state.js';
import { MATS, MAT_KEYS, yenS } from './data.js';
import { SITES } from './sites.js';
import * as World from './world.js';
import { kit, chamfer } from './kit.js';
import { mergeStatic, photo, gearMaterial, label, L, SHAPES as H } from './looks.js';
import { Truck, pileGeometry, pileMaterial } from './truck.js';
import * as Play from './play.js';
import { say, toast } from './ui.js';

// マスは世界共通で1辺2m（x=東, z=手前がプラス）。機械は2×2マス。low=地面の物、high=高架。高さは m
const T = World.TILE, MS = T / 2.6, UP = 5.4, BY = .77, DX = [1, 0, -1, 0], DZ = [0, 1, 0, -1], ITEMS = 900, K = (x, z) => x * 16384 + z, op = r => (r + 2) & 3;
// ---------- 設備の表 ----------
export const FAC = {
  belt: { name: 'コンベア', price: 400, s: 1 }, high: { name: '高架コンベア', price: 560, s: 1 }, intake: { name: '受入ホッパー', price: 24000, s: 2 }, crusher: { name: '破砕機', price: 56000, s: 2, T: .42 }, ship: { name: '発送口', price: 0, s: 2, fixed: true },
  magnet: { name: '磁力選別機', price: 100000, s: 2, T: .3 }, press: { name: '金属圧縮機', price: 190000, s: 2, T: 1.0 }, sorter: { name: '木材選別機', price: 160000, s: 2, T: .32 }, mill: { name: '木材加工機', price: 220000, s: 2, T: .45 }, block: { name: 'ブロック製造機', price: 270000, s: 2, T: .8 },
};
const cost = t => FAC[t].price;
// 大型化: 1度に流す瓦礫の数と、トラック1台の荷(40回分)が増える。工場の中の kg は、重さではなく「破片の個数 × その敷地の sizeMul」（2.36）
export const TIER = [{ kg: 1, price: 0 }, { kg: 4, price: 240000 }, { kg: 12, price: 880000 }, { kg: 40, price: 3200000 }, { kg: 150, price: 8800000 }];
// 品物: 瓦礫の種類(0-4)と段階(0=そのまま 1=砕いた 2=製品)。値段は元の瓦礫の何倍か
const MUL = [[.7, 2.4, 6.5], [.7, 2.2, 5], [.8, 2.3, 5.5], [.8, 1.8, 4.5], [1, 1.8, 4.5]], worth = i => i.kg * MATS[MAT_KEYS[i.m]].yen * MUL[i.m][i.k], sum = a => a[0] + a[1] + a[2] + a[3] + a[4];
const belt_ = e => e.t === 'belt' || e.t === 'high', lotAt = (x, z) => { const v = World.landAt(x, z); return v > 0 && v < 1000 ? v - 1 : -1; };
// 発送口は世界に1つだけ。第1面の右下（道の側）
// 広げるほど、つなげるコンベアの口が増えて詰まりにくい（右下の角はそのまま、左と奥へ広がる）
export const DOCK = [{ s: 2, price: 0 }, { s: 3, price: 120000 }, { s: 4, price: 360000 }, { s: 6, price: 1100000 }], shipAt = s => { const t = World.lotTiles(SITES[0]); return [t[2] + 1 - s, t[3] + 1 - s]; };

// ---------- 計算 ----------
class Plant {
  constructor() { const k = SV.gen + ':w'; this.S = SV.fac[k] || (SV.fac[k] = { tier: 0, e: [], earned: 0, kg: 0, rate: 0, kr: 0, stk: {} }); this.low = new Map(); this.high = new Map(); this.ents = []; this.rev = 0; this.win = [0, 0, 0]; this.trucks = []; this.land(); for (const e of this.S.e) this.put(...e, true); this.link(); }
  land() { return World.setLand(Play.roam(), id => lotOf(id).st !== 'ruin'); }
  // もう一度壊すことにした敷地の設備は、代金を返して片付ける
  evict() { let v = 0, n = 0; for (const e of [...this.ents]) { let ok = true; if (e.hi) ok = World.landAt(e.x, e.z) > 0; else for (let a = 0; a < e.s; a++) for (let b = 0; b < e.s; b++) if (lotAt(e.x + a, e.z + b) !== e.lot) ok = false; if (ok) continue; n++; this.del(e); if (e === this.ship) this.ship = null; else v += cost(e.t); } if (!n) return; this.link(); this.store(); if (v) { SV.yen += v; emit('money'); } }
  // 第1面が更地になったら、発送口が現れる
  ready() { if (this.ship || lotOf(0).st === 'ruin') return; const s = FAC.ship.s = DOCK[this.S.dock || 0].s, [x, z] = shipAt(s); for (let a = 0; a < s; a++) for (let b = 0; b < s; b++) { const q = this.low.get(K(x + a, z + b)), h = this.high.get(K(x + a, z + b)); if (q) this.del(q); if (h && (h.up || h.down)) this.del(h); } this.ship = this.put('ship', x, z, 0, true); this.link(); }
  can(t, x, z) { const s = FAC[t].s; if (t === 'high') { const v = World.landAt(x, z); return v > 0 && !this.high.has(K(x, z)); } const id = lotAt(x, z); if (id < 0) return false; for (let a = 0; a < s; a++) for (let b = 0; b < s; b++) { const q = this.low.get(K(x + a, z + b)); if (q || lotAt(x + a, z + b) !== id) return false; const h = this.high.get(K(x + a, z + b)); if (h && (h.up || h.down)) return false; } return t !== 'intake' || this.side(x, z) >= 0; }
  side(x, z) { const id = lotAt(x, z); if (id < 0) return -1; const t = World.lotTiles(SITES[id]); return x + 1 === t[2] ? 0 : x === t[0] ? 2 : z + 1 === t[3] ? 1 : z === t[1] ? 3 : -1; }   // 敷地のどの縁か（トラックが寄せる側）
  put(t, x, z, r, quiet) { if (!FAC[t] || !this.can(t, x, z)) return null; const s = FAC[t].s, e = { t, x, z, r, s, hi: t === 'high', X: (x + s / 2) * T, Z: (z + s / 2) * T, in: [], out: [], side: [], T: 0, act: 0, n: 0, spin: Math.random() * 6 }; e.lot = lotAt(x, z); e.Y = e.lot >= 0 ? SITES[e.lot].y : 0; if (belt_(e)) e.items = []; if (t === 'intake') { e.road = this.side(x, z); e.r = op(e.road); const k = x + ',' + z; e.stk = this.S.stk[k] || (this.S.stk[k] = [0, 0, 0, 0, 0]); } if (t === 'ship') e.road = 0; const G = e.hi ? this.high : this.low; for (let a = 0; a < s; a++) for (let b = 0; b < s; b++) G.set(K(x + a, z + b), e); this.ents.push(e); if (!quiet) this.link(); return e; }
  del(e) { const G = e.hi ? this.high : this.low; for (let a = 0; a < e.s; a++) for (let b = 0; b < e.s; b++) G.delete(K(e.x + a, e.z + b)); this.ents.splice(this.ents.indexOf(e), 1); if (e.stk) { const p = pileOf(e.lot); e.stk.forEach((v, i) => { p[i] += v; }); delete this.S.stk[e.x + ',' + e.z]; } }
  store() { this.S.e = this.ents.filter(e => e.t !== 'ship').map(e => [e.t, e.x, e.z, e.r]); touch(); }
  outs(e) { return e.t === 'ship' ? [] : e.t === 'magnet' || e.t === 'sorter' ? [e.r, (e.r + 1) & 3, (e.r + 3) & 3] : [e.r]; }
  takes(q, r) { return belt_(q) ? q.r !== op(r) : q.t !== 'intake' && (q.t === 'ship' ? r !== op(q.r) : r !== op(q.r)); }
  // e の r の向きの先にいる、受け取れる相手。高さが違う時は、高架の端のマスが昇り降りのリフトになる
  find(e, r) {
    for (let k = 0; k < e.s; k++) { const x = r === 0 ? e.x + e.s : r === 2 ? e.x - 1 : e.x + k, z = r === 1 ? e.z + e.s : r === 3 ? e.z - 1 : e.z + k, c = K(x, z), l = this.low.get(c), h = this.high.get(c); if (e.hi) { if (h) { if (this.takes(h, r)) return h; continue; } if (l && (l.t === 'ship' || (this.takes(l, r) && this.foot(e)))) return l; continue; } if (l) { if (this.takes(l, r)) return l; continue; } if (h && h.r !== op(r) && this.foot(h) && !this.fed(h)) return h; } return null;
  }
  // 発送口へは、高架からそのまま滑り台（chute）で落とせる。向きは問わず、道の上からでもよい
  foot(h) { return lotAt(h.x, h.z) >= 0 && !this.low.has(K(h.x, h.z)); }
  fed(h) { for (let r = 0; r < 4; r++) { if (r === op(h.r)) continue; const q = this.high.get(K(h.x - DX[r], h.z - DZ[r])); if (q && q.r === r) return true; } return false; }
  // つながりを全部調べ直す（置いた時・消した時だけ）
  link() {
    this.rev++; for (const e of this.ents) { e.up = e.down = e.chute = false; e.f = e.r; e.src = 0; } for (const e of this.ents) { e.to = [null, null, null, null]; for (const r of this.outs(e)) { const q = e.to[r] = this.find(e, r); if (!q) continue; if (belt_(q)) { if (r === q.r) q.src = 9; else if (q.src < 9) { q.src = 1; q.fs = r; } if (q.hi && !e.hi) q.up = true; } if (e.hi && !q.hi) { if (q.t === 'ship') e.chute = true; else e.down = true; } } }
    for (const e of this.ents) if (belt_(e) && e.src === 1) e.f = e.fs; for (const e of this.ents) if (belt_(e)) shape(e);
  }
  room(q) { return q.items ? !q.items.length || q.items[q.items.length - 1].p > .34 : q.in.length < 5; }
  give(q, i) { i.p = 0; if (q.items) q.items.push(i); else q.in.push(i); }
  step(dt) {
    const S = this.S, kg0 = TIER[S.tier].kg; this.win[2] += dt;
    for (const e of this.ents) {
      if (e.items) { const I = e.items; if (!I.length) continue; const q = e.to[e.r], ok = q && this.room(q); let lim = ok ? 2 : .97; const v = dt * (e.up || e.down ? .8 : 1.55); for (let k = 0; k < I.length; k++) { const i = I[k]; i.p = Math.min(i.p + v, Math.max(i.p, lim)); lim = i.p - .34; } if (I[0].p >= 1 && ok) this.give(q, I.shift()); continue; }
      e.act = Math.max(0, e.act - dt * .7); const push = (A, dirs) => { if (!A.length) return; for (const r of dirs) { const q = e.to[r]; if (q && this.room(q)) { this.give(q, A.shift()); return; } } }, a = (e.r + 1) & 3, b = (e.r + 3) & 3;
      push(e.out, [e.r]); push(e.side, [a, b]); if (e.side.length > 3 && !e.to[a] && !e.to[b] && e.out.length < 3) e.out.push(e.side.shift());   // 横の出口がつながっていなければ前へ流す
      if (e.t === 'intake') { e.T -= dt; if (e.T <= 0 && e.out.length < 2 && e.to[e.r]) { const i = draw_(e.stk, kg0); if (i) { e.out.push(i); e.act = 1; e.T += .5; this.win[1] += i.kg; S.kg += i.kg; } else e.T = .4; } if (e.T < -.5) e.T = 0; continue; }
      if (e.t === 'ship') { while (e.in.length) { const i = e.in.shift(), v = worth(i); earn(v, 0, i.m, 'fac'); S.earned += v; this.win[0] += v; e.act = 1; e.n++; e.last = i; } continue; }
      if (e.T > 0) { e.T -= dt; e.act = 1; if (e.T <= 0 && e.job) { for (const [i, sd] of e.job) (sd ? e.side : e.out).push(i); e.job = null; } }
      if (e.T <= 0 && e.in.length && e.out.length < 3 && e.side.length < 4) this.work(e, FAC[e.t].T);
    }
    for (const t of this.trucks) t.step(dt); if (this.win[2] > 6) { S.rate += (this.win[0] / this.win[2] - S.rate) * .5; S.kr += (this.win[1] / this.win[2] - S.kr) * .5; if (S.rate < .05) S.rate = 0; this.win = [0, 0, 0]; }
  }
  work(e, T) {   // 設備ごとの仕事
    const i = e.in[0], one = (j, sd) => { e.in.shift(); e.T = T; e.job = [[j, sd]]; };
    if (e.t === 'crusher') { if (i.k === 0) i.k = 1; one(i, false); } else if (e.t === 'magnet') one(i, i.m === 3 || i.m === 4); else if (e.t === 'sorter') one(i, i.m === 2);
    else if (e.t === 'mill') { if (i.m === 2) i.k = 2; one(i, false); }
    else { const ok = j => e.t === 'press' ? j.m >= 3 && j.k < 2 : j.m <= 1 && j.k === 1, bad = e.in.findIndex(j => !ok(j)); if (bad >= 0) { const j = e.in.splice(bad, 1)[0]; e.out.push(j); return; } const m = i.m, same = e.in.filter(j => j.m === m); if (same.length < 2) { if (e.in.length > 3) { const j = e.in.shift(); j.k = 2; e.T = T; e.job = [[j, false]]; } return; } const a = same[0], b = same[1]; e.in = e.in.filter(j => j !== a && j !== b); a.kg += b.kg; a.k = 2; e.T = T; e.job = [[a, false]]; }
  }
}
function draw_(P, kg) {   // 受入ホッパーにある瓦礫から、種類の割合に応じて1つ取り出す
  const s = sum(P); if (s < 1) return null; let r = Math.random() * s, m = 0; for (; m < 4 && (r -= P[m]) > 0; m++); if (P[m] < .5) m = P.indexOf(Math.max(...P)); const q = Math.min(kg, P[m]); P[m] -= q; touch(); return { m, k: 0, kg: q, p: 0, s: Math.random() };
}
// 回収口に入れて、まだトラックが運んでいない瓦礫（敷地ごと）
export const pileOf = id => SV.pile[id] || (SV.pile[id] = [0, 0, 0, 0, 0]);
let plant = null; const getPlant = () => plant || (plant = new Plant()); export const total = () => plant ? plant.S.rate : 0, built = () => !!plant && plant.ents.some(e => e.t !== 'ship');
// 2.23 で、区画ごとの工場をひと続きの工場に作り替えた。前の設備は、払った分を全部返す
function migrate() {
  if (SV.pool) { if (sum(SV.pool) > 1) { const p = pileOf(SV.lot || 0); SV.pool.forEach((v, i) => { p[i] += v; }); } delete SV.pool; } let back = 0; const nice = v => { const k = 10 ** Math.max(0, Math.floor(Math.log10(v)) - 1); return Math.round(v / k) * k; };
  for (const k of Object.keys(SV.fac)) { const [, id] = k.split(':'); if (id === 'w') continue; const q = SITES[+id], S = SV.fac[k]; if (q) { const f = (q.w / .62) ** 2.35; for (const e of S.e || []) back += nice((e[0] === 'ship' ? 20000 : FAC[e[0]] ? FAC[e[0]].price : 0) * f || 1); for (let i = 1; i <= (S.tier || 0); i++) back += nice(TIER[i].price * f); } delete SV.fac[k]; }
  if (SV.gear.trunk) { back += 400000; delete SV.gear.trunk; } for (const k in SV.lots) if (SV.lots[k].st === 'fac') SV.lots[k].st = 'clear'; if (back > 100) { SV.yen += back; touch(); emit('money'); return back; } return 0;
}
export function boot() { const b = migrate(); getPlant().ready(); return b; }
// 留守の間の分: 直前の速さで、たまっていた瓦礫だけを処理したことにする（4時間まで）
export function catchUp() {
  const back = boot(); if (back) setTimeout(() => say(`工場が、道も更地も全部使える作りに変わりました。前の設備の代金 <b>${yenS(back)}</b> を返しました`, 9), 1600); const sec = clamp((Date.now() - (SV.last || Date.now())) / 1000, 0, 14400), S = plant.S; SV.last = Date.now(); if (sec < 90 || !(S.kr > 0) || !(S.rate > 0)) return;
  const A = [...Object.values(SV.pile), ...plant.ents.filter(e => e.stk).map(e => e.stk)], have = A.reduce((a, p) => a + sum(p), 0), kg = Math.min(have, S.kr * sec); if (kg < 1) return; const f = 1 - kg / have; for (const p of A) for (let i = 0; i < 5; i++) p[i] *= f; const v = kg * S.rate / S.kr; S.earned += v; S.kg += kg; earn(v, 0, 0, 'fac'); setTimeout(() => say(`留守のあいだに、工場が <b>${yenS(v)}</b> を売り上げました`, 7), 1500);
}

// ---------- コンベアの形。p=0〜1 の位置 [x,y,z,向きx,向きz]（m） ----------
const hy = (x, z) => World.hgt(x, z) + UP;
function shape(e) {
  const x = e.X, z = e.Z, f = e.f, r = e.r, h = T / 2, L0 = e.Y + BY, a = [x - DX[f] * h, z - DZ[f] * h], b = [x + DX[r] * h, z + DZ[r] * h], ya = e.hi ? hy(...a) : L0, yb = e.chute ? SITES[0].y + 3.3 : e.hi ? hy(...b) : L0; e.ya = ya; e.yb = yb;
  if (e.up || e.down) { const y0 = e.up ? L0 : ya, y1 = e.up ? yb : L0; e.c = p => p < .2 ? [a[0] + DX[f] * h * p * 5, y0, a[1] + DZ[f] * h * p * 5, DX[f], DZ[f]] : p < .8 ? [x, y0 + (y1 - y0) * (p - .2) / .6, z, DX[r], DZ[r]] : [x + DX[r] * h * (p - .8) * 5, y1, z + DZ[r] * h * (p - .8) * 5, DX[r], DZ[r]]; return; }
  if (f === r) { e.c = p => [a[0] + (b[0] - a[0]) * p, ya + (yb - ya) * p, a[1] + (b[1] - a[1]) * p, DX[r], DZ[r]]; return; }
  const cx = x + (DX[r] - DX[f]) * h, cz = z + (DZ[r] - DZ[f]) * h, a0 = Math.atan2(a[1] - cz, a[0] - cx), da = wrap(Math.atan2(b[1] - cz, b[0] - cx) - a0), s = Math.sign(da); e.c = p => { const q = a0 + da * p; return [cx + Math.cos(q) * h, ya + (yb - ya) * p, cz + Math.sin(q) * h, -Math.sin(q) * s, Math.cos(q) * s]; };
}

// ================= 見た目 =================
let cur = null, ghost = null, mode = null, sel = null; const focus = { x: 0, z: 2, px: 14, foot: 0 }; void sel;
export const beltMat = photo({}, { key: 'belt', vcommon: 'attribute float aU; attribute float aOff; varying float vU2; varying float vOf; varying vec3 vR3;', vert: 'vec3 transformed=position; vU2=aU; vOf=aOff; vR3=position;', fcommon: 'varying float vU2; varying float vOf; varying vec3 vR3;', frag: 'float f=fract(vU2*4.-(vOf>.5?0.:uT*6.2)); float c=smoothstep(.0,.06,f)*smoothstep(.2,.14,f); float d=dot(pc(vR3.xz*.5,7.),vec3(.33)); pCol=mix(vec3(.022,.022,.023),vec3(.075,.074,.07),c)+d*.10*vn(vR3.xz*2.); pRough=.85;' });   // aOff=1 のコンベアは止まって見える
const KIND = [], o = new THREE.Object3D(), root = new THREE.Group(); World.W.add(root);
// 品物の形
function itemKinds() {
  const raw = [H.BLOCK, H.CLUSTER, H.PLANK, H.BEAM, H.CABLE], heap = (tint, layer) => [pileGeometry(1.25, 1.1, .5, 6), gearMaterial({ name: 'hp' + layer + tint[0], layer, rep: 1.1, tint, grime: .15 })], mk = (g, m, n = ITEMS, seed) => { if (seed) g.setAttribute('aSeed', new THREE.InstancedBufferAttribute(Float32Array.from({ length: n }, Math.random), 1)); const q = new THREE.InstancedMesh(g, m, n); q.castShadow = q.receiveShadow = true; q.frustumCulled = false; q.count = 0; q.visible = false; q.matrixAutoUpdate = false; q.instanceMatrix.setUsage(THREE.DynamicDrawUsage); World.W.add(q); return q; };
  const rawG = s => { const g = new THREE.BufferGeometry(); for (const k in Play.SG[s].geo.attributes) g.setAttribute(k, Play.SG[s].geo.attributes[k]); g.setDrawRange(0, Play.SG[s].hi); return g; };
  const box = (w, h, d, n) => { const G2 = new THREE.Group(), K = kit(M, G2); return [G2, K, w, h, d, n]; }; void box;
  const merged = (fn) => { const g2 = new THREE.Group(); fn(kit(M, g2)); mergeStatic(g2); return g2.children.filter(c => c.material.colorWrite !== false)[0].geometry; }, all = g => { const h = new THREE.Mesh(chamfer(1, 1, 1, .1), M.rust), g2 = new THREE.Group(); g2.add(h); mergeStatic(g2); return [g, g2.children[0].material]; };
  const bale = (mat) => merged(({ V }) => { V(1.0, .72, .85, mat, 0, .37, 0, undefined, .06); for (const x of [-.28, 0, .28]) V(.035, .76, .89, M.dark, x, .37, 0, undefined, .004); for (let i = 0; i < 9; i++) { const q = V(.2 + (i % 3) * .08, .06, .3, i & 1 ? M.steel : M.rust, -.36 + (i % 3) * .34, .72, -.26 + (i / 3 | 0) * .26, undefined, .01); q.rotation.set(i, i * .7, .2); } });
  const blocks = merged(({ V }) => { for (let i = 0; i < 2; i++) for (let j = 0; j < 2; j++) for (let k = 0; k < 2; k++) V(.47, .3, .43, M.conc, -.25 + i * .5, .27 + k * .32, -.23 + j * .46, undefined, .03); V(1.05, .1, .95, M.dark, 0, .06, 0, undefined, .01); });
  const wood2 = gearMaterial({ name: 'board', layer: L.TIMBER, rep: .9, tint: [1.15, 1.0, .82], grime: .15 }), boards = merged(({ V }) => { for (let k = 0; k < 5; k++) for (let j = 0; j < 3; j++) V(1.15, .1, .28, wood2, (k * 7 % 3) * .03, .16 + k * .115, -.3 + j * .3, undefined, .008); V(.1, .1, .95, M.dark, -.4, .06, 0, undefined, .008); V(.1, .1, .95, M.dark, .4, .06, 0, undefined, .008); });
  const cop = gearMaterial({ name: 'copper', layer: L.IRON, base: [.55, .23, .09], keep: .1, lum: .3, metal: .7, rough: .8, grime: .35 });
  for (let m = 0; m < 5; m++) { const r0 = mk(rawG(raw[m]), Play.SG[raw[m]].mat, ITEMS, true); r0.userData.k = [.34, .34, .36, .27, .34][m]; const [hg, hm] = heap([[1.05, 1.07, 1.1], [1.25, .95, .85], [1.45, 1.15, .8], [.62, .55, .52], [1.5, .75, .4]][m], [L.FRAC, L.BRICK, L.TIMBER, L.RUST, L.IRON][m]), r1 = mk(hg, hm); r1.userData.k = 1; const p = m <= 1 ? blocks : m === 2 ? boards : m === 3 ? bale(M.rust) : bale(cop), [g, mt] = all(p), r2 = mk(g, mt); r2.userData.k = 1; KIND[m] = [r0, r1, r2]; }
}
const sign = (t, c = '#27483a') => new THREE.MeshStandardMaterial({ map: label(t, 512, 120, '#e9e4d2', c, '900 78px "Hiragino Sans","Noto Sans JP","Yu Gothic",sans-serif'), roughness: .7 });
// 設備の模型。前(+x)が出口。幅 5.2 四方
function build(t, s2 = 2) {
  const g = new THREE.Group(), K = kit(M, g), { add, V, CY, EX, tube, cyl } = K, { paint, green, dark, steel, worn, conc, hazard, rust, red, rubber } = M, W = 2.5 * s2, an = {}, keep = [], part = (fn, x = 0, y = 0, z = 0) => { const p = new THREE.Group(); p.position.set(x, y, z); g.add(p); fn(p); mergeStatic(p); keep.push(p); return p; }, legs = (xs, zs, h, m = dark, w = .22) => { for (const x of xs) for (const z of zs) { V(w, h, w, m, x, h / 2, z); V(w * 1.9, .07, w * 1.9, steel, x, .04, z); } }, spout = (x, z, ry = 0) => { const q = new THREE.Group(); q.position.set(x, 0, z); q.rotation.y = ry; g.add(q); V(.9, .12, 1.7, green, -.25, 1.05, 0, q); for (const s of [-1, 1]) V(1.0, .5, .08, green, -.25, 1.3, s * .82, q); V(.06, .5, 1.6, rubber, .22, 1.32, 0, q, .01); }, rail = (x0, z0, x1, z1, y) => { tube([[x0, y + .95, z0], [x1, y + .95, z1]], .03, hazard, g, 1); tube([[x0, y + .5, z0], [x1, y + .5, z1]], .022, paint, g, 1); const n = Math.max(1, Math.round(Math.hypot(x1 - x0, z1 - z0) / 1.1)); for (let i = 0; i <= n; i++) V(.05, .95, .05, paint, x0 + (x1 - x0) * i / n, y + .48, z0 + (z1 - z0) * i / n, g, .008); };
  V(W, .14, W, conc, 0, .06, 0, g, .04);
  if (t === 'intake') {
    for (const s of [-1, 1]) { EX([[-2.4, .1], [1.0, .1], [1.0, 2.5], [-2.4, 1.6]], .16, green, g, .03, s * 2.1); for (let k = 0; k < 4; k++) V(.12, 1.5 + k * .24, .16, green, -2.1 + k * .95, .85 + k * .11, s * 2.24); const o2 = V(3.4, 1.7, .08, worn, -.7, 1.45, s * 1.5); o2.rotation.x = s * .62; } V(.16, 2.3, 4.3, green, 1.0, 1.3, 0); { const o2 = V(1.6, .1, 4.2, conc, -2.0, .55, 0); o2.rotation.z = -.38; } V(.3, .14, 4.3, hazard, -2.42, 1.0, 0); V(3.2, .3, 1.7, dark, -.4, .7, 0);
    V(1.3, 1.1, 2.2, paint, 1.75, .75, 0, g, .06); V(1.0, .9, 1.1, dark, 1.7, 1.7, -1.5); CY(.3, .3, .9, steel, 1.7, 1.75, -.7, g, 'z', 16); spout(2.35, 0); an.pile = new THREE.Mesh(pileGeometry(3.1, 2.8, 1.2), pileMaterial()); an.pile.position.set(-.75, 1.0, 0); an.pile.castShadow = an.pile.receiveShadow = true; g.add(an.pile); keep.push(an.pile); legs([1.0], [-2.1, 2.1], 1.4);
  } else if (t === 'crusher') {
    legs([-1.5, 1.5], [-1.4, 1.4], 1.1); V(4.0, .22, 3.6, dark, 0, 1.15, 0); EX([[-1.7, 1.2], [1.5, 1.2], [1.7, 1.9], [1.2, 3.2], [-1.0, 3.5], [-1.9, 2.4]], 2.5, green, g, .08); for (const s of [-1, 1]) { V(2.6, .16, .1, green, -.1, 1.9, s * 1.32); V(2.2, .16, .1, green, -.1, 2.6, s * 1.32); for (let k = 0; k < 4; k++) V(.14, 1.6, .12, green, -1.2 + k * .75, 2.2, s * 1.32); } 
    for (const s of [-1, 1]) { const w = V(2.0, 1.1, .1, worn, -.9, 3.95, s * 1.15); w.rotation.x = -s * .3; } { const a = V(.1, 1.1, 2.4, worn, -1.95, 3.9, 0); a.rotation.z = .3; const b = V(.1, 1.1, 2.4, worn, .15, 3.95, 0); b.rotation.z = -.25; } { const a = V(2.6, .12, 1.5, rubber, -1.75, 1.9, 0); a.rotation.z = .95; for (const s of [-1, 1]) { const b = V(2.7, .3, .08, green, -1.8, 1.95, s * .82); b.rotation.z = .95; } }
    an.fly = [-1, 1].map(s => part(p => { CY(.95, .95, .26, dark, 0, 0, 0, p, 'z', 28); CY(.98, .98, .1, paint, 0, 0, 0, p, 'z', 28); CY(.22, .22, .5, steel, 0, 0, 0, p, 'z', 14); for (let i = 0; i < 5; i++) { const a = i * 1.257; CY(.2, .2, .3, steel, Math.cos(a) * .58, Math.sin(a) * .58, 0, p, 'z', 12); } }, .55, 2.55, s * 1.62)); V(1.1, .8, .9, paint, 1.7, 1.7, 1.6, g, .05); V(.12, .5, 1.9, dark, 1.2, 2.6, 1.62); rail(-1.9, -1.75, 1.9, -1.75, 1.25); spout(2.35, 0); an.mouth = [-.9, 3.6, 0];
  } else if (t === 'magnet') {
    legs([-2.0, 2.0], [-1.0, 1.0], .95); V(4.9, .14, 1.5, rubber, 0, 1.0, 0); for (const s of [-1, 1]) V(4.9, .3, .1, paint, 0, 1.02, s * .85); for (const x of [-1.5, 1.5]) for (const z of [-1.7, 1.7]) V(.26, 3.6, .26, paint, x, 1.85, z); for (const z of [-1.7, 1.7]) V(3.3, .26, .26, paint, 0, 3.55, z); V(.24, .24, 3.6, paint, -1.5, 3.55, 0); V(.24, .24, 3.6, paint, 1.5, 3.55, 0);
    V(1.7, .75, 2.4, dark, 0, 2.75, .1, g, .08); for (const [x, z] of [[-.7, -.9], [.7, -.9], [-.7, 1.1], [.7, 1.1]]) CY(.03, .03, .5, steel, x, 3.35, z, g, 'y', 6); an.drum = [-1.35, 1.65].map(z => part(p => { CY(.3, .3, 1.5, steel, 0, 0, 0, p, 'x', 18); for (let i = 0; i < 6; i++) V(1.5, .06, .06, dark, 0, Math.cos(i) * .31, Math.sin(i) * .31, p, .008); }, 0, 2.2, z)); V(1.5, .06, 3.0, rubber, 0, 1.9, .15); V(1.5, .06, 3.0, rubber, 0, 2.5, .15); { const c = V(1.6, .1, 1.5, green, 0, 1.35, 2.2); c.rotation.x = .5; } V(.1, .5, 1.3, green, -.8, 1.4, 2.2); V(.1, .5, 1.3, green, .8, 1.4, 2.2); an.tip = [0, 1.85, 0];
  } else if (t === 'sorter') {
    legs([-2.0, 2.0], [-1.6, 1.6], 1.5, paint); V(4.4, .2, .2, paint, 0, 1.5, -1.6); V(4.4, .2, .2, paint, 0, 1.5, 1.6); an.deck = part(p => { const q = new THREE.Group(); q.rotation.z = -.16; p.add(q); V(4.6, .08, 2.7, dark, 0, 0, 0, q); for (let i = 0; i < 22; i++) V(.05, .07, 2.6, steel, -2.15 + i * .205, .07, 0, q, .008); for (let i = 0; i < 5; i++) V(4.5, .05, .05, steel, 0, .06, -1.1 + i * .55, q, .008); for (const s of [-1, 1]) V(4.7, .7, .1, green, 0, .25, s * 1.4, q); V(.1, .7, 2.8, green, -2.3, .3, 0, q); CY(.28, .28, 1.4, paint, .3, .85, 0, q, 'z', 18); V(1.0, .2, 1.8, dark, .3, .6, 0, q); }, 0, 2.05, 0);
    for (const x of [-1.8, 1.8]) for (const z of [-1.6, 1.6]) for (let i = 0; i < 4; i++) CY(.12, .12, .05, steel, x, 1.63 + i * .09, z, g, 'y', 12); V(3.6, .1, 1.6, worn, 0, .95, 0); { const c = V(1.7, .1, 1.7, green, .6, 1.15, 2.0); c.rotation.x = .5; } spout(2.35, 0);
  } else if (t === 'press') {
    V(4.6, .5, 2.4, dark, 0, .4, 0, g, .05); V(2.7, 1.3, 2.2, green, .8, 1.25, 0, g, .07); for (let k = 0; k < 4; k++) V(.14, 1.4, 2.36, green, -.3 + k * .72, 1.25, 0); { for (const s of [-1, 1]) { const a = V(1.7, 1.3, .1, worn, .2, 2.5, s * 1.05); a.rotation.x = -s * .35; } const b = V(.1, 1.3, 2.1, worn, -.75, 2.5, 0); b.rotation.z = .3; const c = V(.1, 1.3, 2.1, worn, 1.15, 2.5, 0); c.rotation.z = -.3; }
    an.ram = part(p => { V(.5, 1.0, 1.9, steel, .0, 0, 0, p, .04); CY(.2, .2, 2.0, M.chrome, -1.1, 0, .5, p, 'x', 16); CY(.2, .2, 2.0, M.chrome, -1.1, 0, -.5, p, 'x', 16); }, -.6, 1.2, 0); for (const z of [-.5, .5]) CY(.34, .34, 1.5, paint, -1.8, 1.2, z, g, 'x', 18); V(.3, 1.5, 1.9, paint, -1.1, 1.2, 0); V(1.1, 1.1, 1.0, paint, -1.7, .95, 1.75, g, .05); CY(.2, .2, .7, dark, -1.7, 1.7, 1.75, g, 'y', 14); for (let i = 0; i < 3; i++) tube([[-1.6, 1.5, 1.5 - i * .1], [-1.9, 2.1, 1.0], [-1.7, 1.55, .55 - i * .1]], .035, rubber, g, 12); spout(2.35, 0); rail(-2.3, -1.9, 2.0, -1.9, .1);
  } else if (t === 'block') {
    V(4.6, .3, 3.0, dark, 0, .3, 0, g, .05); for (const x of [-.9, .9]) for (const z of [-1.3, 1.3]) { CY(.13, .13, 3.0, M.chrome, x, 1.9, z, g, 'y', 16); V(.5, .3, .5, paint, x, .6, z); } V(2.6, .4, 3.2, paint, 0, 3.45, 0, g, .06); V(2.3, .7, 2.4, green, 0, .9, 0, g, .05); an.mold = part(p => { V(2.3, .45, 2.9, paint, 0, 0, 0, p, .05); V(1.9, .3, 2.0, steel, 0, -.35, 0, p, .03); CY(.22, .22, 1.3, steel, 0, .8, 0, p, 'y', 16); }, 0, 2.5, 0); { for (const s of [-1, 1]) { const a = V(1.5, 1.2, .1, worn, -1.5, 3.1, s * .95); a.rotation.x = -s * .3; } const b = V(.1, 1.2, 1.9, worn, -2.25, 3.1, 0); b.rotation.z = .3; V(1.0, .8, 1.3, green, -1.5, 2.2, 0); } legs([-2.0, -1.0], [-.9, .9], 2.0, dark, .16); { const a = V(1.9, .12, 1.3, rubber, -1.9, 1.7, 0); a.rotation.z = 1.05; } V(1.0, 1.2, .8, paint, 1.7, 1.0, -1.7, g, .05); spout(2.35, 0); rail(-2.2, 1.85, 2.2, 1.85, .3);
  } else if (t === 'mill') {
    V(4.4, .4, 2.6, dark, 0, .35, 0, g, .05); V(2.0, 1.9, 2.3, paint, -.9, 1.4, 0, g, .08); an.saw = [-1, 1].map(s => part(p => { CY(.85, .85, .06, steel, 0, 0, 0, p, 'z', 30); for (let i = 0; i < 18; i++) { const a = i / 18 * 6.283, q = V(.16, .1, .07, steel, Math.cos(a) * .88, Math.sin(a) * .88, 0, p, .01); q.rotation.z = a + .5; } CY(.18, .18, .2, dark, 0, 0, 0, p, 'z', 14); }, .75, 1.5, s * .55)); V(1.7, .3, 2.2, green, 1.3, .85, 0, g, .04); { for (const s of [-1, 1]) { const a = V(1.7, 1.0, .1, worn, -.9, 2.8, s * .95); a.rotation.x = -s * .3; } } EX([[1.2, 1.0], [2.3, 1.0], [2.3, 1.9], [1.6, 2.5], [1.2, 2.5]], 2.2, green, g, .05); CY(.35, .35, 2.2, dark, -.9, 3.0, 1.6, g, 'y', 18); { const c = new THREE.CylinderGeometry(.75, .3, 1.1, 20); add(c, steel, -.9, 4.4, 1.6, g); } CY(.75, .75, .8, steel, -.9, 5.3, 1.6, g, 'y', 20); tube([[-.9, 2.2, 1.0], [-.9, 3.4, 1.0], [-.9, 5.2, 1.3]], .16, steel, g, 14); spout(2.35, 0);
  } else if (t === 'ship') {
    const h = W / 2 - .3, np = s2 >> 1; V(W, .5, W, conc, 0, .25, 0, g, .05); for (let k = 0; k <= np; k++) { const z = -h + k / np * h * 2; V(.2, 3.4, .2, dark, -h, 2.1 - .02 * (s2 - 2), z); V(.2, 3.9, .2, dark, h, 2.3 + .02 * (s2 - 2), z); if (k && k < np) V(h * 2, .16, .16, dark, 0, 3.8, z); } { const n = 14 * s2, p = new THREE.PlaneGeometry(W + .6, W + .4, n, 1).rotateX(-Math.PI / 2), a = p.attributes.position; for (let i = 0; i < a.count; i++) a.setY(i, (i % (n + 1)) & 1 ? .05 : -.05); p.computeVertexNormals(); const r = add(p, gearMaterial({ name: 'roof2', layer: L.SHEET, rep: .4, tint: [.62, .8, .72], side: THREE.DoubleSide, metal: .3, grime: .5 }), 0, 4.05 + (s2 - 2) * .06, 0, g); r.rotation.z = .2 / s2; } V(W, .16, .16, dark, 0, 3.8, -h); V(W, .16, .16, dark, 0, 3.8, h); V(.3, .16, W - .2, hazard, W / 2 - .15, .5, 0); const sg = new THREE.Mesh(new THREE.PlaneGeometry(2.4, .56), sign('発 送 口')); sg.position.set(W / 2 + .25, 3.6, 0); sg.scale.setScalar(1 + (s2 - 2) * .25); sg.rotation.y = Math.PI / 2; g.add(sg); keep.push(sg); an.stock = [];
  }
  if (t !== 'ship') { an.lamp = CY(.09, .09, .18, red.clone(), -2.1, 1.0 + (t === 'intake' ? 1.6 : 0), -2.15, g); keep.push(an.lamp); }
  mergeStatic(g, keep); return { g, an };
}
const facing = e => e.t === 'intake' ? op(e.road) : e.t === 'ship' ? e.road : e.r;
// ---------- 機械は1台ずつ、コンベアは 24×24 マスごとにまとめて1つの形にする。変わった所だけ作り直す ----------
const models = new Map(), chunks = new Map(), CH = 24; let seenRev = -1;
function rebuild() {
  if (!KIND.length) itemKinds(); const P = plant; seenRev = P.rev; for (const [e, m] of models) if (!P.ents.includes(e)) { root.remove(m.g); models.delete(e); } const G = new Map();
  for (const e of P.ents) { if (!e.items) { let m = models.get(e); if (!m) { m = build(e.t, e.s); m.g.position.set(e.X, e.Y, e.Z); m.g.scale.setScalar(MS); root.add(m.g); models.set(e, m); } m.g.rotation.y = -facing(e) * Math.PI / 2; continue; } const k = Math.floor(e.x / CH) + ',' + Math.floor(e.z / CH); let g = G.get(k); if (!g) G.set(k, g = []); g.push(e); }
  for (const [k, c] of chunks) if (!G.has(k)) { c.drop(); chunks.delete(k); } for (const [k, E] of G) { const key = E.map(e => [e.t, e.x, e.z, e.r, e.f, e.up ? 1 : 0, e.down ? 1 : 0, e.chute ? 1 : 0].join()).join(';'); let c = chunks.get(k); if (c && c.key === key) { c.E = E; let v = 0; for (const e of E) { e.v0 = v; v += e.nv = vcount(e); } continue; } if (c) c.drop(); chunks.set(k, chunk(E, key)); } root.updateMatrixWorld(true); solids(); fleet(); if (!cur) Play.unstick();
}
const vcount = e => e.up || e.down ? 8 : e.f === e.r ? 4 : 14;
function chunk(E, key) {
  const st = new THREE.Group(), P = [], Nn = [], U2 = [], I = [], box = (w, h, d, m, x, y, z, ry = 0, rz = 0) => { const q = new THREE.Mesh(chamfer(w, h, d, .015), m); q.position.set(x, y, z); q.rotation.set(0, ry, rz, 'YXZ'); q.castShadow = q.receiveShadow = true; st.add(q); }, w = .55; let cx = 0, cz = 0;
  const strip = (pts) => { const k0 = P.length / 3; pts.forEach((p, i) => { for (const q of [-1, 1]) { P.push(p[0] - p[4] * w * q, p[1] + .005, p[2] + p[3] * w * q); Nn.push(0, 1, 0); U2.push(i / (pts.length - 1)); } }); for (let i = 0; i < pts.length - 1; i++) { const a = k0 + i * 2; I.push(a, a + 1, a + 2, a + 1, a + 3, a + 2); } };
  for (const e of E) {
    const { X: x, Z: z, r, f } = e, sx = -DZ[r], sz = DX[r], ry = -r * Math.PI / 2, gy = World.hgt(x, z), frame = e.hi ? M.paint : M.green; cx += x; cz += z; e.v0 = P.length / 3; e.nv = vcount(e);
    if (e.up || e.down) {   // 昇り降りのリフト: 鉄骨の塔と、縦に回るバケット
      const y0 = e.Y, y1 = Math.max(e.ya, e.yb), h = y1 - y0 + 1.5; for (const a of [-.8, .8]) for (const b of [-.8, .8]) box(.12, h, .12, frame, x + a, y0 + h / 2, z + b); for (let k = 0; k < 4; k++) { const y = y0 + 1.6 + k * (h - 1.7) / 3; for (const b of [-.8, .8]) { box(1.6, .08, .08, frame, x, y, z + b); box(.08, .08, 1.6, frame, x + b, y, z); } } box(1.3, .12, 1.3, M.dark, x, y0 + .1, z); box(1.75, .1, 1.75, M.dark, x, y0 + h, z); box(.5, .4, .7, M.green, x, y0 + h + .25, z); for (const s of [-1, 1]) box(.05, h - .4, .3, M.rubber, x + sx * s * .5, y0 + h / 2, z + sz * s * .5, ry); 
      const A = e.c(0), B = e.c(.2), C = e.c(.8), D = e.c(1); strip([A, B]); strip([C, D]); for (const [q, y] of [[A, A[1]], [D, D[1]]]) for (const s of [-1, 1]) box(1.0, .2, .07, frame, (q[0] + x) / 2 - q[4] * s * .62, y, (q[2] + z) / 2 + q[3] * s * .62, -Math.atan2(q[4], q[3])); continue;
    }
    const n = f === r ? 1 : 6; strip(Array.from({ length: n + 1 }, (_, i) => e.c(i / n))); const ym = (e.ya + e.yb) / 2, rz = Math.atan2(e.yb - e.ya, T), l = Math.hypot(T, e.yb - e.ya) + .02;
    if (f === r) { for (const s of [-1, 1]) box(l, e.hi ? .34 : .23, .08, frame, x + sx * s * .62, ym - (e.hi ? .06 : .02), z + sz * s * .62, ry, rz); box(l, .05, 1.08, M.dark, x, ym - .11, z, ry, rz); if (e.hi) for (const s of [-1, 1]) { box(l, .04, .04, M.hazard, x + sx * s * .66, ym + .75, z + sz * s * .66, ry, rz); box(.04, .75, .04, M.hazard, x + sx * s * .66, ym + .38, z + sz * s * .66); } }
    else { const px = x + (DX[r] - DX[f]) * T / 2, pz = z + (DZ[r] - DZ[f]) * T / 2, a0 = Math.atan2(z - DZ[f] * T / 2 - pz, x - DX[f] * T / 2 - px), da = wrap(Math.atan2(z + DZ[r] * T / 2 - pz, x + DX[r] * T / 2 - px) - a0); for (const R of [T / 2 + .62, T / 2 - .62]) for (let i = 0; i < 4; i++) { const a = a0 + da * (i + .5) / 4; box(.08, e.hi ? .34 : .23, R * Math.abs(da) / 4 + .05, frame, px + Math.cos(a) * R, ym - .02, pz + Math.sin(a) * R, -a); if (e.hi) box(.04, .04, R * Math.abs(da) / 4 + .05, M.hazard, px + Math.cos(a) * R, ym + .75, pz + Math.sin(a) * R, -a); } box(.95, .05, .95, M.dark, x, ym - .11, z); }
    if (!e.hi) { if (f === r) for (const s of [-1, 1]) box(.1, BY - .1, .1, M.dark, x + sx * s * .55, e.Y + (BY - .1) / 2, z + sz * s * .55, ry); else box(.16, BY - .1, .16, M.dark, x, e.Y + (BY - .1) / 2, z); }
    else if ((e.x + e.z) % 3 === 0 && !plant.low.has(K(e.x, e.z)) && !World.onPave(x, z)) { const h = ym - .3 - gy; for (const s of [-1, 1]) { box(.16, h, .16, frame, x + sx * s * .5, gy + h / 2, z + sz * s * .5); box(.4, .2, .4, M.conc, x + sx * s * .5, gy + .08, z + sz * s * .5); } box(.1, .1, 1.1, frame, x, gy + h * .45, z, ry); box(.14, .18, 1.5, frame, x, ym - .24, z, ry); }   // 柱は、車道の上には立てない
  }
  mergeStatic(st); root.add(st); const g = new THREE.BufferGeometry(), nv = P.length / 3; g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(Nn, 3)); g.setAttribute('aU', new THREE.Float32BufferAttribute(U2, 1)); g.setAttribute('aOff', new THREE.BufferAttribute(new Float32Array(nv).fill(1), 1)); g.setIndex(I); g.computeBoundingSphere(); const top = new THREE.Mesh(g, beltMat); top.receiveShadow = true; root.add(top);
  return { key, E, st, top, x: cx / E.length, z: cz / E.length, drop() { root.remove(st, top); st.traverse(q => q.geometry && q.geometry.dispose()); g.dispose(); } };
}

// ---------- トラック。世界の道を走る。瓦礫は、着いた時に初めて受入ホッパーへ入る ----------
const pool = [], MAXT = 10;
function getTruck() { let t = pool.find(q => !q.busy); if (!t && pool.length < MAXT) { t = { T: new Truck(M, World.W, pool.length & 1 ? M.green : null), busy: false }; pool.push(t); } if (t) { t.busy = true; t.T.root.visible = true; } return t; }
class Haul {
  constructor(e, n) { this.e = e; this.s = 'wait'; this.t = 1 + n * 5; this.d = 0; this.P = null; this.fill = 0; this.tip = 0; this.tr = null; this.n0 = e.n; this.q = SITES[e.lot]; this.kg = 0; this.src = -1; }
  get k() { return .8 + plant.S.tier * .16; }
  free() { if (this.tr) { this.tr.busy = false; this.tr.T.root.visible = false; this.tr = null; } }
  // 道すじ: 道 → 敷地の外まわり → 設備の横
  plan(out) {
    const e = this.e, q = this.q, r = e.road, m = 2.2, hx = q.hx + m, hz = q.half + m, ax = e.X - q.cx, az = e.Z - q.z, st = r === 0 ? [hx, az] : r === 2 ? [-hx, az] : r === 1 ? [ax, hz] : [ax, -hz], A = this.src === e.lot ? [[q.cx + hx, q.z + clamp(q.u * 7.6, -hz, hz)]] : World.route(this.src, e.lot, .8), g = A[A.length - 1], ring = ringPath(g[0] - q.cx, g[1] - q.z, ...st, hx, hz).map(p => [q.cx + p[0], q.z + p[1]]), P = [...A, ...ring]; if (P.length < 2) P.unshift([P[0][0] + .1, P[0][1]]); if (out) P.reverse();
    const L2 = [0]; for (let i = 1; i < P.length; i++) L2.push(L2[i - 1] + Math.hypot(P[i][0] - P[i - 1][0], P[i][1] - P[i - 1][1])); this.P = P; this.L = L2; this.i = 0; this.d = 0;
  }
  at(d) { const { P, L } = this; let i = Math.min(this.i, P.length - 2); while (i < P.length - 2 && L[i + 1] < d) i++; while (i > 0 && L[i] > d) i--; this.i = i; const t = clamp((d - L[i]) / (L[i + 1] - L[i] || 1), 0, 1); return [P[i][0] + (P[i + 1][0] - P[i][0]) * t, P[i][1] + (P[i + 1][1] - P[i][1]) * t]; }
  // 運ぶ瓦礫のある回収口を選ぶ（ほかのトラックが取りに行っている分は除く）
  pick() { const cap = TIER[plant.S.tier].kg * 40; if (sum(this.e.stk) > cap * 2.5 || !this.e.to[this.e.r]) return false; let b = -1, bv = 0; for (const id in SV.pile) { let v = sum(SV.pile[id]); for (const t of plant.trucks) if (t.src === +id && t.kg) v -= t.kg; if (v < 1) continue; const c = Math.min(v, cap), q = SITES[id], s = c / (300 + Math.hypot(q.cx - this.e.X, q.z - this.e.Z)); if (s > bv) { bv = s; b = +id; this.kg = c; } } if (b < 0) { this.kg = 0; return false; } this.src = b; return true; }
  unload() { const p = pileOf(this.src), s = sum(p), f = Math.min(1, this.kg / (s || 1)); for (let i = 0; i < 5; i++) { const v = p[i] * f; p[i] -= v; this.e.stk[i] += v; } this.kg = 0; touch(); }
  step(dt) {
    const inn = this.e.t === 'intake', k = this.k; if (this.s === 'wait') { this.t -= dt; if (this.t > 0) return; if (inn ? !this.pick() : this.e.n - this.n0 < 6) { this.t = 1; return; } if (!inn) this.src = -1; this.tr = getTruck(); this.plan(false); this.s = 'in'; this.fill = inn ? 1 : 0; this.tip = 0; this.v0 = 0; this.stop = 0; this.yaw = undefined; }
    let mv = 0; if (this.s === 'load') { this.t += dt; if (inn) { this.tip = Math.min(.85, this.t * .5); this.fill = Math.max(0, 1 - this.t * .32); if (this.kg && this.t > 1.2) this.unload(); if (this.t > 3.6) this.go(); } else { this.fill = Math.min(1, (this.e.n - this.n0) / 30); if (this.fill >= 1 || (this.t > 40 && this.fill > .1)) { this.n0 = this.e.n; this.go(); } } }
    else {
      const E = this.L[this.L.length - 1], f = this.at(Math.min(E, this.d + 6 * k)), pl = Play.ex, near = pl && this.stop < 5 && Math.hypot(f[0] - World.wx(pl.x), f[1] - World.wz(pl.z)) < 3.6 * k + pl.K * World.F.u * 2.2, want = near ? 0 : Math.min(12, Math.sqrt(Math.max(0, E - this.d) * 5) + .25); this.stop = near ? this.stop + dt : Math.max(0, this.stop - dt * .5);   // 前に人や重機が居れば待つ。5秒たっても動かなければ通り抜ける
      this.v0 += clamp(want - this.v0, -14 * dt, 5 * dt); mv = this.v0 * dt; this.d += mv; this.tip = Math.max(0, this.tip - dt * .6); if (this.d >= E - .06) { if (this.s === 'in') { this.s = 'load'; this.t = 0; } else { this.s = 'wait'; this.t = .5; this.free(); return; } }
    }
    const Tk = this.tr && this.tr.T; if (!Tk) return; const a = this.at(Math.max(0, this.d - 1.9 * k)), b = this.at(this.d + 1.9 * k), cx = World.wx(camera.position.x), cz = World.wz(camera.position.z), vis = Math.hypot(a[0] - cx, a[1] - cz) < 700; Tk.root.visible = vis; if (!vis) return; const ya = World.hgt(a[0], a[1]), yb = World.hgt(b[0], b[1]); if (Math.hypot(b[0] - a[0], b[1] - a[1]) > .2) { const w = Math.atan2(-(b[1] - a[1]), b[0] - a[0]); this.yaw = this.yaw === undefined ? w : this.yaw + wrap(w - this.yaw) * Math.min(1, dt * 7); }
    Tk.tip = this.tip; Tk.setFill(this.fill); Tk.place((a[0] + b[0]) / 2, (ya + yb) / 2 + .06, (a[1] + b[1]) / 2, this.yaw || 0, k, mv); Tk.root.rotation.z = Math.atan2(yb - ya, 3.8 * k);
  }
  go() { this.s = 'out'; this.v0 = 0; this.plan(true); }
}
// 敷地の外周を、近いほうへ回る
function ringPath(x0, z0, x1, z1, A, B) {
  const per = (x, z) => { x /= A; z /= B; const m = Math.max(Math.abs(x), Math.abs(z)) || 1; x /= m; z /= m; return z >= 1 - 1e-6 && x > -1 ? (x + 1) / 2 : x >= 1 - 1e-6 ? 1 + (1 - z) / 2 : z <= -1 + 1e-6 ? 2 + (1 - x) / 2 : 3 + (z + 1) / 2; }, pt = s => { s = ((s % 4) + 4) % 4; const k = Math.floor(s), t = (s - k) * 2 - 1; return k === 0 ? [t * A, B] : k === 1 ? [A, -t * B] : k === 2 ? [-t * A, -B] : [-A, t * B]; };
  const a = per(x0, z0), b = per(x1, z1); let d = ((b - a) % 4 + 4) % 4; if (d > 2) d -= 4; const L2 = [pt(a)], n = Math.max(2, Math.ceil(Math.abs(d) * 9)); for (let i = 1; i < n; i++) L2.push(pt(a + d * i / n)); L2.push([x1, z1]); return L2;
}
function fleet() { const E = plant.ents.filter(e => e.t === 'intake' || e.t === 'ship'); plant.trucks = plant.trucks.filter(t => { if (E.includes(t.e)) return true; t.free(); return false; }); for (const e of E) { let n = plant.trucks.filter(t => t.e === e).length; for (; n < (e.t === 'intake' ? 2 : 1); n++) plant.trucks.push(new Haul(e, n)); } }

// ---------- 出入り（建てる時だけ、真上から見る）----------
export function enter(at) {
  cur = getPlant(); cur.land(); cur.ready(); cur.link(); yaw0 = view.yaw; const q = at !== undefined && at !== null ? SITES[at] : null; focus.x = q ? q.cx : World.wx(Play.ex.x); focus.z = q ? q.z : World.wz(Play.ex.z); focus.px = clamp(Math.min(view.w, view.h) / ((q ? Math.min(q.half, 30) : 16) * 2.3 / T), 5, 40); mode = null; focus.foot = foot(); field(); setMode(null); flows();
}
export function leave() { if (!cur) return; cancel(); cur.store(); setMode(null); for (const q of [mark && mark.g, arrows, land]) if (q) q.visible = false; cur = null; document.body.classList.remove('put'); view.cut = 0; view.yaw = yaw0; view.glide = 1.6; $('pal').innerHTML = $('fbar').innerHTML = ''; solids(); Play.unstick(); flush(true); }
export function reset() { if (plant) for (const t of plant.trucks) t.free(); for (const m of models.values()) root.remove(m.g); models.clear(); for (const c of chunks.values()) c.drop(); chunks.clear(); plant = null; seenRev = -1; SV.pile = {}; boot(); }
// 設備にぶつかる: 今いる敷地の近くにある機械とリフトだけ
export function solids() { const O = Play.env.solids; O.length = 0; if (!plant) return; const u = World.F.u, q = SITES[World.F.id]; for (const e of plant.ents) { if (World.rectDist(q, e.X, e.Z) > 12) continue; if (!e.items) O.push([World.lx(e.X), World.lz(e.Z), T * e.s * .485 / u, T * e.s * .485 / u]); else if (e.up || e.down) O.push([World.lx(e.X), World.lz(e.Z), .8 / u, .8 / u]); } }

// ---------- 毎コマ ----------
export const hear = { hum: 0, belt: 0 }; const cp = new THREE.Vector3(); let calm = 0;
export function update(dt, time) {
  if (!plant) return; if (calm++ % 20 === 0 && !cur) { if (plant.land()) plant.evict(); plant.ready(); } if (!plant.ents.length) return; if (seenRev !== plant.rev) rebuild(); if (dt) plant.step(Math.min(dt, .1));
  const cx = cur ? focus.x : World.wx(camera.position.x), cz = cur ? focus.z : World.wz(camera.position.z), R = cur ? 90 + 300 / focus.px * 8 : 420, n = KIND.map(k => k.map(() => 0)); hear.hum = hear.belt = 0;
  for (const [e, m] of models) { const d = Math.hypot(e.X - cx, e.Z - cz); m.g.visible = d < R + 200; if (d < 170) { animate(e, m, dt, time); hear.hum = Math.max(hear.hum, clamp(e.act, 0, 1) * clamp(1.1 - d / 60, 0, 1)); } }
  for (const c of chunks.values()) {
    const d = Math.hypot(c.x - cx, c.z - cz); c.st.visible = c.top.visible = d < R + 200; if (!c.st.visible) continue; const A = c.top.geometry.attributes.aOff; let ch = false; for (const e of c.E) { const off = e.items.length ? 0 : 1; if (A.array[e.v0] !== off) { A.array.fill(off, e.v0, e.v0 + e.nv); ch = true; } if (off || d > R) continue; hear.belt = Math.max(hear.belt, .7 * clamp(1 - Math.hypot(e.X - cx, e.Z - cz) / 45, 0, 1)); for (const i of e.items) { const p = e.c(Math.min(1, i.p)); item(n, i, p[0], p[1] + (i.k ? 0 : .17), p[2], -Math.atan2(p[4], p[3])); } } if (ch) A.needsUpdate = true;   // 品物が乗っているコンベアだけが回る
  }
  for (const [e, m] of models) if (e.t === 'ship' && e.last && m.g.visible) { const t = plant.trucks.find(q => q.e === e), nc = Math.floor(e.s * 1.5), w = Math.min(nc * nc * 1.4 | 0, e.n - (t ? t.n0 : 0)), a = m.g.rotation.y, c = Math.cos(a), s = Math.sin(a); for (let k = 0; k < w; k++) { const X = ((k % nc) * 1.35 - (nc - 1) * .675 - .15) * MS, Y = (.5 + (k / (nc * nc) | 0) * .85) * MS, Z = (((k / nc | 0) % nc) * 1.35 - (nc - 1) * .675) * MS; item(n, { ...e.last, s: k * .37 }, e.X + X * c + Z * s, e.Y + Y + (e.last.k ? 0 : .2), e.Z - X * s + Z * c, a); } }
  KIND.forEach((k, a) => k.forEach((m, b) => { m.count = n[a][b]; m.visible = m.count > 0; if (m.count) { m.instanceMatrix.clearUpdateRanges(); m.instanceMatrix.addUpdateRange(0, m.count * 16); m.instanceMatrix.needsUpdate = true; } }));
  if (!cur) return; snd.frame({ scrape: 0, rumble: 0, crush: .3 * hear.hum, track: 0, load: .2, arm: 0, engine: 0, pitch: .8, hum: hear.hum, belt: hear.belt });
}
function item(n, i, x, y, z, ry) { const m = KIND[i.m][i.k], c = n[i.m][i.k]; if (c >= ITEMS) return; n[i.m][i.k]++; o.position.set(x, y, z); o.rotation.set(0, ry + (i.k ? 0 : i.s * 6), 0); o.scale.setScalar(m.userData.k * MS); o.updateMatrix(); m.setMatrixAt(c, o.matrix); }
function animate(e, m, dt, time) {
  const a = m.an, k = e.act; e.spin += dt * k * 7; if (a.fly) for (const f of a.fly) f.rotation.z = -e.spin; if (a.drum) for (const f of a.drum) f.rotation.x = e.spin; if (a.saw) for (const f of a.saw) f.rotation.z = -e.spin * 3; if (a.deck) { a.deck.position.y = 2.05 + Math.sin(time * 60) * .025 * k; a.deck.position.x = Math.cos(time * 60) * .025 * k; }
  const hit = q => { if (q > .97 && !e.hit) { e.hit = 1; if (cur) snd.stamp(); } if (q < .5) e.hit = 0; }; if (a.ram) { const q = e.T > 0 ? Math.sin(Math.min(1, 1 - e.T / FAC.press.T) * Math.PI) : 0; a.ram.position.x = -.6 + q * 1.5; hit(q); } if (a.mold) { const q = e.T > 0 ? Math.min(1, Math.sin(Math.min(1, 1 - e.T / FAC.block.T) * Math.PI) * 1.4) : 0; a.mold.position.y = 2.5 - q * .85 + (q > .95 ? Math.sin(time * 70) * .015 : 0); hit(q); }
  if (a.pile) { const f = clamp(sum(e.stk) / (TIER[plant.S.tier].kg * 50), 0, 1); a.pile.scale.y += (f - a.pile.scale.y) * .05; a.pile.visible = a.pile.scale.y > .01; } if (a.lamp) a.lamp.visible = k < .05 || time * 4 % 1 < .55; if (a.mouth && k > .5 && Math.random() < .06) { const p = m.g.localToWorld(cp.set(...a.mouth)), s = MS / World.F.u; dust.add(p.x, p.y, p.z, rand(1, 1.8) * s, .15, 1.8, rand(-.3, .3) * s, .5 * s, rand(-.3, .3) * s); }
}

// ---------- 建てる: 真上から見る編集画面。操作は現場のコンベア(line.js)と同じ。「完成」まで何度でも戻せて、代金も全部戻る ----------
const ptr = new Map(); let one = null, multi = false, from = null, before = null, sure = 0, yaw0 = 0, arrows = null, lastR = 0, land = null, landKey = '';
const foot = () => mode ? 0 : view.h < 480 ? 84 : 186, upp = () => T / focus.px;   // px = 1マスが画面で何ピクセルか
export const FOV = 16;   // 望遠で見て、高い物と低い物が横にずれて見えないようにする
export function cam(dt, fly) {
  focus.foot += (foot() - focus.foot) * Math.min(1, (dt || .016) * 9); if (Math.abs(camera.fov - FOV) > .05) { camera.fov += (FOV - camera.fov) * Math.min(1, (dt || .016) * 7); camera.updateProjectionMatrix(); } const b = World.span(Play.roam()); focus.x = clamp(focus.x, b[0] - 20, b[1] + 20); focus.z = clamp(focus.z, b[2] - 20, b[3]);
  const F = World.F, u = upp(), y0 = World.hgt(focus.x, focus.z); focus.y = focus.y === undefined || !fly && Math.abs(focus.y - y0) > 60 ? y0 : focus.y + (y0 - focus.y) * .15; const h = u * view.h / (2 * Math.tan(camera.fov * Math.PI / 360)); focus.h = focus.y + h; camera.position.set(World.lx(focus.x), World.ly(focus.h), World.lz(focus.z + focus.foot / 2 * u)); camera.rotation.set(-Math.PI / 2, 0, 0, 'YXZ'); view.dist = h / F.u; view.cut = fly ? 0 : (h - 11) / F.u; frameOf(view.dist); scene.fog.density *= .2; camera.updateMatrixWorld(); view.trauma = 0; sunAt(Math.round(World.lx(focus.x) / 6) * 6, Math.round(World.lz(focus.z) / 6) * 6);
}
// 画面の点 → 世界の点。坂の上でもずれないよう、地面の高さで計り直す
function ground(px, py, up = 0) { const u = upp(), dx = (px - view.w / 2) * u, dz = (py - view.h / 2) * u, cz = focus.z + focus.foot / 2 * u, H0 = focus.h - focus.y; let y = focus.y; for (let i = 0; i < 3; i++) { const k = (focus.h - y) / H0; y = World.hgt(focus.x + dx * k, cz + dz * k) + up; } const k = (focus.h - y) / H0; return [focus.x + dx * k, cz + dz * k]; }
const tile = (px, py, s = 1) => { const [x, z] = ground(px, py, mode === 'high' ? UP : 0); return [Math.floor(x / T - (s - 1) / 2), Math.floor(z / T - (s - 1) / 2)]; };
// 使える土地に、マス目を敷いて見せる。明るい所=何でも置ける更地、青い所=高架だけの道
function field() {
  const key = [...Array(28).keys()].map(i => lotOf(i).st !== 'ruin' ? 1 : 0).join('') + Play.roam(); if (key !== landKey) {
    landKey = key; if (land) { root.remove(land); land.geometry.dispose(); } const P = [], C = [], I = [], run = (x0, x1, z, k) => { for (let x = x0; x < x1; x += 4) { const a = x * T, b = Math.min(x1, x + 4) * T, n = P.length / 3; for (const [X, Z] of [[a, z * T], [b, z * T], [a, (z + 1) * T], [b, (z + 1) * T]]) { P.push(X, World.hgt(X, Z) + .12, Z); C.push(k); } I.push(n, n + 2, n + 1, n + 1, n + 2, n + 3); } }, b = World.span(Play.roam()), z0 = Math.floor(b[2] / T), z1 = 12;
    const lots = SITES.filter(q => lotOf(q.id).st !== 'ruin'); for (const q of lots) { const t = World.lotTiles(q), n = P.length / 3, x0 = t[0] * T, z00 = t[1] * T, x1 = (t[2] + 1) * T, z11 = (t[3] + 1) * T; for (const [X, Z] of [[x0, z00], [x1, z00], [x0, z11], [x1, z11]]) { P.push(X, q.y + .12, Z); C.push(0); } I.push(n, n + 2, n + 1, n + 1, n + 2, n + 3); }
    for (let z = z0; z < z1; z++) { let s = null; const W = z * T < -640 ? [-10, 180] : [-75, 70]; for (let x = W[0]; x <= W[1]; x++) { const on = x < W[1] && World.landAt(x, z) === 1000; if (on && s === null) s = x; else if (!on && s !== null) { run(s, x, z, 1); s = null; } } }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('aK', new THREE.Float32BufferAttribute(C, 1)); g.setIndex(I); land = new THREE.Mesh(g, landMat); land.renderOrder = 4; land.frustumCulled = false; root.add(land); land.updateMatrixWorld(true);
  } land.visible = true;
}
const landMat = new THREE.ShaderMaterial({ transparent: true, depthTest: false, depthWrite: false, side: THREE.DoubleSide, vertexShader: 'attribute float aK; varying float k; varying vec2 p; void main(){ k=aK; p=position.xz; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }', fragmentShader: `varying float k; varying vec2 p; void main(){ vec2 g=p/${T.toFixed(1)}, w=fwidth(g), f=abs(fract(g-.5)-.5)/max(w,1e-4); float l=1.-min(min(f.x,f.y),1.), v=clamp(1.-max(w.x,w.y)*3.,0.,1.); vec3 c=k>.5?vec3(.35,.72,1.):vec3(1.,.95,.82); gl_FragColor=vec4(c,(k>.5?.16:.10)+l*v*.32); }` });
const flat = (g2, c, o2, ro) => { const m = new THREE.Mesh(g2, new THREE.MeshBasicMaterial({ color: c, transparent: true, opacity: o2, depthTest: false, depthWrite: false, fog: false, side: THREE.DoubleSide })); m.renderOrder = ro; return m; }, quad = (w, d, c, o2, ro = 8) => flat(new THREE.PlaneGeometry(w, d).rotateX(-Math.PI / 2), c, o2, ro);
const arrowG = new THREE.ShapeGeometry(new THREE.Shape([[-.9, -.28], [.2, -.28], [.2, -.7], [1.0, 0], [.2, .7], [.2, .28], [-.9, .28]].map(q => new THREE.Vector2(...q)))).rotateX(-Math.PI / 2);

const topY = (x, z, hi) => World.hgt((x + .5) * T, (z + .5) * T) + (hi ? UP + .4 : .3);

// ---- 一覧と段階を丸ごと覚え、変わった分だけ置き直し、差額を払う（減った分は全額もどる） ----
const list = () => cur.ents.filter(e => e.t !== 'ship').map(e => [e.t, e.x, e.z, e.r]), snapS = () => ({ L: list(), tier: cur.S.tier, dock: cur.S.dock || 0 }), same = (a, b) => a.tier === b.tier && a.dock === b.dock && a.L.length === b.L.length && (k => b.L.every(q => k.has(String(q))))(new Set(a.L.map(String)));
const worthOf = q => { let v = 0; for (const e of q.L) v += cost(e[0]); for (let k = 1; k <= q.tier; k++) v += TIER[k].price; for (let k = 1; k <= q.dock; k++) v += DOCK[k].price; return v; };
function apply(b) {   // 払えなければ何もしない
  const d = worthOf(b) - worthOf(snapS()); if (d > 0 && !pay(d)) { poor(d); return false; } if (d < 0) { SV.yen -= d; emit('money'); } const key = q => q[0] + ',' + q[1] + ',' + q[2], want = new Map(b.L.map(q => [key(q), q]));
  for (const e of [...cur.ents]) if (e.t !== 'ship' && !want.has(key([e.t, e.x, e.z]))) cur.del(e); if (b.dock !== (cur.S.dock || 0)) { cur.S.dock = b.dock; if (cur.ship) cur.del(cur.ship); cur.ship = null; cur.ready(); } const have = new Map(cur.ents.map(e => [key([e.t, e.x, e.z]), e])); for (const q of b.L) { const e = have.get(key(q)); if (e) e.r = q[3]; else cur.put(...q, true); } cur.S.tier = b.tier; cur.link(); cur.store(); return true;
}
function edit(b) { const base = snapS(); if (same(base, b) || !apply(b)) { bar(); return false; } flows(); bar(); palette(); return true; }
const withL = L2 => ({ ...snapS(), L: L2 });
const poor = d => { snd.impact(.3); toast('⚠ お金が足りません', `あと ${yenS(d - SV.yen)}`); };

// ---- 流れの矢印: 発送口まで続いていれば緑、切れていれば赤 ----
function flows() {
  if (!cur) return; const back = new Map(), ok = new Set(), Q = []; for (const e of cur.ents) for (const q of e.to) if (q) { let a = back.get(q); if (!a) back.set(q, a = []); a.push(e); } if (cur.ship) { ok.add(cur.ship); Q.push(cur.ship); } while (Q.length) for (const p of back.get(Q.pop()) || []) if (!ok.has(p)) { ok.add(p); Q.push(p); }
  const E = cur.ents.filter(e => e.t !== 'ship'); if (!arrows || arrows.max < E.length) { if (arrows) root.remove(arrows); arrows = new THREE.InstancedMesh(arrowG, new THREE.MeshBasicMaterial({ transparent: true, opacity: .92, depthTest: false, depthWrite: false, fog: false }), arrows ? E.length * 2 : Math.max(512, E.length)); arrows.max = arrows.instanceMatrix.count; arrows.frustumCulled = false; arrows.renderOrder = 7; root.add(arrows); arrows.updateMatrixWorld(true); }
  arrows.visible = true; let n = 0; const c = new THREE.Color(); for (const e of E) { const b = !!e.items, f = b ? 0 : T * .95; o.position.set(e.X + DX[e.r] * f, topY(e.x, e.z, e.hi), e.Z + DZ[e.r] * f); o.rotation.set(0, -e.r * Math.PI / 2, 0); o.scale.setScalar(b ? .5 : .75); o.updateMatrix(); arrows.setMatrixAt(n, o.matrix); arrows.setColorAt(n++, c.setHex(!ok.has(e) ? 0xf0503c : e.hi ? 0x4fd8e8 : 0x46d07a)); } arrows.count = n; arrows.instanceMatrix.needsUpdate = true; if (arrows.instanceColor) arrows.instanceColor.needsUpdate = true;
}

// ---- コンベア: 始点と終点（空きマス・コンベア・設備のどれでも）の間を、曲がり少なくつなぐ。hi なら高架で、両端のマスが自動でリフトになる ----
function route(a, b, hi) {
  const lo = (x, z) => cur.low.get(K(x, z)), up = (x, z) => cur.high.get(K(x, z)), G = hi ? up : lo, top = ([x, z]) => hi ? up(x, z) || lo(x, z) : lo(x, z) || up(x, z), A = top(a), Z = top(b), mach = e => e && !e.items, cross = e => e && !!e.items && e.hi !== hi, best = new Map(), par = new Map(), heap = [], id = (x, z, d) => K(x, z) * 5 + d + 1;
  const push = n => { heap.push(n); let i = heap.length - 1; while (i) { const p = (i - 1) >> 1; if (heap[p][0] <= heap[i][0]) break; [heap[p], heap[i]] = [heap[i], heap[p]]; i = p; } }, pop = () => { const t = heap[0], l = heap.pop(); if (heap.length) { heap[0] = l; let i = 0; for (;;) { let c = i * 2 + 1; if (c >= heap.length) break; if (c + 1 < heap.length && heap[c + 1][0] < heap[c][0]) c++; if (heap[i][0] <= heap[c][0]) break; [heap[i], heap[c]] = [heap[c], heap[i]]; i = c; } } return t; };
  const est = (x, z) => Math.abs(x - b[0]) + Math.abs(z - b[1]), add = (x, z, d, v, p) => { const k = id(x, z, d); if ((best.get(k) ?? 1e9) <= v) return; best.set(k, v); par.set(k, p); push([v + est(x, z), x, z, d, v]); }, foot = (x, z) => lotAt(x, z) >= 0 && !lo(x, z);
  const free = (x, z, d) => { const v = World.landAt(x, z); if (hi ? !v : !v || v >= 1000) return false; const e = G(x, z); if (e) return !!e.items && e.r !== op(d); if (hi) return true; const h = up(x, z); return !h || !(h.up || h.down); }, lift = hi ? foot : () => true;
  if (mach(A)) { if (A.t === 'ship') return null; for (const d of cur.outs(A)) for (let k = 0; k < 2; k++) { const x = d === 0 ? A.x + 2 : d === 2 ? A.x - 1 : A.x + k, z = d === 1 ? A.z + 2 : d === 3 ? A.z - 1 : A.z + k; if (lo(x, z) === Z && mach(Z)) return []; if (free(x, z, d) && lift(x, z)) add(x, z, d, d === A.r ? 1 : 1.3, null); } } else { if (!A && !(hi ? World.landAt(...a) : lotAt(...a) >= 0 && free(...a, 9))) return null; if (cross(A) && !hi && !foot(...a)) return null; add(a[0], a[1], -1, 0, null); }
  const goalLow = Z && !Z.hi, goalHigh = Z && Z.hi; let n = 0; while (heap.length && n++ < 60000) {
    const [, x, z, d, v] = pop(); if (best.get(id(x, z, d)) < v) continue; const st = d < 0, e = st && cross(A) ? A : G(x, z), done = r2 => { const P = []; let q = [x, z, d], r3 = r2; while (q) { const f = q[2] < 0 && A && A.items ? A.t : hi ? 'high' : 'belt'; P.push([f, q[0], q[1], r3]); r3 = q[2]; q = par.get(id(...q)); } return P.reverse(); };
    if (x === b[0] && z === b[1] && !mach(Z) && !cross(Z) && !st) { if (Z) return done(Z.r); const r2 = [d, (d + 1) & 3, (d + 3) & 3].find(q => { const t = G(x + DX[q], z + DZ[q]); return t && cur.takes(t, q); }) ?? d; return done(r2); }
    for (let r2 = 0; r2 < 4; r2++) {
      if (!st && r2 === op(d)) continue; if (!st && e && e.items && e.r !== r2) continue; const X = x + DX[r2], Y = z + DZ[r2], onLow = st && A && A.items && !A.hi;
      if (hi && goalLow && !st && lo(X, Y) === Z && !up(X, Y) && (Z.t === 'ship' || (cur.takes(Z, r2) && foot(x, z))) && (par.get(id(x, z, d)) || (mach(A) && false))) return done(r2);   // 高架 → 地面の物（このマスが降り口）
      if (!hi && mach(Z) && lo(X, Y) === Z && cur.takes(Z, r2)) return done(r2); if (!hi && goalHigh && up(X, Y) === Z && !lo(X, Y) && Z.r !== op(r2) && foot(X, Y) && !cur.fed(Z)) return done(r2);   // 地面 → 高架の始まり
      if (!free(X, Y, r2) || (hi && onLow && !lift(X, Y)) || (hi && goalLow && !mach(Z) && X === b[0] && Y === b[1])) continue; const t = G(X, Y); add(X, Y, r2, v + (t ? Z && Z.t === 'ship' ? 5 : 1.4 : 1) + (!st && d !== r2 ? .3 : 0) + (hi && lo(X, Y) ? .15 : 0), [x, z, d]);
    }
  } return null;
}
// 向きが逆でも（発送口から、受入へ）、流れる向きにそろえる
function link(a, b) { const hi = mode === 'high', at = q => cur.low.get(K(...q)), A = at(a), Z = at(b); if ((A && A.t === 'ship') || (Z && Z.t === 'intake')) [a, b] = [b, a]; const P = route(a, b, hi); if (!P) return null; const key = q => (q[0] === 'high' ? 'h' : 'l') + q[1] + ',' + q[2], M2 = new Map(list().map(q => [key(q), q])); for (const q of P) M2.set(key(q), q); return { P, L: [...M2.values()] }; }
function belt(t) {
  const at = q => mode === 'high' ? cur.high.get(K(...q)) || cur.low.get(K(...q)) : cur.low.get(K(...q)) || cur.high.get(K(...q)), hit = at(t), v = World.landAt(...t); if (!hit && (mode === 'high' ? !v : lotAt(...t) < 0)) { snd.impact(.3); hover(null); return; } if (!from) { from = t; snd.tick(); hover(null); return; } if ((from[0] === t[0] && from[1] === t[1]) || (hit && !hit.items && hit === at(from))) { from = null; snd.tick(); hover(null); return; }
  const q = link(from, t); if (!q) { snd.impact(.3); return; } if (!edit(withL(q.L))) { if (!q.P.length) from = null; hover(null); return; } snd.clank(); snd.stamp(); const l = q.P[q.P.length - 1], e = l && (l[0] === 'high' ? cur.high : cur.low).get(K(l[1], l[2])); from = !e || e.to[e.r] ? null : [l[1], l[2]]; hover(null);   // まだどこにもつながっていなければ、そこから続けられる
}
// ---- 設備: 指の近くの置ける所へ。向きは、入ってくる流れと出口の先を見て決める ----
function dir(t, x, z) {
  if (t === 'intake') return op(cur.side(x, z)); let b = lastR, bv = -1e9; for (let r2 = 0; r2 < 4; r2++) { let v = r2 === lastR ? .4 : 0; for (let d = 0; d < 4; d++) for (let k = 0; k < 2; k++) { const X = d === 0 ? x + 2 : d === 2 ? x - 1 : x + k, Z = d === 1 ? z + 2 : d === 3 ? z - 1 : z + k, q = cur.low.get(K(X, Z)); if (!q) continue; if (q.t !== 'ship' && facing(q) === op(d)) v += d === r2 ? -4 : d === op(r2) ? 4 : 2; else if (d === r2 && cur.takes(q, d)) v += 3; } if (cur.ship) v += .3 * Math.sign((cur.ship.x - x) * DX[r2] + (cur.ship.z - z) * DZ[r2]); if (v > bv) { bv = v; b = r2; } } return b;
}
function snap(t, x, z) {
  if (t === 'intake') { const id = [[0, 0], [1, 0], [0, 1], [1, 1]].map(q => lotAt(x + q[0], z + q[1])).find(v => v >= 0); if (id === undefined) return null; const T4 = World.lotTiles(SITES[id]); x = clamp(x, T4[0], T4[2] - 1); z = clamp(z, T4[1], T4[3] - 1); const d = [x - T4[0], T4[2] - 1 - x, z - T4[1], T4[3] - 1 - z], k = d.indexOf(Math.min(...d)); if (k === 0) x = T4[0]; else if (k === 1) x = T4[2] - 1; else if (k === 2) z = T4[1]; else z = T4[3] - 1; }   // 受入ホッパーは、トラックが寄せられる敷地の縁へ
  let b = null, bv = 9; for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i++) if (cur.can(t, x + i, z + j)) { const d = Math.hypot(i, j); if (d < bv) { bv = d; b = [x + i, z + j]; } } return b && [t, ...b, dir(t, ...b)];
}
function place(px, py) {
  const h = cur.low.get(K(...tile(px, py))); if (h && h.t === mode) { if (mode === 'intake') { snd.impact(.3); return; } const L2 = list(); for (const q of L2) if (q[0] === h.t && q[1] === h.x && q[2] === h.z) { q[3] = (q[3] + 1) & 3; lastR = q[3]; } edit(withL(L2)); snd.clank(); return; }   // 置いた設備をもう一度タップ＝向きを変える
  const q = snap(mode, ...tile(px, py, 2)); if (!q) { snd.impact(.3); return; } if (!edit(withL([...list(), q]))) return; if (mode !== 'intake') lastR = q[3]; snd.metal(.7); snd.stamp();
}
function setMode(t) {
  if (t === 'del' && mode !== 'del') before = mode; mode = t; from = null; if (cur) document.body.classList.toggle('put', !!t); document.body.classList.toggle('del', !!cur && t === 'del'); if (ghost) { root.remove(ghost); ghost = null; } hover(null);
  if (t && FAC[t] && FAC[t].s === 2) { const s = 2 * T; ghost = new THREE.Group(); const p = quad(s - .1, s - .1, 0xffc93c, .5), a = flat(arrowG, 0x1d1a14, .95, 9); a.position.y = .1; a.scale.setScalar(1.25); ghost.add(p, a); ghost.p = p; ghost.visible = false; root.add(ghost); } bar(); palette();
}
function cancel() { one = null; hover(null); if (ghost) ghost.visible = false; }
// ---- 選んでいるマスと、敷かれる予定の道 ----
let mark = null; const MP = 2400;
function hover(t) {
  if (!mark) { if (!cur) return; const frame = c => { const g = new THREE.Group(); g.add(quad(T - .1, T - .1, c, .5)); for (const s of [-1, 1]) { const a = quad(T + .16, .16, c, 1), b = quad(.16, T + .16, c, 1); a.position.z = s * T / 2; b.position.x = s * T / 2; g.add(a, b); } return g; }; mark = { g: new THREE.Group(), r: quad(400, T, 0xffffff, .16), c: quad(T, 400, 0xffffff, .16), k: frame(0xffd35c), s: frame(0x5fd0ff), p: new THREE.InstancedMesh(new THREE.PlaneGeometry(T - .14, T - .14).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: 0xffd35c, transparent: true, opacity: .6, depthTest: false, depthWrite: false, fog: false }), MP) }; mark.p.frustumCulled = false; mark.p.renderOrder = 7; mark.g.add(mark.r, mark.c, mark.k, mark.s, mark.p); root.add(mark.g); }
  mark.g.visible = !!cur && !!mode; if (!mark.g.visible) return; const hi = mode === 'high', any = q => (hi && cur.high.get(K(...q))) || cur.low.get(K(...q)) || cur.high.get(K(...q)), at = (m, q) => { const e = any(q), w = e ? e.s : 1; m.position.set(e ? e.X : (q[0] + .5) * T, topY(...q, e ? e.hi : hi), e ? e.Z : (q[1] + .5) * T); m.scale.set(w, 1, w); }; mark.s.visible = !!from; if (from) at(mark.s, from); const on = !!t, mc = FAC[mode] && FAC[mode].s === 2; mark.r.visible = mark.c.visible = on; mark.k.visible = on && !mc; mark.p.count = 0; mark.g.updateMatrixWorld(true); if (!on) return;
  const y = topY(...t, hi); mark.r.position.set((t[0] + .5) * T, y, (t[1] + .5) * T); mark.c.position.copy(mark.r.position); at(mark.k, t); let ok = mode === 'del' ? !!any(t) && any(t).t !== 'ship' : mode === 'high' ? World.landAt(...t) > 0 : !!any(t) || lotAt(...t) >= 0; if ((mode === 'belt' || hi) && from) { const q = link(from, t); ok = !!q; if (q) { let n = 0; for (const [k, x, z] of q.P) { if (n >= MP) break; o.position.set((x + .5) * T, topY(x, z, k === 'high'), (z + .5) * T); o.rotation.set(0, 0, 0); o.scale.setScalar(1); o.updateMatrix(); mark.p.setMatrixAt(n++, o.matrix); } mark.p.count = n; mark.p.material.color.setHex(0xffd35c); mark.p.instanceMatrix.needsUpdate = true; } } for (const m of mark.k.children) m.material.color.setHex(ok && mode !== 'del' ? 0xffd35c : 0xe0523a); mark.g.updateMatrixWorld(true);
}
const peek = e => { if (mode === 'del' && one && one.k === 'hold') { sweep(e); return; } hover(tile(e.clientX, e.clientY)); if (ghost) { const g = tile(e.clientX, e.clientY, 2), h = cur.low.get(K(...tile(e.clientX, e.clientY))), q = h && h.t === mode ? [mode, h.x, h.z, mode === 'intake' ? h.r : (h.r + 1) & 3] : snap(mode, ...g); ghost.visible = true; const [x, z, d] = q ? [q[1], q[2], q[3]] : [g[0], g[1], 0]; ghost.position.set((x + 1) * T, topY(x, z), (z + 1) * T); ghost.rotation.y = -d * Math.PI / 2; ghost.p.material.color.setHex(q ? 0xffc93c : 0xe0523a); ghost.updateMatrixWorld(true); } };
// 消すモードで長押ししてからなぞると、通った所をまとめて選ぶ。消えるのは指を離した時
function sweep(e) {
  const S = one.set || (one.set = new Set()), [x1, z1] = tile(e.clientX, e.clientY), [x0, z0] = one.last || tile(one.x, one.y), n = Math.max(Math.abs(x1 - x0), Math.abs(z1 - z0), 1); one.last = [x1, z1]; for (let i = 0; i <= n; i++) { const k = K(Math.round(x0 + (x1 - x0) * i / n), Math.round(z0 + (z1 - z0) * i / n)), h = cur.high.get(k) || cur.low.get(k); if (h && h.t !== 'ship') S.add(h); }
  hover([x1, z1]); let c = 0; for (const h of S) { if (c >= MP) break; o.position.set(h.X, topY(h.x, h.z, h.hi), h.Z); o.rotation.set(0, 0, 0); o.scale.set(h.s, 1, h.s); o.updateMatrix(); mark.p.setMatrixAt(c++, o.matrix); } mark.p.count = c; mark.p.material.color.setHex(0xe0523a); mark.p.instanceMatrix.needsUpdate = true;
}
// 決まるのは指を離した時だけ。2本目の指が触れたら、その操作は無かったことにする
export const touchIn = {
  down(e) { ptr.set(e.pointerId, { x: e.clientX, y: e.clientY }); if (ptr.size > 1) { multi = true; cancel(); return; } multi = false; one = { id: e.pointerId, x: e.clientX, y: e.clientY, t: performance.now(), k: 'tap' }; if (mode) peek(e); },
  move(e) {
    const p = ptr.get(e.pointerId); if (!p) return; if (ptr.size >= 2) { const q = [...ptr.entries()].find(a => a[0] !== e.pointerId)[1], l0 = Math.hypot(p.x - q.x, p.y - q.y), A = flatAt((p.x + q.x) / 2, (p.y + q.y) / 2); p.x = e.clientX; p.y = e.clientY; focus.px = clamp(focus.px * Math.max(20, Math.hypot(p.x - q.x, p.y - q.y)) / Math.max(20, l0), 2.6, 70); const B2 = flatAt((p.x + q.x) / 2, (p.y + q.y) / 2); focus.x += A[0] - B2[0]; focus.z += A[1] - B2[1]; return; }
    const dx = e.clientX - p.x, dy = e.clientY - p.y; p.x = e.clientX; p.y = e.clientY; if (multi || !one) return; if (one.k === 'tap' && Math.hypot(p.x - one.x, p.y - one.y) > 11) { one.k = mode && performance.now() - one.t > 230 ? 'hold' : 'pan'; if (one.k === 'pan') { hover(null); if (ghost) ghost.visible = false; } }
    if (one.k === 'pan') { focus.x -= dx * upp(); focus.z -= dy * upp(); } else if (one.k === 'hold') peek(e);
  },
  up(e) {
    ptr.delete(e.pointerId); if (!one || one.id !== e.pointerId) return; const q = one; one = null; if (ghost) ghost.visible = false; if (multi || q.k === 'pan' || e.type === 'pointercancel' || !mode) { hover(null); return; } const x = q.k === 'tap' ? q.x : e.clientX, y = q.k === 'tap' ? q.y : e.clientY, t = tile(x, y);
    if (mode === 'belt' || mode === 'high') belt(t); else if (mode === 'del') { const h = cur.high.get(K(...t)) || cur.low.get(K(...t)), S = q.set || new Set(h && h.t !== 'ship' ? [h] : []), X = new Set([...S].map(e => [e.t, e.x, e.z].join())); if (X.size && edit(withL(list().filter(k => !X.has(k.slice(0, 3).join()))))) snd.metal(.5); hover(null); } else { hover(null); place(x, y); }
  }, trim(n) { while (ptr.size > n) ptr.delete(ptr.keys().next().value); if (!ptr.size) multi = false; }, clear() { ptr.clear(); multi = false; cancel(); }, get n() { return ptr.size; },
};
const flatAt = (px, py) => { const u = upp(); return [focus.x + (px - view.w / 2) * u, focus.z + focus.foot / 2 * u + (py - view.h / 2) * u]; };
function doTier() { if (TIER[cur.S.tier + 1] && edit({ ...snapS(), tier: cur.S.tier + 1 })) { snd.buy(); flush(true); } }
// 発送口を広げる。下になるコンベアは片付けて代金を返す（手前のコンベアがそのまま口につながる）。機械があれば広げない
function doDock() {
  const d = (cur.S.dock || 0) + 1; if (!DOCK[d] || !cur.ship) return; const s = DOCK[d].s, [x, z] = shipAt(s), G = new Set(); let block = false; for (let a = 0; a < s; a++) for (let b = 0; b < s; b++) { const q = cur.low.get(K(x + a, z + b)), h = cur.high.get(K(x + a, z + b)); if (q && !q.items && q.t !== 'ship') block = true; if (q && q.items) G.add(q); if (h && (h.up || h.down)) G.add(h); }
  if (block) { snd.impact(.3); toast('⚠ 広げる場所に設備があります', '先に消すか、ずらしてください'); return; }
  for (let go = true; go;) { go = false; for (let a = 0; a < s; a++) for (let b = 0; b < s; b++) { const h = cur.high.get(K(x + a, z + b)); if (h && !G.has(h) && (!h.to[h.r] || h.to[h.r] === cur.ship || G.has(h.to[h.r]))) { G.add(h); go = true; } } }
  const X = new Set([...G].map(e => [e.t, e.x, e.z].join())); if (edit({ ...snapS(), dock: d, L: list().filter(k => !X.has(k.slice(0, 3).join())) })) { snd.buy(); snd.stamp(); flush(true); const q = cur.ship; focus.x = q.X; focus.z = q.Z; }
}
// ---- 道具を選ぶ画面。値段と所持金はここにだけ出す ----
const ICON = { del: 'M9 19h11M4 14l9-10 7 6-8 9H8z', ok: 'M5 13l5 5L20 7' }, svg = k => `<svg viewBox="0 0 24 24"><path d="${ICON[k]}"/></svg>`;
const priceOf = k => k === '+tier' ? TIER[cur.S.tier + 1].price : k === '+dock' ? DOCK[(cur.S.dock || 0) + 1].price : cost(k), mine = () => cur.ents.some(e => e.t !== 'ship');
function palette() {
  if (!cur) return; const t = TIER[cur.S.tier + 1], b = (k, im, n) => `<button data-k="${k}">${im}<em>${n}</em><span class="num">${yenS(priceOf(k))}</span></button>`, img = k => `<img src="assets/${k}.webp" alt="">`, y = $('pal').scrollLeft;
  $('pal').innerHTML = b('belt', img('f_belt'), 'コンベア') + b('high', img('f_high'), '高架') + (cur.ship && DOCK[(cur.S.dock || 0) + 1] ? b('+dock', img('f_ship'), '発送口を広げる') : '') + Object.keys(FAC).filter(k => FAC[k].s === 2 && !FAC[k].fixed).map(k => b(k, img('f_' + k), FAC[k].name)).join('') + (t ? b('+tier', img('f_tier'), '大型化') : ''); $('pal').scrollLeft = y; hud();
}
$('pal').addEventListener('click', e => { if (!cur) return; const b = e.target.closest('button'); if (!b) return; snd.start(); snd.tick(); const k = b.dataset.k; if (k === '+tier') return doTier(); if (k === '+dock') return doDock(); if (SV.yen < priceOf(k) && !cur.ents.some(q => q.t === k)) { poor(priceOf(k)); return; } setMode(k); });
function bar() { if (!cur) return; const del = `<button class="btn del" data-a="del" ${mine() || mode === 'del' ? '' : 'disabled'}>${svg('del')}消す</button>`; $('fbar').innerHTML = mode ? `${del}<button class="btn go" data-a="ok">${svg('ok')}OK</button>` : `<div class="cash"><span class="num">${yenS(SV.yen)}</span></div>${del}<button class="btn" data-a="none" ${mine() ? '' : 'disabled'}>全部消す</button><button class="btn go" data-a="done">完成</button>`; sure = 0; }
$('fbar').addEventListener('click', e => { if (!cur) return; const b = e.target.closest('button'); if (!b || b.disabled) return; snd.start(); snd.tick(); const a = b.dataset.a; if (a === 'done') emit('endfac'); else if (a === 'ok') setMode(null); else if (a === 'del') setMode(mode === 'del' ? before : 'del'); else if (a === 'none') { if (performance.now() - sure < 3000) edit({ ...snapS(), L: [] }); else { bar(); sure = performance.now(); $('fbar').querySelector('[data-a=none]').textContent = '本当に全部消す'; setTimeout(() => { if (cur && !mode && sure && performance.now() - sure >= 2900) bar(); }, 3000); } } });
export function hud() { if (!cur || mode) return; const c = $('fbar').querySelector('.cash .num'); if (c) c.textContent = yenS(SV.yen); for (const b of $('pal').children) b.style.opacity = SV.yen >= priceOf(b.dataset.k) ? 1 : .45; }
export { build, itemKinds, KIND, focus, route, tile, chunks, models }; export const theCur = () => cur, thePlant = () => plant;
Play.env.hear = hear;
