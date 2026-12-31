// 更地に建てる工場。瓦礫を受け入れ、砕き、分け、固めて出荷する。世界の中でいつも動いていて、隣で解体しながら眺められる
import * as THREE from 'three';
import { $, clamp, rand, wrap, scene, camera, M, dust, snd, view, camF, frameOf } from './core.js';
import { SV, earn, pay, touch, flush, lotOf, emit, gear } from './state.js';
import { MATS, MAT_KEYS, yen, yenS, ton } from './data.js';
import { SITES } from './sites.js';
import * as World from './world.js';
import { kit, chamfer, setCyl } from './kit.js';
import { mergeStatic, photo, gearMaterial, label, L, SHAPES as H } from './looks.js';
import { Truck, pileGeometry, pileMaterial } from './truck.js';
import * as Play from './play.js';
import { say } from './ui.js';

const N = 12, TS = 2.6, O = -N * TS / 2, DX = [1, 0, -1, 0], DZ = [0, 1, 0, -1], ctr = (x, w = 1) => O + (x + w / 2) * TS;
// ---------- 設備の表 ----------
export const FAC = {
  belt: { name: 'コンベア', price: 12000, s: 1, text: '始まりと終わりをタップすると、間がつながる' }, intake: { name: '受入ホッパー', price: 300000, s: 2, edge: true, text: '現場の瓦礫をダンプが運び込む。道路に面した所に置く' }, crusher: { name: '破砕機', price: 600000, s: 2, T: .42, text: 'コンクリートを砂利に、木材をチップに砕く' }, ship: { name: '出荷場', price: 250000, s: 2, edge: true, text: '届いた物をトラックで売る。道路に面した所に置く' },
  magnet: { name: '磁力選別機', price: 1500000, s: 2, T: .3, text: '鉄だけを吸い付けて横へ出す' }, press: { name: '金属圧縮機', price: 3200000, s: 2, T: 1.0, text: '鉄と銅を固めた塊にする。値段が跳ね上がる' }, sorter: { name: '木材選別機', price: 2800000, s: 2, T: .32, text: '振動でふるい、木材だけを横へ出す' }, mill: { name: '木材加工機', price: 4500000, s: 2, T: .45, text: '木材を板材に固める' }, block: { name: 'ブロック製造機', price: 6500000, s: 2, T: .8, text: '砂利を建材ブロックに固める' },
};
// 土地が大きいほど設備も大きい。流す量は体積、値段はそれより少し控えめに増える
export const vol = id => (SITES[id].w / .62) ** 3, pf = id => (SITES[id].w / .62) ** 2.35; const nice = v => { const k = 10 ** Math.max(0, Math.floor(Math.log10(v)) - 1); return Math.round(v / k) * k; }, cost = t => nice(FAC[t].price * pf(cur.id)), tierCost = t => nice(t.price * pf(cur.id));
export const TIER = [{ kg: 35, price: 0 }, { kg: 115, price: 4000000 }, { kg: 400, price: 32000000 }, { kg: 1400, price: 240000000 }, { kg: 5000, price: 1500000000 }];
// 品物: 瓦礫の種類(0-4)と段階(0=そのまま 1=砕いた 2=製品)。値段は元の瓦礫の何倍か
const MUL = [[.7, 2.4, 6.5], [.7, 2.2, 5], [.8, 2.3, 5.5], [.8, 1.8, 4.5], [1, 1.8, 4.5]], NAMES = [['コンクリート片', '再生砂利', '建材ブロック'], ['れんが片', '砕石', '建材ブロック'], ['廃材', '木材チップ', '板材'], ['鉄骨・鉄筋', '鉄くず', '鉄の塊'], ['銅線', '銅くず', '銅の塊']];
const worth = i => i.kg * MATS[MAT_KEYS[i.m]].yen * MUL[i.m][i.k];
// おまかせ増設: 決まった並びに、段階ごとに足していく
const B = (x, z, r, n = 1) => Array.from({ length: n }, (_, i) => ['belt', x + DX[r] * i, z + DZ[r] * i, r]);
export const PLAN = [
  { name: '破砕ライン', text: '受け入れて、砕いて、出荷', add: [['intake', 0, 5, 0], ...B(2, 5, 0), ['crusher', 3, 5, 0], ...B(5, 5, 0, 6), ...B(11, 5, 3, 4), ['ship', 10, 0, 3]] },
  { name: '鉄の選別と圧縮', text: '鉄だけを抜き出して塊に', cut: [[6, 5], [7, 5]], add: [['magnet', 6, 5, 0], ...B(6, 7, 1), ['press', 6, 8, 1], ['ship', 6, 10, 1]] },
  { name: '建材ブロック', text: '砂利をブロックに固める', cut: [[11, 4], [11, 3]], add: [['block', 10, 3, 3]] },
  { name: '木材の選別と加工', text: '木材を板材に', cut: [[9, 5], [10, 5]], add: [['sorter', 9, 5, 0], ...B(9, 7, 1), ['mill', 9, 8, 1], ['ship', 9, 10, 1]] },
  { name: '第二ライン', text: '受入と破砕をもう1本。流す量が倍に', add: [['intake', 0, 1, 0], ...B(2, 1, 0), ['crusher', 3, 1, 0], ...B(5, 1, 0, 2), ['magnet', 7, 1, 0], ...B(7, 3, 1, 1), ...B(9, 1, 0, 1)] , skip: true },
].filter(p => !p.skip);

