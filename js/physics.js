// 瓦礫専用の粒状物理。1個の瓦礫を球として扱い、位置ベース(PBD)で押し合い・摩擦・積み上がりを解く。
// 止まった瓦礫は眠らせ、動いているものだけを計算する。

export const S = 0.6;                       // 建物セルの一辺(m)
export const NX = 368, NY = 60, NZ = 80;    // セル格子。ふつうの敷地は横80マスだけを使い、巨大廃墟だけが横360マスまで使う（残りは空のまま）
export const OX = -24, OZ = -24;            // 格子の原点
export const LIMIT = 18.9, CORNER = 32.6;   // 隅は斜めに切る（押し込んだ瓦礫がたまって取れなくなるのを防ぐ）
//                // 瓦礫が転がる範囲。柵から離し、隅までバケットが届くようにする

const G = 0.72, GXM = 310, GZ = 68, GY = 22;  // 近傍探索用の格子
const GO = -24.5;
const MAXPAIR = 90000;

// バケットの断面。右回りの凸多角形で、最後の辺が口。u=前, v=上。
// sg: 抱える向き（+1=手前へ巻き込む / -1=後ろへ起こす）。sg*c が carry を超えると荷を抱え、dump を下回ると滑り落ちる
export function makeBucket(o) {
  const p = o.pts, n = p.length, B = { ...o, n, nx: [], ny: [], len: [], tx: [], ty: [] };
  for (let k = 0; k < n; k++) {
    const a = p[k], b = p[(k + 1) % n];
    const dx = b[0] - a[0], dy = b[1] - a[1], l = Math.hypot(dx, dy);
    B.tx.push(dx / l); B.ty.push(dy / l); B.len.push(l);
    B.nx.push(dy / l); B.ny.push(-dx / l);   // 右回りなので右手側が内側
  }
  B.rad = 0; for (const q of p) B.rad = Math.max(B.rad, Math.hypot(q[0] - B.cx, q[1] - B.cy)); B.rad += .02;
  B.reach2 = (Math.hypot(B.rad, B.hw) + .42) ** 2;
  return B;
}
// ショベルカー: 口が重機側(-u)を向く
export const BUCKET = makeBucket({ pts: [[0, 0.11], [0.63, 0.05], [1.21, -0.46], [1.3, -1.12], [0.84, -1.65], [-0.36, -1.87]], hw: 1.32, cx: 0.48, cy: -0.89, sg: 1, carry: .7, heap: .9, dump: -.1, cap: 95, up: 1.5 });
// ホイールローダー: 口が前(+u)を向く。最初の点が刃先
export const LOADER = makeBucket({ pts: [[2.05, -.43], [.36, -.45], [-.12, -.18], [-.2, .48], [.06, 1.1], [.72, 1.36]], hw: 2.1, cx: .8, cy: .33, sg: -1, carry: .25, heap: .32, dump: -.25, cap: 300, up: .45, grip: true });

// 大きさを変えたバケット（cap は入る個数の目安。破片の大きさは変わらないので体積で増える）
export const scaleBucket = (B, k, kw = 1) => makeBucket({ ...B, base: B, pts: B.pts.map(p => [p[0] * k, p[1] * k]), hw: B.hw * k * kw, cx: B.cx * k, cy: B.cy * k, up: Math.max(.45, B.up * k), guard: B.guard ? B.guard * k : 0, cap: Math.max(8, Math.round(B.cap * k ** 2.7 * kw)) });
// 押し板（底板がないので、穴の上まで押せば落ちる）。運べる量は cap でなく板の大きさで決まる
export const CART = makeBucket({ pts: [[1.12, 0], [.05, 0], [-.04, .22], [0, .62], [.12, .78]], hw: .95, cx: .48, cy: .34, sg: -1, carry: 9, heap: 9, dump: -9, cap: 10, up: .4, grip: true, bare: true });
export const BLADE = makeBucket({ pts: [[1.25, -.0], [.1, 0], [-.12, .45], [-.05, 1.05], [.22, 1.5], [.72, 2.15]], hw: 2.4, cx: .5, cy: 1, sg: -1, carry: 9, heap: 9, dump: -9, cap: 240, up: .6, grip: true, bare: true, guard: 1.3 });

export function makePose() {
  return { x: 0, y: 5, z: 0, yaw: 0, c: 0, dx: 1, dz: 0, sx: 0, sz: 1, cc: 1, sc: 0 };
}
export function finishPose(P) {
  P.dx = Math.cos(P.yaw); P.dz = -Math.sin(P.yaw);
  P.sx = Math.sin(P.yaw); P.sz = Math.cos(P.yaw);
  P.cc = Math.cos(P.c); P.sc = Math.sin(P.c);
  return P;
}
export function copyPose(a, b) {
  a.x = b.x; a.y = b.y; a.z = b.z; a.yaw = b.yaw; a.c = b.c;
  return finishPose(a);
}
// バケットの向き（四元数）
function poseQuat(P, q) { const a = Math.sin(P.yaw / 2), b = Math.cos(P.yaw / 2), s = Math.sin(-P.c / 2), c = Math.cos(P.c / 2); q[0] = a * s; q[1] = a * c; q[2] = b * s; q[3] = b * c; return q; }
const _q = [0, 0, 0, 1];

