// 更地に建てる工場。瓦礫を受け入れ、砕き、分け、固めて出荷する。どの敷地の工場も裏で動き続ける
import * as THREE from 'three';
import { $, clamp, rand, wrap, scene, camera, M, stage, sky, dust, snd, view, camF, look, saveZoom } from './core.js';
import { SV, earn, pay, touch, flush, lotOf, emit } from './state.js';
import { MATS, MAT_KEYS, yen, yenS, ton } from './data.js';
import { LOTS } from './sites.js';
import { kit, chamfer, setCyl } from './kit.js';
import { mergeStatic, photo, gearMaterial, label, L, SHAPES as H, machineShadow } from './looks.js';
import { Truck, pileGeometry, pileMaterial } from './truck.js';
import { SG, C, D } from './play.js';
import { say } from './ui.js';

const N = 12, TS = 2.6, O = -N * TS / 2, DX = [1, 0, -1, 0], DZ = [0, 1, 0, -1], ctr = (x, w = 1) => O + (x + w / 2) * TS;
// ---------- 設備の表 ----------
export const FAC = {
  belt: { name: 'コンベア', price: 12000, s: 1, text: '指でなぞった道すじに並ぶ' }, intake: { name: '受入ホッパー', price: 300000, s: 2, edge: true, text: '現場の瓦礫をダンプが運び込む。道路に面した所に置く' }, crusher: { name: '破砕機', price: 600000, s: 2, T: .42, text: 'コンクリートを砂利に、木材をチップに砕く' }, ship: { name: '出荷場', price: 250000, s: 2, edge: true, text: '届いた物をトラックで売る。道路に面した所に置く' },
  magnet: { name: '磁力選別機', price: 1500000, s: 2, T: .3, text: '鉄だけを吸い付けて横へ出す' }, press: { name: '金属圧縮機', price: 3200000, s: 2, T: 1.0, text: '鉄と銅を固めた塊にする。値段が跳ね上がる' }, sorter: { name: '木材選別機', price: 2800000, s: 2, T: .32, text: '振動でふるい、木材だけを横へ出す' }, mill: { name: '木材加工機', price: 4500000, s: 2, T: .45, text: '木材を板材に固める' }, block: { name: 'ブロック製造機', price: 6500000, s: 2, T: .8, text: '砂利を建材ブロックに固める' },
};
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
    const S = this.S, kg0 = TIER[S.tier].kg; this.win[2] += dt;
    for (const e of this.ents) {
      if (e.t === 'belt') {
        const q = this.at(e.x + DX[e.r], e.z + DZ[e.r]), ok = q && this.takes(q, e.r); let lim = ok && this.room(q) ? 2 : .97; for (let k = 0; k < e.items.length; k++) { const i = e.items[k]; i.p = Math.min(i.p + dt * 1.55, Math.max(i.p, lim)); lim = i.p - .34; }
        if (e.items.length && e.items[0].p >= 1 && ok && this.room(q)) { const i = e.items.shift(); this.give(q, i, e.r); i.p = 0; } continue;
      }
      const F = FAC[e.t]; e.act = Math.max(0, e.act - dt * .7);
      const push = (L2, dirs) => { if (!L2.length) return; for (const r of dirs) { const q = this.next(e, r); if (q && this.room(q)) { this.give(q, L2.shift(), r); return; } } };
      push(e.out, [e.r]); push(e.side, [(e.r + 1) & 3, (e.r + 3) & 3]); if (e.side.length > 3 && !this.next(e, (e.r + 1) & 3) && !this.next(e, (e.r + 3) & 3) && e.out.length < 3) e.out.push(e.side.shift());   // 横の出口がつながっていなければ前へ流す
      if (e.t === 'intake') { e.T -= dt; if (e.T <= 0 && e.out.length < 2) { const i = draw_(kg0); if (i) { e.out.push(i); e.act = 1; e.T += .5; this.win[1] += i.kg; S.kg += i.kg; } else e.T = .5; } if (e.T < -.5) e.T = 0; continue; }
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
let bgT = 0; export function background(dt) { bgT += dt; if (bgT < .1) return; const d = Math.min(.25, bgT); bgT = 0; for (const p of plants.values()) if (p !== cur) p.step(d); }
export const total = () => { let r = 0; for (const p of plants.values()) r += p.S.rate; return r; };
export function boot() { for (const k in SV.fac) { const [g, id] = k.split(':'); if (SV.fac[k].e.length) plant(+id, +g); } }
// 留守の間の分: 直前の流れる速さで、たまっていた瓦礫を処理したことにする（4時間まで）
export function catchUp() {
  boot(); const sec = clamp((Date.now() - (SV.last || Date.now())) / 1000, 0, 14400); if (sec < 90) return; let got = 0; for (const p of plants.values()) { const S = p.S; if (!(S.kr > 0) || !(S.rate > 0)) continue; const have = SV.pool.reduce((a, b) => a + b, 0), kg = Math.min(have, S.kr * sec); if (kg < 1) continue; const f = 1 - kg / have; for (let i = 0; i < 5; i++) SV.pool[i] *= f; const v = kg * S.rate / S.kr; got += v; S.earned += v; S.kg += kg; } SV.last = Date.now(); if (got > 1) { earn(got, 0, 0, 'fac'); setTimeout(() => say(`留守のあいだに、工場が <b>${yenS(got)}</b> を売り上げました`, 7), 1500); }
}

// ================= 見た目 =================
let cur = null, G = null, rev = -1, ghost = null, mode = null, sel = null, trucks = [], models = new Map(), beltTop = null, statics = null; const focus = { x: 0, z: 2 }, uT = { value: 0 };
const beltMat = photo({}, { key: 'belt', vcommon: 'attribute float aU; varying float vU2; varying vec3 vR3;', vert: 'vec3 transformed=position; vU2=aU; vR3=position;', fcommon: 'uniform float uT; varying float vU2; varying vec3 vR3;', frag: 'float f=fract(vU2*4.-uT*4.); float c=smoothstep(.0,.06,f)*smoothstep(.2,.14,f); float d=dot(pc(vR3.xz*.5,7.),vec3(.33)); pCol=mix(vec3(.022,.022,.023),vec3(.075,.074,.07),c)+d*.10*vn(vR3.xz*2.); pRough=.85;' }); beltMat.userData.uniforms = { uT };
const pave = gearMaterial({ name: 'pave', layer: L.ASPHALT, rep: .2, tint: [1.55, 1.52, 1.44], grime: .12, bump: .6 }), BASE = 'BASE';
// 品物の形
const KIND = []; const items = []; const o = new THREE.Object3D(), Z0 = new THREE.Matrix4().makeScale(0, 0, 0);
function itemKinds() {
  const raw = [H.BLOCK, H.CLUSTER, H.PLANK, H.BEAM, H.CABLE], heap = (tint, layer) => [pileGeometry(1.25, 1.1, .5, 6), gearMaterial({ name: 'hp' + layer + tint[0], layer, rep: 1.1, tint, grime: .15 })], mk = (g, m, n = 260, seed) => { if (seed) g.setAttribute('aSeed', new THREE.InstancedBufferAttribute(Float32Array.from({ length: n }, Math.random), 1)); const q = new THREE.InstancedMesh(g, m, n); q.castShadow = q.receiveShadow = true; q.frustumCulled = false; q.count = 0; q.visible = false; q.instanceMatrix.setUsage(THREE.DynamicDrawUsage); scene.add(q); return q; };
  const rawG = s => { const g = new THREE.BufferGeometry(); for (const k in SG[s].geo.attributes) g.setAttribute(k, SG[s].geo.attributes[k]); g.setDrawRange(0, SG[s].hi); return g; };
  const box = (w, h, d, n) => { const G2 = new THREE.Group(), K = kit(M, G2); return [G2, K, w, h, d, n]; }; void box;
  const merged = (fn) => { const g2 = new THREE.Group(); fn(kit(M, g2)); mergeStatic(g2); return g2.children.filter(c => c.material.colorWrite !== false)[0].geometry; }, all = g => { const h = new THREE.Mesh(chamfer(1, 1, 1, .1), M.rust), g2 = new THREE.Group(); g2.add(h); mergeStatic(g2); return [g, g2.children[0].material]; };
  const bale = (mat) => merged(({ V }) => { V(1.0, .72, .85, mat, 0, .37, 0, undefined, .06); for (const x of [-.28, 0, .28]) V(.035, .76, .89, M.dark, x, .37, 0, undefined, .004); for (let i = 0; i < 9; i++) { const q = V(.2 + (i % 3) * .08, .06, .3, i & 1 ? M.steel : M.rust, -.36 + (i % 3) * .34, .72, -.26 + (i / 3 | 0) * .26, undefined, .01); q.rotation.set(i, i * .7, .2); } });
  const blocks = merged(({ V }) => { for (let i = 0; i < 2; i++) for (let j = 0; j < 2; j++) for (let k = 0; k < 2; k++) V(.47, .3, .43, M.conc, -.25 + i * .5, .27 + k * .32, -.23 + j * .46, undefined, .03); V(1.05, .1, .95, M.dark, 0, .06, 0, undefined, .01); });
  const wood2 = gearMaterial({ name: 'board', layer: L.TIMBER, rep: .9, tint: [1.15, 1.0, .82], grime: .15 }), boards = merged(({ V }) => { for (let k = 0; k < 5; k++) for (let j = 0; j < 3; j++) V(1.15, .1, .28, wood2, (k * 7 % 3) * .03, .16 + k * .115, -.3 + j * .3, undefined, .008); V(.1, .1, .95, M.dark, -.4, .06, 0, undefined, .008); V(.1, .1, .95, M.dark, .4, .06, 0, undefined, .008); });
  const cop = gearMaterial({ name: 'copper', layer: L.IRON, base: [.55, .23, .09], keep: .1, lum: .3, metal: .7, rough: .8, grime: .35 });
  for (let m = 0; m < 5; m++) { const r0 = mk(rawG(raw[m]), SG[raw[m]].mat, 260, true); r0.userData.k = [.34, .34, .36, .27, .34][m]; const [hg, hm] = heap([[1.05, 1.07, 1.1], [1.25, .95, .85], [1.45, 1.15, .8], [.62, .55, .52], [1.5, .75, .4]][m], [L.FRAC, L.BRICK, L.TIMBER, L.RUST, L.IRON][m]), r1 = mk(hg, hm); r1.userData.k = 1; const p = m <= 1 ? blocks : m === 2 ? boards : m === 3 ? bale(M.rust) : bale(cop), [g, mt] = all(p), r2 = mk(g, mt); r2.userData.k = 1; KIND[m] = [r0, r1, r2]; }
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
function rebuildScene() {
  rev = cur.rev; for (const [e, m] of models) if (!cur.ents.includes(e)) { G.remove(m.g); models.delete(e); } for (const e of cur.ents) if (e.t !== 'belt' && !models.has(e)) { const m = build(e.t); m.g.position.set(ctr(e.x, 2), 0, ctr(e.z, 2)); m.g.rotation.y = -(e.t === 'intake' || e.t === 'ship' ? facing(e) : e.r) * Math.PI / 2; G.add(m.g); models.set(e, m); }
  for (const [e, m] of models) { const y = -facing(e) * Math.PI / 2; m.g.rotation.y = y; m.g.updateMatrixWorld(true); }
  // コンベア: 枠と脚は1つにまとめ、動く面だけ別の素材にする
  if (statics) { G.remove(statics); statics.traverse(q => q.geometry && q.geometry.dispose()); } if (beltTop) { G.remove(beltTop); beltTop.geometry.dispose(); } statics = new THREE.Group(); const box = (w, h, d, m, x, y, z, ry) => { const q = new THREE.Mesh(chamfer(w, h, d, .02), m); q.position.set(x, y, z); q.rotation.y = ry; q.castShadow = q.receiveShadow = true; statics.add(q); }, P = [], Nn = [], U = [], I = [];
  for (const e of cur.ents) {
    if (e.t !== 'belt') continue; const f = feed(e), x = ctr(e.x), z = ctr(e.z), c = curve(e, f), n = f === e.r ? 1 : 6, w = .72, k0 = P.length / 3; for (let i = 0; i <= n; i++) { const p = c(i / n), s = [-p[3], p[2]]; for (const q of [-1, 1]) { P.push(p[0] + s[0] * w * q, 1.0, p[1] + s[1] * w * q); Nn.push(0, 1, 0); U.push(i / n); } } for (let i = 0; i < n; i++) { const a = k0 + i * 2; I.push(a, a + 1, a + 2, a + 1, a + 3, a + 2); }
    if (f === e.r) { const ry = -e.r * Math.PI / 2, sx = -DZ[e.r], sz = DX[e.r]; for (const s of [-1, 1]) box(TS + .02, .3, .1, M.green, x + sx * s * .8, .97, z + sz * s * .8, ry); box(TS, .06, 1.4, M.dark, x, .86, z, ry); for (const s of [-1, 1]) box(.14, .86, .14, M.dark, x + sx * s * .72, .43, z + sz * s * .72, ry); if ((e.x + e.z) % 2) box(.1, .1, 1.5, M.steel, x, .55, z, ry); }
    else { const cxz = [x + (DX[e.r] - DX[f]) * TS / 2, z + (DZ[e.r] - DZ[f]) * TS / 2], a0 = Math.atan2(z - DZ[f] * TS / 2 - cxz[1], x - DX[f] * TS / 2 - cxz[0]), da = wrap(Math.atan2(z + DZ[e.r] * TS / 2 - cxz[1], x + DX[e.r] * TS / 2 - cxz[0]) - a0); for (const R of [TS / 2 + .8, TS / 2 - .8]) for (let i = 0; i < 4; i++) { const a = a0 + da * (i + .5) / 4; box(.1, .3, R * Math.abs(da) / 4 + .06, M.green, cxz[0] + Math.cos(a) * R, .97, cxz[1] + Math.sin(a) * R, -a); } box(1.2, .06, 1.2, M.dark, x, .86, z, 0); box(.2, .86, .2, M.dark, x, .43, z, 0); }
  }
  mergeStatic(statics); G.add(statics); const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(Nn, 3)); g.setAttribute('aU', new THREE.Float32BufferAttribute(U, 1)); g.setIndex(I); beltTop = new THREE.Mesh(g, beltMat); beltTop.receiveShadow = true; beltTop.frustumCulled = false; beltTop.visible = P.length > 0; G.add(beltTop); fleet();
}
const facing = e => e.t === 'intake' ? (e.road + 2) & 3 : e.t === 'ship' ? e.road : e.r;
// 曲がり角: 後ろから来ていなければ、横から来ている向きにつなぐ
function feed(e) { const back = cur.at(e.x - DX[e.r], e.z - DZ[e.r]), src = (q, r) => q && (q.t === 'belt' ? q.r === r : q.t !== 'ship' && (facing(q) === r || (['magnet', 'sorter'].includes(q.t) && (((q.r + 1) & 3) === r || ((q.r + 3) & 3) === r)))); if (src(back, e.r)) return e.r; for (const r of [(e.r + 1) & 3, (e.r + 3) & 3]) if (src(cur.at(e.x - DX[r], e.z - DZ[r]), r)) return r; return e.r; }
function curve(e, f) { const x = ctr(e.x), z = ctr(e.z), h = TS / 2; if (f === e.r) return t => [x + DX[f] * (t - .5) * TS, z + DZ[f] * (t - .5) * TS, DX[f], DZ[f]]; const cx = x + (DX[e.r] - DX[f]) * h, cz = z + (DZ[e.r] - DZ[f]) * h, a0 = Math.atan2(z - DZ[f] * h - cz, x - DX[f] * h - cx), da = wrap(Math.atan2(z + DZ[e.r] * h - cz, x + DX[e.r] * h - cx) - a0), s = Math.sign(da); return t => { const a = a0 + da * t; return [cx + Math.cos(a) * h, cz + Math.sin(a) * h, -Math.sin(a) * s, Math.cos(a) * s]; }; }

// ---------- トラック: 受入と出荷に1台ずつ ----------
function fleet() { const E = cur.ents.filter(e => FAC[e.t].edge); while (trucks.length < E.length) trucks.push(new Truck(M, scene, trucks.length & 1 ? M.green : null)); trucks.forEach((t, i) => { t.root.visible = i < E.length; const e = E[i]; if (e && t.e !== e) { t.e = e; t.s = 0; t.t = Math.random() * .5; t.setFill(e.t === 'intake' ? 1 : 0); } if (!e) t.e = null; }); }
function drive(t, dt) {
  const e = t.e; if (!e) return; const r = e.road, R = 18.6, along = r & 1 ? ctr(e.x, 2) : ctr(e.z, 2), inn = e.t === 'intake', K = .92, sgn = r === 0 || r === 3 ? 1 : -1; let s = 0, mv = 0; const has = SV.pool.reduce((a, b) => a + b, 0) > 5;
  if (t.s === 0) { t.t += dt / 4; const k = 1 - (1 - Math.min(1, t.t)) ** 2; s = 52 * (1 - k); mv = 26 * (1 - Math.min(1, t.t)) * dt; if (t.t >= 1) { t.s = 1; t.t = 0; } }
  else if (t.s === 1) { t.t += dt; if (inn) { t.tip = Math.min(.85, t.t * .5); t.setFill(Math.max(0, 1 - t.t * .32)); if (t.t > .4 && t.t < 3 && Math.random() < .5) dust.add(...pos(r, R - 3.2, along, 1.6), rand(1, 2), .35, 1.4, 0, .6, 0); if (t.t > 3.6 && has) { t.s = 2; t.t = 0; } } else { const f = Math.min(1, (e.n - (t.n0 || 0)) / 26); t.setFill(f); if (f >= 1) { t.s = 2; t.t = 0; t.n0 = e.n; } } }
  else { t.t += dt / 4.6; t.tip = Math.max(0, t.tip - dt * .6); const k = t.t * t.t; s = -60 * k; mv = 26 * t.t * dt; if (t.t >= 1) { t.s = 0; t.t = 0; t.tip = 0; t.setFill(inn && has ? 1 : 0); t.n0 = e.n; } }
  const p = pos(r, R, along + s * sgn, 0), yaw = Math.atan2(sgn * (r & 1 ? 0 : 1), 0) || 0; void yaw; const dirx = r & 1 ? -sgn : 0, dirz = r & 1 ? 0 : -sgn; t.place(p[0], 0, p[2], Math.atan2(-dirz, dirx), K, mv);
}
const pos = (r, d, a, y) => r === 0 ? [d, y, a] : r === 2 ? [-d, y, a] : r === 1 ? [a, y, d] : [a, y, -d];

// ---------- 出入り ----------
export function enter(id) {
  const l = lotOf(id); if (l.st !== 'fac') { l.st = 'fac'; touch(); } SV.lot = id; cur = plant(id); sky.y = -1; sky.step(C, D, true); stage.setLook(LOTS[id].d, 1.15); stage.city(id); stage.cutGround(false); stage.fillMask(true); stage.growWeeds(null, id + 3, true); stage.fence.visible = false; if (!KIND.length) itemKinds();
  if (!G) { G = new THREE.Group(); scene.add(G); const p = new THREE.Mesh(new THREE.PlaneGeometry(N * TS + .8, N * TS + .8).rotateX(-Math.PI / 2), pave); p.position.y = .02; p.receiveShadow = true; G.add(p); const rd = gearMaterial({ name: 'yard', layer: L.ASPHALT, rep: .3, tint: [.66, .66, .65], grime: .22, bump: .8 }); for (const [w, d, x, z] of [[46, 5.4, 0, 18.6], [46, 5.4, 0, -18.6], [5.4, 32, 18.6, 0], [5.4, 32, -18.6, 0]]) { const q = new THREE.Mesh(new THREE.PlaneGeometry(w, d).rotateX(-Math.PI / 2), rd); q.position.set(x, .012, z); q.receiveShadow = true; G.add(q); } const gl = new THREE.LineSegments(new THREE.BufferGeometry(), new THREE.LineBasicMaterial({ color: 0x2c2a26, transparent: true, opacity: .32 })), P = []; for (let i = 0; i <= N; i++) { const a = O + i * TS; P.push(a, .04, O, a, .04, -O, O, .04, a, -O, .04, a); } gl.geometry.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); G.add(gl); G.grid = gl; for (const [x, z] of [[-16.4, -16.4], [16.4, -16.4], [-16.4, 16.4], [16.4, 16.4]]) { const K = kit(M, G); K.CY(.1, .14, 7, M.dark, x, 3.5, z, G, 'y', 10); K.V(1.3, .3, .5, M.dark, x * .97, 7, z * .97, G); K.V(1.2, .05, .4, M.lamp, x * .97, 6.83, z * .97, G); } }
  G.visible = true; for (const m of models.values()) G.remove(m.g); models.clear(); rev = -1; for (const t of trucks) t.e = null; rebuildScene(); view.yaw = 0; focus.x = 0; focus.z = 3; camF.set(1e9, 0, 0); stage.truck.root.visible = false; setMode(null); palette(); hud(); machineShadow(999, 999, 1, 0); machineShadow(999, 999, 1, 0, 1); if (!cur.ents.length) say('<b>おまかせ増設</b>で、最初のラインがそろいます', 7);
}
export function leave() { if (!cur) return; cur.store(); cur = null; setMode(null); G.visible = false; for (const k of KIND) for (const m of k) m.visible = false; for (const t of trucks) t.root.visible = false; stage.fence.visible = true; stage.truck.root.visible = true; }