// ---------- 1つの工場 ----------
class Plant {
  constructor(id, k = SV.gen + ':' + id) {
    this.id = id; const S = this.S = SV.fac[k] || (SV.fac[k] = { tier: 0, e: [], earned: 0, kg: 0, rate: 0, kr: 0 }); this.grid = new Array(N * N).fill(null); this.ents = []; this.rev = 0; this.acc = 0; this.win = [0, 0, 0]; for (const e of S.e) this.put(e[0], e[1], e[2], e[3], true);
  }
  at(x, z) { return x < 0 || z < 0 || x >= N || z >= N ? null : this.grid[x + z * N]; }
  can(t, x, z, r) { const s = FAC[t].s; for (let a = 0; a < s; a++) for (let b = 0; b < s; b++) { if (x + a < 0 || z + b < 0 || x + a >= N || z + b >= N || this.at(x + a, z + b)) return false; } return !FAC[t].edge || this.side(x, z) >= 0; void r; }
  side(x, z) { return x === 0 ? 2 : x === N - 2 ? 0 : z === 0 ? 3 : z === N - 2 ? 1 : -1; }   // どの道路に面しているか
  put(t, x, z, r, quiet) {
    if (!this.can(t, x, z, r)) return null; const s = FAC[t].s, e = { t, x, z, r, s, in: [], out: [], side: [], T: 0, act: 0, n: 0, spin: Math.random() * 6 }; if (t === 'ship') e.n = 0; if (t === 'belt') e.items = []; if (FAC[t].edge) e.road = this.side(x, z);
    for (let a = 0; a < s; a++) for (let b = 0; b < s; b++) this.grid[x + a + (z + b) * N] = e; this.ents.push(e); this.rev++; if (!quiet) this.store(); return e;
  }
  del(e) { for (let a = 0; a < e.s; a++) for (let b = 0; b < e.s; b++) this.grid[e.x + a + (e.z + b) * N] = null; this.ents.splice(this.ents.indexOf(e), 1); this.rev++; this.store(); }
  store() { this.S.e = this.ents.map(e => [e.t, e.x, e.z, e.r]); touch(); }
  // e の r の向きの隣にある、受け取れる相手
  next(e, r) { for (let k = 0; k < e.s; k++) { const x = r === 0 ? e.x + e.s : r === 2 ? e.x - 1 : e.x + k, z = r === 1 ? e.z + e.s : r === 3 ? e.z - 1 : e.z + k, q = this.at(x, z); if (q && this.takes(q, r)) return q; } return null; }
  takes(q, r) { return q.t === 'belt' ? q.r !== ((r + 2) & 3) : q.t !== 'intake' && (q.t === 'ship' || r !== ((q.r + 2) & 3) ); }
  room(q) { return q.t === 'belt' ? !q.items.length || q.items[q.items.length - 1].p > .34 : q.in.length < 5; }
  give(q, i, r) { if (q.t === 'belt') { i.p = 0; i.f = r; q.items.push(i); } else { i.p = 0; q.in.push(i); } }
  step(dt) {
    const S = this.S, kg0 = TIER[S.tier].kg * vol(this.id); this.win[2] += dt;
    for (const e of this.ents) {
      if (e.t === 'belt') {
        const q = this.at(e.x + DX[e.r], e.z + DZ[e.r]), ok = q && this.takes(q, e.r); let lim = ok && this.room(q) ? 2 : .97; for (let k = 0; k < e.items.length; k++) { const i = e.items[k]; i.p = Math.min(i.p + dt * 1.55, Math.max(i.p, lim)); lim = i.p - .34; }
        if (e.items.length && e.items[0].p >= 1 && ok && this.room(q)) { const i = e.items.shift(); this.give(q, i, e.r); i.p = 0; } continue;
      }
      const F = FAC[e.t]; e.act = Math.max(0, e.act - dt * .7);
      const push = (L2, dirs) => { if (!L2.length) return; for (const r of dirs) { const q = this.next(e, r); if (q && this.room(q)) { this.give(q, L2.shift(), r); return; } } };
      push(e.out, [e.r]); push(e.side, [(e.r + 1) & 3, (e.r + 3) & 3]); if (e.side.length > 3 && !this.next(e, (e.r + 1) & 3) && !this.next(e, (e.r + 3) & 3) && e.out.length < 3) e.out.push(e.side.shift());   // 横の出口がつながっていなければ前へ流す
      if (e.t === 'intake') { e.T -= dt; if (e.T <= 0 && e.out.length < 2) { const i = draw_(kg0); if (i) { e.out.push(i); e.act = 1; e.T += gear('trunk') ? .25 : .5; this.win[1] += i.kg; S.kg += i.kg; } else e.T = .5; } if (e.T < -.5) e.T = 0; continue; }
      if (e.t === 'ship') { while (e.in.length) { const i = e.in.shift(), v = worth(i); earn(v, 0, i.m, 'fac'); S.earned += v; this.win[0] += v; e.act = 1; e.n++; e.last = i; } continue; }
      if (e.T > 0) { e.T -= dt; e.act = 1; if (e.T <= 0 && e.job) { for (const [i, sd] of e.job) (sd ? e.side : e.out).push(i); e.job = null; } }
      if (e.T <= 0 && e.in.length && e.out.length < 3 && e.side.length < 4) this.work(e, F.T);
    }
    if (this.win[2] > 6) { const k = .5; S.rate += (this.win[0] / this.win[2] - S.rate) * k; S.kr += (this.win[1] / this.win[2] - S.kr) * k; this.win = [0, 0, 0]; }
  }
  work(e, T) {   // 設備ごとの仕事
    const i = e.in[0], one = (j, sd) => { e.in.shift(); e.T = T; e.job = [[j, sd]]; };
    if (e.t === 'crusher') { if (i.k === 0) i.k = 1; one(i, false); } else if (e.t === 'magnet') one(i, i.m === 3 || i.m === 4); else if (e.t === 'sorter') one(i, i.m === 2);
    else if (e.t === 'mill') { if (i.m === 2) i.k = 2; one(i, false); }
    else { const ok = j => e.t === 'press' ? j.m >= 3 && j.k < 2 : j.m <= 1 && j.k === 1, bad = e.in.findIndex(j => !ok(j)); if (bad >= 0) { const j = e.in.splice(bad, 1)[0]; e.out.push(j); return; } const m = i.m, same = e.in.filter(j => j.m === m); if (same.length < 2) { if (e.in.length > 3) { const j = e.in.shift(); j.k = 2; e.T = T; e.job = [[j, false]]; } return; } const a = same[0], b = same[1]; e.in = e.in.filter(j => j !== a && j !== b); a.kg += b.kg; a.k = 2; e.T = T; e.job = [[a, false]]; }
  }
}
function draw_(kg) {   // たまっている瓦礫から、種類の割合に応じて1つ取り出す
  const P = SV.pool, s = P.reduce((a, b) => a + b, 0); if (s < 5) return null; let r = Math.random() * s, m = 0; for (; m < 4 && (r -= P[m]) > 0; m++); if (P[m] < 1) m = P.indexOf(Math.max(...P)); const q = Math.min(kg, P[m]); P[m] -= q; touch(); return { m, k: 0, kg: q, p: 0, s: Math.random() };
}
const plants = new Map(); const plant = (id, gen = SV.gen) => { const k = gen + ':' + id; if (!plants.has(k)) plants.set(k, new Plant(id, k)); return plants.get(k); };
let bgT = 0; export function background(dt) { bgT += dt; if (bgT < .1) return; const d = Math.min(.25, bgT); bgT = 0; for (const p of plants.values()) if (!p.live) p.step(d); }

export const total = () => { let r = 0; for (const p of plants.values()) r += p.S.rate; return r; };
export function boot() { for (const k in SV.fac) { const [g, id] = k.split(':'); if (SV.fac[k].e.length) plant(+id, +g); } }
// 留守の間の分: 直前の流れる速さで、たまっていた瓦礫を処理したことにする（4時間まで）
export function catchUp() {
  boot(); const sec = clamp((Date.now() - (SV.last || Date.now())) / 1000, 0, 14400); if (sec < 90) return; let got = 0; for (const p of plants.values()) { const S = p.S; if (!(S.kr > 0) || !(S.rate > 0)) continue; const have = SV.pool.reduce((a, b) => a + b, 0), kg = Math.min(have, S.kr * sec); if (kg < 1) continue; const f = 1 - kg / have; for (let i = 0; i < 5; i++) SV.pool[i] *= f; const v = kg * S.rate / S.kr; got += v; S.earned += v; S.kg += kg; } SV.last = Date.now(); if (got > 1) { earn(got, 0, 0, 'fac'); setTimeout(() => say(`留守のあいだに、工場が <b>${yenS(got)}</b> を売り上げました`, 7), 1500); }
}

