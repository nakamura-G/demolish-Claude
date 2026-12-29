// 進行・入力・描画の本体
import * as THREE from 'three';
import { Debris, S, LIMIT, BUCKET, NX } from './physics.js';
import { Cells, SITES, T as CT } from './building.js';
import { Excavator, HALF, chamfer } from './excavator.js';
import { loadAssets, makeMaterials, cellMaterial, detailGeometry, groundMaterial, gearMaterial, mergeStatic, debrisShapes, windowGeometry, windowMaterial, machineShadow, Sky, SHAPES, label } from './looks.js';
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
Object.assign(sun.shadow.camera, { left: -19, right: 19, top: 19, bottom: -19, near: 5, far: 80 }); sun.shadow.mapSize.set(2048, 2048); sun.shadow.bias = -.0005; sun.shadow.normalBias = .03; sun.shadow.radius = 2.2;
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
const cellMats = [cellMaterial(false), cellMaterial(true)], unitBox = new THREE.BoxGeometry(1, 1, 1);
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
  const hg = new THREE.PlaneGeometry(150, 150, 110, 110).rotateX(-Math.PI / 2), hp = hg.attributes.position; for (let i = 0; i < hp.count; i++) { const x = hp.getX(i), z = hp.getZ(i), e = Math.max(Math.abs(x), Math.abs(z)) - 23.5; hp.setY(i, e < 0 ? -1 : Math.min(1, e / 5) * (Math.max(0, Math.sin(x * .23 + 1) * Math.cos(z * .19) + .2) * 2.2 + r() * .55) - .12); } hg.computeVertexNormals();
  const hill = new THREE.Mesh(hg, gearMaterial({ name: 'hill', layer: 7, rep: .36, bump: 1.4, grime: .12 })); hill.receiveShadow = true; scene.add(hill);
}