export class Debris {
  constructor(max) {
    this.max = max;
    const f = () => new Float32Array(max);
    this.x = f(); this.y = f(); this.z = f();
    this.ox = f(); this.oy = f(); this.oz = f();
    this.vx = f(); this.vy = f(); this.vz = f();
    this.wx = f(); this.wy = f(); this.wz = f();
    this.qx = f(); this.qy = f(); this.qz = f(); this.qw = f();
    this.r = f(); this.im = f(); this.mass = f(); this.value = f();
    this.shape = new Uint8Array(max); this.seed = f();
    this.alive = new Uint8Array(max); this.awake = new Uint8Array(max);
    this.still = new Uint8Array(max); this.inB = new Uint8Array(max); this.pass = new Uint8Array(max);
    this.touch = new Uint8Array(max); this.fresh = new Uint8Array(max);
    this.dirty = new Uint8Array(max);
    // held: 抱えて落ち着いた荷。バケットに固定して運び、1個ずつの計算はしない（あけるときに元へ戻す）
    this.held = new Uint8Array(max); this.hx = f(); this.hy = f(); this.hz = f(); this.hq = new Float32Array(max * 4); this.nHeld = 0; this.top = 0;
    this.loose = new Uint8Array(max);   // 支えを失って落ちる途中。隣との摩擦で宙に引っかからないようにする
    this.drive = f();   // この瞬間に重機が押している速さ
    this.hi = 0; this.count = 0; this.free = [];
    this.pa = new Int32Array(MAXPAIR); this.pb = new Int32Array(MAXPAIR); this.np = 0;
    this.cellStart = new Int32Array(GXM * GY * GZ + 1);
    this.cellItems = new Int32Array(max);
    this.cellOf = new Int32Array(max);
    this.act = new Int32Array(max); this.na = 0;
    this.eaten = [];
    // 1/60秒ごとの統計（音や重さに使う）
    this.stat = { bucketTouch: 0, bucketMove: 0, impact: 0, impactX: 0, impactZ: 0, impactY: 0, impactMass: 0, moving: 0 };
    // 瓦礫の高さ（崩落する塊がどこで砕けるかに使う）
    this.H = 60; this.HS = 0.8; this.widen(0);
  }

  // 右へ何単位広いか（ふつうの敷地は 0）
  widen(xr) { this.xr = xr; this.gxn = Math.min(GXM, 68 + Math.ceil(xr / G)); this.W = 60 + Math.ceil(xr / this.HS); this.height = new Float32Array(this.W * this.H); this.top = GY - 2; }

  clear() {
    this.alive.fill(0); this.awake.fill(0); this.held.fill(0); this.inB.fill(0); this.pass.fill(0); this.nHeld = 0; this.hi = 0; this.count = 0; this.free.length = 0;
    this.eaten.length = 0; this.height.fill(0); this.np = 0; this.na = 0;
  }

  spawn(shape, r, x, y, z, vx, vy, vz, mass, value) {
    let i;
    if (this.free.length) i = this.free.pop();
    else if (this.hi < this.max) i = this.hi++;
    else return -1;
    this.alive[i] = 1; this.awake[i] = 1; this.held[i] = 0; this.loose[i] = 0; this.seed[i] = Math.random(); this.still[i] = 0; this.inB[i] = 0; this.pass[i] = 0; this.touch[i] = 0; this.fresh[i] = 40;
    this.shape[i] = shape; this.r[i] = r; this.im[i] = 0.04 / (r * r);
    this.x[i] = this.ox[i] = x; this.y[i] = this.oy[i] = y < -.5 ? y : Math.max(r, y); this.z[i] = this.oz[i] = z;
    this.vx[i] = vx; this.vy[i] = vy; this.vz[i] = vz;
    this.wx[i] = (Math.random() - .5) * 12; this.wy[i] = (Math.random() - .5) * 8; this.wz[i] = (Math.random() - .5) * 12;
    let a = Math.random() * 2 - 1, b = Math.random() * 2 - 1, c = Math.random() * 2 - 1, d = Math.random() * 2 - 1;
    const l = Math.hypot(a, b, c, d) || 1;
    this.qx[i] = a / l; this.qy[i] = b / l; this.qz[i] = c / l; this.qw[i] = d / l;
    this.mass[i] = mass; this.value[i] = value; this.dirty[i] = 1;
    this.count++;
    return i;
  }

  remove(i) {
    if (!this.alive[i]) return;
    this.alive[i] = 0; this.awake[i] = 0; this.inB[i] = 0; if (this.held[i]) { this.held[i] = 0; this.nHeld--; } this.free.push(i); this.count--;
  }

  wake(i) { if (!this.awake[i] && !this.held[i]) { this.awake[i] = 1; this.still[i] = 0; } }

  wakeRegion(x, y, z, R) {
    const R2 = R * R;
    for (let i = 0; i < this.hi; i++) {
      if (!this.alive[i] || this.awake[i] || this.held[i]) continue;
      const dx = this.x[i] - x, dy = this.y[i] - y, dz = this.z[i] - z;
      if (dx * dx + dy * dy + dz * dz < R2) this.wake(i);
    }
  }

  updateHeight() {
    const h = this.height, H = this.H, W = this.W, s = this.HS;
    h.fill(0);
    for (let i = 0; i < this.hi; i++) {
      if (!this.alive[i] || this.held[i] || this.fresh[i] > 0 || Math.abs(this.vy[i]) > 1.5) continue;
      const a = ((this.x[i] + 24) / s) | 0, b = ((this.z[i] + 24) / s) | 0;
      if (a < 0 || b < 0 || a >= W || b >= H) continue;
      const t = this.y[i] + this.r[i] * .4;
      if (t > h[a + b * W]) h[a + b * W] = t;
    }
  }
  heightAt(x, z) {
    const a = ((x + 24) / this.HS) | 0, b = ((z + 24) / this.HS) | 0;
    if (a < 0 || b < 0 || a >= this.W || b >= this.H) return 0;
    return this.height[a + b * this.W];
  }