// ---------- 毎コマ ----------
export function update(dt, time) {
  if (!cur) return; if (dt) cur.step(Math.min(dt, .1)); background(dt); if (rev !== cur.rev) rebuildScene(); uT.value += dt * 1.55; let act = 0;
  for (const [e, m] of models) { const a = m.an, k = e.act; act += k; e.spin += dt * (1 + k * 6); if (a.fly) for (const f of a.fly) f.rotation.z = -e.spin; if (a.drum) for (const f of a.drum) f.rotation.x = e.spin; if (a.saw) for (const f of a.saw) f.rotation.z = -e.spin * 3; if (a.deck) { a.deck.position.y = 2.05 + Math.sin(time * 60) * .025 * k; a.deck.position.x = Math.cos(time * 60) * .025 * k; } if (a.ram) { const q = e.T > 0 ? Math.sin(Math.min(1, 1 - e.T / FAC.press.T) * Math.PI) : 0; a.ram.position.x = -.6 + q * 1.5; if (q > .97 && !e.hit) { e.hit = 1; snd.stamp(); } if (q < .5) e.hit = 0; } if (a.mold) { const q = e.T > 0 ? Math.min(1, Math.sin(Math.min(1, 1 - e.T / FAC.block.T) * Math.PI) * 1.4) : 0; a.mold.position.y = 2.5 - q * .85 + (q > .95 ? Math.sin(time * 70) * .015 : 0); if (q > .97 && !e.hit) { e.hit = 1; snd.stamp(); } if (q < .5) e.hit = 0; } if (a.pile) { const f = clamp(SV.pool.reduce((s, v) => s + v, 0) / (TIER[cur.S.tier].kg * 60), 0, 1); a.pile.scale.y += (f - a.pile.scale.y) * .05; a.pile.visible = f > .01; } if (a.lamp) a.lamp.visible = k < .05 || time * 4 % 1 < .55; if (a.mouth && k > .5 && Math.random() < .06) { const p = m.g.localToWorld(new THREE.Vector3(...a.mouth)); dust.add(p.x, p.y, p.z, rand(1, 1.8), .15, 1.8, rand(-.3, .3), .5, rand(-.3, .3)); } }
  for (const t of trucks) drive(t, dt); drawItems(time); look(dt || .016, focus.x, .6, focus.z, 35, .16, 0); view.base = .82; view.trauma = 0;
  snd.frame({ scrape: 0, rumble: 0, crush: clamp(act / 6, 0, .6), track: 0, load: .2, arm: 0, engine: .5, pitch: .8, hum: clamp(act / 5, 0, 1), belt: clamp(cur.ents.length / 20, 0, 1) }); if (ghost) ghost.position.y = .02 + Math.sin(time * 5) * .03;
}
function drawItems() {
  const n = KIND.map(k => k.map(() => 0)), put = (i, x, y, z, ry, s = 1) => { const m = KIND[i.m][i.k], c = n[i.m][i.k]; if (c >= 260) return; n[i.m][i.k]++; o.position.set(x, y, z); o.rotation.set(0, ry + (i.k ? 0 : i.s * 6), 0); o.scale.setScalar(m.userData.k * s); o.updateMatrix(); m.setMatrixAt(c, o.matrix); };
  for (const e of cur.ents) { if (e.t === 'belt') { const c = e.c && e.cr === rev ? e.c : (e.cr = rev, e.c = curve(e, feed(e))); for (const i of e.items) { const p = c(Math.min(1, i.p)); put(i, p[0], i.k ? 1.0 : 1.22, p[1], -Math.atan2(p[3], p[2])); } } else if (e.t === 'ship' && e.last) { const m = models.get(e); if (!m) continue; const q = Math.min(12, e.n - (trucks.find(t => t.e === e)?.n0 || 0)); for (let k = 0; k < q; k++) { const v = V3.set(-1.5 + (k % 3) * 1.35, .5 + (k / 9 | 0) * .85, -1.4 + ((k / 3 | 0) % 3) * 1.35).applyMatrix4(m.g.matrixWorld); put({ ...e.last, s: k * .37 }, v.x, v.y + (e.last.k ? 0 : .25), v.z, m.g.rotation.y); } } }
  KIND.forEach((k, a) => k.forEach((m, b) => { m.count = n[a][b]; m.visible = m.count > 0; if (m.count) { m.instanceMatrix.clearUpdateRanges(); m.instanceMatrix.addUpdateRange(0, m.count * 16); m.instanceMatrix.needsUpdate = true; } }));
}
const V3 = new THREE.Vector3();