// ---------- 自走式の破砕機。重機の横についてくる ----------
const crusher = {
  x: 6.4, z: 3.4, a: Math.PI / 2, O: 2.3, I: 2.06, R: 1.95, side: 1, queue: [], active: 0, eaten: 0, go: false, stuck: 0, tp: 0, moving: false, fx: 0, fz: -1, sx: 1, sz: 0, inside: new Uint8Array(3300),
  frame() { this.fx = Math.cos(this.a); this.fz = -Math.sin(this.a); this.sx = Math.sin(this.a); this.sz = Math.cos(this.a); },
  local(x, z) { const dx = x - this.x, dz = z - this.z; return [dx * this.sx + dz * this.sz, -(dx * this.fx + dz * this.fz)]; },
  dist(x, z) { const l = this.local(x, z); return Math.max(Math.abs(l[0]), Math.abs(l[1])); },
  collide(D, i) {
    const dx = D.x[i] - this.x, dz = D.z[i] - this.z, r = D.r[i], y = D.y[i]; if (dx * dx + dz * dz > 36) { this.inside[i] = 0; return; } if (y > this.R + r) return;
    let lx = dx * this.sx + dz * this.sz, lz = -(dx * this.fx + dz * this.fz); const x0 = lx, z0 = lz, ax = Math.abs(lx), az = Math.abs(lz);
    if (ax < this.O + r && az < this.O + r) {
      // 上から入った物だけを受け取る（走って瓦礫に突っ込んでも吸い込まない）
      if (ax < 2.16 && az < 2.16 && (this.inside[i] || y > this.R - .55)) {
        this.inside[i] = 1;
        const lim = Math.max(.9, (y > 1.8 ? this.I : 1.25 + (this.I - 1.25) * clamp((y - .7) / 1.1, 0, 1)) - r * .7);
        lx = clamp(lx, -lim, lim); lz = clamp(lz, -lim, lim); if (lx !== x0 || lz !== z0) D.touch[i] = 1;
        if (y < 1.0) { if (D.y[i] < .82 + r * .5) { D.y[i] = .82 + r * .5; D.touch[i] = 1; lx += rand(-.012, .012); } this.queue.push(i); }
        D.still[i] = 0;
      } else if (y > this.R - .25) { D.y[i] = Math.max(D.y[i], Math.min(D.y[i] + .06, this.R + r)); if (ax > az) lx -= Math.sign(lx) * .02; else lz -= Math.sign(lz) * .02; D.touch[i] = 1; D.still[i] = 0; }
      else { const px = this.O + r - ax, pz = this.O + r - az; if (px < pz) lx += Math.sign(lx) * Math.min(px, .1); else lz += Math.sign(lz) * Math.min(pz, .1); D.touch[i] = 1; }
    } else { this.inside[i] = 0; if (lz > 0 && lz < 5.3 + r && ax < 1.45 + r) { const px = 1.45 + r - ax, pz = 5.3 + r - lz; if (px < pz) lx += Math.sign(lx || 1) * Math.min(px, .1); else lz += Math.min(pz, .1); D.touch[i] = 1; } }
    if (lx !== x0 || lz !== z0) { D.x[i] += (lx - x0) * this.sx - (lz - z0) * this.fx; D.z[i] += (lx - x0) * this.sz - (lz - z0) * this.fz; }
  },
  free(x, z) { if (Math.abs(x) > 18 || Math.abs(z) > 18) return false; const l = []; C.near(x, 1.2, z, 2.7, l); return !l.some(k => C.gy[k] < 4 && C.type[k] !== CT.WIN); },
  follow(dt, e) {
    const ox = this.x, oz = this.z, mf = [Math.cos(e.track), -Math.sin(e.track)], ms = [Math.sin(e.track), Math.cos(e.track)], busy = e.mode !== 'open';
    let tx = e.x + ms[0] * 5.75 * this.side - mf[0] * .3, tz = e.z + ms[1] * 5.75 * this.side - mf[1] * .3; const d0 = Math.hypot(tx - this.x, tz - this.z), da0 = wrap(e.track - this.a);
    if (!busy && (d0 > 1.5 || Math.abs(da0) > .45)) this.go = true; if (busy || (d0 < .12 && Math.abs(da0) < .04)) this.go = false;
    if (this.go) {
      const rel = [(this.x - e.x) * ms[0] + (this.z - e.z) * ms[1], (this.x - e.x) * mf[0] + (this.z - e.z) * mf[1]];
      if (rel[0] * this.side < 3 && rel[1] > -5.5) { tx = e.x - mf[0] * 7 + ms[0] * rel[0]; tz = e.z - mf[1] * 7 + ms[1] * rel[0]; }   // 反対側へは後ろを回る
      const dx = tx - this.x, dz = tz - this.z, d = Math.hypot(dx, dz) || 1, v = Math.min(4.2, .5 + d * 1.6) * dt, st = Math.min(d, v), nx = this.x + dx / d * st, nz = this.z + dz / d * st;
      if (this.free(nx, nz)) { this.x = nx; this.z = nz; this.stuck = 0; } else if (this.free(nx, this.z)) this.x = nx; else if (this.free(this.x, nz)) this.z = nz; else this.stuck += dt;
      if (this.stuck > .8) { this.side *= -1; this.stuck = 0; }
      this.a += clamp(da0 * 2.4, -1.4, 1.4) * dt;
    }
    // 重機とぶつかる分は破砕機が譲る
    const px = this.x - e.x, pz = this.z - e.z, d = Math.hypot(px, pz) || .01; if (d < 4.6) { const k = (4.6 - d) / d; const nx = clamp(this.x + px * k, -18, 18), nz = clamp(this.z + pz * k, -18, 18); this.x = nx; this.z = nz; }
    this.frame(); const mv = Math.hypot(this.x - ox, this.z - oz); this.moving = mv > .002; this.tp += mv; if (this.moving && frame % 3 === 0) { D.wakeRegion(this.x, 1, this.z, 3.9); D.wakeRegion(this.x - this.fx * 3.8, 1, this.z - this.fz * 3.8, 2.6); }
  },
};
const HM = {};
{
  const g = HM.g = new THREE.Group(); scene.add(g);
  const B = (w, h, d, m, x, y, z, rx = 0, rz = 0, r) => { const o = new THREE.Mesh(chamfer(w, h, d, r ?? Math.min(.03, w * .2, h * .2, d * .2)), m); o.position.set(x, y, z); o.rotation.set(rx, 0, rz); o.castShadow = o.receiveShadow = true; g.add(o); return o; };
  const CY = (r, h, m, x, y, z, ax = 'x', seg = 18) => { const c = new THREE.CylinderGeometry(r, r, h, seg); if (ax === 'x') c.rotateZ(Math.PI / 2); if (ax === 'z') c.rotateX(Math.PI / 2); const o = new THREE.Mesh(c, m); o.position.set(x, y, z); o.castShadow = o.receiveShadow = true; g.add(o); return o; };
  const O = crusher.O, H = crusher.R;
  // 投入口（鋼板の漏斗と補強）
  for (const s of [-1, 1]) {
    B(O * 2, .9, .07, M.green, 0, H - .47, s * (O - .04)); B(.07, .9, O * 2, M.green, s * (O - .04), H - .47, 0);
    B(O * 2 + .14, .13, .17, M.hazard, 0, H - .02, s * (O - .05)); B(.17, .13, O * 2 + .14, M.hazard, s * (O - .05), H - .02, 0);
    B(4.3, 1.5, .05, M.worn, 0, 1.2, s * 1.66, s * .5); B(.05, 1.5, 4.3, M.worn, s * 1.66, 1.2, 0, 0, -s * .5);
    for (let k = -2; k <= 2; k++) { B(.06, .88, .14, M.green, k * .95, H - .5, s * (O + .05)); B(.14, .88, .06, M.green, s * (O + .05), H - .5, k * .95); }
    // 履帯
    B(.52, .72, 4.6, M.track, s * 1.35, .4, .9, 0, 0, .2); B(.2, .3, 3.9, M.dark, s * 1.64, .42, .9); for (let k = 0; k < 6; k++) CY(.14, .1, M.steel, s * 1.66, .26, -.75 + k * .66); for (let k = 0; k < 22; k++) { B(.56, .05, .09, M.track, s * 1.35, .78, -1.2 + k * .2); B(.56, .05, .09, M.track, s * 1.35, .03, -1.2 + k * .2); }
  }
  B(2.1, .45, 6.0, M.dark, 0, .55, 1.6); B(3.2, .5, 3.2, M.dark, 0, .5, 0);
  HM.rolls = [-1, 1].map(s => { const r = new THREE.Group(); r.position.set(0, .74, s * .56); g.add(r); const c = new THREE.Mesh(new THREE.CylinderGeometry(.4, .4, 2.7, 18).rotateZ(Math.PI / 2), M.steel); c.receiveShadow = true; r.add(c); const t = new THREE.InstancedMesh(chamfer(.16, .26, .16, .04), M.worn, 60), d = new THREE.Object3D(); for (let i = 0; i < 60; i++) { const a = (i % 6) / 6 * 6.283 + (i / 6 | 0) * .5; d.position.set(-1.22 + (i / 6 | 0) * .27, Math.cos(a) * .46, Math.sin(a) * .46); d.rotation.set(a, 0, 0); d.updateMatrix(); t.setMatrixAt(i, d.matrix); } t.receiveShadow = true; r.add(t); return r; });
  // 後ろ: 動力部と、砕いた砂利をためる箱
  B(2.5, 1.35, 1.35, M.green, 0, 1.35, 3.1, 0, 0, .06); B(2.3, .06, 1.2, M.dark, 0, 2.05, 3.1); for (const s of [-1, 1]) { B(.03, .7, .9, M.dark, s * 1.26, 1.4, 3.1); for (let k = 0; k < 9; k++) B(.05, .03, .84, M.steel, s * 1.28, 1.1 + k * .075, 3.1, 0, s * .5, .005); } CY(.09, .6, M.dark, .8, 2.35, 2.8, 'y'); CY(.07, .3, M.steel, .8, 2.75, 2.8, 'y');
  for (const s of [-1, 1]) { B(.06, 1.0, 1.5, M.green, s * 1.2, 1.35, 4.55); B(2.4, 1.0, .06, M.green, 0, 1.35, 4.55 + s * .75); for (let k = -1; k <= 1; k++) B(.1, .95, .07, M.green, s * 1.24, 1.35, 4.55 + k * .55); } B(2.4, .08, 1.5, M.dark, 0, .9, 4.55); B(2.5, .09, 1.6, M.rust, 0, 1.86, 4.55).visible = false;
  { const h = new THREE.PlaneGeometry(2.34, 1.44, 14, 10).rotateX(-Math.PI / 2), p = h.attributes.position; for (let i = 0; i < p.count; i++) { const e = Math.max(Math.abs(p.getX(i)) / 1.17, Math.abs(p.getZ(i)) / .72); p.setY(i, (1 - e) * .4 + Math.sin(i * 12.9) * .025); } h.computeVertexNormals(); HM.fill = new THREE.Mesh(h, gearMaterial({ name: 'gravel', layer: 7, rep: .8, tint: [1.15, 1.13, 1.1], grime: .1 })); HM.fill.position.set(0, .95, 4.55); HM.fill.receiveShadow = true; g.add(HM.fill); }
  HM.light = new THREE.Mesh(new THREE.CylinderGeometry(.08, .08, .18, 14), M.red.clone()); HM.light.position.set(-.95, 2.2, 2.7); g.add(HM.light);
  const sign = m => { const o = new THREE.Mesh(new THREE.PlaneGeometry(1.7, .4), m); g.add(o); return o; }, sm = new THREE.MeshStandardMaterial({ map: label('自走式破砕機', 512, 120, '#e9e4d2', '#27483a', '900 74px "Hiragino Sans","Noto Sans JP","Yu Gothic",sans-serif'), roughness: .7 });
  { const o = sign(sm); o.position.set(0, 1.4, 5.35); } for (const s of [-1, 1]) { const o = sign(sm); o.position.set(s * (O + .135), H - .5, .02); o.rotation.y = s * Math.PI / 2; }
  mergeStatic(g, [...HM.rolls, HM.fill, HM.light]);
}
const hopper = crusher;

