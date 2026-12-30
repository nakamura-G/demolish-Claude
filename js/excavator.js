// ショベルカー。見た目のモデル、関節(IK)、足回り、バケットの動きをまとめる。
import * as THREE from 'three';
import { giantDeck } from './giant.js';
import { mergeStatic } from './looks.js';
import { chamfer, kit, setCyl, circ } from './kit.js';
import { BUCKET, scaleBucket, makePose, finishPose, copyPose } from './physics.js';

// 関節の計算はすべて「中型機の寸法」で行い、世界に出す時に K 倍する（ミニも超大型も同じ動きのまま大きさが変わる）
const FOOT = { x: 0.35, y: 1.75 };          // ブームの付け根（旋回体基準）
const CLOSED = 1.46, DUMP = -1.5;
const CARRY_Y = 3.95, LOW = 1.91;

const TIPS = [...BUCKET.pts, [-.66, -1.92]];   // バケットの断面の角と、爪の先
const HITS = [];
const clamp = (v, a, b) => v < a ? a : v > b ? b : v;
const wrap = a => { while (a > Math.PI) a -= 2 * Math.PI; while (a < -Math.PI) a += 2 * Math.PI; return a; };

export class Excavator {
  // o: { id, size(実寸の倍率), l1, l2(ブームとアームの長さ), paint, speed, wide(バケットの幅) }
  constructor(mats, o = {}) {
    this.kind = 'exc'; this.id = 1; this.o = o; this.L1 = o.l1 || 5.35; this.L2 = o.l2 || 3.05; this.reachU = { min: 3.35, max: this.L1 + this.L2 - .25 };
    this.root = new THREE.Group(); this.buildModel(o.paint ? { ...mats, paint: o.paint } : mats);
    this.pose = makePose(); this.prev = makePose(); this.setScale(1); this.reset(0, 3.2);
  }
  // 世界での大きさを決める（敷地の縮尺が変わるたびに呼ぶ）
  setScale(K) {
    this.K = K; this.B = scaleBucket(BUCKET, K, this.o.wide || 1); this.hx = 2.2 * K; this.hz = 1.42 * K; this.body = [[0, 2.0 * K]]; this.clear = 2.9 * K; this.reach = this.reachU.max * K; this.top = this.o.speed * Math.pow(K, .55); this.tips = TIPS.map(p => [p[0] * K, p[1] * K]); this.arrive = 4.7 * K; this.root.scale.setScalar(K); this.view = 15 + 18 * K;
  }

  reset(x, z) {
    this.x = x; this.z = z; this.track = Math.PI / 2; this.vel = 0; this.turn = 0; this.vx = 0; this.vz = 0; this.held = false; this.settle = 0;
    this.r = 6.2; this.yaw = Math.PI / 2; this.y = 3.2; this.c = 0;
    this.vr = 0; this.vyaw = 0; this.vy = 0; this.vc = 0;
    this.mode = 'open'; this.modeT = 0; this.stage = 1; this.bite = 0; this.behind = 1.15; this.loadN = 0; this.biting = false; this.curling = false; this.sided = false;
    this.target = null; this.planted = false; this.path = []; this.cd = 0; this.hitR = 0; this.capT = 0; this.capR = 0; this.face = null; this.load = 0; this.drag = 0; this.hitSlow = 0;
    this.trackPos = [0, 0]; this.bob = 0; this.tilt = [0, 0]; this.speed = 0; this.moving = false; this.blocked = 0;
    this.syncPose(); copyPose(this.prev, this.pose);
    this.updateModel(0);
  }

  syncPose() {
    const P = this.pose;
    P.yaw = this.yaw; P.c = this.c;
    const R = this.r * this.K; P.x = this.x + Math.cos(this.yaw) * R; P.z = this.z - Math.sin(this.yaw) * R; P.y = this.y * this.K;
    finishPose(P);
  }

  scoop() { if (this.mode === 'open') { this.mode = 'closed'; this.modeT = 0; this.stage = this.y < LOW + 1.2 ? 0 : 1; this.bite = 0; } }
  dump() { if (this.mode === 'closed') { this.mode = 'dump'; this.modeT = 0; } }

