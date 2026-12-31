// 作業員。大槌を振るう・電動ハンマーでなぞる・手で抱えて運ぶ・一輪車を押す。寸法は実寸(m)で作り、敷地の縮尺に合わせて K 倍する。
import * as THREE from 'three';
import { mergeStatic, gearMaterial, L } from './looks.js';
import { kit, chamfer } from './kit.js';
import { CART, makePose, finishPose, copyPose } from './physics.js';
const clamp = (v, a, b) => v < a ? a : v > b ? b : v, wrap = a => { while (a > Math.PI) a -= 2 * Math.PI; while (a < -Math.PI) a += 2 * Math.PI; return a; }, mix = (a, b, t) => a + (b - a) * t, ease = t => t * t * (3 - 2 * t);
const V3 = (x, y, z) => new THREE.Vector3(x, y, z), UP = V3(0, 1, 0), a1 = V3(), a2 = V3(), a3 = V3(), a4 = V3(), M4 = new THREE.Matrix4();
const NONE = { ...CART, hw: 0, rad: 0, reach2: -9, cap: 1 };
// 槌の一振り: 振りかぶり → 当たり → 戻し。向きごとの槌頭の位置（前, 高さ, 横）
const SW = {
  down: { back: [-.35, 2.15, .12], hit: [1.12, 1.05, 0], end: [.95, .55, -.05] },
  right: { back: [.1, 1.45, -1.05], hit: [1.15, 1.15, .15], end: [.35, 1.2, 1.1] },
  left: { back: [.1, 1.45, 1.05], hit: [1.15, 1.15, -.15], end: [.35, 1.2, -1.1] },
  up: { back: [.1, .45, .55], hit: [1.05, 1.95, 0], end: [.45, 2.35, -.35] },
};
const REST = [.38, .98, .3], HAND = { R: 1.15, rate: 3 }, BARROW = { R: 1.5, rate: 8 }, CARRY1 = 1, CARRY5 = 5, AX = 1.42;   // 手は1個、一輪車は5個（作者の指定。敷地が大きくなっても変えない）。AX = 車輪の位置

