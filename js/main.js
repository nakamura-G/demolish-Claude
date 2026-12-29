// 進行・入力・描画の本体
import * as THREE from 'three';
import { Debris, S, LIMIT, BUCKET, NX } from './physics.js';
import { Cells, SITES, T as CT } from './building.js';
import { Excavator, HALF } from './excavator.js';
import { makeTextures, makeMaterials, cellMaterial, groundMaterial, debrisShapes, windowGeometry, SHAPES, label } from './looks.js';
import { Dust, Chips, Sound } from './effects.js';

const $ = id => document.getElementById(id);
const clamp = (v, a, b) => v < a ? a : v > b ? b : v, rand = (a, b) => a + Math.random() * (b - a);
const calm = matchMedia('(prefers-reduced-motion:reduce)').matches;
const store = { get(k) { try { return localStorage.getItem(k); } catch (e) { return null; } }, set(k, v) { try { localStorage.setItem(k, v); } catch (e) { } } };

// ---------- 描画の土台 ----------
const canvas = $('c');
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
renderer.toneMapping = THREE.ACESFilmicToneMapping; renderer.toneMappingExposure = 1.06;
renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFSoftShadowMap; renderer.shadowMap.autoUpdate = false;
const scene = new THREE.Scene(), SKY = new THREE.Color(0xd8c4a4);
scene.background = SKY; scene.fog = new THREE.Fog(SKY, 50, 120);
const camera = new THREE.PerspectiveCamera(48, 1, 1, 220);
{ // 映り込み用の空
  const pm = new THREE.PMREMGenerator(renderer), s = new THREE.Scene();
  const g = new THREE.SphereGeometry(10, 24, 16), p = g.attributes.position, c = []; const a = new THREE.Color();
  for (let i = 0; i < p.count; i++) { const h = p.getY(i) / 10; if (h > 0) a.setRGB(1.05, .92, .74).lerp(new THREE.Color(.42, .58, .78), Math.min(1, h * 1.4)); else a.setRGB(.36, .29, .22); c.push(a.r, a.g, a.b); }
  g.setAttribute('color', new THREE.Float32BufferAttribute(c, 3)); s.add(new THREE.Mesh(g, new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.BackSide })));
  const l = new THREE.Mesh(new THREE.SphereGeometry(1.5, 12, 8), new THREE.MeshBasicMaterial({ color: new THREE.Color(14, 11, 7) })); l.position.set(-5, 6, 4); s.add(l);
  scene.environment = pm.fromScene(s, .03).texture; scene.environmentIntensity = .62;
}
const sun = new THREE.DirectionalLight(0xffe2b4, 3.1); sun.castShadow = true;
const SUN = new THREE.Vector3(-16, 27, 13);
Object.assign(sun.shadow.camera, { left: -21, right: 21, top: 21, bottom: -21, near: 5, far: 75 }); sun.shadow.mapSize.set(2048, 2048); sun.shadow.bias = -.0006; sun.shadow.normalBias = .035;
scene.add(sun, sun.target, new THREE.HemisphereLight(0xcfe0f2, 0x7a6248, .75));

const TX = makeTextures(), M = makeMaterials(TX);

// ---------- 地面（粉塵の汚れを保持するマスクつき）----------
const MN = 256, mask = new Uint8Array(MN * MN), maskTex = new THREE.DataTexture(mask, MN, MN, THREE.RedFormat); maskTex.magFilter = maskTex.minFilter = THREE.LinearFilter; maskTex.unpackAlignment = 1;
let maskDirty = true;
const ground = new THREE.Mesh(new THREE.PlaneGeometry(220, 220).rotateX(-Math.PI / 2), groundMaterial(TX, maskTex)); ground.receiveShadow = true; scene.add(ground);
function stamp(x, z, r, amt) {   // amt>0 で汚れる / <0 で綺麗になる
  const k = MN / 48, cx = (x + 24) * k, cz = (z + 24) * k, R = r * k;
  for (let b = Math.max(0, cz - R | 0); b <= Math.min(MN - 1, cz + R + 1 | 0); b++) for (let a = Math.max(0, cx - R | 0); a <= Math.min(MN - 1, cx + R + 1 | 0); a++) {
    const d = Math.hypot(a - cx, b - cz) / R; if (d > 1) continue;
    const i = a + b * MN, f = amt < 0 ? Math.min(1, (1 - d) * 3) : (1 - d); mask[i] = clamp(mask[i] + amt * 255 * f, 0, 255);
  }
  maskDirty = true;
}

// ---------- 周囲の廃墟と仮囲い ----------
{
  const inst = (g, m, n, f) => { const o = new THREE.InstancedMesh(g, m, n), d = new THREE.Object3D(); for (let i = 0; i < n; i++) { d.scale.set(1, 1, 1); d.rotation.set(0, 0, 0); f(d, i, o); d.updateMatrix(); o.setMatrixAt(i, d.matrix); } o.frustumCulled = false; o.castShadow = true; o.receiveShadow = true; scene.add(o); return o; };
  const N = 21, W = 2, L = 21, fm = new THREE.MeshStandardMaterial({ color: 0xd9dcd9, roughness: .55, metalness: .25, map: TX.paint });
  const corr = new THREE.BoxGeometry(1.94, 2.5, .07);
  inst(corr, fm, N * 4, (d, i) => { const s = i / N | 0, k = (i % N) * W - L + 1; d.position.set(s < 2 ? k : (s === 2 ? -L : L), 1.27, s < 2 ? (s ? L : -L) : k); d.rotation.y = s < 2 ? 0 : Math.PI / 2; d.rotation.x = 0; });
  inst(new THREE.BoxGeometry(1.94, .22, .09), M.hazard, N * 4, (d, i) => { const s = i / N | 0, k = (i % N) * W - L + 1; d.position.set(s < 2 ? k : (s === 2 ? -L : L), 2.05, s < 2 ? (s ? L : -L) : k); d.rotation.y = s < 2 ? 0 : Math.PI / 2; });
  const fac = new THREE.MeshStandardMaterial({ map: TX.facade, roughness: .95 });
  let sd = 7; const r = () => (sd = sd * 16807 % 2147483647) / 2147483647;
  for (let i = 0; i < 34; i++) {
    const side = i % 4, t = (r() - .5) * 78, far = 29 + r() * 22, w = 6 + r() * 9, h = 5 + r() * (side === 0 ? 24 : 9), d = 6 + r() * 8;
    const x = side === 2 ? -far : side === 3 ? far : t, z = side === 0 ? -far : side === 1 ? far + 8 : t;
    if (side === 1 && h > 9) continue;
    const g = new THREE.BoxGeometry(w, h, d, 1, 1, 1), uv = g.attributes.uv; for (let k = 0; k < uv.count; k++) { const f = k / 4 | 0; uv.setXY(k, uv.getX(k) * (f < 2 ? d : w) / 7, f === 2 || f === 3 ? 0 : uv.getY(k) * h / 14); }
    const o = new THREE.Mesh(g, fac); o.position.set(x, h / 2 - r() * 1.5, z); o.rotation.set((r() - .5) * .05, (r() - .5) * .35, (r() - .5) * .06); o.receiveShadow = true; scene.add(o);
    if (r() < .7) { const q = new THREE.Mesh(new THREE.BoxGeometry(w * .45, h * .22, d * .55), fac); q.position.set(x + (r() - .5) * w * .4, h * 1.05, z); q.rotation.z = (r() - .5) * .2; scene.add(q); }
  }
  const pole = new THREE.CylinderGeometry(.12, .17, 9, 8);
  for (const [x, z, a] of [[-19, -23, .05], [-6, -23, -.03], [8, -23, .02], [20, -23, .16]]) { const o = new THREE.Mesh(pole, M.dark); o.position.set(x, 4.5, z); o.rotation.z = a; scene.add(o); const b = new THREE.Mesh(new THREE.BoxGeometry(2, .12, .12), M.dark); b.position.set(x - a * 4, 8.2, z); scene.add(b); }
}