  // 1/60秒。input: { stick:{x,y}（x=右, y=手前）, target:{x,y,z,kind}|null }
  update(dt, input, env) {
    copyPose(this.prev, this.pose);
    this.modeT += dt; this.cd -= dt;
    if (this.mode === 'dump' && this.modeT > 1.7) { this.mode = 'open'; this.modeT = 0; this.hold = null; }
    if (this.mode !== 'open') this.path.length = 0; const dig = this.path.length > 0, t = dig ? this.path[0] : input.target;

    // --- 走行。倒した向きへ、そのまますぐ動く。履帯の向きは近いほう（前か後ろ）へ追いつかせるだけで、腕は回さない ---
    const m = Math.hypot(input.move.x, input.move.z), top = this.top / (1 + this.drag * .5), k = 26 * dt, K = this.K;
    this.vx += clamp(input.move.x * top - this.vx, -k, k); this.vz += clamp(input.move.z * top - this.vz, -k, k);
    let tn = 0; if (m > .12) { let da = wrap(Math.atan2(-input.move.z, input.move.x) - this.track); if (da > Math.PI / 2) da -= Math.PI; else if (da < -Math.PI / 2) da += Math.PI; tn = clamp(da * 14, -6, 6); }
    this.turn = tn; this.track = wrap(this.track + tn * dt);
    const px = this.x, pz = this.z;
    this.x += this.vx * dt; this.z += this.vz * dt; env.blockChassis(this);
    const gx = (this.x - px) / dt, gz = (this.z - pz) / dt; this.vel = Math.hypot(gx, gz); if (this.vel < Math.hypot(this.vx, this.vz) * .5) { this.vx = gx; this.vz = gz; }
    this.moving = this.vel > .05 || Math.abs(tn) > .02;
    const go = gx * Math.cos(this.track) - gz * Math.sin(this.track); this.trackPos[0] += (go / K - tn * 1.15) * dt; this.trackPos[1] += (go / K + tn * 1.15) * dt;

    // --- 腕の目標 ---
    // 決まり: 指を動かしていない間(t なし)は、腕も手首も動かさない。勝手に動くのは「すくう」「投入」を押した時だけ
    let tr = this.r, tyaw = this.yaw, ty = this.y, tc = t ? 0 : this.c, rise = 1;
    const closed = this.mode !== 'open', hop = env.hopperDist(this.pose.x, this.pose.z) / K;
    if (this.mode === 'closed') tc = CLOSED; else if (this.mode === 'dump') tc = DUMP + (this.modeT > 1 ? Math.sin(this.modeT * 22) * .06 : 0);   // 静かに傾けてあける（振り飛ばさない）
    this.biting = false; this.curling = false;
    if (this.mode === 'closed' && this.stage === 0) {
      // すくう: 刃を寝かせて手前へ引き込み、いっぱいになるか引ききったら手首を返す
      this.bite += Math.max(0, -this.vr) * dt;
      this.biting = true; tc = 0; ty = LOW - .05;   // 刃先は地面につけたまま（先に寝かせると小さい瓦礫が下を抜ける）
      tr = this.r - .6; rise = .8;
      if (this.bite > 2.6 || this.modeT > .95 || (this.loadN > this.B.cap && this.bite > .8)) { this.stage = 1; this.modeT = 0; }
    } else if (t && t.kind === 'arm') {   // 指で動かしている: 指の動きがそのまま腕の動き
      tyaw = this.yaw + wrap(t.yaw - this.yaw); tr = t.r; ty = closed ? CARRY_Y : t.y; this.planted = !closed && this.y < LOW + .5; if (!closed) { tc = t.m === 'pull' && this.y > LOW + 1 ? .55 : 0; if (t.m === 'push' && ty > 5) { const m = this.L1 + this.L2 - .06, top = FOOT.y + Math.sqrt(Math.max(0, m * m - (this.r + .8 - FOOT.x) ** 2)); if (this.y < Math.min(ty, top) - 1.2) tr = Math.min(tr, this.r + .35); } }   // 高い建物へ伸ばす時は、届く弧に沿って上から
    } else if (t) {
      const ex = (t.x - this.x) / K, ez = (t.z - this.z) / K, d = Math.hypot(ex, ez), REACH = this.reachU;
      if (d > .5) tyaw = this.yaw + wrap(Math.atan2(-ez, ex) - this.yaw);
      if (t.kind === 'cell') {
        // なぞった道すじ(path)をバケットが追いかける。引く時は深く食い込ませ、手首を巻き込む。押し出す時は面から離して通す
        this.planted = false; const H = this.stance(d, t.y / K), pull = t.m === 'pull'; tr = H.r + (pull ? .9 : t.m === 'push' ? -.45 : dig ? .2 : 0); ty = H.y; if (!closed) tc = H.c + (pull ? .65 : 0); if (!dig && !t.m) [tr, ty] = this.around(d - H.ext, tr, ty); this.want = [tyaw, Math.min(tr, REACH.max), ty];
      }
      else if (closed) { tr = d; ty = CARRY_Y; }
      else {
        // 地面: 手前に引くと刃を下ろして掻き集め、押し出す時は浮かせて瓦礫を越える
        tr = d; if (t.m === 'pull') ty = LOW; else if (t.m === 'push') ty = LOW + 1.4; else ty = this.y < LOW + .7 ? LOW : Math.min(this.y, 3);
        this.planted = this.y < LOW + .5;
        if (t.kind === 'hopper') ty = 3.4;
      }
    } else {
      this.planted = this.mode === 'open' && this.y < LOW + .22;
      if (this.mode === 'closed') ty = CARRY_Y;
      else if (this.mode === 'dump') { ty = Math.max(this.y, CARRY_Y); }
    }
    if (this.sided) this.sideT = .5; else this.sideT = Math.max(0, (this.sideT || 0) - dt);
    if (this.mode === 'closed' && this.sideT > 0) { this.stage = 1; ty = CARRY_Y; tr = Math.min(tr, this.r); }   // 破砕機の横腹に当たったら、まず真上へ逃がす
    else if (this.mode === 'closed' && this.stage === 1) { if (this.c < 1.05) { this.curling = true; ty = Math.min(this.y, LOW - .1 - .35 * Math.sin(this.c)); tr = Math.max(this.r - .9, 3.4); } else tr = Math.max(tr, 4.4); }   // 返しながらも手前へ押し込み、口の前の分まで乗せる
    if (t && this.mode === 'open' && hop < .9 && this.y > 2.2) ty = Math.max(ty, 4.2);
    // 抱えて旋回する間は腕をたたみ、こぼれにくくする
    if (this.mode === 'closed' && this.stage === 1 && Math.abs(tyaw - this.yaw) > .7) tr = Math.min(tr, 5.6);
    if (this.capT > 0) { this.capT -= dt; if (t || closed) tr = Math.min(tr, this.capR); }
    tr = clamp(tr, this.reachU.min, this.reachU.max);

    // --- 動かす（目標へ素早く、荷が重いほど少し鈍く）---
    const slow = dig ? 1 : 1 / (1 + this.drag * .9);   // 建物を削る時は、足元の瓦礫で鈍らせない
    const user = !!t && !!t.m, w = dig || user && t.kind === 'cell' ? 24 : user ? 17 : 10.5 * (0.55 + .45 * slow);
    const spring = (v, e, max, acc) => { const wantV = clamp(e * w, -max, max); return v + clamp(wantV - v, -acc * dt, acc * dt); };
    this.vyaw = spring(this.vyaw, tyaw - this.yaw, (closed ? (this.held ? Math.min(2.9, 16 / this.r) : Math.min(2.2, 10.5 / this.r)) : (dig || user ? Math.min(6.5, 38 / this.r) * (.5 + .5 * slow) : Math.min(2.5, 14 / this.r) * (.6 + .4 * slow))) * rise, closed ? (this.held ? 11 : 6.5) : dig || user ? 70 : t ? 13 : 90);
    this.vr = spring(this.vr, tr - this.r, (closed ? 5 : dig ? 17 : user ? 15 * (.4 + .6 * slow) * (t.kind === 'arm' ? (this.reachU.max - this.reachU.min) / 4.8 : 1) : 9 * (.5 + .5 * slow)) * rise, closed ? 16 : dig || user || !t ? 200 : 60);
    this.vy = spring(this.vy, ty - this.y, dig || user ? (t.kind === 'arm' && ty - this.y > 2 ? 36 : 22) : 7.5, dig || user || (!t && this.mode === 'open') ? 220 : 50);
    const cw = this.biting ? 1.6 : this.curling ? 6.5 : this.mode === 'dump' ? 3.4 : this.mode === 'closed' ? 3.4 * (.7 + .3 * slow) : dig ? 8 : 4.2;
    this.vc += clamp(clamp((tc - this.c) * (dig ? 16 : 9), -cw, cw) - this.vc, -(dig || (!t && this.mode === 'open') ? 90 : 30) * dt, (dig || (!t && this.mode === 'open') ? 90 : 30) * dt);

    if (t && t.kind === 'arm') { const h = 1 - .4 * Math.min(1, this.crush || 0); this.vyaw *= h; this.vr *= h; } this.crush = Math.max(0, (this.crush || 0) - dt * 7);   // 壊している手応えの分だけ、少し重くなる
    // 抱えて落ち着いたら荷を固定してよい、という合図
    this.settle = this.mode === 'closed' && this.stage === 1 && this.c > 1.38 ? this.settle + dt : 0;
    const old = [this.yaw, this.r, this.y, this.c];
    this.yaw += this.vyaw * dt; this.r += this.vr * dt; this.y += this.vy * dt; this.c += this.vc * dt;
    this.limit(); this.syncPose();
    if (this.sided = false) { this.yaw = old[0]; this.r = old[1]; this.vyaw *= .2; this.vr *= .2; this.y = Math.max(this.y, old[2]); this.limit(); this.syncPose(); }

    // --- 建物にぶつかる。腕もバケットも通り抜けず、外側に少しだけ食い込む ---
    this.blocked *= .85; HITS.length = 0; let hit = 0;
    if (t && t.kind === 'arm') { if (env.solid(this, HITS)) this.crush = Math.min(1, this.crush + env.smash(this, HITS, t.m) * .05); }   // 止められない。触れた所が壊れる
    else if (env.solid(this, HITS)) {
      const want = [this.yaw, this.r, this.y, this.c]; [this.yaw, this.r, this.y, this.c] = old; this.syncPose();
      let n0 = env.solid(this, null);
      if (n0 && Math.hypot(this.x - px, this.z - pz) > 1e-5) {   // 走って押しつけた: 腕は動かさず、車体のほうが止まる（面に沿っては進める）
        const nx = this.x, nz = this.z; for (const [X, Z] of [[nx, pz], [px, nz], [px, pz]]) { this.x = X; this.z = Z; this.syncPose(); n0 = env.solid(this, null); if (!n0) break; }
        if (this.x === px) this.vx = 0; if (this.z === pz) this.vz = 0; this.vel = Math.hypot(this.vx, this.vz);
      }
      if (n0 && t) { this.r = want[1] = Math.max(2.9, this.r - .12); this.syncPose(); n0 = env.solid(this, null); }   // もし埋まっていたら、動かした時に手前へ抜く
      // 動きを1つずつ試し、当たる動きだけを止める（面に沿っては滑る）
      const KEY = ['yaw', 'r', 'y', 'c'], V = ['vyaw', 'vr', 'vy', 'vc'];
      for (const k of [1, 2, 3, 0]) { const was = this[KEY[k]]; if (k === 1 && n0 && want[1] > was) continue; this[KEY[k]] = want[k]; if (k === 1 || k === 2) this.limit(); this.syncPose(); const n = env.solid(this, null); if (n > n0) { this[KEY[k]] = was; this[V[k]] *= -.1; hit |= 1 << k; } else n0 = n; }
      this.syncPose(); this.blocked = Math.max(this.blocked, .6);
      if (t && !dig && hit & 2) { this.capR = this.r; this.capT = .3; }
      if (t && !dig && hit & 4 && ty > this.y + .1) { this.capR = this.r - .7; this.capT = .15; }   // 上がりたいのに床の下で引っかかった: 手前へ抜いてから上げる
      if ((t || closed) && hit & 1 && !dig) { if (this.r > 3.7) { this.capR = this.r - .7; this.capT = .3; } else this.vy = Math.max(this.vy, 2.5); }   // 旋回が引っかかったら、腕をたたんでから回す
    }
    if (dig) {   // なぞった点に着いたら（または途中で当たったら）、そこをひとすくい
      const W = this.want, e = Math.hypot(wrap(W[0] - this.yaw) * this.r, W[1] - this.r, W[2] - this.y); if (hit || this.speed < 1.5) t.t += dt;
      const near = hit && HITS.some(k => env.cells.state[k] === 1 && Math.hypot(env.cells.x[k] - t.x, env.cells.y[k] - t.y, env.cells.z[k] - t.z) < 1.9 * K);
      if (e < .6 + this.path.length * .06 || near) { env.scoop(this, t.x, t.y, t.z, t.m); this.path.shift(); }
      else if (t.t > .3) this.path.shift();
      else if (hit && this.cd <= 0) { env.clearWay(this, HITS, t); this.cd = .06; }   // 手前の物が邪魔をしている: 触れている所を削って通る
    }
    const P = this.pose, Q = this.prev;
    this.speed = Math.hypot(P.x - Q.x, P.y - Q.y, P.z - Q.z) / dt / Math.sqrt(K) + Math.abs(P.c - Q.c) / dt * .7;
  }

