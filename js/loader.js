// ホイールローダー。見た目のモデル、走り、大きなバケットの動き。
// 走るとバケットが地面の瓦礫を押して中へためる。「すくう」で起こして抱え、回収箱の前で自動で上がる。
import * as THREE from 'three';
import { mergeStatic } from './looks.js';
import { kit, setCyl, circ } from './kit.js';
import { LOADER, scaleBucket, makePose, finishPose, copyPose } from './physics.js';

const PIV = { x: .5, y: 2.42 }, ARM = 3.2;      // リフトアームの付け根と長さ
const LOW = .485, CARRY = 1.25, HIGH = 1.75;    // バケットの付け根の高さ: 掻く / 運ぶ / あける
const BACK = -.8, DUMP = .92;
const WR = .92, AX = 1.72;                      // タイヤの半径、車軸の位置
const clamp = (v, a, b) => v < a ? a : v > b ? b : v;
const wrap = a => { while (a > Math.PI) a -= 2 * Math.PI; while (a < -Math.PI) a += 2 * Math.PI; return a; };

export class Loader {
  constructor(mats, o = {}) {
    this.kind = 'ldr'; this.id = o.bid || 1; this.o = { speed: 6.2, ...o };
    this.root = new THREE.Group(); this.buildModel(o.paint ? { ...mats, paint: o.paint } : mats);
    this.pose = makePose(); this.prev = makePose(); this.setScale(1); this.reset(0, 0);
  }
  setScale(K) { this.K = K; this.B = scaleBucket(LOADER, K); this.hx = 2.72 * K; this.hz = 1.45 * K; this.body = [[1.24 * K, 1.46 * K], [-1.5 * K, 1.46 * K]]; this.top = this.o.speed * Math.pow(K, .5); this.root.scale.setScalar(K); this.view = 16 + 18 * K; }
  reset(x, z) {
    this.x = x; this.z = z; this.yaw = this.track = Math.PI / 2; this.vel = 0; this.vx = this.vz = 0; this.turn = 0; this.rev = false; this.revT = 0; this.art = 0;
    this.y = 1.1; this.c = -.35; this.vy = 0; this.vc = 0; this.mode = 'open'; this.modeT = 0; this.stage = 1; this.home = null; this.held = false; this.settle = 0; this.up = false;
    this.drag = 0; this.loadN = 0; this.blocked = 0; this.speed = 0; this.moving = false; this.bob = 0; this.tilt = [0, 0]; this.spin = [0, 0]; this.lift = 0; this.on = true;
    this.syncPose(); copyPose(this.prev, this.pose); this.updateModel(0);
  }
  get r() { return PIV.x + Math.sqrt(Math.max(.01, ARM * ARM - (this.y - PIV.y) ** 2)); }
  syncPose() { const P = this.pose, r = this.r * this.K; P.yaw = this.yaw; P.c = this.c; P.x = this.x + Math.cos(this.yaw) * r; P.z = this.z - Math.sin(this.yaw) * r; P.y = this.y * this.K; finishPose(P); }
  scoop() { if (this.mode === 'open') { this.mode = 'closed'; this.modeT = 0; } }
  dump() { if (this.mode !== 'dump') { this.mode = 'dump'; this.modeT = 0; } }