export class Worker {
  constructor(mats) {
    this.kind = 'man'; this.id = 1; this.o = {}; this.root = new THREE.Group(); this.tool = 'hammer'; this.push = false; this.buildModel(mats);
    this.pose = makePose(); this.prev = makePose(); this.setScale(1); this.reset(0, 0);
  }
  setScale(K) { this.K = K; this.cap = this.snow ? CARRY5 : CARRY1; this.handB = { ...NONE, cap: this.cap }; this.B = NONE; this.hx = .3 * K; this.hz = .3 * K; this.body = [[0, .34 * K]]; this.top = 3.3 * K; this.reach = 2.2 * K; this.root.scale.setScalar(K); this.view = Math.max(12, 10 * K); }
  reset(x, z) {
    this.x = x; this.z = z; this.yaw = this.track = Math.PI / 2; this.vel = this.vx = this.vz = this.turn = 0; this.mode = 'open'; this.modeT = 0; this.held = false; this.settle = 0; this.loadN = 0; this.drag = 0; this.blocked = 0; this.speed = 0; this.moving = false; this.bob = 0; this.tilt = [0, 0]; this.on = true;
    this.sw = null; this.next = null; this.ph = 0; this.head = REST.slice(); this.jab = 0; this.cur = [1.2, 0]; this.y = .02; this.gy = this.vy = 0; this.lean = 0; this.recoil = 0; this.setPush(false); this.syncPose(); copyPose(this.prev, this.pose); this.updateModel(0);
  }
  setPush(v) { this.push = v; this.hands = v && !this.pull; this.barrow = this.hands && !!this.snow; this.cap = this.handB.cap = this.snow ? CARRY5 : CARRY1; this.B = this.hands ? this.handB : NONE; this.body = this.barrow ? [[0, .34 * this.K], [1.15 * this.K, .32 * this.K]] : [[0, .34 * this.K]]; this.sw = this.next = null; this.dumpM.visible = this.barrow; this.hammer.visible = !v && this.tool === 'hammer'; this.drill.visible = !v && this.tool === 'drill'; this.syncPose(); copyPose(this.prev, this.pose); }
  setTool(t) { this.tool = t; this.setPush(this.push); }
  // 手で運ぶ: 近い瓦礫から両腕に抱える（積む処理は play.js の carrying。リヤカーと同じ）
  get bed() { return this.barrow ? BARROW : HAND; }
  slot(k) { if (this.barrow) { const g = this.f || 1, q = [[-.2, 0, -.19], [.2, 0, .17], [-.18, .02, .2], [.2, .02, -.2], [0, .3, 0]][k % 5]; return q.map(v => v * g); } const g = this.f || 1, a = k % 3, b = k / 3 | 0, r = i => (Math.sin(k * 12.9 + i * 78.2) * 43758.5 % 1) * .05; return [.12 * this.K + ((a === 1 ? .1 : 0) + r(1)) * g, (b * .36 + r(2)) * g, ((a === 1 ? 0 : a ? 1 : -1) * (.36 - b * .06) + r(3)) * g]; }
  scoop() { } dump() { if (this.hands && this.held && this.mode === 'open') { this.mode = 'dump'; this.modeT = 0; } }
  syncPose() { const P = this.pose, r = (this.barrow ? 1.06 : this.hands ? .34 : this.push ? .62 : .9) * this.K; P.yaw = this.yaw; P.c = 0; P.x = this.x + Math.cos(this.yaw) * r; P.z = this.z - Math.sin(this.yaw) * r; P.y = this.barrow ? .62 * this.K + (this.gy || 0) : this.hands ? 1.0 * this.K + (this.gy || 0) : this.push ? this.y * this.K + (this.gy || 0) : 60; finishPose(P); }
  // 指を払った向きに一振り。振っている途中なら、次の一振りとして1つだけ覚える
  swing(dir) { if (this.push || this.tool !== 'hammer') return; if (this.sw) { if (this.sw.t > .16) this.next = dir; return; } this.sw = { t: 0, dir, hit: false, from: this.head.slice() }; }
  // 電動ハンマー: 指の動きで、壁の上の当て先をずらす（m）
  // 電動: 向く方角(face)と、砕く所 [高さ, 横]。手先はなめらかに寄せる
  drillAt(h, w) { this.cur[0] += (clamp(h, .25, 2.35) - this.cur[0]) * .35; this.cur[1] += (clamp(w, -1.3, 1.3) - this.cur[1]) * .35; this.jab = .12; }