  limit() {
    const { L1, L2 } = this; this.r = clamp(this.r, 2.9, this.reachU.max);
    // 地面にめり込まない
    let low = 1e9; const c = Math.cos(this.c), s = Math.sin(this.c);
    for (const p of BUCKET.pts) low = Math.min(low, -p[0] * s + p[1] * c);
    if (this.y + low < .035) { this.y = .035 - low; if (this.vy < 0) this.vy = 0; }
    // 腕の長さの範囲に収める
    const ex = this.r - FOOT.x, ey = this.y - FOOT.y, d = Math.hypot(ex, ey), m = L1 + L2 - .06;
    if (d > m) { this.y = FOOT.y + Math.sign(ey) * Math.sqrt(Math.max(0, m * m - ex * ex)); if (ex > m) this.r = FOOT.x + m; if (this.vy > 0) this.vy = 0; }
  }

  solveIK() {
    const { L1, L2 } = this, ex = this.r - FOOT.x, ey = this.y - FOOT.y, d = Math.min(Math.hypot(ex, ey), L1 + L2 - .02);
    const a = Math.atan2(ey, ex) + Math.acos(clamp((L1 * L1 + d * d - L2 * L2) / (2 * L1 * d), -1, 1));
    const kx = FOOT.x + Math.cos(a) * L1, ky = FOOT.y + Math.sin(a) * L1;
    return { a, kx, ky, b: Math.atan2(this.y - ky, this.r - kx) };
  }
  // 腕に沿った点（建物との当たり用）
  armPoints(out) {
    const k = this.solveIK(), K = this.K, c = Math.cos(this.yaw) * K, s = Math.sin(this.yaw) * K;
    const add = (r, y) => out.push([this.x + c * r, y * K, this.z - s * r]);
    for (let i = 1; i <= 6; i++) { const t = .25 + i / 6 * .75, bend = Math.sin(t * Math.PI) * .7; add(FOOT.x + (k.kx - FOOT.x) * t - Math.sin(k.a) * bend, FOOT.y + (k.ky - FOOT.y) * t + Math.cos(k.a) * bend); }
    for (let i = 1; i <= 4; i++) { const t = i / 5; add(k.kx + (this.r - k.kx) * t, k.ky + (this.y - k.ky) * t); }
    return out;
  }

