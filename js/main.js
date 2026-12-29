// 進行・入力・描画の本体
import * as THREE from 'three';
import { Debris, S, LIMIT, BUCKET, copyPose } from './physics.js';
import { Cells, SITES, T as CT } from './building.js';
import { Excavator, REACH, TIPS } from './excavator.js';
import { Loader } from './loader.js';
import { chamfer } from './kit.js';
import { seeThrough, loadAssets, makeMaterials, cellMaterial, detailGeometry, groundMaterial, gearMaterial, mergeStatic, debrisShapes, windowGeometry, windowMaterial, machineShadow, Sky, SHAPES, label } from './looks.js';
import { Dust, Chips, Sound } from './effects.js';

const $ = id => document.getElementById(id);
const wrap = a => { while (a > Math.PI) a -= 2 * Math.PI; while (a < -Math.PI) a += 2 * Math.PI; return a; };
const clamp = (v, a, b) => v < a ? a : v > b ? b : v, rand = (a, b) => a + Math.random() * (b - a);
const calm = matchMedia('(prefers-reduced-motion:reduce)').matches;
const store = { get(k) { try { return localStorage.getItem(k); } catch (e) { return null; } }, set(k, v) { try { localStorage.setItem(k, v); } catch (e) { } } };

// ---------- 描画の土台 ----------
const canvas = $('c');
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
renderer.toneMapping = THREE.ACESFilmicToneMapping; renderer.toneMappingExposure = 1.12;
renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFSoftShadowMap; renderer.shadowMap.autoUpdate = false;
canvas.addEventListener('webglcontextlost', e => { e.preventDefault(); setTimeout(() => location.reload(), 400); });
const scene = new THREE.Scene(), HAZE = new THREE.Color(0xb3aa9a);
scene.background = HAZE; scene.fog = new THREE.Fog(HAZE, 50, 120);
const camera = new THREE.PerspectiveCamera(48, 1, 1, 240);
const AS = await loadAssets(renderer, k => { $('lp').style.width = (k * 100).toFixed(0) + '%'; });
scene.environment = AS.env; scene.environmentIntensity = 1.15;
const sun = new THREE.DirectionalLight(0xffe3bd, 3.5); sun.castShadow = true;
const SUN = new THREE.Vector3(-21, 23, 10);
Object.assign(sun.shadow.camera, { left: -26, right: 26, top: 26, bottom: -26, near: 2, far: 95 }); sun.target.position.set(0, 0, 0); sun.position.copy(SUN); sun.target.updateMatrixWorld();   // 影の範囲は敷地に固定
 sun.shadow.mapSize.set(2048, 2048); sun.shadow.bias = -.0005; sun.shadow.normalBias = .03; sun.shadow.radius = 2.2;
scene.add(sun, sun.target);
const M = makeMaterials(), sky = new Sky();

// ---------- 地面。R=粉塵と細かい破片, G=履帯の跡 ----------
const MN = 256, mask = new Uint8Array(MN * MN * 2), maskTex = new THREE.DataTexture(mask, MN, MN, THREE.RGFormat); maskTex.magFilter = maskTex.minFilter = THREE.LinearFilter; maskTex.unpackAlignment = 1;
let maskDirty = true;
const ground = new THREE.Mesh(new THREE.PlaneGeometry(260, 260).rotateX(-Math.PI / 2), groundMaterial(maskTex)); ground.receiveShadow = true; scene.add(ground);
function stamp(x, z, r, amt, ch = 0) {   // amt>0 で汚れる / <0 で綺麗になる
  const k = MN / 48, cx = (x + 24) * k, cz = (z + 24) * k, R = r * k;
  for (let b = Math.max(0, cz - R | 0); b <= Math.min(MN - 1, cz + R + 1 | 0); b++) for (let a = Math.max(0, cx - R | 0); a <= Math.min(MN - 1, cx + R + 1 | 0); a++) {
    const d = Math.hypot(a - cx, b - cz) / R; if (d > 1) continue;
    const i = (a + b * MN) * 2 + ch, f = amt < 0 ? Math.min(1, (1 - d) * 3) : (1 - d); mask[i] = clamp(mask[i] + amt * 255 * f, 0, 255);
  }
  maskDirty = true;
}

// ---------- 周囲: 仮囲いと、その外に広がる廃墟 ----------
const cellMats = [cellMaterial(false), cellMaterial(true)], cellSee = [cellMaterial(false, true), cellMaterial(true, true)], unitBox = new THREE.BoxGeometry(1, 1, 1);
{
  const inst = (g, m, n, f, shadow = true) => { const o = new THREE.InstancedMesh(g, m, n), d = new THREE.Object3D(); for (let i = 0; i < n; i++) { d.scale.set(1, 1, 1); d.rotation.set(0, 0, 0); f(d, i); d.updateMatrix(); o.setMatrixAt(i, d.matrix); } o.frustumCulled = false; o.castShadow = shadow; o.receiveShadow = true; scene.add(o); return o; };
  let sd = 11; const r = () => (sd = sd * 16807 % 2147483647) / 2147483647;
  const F = 21.2, W = 2.12, N = 20, put = (d, i, off, y) => { const s = i / N | 0, k = (i % N) * W - F + W / 2, e = F + off; d.position.set(s < 2 ? k : (s === 2 ? -e : e), y, s < 2 ? (s ? e : -e) : k); d.rotation.y = s < 2 ? 0 : Math.PI / 2; };
  const rib = new THREE.BoxGeometry(W - .02, 2.7, .05, 24, 1, 1), p = rib.attributes.position; for (let i = 0; i < p.count; i++) { const k = Math.round((p.getX(i) / (W - .02) + .5) * 24); p.setZ(i, p.getZ(i) + (k % 4 < 2 ? .035 : -.035)); } rib.computeVertexNormals();
  inst(rib, M.fence, N * 4, (d, i) => { put(d, i, 0, 1.42); d.rotation.x = 0; d.rotation.z = (r() - .5) * .025; d.position.y += (r() - .5) * .06; });
  inst(chamfer(.1, 3.0, .1, .015), M.rust, N * 4, (d, i) => { put(d, i, .12, 1.45); const s = i / N | 0; if (s < 2) d.position.x -= W / 2; else d.position.z -= W / 2; });
  inst(chamfer(W, .07, .07, .012), M.rust, N * 8, (d, i) => put(d, i % (N * 4), .12, i < N * 4 ? .7 : 2.3));
  for (let i = 0; i < 9; i++) { const o = AS.models.barrier.clone(); const s = i % 3; o.scale.setScalar(1.15); o.position.set(s ? (s === 1 ? -20.2 : 20.2) : -14 + i * 4.2, 0, s ? -13 + i * 3.4 : 20.2); o.rotation.y = s ? Math.PI / 2 + (r() - .5) * .3 : (r() - .5) * .3; scene.add(o); }
  for (const [x, z, a] of [[-20.4, -17, Math.PI / 2], [-20.4, -16.2, Math.PI / 2], [16, -20.5, 0]]) { const o = AS.models.ubox.clone(); o.scale.setScalar(1.5); o.position.set(x, 0, z); o.rotation.y = a; scene.add(o); }
  // 外の廃墟: 上が崩れた建物の殻
  const S2 = 1.5, cells = [[], []];
  const ruin = (x0, z0, w, d, h, kind) => { const cut = r() * 6; for (let a = 0; a < w; a++) for (let c = 0; c < d; c++) { const top = h - Math.max(0, Math.floor((Math.sin(a * .7 + cut) + Math.cos(c * .9 + cut * 2)) * 1.6 + r() * 1.8)); for (let b = 0; b < top; b++) { const e = a === 0 || c === 0 || a === w - 1 || c === d - 1; const fl = b % 2 === 1 && b < top - 1; if (!e && !(fl && r() > .12)) continue; if (e && !(a % (w - 1) === 0 && c % (d - 1) === 0) && b % 2 === 0 && (a + c) % 2 === 1 && b < top) continue; cells[kind].push([x0 + a * S2, b * S2 + S2 / 2, z0 + c * S2, e ? 0 : 1, b === top - 1 ? 4 : 0, (a === 0 ? 2 : 0) | (a === w - 1 ? 1 : 0) | (c === 0 ? 32 : 0) | (c === d - 1 ? 16 : 0), r()]); } } };
  for (const [x, z, w, d, h, k] of [[-22, -42, 10, 6, 9, 0], [-4, -44, 8, 6, 12, 0], [11, -41, 9, 5, 8, 1], [-42, -36, 6, 8, 7, 1], [28, -35, 7, 7, 10, 0], [-46, -16, 6, 9, 9, 0], [-44, 4, 6, 7, 6, 1], [-46, 21, 7, 7, 9, 0], [30, -16, 7, 8, 8, 0], [31, 4, 6, 7, 11, 0], [30, 22, 7, 7, 6, 1], [-20, 30, 8, 6, 6, 0], [0, 31, 9, 6, 7, 1], [18, 32, 7, 6, 9, 0], [-20, -66, 12, 6, 14, 0], [12, -68, 11, 7, 12, 0], [52, -30, 7, 9, 12, 0], [-68, -20, 7, 9, 13, 0]]) ruin(x, z, w, d, h, k);
  cells.forEach((L, k) => { const g = unitBox.clone(), info = new Float32Array(L.length * 4), rest = new Float32Array(L.length * 3); const m = inst(g, cellMats[k], L.length, (d, i) => { const c = L[i]; d.position.set(c[0], c[1] + (c[3] ? S2 * .4 : 0), c[2]); d.scale.set(S2, c[3] ? S2 * .22 : S2, S2); info.set([0, c[4], c[5], c[6]], i * 4); rest.set([c[0], c[1], c[2]], i * 3); }, false); g.setAttribute('iInfo', new THREE.InstancedBufferAttribute(info, 4)); g.setAttribute('iRest', new THREE.InstancedBufferAttribute(rest, 3)); });
  // 外に積もった瓦礫の山
  const hg = new THREE.PlaneGeometry(150, 150, 70, 70).rotateX(-Math.PI / 2), hp = hg.attributes.position; for (let i = 0; i < hp.count; i++) { const x = hp.getX(i), z = hp.getZ(i), e = Math.max(Math.abs(x), Math.abs(z)) - 23.5; hp.setY(i, e < 0 ? -1 : Math.min(1, e / 5) * (Math.max(0, Math.sin(x * .23 + 1) * Math.cos(z * .19) + .2) * 2.2 + r() * .55) - .12); } hg.computeVertexNormals();
  const hill = new THREE.Mesh(hg, gearMaterial({ name: 'hill', layer: 7, rep: .36, bump: 1.4, grime: .12 })); hill.receiveShadow = true; scene.add(hill);
}