// ---------- 回収機（破砕プラント）----------
const hopper = {
  x: 6.5, z: 3.6, O: 2.3, I: 2.06, R: 1.95, queue: [], active: 0, eaten: 0, pileR: .2,
  dist(x, z) { return Math.max(Math.abs(x - this.x), Math.abs(z - this.z)); },
  collide(D, i) {
    const lx = D.x[i] - this.x, lz = D.z[i] - this.z, r = D.r[i], y = D.y[i], ax = Math.abs(lx), az = Math.abs(lz);
    if (ax < this.O + r && az < this.O + r && y < this.R + r) {
      const mid = 2.16;
      if (ax < mid && az < mid && (y > .55 || D.inB[i])) {
        const lim = Math.max(.9, (y > 1.8 ? this.I : 1.25 + (this.I - 1.25) * clamp((y - .7) / 1.1, 0, 1)) - r * .7);
        if (ax > lim) D.x[i] = this.x + Math.sign(lx) * lim; if (az > lim) D.z[i] = this.z + Math.sign(lz) * lim;
        if (ax > lim || az > lim) D.touch[i] = 1;
        if (y < 1.0) { if (D.y[i] < .82 + r * .5) { D.y[i] = .82 + r * .5; D.touch[i] = 1; D.x[i] += rand(-.012, .012); } this.queue.push(i); }
        D.still[i] = 0;
      } else if (y > this.R - .25) { D.y[i] = Math.max(D.y[i], Math.min(D.y[i] + .06, this.R + r)); D.x[i] -= Math.sign(lx) * (ax > az ? .02 : 0); D.z[i] -= Math.sign(lz) * (az >= ax ? .02 : 0); D.touch[i] = 1; D.still[i] = 0; }
      else { const px = this.O + r - ax, pz = this.O + r - az; if (px < pz) D.x[i] += Math.sign(lx) * Math.min(px, .1); else D.z[i] += Math.sign(lz) * Math.min(pz, .1); D.touch[i] = 1; }
    }
    const dx = D.x[i] - PILE.x, dz = D.z[i] - PILE.z, d2 = dx * dx + dz * dz, R = this.pileR + r;
    if (d2 < R * R && y < 2) { const d = Math.sqrt(d2) || .01, p = Math.min(.1, R - d) / d; D.x[i] += dx * p; D.z[i] += dz * p; D.touch[i] = 1; }
  },
};
const PILE = { x: 14.6, z: 3.6 };
const HM = {};
{
  const g = new THREE.Group(); g.position.set(hopper.x, 0, hopper.z); scene.add(g);
  const B = (w, h, d, m, x, y, z, rx = 0, rz = 0) => { const o = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), m); o.position.set(x, y, z); o.rotation.set(rx, 0, rz); o.castShadow = o.receiveShadow = true; g.add(o); return o; };
  const O = hopper.O, H = hopper.R, inner = M.worn;
  for (const s of [-1, 1]) {
    B(O * 2, .95, .12, M.green, 0, H - .5, s * (O - .06)); B(.12, .95, O * 2, M.green, s * (O - .06), H - .5, 0);
    B(O * 2 + .16, .16, .26, M.hazard, 0, H, s * (O - .04)); const e = B(O * 2 + .16, .16, .26, M.hazard, s * (O - .04), H, 0); e.rotation.y = Math.PI / 2;
    B(4.2, 1.5, .06, inner, 0, 1.22, s * 1.66, s * .5); B(.06, 1.5, 4.2, inner, s * 1.66, 1.22, 0, 0, -s * .5);
    for (const t of [-1, 1]) B(.24, 1.1, .24, M.dark, s * 2.1, .55, t * 2.1);
    for (let k = -1; k <= 1; k++) { B(.09, .9, .1, M.dark, k * 1.1, H - .5, s * (O + .03)); B(.1, .9, .09, M.dark, s * (O + .03), H - .5, k * 1.1); }
    B(4.0, .1, .1, M.dark, 0, .35, s * 2.1); B(.1, .1, 4.0, M.dark, s * 2.1, .35, 0);
  }
  B(3.4, .6, 3.4, M.dark, 0, .36, 0);
  HM.rolls = [-1, 1].map(s => {
    const r = new THREE.Group(); r.position.set(0, .72, s * .56); g.add(r);
    const c = new THREE.Mesh(new THREE.CylinderGeometry(.42, .42, 2.7, 14).rotateZ(Math.PI / 2), M.steel); r.add(c);
    const t = new THREE.InstancedMesh(new THREE.ConeGeometry(.12, .24, 4), M.dark, 54), d = new THREE.Object3D();
    for (let i = 0; i < 54; i++) { const a = (i % 6) / 6 * 6.283 + (i / 6 | 0) * .5; d.position.set(-1.2 + (i / 6 | 0) * .3, Math.cos(a) * .48, Math.sin(a) * .48); d.rotation.set(a, 0, 0); d.updateMatrix(); t.setMatrixAt(i, d.matrix); } r.add(t);
    return r;
  });
  const box = B(.9, 1.5, 1.1, M.paint, -.9, .75, O + .75); B(.6, .5, .04, M.dark, -.9, 1.1, O + 1.31);
  HM.light = new THREE.Mesh(new THREE.CylinderGeometry(.1, .1, .22, 12), M.red.clone()); HM.light.position.set(-.9, 1.62, O + .75); g.add(HM.light);
  const sign = new THREE.Mesh(new THREE.PlaneGeometry(3.1, .62), new THREE.MeshStandardMaterial({ map: label('瓦礫 回収機', 512, 104, '#fff8e6', '#1f4d40', '900 74px "Hiragino Sans","Noto Sans JP","Yu Gothic",sans-serif'), roughness: .6 })); sign.position.set(.55, H - .5, O + .09); g.add(sign);
  // 搬出コンベヤ
  const L = 6.4, an = .4, cv = new THREE.Group(); cv.position.set(O - .6, .55, 0); cv.rotation.z = an; g.add(cv); HM.cv = cv; HM.L = L;
  const b = (w, h, d, m, x, y, z) => { const o = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), m); o.position.set(x, y, z); o.castShadow = o.receiveShadow = true; cv.add(o); };
  b(L, .1, .9, M.rubber, L / 2, 0, 0); b(L, .22, .08, M.green, L / 2, .06, .5); b(L, .22, .08, M.green, L / 2, .06, -.5); for (let i = 0; i < 7; i++) b(.08, .16, 1.04, M.dark, .5 + i * .9, -.1, 0);
  for (const s of [-.5, .5]) { B(.1, 2.6, .1, M.dark, O + 4.2, 1.2, s); B(.1, 1.6, .1, M.dark, O + 2.1, .7, s); }
  HM.bits = new THREE.InstancedMesh(new THREE.DodecahedronGeometry(.1, 0), new THREE.MeshStandardMaterial({ color: 0xa59c8d, roughness: 1 }), 60); HM.bits.frustumCulled = false; cv.add(HM.bits); HM.bt = 0;
  const cone = new THREE.ConeGeometry(1, .72, 18, 5), p = cone.attributes.position; for (let i = 0; i < p.count; i++) if (p.getY(i) < .35) { const n = Math.sin(p.getX(i) * 9.1 + p.getZ(i) * 13.7) * .07; p.setX(i, p.getX(i) * (1 + n)); p.setZ(i, p.getZ(i) * (1 + n)); } cone.translate(0, .36, 0); const cn = cone.toNonIndexed(); cn.computeVertexNormals();
  HM.pile = new THREE.Mesh(cn, new THREE.MeshStandardMaterial({ map: TX.dusty, roughness: 1 })); HM.pile.position.set(PILE.x, 0, PILE.z); HM.pile.castShadow = HM.pile.receiveShadow = true; scene.add(HM.pile);
}

// ---------- 建物・瓦礫の描画 ----------
const MAXC = 2600, MAXD = 3300;
const C = new Cells(MAXC), D = new Debris(MAXD);
const cellMeshes = [false, true].map(b => {
  const g = new THREE.BoxGeometry(1, 1, 1, 2, 2, 2), m = new THREE.InstancedMesh(g, cellMaterial(TX, b), MAXC);
  g.setAttribute('iInfo', new THREE.InstancedBufferAttribute(new Float32Array(MAXC * 4), 4).setUsage(THREE.DynamicDrawUsage)); g.setAttribute('iRest', new THREE.InstancedBufferAttribute(new Float32Array(MAXC * 3), 3));
  m.castShadow = m.receiveShadow = true; m.frustumCulled = false; m.instanceMatrix.setUsage(THREE.DynamicDrawUsage); scene.add(m); return m;
});
const winMesh = new THREE.InstancedMesh(windowGeometry(), new THREE.MeshStandardMaterial({ vertexColors: true, roughness: .16, metalness: .35 }), 900); winMesh.castShadow = winMesh.receiveShadow = true; winMesh.frustumCulled = false; scene.add(winMesh);
const cellMesh = new Uint8Array(MAXC), cellSlot = new Int32Array(MAXC);
const allCellMeshes = [...cellMeshes, winMesh];