  // 距離Dにある高さhの面へ、刃先を当てる時の腕の形。近い時はバケットを巻いて背中側で叩く
  stance(D, h) {
    const { L1, L2 } = this, REACH = this.reachU;
    const near = D - 3.2, c = near > 1.5 ? -1.5 : clamp(1.35 - (near - .1) * 1.05, -.1, 1.35), cc = Math.cos(c), s = Math.sin(c); let ext = 0, at = 0;
    for (const p of TIPS) { const a = p[0] * cc + p[1] * s; if (a > ext) { ext = a; at = -p[0] * s + p[1] * cc; } }
    const r = Math.max(REACH.min - .3, D - ext), m = L1 + L2 - .1, top = FOOT.y + Math.sqrt(Math.max(1, m * m - (r - FOOT.x) ** 2)) - .1; return { r, c, ext, top: top + at - .1, y: clamp(h - at + .1, .7, top) };
  }
  // 高さが大きく違う所を狙う時は、いったん手前へ引き、高さを合わせてから当てる
  around(d, tr, ty) {
    if (Math.abs(ty - this.y) < (this.away ? .5 : 1.6)) { this.away = false; return [tr, ty]; }
    this.away = true; const out = Math.max(this.reachU.min, d - 1.0); return [Math.min(out, tr), this.r > out + .6 ? this.y : ty];
  }
  // 刃先の位置
  tip() { const P = this.pose, p = this.tips[6], a = p[0] * P.cc + p[1] * P.sc; return [P.x + a * P.dx, P.y - p[0] * P.sc + p[1] * P.cc, P.z + a * P.dz]; }