// ================= 見た目 =================
let cur = null, V0 = null, ghost = null, mode = null, sel = null; const views = new Map(), focus = { x: 0, z: 2 };
export const beltMat = photo({}, { key: 'belt', vcommon: 'attribute float aU; varying float vU2; varying vec3 vR3;', vert: 'vec3 transformed=position; vU2=aU; vR3=position;', fcommon: 'varying float vU2; varying vec3 vR3;', frag: 'float f=fract(vU2*4.-uT*6.2); float c=smoothstep(.0,.06,f)*smoothstep(.2,.14,f); float d=dot(pc(vR3.xz*.5,7.),vec3(.33)); pCol=mix(vec3(.022,.022,.023),vec3(.075,.074,.07),c)+d*.10*vn(vR3.xz*2.); pRough=.85;' });
const pave = gearMaterial({ name: 'pave', layer: L.ASPHALT, rep: .2, tint: [1.55, 1.52, 1.44], grime: .12, bump: .6 }), BASE = 'BASE';
// 品物の形
const KIND = []; const items = []; const o = new THREE.Object3D(), Z0 = new THREE.Matrix4().makeScale(0, 0, 0);
function itemKinds() {
  const raw = [H.BLOCK, H.CLUSTER, H.PLANK, H.BEAM, H.CABLE], heap = (tint, layer) => [pileGeometry(1.25, 1.1, .5, 6), gearMaterial({ name: 'hp' + layer + tint[0], layer, rep: 1.1, tint, grime: .15 })], mk = (g, m, n = 420, seed) => { if (seed) g.setAttribute('aSeed', new THREE.InstancedBufferAttribute(Float32Array.from({ length: n }, Math.random), 1)); const q = new THREE.InstancedMesh(g, m, n); q.castShadow = q.receiveShadow = true; q.frustumCulled = false; q.count = 0; q.visible = false; q.matrixAutoUpdate = false; q.instanceMatrix.setUsage(THREE.DynamicDrawUsage); World.W.add(q); return q; };
  const rawG = s => { const g = new THREE.BufferGeometry(); for (const k in Play.SG[s].geo.attributes) g.setAttribute(k, Play.SG[s].geo.attributes[k]); g.setDrawRange(0, Play.SG[s].hi); return g; };
  const box = (w, h, d, n) => { const G2 = new THREE.Group(), K = kit(M, G2); return [G2, K, w, h, d, n]; }; void box;
  const merged = (fn) => { const g2 = new THREE.Group(); fn(kit(M, g2)); mergeStatic(g2); return g2.children.filter(c => c.material.colorWrite !== false)[0].geometry; }, all = g => { const h = new THREE.Mesh(chamfer(1, 1, 1, .1), M.rust), g2 = new THREE.Group(); g2.add(h); mergeStatic(g2); return [g, g2.children[0].material]; };
  const bale = (mat) => merged(({ V }) => { V(1.0, .72, .85, mat, 0, .37, 0, undefined, .06); for (const x of [-.28, 0, .28]) V(.035, .76, .89, M.dark, x, .37, 0, undefined, .004); for (let i = 0; i < 9; i++) { const q = V(.2 + (i % 3) * .08, .06, .3, i & 1 ? M.steel : M.rust, -.36 + (i % 3) * .34, .72, -.26 + (i / 3 | 0) * .26, undefined, .01); q.rotation.set(i, i * .7, .2); } });
  const blocks = merged(({ V }) => { for (let i = 0; i < 2; i++) for (let j = 0; j < 2; j++) for (let k = 0; k < 2; k++) V(.47, .3, .43, M.conc, -.25 + i * .5, .27 + k * .32, -.23 + j * .46, undefined, .03); V(1.05, .1, .95, M.dark, 0, .06, 0, undefined, .01); });
  const wood2 = gearMaterial({ name: 'board', layer: L.TIMBER, rep: .9, tint: [1.15, 1.0, .82], grime: .15 }), boards = merged(({ V }) => { for (let k = 0; k < 5; k++) for (let j = 0; j < 3; j++) V(1.15, .1, .28, wood2, (k * 7 % 3) * .03, .16 + k * .115, -.3 + j * .3, undefined, .008); V(.1, .1, .95, M.dark, -.4, .06, 0, undefined, .008); V(.1, .1, .95, M.dark, .4, .06, 0, undefined, .008); });
  const cop = gearMaterial({ name: 'copper', layer: L.IRON, base: [.55, .23, .09], keep: .1, lum: .3, metal: .7, rough: .8, grime: .35 });
  for (let m = 0; m < 5; m++) { const r0 = mk(rawG(raw[m]), Play.SG[raw[m]].mat, 420, true); r0.userData.k = [.34, .34, .36, .27, .34][m]; const [hg, hm] = heap([[1.05, 1.07, 1.1], [1.25, .95, .85], [1.45, 1.15, .8], [.62, .55, .52], [1.5, .75, .4]][m], [L.FRAC, L.BRICK, L.TIMBER, L.RUST, L.IRON][m]), r1 = mk(hg, hm); r1.userData.k = 1; const p = m <= 1 ? blocks : m === 2 ? boards : m === 3 ? bale(M.rust) : bale(cop), [g, mt] = all(p), r2 = mk(g, mt); r2.userData.k = 1; KIND[m] = [r0, r1, r2]; }
}
const sign = (t, c = '#27483a') => new THREE.MeshStandardMaterial({ map: label(t, 512, 120, '#e9e4d2', c, '900 78px "Hiragino Sans","Noto Sans JP","Yu Gothic",sans-serif'), roughness: .7 });
// 設備の模型。前(+x)が出口。幅 5.2 四方
function build(t) {
  const g = new THREE.Group(), K = kit(M, g), { add, V, CY, EX, tube, cyl } = K, { paint, green, dark, steel, worn, conc, hazard, rust, red, rubber } = M, W = 5.0, an = {}, keep = [], part = (fn, x = 0, y = 0, z = 0) => { const p = new THREE.Group(); p.position.set(x, y, z); g.add(p); fn(p); mergeStatic(p); keep.push(p); return p; }, legs = (xs, zs, h, m = dark, w = .22) => { for (const x of xs) for (const z of zs) { V(w, h, w, m, x, h / 2, z); V(w * 1.9, .07, w * 1.9, steel, x, .04, z); } }, spout = (x, z, ry = 0) => { const q = new THREE.Group(); q.position.set(x, 0, z); q.rotation.y = ry; g.add(q); V(.9, .12, 1.7, green, -.25, 1.05, 0, q); for (const s of [-1, 1]) V(1.0, .5, .08, green, -.25, 1.3, s * .82, q); V(.06, .5, 1.6, rubber, .22, 1.32, 0, q, .01); }, rail = (x0, z0, x1, z1, y) => { tube([[x0, y + .95, z0], [x1, y + .95, z1]], .03, hazard, g, 1); tube([[x0, y + .5, z0], [x1, y + .5, z1]], .022, paint, g, 1); const n = Math.max(1, Math.round(Math.hypot(x1 - x0, z1 - z0) / 1.1)); for (let i = 0; i <= n; i++) V(.05, .95, .05, paint, x0 + (x1 - x0) * i / n, y + .48, z0 + (z1 - z0) * i / n, g, .008); };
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
    V(W, .5, W, conc, 0, .25, 0, g, .05); for (const s of [-1, 1]) { V(.2, 3.4, .2, dark, -2.2, 2.1, s * 2.2); V(.2, 3.9, .2, dark, 2.2, 2.3, s * 2.2); } { const n = 28, p = new THREE.PlaneGeometry(5.6, 5.4, n, 1).rotateX(-Math.PI / 2), a = p.attributes.position; for (let i = 0; i < a.count; i++) a.setY(i, (i % (n + 1)) & 1 ? .05 : -.05); p.computeVertexNormals(); const r = add(p, gearMaterial({ name: 'roof2', layer: L.SHEET, rep: .4, tint: [.62, .8, .72], side: THREE.DoubleSide, metal: .3, grime: .5 }), 0, 4.05, 0, g); r.rotation.z = .1; } V(5.0, .16, .16, dark, 0, 3.8, -2.2); V(5.0, .16, .16, dark, 0, 3.8, 2.2); V(.3, .16, 4.8, hazard, 2.35, .5, 0); const sg = new THREE.Mesh(new THREE.PlaneGeometry(2.4, .56), sign('出 荷')); sg.position.set(2.75, 3.6, 0); sg.rotation.y = Math.PI / 2; g.add(sg); keep.push(sg); an.stock = [];
  }
  if (t !== 'ship') { an.lamp = CY(.09, .09, .18, red.clone(), -2.1, 1.0 + (t === 'intake' ? 1.6 : 0), -2.15, g); keep.push(an.lamp); }
  mergeStatic(g, keep); return { g, an };
}
// ---------- 工場1つ分の見た目。世界の中の、その敷地に置く ----------
const yard = gearMaterial({ name: 'yard', layer: L.ASPHALT, rep: .3, tint: [.66, .66, .65], grime: .22, bump: .8 });
class View {
  constructor(p) {
    this.p = p; this.q = SITES[p.id]; this.rev = -1; this.models = new Map(); this.trucks = []; const G = this.G = new THREE.Group(); G.position.set(this.q.x, this.q.y, this.q.z); G.scale.setScalar(this.q.u); World.W.add(G);
    const pv = new THREE.Mesh(new THREE.PlaneGeometry(N * TS + .8, N * TS + .8).rotateX(-Math.PI / 2), pave); pv.position.y = .055; pv.receiveShadow = true; G.add(pv);
    for (const [w, d, x, z] of [[41.6, 5.0, 0, 18.4], [41.6, 5.0, 0, -18.4], [5.0, 31.8, 18.4, 0], [5.0, 31.8, -18.4, 0]]) { const q = new THREE.Mesh(new THREE.PlaneGeometry(w, d).rotateX(-Math.PI / 2), yard); q.position.set(x, .05, z); q.receiveShadow = true; G.add(q); }
    const P = []; for (let i = 0; i <= N; i++) { const a = O + i * TS; P.push(a, .08, O, a, .08, -O, O, .08, a, -O, .08, a); } const gl = this.grid = new THREE.LineSegments(new THREE.BufferGeometry(), new THREE.LineBasicMaterial({ color: 0x2c2a26, transparent: true, opacity: .32 })); gl.geometry.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); gl.visible = false; G.add(gl);
    const pg = new THREE.Group(), K = kit(M, pg); for (const [x, z] of [[-16.2, -16.2], [16.2, -16.2], [-16.2, 16.2], [16.2, 16.2]]) { K.CY(.1, .14, 7, M.dark, x, 3.5, z, pg, 'y', 10); K.V(1.3, .3, .5, M.dark, x * .97, 7, z * .97, pg); K.V(1.2, .05, .4, M.lamp, x * .97, 6.83, z * .97, pg); } mergeStatic(pg); G.add(pg); this.rebuild();
  }
  rebuild() { rebuildScene(this); solids(); }
  drop() { World.W.remove(this.G); for (const t of this.trucks) t.free(); }
}
function rebuildScene(v) {
  const cur = v.p, G = v.G, models = v.models; let statics = v.statics, beltTop = v.beltTop;
  v.rev = cur.rev; for (const [e, m] of models) if (!cur.ents.includes(e)) { G.remove(m.g); models.delete(e); } for (const e of cur.ents) if (e.t !== 'belt' && !models.has(e)) { const m = build(e.t); m.g.position.set(ctr(e.x, 2), 0, ctr(e.z, 2)); m.g.rotation.y = -(e.t === 'intake' || e.t === 'ship' ? facing(e) : e.r) * Math.PI / 2; G.add(m.g); models.set(e, m); }
  for (const [e, m] of models) { const y = -facing(e) * Math.PI / 2; m.g.rotation.y = y; m.g.updateMatrixWorld(true); }
  // コンベア: 枠と脚は1つにまとめ、動く面だけ別の素材にする
  if (statics) { G.remove(statics); statics.traverse(q => q.geometry && q.geometry.dispose()); } if (beltTop) { G.remove(beltTop); beltTop.geometry.dispose(); } statics = new THREE.Group(); const box = (w, h, d, m, x, y, z, ry) => { const q = new THREE.Mesh(chamfer(w, h, d, .02), m); q.position.set(x, y, z); q.rotation.y = ry; q.castShadow = q.receiveShadow = true; statics.add(q); }, P = [], Nn = [], U = [], I = [];
  for (const e of cur.ents) {
    if (e.t !== 'belt') continue; const f = feed(cur, e), x = ctr(e.x), z = ctr(e.z), c = curve(e, f), n = f === e.r ? 1 : 6, w = .72, k0 = P.length / 3; for (let i = 0; i <= n; i++) { const p = c(i / n), s = [-p[3], p[2]]; for (const q of [-1, 1]) { P.push(p[0] + s[0] * w * q, 1.0, p[1] + s[1] * w * q); Nn.push(0, 1, 0); U.push(i / n); } } for (let i = 0; i < n; i++) { const a = k0 + i * 2; I.push(a, a + 1, a + 2, a + 1, a + 3, a + 2); }
    if (f === e.r) { const ry = -e.r * Math.PI / 2, sx = -DZ[e.r], sz = DX[e.r]; for (const s of [-1, 1]) box(TS + .02, .3, .1, M.green, x + sx * s * .8, .97, z + sz * s * .8, ry); box(TS, .06, 1.4, M.dark, x, .86, z, ry); for (const s of [-1, 1]) box(.14, .86, .14, M.dark, x + sx * s * .72, .43, z + sz * s * .72, ry); if ((e.x + e.z) % 2) box(.1, .1, 1.5, M.steel, x, .55, z, ry); }
    else { const cxz = [x + (DX[e.r] - DX[f]) * TS / 2, z + (DZ[e.r] - DZ[f]) * TS / 2], a0 = Math.atan2(z - DZ[f] * TS / 2 - cxz[1], x - DX[f] * TS / 2 - cxz[0]), da = wrap(Math.atan2(z + DZ[e.r] * TS / 2 - cxz[1], x + DX[e.r] * TS / 2 - cxz[0]) - a0); for (const R of [TS / 2 + .8, TS / 2 - .8]) for (let i = 0; i < 4; i++) { const a = a0 + da * (i + .5) / 4; box(.1, .3, R * Math.abs(da) / 4 + .06, M.green, cxz[0] + Math.cos(a) * R, .97, cxz[1] + Math.sin(a) * R, -a); } box(1.2, .06, 1.2, M.dark, x, .86, z, 0); box(.2, .86, .2, M.dark, x, .43, z, 0); }
  }
  mergeStatic(statics); G.add(statics); const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(Nn, 3)); g.setAttribute('aU', new THREE.Float32BufferAttribute(U, 1)); g.setIndex(I); beltTop = new THREE.Mesh(g, beltMat); beltTop.receiveShadow = true; beltTop.frustumCulled = false; beltTop.visible = P.length > 0; G.add(beltTop); v.statics = statics; v.beltTop = beltTop; for (const e of cur.ents) if (e.t === 'belt') e.c = curve(e, feed(cur, e)); G.updateMatrixWorld(true); fleet(v);
}
const facing = e => e.t === 'intake' ? (e.road + 2) & 3 : e.t === 'ship' ? e.road : e.r;
// 曲がり角: 後ろから来ていなければ、横から来ている向きにつなぐ
function feed(cur, e) { const back = cur.at(e.x - DX[e.r], e.z - DZ[e.r]), src = (q, r) => q && (q.t === 'belt' ? q.r === r : q.t !== 'ship' && (facing(q) === r || (['magnet', 'sorter'].includes(q.t) && (((q.r + 1) & 3) === r || ((q.r + 3) & 3) === r)))); if (src(back, e.r)) return e.r; for (const r of [(e.r + 1) & 3, (e.r + 3) & 3]) if (src(cur.at(e.x - DX[r], e.z - DZ[r]), r)) return r; return e.r; }
function curve(e, f) { const x = ctr(e.x), z = ctr(e.z), h = TS / 2; if (f === e.r) return t => [x + DX[f] * (t - .5) * TS, z + DZ[f] * (t - .5) * TS, DX[f], DZ[f]]; const cx = x + (DX[e.r] - DX[f]) * h, cz = z + (DZ[e.r] - DZ[f]) * h, a0 = Math.atan2(z - DZ[f] * h - cz, x - DX[f] * h - cx), da = wrap(Math.atan2(z + DZ[e.r] * h - cz, x + DX[e.r] * h - cx) - a0), s = Math.sign(da); return t => { const a = a0 + da * t; return [cx + Math.cos(a) * h, cz + Math.sin(a) * h, -Math.sin(a) * s, Math.cos(a) * s]; }; }