// ---------- 建物・瓦礫の描画 ----------
const MAXC = 2600, MAXD = 3300;
const C = new Cells(MAXC), D = new Debris(MAXD);
const cellMeshes = [0, 1, 2, 3].map(k => {   // 0,1=無傷 2,3=割れ口のある細かい形
  const n = k < 2 ? MAXC : 1300, g = k < 2 ? unitBox.clone() : detailGeometry(), m = new THREE.InstancedMesh(g, cellMats[k & 1], n);
  g.setAttribute('iInfo', new THREE.InstancedBufferAttribute(new Float32Array(n * 4), 4).setUsage(THREE.DynamicDrawUsage)); g.setAttribute('iRest', new THREE.InstancedBufferAttribute(new Float32Array(n * 3), 3));
  m.castShadow = m.receiveShadow = true; m.frustumCulled = false; m.instanceMatrix.setUsage(THREE.DynamicDrawUsage); scene.add(m); m.count = 0; return m;
});
const winMesh = new THREE.InstancedMesh(windowGeometry(), windowMaterial(), 900); winMesh.geometry.setAttribute('iInfo', new THREE.InstancedBufferAttribute(new Float32Array(3600), 4)); winMesh.castShadow = winMesh.receiveShadow = true; winMesh.frustumCulled = false; scene.add(winMesh);
const WIN = 4, cellMesh = new Uint8Array(MAXC), cellSlot = new Int32Array(MAXC), allCellMeshes = [...cellMeshes, winMesh];
// 割れ口から突き出す鉄筋
const NB = 520, rods = new THREE.InstancedMesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3([[0, 0, 0], [.4, .01, .02], [.75, -.06, .05], [1, -.2, .02]].map(p => new THREE.Vector3(...p))), 6, .017, 5), M.rust, NB); rods.receiveShadow = true; rods.frustumCulled = false; rods.count = NB; scene.add(rods);
const rodOf = new Map(); let rodFree = [];

const CAP = [900, 900, 620, 1500, 320, 140, 900, 620, 620, 1700, 1700];
const shapes = debrisShapes().map((s, i) => {
  const m = new THREE.InstancedMesh(s.geo, s.mat, CAP[i]); m.instanceMatrix.setUsage(THREE.DynamicDrawUsage); m.castShadow = m.receiveShadow = true; m.frustumCulled = false; m.count = 0; scene.add(m); return { m, free: [], hi: 0, cap: CAP[i] };
});
const dust = new Dust(scene, 240), chips = new Chips(scene, 420), snd = new Sound();
const ex = new Excavator(M); scene.add(ex.root);
const ring = new THREE.Mesh(new THREE.RingGeometry(.72, .8, 40).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: .55, depthTest: false, depthWrite: false, fog: false })); ring.renderOrder = 9; ring.visible = false; scene.add(ring);
const marks = new THREE.InstancedMesh(new THREE.ConeGeometry(.16, .4, 4).rotateX(Math.PI), new THREE.MeshBasicMaterial({ color: 0xffc93c, depthTest: false }), 12); marks.count = 0; marks.frustumCulled = false; marks.renderOrder = 8; scene.add(marks);