  buildGrid() {
    const { x, y, z, alive, held, cellStart, cellItems, cellOf, hi } = this, GX = this.gxn;
    cellStart.fill(0, 0, GX * GZ * (this.top + 2) + 1); let top = 0;   // 前回使った高さまで消す
    for (let i = 0; i < hi; i++) {
      if (!alive[i] || held[i]) continue;
      let a = ((x[i] - GO) / G) | 0, b = (y[i] / G) | 0, c = ((z[i] - GO) / G) | 0;
      a = a < 0 ? 0 : a >= GX ? GX - 1 : a; b = b < 0 ? 0 : b >= GY ? GY - 1 : b; c = c < 0 ? 0 : c >= GZ ? GZ - 1 : c;
      if (b > top) top = b;
      const k = a + GX * (c + GZ * b);
      cellOf[i] = k; cellStart[k]++;
    }
    this.top = top; let sum = 0;
    for (let k = 0, e = Math.min(GX * GY * GZ, GX * GZ * (top + 2)); k <= e; k++) { const n = cellStart[k]; sum += n; cellStart[k] = sum; }
    for (let i = hi - 1; i >= 0; i--) if (alive[i] && !held[i]) cellItems[--cellStart[cellOf[i]]] = i;
  }

  // 眠っている瓦礫を少しずつ見回り、下の支えがなくなった物を起こす（宙に浮いて残らないように）
  loosen(cells) {
    const { x, y, z, r, awake, alive, held, cellStart, cellItems, cellOf } = this, GX = this.gxn, N = 24; this.ph = ((this.ph || 0) + 1) % N;
    for (let i = this.ph; i < this.hi; i += N) {
      if (!alive[i] || awake[i] || held[i] || y[i] < r[i] + .05) continue;
      const k = cellOf[i], a = k % GX, bc = k / GX | 0, c = bc % GZ, b = bc / GZ | 0, xi = x[i], yi = y[i], zi = z[i], ri = r[i]; let ok = false;
      for (let bb = Math.max(0, b - 1); bb <= b && !ok; bb++) for (let cc = Math.max(0, c - 1); cc <= Math.min(GZ - 1, c + 1) && !ok; cc++) {
        const base = GX * (cc + GZ * bb), e = cellStart[base + Math.min(GX - 1, a + 1) + 1];
        for (let m = cellStart[base + Math.max(0, a - 1)]; m < e; m++) { const j = cellItems[m]; if (j === i) continue; const dy = y[j] - yi; if (dy > -.02) continue; const dx = x[j] - xi, dz = z[j] - zi, s = ri + r[j] + .03; if (dx * dx + dy * dy + dz * dz < s * s) { ok = true; break; } }
      }
      if (!ok && !(cells.standing && cells.near(xi, yi - ri * .5, zi, ri * .8, []).length)) { this.wake(i); this.loose[i] = 40; }
    }
  }

  findPairs() {
    const GX = this.gxn;
    const { x, y, z, r, awake, alive, vx, vy, vz, cellStart, cellItems, cellOf, act, pa, pb } = this;
    let np = 0, na = 0;
    for (let i = 0; i < this.hi; i++) if (alive[i] && awake[i]) act[na++] = i;
    // 走査中に起こした瓦礫も対象にするため na は増えうる
    for (let q = 0; q < na; q++) {
      const i = act[q], k = cellOf[i];
      const a = k % GX, bc = (k / GX) | 0, c = bc % GZ, b = (bc / GZ) | 0;
      const xi = x[i], yi = y[i], zi = z[i], ri = r[i];
      const sp = vx[i] * vx[i] + vy[i] * vy[i] + vz[i] * vz[i];
      const a0 = a > 0 ? a - 1 : 0, a1 = a < GX - 1 ? a + 1 : a;
      const b0 = b > 0 ? b - 1 : 0, b1 = b < GY - 1 ? b + 1 : b;
      const c0 = c > 0 ? c - 1 : 0, c1 = c < GZ - 1 ? c + 1 : c;
      for (let bb = b0; bb <= b1; bb++) for (let cc = c0; cc <= c1; cc++) {
        const base = GX * (cc + GZ * bb);
        const e = cellStart[base + a1 + 1];
        for (let m = cellStart[base + a0]; m < e; m++) {
          const j = cellItems[m];
          if (j === i) continue;
          const wj = awake[j];
          if (wj && j < i) continue;
          const dx = x[j] - xi, dy = y[j] - yi, dz = z[j] - zi, sum = ri + r[j] + 0.05;
          const d2 = dx * dx + dy * dy + dz * dz;
          if (d2 >= sum * sum) continue;
          if (!wj && sp > 0.2) {
            const t = sum - 0.035;
            if (d2 < t * t) { awake[j] = 1; this.still[j] = 0; act[na++] = j; }
          }
          if (np < MAXPAIR) { pa[np] = i; pb[np++] = j; }
        }
      }
    }
    this.np = np; this.na = na;
  }