// ---------- 回収箱（据え付けの破砕機）。場所は動かない ----------
const crusher = {
  x: 7.5, z: 4.6, hx: 2.5, hz: 3.4, R: 2, queue: [], active: 0, eaten: 0, inside: new Uint8Array(3300),
  dist(x, z) { return Math.max(Math.abs(x - this.x) - this.hx, Math.abs(z - this.z) - this.hz); },   // 口の縁までの距離。中なら負
  spot(x, z, m = 1.2) { return { x: clamp(x, this.x - this.hx + m, this.x + this.hx - m), y: this.R, z: clamp(z, this.z - this.hz + m, this.z + this.hz - m), kind: 'hopper' }; },
  collide(D, i) {
    const dx = D.x[i] - this.x, dz = D.z[i] - this.z, r = D.r[i], y = D.y[i], ax = Math.abs(dx), az = Math.abs(dz), hx = this.hx, hz = this.hz;
    if (this.inside[i] === 2) {   // 箱の上であけた荷。外へ流れたら内側へ寄せる（こぼさない）
      D.loose[i] = 4;   // 触れ合ったまま宙で固まらないよう、箱に入るまでは摩擦と静止を切る
      const lx = hx - .35, lz = hz - .35; if (y < this.R - .3 && ax < hx && az < hz) this.inside[i] = 1;
      else { if (ax > lx) { D.x[i] -= Math.sign(dx) * Math.min(ax - lx, .05); if (y < this.R + 1) D.ox[i] = D.x[i]; D.touch[i] = 1; } if (az > lz) { D.z[i] -= Math.sign(dz) * Math.min(az - lz, .05); if (y < this.R + 1) D.oz[i] = D.z[i]; D.touch[i] = 1; } if ((ax > hx - .1 || az > hz - .1) && y < this.R + r + .05) { D.y[i] = this.R + r + .05; D.touch[i] = 1; } D.still[i] = 0; return; }
    }
    if (ax > hx + 3.1 + r || az > hz + r) { this.inside[i] = 0; return; } if (y > this.R + r + (this.inside[i] ? 1.2 : 0)) return;   // 山盛りになっても、一度入った物はこぼさない
    if (ax < hx + r) {
      // 上から入った物だけを受け取る
      if ((this.inside[i] && ax < hx + .6 && az < hz + .6) || (ax < hx - .12 && az < hz - .12 && y > this.R - .55)) {   // 一度入った物は、押されても壁を抜けない
        this.inside[i] = 1; if (y > 1.1) D.loose[i] = 4; const t = clamp((y - .7) / 1.1, 0, 1), lx = (hx - .2) * (.42 + .58 * t) - r * .7, lz = (hz - .2) * (.7 + .3 * t) - r * .7;
        // 斜面に沿って滑り落とす。位置だけ動かして勢いは与えない（弾き飛ばさないため）
        if (ax > lx) { const k = -Math.sign(dx) * Math.min(ax - lx, .09); D.x[i] += k; D.ox[i] = D.x[i]; D.touch[i] = 1; } if (az > lz) { const k = -Math.sign(dz) * Math.min(az - lz, .09); D.z[i] += k; D.oz[i] = D.z[i]; D.touch[i] = 1; }
        if (ax > hx - .25) { D.x[i] = this.x + Math.sign(dx) * (hx - .25); D.ox[i] = D.x[i]; } if (az > hz - .25) { D.z[i] = this.z + Math.sign(dz) * (hz - .25); D.oz[i] = D.z[i]; }
        if (y < 1.0) { if (y < .82 + r * .5) { D.y[i] = .82 + r * .5; D.touch[i] = 1; D.x[i] += rand(-.012, .012); } this.queue.push(i); }
        D.still[i] = 0;
      } else if (y > this.R - .25) { D.y[i] = Math.max(y, Math.min(y + .06, this.R + r)); const k = .02 / Math.max(ax / hx, az / hz); if (ax / hx > az / hz) D.x[i] -= Math.sign(dx) * k; else D.z[i] -= Math.sign(dz) * k; D.touch[i] = 1; D.still[i] = 0; }
      else { const px = hx + r - ax, pz = hz + r - az; if (px < pz) D.x[i] += Math.sign(dx) * Math.min(px, .1); else D.z[i] += Math.sign(dz) * Math.min(pz, .1); D.touch[i] = 1; }
    } else { this.inside[i] = 0; if (dx > 0 && az < 1.4 + r) { const px = hx + 3 + r - ax, pz = 1.4 + r - az; if (px < pz) D.x[i] += Math.min(px, .1); else D.z[i] += Math.sign(dz || 1) * Math.min(pz, .1); D.touch[i] = 1; } }
  },
};
const RECTS = [[crusher.x, crusher.z, crusher.hx, crusher.hz], [crusher.x + crusher.hx + 1.5, crusher.z, 1.5, 1.4]];   // 重機が入れない所
const HM = {};
{
  const g = HM.g = new THREE.Group(); scene.add(g); g.position.set(crusher.x, 0, crusher.z);
  const B = (w, h, d, m, x, y, z, rx = 0, rz = 0, r) => { const o = new THREE.Mesh(chamfer(w, h, d, r ?? Math.min(.03, w * .2, h * .2, d * .2)), m); o.position.set(x, y, z); o.rotation.set(rx, 0, rz); o.castShadow = o.receiveShadow = true; g.add(o); return o; };
  const CY = (r, h, m, x, y, z, ax = 'x', seg = 18) => { const c = new THREE.CylinderGeometry(r, r, h, seg); if (ax === 'x') c.rotateZ(Math.PI / 2); if (ax === 'z') c.rotateX(Math.PI / 2); const o = new THREE.Mesh(c, m); o.position.set(x, y, z); o.castShadow = o.receiveShadow = true; g.add(o); return o; };
  const X = crusher.hx, Z = crusher.hz, H = crusher.R;
  B(X * 2 + .5, .22, Z * 2 + .5, M.conc, 0, .1, 0, 0, 0, .05); B(3.4, .2, 3.1, M.conc, X + 1.5, .1, 0, 0, 0, .05);   // コンクリートの土台
  for (const s of [-1, 1]) {
    B(X * 2, 1.0, .08, M.green, 0, H - .52, s * (Z - .04)); B(.08, 1.0, Z * 2, M.green, s * (X - .04), H - .52, 0);
    B(X * 2 + .16, .14, .19, M.hazard, 0, H - .02, s * (Z - .05)); B(.19, .14, Z * 2 + .16, M.hazard, s * (X - .05), H - .02, 0);
    B(X * 2 - .1, 1.45, .05, M.worn, 0, 1.24, s * (Z - .56), s * .52); B(.05, 1.6, Z * 2 - .1, M.worn, s * (X - .74), 1.2, 0, 0, -s * .72);
    for (let k = -2; k <= 2; k++) B(.14, 1.0, .1, M.green, k * (X / 2 - .07), H - .53, s * (Z + .04)); for (let k = -3; k <= 3; k++) B(.1, 1.0, .14, M.green, s * (X + .04), H - .53, k * (Z / 3 - .05));
    for (let k = -1; k <= 1; k++) { B(.24, 1.0, .24, M.dark, s * (X - .2), .6, k * (Z - .22)); B(.4, .06, .4, M.steel, s * (X - .2), .24, k * (Z - .22)); }
    B(X * 2 - .4, .1, .12, M.dark, 0, .75, s * (Z - .22)); B(.12, .1, Z * 2 - .4, M.dark, s * (X - .2), .75, 0);
  }
  B(2.4, .7, Z * 2 - 1.2, M.dark, 0, .55, 0);
  HM.rolls = [-1, 1].map(s => { const r = new THREE.Group(); r.position.set(s * .56, .78, 0); g.add(r); const L = Z * 2 - 1.5, c = new THREE.Mesh(new THREE.CylinderGeometry(.4, .4, L, 18).rotateX(Math.PI / 2), M.steel); c.receiveShadow = true; r.add(c); const n = 108, t = new THREE.InstancedMesh(chamfer(.16, .26, .16, .04), M.worn, n), d = new THREE.Object3D(); for (let i = 0; i < n; i++) { const a = (i % 6) / 6 * 6.283 + (i / 6 | 0) * .5; d.position.set(Math.sin(a) * .46, Math.cos(a) * .46, -L / 2 + .15 + (i / 6 | 0) * (L - .3) / 17); d.rotation.set(0, 0, -a); d.updateMatrix(); t.setMatrixAt(i, d.matrix); } t.receiveShadow = true; r.add(t); return r; });
  // 奥: 動力部と、砕いた砂利をためる箱
  const E = X + .75, G2 = X + 2.2;
  B(1.3, 1.45, 2.5, M.green, E, 1.05, 0, 0, 0, .06); B(1.15, .06, 2.3, M.dark, E, 1.8, 0); for (const s of [-1, 1]) { B(.9, .8, .03, M.dark, E, 1.1, s * 1.26); for (let k = 0; k < 9; k++) B(.84, .03, .05, M.steel, E, .78 + k * .08, s * 1.28, s * .5, 0, .005); } CY(.09, .6, M.dark, E - .3, 2.1, .8, 'y'); CY(.07, .3, M.steel, E - .3, 2.5, .8, 'y');
  for (const s of [-1, 1]) { B(1.5, 1.15, .06, M.green, G2, .85, s * 1.25); for (let k = -1; k <= 1; k++) B(.07, 1.1, .1, M.green, G2 + k * .6, .85, s * 1.29); B(.06, 1.15, 2.5, M.green, G2 + s * .75, .85, 0); } B(1.5, .08, 2.4, M.dark, G2, .3, 0);
  { const h = new THREE.PlaneGeometry(1.44, 2.4, 10, 14).rotateX(-Math.PI / 2), p = h.attributes.position; for (let i = 0; i < p.count; i++) { const e = Math.max(Math.abs(p.getX(i)) / .72, Math.abs(p.getZ(i)) / 1.2); p.setY(i, (1 - e) * .4 + Math.sin(i * 12.9) * .025); } h.computeVertexNormals(); HM.fill = new THREE.Mesh(h, gearMaterial({ name: 'gravel', layer: 7, rep: .8, tint: [1.15, 1.13, 1.1], grime: .1 })); HM.fill.position.set(G2, .5, 0); HM.fill.receiveShadow = true; g.add(HM.fill); }
  HM.light = new THREE.Mesh(new THREE.CylinderGeometry(.09, .09, .2, 14), M.red.clone()); HM.light.position.set(E, 1.95, -.95); g.add(HM.light);
  const sm = new THREE.MeshStandardMaterial({ map: label('回 収 箱', 512, 120, '#e9e4d2', '#27483a', '900 84px "Hiragino Sans","Noto Sans JP","Yu Gothic",sans-serif'), roughness: .7 }), sign = (x, z, ry) => { const o = new THREE.Mesh(new THREE.PlaneGeometry(2.1, .5), sm); o.position.set(x, H - .52, z); o.rotation.y = ry; g.add(o); };
  sign(0, Z + .1, 0); sign(0, -Z - .1, Math.PI); sign(-X - .1, 0, -Math.PI / 2);
  mergeStatic(g, [...HM.rolls, HM.fill, HM.light]);
}

// ---------- 建物・瓦礫の描画 ----------
const MAXC = 2600, MAXD = 3300;
const C = new Cells(MAXC), D = new Debris(MAXD);
const cellMeshes = [0, 1, 2, 3].map(k => {   // 0,1=無傷 2,3=割れ口のある細かい形
  const n = k < 2 ? MAXC : 1300, g = k < 2 ? unitBox.clone() : detailGeometry(), m = new THREE.InstancedMesh(g, cellMats[k & 1], n);
  g.setAttribute('iInfo', new THREE.InstancedBufferAttribute(new Float32Array(n * 4), 4).setUsage(THREE.DynamicDrawUsage)); g.setAttribute('iRest', new THREE.InstancedBufferAttribute(new Float32Array(n * 3), 3));
  m.castShadow = m.receiveShadow = true; m.frustumCulled = false; m.instanceMatrix.setUsage(THREE.DynamicDrawUsage); scene.add(m); m.count = 0;
  if (k > 1) { m.onBeforeShadow = () => g.setDrawRange(g.userData.split, 36); m.onAfterShadow = () => g.setDrawRange(0, g.userData.split); }   // 影は簡単な箱で落とす
  return m;
});
const winMesh = new THREE.InstancedMesh(windowGeometry(), windowMaterial(), 900), winSee = windowMaterial(true), winSolid = winMesh.material; winMesh.geometry.setAttribute('iInfo', new THREE.InstancedBufferAttribute(new Float32Array(3600), 4)); winMesh.castShadow = winMesh.receiveShadow = true; winMesh.frustumCulled = false; scene.add(winMesh);
const WIN = 4, cellMesh = new Uint8Array(MAXC), cellSlot = new Int32Array(MAXC), allCellMeshes = [...cellMeshes, winMesh];
// 割れ口から突き出す鉄筋
const NB = 520, rods = new THREE.InstancedMesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3([[0, 0, 0], [.4, .01, .02], [.75, -.06, .05], [1, -.2, .02]].map(p => new THREE.Vector3(...p))), 4, .017, 3), M.rod, NB); rods.receiveShadow = true; rods.frustumCulled = false; rods.count = NB; scene.add(rods);
const rodOf = new Map(); let rodFree = [];

const CAP = [900, 900, 620, 1500, 320, 140, 900, 620, 620, 1700, 1700];
// 1種類につき A=近くの大きな破片（細かい形）と B=小さく映る破片（簡単な形）。画面に入る物だけを毎回詰めて描く
const shapes = debrisShapes().map((s, i) => {
  const mk = (a, n) => {
    const g = new THREE.BufferGeometry(); for (const k in s.geo.attributes) g.setAttribute(k, s.geo.attributes[k]); g.setAttribute('aSeed', new THREE.InstancedBufferAttribute(new Float32Array(CAP[i]), 1).setUsage(THREE.DynamicDrawUsage)); g.setDrawRange(a, n);
    const m = new THREE.InstancedMesh(g, s.mat, CAP[i]); m.instanceMatrix.setUsage(THREE.DynamicDrawUsage); m.castShadow = m.receiveShadow = true; m.frustumCulled = false; m.count = 0; scene.add(m); return m;
  };
  const A = mk(0, s.hi), B = mk(s.hi, s.lo), q = { A, B, n: 0, cap: CAP[i], seen: 0, far: i === 4 ? 3.8 : 2.1, a: new Int16Array(CAP[i]), b: new Int16Array(CAP[i]), c: new Int16Array(CAP[i]), na: 0, nb: 0, nc: 0 };
  A.onBeforeShadow = () => A.geometry.setDrawRange(s.hi, s.lo); A.onAfterShadow = () => A.geometry.setDrawRange(0, s.hi);
  B.onBeforeShadow = () => { B.count = q.nb + q.nc; }; B.onAfterShadow = () => { B.count = q.nb; };   // 画面のすぐ外の物は影だけ落とす
  return q;
});
let rubbleDirty = true; const camKey = new Float32Array(18);
const dust = new Dust(scene, 240), chips = new Chips(scene, 420), snd = new Sound();
const exc = new Excavator(M), ldr = new Loader(M), fleet = [exc, ldr]; scene.add(exc.root, ldr.root); let ex = exc;   // ex = いま乗っている重機
const ring = new THREE.Mesh(new THREE.RingGeometry(.8, 1, 40), new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: .55, depthTest: false, depthWrite: false, fog: false })); ring.renderOrder = 9; ring.visible = false; scene.add(ring);
const marks = new THREE.InstancedMesh(new THREE.ConeGeometry(.16, .4, 4).rotateX(Math.PI), new THREE.MeshBasicMaterial({ color: 0xffc93c, depthTest: false }), 240); marks.count = 0; marks.frustumCulled = false; marks.renderOrder = 8; scene.add(marks);

// ---------- 瓦礫の中身 ----------
const VOL = r => 4.19 * r * r * r;
function pieces(type) {
  const o = [], con = (r) => { const k = Math.random(); o.push([r > .2 ? (k < .24 ? SHAPES.SLAB : k < .46 ? SHAPES.SPLIT : k < .74 ? SHAPES.BLOCK : SHAPES.CHUNK) : k < .1 && type === CT.WALL ? SHAPES.PLATE : k < .55 ? SHAPES.CHIP : SHAPES.BIT, r, VOL(r) * 2400, 2.2]); };
  if (type === CT.WIN) { if (Math.random() < .16) o.push([SHAPES.REBAR, .1, 9, 60]); return o; }
  if (type === CT.BRICK) {
    if (Math.random() < .5) { o.push([SHAPES.CLUSTER, rand(.28, .34), 0, 3]); if (Math.random() < .3) o.push([SHAPES.BRICK, rand(.16, .18), 0, 3]); }
    else { o.push([SHAPES.CLUSTER, rand(.22, .28), 0, 3]); if (Math.random() < .6) o.push([SHAPES.BRICK, rand(.16, .18), 0, 3]); }
    for (const p of o) p[2] = VOL(p[1]) * 1900; return o;
  }
  if (Math.random() < .5) { con(rand(.29, .35)); if (Math.random() < .22) con(rand(.17, .2)); }
  else { con(rand(.22, .28)); if (Math.random() < .6) con(rand(.18, .24)); }   // 回収しきれるよう、細かすぎる破片は作らない
  const steel = Math.random(); if (steel < .055) o.push([SHAPES.REBAR, rand(.13, .16), 28, 45]); else if (steel < .055 + (type === CT.COL ? .06 : .008)) o.push([SHAPES.BEAM, rand(.15, .18), 90, 45]);
  return o;
}
const AVG = {}; for (const t of [CT.WALL, CT.COL, CT.SLAB, CT.BRICK, CT.WIN]) { let m = 0; for (let i = 0; i < 400; i++) for (const p of pieces(t)) m += p[2]; AVG[t] = m / 400; }
function spawnPiece(shape, r, mass, yen, x, y, z, vx, vy, vz) {
  let s = shape;
  if (shapes[s].n >= shapes[s].cap) { s = shapes.findIndex(q => q.n < q.cap); if (s < 0) return; }
  const i = D.spawn(s, r, x, y, z, vx, vy, vz, mass, Math.max(10, Math.round(mass * yen / 10) * 10)); if (i < 0) return;
  shapes[s].n++; rubbleDirty = true;
}
const ZERO = new THREE.Matrix4().makeScale(0, 0, 0);
function removePiece(i) { crusher.inside[i] = 0; shapes[D.shape[i]].n--; rubbleDirty = true; D.remove(i); }