// ---------- トラック: 受入と出荷に1台ずつ。世界の道を走る ----------
const pool = [], MAXT = 9;
function getTruck() { let t = pool.find(q => !q.busy); if (!t && pool.length < MAXT) { t = { T: new Truck(M, World.W, pool.length & 1 ? M.green : null), busy: false }; pool.push(t); } if (t) { t.busy = true; t.T.root.visible = true; } return t; }
class Haul {
  constructor(v, e) { this.v = v; this.e = e; this.k = clamp(v.q.u * .92, .57, 2.6); this.s = 'wait'; this.t = Math.random() * 3; this.d = 0; this.P = null; this.fill = 0; this.tip = 0; this.tr = null; this.n0 = e.n; }
  free() { if (this.tr) { this.tr.busy = false; this.tr.T.root.visible = false; this.tr = null; } }
  // 道すじ: 道 → 敷地の外周 → 設備の横
  plan(out) {
    const e = this.e, q = this.v.q, r = e.road, R = 18.5, al = r & 1 ? ctr(e.x, 2) : ctr(e.z, 2), st = r === 0 ? [R, al] : r === 2 ? [-R, al] : r === 1 ? [al, R] : [al, -R], src = e.t === 'intake' && Play.G.on && !Play.G.done && Play.G.id !== q.id ? Play.G.id : -1;
    const A = World.route(src, q.id, this.k * .75), g = A[A.length - 1], ring = ringPath((g[0] - q.x) / q.u, (g[1] - q.z) / q.u, st[0], st[1], R).map(p => [q.x + p[0] * q.u, q.z + p[1] * q.u]), P = [...A, ...ring]; if (out) P.reverse(); this.set(P);
  }
  set(P) { const L2 = [0]; for (let i = 1; i < P.length; i++) L2.push(L2[i - 1] + Math.hypot(P[i][0] - P[i - 1][0], P[i][1] - P[i - 1][1])); this.P = P; this.L = L2; this.i = 0; this.d = 0; }
  at(d) { const { P, L } = this; let i = Math.min(this.i, P.length - 2); while (i < P.length - 2 && L[i + 1] < d) i++; while (i > 0 && L[i] > d) i--; this.i = i; const t = clamp((d - L[i]) / (L[i + 1] - L[i] || 1), 0, 1); return [P[i][0] + (P[i + 1][0] - P[i][0]) * t, P[i][1] + (P[i + 1][1] - P[i][1]) * t]; }
  step(dt) {
    const inn = this.e.t === 'intake', has = SV.pool.reduce((a, b) => a + b, 0) > 5;
    if (this.s === 'wait') { this.free(); this.t -= dt; if (this.t <= 0 && (!inn || has)) { this.tr = getTruck(); if (!this.tr) { this.t = 3; return; } this.plan(false); this.s = 'in'; this.fill = inn ? 1 : 0; this.tip = 0; this.v0 = 0; this.yaw = undefined; if (!this.first) { this.first = 1; this.d = this.L[this.L.length - 1] * Math.random() * .8; } } return; }
    let mv = 0; if (this.s === 'load') { this.t += dt; if (inn) { this.tip = Math.min(.85, this.t * .5); this.fill = Math.max(0, 1 - this.t * .32); if (this.t > 3.6) this.go(); } else { this.fill = Math.min(1, (this.e.n - this.n0) / 22); if (this.fill >= 1 || (this.t > 60 && this.fill > .1)) { this.n0 = this.e.n; this.go(); } } }
    else {
      const E = this.L[this.L.length - 1], f = this.at(Math.min(E, this.d + 6 * this.k)), pl = Play.ex, near = Math.hypot(f[0] - World.wx(pl.x), f[1] - World.wz(pl.z)) < 3.6 * this.k + pl.K * World.F.u * 2.2, want = near ? 0 : Math.min(11 * Math.sqrt(this.k), Math.sqrt(Math.max(0, E - this.d) * 5) + .25);   // 重機が前に居れば止まって待つ
      this.v0 += clamp(want - this.v0, -14 * dt, 5 * dt); mv = this.v0 * dt; this.d += mv; this.tip = Math.max(0, this.tip - dt * .6); if (this.d >= E - .06) { if (this.s === 'in') { this.s = 'load'; this.t = 0; } else { this.s = 'wait'; this.t = 1 + Math.random() * 2; this.free(); return; } }
    }
    const T = this.tr && this.tr.T; if (!T) return; const k = this.k, a = this.at(Math.max(0, this.d - 1.9 * k)), b = this.at(this.d + 1.9 * k), ya = World.ground(a[0], a[1]), yb = World.ground(b[0], b[1]); if (Math.hypot(b[0] - a[0], b[1] - a[1]) > .2) { const w = Math.atan2(-(b[1] - a[1]), b[0] - a[0]); this.yaw = this.yaw === undefined ? w : this.yaw + wrap(w - this.yaw) * Math.min(1, dt * 7); }
    T.tip = this.tip; T.setFill(this.fill); T.place((a[0] + b[0]) / 2, (ya + yb) / 2 + .06, (a[1] + b[1]) / 2, this.yaw || 0, k, mv); T.root.rotation.z = Math.atan2(yb - ya, 3.8 * k);
  }
  go() { this.s = 'out'; this.v0 = 0; this.plan(true); }
}
// 敷地の外周を、近いほうへ回る
function ringPath(x0, z0, x1, z1, R) {
  const per = (x, z) => { const m = Math.max(Math.abs(x), Math.abs(z)) || 1; x = x / m * R; z = z / m * R; return z >= R - 1e-6 && x > -R ? (x + R) / (2 * R) : x >= R - 1e-6 ? 1 + (R - z) / (2 * R) : z <= -R + 1e-6 ? 2 + (R - x) / (2 * R) : 3 + (z + R) / (2 * R); }, pt = s => { s = ((s % 4) + 4) % 4; const k = Math.floor(s), t = (s - k) * 2 * R - R; return k === 0 ? [t, R] : k === 1 ? [R, -t] : k === 2 ? [-t, -R] : [-R, t]; };
  const a = per(x0, z0), b = per(x1, z1); let d = ((b - a) % 4 + 4) % 4; if (d > 2) d -= 4; const o = [pt(a)], n = Math.max(2, Math.ceil(Math.abs(d) * 9)); for (let i = 1; i < n; i++) o.push(pt(a + d * i / n)); o.push([x1, z1]); return o;
}
function fleet(v) { const E = v.p.ents.filter(e => FAC[e.t].edge); v.trucks = v.trucks.filter(t => { if (E.includes(t.e)) return true; t.free(); return false; }); for (const e of E) if (!v.trucks.some(t => t.e === e)) v.trucks.push(new Haul(v, e)); }