  solvePairs(mu) {
    const { x, y, z, ox, oy, oz, r, im, awake, pa, pb, np, touch, drive, loose } = this;
    for (let q = 0; q < np; q++) {
      const i = pa[q], j = pb[q];
      let dx = x[i] - x[j], dy = y[i] - y[j], dz = z[i] - z[j];
      const sum = r[i] + r[j], d2 = dx * dx + dy * dy + dz * dz;
      if (d2 >= sum * sum || d2 < 1e-9) continue;
      const d = Math.sqrt(d2), pen = sum - d;
      dx /= d; dy /= d; dz /= d;
      // 上にある方を軽く扱うと、山が安定して積み上がる
      let wi = im[i], wj = awake[j] ? im[j] : 0;
      if (dy > 0) wi *= 1 + 2 * dy; else wj *= 1 - 2 * dy;
      const w = wi + wj;
      const c = (pen > 0.07 ? 0.07 : pen) * 0.92 / w;
      const ci = c * wi, cj = c * wj;
      x[i] += dx * ci; y[i] += dy * ci; z[i] += dz * ci;
      x[j] -= dx * cj; y[j] -= dy * cj; z[j] -= dz * cj;
      let tx = (x[i] - ox[i]) - (x[j] - ox[j]), ty = (y[i] - oy[i]) - (y[j] - oy[j]), tz = (z[i] - oz[i]) - (z[j] - oz[j]);
      const tn = tx * dx + ty * dy + tz * dz;
      tx -= dx * tn; ty -= dy * tn; tz -= dz * tn;
      const tl = Math.sqrt(tx * tx + ty * ty + tz * tz);
      if (tl > 1e-7 && !loose[i] && !loose[j]) {
        const lim = mu * (pen + 0.0009);
        const f = (tl <= lim ? 1 : lim / tl) / w;
        const fi = f * wi, fj = f * wj;
        x[i] -= tx * fi; y[i] -= ty * fi; z[i] -= tz * fi;
        x[j] += tx * fj; y[j] += ty * fj; z[j] += tz * fj;
      }
      touch[i] = 1; touch[j] = 1;
      const di = drive[i], dj = drive[j]; if (di > dj) drive[j] = di * .93; else if (dj > di) drive[i] = dj * .93;   // 押す速さは隣へ伝わる
    }
  }

