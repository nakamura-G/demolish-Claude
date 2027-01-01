// 解体の現場。壊す・掻き集める・回収口へ入れる
import * as THREE from 'three';
import { Debris, S, NY, OX, OZ, LIMIT, copyPose } from './physics.js';
import { Cells, T } from './building.js';
import { Plan } from './ruins.js';
import { CellMesh } from './mesh.js';
import { Tank } from './tank.js';
import { stairGeometry, slope, sound } from './stairs.js';
import { SITES, buildSite } from './sites.js';
import * as World from './world.js';
import { Excavator } from './excavator.js';
import { Loader } from './loader.js';
import { Dozer } from './dozer.js';
import { Crane } from './crane.js';
import { Worker } from './worker.js';
import { Carrier } from './carrier.js';
import { Skid } from './skid.js';
import { findNotices, noticeMesh, syncNotices } from './notices.js';
import { findSpot, stands, chestModel, blueprint } from './chest.js';
import { chamfer } from './kit.js';
import { buildingMaterial, ghostMaterial, seeThrough, debrisShapes, SHAPES as H, SKIN, machineShadow, label, U } from './looks.js';
import { TOOL, MAT_OF, yenS, bulk } from './data.js';
import { SV, has, earn, touch, lotOf, gear, rawYen, emit } from './state.js';
import { putLot, getLot, delLot, packLot, readLot } from './save.js';
import { $, clamp, rand, wrap, scene, camera, AS, M, sky, stage, dust, chips, snd, view, camF, look, saveZoom, buzz, sunAt } from './core.js';

export const pit = stage.pit; const { wx, wz, lx, lz, ly } = World;
const plan = new Plan(), solidMat = buildingMaterial(), seeMat = buildingMaterial(true, THREE.DoubleSide);
// 敷地の入れ物は2つ。A=いま動かしている敷地, B=直前に居た敷地か、次に入る敷地の下ごしらえ
const mkBuf = () => { const root = new THREE.Group(), C = new Cells(100000); root.matrixAutoUpdate = false; scene.add(root); return { C, D: new Debris(3400), cm: new CellMesh(C, solidMat, root), root, ns: new Int32Array(16), id: -1, ready: false, s: null, mark: '' }; };
let A = mkBuf(), B = mkBuf(); export let C = A.C, D = A.D; let cm = A.cm, NS = A.ns, root = A.root; const MAXD = D.max;
export const G = { on: false, id: 0, t: 0, u: 1, slow: 0, brokeN: 0, kg0: 1, kg: 0, yen: 0, n: 0, prog: 0, done: false, finish: false, off: false, load: { n: 0, mass: 0, value: 0 }, popYen: 0, popT: 0, popN: 0, auto: false, dens: 1, debt: [0, 0, 0, 0, 0], wave: 0, started: false, time: 0 };

// ---------- 瓦礫の描画 ----------
const CAP = [900, 900, 700, 900, 340, 220, 900, 700, 500, 1500, 1500, 1100, 700, 900, 700, 120], obj = new THREE.Object3D(), ZERO = new THREE.Matrix4().makeScale(0, 0, 0), v2 = new THREE.Vector2(), v3 = new THREE.Vector3(), vv = new THREE.Vector3();
// 1種類につき A=近くの大きな破片（細かい形）と B=小さく映る破片（簡単な形）。画面に入る物だけを毎回詰めて描く
export const SG = debrisShapes();
const shapes = SG.map((s, i) => {
  const mk = (a, n) => { const g = new THREE.BufferGeometry(); for (const k in s.geo.attributes) g.setAttribute(k, s.geo.attributes[k]); g.setAttribute('aSeed', new THREE.InstancedBufferAttribute(new Float32Array(CAP[i]), 1).setUsage(THREE.DynamicDrawUsage)); g.setDrawRange(a, n); const m = new THREE.InstancedMesh(g, s.mat, CAP[i]); m.instanceMatrix.setUsage(THREE.DynamicDrawUsage); m.castShadow = m.receiveShadow = true; m.frustumCulled = false; m.count = 0; scene.add(m); return m; };
  const A = mk(0, s.hi), B = mk(s.hi, s.lo), q = { A, B, n: 0, cap: CAP[i], far: i === 4 ? 3.8 : 2.1, a: new Int16Array(CAP[i]), b: new Int16Array(CAP[i]), c: new Int16Array(CAP[i]), na: 0, nb: 0, nc: 0 };
  A.onBeforeShadow = () => A.geometry.setDrawRange(s.hi, s.lo); A.onAfterShadow = () => A.geometry.setDrawRange(0, s.hi); B.onBeforeShadow = () => { B.count = q.nb + q.nc; }; B.onAfterShadow = () => { B.count = q.nb; };   // 画面のすぐ外の物は影だけ落とす
  return q;
});
export { shapes };
let rubbleDirty = true; const camKey = new Float32Array(18), PM = new Float32Array(MAXD * 16);
function drawRubble() {
  let any = rubbleDirty; const hs = ex && ex.f < 1 ? Math.sqrt(Math.min(1, ex.K * 1.14)) : 1;
  for (let i = 0; i < D.hi; i++) {
    if (!D.dirty[i] || !D.alive[i]) continue; D.dirty[i] = 0; any = true;
    const a = PM, o = i * 16, r = D.r[i] * (D.held[i] === ex?.id ? hs : 1), x = D.qx[i], y = D.qy[i], z = D.qz[i], w = D.qw[i], x2 = x + x, y2 = y + y, z2 = z + z, xx = x * x2, xy = x * y2, xz = x * z2, yy = y * y2, yz = y * z2, zz = z * z2, wx = w * x2, wy = w * y2, wz = w * z2;
    a[o] = (1 - yy - zz) * r; a[o + 1] = (xy + wz) * r; a[o + 2] = (xz - wy) * r; a[o + 4] = (xy - wz) * r; a[o + 5] = (1 - xx - zz) * r; a[o + 6] = (yz + wx) * r; a[o + 8] = (xz + wy) * r; a[o + 9] = (yz - wx) * r; a[o + 10] = (1 - xx - yy) * r; a[o + 12] = D.x[i]; a[o + 13] = D.y[i]; a[o + 14] = D.z[i]; a[o + 15] = 1;
  }
  const v = camera.matrixWorldInverse.elements; let moved = false; for (let k = 0; k < 16; k++) if (Math.abs(v[k] - camKey[k]) > (k > 11 ? .35 : 1e-3)) moved = true; if (camKey[16] !== camera.aspect) { any = true; camKey[16] = camera.aspect; }
  if (!any && !moved) return; rubbleDirty = false; for (let k = 0; k < 16; k++) camKey[k] = v[k];   // 少し広めに詰めておき、視点が35cm動くまでは詰め直さない
  const ty0 = Math.tan(camera.fov * Math.PI / 360), tx = ty0 * camera.aspect * (1 + 2 * Math.abs(view.sh[0])), ty = ty0 * (1 + 2 * Math.abs(view.sh[1])), sx = Math.hypot(1, tx), sy = Math.hypot(1, ty), K = view.h / (2 * ty0); for (const q of shapes) q.na = q.nb = q.nc = 0;
  for (let i = 0; i < D.hi; i++) {
    if (!D.alive[i] || D.hid[i]) continue; const x = D.x[i], y = D.y[i], z = D.z[i], q = shapes[D.shape[i]], m = D.r[i] * q.far, zv = -(v[2] * x + v[6] * y + v[10] * z + v[14]), ox = Math.abs(v[0] * x + v[4] * y + v[8] * z + v[12]) - zv * tx - m * sx, oy = Math.abs(v[1] * x + v[5] * y + v[9] * z + v[13]) - zv * ty - m * sy, o = ox > oy ? ox : oy;
    if (o < .6) { if (D.r[i] * K / zv > 9.5) q.a[q.na++] = i; else q.b[q.nb++] = i; } else if (o < 1.2 + y * 1.4) q.c[q.nc++] = i;
  }
  const put = (Me, at, L, n) => { const a = Me.instanceMatrix.array, s = Me.geometry.attributes.aSeed.array; for (let k = 0; k < n; k++) { const i = L[k], o = i * 16, p = (at + k) * 16; for (let j = 0; j < 16; j++) a[p + j] = PM[o + j]; s[at + k] = D.seed[i]; } };
  const flush = (Me, n) => { if (!n) return; const a = Me.instanceMatrix, s = Me.geometry.attributes.aSeed; a.clearUpdateRanges(); a.addUpdateRange(0, n * 16); a.needsUpdate = true; s.clearUpdateRanges(); s.addUpdateRange(0, n); s.needsUpdate = true; };
  for (const q of shapes) { put(q.A, 0, q.a, q.na); put(q.B, 0, q.b, q.nb); put(q.B, q.nb, q.c, q.nc); q.A.count = q.na; q.B.count = q.nb; q.A.visible = q.na > 0; q.B.visible = q.nb + q.nc > 0; flush(q.A, q.na); flush(q.B, q.nb + q.nc); }
}

// ---------- 瓦礫の中身。壊した物と同じ素材の破片になる ----------
const VOL = r => 4.19 * r * r * r;
function pieces(t, sk) {   // [形, 半径, 重さ(縮尺1の時)]
  const o = [], R = Math.random, con = r => { const k = R(); o.push([r > .2 ? (k < .24 ? H.SLAB : k < .46 ? H.SPLIT : k < .74 ? H.BLOCK : H.CHUNK) : k < .1 && t === T.WALL ? H.PLATE : k < .55 ? H.CHIP : H.BIT, r, VOL(r) * 2400]); };
  if (t === T.WIN) { if (R() < .2) o.push([H.REBAR, rand(.13, .15), 8]); return o; }
  if (t === T.BRICK && sk !== SKIN.BLOCK) { const r = R() < .5 ? rand(.28, .34) : rand(.22, .28); o.push([H.CLUSTER, r, VOL(r) * 1900]); if (R() < .4) { const q = rand(.16, .18); o.push([H.BRICK, q, VOL(q) * 1900]); } if (R() < .02) o.push([H.BEAM, rand(.15, .18), 70]); return o; }
  if (t === T.WOOD || (t === T.SLAB && sk === SKIN.BOARD)) { const r = rand(.24, .34); o.push([R() < .62 ? H.PLANK : H.TIMBER, r, VOL(r) * 560]); if (R() < .35) { const q = rand(.18, .24); o.push([H.PLANK, q, VOL(q) * 560]); } if (sk === SKIN.MORTAR && R() < .4) { const q = rand(.17, .22); o.push([H.PLATE, q, VOL(q) * 1700]); } if (R() < .014) o.push([H.CABLE, .2, 5]); return o; }
  if (t === T.ROOF && sk === SKIN.KAWARA) { const r = rand(.2, .29); o.push([H.TILE, r, VOL(r) * 1500]); if (R() < .3) { const q = rand(.2, .28); o.push([R() < .5 ? H.PLANK : H.TIMBER, q, VOL(q) * 560]); } return o; }
  if (t === T.SHEET || t === T.ROOF) { const r = rand(.25, .34), box = sk === SKIN.BOX; o.push([H.SHEET, r, box ? 95 : 34]); if (R() < (box ? .3 : .12)) o.push([H.BEAM, rand(.16, .2), box ? 80 : 55]); if (sk === SKIN.TIN && R() < .4) o.push([H.PLANK, rand(.2, .26), 22]); return o; }
  if (t === T.STEEL) { o.push([H.BEAM, rand(.2, .27), 190]); if (R() < .3) o.push([H.REBAR, rand(.14, .17), 45]); return o; }
  if (R() < .5) { con(rand(.29, .35)); if (R() < .22) con(rand(.17, .2)); } else { con(rand(.22, .28)); if (R() < .6) con(rand(.18, .24)); }   // 回収しきれるよう、細かすぎる破片は作らない
  if (sk !== SKIN.BLOCK) { const s = R(); if (s < .06) o.push([H.REBAR, rand(.13, .16), 34]); else if (s < .06 + (t === T.COL ? .07 : .012)) o.push([H.BEAM, rand(.15, .18), 90]); if (t === T.WALL && R() < .007) o.push([H.CABLE, .2, 7]); }
  return o;
}
const AVG = new Map(), avg = i => { const t = C.type[i], s = C.skin[i], k = t * 32 + s; if (!AVG.has(k)) { let m = 0; for (let q = 0; q < 700; q++) for (const p of pieces(t, s)) m += p[2]; AVG.set(k, m / 700); } return AVG.get(k); };
let asIs = false;   // 保存から戻す時は、大きさをそのまま使う
function spawn(shape, r, kg, x, y, z, vx, vy, vz) {   // 入りきらない時は、重さだけ次の破片に足して帳尻を合わせる
  let s = shape; const mat = MAT_OF[s]; if (NS[s] >= shapes[s].cap) s = shapes.findIndex((q, k) => NS[k] < q.cap && MAT_OF[k] === mat); let i = -1; if (s >= 0 && D.count < MAXD - 1) i = D.spawn(s, asIs || G.u <= UM ? r : r * .55, x, y, z, vx, vy, vz, kg, 0); if (i < 0) { G.debt[mat] += kg; return -1; } D.hid[i] = 0; D.value[i] = 0; if (env.line) env.line.forget(i);
  if (G.debt[mat] > 0) { const e = Math.min(G.debt[mat], kg * 1.5); D.mass[i] += e; G.debt[mat] -= e; } NS[s]++; rubbleDirty = true; return i;
}
let due = 0;   // 最初の建物は数が少ないので、運に任せず一定の間隔で出す
function shed(i, x, y, z, vx, vy, vz, spread) { const u3 = G.w ** 3; if (G.id === 0) { if ((due += G.dens) < 1) return; due -= 1; } else if (G.dens < 1 && Math.random() > G.dens) return; for (const p of pieces(C.type[i], C.skin[i])) spawn(p[0], p[1], p[2] * u3 / G.dens, x + rand(-spread, spread), y + rand(-spread, spread) * .8, z + rand(-spread, spread), vx(), vy(), vz()); }
const hid = [new Uint8Array(MAXD), new Uint8Array(MAXD)]; A.D.hid = hid[0]; B.D.hid = hid[1];
function drop(i) { D.hid[i] = 0; if (ex && ex.left) ex.left.delete(i); if (env.line) env.line.forget(i); pit.guide && (pit.guide[i] = 0); NS[D.shape[i]]--; rubbleDirty = true; D.remove(i); }

// ---------- 壊れた時の反応 ----------
let fx = { smash: 0, sx: 0, sy: 0, sz: 0, brick: 0, glass: 0, drop: 0, wood: 0, metal: 0 };
const kind = t => t === T.BRICK ? 1 : t === T.WOOD || t === T.ROOF ? 2 : t === T.STEEL || t === T.SHEET ? 3 : 0;
const ON = {
  broke(i, x, y, z, vx, vy, vz, speed, fell) {
    const t = C.type[i], k0 = t === T.SLAB && C.skin[i] === SKIN.BOARD ? 2 : kind(t); G.brokeN++;
    if (t === T.WIN) { fx.glass++; for (let k = 0; k < 7; k++) chips.add(x + rand(-.3, .3), y + rand(-.3, .3), z, vx * .2 + rand(-1, 1), vy * .2 + rand(-.5, .8), vz * .2 + rand(-1, 1), .5, .62, .64); }
    shed(i, x, y, z, () => vx * rand(.1, .28) + rand(-.4, .4), () => vy * rand(.1, .3) + rand(-.2, .3), () => vz * rand(.1, .28) + rand(-.4, .4), .16);
    if (t !== T.WIN) {
      const a = k0 === 3 ? .25 : k0 === 2 ? .4 : 1; if (Math.random() < (fell ? .4 : .6) * a) dust.add(x, y, z, rand(1.3, 2.7), (fell ? .42 : .6) * a, rand(1.2, 2.5), vx * .2 + rand(-.6, .6), rand(.2, .9), vz * .2 + rand(-.6, .6), k0 === 1 ? 1 : 0);
      for (let k = 0; k < (fell ? 1 : 3); k++) { const v = rand(.14, .34), c = [[1, .96, .88], [1, .55, .42], [1, .8, .55], [1.2, .7, .4]][k0]; chips.add(x, y, z, vx * .2 + rand(-1.5, 1.5), rand(0, 2), vz * .2 + rand(-1.5, 1.5), v * c[0], v * c[1], v * c[2]); }
    }
    if (y < 3) stage.stamp(x, z, 1.9, .07); fx.sx += x; fx.sy += y; fx.sz += z; if (fell) fx.drop++; else fx.smash++; if (k0 === 1) fx.brick++; if (k0 === 2) fx.wood++; if (k0 === 3) fx.metal++;
    const d = C.decor.get(i); if (d) { root.remove(d.o); C.decor.delete(i); for (let k = 0; k < d.n; k++) spawn(k % 3 ? H.SHEET : k ? H.REBAR : H.CABLE, rand(.16, .22), (k ? 24 : 6) * G.w ** 3, x + rand(-.4, .4), y + .5, z + rand(-.4, .4), vx * .2, .2, vz * .2); snd.metal(.6); }
  },
  // 沈んだ塊が着地した: 地響きと、足元から吹き出す粉塵
  land(cells, k, x, y, z, v) {
    const n = cells.length, p = clamp(n / 420, .15, 1) * clamp(v / 5, .5, 1.3); for (const i of cells) { const d = C.decor.get(i); if (d) { d.base.elements[13] -= k * S; d.o.matrix.copy(d.base); d.o.matrixWorldNeedsUpdate = true; } } if (n < 12) return; snd.collapse(Math.min(1, p)); snd.smash(Math.min(1, .4 + p), false); view.trauma = Math.min(1, view.trauma + p * .7); buzz(50);
    for (let q = 0; q < 6 + 16 * p; q++) { const i = cells[Math.random() * n | 0], a = rand(0, 6.28); dust.add(C.x[i] + Math.cos(a), Math.max(.4, y + rand(-.3, .5)), C.z[i] + Math.sin(a), rand(2.4, 4.6), .6, rand(1.8, 3.6), Math.cos(a) * rand(2, 5), rand(.2, .9), Math.sin(a) * rand(2, 5)); } rubbleDirty = true;
  },
  release(n, x, y, z, big) {
    if (n < 12) return; const p = clamp(n / 260, .25, 1); snd.collapse(p); view.trauma = Math.min(1, view.trauma + p * .85); buzz(40); if (n > 150) G.slow = .35; emit('collapse', n);
    for (let k = 0; k < 8 * p; k++) { const a = rand(0, 6.28); dust.add(x + Math.cos(a) * 2, .8, z + Math.sin(a) * 2, rand(3, 5), .5, rand(2.4, 4.4), Math.cos(a) * 4.5, rand(.2, .7), Math.sin(a) * 4.5); }
    for (let k = 0; k < 22 * p + 4; k++) dust.add(x + rand(-4, 4) * p, Math.max(.4, y - 2 + rand(-1, 2)), z + rand(-3, 3) * p, rand(2.4, 4.4), .62, rand(2, 3.8), rand(-1, 1), rand(.1, .8), rand(-1, 1));
  },
};

A.C.on = B.C.on = ON;