  update(dt, input, env) {
    copyPose(this.prev, this.pose); const K = this.K, m = Math.hypot(input.move.x, input.move.z), sw = this.sw;
    const top = this.top * (sw ? .35 : this.hands ? (this.barrow ? .95 : .85) - (this.barrow ? .12 : .1) * (this.held ? this.num / this.cap : 0) : this.push ? .92 / (1 + this.drag * .35) : 1), k = 34 * K * dt; this.vx += clamp(input.move.x * top - this.vx, -k, k); this.vz += clamp(input.move.z * top - this.vz, -k, k);
    this.turn = 0; if (this.face !== null && this.face !== undefined) { const da = wrap(this.face - this.yaw); this.turn = clamp(da * 6, -8, 8); this.yaw = wrap(this.yaw + clamp(da, -16 * dt, 16 * dt)); } else if (m > .12 && !sw) { const da = wrap(Math.atan2(-input.move.z, input.move.x) - this.yaw); this.turn = clamp(da * 13, -1, 1) * (this.push ? 6 : 11) * Math.min(1, Math.abs(da) * 3 + .2); this.yaw = wrap(this.yaw + clamp(this.turn * dt, -Math.abs(da), Math.abs(da))); this.cur[1] *= .9; }
    this.track = this.yaw; const px = this.x, pz = this.z; this.x += this.vx * dt; this.z += this.vz * dt; this.syncPose(); env.blockChassis(this);
    const gx = (this.x - px) / dt, gz = (this.z - pz) / dt; this.vel = Math.hypot(gx, gz); if (this.vel < Math.hypot(this.vx, this.vz) * .5) { this.vx = gx; this.vz = gz; } this.moving = this.vel > .05; this.ph += this.vel / K * dt * 3.6; this.syncPose();
    this.speed = Math.hypot(this.pose.x - this.prev.x, this.pose.z - this.prev.z) / dt / Math.sqrt(K);
    this.recoil *= Math.exp(-dt * 14);
    if (this.hands) { this.modeT += dt; if (this.mode === 'dump' && this.modeT > 1.05) { this.mode = 'open'; this.modeT = 0; this.wait = [this.x, this.z]; } if (this.wait && Math.hypot(this.x - this.wait[0], this.z - this.wait[1]) > 2.6 * K) this.wait = null; }   // 下ろした物をすぐ拾い直さない
    if (sw) {
      // 振りかぶる間に、目の前の壁へ踏み込んで正面に向く（空振りしない）
      if (!sw.t) { const q = env.seek(this); if (q) { sw.yaw = q.yaw; sw.go = q.d; } }
      if (sw.yaw !== undefined && sw.t < .2) { const da = wrap(sw.yaw - this.yaw); this.yaw = this.track = wrap(this.yaw + clamp(da, -16 * dt, 16 * dt)); if (sw.go > .02) { const v = Math.min(sw.go / dt, 9 * K); this.vx = Math.cos(sw.yaw) * v; this.vz = -Math.sin(sw.yaw) * v; sw.go -= v * dt; } else this.vx = this.vz = 0; }
      sw.t += dt; const S = SW[sw.dir], T0 = .15, T1 = .235, T2 = .40;
      if (sw.t < T0) { const t = ease(sw.t / T0); for (let i = 0; i < 3; i++) this.head[i] = mix(sw.from[i], S.back[i], t); }
      else if (sw.t < T1) { const t = ((sw.t - T0) / (T1 - T0)) ** 1.7; for (let i = 0; i < 3; i++) this.head[i] = mix(S.back[i], S.hit[i], t); if (sw.dir === 'down' || sw.dir === 'up') this.head[0] += Math.sin(t * Math.PI) * .25; else this.head[0] += Math.sin(t * Math.PI) * .2; }
      else { if (!sw.hit) { sw.hit = true; sw.n = env.strike(this, sw.dir); this.recoil = sw.n ? 1 : 0; } const t = ease(Math.min(1, (sw.t - T1) / (T2 - T1))), e = sw.n ? [mix(S.hit[0], .55, t), mix(S.hit[1], 1.0, t), mix(S.hit[2], .25, t)] : S.end; for (let i = 0; i < 3; i++) this.head[i] = mix(S.hit[i], e[i], t); }
      this.lean = sw.t < T0 ? -.16 * sw.t / T0 : sw.t < T1 ? mix(-.16, .34, (sw.t - T0) / (T1 - T0)) : mix(.34, .06, Math.min(1, (sw.t - T1) / (T2 - T1)));
      if (sw.t >= T2) { this.sw = null; if (this.next) { const d = this.next; this.next = null; this.swing(d); } }
    } else { for (let i = 0; i < 3; i++) this.head[i] += (REST[i] - this.head[i]) * Math.min(1, dt * 9); this.tip = (this.tip || 0) + ((this.barrow && this.mode === 'dump' && this.modeT < .7 ? .6 : 0) - (this.tip || 0)) * Math.min(1, dt * 9); this.lean += ((this.barrow ? .12 + (this.vel > .3 ? .1 : 0) : this.hands ? (this.mode === 'dump' && this.modeT < .4 ? .5 : this.fly && this.fly.length ? .42 : this.held ? -.04 : .06) : this.push ? .3 : this.vel / K * .03) - this.lean) * Math.min(1, dt * 9); }
    if (this.jab > 0) { this.jab -= dt; this.jt = (this.jt || 0) - dt; if (this.jt <= 0) { this.jt = .07; env.drill(this); this.recoil = 1; } }
    this.blocked *= .85;
  }