  // バケット(凹形の容器)との衝突。中に入った瓦礫は inB で記憶し、壁を通り抜けないようにする。
  bucket(i, P, Q, B, id) {
    if (this.pass[i] === id) return;   // あけ終わりにつかえていた分。バケットには当てずに落とす
    const r = this.r[i], C = P.c * B.sg, mine = this.inB[i] === id;
    const rx = this.x[i] - P.x, ry = this.y[i] - P.y, rz = this.z[i] - P.z;
    const a = rx * P.dx + rz * P.dz, w = rx * P.sx + rz * P.sz;
    const u = a * P.cc - ry * P.sc, v = a * P.sc + ry * P.cc;
    if (B.guard && !mine) {   // 押し板より高く積もった山。板の上を越えて後ろへ落ちないように前へ返す
      const t = B.pts[B.n - 1], top = t[1], g = B.guard, lim = t[0] + r * 1.05;
      if (v > top - .1 && v < top + g && u < lim && u > lim - .9 * (g / 1.3) - r * .5 && Math.abs(w) < B.hw + r * .3) { const k = Math.min(lim - u, .09); this.x[i] += P.dx * k; this.z[i] += P.dz * k; this.touch[i] = 1; const s = Math.hypot(P.x - Q.x, P.z - Q.z) * 120; this.drive[i] = Math.max(this.drive[i], s > 14 ? 14 : s); return; }
    }
    const hu = u - B.cx, hv = v - B.cy, R = B.rad + r;
    const n = B.n, m = n - 1;
    if (hu * hu + hv * hv > R * R || w > B.hw + r || w < -B.hw - r) { if (mine) this.inB[i] = 0; if (C > B.heap || B.swing) this.heap(i, P, Q, u, v, w, B); return; }
    let inside = true, minW = 1e9, minK = 0;
    for (let k = 0; k < m; k++) {
      const p = B.pts[k], d = (u - p[0]) * B.nx[k] + (v - p[1]) * B.ny[k];
      if (d < 0) inside = false;
      if (d < minW) { minW = d; minK = k; }
    }
    const pm = B.pts[m], dm = (u - pm[0]) * B.nx[m] + (v - pm[1]) * B.ny[m];
    const ds = B.hw - Math.abs(w);
    let du = 0, dv = 0, dw = 0, mu = 0.35;

    let isIn = mine;
    if (isIn) {
      if (dm < -0.02) { this.inB[i] = 0; isIn = false; }
      else {
        for (let k = B.bare ? 1 : 0; k < m; k++) {
          const p = B.pts[k], d = (u + du - p[0]) * B.nx[k] + (v + dv - p[1]) * B.ny[k];
          if (d < r) { du += B.nx[k] * (r - d); dv += B.ny[k] * (r - d); }
        }
        if (ds < r) dw = -Math.sign(w) * (r - ds);
        mu = C < B.dump ? 0.03 : 0.9;      // あける時は滑り落ちる
      }
    }
    if (!isIn) {
      if (inside && dm >= 0 && ds > 0) {
        if (dm <= minW + 0.05 && dm <= ds + 0.05) { this.inB[i] = id; this.stat.bucketTouch++; return; }
        if (ds < minW) dw = Math.sign(w) * (ds + r);
        else if (B.bare && !minK) { this.inB[i] = id; this.stat.bucketTouch++; return; } else { du = -B.nx[minK] * (minW + r); dv = -B.ny[minK] * (minW + r); }
      } else {
        // 断面の最近点
        let cu = u, cv = v, best = 1e9, bk = 0, bt = 0;
        const inPoly = inside && dm >= 0;
        if (!inPoly) {
          for (let k = B.bare ? 1 : 0; k < n; k++) {
            const p = B.pts[k];
            let t = (u - p[0]) * B.tx[k] + (v - p[1]) * B.ty[k];
            t = t < 0 ? 0 : t > B.len[k] ? B.len[k] : t;
            const qu = p[0] + B.tx[k] * t, qv = p[1] + B.ty[k] * t;
            const d2 = (u - qu) * (u - qu) + (v - qv) * (v - qv);
            if (d2 < best) { best = d2; cu = qu; cv = qv; bk = k; bt = t; }
          }
          if (bk === m && bt > 0.04 && bt < B.len[m] - 0.04 && ds > -r * .3) { if (C > B.heap || B.swing) this.heap(i, P, Q, u, v, w, B); return; }   // 口から入ってくる
        }
        const cw = w > B.hw ? B.hw : w < -B.hw ? -B.hw : w;
        const eu = u - cu, ev = v - cv, ew = w - cw;
        const l2 = eu * eu + ev * ev + ew * ew;
        if (l2 >= r * r || l2 < 1e-10) return;
        const l = Math.sqrt(l2), s = (r - l) / l;
        du = eu * s; dv = ev * s; dw = ew * s;
      }
    }
    let pen = Math.sqrt(du * du + dv * dv + dw * dw);
    const cap = 0.2;
    if (pen > cap) { const s = cap / pen; du *= s; dv *= s; dw *= s; pen = cap; }
    if (pen > 0) {
      const wa = du * P.cc + dv * P.sc; let wb = -du * P.sc + dv * P.cc;
      let ex = 0, ez = 0;
      // 真下に挟まったら横へ逃がす
      if (wb < -0.6 * pen && this.y[i] < r + 0.12) {
        const o = a - (B.cx * P.cc + B.cy * P.sc) >= 0 ? 0.05 : -0.05;
        ex = P.dx * o; ez = P.dz * o; wb = 0;
      }
      this.x[i] += wa * P.dx + dw * P.sx + ex; this.y[i] += wb; this.z[i] += wa * P.dz + dw * P.sz + ez;
      this.touch[i] = 1; this.stat.bucketTouch++;
    }
    // 接触面の動きに引きずられる
    if (pen > 0 || isIn) {
      const a0 = u * Q.cc + v * Q.sc, b0 = -u * Q.sc + v * Q.cc;
      const qx = Q.x + a0 * Q.dx + w * Q.sx, qy = Q.y + b0, qz = Q.z + a0 * Q.dz + w * Q.sz;
      const bx = P.x + a * P.dx + w * P.sx - qx, by = P.y + ry - qy, bz = P.z + a * P.dz + w * P.sz - qz;
      const dv = Math.sqrt(bx * bx + by * by + bz * bz) * 120; if (isIn && B.grip) this.drive[i] = Math.max(this.drive[i], dv > 14 ? 14 : dv); else if (pen > 0) this.drive[i] = Math.max(this.drive[i], dv > 4 ? 4 : dv);
      let tx = this.x[i] - this.ox[i] - bx, ty = this.y[i] - this.oy[i] - by, tz = this.z[i] - this.oz[i] - bz;
      // 横に振っている間やバックの間は、中の瓦礫を遠心力で逃がさない: 横ずれを止め、口のほう（外）へ出る動きだけを打ち消す
      if (isIn && B.grip && C > B.dump) {
        const side = Math.abs(bx * P.sx + bz * P.sz) * 120, back = -(bx * P.dx + bz * P.dz) * 120, sp = side > back ? side : back, g = sp > 2 ? 1 : sp * .5;
        if (g > .05) {
          const tw = (tx * P.sx + tz * P.sz) * .95 * g, ta = tx * P.dx + tz * P.dz, to = ta > 0 ? ta * g : ta * .3 * g;
          this.x[i] -= tw * P.sx + to * P.dx; this.z[i] -= tw * P.sz + to * P.dz; tx -= tw * P.sx + to * P.dx; tz -= tw * P.sz + to * P.dz; this.touch[i] = 1;
        }
      }
      let k;
      if (isIn && C > B.carry) k = 0.6;      // 抱えている間は一緒に動く（重さで少し遅れる）
      else {
        if (!pen) return;
        const l = Math.sqrt(tx * tx + ty * ty + tz * tz);
        k = l > 1e-6 ? Math.min(1, mu * pen / l) : 0;
      }
      this.x[i] -= tx * k; this.z[i] -= tz * k; if (ty > 0) this.y[i] -= ty * k * .5;
    }
  }

  // 縁より上に山盛りになった分も、旋回で振り落とされにくくする
  heap(i, P, Q, u, v, w, B) {
    const m = B.n - 1, p = B.pts[m], d = (u - p[0]) * B.nx[m] + (v - p[1]) * B.ny[m], t = (u - p[0]) * B.tx[m] + (v - p[1]) * B.ty[m];
    if (d > 0 || d < -0.7 || t < .05 || t > B.len[m] - .05 || w > B.hw - .05 || w < .05 - B.hw || !this.touch[i]) return;
    const a0 = u * Q.cc + v * Q.sc, b0 = -u * Q.sc + v * Q.cc, a = u * P.cc + v * P.sc, k = 0.55;
    const bx = P.x + a * P.dx + w * P.sx - Q.x - a0 * Q.dx - w * Q.sx, bz = P.z + a * P.dz + w * P.sz - Q.z - a0 * Q.dz - w * Q.sz;
    this.x[i] -= (this.x[i] - this.ox[i] - bx) * k; this.z[i] -= (this.z[i] - this.oz[i] - bz) * k;
  }