// ---------- 壊れたときの反応 ----------
const RX = new THREE.Vector3(1, 0, 0), RD = new THREE.Vector3();
const G = { t: 0, trauma: 0, slow: 0, brokeN: 0, yen: 0, mass: 0, n: 0, siteYen: 0, site: 0, done: false, load: { n: 0, mass: 0, value: 0 }, combo: 0, popYen: 0, popT: 0, popN: 0, started: false, hint: -1, wiped: false, rakeT: 0 };
let fx = { smash: 0, sx: 0, sy: 0, sz: 0, brick: 0, glass: 0, drop: 0 };
C.on = {
  exposed(j, d, dir) {   // 鉄筋コンクリートの割れ口から鉄筋がのぞく
    const t = C.type[j]; if (t === CT.WIN || t === CT.BRICK || rodFree.length < 3 || Math.random() > (t === CT.COL ? .8 : .5)) return;
    const L = rodOf.get(j) || []; if (L.length > 5) return; const n = t === CT.COL ? 4 : 2, h = [C.hx[j], C.hy[j], C.hz[j]], ax = dir[0] ? 0 : dir[1] ? 1 : 2;
    for (let k = 0; k < n && rodFree.length; k++) { const p = [C.x[j], C.y[j], C.z[j]], o = [0, 1, 2].filter(q => q !== ax); p[ax] += (dir[ax]) * (h[ax] - .28); p[o[0]] += h[o[0]] * (n === 4 ? (k & 1 ? .6 : -.6) : rand(-.8, .8)); p[o[1]] += h[o[1]] * (n === 4 ? (k & 2 ? .6 : -.6) : rand(-.8, .8));
      obj.position.set(...p); obj.quaternion.setFromUnitVectors(RX, RD.set(dir[0] + rand(-.3, .3), dir[1] + rand(-.3, .3), dir[2] + rand(-.3, .3)).normalize()); obj.rotateX(rand(0, 6.28)); obj.scale.set(rand(.45, 1.05), 1, 1); obj.updateMatrix(); const s = rodFree.pop(); rods.setMatrixAt(s, obj.matrix); L.push({ s, m: obj.matrix.clone() }); }
    rods.instanceMatrix.needsUpdate = true; rodOf.set(j, L);
  },
  broke(i, x, y, z, vx, vy, vz, speed, fell) {
    if (C.quiet) { if (Math.random() < .5) for (const p of pieces(C.type[i]).slice(0, 2)) spawnPiece(p[0], p[1], p[2], p[3], x + (Math.random() - .5), .5, z + (C.ext[i] & 16 ? 1.2 : C.ext[i] & 32 ? -1.2 : 0), 0, 0, 0); return; }
    const t = C.type[i]; G.brokeN++;
    const brick = t === CT.BRICK;
    if (t === CT.WIN) { fx.glass++; for (let k = 0; k < 7; k++) chips.add(x + rand(-.3, .3), y + rand(-.3, .3), z, vx * .2 + rand(-1, 1), vy * .2 + rand(-.5, .8), vz * .2 + rand(-1, 1), .5, .62, .64); }
    const full = D.count > MAXD - 60;
    let list = pieces(t); if (full) list = list.slice(0, 1);
    for (const p of list) spawnPiece(p[0], p[1], p[2], p[3], x + rand(-.16, .16), y + rand(-.14, .14), z + rand(-.16, .16), vx * rand(.1, .28) + rand(-.4, .4), vy * rand(.1, .3) + rand(-.2, .3), vz * rand(.1, .28) + rand(-.4, .4));
    if (t !== CT.WIN) {
      if (Math.random() < (fell ? .4 : .6)) dust.add(x, y, z, rand(1.3, 2.7), fell ? .42 : .6, rand(1.2, 2.5), vx * .2 + rand(-.6, .6), rand(.2, .9), vz * .2 + rand(-.6, .6), brick ? 1 : 0);
      for (let k = 0; k < (fell ? 1 : 3); k++) { const v = rand(.28, .55); chips.add(x, y, z, vx * .2 + rand(-1.3, 1.3), rand(0, 1.6), vz * .2 + rand(-1.3, 1.3), v, brick ? v * .55 : v * .96, brick ? v * .42 : v * .88); }
    }
    if (y < 3) stamp(x, z, 1.9, .07);
    fx.sx += x; fx.sy += y; fx.sz += z; if (fell) fx.drop++; else fx.smash++; if (brick) fx.brick++;
    const d = C.decor.get(i); if (d) { scene.remove(d.o); C.decor.delete(i); for (let k = 0; k < d.n; k++) spawnPiece(k % 3 ? SHAPES.REBAR : SHAPES.BEAM, rand(.13, .18), 40, 45, x + rand(-.4, .4), y + .5, z + rand(-.4, .4), vx * .2, .2, vz * .2); for (let k = 0; k < 4; k++) snd.clank(); }
  },
  release(n, x, y, z, big) {
    if (n < 12) return;
    const p = clamp(n / 260, .25, 1); snd.collapse(p); G.trauma = Math.min(1, G.trauma + p * .8);
    if (big && n > 120) G.slow = .3;
    for (let k = 0; k < 8 * p; k++) { const a = rand(0, 6.28); dust.add(x + Math.cos(a) * 2, .8, z + Math.sin(a) * 2, rand(3, 5), .5, rand(2.4, 4.4), Math.cos(a) * 4.5, rand(.2, .7), Math.sin(a) * 4.5); }
    for (let k = 0; k < 22 * p + 4; k++) dust.add(x + rand(-4, 4) * p, Math.max(.4, y - 2 + rand(-1, 2)), z + rand(-3, 3) * p, rand(2.4, 4.4), .62, rand(2, 3.8), rand(-1, 1), rand(.1, .8), rand(-1, 1));
  },
};

// ---------- 現場を組み立てる ----------
const obj = new THREE.Object3D(), ZERO3 = new THREE.Vector3();
function putDecor(o, cell, n) { o.traverse(q => { if (q.isMesh) q.castShadow = q.receiveShadow = true; }); o.updateMatrix(); o.matrixAutoUpdate = false; C.decor.set(cell, { o, base: o.matrix.clone(), n }); scene.add(o); }
function dress(site) {
  const pickCell = (f, x, y, z) => { let b = -1, bd = 1e9; for (let i = 0; i < C.n; i++) { if (!f(i) || C.decor.has(i)) continue; const d = Math.hypot(C.x[i] - x, (C.y[i] - y) * 1.5, C.z[i] - z); if (d < bd) { bd = d; b = i; } } return b; };
  const roofOf = b => { const L = []; for (let i = 0; i < C.n; i++) if (C.bld[i] === b && C.type[i] === CT.SLAB && C.ext[i] & 4) L.push(i); return L; };
  // 屋上: 高置水槽と室外機
  const roof = roofOf(0); if (!roof.length) return; const X = roof.map(i => C.x[i]), Z = roof.map(i => C.z[i]), x0 = Math.min(...X), x1 = Math.max(...X), z0 = Math.min(...Z), z1 = Math.max(...Z), ry = C.y[roof[0]] + .17, isRoof = i => C.type[i] === CT.SLAB && C.ext[i] & 4;
  const at = (fx, fz) => pickCell(isRoof, x0 + (x1 - x0) * fx, ry, z0 + (z1 - z0) * fz);
  if (SITES[site].tank) {
    const c = at(.28, .42), g = new THREE.Group(), add = (geo, m, x, y, z) => { const o = new THREE.Mesh(geo, m); o.position.set(x, y, z); g.add(o); return o; };
    add(new THREE.CylinderGeometry(.82, .82, 1.5, 26), M.white, 0, 1.75, 0); add(new THREE.CylinderGeometry(.2, .86, .2, 26), M.white, 0, 2.6, 0); for (let k = 0; k < 4; k++) add(new THREE.TorusGeometry(.825, .02, 5, 28).rotateX(Math.PI / 2), M.rust, 0, 1.15 + k * .4, 0);
    for (let k = 0; k < 4; k++) { add(chamfer(.08, 1, .08, .01), M.rust, k & 1 ? .55 : -.55, .5, k & 2 ? .55 : -.55); add(chamfer(1.2, .06, .06, .01), M.rust, 0, .3 + (k >> 1) * .62, k & 1 ? .55 : -.55); } add(new THREE.CylinderGeometry(.04, .04, 2.6, 8), M.rust, .9, 1.2, 0); add(chamfer(1.5, .07, 1.5, .01), M.rust, 0, 1.0, 0);
    g.position.set(C.x[c], ry, C.z[c]); putDecor(g, c, 9);
  }
  for (const [a, b, r] of [[.6, .22, 0], [.73, .22, 0], [.86, .24, .1], [.66, .8, Math.PI]]) { const c = at(a, b), o = AS.models.aircon.clone(); o.scale.setScalar(1.35); o.position.set(C.x[c], ry + .43, C.z[c]); o.rotation.y = r; const g = new THREE.Group(); g.add(o); putDecor(g, c, 3); }
  // 壁付けの室外機、シャッター、縦どい、看板
  const wall = i => (C.type[i] === CT.WALL || C.type[i] === CT.BRICK || C.type[i] === CT.COL) && C.ext[i] & 16;
  for (const [x, y] of site === 1 ? [[-3, 4.6], [3.4, 4.6]] : [[-4.2, 4.4], [1.2, 4.4], [-1.4, 7.4], [3.6, 7.4]]) { const c = pickCell(i => wall(i) && C.bld[i] === 0, x, y, 0); if (c < 0) continue; const o = AS.models.aircon.clone(); o.scale.setScalar(1.15); o.position.set(C.x[c], C.y[c], C.z[c] + .52); const g = new THREE.Group(); g.add(o); putDecor(g, c, 3); }
  const dx = [-.6, 1.8, 0][site], sc = pickCell(i => wall(i) && C.bld[i] === 0 && C.gy[i] === 4, dx, 2.7, 0); if (sc >= 0) { const o = AS.models.shutter.clone(); o.scale.set(1.12, 1.0, 1); o.position.set(-5.4 + [8, 9, 9][site] * .6 + [0, -1.2, -.6][site], 0, C.z[sc] - .05); const g = new THREE.Group(); g.add(o); putDecor(g, sc, 4); }
  { const y1 = ry, c = pickCell(i => C.type[i] === CT.COL && C.ext[i] & 16 && C.bld[i] === 0, x1 + .8, y1 * .5, 0); if (c >= 0) { const o = new THREE.Group(), p = new THREE.Mesh(new THREE.CylinderGeometry(.055, .055, y1, 8), M.rust); p.position.set(C.x[c] - .05, y1 / 2, C.z[c] + .37); o.add(p); putDecor(o, c, 4); } }
  if (site !== 1) {
    const txt = site === 0 ? ['貸ビル\nテナント募集', '#f0e9da', '#8c2a20'] : ['ひまわり団地\n５号棟', '#2c332c', '#cfc8b0'];
    const b = pickCell(i => wall(i) && C.bld[i] === 0 && C.gy[i] === (site === 0 ? 10 : 16), site === 0 ? 2.4 : 3, site === 0 ? 6.3 : 9.9, 0); if (b >= 0) { const g = new THREE.Group(), q = new THREE.Mesh(chamfer(2.4, 1.05, .09, .015), M.rust), f = new THREE.Mesh(new THREE.PlaneGeometry(2.3, .96), new THREE.MeshStandardMaterial({ map: label(txt[0], 512, 220, txt[1], txt[2], '900 84px "Hiragino Sans","Noto Sans JP","Yu Gothic",sans-serif'), roughness: .75 })); f.position.z = .05; g.add(q, f); g.position.set(C.x[b], C.y[b], C.z[b] + .26); g.rotation.z = -.07; putDecor(g, b, 3); }
  }
}
function setCell(i, k, s) {   // セルの見た目を書き込む
  const m = allCellMeshes[k]; obj.position.set(C.x[i], C.y[i], C.z[i]); obj.rotation.set(0, k === WIN && C.ext[i] & 3 ? Math.PI / 2 : 0, 0); if (k === WIN) obj.scale.set(1, 1, 1); else obj.scale.set(C.hx[i] * 2, C.hy[i] * 2, C.hz[i] * 2);
  obj.updateMatrix(); m.setMatrixAt(s, obj.matrix); m.instanceMatrix.needsUpdate = true; const A = m.geometry.attributes;
  if (k === WIN) { const w = (a, b, c) => { const j = C.at(C.gx[i] + a, C.gy[i] + b, C.gz[i] + c); return j >= 0 && C.type[j] === CT.WIN; }, xs = C.ext[i] & 3; A.iInfo.setXYZW(s, (w(0, 1, 0) ? 1 : 0) | (w(0, -1, 0) ? 2 : 0) | ((xs ? w(0, 0, 1) : w(-1, 0, 0)) ? 4 : 0) | ((xs ? w(0, 0, -1) : w(1, 0, 0)) ? 8 : 0), 0, 0, C.tint[i]); }
  else { A.iInfo.setXYZW(s, C.open[i], C.orig[i], C.ext[i], C.tint[i]); A.iRest.setXYZ(s, C.x[i], C.y[i], C.z[i]); A.iRest.needsUpdate = true; } A.iInfo.needsUpdate = true;
}
const detail = { n: [0, 0], free: [[], []] };
function toDetail(i) { const b = cellMesh[i]; if (b > 1) return; const k = b, s = detail.free[k].length ? detail.free[k].pop() : detail.n[k] < 1300 ? detail.n[k]++ : -1; if (s < 0) return; const m = cellMeshes[b]; m.setMatrixAt(cellSlot[i], ZERO); m.instanceMatrix.needsUpdate = true; cellMesh[i] = b + 2; cellSlot[i] = s; allCellMeshes[b + 2].count = detail.n[k]; setCell(i, b + 2, s); }
function build(site) {
  for (const d of C.decor.values()) scene.remove(d.o);
  C.reset(); D.clear(); crusher.queue.length = 0; crusher.inside.fill(0); for (const s of shapes) s.n = 0; rubbleDirty = true; detail.n = [0, 0]; detail.free = [[], []];
  rodOf.clear(); rodFree = Array.from({ length: NB }, (_, i) => i); for (let i = 0; i < NB; i++) rods.setMatrixAt(i, ZERO); rods.instanceMatrix.needsUpdate = true;
  SITES[site].build(C); C.finish();
  // 窓に面した側は「割れ口」にしない
  for (let i = 0; i < C.n; i++) { let m = C.orig[i]; const g = [[1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1]]; for (let d = 0; d < 6; d++) if (m & (1 << d)) { const j = C.at(C.gx[i] + g[d][0], C.gy[i] + g[d][1], C.gz[i] + g[d][2]); if (C.type[j] === CT.WIN) m &= ~(1 << d); } C.orig[i] = m; }
  const n = [0, 0, 0, 0, 0]; for (let i = 0; i < C.n; i++) { const k = C.type[i] === CT.WIN ? WIN : C.type[i] === CT.BRICK ? 1 : 0; cellMesh[i] = k; cellSlot[i] = n[k]++; setCell(i, k, cellSlot[i]); }
  allCellMeshes.forEach((m, k) => { m.count = n[k]; });
  dress(site);
  // 廃墟らしく、最初から上の角や壁が崩れている
  C.quiet = true; const r = seedRnd(site * 77 + 5); for (const B of C.blds) { if (B.cells.length < 100) continue; const top = Math.max(...B.cells.map(i => C.gy[i])); for (let k = 0; k < 3; k++) { const L = B.cells.filter(i => C.ext[i] && C.gy[i] > top - (k ? 7 : 3) && C.type[i] !== CT.WIN); const c = L[r() * L.length | 0], R = k ? .75 : 1.5; for (const j of C.near(C.x[c], C.y[c], C.z[c], R + .3, [])) if (Math.hypot(C.x[j] - C.x[c], C.y[j] - C.y[c], C.z[j] - C.z[c]) < R * (.7 + r() * .5) && !C.decor.has(j)) C.break(j, 0, 0, 0, 0); } }
  C.quiet = false; G.brokeN = 0;
  for (let b = 0; b < MN; b++) for (let a = 0; a < MN; a++) { const i = (a + b * MN) * 2; mask[i] = clamp(120 + Math.sin(a * .13) * Math.cos(b * .11) * 42 + Math.sin(a * .05 + b * .07) * 30 + rand(-10, 10), 0, 255); mask[i + 1] = 0; }
  for (const B of C.blds) for (const i of B.cells) if (C.gy[i] === 0) stamp(C.x[i], C.z[i], 2.1, .1);
  // 建物の足元と手前に、もう落ちている瓦礫
  for (let k = 0; k < 230; k++) { const L = pieces(k % 5 ? CT.WALL : CT.BRICK), p = L[Math.random() * L.length | 0], near = k < 90, a = rand(0, 6.28), q = Math.sqrt(Math.random()); spawnPiece(p[0], Math.min(p[1], .27), p[2], p[3], near ? -2.6 + Math.cos(a) * q * 2 : rand(-11, 12), rand(.3, near ? 2 : .8), near ? -1.4 + Math.sin(a) * q * 1.3 : rand(-3.7, -2.4) + (Math.random() < .3 ? rand(0, 3) : 0), 0, 0, 0); }
}
function seedRnd(s) { return () => (s = s * 16807 % 2147483647) / 2147483647; }
function start(site, keep) {
  G.site = site; exc.reset(0, 4.2); ldr.reset(-5.4, 6.4); ride(exc); crusher.eaten = 0; for (const b of bodies) b.sync(); build(site); dust.clear();
  if (!keep) { G.yen = 0; G.mass = 0; G.n = 0; }
  farT = scoopT = -99; Object.assign(G, { siteYen: 0, siteMass: 0, done: false, t: 0, brokeN: 0, trauma: 0, slow: 0, popYen: 0, popT: 0, popN: 0, load: { n: 0, mass: 0, value: 0 }, wave: 0, auto: false, finish: false });
  view.yaw = 0; aim = null; cur.x = 0; cur.z = -9; cur.p = null; $('done').hidden = true; $('menu').hidden = true; if (G.hint > 0) setHint(0);
  for (let i = 0; i < 70; i++) D.step(env); D.updateHeight(); sky.y = -1; sky.step(C, D, true); camF.set(1e9, 0, 0); hud();
}