// ---------- 重機と道具 ----------
const CLS = { exc: Excavator, ldr: Loader, doz: Dozer, crn: Crane, car: Carrier, tank: Tank }, made = {}; let man = null; const paints = {};
import { gearMaterial, L } from './looks.js';
const paintOf = id => paints[id] || (paints[id] = { mini: [.62, .27, .02], loader: null, mid: null, dozer: null, ball: [.42, .07, .045], long: [.07, .17, .28], bigldr: null, rear: null, crawl: null, skid: [1, 1, 1], vac: [1, 1, 1], grap: null, bigcr: null, titan: [.5, .52, .5], giga: [.5, .2, .03], gigaldr: null }[id] && gearMaterial({ name: 'pt' + id, layer: L.PAINT, tint: [.95, .82, .5], rep: .5, base: { mini: [.62, .24, .02], ball: [.40, .06, .04], long: [.06, .155, .26], skid: [.6, .57, .5], vac: [.1, .24, .2], titan: [.46, .47, .45], giga: [.52, .17, .02] }[id], keep: id === 'titan' ? .2 : .07, lum: .42, mud: .85, rough: 1.6, grime: .62 }));
export const machine = id => { const t = TOOL[id]; if (t.cls === 'man') return man || (man = new Worker(M)); return made[id] || (made[id] = new (t.skid ? Skid : CLS[t.cls])(M, { ...t, paint: paintOf(id) })); };
// 人と重機の本当の大きさは、巨大廃墟(u=15)へ入っても変えない（作者の指定）。手前の敷地(u=2.6)での大きさのまま、計算の単位だけ小さくする。
// hf: その時に、画面の寄り・速さ・粉塵などを一緒に縮める割合。運べる量は縮めない
const UM = 2.6, hf = () => G.u > UM ? UM / G.u : 1; export { hf };
const scaleOf = (id, u) => id === 'tank' ? 1.5 : u > UM ? scale1(id, UM) * UM / u : scale1(id, u), scale1 = (id, u) => { const t = TOOL[id]; if (t.cls === 'man' || t.man) return clamp(1 / u, .72, 1.7); return clamp(t.size / u, .4, t.max * 1.3); };
export let ex = null, tool = 'hammer'; const autos = [], bodies = [];
const input = { stick: { x: 0, y: 0 }, move: { x: 0, z: 0 }, lift: 0, target: null }, idle = { move: { x: 0, z: 0 }, lift: 0, target: null }; export { input };
class Body {
  constructor(m) { this.m = m; this.sync(); }
  sync() { const m = this.m; this.y = m.kind === 'man' ? m.gy || 0 : 0; this.x = m.x; this.z = m.z; this.c = Math.cos(m.track); this.s = Math.sin(m.track); this.moving = m.moving; this.hx = m.hx; this.hz = m.hz; this.K = m.K; }
  collide(Db, i) {
    const dx = Db.x[i] - this.x, dz = Db.z[i] - this.z, y = Db.y[i] - this.y, r = Db.r[i], K = this.K, d2 = dx * dx + dz * dz; if (d2 > 12 * K * K + 1 || y > 3.1 * K || y < -.3) return;
    if (y < 1.05 * K + r) { const lx = dx * this.c - dz * this.s, lz = dx * this.s + dz * this.c, px = this.hx + r - Math.abs(lx), pz = this.hz + r - Math.abs(lz); if (px > 0 && pz > 0) { let ux = 0, uz = 0; if (px < pz) ux = Math.sign(lx) * Math.min(px, .07); else uz = Math.sign(lz) * Math.min(pz, .07); Db.drive[i] = Math.max(Db.drive[i], Math.min(4, this.m.vel + .4)); Db.x[i] += ux * this.c + uz * this.s; Db.z[i] += -ux * this.s + uz * this.c; Db.touch[i] = 1; } }
    else if (this.m.kind !== 'man' && d2 < 3.6 * K * K) { const d = Math.sqrt(d2) || .01, p = .05 / d; Db.x[i] += dx * p; Db.z[i] += dz * p; Db.touch[i] = 1; if (y > 2.4 * K) Db.y[i] = Math.max(Db.y[i], 2.6 * K + r); }
  }
}
const ballBody = { x: 0, z: 0, hx: 1, hz: 1, c: 1, s: 0, moving: true, sync() { const b = ex.ball; this.x = b.x; this.z = b.z; this.hx = this.hz = ex.br; }, collide(Db, i) { const b = ex.ball, dx = Db.x[i] - b.x, dy = Db.y[i] - b.y, dz = Db.z[i] - b.z, s = ex.br + Db.r[i], d2 = dx * dx + dy * dy + dz * dz; if (d2 > s * s || d2 < 1e-6) return; const d = Math.sqrt(d2), p = Math.min(.12, s - d) / d; Db.x[i] += dx * p; Db.y[i] += dy * p; Db.z[i] += dz * p; Db.drive[i] = Math.max(Db.drive[i], Math.min(6, Math.hypot(b.vx, b.vz))); Db.touch[i] = 1; } };
function fleetOf() { return G.done ? [ex] : [ex, ...autos]; }
function refit() { bodies.length = 0; for (const m of fleetOf()) bodies.push(new Body(m)); if (ex.kind === 'crn') { ballBody.sync(); bodies.push(ballBody); } env.buckets = fleetOf().map(m => ({ m, get P() { return m.pose; }, get Q() { return m.prev; }, get B() { return m.B; }, id: m.id })); }
function sized(m, K) { const f = m.f = hf(); if (f === 1) { m.setScale(K); return; } m.setScale(K / f); const { cap, top, view: v } = m, b = m.B.cap; m.setScale(K); m.top = top * f; m.view = v * f; if (cap) m.cap = cap; if (m.handB) m.handB.cap = cap; else m.B.cap = b; }
const size = (m, K) => { sized(m, K); m.top0 = m.top; m.grow = null; };
const snowOn = () => gear('snow') > 0 && SV.carry !== 'hand';
// 運ぶ道具を持つ（手 hand ／ 一輪車 snow）。重機に乗っていれば降りる
export function carry(id) { if (G.off && G.done) return; SV.carry = id; const t = ex.kind === 'man' ? SV.tool : has('drill') && SV.manTool === 'drill' ? 'drill' : 'hammer'; setTool(t); if (!ex.push) { ex.setPush(true); refit(); } touch(); emit('push', true); }
export function setTool(id, silent) {
  const t = TOOL[id], old = ex, m = machine(id); if (old && old.held) { D.hid.fill(0); D.release(old.id, 0, 0, 0); old.held = false; } if (old) for (let i = 0; i < D.hi; i++) if (D.inB[i] === old.id) D.inB[i] = 0;
  tool = SV.tool = id; touch(); if (t.cls === 'man') m.snow = snowOn(); if (t.cls === 'car') m.bonus = 1; size(m, scaleOf(id, G.u)); m.power = t.pow || 1; m.fly = []; if (t.cls === 'man') { m.tool = id; SV.manTool = id; } if (m !== old) { const x = old ? old.x : 0, z = old ? old.z : 11, yaw = old ? old.yaw : Math.PI / 2; if (old) scene.remove(old.root, ...(old.extra || [])); scene.add(m.root, ...(m.extra || [])); ex = m; m.reset(x, z); m.yaw = yaw; if (m.kind !== 'exc' && m.kind !== 'crn') m.track = yaw; if (!G.off) roomFor(m); if (m.kind === 'crn') m.reset(m.x, m.z); m.gy = old ? old.gy : 0; m.syncPose(); copyPose(m.prev, m.pose); } else if (m.kind === 'man') m.setTool(id);
  aim = null; G.auto = false; input.lift = 0; input.target = null; cur.p = null; if (ex.kind === 'man') { ex.mode = 'open'; ex.wait = null; ex.setPush(false); } G.load = { n: 0, mass: 0, value: 0 }; refit(); view.glide = 1; if (!silent) { for (let k = 0; k < 14; k++) { const a = k * .45; dust.add(m.x + Math.cos(a) * m.hx, .3, m.z + Math.sin(a) * m.hx, rand(1, 2) * m.K, .4, 1.4, Math.cos(a) * 2, .4, Math.sin(a) * 2); } snd.clank(); } emit('tool', id);
}
// 工場の設備と重なっていたら、近くの空いた所へ出す
export function unstick() { if (ex && !G.off) roomFor(ex); }
// 乗り換えた時に、建物や回収口と重ならない所へ置く
function roomFor(m) {
  const W = (m.clear || m.body[0][1]) + .2, ok = (x, z) => { if (x < W - 20.4 || x > 20.4 - W + D.xr || Math.abs(z) > 20.4 - W) return false; if (!G.done && pit.dist(x, z) < W + .3) return false; for (const q of env.solids) if (Math.hypot(Math.max(0, Math.abs(x - q[0]) - q[2]), Math.max(0, Math.abs(z - q[1]) - q[3])) < W) return false; if (!C.standing) return true; near2.length = 0; C.near(x, 1, z, W + .4, near2); return !near2.some(k => C.gy[k] * S < 2.6 && C.type[k] !== T.WIN && !C.isStub(k)); };
  if (ok(m.x, m.z)) return; for (let R = .8; R < 34; R += .8) for (let a = 0; a < 16; a++) { const x = m.x + Math.cos(a * .3927) * R, z = m.z + Math.sin(a * .3927) * R; if (ok(x, z)) { m.x = x; m.z = z; return; } } m.x = pit.x - 12.6; m.z = 13;
}
export const auto0 = () => autos[0];
export function syncAutos() { const n = gear('auto'); while (autos.length < n) { const m = new Loader(M, { bid: 2 + autos.length, speed: 5.2, paint: paintOf('long') }); m.on = true; m.fly = []; m.ai = { s: 0, t: 0, x: 0, z: 0 }; m.inp = { move: { x: 0, z: 0 }, lift: 0, target: null }; autos.push(m); if (G.on) { scene.add(m.root); placeAuto(m, autos.length - 1); } } if (G.on && ex) refit(); }
function placeAuto(m, k) { const K = clamp(.58 / G.u, .45, .95); m.setScale(K); if (hf() < 1) { const c = m.B.cap, t = m.top; m.setScale(.2); m.B.cap = c; m.top = t * .6; } m.reset(pit.x - 25.6 + k * 5, 16.5); }