  update(dt, input, env) {
    copyPose(this.prev, this.pose); this.modeT += dt;
    if (this.mode === 'dump' && this.modeT > 1.8) { this.mode = 'open'; this.modeT = 0; this.up = true; }
    // --- 走る。倒した向きへすぐ動きながら車体を向ける。真後ろへ倒したら、向きはそのままバックする ---
    const K = this.K, m = Math.hypot(input.move.x, input.move.z), down = this.mode === 'open' && this.y < .8;
    let w = 0, f = 1; if (m < .12) this.revT = 0; this.swing = false;
    if (m > .12) {
      const a = Math.atan2(-input.move.z, input.move.x); let da = wrap(a - this.yaw);
      // 真後ろは、はじめの1秒ほどはバック。倒し続けたら向き直って進む
      this.rev = !input.turn && Math.abs(da) > (this.rev ? 1.75 : 2.3) && this.revT < (this.o.skid ? 3 : this.mode === 'open' ? 1.2 : .75); if (this.rev) { da = wrap(da + Math.PI); this.revT += dt; } else if (Math.abs(da) < 1.4) this.revT = 0;
      { const mx = (down ? 2.3 : 3) * (this.o.nim || 1) * Math.min(1, .35 + m), d = Math.abs(da) < .05 ? 0 : da - Math.sign(da) * .05; w = clamp(d * 6.5, -mx, mx); }   // 近づくほどゆっくり回し、行き過ぎさせない。指の細かいぶれには反応しない
      f = .4 + .6 * Math.max(0, Math.cos(da)) ** 2; this.swing = Math.abs(da) > .9;
    }
    this.turn += clamp(w - this.turn, -48 * dt, 48 * dt); this.yaw = wrap(this.yaw + this.turn * dt); this.track = this.yaw;
    const top = this.top * f / (1 + this.drag * .6), k = 24 * dt;
    this.vx += clamp(input.move.x * top - this.vx, -k, k); this.vz += clamp(input.move.z * top - this.vz, -k, k);
    const px = this.x, pz = this.z; this.x += this.vx * dt; this.z += this.vz * dt; this.syncPose();
    if (this.mode === 'closed' && m > .12 && !this.rev && !this.swing) env.guide(this, dt);     // 回収箱の正面へ少し寄せる
    const hit = env.blockChassis(this); if (hit > .012 && this.vel > 1.5 * K) this.blocked = 1; else this.blocked *= .85;
    const gx = (this.x - px) / dt, gz = (this.z - pz) / dt; this.vel = Math.hypot(gx, gz); if (this.vel < Math.hypot(this.vx, this.vz) * .5) { this.vx = gx; this.vz = gz; }
    this.moving = this.vel > .05 || Math.abs(this.turn) > .02; const go = gx * Math.cos(this.yaw) - gz * Math.sin(this.yaw);
    this.spin[0] += (go / K - this.turn * 1.2) * dt / WR; this.spin[1] += (go / K + this.turn * 1.2) * dt / WR;
    this.art += (clamp(this.turn * .2, -.5, .5) - this.art) * Math.min(1, dt * 9);

    // --- バケット ---
    this.syncPose(); const near = env.hopperDist(this.pose.x, this.pose.z) / K;
    let ty = LOW, tc = 0;
    if (this.mode === 'closed') { tc = BACK; ty = this.c > -.4 ? this.y + .1 : near < 2.6 ? HIGH : CARRY; }
    else if (this.mode === 'dump') { ty = this.y; tc = DUMP + (this.modeT > .75 ? Math.sin(this.modeT * 22) * .06 : 0); }
    else if (this.up) { if (near > 1.9) this.up = false; ty = HIGH; tc = -.1; }
    else if (!this.on) { ty = 1.1; tc = -.35; }                                   // 乗っていない間は少し上げておく
    if (this.swing && this.mode === 'open') { ty = Math.max(ty, 1.05); if (this.loadN > 5) tc = -.42; }               // 大きく向きを変える間は刃を浮かせる
    if (this.mode !== 'dump') { this.lift += (input.lift - this.lift) * Math.min(1, dt * 12); ty = clamp(ty + this.lift, LOW, 4.2); }
    this.vy += clamp(clamp((ty - this.y) * 9, -3.4, 3.6) - this.vy, -26 * dt, 26 * dt);
    const cw = this.mode === 'dump' ? 2.7 : this.mode === 'closed' ? 2.4 : 3; this.vc += clamp(clamp((tc - this.c) * 9, -cw, cw) - this.vc, -26 * dt, 26 * dt);
    this.y += this.vy * dt; this.c += this.vc * dt;
    let low = 1e9; const cc = Math.cos(this.c), s = Math.sin(this.c); for (const p of LOADER.pts) low = Math.min(low, -p[0] * s + p[1] * cc); if (this.y + low < .035) { this.y = .035 - low; if (this.vy < 0) this.vy = 0; }
    this.settle = this.mode === 'closed' ? 1 : 0;                                  // すくった瞬間に載っていた分は、こぼさず抱える
    this.syncPose(); const P = this.pose, Q = this.prev; this.speed = Math.hypot(P.x - Q.x, P.y - Q.y, P.z - Q.z) / dt / Math.sqrt(K) + Math.abs(P.c - Q.c) / dt * .7;
  }