  // ================= 見た目 =================
  buildModel(M) {
    const { L1, L2 } = this, q1 = L1 / 5.35, q2 = L2 / 3.05, X1 = p => p.map(v => [v[0] * q1, ...v.slice(1)]), X2 = p => p.map(v => [v[0] > 0 ? v[0] * q2 : v[0], ...v.slice(1)]);
    const { add, V, CY, EX, tube, bolt, tag, cyl } = kit(M, this.root);
    const { paint, dark, steel, chrome, glass, rubber, lamp, red, decal, hazard, worn, track, warn, seat, vest, helm } = M;

    // ---- 足回り ----
    const U = this.under = new THREE.Group(); this.root.add(U);
    EX([[-1.05, .52], [1.05, .52], [.85, .92], [-.85, .92]], 1.5, dark, U, .05);
    for (const s of [-1, 1]) for (const t of [-1, 1]) { const o = V(1.3, .26, .5, dark, t * .72, .66, s * .72, U); o.rotation.y = -s * t * .55; }
    CY(.95, 1.02, .2, dark, 0, .98, 0, U, 'y', 32); CY(1.06, 1.06, .05, steel, 0, .92, 0, U, 'y', 32);
    this.shoeGeo = [shoeGeo(), shoeGeo(true)]; this.shoes = new THREE.InstancedMesh(this.shoeGeo[0], track, 88); this.shoes.castShadow = this.shoes.receiveShadow = true; this.shoes.frustumCulled = false; U.add(this.shoes);
    for (const s of [-1, 1]) {
      const z = s * 1.14;
      EX([[-1.62, .3], [1.62, .3], [1.86, .46], [1.6, .7], [1.0, .76], [-1.0, .76], [-1.6, .7], [-1.86, .46]], .34, dark, U, .03, z); V(2.3, .1, .4, paint, 0, .6, z, U);
      // 起動輪（歯つき）と遊動輪
      const sp = CY(.33, .33, .3, steel, -1.72, .47, z, U, 'z', 22); for (let i = 0; i < 11; i++) { const a = i / 11 * 6.283, o = V(.12, .1, .12, steel, Math.cos(a) * .36, Math.sin(a) * .36, 0, sp, .02); o.rotation.z = a; }
      CY(.17, .17, .42, dark, -1.72, .47, z, U, 'z', 16); for (let i = 0; i < 8; i++) { const a = i / 8 * 6.283; bolt(-1.72 + Math.cos(a) * .12, .47 + Math.sin(a) * .12, z + s * .215, U); }
      CY(.35, .35, .24, steel, 1.72, .47, z, U, 'z', 24); CY(.2, .2, .34, dark, 1.72, .47, z, U, 'z', 16);
      for (let i = 0; i < 7; i++) { CY(.12, .12, .4, steel, -1.23 + i * .41, .22, z, U, 'z', 14); CY(.055, .055, .46, dark, -1.23 + i * .41, .22, z, U, 'z', 8); }
      for (let i = 0; i < 2; i++) CY(.075, .075, .4, steel, -.6 + i * 1.2, .82, z, U, 'z', 12);
      V(1.5, .06, .1, dark, 0, .1, z + s * .2, U);
    }

    // ---- 旋回体 ----
    const H = this.house = new THREE.Group(); this.root.add(H);
    V(3.55, .2, 2.62, dark, -.45, 1.2, 0, H, .04); V(3.0, .1, 2.3, dark, -.4, 1.07, 0, H);
    // カウンターウェイト（鋳物の丸み）
    { const pts = []; for (let i = 0; i <= 12; i++) { const a = Math.PI / 2 + i / 12 * Math.PI; pts.push([-1.75 + Math.cos(a) * .86, Math.sin(a) * 1.31]); } const s = new THREE.Shape([[-1.55, -1.31], [-1.55, 1.31], ...pts].map(q => new THREE.Vector2(q[0], q[1]))); const g = new THREE.ExtrudeGeometry(s, { depth: .8, bevelEnabled: true, bevelThickness: .09, bevelSize: .09, bevelOffset: -.09, bevelSegments: 4, curveSegments: 8 }); g.rotateX(-Math.PI / 2); add(g, paint, 0, 1.24, 0, H); }
    tag(1.35, .4, decal, -2.625, 1.72, 0, -Math.PI / 2, H); for (const z of [-.55, .55]) { CY(.055, .055, .1, dark, -2.0, 2.26, z, H, 'y', 10); tube([[-2.1, 2.24, z], [-2.0, 2.36, z], [-1.9, 2.24, z]], .025, steel, H, 8); }
    { const o = V(.03, .11, 1.5, hazard, -2.6, 1.34, 0, H, .004); o.castShadow = false; }
    for (const z of [-.95, .95]) CY(.05, .05, .02, red, -2.37, 1.95, z, H, 'x', 12);
    // エンジンフード: 天板、側面の扉、網、取っ手、ちょうつがい
    EX([[-1.55, 1.3], [.05, 1.3], [.05, 2.0], [-.18, 2.2], [-1.55, 2.2]], 1.72, paint, H, .05, .43);
    V(1.18, .04, 1.05, paint, -.86, 2.225, .43, H); V(.62, .05, .7, dark, -1.0, 2.25, .5, H); for (let i = 0; i < 9; i++) V(.035, .02, .62, steel, -1.26 + i * .065, 2.285, .5, H, .004);
    for (let k = 0; k < 2; k++) { const x = -1.17 + k * .74; V(.68, .66, .025, paint, x, 1.72, 1.3, H, .012); V(.4, .3, .02, dark, x, 1.8, 1.315, H, .004); for (let i = 0; i < 7; i++) { const o = V(.38, .025, .03, dark, x, 1.68 + i * .04, 1.325, H, .004); o.rotation.x = .5; } V(.1, .03, .04, steel, x + .24, 1.5, 1.325, H, .008); for (const y of [1.5, 1.95]) CY(.018, .018, .07, dark, x - .33, y, 1.32, H, 'y', 6); }
    tag(.26, .26, warn, -.16, 1.62, 1.297, 0, H);
    CY(.075, .075, .42, dark, -.42, 2.42, .95, H, 'y', 14); { const o = CY(.055, .055, .3, steel, -.42, 2.74, .95, H, 'y', 14); o.rotation.z = .25; } CY(.17, .17, .24, dark, -.5, 2.34, .02, H, 'y', 16); CY(.19, .19, .05, dark, -.5, 2.48, .02, H, 'y', 16);
    // 右前: 燃料タンク、工具箱、踏み段
    V(1.2, .62, .66, paint, .72, 1.62, .96, H, .05); V(.52, .4, .5, paint, 1.46, 1.42, .98, H, .04); V(1.1, .025, .56, dark, .7, 1.95, .96, H, .006); for (let i = 0; i < 6; i++) V(1.0, .012, .02, steel, .7, 1.968, .74 + i * .09, H, .002); CY(.07, .07, .07, dark, .3, 1.98, .78, H, 'y', 12); V(.3, .04, .34, dark, 1.5, 1.64, .98, H, .008); V(.3, .04, .3, dark, 1.6, 1.24, .98, H, .008);
    for (const [x, y] of [[.2, 1.42], [1.24, 1.42], [.2, 1.84], [1.24, 1.84]]) bolt(x, y, 1.295, H);
    const rail = p => tube(p, .021, dark, H, 26, .08);
    rail([[1.62, 1.5, 1.2], [1.62, 2.3, 1.2], [1.5, 2.46, 1.2], [.3, 2.46, 1.2], [.18, 2.34, 1.2], [.18, 1.98, 1.2]]); rail([[1.62, 1.98, 1.2], [.18, 2.12, 1.2]]); rail([[-.1, 2.2, 1.18], [-.1, 2.6, 1.18], [-1.5, 2.6, 1.18], [-1.5, 2.2, 1.18]]); rail([[-.8, 2.2, 1.18], [-.8, 2.6, 1.18]]);
    // 旋回モーターと配管の見える中央部
    V(1.2, .5, .5, dark, .1, 1.52, -.18, H); CY(.16, .16, .45, steel, .15, 1.62, -.12, H, 'y', 14); for (let i = 0; i < 4; i++) tube([[-.2, 1.7, -.3 + i * .1], [.05, 1.95 + i * .03, -.25 + i * .09], [.3, 1.9, -.12 + i * .07]], .02, rubber, H, 10);

    // ---- 運転室 ----
    const cab = this.cab = new THREE.Group(); cab.position.set(.66, 1.3, -.84); H.add(cab);
    EX([[-.78, 0], [.8, 0], [.8, .42], [.74, .5], [-.78, .5]], .98, paint, cab, .035); EX([[-.8, 1.62], [.42, 1.62], [.5, 1.68], [.44, 1.78], [-.74, 1.78], [-.8, 1.72]], 1.0, paint, cab, .035);
    EX([[-.72, .5], [.72, .5], [.6, 1.3], [.4, 1.63], [-.72, 1.63]], .86, glass, cab, .01).castShadow = false;
    for (const s of [-1, 1]) { const z = s * .455; const bar = (x1, y1, x2, y2, w = .075) => { const l = Math.hypot(x2 - x1, y2 - y1), o = V(l, w, .07, paint, (x1 + x2) / 2, (y1 + y2) / 2, z, cab, .012); o.rotation.z = Math.atan2(y2 - y1, x2 - x1); }; bar(.76, .46, .63, 1.32); bar(.63, 1.3, .42, 1.66); bar(-.74, .46, -.74, 1.66, .12); bar(-.08, .5, -.08, 1.63, .06); bar(-.74, .52, .74, .52, .05); }
    V(.05, .05, .9, paint, .755, .49, 0, cab, .01); V(.05, .05, .9, dark, .63, 1.31, 0, cab, .01);
    V(.66, .46, .015, paint, -.4, .28, -.497, cab, .008); V(.025, .28, .05, dark, -.12, .72, -.505, cab, .008); tube([[.72, .1, -.52], [.72, .75, -.56], [.6, 1.2, -.54]], .018, dark, cab, 14, .2);   // 扉と手すり
    tube([[.77, .62, .1], [.7, .95, -.05], [.645, 1.25, -.2]], .012, dark, cab, 8); V(.02, .5, .025, dark, .74, .8, -.18, cab, .004);   // ワイパー
    V(.42, .1, .46, seat, -.3, .72, 0, cab, .04); { const o = V(.12, .62, .44, seat, -.52, 1.04, 0, cab, .05); o.rotation.z = .12; } for (const z of [-.3, .3]) { V(.36, .16, .12, dark, -.12, .72, z, cab); CY(.015, .02, .2, dark, .03, .88, z, cab, 'y', 8); CY(.028, .022, .07, seat, .03, 1.0, z, cab, 'y', 8); }
    { V(.24, .4, .36, vest, -.36, 1.0, 0, cab, .08); CY(.085, .09, .16, M.skin, -.34, 1.28, 0, cab, 'y', 12); const g = new THREE.SphereGeometry(.13, 18, 10, 0, 6.3, 0, 1.7); add(g, helm, -.34, 1.33, 0, cab); CY(.15, .15, .015, helm, -.32, 1.33, 0, cab, 'y', 18); for (const z of [-.24, .24]) { const o = V(.4, .09, .09, vest, -.16, .98, z, cab, .03); o.rotation.z = -.35; } }
    for (const z of [-.32, .32]) { V(.1, .11, .17, dark, .44, 1.85, z, cab, .02); V(.015, .08, .13, lamp, .495, 1.85, z, cab, .004); } V(.4, .06, .4, dark, -.3, 1.81, 0, cab); this.beacon = CY(.06, .07, .13, red, -.62, 1.86, .3, cab, 'y', 14); CY(.075, .08, .03, dark, -.62, 1.79, .3, cab, 'y', 14);
    { tube([[.72, .95, -.52], [.86, 1.05, -.72], [.86, 1.22, -.74]], .014, dark, cab, 8); V(.03, .26, .17, dark, .87, 1.2, -.76, cab, .012); }  // ミラー

    // ---- ブーム（箱桁。側板・当て板・ピン・配管）----
    const B = this.boom = new THREE.Group(); H.add(B); B.position.set(FOOT.x, FOOT.y, 0);
    EX([...X1([[-.22 / q1, -.16], [.1, -.24], [1.2, .02], [2.3, .42], [3.0, .4], [4.2, .1]]), [L1 + .1, -.2], [L1 + .24, 0], [L1 + .06, .2], ...X1([[4.2, .56], [2.95, 1.02], [2.2, 1.0], [1.1, .52], [0, .22], [-.22 / q1, .16]])], .54, paint, B, .03);
    const at = (dx, y) => [2.45 * q1 + dx, y];
    for (const s of [-1, 1]) {
      EX([at(-.5, .42), at(-.1, .52), at(.45, .5), at(.55, .8), at(.25, .92), at(-.25, .88), at(-.55, .66)], .03, paint, B, .006, s * .285); EX([[-.2, -.14], [.35, -.12], [.6, .16], [.0, .2], [-.2, .14]], .05, paint, B, .008, s * .29); EX([[L1 - .6, -.06], [L1 + .12, -.17], [L1 + .2, 0], [L1 + .04, .17], [L1 - .55, .28]], .04, paint, B, .008, s * .285);
      CY(.17, .17, .06, dark, 2.45 * q1, .68, s * .32, B, 'z', 18); CY(.1, .1, .08, steel, 2.45 * q1, .68, s * .335, B, 'z', 14); CY(.16, .16, .05, dark, L1, 0, s * .33, B, 'z', 18); for (let i = 0; i < 5; i++) { const a = i / 5 * 6.28; bolt(L1 + Math.cos(a) * .1, Math.sin(a) * .1, s * .36, B, 'z', .018); }
      tag(1.15, .33, decal, 3.72 * q1, .5, s * .287, s < 0 ? Math.PI : 0, B, s < 0 ? .235 / q1 : -.235 / q1);
      tube(X1([[.2, .1, s * .315], [1.2, .34, s * .315], [2.0, .72, s * .315], [2.4, .84, s * .315]]), .024, steel, B, 18);
    }
    CY(.18, .18, .78, steel, 0, 0, 0, B, 'z', 18); CY(.1, .1, .5, steel, 2.75 * q1, 1.16, 0, B, 'z', 14); for (const s of [-1, 1]) EX([at(.05, .95), at(.55, .95), at(.41, 1.26), at(.19, 1.26)].map(p => [p[0] + (q1 - 1) * .3, p[1]]), .06, paint, B, .01, s * .16);
    for (const z of [-.2, -.14, .14, .2]) tube(X1([[.05, .3, z], [1.1, .58, z], [2.15, 1.04, z], [3.0, 1.05, z], [4.2, .6, z], [4.95, .32, z]]), .021, z < 0 ? steel : rubber, B, 34);
    for (const [x, y, a] of [[.9, .5, .3], [1.8, .87, .4], [3.4, .92, -.33], [4.3, .57, -.33]]) { const o = V(.07, .05, .5, dark, x * q1, y, 0, B, .01); o.rotation.z = a; }
    for (let i = 0; i < 2; i++) tube([[L1 - .45, .32, -.16 + i * .32], [L1 + .15, .62, -.18 + i * .36], [L1 + .4, .2, -.16 + i * .32], [L1 + .2, -.25, -.14 + i * .28]], .024, rubber, B, 16);
    { V(.12, .1, .16, dark, 2.3 * q1, .34, .2, B); V(.02, .07, .12, lamp, 2.3 * q1 + .06, .34, .2, B, .004); }

    // ---- アーム ----
    const A = this.arm = new THREE.Group(); H.add(A);
    EX([[-.78, .1], [-.6, -.04], [0, -.24], [.6, -.24], [L2 + .02, -.13], [L2 + .15, 0], [L2 + .02, .14], [1.0 * q2, .34], [.2, .42], [-.6, .36], [-.8, .28]], .4, paint, A, .025);
    for (const s of [-1, 1]) { EX([[-.3, -.1], [.3, -.2], [.55, .05], [.2, .3], [-.3, .28]], .03, paint, A, .006, s * .212); EX([[L2 - .75, -.12], [L2 + .1, -.1], [L2 + .1, .1], [L2 - .7, .18]], .03, paint, A, .006, s * .21); for (const [x, y] of [[-.66, .21], [L2 - .55, .08]]) { CY(.09, .09, .05, dark, x, y, s * .235, A, 'z', 14); } }
    const br = L2 - 3.05; CY(.12, .12, .62, steel, L2, 0, 0, A, 'z', 16); CY(.08, .08, .52, steel, -.66, .2, 0, A, 'z', 14); for (const s of [-1, 1]) EX([[br + .38, .3], [br + .72, .26], [br + .62, .62], [br + .48, .62]], .05, paint, A, .01, s * .12);
    for (const z of [-.1, .1]) tube(X2([[.1, .46, z], [.9, .4, z], [1.6, .3, z]]), .02, steel, A, 12);

    // ---- バケット（厚板、補強、サイドカッター、爪）----
    const K = this.bucket = new THREE.Group(); H.add(K);
    const P = BUCKET.pts, W = BUCKET.hw * 2;
    if (this.o.grab) {   // グラップル: 回る台と、左右から閉じる爪
      CY(.34, .34, .22, steel, .3, -.02, 0, K, 'y', 20); V(.9, .2, 1.1, dark, .3, -.22, 0, K, .05); for (const s of [-1, 1]) for (const z of [-.72, -.24, .24, .72]) { const x = q => .4 + s * q; tube([[x(.15), -.25, z], [x(.78), -.55, z], [x(1.02), -1.1, z], [x(.72), -1.62, z], [x(.2), -1.86, z]], .085, worn, K, 14); tube([[x(.2), -.3, z], [x(.6), -.62, z], [x(.8), -1.1, z]], .06, dark, K, 8); }
      for (const s of [-1, 1]) { CY(.09, .09, 1.6, steel, .4 + s * .9, -.85, 0, K, 'z', 12); CY(.08, .08, 1.6, steel, .4 + s * .95, -1.25, 0, K, 'z', 12); CY(.1, .1, .6, dark, .3, -.4, s * .3, K, 'x', 12); } CY(.09, .09, .86, steel, 0, 0, 0, K, 'z', 16); CY(.08, .08, .86, steel, .46, .24, 0, K, 'z', 14); for (const s of [-1, 1]) EX([[-.15, -.1], [.66, -.1], [.6, .3], [.4, .36], [.1, .16], [-.15, .15]], .06, dark, K, .01, s * .28);
    } else {
    { const s = new THREE.Shape([...P, ...P.slice().reverse().map((p, i, a) => { const k = P.length - 1 - i, n1 = [BUCKET.nx[Math.max(0, k - 1)], BUCKET.ny[Math.max(0, k - 1)]], n2 = [BUCKET.nx[Math.min(P.length - 2, k)], BUCKET.ny[Math.min(P.length - 2, k)]], m = [n1[0] + n2[0], n1[1] + n2[1]], l = Math.hypot(...m); return [p[0] - m[0] / l * .07, p[1] - m[1] / l * .07]; })].map(q => new THREE.Vector2(q[0], q[1]))); const g = new THREE.ExtrudeGeometry(s, { depth: W, bevelEnabled: false }); g.translate(0, 0, -W / 2); add(g, worn, 0, 0, 0, K); }
    for (const s of [-1, 1]) { EX(P, .06, worn, K, .008, s * (BUCKET.hw + .02)); EX([[-.45, -1.95], [-.18, -1.9], [.1, -.2], [-.06, -.1], [-.2, -1.1]], .07, steel, K, .012, s * (BUCKET.hw + .06)); }
    for (let k = 1; k < 4; k++) for (const z of [-1.0, -.35, .35, 1.0]) { const o = V(BUCKET.len[k] * .96, .05, .1, steel, (P[k][0] + P[k + 1][0]) / 2 - BUCKET.nx[k] * .1, (P[k][1] + P[k + 1][1]) / 2 - BUCKET.ny[k] * .1, z, K, .012); o.rotation.z = Math.atan2(BUCKET.ty[k], BUCKET.tx[k]); }
    const ta = Math.atan2(P[5][1] - P[4][1], P[5][0] - P[4][0]), edge = V(.3, .07, W + .12, steel, P[5][0] + .1, P[5][1] - .0, 0, K, .015); edge.rotation.z = ta;
    for (let i = 0; i < 7; i++) { const z = -W / 2 + .12 + i * (W - .24) / 6, g = new THREE.Group(); g.position.set(P[5][0] - .02, P[5][1] - .015, z); g.rotation.z = ta; K.add(g); V(.24, .13, .17, dark, .02, 0, 0, g, .025); const c = new THREE.CylinderGeometry(.03, .1, .34, 4, 1); c.rotateY(Math.PI / 4); c.rotateZ(-Math.PI / 2); c.scale(1, .75, 1); add(c, steel, .24, 0, 0, g); }
    for (const s of [-1, 1]) for (const t of [.22, .33]) EX([[-.15, -.02], [.66, -.02], [.6, .3], [.4, .36], [.1, .16], [-.15, .15]], .05, dark, K, .01, s * t);
    CY(.09, .09, .86, steel, 0, 0, 0, K, 'z', 16); CY(.08, .08, .86, steel, .46, .24, 0, K, 'z', 14); V(.7, .06, .9, worn, .3, .02, 0, K);

    }
    if (this.o.giant) { giantDeck(M, H, U); cab.scale.setScalar(.5); cab.position.set(1.0, 1.32, -.95); }

    // ---- 油圧シリンダー ----
    this.cBoom = [cyl(.105, H), cyl(.105, H)]; this.cArm = cyl(.115, H); this.cBucket = cyl(.095, H);
    this.link1 = V(1, .09, .07, dark, 0, 0, 0, H, .01); this.link2 = V(1, .12, .34, dark, 0, 0, 0, H, .012);
    const cy = [...this.cBoom, this.cArm, this.cBucket].map(c => c.g); this.root.updateMatrixWorld(true);
    this.root.attach(this.beacon); mergeStatic(U, [this.shoes]); mergeStatic(A); mergeStatic(B); mergeStatic(K); mergeStatic(H, [B, A, K, ...cy, this.link1, this.link2]); H.attach(this.beacon);
  }