  // 縁より上の山盛りも含めて、バケットに載っているか
  onLoad(i, P, B, id, up = 1.5) {
    if (this.inB[i] === id) return true;
    const rx = this.x[i] - P.x, ry = this.y[i] - P.y, rz = this.z[i] - P.z;
    if (rx * rx + ry * ry + rz * rz > B.reach2 + 3) return false;
    const w = rx * P.sx + rz * P.sz; if (w > B.hw || w < -B.hw) return false;
    const m = B.n - 1, pm = B.pts[m], a = rx * P.dx + rz * P.dz, u = a * P.cc - ry * P.sc, v = a * P.sc + ry * P.cc;
    const dm = (u - pm[0]) * B.nx[m] + (v - pm[1]) * B.ny[m], t = (u - pm[0]) * B.tx[m] + (v - pm[1]) * B.ty[m];
    return dm > -.75 && dm < up && t > 0 && t < B.len[m];
  }
  hold(P, B, id, up = 1.2) {
    const b = poseQuat(P, _q), bx = -b[0], by = -b[1], bz = -b[2], bw = b[3], H = this.hq; let n = 0;
    for (let i = 0; i < this.hi; i++) {
      if (!this.alive[i] || this.held[i] || !this.onLoad(i, P, B, id, up)) continue;
      const rx = this.x[i] - P.x, ry = this.y[i] - P.y, rz = this.z[i] - P.z, a = rx * P.dx + rz * P.dz;
      this.hx[i] = a * P.cc - ry * P.sc; this.hy[i] = a * P.sc + ry * P.cc; this.hz[i] = rx * P.sx + rz * P.sz;
      const X = this.qx[i], Y = this.qy[i], Z = this.qz[i], W = this.qw[i], o = i * 4;
      H[o] = bw * X + bx * W + by * Z - bz * Y; H[o + 1] = bw * Y - bx * Z + by * W + bz * X; H[o + 2] = bw * Z + bx * Y - by * X + bz * W; H[o + 3] = bw * W - bx * X - by * Y - bz * Z;
      this.held[i] = id; this.awake[i] = 0; this.inB[i] = id; n++;
    }
    this.nHeld += n; return n;
  }
  // 1個だけつかんで、バケット（荷台）に固定する
  grab(i, P, id) {
    if (this.held[i]) return false; const b = poseQuat(P, _q), bx = -b[0], by = -b[1], bz = -b[2], bw = b[3], H = this.hq, rx = this.x[i] - P.x, ry = this.y[i] - P.y, rz = this.z[i] - P.z, a = rx * P.dx + rz * P.dz;
    this.hx[i] = a * P.cc - ry * P.sc; this.hy[i] = a * P.sc + ry * P.cc; this.hz[i] = rx * P.sx + rz * P.sz; const X = this.qx[i], Y = this.qy[i], Z = this.qz[i], W = this.qw[i], o = i * 4;
    H[o] = bw * X + bx * W + by * Z - bz * Y; H[o + 1] = bw * Y - bx * Z + by * W + bz * X; H[o + 2] = bw * Z + bx * Y - by * X + bz * W; H[o + 3] = bw * W - bx * X - by * Y - bz * Z; this.held[i] = id; this.awake[i] = 0; this.inB[i] = id; this.nHeld++; return true;
  }
  carry(P, id) {   // 固定した荷をバケットと一緒に動かす
    const b = poseQuat(P, _q), H = this.hq;
    for (let i = 0; i < this.hi; i++) {
      if (this.held[i] !== id) continue;
      const u = this.hx[i], v = this.hy[i], w = this.hz[i], a = u * P.cc + v * P.sc, o = i * 4, X = H[o], Y = H[o + 1], Z = H[o + 2], W = H[o + 3];
      this.x[i] = this.ox[i] = P.x + a * P.dx + w * P.sx; this.y[i] = this.oy[i] = P.y - u * P.sc + v * P.cc; this.z[i] = this.oz[i] = P.z + a * P.dz + w * P.sz;
      this.qx[i] = b[3] * X + b[0] * W + b[1] * Z - b[2] * Y; this.qy[i] = b[3] * Y - b[0] * Z + b[1] * W + b[2] * X; this.qz[i] = b[3] * Z + b[0] * Y - b[1] * X + b[2] * W; this.qw[i] = b[3] * W - b[0] * X - b[1] * Y - b[2] * Z;
      this.dirty[i] = 1;
    }
  }
  // あけ終わりにまだ中でつかえている瓦礫を、残さず落とす
  purge(id) { for (let i = 0; i < this.hi; i++) if (this.alive[i] && this.inB[i] === id && !this.held[i]) { this.inB[i] = 0; this.pass[i] = id; this.awake[i] = 1; this.still[i] = 0; } }
  release(id, vx = 0, vy = 0, vz = 0) {
    for (let i = 0; i < this.hi; i++) if (this.held[i] === id) { this.held[i] = 0; this.nHeld--; this.awake[i] = 1; this.still[i] = 0; this.fresh[i] = 0; this.vx[i] = vx; this.vy[i] = vy; this.vz[i] = vz; this.wx[i] = this.wy[i] = this.wz[i] = 0; }
  }