// ---------- 建てる ----------
const ray = new THREE.Raycaster(), v2 = new THREE.Vector2(), ptr = new Map(); let one = null;
const ground = (px, py) => { v2.set(px / view.w * 2 - 1, 1 - py / view.h * 2); ray.setFromCamera(v2, camera); const a = ray.ray.origin, d = ray.ray.direction, t = -a.y / d.y; return [a.x + d.x * t, a.z + d.z * t]; }, tile = (px, py, s = 1) => { const [x, z] = ground(px, py); return [Math.floor((x - O) / TS - (s - 1) / 2), Math.floor((z - O) / TS - (s - 1) / 2)]; };
const gMat = new THREE.MeshBasicMaterial({ color: 0xffc93c, transparent: true, opacity: .45, depthWrite: false }), arrow = new THREE.Shape([[-.9, -.28], [.2, -.28], [.2, -.7], [1.0, 0], [.2, .7], [.2, .28], [-.9, .28]].map(q => new THREE.Vector2(...q)));
function setMode(t) { mode = t; sel = null; if (ghost) { scene.remove(ghost); ghost = null; } if (t && t !== 'belt') { const s = FAC[t].s * TS; ghost = new THREE.Group(); const p = new THREE.Mesh(new THREE.BoxGeometry(s - .1, 1.6, s - .1), gMat.clone()); p.position.y = .82; const a = new THREE.Mesh(new THREE.ShapeGeometry(arrow).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: 0x1d1a14, side: THREE.DoubleSide, depthTest: false })); a.position.y = 1.7; a.scale.setScalar(1.5); a.renderOrder = 9; ghost.add(p, a); ghost.u = { p, a, x: 5, z: 5, r: 0 }; scene.add(ghost); moveGhost(5, 5); } bar(); palette(); }
function moveGhost(x, z) { const u = ghost.u, F = FAC[mode]; x = clamp(x, 0, N - F.s); z = clamp(z, 0, N - F.s); if (F.edge) { const d = [x, N - F.s - x, z, N - F.s - z], k = d.indexOf(Math.min(...d)); if (k === 0) x = 0; else if (k === 1) x = N - F.s; else if (k === 2) z = 0; else z = N - F.s; const s = cur.side(x, z); u.r = mode === 'intake' ? (s + 2) & 3 : s; } u.x = x; u.z = z; ghost.position.set(ctr(x, F.s), 0, ctr(z, F.s)); ghost.rotation.y = -u.r * Math.PI / 2; u.p.material.color.setHex(cur.can(mode, x, z, u.r) ? 0xffc93c : 0xe0523a); bar(); }
export const touchIn = {
  down(e) { ptr.set(e.pointerId, { x: e.clientX, y: e.clientY }); one = ptr.size === 1 ? { id: e.pointerId, far: 0, last: mode === 'belt' ? tile(e.clientX, e.clientY) : null } : null; if (one && mode === 'belt') lay(one.last, null); },
  move(e) {
    const p = ptr.get(e.pointerId); if (!p) return; const dx = e.clientX - p.x, dy = e.clientY - p.y; if (ptr.size >= 2) { const q = [...ptr.entries()].find(a => a[0] !== e.pointerId)[1], a0 = Math.atan2(p.y - q.y, p.x - q.x), l0 = Math.hypot(p.x - q.x, p.y - q.y); p.x = e.clientX; p.y = e.clientY; view.yaw += wrap(Math.atan2(p.y - q.y, p.x - q.x) - a0); view.zoom = clamp(view.zoom * l0 / Math.max(20, Math.hypot(p.x - q.x, p.y - q.y)), .35, 1.6); saveZoom(); return; }
    const A = ground(p.x, p.y), Bq = ground(e.clientX, e.clientY); p.x = e.clientX; p.y = e.clientY; if (!one) return; one.far += Math.hypot(dx, dy);
    if (mode === 'belt') { const t = tile(p.x, p.y); if (t[0] !== one.last[0] || t[1] !== one.last[1]) { while (t[0] !== one.last[0] || t[1] !== one.last[1]) { const l = one.last, ax = t[0] - l[0], az = t[1] - l[1], n = Math.abs(ax) >= Math.abs(az) ? [l[0] + Math.sign(ax), l[1]] : [l[0], l[1] + Math.sign(az)]; lay(l, n); one.last = n; } } return; }
    if (ghost && one.far > 8) { const t = tile(p.x, p.y, 2); moveGhost(...t); return; } if (one.far > 6) { focus.x = clamp(focus.x + A[0] - Bq[0], -17, 17); focus.z = clamp(focus.z + A[1] - Bq[1], -17, 20); }
  },
  up(e) { ptr.delete(e.pointerId); if (!one || one.id !== e.pointerId) return; if (one.far < 9 && mode !== 'belt') { const t = tile(e.clientX, e.clientY, ghost ? 2 : 1); if (ghost) moveGhost(...t); else { sel = cur.at(...t); snd.tick(); bar(); } } one = null; }, clear() { ptr.clear(); one = null; }, get n() { return ptr.size; },
};
function lay(a, b) {   // コンベアを1マスずつ。次のマスへ向ける
  const r = b ? (b[0] > a[0] ? 0 : b[0] < a[0] ? 2 : b[1] > a[1] ? 1 : 3) : (one && one.dir) ?? 0; const one2 = (x, z, dir) => { const q = cur.at(x, z); if (q) { if (q.t === 'belt' && b && q.r !== dir) { q.r = dir; cur.rev++; cur.store(); } return; } if (x < 0 || z < 0 || x >= N || z >= N) return; if (!pay(FAC.belt.price)) { say('お金が足りません', 2); return; } cur.put('belt', x, z, dir); snd.clank(); }; if (one) one.dir = r; one2(a[0], a[1], r); if (b) one2(b[0], b[1], r); hud();
}
const nextPlan = () => PLAN[cur.S.plan || 0], planCost = p => p.add.reduce((s, a) => s + FAC[a[0]].price, 0);
function planOk(p) { const cut = new Set((p.cut || []).map(q => q.join())); for (const [t, x, z] of p.add) for (let a = 0; a < FAC[t].s; a++) for (let b = 0; b < FAC[t].s; b++) { const q = cur.at(x + a, z + b); if (q && !(q.t === 'belt' && cut.has((x + a) + ',' + (z + b)))) return false; } return true; }
function doPlan() { const p = nextPlan(); if (!p) return; if (!planOk(p)) { say('置く場所に別の設備があります。どけるか、自分で並べてください', 4); return; } if (!pay(planCost(p))) { snd.impact(.3); say(`あと <b>${yenS(planCost(p) - SV.yen)}</b> 足りません`, 2.5); return; } for (const [x, z] of p.cut || []) { const q = cur.at(x, z); if (q) cur.del(q); } for (const a of p.add) cur.put(...a, true); cur.S.plan = (cur.S.plan || 0) + 1; cur.store(); snd.buy(); for (const a of p.add) if (a[0] !== 'belt') for (let k = 0; k < 6; k++) dust.add(ctr(a[1], 2) + rand(-2, 2), .4, ctr(a[2], 2) + rand(-2, 2), rand(1.5, 2.6), .45, 1.6, rand(-1, 1), .4, rand(-1, 1)); flush(true); palette(); bar(); hud(); emit('built'); }
function doTier() { const t = TIER[cur.S.tier + 1]; if (!t) return; if (!pay(t.price)) { snd.impact(.3); say(`あと <b>${yenS(t.price - SV.yen)}</b> 足りません`, 2.5); return; } cur.S.tier++; touch(); flush(true); snd.buy(); palette(); hud(); say(`1回に流す量が <b>${t.kg >= 1000 ? t.kg / 1000 + 't' : t.kg + 'kg'}</b> になりました`, 4); }
// 下の並び
function palette() { if (!cur) return; const p = nextPlan(), t = TIER[cur.S.tier + 1], b = (k, im, n, c, s) => `<button data-k="${k}" class="${s ? 'sel' : ''}"><img src="assets/${im}.webp" alt="">${n}<span class="num">${yenS(c)}</span></button>`; const y = $('pal').scrollLeft; $('pal').innerHTML = (p ? b('+plan', 'f_plan', 'おまかせ増設<br>' + p.name, planCost(p)) : '') + (t ? b('+tier', 'f_tier', '設備の大型化<br>流す量' + Math.round(t.kg / TIER[cur.S.tier].kg * 10) / 10 + '倍', t.price) : '') + Object.entries(FAC).map(([k, f]) => b(k, 'f_' + k, f.name, f.price, mode === k)).join(''); $('pal').scrollLeft = y; }
$('pal').addEventListener('click', e => { const b = e.target.closest('button'); if (!b) return; snd.start(); snd.tick(); const k = b.dataset.k; if (k === '+plan') return doPlan(); if (k === '+tier') return doTier(); setMode(mode === k ? null : k); if (mode) say(`<b>${FAC[k].name}</b>　${FAC[k].text}`, 5); });
function bar() {
  const f = $('fbar'); if (!cur) return; if (mode === 'belt') { f.innerHTML = '<button class="btn go" data-a="done">できあがり</button>'; return; } if (mode) { const u = ghost.u, ok = cur.can(mode, u.x, u.z, u.r); f.innerHTML = `${FAC[mode].edge ? '' : '<button class="btn" data-a="turn">回す</button>'}<button class="btn ${ok && SV.yen >= FAC[mode].price ? 'go' : 'no'}" data-a="put">ここに置く<span class="num">${yenS(FAC[mode].price)}</span></button><button class="btn" data-a="done">やめる</button>`; return; }
  if (sel) { f.innerHTML = `<span class="btn" style="background:rgba(24,23,20,.9)">${FAC[sel.t].name}</span>${FAC[sel.t].edge ? '' : '<button class="btn" data-a="rot" style="background:rgba(70,66,56,.95)">回す</button>'}<button class="btn" data-a="del" style="background:rgba(70,66,56,.95)">撤去<span class="num">+${yenS(FAC[sel.t].price * .7)}</span></button>`; return; } f.innerHTML = '';
}
$('fbar').addEventListener('click', e => { const b = e.target.closest('button'); if (!b) return; snd.start(); const a = b.dataset.a; if (a === 'done') { snd.tick(); setMode(null); } if (a === 'turn') { snd.tick(); ghost.u.r = (ghost.u.r + 1) & 3; moveGhost(ghost.u.x, ghost.u.z); } if (a === 'put') { const u = ghost.u; if (!cur.can(mode, u.x, u.z, u.r)) { snd.impact(.3); say(FAC[mode].edge ? '道路に面した空きに置けます' : 'ここには置けません', 2.5); return; } if (!pay(FAC[mode].price)) { snd.impact(.3); say(`あと <b>${yenS(FAC[mode].price - SV.yen)}</b> 足りません`, 2.5); return; } cur.put(mode, u.x, u.z, u.r); snd.metal(.7); snd.stamp(); for (let k = 0; k < 10; k++) dust.add(ctr(u.x, 2) + rand(-2, 2), .4, ctr(u.z, 2) + rand(-2, 2), rand(1.5, 2.6), .45, 1.6, rand(-1, 1), .4, rand(-1, 1)); setMode(null); flush(); } if (a === 'rot' && sel) { snd.clank(); sel.r = (sel.r + 1) & 3; cur.rev++; cur.store(); } if (a === 'del' && sel) { earn(Math.round(FAC[sel.t].price * .7), 0, 0, 'sell'); cur.del(sel); sel = null; snd.metal(.5); bar(); } hud(); });
export function hud() { if (!cur) return; const S = cur.S, p = SV.pool.reduce((a, b) => a + b, 0), run = S.rate * 60; $('fst').innerHTML = `<div><i>この工場の売上</i><br><span class="num">${yenS(run)}</span><i>/分</i></div><div><i>処理</i> ${ton(S.kr * 60)} t/分</div><div><i>待っている瓦礫</i> ${ton(p)} t</div>`; $('bar').style.width = '100%'; $('pct').textContent = ''; if (p < 5 && cur.ents.some(e => e.t === 'intake') && !hud.t) { hud.t = 200; say('瓦礫を使い切りました。解体現場で集めると、また動き出します', 5); } if (hud.t) hud.t--; for (const b of $('pal').children) { const k = b.dataset.k, c = k === '+plan' ? planCost(nextPlan()) : k === '+tier' ? TIER[S.tier + 1].price : FAC[k].price; b.style.opacity = SV.yen >= c ? 1 : .55; } }
export { build, itemKinds, KIND, cur, plants, setCyl, yen, BASE, items, Z0 };