const CAP = [1700, 1500, 800, 1500, 320, 140, 1100];
const shapes = debrisShapes(TX).map((s, i) => {
  const m = new THREE.InstancedMesh(s.geo, s.mat, CAP[i]); m.instanceMatrix.setUsage(THREE.DynamicDrawUsage); m.castShadow = m.receiveShadow = true; m.frustumCulled = false; m.count = 0;
  m.setColorAt(0, new THREE.Color(1, 1, 1)); scene.add(m); return { m, free: [], hi: 0, cap: CAP[i] };
});
const dust = new Dust(scene, 240), chips = new Chips(scene, 420), snd = new Sound();
const ex = new Excavator(M); scene.add(ex.root);
const ring = new THREE.Mesh(new THREE.RingGeometry(.85, 1.02, 40).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: 0xffc93c, transparent: true, opacity: .85, depthTest: false, depthWrite: false })); ring.renderOrder = 9; ring.visible = false; scene.add(ring);
const marks = new THREE.InstancedMesh(new THREE.ConeGeometry(.22, .5, 4).rotateX(Math.PI), new THREE.MeshBasicMaterial({ color: 0xffc93c, depthTest: false }), 12); marks.count = 0; marks.frustumCulled = false; marks.renderOrder = 8; scene.add(marks);

// ---------- 瓦礫の中身 ----------
const VOL = r => 4.19 * r * r * r;
function pieces(type) {
  const o = [], con = (r) => o.push([r > .2 ? (Math.random() < .3 ? SHAPES.SLAB : Math.random() < .55 ? SHAPES.BLOCK : SHAPES.CHUNK) : (Math.random() < .5 ? SHAPES.CHUNK : SHAPES.BLOCK), r, VOL(r) * 2400, 2.2]);
  if (type === CT.WIN) { if (Math.random() < .16) o.push([SHAPES.REBAR, .1, 9, 60]); return o; }
  if (type === CT.BRICK) {
    if (Math.random() < .42) { o.push([SHAPES.CLUSTER, rand(.25, .32), 0, 3]); o.push([SHAPES.BRICK, rand(.115, .135), 0, 3]); }
    else { o.push([SHAPES.CLUSTER, rand(.16, .23), 0, 3]); o.push([SHAPES.BRICK, rand(.115, .14), 0, 3]); if (Math.random() < .5) o.push([SHAPES.BRICK, .125, 0, 3]); }
    for (const p of o) p[2] = VOL(p[1]) * 1900; return o;
  }
  if (Math.random() < .38) { con(rand(.27, .335)); if (Math.random() < .8) con(rand(.115, .16)); }
  else { con(rand(.17, .25)); con(rand(.15, .22)); if (Math.random() < .3) con(.12); }
  const steel = Math.random(); if (steel < .055) o.push([SHAPES.REBAR, rand(.13, .16), 28, 45]); else if (steel < .055 + (type === CT.COL ? .06 : .008)) o.push([SHAPES.BEAM, rand(.15, .18), 90, 45]);
  return o;
}
const AVG = {}; for (const t of [CT.WALL, CT.COL, CT.SLAB, CT.BRICK, CT.WIN]) { let m = 0; for (let i = 0; i < 400; i++) for (const p of pieces(t)) m += p[2]; AVG[t] = m / 400; }
const tint = new THREE.Color();
function spawnPiece(shape, r, mass, yen, x, y, z, vx, vy, vz) {
  let s = shape;
  if (!shapes[s].free.length && shapes[s].hi >= shapes[s].cap) { s = shapes.findIndex(q => q.free.length || q.hi < q.cap); if (s < 0) return; }
  const i = D.spawn(s, r, x, y, z, vx, vy, vz, mass, Math.max(10, Math.round(mass * yen / 10) * 10)); if (i < 0) return;
  const q = shapes[s], slot = q.free.length ? q.free.pop() : q.hi++; D.slot[i] = slot; q.m.count = q.hi;
  const v = rand(.78, 1.16); q.m.setColorAt(slot, tint.setRGB(v * rand(.97, 1.04), v, v * rand(.94, 1.02))); q.m.instanceColor.needsUpdate = true;
}
const ZERO = new THREE.Matrix4().makeScale(0, 0, 0);
function removePiece(i) { const q = shapes[D.shape[i]]; q.m.setMatrixAt(D.slot[i], ZERO); q.m.instanceMatrix.needsUpdate = true; q.free.push(D.slot[i]); D.remove(i); }

// ---------- 壊れたときの反応 ----------
const G = { t: 0, trauma: 0, slow: 0, brokeN: 0, yen: 0, mass: 0, n: 0, siteYen: 0, site: 0, done: false, load: { n: 0, mass: 0, value: 0 }, combo: 0, popYen: 0, popT: 0, popN: 0, started: false, hint: -1, wiped: false, rakeT: 0 };
let fx = { smash: 0, sx: 0, sy: 0, sz: 0, brick: 0, glass: 0, drop: 0 };
C.on = {
  broke(i, x, y, z, vx, vy, vz, speed, fell) {
    const t = C.type[i]; G.brokeN++;
    const brick = t === CT.BRICK;
    if (t === CT.WIN) { fx.glass++; for (let k = 0; k < 7; k++) chips.add(x + rand(-.3, .3), y + rand(-.3, .3), z, vx * .5 + rand(-2, 2), vy * .3 + rand(-.5, 2), vz * .5 + rand(-2, 2), .62, .8, .84); }
    const full = D.count > MAXD - 60;
    let list = pieces(t); if (full) list = list.slice(0, 1);
    for (const p of list) spawnPiece(p[0], p[1], p[2], p[3], x + rand(-.16, .16), y + rand(-.14, .14), z + rand(-.16, .16), vx * rand(.25, .65) + rand(-1, 1) * (fell ? .5 : 1), vy * rand(.3, .8) + rand(-.2, fell ? .5 : 1.3), vz * rand(.25, .65) + rand(-1, 1) * (fell ? .5 : 1));
    if (t !== CT.WIN) {
      if (Math.random() < (fell ? .4 : .6)) dust.add(x, y, z, rand(1.3, 2.7), fell ? .42 : .6, rand(1.2, 2.5), vx * .2 + rand(-.6, .6), rand(.2, .9), vz * .2 + rand(-.6, .6), brick ? 1 : 0);
      for (let k = 0; k < (fell ? 1 : 3); k++) { const v = rand(.4, .75); chips.add(x, y, z, vx * .5 + rand(-3, 3), rand(0, 4), vz * .5 + rand(-3, 3), v, brick ? v * .55 : v * .96, brick ? v * .42 : v * .88); }
    }
    if (y < 3) stamp(x, z, 1.7, .07);
    fx.sx += x; fx.sy += y; fx.sz += z; if (fell) fx.drop++; else fx.smash++; if (brick) fx.brick++;
    const d = C.decor.get(i); if (d) { scene.remove(d.o); C.decor.delete(i); for (let k = 0; k < d.n; k++) spawnPiece(k % 3 ? SHAPES.REBAR : SHAPES.BEAM, rand(.13, .18), 40, 45, x + rand(-.4, .4), y + .5, z + rand(-.4, .4), vx * .4, 1, vz * .4); for (let k = 0; k < 4; k++) snd.clank(); }
  },
  release(n, x, y, z, big) {
    if (n < 12) return;
    const p = clamp(n / 260, .25, 1); snd.collapse(p); G.trauma = Math.min(1, G.trauma + .25 + p * .5);
    if (big && n > 120) { G.slow = .32; toast('大崩落'); }
    for (let k = 0; k < 22 * p + 4; k++) dust.add(x + rand(-4, 4) * p, Math.max(.4, y - 2 + rand(-1, 2)), z + rand(-3, 3) * p, rand(2.4, 4.4), .62, rand(2, 3.8), rand(-1, 1), rand(.1, .8), rand(-1, 1));
  },
};