// ---------- 当たり ----------
const tmp = [], near2 = [], arm = [];
// 円(X,Z,R)を四角の外へ出すのに必要な移動
function outOf(X, Z, R, cx, cz, hx, hz) { const dx = X - cx, dz = Z - cz, qx = clamp(dx, -hx, hx), qz = clamp(dz, -hz, hz), ex2 = dx - qx, ez = dz - qz, d = Math.hypot(ex2, ez); if (d >= R) return null; if (d > 1e-4) return [ex2 / d * (R - d), ez / d * (R - d)]; const px = hx + R - Math.abs(dx), pz = hz + R - Math.abs(dz); return px < pz ? [Math.sign(dx || 1) * px, 0] : [0, Math.sign(dz || 1) * pz]; }
// 壊し残しの低いかけらは、重機が当たれば砕ける（建物の本体は砕けない）
function crumble(k, e) { if (C.state[k] !== 1) return true; if (e.kind === 'man' || (e.kind !== 'tank' && !C.isStub(k))) return false; C.break(k, e.vx * .5, 0, e.vz * .5, 1); return true; }
const rects = () => pit.open ? [...(env.line ? env.line.solids : []), [pit.x, pit.z, pit.hx, pit.hz], [pit.x + pit.hx + 2.4, pit.z, 2.2, .9]] : env.solids;
export const env = {
  cells: C, solids: [], hopper: { collide(D, i) { if (env.line) env.line.collide(D, i); pit.collide(D, i); }, hole: (D, i) => pit.hole(D, i), dist: (x, z) => pit.dist(x, z) }, bodies, buckets: [], hopperDist: (x, z) => pit.dist(x, z),
  blockChassis(e) {
    let moved = 0; void moved; const x0 = e.x, z0 = e.z, fx2 = Math.cos(e.track), fz = -Math.sin(e.track), shift = v => { if (v) { e.x += v[0]; e.z += v[1]; } }, man = e.kind === 'man', y0 = man ? e.gy || 0 : 0, lo = man ? y0 + stepUp(e.K) : -1, tall = y0 + (man ? 1.55 : 2.7) * e.K, RC = rects(), others = fleetOf().filter(m => m !== e);
    for (const [o, R] of e.body) {
      const X = () => e.x + fx2 * o, Z = () => e.z + fz * o, lim = 20.6 - R; if (e !== ex) shift([clamp(X(), -lim, lim + D.xr) - X(), clamp(Z(), -lim, lim) - Z()]);
      if (C.standing) { tmp.length = 0; const W = e.clear || R; C.near(X(), (y0 + tall) / 2, Z(), Math.max(W, (tall - y0) / 2) + .3, tmp); for (const k of tmp) if (C.gy[k] * S < tall - .01 && C.y[k] + C.hy[k] > lo && C.type[k] !== T.WIN && !(man && C.type[k] === T.SLAB && C.gy[k] * S > y0 + .9 * e.K) && !(man && !y0 && !C.gy[k] && C.at(C.gx[k], 1, C.gz[k]) < 0 && S < 1.1 * e.K)) { const v = outOf(X(), Z(), W, C.x[k], C.z[k], C.hx[k], C.hz[k]); if (v && !crumble(k, e)) shift(v); } }
      for (const q of RC) shift(outOf(X(), Z(), R, ...q));
      for (const m of others) for (const [o2, R2] of m.body) { const dx = X() - m.x - Math.cos(m.track) * o2, dz = Z() - m.z + Math.sin(m.track) * o2, d = Math.hypot(dx, dz) || .01, k = R + R2 - d; if (k > 0) shift([dx / d * k, dz / d * k]); }
    }
    if (e.kind === 'ldr' || e.kind === 'doz') {   // 突き出たバケットや押し板も壁に当たる（建物は壊さない）
      const P = e.pose, B = e.B, bx = P.x - x0, bz = P.z - z0, tipX = B.pts[0][0] * .94;
      for (const a of [tipX, tipX * .25]) for (const w of [-1, -.5, 0, .5, 1].map(q => q * B.hw)) {
        const qx = bx + a * P.cc * P.dx + w * P.sx, qz = bz + a * P.cc * P.dz + w * P.sz, X = () => e.x + qx, Z = () => e.z + qz; if (e !== ex) shift([clamp(X(), -20.4, 20.4 + D.xr) - X(), clamp(Z(), -20.4, 20.4) - Z()]);
        if (C.standing) for (const y of [P.y + .15, P.y + .8 * e.K]) { tmp.length = 0; C.near(X(), y, Z(), .15, tmp); for (const k of tmp) { const v = outOf(X(), Z(), .12, C.x[k], C.z[k], C.hx[k], C.hz[k]); if (v && !crumble(k, e)) shift(v); } }
      }
    }
    if (man && C.stairs.length) for (const q of C.stairs) {   // 階段の手すり。横から吹き抜けへ落ちない・登る途中で横へ落ちない
      const top = q.y1 * S, bot = top - q.fh * S; if (y0 < bot - .1 || y0 > top + .1) continue; const [t1, w1] = slope(q, e.x, e.z); if (t1 < -.4 || t1 > 1.4) continue; const [t0, w0] = slope(q, x0, z0), into = t1 > 0 && t1 < 1 && w1 > 0 && w1 < q.lw, was = t0 > 0 && t0 < 1 && w0 > 0 && w0 < q.lw;
      if (into && !was && y0 > top - .15 && t0 < 1) { e.x = x0; e.z = z0; if (w0 > 0 && w0 < q.lw) continue; const dx = (t1 - t0) * q.L * S; e.x += dx * SX[q.r]; e.z += dx * SZ[q.r]; }
      else if (was && !into && t1 > .22 && t1 < 1 && Math.abs(y0 - bot - t0 * q.fh * S) < .5) { const w = clamp(w1, .12, q.lw - .12) - w1; e.x -= w * S * SZ[q.r]; e.z += w * S * SX[q.r]; }
    }
    if (e === ex) { const w = World.fit(wx(e.x), wz(e.z), roam(), hold); if (w) { e.x = lx(w[0]); e.z = lz(w[1]); if (G.off && G.t - edgeT > 12 && Math.hypot(e.vx, e.vz) > 1) { edgeT = G.t; emit('edge'); } } }
    { const mx = e.x - x0, mz = e.z - z0, l = Math.hypot(mx, mz), lim = Math.max(.08, Math.hypot(e.vx, e.vz) / 60 * 1.15); if (l > lim) { e.x = x0 + mx * lim / l; e.z = z0 + mz * lim / l; } }   // 重なりは少しずつ解く（一瞬で押し出してワープさせない）
    return Math.hypot(e.x - x0, e.z - z0);
  },
  // 抱えて回収口へ向かう時、口の幅に収まるように少しだけ寄せる
  guide(e, dt) {
    const P = e.pose; if (pit.dist(P.x, P.z) > 5) return; const alongX = Math.abs(P.dx) > Math.abs(P.dz), f = alongX ? P.dx : P.dz, to = alongX ? pit.x - e.x : pit.z - e.z; if (f * to < 0 || Math.abs(f) < .86) return;
    const half = Math.max(0, (alongX ? pit.hz : pit.hx) - e.B.hw), c = alongX ? pit.z : pit.x, v = alongX ? e.z : e.x, want = clamp(v, c - half, c + half) - v; if (Math.abs(want) > 3.4) return;
    const st = clamp(want, -2.2 * dt, 2.2 * dt); if (alongX) e.z += st; else e.x += st; const a = Math.round(e.yaw / (Math.PI / 2)) * Math.PI / 2; e.yaw += clamp(wrap(a - e.yaw), -1.2 * dt, 1.2 * dt);
  },
  // 腕とバケットが建物に重なっている点の数。刃先は少しだけ食い込める。out に当たったセルを入れる
  solid(e, out) {
    if (!C.standing) return 0; const P = e.pose, K = e.K, sink = .3 * K; let n = 0;
    const test = (x, y, z, m) => { if (y > NY * S || y < .02) return; near2.length = 0; C.near(x, y, z, m, near2); for (const k of near2) if (Math.abs(x - C.x[k]) < C.hx[k] + m && Math.abs(y - C.y[k]) < C.hy[k] + m && Math.abs(z - C.z[k]) < C.hz[k] + m) { if (C.type[k] === T.WIN && input.target && e === ex) { C.break(k, P.dx, 0, P.dz, 2); continue; } n++; if (out && !out.includes(k)) out.push(k); } };
    const W = e.B.hw * .95; for (const p of e.tips) { const a = p[0] * P.cc + p[1] * P.sc - sink, y = P.y - p[0] * P.sc + p[1] * P.cc; for (const w of [-1, -.5, 0, .5, 1]) test(P.x + a * P.dx + w * W * P.sx, y, P.z + a * P.dz + w * W * P.sz, .02); }
    arm.length = 0; for (const p of e.armPoints(arm)) test(p[0], p[1], p[2], .2 * K); return n;
  },
  // だ円の範囲をえぐる。W=横, H2=縦, L2=奥行き（半分の長さ）、f0=奥へずらす量
  carve(x, y, z, P, W, H2, L2, f0, push, rag = .13) {
    let n = 0, kd = [0, 0, 0, 0]; near2.length = 0; W = Math.max(W, .5); H2 = Math.max(H2, .5); L2 = Math.max(L2, .5);
    for (const k of C.near(x, y, z, Math.max(W, H2, L2 + Math.abs(f0)) + .3, near2)) { if (C.state[k] !== 1) continue; const dx = C.x[k] - x, dy = C.y[k] - y, dz = C.z[k] - z, f = dx * P.dx + dz * P.dz, a = dx * P.sx + dz * P.sz; if ((a / W) ** 2 + (dy / H2) ** 2 + ((f - f0) / L2) ** 2 < rand(1 - rag, 1 + rag * .8)) { kd[C.type[k] === T.SLAB && C.skin[k] === SKIN.BOARD ? 2 : kind(C.type[k])]++; C.break(k, push[0], push[1], push[2], 2); n++; } }
    env.kd = kd.indexOf(Math.max(...kd)); return n;
  },
  // なぞった点を中心に、スプーンですくうように丸くえぐる。pull=手前に引いた時はがっつり、side=横は浅く、slam=上から叩きつけ
  scoop(e, x, y, z, m, q = 1) {
    const P = e.pose, K = e.K * (e.power || 1) * q, big = m === 'pull', slam = m === 'slam', sw = big || slam ? 0 : clamp(Math.abs(e.vyaw) * e.r / 14, 0, 1);
    const n = env.carve(x, y, z, P, (big ? 1.8 : slam ? 1.6 : 1.5 + sw * .3) * K, (big ? 1.45 : slam ? 1.25 : 1.05 + sw * .25) * K, (big ? 1.55 : slam ? 1.5 : .95 + sw * .4) * K, big ? .5 * K : 0, [-P.dx * 1.1, slam ? -2 : -.8, -P.dz * 1.1]);
    if (!n) return 0; if (G.t - scoopT > .11) { scoopT = G.t; snd.clank(); buzz(14); } fx.smash += 1 + n * .5; fx.sx += x * (1 + n * .5); fx.sy += y * (1 + n * .5); fx.sz += z * (1 + n * .5);
    if (n > 2) dust.add(x + rand(-.5, .5), y + rand(-.4, .4), z + rand(-.5, .5), rand(1.2, 1.9), .45, 1.2, -P.dx * .8, .3, -P.dz * .8); view.trauma = Math.min(1, view.trauma + .02 + Math.min(big || slam ? .22 : .12, n * .01)); sparks(x - P.dx * .3, y, z - P.dz * .3, P, 4 + Math.min(8, n / 3 | 0), 1); return n;
  },
  // 指で動かしている腕が建物に触れた所を壊す。バケットの周りは丸ごと、腕が触れた所はその分だけ
  smash(e, hits, m) {
    const P = e.pose, K = e.K, cx = e.B.cx, cy = e.B.cy, a = cx * P.cc + cy * P.sc, x = P.x + a * P.dx, y = P.y - cx * P.sc + cy * P.cc, z = P.z + a * P.dz, l = e.lastHit; let n = 0;
    if (!l || Math.hypot(x - l[0], y - l[1], z - l[2]) > .4 * K || G.t - l[3] > .25) { e.lastHit = [x, y, z, G.t]; n = env.scoop(e, x, y, z, m === 'pull' ? 'pull' : 'side', Math.max(1, (hf() < 1 ? Math.max(.75, K * 5) : 1.2) / K)); }   // 小さい重機でも、触れた所はまとまって崩れる
    for (const k of hits) if (C.state[k] === 1) { C.break(k, P.dx * -.6, -.8, P.dz * -.6, 1.5); n++; } return n;
  },
  clearWay(e, hits, q) { let b = -1, bd = 1e9; for (const k of hits) if (C.state[k] === 1) { const d = Math.hypot(C.x[k] - q.x, C.y[k] - q.y, C.z[k] - q.z); if (d < bd) { bd = d; b = k; } } if (b >= 0) env.scoop(e, C.x[b], C.y[b], C.z[b]); },
  // K の小さい時（巨大廃墟）は、マスの中心ではなく、いちばん近い面までの差で測る
  gap(k, x, y, z) { const q = hf() < 1 ? 1 : 0, d = (v, h) => v - q * clamp(v, -h, h); return [d(C.x[k] - x, C.hx[k] * .98), d(C.y[k] - y, C.hy[k]), d(C.z[k] - z, C.hz[k] * .98)]; },
  // 踏み込む先: 向いている側の、いちばん近い壁
  seek(e) {
    if (!C.standing) return null; const K = e.K, P = e.pose; let b = null, bd = 9; near2.length = 0; for (const k of C.near(e.x, 1.1 * K + (e.gy || 0), e.z, 3.3 * K, near2)) { const [dx, gy, dz] = env.gap(k, e.x, 1.1 * K + (e.gy || 0), e.z); if (C.type[k] === T.WIN || gy > 1.4 * K || C.y[k] + C.hy[k] < (e.gy || 0) + .15 * K) continue; const d = Math.hypot(dx, dz), f = d > .1 ? (dx * P.dx + dz * P.dz) / d : 1; if (f < .1 || d > 3.3 * K) continue; const s = d * (1.75 - f * .75); if (s < bd * K) { bd = s / K; b = [Math.atan2(-dz, dx), Math.max(0, d - 1.05 * K)]; } } return b && { yaw: b[0], d: b[1] };
  },
  // 大槌: 目の前の壁の、振った向きに合った高さを打つ
  strike(e, dir) {
    const K = e.K, P = e.pose, pw = 1 + (e.power - 1) * 1.4, fy = e.gy || 0, h0 = { down: 1.0, up: 1.95, left: 1.1, right: 1.1 }[dir] * K + fy, mv = .05 + K * .02; let hit = null, bd = 9; near2.length = 0;
    for (const k of C.near(e.x + P.dx * K, h0, e.z + P.dz * K, 1.7 * K, near2)) { const [dx, dy, dz] = env.gap(k, e.x, h0, e.z), f = (dx * P.dx + dz * P.dz) / K, w = Math.abs(dx * P.sx + dz * P.sz) / K, y = (dy + h0 - fy) / K, low = C.y[k] + C.hy[k] < fy + .15 * K; if (f < .05 || f > 1.9 || w > .75 || y > 2.7 || (low && (dir !== 'down' || !fy))) continue; const v = (low ? 3 : 0) + f + w * .7 + Math.abs(dy) / K * .55 + (C.type[k] === T.WIN ? .8 : 0); if (v < bd) { bd = v; hit = k; } }
    if (hit !== null && hf() < 1) { const [dx, dy, dz] = env.gap(hit, e.x, h0, e.z); hit = [e.x + dx, h0 + dy, e.z + dz]; } else if (hit !== null) hit = [C.x[hit] - P.dx * C.hx[hit] * .6, C.y[hit], C.z[hit] - P.dz * C.hz[hit] * .6];
    snd.whoosh(); if (!hit) return 0; const [x, y, z] = hit, d = { down: [.44, .74, .46], up: [.48, .68, .46], left: [.84, .42, .44], right: [.84, .42, .44] }[dir], tx = dir === 'left' ? -1 : dir === 'right' ? 1 : 0;
    let w = cracks.find(q => Math.hypot(q.x - x, q.y - y, q.z - z) < .75 * K); if (!w) { cracks.push(w = { x, y, z, n: 0 }); if (cracks.length > CRACKS) cracks.shift(); } w.n++; w.t = G.t;
    if (w.n < BLOWS) { crackAt(w, P, K); snd.hammer(.35 + w.n * .12, 0); snd.impact(.25 * w.n); buzz(15); view.trauma = Math.min(1, view.trauma + .16 + w.n * .04); for (let k = 0; k < 3; k++) dust.add(x + rand(-.2, .2), y + rand(-.2, .2), z + rand(-.2, .2), rand(.5, .9), .4, rand(.5, .9), -P.dx * rand(.4, 1.4), rand(.1, .5), -P.dz * rand(.4, 1.4)); sparks(x - P.dx * .3, y, z - P.dz * .3, P, 9 + w.n * 5, 1.4, 0); e.vx -= P.dx * mv * 6; e.vz -= P.dz * mv * 6; return 1; }
    cracks.splice(cracks.indexOf(w), 1);
    const n = env.carve(x, y, z, P, d[0] * K * pw, d[1] * K * pw, d[2] * K * pw, .12 * K, [P.sx * tx * 1.4 - P.dx * .9, dir === 'up' ? 1 : -1.2, P.sz * tx * 1.4 - P.dz * .9]); if (!n) { snd.hammer(.3, 0); return 0; }
    snd.hammer(clamp(n / 9, .3, 1), env.kd); buzz(25); view.trauma = Math.min(1, view.trauma + .3 + Math.min(.25, n * .02)); for (let k = 0; k < 5; k++) dust.add(x + rand(-.4, .4), y + rand(-.3, .3), z + rand(-.4, .4), rand(.9, 1.7), .55, rand(.7, 1.3), -P.dx * rand(.6, 2) + rand(-.6, .6), rand(.1, .9), -P.dz * rand(.6, 2) + rand(-.6, .6), env.kd === 1 ? 1 : 0); sparks(x - P.dx * .2, y, z - P.dz * .2, P, 26, 1.8, env.kd); e.vx -= P.dx * mv * 6; e.vz -= P.dz * mv * 6; return n;
  },
  // 同じ所を何回たたいたか。ひびが広がり、BLOWS 回目で割れる（素材では変えない。作者の指定）
  // 電動ハンマー: 指でずらした先の、壁の表面を少しずつ砕く
  drill(e) {
    const K = e.K, P = e.pose; let h = null; for (let f = .3; f < 1.9; f += .08) { const x = e.x + (P.dx * f + P.sx * e.cur[1]) * K, y = e.cur[0] * K + (e.gy || 0), z = e.z + (P.dz * f + P.sz * e.cur[1]) * K; if (C.at(Math.floor((x + 24) / S), Math.floor(y / S), Math.floor((z + 24) / S)) >= 0) { h = [x, y, z]; break; } }
    snd.drill(); if (!h) return 0; const r = .44 * K * e.power, n = env.carve(...h, P, r, r, r, .1 * K, [-P.dx, -.6, -P.dz], .2); if (n) { snd[env.kd === 2 ? 'wood' : env.kd === 3 ? 'metal' : 'impact'](.4); view.trauma = Math.min(.5, view.trauma + .09); dust.add(h[0], h[1], h[2], rand(.8, 1.3), .4, .9, -P.dx, .4, -P.dz, env.kd === 1 ? 1 : 0); sparks(h[0] - P.dx * .15, h[1], h[2] - P.dz * .15, P, 7, 1.2, env.kd); } return n;
  },
  // 戦車: 発砲・砲弾の飛行・着弾
  shot(e, p, d) { const K = e.K; snd.collapse(.7); snd.smash(1, false); buzz(60); view.trauma = 1; for (let k = 0; k < 26; k++) { const v = rand(2, 16) * K; dust.add(p[0], p[1], p[2], rand(1.2, 2.6) * K, .5, rand(.8, 2), d[0] * v + rand(-2, 2) * K, d[1] * v + rand(-1, 1.5) * K, d[2] * v + rand(-2, 2) * K); } for (let k = 0; k < 16; k++) { const a = k * .39; dust.add(e.x, .4, e.z, rand(2, 3) * K, .4, rand(1, 2), Math.cos(a) * 8 * K, .5, Math.sin(a) * 8 * K); } },
  shellHit(q, l) { const n = Math.ceil(l / .35), h = l / n, p = q.p; for (let k = 0; k < n; k++) { for (let a = 0; a < 3; a++) p[a] += q.d[a] * h; if (p[1] <= .2) { p[1] = .2; return true; } if (C.standing && p[1] < NY * S && C.at(Math.floor((p[0] - OX) / S), Math.floor(p[1] / S), Math.floor((p[2] - OZ) / S)) >= 0) return true; } return false; },
  // 着弾: 半径 R の中を丸ごと吹き飛ばす。瓦礫は一度に出す数を抑え、その分1個を重くする
  blast(e, p, d) {
    const R = 8 * e.K, [x, y, z] = p, L2 = []; near2.length = 0; for (const k of C.near(x, y, z, R * 1.25, near2)) { if (C.state[k] !== 1) continue; const r = Math.hypot(C.x[k] - x, C.y[k] - y, C.z[k] - z) / R; if (r < rand(.95, 1.08)) L2.push([k, r]); }
    const d0 = G.dens; G.dens = d0 * Math.min(1, 300 / Math.max(1, L2.length)); try { for (const [k, r] of L2) { const v = 26 * (1.3 - r), l = r * R || 1; C.break(k, (C.x[k] - x) / l * v + d[0] * 8, (C.y[k] - y) / l * v + 5, (C.z[k] - z) / l * v + d[2] * 8, 6); } } finally { G.dens = d0; }
    snd.collapse(1); snd.smash(1, false); snd.hammer(1, 0); buzz(120); view.trauma = 1; if (L2.length > 200) G.slow = .3; if (!G.off && Math.abs(z) < 21) stage.stamp(x, z, R * .8, .3);
    for (let k = 0; k < 70; k++) { const a = rand(0, 6.28), b = rand(-.4, 1.2), v = rand(3, 15) * e.K, c = Math.cos(b); dust.add(x + rand(-1, 1) * R * .4, Math.max(.4, y + rand(-1, 1) * R * .4), z + rand(-1, 1) * R * .4, rand(3, 7) * e.K, .62, rand(2, 5), Math.cos(a) * c * v, Math.sin(b) * v, Math.sin(a) * c * v); }
  },
  // 鉄球: 勢いがあれば突き抜け、なければ跳ね返る
  ballHit(e, b) {
    if (!C.standing) return null; const R = e.br, K = e.K, v = Math.hypot(b.vx, b.vy, b.vz); near2.length = 0; C.near(b.x, b.y, b.z, R + .1, near2); let hit = [], px = 0, py = 0, pz = 0, best = 0;
    for (const k of near2) { const dx = b.x - C.x[k], dy = b.y - C.y[k], dz = b.z - C.z[k], qx = dx - clamp(dx, -C.hx[k], C.hx[k]), qy = dy - clamp(dy, -C.hy[k], C.hy[k]), qz = dz - clamp(dz, -C.hz[k], C.hz[k]), d = Math.hypot(qx, qy, qz); if (d < R) { hit.push(k); if (R - d > best) { best = R - d; const l = d || 1; px = (d ? qx : dx) / l; py = (d ? qy : 0) / l; pz = (d ? qz : dz) / l; } } } if (!hit.length) return null;
    if (v > 3.4 * Math.sqrt(K)) {
      const P = { dx: b.vx / v, dz: b.vz / v, sx: -b.vz / v, sz: b.vx / v }, big = R * (1.12 + clamp(v / 26, 0, .75)) * e.power, n = env.carve(b.x + b.vx / v * R * .4, b.y + b.vy / v * R * .4, b.z + b.vz / v * R * .4, P, big, big, big, 0, [b.vx * .22, b.vy * .1 - .5, b.vz * .22], .16);
      if (n) { const f = Math.max(.62, 1 - n * .011 / Math.max(.4, K * K)); b.vx *= f; b.vy *= f; b.vz *= f; if (G.t - scoopT > .09) { scoopT = G.t; snd.hammer(clamp(n / 14, .5, 1), env.kd); snd.smash(clamp(v / 20, .4, 1), env.kd === 1); buzz(30); } view.trauma = Math.min(1, view.trauma + .12 + n * .012); sparks(b.x, b.y, b.z, P, 16, 3, env.kd); for (let k = 0; k < 4; k++) dust.add(b.x + rand(-1, 1), b.y + rand(-1, 1), b.z + rand(-1, 1), rand(1.6, 2.8), .55, rand(1, 2), b.vx * .15, rand(.1, .8), b.vz * .15); }
      return null;
    }
    const vn = b.vx * px + b.vy * py + b.vz * pz; if (vn < 0) { b.vx -= px * vn * 1.25; b.vy -= py * vn * 1.25; b.vz -= pz * vn * 1.25; if (v > 1.2) snd.impact(.5); } return [px * best, py * best, pz * best];
  },
};
const BLOWS = 3, CRACKS = 24, cracks = [];
let scoopT = -9, farT = -99, edgeT = -9, hold = -1;
const COL = [[1, .96, .9], [1, .5, .36], [1, .76, .48], [1.6, .9, .35]];
function sparks(x, y, z, P, n, sp, kd = 0) { const c = COL[kd]; for (let k = 0; k < n; k++) { const v = rand(.13, .4); chips.add(x + rand(-.4, .4), y + rand(-.4, .4), z + rand(-.4, .4), (rand(-1.2, 1.2) - P.dx * .8) * sp, rand(-.2, 1.5) * sp, (rand(-1.2, 1.2) - P.dz * .8) * sp, v * c[0], v * c[1], v * c[2]); } }