// ---------- 出入り（建てる時だけ、上から見下ろす）----------
export function enter(id) {
  const l = lotOf(id); if (l.st !== 'fac') { l.st = 'fac'; touch(); } cur = plant(id); V0 = viewOf(cur); V0.grid.visible = true; hist = []; yaw0 = view.yaw; focus.x = focus.z = 0; focus.px = fit(); mode = null; focus.foot = foot(); setMode(null); flows();
}
export function leave() { if (!cur) return; cancel(); cur.store(); V0.grid.visible = false; setMode(null); for (const q of [mark && mark.g, arrows]) if (q) q.visible = false; cur = V0 = null; hist = []; document.body.classList.remove('put'); view.cut = 0; view.yaw = yaw0; view.glide = 1.6; $('pal').innerHTML = $('fbar').innerHTML = ''; flush(true); }
const viewOf = p => { if (!KIND.length) itemKinds(); if (!views.has(p)) views.set(p, new View(p)); return views.get(p); };
export function reset() { for (const v of views.values()) v.drop(); views.clear(); plants.clear(); boot(); }
// 設備にぶつかる: 計算の中心がこの工場の敷地にある時だけ
export function solids() { const o = Play.env.solids; o.length = 0; const p = plants.get(SV.gen + ':' + World.F.id); if (p) for (const e of p.ents) if (e.t !== 'belt') o.push([ctr(e.x, 2), ctr(e.z, 2), TS * .98, TS * .98]); }

// ---------- 毎コマ。見えている工場だけ細かく動かす ----------
export const hear = { hum: 0, belt: 0 }; const cp = new THREE.Vector3();
export function update(dt, time) {
  if (!KIND.length) { if (!plants.size) return background(dt); itemKinds(); }   // 開き直した直後は、まだ品物の形がない
  background(dt); hear.hum = hear.belt = 0; const cx = World.wx(camera.position.x), cz = World.wz(camera.position.z), cy = camera.position.y * World.F.u + World.F.y, E = camera.matrixWorld.elements, n = KIND.map(k => k.map(() => 0));
  for (const p of plants.values()) {
    if (!p.ents.length && p !== cur) { p.live = false; if (views.has(p)) views.get(p).G.visible = false; continue; } const v = viewOf(p), q = v.q, d = Math.hypot(cx - q.x, cy - q.y, cz - q.z) / q.u, ahead = (q.x - cx) * -E[8] + (q.y - cy) * -E[9] + (q.z - cz) * -E[10]; if (v.rev !== p.rev) v.rebuild();
    p.live = d < 300 && ahead > -26 * q.u; v.G.visible = d < 900; if (!p.live) { for (const t of v.trucks) if (t.s !== 'wait') t.step(dt); continue; }
    if (dt) p.step(Math.min(dt, .1)); const act = animate(v, dt, time), near = clamp(1.2 - d / 90, 0, 1); hear.hum = Math.max(hear.hum, clamp(act / 5, 0, 1) * near); hear.belt = Math.max(hear.belt, clamp(p.ents.length / 20, 0, 1) * near); for (const t of v.trucks) t.step(dt); drawItems(v, n);
  }
  KIND.forEach((k, a) => k.forEach((m, b) => { m.count = n[a][b]; m.visible = m.count > 0; if (m.count) { m.instanceMatrix.clearUpdateRanges(); m.instanceMatrix.addUpdateRange(0, m.count * 16); m.instanceMatrix.needsUpdate = true; } }));
  if (!cur) return; if (seen !== cur.rev) flows();
  snd.frame({ scrape: 0, rumble: 0, crush: .3 * hear.hum, track: 0, load: .2, arm: 0, engine: 0, pitch: .8, hum: hear.hum, belt: hear.belt });
}
function animate(v, dt, time) {
  let act = 0; const p0 = v.p; for (const [e, m] of v.models) {
    const a = m.an, k = e.act; act += k; e.spin += dt * (1 + k * 6); if (a.fly) for (const f of a.fly) f.rotation.z = -e.spin; if (a.drum) for (const f of a.drum) f.rotation.x = e.spin; if (a.saw) for (const f of a.saw) f.rotation.z = -e.spin * 3; if (a.deck) { a.deck.position.y = 2.05 + Math.sin(time * 60) * .025 * k; a.deck.position.x = Math.cos(time * 60) * .025 * k; }
    if (a.ram) { const q = e.T > 0 ? Math.sin(Math.min(1, 1 - e.T / FAC.press.T) * Math.PI) : 0; a.ram.position.x = -.6 + q * 1.5; if (q > .97 && !e.hit) { e.hit = 1; if (cur === p0) snd.stamp(); } if (q < .5) e.hit = 0; } if (a.mold) { const q = e.T > 0 ? Math.min(1, Math.sin(Math.min(1, 1 - e.T / FAC.block.T) * Math.PI) * 1.4) : 0; a.mold.position.y = 2.5 - q * .85 + (q > .95 ? Math.sin(time * 70) * .015 : 0); if (q > .97 && !e.hit) { e.hit = 1; if (cur === p0) snd.stamp(); } if (q < .5) e.hit = 0; }
    if (a.pile) { const f = clamp(SV.pool.reduce((s, w) => s + w, 0) / (TIER[p0.S.tier].kg * vol(p0.id) * 60), 0, 1); a.pile.scale.y += (f - a.pile.scale.y) * .05; a.pile.visible = f > .01; } if (a.lamp) a.lamp.visible = k < .05 || time * 4 % 1 < .55; if (a.mouth && k > .5 && Math.random() < .06) { const p = m.g.localToWorld(cp.set(...a.mouth)), s = v.q.u / World.F.u; dust.add(p.x, p.y, p.z, rand(1, 1.8) * s, .15, 1.8, rand(-.3, .3) * s, .5 * s, rand(-.3, .3) * s); }
  } return act;
}
function drawItems(v, n) {
  const q = v.q, u = q.u, put = (i, x, y, z, ry, s = 1) => { const m = KIND[i.m][i.k], c = n[i.m][i.k]; if (c >= 420) return; n[i.m][i.k]++; o.position.set(q.x + x * u, q.y + y * u, q.z + z * u); o.rotation.set(0, ry + (i.k ? 0 : i.s * 6), 0); o.scale.setScalar(m.userData.k * s * u); o.updateMatrix(); m.setMatrixAt(c, o.matrix); };
  for (const e of v.p.ents) { if (e.t === 'belt') { const c = e.c; if (c) for (const i of e.items) { const p = c(Math.min(1, i.p)); put(i, p[0], i.k ? 1.0 : 1.22, p[1], -Math.atan2(p[3], p[2])); } } else if (e.t === 'ship' && e.last) { const m = v.models.get(e); if (!m) continue; const w = Math.min(12, e.n - (v.trucks.find(t => t.e === e)?.n0 || 0)), a = m.g.rotation.y, c = Math.cos(a), s = Math.sin(a); for (let k = 0; k < w; k++) { const X = -1.5 + (k % 3) * 1.35, Y = .5 + (k / 9 | 0) * .85, Z = -1.4 + ((k / 3 | 0) % 3) * 1.35; put({ ...e.last, s: k * .37 }, m.g.position.x + X * c + Z * s, Y + (e.last.k ? 0 : .25), m.g.position.z - X * s + Z * c, a); } } }
}