// ---------- 瓦礫の中身 ----------
const VOL = r => 4.19 * r * r * r;
function pieces(type) {
  const o = [], con = (r) => { const k = Math.random(); o.push([r > .2 ? (k < .24 ? SHAPES.SLAB : k < .46 ? SHAPES.SPLIT : k < .74 ? SHAPES.BLOCK : SHAPES.CHUNK) : k < .1 && type === CT.WALL ? SHAPES.PLATE : k < .55 ? SHAPES.CHIP : SHAPES.BIT, r, VOL(r) * 2400, 2.2]); };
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
function spawnPiece(shape, r, mass, yen, x, y, z, vx, vy, vz) {
  let s = shape;
  if (!shapes[s].free.length && shapes[s].hi >= shapes[s].cap) { s = shapes.findIndex(q => q.free.length || q.hi < q.cap); if (s < 0) return; }
  const i = D.spawn(s, r, x, y, z, vx, vy, vz, mass, Math.max(10, Math.round(mass * yen / 10) * 10)); if (i < 0) return;
  const q = shapes[s], slot = q.free.length ? q.free.pop() : q.hi++; D.slot[i] = slot; q.m.count = q.hi;
}
const ZERO = new THREE.Matrix4().makeScale(0, 0, 0);
function removePiece(i) { crusher.inside[i] = 0; const q = shapes[D.shape[i]]; q.m.setMatrixAt(D.slot[i], ZERO); q.m.instanceMatrix.needsUpdate = true; q.free.push(D.slot[i]); D.remove(i); }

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
    if (t === CT.WIN) { fx.glass++; for (let k = 0; k < 7; k++) chips.add(x + rand(-.3, .3), y + rand(-.3, .3), z, vx * .5 + rand(-2, 2), vy * .3 + rand(-.5, 2), vz * .5 + rand(-2, 2), .5, .62, .64); }
    const full = D.count > MAXD - 60;
    let list = pieces(t); if (full) list = list.slice(0, 1);
    for (const p of list) spawnPiece(p[0], p[1], p[2], p[3], x + rand(-.16, .16), y + rand(-.14, .14), z + rand(-.16, .16), vx * rand(.25, .65) + rand(-1, 1) * (fell ? .5 : 1), vy * rand(.3, .8) + rand(-.2, fell ? .5 : 1.3), vz * rand(.25, .65) + rand(-1, 1) * (fell ? .5 : 1));
    if (t !== CT.WIN) {
      if (Math.random() < (fell ? .4 : .6)) dust.add(x, y, z, rand(1.3, 2.7), fell ? .42 : .6, rand(1.2, 2.5), vx * .2 + rand(-.6, .6), rand(.2, .9), vz * .2 + rand(-.6, .6), brick ? 1 : 0);
      for (let k = 0; k < (fell ? 1 : 3); k++) { const v = rand(.28, .55); chips.add(x, y, z, vx * .5 + rand(-3, 3), rand(0, 4), vz * .5 + rand(-3, 3), v, brick ? v * .55 : v * .96, brick ? v * .42 : v * .88); }
    }
    if (y < 3) stamp(x, z, 1.9, .07);
    fx.sx += x; fx.sy += y; fx.sz += z; if (fell) fx.drop++; else fx.smash++; if (brick) fx.brick++;
    const d = C.decor.get(i); if (d) { scene.remove(d.o); C.decor.delete(i); for (let k = 0; k < d.n; k++) spawnPiece(k % 3 ? SHAPES.REBAR : SHAPES.BEAM, rand(.13, .18), 40, 45, x + rand(-.4, .4), y + .5, z + rand(-.4, .4), vx * .4, 1, vz * .4); for (let k = 0; k < 4; k++) snd.clank(); }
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
  C.reset(); D.clear(); crusher.queue.length = 0; crusher.inside.fill(0); for (const s of shapes) { s.free.length = 0; s.hi = 0; s.m.count = 0; } detail.n = [0, 0]; detail.free = [[], []];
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
  G.site = site; ex.reset(0, 4.2); Object.assign(crusher, { x: 5.75, z: 4.5, a: Math.PI / 2, side: 1, go: false, eaten: 0, stuck: 0 }); crusher.frame(); build(site); dust.clear();
  if (!keep) { G.yen = 0; G.mass = 0; G.n = 0; }
  Object.assign(G, { siteYen: 0, siteMass: 0, done: false, t: 0, brokeN: 0, trauma: 0, slow: 0, popYen: 0, popT: 0, popN: 0, load: { n: 0, mass: 0, value: 0 }, wave: 0, auto: false });
  view.zoom = 1; view.off = 0; view.yaw = 0; aim = null; $('done').hidden = true; $('menu').hidden = true; if (G.hint > 0) setHint(0);
  for (let i = 0; i < 70; i++) D.step(env); D.updateHeight(); sky.y = -1; sky.step(C, D, true); camF.set(1e9, 0, 0); hud();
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
  cells: C, hopper: crusher, chassis, bucket: ex.pose, bucketPrev: ex.prev,
  hopperDist: (x, z) => crusher.dist(x, z),
  blockChassis(e) {
    e.x = clamp(e.x, -18.4, 18.4); e.z = clamp(e.z, -18.4, 18.4);
    const push = (cx, cz, hx, hz, R) => { const qx = clamp(e.x, cx - hx, cx + hx), qz = clamp(e.z, cz - hz, cz + hz), dx = e.x - qx, dz = e.z - qz, d = Math.hypot(dx, dz); if (d < R && d > 1e-4) { e.x += dx / d * (R - d); e.z += dz / d * (R - d); } };
    tmp.length = 0; C.near(e.x, 1.1, e.z, 2.3, tmp); for (const k of tmp) if (C.gy[k] < 4 && C.type[k] !== CT.WIN) push(C.x[k], C.z[k], C.hx[k], C.hz[k], 2.0);
    const d = Math.hypot(e.x - crusher.x, e.z - crusher.z); if (d < 4.3) { const k = (4.3 - d) / (d || 1); e.x += (e.x - crusher.x) * k; e.z += (e.z - crusher.z) * k; }
  },
  // バケットと腕が建物に当たったら、速さに応じて壊す。戻り値: 壊した数 / 'block' / 'side'
  hitBuilding(e, dt) {
    const P = e.pose, Q = e.prev, B = BUCKET;
    if (P.y < 3.8 && crusher.dist(P.x, P.z) < 5.6) for (const w of [-B.hw, 0, B.hw]) for (const p of B.pts) { const a = p[0] * P.cc + p[1] * P.sc, y = P.y - p[0] * P.sc + p[1] * P.cc; if (y > crusher.R + .1) continue; const l = crusher.local(P.x + a * P.dx + w * P.sx, P.z + a * P.dz + w * P.sz), ax = Math.abs(l[0]); if ((ax < crusher.O + .06 && Math.abs(l[1]) < crusher.O + .06) || (ax < 1.4 && l[1] > 0 && l[1] < 5.3)) return 'side'; }
    if (!C.standing) return 0;
    tmp.length = 0; C.overlapBucket(P, tmp);
    const nb = tmp.length;
    if (P.y > 1.4) for (const p of e.armPoints([])) { const l = C.near(p[0], p[1], p[2], .25, []); for (const k of l) if (!tmp.includes(k)) tmp.push(k); }
    if (!tmp.length) return 0;
    const vx = (P.x - Q.x) / dt, vy = (P.y - Q.y) / dt, vz = (P.z - Q.z) / dt, sp = Math.min(11, Math.hypot(vx, vy, vz) + Math.abs(P.c - Q.c) / dt * .8);
    let n = 0, left = 0, cx = 0, cy = 0, cz = 0;
    tmp.forEach((k, q) => { if (C.damage(k, (sp * sp * .06 + .075) * (q < nb ? 1 : .7), vx, vy, vz, sp)) { n++; cx += C.x[k]; cy += C.y[k]; cz += C.z[k]; } else if (C.state[k] === 1) { left++; if (Math.random() < .12) { const v = rand(.3, .55); chips.add(C.x[k], C.y[k], C.z[k], rand(-1, 1), rand(0, 1), rand(-1, 1), v, v * .97, v * .9); } } });
    if (n) {
      n += C.splash(cx / n, cy / n, cz / n, clamp(.5 + sp * .12, .55, 1.6), .35 + sp * .13, vx, vy, vz, sp);
      G.trauma = Math.min(1, G.trauma + Math.min(.12, n * .006)); buzz(12);
      return left ? 'block' : n;
    }
    return left ? 'block' : 0;
  },
};
let lastBuzz = 0; const buzz = ms => { const t = performance.now(); if (G.shake && navigator.vibrate && t - lastBuzz > 250) { lastBuzz = t; try { navigator.vibrate(ms); } catch (e) { } } };