// ---------- 現場を組み立てる ----------
const obj = new THREE.Object3D();
function putDecor(o, cell, n) { o.traverse(q => { if (q.isMesh) q.castShadow = q.receiveShadow = true; }); o.updateMatrix(); o.matrixAutoUpdate = false; C.decor.set(cell, { o, base: o.matrix.clone(), n }); scene.add(o); }
function dress(site) {
  // 屋上の水槽と室外機、壁の看板
  const roof = []; for (let i = 0; i < C.n; i++) if (C.type[i] === CT.SLAB && C.ext[i] & 4) roof.push(i);
  if (!roof.length) return;
  const at = (fx, fz) => { let b = roof[0], bd = 1e9; const xs = roof.map(i => C.x[i]), zs = roof.map(i => C.z[i]); const x = Math.min(...xs) + (Math.max(...xs) - Math.min(...xs)) * fx, z = Math.min(...zs) + (Math.max(...zs) - Math.min(...zs)) * fz; for (const i of roof) { const d = Math.hypot(C.x[i] - x, C.z[i] - z) - C.y[i] * .5; if (d < bd && !C.decor.has(i)) { bd = d; b = i; } } return b; };
  if (SITES[site].tank) {
    const c = at(.3, .4), g = new THREE.Group(), t = new THREE.Mesh(new THREE.CylinderGeometry(.85, .85, 1.5, 18), new THREE.MeshStandardMaterial({ color: 0xb9c4c2, map: TX.paint, roughness: .55 })); t.position.y = 1.75; g.add(t);
    const l = new THREE.Mesh(new THREE.CylinderGeometry(.2, .88, .22, 18), t.material); l.position.y = 2.6; g.add(l); for (let k = 0; k < 4; k++) { const p = new THREE.Mesh(new THREE.BoxGeometry(.1, 1, .1), M.dark); p.position.set(k & 1 ? .55 : -.55, .5, k & 2 ? .55 : -.55); g.add(p); }
    g.position.set(C.x[c], C.y[c] + .17, C.z[c]); putDecor(g, c, 9);
  }
  for (const [a, b] of [[.62, .3], [.78, .3], [.7, .75]]) {
    const c = at(a, b), g = new THREE.Group(), q = new THREE.Mesh(new THREE.BoxGeometry(1, .85, .5), new THREE.MeshStandardMaterial({ color: 0xcfcdc3, map: TX.paint, roughness: .6 })); q.position.y = .5; g.add(q);
    const f = new THREE.Mesh(new THREE.CylinderGeometry(.3, .3, .05, 18).rotateX(Math.PI / 2), M.dark); f.position.set(-.15, .5, .26); g.add(f); g.position.set(C.x[c], C.y[c] + .17, C.z[c]); g.rotation.y = rand(-.1, .1); putDecor(g, c, 3);
  }
  if (site === 0 || site === 2) {
    const txt = site === 0 ? ['貸ビル\nテナント募集', '#fff', '#b3261c'] : ['ひまわり団地\n５号棟', '#2a3c33', '#e8e2cc'];
    let best = -1, bz = -1e9; for (let i = 0; i < C.n; i++) if (C.bld[i] === 0 && C.ext[i] & 16 && C.type[i] !== CT.WIN && C.gy[i] === (site === 0 ? 10 : 16) && Math.abs(C.x[i] - (site === 0 ? 2.4 : 3)) < .5 && C.z[i] > bz) { best = i; bz = C.z[i]; }
    if (best >= 0) { const q = new THREE.Mesh(new THREE.BoxGeometry(2.5, 1.15, .1), [M.dark, M.dark, M.dark, M.dark, new THREE.MeshStandardMaterial({ map: label(txt[0], 512, 236, txt[1], txt[2], '900 88px "Hiragino Sans","Noto Sans JP","Yu Gothic",sans-serif'), roughness: .5 }), M.dark]); q.position.set(C.x[best], C.y[best], C.z[best] + .27); q.rotation.z = -.05; putDecor(q, best, 3); }
  }
}
function build(site) {
  for (const d of C.decor.values()) scene.remove(d.o);
  C.reset(); D.clear(); hopper.queue.length = 0; for (const s of shapes) { s.free.length = 0; s.hi = 0; s.m.count = 0; }
  SITES[site].build(C); C.finish();
  // 窓に面した側は「割れ口」にしない
  for (let i = 0; i < C.n; i++) { let m = C.orig[i]; const g = [[1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1]]; for (let d = 0; d < 6; d++) if (m & (1 << d)) { const j = C.at(C.gx[i] + g[d][0], C.gy[i] + g[d][1], C.gz[i] + g[d][2]); if (C.type[j] === CT.WIN) m &= ~(1 << d); } C.orig[i] = m; }
  const n = [0, 0, 0];
  for (let i = 0; i < C.n; i++) {
    const k = C.type[i] === CT.WIN ? 2 : C.type[i] === CT.BRICK ? 1 : 0, s = n[k]++; cellMesh[i] = k; cellSlot[i] = s;
    const m = allCellMeshes[k]; obj.position.set(C.x[i], C.y[i], C.z[i]); obj.rotation.set(0, k === 2 && C.ext[i] & 3 ? Math.PI / 2 : 0, 0); if (k === 2) obj.scale.set(1, 1, 1); else obj.scale.set(C.hx[i] * 2, C.hy[i] * 2, C.hz[i] * 2);
    obj.updateMatrix(); m.setMatrixAt(s, obj.matrix);
    if (k < 2) { m.geometry.attributes.iInfo.setXYZW(s, 0, C.orig[i], C.ext[i], C.tint[i]); m.geometry.attributes.iRest.setXYZ(s, C.x[i], C.y[i], C.z[i]); }
  }
  allCellMeshes.forEach((m, k) => { m.count = n[k]; m.instanceMatrix.needsUpdate = true; if (k < 2) { m.geometry.attributes.iInfo.needsUpdate = true; m.geometry.attributes.iRest.needsUpdate = true; } });
  dress(site);
  for (let b = 0; b < MN; b++) for (let a = 0; a < MN; a++) mask[a + b * MN] = 118 + Math.sin(a * .13) * Math.cos(b * .11) * 34 + rand(-14, 14); maskDirty = true;
  for (const B of C.blds) for (const i of B.cells) if (C.gy[i] === 0) stamp(C.x[i], C.z[i], 1.6, .12);
  // 最初から少しだけ散らばっている瓦礫
  for (let k = 0; k < 46; k++) { const p = pieces(k % 4 ? CT.WALL : CT.BRICK)[0], a = rand(0, 6.28), r = Math.sqrt(Math.random()) * 1.7; spawnPiece(p[0], Math.min(p[1], .24), p[2], p[3], -3.2 + Math.cos(a) * r, rand(.3, 1.4), -.4 + Math.sin(a) * r * .8, 0, 0, 0); }
}
function start(site, keep) {
  G.site = site; build(site); ex.reset(0, 3.4); dust.clear();
  if (!keep) { G.yen = 0; G.mass = 0; G.n = 0; }
  Object.assign(G, { siteYen: 0, siteMass: 0, done: false, t: 0, brokeN: 0, trauma: 0, slow: 0, popYen: 0, popT: 0, popN: 0, combo: 0, load: { n: 0, mass: 0, value: 0 }, wave: 0 });
  hopper.eaten = 0; view.zoom = 1; view.yaw = 0; aim = null; $('done').hidden = true; $('menu').hidden = true; $('site').textContent = SITES[site].name; if (G.hint > 0) setHint(0);
  camF.set(ex.x, 0, ex.z - 2.5); hud();
}