  // 1フレーム(1/60秒)進める。env.buckets=[{P,Q,B,id}], env.bodies=[車体]
  step(env) {
    const { x, y, z, ox, oy, oz, vx, vy, vz, r, act, awake, touch, still, fresh } = this;
    const st = this.stat;
    st.bucketTouch = 0; st.bucketMove = 0; st.impact = 0; st.impactMass = 0; st.moving = 0;
    const SUB = 2, h = 1 / 60 / SUB, BK = env.buckets, XM = LIMIT + this.xr;

    // 動くバケットと車体のすぐそばだけを起こす（離れた山は眠ったまま）
    for (const b of BK) {
      const { P, Q, B, id } = b;
      b.move = Math.abs(P.x - Q.x) + Math.abs(P.y - Q.y) + Math.abs(P.z - Q.z) + Math.abs(P.c - Q.c) + Math.abs(P.yaw - Q.yaw) > .002;
      if (B.grip) { const ya = Math.abs(P.yaw - Q.yaw); B.swing = (ya > .012 && ya < 3) || Math.abs((P.x - Q.x) * P.sx + (P.z - Q.z) * P.sz) > .025; }   // 横に振っている間は山盛りの分も支える
      if (!b.move) continue;
      if (this.nHeld) this.carry(P, id);
      let a0 = 9, a1 = -9, y0 = 9, y1 = -9; for (const p of B.pts) { const a = p[0] * P.cc + p[1] * P.sc, y = -p[0] * P.sc + p[1] * P.cc; if (a < a0) a0 = a; if (a > a1) a1 = a; if (y < y0) y0 = y; if (y > y1) y1 = y; }
      a0 -= .42; a1 += .42; y0 += P.y - .42; y1 += P.y + .75; const W = B.hw + .42;
      for (let i = 0; i < this.hi; i++) {
        if (!this.alive[i] || awake[i] || y[i] < y0 || y[i] > y1 || this.held[i]) continue;
        const dx = x[i] - P.x, dz = z[i] - P.z, w = dx * P.sx + dz * P.sz; if (w > W || w < -W) continue;
        const a = dx * P.dx + dz * P.dz; if (a > a0 && a < a1) this.wake(i);
      }
    }
    for (const c of env.bodies) if (c.moving) {
      const X = c.hx + .6, Z = c.hz + .6;
      for (let i = 0; i < this.hi; i++) { if (!this.alive[i] || awake[i] || y[i] > 3.4 || this.held[i]) continue; const dx = x[i] - c.x, dz = z[i] - c.z, a = dx * c.c - dz * c.s, b = dx * c.s + dz * c.c; if (a < X && a > -X && b < Z && b > -Z) this.wake(i); }
    }
    let any = false; for (let i = 0; i < this.hi; i++) if (awake[i]) { any = true; break; }
    if (!any) { this.np = this.na = 0; return; }   // 何も動いていなければ計算しない
    this.buildGrid(); this.loosen(env.cells);
    this.findPairs();
    const na = this.na;

    for (let s = 0; s < SUB; s++) {
      const t0 = s / SUB, t1 = (s + 1) / SUB;
      for (const b of BK) { b.q = b.q || makePose(); b.p = b.p || makePose(); lerpPose(b.q, b.Q, b.P, t0); lerpPose(b.p, b.Q, b.P, t1); const B = b.B, p = b.p, a = B.cx * p.cc + B.cy * p.sc; b.mx = p.x + a * p.dx; b.my = p.y - B.cx * p.sc + B.cy * p.cc; b.mz = p.z + a * p.dz; }
      for (let q = 0; q < na; q++) {
        const i = act[q];
        vy[i] -= 11.5 * h;
        ox[i] = x[i]; oy[i] = y[i]; oz[i] = z[i];
        x[i] += vx[i] * h; y[i] += vy[i] * h; z[i] += vz[i] * h;
        touch[i] = 0; this.drive[i] *= .8;
      }
      this.solvePairs(0.8);
      this.solvePairs(0.8);
      const inv = 1 / h;
      for (let q = 0; q < na; q++) {
        const i = act[q], ri = r[i];
        // 建物
        if (env.cells.standing) env.cells.collide(this, i);
        env.hopper.collide(this, i);
        for (const c of env.bodies) c.collide(this, i);
        for (const b of BK) { const dx = x[i] - b.mx, dy = y[i] - b.my, dz = z[i] - b.mz; if (dx * dx + dy * dy + dz * dz < b.B.reach2 + .9) this.bucket(i, b.p, b.q, b.B, b.id); else { if (this.inB[i] === b.id) this.inB[i] = 0; if (this.pass[i] === b.id) this.pass[i] = 0; } }
        // 地面
        let bounce = 0;
        if (y[i] < ri && !env.hopper.hole(this, i)) {
          const pen = ri - y[i], pvy = vy[i];
          y[i] = ri; touch[i] = 2;
          const tx = x[i] - ox[i], tz = z[i] - oz[i], tl = Math.sqrt(tx * tx + tz * tz);
          if (tl > 1e-7) {
            const lim = 0.75 * (pen + 0.0009), f = tl <= lim ? 1 : lim / tl;
            x[i] -= tx * f; z[i] -= tz * f;
          }
          if (pvy < -2.2) {
            bounce = -pvy * (0.1 + Math.random() * .16);
            const m = this.mass[i] * -pvy;
            st.impact++; st.impactMass += m;
            if (Math.random() * st.impact < 1) { st.impactX = x[i]; st.impactZ = z[i]; st.impactY = 0; }
          }
        }
        if (x[i] > XM) x[i] = XM; else if (x[i] < -LIMIT) x[i] = -LIMIT;
        if (z[i] > LIMIT) z[i] = LIMIT; else if (z[i] < -LIMIT) z[i] = -LIMIT;
        { const cx = x[i] > 0 ? Math.max(0, x[i] - this.xr) : x[i], over = Math.abs(cx) + Math.abs(z[i]) - CORNER; if (over > 0) { x[i] -= Math.sign(cx) * over * .5; z[i] -= Math.sign(z[i]) * over * .5; } }

        let ddx = x[i] - ox[i], ddy = y[i] - oy[i], ddz = z[i] - oz[i];
        let l2 = ddx * ddx + ddy * ddy + ddz * ddz;
        if (touch[i] && l2 < 1.7e-6 && !bounce && !this.loose[i]) { x[i] = ox[i]; y[i] = oy[i]; z[i] = oz[i]; ddx = ddy = ddz = 0; l2 = 0; }
        let sx = ddx * inv, sy = ddy * inv, sz = ddz * inv;
        const sp = Math.sqrt(l2) * inv;
        // 狭い所から押し出された分を勢いに変えない。速くなれるのは、重力・少しずつの加速・重機に押された速さまで
        if (touch[i]) { const dr = this.drive[i], hv = Math.sqrt(sx * sx + sz * sz), h0 = Math.sqrt(vx[i] * vx[i] + vz[i] * vz[i]), lim = Math.min((h0 > dr ? h0 : dr) + .06, dr > 2.6 ? dr : 2.6);
          if (hv > lim) { const k = lim / hv; sx *= k; sz *= k; } const uy = Math.max(this.inB[i] ? 2 : 1, vy[i]); if (sy > uy) sy = uy; if (sy < -14) sy = -14; }
        else if (sp > 18) { const k = 18 / sp; sx *= k; sy *= k; sz *= k; }
        // 重なりを解いた反動で上へ飛び出すのを抑える
        if (touch[i] && sy > 1.0 && vy[i] < 0.5) sy = 1.0;
        if (fresh[i]) { const hs = sx * sx + sz * sz; if (hs > 9) { const k = 0.93; sx *= k; sz *= k; } }
        vx[i] = sx * .999; vz[i] = sz * .999; vy[i] = sy;
        if (bounce) { vy[i] = bounce; vx[i] += (Math.random() - .5) * bounce * .5; vz[i] += (Math.random() - .5) * bounce * .5; }
      }
    }

    // 回転と眠り
    const { qx, qy, qz, qw, wx, wy, wz, shape, dirty } = this, dt = 1 / 60;
    for (let q = 0; q < na; q++) {
      const i = act[q];
      if (fresh[i]) fresh[i]--; if (this.loose[i]) { this.loose[i]--; still[i] = 0; if (y[i] < r[i] + .02) this.loose[i] = 0; }
      dirty[i] = 1;
      const sp2 = vx[i] * vx[i] + vy[i] * vy[i] + vz[i] * vz[i];
      if (sp2 > 0.16) st.moving++;
      if (touch[i]) {
        const k = 0.35, ir = 1 / r[i];
        wx[i] += (vz[i] * ir - wx[i]) * k; wz[i] += (-vx[i] * ir - wz[i]) * k; wy[i] *= 0.85;
        if (shape[i] >= 2 && sp2 < 9) {   // 板・棒は寝かせる
          const X = qx[i], Y = qy[i], Z = qz[i], W = qw[i];
          let ux = 2 * (X * Y - W * Z), uy = 1 - 2 * (X * X + Z * Z), uz = 2 * (Y * Z + W * X);
          if (uy < 0) { ux = -ux; uz = -uz; }
          const g = 5; wx[i] = wx[i] * .5 - uz * g; wz[i] = wz[i] * .5 + ux * g;
        }
      }
      const w2 = wx[i] * wx[i] + wy[i] * wy[i] + wz[i] * wz[i];
      if (w2 > 1e-4) {
        const hx = wx[i] * dt * .5, hy = wy[i] * dt * .5, hz = wz[i] * dt * .5;
        const X = qx[i], Y = qy[i], Z = qz[i], W = qw[i];
        let a = X + hx * W + hy * Z - hz * Y, b = Y + hy * W + hz * X - hx * Z, c = Z + hz * W + hx * Y - hy * X, d = W - hx * X - hy * Y - hz * Z;
        const l = 1 / Math.sqrt(a * a + b * b + c * c + d * d);
        qx[i] = a * l; qy[i] = b * l; qz[i] = c * l; qw[i] = d * l;
      }
      if (sp2 < 0.02 && touch[i]) {
        if (still[i] < 250) still[i]++;
        if (still[i] > 22) { awake[i] = 0; vx[i] = vy[i] = vz[i] = 0; wx[i] = wy[i] = wz[i] = 0; }
      } else if (sp2 > 0.05) still[i] = 0;
    }
  }

  // バケットに載っている量
  load(P, B = BUCKET, id = 1) {
    let n = 0, mass = 0, value = 0;
    for (let i = 0; i < this.hi; i++) if (this.alive[i] && (this.held[i] === id || (!this.held[i] && this.onLoad(i, P, B, id, B.up)))) { n++; mass += this.mass[i]; value += this.value[i]; }
    return { n, mass, value };
  }
}

function lerpPose(o, a, b, t) {
  o.x = a.x + (b.x - a.x) * t; o.y = a.y + (b.y - a.y) * t; o.z = a.z + (b.z - a.z) * t;
  let d = b.yaw - a.yaw; if (d > Math.PI) d -= 2 * Math.PI; else if (d < -Math.PI) d += 2 * Math.PI; o.yaw = a.yaw + d * t;   // 真後ろをまたぐ時に1回転させない（中身をはね飛ばす）
  o.c = a.c + (b.c - a.c) * t;
  finishPose(o);
}