// ---------- 敷地に入る ----------
const SIGN = { shoten: ['喫茶 みどり', '時計・めがね', 'たばこ', '貸店舗', '中華料理'], office: ['テナント募集', '第二中央ビル'], danchi: ['ひばりが丘団地'], jutaku: ['売物件'], kowan: ['第三埠頭'], kogyo: ['安全第一'] };
function dress(d, r) {   // 室外機や看板。くっついているセルが壊れると一緒に落ちる
  const k = 1 / G.u, wallZ = i => C.ext[i] & 16 && (C.type[i] === T.WALL || C.type[i] === T.BRICK || C.type[i] === T.COL) && C.at(C.gx[i], C.gy[i], C.gz[i] + 1) < 0, L2 = [], Rf = []; for (let i = 0; i < C.n; i++) if (C.state[i] === 1) { if (wallZ(i) && C.gy[i] > 2) L2.push(i); if (C.type[i] === T.SLAB && C.ext[i] & 4 && C.at(C.gx[i], C.gy[i] + 1, C.gz[i]) < 0) Rf.push(i); }
  const put = (o, i, n) => { o.traverse(q => { if (q.isMesh) q.castShadow = q.receiveShadow = true; }); o.updateMatrix(); o.matrixAutoUpdate = false; C.decor.set(i, { o, base: o.matrix.clone(), n }); root.add(o); }, any = A => { for (let q = 0; q < 12 && A.length; q++) { const i = A[r() * A.length | 0]; if (!C.decor.has(i) && C.state[i] === 1) return i; } return -1; };
  if (['shoten', 'danchi', 'kogyo', 'office', 'kousou', 'kyodai'].includes(d.id)) { for (let q = 0; q < 5; q++) { const i = any(L2); if (i < 0) break; const g = new THREE.Group(), o = AS.models.aircon.clone(); o.scale.setScalar(.95 * k); g.add(o); g.position.set(C.x[i], C.y[i], C.z[i] + .28 + .24 * k); put(g, i, 3); } for (let q = 0; q < 4; q++) { const i = any(Rf); if (i < 0) break; const g = new THREE.Group(), o = AS.models.aircon.clone(); o.scale.setScalar(1.3 * k); o.rotation.y = r() < .5 ? 0 : Math.PI; g.add(o); g.position.set(C.x[i], C.y[i] + .3 + .4 * k, C.z[i]); put(g, i, 4); } }
  const names = SIGN[d.id] || []; for (let q = 0; q < Math.min(3, names.length); q++) { const i = any(L2.filter(j => C.gy[j] >= 4)); if (i < 0) break; const w = 2.3 * k, h = .62 * k, g = new THREE.Group(), b = new THREE.Mesh(chamfer(w, h, .1, .015), M.rust), P2 = [['#f0e9da', '#8c2a20'], ['#2c332c', '#cfc8b0'], ['#e9e4d2', '#27483a'], ['#23303f', '#d8d2be']][r() * 4 | 0], f = new THREE.Mesh(new THREE.PlaneGeometry(w * .97, h * .92), new THREE.MeshStandardMaterial({ map: label(names[q], 512, 138, P2[0], P2[1], '900 84px "Hiragino Sans","Noto Sans JP","Yu Gothic",sans-serif'), roughness: .75 })); f.position.z = .055; g.add(b, f); g.position.set(C.x[i], C.y[i], C.z[i] + .38); g.rotation.z = (r() - .5) * .3; put(g, i, 3); }
}
// 階段を置く。登り切った所の床にくっつける（床が沈めば一緒に沈み、抜ければ崩れる）
function setStairs() {
  C.stairs = (C.stairs || []).filter(q => sound(C, q)); for (const q of C.stairs) { const e = q.end[0]; q.y1 = C.gy[e] + 1; q.off = q.beg.length ? C.gy[q.beg[0]] - C.gy[e] : 0; const m = new THREE.Mesh(stairGeometry(q, G.u), q.wood || !q.deep ? solidMat : solidMat); m.castShadow = m.receiveShadow = true; m.position.set(OX + q.x * S, (q.y1 - q.fh) * S, OZ + q.z * S); m.rotation.y = -q.r * Math.PI / 2; m.updateMatrix(); m.matrixAutoUpdate = false; q.m = m; q.key = q.end.find(i => !C.decor.has(i)) ?? C.near(C.x[e], C.y[e], C.z[e], 2, []).find(i => C.state[i] === 1 && !C.decor.has(i)) ?? e; if (C.decor.has(q.key)) root.remove(C.decor.get(q.key).o); C.decor.set(q.key, { o: m, base: m.matrix.clone(), n: 0, stair: q }); root.add(m); }
}
function dropStair(q, quiet) { C.stairs.splice(C.stairs.indexOf(q), 1); const d = C.decor.get(q.key); if (d && d.stair === q) C.decor.delete(q.key); root.remove(q.m); q.m.geometry.dispose(); if (quiet) return; const k = q.L * S / 2, X = OX + q.x * S + [1, 0, -1, 0][q.r] * k, Z = OZ + q.z * S + [0, 1, 0, -1][q.r] * k, Y = (q.y1 - q.fh / 2) * S; for (let i = 0; i < 6; i++) dust.add(X + rand(-1, 1), Y + rand(-1, 1), Z + rand(-1, 1), rand(1.4, 2.4), .5, rand(1.2, 2), rand(-.8, .8), rand(-.4, .4), rand(-.8, .8)); for (let i = 0; i < 24; i++) { const v = rand(.14, .34); chips.add(X + rand(-1, 1), Y + rand(-1, 1), Z + rand(-1, 1), rand(-1, 1), rand(-.5, 1), rand(-1, 1), v, v * .95, v * .86); } snd.metal(.5); }
// つながっている床が抜けた階段は崩れる
function checkStairs() { for (const q of [...C.stairs]) { const e = q.end, s0 = C.state[e[0]]; if (e.some(i => C.state[i] !== s0) || (s0 !== 1 && s0 !== 2) || q.beg.some(i => C.state[i] !== s0) || (s0 === 1 && q.beg.length && C.gy[q.beg[0]] - C.gy[e[0]] !== q.off)) dropStair(q); else if (s0 === 1) q.y1 = C.gy[e[0]] + 1; } }
function clearBuf() { for (const d of C.decor.values()) root.remove(d.o); for (const I of [...C.islands]) if (I.mesh) root.remove(I.mesh); for (const q of C.stairs || []) q.m && q.m.geometry.dispose(); C.reset(); C.stairs = []; D.clear(); NS.fill(0); }
// 巨大廃墟は5つの区間を合わせて1つの建物。進み具合も合計で出す
export const boss = () => { let p = 0, n = 0; for (const q of SITES) if (q.mega) { const s = lotOf(q.id); p += s.st !== 'ruin' ? 1 : q.id === G.id && G.on ? G.prog : s.p || 0; n++; } return p / n; };
const pileOf = id => SV.pile[id] || (SV.pile[id] = [0, 0, 0, 0, 0]);   // 回収口に入れて、工場のトラックを待っている瓦礫
export const roam = () => SV.dbgAll ? 99 : cleared();   // デバッグで巨大廃墟へ飛んだ後は、どの敷地にも入れる
export const cleared = () => { let n = 0; for (const q of SITES) if (lotOf(q.id).st !== 'ruin') n++; return n; }, key = id => 'w:' + SV.gen + ':' + id;
const KEEP = ['u', 'w', 'dens', 'debt', 'kg0', 'brokeN', 'n', 'yen', 'time', 'prog', 'done', 'finish'], stash = () => Object.fromEntries(KEEP.map(k => [k, k === 'debt' ? G.debt.slice() : G[k]])), unstash = o => { for (const k of KEEP) G[k] = k === 'debt' ? o.debt.slice() : o[k]; };
const point = b => { C = b.C; D = b.D; cm = b.cm; NS = b.ns; root = b.root; };
function within(b, fn) { const o = stash(); point(b); if (b.s) unstash(b.s); try { const r = fn(); b.s = stash(); return r; } finally { point(A); unstash(o); } }   // b の中身を触る間だけ入れ替える
const envB = { cells: null, hopper: { collide() { }, hole: () => false, dist: () => 99 }, bodies: [], buckets: [], hopperDist: () => 99 };
const nextFrame = () => new Promise(r => document.hidden ? setTimeout(r, 0) : requestAnimationFrame(() => r()));
// 次に入る敷地を、遊びながら少しずつ組み立てる。rush なら一気に
let job = null; export const preparing = () => job && job.id;
export function prep(id, rush) { if (B.id === id && B.ready) return Promise.resolve(); if (job) { if (job.id === id) { job.rush = job.rush || rush; return job.p; } job.rush = true; return job.p.then(() => prep(id, rush)); } const j = job = { id, rush }; j.p = build(j).finally(() => { if (job === j) job = null; }); return j.p; }
const FIRST = 110;   // 最初の建物から出る瓦礫の総数（作者の指定）
const FEW = .5;   // 破片の数の倍率。減らした分だけ1個が重く、高く売れる（敷地の合計は変わらない）
async function build(j) {
  const b = B, id = j.id, q = SITES[id], st = lotOf(id), ruin = st.st === 'ruin'; let t0 = performance.now(); const rest = async () => { if (performance.now() - t0 < (j.rush ? 45 : 5)) return; await nextFrame(); t0 = performance.now(); };
  if (b.id >= 0) { World.hideMesh(-1); World.show(b.id, true); } b.root.visible = false; b.id = id; b.ready = false; b.mark = ''; const saved = ruin ? await getLot(key(id)) : null; await rest(); let ok = null, r = null;
  within(b, () => {
    b.chest = null; if (b.noteM) { b.root.remove(b.noteM); b.noteM.dispose(); b.noteM.geometry.dispose(); b.noteM.material.dispose(); } b.notes = b.noteM = null; clearBuf(); const u = q.u; D.widen(q.xr); cm.wide = q.xr > 0; cm.farMat = World.farMat; cm.px = ex ? (wx(ex.x) - q.x) / q.u : pit0x(q); Object.assign(G, { u, w: q.w, brokeN: 0, n: 0, finish: false, done: !ruin, yen: st.yen || 0 }); G.debt = [0, 0, 0, 0, 0]; if (!ruin) { G.kg0 = 1; G.prog = 1; return; }
    r = buildSite(plan, id, SV.gen); plan.commit(C); if (q.mega) { b.chest = findSpot(C); b.notes = findNotices(C); } G.dens = clamp(3300 / C.standing, .3, id ? u < .7 ? .62 : .85 : .5) * FEW; if (!id) { let n = 0; for (let i = 0; i < C.n; i++) if (C.state[i] === 1) n += pieces(C.type[i], C.skin[i]).length; G.dens = FIRST / n; } if (saved) try { ok = readLot(saved); if (ok.old || ok.cn !== C.n) ok = null; } catch (e) { ok = null; }
    if (ok) { for (let i = 0; i < C.n; i++) if (C.state[i] === 1 && !ok.up(i)) C.drop(i); if (ok.dn) C.shift(ok.dn); asIs = true; for (const p of ok.P) { const i = spawn(p[0], p[1], p[5], p[2], p[3], p[4], 0, 0, 0); if (i >= 0) { D.seed[i] = p[6]; D.fresh[i] = 0; } } asIs = false; }
  }); await rest();
  if (ruin) { for (let k = 0; k < b.cm.chunks.length; k++) { b.cm.rebuild(k); await rest(); } b.cm.dirty.clear(); b.C.gone.length = 0; within(b, () => { setStairs(); dress(q.d, r); if (b.notes && b.notes.length) { b.noteM = noticeMesh(C, b.notes, scaleOf('hammer', q.u)); syncNotices(C, b.notes, b.noteM); root.add(b.noteM); } }); await rest(); envB.cells = b.C; for (let i = 0; i < (ok ? 24 : 110); i++) { b.D.step(envB); await rest(); } b.D.updateHeight(); within(b, () => { C.gone.length = 0; G.kg0 = ok ? ok.kg0 : remain(); G.prog = clamp(1 - remain() / G.kg0, 0, 1); }); }
  else for (const m of b.cm.chunks) m.visible = false;
  b.ready = true;
}
const pit0x = q => 12.6 + q.xr;   // 回収口はいつも敷地の右端
export const startAt = id => [pit0x(SITES[id]) - 14.1, 11.5];   // 敷地へ入った時の立ち位置（回収口のそば）
const place = b => { const q = SITES[b.id], F = World.F; if (!q) return; b.root.matrix.makeScale(q.u / F.u, q.u / F.u, q.u / F.u).setPosition(lx(q.x), ly(q.y), lz(q.z)); b.root.matrixWorldNeedsUpdate = true; b.root.updateMatrixWorld(true); };
// 離れる敷地の、今の姿を遠景に写しておく
function freeze() { const m = A.id + ':' + G.brokeN + ':' + G.n + ':' + D.count; if (A.mark === m || !G.on) return; A.mark = m; if (lotOf(A.id).st !== 'ruin') { World.clearFar(A.id); World.bakePad(A.id, null, [], true); return; } const L = []; for (let i = 0; i < D.hi; i++) if (D.alive[i]) L.push([D.x[i], D.y[i], D.z[i], D.r[i], World.shapeType[D.shape[i]]]); World.makeFar(A.id, SV.gen, C, L); }
// 計算の中心を、下ごしらえの済んだ敷地 id へ移す。at を渡さなければ、重機は世界の同じ場所に居続ける
export function activate(id, at) {
  if (B.id !== id || !B.ready) return false; const was = G.on, q = SITES[id], F0 = { ...World.F }, k = F0.u / q.u, c0 = [wx(camF.x), camF.y * F0.u + F0.y, wz(camF.z)], p0 = ex && [wx(ex.x), wz(ex.z)];
  if (was) { if (ex.held) { D.hid.fill(0); D.release(ex.id, 0, 0, 0); ex.held = false; } keep(); freeze(); A.s = stash(); World.show(A.id, true); } [A, B] = [B, A]; point(A); unstash(A.s); G.on = true; G.id = SV.lot = id; if (B.id === id) { B.id = -1; B.root.visible = false; }
  World.setFrame(id); World.setLive(true); view.u = stage.u = q.u; place(A); A.root.visible = true; World.show(id, false); if (B.id >= 0) { place(B); B.root.visible = true; World.show(B.id, true); World.hideMesh(B.id); } World.hidePad(id); env.cells = C; const ruin = lotOf(id).st === 'ruin';
  stage.widen(q.xr); sky.widen(q.W || 80); stage.fillMask(!ruin); stage.cutGround(ruin); stage.setPit(gear('rolls') > 0, id === 0); if (ruin) for (const b of C.blds) for (const i of b.cells) if (C.gy[i] === 0) stage.stamp(C.x[i], C.z[i], 2.1, .06); stage.growWeeds(C, id + 1, !ruin); pit.guide.fill(0); pit.queue.length = 0; pit.active = 0; D.dirty.fill(1); rubbleDirty = true; dust.clear();
  cracks.length = 0; Object.assign(G, { slow: 0, popYen: 0, popT: 0, popN: 0, load: { n: 0, mass: 0, value: 0 }, wave: 0, auto: false, off: false }); setSee(false);
  if (at || !was) { if (ex) { scene.remove(ex.root, ...(ex.extra || [])); ex = null; } setTool(SV.own[SV.tool] === undefined ? 'hammer' : SV.tool, true); const [x, z, yaw] = at || startAt(id); ex.reset(x, z); if (yaw !== undefined) { ex.yaw = yaw; if (ex.kind !== 'exc' && ex.kind !== 'crn') ex.track = yaw; } if (x > -21 && x < 21 + q.xr && Math.abs(z) < 21) roomFor(ex); else G.off = true; if (ex.kind === 'crn') ex.reset(ex.x, ex.z); camF.set(1e9, 0, 0); ex.gy = view.gy = undefined; }
  else { ex.x = lx(p0[0]); ex.z = lz(p0[1]); ex.vx *= k; ex.vz *= k; ex.vel *= k; const K0 = ex.K * k, K1 = scaleOf(SV.tool, q.u); size(ex, K0); if (ex.kind === 'man') ex.setPush(ex.push); if (Math.abs(K0 / K1 - 1) > .01) ex.grow = [K0, K1, 0]; if (ex.kind === 'crn') ex.reset(ex.x, ex.z); camF.set(lx(c0[0]), (c0[1] - q.y) / q.u, lz(c0[2])); if (view.need) view.need *= k; if (view.side) view.side *= k; for (const o of [ex, view]) if (o.gy !== undefined) o.gy = (o.gy * F0.u + F0.y - q.y) / q.u; aim = null; cur.p = null; input.target = null; }
  ground_(); ex.syncPose(); copyPose(ex.prev, ex.pose); syncAutos(); autos.forEach((m, i) => { if (ruin) { scene.add(m.root); placeAuto(m, i); } else scene.remove(m.root); }); refit(); for (const b of bodies) b.sync(); sky.blank(); hold = -1; emit('site', id); return true;
}
// 遠くの敷地へ運んでもらう。同じ敷地なら、組み立て直さずに立ち位置だけ戻す
export async function goTo(id) { if (A.id === id && G.on) { const [x, z] = startAt(id); ex.x = x; ex.z = z; ex.vx = ex.vz = ex.vel = 0; G.off = false; ex.gy = 0; view.gy = undefined; if (ex.kind === 'crn') ex.reset(x, z); roomFor(ex); ex.syncPose(); copyPose(ex.prev, ex.pose); camF.set(1e9, 0, 0); hold = -1; return; } if (G.on) freeze(); for (let k = 0; k < 4; k++) { await prep(id, true); if (activate(id, startAt(id))) return; } }
export async function enter(id, at) { if (A.id === id && G.on && !at) return; if (G.on && A.id !== id) freeze(); await prep(id, true); activate(id, at || startAt(id)); }
export function keep() { if (!G.on) return; SV.pos = [+wx(ex.x).toFixed(1), +wz(ex.z).toFixed(1), +ex.yaw.toFixed(2)]; if (G.done) return; const st = lotOf(G.id); st.p = G.prog; st.yen = Math.round(G.yen); touch(); return putLot(key(G.id), packLot(C, D, G.kg0)); }
export async function restartAt(id) { A.mark = ''; for (const q of SITES) World.show(q.id, true); A.id = B.id = -1; A.ready = B.ready = false; A.root.visible = B.root.visible = false; await prep(id, true); G.on = false; activate(id, startAt(id)); B.id = -1; B.ready = false; B.root.visible = false; }
export async function redo() { const id = G.id; await delLot(key(id)); delete SV.lots[SV.gen + ':' + id]; G.done = true; A.mark = ''; if (B.id === id) B.ready = false; else { if (B.id >= 0) World.show(B.id, true); B.id = -1; B.ready = false; } await prep(id, true); activate(id, startAt(id)); }
// 起動時: 全部の敷地を、今の壊れ具合で遠くに並べる
export async function farAll(tick) { let t0 = performance.now(); for (const q of SITES) { const st = lotOf(q.id); if (st.st !== 'ruin') { World.clearFar(q.id); World.bakePad(q.id, null, [], true); } else { let ok = null; if (st.p > .001 || st.line) try { const b = await getLot(key(q.id)); ok = b && readLot(b); if (!ok || ok.old) { ok = null; await delLot(key(q.id)); delete SV.lots[key(q.id).split(':').slice(1).join(':')]; touch(); } } catch (e) { ok = null; } World.makeFar(q.id, SV.gen, null, null, ok); } if (performance.now() - t0 > 40) { tick(q.id / SITES.length); await nextFrame(); t0 = performance.now(); } } }
// 人の足元。床・階段・地面のうち、足の高さから一歩で上がれる所までで、いちばん高い所
const SX = [1, 0, -1, 0], SZ = [0, 1, 0, -1];
const stepUp = K => Math.min(.62, .42 * K);
function footing(x, z, y, K) {
  const up = y + stepUp(K); let g = 0; const a = Math.floor((x - OX) / S), c = Math.floor((z - OZ) / S); for (let b = Math.min(NY - 1, Math.floor(up / S)); b >= 0; b--) { const i = C.at(a, b, c); if (i < 0 || C.type[i] === T.WIN) continue; const t = C.y[i] + C.hy[i]; if (t <= up) { g = t; break; } }
  for (const q of C.stairs) { const [t, w] = slope(q, x, z); if (t < -.02 || t > 1.02 || w < 0 || w > q.lw) continue; const h = (q.y1 - q.fh * (1 - clamp(t, 0, 1))) * S; if (h <= up + .1 * K && h > g) g = h; } return g;
}
function climb(m) {
  const K = m.K, y = m.gy || 0, g = C.standing ? footing(m.x, m.z, y, K) : 0; if (g >= y - stepUp(K) * 1.1 && !(m.vy < 0 && g < y - .02)) { m.gy = y + clamp(g - y, -.16 * K, .16 * K); m.vy = 0; m.air = 0; return; }
  m.vy = Math.max(-16, (m.vy || 0) - 12 / 60 * Math.max(.3, hf())); m.air = (m.air || 0) + 1; m.gy = y + m.vy / 60; if (m.gy <= g) { const v = -m.vy; m.gy = g; m.vy = 0; if (v > 3) { snd.impact(clamp(v / 12, .15, .8)); view.trauma = Math.min(.5, view.trauma + v * .02); for (let k = 0; k < 6; k++) dust.add(m.x, g + .1, m.z, rand(.8, 1.4) * K, .35, 1, Math.cos(k) * 1.5, .2, Math.sin(k) * 1.5); } }
}
// 地面の高さと傾き
function ground_() { const m = ex, u = World.F.u, X = wx(m.x), Z = wz(m.z), e = 1.1 * m.K * u; const X0 = Math.max(-m.x, m.x - D.xr); G.off = X0 > 21.2 || Math.abs(m.z) > 21.2; if (!G.off && X0 < 19.6 && Math.abs(m.z) < 19.6) { if (m.kind === 'man') climb(m); else m.gy = 0; m.sl = [0, 0]; return; } const g = World.ground, y = ly(g(X, Z)); m.gy = m.gy === undefined ? y : m.gy + (y - m.gy) * .5; const a = Math.atan2(g(X, Z + e) - g(X, Z - e), 2 * e), b = Math.atan2(g(X + e, Z) - g(X - e, Z), 2 * e), s = m.sl || (m.sl = [0, 0]); if (m.kind !== 'man') { s[0] += (-a - s[0]) * .15; s[1] += (b - s[1]) * .15; } }
// 道の上: 近づいた敷地を組み立て、入った所で計算の中心を移す
let nearId = -1; export const nearSite = () => nearId;
function travel() {
  if (ex.grow) { const g = ex.grow; g[2] = Math.min(1, g[2] + 1 / 50); const t = g[2] * g[2] * (3 - 2 * g[2]); sized(ex, g[0] + (g[1] - g[0]) * t); ex.top0 = ex.top; if (ex.kind === 'man') ex.setPush(ex.push); refit(); if (g[2] >= 1) ex.grow = null; }
  ex.top = ex.top0 * (G.off ? ex.kind === 'man' ? 1.75 : 2.3 : 1); if (frame % 4) return; if (!G.off) { hold = -1; nearId = -1; return; }
  const X = wx(ex.x), Z = wz(ex.z), n = roam(), v = 1.2 * World.F.u; let b = -1, bd = 1e9; for (const q of SITES) { if (q.id === A.id || n < q.need) continue; const d = World.rectDist(q, X + ex.vx * v, Z + ex.vz * v) / (1 + q.u); if (d < bd) { bd = d; b = q.id; } } nearId = b; const here = World.siteAt(X, Z, .4); hold = -1; if (b < 0) return;
  const ok = B.id === b && B.ready; if (!ok) { hold = b; if (bd < 16 && !job) { freeze(); prep(b); } else if (job && job.id === b && bd < 1.5) job.rush = true; } else if (here === b && !C.islands.length) activate(b);
}
function remain() { let m = 0; const u3 = G.w ** 3; for (let i = 0; i < D.hi; i++) if (D.alive[i]) m += D.mass[i]; for (let i = 0; i < C.n; i++) if (C.state[i] === 1 || C.state[i] === 2) m += avg(i) * u3; for (const q of G.debt) m += q; return m || .001; }