// ---------- 重機まわりの当たり ----------
const bodies = fleet.map(m => ({
  m, x: 0, z: 0, moving: false, c: 1, s: 0, hx: m.hx, hz: m.hz,
  sync() { this.x = m.x; this.z = m.z; this.c = Math.cos(m.track); this.s = Math.sin(m.track); this.moving = m.moving; },
  collide(D, i) {
    const dx = D.x[i] - this.x, dz = D.z[i] - this.z, y = D.y[i], r = D.r[i], d2 = dx * dx + dz * dz;
    if (d2 > 12 || y > 3.1) return;
    if (y < 1.05 + r) {
      const lx = dx * this.c - dz * this.s, lz = dx * this.s + dz * this.c, px = this.hx + r - Math.abs(lx), pz = this.hz + r - Math.abs(lz);
      if (px > 0 && pz > 0) { let ux = 0, uz = 0; if (px < pz) ux = Math.sign(lx) * Math.min(px, .07); else uz = Math.sign(lz) * Math.min(pz, .07); D.drive[i] = Math.max(D.drive[i], Math.min(4, m.vel + .4)); D.x[i] += ux * this.c + uz * this.s; D.z[i] += -ux * this.s + uz * this.c; D.touch[i] = 1; }
    } else if (d2 < 3.6) { const d = Math.sqrt(d2) || .01, p = .05 / d; D.x[i] += dx * p; D.z[i] += dz * p; D.touch[i] = 1; if (y > 2.4) D.y[i] = Math.max(D.y[i], 2.6 + r); }
  },
}));
const tmp = [];
// 円(X,Z,R)を四角の外へ出すのに必要な移動
function outOf(X, Z, R, cx, cz, hx, hz) {
  const dx = X - cx, dz = Z - cz, qx = clamp(dx, -hx, hx), qz = clamp(dz, -hz, hz), ex = dx - qx, ez = dz - qz, d = Math.hypot(ex, ez);
  if (d >= R) return null; if (d > 1e-4) return [ex / d * (R - d), ez / d * (R - d)];
  const px = hx + R - Math.abs(dx), pz = hz + R - Math.abs(dz); return px < pz ? [Math.sign(dx || 1) * px, 0] : [0, Math.sign(dz || 1) * pz];
}
// 壊し残しの低いかけらは、重機が当たれば砕ける（建物の本体は砕けない）
function crumble(k, e) { if (C.state[k] !== 1) return true; if (!C.isStub(k)) return false; C.break(k, e.vx * .5, 0, e.vz * .5, 1); return true; }
const env = {
  cells: C, hopper: crusher, bodies, buckets: fleet.map(m => ({ m, P: m.pose, Q: m.prev, B: m.B, id: m.id })),
  hopperDist: (x, z) => crusher.dist(x, z),
  blockChassis(e) {
    if (e !== ex) return 0; let moved = 0; const x0 = e.x, z0 = e.z, fx = Math.cos(e.track), fz = -Math.sin(e.track), shift = v => { if (v) { e.x += v[0]; e.z += v[1]; } };
    const other = fleet.find(m => m !== e), ox = Math.cos(other.track), oz = -Math.sin(other.track);
    for (const [o, R] of e.body) {
      const X = () => e.x + fx * o, Z = () => e.z + fz * o, lim = 20.9 - R; shift([clamp(X(), -lim, lim) - X(), clamp(Z(), -lim, lim) - Z()]);
      if (C.standing) { tmp.length = 0; const W = e.clear || R; C.near(X(), 1.1, Z(), W + .3, tmp); for (const k of tmp) if (C.gy[k] < 4 && C.type[k] !== CT.WIN) { const v = outOf(X(), Z(), W, C.x[k], C.z[k], C.hx[k], C.hz[k]); if (v && !crumble(k, e)) shift(v); } }
      for (const q of RECTS) shift(outOf(X(), Z(), R, ...q));
      for (const [o2, R2] of other.body) { const dx = X() - other.x - ox * o2, dz = Z() - other.z - oz * o2, d = Math.hypot(dx, dz) || .01, k = R + R2 - d; if (k > 0) shift([dx / d * k, dz / d * k]); }
    }
    if (e === ldr) {   // ローダーは突き出たバケットも壁に当たる（建物は壊さない）
      const P = e.pose, bx = P.x - x0, bz = P.z - z0, low = P.y - 2.05 * Math.max(0, P.sc) - .45;
      for (const a of [1.93, .5]) for (const w of [-2.1, -1.05, 0, 1.05, 2.1]) {
        const qx = bx + a * P.cc * P.dx + w * P.sx, qz = bz + a * P.cc * P.dz + w * P.sz, X = () => e.x + qx, Z = () => e.z + qz;
        shift([clamp(X(), -20.6, 20.6) - X(), clamp(Z(), -20.6, 20.6) - Z()]);
        if (C.standing) for (const y of [P.y, P.y + .8]) { tmp.length = 0; C.near(X(), y, Z(), .15, tmp); for (const k of tmp) { const v = outOf(X(), Z(), .12, C.x[k], C.z[k], C.hx[k], C.hz[k]); if (v && !crumble(k, e)) shift(v); } }
        if (low < crusher.R + .1 && e.mode !== 'dump' && P.y < 2.9) for (const q of RECTS) shift(outOf(X(), Z(), .1, ...q));
        if (P.y < 3) for (const [o2, R2] of other.body) { const dx = X() - other.x - ox * o2, dz = Z() - other.z - oz * o2, d = Math.hypot(dx, dz) || .01, k = R2 + .1 - d; if (k > 0) shift([dx / d * k, dz / d * k]); }
      }
    }
    { const mx = e.x - x0, mz = e.z - z0, l = Math.hypot(mx, mz), lim = Math.max(.08, Math.hypot(e.vx, e.vz) / 60 * 1.15); if (l > lim) { e.x = x0 + mx * lim / l; e.z = z0 + mz * lim / l; } }   // 重なりは少しずつ解く（一瞬で押し出してワープさせない）
    return Math.hypot(e.x - x0, e.z - z0);
  },
  // ローダーのバケットが箱の真上に少しでもかかっているか
  overHopper(e) { const P = e.pose; if (P.y < 2.6 || crusher.dist(P.x, P.z) > 3) return false; for (const a of [-.3, .8, 2.1]) for (const w of [-2.1, 0, 2.1]) { const X = P.x + a * P.dx + w * P.sx, Z = P.z + a * P.dz + w * P.sz; for (const q of RECTS) if (Math.abs(X - q[0]) < q[2] + .25 && Math.abs(Z - q[1]) < q[3] + .25) return true; } return false; },
  // 抱えて回収箱へ向かうとき、口の幅に収まるように少しだけ寄せる
  guide(e, dt) {
    const P = e.pose; if (crusher.dist(P.x, P.z) > 5) return; const alongX = Math.abs(P.dx) > Math.abs(P.dz), f = alongX ? P.dx : P.dz, to = alongX ? crusher.x - e.x : crusher.z - e.z; if (f * to < 0 || Math.abs(f) < .86) return;
    const half = (alongX ? crusher.hz : crusher.hx) - 2.2, c = alongX ? crusher.z : crusher.x, v = alongX ? e.z : e.x, want = clamp(v, c - half, c + half) - v; if (Math.abs(want) > 3.4) return;
    const st = clamp(want, -2.2 * dt, 2.2 * dt); if (alongX) e.z += st; else e.x += st; const a = Math.round(e.yaw / (Math.PI / 2)) * Math.PI / 2; e.yaw += clamp(wrap(a - e.yaw), -1.2 * dt, 1.2 * dt);
  },
  // バケットが回収箱の横腹に当たっているか
  hitHopper(e) {
    const P = e.pose, B = BUCKET; if (P.y > 3.9 || crusher.dist(P.x, P.z) > 5) return false;
    for (const w of [-B.hw, 0, B.hw]) for (const p of B.pts) { const a = p[0] * P.cc + p[1] * P.sc, y = P.y - p[0] * P.sc + p[1] * P.cc; if (y > crusher.R + .1) continue; const X = P.x + a * P.dx + w * P.sx, Z = P.z + a * P.dz + w * P.sz; for (const q of RECTS) if (Math.abs(X - q[0]) < q[2] + .06 && Math.abs(Z - q[1]) < q[3] + .06) return true; }
    return false;
  },
  // 腕とバケットが建物に重なっている点の数。刃先は SINK だけ食い込める。out に当たったセルを入れる
  solid(e, out) {
    if (!C.standing) return 0; const P = e.pose; let n = 0;
    const test = (x, y, z, m) => { if (y > 11 || y < .02) return; near2.length = 0; C.near(x, y, z, m, near2); for (const k of near2) if (Math.abs(x - C.x[k]) < C.hx[k] + m && Math.abs(y - C.y[k]) < C.hy[k] + m && Math.abs(z - C.z[k]) < C.hz[k] + m) { if (C.type[k] === CT.WIN && input.target && e === ex) { C.break(k, P.dx, 0, P.dz, 2); continue; } n++; if (out && !out.includes(k)) out.push(k); } };
    for (const p of TIPS) { const a = p[0] * P.cc + p[1] * P.sc - SINK, y = P.y - p[0] * P.sc + p[1] * P.cc; for (const w of [-1.25, -.62, 0, .62, 1.25]) test(P.x + a * P.dx + w * P.sx, y, P.z + a * P.dz + w * P.sz, .02); }
    arm.length = 0; for (const p of e.armPoints(arm)) test(p[0], p[1], p[2], .2);
    return n;
  },
  // なぞった点を中心に、スプーンですくうように丸くえぐる（幅2.9m・高さ2.2m・奥行き約1m）。素材の区別はない
  // big: 手前に引いた時。幅3.6m・高さ2.9m・奥行き約2mを、がっつり削り取る
  scoop(e, x, y, z, big) {
    const P = e.pose, W = big ? 1.8 : 1.5, H = big ? 1.45 : 1.05, L = big ? 1.55 : .95, S = big ? .5 : 0; let n = 0; near2.length = 0;
    for (const k of C.near(x, y, z, big ? 2.3 : 1.7, near2)) {
      if (C.state[k] !== 1) continue; const dx = C.x[k] - x, dy = C.y[k] - y, dz = C.z[k] - z, f = dx * P.dx + dz * P.dz, a = dx * P.sx + dz * P.sz;
      if ((a / W) ** 2 + (dy / H) ** 2 + ((f - S) / L) ** 2 < rand(.85, 1.1)) { C.break(k, -P.dx * 1.1, -.8, -P.dz * 1.1, 2); n++; }
    }
    if (!n) return 0; if (G.t - scoopT > .11) { scoopT = G.t; snd.clank(); buzz(14); } fx.smash += 1 + n * .5; fx.sx += x * (1 + n * .5); fx.sy += y * (1 + n * .5); fx.sz += z * (1 + n * .5);
    if (n > 2) dust.add(x + rand(-.5, .5), y + rand(-.4, .4), z + rand(-.5, .5), rand(1.2, 1.9), .45, 1.2, -P.dx * .8, .3, -P.dz * .8); G.trauma = Math.min(1, G.trauma + .02 + Math.min(big ? .2 : .12, n * .01));
    for (let k = 0; k < 4; k++) { const v = rand(.35, .75); chips.add(x - P.dx * .3 + rand(-.7, .7), y + rand(-.5, .4), z - P.dz * .3 + rand(-.7, .7), rand(-1, 1) - P.dx * .8, rand(0, 1), rand(-1, 1) - P.dz * .8, v, v * .97, v * .9); }
    return n;
  },
  clearWay(e, hits, q) { let b = -1, bd = 1e9; for (const k of hits) if (C.state[k] === 1) { const d = Math.hypot(C.x[k] - q.x, C.y[k] - q.y, C.z[k] - q.z); if (d < bd) { bd = d; b = k; } } if (b >= 0) env.scoop(e, C.x[b], C.y[b], C.z[b]); },
};
let farT = -99, scoopT = -9; const near2 = [], cand = [], arm = [], SINK = .3;
const say = (t, s = 5) => { const h = $('hint'); h.innerHTML = t; h.classList.add('on'); hintT = s; };