// ---------- 視点。重機の後ろ上から見て、重機はいつも画面の手前にいる ----------
const view = { yaw: 0, off: 0, zoom: 1, pitch: .76, side: 0 }, camF = new THREE.Vector3(1e9, 0, 0), camV = new THREE.Vector3(); let vw = 1, vh = 1;
function resize() { vw = innerWidth; vh = innerHeight; renderer.setPixelRatio(Math.min(devicePixelRatio || 1, Q.pr)); renderer.setSize(vw, vh, false); camera.aspect = vw / vh; camera.fov = vw < vh ? 46 : 34; camera.updateProjectionMatrix(); }
function placeCamera(dt) {
  const portrait = vw < vh, P = ex.pose, t = Math.tan(camera.fov * Math.PI / 360);
  if (Math.abs(ex.vel) > .4 || Math.abs(ex.turn) > .2) view.off *= Math.exp(-dt * .7);
  view.yaw += wrap(ex.track - Math.PI / 2 + view.off - view.yaw) * (1 - Math.exp(-dt * 2.2));
  const sy = Math.sin(view.yaw), cy = Math.cos(view.yaw), lat = (P.x - ex.x) * cy - (P.z - ex.z) * sy, want = lat * (ex.mode === 'open' ? .16 : .42); view.side += (want - view.side) * (1 - Math.exp(-dt * 3));
  const ahead = (portrait ? 7.4 : 4.6) * Math.sqrt(view.zoom), need = portrait ? 13.6 : 25, dist = need / (2 * t * camera.aspect) * view.zoom;
  camV.set(ex.x - sy * ahead + cy * view.side, .6, ex.z - cy * ahead - sy * view.side); if (camF.x > 1e8) { camF.copy(camV); view.yaw = ex.track - Math.PI / 2; } camF.lerp(camV, 1 - Math.exp(-dt * 9));
  const h = Math.sin(view.pitch) * dist, r = Math.cos(view.pitch) * dist;
  camera.position.set(camF.x + sy * r, camF.y + h, camF.z + cy * r); camera.lookAt(camF);
  if (!calm && G.shake && G.trauma > .05) { const k = G.trauma * G.trauma * .07, q = performance.now() * .001; camera.position.x += Math.sin(q * 27) * k; camera.position.y += Math.sin(q * 33 + 2) * k; }
  scene.fog.near = dist + 10; scene.fog.far = dist + 92; camera.updateMatrixWorld();
  sun.target.position.set(Math.round(ex.x - sy * 5.5), 0, Math.round(ex.z - cy * 5.5)); sun.position.copy(sun.target.position).add(SUN); sun.target.updateMatrixWorld();
}