// ---------- 狙いの輪。指の下ではなく、離れた所にある輪をなぞって動かす（指で隠れない）----------
let aim = null; const cur = { x: 0, z: -9, p: null, on: false }, ray = new THREE.Raycaster(), ptr = new Map(); export { cur }; export const setAim = p => { aim = p; };
const REACHR = () => ex.reach + 1.5 * ex.K;
function pick(px, py) {
  v2.set(px / view.w * 2 - 1, 1 - py / view.h * 2); ray.setFromCamera(v2, camera); const o = ray.ray.origin, d = ray.ray.direction; if (seeing && ex.kind === 'man') { for (let k = 0; k < 500; k++) { const i = C.at(Math.floor((o.x - OX) / S), Math.floor(o.y / S), Math.floor((o.z - OZ) / S)); if (o.y < 0 || (i >= 0 && !holeAt(o.x, o.y, o.z))) break; o.addScaledVector(d, .1); } o.addScaledVector(d, -.05); }   // 透けている手前の壁を通り越して、その奥を選ぶ
  const tc = C.raycast(o, d, ex.kind === 'tank' ? 500 : 160), t0 = d.y < -.02 ? -o.y / d.y : 80;
  if (tc > 0) return { x: o.x + d.x * tc, y: o.y + d.y * tc, z: o.z + d.z * tc, kind: 'cell' }; const x = o.x + d.x * t0, z = o.z + d.z * t0; if (pit.dist(x, z) < .3) return { x, y: 0, z, kind: 'hopper' }; return { x: clamp(x, -LIMIT, LIMIT + D.xr), y: 0, z: clamp(z, -LIMIT, LIMIT), kind: 'ground' };
}
function aimAt(sx, sy, dig) {   // 画面の点 → 輪の位置。見えている面そのもの。狙いを勝手に変えない
  const p = pick(sx, sy); if (p.kind === 'hopper' && !dig) return p; const o = ray.ray.origin, r = ray.ray.direction, R = REACHR(), X = o.x - ex.x, Z = o.z - ex.z, d = Math.hypot(p.x - ex.x, p.z - ex.z), lo = .35 * ex.K;
  if (d <= R) return dig || p.kind === 'cell' ? { x: p.x, y: Math.max(p.y, lo), z: p.z, kind: 'cell' } : p;
  const a = r.x * r.x + r.z * r.z, h = X * r.x + Z * r.z, q = h * h - a * (X * X + Z * Z - R * R);   // 届かない先は、アームの届く端で止める
  if (q > 0) { const t = (-h + Math.sqrt(q)) / a, y = o.y + r.y * t; if (t > 0) return { x: o.x + r.x * t, y: clamp(y, lo, ex.reach * 1.2), z: o.z + r.z * t, kind: 'cell', far: true }; }
  const k = (R - .5 * ex.K) / d; return { x: ex.x + (p.x - ex.x) * k, y: lo, z: ex.z + (p.z - ex.z) * k, kind: 'cell', far: true };
}
const toScreen = (x, y, z) => { v3.set(x, y, z).project(camera); return [(v3.x + 1) / 2 * view.w, (1 - v3.y) / 2 * view.h]; };
export { toScreen };
export function setCursor(sx, sy) {   // 画面の点を通る視線が地面に当たる位置を覚える
  v2.set(clamp(sx, 6, view.w - 6) / view.w * 2 - 1, 1 - clamp(sy, 60, view.h - 6) / view.h * 2); ray.setFromCamera(v2, camera); const o = ray.ray.origin, d = ray.ray.direction, t = d.y < -.05 ? -o.y / d.y : 90; cur.x = o.x + d.x * t - ex.x; cur.z = o.z + d.z * t - ex.z;
}
// ショベルの腕: 指の動きがそのまま腕の動き。引く=手前へ寄せながら下ろす / 横=旋回 / 押す=前の建物の上まで持ち上げて伸ばす。当たった所は壊れる(env.smash)
function topAt(yaw, r0, r1) {   // その向きの r0〜r1 に立っている物の、いちばん高い所（K=1 の寸法）
  if (!C.standing) return 0; const K = ex.K, c = Math.cos(yaw), s = Math.sin(yaw), W = ex.B.hw * .8; let h = 0; for (let r = Math.min(r0, r1); r <= Math.max(r0, r1) + .01; r += .4) for (const w of [-W, 0, W]) { const a = Math.floor((ex.x + c * r * K + s * w + 24) / S), b = Math.floor((ex.z - s * r * K + c * w + 24) / S); for (let y = NY - 1; y >= 0 && (y + 1) * S > h; y--) if (C.at(a, y, b) >= 0) { h = (y + 1) * S; break; } } return h / K;
}
// パッドを倒した向き＝カメラから見た向き。その方角へ腕を持ってくる。倒した量＝伸ばす長さ、戻せば手前に引く
function armMove() {
  const R = ex.reachU, LOW = 1.91, first = !aim.a, a = aim.a || (aim.a = { yaw: ex.yaw, r: ex.r, y: ex.y }), [tx, ty] = stickV, l = Math.hypot(tx, ty), mag = clamp((l - .16) / .84, 0, 1), y0 = a.yaw, r0 = a.r;
  if (l > .16) { const c = Math.cos(view.yaw), s = Math.sin(view.yaw), to = Math.atan2(-(-s * tx + c * ty), c * tx + s * ty); if (Math.abs(wrap(to - a.yaw)) < 1.75 || mag > .42 || first && l > .3) a.yaw = to; }   // 引いて真ん中を少し越えただけでは、真後ろへ回さない
  let r = R.min + (R.max - R.min) * mag; aim.top = Math.max(aim.top || 0, mag); if (aim.grab) { if (r >= ex.r || mag < aim.top - .1) aim.grab = false; else r = ex.r; } a.r = clamp(r, R.min, R.max);   // 触り始めは今の長さのまま。追いつくか、引き始めたら、指に合わせる
  const dr = a.r - r0, dt = wrap(a.yaw - y0) * ex.r; aim.ax = (aim.ax || 0) * .7 + dt; aim.ay = (aim.ay || 0) * .7 + dr; aim.mv = G.t; aim.stall = 0; aim.m = Math.abs(aim.ay) < Math.abs(aim.ax) * .8 ? 'side' : aim.ay < 0 ? 'pull' : 'push'; if (aim.m === 'side') { if (a.y < LOW + .7) a.y = LOW; return; }
  if (aim.m === 'pull') a.y = topAt(a.yaw, Math.max(R.min, a.r - 1.6), ex.r + .6) > 0 ? Math.max(LOW, a.y + Math.min(0, dr) * 4) : LOW; else { const h = topAt(a.yaw, ex.r, a.r + .8); a.y = h > .7 ? h + 1.2 : LOW + 1.4; }
}
function moveCursor(dx, dy) {
  if (!aim) return; if (ex.kind === 'exc') { aim.go = (aim.go || 0) + Math.hypot(dx, dy); if (aim.go > 6) armMove(); return; } let [x, y] = toScreen(ex.x + cur.x, 0, ex.z + cur.z); if (cur.p && cur.p.far) [x, y] = toScreen(cur.p.x, cur.p.y, cur.p.z);   // 届かない先まで行っていたら、見えている輪の所から動かす
  const [a] = toScreen(ex.x, 0, ex.z), [b] = toScreen(ex.x + Math.cos(view.yaw) * REACHR(), 0, ex.z - Math.sin(view.yaw) * REACHR()), g = clamp(Math.abs(b - a) / 80, 1, 2.6);   // 親指を少し動かせば届く範囲の端まで行く
  // 指を手前に引いたら、輪は（画面の真下でなく）重機のほうへ寄る。斜めの所からでも真っすぐ引ける
  { const [mx, my] = toScreen(ex.x, 0, ex.z), ux = (mx - x) * .8, uy = (my - y) * .8 + Math.hypot(mx - x, my - y) * .2, l = Math.hypot(ux, uy); if (l > 1 && uy > 0) { const p = ux / l, q = uy / l;[dx, dy] = [dx * q + dy * p, dy * q - dx * p]; } }
  // 向き: 重機のほうへ引く=pull(大きく削る・掻き集める) / 横=side(振り抜く) / 押し出す=push(壊さずに構え直す。床や屋根の上なら叩きつけ=slam)
  aim.ax = (aim.ax || 0) * .7 + dx; aim.ay = (aim.ay || 0) * .7 + dy; const [mx, my] = toScreen(ex.x, 0, ex.z), al = Math.hypot(aim.ax, aim.ay) || 1, ml = Math.hypot(mx - x, my - y) || 1, pl = Math.max(aim.ay / al, (aim.ax * (mx - x) + aim.ay * (my - y)) / al / ml); cur.m = pl > .35 ? 'pull' : pl > -.35 ? 'side' : 'push'; aim.mv = G.t;
  if (ex.kind === 'crn') { setCursor(x + dx * g, y + dy * g); return; }
  // なぞった道すじを細かくたどり、建物の面に沿って一定の間隔で「ここを削る」点を置く。足元まで来たら止める
  const K = ex.K, near = q => Math.hypot(q.x - ex.x, q.z - ex.z) < (ex.mode === 'open' ? 4.7 : 3.7) * K, n = Math.max(1, Math.ceil(Math.hypot(dx, dy) * g / 3)), open = ex.mode === 'open'; if (!aim.last) aim.last = cur.p || aimAt(x, y);
  for (let i = 1; i <= n; i++) {
    const X = clamp(x + dx * g * i / n, 6, view.w - 6), Y = clamp(y + dy * g * i / n, 60, view.h - 6), q = aimAt(X, Y, aim.dig), l = aim.last; if (cur.m === 'pull' && near(q)) break; setCursor(X, Y); if (!open) continue; if (q.kind === 'cell' && !q.far) aim.dig = true; if (Math.hypot(q.x - l.x, q.y - l.y, q.z - l.z) < .45 * Math.max(.6, K)) continue;
    aim.last = q; if (!aim.dig) continue; let m = cur.m; if (m === 'push') { const a2 = Math.floor((q.x + 24) / S), b2 = Math.floor(q.y / S - .15), c2 = Math.floor((q.z + 24) / S); if (q.y > 1.4 * K && C.at(a2, b2, c2) >= 0 && C.at(a2, b2 + 1, c2) < 0 && q.y - b2 * S > S * .8) m = 'slam'; else continue; }
    ex.path.push({ x: q.x, y: q.y, z: q.z, kind: 'cell', t: 0, m }); if (ex.path.length > 40) ex.path.shift();
  }
}
// 触れていない間は、輪をいつもバケット（鉄球）の所に置く。だから触れても腕は動かず、動かした分だけ動く
function syncCursor() {
  const P = ex.pose, Tp = ex.tip(), K = ex.K, Sc = ex.kind === 'crn' || (ex.mode === 'open' && Tp[1] > 1.6 * K) ? toScreen(...Tp) : toScreen(P.x, 0, P.z);
  if (cur.p) { const q = toScreen(cur.p.x, cur.p.y, cur.p.z); if (Math.hypot(q[0] - Sc[0], q[1] - Sc[1]) < 26) return; } setCursor(Sc[0], Sc[1]); cur.p = aimAt(clamp(Sc[0], 4, view.w - 4), clamp(Sc[1], 4, view.h - 4));
}
let curN = 0, farN = 0;
export function track() {   // アームを輪の所へ動かす。壊すのは、なぞった時だけ（moveCursor）
  if (pid !== null && padBox.hidden) padUp(); drillPad(); cur.on = false; const E = ex.kind === 'exc', Cn = ex.kind === 'crn'; if (!E && !Cn) { input.target = null; return; }
  if (G.auto) { if (ex.mode !== 'closed') G.auto = false; else { input.target = spot(); return; } }
  if (E && !(aim && aim.raw)) {   // 示した所に着いたら、または行き詰まったら止める。指を動かすまで、もう動かない
    const a = aim && aim.a, q = a ? G.t - aim.mv : 9; if (a && q > .12) aim.stall = ex.speed < .4 ? (aim.stall || 0) + 1 : 0; if (!a || q > 2.5 || aim.stall > 8 || (q > .1 && Math.hypot(wrap(a.yaw - ex.yaw) * ex.r, a.r - ex.r) < .2)) { if (pid === null) aim = null; else if (aim) aim.a = null; input.target = null; ex.path.length = 0; return; }
    input.target = { kind: 'arm', m: aim.m, yaw: a.yaw, r: a.r, y: a.y, x: ex.pose.x, z: ex.pose.z }; return;
  }
  if (aim && aim.raw) cur.p = aim.p; else if (aim || !cur.p || curN++ % 4 === 0) { const q = toScreen(ex.x + cur.x, 0, ex.z + cur.z); cur.p = aimAt(clamp(q[0], 4, view.w - 4), clamp(q[1], 4, view.h - 4), aim && aim.dig); }
  cur.on = true; const live = aim && (aim.raw || G.t - aim.mv < .13); if (!live) { input.target = null; if (E) ex.path.length = 0; if (!aim) syncCursor(); return; }   // 指が動いている間だけ
  if (cur.p.far && !aim.raw) { if (++farN === 50 && G.t - farT > 15) { farT = G.t; emit('say', 'ここからは届きません。<b>左の走行</b>で近づいてください', 3); } } else farN = 0;
  input.target = cur.p.kind === 'hopper' && ex.mode !== 'open' ? spot() : aim.raw ? { ...cur.p } : { ...cur.p, m: cur.m };
}
const spot = () => { const m = Math.min(1.5, pit.hx - .6) * hf(); return { x: clamp(ex.x, pit.x - pit.hx + m, pit.x + pit.hx - m), y: 0, z: clamp(ex.z, pit.z - pit.hz + m, pit.z + pit.hz - m), kind: 'hopper' }; };
export function canDump() { if (ex.kind === 'car' || ex.hands) return pit.dist(ex.pose.x, ex.pose.z) < 1.1 || !!(env.line && env.line.near(ex.pose.x, ex.pose.z, 1.5 * ex.K)); if (ex.kind === 'exc') { const t = spot(), d = Math.hypot(t.x - ex.x, t.z - ex.z); return d < ex.reach - .05 && d > 3.2 * ex.K; } const P = ex.pose; return pit.dist(P.x + .5 * ex.K * P.dx, P.z + .5 * ex.K * P.dz) < -.25 * hf(); }

// ---------- 指の操作。固定のパッド=アーム、それ以外の画面=カメラ（大槌はタップで殴る）----------
const pad = $('pad'), padBox = $('arm'); let pid = null, px0 = 0, py0 = 0, pcx = 0, pcy = 0, tapN = 0;
padBox.addEventListener('pointerdown', e => {
  e.preventDefault(); if (pid !== null) padUp(); snd.start(); pid = e.pointerId;   // 前の指が離れた合図を取りこぼしていても、新しい指で必ずやり直せる
  try { padBox.setPointerCapture(pid); } catch (_) { } const r = padBox.getBoundingClientRect(); pcx = r.left + r.width / 2; pcy = r.top + r.height / 2; px0 = e.clientX; py0 = e.clientY;
  aim = { id: pid, mv: aim && aim.a ? aim.mv : -9, a: aim && aim.a, m: aim && aim.m, grab: true };   // 続けて振った時は、前の動きの先から足していく
  if (ex.kind === 'exc') ex.planted = false; G.auto = false; padBox.classList.add('on'); knobTo(e);
});
let stickV = [0, 0];
function knobTo(e) { let x = e.clientX - pcx, y = e.clientY - pcy; { const R = padBox.offsetWidth * .5, k = Math.max(R, Math.hypot(x, y)); stickV = [x / k, y / k]; } const m = padBox.offsetWidth * .32, l = Math.hypot(x, y); tilt = l > 12 ? [x / l, y / l] : null; if (l > m) { x *= m / l; y *= m / l; } pad.style.transform = `translate(${x}px,${y}px)`; }
padBox.addEventListener('pointermove', e => {   // 指はパッドの外へ出てもよい。動かした分だけ動く
  if (e.pointerId !== pid) return; const dx = e.clientX - px0, dy = e.clientY - py0; px0 = e.clientX; py0 = e.clientY; knobTo(e); if (!aim) return;
  if (ex.kind === 'exc' || ex.kind === 'crn') moveCursor(dx, dy);
});
// 電動ハンマー: パッドを倒した方角（カメラから見た向き）へ体ごと向き、倒している間、前の壁を近い所から砕く
let tilt = null, sweep = 0;
function drillPad() {
  if (ex.kind !== 'man') return; if (!tilt || ex.tool !== 'drill' || ex.push || G.off || G.done) { ex.face = null; return; }
  const c = Math.cos(view.yaw), s = Math.sin(view.yaw), X = c * tilt[0] + s * tilt[1], Z = -s * tilt[0] + c * tilt[1]; ex.face = Math.atan2(-Z, X); if (Math.abs(wrap(ex.face - ex.yaw)) > .5) return;
  const P = ex.pose, K = ex.K; let b = null, bd = 1e9; for (let h = .3; h < 2.36; h += .3) for (let w = -.9; w < 1; w += .3) for (let f = .3; f < 3.4; f += .16) { const x = ex.x + (P.dx * f + P.sx * w) * K, z = ex.z + (P.dz * f + P.sz * w) * K; if (C.at(Math.floor((x + 24) / S), Math.floor((h * K + (ex.gy || 0)) / S), Math.floor((z + 24) / S)) < 0) continue; const d = f + Math.abs(h - ex.cur[0]) * .25 + Math.abs(w - ex.cur[1]) * .25 + Math.abs(w) * .15; if (d < bd) { bd = d; b = [h, w]; } break; }
  if (b && bd > 1.5) { ex.x += P.dx * 1.6 * K / 60; ex.z += P.dz * 1.6 * K / 60; }   // 届かない分は、壁へにじり寄る
  if (b) ex.drillAt(b[0], b[1]); else { sweep += .06; ex.drillAt(1.2, Math.sin(sweep) * .3); }
}
function padUp() { tilt = null; if (pid === null) return; pid = null; if (!(aim && aim.a && ex.kind === 'exc')) aim = null;   // ショベルは、指で示した所まで動き切ってから止まる(track)
  input.lift = 0; pad.style.transform = ''; padBox.classList.remove('on'); }
for (const t of ['pointerup', 'pointercancel', 'lostpointercapture']) padBox.addEventListener(t, e => { if (e.pointerId === pid) padUp(); });
// iPhoneは「指が離れた」合図(pointerup)が届かないことがある。画面に残っている指を数え、パッドの指がもう無ければ必ず戻す
for (const t of ['touchstart', 'touchend', 'touchcancel']) addEventListener(t, e => { if (pid !== null && ![...e.touches].some(q => q.target === padBox || padBox.contains(q.target))) padUp(); }, { capture: true, passive: true });
document.addEventListener('visibilitychange', () => { if (document.hidden) padUp(); });
export const touchIn = {
  down(e) { ptr.set(e.pointerId, { x: e.clientX, y: e.clientY, far: 0, t: performance.now() }); if (ptr.size > 1) for (const p of ptr.values()) p.far = 99; },
  move(e) {
    const p = ptr.get(e.pointerId); if (!p) return; const dx = e.clientX - p.x, dy = e.clientY - p.y;
    if (ptr.size >= 2) {   // 2本指: 広げる・縮めるだけ（作者の指定。回さない）
      const o = [...ptr.entries()].find(q => q[0] !== e.pointerId)[1], l0 = Math.hypot(p.x - o.x, p.y - o.y); p.x = e.clientX; p.y = e.clientY; const l1 = Math.max(20, Math.hypot(p.x - o.x, p.y - o.y)); view.zoom = clamp(view.zoom * Math.max(20, l0) / l1, .25, 1.6); saveZoom(); return;
    }
    p.x = e.clientX; p.y = e.clientY; p.far += Math.hypot(dx, dy); if (p.far < 10) return;   // タップの小さなぶれでは回さない
    view.yaw = wrap(view.yaw - dx * .0062); view.tilt = clamp(view.tilt + dy * .004, -1.38, .95); G.looked = (G.looked || 0) + Math.abs(dx); saveZoom();
  },
  up(e) { const p = ptr.get(e.pointerId); ptr.delete(e.pointerId); if (G.hold) return; if (!p || e.type === 'pointercancel' || p.far >= 10 || performance.now() - p.t > 400 || ex.kind !== 'man' || G.off || G.done) return; if (chestNear()) { openChest(); return; } if (ex.push) return; if (ex.tool === 'hammer') hitTap(e.clientX, e.clientY); else { faceTap(e.clientX, e.clientY); ex.jab = .25; } },
  trim(n) { while (ptr.size > n) ptr.delete(ptr.keys().next().value); }, clear() { ptr.clear(); padUp(); }, get n() { return ptr.size + (pid === null ? 0 : 1); },
};
// 大槌: タップした所の高さに合わせて、振り方を選ぶ
function hitTap(x, y) { const p = faceTap(x, y), h = p.kind === 'cell' ? (p.y - (ex.gy || 0)) / ex.K : 1; ex.swing(h > 1.6 ? 'up' : h < .7 ? 'down' : tapN++ & 1 ? 'left' : 'right'); }
function faceTap(x, y) { const p = pick(x, y), d = Math.hypot(p.x - ex.x, p.z - ex.z); if (p.kind === 'cell' && d < 3 * ex.K && d > .2) ex.yaw = ex.track = Math.atan2(-(p.z - ex.z), p.x - ex.x); return p; }
// ---------- 主塔の屋上の宝箱。近づいてタップか「開ける」で開く。開けている間は動けない（作者の指定） ----------
let box = null, boxAt = null, boxT = -1; const boxK = () => scaleOf('hammer', G.u);
export const notes = () => A.notes;
export const chestNear = () => boxAt && !SV.chest && !G.hold && ex.kind === 'man' && !G.off && Math.hypot(ex.x - boxAt.x, ex.z - boxAt.z) < 2.3 * ex.K && Math.abs((ex.gy || 0) - boxAt.y) < .6 * ex.K;
function openChest() { G.hold = true; boxT = 0; ex.yaw = ex.track = Math.atan2(-(boxAt.z - ex.z), boxAt.x - ex.x); SV.chest = 1; SV.own.tank = SV.own.tank ?? 0; touch(); snd.metal(.6); snd.clank(); buzz(30); }
export const release = () => { G.hold = false; };
export const tankPlan = () => { const t = made.tank || new Tank(M, {}), y = [t.yaw, t.track, t.el]; t.yaw = t.track = t.el = 0; t.updateModel(0); const r = blueprint(t.root); [t.yaw, t.track, t.el] = y; return r; };
export function toRoof() { const q = (C.stairs || []).filter(q => q.bi === 0).sort((a, b) => b.s1 - a.s1)[0]; if (!q) return; setTool('hammer', true); const a = q.L + .6, w = q.lw / 2; ex.x = OX + (q.x + SX[q.r] * a - SZ[q.r] * w) * S; ex.z = OZ + (q.z + SZ[q.r] * a + SX[q.r] * w) * S; ex.gy = q.y1 * S; ex.vy = 0; ex.vx = ex.vz = 0; view.gy = undefined; if (A.chest) view.yaw = Math.atan2(ex.x - A.chest.x, ex.z - A.chest.z); ex.syncPose(); copyPose(ex.prev, ex.pose); camF.set(1e9, 0, 0); }   // 確認用
function chestStep(dt) {   // 下の床が壊れるか、高さが変わったら消える
  const q = A.chest && !G.done && stands(C, A.chest) ? A.chest : null; if (!q) { if (boxAt && box && box.root.visible && A.chest) for (let k = 0; k < 6; k++) dust.add(boxAt.x + rand(-.1, .1), boxAt.y + .05, boxAt.z + rand(-.1, .1), .25, .5, 1.2, rand(-.2, .2), .2, rand(-.2, .2)); boxAt = null; if (box) box.root.visible = false; }
  else { const K = boxK(); if (!box) { box = chestModel(M); scene.add(box.root); } if (boxAt !== q) { boxAt = q; box.root.position.set(q.x, q.y, q.z); box.root.rotation.y = q.yaw; box.root.scale.setScalar(K); box.lid.rotation.x = SV.chest && boxT < 0 ? -1.9 : 0; } box.root.visible = true; const g = box.glow.material.uniforms.k; g.value += ((SV.chest ? (boxT >= 0 && G.hold ? 1.1 : 0) : .34 + Math.sin(G.t * 2) * .08) - g.value) * .06; box.glow.visible = g.value > .01;
    if (ex.kind === 'man' && Math.abs((ex.gy || 0) - q.y) < .5 * K) { const dx = ex.x - q.x, dz = ex.z - q.z, d = Math.hypot(dx, dz) || 1, R = 1.0 * K; if (d < R) { ex.x = q.x + dx / d * R; ex.z = q.z + dz / d * R; } } }
  if (boxT >= 0 && G.hold) { const t0 = boxT; boxT += dt; const t = clamp((boxT - .15) / .85, 0, 1); if (box) box.lid.rotation.x = -1.9 * (1 - (1 - t) ** 3); if (t0 < .5 && boxT >= .5) snd.fanfare(); if (t0 < 1.35 && boxT >= 1.35) emit('chest'); }
}
export function action() {
  if (G.hold) return; if (chestNear()) { openChest(); return; }
  if (ex.hands && (ex.held || ex.mode !== 'open')) { ex.dump(); return; }   // 抱えている間は、まず下ろす
  if (ex.kind === 'tank') { if (!G.done) ex.fire(); return; }
  if (ex.kind === 'man') { ex.mode = 'open'; ex.wait = null; ex.setPush(!ex.push); refit(); snd.clank(); emit('push', ex.push); }
  else if (ex.kind === 'car') { if (G.load.n && ex.mode === 'open') { ex.dump(); snd.clank(); } }
  else if (ex.kind === 'exc' || ex.kind === 'ldr') { const over = ex.kind === 'ldr' && canDump(); if (ex.mode === 'open' && !(over && G.load.n > 3)) { ex.scoop(); snd.clank(); } else if (ex.mode !== 'dump') { if (ex.kind === 'exc' && canDump() && pit.dist(ex.pose.x, ex.pose.z) > -.5 * hf()) { G.auto = true; aim = null; } else { ex.dump(); snd.clank(); } } }   // 投入: ショベルは腕を回収口の上まで回してからあける
}