function save() { store.set('kaitai.save', JSON.stringify({ yen: Math.round(G.yen) })); }
// いま「投入」できる位置か
function canDump() {
  if (ex === exc) { const t = crusher.spot(ex.x, ex.z), d = Math.hypot(t.x - ex.x, t.z - ex.z); return d < REACH.max - .05 && d > 3.2; }
  const P = ex.pose; if (P.y < 3.4) return false; for (const w of [-2, 2]) if (crusher.dist(P.x + .5 * P.dx + w * P.sx, P.z + .5 * P.dz + w * P.sz) > .1) return false; return true;
}
function ride(m) { if (ex !== m) { ex = m; view.glide = 1; } for (const q of fleet) q.on = q === m; aim = null; G.auto = false; input.lift = 0; $('swap').innerHTML = m === exc ? '<i>乗換</i>ローダー' : '<i>乗換</i>ショベル'; $('stick').classList.toggle('w', m === ldr); $('arm').hidden = m === ldr; }
let lastBuzz = 0; const buzz = ms => { const t = performance.now(); if (G.shake && navigator.vibrate && t - lastBuzz > 250) { lastBuzz = t; try { navigator.vibrate(ms); } catch (e) { } } };

// ---------- 視点。向きは勝手に変わらない（2本指で回す）。重機はいつも画面の手前にいる ----------
const view = { yaw: 0, zoom: clamp(+store.get('kaitai.zoom') || 1, .25, 1.35), pitch: .76, side: 0, lead: 1, glide: 0 }, camF = new THREE.Vector3(1e9, 0, 0), camV = new THREE.Vector3(); let vw = 1, vh = 1;
function resize() { vw = innerWidth; vh = innerHeight; renderer.setPixelRatio(Math.min(devicePixelRatio || 1, Q.pr)); renderer.setSize(vw, vh, false); camera.aspect = vw / vh; camera.fov = vw < vh ? 46 : 34; camera.updateProjectionMatrix(); }
function placeCamera(dt) {
  const portrait = vw < vh, t = Math.tan(camera.fov * Math.PI / 360), sy = Math.sin(view.yaw), cy = Math.cos(view.yaw), k = 1 - Math.exp(-dt * 1.8);
  // ローダーは向いている側を少し広く映す。ショベルカーは腕を振っても画面を動かさない
  const fx = Math.cos(ex.yaw), fz = -Math.sin(ex.yaw), L = ex === ldr; view.lead += ((L ? .72 - .28 * (fx * sy + fz * cy) : 1) - view.lead) * k; view.side += ((L ? (fx * cy - fz * sy) * (portrait ? 3.4 : 4) : 0) - view.side) * k;
  const ahead = (portrait ? 14.5 : 8.5) * view.lead * view.zoom, need = portrait ? 33 : 52, dist = need / (2 * t * camera.aspect) * view.zoom;
  camV.set(ex.x - sy * ahead + cy * view.side, .6, ex.z - cy * ahead - sy * view.side); if (camF.x > 1e8) camF.copy(camV); view.glide = Math.max(0, view.glide - dt); camF.lerp(camV, 1 - Math.exp(-dt * (view.glide ? 5 : 11)));
  const h = Math.sin(view.pitch) * dist, r = Math.cos(view.pitch) * dist;
  camera.position.set(camF.x + sy * r, camF.y + h, camF.z + cy * r); camera.lookAt(camF);
  if (!calm && G.shake && G.trauma > .05) { const k = G.trauma * G.trauma * [0, .07, .2, .45][G.shake], q = performance.now() * .001; camera.position.x += Math.sin(q * 27) * k; camera.position.y += Math.sin(q * 33 + 2) * k; }
  scene.fog.near = dist + 10; scene.fog.far = dist + 92; camera.updateMatrixWorld();
}