// ---------- 入力 ----------
const input = { stick: { x: 0, y: 0 }, target: null }, ray = new THREE.Raycaster(), v2 = new THREE.Vector2(), v3 = new THREE.Vector3();
let aim = null; const ptr = new Map(), keys = {};
function pick(px, py) {
  v2.set(px / vw * 2 - 1, 1 - py / vh * 2); ray.setFromCamera(v2, camera); const o = ray.ray.origin, d = ray.ray.direction;
  const tc = C.raycast(o, d, 120), th = (crusher.R - o.y) / d.y, t0 = -o.y / d.y;
  let inH = crusher.dist(o.x + d.x * th, o.z + d.z * th) < crusher.O + .3 ? th : -1;
  if (inH < 0) for (let k = 1; k <= 4; k++) { const t = th + (t0 - th) * k / 5; if (crusher.dist(o.x + d.x * t, o.z + d.z * t) < crusher.O) { inH = t; break; } }
  if (inH > 0 && (tc < 0 || inH < tc)) return { x: o.x + d.x * inH, y: o.y + d.y * inH, z: o.z + d.z * inH, kind: 'hopper' };
  if (tc > 0) return { x: o.x + d.x * tc, y: o.y + d.y * tc, z: o.z + d.z * tc, kind: 'cell' };
  const t = d.y < -.02 ? t0 : 80; return { x: clamp(o.x + d.x * t, -LIMIT, LIMIT), y: 0, z: clamp(o.z + d.z * t, -LIMIT, LIMIT), kind: 'ground' };
}
function trackAim() {   // 押さえている間、同じ視線の先を狙い続ける（壁が抜けたら奥へ進む）
  if (G.auto) { if (ex.mode !== 'closed') G.auto = false; else { input.target = { x: crusher.x, y: crusher.R, z: crusher.z, kind: 'hopper' }; return; } }
  if (!aim) { input.target = null; return; }
  if (aim.raw) { input.target = { ...aim.p }; return; }   // 自動テスト用
  v3.set(aim.p.x, aim.p.y, aim.p.z).project(camera);
  const px = (v3.x + 1) / 2 * vw + aim.dx, py = (1 - v3.y) / 2 * vh + aim.dy, on = px > 4 && px < vw - 4 && py > 4 && py < vh - 4;
  if (on || aim.dx || aim.dy) aim.p = pick(clamp(px, 4, vw - 4), clamp(py, 4, vh - 4));   // 画面の外に出た狙いはそのまま覚えておく
  aim.dx = aim.dy = 0;
  const p = aim.p, t = input.target = { ...p }; if (p.kind === 'hopper' && ex.mode !== 'open') { t.x = crusher.x; t.z = crusher.z; }
}
const LIFT = 26;   // 指に隠れないよう、指の少し上を狙う
canvas.addEventListener('pointerdown', e => {
  e.preventDefault(); snd.start(); begin(); try { canvas.setPointerCapture(e.pointerId); } catch (_) { }
  ptr.set(e.pointerId, { x: e.clientX, y: e.clientY });
  if (ptr.size === 1) { const l = e.pointerType === 'touch' ? LIFT : 0; aim = { id: e.pointerId, p: pick(e.clientX, e.clientY - l), dx: 0, dy: 0 }; ex.planted = false; G.auto = false; }
  else aim = null;
});
canvas.addEventListener('pointermove', e => {
  const p = ptr.get(e.pointerId); if (!p) return; const dx = e.clientX - p.x, dy = e.clientY - p.y;
  if (ptr.size >= 2) {   // 2本指: 視点の回転と拡大
    const o = [...ptr.entries()].find(q => q[0] !== e.pointerId)[1];
    const a0 = Math.atan2(p.y - o.y, p.x - o.x), l0 = Math.hypot(p.x - o.x, p.y - o.y); p.x = e.clientX; p.y = e.clientY;
    const da = wrap(Math.atan2(p.y - o.y, p.x - o.x) - a0); view.off = clamp(view.off + da, -2.6, 2.6); view.yaw += da; view.zoom = clamp(view.zoom * l0 / Math.max(20, Math.hypot(p.x - o.x, p.y - o.y)), .5, 1.7); return;
  }
  p.x = e.clientX; p.y = e.clientY; if (aim && aim.id === e.pointerId) { aim.dx += dx; aim.dy += dy; }
});
const up = e => { ptr.delete(e.pointerId); if (aim && aim.id === e.pointerId) aim = null; };
for (const t of ['pointerup', 'pointercancel', 'lostpointercapture']) canvas.addEventListener(t, up);
canvas.addEventListener('contextmenu', e => e.preventDefault());
canvas.addEventListener('wheel', e => { e.preventDefault(); view.zoom = clamp(view.zoom * (1 + e.deltaY * .001), .5, 1.7); }, { passive: false });
document.addEventListener('touchmove', e => { if (!e.target.closest || !e.target.closest('.panel')) e.preventDefault(); }, { passive: false });
document.addEventListener('gesturestart', e => e.preventDefault()); document.addEventListener('dblclick', e => e.preventDefault());
const stick = $('stick'), knob = $('knob'); let sid = null, st0 = null;
function setStick(e) { const r = stick.getBoundingClientRect(), R = r.width / 2; let x = (e.clientX - r.left - R) / (R * .72), y = (e.clientY - r.top - R) / (R * .72); const l = Math.hypot(x, y); if (l > 1) { x /= l; y /= l; } knob.style.transform = `translate(${x * R * .5}px,${y * R * .5}px)`; st0 = [x, y]; }
stick.addEventListener('pointerdown', e => { e.preventDefault(); snd.start(); begin(); sid = e.pointerId; try { stick.setPointerCapture(sid); } catch (_) { } setStick(e); });
stick.addEventListener('pointermove', e => { if (e.pointerId === sid) setStick(e); });
for (const t of ['pointerup', 'pointercancel', 'lostpointercapture']) stick.addEventListener(t, e => { if (e.pointerId === sid) { sid = null; st0 = null; knob.style.transform = ''; } });
for (const t of ['touchend', 'click']) document.addEventListener(t, () => { if (G.started) snd.start(); }, { passive: true });   // iPhone は指を離した時にしか音を出せない
const act = $('act');
function action() {
  snd.start(); begin();
  if (ex.mode === 'open') { ex.scoop(); snd.clank(); }
  else if (ex.mode === 'closed') { if (crusher.dist(ex.pose.x, ex.pose.z) < 1.5) { ex.dump(); snd.clank(); } else { G.auto = true; aim = null; } }   // 投入: 破砕機の真上まで腕を回して、あける
  hud();
}
act.addEventListener('pointerdown', e => { e.preventDefault(); action(); });
addEventListener('keydown', e => { keys[e.code] = 1; if (e.code === 'Space' && !e.repeat) { e.preventDefault(); action(); } }); addEventListener('keyup', e => { keys[e.code] = 0; });
addEventListener('blur', () => { for (const k in keys) keys[k] = 0; ptr.clear(); aim = null; });
function readStick() { let x = 0, y = 0; if (st0) [x, y] = st0; else { x = (keys.KeyD || keys.ArrowRight ? 1 : 0) - (keys.KeyA || keys.ArrowLeft ? 1 : 0); y = (keys.KeyS || keys.ArrowDown ? 1 : 0) - (keys.KeyW || keys.ArrowUp ? 1 : 0); } input.stick.x = x; input.stick.y = y; }

// ---------- 画面の表示 ----------
const yen = n => '¥' + Math.round(n).toLocaleString('ja-JP'); let shownYen = 0;
const HINTS = ['<b>建物を押さえて、なぞる</b>と壊せます', '<b>瓦礫に触れて手前へ引く</b>と掻き集まります', '集まったら<b>すくう</b>', '<b>投入</b>で、横の破砕機へ入れて換金', '<b>左</b>で走行、<b>2本指</b>で視点'];
let hintT = 0; function setHint(i) { G.hint = i; const h = $('hint'); if (i < 0 || i >= HINTS.length) { h.classList.remove('on'); return; } h.innerHTML = HINTS[i]; h.classList.add('on'); hintT = 5; }
function remain() { let m = 0; for (let i = 0; i < D.hi; i++) if (D.alive[i]) m += D.mass[i]; for (let i = 0; i < C.n; i++) if (C.state[i] === 1 || C.state[i] === 2) m += AVG[C.type[i]]; return m; }
function hud() {
  $('ton').textContent = (G.mass / 1000).toFixed(1); $('pcs').textContent = G.n.toLocaleString('ja-JP');
  const R = remain(), p = G.siteMass ? G.siteMass / (G.siteMass + R) : 0; G.prog = p; $('bar').style.width = (p * 100).toFixed(1) + '%'; $('pct').textContent = Math.floor(p * 100) + '%';
  const closed = ex.mode !== 'open', n = G.load.n; act.classList.toggle('full', closed); $('actT').textContent = closed ? '投入' : 'すくう'; $('actN').textContent = n ? n + '個' : '';
  act.style.setProperty('--f', clamp(n / 95, 0, 1)); act.classList.toggle('hot', !closed && n > 32);
}
function begin() { if (G.started) return; G.started = true; setHint(store.get('kaitai.taught2') ? -1 : 0); }
const pop = $('pop');
function finishSite() {
  G.done = true; snd.fanfare(); const s = Math.round(G.t); $('dT').textContent = `${s / 60 | 0}分${String(s % 60).padStart(2, '0')}秒`; $('dP').textContent = Math.floor(G.prog * 100) + '%'; $('dM').textContent = (G.siteMass / 1000).toFixed(1) + ' t'; $('dY').textContent = yen(G.siteYen); G.wave = .01; setHint(-1); setTimeout(() => { if (G.done) $('done').hidden = false; }, 2200);
}
$('gear').onclick = () => { snd.start(); $('menu').hidden = false; }; $('close').onclick = () => { $('menu').hidden = true; };
$('redo').onclick = () => start(G.site); $('again').onclick = () => start(G.site, true); $('next').onclick = () => start((G.site + 1) % SITES.length, true); $('stay').onclick = () => { $('done').hidden = true; };
$('sites').innerHTML = SITES.map((s, i) => `<button data-i="${i}">${s.name}</button>`).join(''); $('sites').onclick = e => { const b = e.target.closest('button'); if (b) start(+b.dataset.i, true); };
const mute = $('mute'); const setMute = m => { snd.mute(m); mute.textContent = m ? '音：オフ' : '音：オン'; store.set('kaitai.mute', m ? '1' : ''); }; mute.onclick = () => { snd.start(); setMute(snd.on); }; setMute(!!store.get('kaitai.mute'));
const shk = $('shake'); const setShake = v => { G.shake = v; shk.textContent = v ? '画面の揺れ：弱' : '画面の揺れ：なし'; store.set('kaitai.shake', v ? '' : '0'); }; shk.onclick = () => setShake(!G.shake); setShake(store.get('kaitai.shake') !== '0');
document.addEventListener('visibilitychange', () => { if (snd.ctx) document.hidden ? snd.ctx.suspend() : snd.ctx.resume(); });