// ---------- 1ステップ ----------
let frame = 0, scrapeA = 0, armA = 0, impA = 0;
// 押している間、押し板の脇からこぼれる分を内側へ寄せる。残りわずかになったら寄せる範囲を広げ、散らばった破片まで集めきれるようにする
function gather(m, fin) {
  const B = m.B, K = m.K, P = m.pose, hw = B.hw; if (!hw || m.vel < .4 || m.rev || (m.kind === 'ldr' && (m.mode !== 'open' || m.y > .7))) return; const W = fin ? hw + 5.4 : hw + .8 * K, A = fin ? 6.5 : 2.4 * K;
  for (let i = 0; i < D.hi; i++) { if (!D.alive[i] || D.held[i] || D.y[i] > .7 || D.inB[i]) continue; const dx = D.x[i] - P.x, dz = D.z[i] - P.z, w = dx * P.sx + dz * P.sz, aw = Math.abs(w); if (aw > W || (!fin && aw < hw * .92)) continue; const a = dx * P.dx + dz * P.dz; if (a < -.4 || a > A) continue; const v = aw > hw * .8 ? -Math.sign(w) * (fin ? 5 : 2.2) : 0, f = aw > hw * .95 ? Math.min(fin ? 5.5 : 2.8, m.vel) : 0; D.wake(i); D.still[i] = 0; D.vx[i] = P.sx * v + P.dx * f; D.vz[i] = P.sz * v + P.dz * f; }
}
// 自動回収車: 瓦礫の濃い所へ向かい、ためて、回収口か、回収口へ続くコンベアの近い方へ運ぶ
const around1 = m => { for (let i = 0; i < D.hi; i++) if (D.alive[i] && (D.inB[i] === m.id || (!D.held[i] && D.y[i] < 1.5 && Math.hypot(D.x[i] - m.pose.x, D.z[i] - m.pose.z) < m.B.hw + 1.1 * m.K + 1 && !(env.line && env.line.on(D.x[i], D.z[i]))))) return true; return false; };
function beltFor(m) { const g = env.line && env.line.goal && env.line.goal(m.pose.x, m.pose.z); return g && g.d < Math.max(0, pit.dist(m.x, m.z)) ? g : null; }
const heat = new Float32Array(12 * 72);
function think(m, dt) {
  const A = m.ai, I = m.inp.move; A.t += dt; const go = (x, z, s = 1) => { const dx = x - m.x, dz = z - m.z, d = Math.hypot(dx, dz) || 1, f = Math.min(1, d / 1.2) * s; I.x = dx / d * f; I.z = dz / d * f; return d; }; if (m.vel < .25 && A.s !== 3) A.st = (A.st || 0) + dt; else A.st = 0;
  m.inp.lift = m.mode === 'open' && env.line && env.line.on(m.pose.x, m.pose.z) ? 1 : 0;   // コンベアをまたぐ時は、載っている瓦礫をすくわないようにバケットを上げる
  if (A.s === 0) {   // 行き先を選ぶ
    const HW = 12 + Math.ceil(D.xr / 3.15); heat.fill(0); for (let i = 0; i < D.hi; i++) if (D.alive[i] && D.y[i] < 1.4 && !D.inB[i] && !D.held[i] && !(env.line && env.line.on(D.x[i], D.z[i]))) { const a = (D.x[i] + 18.9) / 3.15 | 0, b = (D.z[i] + 18.9) / 3.15 | 0; if (a >= 0 && b >= 0 && a < HW && b < 12) heat[a + b * HW]++; } let best = -1, bv = 0; for (let b = 0; b < 12; b++) for (let a = 0; a < HW; a++) { const x = -18.9 + (a + .5) * 3.15, z = -18.9 + (b + .5) * 3.15; let h = heat[a + b * HW]; if (!h) continue; near2.length = 0; if (C.standing && C.near(x, 1, z, 1.5, near2).length > 6) h *= .06; const v = h / (6 + Math.hypot(x - m.x, z - m.z)) * rand(.6, 1.1) * (A.bad === a + b * HW ? .1 : 1); if (v > bv) { bv = v; best = a + b * HW; } }
    if (best < 0) { I.x = I.z = 0; if (A.t > 1) A.t = 0; return; } A.k = best; A.x = -18.9 + (best % HW + .5) * 3.15; A.z = -18.9 + ((best / HW | 0) + .5) * 3.15; A.s = 1; A.t = 0;
  } else if (A.s === 1) {   // 着いたら、バケットのまわりの瓦礫をまとめてすくう（heapUp）。まわりに何も無ければ次へ
    const d = Math.min(go(A.x, A.z), Math.hypot(A.x - m.pose.x, A.z - m.pose.z)), full = D.load(m.pose, m.B, m.id).n > m.B.cap * .55; if (full || A.t > 11 || A.st > .9 || d < 1) { A.bad = A.k; if (around1(m)) { A.s = 2; m.scoop(); } else A.s = A.st > .9 ? 4 : 0; A.t = 0; A.st = 0; } }
  else if (A.s === 2 && !A.pit && (A.to || (A.to = beltFor(m)))) {   // 近くに回収口まで続くコンベアがあれば、そこへあける。通れなければ回収口へ
    const T = A.to, P = m.pose, d = Math.hypot(T.x - P.x, T.z - P.z); go(T.x, T.z, clamp(d / (1.6 * m.K), .25, 1)); const face = ((T.x - m.x) * P.dx + (T.z - m.z) * P.dz) / (Math.hypot(T.x - m.x, T.z - m.z) || 1); if (d < .75 + .3 * m.K && face > .8) { m.dump(); A.s = 3; A.t = 0; } else if (A.t > 9 || A.st > 1.3 || (d < 1.2 * m.K && face < 0)) { A.pit = true; A.to = null; A.t = 0; } }
  else if (A.s === 2) { const sx = pit.x - pit.hx - 4.6 * m.K, far = m.x > pit.x - pit.hx - 2.5 * m.K && pit.dist(m.x, m.z) > 1.5; if (far && Math.abs(m.z - pit.z) < pit.hz + 3 * m.K) go(m.x, pit.z + (m.z > pit.z ? 1 : -1) * (pit.hz + 4.5 * m.K)); else if (Math.abs(m.z - pit.z) > 1.2 || m.x < sx - 1.5) { if (go(sx, pit.z) < 1.3) A.near = 1; } if (Math.abs(m.z - pit.z) < 1.5 && m.x < pit.x && m.x > sx - 2.5) { go(pit.x, pit.z, .8); if (pit.dist(m.pose.x + m.pose.dx * .6 * m.K, m.pose.z + m.pose.dz * .6 * m.K) < -.5 || (m.vel < .1 && A.t > 1 && pit.dist(m.pose.x, m.pose.z) < 0)) { m.dump(); A.s = 3; A.t = 0; } } if (A.t > (D.xr ? 14 + Math.abs(pit.x - m.x) : 14)) { m.dump(); A.s = 3; A.t = 0; } }
  else if (A.s === 3) { I.x = I.z = 0; if (A.t > 1.9) { A.s = 4; A.t = 0; A.to = null; A.pit = false; } } else { const a = m.yaw; I.x = -Math.cos(a) * .8; I.z = Math.sin(a) * .8; if (A.t > .9) { A.s = 0; A.t = 1; } }
}
// ---------- 荷台へ積む。瓦礫が弧を描いて飛び、置き場所に収まる ----------
function toss(m, i, to, hide) { if (!D.grab(i, m.pose, m.id)) return; m.fly.push({ i, t: 0, s: [D.hx[i], D.hy[i], D.hz[i]], e: to, hide }); m.held = true; }
function carrying(m, dt) {
  if (m.fly && m.fly.length) { const F = m.fly; for (let k = F.length - 1; k >= 0; k--) { const f = F[k]; if (D.held[f.i] !== m.id) { F.splice(k, 1); continue; } f.t = Math.min(1, f.t + dt * (f.hide ? 3.4 : 2.7)); const t = f.t, u = f.hide ? t * t : t, h = f.hide ? .3 : 1.1 * m.K; D.hx[f.i] = f.s[0] + (f.e[0] - f.s[0]) * u; D.hy[f.i] = f.s[1] + (f.e[1] - f.s[1]) * u + Math.sin(t * Math.PI) * h; D.hz[f.i] = f.s[2] + (f.e[2] - f.s[2]) * u; if (t >= 1) { if (f.hide) D.hid[f.i] = 1; F.splice(k, 1); } } D.carry(m.pose, m.id); rubbleDirty = true; }
  if ((m.kind !== 'car' && !m.hands) || m.mode !== 'open' || G.off || G.done) return; if (!m.wait) m.left = null; const b = m.bed, K = m.K; let n = m.num = m.held ? m.num || 0 : 0; if (n >= m.cap) return; m.q = Math.min(6, (m.q || 0) + b.rate * dt * Math.max(1, K / hf())); if (m.q < 1) return;
  const P = m.pose, R = b.R * K, fx = P.x + P.dx * (b.tank ? .6 : .1) * K, fz = P.z + P.dz * (b.tank ? .6 : .1) * K, c = []; for (let i = 0; i < D.hi; i++) { if (!D.alive[i] || D.held[i] || D.y[i] < (m.gy || 0) - .05 - (m.gy ? .3 * K : 0) || D.y[i] > (m.gy || 0) + 2.4 * K + .5 || (b.small && D.r[i] > b.small) || pit.guide[i] || (m.left && m.left.has(i))) continue; const dx = D.x[i] - fx, dz = D.z[i] - fz, d = dx * dx + dz * dz; if (d > R * R || (b.tank && dx * P.dx + dz * P.dz < -.4 * R) || pit.dist(D.x[i], D.z[i]) < .2 || (env.line && env.line.on(D.x[i], D.z[i]))) continue; c.push([d + D.y[i] * -.6, i]); }
  if (!c.length) { m.q = Math.min(m.q, 1); return; } c.sort((p, q) => p[0] - q[0]); let got = 0; for (const [, i] of c) { if (m.q < 1 || n >= m.cap) break; m.q--; D.wakeRegion(D.x[i], D.y[i] + .4, D.z[i], .8); toss(m, i, b.tank ? [.25 * K, -.35 * K, 0] : m.slot(n), b.tank); n++; got++; } m.num = n; if (got) { if (b.tank) snd.suck(); else snd.gulp(.12); if (Math.random() < .3) dust.add(fx, .3, fz, rand(.6, 1.2) * K, .25, .9, 0, .3, 0); } if (n >= m.cap) { if (m.hands) snd.tick(); else { snd.register(); emit('say', '<b>満載</b>です。回収口かコンベアの前で<b>投入</b>', 4); } }
}
// グラップル: バケットの周りの瓦礫をまとめてつかむ。大きい物から
function clutch(m) { const P = m.pose, K = m.K, cx = P.x + .4 * K * P.dx, cz = P.z + .4 * K * P.dz, R = 2.7 * K, c = []; for (let i = 0; i < D.hi; i++) if (D.alive[i] && !D.held[i] && D.y[i] < P.y + .6 * K && D.y[i] > -.05) { const d = Math.hypot(D.x[i] - cx, D.z[i] - cz); if (d < R) c.push([d - D.r[i] * 6 - (MAT_OF[D.shape[i]] >= 3 ? 2 : 0), i]); } c.sort((a, b) => a[0] - b[0]); const n = Math.min(c.length, Math.round(110 * (K / hf()) ** 2)); for (let k = 0; k < n; k++) { const a = k * 2.4, q = Math.cbrt((k + .5) / Math.max(20, n)) * 1.15 * K, v = 1 - 2 * ((k * .618) % 1), s = Math.sqrt(1 - v * v); toss(m, c[k][1], [.45 * K + Math.cos(a) * s * q, -1.0 * K + v * q * .8, Math.sin(a) * s * q]); } if (n) snd.metal(.7); }
// 「すくう」: バケットに入りきらない周りの瓦礫も、山盛りに載せる。小さい重機でも人より運べるように（個数は大きさで決まる）
export const fillOf = m => m.kind === 'exc' && !m.o.grab ? Math.round(64 * (m.K / hf()) ** 1.5) : m.kind === 'ldr' ? Math.round(80 * (m.K / hf()) ** 1.5) : m.B.cap;
function heapUp(m) {
  if (m.kind !== 'exc' && m.kind !== 'ldr') return; const P = m.pose, K = m.K, B = m.B, cx = B.cx, cy = B.cy, gx = P.x + cx * P.cc * P.dx, gz = P.z + cx * P.cc * P.dz, R = B.hw + 1.1 * K + 1.3, c = []; let n = 0; for (let i = 0; i < D.hi; i++) { if (!D.alive[i]) continue; if (D.held[i] === m.id) { n++; continue; } if (D.held[i] || pit.guide[i] || D.y[i] < -.05 || D.y[i] > P.y + .6 * K + (m.ai ? .8 : 0) || (m.ai && env.line && env.line.on(D.x[i], D.z[i]))) continue; const d = Math.hypot(D.x[i] - gx, D.z[i] - gz); if (d < R) c.push([d, i]); }
  c.sort((a, b) => a[0] - b[0]); const lim = fillOf(m) * (m.ai ? .5 : 1) - n; m.o.fillN = 1; for (let k = 0; k < c.length && k < lim; k++) { const a = (n + k) * 2.4, q = Math.sqrt(((n + k) * .618) % 1); toss(m, c[k][1], [cx + Math.cos(a) * q * .55 * K, cy + (.2 + (1 - q) * .5) * K, Math.sin(a) * q * B.hw * .85], n + k > 26 * Math.max(1, (K / hf()) ** 2)); }
}
const st0 = { v: null }; export const stickIn = st0;
export function step() {
  const dt = 1 / 60; frame++; G.t += dt; const fleet = fleetOf();
  let [x, y] = st0.v || [0, 0]; if (input.test) [x, y] = input.test; input.stick.x = x; input.stick.y = y; { const c = Math.cos(view.yaw), s = Math.sin(view.yaw); input.move.x = c * x + s * y; input.move.z = -s * x + c * y; }   // 画面で倒した向き = 地面を動く向き
  chestStep(dt); if (G.hold || (ex.hands ? ex.mode === 'dump' && ex.modeT < .8 : ex.kind === 'car' ? ex.mode !== 'open' : ex.mode === 'dump' && ex.modeT < 1.2)) input.move.x = input.move.z = ex.vx = ex.vz = 0;   // 投入している間は足を止める（動くとこぼれる）
  if (ex.kind === 'tank') { ex.aimYaw = Math.atan2(Math.cos(view.yaw), -Math.sin(view.yaw)); ex.aimEl = clamp(.12 - view.tilt * .75, -.1, 1.3); }
  for (const m of fleet) {
    if (m !== ex) { think(m, dt); m.drag = .2; } else { m.drag = clamp(D.stat.bucketTouch / (m.B.cap * 1.8 + 20), 0, 1) * (m.mode === 'open' ? .8 : .5) * (m.kind === 'doz' ? .5 : 1); m.loadN = G.load.n; }
    if (G.done && m !== ex) continue; m.update(dt, m === ex ? input : m.inp, env);
    carrying(m, dt);
    if (!m.held && m.settle > .2) { m.held = true; if (m.o.grab) clutch(m); D.hold(m.prev, m.B, m.id, Math.min(1.2, m.B.up)); if (m === ex) { if (!m.o.grab) heapUp(m); G.load = D.load(m.pose, m.B, m.id); if (G.load.n > 8) snd.gulp(clamp(G.load.n / m.B.cap, .2, .8)); } else if (m.ai) heapUp(m); }
    else if (m.held && m.mode === 'dump') { m.held = false; m.wait = [m.x, m.z]; m.left = new Set(); for (let i = 0; i < D.hi; i++) if (D.held[i] === m.id) m.left.add(i); if (m.ai && m.ai.to) { let n = 0; for (let i = 0; i < D.hi; i++) if (D.alive[i] && (D.held[i] === m.id || D.inB[i] === m.id)) env.line.feed(i, m.ai.to, n++); } if (pit.dist(m.pose.x, m.pose.z) < 1) for (let i = 0; i < D.hi; i++) if (D.held[i] === m.id) pit.guide[i] = 1; if (m.kind === 'car' || m.hands) { for (let i = 0; i < D.hi; i++) if (D.held[i] === m.id) D.hid[i] = 0; m.fly.length = 0; const v = 2.4 * m.K, q = m.pose; if (!m.hands && (hf() === 1 || pit.dist(q.x, q.z) > 1.15)) D.release(m.id, q.dx * v, .4, q.dz * v); else if (pit.dist(q.x, q.z) < 1.15) { for (let i = 0; i < D.hi; i++) if (D.held[i] === m.id) pit.guide[i] = 1; const s = spot(), T = .5; D.release(m.id, (s.x - q.x) / T, hf() < 1 ? 2.3 : .9, (s.z - q.z) / T); } else D.release(m.id, q.dx * .8, 0, q.dz * .8); } else { if (m.o.fillN) for (let i = 0; i < D.hi; i++) if (D.held[i] === m.id) D.hid[i] = 0; D.release(m.id, 0, 0, 0); } }   // 回収口の上であけた分は、残らず穴へ
    if (m.mode === 'dump' && m.modeT > .95) { if (pit.dist(m.pose.x, m.pose.z) < 1) for (let i = 0; i < D.hi; i++) if (D.alive[i] && D.inB[i] === m.id) pit.guide[i] = 1; D.purge(m.id); }   // つかえて残った分も、必ず落とす
    gather(m, G.finish);
  }
  if (G.done) { pit.active = Math.max(0, pit.active - dt * 1.5); stage.flow = 0; stage.truckMoving = false; }   // 終わった敷地では回収口が動かないので、砕く音もここで止める
  if (G.auto && ex.kind === 'exc' && ex.mode === 'closed' && ex.stage === 1 && ex.c > 1.2 && pit.dist(ex.pose.x, ex.pose.z) < -.6 * hf() && Math.abs(ex.vyaw) < .25) { ex.dump(); G.auto = false; snd.clank(); }
  if (G.shut > 0 && (G.shut -= dt) <= 0 && G.done) { stage.cutGround(false); for (const m of autos) scene.remove(m.root); refit(); for (let k = 0; k < 14; k++) dust.add(pit.x + rand(-3, 3), .3, pit.z + rand(-3, 3), rand(1.4, 2.6), .5, 1.8, rand(-1, 1), .3, rand(-1, 1)); }
  ground_(); travel(); for (const b of bodies) b.sync(); if (frame % 5 === 0) D.updateHeight(); C.update(dt, D, bodies); pit.queue.length = 0; if (C.stairs.length && frame % 3 === 0) checkStairs(); if (env.line) env.line.step(dt); D.step(env); collect(dt); effects(dt); if (frame % (D.xr ? 30 : 12) === 0) check();
}
// 1個を売る。mul=出口ごとの上乗せ。続けて入れた個数が多いほど高い
export function sell(i, mul = 1) { const kg = D.mass[i], mat = MAT_OF[D.shape[i]]; G.popN++; const y = rawYen(mat, kg) * (1 + D.value[i]) * mul * (1 + bulk(G.popN)); earn(y, kg, mat, 'raw'); pileOf(G.id)[mat] += kg; G.yen += y; G.n++; G.popYen += y; G.popT = 1.1; if (env.line) env.line.sold(i, y); return y; }
export const eat = i => drop(i);
function collect(dt) {   // 回収口に落ちた分をお金にする
  if (!pit.queue.length) return; const seen = new Set(); let q = 0, big = 0; void dt;
  for (const i of pit.queue) {
    if (seen.has(i) || !D.alive[i]) continue; seen.add(i); if (++q > 9) break; const mat = MAT_OF[D.shape[i]], kg = D.mass[i], y = sell(i); pit.active = Math.min(1.4, pit.active + .25); pit.eaten += kg; big += D.r[i];
    if (Math.random() < .35) dust.add(D.x[i], .1, D.z[i], rand(.9, 1.7), .3, rand(.8, 1.6), rand(-.4, .4), rand(.5, 1.3), rand(-.4, .4)); if (Math.random() < .4) { const v = rand(.14, .3); chips.add(D.x[i], -.4, D.z[i], rand(-.8, .8), rand(1.5, 3.4), rand(-.8, .8), v, v * .92, v * .82); } if (mat === 3) snd.metal(.4); if (mat === 4) { snd.coin(8); emit('copper', y); } drop(i);
  }
  if (q) { snd.gulp(clamp(q / 9, .15, 1)); if (G.popN % 4 < q) snd.coin(G.popN / 6 | 0); if (q > 6) view.trauma = Math.min(.45, view.trauma + .04); } void big;
}
function effects(dt) {
  const P = ex.pose, K = ex.K, s = D.stat;
  if (ex.B.hw && P.y < 2.2 * K && !G.off) {   // 地面をならす。雑草も一緒に消える
    let lo = 1e9, u = 0; for (const p of ex.B.pts) { const y = P.y - p[0] * P.sc + p[1] * P.cc; if (y < lo) { lo = y; u = p[0] * P.cc + p[1] * P.sc; } }
    if (lo < .16 && ex.speed > .15) { const n = Math.max(3, Math.ceil(ex.B.hw / .3)); for (let k = -n; k <= n; k++) { const w = k / n * ex.B.hw; stage.stamp(P.x + u * P.dx + w * P.sx, P.z + u * P.dz + w * P.sz, .36, -.5); stage.stamp(P.x + u * P.dx + w * P.sx, P.z + u * P.dz + w * P.sz, .3, -.3, 1); } if (frame % 6 === 0) stage.mow(P.x, P.z, ex.B.hw + .3); if (Math.random() < Math.min(.35, ex.speed * .06)) dust.add(P.x + rand(-.9, .9), .25, P.z + rand(-.9, .9), rand(.9, 1.7), .2, rand(.8, 1.6), 0, .25, 0); }
  }
  if (ex.kind !== 'man' && !G.off && ex.vel > .3 && frame % 3 === 0) { const b = bodies[0]; for (const w of [-1.14 * K, 1.14 * K]) for (const q of [-1.2 * K, 0, 1.2 * K]) stage.stamp(ex.x + b.s * w + b.c * q, ex.z + b.c * w - b.s * q, .32 * Math.max(.6, K), .05, 1); if (frame % 9 === 0) stage.mow(ex.x, ex.z, 1.3 * K); }
  if (s.impactMass > 60 * G.w ** 3) { const p = s.impactMass / G.w ** 3; snd.impact(clamp(p / 2600, .04, 1)); if (Math.random() < .5) dust.add(s.impactX, .2, s.impactZ, rand(1.1, 2.1), clamp(p / 2200, .08, .4), rand(1, 2), rand(-.5, .5), .3, rand(-.5, .5)); stage.stamp(s.impactX, s.impactZ, 1, .035); }
  if (fx.smash || fx.drop || fx.glass) {
    const n = fx.smash + fx.drop, k = n || 1, p = clamp(fx.smash ? fx.smash / 14 + .2 : fx.drop / 40, .1, 1); if (fx.smash || fx.drop > 2) { if (fx.wood > n * .4) snd.wood(p); if (fx.metal > n * .3) snd.metal(p); if (fx.wood + fx.metal < n * .8) snd.smash(p, fx.brick > n / 2); }
    if (fx.glass) snd.glass(); if (fx.drop > 5) for (let q = 0; q < 2; q++) { const a = rand(0, 6.28); dust.add(fx.sx / k + Math.cos(a) * 2, .7, fx.sz / k + Math.sin(a) * 2, rand(2.6, 4.8), .6, rand(2, 3.8), Math.cos(a) * 3.6, rand(.2, .8), Math.sin(a) * 3.6); } if (fx.drop > 12) view.trauma = Math.min(1, view.trauma + .04);
    fx = { smash: 0, sx: 0, sy: 0, sz: 0, brick: 0, glass: 0, drop: 0, wood: 0, metal: 0 };
  }
  const grind = clamp(s.bucketTouch / 90, 0, 1) * clamp(ex.speed / 2.4, 0, 1); scrapeA += (grind - scrapeA) * .25; armA += (clamp(ex.speed / 4, 0, 1) - armA) * .2; impA += (clamp(s.moving / 500, 0, 1) - impA) * .1; view.trauma = Math.max(0, view.trauma - dt * 1.6);
  if (ex.kind !== 'man' && !ex.man) { const jig = ((Math.abs(ex.vel) > .3 ? Math.sin(G.t * 23) * .005 : 0) + ex.blocked * Math.sin(frame * 1.3) * .003) * K; ex.bob = jig; ex.tilt[0] = jig * .5; ex.tilt[1] = jig * .7; if (Math.random() < .05 + ex.drag * .2) { const c = Math.cos(ex.yaw), z = Math.sin(ex.yaw), e = { ldr: [-1.9, 3.1, .3], exc: [-.42, 2.95, .95], doz: [.7, 2.7, .3], crn: [-1.6, 3.2, .7], car: [-1.7, 1.8, -.5], tank: [-4.0, 1.6, .8] }[ex.kind]; dust.add(ex.x + (e[0] * c + e[2] * z) * K, e[1] * K + ex.gy, ex.z + (-e[0] * z + e[2] * c) * K, .35 * K, .12, .8, 0, 1.2, 0); } }
  if (Math.abs(ex.vel) > .8 && ex.kind !== 'man' && Math.random() < .16) dust.add(ex.x - ex.vx / ex.vel * 2 * K, .2 + ex.gy, ex.z - ex.vz / ex.vel * 2 * K, rand(.9, 1.7) * K, .18, 1.4, 0, .3, 0);
  if (G.popT > 0) { G.popT -= dt; if (G.popT <= 0) { if (G.popN > 20) snd.register(); G.popYen = 0; G.popN = 0; } }
  if (G.wave) { G.wave += dt * 13; for (let a = 0; a < 60; a++) { const t = a / 60 * 6.283; stage.stamp(ex.x + Math.cos(t) * G.wave, Math.sin(t) * G.wave, 1.4, -.35); } if (frame % 4 === 0) stage.mow(0, 0, Math.min(20, G.wave * .8)); if (G.wave > 34) G.wave = 0; }
}
// 破片にしきれなかった重さを、同じ素材の破片へ分けて足す（進み具合が100%に届くように）
function settleDebt(clear) {
  for (let m = 0; m < G.debt.length; m++) { const q = G.debt[m]; if (q < 1) continue; let n = 0; for (let i = 0; i < D.hi; i++) if (D.alive[i] && MAT_OF[D.shape[i]] === m) n++; if (n > 30 || (n && clear)) { for (let i = 0; i < D.hi; i++) if (D.alive[i] && MAT_OF[D.shape[i]] === m) D.mass[i] += q / n; G.debt[m] = 0; } else if (clear) { const y = rawYen(m, q); earn(y, q, m, 'raw'); pileOf(G.id)[m] += q; G.yen += y; G.debt[m] = 0; } }
}
function check() {
  if (ex.kind === 'car' || ex.hands) G.load = D.load(ex.pose, ex.B, ex.id); else if (G.off && !ex.held) { G.load = { n: 0, mass: 0, value: 0 }; } else if (!ex.held || frame % 60 === 0) G.load = ex.B.hw ? D.load(ex.pose, ex.B, ex.id) : { n: 0, mass: 0, value: 0 }; if (G.done) return; G.prog = clamp(1 - remain() / G.kg0, 0, 1); const clear = !C.standing && !C.islands.length && G.brokeN + G.n > 5; if (frame % 30 === 0) settleDebt(clear);
  if (clear && !G.finish && D.count < 240 && G.prog >= .7) { G.finish = true; snd.register(); emit('say', '<b>仕上げ</b>：残りの破片に印が付きます', 7); }
  if (clear && D.count <= (G.id ? 18 : 6)) { for (let i = 0; i < D.hi; i++) if (D.alive[i]) { const mat = MAT_OF[D.shape[i]], y = rawYen(mat, D.mass[i]); earn(y, D.mass[i], mat, 'raw'); pileOf(G.id)[mat] += D.mass[i]; G.yen += y; G.n++; dust.add(D.x[i], .3, D.z[i], 1.4, .5, 1.4, 0, .5, 0); drop(i); } G.done = true; G.prog = 1; G.wave = .01; const st = lotOf(G.id); st.st = 'clear'; st.p = 1; st.yen = Math.round(G.yen); touch(); delLot(key(G.id)); World.clearFar(G.id); World.show(G.id, false); snd.fanfare(); G.shut = 2.2; emit('clear', G.id); }   // 最後の数個は自動で片付ける
}
pit.guide = new Uint8Array(MAXD);
export function clearNow() { for (let i = 0; i < C.n; i++) if (C.state[i] === 1) { C.drop(i); C.gone.push(i); } for (let i = 0; i < D.hi; i++) if (D.alive[i]) drop(i); G.brokeN += 9; }   // 動作確認用: この敷地を片付ける