// ---------- 入力 ----------
const input = { stick: { x: 0, y: 0 }, move: { x: 0, z: 0 }, lift: 0, target: null }, idle = { move: { x: 0, z: 0 }, lift: 0, target: null }, ray = new THREE.Raycaster(), v2 = new THREE.Vector2(), v3 = new THREE.Vector3();
let aim = null; const ptr = new Map(), keys = {};
function pick(px, py) {
  v2.set(px / vw * 2 - 1, 1 - py / vh * 2); ray.setFromCamera(v2, camera); const o = ray.ray.origin, d = ray.ray.direction;
  const tc = C.raycast(o, d, 120), th = (crusher.R - o.y) / d.y, t0 = -o.y / d.y;
  let inH = crusher.dist(o.x + d.x * th, o.z + d.z * th) < .3 ? th : -1;
  if (inH < 0) for (let k = 1; k <= 4; k++) { const t = th + (t0 - th) * k / 5; if (crusher.dist(o.x + d.x * t, o.z + d.z * t) < 0) { inH = t; break; } }
  if (inH > 0 && (tc < 0 || inH < tc)) return { x: o.x + d.x * inH, y: o.y + d.y * inH, z: o.z + d.z * inH, kind: 'hopper' };
  if (tc > 0) return { x: o.x + d.x * tc, y: o.y + d.y * tc, z: o.z + d.z * tc, kind: 'cell' };
  const t = d.y < -.02 ? t0 : 80; return { x: clamp(o.x + d.x * t, -LIMIT, LIMIT), y: 0, z: clamp(o.z + d.z * t, -LIMIT, LIMIT), kind: 'ground' };
}
// ---- 狙いの輪。指の下ではなく、離れた所にある輪をなぞって動かす（指で隠れない）----
// 輪の位置は「重機から見た地面の位置」で持つ。走っても重機との位置関係は変わらないので、削りながら横へ走れる
const cur = { x: 0, z: -9, p: null, on: false }, REACHR = REACH.max + 1.5;
function aimAt(sx, sy, dig) {   // 画面の点 → 輪の位置。見えている面そのもの。狙いを勝手に変えない
  const p = pick(sx, sy); if (p.kind === 'hopper' && !dig) return p; const o = ray.ray.origin, r = ray.ray.direction, X = o.x - ex.x, Z = o.z - ex.z, d = Math.hypot(p.x - ex.x, p.z - ex.z);
  if (d <= REACHR) return dig || p.kind === 'cell' ? { x: p.x, y: Math.max(p.y, .35), z: p.z, kind: 'cell' } : p;
  const a = r.x * r.x + r.z * r.z, h = X * r.x + Z * r.z, q = h * h - a * (X * X + Z * Z - REACHR * REACHR);   // 届かない先は、アームの届く端で止める
  if (q > 0) { const t = (-h + Math.sqrt(q)) / a, y = o.y + r.y * t; if (t > 0) return { x: o.x + r.x * t, y: clamp(y, .35, 9), z: o.z + r.z * t, kind: 'cell', far: true }; }
  const k = (REACHR - .5) / d; return { x: ex.x + (p.x - ex.x) * k, y: .35, z: ex.z + (p.z - ex.z) * k, kind: 'cell', far: true };
}
const toScreen = (x, y, z) => { v3.set(x, y, z).project(camera); return [(v3.x + 1) / 2 * vw, (1 - v3.y) / 2 * vh]; };
function setCursor(sx, sy) {   // 画面の点を通る視線が地面に当たる位置を覚える
  v2.set(clamp(sx, 6, vw - 6) / vw * 2 - 1, 1 - clamp(sy, 60, vh - 6) / vh * 2); ray.setFromCamera(v2, camera); const o = ray.ray.origin, d = ray.ray.direction, t = d.y < -.05 ? -o.y / d.y : 90; cur.x = o.x + d.x * t - ex.x; cur.z = o.z + d.z * t - ex.z;
}
function moveCursor(dx, dy) {
  if (!aim) return;
  let [x, y] = toScreen(ex.x + cur.x, 0, ex.z + cur.z); if (cur.p && cur.p.far) [x, y] = toScreen(cur.p.x, cur.p.y, cur.p.z);   // 届かない先まで行っていたら、見えている輪の所から動かす
  const [a] = toScreen(ex.x, 0, ex.z), [b] = toScreen(ex.x + Math.cos(view.yaw) * REACHR, 0, ex.z - Math.sin(view.yaw) * REACHR), g = clamp(Math.abs(b - a) / 80, 1, 2.6);   // 親指を少し動かせば届く範囲の端まで行く
  // 指を手前に引いたら、輪は（画面の真下でなく）重機のほうへ寄る。斜めの所からでも真っすぐ引ける
  { const [mx, my] = toScreen(ex.x, 0, ex.z), ux = (mx - x) * .8, uy = (my - y) * .8 + Math.hypot(mx - x, my - y) * .2, l = Math.hypot(ux, uy); if (l > 1 && uy > 0) { const a = ux / l, b = uy / l; [dx, dy] = [dx * b + dy * a, dy * b - dx * a]; } }
  // 向き: 重機のほうへ引く=pull(大きく削る・掻き集める) / 横=side(浅く削る) / 押し出す=push(壊さずに構え直す)
  aim.ax = (aim.ax || 0) * .7 + dx; aim.ay = (aim.ay || 0) * .7 + dy; const [mx, my] = toScreen(ex.x, 0, ex.z), al = Math.hypot(aim.ax, aim.ay) || 1, ml = Math.hypot(mx - x, my - y) || 1;
  const pl = Math.max(aim.ay / al, (aim.ax * (mx - x) + aim.ay * (my - y)) / al / ml); cur.m = pl > .35 ? 'pull' : pl > -.35 ? 'side' : 'push'; aim.mv = G.t;
  // なぞった道すじを細かくたどり、建物の面に沿って 45cm ごとに「ここを削る」点を置く
  // 足元まで来たら止める（通り過ぎて腕がぐるっと回らないように）
  const near = q => Math.hypot(q.x - ex.x, q.z - ex.z) < (ex.mode === 'open' ? 4.7 : 3.7);   // 4.7: 最後に「すくう」で引き込む分を残す
  const n = Math.max(1, Math.ceil(Math.hypot(dx, dy) * g / 3)), open = ex.mode === 'open'; if (!aim.last) aim.last = cur.p || aimAt(x, y);
  for (let i = 1; i <= n; i++) {
    const X = clamp(x + dx * g * i / n, 6, vw - 6), Y = clamp(y + dy * g * i / n, 60, vh - 6); const q = aimAt(X, Y, aim.dig), l = aim.last; if (cur.m === 'pull' && near(q)) break; setCursor(X, Y); if (!open) continue; if (q.kind === 'cell' && !q.far) aim.dig = true; if (Math.hypot(q.x - l.x, q.y - l.y, q.z - l.z) < .45) continue;
    aim.last = q; if (aim.dig && cur.m !== 'push') { exc.path.push({ x: q.x, y: q.y, z: q.z, kind: 'cell', t: 0, m: cur.m }); if (exc.path.length > 40) exc.path.shift(); }
  }
}
// 触れていない間は、輪をいつもバケットの所に置く。だから触れても腕は動かず、動かした分だけ動く
function syncCursor() {
  const P = exc.pose, T = exc.tip(), S = exc.mode === 'open' && T[1] > 1.6 ? toScreen(...T) : toScreen(P.x, 0, P.z);   // 高い所では刃先そのもの、低い所では真下の地面
  if (cur.p) { const q = toScreen(cur.p.x, cur.p.y, cur.p.z); if (Math.hypot(q[0] - S[0], q[1] - S[1]) < 26) return; } setCursor(S[0], S[1]); cur.p = aimAt(clamp(S[0], 4, vw - 4), clamp(S[1], 4, vh - 4));
}
let curN = 0, farN = 0;
function trackAim() {   // アームを輪の所へ動かす。壊すのは、なぞった時だけ（moveCursor）
  cur.on = false;
  if (G.auto) { if (ex.mode !== 'closed') G.auto = false; else { input.target = crusher.spot(ex.x, ex.z); return; } }
  if (ex === ldr) { input.target = null; return; }
  if (aim && aim.raw) cur.p = aim.p;   // raw は自動テスト用
  else if (aim || !cur.p || curN++ % 4 === 0) { const q = toScreen(ex.x + cur.x, 0, ex.z + cur.z); cur.p = aimAt(clamp(q[0], 4, vw - 4), clamp(q[1], 4, vh - 4), aim && aim.dig); }
  cur.on = true; const live = aim && (aim.raw || G.t - aim.mv < .13);   // 指が動いている間だけ
  if (!live) { input.target = null; exc.path.length = 0; if (!aim) syncCursor(); return; }
  if (cur.p.far && !aim.raw) { if (++farN === 50 && G.t - farT > 15) { farT = G.t; say('ここからは届きません。<b>左の走行</b>で近づいてください', 3); } } else farN = 0;
  input.target = cur.p.kind === 'hopper' && ex.mode !== 'open' ? crusher.spot(ex.x, ex.z) : aim.raw ? { ...cur.p } : { ...cur.p, m: cur.m };
}
const pad = $('pad'), padAt = (x, y) => { pad.style.transform = `translate(${x}px,${y}px)`; };
canvas.addEventListener('pointerdown', e => {
  e.preventDefault(); snd.start(); begin(); try { canvas.setPointerCapture(e.pointerId); } catch (_) { }
  ptr.set(e.pointerId, { x: e.clientX, y: e.clientY });
  if (ptr.size === 1) { aim = { id: e.pointerId, x: e.clientX, y: e.clientY, mv: -9 }; exc.planted = false; if (ex === exc) { G.auto = false; const r = pad.parentElement.getBoundingClientRect(); padAt(e.clientX - r.left - r.width / 2, e.clientY - r.top - r.height / 2); pad.parentElement.classList.add('on'); } }
  else { aim = null; input.lift = 0; }
});
canvas.addEventListener('pointermove', e => {
  const p = ptr.get(e.pointerId); if (!p) return; const dx = e.clientX - p.x, dy = e.clientY - p.y;
  if (ptr.size >= 2) {   // 2本指: 視点の回転と拡大
    const o = [...ptr.entries()].find(q => q[0] !== e.pointerId)[1];
    const a0 = Math.atan2(p.y - o.y, p.x - o.x), l0 = Math.hypot(p.x - o.x, p.y - o.y); p.x = e.clientX; p.y = e.clientY;
    const da = wrap(Math.atan2(p.y - o.y, p.x - o.x) - a0); view.yaw += da; view.zoom = clamp(view.zoom * l0 / Math.max(20, Math.hypot(p.x - o.x, p.y - o.y)), .25, 1.35); store.set('kaitai.zoom', view.zoom.toFixed(2)); return;
  }
  p.x = e.clientX; p.y = e.clientY; if (aim && aim.id === e.pointerId) { if (ex === exc) moveCursor(dx, dy); if (ex === ldr) input.lift = clamp(input.lift - dy * .016, -1, 3.5); }   // ローダーは指の上下でバケットを上げ下げ
});
const up = e => {
  ptr.delete(e.pointerId); if (!aim || aim.id !== e.pointerId) return; input.lift = 0;
  aim = null; padAt(0, 0); pad.parentElement.classList.remove('on');
};
for (const t of ['pointerup', 'pointercancel', 'lostpointercapture']) canvas.addEventListener(t, up);
canvas.addEventListener('contextmenu', e => e.preventDefault());
canvas.addEventListener('wheel', e => { e.preventDefault(); view.zoom = clamp(view.zoom * (1 + e.deltaY * .001), .25, 1.35); }, { passive: false });
document.addEventListener('touchmove', e => { if (!e.target.closest || !e.target.closest('.panel')) e.preventDefault(); }, { passive: false });
document.addEventListener('gesturestart', e => e.preventDefault()); document.addEventListener('dblclick', e => e.preventDefault());
// 走行: 左下のどこに触れても、そこがスティックの中心になる
const stick = $('stick'), base = $('base'), knob = $('knob'); let sid = null, st0 = null, sc = [0, 0];
function setStick(e) { const R = 44; let x = (e.clientX - sc[0]) / R, y = (e.clientY - sc[1]) / R; const l = Math.hypot(x, y); if (l > 1) { x /= l; y /= l; } knob.style.transform = `translate(${x * 30}px,${y * 30}px)`; st0 = l < .16 ? [0, 0] : [x, y]; }
stick.addEventListener('pointerdown', e => { e.preventDefault(); snd.start(); begin(); sid = e.pointerId; try { stick.setPointerCapture(sid); } catch (_) { } const r = stick.getBoundingClientRect(), b = base.offsetWidth / 2; sc = [clamp(e.clientX, r.left + b, r.right - b), clamp(e.clientY, r.top + b, r.bottom - b)]; base.style.transform = `translate(${sc[0] - r.left - b - base.offsetLeft}px,${sc[1] - r.top - b - base.offsetTop}px)`; stick.classList.add('on'); setStick(e); });
stick.addEventListener('pointermove', e => { if (e.pointerId === sid) setStick(e); });
for (const t of ['pointerup', 'pointercancel', 'lostpointercapture']) stick.addEventListener(t, e => { if (e.pointerId === sid) { sid = null; st0 = null; knob.style.transform = base.style.transform = ''; stick.classList.remove('on'); } });
$('swap').addEventListener('pointerdown', e => { e.preventDefault(); e.stopPropagation(); snd.start(); begin(); snd.clank(); ride(ex === exc ? ldr : exc); hud(); });
for (const t of ['touchend', 'click']) document.addEventListener(t, () => { if (G.started) snd.start(); }, { passive: true });   // iPhone は指を離した時にしか音を出せない
const act = $('act');
function action() {
  snd.start(); begin();
  if (ex.mode === 'open') { ex.scoop(); snd.clank(); }
  else if (ex.mode === 'closed') { if (ex === exc && canDump() && crusher.dist(ex.pose.x, ex.pose.z) > -.7) { G.auto = true; aim = null; } else { ex.dump(); snd.clank(); } }   // 投入: ショベルは腕を回収箱の上まで回してからあける。遠ければその場におろす
  hud();
}
act.addEventListener('pointerdown', e => { e.preventDefault(); action(); });
addEventListener('keydown', e => { keys[e.code] = 1; if (e.repeat) return; if (e.code === 'Space') { e.preventDefault(); action(); } if (e.code === 'KeyQ') ride(ex === exc ? ldr : exc); }); addEventListener('keyup', e => { keys[e.code] = 0; });
addEventListener('blur', () => { for (const k in keys) keys[k] = 0; ptr.clear(); aim = null; input.lift = 0; sid = st0 = null; });
function readStick() { let x = 0, y = 0; if (st0) [x, y] = st0; else { x = (keys.KeyD || keys.ArrowRight ? 1 : 0) - (keys.KeyA || keys.ArrowLeft ? 1 : 0); y = (keys.KeyS || keys.ArrowDown ? 1 : 0) - (keys.KeyW || keys.ArrowUp ? 1 : 0); } if (input.test) [x, y] = input.test; input.stick.x = x; input.stick.y = y; const c = Math.cos(view.yaw), s = Math.sin(view.yaw); input.move.x = c * x + s * y; input.move.z = -s * x + c * y; }   // 画面で倒した向き = 地面を動く向き

// ---------- 画面の表示 ----------
const yen = n => '¥' + Math.round(n).toLocaleString('ja-JP'); let shownYen = 0;
const HINTS = ['<b>右側</b>を上へなぞってアームを伸ばし、<b>手前に引く</b>と削れます', '<b>左下</b>で走行。倒した向きに動きます', '瓦礫も<b>手前に引いて</b>掻き集め、<b>すくう</b>', '<b>回収箱</b>の近くで<b>投入</b>', '<b>乗換</b>でローダーへ。走るだけで瓦礫が集まります', '押してためたら<b>すくう</b>、回収箱の前で<b>投入</b>'];
let hintT = 0; function setHint(i) { G.hint = i; const h = $('hint'); if (i < 0 || i >= HINTS.length) { h.classList.remove('on'); return; } h.innerHTML = HINTS[i]; h.classList.add('on'); hintT = 5; }
function remain() { let m = 0; for (let i = 0; i < D.hi; i++) if (D.alive[i]) m += D.mass[i]; for (let i = 0; i < C.n; i++) if (C.state[i] === 1 || C.state[i] === 2) m += AVG[C.type[i]]; return m; }
function hud() {
  $('ton').textContent = (G.mass / 1000).toFixed(1); $('pcs').textContent = G.n.toLocaleString('ja-JP');
  const R = remain(), p = G.siteMass ? G.siteMass / (G.siteMass + R) : 0; G.prog = p; $('bar').style.width = (p * 100).toFixed(1) + '%'; $('pct').textContent = Math.floor(p * 100) + '%';
  const closed = ex.mode !== 'open', n = G.load.n; act.classList.toggle('full', closed); const ok = closed && canDump(); act.classList.toggle('far', closed && !ok); $('actT').textContent = closed ? (ok ? '投入' : 'おろす') : 'すくう'; $('actN').textContent = n ? n + '個' : '';
  act.style.setProperty('--f', clamp(n / ex.B.cap, 0, 1)); act.classList.toggle('hot', !closed && n > ex.B.cap * .5);
}
function begin() { if (G.started) return; G.started = true; setHint(store.get('kaitai.taught91') ? -1 : 0); }
const pop = $('pop');
function finishSite() {
  G.done = true; hud(); snd.fanfare(); const s = Math.round(G.t); $('dT').textContent = `${s / 60 | 0}分${String(s % 60).padStart(2, '0')}秒`; $('dP').textContent = Math.floor(G.prog * 100) + '%'; $('dM').textContent = (G.siteMass / 1000).toFixed(1) + ' t'; $('dY').textContent = yen(G.siteYen); G.wave = .01; setHint(-1); setTimeout(() => { if (G.done) $('done').hidden = false; }, 2200);
}
$('gear').onclick = () => { snd.start(); $('ver').textContent = `Ver ${document.documentElement.dataset.v}　画質${Q.pr.toFixed(2)}・計算${Q.cpu.toFixed(1)}ms・1コマ${Q.gap.toFixed(1)}ms`; $('menu').hidden = false; }; $('wipe').onclick = () => { G.yen = 0; save(); start(G.site, true); }; $('close').onclick = () => { $('menu').hidden = true; };
$('redo').onclick = () => start(G.site, true); $('again').onclick = () => start(G.site, true); $('next').onclick = () => start((G.site + 1) % SITES.length, true); $('stay').onclick = () => { $('done').hidden = true; };
$('sites').innerHTML = SITES.map((s, i) => `<button data-i="${i}">${s.name}</button>`).join(''); $('sites').onclick = e => { const b = e.target.closest('button'); if (b) start(+b.dataset.i, true); };
const mute = $('mute'); const setMute = m => { snd.mute(m); mute.textContent = m ? '音：オフ' : '音：オン'; store.set('kaitai.mute', m ? '1' : ''); }; mute.onclick = () => { snd.start(); setMute(snd.on); }; setMute(!!store.get('kaitai.mute'));
const setShake = v => { G.shake = v; for (const b of $('shake').children) b.classList.toggle('sel', +b.dataset.v === v); store.set('kaitai.shake2', String(v)); }; $('shake').onclick = e => { const b = e.target.closest('button'); if (b) { setShake(+b.dataset.v); G.trauma = .9; } }; setShake(+(store.get('kaitai.shake2') ?? 1));
document.addEventListener('visibilitychange', () => { if (snd.ctx) document.hidden ? snd.ctx.suspend() : snd.ctx.resume(); });

