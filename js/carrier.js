// 積んで運ぶ機械: リヤカー・クローラー運搬車・吸引車。瓦礫に近づくと荷台へ自動で積み、「投入」で前へあける
import * as THREE from 'three';
import { mergeStatic } from './looks.js';
import { kit, chamfer } from './kit.js';
import { CART, makePose, finishPose, copyPose } from './physics.js';
import { Worker } from './worker.js';
const clamp = (v, a, b) => v < a ? a : v > b ? b : v, wrap = a => { while (a > Math.PI) a -= 2 * Math.PI; while (a < -Math.PI) a += 2 * Math.PI; return a; };
// 荷台: x=前の縁(ちょうつがい), y=底の高さ, L=奥行き, W=幅, H=あおり。R=拾う範囲, rate=1秒に積む個数
export const BEDS = {
  rear: { x: 1.75, y: .62, L: 1.6, W: 1.0, H: .34, cap: 20, R: 1.7, rate: 26, hx: 1.0, hz: .6, body: [[1.05, .62], [.2, .4]] },
  crawl: { x: 1.6, y: .82, L: 2.3, W: 1.45, H: .5, cap: 60, R: 2.2, rate: 60, hx: 1.6, hz: .85, body: [[.8, .92], [-.8, .92]] },
  vac: { x: 2.6, y: 1.0, L: 2.4, W: 1.3, H: 1, cap: 110, R: 4.6, rate: 110, hx: 2.1, hz: 1.0, body: [[1.0, 1.1], [-1.0, 1.1]], tank: true },
};
export class Carrier {
  constructor(M, o) {
    this.kind = 'car'; this.id = 1; this.o = o; this.bed = BEDS[o.bed]; this.root = new THREE.Group(); this.buildModel(o.paint ? { ...M, paint: o.paint } : M);
    if (o.bed === 'rear') { const W = this.man = new Worker(M, true); W.setPush(true); this.extra = [W.root]; }
    this.pose = makePose(); this.prev = makePose(); this.fly = []; this.setScale(1); this.reset(0, 0);
  }
  setScale(K) { const b = this.bed; this.K = K; this.cap = Math.max(this.o.lift || 12, Math.round(b.cap * Math.pow(K, 1.3) * (this.o.big || 1) * (this.bonus || 1))); this.B = { ...CART, pts: CART.pts, hw: 0, rad: 0, reach2: -9, cap: this.cap }; this.hx = b.hx * K; this.hz = b.hz * K; this.body = b.body.map(q => [q[0] * K, q[1] * K]); this.top = this.o.speed * Math.pow(K, .5); this.root.scale.setScalar(K); this.view = this.man ? Math.max(8.5, 9.6 * K) : 10 + 14 * K; if (this.man) this.man.setScale(K), this.man.setPush(true); }
  reset(x, z) { this.x = x; this.z = z; this.yaw = this.track = Math.PI / 2; this.vel = this.vx = this.vz = this.turn = 0; this.c = 0; this.mode = 'open'; this.modeT = 0; this.held = false; this.settle = 0; this.drag = 0; this.loadN = 0; this.blocked = 0; this.speed = 0; this.moving = false; this.bob = 0; this.tilt = [0, 0]; this.trackPos = 0; this.rev = false; this.revT = 0; this.on = true; this.wait = null; this.fly.length = 0; this.syncPose(); copyPose(this.prev, this.pose); this.updateModel(0); }
  syncPose() { const P = this.pose, r = this.bed.x * this.K; P.yaw = this.yaw; P.c = this.c; P.x = this.x + Math.cos(this.yaw) * r; P.z = this.z - Math.sin(this.yaw) * r; P.y = this.bed.y * this.K + (this.gy || 0); finishPose(P); }
  scoop() { } dump() { if (this.mode === 'open') { this.mode = 'tip'; this.modeT = 0; } }
  // 荷台の中の k 番目の置き場所（ちょうつがいから見た位置）
  slot(k) { const g = this.f || 1, b = this.bed, K = this.K, s = .44 * g, a = Math.max(1, Math.floor((b.L * K - .1 * g) / s)), w = Math.max(1, Math.floor((b.W * K - .06 * g) / s)), n = a * w, j = Math.min(9, k / n | 0), q = k % n, f = Math.max(.35, 1 - j * .13), r = i => (Math.sin(k * 12.9 + i * 78.2) * 43758.5 % 1) * .12 * g; return [-b.L * K / 2 + ((q % a + .5) / a - .5) * b.L * K * f * .94 + r(1), .2 * g + j * .3 * g + r(2) * .5, ((((q / a) | 0) + .5) / w - .5) * b.W * K * f * .94 + r(3)]; }
  // 見た目の山はここまで。それより多く積んだ分は荷の中に隠す（塔のように積み上げない）
  get heapN() { const g = this.f || 1, b = this.bed, K = this.K, s = .44 * g; return Math.max(6, Math.max(1, Math.floor((b.L * K - .1 * g) / s)) * Math.max(1, Math.floor((b.W * K - .06 * g) / s)) * Math.ceil(1.2 + K / g * 2)); }
  update(dt, input, env) {
    copyPose(this.prev, this.pose); const K = this.K, m = Math.hypot(input.move.x, input.move.z); let w = 0, f = 1; this.modeT += dt; if (m < .12) this.revT = 0;
    if (m > .12) { const a = Math.atan2(-input.move.z, input.move.x); let da = wrap(a - this.yaw); this.rev = Math.abs(da) > (this.rev ? 1.75 : 2.3) && this.revT < .9; if (this.rev) { da = wrap(da + Math.PI); this.revT += dt; } else if (Math.abs(da) < 1.4) this.revT = 0; { const mx = (this.man ? 4.6 : 3.2) * Math.min(1, .35 + m), d = Math.abs(da) < .05 ? 0 : da - Math.sign(da) * .05; w = clamp(d * 6.5, -mx, mx); } f = .4 + .6 * Math.max(0, Math.cos(da)) ** 2; }
    this.turn += clamp(w - this.turn, -48 * dt, 48 * dt); this.yaw = wrap(this.yaw + this.turn * dt); this.track = this.yaw;
    const top = this.mode === 'open' ? this.top * f * (1 - .18 * Math.min(1, this.loadN / this.cap)) : 0, k = 24 * dt; this.vx += clamp(input.move.x * top - this.vx, -k, k); this.vz += clamp(input.move.z * top - this.vz, -k, k);
    const px = this.x, pz = this.z; this.x += this.vx * dt; this.z += this.vz * dt; this.syncPose(); env.blockChassis(this); this.blocked *= .85;
    const gx = (this.x - px) / dt, gz = (this.z - pz) / dt; this.vel = Math.hypot(gx, gz); if (this.vel < Math.hypot(this.vx, this.vz) * .5) { this.vx = gx; this.vz = gz; } this.moving = this.vel > .05 || Math.abs(this.turn) > .02; this.trackPos += (gx * Math.cos(this.yaw) - gz * Math.sin(this.yaw)) / K * dt;
    const tip = !this.bed.tank && this.mode !== 'open' && this.modeT < .9 ? .95 : 0; this.c += clamp(tip - this.c, -2.6 * dt, 3.6 * dt);
    if (this.mode === 'tip' && this.modeT > (this.bed.tank ? .05 : .3)) { this.mode = 'dump'; this.modeT = this.bed.tank ? 0 : .3; } if (this.mode === 'dump' && this.modeT > 1.3) { this.mode = 'open'; this.modeT = 0; this.wait = [this.x, this.z]; }
    if (this.wait && Math.hypot(this.x - this.wait[0], this.z - this.wait[1]) > 3.4 * K) this.wait = null;   // あけた物をすぐ拾い直さない
    this.syncPose(); this.speed = this.vel / Math.sqrt(K);
    if (this.man) { const W = this.man, c = Math.cos(this.yaw), s = Math.sin(this.yaw); W.x = this.x - c * .62 * K; W.z = this.z + s * .62 * K; W.yaw = W.track = this.yaw; W.vel = this.vel; W.ph += (gx * c - gz * s) / K * dt * 3.6; W.gy = this.gy; W.lean += (.22 + this.c * .15 - W.lean) * .1; }
  }
  buildModel(M) {
    const { add, V, CY, EX, tube } = kit(M, this.root), { paint, dark, steel, rubber, lamp, red, hazard, worn, tire, green, seat, vest, helm, track, glass } = M, R = this.root, b = this.bed, F = new THREE.Group(); R.add(F); this.wheels = [];
    const T = this.tray = new THREE.Group(); R.add(T); T.position.set(b.x, b.y, 0);
    const box = (m, h = b.H, t = .045) => { V(b.L, .05, b.W, worn, -b.L / 2, 0, 0, T, .01); for (const s of [-1, 1]) { V(b.L, h, t, m, -b.L / 2, h / 2, s * b.W / 2, T, .01); V(b.L + .04, .05, t + .05, steel, -b.L / 2, h, s * b.W / 2, T, .01); for (let i = 0; i < 4; i++) V(.05, h, t + .05, m, -b.L * (.1 + i * .27), h / 2, s * (b.W / 2 + .01), T, .008); } V(t, h * 1.25, b.W, m, -b.L, h * .62, 0, T, .01); };
    const wheel = (x, y, z, r, w) => { const g = new THREE.Group(); g.position.set(x, y, z); R.add(g); CY(r, r, w, tire, 0, 0, 0, g, 'z', 22); CY(r * .62, r * .62, w * 1.04, steel, 0, 0, 0, g, 'z', 18); CY(r * .2, r * .2, w * 1.5, dark, 0, 0, 0, g, 'z', 10); for (let i = 0; i < 6; i++) V(r * 1.1, .03, w * .5, dark, 0, 0, 0, g, .005).rotation.z = i * .5236; for (let i = 0; i < 16; i++) { const a = i * .3927; V(.03, .03, w, tire, Math.cos(a) * r, Math.sin(a) * r, 0, g, .006).rotation.z = a; } mergeStatic(g); g.r = r; this.wheels.push(g); };
    if (this.o.bed === 'rear') {
      box(green); for (const s of [-1, 1]) { V(1.7, .05, .05, dark, .95, .55, s * .42, F, .01); tube([[.2, .56, s * .42], [-.25, .72, s * .4], [-.5, 1.0, s * .34], [-.6, 1.03, s * .2]], .02, dark, F, 14, .3); V(.05, .3, .05, dark, .95, .42, s * .5, F, .01); V(.5, .025, .16, steel, .95, .68, s * .64, F, .01); } CY(.02, .02, .46, dark, -.6, 1.03, 0, F, 'z', 10); CY(.02, .02, 1.3, steel, .95, .33, 0, F, 'z', 10); V(.03, .06, .9, hazard, b.x + .02, .55, 0, F, .006); for (const s of [-1, 1]) wheel(.95, .33, s * .63, .33, .09);
    } else {
      const lg = this.o.bed === 'vac', L = lg ? 1.75 : 1.3; this.shoes = new THREE.InstancedMesh(chamfer(.16, .05, .42, .008), track, 80); this.shoes.castShadow = this.shoes.receiveShadow = true; this.shoes.frustumCulled = false; R.add(this.shoes); this.tl = L;
      for (const s of [-1, 1]) { const z = s * (lg ? .82 : .68); EX([[-L, .2], [L, .2], [L + .12, .38], [L - .3, .56], [-L + .3, .56], [-L - .12, .38]], .24, dark, F, .02, z); for (let i = 0; i < 6; i++) CY(.11, .11, .32, steel, -L * .8 + i * L * .32, .17, z, F, 'z', 14); for (const e of [-1, 1]) CY(.24, .24, .26, steel, e * L, .34, z, F, 'z', 20); }
      V(L * 2 + .3, .16, 1.2, dark, 0, .64, 0, F, .03);
      if (!lg) {   // 荷台は前、操縦席は後ろ
        box(paint); V(.95, .62, 1.3, paint, -1.35, 1.0, 0, F, .06); for (let i = 0; i < 6; i++) V(.5, .025, .02, dark, -1.35, .86 + i * .05, .66, F, .004); V(.4, .1, .46, seat, -1.3, 1.38, 0, F, .04); V(.1, .46, .44, seat, -1.52, 1.6, 0, F, .04); V(.24, .44, .36, vest, -1.36, 1.68, 0, F, .08); CY(.085, .09, .16, M.skin, -1.34, 1.98, 0, F, 'y', 12); add(new THREE.SphereGeometry(.13, 18, 10, 0, 6.3, 0, 1.7), helm, -1.34, 2.03, 0, F); for (const s of [-1, 1]) { V(.42, .1, .1, dark, -1.1, 1.42, s * .12, F, .03); V(.36, .08, .08, vest, -1.14, 1.74, s * .2, F, .03); CY(.018, .018, .4, dark, -.92, 1.52, s * .16, F, 'y', 8); for (const x of [-1.7, -.95]) CY(.03, .03, 1.5, dark, x, 1.95, s * .58, F, 'y', 8); V(.03, .1, .14, lamp, -.84, 1.24, s * .5, F, .01); } V(1.0, .06, 1.36, paint, -1.32, 2.72, 0, F, .02); CY(.04, .04, .5, dark, -1.7, 1.5, -.5, F, 'y', 10); V(.04, .1, 1.2, hazard, -1.84, .85, 0, F, .006);
        V(.5, .05, b.W + .1, steel, b.x + .28, .16, 0, F, .01).rotation.z = -.2; for (const s of [-1, 1]) V(.6, .1, .06, dark, b.x + .1, .4, s * .5, F, .01).rotation.z = -.7;   // 前のすくい板
      } else {   // 吸引車: 大きなタンクと、前へ伸びる太い管
        const tk = new THREE.LatheGeometry([[0, -1.55], [.45, -1.5], [.74, -1.3], [.8, -1.1], [.8, 1.1], [.74, 1.3], [.45, 1.5], [0, 1.55]].map(p => new THREE.Vector2(...p)), 28); tk.rotateZ(Math.PI / 2); add(tk, paint, -.55, 1.55, 0, F); for (const x of [-1.6, -1.0, -.1, .5]) { const g = new THREE.TorusGeometry(.81, .03, 6, 28); g.rotateY(Math.PI / 2); add(g, steel, x, 1.55, 0, F); } V(2.6, .2, .9, dark, -.5, .82, 0, F, .03); V(1.8, .05, .3, hazard, -.55, 2.37, 0, F, .01); for (const s of [-1, 1]) tube([[-1.6, 2.35, s * .3], [-1.6, 2.75, s * .3], [.5, 2.75, s * .3], [.5, 2.35, s * .3]], .02, hazard, F, 14, .1);
        V(.75, 1.0, 1.1, paint, 1.45, 1.25, 0, F, .06); V(.6, .55, .96, glass, 1.5, 1.95, 0, F, .03).castShadow = false; V(.85, .08, 1.16, paint, 1.45, 2.28, 0, F, .03); for (const s of [-1, 1]) V(.05, .14, .2, lamp, 1.84, 1.05, s * .4, F, .01); V(.7, .6, .5, dark, -2.1, 1.0, 0, F, .05); CY(.05, .05, .8, dark, -2.2, 1.7, .3, F, 'y', 10);
        tube([[.6, 2.2, 0], [1.2, 2.75, 0], [2.2, 2.5, 0], [2.75, 1.5, 0], [2.85, .85, 0]], .19, rubber, F, 30); for (let i = 0; i < 5; i++) { const g = new THREE.TorusGeometry(.2, .022, 6, 18); g.rotateX(Math.PI / 2); add(g, dark, 2.85 + (i > 2 ? 0 : -.0), .9 + i * .12, 0, F); } CY(.24, .42, .4, steel, 2.88, .52, 0, F, 'y', 20); add(new THREE.SphereGeometry(.09, 10, 8), red, 1.45, 2.4, 0, F);
      }
    }
    mergeStatic(F); mergeStatic(T);
  }
  updateModel(time) {
    const sl = this.sl || [0, 0]; this.root.position.set(this.x, this.bob + (this.gy || 0), this.z); this.root.rotation.set(0, this.yaw, 0); if (sl[0] || sl[1]) { const c = Math.cos(this.yaw), s = Math.sin(this.yaw); this.root.rotation.set(sl[0] * c - sl[1] * s, this.yaw, sl[1] * c + sl[0] * s, 'YXZ'); }
    this.tray.rotation.z = -this.c; for (const w of this.wheels) w.rotation.z = -this.trackPos / w.r;
    if (this.shoes) { const o = this._o || (this._o = new THREE.Object3D()), L = this.tl, r = .29, P = 4 * L + 6.283 * r, n = 40, z0 = this.o.bed === 'vac' ? .82 : .68; for (let i = 0; i < 80; i++) { let d = (((i % n) / n * P + this.trackPos) % P + P) % P, x, y, a; if (d < 2 * L) { x = L - d; y = .04; a = 0; } else if ((d -= 2 * L) < 3.1416 * r) { a = d / r; x = -L - Math.sin(a) * r; y = .04 + r - Math.cos(a) * r; } else if ((d -= 3.1416 * r) < 2 * L) { x = -L + d; y = .04 + 2 * r; a = 0; } else { a = (d - 2 * L) / r; x = L + Math.sin(a) * r; y = .04 + r + Math.cos(a) * r; } o.position.set(x, y, (i < n ? -1 : 1) * z0); o.rotation.set(0, 0, -a); o.updateMatrix(); this.shoes.setMatrixAt(i, o.matrix); } this.shoes.instanceMatrix.needsUpdate = true; }
    if (this.man) this.man.updateModel(time);
  }
}