// ---------- 大槌のひび。割れるまでの間、たたいた面に広がっていく ----------
function crackAt(w, P, K) {   // 面の向きは、いちばん正面に近い軸
  const ax = Math.abs(P.dx) > Math.abs(P.dz), s = -Math.sign(ax ? P.dx : P.dz) || 1; let f = null; for (let d = 1.6 * K; d > -.8 * K; d -= .04) { const X = w.x + (ax ? s * d : 0), Z = w.z + (ax ? 0 : s * d), i = C.at(Math.floor((X - OX) / S), Math.floor(w.y / S), Math.floor((Z - OZ) / S)); if (i >= 0 && C.state[i] === 1) { f = ax ? C.x[i] + s * C.hx[i] : C.z[i] + s * C.hz[i]; break; } } if (f === null) { w.m = null; return; }
  w.m = [ax ? f + s * .025 : w.x, w.y, ax ? w.z : f + s * .025, ax ? s * Math.PI / 2 : s > 0 ? 0 : Math.PI, (.5 + w.n * .3) * K];
}
const crackTex = (() => {   // 蜘蛛の巣に見えないよう、放射状にも輪にもせず、くの字に走る1本と短い枝だけにする
  const c = document.createElement('canvas'); c.width = c.height = 256; const g = c.getContext('2d'); let s = 11; const r = () => (s = s * 16807 % 2147483647) / 2147483647; g.lineCap = 'butt';
  const go = (x, y, a, l, w, br) => { const a0 = a; for (let k = 0; k < l; k++) { const n = 7 + r() * 12, q = w * (1 - k / l) ** .7 + 1; a = a0 + (r() - .5) * 1.5; const X = x + Math.cos(a) * n, Y = y + Math.sin(a) * n; g.lineWidth = q * (.6 + r() * .8); g.strokeStyle = `rgba(22,19,17,${.42 + .3 * (1 - k / l)})`; g.beginPath(); g.moveTo(x, y); g.lineTo(X, Y); g.stroke(); x = X; y = Y; if (br && (k === 3 || k === 6)) go(x, y, a0 + (k === 3 ? .9 : -.8), 4, q * .55, false); } };
  go(128, 128, -1.15, 9, 5, true); go(128, 128, 1.75, 8, 4.5, true); go(128, 128, .25, 4, 2.6, false); g.fillStyle = 'rgba(34,30,27,.45)'; g.beginPath(); for (let k = 0; k < 9; k++) { const a = k / 9 * 6.283, q = 5 + r() * 8; g.lineTo(128 + Math.cos(a) * q, 128 + Math.sin(a) * q * .7); } g.fill(); const t = new THREE.CanvasTexture(c); t.anisotropy = 4; t.colorSpace = THREE.SRGBColorSpace; return t;
})();
const crackM = new THREE.InstancedMesh(new THREE.PlaneGeometry(1, 1), new THREE.MeshBasicMaterial({ map: crackTex, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4 }), CRACKS); crackM.count = 0; crackM.frustumCulled = false; crackM.renderOrder = 6; scene.add(crackM);
function drawCracks() { let n = 0; for (const w of cracks) { if (!w.m) continue; const i = C.at(Math.floor((w.m[0] - Math.sin(w.m[3]) * .2 - OX) / S), Math.floor(w.y / S), Math.floor((w.m[2] - Math.cos(w.m[3]) * .2 - OZ) / S)); if (i < 0 || C.state[i] !== 1) continue; obj.position.set(w.m[0], w.m[1], w.m[2]); obj.rotation.set(0, w.m[3], Math.sin(w.x * 7.3 + w.y * 3.1 + w.z * 5.7) * 3, 'YXZ'); obj.scale.setScalar(w.m[4]); obj.updateMatrix(); obj.rotation.order = 'XYZ'; crackM.setMatrixAt(n++, obj.matrix); } if (n || crackM.count) { crackM.count = n; crackM.instanceMatrix.needsUpdate = true; } }