// ---------- 1ステップ ----------
let frame = 0, scrapeA = 0, armA = 0, impA = 0;
// ローダーで押している間、バケットの脇からこぼれる分を内側へ寄せる。
// 残りわずか(G.finish)になったら寄せる範囲を広げ、散らばった破片まで集めきれるようにする
function gather() {
  if (ex !== ldr || ex.mode !== 'open' || ex.y > .7 || ex.vel < .4 || ex.rev) return; const P = ex.pose, W = G.finish ? 7.5 : 2.9, A = G.finish ? 6.5 : 2.4;
  for (let i = 0; i < D.hi; i++) {
    if (!D.alive[i] || D.held[i] || D.y[i] > .7 || D.inB[i]) continue; const dx = D.x[i] - P.x, dz = D.z[i] - P.z, w = dx * P.sx + dz * P.sz, aw = Math.abs(w); if (aw > W || (!G.finish && aw < 1.95)) continue;
    const a = dx * P.dx + dz * P.dz; if (a < -.4 || a > A) continue; const v = aw > 1.7 ? -Math.sign(w) * (G.finish ? 5 : 2.2) : 0, f = aw > 2 ? Math.min(G.finish ? 5.5 : 2.8, ex.vel) : 0; D.wake(i); D.still[i] = 0; D.vx[i] = P.sx * v + P.dx * f; D.vz[i] = P.sz * v + P.dz * f;
  }
}
function step() {
  const dt = 1 / 60; frame++; G.t += G.done ? 0 : dt; readStick();
  for (const m of fleet) {
    if (m !== ex) { if ((m.rest = m.speed < .004 && !m.moving && m.settle < .01 ? (m.rest || 0) + 1 : m.held && m.speed < .004 ? (m.rest || 0) + 1 : 0) > 60) { copyPose(m.prev, m.pose); continue; } }   // 降りた重機は、止まったら計算しない
    else { m.rest = 0; m.drag = clamp(D.stat.bucketTouch / (m.B.cap * 1.8), 0, 1) * (m.mode === 'open' ? .8 : .5) + clamp(G.load.mass / (m.B.cap * 95), 0, .5); m.loadN = G.load.n; }
    m.update(dt, m === ex ? input : idle, env);
    if (!m.held && m.settle > .2) { m.held = true; D.hold(m.prev, m.B, m.id, Math.min(1.2, m.B.up)); if (m === ex) G.load = D.load(m.pose, m.B, m.id); } else if (m.held && m.mode === 'dump') { m.held = false; const near = crusher.dist(m.pose.x, m.pose.z) < 1;
      if (near) for (let i = 0; i < D.hi; i++) if (D.held[i] === m.id) crusher.inside[i] = 2;   // 箱の上であけた分は、残らず箱へ
      D.release(m.id, 0, 0, 0); }
    if (m.mode === 'dump' && m.modeT > .95) { if (crusher.dist(m.pose.x, m.pose.z) < 1) for (let i = 0; i < D.hi; i++) if (D.alive[i] && D.inB[i] === m.id && !crusher.inside[i]) crusher.inside[i] = 2; D.purge(m.id); }   // つかえて残った分も、必ず落とす
  }
  if (G.auto && ex.mode === 'closed' && ex.stage === 1 && ex.c > 1.2 && crusher.dist(ex.pose.x, ex.pose.z) < -.95 && Math.abs(ex.vyaw) < .25) { ex.dump(); G.auto = false; snd.clank(); }
  for (const b of bodies) b.sync(); const chassis = bodies[ex.id - 1];
  if (frame % 5 === 0) D.updateHeight();
  C.update(dt, D, bodies);
  gather(); crusher.queue.length = 0; D.step(env);
  // 破砕して換金
  if (crusher.queue.length) {
    const seen = new Set(); let q = 0;
    for (const i of crusher.queue) {
      if (seen.has(i) || !D.alive[i] || D.y[i] > 1.02) continue; seen.add(i); if (++q > 7) break;
      G.yen += D.value[i]; G.siteYen += D.value[i]; G.mass += D.mass[i]; G.siteMass += D.mass[i]; G.n++; G.popYen += D.value[i]; G.popN++; G.popT = 1.1; crusher.active = 1; crusher.eaten += D.mass[i];
      if (G.popN % 3 === 1) snd.coin(G.popN / 3 | 0); if (Math.random() < .4) dust.add(D.x[i], 1.3, D.z[i], rand(.9, 1.7), .34, rand(.8, 1.6), rand(-.4, .4), rand(.7, 1.6), rand(-.4, .4)); const v = rand(.35, .55); chips.add(D.x[i], 1.2, D.z[i], rand(-.6, .6), rand(.3, 1.2), rand(-.6, .6), v, v * .94, v * .86);
      removePiece(i);
    }
  }
  crusher.active = Math.max(0, crusher.active - dt * .8);
  // 地面をならす
  const P = ex.pose;
  if (ex.y < 2.2) {
    let lo = 1e9, u = 0; for (const p of ex.B.pts) { const y = P.y - p[0] * P.sc + p[1] * P.cc; if (y < lo) { lo = y; u = p[0] * P.cc + p[1] * P.sc; } }
    if (lo < .16 && ex.speed > .15) { for (let k = -6; k <= 6; k++) { const w = k / 6 * ex.B.hw; stamp(P.x + u * P.dx + w * P.sx, P.z + u * P.dz + w * P.sz, .36, -.5); stamp(P.x + u * P.dx + w * P.sx, P.z + u * P.dz + w * P.sz, .3, -.3, 1); } if (Math.random() < Math.min(.35, ex.speed * .06)) dust.add(P.x + rand(-.9, .9), .25, P.z + rand(-.9, .9), rand(.9, 1.7), .2, rand(.8, 1.6), 0, .25, 0); }
  }
  if (ex.vel > .3 && frame % 3 === 0) for (const s of [-1.14, 1.14]) for (const q of [-1.2, 0, 1.2]) stamp(ex.x + chassis.s * s + chassis.c * q, ex.z + chassis.c * s - chassis.s * q, .32, .05, 1);
  const s = D.stat;
  if (s.impactMass > 60) { snd.impact(clamp(s.impactMass / 2600, .04, 1)); if (Math.random() < .5) dust.add(s.impactX, .2, s.impactZ, rand(1.1, 2.1), clamp(s.impactMass / 2200, .08, .4), rand(1, 2), rand(-.5, .5), .3, rand(-.5, .5)); stamp(s.impactX, s.impactZ, 1, .035); }
  if (fx.smash || fx.drop || fx.glass) {
    const n = fx.smash + fx.drop, k = n || 1; if (fx.smash) snd.smash(clamp(fx.smash / 14 + .2, 0, 1), fx.brick > n / 2); else if (fx.drop > 2) snd.smash(clamp(fx.drop / 40, .1, .9), false);
    if (fx.glass) snd.glass(); if (fx.drop > 5) for (let q = 0; q < 2; q++) { const a = rand(0, 6.28); dust.add(fx.sx / k + Math.cos(a) * 2, .7, fx.sz / k + Math.sin(a) * 2, rand(2.6, 4.8), .6, rand(2, 3.8), Math.cos(a) * 3.6, rand(.2, .8), Math.sin(a) * 3.6); }
    fx = { smash: 0, sx: 0, sy: 0, sz: 0, brick: 0, glass: 0, drop: 0 };
  }
  const grind = clamp(s.bucketTouch / 90, 0, 1) * clamp(ex.speed / 2.4, 0, 1); scrapeA += (grind - scrapeA) * .25; armA += (clamp(ex.speed / 4, 0, 1) - armA) * .2; impA += (clamp(s.moving / 500, 0, 1) - impA) * .1;
  G.trauma = Math.max(0, G.trauma - dt * 1.4);
  const jig = (Math.abs(ex.vel) > .3 ? Math.sin(G.t * 23) * .005 : 0) + ex.blocked * Math.sin(frame * 1.3) * .003; ex.bob = jig; ex.tilt[0] = jig * .5; ex.tilt[1] = jig * .7;
  if (Math.abs(ex.vel) > .8 && Math.random() < .16) dust.add(ex.x - ex.vx / ex.vel * 2, .2, ex.z - ex.vz / ex.vel * 2, rand(.9, 1.7), .18, 1.4, 0, .3, 0);
  if (Math.random() < .05 + ex.drag * .2) { const c = Math.cos(ex.yaw), z = Math.sin(ex.yaw); if (ex === ldr) dust.add(ex.x - 1.9 * c + .3 * z, 3.1, ex.z + 1.9 * z + .3 * c, .35, .12, .8, 0, 1.2, 0); else dust.add(ex.x - .42 * c + .95 * z, 2.95, ex.z + .42 * z + .95 * c, .35, .12, .8, 0, 1.2, 0); }
  if (G.popT > 0) { G.popT -= dt; if (G.popT <= 0) { if (G.popN > 20) snd.register(); G.popYen = 0; G.popN = 0; } }
  if (G.wave) { G.wave += dt * 13; for (let a = 0; a < 60; a++) { const t = a / 60 * 6.283; stamp(Math.cos(t) * G.wave, Math.sin(t) * G.wave, 1.4, -.35); } if (G.wave > 34) G.wave = 0; }
  if (hintT > 0 && (hintT -= dt) <= 0) $('hint').classList.remove('on');
  if (frame % 6 === 0) {
    if (!ex.held || frame % 60 === 0) G.load = D.load(P, ex.B, ex.id); if (ex.vel > .5) G.run = (G.run || 0) + .1;
    if (G.started && !store.get('kaitai.taught91')) {
      const h = G.hint, done = () => { store.set('kaitai.taught91', '1'); setHint(-1); };
      if (ex === ldr && h < 5) { setHint(5); G.hintT = G.t; } else if (h === 0 && G.brokeN > 60) { setHint(1); G.run = 0; } else if (h === 1 && G.run > 1.2) setHint(2); else if ((h === 1 || h === 2) && ex.mode === 'closed' && G.load.n > 6) setHint(3);
      else if (h === 3 && ex.mode === 'dump' && G.popN > 4) setHint(4); else if (h === 5 && (ex.mode === 'dump' || G.t - G.hintT > 25)) done();
    }
  }
  if (frame % 12 === 0) {
    const clear = !G.done && G.siteMass > 0 && !C.standing && !C.islands.length;
    if (clear && !G.finish && D.count < 240) { G.finish = true; snd.register(); const h = $('hint'); h.innerHTML = '<b>仕上げ</b>：ローダーのバケットが周りの破片も寄せます'; h.classList.add('on'); hintT = 7; }
    if (clear && D.count <= 14) { for (let i = 0; i < D.hi; i++) if (D.alive[i]) { G.yen += D.value[i]; G.siteYen += D.value[i]; G.mass += D.mass[i]; G.siteMass += D.mass[i]; G.n++; dust.add(D.x[i], .3, D.z[i], 1.4, .5, 1.4, 0, .5, 0); removePiece(i); } finishSite(); }   // 最後の数個は自動で片付ける
    hud();
  }
}