  // ================= 見た目 =================
  buildModel(M) {
    const { add, V, CY, EX, tube, bolt, tag, cyl } = kit(M, this.root), { paint, dark, steel, glass, rubber, lamp, red, decal2, hazard, worn, tire, warn, seat, vest, helm } = M;
    const F = this.front = new THREE.Group(), R = this.rear = new THREE.Group(); this.root.add(F, R); R.position.x = -.15; const X = .15;   // R は中折れの軸まわりに回る
    // ---- タイヤ（岩場用の深い溝）----
    const wheel = (x, z, p) => {
      const g = new THREE.Group(); g.position.set(x, WR, z); p.add(g); const s = Math.sign(z);
      const prof = [[.5, -.34], [.66, -.36], [.8, -.35], [.87, -.29], [.885, -.12], [.885, .12], [.87, .29], [.8, .35], [.66, .36], [.5, .34]].map(q => new THREE.Vector2(q[0], q[1])), t = new THREE.LatheGeometry(prof, 32); t.rotateX(Math.PI / 2); add(t, tire, 0, 0, 0, g);
      for (let i = 0; i < 20; i++) for (const e of [-1, 1]) { const a = (i + (e > 0 ? .5 : 0)) / 20 * 6.2832, o = V(.085, .13, .33, tire, Math.cos(a) * .885, Math.sin(a) * .885, e * .18, g, .022); o.rotation.set(0, e * .32, a, 'ZYX'); }
      CY(.52, .52, .5, paint, 0, 0, 0, g, 'z', 26); CY(.54, .5, .05, steel, 0, 0, s * .3, g, 'z', 26); CY(.42, .47, .06, paint, 0, 0, s * .27, g, 'z', 24); CY(.24, .3, .16, paint, 0, 0, s * .32, g, 'z', 20); CY(.15, .15, .1, dark, 0, 0, s * .4, g, 'z', 16);
      for (let i = 0; i < 12; i++) { const a = i / 12 * 6.2832; bolt(Math.cos(a) * .37, Math.sin(a) * .37, s * .31, g, 'z', .026); }
      mergeStatic(g); return g;
    };
    this.wheels = [wheel(AX, -1.14, F), wheel(AX, 1.14, F), wheel(-AX + X, -1.14, R), wheel(-AX + X, 1.14, R)];

    // ---- 前フレーム: アームの塔、車軸、泥よけ ----
    CY(.2, .2, 1.7, dark, AX, WR, 0, F, 'z', 16); CY(.34, .34, .4, dark, AX, WR, 0, F, 'z', 20); V(1.9, .5, .84, paint, 1.0, .98, 0, F, .05); V(1.0, .3, .7, dark, 2.1, .8, 0, F, .04);
    for (const s of [-1, 1]) {
      EX([[.1, 1.0], [1.35, 1.0], [1.3, 1.35], [.86, 2.5], [.62, 2.66], [.32, 2.62], [.18, 2.3]], .1, paint, F, .015, s * .44); CY(.13, .13, .2, steel, PIV.x, PIV.y, s * .5, F, 'z', 16);
      { const f = new THREE.CylinderGeometry(1.06, 1.06, .74, 14, 1, true, -.15, 1.75); f.rotateX(Math.PI / 2); f.rotateZ(.25); add(f, M.fender, AX, WR, s * 1.14, F); }
      V(.22, .2, .16, dark, 1.28, 2.32, s * .82, F, .03); CY(.075, .075, .03, lamp, 1.4, 2.32, s * .82, F, 'x', 14); tube([[.9, 2.3, s * .5], [1.1, 2.34, s * .66], [1.25, 2.34, s * .82]], .025, dark, F, 8);
    }
    V(.2, .3, .8, paint, .78, 2.05, 0, F, .04); CY(.08, .08, .8, steel, .62, 2.62, 0, F, 'z', 12); V(.5, .06, .8, dark, .5, 1.27, 0, F);
    for (const z of [-.16, 0, .16]) tube([[-.35, 1.3, z], [.1, 1.5, z * 1.4], [.5, 1.9, z], [.7, 2.35, z]], .026, rubber, F, 14);

    // ---- 後ろフレーム: 床、運転室、機関部、おもり ----
    CY(.2, .2, 1.7, dark, -AX + X, WR, 0, R, 'z', 16); CY(.34, .34, .4, dark, -AX + X, WR, 0, R, 'z', 20); V(3.3, .42, 1.0, dark, -1.5, 1.05, 0, R, .05); CY(.16, .16, .9, steel, 0, 1.15, 0, R, 'y', 16);
    // 機関部: 後ろへ下がる丸みのあるフード
    EX([[-3.05, 1.2], [-.92, 1.2], [-.92, 2.42], [-1.3, 2.46], [-2.5, 2.34], [-2.92, 2.2], [-3.05, 2.0]], 1.5, paint, R, .07);
    EX([[-3.36, .82], [-2.66, .82], [-2.66, 1.3], [-3.3, 1.42], [-3.42, 1.3]], 2.3, paint, R, .06); V(.03, .12, 1.7, hazard, -3.425, 1.08, 0, R, .004).castShadow = false; tag(1.1, .32, decal2, -3.13, 1.86, 0, -Math.PI / 2, R);
    V(.04, .62, 1.05, dark, -3.06, 1.62, 0, R, .01).visible = false; for (let i = 0; i < 9; i++) { const o = V(.03, .02, 1.1, dark, -3.07, 1.46 + i * .028, 0, R, .004); o.rotation.z = .4; }
    for (const s of [-1, 1]) {
      for (let k = 0; k < 2; k++) { const x = -1.42 - k * .84; V(.76, .8, .025, paint, x, 1.78, s * .755, R, .012); V(.5, .42, .02, dark, x, 1.88, s * .77, R, .004); for (let i = 0; i < 9; i++) { const o = V(.48, .024, .03, dark, x, 1.7 + i * .045, s * .78, R, .004); o.rotation.x = s * .5; } V(.1, .03, .04, steel, x + .28, 1.46, s * .78, R, .008); }
      { const f = new THREE.CylinderGeometry(1.06, 1.06, .74, 14, 1, true, -.95, 1.9); f.rotateX(Math.PI / 2); add(f, M.fender, -AX + X, WR, s * 1.14, R); }
      V(.12, .16, .2, dark, -3.2, 1.56, s * .92, R, .02); CY(.055, .055, .03, red, -3.27, 1.56, s * .92, R, 'x', 12);
      // 踏み段と手すり
      for (let i = 0; i < 3; i++) V(.42, .04, .3, dark, -.42, .52 + i * .34, s * 1.12, R, .01); for (const x of [-.62, -.22]) V(.03, .95, .05, dark, x, .84, s * 1.24, R, .008);
      V(1.25, .05, .52, dark, -.42, 1.36, s * .98, R, .01); tube([[-.95, 1.38, s * 1.2], [-.95, 2.2, s * 1.2], [-.72, 2.3, s * 1.2], [-.66, 1.9, s * 1.2], [-.64, 1.38, s * 1.2]], .02, dark, R, 18, .15);
    }
    CY(.075, .075, .5, dark, -1.75, 2.62, .3, R, 'y', 14); { const o = CY(.055, .055, .28, steel, -1.79, 2.95, .3, R, 'y', 14); o.rotation.z = .3; } CY(.16, .16, .3, dark, -1.35, 2.62, -.32, R, 'y', 16); CY(.19, .19, .05, dark, -1.35, 2.79, -.32, R, 'y', 16); V(.7, .04, .8, dark, -2.2, 2.43, 0, R, .01).rotation.z = .1; for (let i = 0; i < 7; i++) V(.03, .02, .74, steel, -2.46 + i * .085, 2.44 + i * .009, 0, R, .004);
    tag(.24, .24, warn, -1.02, 1.5, .757, 0, R);
    // 運転室
    { const C = new THREE.Group(); C.position.set(-.28, 1.38, 0); R.add(C);
      EX([[-.68, 0], [.62, 0], [.66, .42], [-.68, .42]], 1.36, paint, C, .035); EX([[-.6, .42], [.6, .42], [.48, 1.42], [-.6, 1.42]], 1.24, glass, C, .01).castShadow = false; EX([[-.78, 1.42], [.62, 1.42], [.7, 1.48], [.6, 1.6], [-.68, 1.62], [-.78, 1.54]], 1.46, paint, C, .04);
      for (const s of [-1, 1]) { const z = s * .64, bar = (x1, y1, x2, y2, w = .075) => { const l = Math.hypot(x2 - x1, y2 - y1), o = V(l, w, .075, paint, (x1 + x2) / 2, (y1 + y2) / 2, z, C, .012); o.rotation.z = Math.atan2(y2 - y1, x2 - x1); }; bar(.62, .4, .5, 1.46); bar(-.62, .4, -.62, 1.46, .11); bar(-.14, .42, -.14, 1.44, .055); V(.03, .3, .05, dark, -.2, .72, s * .69, C, .008); tube([[.5, 1.2, s * .7], [.72, 1.3, s * .95], [.74, 1.12, s * 1.0]], .014, dark, C, 8); V(.03, .28, .18, dark, .75, 1.08, s * 1.02, C, .012); V(.11, .11, .18, dark, .6, 1.68, s * .42, C, .02); V(.015, .08, .14, lamp, .662, 1.68, s * .42, C, .004); V(.11, .11, .18, dark, -.72, 1.68, s * .42, C, .02); }
      V(.05, .05, 1.2, dark, .5, 1.4, 0, C, .01); tube([[.61, .46, .1], [.56, .85, -.1], [.52, 1.15, -.28]], .012, dark, C, 8);
      V(.42, .1, .48, seat, -.24, .5, 0, C, .04); { const o = V(.12, .62, .46, seat, -.46, .82, 0, C, .05); o.rotation.z = .12; } V(.24, .4, .36, vest, -.3, .78, 0, C, .08); CY(.085, .09, .16, M.skin, -.28, 1.05, 0, C, 'y', 12); add(new THREE.SphereGeometry(.13, 18, 10, 0, 6.3, 0, 1.7), helm, -.28, 1.1, 0, C); CY(.15, .15, .015, helm, -.26, 1.1, 0, C, 'y', 18); for (const z of [-.2, .2]) { const o = V(.4, .09, .09, vest, -.1, .76, z, C, .03); o.rotation.z = -.1; } { const w = new THREE.TorusGeometry(.17, .018, 6, 20); w.rotateY(Math.PI / 2); const o = add(w, dark, .14, .74, 0, C); o.rotation.z = .5; } CY(.03, .04, .4, dark, .22, .56, 0, C, 'y', 10);
      V(.5, .07, .5, dark, -.2, 1.66, 0, C); this.beacon = CY(.06, .07, .14, red, -.45, 1.77, 0, C, 'y', 14); }

    // ---- リフトアーム（左右の板、中央のリンク）----
    const A = this.arm = new THREE.Group(); F.add(A); A.position.set(PIV.x, PIV.y, 0);
    for (const s of [-1, 1]) { EX([[-.18, -.14], [.2, -.2], [1.2, -.08], [2.1, -.12], [2.9, -.3], [ARM + .1, -.2], [ARM + .16, 0], [ARM + .06, .15], [2.75, .22], [2.0, .42], [1.2, .42], [.2, .2], [-.18, .14]], .16, paint, A, .02, s * .66); CY(.15, .15, .26, steel, ARM, 0, s * .66, A, 'z', 16); CY(.12, .12, .24, dark, 1.45, .06, s * .66, A, 'z', 14); }
    CY(.17, .17, 1.4, dark, 1.55, .2, 0, A, 'z', 18); EX([[1.35, .05], [1.75, .05], [1.68, .52], [1.42, .52]], .3, paint, A, .03); CY(.09, .09, 1.5, steel, 0, 0, 0, A, 'z', 14);
    const K0 = this.crank = new THREE.Group(); F.add(K0); for (const s of [-1, 1]) EX([[-.13, -.8], [.13, -.8], [.17, 0], [.13, .78], [-.13, .78], [-.17, 0]], .07, paint, K0, .012, s * .13); CY(.09, .09, .44, steel, 0, .7, 0, K0, 'z', 12); CY(.09, .09, .44, steel, 0, -.7, 0, K0, 'z', 12); CY(.12, .12, .42, dark, 0, 0, 0, K0, 'z', 14);

    // ---- バケット（厚板、下の刃、爪、背中の補強）----
    const K = this.bucket = new THREE.Group(); F.add(K); const P = LOADER.pts, B = LOADER, W = B.hw * 2;
    { const s = new THREE.Shape([...P, ...P.slice().reverse().map((p, i) => { const k = P.length - 1 - i, a = Math.max(0, k - 1), b = Math.min(P.length - 2, k), m = [B.nx[a] + B.nx[b], B.ny[a] + B.ny[b]], l = Math.hypot(...m); return [p[0] - m[0] / l * .07, p[1] - m[1] / l * .07]; })].map(q => new THREE.Vector2(q[0], q[1]))), g = new THREE.ExtrudeGeometry(s, { depth: W, bevelEnabled: false }); g.translate(0, 0, -W / 2); add(g, worn, 0, 0, 0, K); }
    for (const s of [-1, 1]) { EX([...P.slice(0, 6), [1.24, .72]], .07, worn, K, .01, s * (B.hw + .025)); EX([[2.09, -.46], [2.03, -.2], [1.2, .86], [.72, 1.4], [.6, 1.32], [1.1, .7], [1.78, -.28], [1.7, -.46]], .08, steel, K, .012, s * (B.hw + .06)); }
    { const e = V(.5, .07, W + .2, steel, 1.9, -.445, 0, K, .02); e.rotation.z = -.02; } for (let i = 0; i < 9; i++) { const z = -W / 2 + .14 + i * (W - .28) / 8; V(.3, .13, .19, dark, 2.02, -.41, z, K, .03); const c = new THREE.CylinderGeometry(.03, .11, .34, 4, 1); c.rotateY(Math.PI / 4); c.rotateZ(-Math.PI / 2); c.scale(1, .7, 1); add(c, steel, 2.28, -.42, z, K); }
    for (let k = 1; k < 5; k++) for (const z of [-1.55, -.95, .95, 1.55]) { const o = V(B.len[k] * .94, .06, .12, steel, (P[k][0] + P[k + 1][0]) / 2 - B.nx[k] * .1, (P[k][1] + P[k + 1][1]) / 2 - B.ny[k] * .1, z, K, .014); o.rotation.z = Math.atan2(B.ty[k], B.tx[k]); }
    V(.16, .12, W + .1, steel, .7, 1.4, 0, K, .02); for (const s of [-1, 1]) { EX([[-.3, -.16], [.12, -.3], [.0, .5], [-.2, .5], [-.24, .14]], .07, dark, K, .012, s * .5); EX([[-.3, -.16], [.12, -.3], [.0, .5], [-.2, .5], [-.24, .14]], .07, dark, K, .012, s * .82); EX([[-.42, .5], [-.1, .4], [.06, .92], [-.2, .84]], .07, dark, K, .012, s * .14); } CY(.1, .1, 1.8, steel, 0, 0, 0, K, 'z', 14);
    // ---- 油圧 ----
    this.cLift = [cyl(.12, F), cyl(.12, F)]; this.cTilt = cyl(.13, F); this.link = V(1, .16, .2, dark, 0, 0, 0, F, .02);
    const cy = [...this.cLift, this.cTilt].map(c => c.g); this.root.updateMatrixWorld(true); R.attach(this.beacon);
    mergeStatic(A); mergeStatic(K0); mergeStatic(K); mergeStatic(F, [A, K0, K, ...cy, this.link, this.wheels[0], this.wheels[1]]); mergeStatic(R, [this.beacon, this.wheels[2], this.wheels[3]]);
  }