  updateModel(time) {
    const k = this.solveIK(), R = this.root;
    R.position.set(this.x, this.bob + (this.gy || 0), this.z); R.rotation.x = this.tilt[0] + (this.sl ? this.sl[0] : 0); R.rotation.z = this.tilt[1] + (this.sl ? this.sl[1] : 0);
    this.shoes.geometry = this.shoeGeo[this.far ? 1 : 0]; this.under.rotation.y = this.track; this.house.rotation.y = this.yaw;
    this.boom.rotation.z = k.a;
    this.arm.position.set(k.kx, k.ky, 0); this.arm.rotation.z = k.b;
    const TG = this.bucket; TG.position.set(this.r, this.y, 0); TG.rotation.z = -this.c;
    const on = (a, ox, oy, x, y) => [ox + x * Math.cos(a) - y * Math.sin(a), oy + x * Math.sin(a) + y * Math.cos(a)];
    const { L1, L2 } = this, q1 = L1 / 5.35, br = L2 - 3.05, m = on(k.a, FOOT.x, FOOT.y, 2.45 * q1, .68);
    setCyl(this.cBoom[0], 1.05, 1.32, m[0], m[1], .36, 1.35 * q1); setCyl(this.cBoom[1], 1.05, 1.32, m[0], m[1], -.36, 1.35 * q1);
    const a1 = on(k.a, FOOT.x, FOOT.y, 2.75 * q1 + (q1 - 1) * .3, 1.16), a2 = on(k.b, k.kx, k.ky, -.66, .22);
    setCyl(this.cArm, a1[0], a1[1], a2[0], a2[1], 0, 1.75 * q1);
    // バケットのリンク
    const rk = on(k.b, k.kx, k.ky, L2 - .55, .08), hn = on(-this.c, this.r, this.y, .46, .24);
    const j = circ(rk[0], rk[1], .62, hn[0], hn[1], .6), b1 = on(k.b, k.kx, k.ky, br + .55, .5);
    setCyl(this.cBucket, b1[0], b1[1], j[0], j[1], 0, 1.15);
    const bar = (o, p, q) => { o.position.set((p[0] + q[0]) / 2, (p[1] + q[1]) / 2, 0); o.scale.x = Math.hypot(q[0] - p[0], q[1] - p[1]); o.rotation.z = Math.atan2(q[1] - p[1], q[0] - p[0]); };
    bar(this.link1, rk, j); bar(this.link2, j, hn);
    // 履帯
    const n = 44, len = 2 * 3.44 + 2 * Math.PI * .44, o = _o;
    for (let s = 0; s < 2; s++) for (let i = 0; i < n; i++) {
      let t = ((i / n * len + this.trackPos[s]) % len + len) % len, x, y, a;
      if (t < 3.44) { x = -1.72 + t; y = .91; a = 0; }
      else if (t < 3.44 + Math.PI * .44) { const f = (t - 3.44) / .44; x = 1.72 + Math.sin(f) * .44; y = .47 + Math.cos(f) * .44; a = -f; }
      else if (t < 6.88 + Math.PI * .44) { x = 1.72 - (t - 3.44 - Math.PI * .44); y = .03; a = Math.PI; }
      else { const f = (t - 6.88 - Math.PI * .44) / .44; x = -1.72 - Math.sin(f) * .44; y = .47 - Math.cos(f) * .44; a = Math.PI - f; }
      // s=0 が旋回中心から見て左(-z)
      o.position.set(x, y, s ? 1.14 : -1.14); o.rotation.set(0, 0, a); o.updateMatrix(); this.shoes.setMatrixAt(s * n + i, o.matrix);
    }
    this.shoes.instanceMatrix.needsUpdate = true;
    this.beacon.visible = (time * 2.2 % 1) < .5;
  }
}
const _o = new THREE.Object3D();
function shoeGeo(far) {   // 三本突起の履板。far=遠くから見る時の簡単な形
  const L = []; const b = (w, h, d, x, y, z) => { const g = far ? new THREE.BoxGeometry(w, h, d) : chamfer(w, h, d, .008); g.translate(x, y, z); L.push(g); };
  b(.205, .035, .62, 0, 0, 0); for (const x of [-.07, .0, .07]) b(.022, .045, .62, x, .035, 0); if (!far) b(.13, .07, .07, 0, -.045, .1); if (!far) b(.13, .07, .07, 0, -.045, -.1);
  const P = [], N = [], I = []; let k = 0; for (const g of L) { P.push(...g.attributes.position.array); N.push(...g.attributes.normal.array); for (const i of g.index.array) I.push(i + k); k += g.attributes.position.count; }
  const r = new THREE.BufferGeometry(); r.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); r.setAttribute('normal', new THREE.Float32BufferAttribute(N, 3)); r.setIndex(I); return r;
}