// ---------- 描画への反映 ----------
const mat = new THREE.Matrix4(), mI = new THREE.Matrix4(), mC = new THREE.Matrix4(), qq = new THREE.Quaternion(), vv = new THREE.Vector3(), one = new THREE.Vector3(1, 1, 1);
const PM = new Float32Array(MAXD * 16);
function drawRubble() {
  let any = rubbleDirty;
  for (let i = 0; i < D.hi; i++) {
    if (!D.dirty[i] || !D.alive[i]) continue; D.dirty[i] = 0; any = true;
    const a = PM, o = i * 16, r = D.r[i], x = D.qx[i], y = D.qy[i], z = D.qz[i], w = D.qw[i];
    const x2 = x + x, y2 = y + y, z2 = z + z, xx = x * x2, xy = x * y2, xz = x * z2, yy = y * y2, yz = y * z2, zz = z * z2, wx = w * x2, wy = w * y2, wz = w * z2;
    a[o] = (1 - yy - zz) * r; a[o + 1] = (xy + wz) * r; a[o + 2] = (xz - wy) * r; a[o + 4] = (xy - wz) * r; a[o + 5] = (1 - xx - zz) * r; a[o + 6] = (yz + wx) * r; a[o + 8] = (xz + wy) * r; a[o + 9] = (yz - wx) * r; a[o + 10] = (1 - xx - yy) * r; a[o + 12] = D.x[i]; a[o + 13] = D.y[i]; a[o + 14] = D.z[i]; a[o + 15] = 1;
  }
  const v = camera.matrixWorldInverse.elements; let moved = false; for (let k = 0; k < 16; k++) if (Math.abs(v[k] - camKey[k]) > (k > 11 ? .35 : 1e-3)) moved = true; if (camKey[16] !== camera.aspect) { any = true; camKey[16] = camera.aspect; }
  if (!any && !moved) return; rubbleDirty = false; for (let k = 0; k < 16; k++) camKey[k] = v[k];   // 少し広めに詰めておき、視点が35cm動くまでは詰め直さない
  const ty = Math.tan(camera.fov * Math.PI / 360), tx = ty * camera.aspect, sx = Math.hypot(1, tx), sy = Math.hypot(1, ty), K = vh / (2 * ty);
  for (const q of shapes) q.na = q.nb = q.nc = 0;
  for (let i = 0; i < D.hi; i++) {
    if (!D.alive[i]) continue; const x = D.x[i], y = D.y[i], z = D.z[i], q = shapes[D.shape[i]], m = D.r[i] * q.far;
    const zv = -(v[2] * x + v[6] * y + v[10] * z + v[14]), ox = Math.abs(v[0] * x + v[4] * y + v[8] * z + v[12]) - zv * tx - m * sx, oy = Math.abs(v[1] * x + v[5] * y + v[9] * z + v[13]) - zv * ty - m * sy, o = ox > oy ? ox : oy;
    if (o < .6) { if (D.r[i] * K / zv > 9.5) q.a[q.na++] = i; else q.b[q.nb++] = i; } else if (o < 1.2 + y * 1.4) q.c[q.nc++] = i;
  }
  const put = (M, at, L, n) => { const a = M.instanceMatrix.array, s = M.geometry.attributes.aSeed.array; for (let k = 0; k < n; k++) { const i = L[k], o = i * 16, p = (at + k) * 16; for (let j = 0; j < 16; j++) a[p + j] = PM[o + j]; s[at + k] = D.seed[i]; } };
  const flush = (M, n) => { if (!n) return; const a = M.instanceMatrix, s = M.geometry.attributes.aSeed; a.clearUpdateRanges(); a.addUpdateRange(0, n * 16); a.needsUpdate = true; s.clearUpdateRanges(); s.addUpdateRange(0, n); s.needsUpdate = true; };
  for (const q of shapes) { put(q.A, 0, q.a, q.na); put(q.B, 0, q.b, q.nb); put(q.B, q.nb, q.c, q.nc); q.A.count = q.na; q.B.count = q.nb; q.A.visible = q.na > 0; q.B.visible = q.nb + q.nc > 0; flush(q.A, q.na); flush(q.B, q.nb + q.nc); }
}
let skyT = 20;
// 重機と視点の間にある屋上の設備や看板は隠す（建物の透かしに合わせる）
let seeing = false, seeN = 0;
function setSee(on) { seeing = on; cellMeshes.forEach((m, k) => { m.material = (on ? cellSee : cellMats)[k & 1]; }); winMesh.material = on ? winSee : winSolid; rods.material = on ? M.rodSee : M.rod; if (!on) for (const [, d] of C.decor) d.o.visible = true; }
function hideDecor(force) {
  const c = camera.position;
  if (seeN++ % 8 === 0 || force) {   // 重機から視点へ線を引き、建物にさえぎられているかを調べる
    let hit = false; v3.set(c.x - ex.x, c.y - 1.8, c.z - ex.z).normalize(); if (C.standing) for (const o of [-1.4, 0, 1.4]) if (C.raycast({ x: ex.x + o, y: 1.8, z: ex.z }, v3, 40) > 0) { hit = true; break; }
    if (hit !== seeing) setSee(hit);
  }
  if (!seeing) return; seeThrough(ex.x, 1.2, ex.z); v3.set(c.x - ex.x, c.y - 1.2, c.z - ex.z).normalize();
  for (const [i, d] of C.decor) { const x = C.x[i] - ex.x, y = C.y[i] - 1.2, z = C.z[i] - ex.z, t = x * v3.x + y * v3.y + z * v3.z; d.o.visible = !(t > 1.5 && Math.hypot(x - v3.x * t, y - v3.y * t, z - v3.z * t) < 5.4); }
}
function sync(dt, time) {
  drawRubble(); hideDecor();
  if (C.dirtyVis.size) {
    for (const i of C.dirtyVis) {
      const st = C.state[i]; if (st !== 3 && cellMesh[i] < 2 && (C.open[i] & C.orig[i])) toDetail(i);
      const k = cellMesh[i], m = allCellMeshes[k], s = cellSlot[i];
      if (st === 3) { m.setMatrixAt(s, ZERO); m.instanceMatrix.needsUpdate = true; if (k === 2 || k === 3) detail.free[k - 2].push(s); const R = rodOf.get(i); if (R) { for (const q of R) { rods.setMatrixAt(q.s, ZERO); rodFree.push(q.s); } rods.instanceMatrix.needsUpdate = true; rodOf.delete(i); } }
      else if (k < WIN) { m.geometry.attributes.iInfo.setX(s, C.open[i]); m.geometry.attributes.iInfo.needsUpdate = true; }
    }
    C.dirtyVis.clear();
  }
  for (const I of C.islands) {
    qq.set(I.q[0], I.q[1], I.q[2], I.q[3]); mI.compose(vv.set(I.p[0], I.p[1], I.p[2]), qq, one).multiply(mC.makeTranslation(-I.c[0], -I.c[1], -I.c[2]));
    for (const i of I.cells) {
      const k = cellMesh[i], m = allCellMeshes[k]; if (k === WIN && C.ext[i] & 3) mat.makeRotationY(Math.PI / 2); else if (k === WIN) mat.identity(); else mat.makeScale(C.hx[i] * 2, C.hy[i] * 2, C.hz[i] * 2); mat.setPosition(C.x[i], C.y[i], C.z[i]);
      m.setMatrixAt(cellSlot[i], mat.premultiply(mI)); m.instanceMatrix.needsUpdate = true; const d = C.decor.get(i); if (d) d.o.matrix.multiplyMatrices(mI, d.base);
      const R = rodOf.get(i); if (R) { for (const q of R) rods.setMatrixAt(q.s, mat.multiplyMatrices(mI, q.m)); rods.instanceMatrix.needsUpdate = true; }
    }
  }
  if (maskDirty) { maskTex.needsUpdate = true; maskDirty = false; }
  if (D.na || C.islands.length || ex.speed > .1) skyT = 14; if (skyT-- > 0) sky.step(C, D);   // 動きが収まったら光の計算も休む
  machineShadow(exc.x, exc.z, Math.cos(exc.track), Math.sin(exc.track)); machineShadow(ldr.x, ldr.z, Math.cos(ldr.track), Math.sin(ldr.track), 1);
  exc.shoes.geometry = exc.shoeGeo[camera.position.distanceToSquared(exc.root.position) > 900 ? 1 : 0];
  for (const m of fleet) if (m === ex || !(m.rest > 61)) m.updateModel(time);
  for (let k = 0; k < 2; k++) HM.rolls[k].rotation.z += (k ? 1 : -1) * dt * (1.2 + crusher.active * 7);
  HM.light.visible = crusher.active > .05 ? time * 5 % 1 < .55 : true;
  { const f = (crusher.eaten / 30000) % 1, y = .5 + f * .7; HM.fill.position.y += (y - HM.fill.position.y) * Math.min(1, dt * 3); }
  // 狙いの印
  ring.visible = cur.on && !!cur.p; if (ring.visible) { const f = cur.p, k = camera.position.distanceTo(vv.set(f.x, f.y, f.z)) * Math.tan(camera.fov * Math.PI / 360) / vh * 2; ring.position.copy(vv); ring.quaternion.copy(camera.quaternion); ring.scale.setScalar(k * (aim ? 15 : 13)); ring.material.opacity = aim ? .95 : .6; ring.material.color.setHex(f.far ? 0xff8a5c : aim ? 0xffd35c : 0xffffff); }   // 画面の上ではいつも同じ大きさ。届かない時は赤っぽく
  way();
  if (G.finish && !G.done) { let n = 0; for (let i = 0; i < D.hi && n < 240; i++) if (D.alive[i] && !D.held[i]) { obj.position.set(D.x[i], D.y[i] + .85 + Math.sin(time * 4 + i) * .08, D.z[i]); obj.rotation.set(0, time * 2, 0); obj.scale.setScalar(1); obj.updateMatrix(); marks.setMatrixAt(n++, obj.matrix); } marks.count = n; marks.instanceMatrix.needsUpdate = true; } else marks.count = 0;
  dust.update(dt); chips.update(dt);
  shownYen += (G.yen - shownYen) * Math.min(1, dt * 9); if (Math.abs(G.yen - shownYen) < 5) shownYen = G.yen; $('yen').textContent = yen(shownYen);
  if (G.popT > 0) { pop.innerHTML = `+${yen(G.popYen)}<i>${G.popN}個</i>`; pop.style.opacity = Math.min(1, G.popT * 3); } else pop.style.opacity = 0;
  snd.frame({ scrape: scrapeA, rumble: impA, crush: crusher.active, track: clamp(Math.abs(ex.vel) / 3 + Math.abs(ex.turn) / 3, 0, 1), load: clamp(armA * .6 + ex.drag * .5 + ex.blocked * .4 + Math.abs(ex.vel) / 8, 0, 1), arm: armA });
}

// 荷を抱えていて回収箱が画面の外なら、縁に方向を出す
function way() {
  const w = $('way'); let on = false, tx = crusher.x, ty = crusher.R, tz = crusher.z, name = '回収箱';
  if (ex.mode === 'closed' && G.load.n > 5) on = true;
  else if (G.finish && !G.done) { let b = -1, bd = 1e9; for (let i = 0; i < D.hi; i++) if (D.alive[i] && !D.held[i]) { const d = (D.x[i] - ex.x) ** 2 + (D.z[i] - ex.z) ** 2; if (d < bd) { bd = d; b = i; } } if (b >= 0) { on = true; tx = D.x[b]; ty = 0; tz = D.z[b]; name = '残り' + D.count + '個'; } }   // いちばん近い残り
  if (on) {
    v3.set(tx, ty, tz).applyMatrix4(camera.matrixWorldInverse); const back = v3.z > -1; v3.applyMatrix4(camera.projectionMatrix); let x = v3.x, y = v3.y; if (back) { x = -x; y = -y; }
    const k = Math.max(Math.abs(x), Math.abs(y) * 1.1); if (k > .95 || back) { x /= k; y /= k; w.style.transform = `translate(${((x * .5 + .5) * vw - x * 50 - 34).toFixed(0)}px,${((.5 - y * .5) * vh + (y > 0 ? 70 : 270) * y - 14).toFixed(0)}px)`; $('wayA').style.transform = `rotate(${Math.atan2(-y * vh, x * vw)}rad)`; $('wayT').textContent = name; w.hidden = false; return; }
  }
  w.hidden = true;
}

try { const v = JSON.parse(store.get('kaitai.save') || 'null'); if (v) { G.yen = +v.yen || 0; } } catch (e) { }
setInterval(() => { if (G.started) save(); }, 5000); document.addEventListener('visibilitychange', () => { if (document.hidden && G.started) save(); });
// ---------- 画質の自動調整とループ ----------
// 重い端末では細かさを下げる。効き目がなければ（30コマ制限の省電力モードなど）元に戻して、それ以上は下げない。決まった細かさは次の起動でも使う
const PR0 = Math.min(1.7, devicePixelRatio || 1), QK = 'kaitai.pr7', Q = { cpu: 0, gap: 0, pr: Math.min(PR0, (+store.get(QK) || 9) * 1.12), sh: 2, acc: 0, n: 0, was: 0, miss: 0, lock: false };
function quality(ms) {
  if (ms > 90 || Q.lock || !G.started || document.hidden || G.t < 3) return;   // 起動直後や裏に回った時の引っかかりは数えない
  Q.acc += ms; if (++Q.n < 40) return; const a = Q.acc / Q.n; Q.acc = Q.n = 0;
  if (Q.was) { if (a > Q.was * .94) Q.miss++; else Q.miss = 0; Q.was = 0; if (Q.miss >= 2) { Q.lock = true; Q.pr = Math.min(PR0, 1.5); store.set(QK, String(Q.pr)); resize(); return; } }
  if (a < 17.6) return; if (Q.cpu > 10 && Q.sh < 3) { Q.sh = 3; return; }   // 計算のほうが重い時は、まず影の更新を減らす
  if (Q.pr > 1.12) { Q.was = a; Q.pr = Math.max(1.1, Q.pr * clamp(17 / a, .78, .93)); store.set(QK, Q.pr.toFixed(2)); resize(); } else if (Q.sh < 3) Q.sh = 3;
}
let last = 0, acc = 0, rf = 0, manual = false, calmT = 0, skip = 0; const perf = { phys: 0, sync: 0, draw: 0 };
let fN = 0, fT = 0;
function loop(now) {
  requestAnimationFrame(loop);
  fN++; if (now - fT > 500) { if (fT) $('fps').textContent = Math.round(fN * 1000 / (now - fT)); fN = 0; fT = now; }   // 端末が1秒に何回描けているか
  // 何も動いていない時は描く回数を半分にして、電池と熱を抑える
  if (D.na || C.islands.length || ex.moving || ex.speed > .02 || ptr.size || st0 || G.popT > 0 || crusher.active > .01 || view.glide || shownYen !== G.yen) calmT = 0; else calmT++;
  if (calmT > 40 && (skip ^= 1)) return;
  const raw = now - last || 16, ms = Math.min(100, raw); last = now; tick(ms); if (!manual && calmT < 30) quality(raw);
}
function tick(ms) {
  let dt = ms / 1000; const paused = !$('menu').hidden;
  if (!paused) { let k = 1; if (G.slow > 0) { G.slow -= dt; k = .5; } acc += dt * k; }
  placeCamera(dt); trackAim();
  const t0 = performance.now(); let n = 0; while (acc >= 1 / 60 - .0008 && n < 3) { step(); acc -= 1 / 60; n++; } if (n === 3) acc = 0;
  const t1 = performance.now(); sync(dt, performance.now() / 1000); const t2 = performance.now();
  if (rf++ % Q.sh === 0 && (rf < 9 || D.na > 0 || ex.speed > .02 || ex.moving || view.glide || C.islands.length || input.target)) renderer.shadowMap.needsUpdate = true; if (!manual) renderer.render(scene, camera); const t3 = performance.now();
  Q.cpu += (t3 - t0 - Q.cpu) * .05; Q.gap += (Math.min(100, ms) - Q.gap) * .05; perf.phys = t1 - t0; perf.sync = t2 - t1; perf.draw = t3 - t2;
}
addEventListener('resize', resize); resize();
setInterval(() => { if (innerWidth !== vw || innerHeight !== vh) resize(); }, 500);   // iPhoneは復帰直後に古い画面の大きさを返すことがある
start(0, true); shownYen = G.yen; placeCamera(1); setSee(true); renderer.compile(scene, camera); setSee(false); sync(1 / 60, 0);   // 透かす素材も先に用意しておき、途中で引っかからないようにする
 renderer.shadowMap.needsUpdate = true; renderer.render(scene, camera); $('load').classList.add('off');
// 動作確認用（自動テストから操作する）
window.__g = { dig: (x, y, z) => exc.path.push({ x, y, z, kind: 'cell', t: 0, m: 'pull' }), cursor: setCursor, cur, env, get ex() { return ex; }, exc, ldr, ride, canDump, shapes, G, C, D, hopper: crusher, view, perf, Q, renderer, scene, camera, sky, start, action, input, setAim: p => { aim = p; }, project: (x, y, z) => { v3.set(x, y, z).project(camera); return [(v3.x + 1) / 2 * vw, (1 - v3.y) / 2 * vh]; }, manual(v) { manual = v; }, draw() { sync(1 / 60, G.t); renderer.shadowMap.needsUpdate = true; renderer.render(scene, camera); }, run(n, draw) { const t = performance.now(); let mx = 0; for (let i = 0; i < n; i++) { const a = performance.now(); placeCamera(1 / 60); trackAim(); step(); if (i % 3 === 0) sky.step(C, D); mx = Math.max(mx, performance.now() - a); } if (draw) this.draw(); return [(performance.now() - t) / n, mx]; } };
requestAnimationFrame(loop);
