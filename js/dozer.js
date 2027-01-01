// ブルドーザー。すくわず、押すだけ。大きな押し板で瓦礫の山ごと回収口へ流し込む。
import * as THREE from 'three';
import { mergeStatic } from './looks.js';
import { kit, setCyl, chamfer } from './kit.js';
import { BLADE, scaleBucket, makePose, finishPose, copyPose } from './physics.js';
const clamp = (v, a, b) => v < a ? a : v > b ? b : v, wrap = a => { while (a > Math.PI) a -= 2 * Math.PI; while (a < -Math.PI) a += 2 * Math.PI; return a; };
const FRONT = 2.35;   // 押し板の位置（車体の中心から）

export class Dozer {
  constructor(mats, o = {}) { this.kind = 'doz'; this.id = 1; this.o = { speed: 5.4, ...o }; this.root = new THREE.Group(); this.buildModel(o.paint ? { ...mats, paint: o.paint } : mats); this.pose = makePose(); this.prev = makePose(); this.setScale(1); this.reset(0, 0); }
  setScale(K) { this.K = K; this.B = scaleBucket(BLADE, K); this.hx = 2.1 * K; this.hz = 1.5 * K; this.body = [[.5 * K, 1.5 * K], [-.9 * K, 1.5 * K]]; this.top = this.o.speed * Math.pow(K, .5); this.root.scale.setScalar(K); this.view = 16 + 18 * K; }
  reset(x, z) { this.x = x; this.z = z; this.yaw = this.track = Math.PI / 2; this.vel = this.vx = this.vz = this.turn = 0; this.y = .5; this.vy = 0; this.c = 0; this.mode = 'open'; this.modeT = 0; this.rev = false; this.revT = 0; this.held = false; this.settle = 0; this.drag = 0; this.loadN = 0; this.blocked = 0; this.speed = 0; this.moving = false; this.bob = 0; this.tilt = [0, 0]; this.trackPos = [0, 0]; this.on = true; this.syncPose(); copyPose(this.prev, this.pose); this.updateModel(0); }
  syncPose() { const P = this.pose, r = FRONT * this.K; P.yaw = this.yaw; P.c = 0; P.x = this.x + Math.cos(this.yaw) * r; P.z = this.z - Math.sin(this.yaw) * r; P.y = this.y * this.K; finishPose(P); }
  scoop() { } dump() { }
  update(dt, input, env) {
    copyPose(this.prev, this.pose); const K = this.K, m = Math.hypot(input.move.x, input.move.z); let w = 0, f = 1; if (m < .12) this.revT = 0;
    if (m > .12) { const a = Math.atan2(-input.move.z, input.move.x); let da = wrap(a - this.yaw); this.rev = Math.abs(da) > (this.rev ? 1.75 : 2.3) && this.revT < 1.6; if (this.rev) { da = wrap(da + Math.PI); this.revT += dt; } else if (Math.abs(da) < 1.4) this.revT = 0; w = clamp(da * 9, -1, 1) * 2.6 * Math.min(1, .35 + m); f = .35 + .65 * Math.max(0, Math.cos(da)) ** 2; }
    this.turn += clamp(w - this.turn, -22 * dt, 22 * dt); this.yaw = wrap(this.yaw + this.turn * dt); this.track = this.yaw;
    const top = this.top * f / (1 + this.drag * .3), k = 22 * dt; this.vx += clamp(input.move.x * top - this.vx, -k, k); this.vz += clamp(input.move.z * top - this.vz, -k, k);
    const px = this.x, pz = this.z; this.x += this.vx * dt; this.z += this.vz * dt; this.syncPose(); const hit = env.blockChassis(this); if (hit > .012 && this.vel > 1.5 * K) this.blocked = 1; else this.blocked *= .85;
    const gx = (this.x - px) / dt, gz = (this.z - pz) / dt; this.vel = Math.hypot(gx, gz); if (this.vel < Math.hypot(this.vx, this.vz) * .5) { this.vx = gx; this.vz = gz; } this.moving = this.vel > .05 || Math.abs(this.turn) > .02;
    const go = gx * Math.cos(this.yaw) - gz * Math.sin(this.yaw); this.trackPos[0] += (go / K - this.turn * 1.15) * dt; this.trackPos[1] += (go / K + this.turn * 1.15) * dt;
    const ty = this.rev && this.loadN < 4 ? .55 : .02;   // 瓦礫を抱えている時は板を下げたまま下がる（塀ぎわの瓦礫を引き出せる）
    this.vy += clamp(clamp((ty - this.y) * 9, -2.6, 2.2) - this.vy, -20 * dt, 20 * dt); this.y += this.vy * dt; if (this.y < .02) { this.y = .02; this.vy = 0; }
    this.syncPose(); this.speed = Math.hypot(this.pose.x - this.prev.x, this.pose.z - this.prev.z) / dt / Math.sqrt(K);
  }
  buildModel(M) {
    const { add, V, CY, EX, tube, bolt, tag, cyl } = kit(M, this.root), { paint, dark, steel, glass, rubber, lamp, red, decal2, hazard, worn, track, seat, vest, helm } = M, G = this.g = new THREE.Group(); this.root.add(G);
    // 足回り: 前後に低く長い履帯、転輪、起動輪
    this.shoes = new THREE.InstancedMesh(chamfer(.2, .05, .56, .008), track, 96); this.shoes.castShadow = this.shoes.receiveShadow = true; this.shoes.frustumCulled = false; G.add(this.shoes);
    for (const s of [-1, 1]) { const z = s * 1.12; EX([[-1.5, .28], [1.5, .28], [1.72, .5], [1.2, .78], [-1.2, .82], [-1.7, .5]], .34, dark, G, .03, z); V(2.2, .16, .42, paint, 0, .72, z, G); const sp = CY(.4, .4, .3, steel, -1.55, .58, z, G, 'z', 24); for (let i = 0; i < 12; i++) { const a = i / 12 * 6.283, o = V(.13, .1, .12, steel, Math.cos(a) * .43, Math.sin(a) * .43, 0, sp, .02); o.rotation.z = a; } CY(.34, .34, .24, steel, 1.55, .47, z, G, 'z', 24); for (let i = 0; i < 7; i++) CY(.13, .13, .4, steel, -1.1 + i * .37, .22, z, G, 'z', 14); }
    // 車体と機関部
    V(3.1, .55, 1.3, dark, -.05, .85, 0, G, .06); EX([[.05, 1.0], [1.95, 1.0], [1.98, 1.86], [1.8, 1.98], [.05, 2.12]], 1.16, paint, G, .06);
    for (const s of [-1, 1]) { for (let k = 0; k < 2; k++) { const x = .55 + k * .82; V(.72, .7, .03, paint, x, 1.5, s * .59, G, .012); V(.48, .36, .02, dark, x, 1.56, s * .61, G, .004); for (let i = 0; i < 7; i++) { const o = V(.46, .024, .03, dark, x, 1.42 + i * .045, s * .62, G, .004); o.rotation.x = s * .5; } } EX([[-1.75, 1.05], [.2, 1.05], [.2, 1.3], [-.2, 1.42], [-1.6, 1.46], [-1.8, 1.32]], .6, paint, G, .04, s * 1.0); tube([[-.2, 1.42, s * 1.24], [-.2, 2.0, s * 1.24], [-1.4, 2.0, s * 1.24], [-1.4, 1.44, s * 1.24]], .022, dark, G, 20, .1); }
    V(.05, .74, .96, dark, 1.985, 1.44, 0, G, .01); for (let i = 0; i < 9; i++) V(.03, .03, .94, steel, 2.0, 1.14 + i * .075, 0, G, .005); CY(.08, .08, .6, dark, .7, 2.3, .32, G, 'y', 14); { const o = CY(.06, .06, .28, steel, .66, 2.68, .32, G, 'y', 14); o.rotation.z = .3; } CY(.17, .17, .3, dark, 1.15, 2.18, -.25, G, 'y', 16);
    // 運転室
    { const C = new THREE.Group(); C.position.set(-.72, 1.3, 0); G.add(C); EX([[-.68, 0], [.62, 0], [.66, .42], [-.68, .42]], 1.3, paint, C, .035); EX([[-.6, .42], [.6, .42], [.46, 1.36], [-.6, 1.36]], 1.18, glass, C, .01).castShadow = false; EX([[-.8, 1.36], [.66, 1.36], [.72, 1.42], [.6, 1.54], [-.7, 1.56], [-.8, 1.48]], 1.42, paint, C, .04);
      for (const s of [-1, 1]) { const z = s * .61, bar = (x1, y1, x2, y2, w = .08) => { const l = Math.hypot(x2 - x1, y2 - y1), o = V(l, w, .08, paint, (x1 + x2) / 2, (y1 + y2) / 2, z, C, .012); o.rotation.z = Math.atan2(y2 - y1, x2 - x1); }; bar(.62, .4, .48, 1.4); bar(-.62, .4, -.62, 1.4, .12); bar(-.1, .42, -.1, 1.38, .06); V(.11, .11, .18, dark, .6, 1.62, s * .42, C, .02); V(.015, .08, .14, lamp, .662, 1.62, s * .42, C, .004); V(.11, .11, .18, dark, -.74, 1.62, s * .42, C, .02); }
      V(.42, .1, .48, seat, -.24, .5, 0, C, .04); { const o = V(.12, .62, .46, seat, -.46, .82, 0, C, .05); o.rotation.z = .12; } V(.24, .4, .36, vest, -.3, .78, 0, C, .08); CY(.085, .09, .16, M.skin, -.28, 1.05, 0, C, 'y', 12); add(new THREE.SphereGeometry(.13, 18, 10, 0, 6.3, 0, 1.7), helm, -.28, 1.1, 0, C); CY(.15, .15, .015, helm, -.26, 1.1, 0, C, 'y', 18); this.beacon = CY(.06, .07, .14, red, -.45, 1.64, 0, C, 'y', 14); }
    // 後ろの爪（リッパー）
    V(.5, .6, 1.2, dark, -1.95, .95, 0, G, .05); V(.24, .26, 1.7, paint, -2.35, 1.0, 0, G, .04); for (const s of [-1, 0, 1]) { EX([[-2.52, 1.15], [-2.3, 1.15], [-2.28, .5], [-2.05, .22], [-2.2, .2], [-2.5, .45]], .12, steel, G, .015, s * .66); } tag(.9, .26, decal2, -2.48, 1.02, 0, -Math.PI / 2, G); V(.03, .1, 1.1, hazard, -2.21, 1.3, 0, G, .004).castShadow = false; for (const s of [-1, 1]) CY(.05, .05, .03, red, -2.22, 1.42, s * .5, G, 'x', 12);
    // 押し板と腕
    const B = this.blade = new THREE.Group(); G.add(B); const W = BLADE.hw * 2, P = [[.1, .0], [-.12, .45], [-.05, 1.05], [.22, 1.5]];
    { const s = new THREE.Shape([...P, ...P.slice().reverse().map(p => [p[0] - .09, p[1]])].map(q => new THREE.Vector2(...q))), g = new THREE.ExtrudeGeometry(s, { depth: W, bevelEnabled: false }); g.translate(0, 0, -W / 2); add(g, worn, 0, 0, 0, B); }
    for (const s of [-1, 1]) { EX([[.06, .0], [.98, .0], [.86, .3], [.5, 1.1], [.26, 1.5], [-.08, 1.1], [-.16, .45]], .08, paint, B, .012, s * (W / 2 + .02)); V(.95, .16, .1, steel, .54, .08, s * (W / 2 + .05), B, .015); } { const e = V(.26, .06, W + .1, steel, .14, .03, 0, B, .015); e.rotation.z = -.5; }
    // 板の上に立てた岩よけの柵。高く積もった瓦礫が運転席の側へこぼれるのを防ぐ
    { const bar = (z, w) => { const o = V(.07, .86, w, steel, .44, 1.84, z, B, .012); o.rotation.z = -.65; }, rail = (x, y, h) => { const o = V(.08, h, W - .04, paint, x, y, 0, B, .015); o.rotation.z = -.65; }; for (let k = 0; k <= 12; k++) bar((k / 12 - .5) * (W - .12), k % 12 ? .055 : .09); rail(.68, 2.14, .11); rail(.44, 1.84, .07); rail(.22, 1.53, .1); for (const s of [-1, 0, 1]) { const o = V(.07, .62, .1, paint, .05, 1.72, s * W * .36, B, .012); o.rotation.z = -1.02; } }
    for (let k = -2; k <= 2; k++) V(.1, 1.2, .1, paint, -.24, .75, k * .96, B, .02); V(.12, .14, W - .1, paint, -.24, 1.32, 0, B, .02); V(.12, .14, W - .1, paint, -.26, .3, 0, B, .02); for (const s of [-1, 1]) { const o = V(2.7, .24, .2, paint, -1.45, .32, s * 1.52, B, .04); o.rotation.z = .02; CY(.12, .12, .26, steel, -2.75, .34, s * 1.5, B, 'z', 14); }
    this.cy = [cyl(.1, G), cyl(.1, G)]; const c = this.cy.map(q => q.g); this.root.updateMatrixWorld(true); this.root.attach(this.beacon); mergeStatic(B); mergeStatic(G, [B, this.shoes, ...c]); G.attach(this.beacon); void rubber; void bolt;
  }
  updateModel(time) {
    { const sl = this.sl || [0, 0]; this.root.position.set(this.x, this.bob + (this.gy || 0), this.z); this.root.rotation.set(this.tilt[0] + sl[0], 0, this.tilt[1] + sl[1]); } this.g.rotation.y = this.yaw; this.blade.position.set(FRONT, this.y, 0); this.cy.forEach((c, i) => setCyl(c, 1.75, 1.5, FRONT - .28, this.y + .95, i ? .42 : -.42, .5));
    const n = 48, a = 1.55, R0 = .46, len = 4 * a + 2 * Math.PI * R0, o = _o; for (let s = 0; s < 2; s++) for (let i = 0; i < n; i++) { let t = ((i / n * len + this.trackPos[s]) % len + len) % len, x, y, r; if (t < 2 * a) { x = -a + t; y = .95; r = 0; } else if (t < 2 * a + Math.PI * R0) { const f = (t - 2 * a) / R0; x = a + Math.sin(f) * R0; y = .49 + Math.cos(f) * R0; r = -f; } else if (t < 4 * a + Math.PI * R0) { x = a - (t - 2 * a - Math.PI * R0); y = .03; r = Math.PI; } else { const f = (t - 4 * a - Math.PI * R0) / R0; x = -a - Math.sin(f) * R0; y = .49 - Math.cos(f) * R0; r = Math.PI - f; } o.position.set(x, y, s ? 1.12 : -1.12); o.rotation.set(0, 0, r); o.updateMatrix(); this.shoes.setMatrixAt(s * n + i, o.matrix); } this.shoes.instanceMatrix.needsUpdate = true;
    this.beacon.visible = (time * 2.2 % 1) < .5;
  }
}
const _o = new THREE.Object3D();