  updateModel(time) {
    { const sl = this.sl || [0, 0]; this.root.position.set(this.x, this.bob + (this.gy || 0), this.z); this.root.rotation.set(this.tilt[0] + sl[0], 0, this.tilt[1] + sl[1]); } this.front.rotation.y = this.yaw; this.rear.rotation.y = this.yaw - this.art; { const c = Math.cos(this.yaw), s = Math.sin(this.yaw); this.rear.position.set(-.15 * c, 0, .15 * s); }
    this.wheels.forEach((w, i) => { w.rotation.z = -this.spin[i & 1]; });
    const r = this.r, y = this.y, a = Math.atan2(y - PIV.y, r - PIV.x); this.arm.rotation.z = a; this.bucket.position.set(r, y, 0); this.bucket.rotation.z = -this.c;
    const on = (t, ox, oy, px, py) => [ox + px * Math.cos(t) - py * Math.sin(t), oy + px * Math.sin(t) + py * Math.cos(t)];
    const m = on(a, PIV.x, PIV.y, 1.45, .06); for (let i = 0; i < 2; i++) setCyl(this.cLift[i], .95, 1.12, m[0], m[1], i ? .66 : -.66, .78);
    // 中央のリンク: 塔 → シリンダー → てこ → バケットの背中
    const k = on(a, PIV.x, PIV.y, 1.55, .5), h = on(-this.c, r, y, -.2, .72), j = circ(k[0], k[1], .7, h[0], h[1], 1.25), e = Math.atan2(j[1] - k[1], j[0] - k[0]) + Math.PI / 2; this.crank.position.set(k[0], k[1], 0); this.crank.rotation.z = e;
    const q = on(e, k[0], k[1], 0, .7); setCyl(this.cTilt, .62, 2.62, q[0], q[1], 0, .8);
    this.link.position.set((j[0] + h[0]) / 2, (j[1] + h[1]) / 2, 0); this.link.scale.x = Math.hypot(h[0] - j[0], h[1] - j[1]); this.link.rotation.z = Math.atan2(h[1] - j[1], h[0] - j[0]);
    this.beacon.visible = !this.on || (time * 2.2 % 1) < .5;
  }
}