// ---------- 描画への反映 ----------
const mI = new THREE.Matrix4(), mC = new THREE.Matrix4(), qq = new THREE.Quaternion(), one = new THREE.Vector3(1, 1, 1);
let drawN = 0;
// 戦車の照準: いま砲が向いている先に、小さく薄い輪と十字を出す
const sightM = (() => { const g = new THREE.Group(), m = new THREE.MeshBasicMaterial({ color: 0xfff4dc, transparent: true, opacity: .5, depthTest: false, depthWrite: false, fog: false }); g.add(new THREE.Mesh(new THREE.RingGeometry(.86, 1, 40), m), new THREE.Mesh(new THREE.CircleGeometry(.1, 12), m)); for (let k = 0; k < 4; k++) { const t = new THREE.Mesh(new THREE.PlaneGeometry(.42, .1), m), a = k * Math.PI / 2; t.position.set(Math.cos(a) * 1.25, Math.sin(a) * 1.25, 0); t.rotation.z = a; g.add(t); } g.traverse(o => { o.renderOrder = 9; }); g.visible = false; scene.add(g); return g; })();
function tankAim(mode) {
  const on = sightM.visible = mode === 'site' && ex.kind === 'tank' && !G.off && !G.done && !G.hold; if (!on) return; const o = ex.muzzle(), d = ex.dir(), O = { x: o[0], y: o[1], z: o[2] }; v3.set(d[0], d[1], d[2]); let t = C.standing ? C.raycast(O, v3, 260) : -1; const g = d[1] < -.01 ? (.05 - o[1]) / d[1] : -1; if (g > 0 && (t <= 0 || g < t)) t = g; if (t <= 0) t = 90; vv.set(o[0] + d[0] * t, o[1] + d[1] * t, o[2] + d[2] * t);
  const k = camera.position.distanceTo(vv) * Math.tan(camera.fov * Math.PI / 360) / view.h * 2; sightM.position.copy(vv); sightM.quaternion.copy(camera.quaternion); sightM.scale.setScalar(k * 13);
}
const ring = new THREE.Mesh(new THREE.RingGeometry(.8, 1, 40), new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: .55, depthTest: false, depthWrite: false, fog: false })); ring.renderOrder = 9; ring.visible = false; scene.add(ring);
const marks = new THREE.InstancedMesh(new THREE.ConeGeometry(.16, .4, 4).rotateX(Math.PI), new THREE.MeshBasicMaterial({ color: 0xffc93c, depthTest: false }), 240); marks.count = 0; marks.frustumCulled = false; marks.renderOrder = 8; scene.add(marks);
let skyT = 20, seeing = false, seeN = 0;
function setSee(on) { seeing = on; A.cm.setMaterial(on ? seeMat : solidMat); for (const q of A.C.stairs || []) q.m.material = on ? seeMat : solidMat; if (!on) for (const [, d] of C.decor) if (!d.stair) d.o.visible = true; } export { setSee };
// 人が建物の中に居るか。頭の上のまわりに天井があれば中とみなし、いちばん低い天井の高さを返す
let farHit = false, inA = 0, inside = false, ceil = 0, inMiss = 0;
function room() {
  const man = ex.kind === 'man' || ex.man; if (!man || G.off || G.done || !C.standing) return false; const K = ex.K, gy = ex.gy || 0, a0 = Math.floor((ex.x - OX) / S), c0 = Math.floor((ex.z - OZ) / S), b0 = Math.floor((gy + 1.25 * K) / S); let n = 0, top = 99, bi = -1;
  for (const [a, c] of ROOM) for (let b = b0; b < b0 + 14 && b < NY; b++) { const i = C.at(a0 + a, b, c0 + c); if (i < 0 || C.state[i] !== 1 || (C.type[i] !== T.SLAB && C.type[i] !== T.ROOF)) continue; n++; if (b < top) { top = b; bi = C.bld[i]; } break; }
  if (n < 5 || !(gy > 1 || walled(a0, Math.floor((gy + K) / S), c0))) return false; const B = C.blds[bi].box, m = C.blds[bi].deep ? 8 : 1.5; if (!B) return false; ceil = top * S; U.uBox.value.set(OX + B[0] * S - m, OZ + B[2] * S - m, OX + B[3] * S + m, OZ + B[5] * S + m); return true;
}
// 壁に囲まれているか（高架の下やひさしの下は、建物の中とみなさない）
const walled = (a, b, c) => { let n = 0; for (const [x, z] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) for (let k = 1; k < (C.blds.some(q => q.deep) ? 60 : 26); k++) { const i = C.at(a + x * k, b, c + z * k); if (i >= 0 && C.state[i] === 1) { n++; break; } } return n > 2; };
// 外に居て建物に隠れた時の窓。体の5か所のうち4か所以上が隠れたら開き、2か所以下になったら閉じる
const sight = { on: false, all: false, r: 0, a: 0, off: 0, w: 2.3 };
function blocked() {
  const c = camera.position, K = ex.K, man = ex.kind === 'man', cy = Math.cos(view.yaw), sy = Math.sin(view.yaw); let n = 0; if (!C.standing) return false;
  for (const [w, h] of man ? [[0, .4], [0, 1.1], [0, 1.8], [-.3, 1.2], [.3, 1.2]] : [[0, .8], [0, 1.8], [0, 2.8], [-1.4, 1.6], [1.4, 1.6]]) { const x = ex.x + w * K * cy, y = ex.gy + h * K, z = ex.z - w * K * sy, l = Math.hypot(c.x - x, c.y - y, c.z - z); v3.set((c.x - x) / l, (c.y - y) / l, (c.z - z) / l); if (C.raycast({ x, y, z }, v3, l) > 0) n++; }   // カメラまでの間だけを見る（カメラの後ろの建物では開かない）
  return n > (sight.on ? 2 : 3);
}
// カメラが建物の中に入っているか。入っていれば、その建物の範囲を覚える
function camIn() {
  const c = camera.position, a0 = Math.floor((c.x - OX) / S), c0 = Math.floor((c.z - OZ) / S), b0 = Math.max(0, Math.floor(c.y / S)); let n = 0, bi = -1; for (const [a, k] of ROOM) for (let b = b0; b < NY; b++) { const i = C.at(a0 + a, b, c0 + k); if (i >= 0 && C.state[i] === 1) { n++; bi = C.bld[i]; break; } } if (n < 4) return false;
  const B = C.blds[bi].box; if (!B) return false; const m = 1.5, R = C.blds[bi].deep ? view.dist + 9 * ex.K : 1e3; U.uHBox.value.set(Math.max(OX + B[0] * S - m, ex.x - R), Math.max(OZ + B[2] * S - m, ex.z - R), Math.min(OX + B[3] * S + m, ex.x + R), Math.min(OZ + B[5] * S + m, ex.z + R)); return true;
}
// 塊(16×20×16セル)が、取り払う所に少しでもかかるか。かからない塊は、軽いふつうの素材のまま描く
function inWindow(m) {
  const s = m.geometry.boundingSphere, p = s && s.center, R = 8.6, c = camera.position, u = U.uSee.value; if (!s) return seeMat; const dx = c.x - u.x, dz = c.z - u.z, l = Math.hypot(dx, dz) || 1; if (((p.x - u.x) * dx + (p.z - u.z) * dz) / l < -R) return solidMat;
  if (sight.a > 0) return seeMat;
  const ax = u.x - c.x, ay = u.y - c.y, az = u.z - c.z, hl = Math.hypot(ax, ay, az), t = Math.min(hl, Math.max(0, ((p.x - c.x) * ax + (p.y - c.y) * ay + (p.z - c.z) * az) / hl)), r = Math.hypot(p.x - c.x - ax / hl * t, p.y - c.y - ay / hl * t, p.z - c.z - az / hl * t); return r < R + 2 + winR() * ex.K ? seeMat : solidMat;
}
// 窓の中か（looks.js の SEE と同じ決まり）
function holeAt(x, y, z) { const H = U.uHole.value, B = U.uHBox.value, c = camera.position, u = U.uSee.value, dx = c.x - u.x, dz = c.z - u.z, l = Math.hypot(dx, dz) || 1; if (y <= H.w || ((x - u.x) * dx + (z - u.z) * dz) / l <= H.y) return false; const ax = u.x - c.x, ay = u.y - c.y, az = u.z - c.z, hl = Math.hypot(ax, ay, az), t = Math.max(1e-4, ((x - c.x) * ax + (y - c.y) * ay + (z - c.z) * az) / hl), r = Math.hypot(x - c.x - ax / hl * t, y - c.y - ay / hl * t, z - c.z - az / hl * t) / t * hl; return r < (x > B.x && z > B.y && x < B.z && z < B.w ? Math.max(H.x, H.z) : H.x); }
const ROOM = [[0, 0], [1, 0], [-1, 0], [0, 1], [0, -1], [2, 0], [-2, 0], [0, 2], [0, -2]];
// 取り払った壁を、うっすらした膜で残す。塊と同じ形を借りて描く
const ghostMat = ghostMaterial(), ghosts = [];
function ghost(on) {
  let n = 0; if (on) for (const q of A.cm.chunks) { if (!q.visible || q.material !== seeMat) continue; let g = ghosts[n]; if (!g) { g = ghosts[n] = new THREE.Mesh(q.geometry, ghostMat); g.matrixAutoUpdate = false; g.renderOrder = 5; scene.add(g); } g.geometry = q.geometry; g.visible = true; n++; } for (; n < ghosts.length; n++) ghosts[n].visible = false;
}
// 窓のふち。見かけの上だけ消していることが分かるように、細い輪を出す
const rim = new THREE.Mesh(new THREE.RingGeometry(.982, 1, 72), new THREE.MeshBasicMaterial({ color: 0xf3ead8, transparent: true, opacity: 0, depthTest: false, depthWrite: false, fog: false })); rim.renderOrder = 9; rim.visible = false; scene.add(rim);
const winR = () => ex.kind !== 'man' ? 4.6 : inside ? hf() < 1 ? 8 : 3.5 : 2.3;
function hideDecor(mode) {   // 重機と視点の間をさえぎる物を透かす
  if (mode !== 'site') { if (seeing) setSee(false); seeN = 0; inside = false; sight.on = sight.all = false; sight.r = sight.a = 0; U.uHole.value.x = U.uHole.value.z = 0; rim.visible = false; ghost(false); inA = 0; U.uIn.value.z = 0; return; }
  if (seeN % 4 === 0) { const c0 = ceil, was = inside; if (room()) { inside = true; inMiss = 0; if (!was) U.uIn.value.x = ceil; } else { ceil = c0; if (++inMiss > 14) inside = false; } } inA += ((inside ? 1 : 0) - inA) * .025; { const I = U.uIn.value; I.x += (ceil - I.x) * .3; I.y = ex.gy || 0; I.z = inA > .01 ? inA * (hf() < 1 ? 1.9 : 1.15) : 0; I.w = ex.K; }
  if (seeN % 8 === 4) World.seeFar(ex.x, ex.gy + 1.2 * ex.K, ex.z, B.id, v => B.cm.setMaterial(v ? seeMat : solidMat)), farHit = World.seenAny(); 
  const K = ex.K; if (seeN % 6 === 0) { if (blocked() || farHit) { sight.on = true; sight.off = 0; } else if (++sight.off > 4) sight.on = false; sight.all = sight.on && camIn(); }   // 柱の陰を通るたびに開け閉めしない seeN++;
  { const h = U.uHole.value, w = (sight.w += (winR() - sight.w) * .1) * K, f = (v, t) => v + (t - v) * .16; sight.r = f(sight.r, sight.on ? 1 : 0); sight.a = f(sight.a, sight.all ? 1 : 0); if (!sight.on && sight.r < .04) sight.r = 0; if (!sight.all && sight.a < .04) sight.a = 0; h.set(sight.r * w, .18 * K, sight.a * view.dist * 3, ex.gy > .5 * K ? ex.gy + .1 * K : -9); }
  const need = sight.r > 0; if (need !== seeing) setSee(need); if (need && seeN % 4 === 1) A.cm.choose(inWindow);
  seeThrough(ex.x, (ex.kind === 'man' ? 1.1 : 1.6) * K + ex.gy, ex.z); const rv = sight.r * (1 - sight.a); rim.visible = rv > .05; if (rim.visible) { rim.position.copy(U.uSee.value); rim.quaternion.copy(camera.quaternion); rim.scale.setScalar(U.uHole.value.x); rim.material.opacity = .42 * rv; } if (!seeing) return; for (const [i, d] of C.decor) { if (d.stair) continue; const x = C.x[i], y = C.y[i], z = C.z[i]; d.o.visible = !holeAt(x, y, z); }
}
const floor_ = (x, z) => ly(World.ground(wx(x), wz(z)));
export function camera_(dt) {
  view.base = ex.kind === 'man' ? .38 - .12 * inA : clamp(.38 + ex.K / hf() * .05, .4, .47); view.floor = floor_; dust.k = hf() < 1 ? .36 : 1; chips.size(hf() < 1 ? .3 : 1);
  const E = ex.kind === 'exc' || ex.kind === 'crn', L2 = ex.kind === 'ldr' || ex.kind === 'doz' || ex.kind === 'man' || ex.kind === 'car', fx2 = Math.cos(ex.yaw), fz = -Math.sin(ex.yaw), sy = Math.sin(view.yaw), cy = Math.cos(view.yaw), k = 1 - Math.exp(-dt * 1.8); void E;
  view.lead = (view.lead ?? 1) + ((L2 ? .74 - .26 * (fx2 * sy + fz * cy) : 1) - (view.lead ?? 1)) * k; view.side = (view.side ?? 0) + ((L2 ? (fx2 * cy - fz * sy) * ex.view * .1 : 0) - (view.side ?? 0)) * k; view.need = (view.need ?? ex.view) + ((ex.kind === 'exc' ? Math.max(ex.view, ex.reach * 2.1 + 14 * hf()) : ex.view) - (view.need ?? ex.view)) * (1 - Math.exp(-dt * 3)); view.gy = (view.gy ?? ex.gy) + (ex.gy - (view.gy ?? ex.gy)) * Math.min(1, dt * 6); look(dt, ex.x, .6 * ex.K + view.gy, ex.z, view.need, view.lead, view.side); if (G.off) sunAt(Math.round(ex.x / 2) * 2, Math.round((ex.z - 6) / 2) * 2); else sunAt(D.xr ? Math.round(clamp(ex.x, 0, D.xr) / 3) * 3 : 0, 0); cm.px = ex.x;
}
// 建物の中など暗い所へ入ると、ヘルメットの灯りがつく。明るい所では消える
let lampA = 0; function headlamp(dt) {
  const K = ex.K, c = Math.cos(ex.yaw), s = -Math.sin(ex.yaw), man = ex.kind === 'man', h = (man || ex.man ? 1.95 : 2.9) * K, X = ex.x + c * .25 * K, Z = ex.z + s * .25 * K, at = (x, y, z) => sky.at(Math.floor((x + 24) / S), Math.floor(y / S), Math.floor((z + 24) / S));
  const l = G.off || G.done ? 1 : (at(X, h + (ex.gy || 0), Z) + at(ex.x + c * 1.6 * K, 1.2 * K + (ex.gy || 0), ex.z + s * 1.6 * K)) / 2, want = clamp(((hf() < 1 ? .93 : .62) - l) / .3, 0, 1); lampA += (want - lampA) * Math.min(1, (dt || .016) * 5); U.uHead.value.set(X, h + (ex.gy || 0), Z, lampA * 2.72); const up = clamp(-.27 - view.tilt * (view.tilt < 0 ? 1 : .5), -.8, 1.25), n = 1 / Math.cos(up); U.uHeadD.value.set(c / n, Math.sin(up), s / n, (hf() < 1 ? .0007 : .02) / (K * K) * (1 - .93 * clamp((up - .1) / .5, 0, 1)));   // 見上げた先は遠いので、遠くまで届かせる
}
// ショベルの狙い: バケットの真下（引いた時に最初に噛む所）に輪を出し、バケットから線で結ぶ
const plumb = new THREE.Line(new THREE.BufferGeometry().setAttribute('position', new THREE.BufferAttribute(new Float32Array(6), 3)), new THREE.LineBasicMaterial({ color: 0xffd35c, transparent: true, opacity: .8, depthTest: false, fog: false })); plumb.frustumCulled = false; plumb.renderOrder = 9; plumb.visible = false; scene.add(plumb);
function under() {
  const P = ex.pose, B = ex.B, a = B.cx * P.cc + B.cy * P.sc, x = P.x + a * P.dx, z = P.z + a * P.dz, y0 = P.y - B.cx * P.sc + B.cy * P.cc; let y = Math.max(0, D.heightAt(x, z)); if (C.standing) for (let b = Math.min(NY - 1, Math.floor(y0 / S)); b >= 0; b--) if (C.at(Math.floor((x + 24) / S), b, Math.floor((z + 24) / S)) >= 0) { y = Math.max(y, (b + 1) * S); break; }
  const p = plumb.geometry.attributes.position; p.setXYZ(0, x, y0, z); p.setXYZ(1, x, y, z); p.needsUpdate = true; return { x, y: y + .05, z };
}
export function draw(dt, time, mode = 'site') {
  drawRubble(); drawCracks(); hideDecor(mode); if (A.noteM && !G.done && drawN++ % 6 === 0) syncNotices(C, A.notes, A.noteM, seeing ? holeAt : null, ex.x); tankAim(mode); cm.update(3); if (mode === 'site') ghost(seeing);
  for (const I of C.islands) if (C.decor.size) { let has = false; for (const i of I.cells) { const d = C.decor.get(i); if (d) { if (!has) { has = true; mI.compose(vv.set(I.p[0], I.p[1], I.p[2]), qq.set(I.q[0], I.q[1], I.q[2], I.q[3]), one).multiply(mC.makeTranslation(-I.c[0], -I.c[1], -I.c[2])); } d.o.matrix.multiplyMatrices(mI, d.base); } } }
  stage.flush(); if (D.na || C.islands.length) skyT = 40; sky.px = ex.x; if (skyT-- > 0 || sky.y >= 0) sky.step(C, D);   // 動きが収まったら光の計算も休む
  { const q = 1 / ex.K / (ex.kind === 'man' ? (ex.push ? .22 : .1) : 1); machineShadow(ex.x, ex.z, Math.cos(ex.track) * q, Math.sin(ex.track) * q); } if (autos[0]) machineShadow(autos[0].x, autos[0].z, Math.cos(autos[0].track) / autos[0].K, Math.sin(autos[0].track) / autos[0].K, 1); else machineShadow(999, 999, 1, 0, 1);
  headlamp(dt);
  if (ex.kind === 'exc') ex.far = view.dist / ex.K > 34; for (const m of fleetOf()) m.updateModel(time); if (!G.done) stage.update(dt, time);
  { const e = ex.kind === 'exc' && ex.mode === 'open' && !G.off && !G.done; if (e) { cur.p = under(); cur.on = true; } plumb.visible = e && mode === 'site'; }
  ring.visible = cur.on && !!cur.p; let f = cur.p; if (ex.kind === 'man' && ex.tool === 'drill' && !ex.push) { ring.visible = true; const P = ex.pose, K = ex.K; f = { x: ex.x + (P.dx * 1.05 + P.sx * ex.cur[1]) * K, y: ex.cur[0] * K + (ex.gy || 0), z: ex.z + (P.dz * 1.05 + P.sz * ex.cur[1]) * K }; } if (ring.visible) { const k = camera.position.distanceTo(vv.set(f.x, f.y, f.z)) * Math.tan(camera.fov * Math.PI / 360) / view.h * 2; ring.position.copy(vv); ring.quaternion.copy(camera.quaternion); const E = ex.kind === 'exc'; ring.scale.setScalar(k * (E ? 19 : aim ? 15 : 13)); ring.material.opacity = aim || E ? .95 : .5; ring.material.color.setHex(f.far ? 0xff8a5c : aim || E ? 0xffd35c : 0xffffff); }   // 画面の上ではいつも同じ大きさ。届かない時は赤っぽく
  if (G.finish && !G.done) { let n = 0; for (let i = 0; i < D.hi && n < 240; i++) if (D.alive[i] && !D.held[i]) { obj.position.set(D.x[i], D.y[i] + .85 + Math.sin(time * 4 + i) * .08, D.z[i]); obj.rotation.set(0, time * 2, 0); obj.scale.setScalar(1); obj.updateMatrix(); marks.setMatrixAt(n++, obj.matrix); } marks.count = n; marks.instanceMatrix.needsUpdate = true; } else marks.count = 0;
  if (mode !== 'site') ring.visible = false; if (mode === 'fac') return; const mn = ex.kind === 'man'; snd.frame({ scrape: scrapeA, rumble: impA, crush: Math.min(1, pit.active + (env.hear ? env.hear.hum * .3 : 0)), hum: env.hear ? env.hear.hum : 0, track: mn ? 0 : clamp(Math.abs(ex.vel) / 3 + Math.abs(ex.turn) / 3, 0, 1), load: clamp(armA * .6 + ex.drag * .5 + ex.blocked * .4 + Math.abs(ex.vel) / 8, 0, 1), arm: mn ? 0 : armA, engine: mn ? 0 : 1, pitch: clamp(1.25 / Math.sqrt(ex.o.size || 1), .62, 1.6), belt: Math.max(pit.active, env.hear ? env.hear.belt : 0) });
}
export const busy = () => D.na || G.hold || (boxAt && !SV.chest) || C.islands.length || ex.moving || ex.speed > .02 || G.popT > 0 || pit.active > .01 || stage.flow > .02 || stage.truckMoving || (autos.length && !G.done) || (ex.kind === 'man' && (ex.sw || ex.jab > 0)) || (ex.fly && ex.fly.length) || (env.line && env.line.busy()) || ex.kind === 'crn' || ex.kind === 'tank' || job;
export const shadowBusy = () => D.na > 0 || ex.speed > .02 || ex.moving || C.islands.length || input.target || (ex.kind === 'man' && ex.sw) || ex.kind === 'crn' || ex.kind === 'tank' || autos.length || stage.truckMoving;
// 荷を抱えていて回収口が画面の外なら、縁に方向を出す
export function guideTo() {
  let on = false, tx = pit.x, ty = 0, tz = pit.z, name = '回収口'; const loaded = !G.off && pit.open && ((ex.mode === 'closed' && G.load.n > 5) || (ex.B.bare && G.load.n > ex.B.cap * .35)); if (loaded) on = true;
  else if (G.finish && !G.done && !G.off) { let b = -1, bd = 1e9; for (let i = 0; i < D.hi; i++) if (D.alive[i] && !D.held[i]) { const d = (D.x[i] - ex.x) ** 2 + (D.z[i] - ex.z) ** 2; if (d < bd) { bd = d; b = i; } } if (b >= 0) { on = true; tx = D.x[b]; tz = D.z[b]; name = '残り' + D.count + '個'; } }
  else if (G.done || G.off) { const q = goalSite(); if (q) { on = true; tx = lx(q.x); ty = ly(q.y); tz = lz(q.z); name = `${q.name}　${Math.max(0, Math.round(World.rectDist(q, wx(ex.x), wz(ex.z))))}m`; } } if (!on) return null;
  v3.set(tx, ty, tz).applyMatrix4(camera.matrixWorldInverse); const back = v3.z > -1; v3.applyMatrix4(camera.projectionMatrix); let x = v3.x, y = v3.y; if (back) { x = -x; y = -y; } const k = Math.max(Math.abs(x), Math.abs(y) * 1.1); if (k > .95 || back) return { x: x / k, y: y / k, name }; return G.done || G.off ? { x, y: y + .06, name, here: true } : null;
}
// 次に向かう現場: 入れる敷地のうち、途中の所を優先して、いちばん近い所
export function goalSite() { const n = cleared(), X = wx(ex.x), Z = wz(ex.z); let b = null, bd = 1e9; for (const q of SITES) { if (n < q.need || lotOf(q.id).st !== 'ruin') continue; const d = World.rectDist(q, X, Z) - (lotOf(q.id).p > .02 ? 60 : 0) + q.id * 2; if (d < bd) { bd = d; b = q; } } return b; }
// 敷地にある物の値打ち（調整用）
export function worth() { const o = [0, 0, 0, 0, 0], u3 = G.w ** 3, m = new Map(); for (let i = 0; i < C.n; i++) if (C.state[i] === 1) { const k = C.type[i] * 32 + C.skin[i]; m.set(k, (m.get(k) || 0) + 1); } for (const [k, n] of m) for (let q = 0; q < 400; q++) for (const p of pieces(k >> 5, k & 31)) o[MAT_OF[p[0]]] += p[2] * n / 400 * u3; for (let i = 0; i < D.hi; i++) if (D.alive[i]) o[MAT_OF[D.shape[i]]] += D.mass[i]; return { kg: o, yen: o.reduce((a, kg, i) => a + rawYen(i, kg), 0), cells: C.standing }; }
export const siteYen = () => { let v = 0; for (let i = 0; i < D.hi; i++) if (D.alive[i]) v += rawYen(MAT_OF[D.shape[i]], D.mass[i]); return v; }; void yenS;