// ---------- 建てる: 真上から見る編集画面。操作は現場のコンベア(line.js)と同じ。「完成」まで何度でも戻せて、代金も全部戻る ----------
const ptr = new Map(); let one = null, multi = false, from = null, hist = [], yaw0 = 0, arrows = null, seen = -1, lastR = 0, note_ = 0;
const foot = () => mode ? 0 : view.h < 480 ? 84 : 186, fit = () => Math.min(view.w - 12, view.h - 24 - (view.w < view.h ? 190 : 0)) / (N + .8), upp = () => TS / focus.px;   // px = 1マスが画面で何ピクセルか
export function cam(dt, fly) {
  focus.foot += (foot() - focus.foot) * Math.min(1, (dt || .016) * 9); focus.x = clamp(focus.x, -16, 16); focus.z = clamp(focus.z, -16, 16); const u = upp(), H2 = u * view.h / (2 * Math.tan(camera.fov * Math.PI / 360));
  camera.position.set(focus.x, H2, focus.z + focus.foot / 2 * u); camera.rotation.set(-Math.PI / 2, 0, 0, 'YXZ'); view.dist = H2; view.cut = fly ? 0 : H2 - 3.7; frameOf(H2); camera.updateMatrixWorld(); view.trauma = 0;
}
const ground = (px, py) => { const u = upp(); return [focus.x + (px - view.w / 2) * u, focus.z + focus.foot / 2 * u + (py - view.h / 2) * u]; }, tile = (px, py, s = 1) => { const [x, z] = ground(px, py); return [Math.floor((x - O) / TS - (s - 1) / 2), Math.floor((z - O) / TS - (s - 1) / 2)]; };
const inside = (x, z) => x >= 0 && z >= 0 && x < N && z < N, sizeOf = t => FAC[t] ? FAC[t].s : 1;
const flat = (g2, c, o2, ro) => { const m = new THREE.Mesh(g2, new THREE.MeshBasicMaterial({ color: c, transparent: true, opacity: o2, depthTest: false, depthWrite: false, side: THREE.DoubleSide })); m.renderOrder = ro; return m; }, quad = (w, d, c, o2, ro = 8) => { const m = flat(new THREE.PlaneGeometry(w, d).rotateX(-Math.PI / 2), c, o2, ro); m.position.y = .5; return m; };
const arrowG = new THREE.ShapeGeometry(new THREE.Shape([[-.9, -.28], [.2, -.28], [.2, -.7], [1.0, 0], [.2, .7], [.2, .28], [-.9, .28]].map(q => new THREE.Vector2(...q)))).rotateX(-Math.PI / 2);

// ---- 一覧と段階を丸ごと覚え、変わった分だけ置き直し、差額を払う（減った分は全額もどる） ----
const list = () => cur.ents.map(e => [e.t, e.x, e.z, e.r]), snapS = () => ({ L: list(), plan: cur.S.plan || 0, tier: cur.S.tier }), same = (a, b) => a.tier === b.tier && a.plan === b.plan && a.L.length === b.L.length && (k => b.L.every(q => k.has(String(q))))(new Set(a.L.map(String)));
const worthOf = q => { let v = 0; for (const e of q.L) v += cost(e[0]); for (let k = 1; k <= q.tier; k++) v += tierCost(TIER[k]); return v; };
function apply(b) {   // 払えなければ何もしない
  const d = worthOf(b) - worthOf(snapS()); if (d > 0 && !pay(d)) { note(`あと ${yenS(d - SV.yen)}`); return false; } if (d < 0) SV.yen -= d; const key = q => q[0] + ',' + q[1] + ',' + q[2], want = new Map(b.L.map(q => [key(q), q]));
  for (const e of [...cur.ents]) if (!want.has(key([e.t, e.x, e.z]))) cur.del(e); const have = new Map(cur.ents.map(e => [key([e.t, e.x, e.z]), e])); for (const q of b.L) { const e = have.get(key(q)); if (e) e.r = q[3]; else cur.put(...q, true); }
  cur.S.plan = b.plan; cur.S.tier = b.tier; cur.rev++; cur.store(); solids(); return true;
}
function edit(b) { const base = snapS(); if (same(base, b) || !apply(b)) { bar(); return false; } hist.push(base); flows(); bar(); palette(); emit('built'); return true; }
const withL = L2 => ({ ...snapS(), L: L2 });
function note(t) { snd.impact(.3); clearTimeout(note_); const q = $('fbar').querySelector('.note'); if (q) { q.textContent = t; q.classList.add('on'); note_ = setTimeout(() => q.classList.remove('on'), 1800); } }

// ---- 流れの矢印: 出荷場まで続いていれば緑、切れていれば赤 ----
function flows() {
  if (!cur) return; seen = cur.rev; const st = new Map(), outs = e => e.t === 'ship' ? [] : e.t === 'magnet' || e.t === 'sorter' ? [e.r, (e.r + 1) & 3, (e.r + 3) & 3] : [e.r], go = e => { if (e.t === 'ship') return true; if (st.has(e)) return st.get(e); st.set(e, false); const q = outs(e).map(d => cur.next(e, d)), ok = q[0] ? go(q[0]) : e.t === 'belt' ? false : q.some(k => k && go(k)); for (const k of q.slice(1)) if (k) go(k); st.set(e, ok); return ok; };
  if (!arrows) { arrows = new THREE.InstancedMesh(arrowG, new THREE.MeshBasicMaterial({ transparent: true, opacity: .92, depthTest: false, depthWrite: false }), N * N); arrows.frustumCulled = false; arrows.renderOrder = 7; scene.add(arrows); } arrows.visible = true; let n = 0; const c = new THREE.Color(); for (const e of cur.ents) { if (e.t === 'ship') continue; const ok = go(e), b = e.t === 'belt', f = b ? 0 : TS * .95; o.position.set(ctr(e.x, e.s) + DX[e.r] * f, .6, ctr(e.z, e.s) + DZ[e.r] * f); o.rotation.set(0, -e.r * Math.PI / 2, 0); o.scale.setScalar(b ? .62 : .95); o.updateMatrix(); arrows.setMatrixAt(n, o.matrix); arrows.setColorAt(n++, c.setHex(ok ? 0x46d07a : 0xf0503c)); }
  arrows.count = n; arrows.instanceMatrix.needsUpdate = true; if (arrows.instanceColor) arrows.instanceColor.needsUpdate = true;
}