// ---------- 1ステップ ----------
let frame = 0, scrapeA = 0, armA = 0, impA = 0;
function step() {
  const dt = 1 / 60; frame++; G.t += G.done ? 0 : dt; readStick();
  ex.drag = clamp(D.stat.bucketTouch / 170, 0, 1) * (ex.mode === 'open' ? .8 : .5) + clamp(G.load.mass / 9000, 0, .5); ex.loadN = G.load.n;
  ex.update(dt, input, env); crusher.follow(dt, ex);
  if (G.auto && ex.mode === 'closed' && ex.stage === 1 && ex.c > 1.2 && crusher.dist(ex.pose.x, ex.pose.z) < .8 && Math.abs(ex.vyaw) < .5) { ex.dump(); G.auto = false; snd.clank(); }
  chassis.x = ex.x; chassis.z = ex.z; chassis.c = Math.cos(ex.track); chassis.s = Math.sin(ex.track); chassis.moving = ex.moving;
  if (frame % 5 === 0) D.updateHeight();
  C.update(dt, D, chassis);
  crusher.queue.length = 0; D.step(env);
  // 破砕して換金
  if (crusher.queue.length) {
    const seen = new Set(); let q = 0;
    for (const i of crusher.queue) {
      if (seen.has(i) || !D.alive[i] || D.y[i] > 1.02) continue; seen.add(i); if (++q > 4) break;
      G.yen += D.value[i]; G.siteYen += D.value[i]; G.mass += D.mass[i]; G.siteMass += D.mass[i]; G.n++; G.popYen += D.value[i]; G.popN++; G.popT = 1.1; crusher.active = 1; crusher.eaten += D.mass[i];
      if (G.popN % 3 === 1) snd.coin(G.popN / 3 | 0); if (Math.random() < .4) dust.add(D.x[i], 1.3, D.z[i], rand(.9, 1.7), .34, rand(.8, 1.6), rand(-.4, .4), rand(.7, 1.6), rand(-.4, .4)); const v = rand(.35, .55); chips.add(D.x[i], 1.2, D.z[i], rand(-1.4, 1.4), rand(1.5, 3.6), rand(-1.4, 1.4), v, v * .94, v * .86);
      removePiece(i);
    }
  }
  crusher.active = Math.max(0, crusher.active - dt * .8);
  // 地面をならす
  const P = ex.pose;
  if (ex.y < 2.2) {
    let lo = 1e9, u = 0; for (const p of BUCKET.pts) { const y = P.y - p[0] * P.sc + p[1] * P.cc; if (y < lo) { lo = y; u = p[0] * P.cc + p[1] * P.sc; } }
    if (lo < .16 && ex.speed > .15) { for (let k = -4; k <= 4; k++) { const w = k / 4 * BUCKET.hw; stamp(P.x + u * P.dx + w * P.sx, P.z + u * P.dz + w * P.sz, .36, -.5); stamp(P.x + u * P.dx + w * P.sx, P.z + u * P.dz + w * P.sz, .3, -.3, 1); } if (Math.random() < Math.min(.35, ex.speed * .06)) dust.add(P.x + rand(-.9, .9), .25, P.z + rand(-.9, .9), rand(.9, 1.7), .2, rand(.8, 1.6), 0, .25, 0); }
  }
  if (Math.abs(ex.vel) > .3 && frame % 3 === 0) for (const s of [-1.14, 1.14]) for (const q of [-1.2, 0, 1.2]) stamp(ex.x + chassis.s * s + chassis.c * q, ex.z + chassis.c * s - chassis.s * q, .32, .05, 1);
  if (crusher.moving && frame % 3 === 0) for (const s of [-1.35, 1.35]) stamp(crusher.x + crusher.sx * s - crusher.fx * 1, crusher.z + crusher.sz * s - crusher.fz * 1, .34, .05, 1);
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
  if (Math.abs(ex.vel) > .8 && Math.random() < .16) dust.add(ex.x - chassis.c * 1.8 * Math.sign(ex.vel), .2, ex.z + chassis.s * 1.8 * Math.sign(ex.vel), rand(.9, 1.7), .18, 1.4, 0, .3, 0);
  if (Math.random() < .05 + ex.drag * .2) { const c = Math.cos(ex.yaw), z = Math.sin(ex.yaw); dust.add(ex.x - .42 * c + .95 * z, 2.95, ex.z + .42 * z + .95 * c, .35, .12, .8, 0, 1.2, 0); }
  if (G.popT > 0) { G.popT -= dt; if (G.popT <= 0) { if (G.popN > 20) snd.register(); G.popYen = 0; G.popN = 0; } }
  if (G.wave) { G.wave += dt * 13; for (let a = 0; a < 60; a++) { const t = a / 60 * 6.283; stamp(Math.cos(t) * G.wave, Math.sin(t) * G.wave, 1.4, -.35); } if (G.wave > 34) G.wave = 0; }
  if (hintT > 0 && (hintT -= dt) <= 0) $('hint').classList.remove('on');
  if (frame % 6 === 0) {
    G.load = D.load(P);
    if (G.started && !store.get('kaitai.taught2')) {
      if (G.hint === 0 && G.brokeN > 60) setHint(1); else if (G.hint === 1 && ex.mode === 'open' && G.load.n > 26) setHint(2); else if ((G.hint === 1 || G.hint === 2) && ex.mode === 'closed' && G.load.n > 8) setHint(3);
      else if (G.hint === 3 && ex.mode === 'dump' && G.popN > 4) { setHint(4); G.hintT = G.t; } else if (G.hint === 4 && G.t - G.hintT > 6) { store.set('kaitai.taught2', '1'); setHint(-1); }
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
  sky.step(C, D); machineShadow(ex.x, ex.z, Math.cos(ex.track), Math.sin(ex.track));
  ex.updateModel(time);
  HM.g.position.set(crusher.x, crusher.moving ? Math.sin(time * 40) * .004 : 0, crusher.z); HM.g.rotation.y = crusher.a - Math.PI / 2;
  for (let k = 0; k < 2; k++) HM.rolls[k].rotation.x += (k ? -1 : 1) * dt * (1.2 + crusher.active * 7);
  HM.light.visible = crusher.active > .05 || crusher.moving ? time * 5 % 1 < .55 : true;
  { const f = (crusher.eaten / 30000) % 1, y = .95 + f * .75; HM.fill.position.y += (y - HM.fill.position.y) * Math.min(1, dt * 3); }
  // 狙いの印
  const t = input.target; ring.visible = !!t && !G.auto; if (t) { ring.position.set(t.x, t.kind === 'hopper' ? crusher.R + .2 : t.y + .06, t.z); }
  if (!C.standing && G.prog > .6 && !G.done) { let n = 0; for (let i = 0; i < D.hi && n < 12; i++) if (D.alive[i] && !D.awake[i] && (i * 7 + (time / 3 | 0)) % 3 === 0) { obj.position.set(D.x[i], D.y[i] + .9 + Math.sin(time * 4 + i) * .1, D.z[i]); obj.rotation.set(0, time * 2, 0); obj.scale.setScalar(1); obj.updateMatrix(); marks.setMatrixAt(n++, obj.matrix); } marks.count = n; marks.instanceMatrix.needsUpdate = true; } else marks.count = 0;
  dust.update(dt); chips.update(dt);
  shownYen += (G.yen - shownYen) * Math.min(1, dt * 9); if (Math.abs(G.yen - shownYen) < 5) shownYen = G.yen; $('yen').textContent = yen(shownYen);
  if (G.popT > 0) { pop.innerHTML = `+${yen(G.popYen)}<i>${G.popN}個</i>`; pop.style.opacity = Math.min(1, G.popT * 3); } else pop.style.opacity = 0;
  snd.frame({ scrape: scrapeA, rumble: impA, crush: crusher.active, track: clamp(Math.abs(ex.vel) / 3 + Math.abs(ex.turn) / 3, 0, 1), load: clamp(armA * .6 + ex.drag * .5 + ex.blocked * .4 + Math.abs(ex.vel) / 8, 0, 1), arm: armA });
}

// ---------- 画質の自動調整とループ ----------
const Q = { pr: Math.min(2, devicePixelRatio || 1), sh: 2, acc: 0, n: 0 };
function quality(ms) {
  if (ms > 120) return; Q.acc += ms; if (++Q.n < 45) return; const a = Q.acc / Q.n; Q.acc = Q.n = 0;
  if (a > 20.5) { if (Q.pr > 1.45) { Q.pr = Math.max(1.4, Q.pr - .3); resize(); } else if (Q.sh < 3) Q.sh = 3; else if (sun.shadow.mapSize.x > 1024) { sun.shadow.mapSize.set(1024, 1024); sun.shadow.map?.dispose(); sun.shadow.map = null; } else if (Q.pr > .85) { Q.pr -= .15; resize(); } }
}
let last = 0, acc = 0, rf = 0, manual = false; const perf = { phys: 0, sync: 0, draw: 0 };
function loop(now) { requestAnimationFrame(loop); const ms = Math.min(100, now - last || 16); last = now; tick(ms); if (!manual) quality(ms); }
function tick(ms) {
  let dt = ms / 1000; const paused = !$('menu').hidden;
  if (!paused) { let k = 1; if (G.slow > 0) { G.slow -= dt; k = .5; } acc += dt * k; }
  placeCamera(dt); trackAim();
  const t0 = performance.now(); let n = 0; while (acc >= 1 / 60 - .0008 && n < 3) { step(); acc -= 1 / 60; n++; } if (n === 3) acc = 0;
  const t1 = performance.now(); sync(dt, performance.now() / 1000); const t2 = performance.now();
  if (rf++ % Q.sh === 0 && (rf < 9 || D.na > 0 || ex.speed > .02 || ex.moving || crusher.moving || C.islands.length || input.target)) renderer.shadowMap.needsUpdate = true; if (!manual) renderer.render(scene, camera); const t3 = performance.now();
  perf.phys = t1 - t0; perf.sync = t2 - t1; perf.draw = t3 - t2;
}
addEventListener('resize', resize); resize();
setInterval(() => { if (innerWidth !== vw || innerHeight !== vh) resize(); }, 500);   // iPhoneは復帰直後に古い画面の大きさを返すことがある
start(0); placeCamera(1); sync(1 / 60, 0); renderer.shadowMap.needsUpdate = true; renderer.render(scene, camera); $('load').classList.add('off');
// 動作確認用（自動テストから操作する）
window.__g = { G, C, D, ex, hopper: crusher, view, perf, Q, renderer, scene, camera, sky, start, action, input, setAim: p => { aim = p; }, project: (x, y, z) => { v3.set(x, y, z).project(camera); return [(v3.x + 1) / 2 * vw, (1 - v3.y) / 2 * vh]; }, manual(v) { manual = v; }, draw() { sync(1 / 60, G.t); renderer.shadowMap.needsUpdate = true; renderer.render(scene, camera); }, run(n, draw) { const t = performance.now(); let mx = 0; for (let i = 0; i < n; i++) { const a = performance.now(); placeCamera(1 / 60); trackAim(); step(); if (i % 3 === 0) sky.step(C, D); mx = Math.max(mx, performance.now() - a); } if (draw) this.draw(); return [(performance.now() - t) / n, mx]; } };
requestAnimationFrame(loop);