// ---------- 重機まわりの当たり ----------
const chassis = {
  x: 0, z: 0, moving: false, c: 1, s: 0,
  collide(D, i) {
    const dx = D.x[i] - this.x, dz = D.z[i] - this.z, y = D.y[i], r = D.r[i], d2 = dx * dx + dz * dz;
    if (d2 > 9 || y > 3.1) return;
    if (y < 1.05 + r) {
      const lx = dx * this.c - dz * this.s, lz = dx * this.s + dz * this.c, px = HALF.x + r - Math.abs(lx), pz = HALF.z + r - Math.abs(lz);
      if (px > 0 && pz > 0) { let ux = 0, uz = 0; if (px < pz) ux = Math.sign(lx) * Math.min(px, .07); else uz = Math.sign(lz) * Math.min(pz, .07); D.x[i] += ux * this.c + uz * this.s; D.z[i] += -ux * this.s + uz * this.c; D.touch[i] = 1; }
    } else if (d2 < 3.6) { const d = Math.sqrt(d2) || .01, p = .05 / d; D.x[i] += dx * p; D.z[i] += dz * p; D.touch[i] = 1; if (y > 2.4) D.y[i] = Math.max(D.y[i], 2.6 + r); }
  },
};
const tmp = [];
const env = {
  cells: C, hopper, chassis, bucket: ex.pose, bucketPrev: ex.prev,
  hopperDist: (x, z) => hopper.dist(x, z),
  // 自動で近づくとき、回収機とコンベヤをはさんで反対側なら左側を回り込む
  route(e, t) {
    const a = e.z - hopper.z, b = t.z - hopper.z, W = hopper.x - 4.7;
    if (Math.abs(a) > 6.5 && Math.abs(b) < 2) return [t.x, t.z];
    if (e.x > W && (a * b < 0 || (Math.abs(a) < 2 && t.x > W && t.kind !== 'hopper'))) return [W - .8, hopper.z + Math.sign(a || 1) * Math.max(3.6, Math.min(5, Math.abs(a)))];
    if (e.x <= W && t.x > W && a * b < 0) return [W - .4, hopper.z + Math.sign(b) * 5.2];
    return [t.x, t.z];
  },
  blockChassis(e) {
    e.x = clamp(e.x, -18, 18); e.z = clamp(e.z, -18, 18);
    const push = (cx, cz, hx, hz, R) => { const qx = clamp(e.x, cx - hx, cx + hx), qz = clamp(e.z, cz - hz, cz + hz), dx = e.x - qx, dz = e.z - qz, d = Math.hypot(dx, dz); if (d < R && d > 1e-4) { e.x += dx / d * (R - d); e.z += dz / d * (R - d); return true; } };
    push(hopper.x, hopper.z, hopper.O, hopper.O, 2.05); push(12, hopper.z, 3, .6, 1.9); push(PILE.x, PILE.z, hopper.pileR * .6, hopper.pileR * .6, 2.1);
    tmp.length = 0; C.near(e.x, 1.1, e.z, 2.3, tmp); for (const k of tmp) if (C.gy[k] < 4 && C.type[k] !== CT.WIN) push(C.x[k], C.z[k], C.hx[k], C.hz[k], 2.0);
  },
  // バケットと腕が建物に当たったら、速さに応じて壊す。戻り値: 壊した数 / 'block' / 'side'
  hitBuilding(e, dt) {
    const P = e.pose, Q = e.prev, B = BUCKET;
    // 回収機の側面には突っ込まない
    if (P.y < 3.8) for (const w of [-B.hw, 0, B.hw]) for (const p of B.pts) { const a = p[0] * P.cc + p[1] * P.sc, y = P.y - p[0] * P.sc + p[1] * P.cc; if (y < hopper.R + .1 && hopper.dist(P.x + a * P.dx + w * P.sx, P.z + a * P.dz + w * P.sz) < hopper.O + .06) return 'side'; }
    if (!C.standing) return 0;
    tmp.length = 0; C.overlapBucket(P, tmp);
    const nb = tmp.length;
    if (P.y > 1.4) for (const p of e.armPoints([])) { const l = C.near(p[0], p[1], p[2], .25, []); for (const k of l) if (!tmp.includes(k)) tmp.push(k); }
    if (!tmp.length) return 0;
    const vx = (P.x - Q.x) / dt, vy = (P.y - Q.y) / dt, vz = (P.z - Q.z) / dt, sp = Math.min(11, Math.hypot(vx, vy, vz) + Math.abs(P.c - Q.c) / dt * .8);
    let n = 0, left = 0, cx = 0, cy = 0, cz = 0;
    tmp.forEach((k, q) => { if (C.damage(k, (sp * sp * .06 + .075) * (q < nb ? 1 : .7), vx, vy, vz, sp)) { n++; cx += C.x[k]; cy += C.y[k]; cz += C.z[k]; } else if (C.state[k] === 1) { left++; if (Math.random() < .12) { const v = rand(.4, .7); chips.add(C.x[k], C.y[k], C.z[k], rand(-1, 1), rand(0, 1), rand(-1, 1), v, v, v * .9); } } });
    if (n) {
      n += C.splash(cx / n, cy / n, cz / n, clamp(.5 + sp * .12, .55, 1.6), .35 + sp * .13, vx, vy, vz, sp);
      G.trauma = Math.min(1, G.trauma + .05 + Math.min(.34, n * .012 + sp * .014)); buzz(12 + Math.min(30, n));
      return left ? 'block' : n;
    }
    return left ? 'block' : 0;
  },
};
let lastBuzz = 0; const buzz = ms => { const t = performance.now(); if (navigator.vibrate && t - lastBuzz > 90) { lastBuzz = t; try { navigator.vibrate(ms); } catch (e) { } } };

// ---------- 視点 ----------
const view = { yaw: 0, zoom: 1, pitch: .86 }, camF = new THREE.Vector3(), camV = new THREE.Vector3(); let vw = 1, vh = 1, shake = 0;
function resize() { vw = innerWidth; vh = innerHeight; renderer.setPixelRatio(Math.min(devicePixelRatio || 1, Q.pr)); renderer.setSize(vw, vh, false); camera.aspect = vw / vh; camera.fov = vw < vh ? 50 : 38; camera.updateProjectionMatrix(); }
function placeCamera(dt) {
  const portrait = vw < vh, P = ex.pose, t = Math.tan(camera.fov * Math.PI / 360);
  const need = portrait ? 15.2 : 20, dist = Math.max(need / (2 * t * (portrait ? camera.aspect : 1)), 16) * view.zoom;
  const fx = ex.x + (P.x - ex.x) * .34, fz = ex.z + (P.z - ex.z) * .3, sy = Math.sin(view.yaw), cy = Math.cos(view.yaw), up = portrait ? 2.6 : 2;
  camV.set(fx - sy * up, .8, fz - cy * up); camF.lerp(camV, 1 - Math.exp(-dt * 4));
  const h = Math.sin(view.pitch) * dist, r = Math.cos(view.pitch) * dist;
  camera.position.set(camF.x + sy * r, camF.y + h, camF.z + cy * r); camera.lookAt(camF);
  if (!calm && G.trauma > 0) { const k = G.trauma * G.trauma * .55, q = performance.now() * .001; camera.position.x += Math.sin(q * 61) * k; camera.position.y += Math.sin(q * 73 + 2) * k; camera.position.z += Math.sin(q * 57 + 4) * k; }
  scene.fog.near = dist + 14; scene.fog.far = dist + 78; camera.updateMatrixWorld();
  sun.target.position.set(Math.round(camF.x), 0, Math.round(camF.z - 1)); sun.position.copy(sun.target.position).add(SUN); sun.target.updateMatrixWorld();
}