// ---- コンベア: 始点と終点（空きマス・コンベア・設備のどれでも）の間を、曲がり少なくつなぐ ----
function route(a, b) {
  const A = cur.at(...a), Z = cur.at(...b), mach = e => e && e.t !== 'belt', K = (x, z, d) => (x + z * N) * 5 + d + 1, dist = new Map(), par = new Map(), Q = [], add = (x, z, d, v, p) => { const k = K(x, z, d); if ((dist.get(k) ?? 1e9) <= v) return; dist.set(k, v); par.set(k, p); Q.push([v, x, z, d]); };
  const pass = (x, z, d) => { if (!inside(x, z)) return false; const e = cur.at(x, z); return !e || (e === Z && !mach(e) && e.r !== ((d + 2) & 3)) || (e.t === 'belt' && e.r !== ((d + 2) & 3)); };
  if (mach(A)) { if (A.t === 'ship') return null; const D = A.t === 'magnet' || A.t === 'sorter' ? [A.r, (A.r + 1) & 3, (A.r + 3) & 3] : [A.r]; for (const d of D) for (let k = 0; k < 2; k++) { const x = d === 0 ? A.x + 2 : d === 2 ? A.x - 1 : A.x + k, z = d === 1 ? A.z + 2 : d === 3 ? A.z - 1 : A.z + k; if (cur.at(x, z) === Z && mach(Z)) return []; if (pass(x, z, d)) add(x, z, d, d === A.r ? 1 : 1.3, null); } } else add(a[0], a[1], -1, 0, null);
  while (Q.length) {
    let m = 0; for (let i = 1; i < Q.length; i++) if (Q[i][0] < Q[m][0]) m = i; const [v, x, z, d] = Q.splice(m, 1)[0], k = K(x, z, d); if (dist.get(k) < v) continue; const e = cur.at(x, z), back = last => { const P = []; for (let q = [x, z, d], out = last; q; q = par.get(K(...q))) { P.push([q[0], q[1], out]); out = q[2]; } return P.reverse(); };
    if (!mach(Z) && x === b[0] && z === b[1] && (d >= 0 || (a[0] === b[0] && a[1] === b[1]))) { let r2 = Z ? Z.r : d; if (!Z) r2 = [d, (d + 1) & 3, (d + 3) & 3].find(q => { const t = cur.at(x + DX[q], z + DZ[q]); return t && cur.takes(t, q); }) ?? d; return back(r2); }
    for (let r2 = 0; r2 < 4; r2++) { if (d >= 0 && r2 === ((d + 2) & 3)) continue; if (e && e.t === 'belt' && d >= 0 && e.r !== r2) continue; const X = x + DX[r2], Y = z + DZ[r2], t = cur.at(X, Y); if (mach(Z) && t === Z && cur.takes(Z, r2)) return back(r2); if (pass(X, Y, r2)) add(X, Y, r2, v + (t ? 1.4 : 1) + (d >= 0 && d !== r2 ? .3 : 0), [x, z, d]); }
  } return null;
}
// 向きが逆でも（出荷場から、受入へ）、流れる向きにそろえる
function link(a, b) { const A = cur.at(...a), Z = cur.at(...b); if ((A && A.t === 'ship') || (Z && Z.t === 'intake')) [a, b] = [b, a]; const P = route(a, b); if (!P) return null; const M2 = new Map(cur.ents.map(e => [e.x + e.z * N, [e.t, e.x, e.z, e.r]])); for (const [x, z, d] of P) M2.set(x + z * N, ['belt', x, z, d]); return { P, L: [...M2.values()] }; }
function belt(t) {
  if (!inside(...t)) return; const hit = cur.at(...t); if (!from) { from = t; snd.tick(); hover(null); return; } if (from[0] === t[0] && from[1] === t[1] || (hit && hit.t !== 'belt' && hit === cur.at(...from))) { from = null; snd.tick(); hover(null); return; }
  const q = link(from, t); if (!q) { snd.impact(.3); return; } if (!edit(withL(q.L))) { if (!q.P.length) from = null; hover(null); return; } snd.clank(); snd.stamp(); const l = q.P[q.P.length - 1], e = l && cur.at(l[0], l[1]); from = !e || cur.next(e, e.r) ? null : [l[0], l[1]]; hover(null);   // まだどこにもつながっていなければ、そこから続けられる
}
// ---- 設備: 指の近くの置ける所へ。向きは、入ってくる流れと出口の先を見て決める ----
function dir(t, x, z) {
  if (FAC[t].edge) { const s = cur.side(x, z); return t === 'intake' ? (s + 2) & 3 : s; } let b = lastR, bv = -1e9; const ships = cur.ents.filter(e => e.t === 'ship');
  for (let r2 = 0; r2 < 4; r2++) { let v = r2 === lastR ? .4 : 0; for (let d = 0; d < 4; d++) for (let k = 0; k < 2; k++) { const X = d === 0 ? x + 2 : d === 2 ? x - 1 : x + k, Z = d === 1 ? z + 2 : d === 3 ? z - 1 : z + k, q = cur.at(X, Z); if (!q) continue; const f = facing(q); if (q.t !== 'ship' && f === ((d + 2) & 3)) v += d === r2 ? -4 : d === ((r2 + 2) & 3) ? 4 : 2; else if (d === r2 && cur.takes(q, d)) v += 3; } for (const e of ships) v += .3 * Math.sign((e.x - x) * DX[r2] + (e.z - z) * DZ[r2]); if (v > bv) { bv = v; b = r2; } } return b;
}
function snap(t, x, z) {
  const M2 = N - FAC[t].s; x = clamp(x, 0, M2); z = clamp(z, 0, M2); if (FAC[t].edge) { const d = [x, M2 - x, z, M2 - z], k = d.indexOf(Math.min(...d)); if (k === 0) x = 0; else if (k === 1) x = M2; else if (k === 2) z = 0; else z = M2; }
  let b = null, bv = 9; for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i++) if (cur.can(t, x + i, z + j)) { const d = Math.hypot(i, j); if (d < bv) { bv = d; b = [x + i, z + j]; } } return b && [t, ...b, dir(t, ...b)];
}
function place(px, py) {
  const h = cur.at(...tile(px, py)); if (h && h.t === mode) { if (FAC[mode].edge) { snd.impact(.3); return; } const L2 = list(); for (const q of L2) if (q[1] === h.x && q[2] === h.z) { q[3] = (q[3] + 1) & 3; lastR = q[3]; } edit(withL(L2)); snd.clank(); return; }   // 置いた設備をもう一度タップ＝向きを変える
  const q = snap(mode, ...tile(px, py, 2)); if (!q) { snd.impact(.3); return; } if (!edit(withL([...list(), q]))) return; if (!FAC[mode].edge) lastR = q[3]; snd.metal(.7); snd.stamp();
}
function setMode(t) {
  mode = t; from = null; if (cur) document.body.classList.toggle('put', !!t); if (ghost) { scene.remove(ghost); ghost = null; } hover(null);
  if (t && FAC[t] && t !== 'belt') { const s = FAC[t].s * TS; ghost = new THREE.Group(); const p = quad(s - .1, s - .1, 0xffc93c, .5), a = flat(arrowG, 0x1d1a14, .95, 9); a.position.y = .6; a.scale.setScalar(1.6); ghost.add(p, a); ghost.p = p; ghost.visible = false; scene.add(ghost); } bar(); palette();
}
function cancel() { one = null; hover(null); if (ghost) ghost.visible = false; }
// ---- 選んでいるマスと、敷かれる予定の道 ----
let mark = null;
function hover(t) {
  if (!mark) { if (!cur) return; const frame = c => { const g = new THREE.Group(); g.add(quad(TS - .1, TS - .1, c, .5)); for (const s of [-1, 1]) { const a = quad(TS + .2, .2, c, 1), b = quad(.2, TS + .2, c, 1); a.position.z = s * TS / 2; b.position.x = s * TS / 2; g.add(a, b); } return g; }; mark = { g: new THREE.Group(), r: quad(N * TS, TS, 0xffffff, .2), c: quad(TS, N * TS, 0xffffff, .2), k: frame(0xffd35c), s: frame(0x5fd0ff), p: new THREE.InstancedMesh(new THREE.PlaneGeometry(TS - .16, TS - .16).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: 0xffd35c, transparent: true, opacity: .6, depthTest: false, depthWrite: false }), N * N) }; mark.p.frustumCulled = false; mark.p.renderOrder = 7; mark.g.add(mark.r, mark.c, mark.k, mark.s, mark.p); scene.add(mark.g); }
  mark.g.visible = !!cur && !!mode; if (!mark.g.visible) return; const at = (m, q) => { const e = cur.at(...q), w = e ? e.s : 1; m.position.set(ctr(e ? e.x : q[0], w), .02, ctr(e ? e.z : q[1], w)); m.scale.set(w, 1, w); }; mark.s.visible = !!from; if (from) at(mark.s, from); const on = !!t && inside(...t), mc = FAC[mode] && mode !== 'belt'; mark.r.visible = mark.c.visible = on; mark.k.visible = on && !mc; mark.p.count = 0; if (!on) return;
  mark.r.position.set(0, .5, ctr(t[1])); mark.c.position.set(ctr(t[0]), .5, 0); at(mark.k, t); let ok = mode === 'del' ? !!cur.at(...t) : true; if (mode === 'belt' && from) { const q = link(from, t); ok = !!q; if (q) { let n = 0; for (const [x, z] of q.P) { o.position.set(ctr(x), .5, ctr(z)); o.rotation.set(0, 0, 0); o.scale.setScalar(1); o.updateMatrix(); mark.p.setMatrixAt(n++, o.matrix); } mark.p.count = n; mark.p.instanceMatrix.needsUpdate = true; } } for (const m of mark.k.children) m.material.color.setHex(ok ? 0xffd35c : 0xe0523a);
}
const peek = e => { hover(tile(e.clientX, e.clientY)); if (ghost) { const g = tile(e.clientX, e.clientY, 2), h = cur.at(...tile(e.clientX, e.clientY)), q = h && h.t === mode ? [mode, h.x, h.z, FAC[mode].edge ? h.r : (h.r + 1) & 3] : snap(mode, ...g); ghost.visible = true; const [x, z, d] = q ? [q[1], q[2], q[3]] : [clamp(g[0], 0, N - 2), clamp(g[1], 0, N - 2), 0]; ghost.position.set(ctr(x, 2), 0, ctr(z, 2)); ghost.rotation.y = -d * Math.PI / 2; ghost.p.material.color.setHex(q ? 0xffc93c : 0xe0523a); } };
// 決まるのは指を離した時だけ。2本目の指が触れたら、その操作は無かったことにする
export const touchIn = {
  down(e) { ptr.set(e.pointerId, { x: e.clientX, y: e.clientY }); if (ptr.size > 1) { multi = true; cancel(); return; } multi = false; one = { id: e.pointerId, x: e.clientX, y: e.clientY, t: performance.now(), k: 'tap' }; if (mode) peek(e); },
  move(e) {
    const p = ptr.get(e.pointerId); if (!p) return; if (ptr.size >= 2) { const q = [...ptr.entries()].find(a => a[0] !== e.pointerId)[1], l0 = Math.hypot(p.x - q.x, p.y - q.y), A = ground((p.x + q.x) / 2, (p.y + q.y) / 2); p.x = e.clientX; p.y = e.clientY; focus.px = clamp(focus.px * Math.max(20, Math.hypot(p.x - q.x, p.y - q.y)) / Math.max(20, l0), fit(), 100); const B2 = ground((p.x + q.x) / 2, (p.y + q.y) / 2); focus.x += A[0] - B2[0]; focus.z += A[1] - B2[1]; return; }
    const dx = e.clientX - p.x, dy = e.clientY - p.y; p.x = e.clientX; p.y = e.clientY; if (multi || !one) return; if (one.k === 'tap' && Math.hypot(p.x - one.x, p.y - one.y) > 11) { one.k = mode && performance.now() - one.t > 230 ? 'hold' : 'pan'; if (one.k === 'pan') { hover(null); if (ghost) ghost.visible = false; } }
    if (one.k === 'pan') { focus.x -= dx * upp(); focus.z -= dy * upp(); } else if (one.k === 'hold') peek(e);
  },
  up(e) {
    ptr.delete(e.pointerId); if (!one || one.id !== e.pointerId) return; const q = one; one = null; if (ghost) ghost.visible = false; if (multi || q.k === 'pan' || e.type === 'pointercancel' || !mode) { hover(null); return; } const x = q.k === 'tap' ? q.x : e.clientX, y = q.k === 'tap' ? q.y : e.clientY, t = tile(x, y);
    if (mode === 'belt') belt(t); else if (mode === 'del') { const h = cur.at(...t); if (h && edit(withL(list().filter(k => k[1] !== h.x || k[2] !== h.z)))) snd.metal(.5); hover(null); } else { hover(null); place(x, y); }
  }, clear() { ptr.clear(); multi = false; cancel(); }, get n() { return ptr.size; },
};
// ---- おまかせ増設と大型化 ----
const nextPlan = () => PLAN[cur.S.plan || 0];
function planned(p) { const cut = new Set((p.cut || []).map(q => q.join())); for (const [t, x, z] of p.add) for (let a = 0; a < FAC[t].s; a++) for (let b = 0; b < FAC[t].s; b++) { const q = cur.at(x + a, z + b); if (q && !(q.t === 'belt' && cut.has((x + a) + ',' + (z + b)))) return null; } const b = snapS(); b.L = [...b.L.filter(q => !(q[0] === 'belt' && cut.has(q[1] + ',' + q[2]))), ...p.add]; b.plan++; return b; }
function doPlan() { const p = nextPlan(); if (!p) return; const b = planned(p); if (!b) { note('場所が空いていません'); return; } if (edit(b)) { snd.buy(); flush(true); } }
function doTier() { if (TIER[cur.S.tier + 1] && edit({ ...snapS(), tier: cur.S.tier + 1 })) { snd.buy(); flush(true); } }
// ---- 道具を選ぶ画面。値段と所持金はここにだけ出す ----
const ICON = { del: 'M9 19h11M4 14l9-10 7 6-8 9H8z', undo: 'M8 5L4 9l4 4M4 9h10a5 5 0 010 10H9', ok: 'M5 13l5 5L20 7' }, svg = k => `<svg viewBox="0 0 24 24"><path d="${ICON[k]}"/></svg>`;
const priceOf = k => { if (k === '+plan') { const p = nextPlan(); return p.add.reduce((v, a) => v + cost(a[0]), 0) - (p.cut || []).length * cost('belt'); } return k === '+tier' ? tierCost(TIER[cur.S.tier + 1]) : k === 'del' ? 0 : cost(k); };
function palette() {
  if (!cur) return; const p = nextPlan(), t = TIER[cur.S.tier + 1], b = (k, im, n) => `<button data-k="${k}">${im}<em>${n}</em>${k === 'del' ? '' : `<span class="num">${yenS(priceOf(k))}</span>`}</button>`, img = k => `<img src="assets/${k}.webp" alt="">`, y = $('pal').scrollLeft;
  $('pal').innerHTML = (p ? b('+plan', img('f_plan'), 'おまかせ') : '') + b('belt', img('f_belt'), 'コンベア') + (cur.ents.length ? b('del', svg('del'), '消す') : '') + Object.keys(FAC).filter(k => k !== 'belt').map(k => b(k, img('f_' + k), FAC[k].name)).join('') + (t ? b('+tier', img('f_tier'), '大型化') : ''); $('pal').scrollLeft = y; hud();
}
$('pal').addEventListener('click', e => { if (!cur) return; const b = e.target.closest('button'); if (!b) return; snd.start(); snd.tick(); const k = b.dataset.k; if (k === '+plan') return doPlan(); if (k === '+tier') return doTier(); if (SV.yen < priceOf(k) && !cur.ents.some(q => q.t === k)) { note(`あと ${yenS(priceOf(k) - SV.yen)}`); return; } setMode(k); });
function bar() { if (!cur) return; const u = `<button class="btn" data-a="undo" ${hist.length ? '' : 'disabled'}>${svg('undo')}もどす</button>`, n = '<span class="note"></span>'; $('fbar').innerHTML = mode ? `${u}${n}<button class="btn go" data-a="ok">${svg('ok')}OK</button>` : `<div class="cash"><span class="num">${yenS(SV.yen)}</span>${n}</div>${u}<button class="btn" data-a="none" ${cur.ents.length ? '' : 'disabled'}>全部消す</button><button class="btn go" data-a="done">完成</button>`; }
$('fbar').addEventListener('click', e => { if (!cur) return; const b = e.target.closest('button'); if (!b || b.disabled) return; snd.start(); snd.tick(); const a = b.dataset.a; if (a === 'done') emit('endfac'); else if (a === 'ok') setMode(null); else if (a === 'undo' && hist.length) { from = null; const q = hist.pop(); if (!apply(q)) { hist.push(q); return; } flows(); hover(null); bar(); palette(); emit('built'); } else if (a === 'none') edit({ ...snapS(), L: [], plan: 0 }); });
export function hud() { if (!cur || mode) return; const c = $('fbar').querySelector('.cash .num'); if (c) c.textContent = yenS(SV.yen); for (const b of $('pal').children) b.style.opacity = SV.yen >= priceOf(b.dataset.k) ? 1 : .45; }
export { build, itemKinds, KIND, cur, plants, setCyl, yen, BASE, items, Z0, views, plant };
Play.env.hear = hear;