  buildModel(M) {
    const g = (name, base, rough = 1.7) => gearMaterial({ name, layer: L.IRON, base, keep: 0, rough, grime: .5, bump: .5, mud: .35 }), pants = g('pants', [.035, .045, .07]), shirt = g('shirt', [.16, .17, .16]), boot = g('boot', [.02, .016, .012], 1.4), glove = g('glove', [.32, .25, .12]), refl = g('refl', [.75, .76, .7], .9), haft = gearMaterial({ name: 'haft', layer: L.TIMBER, rep: 1.6, tint: [1.0, .82, .58], rough: .9, grime: .4 });
    const { add, V, CY, EX, tube } = kit(M, this.root), R = this.root, cap = (r1, r2, h) => new THREE.LatheGeometry([[0, 0], [r1 * .6, .01], [r1, r1 * .5], [r1 * 1.04, h * .35], [r2, h - r2 * .5], [r2 * .6, h], [0, h + .005]].map(p => new THREE.Vector2(...p)), 12);
    const limb = (g2, m, ...more) => { const q = new THREE.Group(); R.add(q); add(g2, m, 0, 0, 0, q); for (const f of more) f(q); mergeStatic(q); return q; };
    this.ua = [0, 1].map(() => limb(cap(.066, .052, .29), shirt)); this.fa = [0, 1].map(() => limb(cap(.052, .04, .25), shirt, q => { const o = V(.075, .1, .095, glove, 0, .29, 0, q, .022); void o; }));
    this.th = [0, 1].map(() => limb(cap(.098, .074, .44), pants)); this.sh = [0, 1].map(() => limb(cap(.074, .056, .42), pants, q => { CY(.064, .068, .16, boot, 0, .35, 0, q, 'y', 12); }));
    this.ft = [0, 1].map(() => { const q = new THREE.Group(); R.add(q); V(.29, .1, .11, boot, .055, .05, 0, q, .03); V(.3, .03, .115, M.dark, .055, .012, 0, q, .01); mergeStatic(q); return q; });
    // 胴（反射材つきの安全チョッキ）
    const T = this.torso = new THREE.Group(); R.add(T); { const g2 = new THREE.LatheGeometry([[.0, -.02], [.145, 0], [.15, .12], [.165, .3], [.185, .42], [.15, .5], [.07, .545], [0, .55]].map(p => new THREE.Vector2(...p)), 16); g2.scale(.78, 1, 1.12); add(g2, M.vest, 0, 0, 0, T); }
    for (const y of [.13, .27]) { const g2 = new THREE.CylinderGeometry(.168 + (y - .13) * .12, .162 + (y - .13) * .12, .045, 18, 1, true); g2.scale(.79, 1, 1.13); add(g2, refl, 0, y, 0, T); } for (const s of [-1, 1]) { const o = V(.02, .3, .045, refl, .142, .37, s * .085, T, .006); o.rotation.z = .1; } CY(.15, .152, .07, M.dark, 0, .0, 0, T, 'y', 16); V(.06, .12, .16, M.dark, -.02, .0, -.17, T, .015); mergeStatic(T);
    const H = this.hd = new THREE.Group(); R.add(H); CY(.055, .062, .1, M.skin, 0, .02, 0, H, 'y', 12); { const o = new THREE.SphereGeometry(.105, 16, 14); o.scale(1, 1.18, .9); add(o, M.skin, .015, .15, 0, H); } { const o = new THREE.SphereGeometry(.142, 20, 10, 0, 6.3, 0, 1.62); o.scale(1.1, 1, 1); add(o, M.helm, 0, .185, 0, H); } CY(.15, .152, .014, M.helm, .02, .18, 0, H, 'y', 20); CY(.034, .04, .05, M.dark, .16, .235, 0, H, 'x', 12); CY(.028, .028, .012, M.lamp, .19, .235, 0, H, 'x', 12); V(.09, .012, .17, M.helm, .15, .178, 0, H, .005); V(.02, .03, .3, M.helm, 0, .325, 0, H, .008).rotation.y = Math.PI / 2; V(.03, .05, .15, M.dark, .1, .145, 0, H, .012); mergeStatic(H);
    // 大槌: 柄と両口の鉄頭
    const S = this.hammer = new THREE.Group(); R.add(S); CY(.017, .021, .92, haft, 0, -.46, 0, S, 'y', 10); { const o = chamfer(.2, .088, .088, .014); add(o, M.steel, 0, 0, 0, S); } for (const s of [-1, 1]) CY(.047, .047, .03, M.worn, s * .108, 0, 0, S, 'x', 12); V(.05, .03, .06, M.dark, 0, .05, 0, S, .006); mergeStatic(S);
    // 電動ハンマー: のみ、本体、横の持ち手、電源コード
    const D = this.drill = new THREE.Group(); R.add(D); CY(.02, .02, .3, M.steel, .62, 0, 0, D, 'x', 10); { const o = new THREE.CylinderGeometry(.004, .022, .1, 4); o.rotateZ(-Math.PI / 2); add(o, M.steel, .82, 0, 0, D); } CY(.045, .055, .16, M.dark, .42, 0, 0, D, 'x', 16); CY(.075, .075, .3, M.paint, .2, 0, 0, D, 'x', 18); V(.16, .2, .11, M.paint, .06, -.06, 0, D, .03); EX([[-.02, .06], [-.2, .08], [-.22, -.16], [-.14, -.18], [-.13, .0], [-.02, -.02]], .05, M.dark, D, .01); CY(.02, .02, .17, M.dark, .36, 0, .1, D, 'z', 10); for (let i = 0; i < 5; i++) V(.012, .02, .15, M.dark, .12 + i * .035, .07, 0, D, .003); tube([[-.18, -.18, 0], [-.3, -.5, .1], [-.55, -.75, .25], [-.95, -.8, .3]], .012, M.rubber, D, 16); mergeStatic(D);
    // 一輪車: 深い鉄の荷台、前に車輪が1つ、後ろに脚と2本の握り。原点は車輪の軸
    const N = this.dumpM = new THREE.Group(); R.add(N); N.visible = false; const F = new THREE.Group(); N.add(F); const body = M.green || M.paint, sheet = (a, b2, c2, d) => { const g2 = new THREE.BufferGeometry(), n = new THREE.Vector3().subVectors(b2, a).cross(new THREE.Vector3().subVectors(d, a)).normalize().multiplyScalar(.012), P = [a, b2, c2, d], Q = P.map(p => p.clone().add(n)), f = (p, q, u, v) => [p, q, u, p, u, v]; const L2 = [...f(...Q), ...f(P[3], P[2], P[1], P[0]), ...f(P[0], P[1], Q[1], Q[0]), ...f(P[1], P[2], Q[2], Q[1]), ...f(P[2], P[3], Q[3], Q[2]), ...f(P[3], P[0], Q[0], Q[3])]; g2.setAttribute('position', new THREE.Float32BufferAttribute(L2.flatMap(p => p.toArray()), 3)); g2.setAttribute('uv', new THREE.Float32BufferAttribute(L2.flatMap(p => [p.x + p.y, p.z + p.y]), 2)); g2.computeVertexNormals(); add(g2, body, 0, 0, 0, F); };
    { const y0 = .2, y1 = .5, B4 = [V3(-.62, y0, -.2), V3(-.62, y0, .2), V3(-.14, y0, .17), V3(-.14, y0, -.17)], T4 = [V3(-.84, y1, -.34), V3(-.84, y1, .34), V3(.16, y1 + .04, .31), V3(.16, y1 + .04, -.31)]; sheet(B4[0], B4[1], B4[2], B4[3]); for (let k = 0; k < 4; k++) { const n = (k + 1) & 3; sheet(B4[n], B4[k], T4[k], T4[n]); } tube([...T4, T4[0]].map(p => [p.x, p.y, p.z]), .016, M.steel, F, 40, .02); }
    for (const z of [-1, 1]) { tube([[.02, 0, z * .07], [-.2, .12, z * .13], [-.62, .17, z * .2], [-1.02, .5, z * .27], [-1.3, .66, z * .28]], .018, M.steel, F, 20, .3); CY(.024, .024, .15, M.rubber, -1.26, .64, z * .28, F, 'x', 10).rotation.z += .5; tube([[-.5, .17, z * .19], [-.62, -.17, z * .24], [-.74, -.17, z * .24], [-.86, .36, z * .25]], .014, M.steel, F, 12, .1); } CY(.014, .014, .5, M.steel, -.68, -.17, 0, F, 'z', 8); CY(.014, .014, .22, M.steel, 0, 0, 0, F, 'z', 10); mergeStatic(F);
    const W = this.wheel = new THREE.Group(); N.add(W); { const g2 = new THREE.TorusGeometry(.155, .045, 10, 24); add(g2, M.tire || M.rubber, 0, 0, 0, W); } CY(.12, .12, .045, M.steel, 0, 0, 0, W, 'z', 18); CY(.03, .03, .1, M.dark, 0, 0, 0, W, 'z', 10); for (let i = 0; i < 4; i++) V(.2, .02, .05, M.dark, 0, 0, 0, W, .004).rotation.z = i * .785; mergeStatic(W);
  }
  // 2本の骨で、付け根から先まで届かせる
  ik(up, lo, from, to, l1, l2, pole) {
    a1.copy(to).sub(from); let d = a1.length(); const mx = l1 + l2 - .004; if (d > mx) { a1.multiplyScalar(mx / d); d = mx; to = a4.copy(from).add(a1); } a1.normalize(); const c = clamp((l1 * l1 + d * d - l2 * l2) / (2 * l1 * d), -1, 1), s = Math.sqrt(1 - c * c);
    a2.copy(pole).addScaledVector(a1, -pole.dot(a1)).normalize(); a3.copy(from).addScaledVector(a1, l1 * c).addScaledVector(a2, l1 * s); const put = (o, p, q) => { const dir = V3().copy(q).sub(p).normalize(); o.position.copy(p); o.quaternion.setFromUnitVectors(UP, dir); }; put(up, from, a3); put(lo, a3, to);
  }
  updateModel(time) {
    const R = this.root, K = this.K; R.position.set(this.x, this.bob + (this.gy || 0), this.z); R.rotation.y = this.yaw; const v = clamp(this.vel / K / 3.3, 0, 1), ph = this.ph, sw = this.sw, lunge = sw && sw.t > .14 ? .2 : 0, jab = this.jab > 0 ? Math.sin(time * 90) * .012 : 0;
    const hipY = .92 - .03 * v + Math.abs(Math.sin(ph)) * .03 * v - (this.push ? .04 : 0) - lunge * .25 - (this.tool === 'drill' && !this.push ? .04 : 0), lean = this.lean, tw = sw ? clamp(this.head[2] * .55, -.6, .6) : 0;
    const hip = V3(0, hipY, 0), axis = V3(Math.sin(lean), Math.cos(lean), 0); this.torso.position.copy(hip); this.torso.rotation.set(0, -tw, 0); this.torso.rotateZ(-lean); const neck = V3().copy(hip).addScaledVector(axis, .53); this.hd.position.copy(neck); this.hd.rotation.set(0, -tw * .3, -lean * .4 - .06);
    for (let i = 0; i < 2; i++) { const s = i ? 1 : -1, p = ph + (i ? Math.PI : 0), st = Math.sin(p) * .38 * v, li = Math.max(0, Math.cos(p)) * .16 * v, f = V3(st + (v < .1 ? (i ? -.14 - lunge * .6 : .16 + lunge) : 0), li, s * (.11 + (1 - v) * .05)); this.ft[i].position.copy(f); this.ft[i].rotation.z = -li * 1.2 - (st < -.2 ? .5 * v : 0); this.ik(this.th[i], this.sh[i], V3(0, hipY - .02, s * .09), V3(f.x, f.y + .1, f.z), .44, .42, V3(1, .1, s * .1)); }
    const c = Math.cos(tw), sn = Math.sin(tw), sh = s => V3().copy(hip).addScaledVector(axis, .43).add(V3(sn * s * .19 * 1, 0, c * s * .19)), hand = [V3(), V3()];
    if (this.barrow) { const N = this.dumpM, lift = v > .06 || this.held ? .05 : 0, a = -(this.tip || 0) - lift; N.position.set(AX, .2, 0); N.rotation.z = a; this.wheel.rotation.z = -ph * .28 / .2; for (const i of [0, 1]) hand[i].set(-1.27, .65, i ? .28 : -.28).applyAxisAngle(V3(0, 0, 1), a).add(N.position); }
    else if (this.hands) { const dn = this.mode === 'dump' && this.modeT < .4 ? .25 : 0, h = this.held ? .9 : this.fly && this.fly.length ? .7 : .84, w = this.held ? .24 : .2; hand[0].set(.44 + dn, h - dn * .6, -w); hand[1].set(.44 + dn, h - dn * .6, w); }
    else if (this.tool === 'drill') { const h = this.cur[0], w = this.cur[1], D = this.drill, o = V3(.24, clamp(h, .7, 1.45) - .05, .12 + w * .3), t = V3(1.05, h, w); D.position.copy(o); D.position.x += jab; const d = t.sub(o).normalize(); D.quaternion.setFromUnitVectors(V3(1, 0, 0), d); D.updateMatrix(); hand[0].set(.36, .01, .16).applyMatrix4(D.matrix); hand[1].set(-.17, -.02, 0).applyMatrix4(D.matrix); }
    else {   // 大槌: 頭の位置から柄の向きを決め、両手で握る
      const H = V3(this.head[0], this.head[1] + (sw ? 0 : Math.sin(ph * 2) * .015 * v), this.head[2]), grip = V3(.24 + (sw ? .12 : 0), sw ? clamp(this.head[1] * .35 + .65, .8, 1.5) : .92, sw ? this.head[2] * .25 : -.12), d = V3().copy(H).sub(grip), l = d.length(); d.normalize(); if (l > .86) grip.copy(H).addScaledVector(d, -.86); const S = this.hammer, f = a1.set(d.x > .8 ? 0 : 1, d.x > .8 ? -1 : 0, 0), z = V3().crossVectors(f, d).normalize(), x = V3().crossVectors(d, z); M4.makeBasis(x, d, z); S.quaternion.setFromRotationMatrix(M4); S.position.copy(H); if (sw && this.head[2] !== 0 && (sw.dir === 'left' || sw.dir === 'right')) S.rotateY(Math.PI / 2);
      const far = Math.max(.05, Math.min(l, .86)); hand[1].copy(H).addScaledVector(d, -far + .06); hand[0].copy(H).addScaledVector(d, -(sw ? mix(far - .28, .3, sw.t < .15 ? sw.t / .15 : 1 - Math.min(1, (sw.t - .15) / .1)) : far * .5));
    }
    for (let i = 0; i < 2; i++) { const s = i ? 1 : -1; this.ik(this.ua[i], this.fa[i], sh(s), hand[i], .29, .29, V3(-.45, -.8, s * .7)); }
    void UP;
  }
}