// ---------- 入力 ----------
const input = { stick: { x: 0, y: 0 }, target: null }, ray = new THREE.Raycaster(), v2 = new THREE.Vector2(), v3 = new THREE.Vector3();
let aim = null; const ptr = new Map(), keys = {};
function pick(px, py) {
  v2.set(px / vw * 2 - 1, 1 - py / vh * 2); ray.setFromCamera(v2, camera); const o = ray.ray.origin, d = ray.ray.direction;
  const tc = C.raycast(o, d, 120);
  // 回収機
  const th = (hopper.R - o.y) / d.y, hx = o.x + d.x * th, hz = o.z + d.z * th, t0 = -o.y / d.y;
  let inH = hopper.dist(hx, hz) < hopper.O + .35 ? th : -1;
  if (inH < 0) for (let k = 1; k <= 4; k++) { const t = th + (t0 - th) * k / 5; if (hopper.dist(o.x + d.x * t, o.z + d.z * t) < hopper.O) { inH = t; break; } }
  if (inH > 0 && (tc < 0 || inH < tc)) return { x: o.x + d.x * inH, y: o.y + d.y * inH, z: o.z + d.z * inH, kind: 'hopper' };
  if (tc > 0) return { x: o.x + d.x * tc, y: o.y + d.y * tc, z: o.z + d.z * tc, kind: 'cell' };
  const t = d.y < -.02 ? t0 : 80; return { x: clamp(o.x + d.x * t, -LIMIT, LIMIT), y: 0, z: clamp(o.z + d.z * t, -LIMIT, LIMIT), kind: 'ground' };
}
function trackAim() {   // 押さえている間、同じ視線の先を狙い続ける（壁が抜けたら奥へ進む）
  if (!aim) { input.target = null; return; }
  if (aim.raw) { input.target = { ...aim.p }; return; }   // 自動テスト用
  if (aim.lock) { if (ex.mode !== 'closed' || Math.hypot(input.stick.x, input.stick.y) > .1) { aim = null; input.target = null; } else input.target = { ...aim.p }; return; }   // 「回収機へ」は一度押せば自分で向かう
  v3.set(aim.p.x, aim.p.y, aim.p.z).project(camera);
  const px = (v3.x + 1) / 2 * vw + aim.dx, py = (1 - v3.y) / 2 * vh + aim.dy, on = px > 4 && px < vw - 4 && py > 4 && py < vh - 4;
  if (on || aim.dx || aim.dy) aim.p = pick(clamp(px, 4, vw - 4), clamp(py, 4, vh - 4));   // 画面の外に出た狙いはそのまま覚えておく
  aim.dx = aim.dy = 0;
  const p = aim.p, t = input.target = { ...p }; if (p.kind === 'hopper') { t.x = hopper.x + clamp(p.x - hopper.x, -.5, .5); t.z = hopper.z + clamp(p.z - hopper.z, -.5, .5); }
}
const LIFT = 46;   // 指に隠れないよう、指の少し上を狙う
canvas.addEventListener('pointerdown', e => {
  e.preventDefault(); snd.start(); begin(); try { canvas.setPointerCapture(e.pointerId); } catch (_) { }
  ptr.set(e.pointerId, { x: e.clientX, y: e.clientY });
  if (ptr.size === 1) { const l = e.pointerType === 'touch' ? LIFT : 0; aim = { id: e.pointerId, p: pick(e.clientX, e.clientY - l), dx: 0, dy: 0 }; ex.planted = false; }
  else aim = null;
});
canvas.addEventListener('pointermove', e => {
  const p = ptr.get(e.pointerId); if (!p) return; const dx = e.clientX - p.x, dy = e.clientY - p.y;
  if (ptr.size >= 2) {   // 2本指: 視点の回転と拡大
    const o = [...ptr.entries()].find(q => q[0] !== e.pointerId)[1];
    const a0 = Math.atan2(p.y - o.y, p.x - o.x), l0 = Math.hypot(p.x - o.x, p.y - o.y); p.x = e.clientX; p.y = e.clientY;
    let da = Math.atan2(p.y - o.y, p.x - o.x) - a0; if (da > Math.PI) da -= 2 * Math.PI; if (da < -Math.PI) da += 2 * Math.PI;
    view.yaw += da; view.zoom = clamp(view.zoom * l0 / Math.max(20, Math.hypot(p.x - o.x, p.y - o.y)), .55, 1.6); return;
  }
  p.x = e.clientX; p.y = e.clientY; if (aim && aim.id === e.pointerId) { aim.dx += dx; aim.dy += dy; }
});
const up = e => { ptr.delete(e.pointerId); if (aim && aim.id === e.pointerId) aim = null; };
for (const t of ['pointerup', 'pointercancel', 'lostpointercapture']) canvas.addEventListener(t, up);
canvas.addEventListener('contextmenu', e => e.preventDefault());
canvas.addEventListener('wheel', e => { e.preventDefault(); view.zoom = clamp(view.zoom * (1 + e.deltaY * .001), .55, 1.6); }, { passive: false });
document.addEventListener('touchmove', e => { if (!e.target.closest || !e.target.closest('.panel')) e.preventDefault(); }, { passive: false });
document.addEventListener('gesturestart', e => e.preventDefault()); document.addEventListener('dblclick', e => e.preventDefault());
const stick = $('stick'), knob = $('knob'); let sid = null, st0 = null;
function setStick(e) { const r = stick.getBoundingClientRect(), R = r.width / 2; let x = (e.clientX - r.left - R) / (R * .72), y = (e.clientY - r.top - R) / (R * .72); const l = Math.hypot(x, y); if (l > 1) { x /= l; y /= l; } knob.style.transform = `translate(${x * R * .55}px,${y * R * .55}px)`; st0 = [x, y]; }
stick.addEventListener('pointerdown', e => { e.preventDefault(); snd.start(); begin(); sid = e.pointerId; try { stick.setPointerCapture(sid); } catch (_) { } setStick(e); });
stick.addEventListener('pointermove', e => { if (e.pointerId === sid) setStick(e); });
for (const t of ['pointerup', 'pointercancel', 'lostpointercapture']) stick.addEventListener(t, e => { if (e.pointerId === sid) { sid = null; st0 = null; knob.style.transform = ''; } });
$('go').addEventListener('pointerdown', e => { e.preventDefault(); aim = { id: e.pointerId, p: { x: hopper.x, y: hopper.R, z: hopper.z, kind: 'hopper' }, dx: 0, dy: 0, lock: true }; try { $('go').setPointerCapture(e.pointerId); } catch (_) { } });
for (const t of ['touchend', 'click']) document.addEventListener(t, () => { if (G.started) snd.start(); }, { passive: true });   // iPhone は指を離した時にしか音を出せない
const act = $('act');
function action() { snd.start(); begin(); if (ex.mode === 'open') { ex.scoop(); snd.clank(); } else if (ex.mode === 'closed') { ex.dump(); snd.clank(); } hud(); }
act.addEventListener('pointerdown', e => { e.preventDefault(); action(); });
addEventListener('keydown', e => { keys[e.code] = 1; if (e.code === 'Space' && !e.repeat) { e.preventDefault(); action(); } }); addEventListener('keyup', e => { keys[e.code] = 0; });
addEventListener('blur', () => { for (const k in keys) keys[k] = 0; ptr.clear(); aim = null; });
function readStick() { let x = 0, y = 0; if (st0) [x, y] = st0; else { x = (keys.KeyD || keys.ArrowRight ? 1 : 0) - (keys.KeyA || keys.ArrowLeft ? 1 : 0); y = (keys.KeyS || keys.ArrowDown ? 1 : 0) - (keys.KeyW || keys.ArrowUp ? 1 : 0); } const c = Math.cos(view.yaw), s = Math.sin(view.yaw); input.stick.x = x * c + y * s; input.stick.y = -x * s + y * c; }

// ---------- 画面の表示 ----------
const yen = n => '¥' + Math.round(n).toLocaleString('ja-JP'); let shownYen = 0;
const HINTS = ['建物を<b>タッチ</b>。押さえたまま<b>なぞる</b>と壊し続ける', '瓦礫の<b>奥を押さえて手前へ引く</b>。バケットで掻き集める', '集まったら<b>すくう</b>ボタン', '<b>回収機を押さえて</b>、真上に来たら<b>あける</b>', '左のスティックで<b>走行</b>。指2本で視点を回す・拡大'];
function setHint(i) { if (G.hint === i) return; G.hint = i; const h = $('hint'); if (i < 0 || i >= HINTS.length) { h.classList.remove('on'); return; } h.innerHTML = HINTS[i]; h.classList.add('on'); }
let toastT = 0; function toast(s) { const t = $('toast'); t.textContent = s; t.classList.remove('on'); void t.offsetWidth; t.classList.add('on'); toastT = 1.5; }
function remain() { let m = 0; for (let i = 0; i < D.hi; i++) if (D.alive[i]) m += D.mass[i]; for (let i = 0; i < C.n; i++) if (C.state[i] === 1 || C.state[i] === 2) m += AVG[C.type[i]]; return m; }
function hud() {
  $('ton').textContent = (G.mass / 1000).toFixed(1); $('pcs').textContent = G.n.toLocaleString('ja-JP');
  const R = remain(), p = G.siteMass ? G.siteMass / (G.siteMass + R) : 0; G.prog = p; $('bar').style.width = (p * 100).toFixed(1) + '%'; $('pct').textContent = Math.floor(p * 100) + '%';
  const closed = ex.mode !== 'open', L = G.load.n; act.classList.toggle('full', closed); $('actT').textContent = closed ? 'あける' : 'すくう'; $('actN').textContent = L ? L + '個' : closed ? '空' : '';
  act.style.setProperty('--f', clamp(L / 95, 0, 1)); act.classList.toggle('hot', !closed && L > 32);
}
function begin() { if (G.started) return; G.started = true; setHint(store.get('kaitai.taught') ? -1 : 0); }
const pop = $('pop');
function finishSite() {
  G.done = true; snd.fanfare(); const s = Math.round(G.t); $('dT').textContent = `${s / 60 | 0}分${String(s % 60).padStart(2, '0')}秒`; $('dM').textContent = (G.siteMass / 1000).toFixed(1) + ' t'; $('dY').textContent = yen(G.siteYen); $('dP').textContent = Math.floor(G.prog * 100) + '%'; G.wave = .01; toast('現場クリア'); setHint(-1); setTimeout(() => { if (G.done) $('done').hidden = false; }, 2200);
}
$('gear').onclick = () => { snd.start(); $('menu').hidden = false; }; $('close').onclick = () => { $('menu').hidden = true; };
$('redo').onclick = () => start(G.site); $('again').onclick = () => start(G.site, true); $('next').onclick = () => start((G.site + 1) % SITES.length, true); $('stay').onclick = () => { $('done').hidden = true; };
$('sites').innerHTML = SITES.map((s, i) => `<button data-i="${i}">${s.name}</button>`).join(''); $('sites').onclick = e => { const b = e.target.closest('button'); if (b) start(+b.dataset.i, true); };
const mute = $('mute'); const setMute = m => { snd.mute(m); mute.textContent = m ? '音：オフ' : '音：オン'; store.set('kaitai.mute', m ? '1' : ''); }; mute.onclick = () => { snd.start(); setMute(snd.on); }; setMute(!!store.get('kaitai.mute'));
document.addEventListener('visibilitychange', () => { if (snd.ctx) document.hidden ? snd.ctx.suspend() : snd.ctx.resume(); });

// ---------- 1ステップ ----------
let frame = 0, scrapeA = 0, armA = 0, impA = 0;
function step() {
  const dt = 1 / 60; frame++; G.t += G.done ? 0 : dt; readStick();
  ex.drag = clamp(D.stat.bucketTouch / 170, 0, 1) * (ex.mode === 'open' ? 1 : .5) + clamp(G.load.mass / 9000, 0, .5);
  ex.update(dt, input, env);
  chassis.x = ex.x; chassis.z = ex.z; chassis.c = Math.cos(ex.track); chassis.s = Math.sin(ex.track); chassis.moving = ex.moving;
  if (frame % 5 === 0) D.updateHeight();
  C.update(dt, D, chassis);
  hopper.queue.length = 0; D.step(env);
  // 破砕して換金
  if (hopper.queue.length) {
    const seen = new Set(); let q = 0;
    for (const i of hopper.queue) {
      if (seen.has(i) || !D.alive[i] || D.y[i] > 1.02) continue; seen.add(i); if (++q > 4) break;
      G.yen += D.value[i]; G.siteYen += D.value[i]; G.mass += D.mass[i]; G.siteMass += D.mass[i]; G.n++; G.popYen += D.value[i]; G.popN++; G.popT = .9; hopper.active = 1; hopper.eaten += D.mass[i];
      if (G.popN % 3 === 1) snd.coin(G.popN / 3 | 0); if (Math.random() < .35) dust.add(D.x[i], 1.3, D.z[i], rand(.8, 1.5), .3, rand(.7, 1.3), rand(-.4, .4), rand(.7, 1.6), rand(-.4, .4)); const v = rand(.45, .7); chips.add(D.x[i], 1.2, D.z[i], rand(-1.6, 1.6), rand(2, 4.6), rand(-1.6, 1.6), v, v * .94, v * .86);
      G.trauma = Math.max(G.trauma, .16); removePiece(i);
    }
  }
  hopper.active = Math.max(0, hopper.active - dt * .8);
  // 地面をならす
  const P = ex.pose, Q = ex.prev;
  if (ex.y < 2.2) {
    let lo = 1e9, u = 0; for (const p of BUCKET.pts) { const y = P.y - p[0] * P.sc + p[1] * P.cc; if (y < lo) { lo = y; u = p[0] * P.cc + p[1] * P.sc; } }
    if (lo < .14 && ex.speed > .15) { for (let k = -4; k <= 4; k++) { const w = k / 4 * BUCKET.hw; stamp(P.x + u * P.dx + w * P.sx, P.z + u * P.dz + w * P.sz, .34, -.5); } if (Math.random() < Math.min(.3, ex.speed * .05)) dust.add(P.x + rand(-.8, .8), .25, P.z + rand(-.8, .8), rand(.8, 1.5), .16, rand(.7, 1.4), 0, .25, 0); }
  }
  const s = D.stat;
  if (s.impactMass > 60) { snd.impact(clamp(s.impactMass / 2600, .04, 1)); if (Math.random() < .5) dust.add(s.impactX, .2, s.impactZ, rand(1, 1.9), clamp(s.impactMass / 2500, .08, .34), rand(.9, 1.8), rand(-.5, .5), .3, rand(-.5, .5)); G.trauma = Math.min(.9, G.trauma + clamp(s.impactMass / 26000, 0, .07)); stamp(s.impactX, s.impactZ, 1, .035); }
  if (fx.smash || fx.drop || fx.glass) {
    const n = fx.smash + fx.drop, k = n || 1; if (fx.smash) snd.smash(clamp(fx.smash / 14 + .2, 0, 1), fx.brick > n / 2); else if (fx.drop > 2) snd.smash(clamp(fx.drop / 40, .1, .9), false);
    if (fx.glass) snd.glass(); if (fx.drop > 5) { G.trauma = Math.min(1, G.trauma + fx.drop * .004); for (let q = 0; q < 2; q++) { const a = rand(0, 6.28); dust.add(fx.sx / k + Math.cos(a) * 2, .7, fx.sz / k + Math.sin(a) * 2, rand(2.4, 4.6), .6, rand(1.8, 3.6), Math.cos(a) * 3.6, rand(.2, .8), Math.sin(a) * 3.2); } }
    fx = { smash: 0, sx: 0, sy: 0, sz: 0, brick: 0, glass: 0, drop: 0 };
  }
  const grind = clamp(s.bucketTouch / 90, 0, 1) * clamp(ex.speed / 2.4, 0, 1); scrapeA += (grind - scrapeA) * .25; armA += (clamp(ex.speed / 4, 0, 1) - armA) * .2; impA += (clamp(s.moving / 500, 0, 1) - impA) * .1;
  if (grind > .5) buzz(6);
  G.trauma = Math.max(0, G.trauma - dt * 1.5); if (scrapeA > .3) G.trauma = Math.max(G.trauma, scrapeA * .16);
  const jig = (Math.abs(ex.vel) > .3 ? Math.sin(G.t * 31) * .012 : 0) + ex.blocked * Math.sin(frame * 1.9) * .015; ex.bob = jig + Math.sin(G.t * 40) * .0025; ex.tilt[0] = jig * .5; ex.tilt[1] = jig * .7;
  if (Math.abs(ex.vel) > .8 && Math.random() < .16) dust.add(ex.x - chassis.c * 1.8 * Math.sign(ex.vel), .2, ex.z + chassis.s * 1.8 * Math.sign(ex.vel), rand(.9, 1.6), .15, 1.2, 0, .3, 0);
  if (Math.random() < .05 + ex.drag * .2) { const c = Math.cos(ex.yaw), z = Math.sin(ex.yaw); dust.add(ex.x - 1.2 * c + .95 * z, 2.85, ex.z + 1.2 * z + .95 * c, .35, .12, .8, 0, 1.2, 0); }
  if (G.popT > 0) { G.popT -= dt; if (G.popT <= 0) { if (G.popN > 20) snd.register(); G.popYen = 0; G.popN = 0; } }
  if (G.wave) { G.wave += dt * 13; for (let a = 0; a < 60; a++) { const t = a / 60 * 6.283; stamp(Math.cos(t) * G.wave, Math.sin(t) * G.wave, 1.4, -.35); } if (G.wave > 34) G.wave = 0; }
  if (frame % 6 === 0) {
    G.load = D.load(P);
    if (G.started && !store.get('kaitai.taught')) {
      if (G.hint === 0 && G.brokeN > 40) setHint(1); else if (G.hint === 1 && ex.mode === 'open' && G.load.n > 26) setHint(2); else if ((G.hint === 1 || G.hint === 2) && ex.mode === 'closed' && G.load.n > 8) setHint(3);
      else if (G.hint === 3 && ex.mode === 'dump' && G.popN > 4) { setHint(4); G.hintT = G.t; } else if (G.hint === 4 && G.t - G.hintT > 9) { store.set('kaitai.taught', '1'); setHint(-1); }
    }
  }
  if (frame % 12 === 0) { hud(); if (!G.done && G.siteMass > 0 && !C.standing && !C.islands.length && (G.prog > .8 || D.count < 25)) finishSite(); }
}

// ---------- 描画への反映 ----------
const mat = new THREE.Matrix4(), mI = new THREE.Matrix4(), mC = new THREE.Matrix4(), qq = new THREE.Quaternion(), vv = new THREE.Vector3(), one = new THREE.Vector3(1, 1, 1);
function sync(dt, time) {
  const dirty = new Uint8Array(shapes.length);
  for (let i = 0; i < D.hi; i++) {
    if (!D.dirty[i] || !D.alive[i]) continue; D.dirty[i] = 0; const s = D.shape[i]; dirty[s] = 1;
    const a = shapes[s].m.instanceMatrix.array, o = D.slot[i] * 16, r = D.r[i], x = D.qx[i], y = D.qy[i], z = D.qz[i], w = D.qw[i];
    const x2 = x + x, y2 = y + y, z2 = z + z, xx = x * x2, xy = x * y2, xz = x * z2, yy = y * y2, yz = y * z2, zz = z * z2, wx = w * x2, wy = w * y2, wz = w * z2;
    a[o] = (1 - yy - zz) * r; a[o + 1] = (xy + wz) * r; a[o + 2] = (xz - wy) * r; a[o + 3] = 0; a[o + 4] = (xy - wz) * r; a[o + 5] = (1 - xx - zz) * r; a[o + 6] = (yz + wx) * r; a[o + 7] = 0; a[o + 8] = (xz + wy) * r; a[o + 9] = (yz - wx) * r; a[o + 10] = (1 - xx - yy) * r; a[o + 11] = 0; a[o + 12] = D.x[i]; a[o + 13] = D.y[i]; a[o + 14] = D.z[i]; a[o + 15] = 1;
  }
  shapes.forEach((s, i) => { if (dirty[i]) s.m.instanceMatrix.needsUpdate = true; });
  if (C.dirtyVis.size) {
    for (const i of C.dirtyVis) { const k = cellMesh[i], m = allCellMeshes[k], s = cellSlot[i]; if (C.state[i] === 3) { m.setMatrixAt(s, ZERO); m.instanceMatrix.needsUpdate = true; } else if (k < 2) { m.geometry.attributes.iInfo.setX(s, C.open[i]); m.geometry.attributes.iInfo.needsUpdate = true; } }
    C.dirtyVis.clear();
  }
  for (const I of C.islands) {
    qq.set(I.q[0], I.q[1], I.q[2], I.q[3]); mI.compose(vv.set(I.p[0], I.p[1], I.p[2]), qq, one).multiply(mC.makeTranslation(-I.c[0], -I.c[1], -I.c[2]));
    for (const i of I.cells) {
      const k = cellMesh[i], m = allCellMeshes[k]; if (k === 2 && C.ext[i] & 3) mat.makeRotationY(Math.PI / 2); else if (k === 2) mat.identity(); else mat.makeScale(C.hx[i] * 2, C.hy[i] * 2, C.hz[i] * 2); mat.setPosition(C.x[i], C.y[i], C.z[i]);
      m.setMatrixAt(cellSlot[i], mat.premultiply(mI)); m.instanceMatrix.needsUpdate = true; const d = C.decor.get(i); if (d) d.o.matrix.multiplyMatrices(mI, d.base);
    }
  }
  if (maskDirty) { maskTex.needsUpdate = true; maskDirty = false; }
  ex.updateModel(time);
  for (let k = 0; k < 2; k++) HM.rolls[k].rotation.x += (k ? -1 : 1) * dt * (1.2 + hopper.active * 7);
  HM.light.visible = hopper.active > .05 ? time * 6 % 1 < .55 : true;
  { HM.bt += dt * 2.2; const n = Math.round(hopper.active * 60); HM.bits.count = n; for (let i = 0; i < n; i++) { const t = (i * .61803 * HM.L + HM.bt) % HM.L; obj.position.set(t, .13, Math.sin(i * 12.9) * .3); obj.rotation.set(i, i * 2, 0); obj.scale.setScalar(.7 + (i * 7 % 5) * .16); obj.updateMatrix(); HM.bits.setMatrixAt(i, obj.matrix); } HM.bits.instanceMatrix.needsUpdate = true; }
  hopper.pileR += (Math.min(3.1, .25 + Math.cbrt(hopper.eaten / 1000) * .5) - hopper.pileR) * Math.min(1, dt * 2); HM.pile.scale.setScalar(hopper.pileR);
  // 狙いの印
  const t = input.target; ring.visible = !!t; if (t) { ring.position.set(t.x, t.kind === 'hopper' ? hopper.R + .2 : t.y + .06, t.z); const k = t.kind === 'hopper' ? 1.7 : 1 + Math.sin(time * 7) * .05; ring.scale.setScalar(k); }
  if (!C.standing && G.prog > .6 && !G.done) { let n = 0; for (let i = 0; i < D.hi && n < 12; i++) if (D.alive[i] && !D.awake[i] && (i * 7 + (time / 3 | 0)) % 3 === 0) { obj.position.set(D.x[i], D.y[i] + 1.1 + Math.sin(time * 4 + i) * .15, D.z[i]); obj.rotation.set(0, time * 2, 0); obj.scale.setScalar(1); obj.updateMatrix(); marks.setMatrixAt(n++, obj.matrix); } marks.count = n; marks.instanceMatrix.needsUpdate = true; } else marks.count = 0;
  dust.update(dt); chips.update(dt);
  shownYen += (G.yen - shownYen) * Math.min(1, dt * 9); if (Math.abs(G.yen - shownYen) < 5) shownYen = G.yen; $('yen').textContent = yen(shownYen);
  if (G.popT > 0) { v3.set(hopper.x, hopper.R + 1.2, hopper.z).project(camera); pop.style.transform = `translate(${clamp((v3.x + 1) / 2 * vw, 122, vw - 122)}px,${clamp((1 - v3.y) / 2 * vh, 190, vh - 160)}px) translate(-50%,-100%) scale(${1 + Math.min(.45, G.popN / 160)})`; pop.innerHTML = `<b>+${yen(G.popYen)}</b><i>${G.popN}個</i>`; pop.style.opacity = Math.min(1, G.popT * 3); } else pop.style.opacity = 0;
  { // 回収機が画面の外にあるときの案内
    v3.set(hopper.x, hopper.R, hopper.z).project(camera); const x = (v3.x + 1) / 2 * vw, y = (1 - v3.y) / 2 * vh, off = x < 20 || x > vw - 20 || y < 100 || y > vh - 150, go = $('go');
    go.hidden = !(off && ex.mode === 'closed'); if (!go.hidden) { const cx = vw / 2, cy = vh / 2; go.style.transform = `translate(${clamp(x, 74, vw - 74)}px,${clamp(y, 175, vh - 200)}px) translate(-50%,-50%)`; go.firstElementChild.style.transform = `rotate(${Math.atan2(y - cy, x - cx)}rad)`; }
  }
  if (toastT > 0 && (toastT -= dt) <= 0) $('toast').classList.remove('on');
  snd.frame({ scrape: scrapeA, rumble: impA, crush: hopper.active, track: clamp(Math.abs(ex.vel) / 3 + Math.abs(ex.turn) / 3, 0, 1), load: clamp(armA * .6 + ex.drag * .5 + ex.blocked * .4 + Math.abs(ex.vel) / 8, 0, 1), arm: armA });
}

// ---------- 画質の自動調整とループ ----------
const Q = { pr: Math.min(2, devicePixelRatio || 1), sh: 1, acc: 0, n: 0, hold: 0 };
function quality(ms) {
  if (ms > 120) return; Q.acc += ms; if (++Q.n < 80) return; const a = Q.acc / Q.n; Q.acc = Q.n = 0;
  if (a > 20.5) { if (Q.pr > 1.05) { Q.pr = Math.max(1, Q.pr - .3); resize(); } else if (Q.sh < 2) Q.sh = 2; else if (sun.shadow.mapSize.x > 1024) { sun.shadow.mapSize.set(1024, 1024); sun.shadow.map?.dispose(); sun.shadow.map = null; } else if (Q.pr > .75) { Q.pr -= .12; resize(); } }
}
let last = 0, acc = 0, rf = 0; const perf = { phys: 0, sync: 0, draw: 0 };
function loop(now) {
  requestAnimationFrame(loop); const ms = Math.min(100, now - last || 16); last = now; tick(ms); if (!manual) quality(ms);
}
let manual = false;
function tick(ms) {
  let dt = ms / 1000; const paused = !$('menu').hidden;
  if (!paused) { let k = 1; if (G.slow > 0) { G.slow -= dt; k = .45; } acc += dt * k; }
  placeCamera(dt); trackAim();
  const t0 = performance.now(); let n = 0; while (acc >= 1 / 60 - .0008 && n < 3) { step(); acc -= 1 / 60; n++; } if (n === 3) acc = 0;
  const t1 = performance.now(); sync(dt, performance.now() / 1000); const t2 = performance.now();
  if (rf++ % Q.sh === 0) renderer.shadowMap.needsUpdate = true; if (!manual || manual === 'draw') renderer.render(scene, camera); const t3 = performance.now();
  perf.phys = t1 - t0; perf.sync = t2 - t1; perf.draw = t3 - t2;
}
addEventListener('resize', resize); resize();
setInterval(() => { if (innerWidth !== vw || innerHeight !== vh) resize(); }, 500);   // iPhoneは復帰直後に古い画面の大きさを返すことがある
 start(0); placeCamera(1);
renderer.compile(scene, camera); $('load').classList.add('off');
// 動作確認用（自動テストから操作する）
window.__g = { G, C, D, ex, hopper, view, perf, Q, renderer, camera, start, action, input, setAim: p => { aim = p; }, project: (x, y, z) => { v3.set(x, y, z).project(camera); return [(v3.x + 1) / 2 * vw, (1 - v3.y) / 2 * vh]; }, manual(v) { manual = v; }, run(n, draw) { const t = performance.now(); let mx = 0; for (let i = 0; i < n; i++) { const a = performance.now(); placeCamera(1 / 60); trackAim(); step(); mx = Math.max(mx, performance.now() - a); } if (draw) { sync(1 / 60, G.t); renderer.shadowMap.needsUpdate = true; renderer.render(scene, camera); } return [(performance.now() - t) / n, mx]; } };
requestAnimationFrame(loop);
