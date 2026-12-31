// 建物。0.6m角のセルの集まりで、壊れると瓦礫になる。
// 支えを失った小さな塊は傾いて落ち、ぶつかった所から砕ける。大きな塊は砕けず、まっすぐ沈んで着地し、また立つ（SINK）。
// だから足元だけをなぞっても建物は減らない。沈んできた分を、最後まで自分で壊すことになる。
import { S, NX, NY, NZ, OX, OZ } from './physics.js';

export const T = { WALL: 1, COL: 2, SLAB: 3, BRICK: 4, WIN: 5, ROOF: 6, WOOD: 7, STEEL: 8, SHEET: 9 };
// 硬さ。柱も壁も床もれんがも同じ（作者の希望。素材で差をつけない）
const HP = [0, 1, 1, 1, 1, 0.05, 1, 1, 1, 1];
const SINK = 24;   // これ以上の数の塊は、沈んでまた立つ
// 薄くする面（thin）をどれだけ内側へ寄せるか（セルに対する割合）
export const INS = [0, .38, 0, .42, .28, 0, .3, .5, .28, .66];
// 面が引っこむ量。両側から引っこむ仕切り壁は、表と裏が同じ面に重なる（ちらついて黒い市松に見える）ので、必ず厚みを残す。d は向きの印(1,2 / 4,8 / 16,32)
export const insOf = (type, thin, d) => { const o = d & 21 ? d << 1 : d >> 1; return thin & o ? Math.min(INS[type], .4) : INS[type]; };
export const DIR = [[1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1]];
export const idx = (a, b, c) => a + NX * (c + NZ * b);

export class Cells {
  constructor(max) {
    this.max = max; this.grid = new Int32Array(NX * NY * NZ).fill(-1);
    const F = () => new Float32Array(max), U = () => new Uint8Array(max);
    this.gx = new Uint16Array(max); this.gy = U(); this.gz = U();
    this.x = F(); this.y = F(); this.z = F();
    this.hx = F(); this.hy = F(); this.hz = F();
    this.type = U(); this.hp = F(); this.state = U(); this.bld = U();
    this.orig = U(); this.ext = U(); this.thin = U(); this.skin = U();
    this.cost = new Int16Array(max); this.dn = U();   // dn: 設計の位置から何マス沈んだか
    this.reset();
  }
  reset() {
    this.n = 0; this.grid.fill(-1); this.blds = []; this.islands = []; this.gone = [];
    this.decor = new Map(); this.standing = 0; this.t = 0; this.needSolve = new Set(); this.solveT = 0;
  }
  at(a, b, c) { return a < 0 || b < 0 || c < 0 || a >= NX || b >= NY || c >= NZ ? -1 : this.grid[idx(a, b, c)]; }

  // ext: 外に面した側, thin: 内側へ寄せて薄くする側, skin: 仕上げの種類
  add(a, b, c, type, bld, ext = 0, thin = 0, skin = 0) {
    const k = idx(a, b, c);
    if (this.grid[k] >= 0 || this.n >= this.max) return this.grid[k];
    const i = this.n++;
    this.grid[k] = i; this.gx[i] = a; this.gy[i] = b; this.gz[i] = c;
    this.type[i] = type; this.hp[i] = HP[type]; this.state[i] = 1; this.bld[i] = bld; this.ext[i] = ext;
    this.thin[i] = thin; this.skin[i] = skin; this.orig[i] = 0; this.dn[i] = 0;
    const v = (p, n) => { const t = insOf(type, thin, p) * S; return [(S - (thin & p ? t : 0) - (thin & n ? t : 0)) / 2, ((thin & n ? t : 0) - (thin & p ? t : 0)) / 2]; };
    const [hx, dx] = v(1, 2), [hy, dy] = v(4, 8), [hz, dz] = v(16, 32);
    this.x[i] = OX + (a + .5) * S + dx; this.y[i] = (b + .5) * S + dy; this.z[i] = OZ + (c + .5) * S + dz; this.hx[i] = hx; this.hy[i] = hy; this.hz[i] = hz;
    this.standing++;
    return i;
  }

  // 設計図どおりに並べ終えたら、どの面が隣とつながっていたかを覚える（つながりが切れた面＝割れ口）
  seal() {
    for (let i = 0; i < this.n; i++) { let m = 0; if (this.type[i] !== T.WIN) for (let d = 0; d < 6; d++) { const j = this.at(this.gx[i] + DIR[d][0], this.gy[i] + DIR[d][1], this.gz[i] + DIR[d][2]); if (j >= 0 && this.type[j] !== T.WIN) m |= 1 << d; } this.orig[i] = m; }
  }
  // 音も瓦礫も出さずに取り除く（最初から崩れている所）
  drop(i) { if (this.state[i] !== 1) return; this.state[i] = 3; this.standing--; this.grid[idx(this.gx[i], this.gy[i], this.gz[i])] = -1; }
  // 保存しておいた沈み具合を戻す
  shift(dn) { const L = []; for (let i = 0; i < this.n; i++) if (dn[i] && this.state[i] === 1) { this.grid[idx(this.gx[i], this.gy[i], this.gz[i])] = -1; L.push(i); } for (const i of L) { this.lower(i, dn[i]); this.grid[idx(this.gx[i], this.gy[i], this.gz[i])] = i; } if (L.length) this.relayer(); }
  lower(i, k) { this.gy[i] -= k; this.y[i] -= k * S; this.dn[i] += k; }
  relayer(only) { this.blds.forEach((b, n) => { if (only && !only.has(n)) return; b.layers = []; for (const i of b.cells) if (this.state[i] === 1 && this.isVert(i)) { const g = this.gy[i]; b.layers[g] = (b.layers[g] || 0) + 1; } }); }
  finish() {
    this.total = this.standing; this.gone.length = 0;
    this.blds.forEach(b => { b.cells = []; b.layers = []; });
    for (let i = 0; i < this.n; i++) if (this.state[i] === 1) { const b = this.blds[this.bld[i]]; b.cells.push(i); if (this.isVert(i)) { const g = this.gy[i]; b.layers[g] = (b.layers[g] || 0) + 1; } }
  }
  isVert(i) { const t = this.type[i]; return t !== T.SLAB && t !== T.WIN && t !== T.ROOF; }

  // 瓦礫1個と建物の衝突
  collide(D, i) {
    const r = D.r[i], gy = (D.y[i] / S) | 0;
    if (gy >= NY) return;
    const a0 = Math.floor((D.x[i] - r - OX) / S), a1 = Math.floor((D.x[i] + r - OX) / S);
    const c0 = Math.floor((D.z[i] - r - OZ) / S), c1 = Math.floor((D.z[i] + r - OZ) / S);
    const b0 = Math.max(0, Math.floor((D.y[i] - r) / S)), b1 = Math.min(NY - 1, Math.floor((D.y[i] + r) / S));
    if (a0 < 0 || c0 < 0 || a1 >= NX || c1 >= NZ) return;
    for (let b = b0; b <= b1; b++) for (let c = c0; c <= c1; c++) for (let a = a0; a <= a1; a++) {
      const k = this.grid[idx(a, b, c)];
      if (k < 0) continue;
      const dx = D.x[i] - this.x[k], dy = D.y[i] - this.y[k], dz = D.z[i] - this.z[k];
      const hx = this.hx[k], hy = this.hy[k], hz = this.hz[k];
      const qx = dx > hx ? hx : dx < -hx ? -hx : dx, qy = dy > hy ? hy : dy < -hy ? -hy : dy, qz = dz > hz ? hz : dz < -hz ? -hz : dz;
      let ex = dx - qx, ey = dy - qy, ez = dz - qz;
      const l2 = ex * ex + ey * ey + ez * ez;
      if (l2 >= r * r) continue;
      let p;
      if (l2 < 1e-8) {   // 中に埋まった: 薄い方向へ少しずつ
        const px = hx - Math.abs(dx), pz = hz - Math.abs(dz), py = hy - Math.abs(dy);
        ex = ey = ez = 0; p = .05;
        if (py <= px && py <= pz) ey = Math.sign(dy) || 1; else if (px < pz) ex = Math.sign(dx) || 1; else ez = Math.sign(dz) || 1;
      } else {
        const l = Math.sqrt(l2); p = Math.min(.1, r - l); ex /= l; ey /= l; ez /= l;
      }
      D.x[i] += ex * p; D.y[i] += ey * p; D.z[i] += ez * p; D.touch[i] = 1;
      let tx = D.x[i] - D.ox[i], ty = D.y[i] - D.oy[i], tz = D.z[i] - D.oz[i];
      const tn = tx * ex + ty * ey + tz * ez; tx -= tn * ex; ty -= tn * ey; tz -= tn * ez;
      const tl = Math.hypot(tx, ty, tz);
      if (tl > 1e-7) { const f = Math.min(1, .5 * (p + .001) / tl); D.x[i] -= tx * f; D.y[i] -= ty * f; D.z[i] -= tz * f; }
    }
  }

  // 球状の範囲に入っている立っているセルを列挙
  near(x, y, z, R, out) {
    const a0 = Math.max(0, Math.floor((x - R - OX) / S)), a1 = Math.min(NX - 1, Math.floor((x + R - OX) / S));
    const b0 = Math.max(0, Math.floor((y - R) / S)), b1 = Math.min(NY - 1, Math.floor((y + R) / S));
    const c0 = Math.max(0, Math.floor((z - R - OZ) / S)), c1 = Math.min(NZ - 1, Math.floor((z + R - OZ) / S));
    for (let b = b0; b <= b1; b++) for (let c = c0; c <= c1; c++) for (let a = a0; a <= a1; a++) {
      const k = this.grid[idx(a, b, c)];
      if (k >= 0) out.push(k);
    }
    return out;
  }

  // 視線が最初に当たるセル
  raycast(o, d, maxT) {
    let t = 0;
    if (d.y < 0 && o.y > NY * S) t = (NY * S - o.y) / d.y;
    for (; t < maxT; t += 0.15) {
      const y = o.y + d.y * t;
      if (y < 0) return -1;
      if (this.at(Math.floor((o.x + d.x * t - OX) / S), Math.floor(y / S), Math.floor((o.z + d.z * t - OZ) / S)) >= 0) return t;
    }
    return -1;
  }

  // セルを1個壊す（立っているもの）
  break(i, vx, vy, vz, speed) {
    if (this.state[i] !== 1) return;
    this.state[i] = 3; this.standing--;
    const a = this.gx[i], b = this.gy[i], c = this.gz[i];
    this.grid[idx(a, b, c)] = -1;
    this.last = this.bld[i]; this.exposeAround(a, b, c);
    this.gone.push(i);
    this.needSolve.add(this.bld[i]);
    this.on.broke(i, this.x[i], this.y[i], this.z[i], vx, vy, vz, speed, false);
  }
  exposeAround(a, b, c) {
    for (let d = 0; d < 6; d++) {
      const j = this.at(a + DIR[d][0], b + DIR[d][1], c + DIR[d][2]);
      if (j < 0) continue;
      if (d === 2 && this.bld[j] !== this.last) this.needSolve.add(this.bld[j]);   // 上に載っていた別の物も支えを見直す
      // 接していた窓は割れやすくする
      if (this.type[j] === T.WIN) this.hp[j] = .01;
    }
  }

  // 低い残骸か（重機が乗り上げて砕いてよい、壊し残しのかけら）
  isStub(i) {
    const seen = new Set([i]), q = [i]; let high = 0;
    for (let m = 0; m < q.length; m++) {
      const k = q[m]; if (this.gy[k] > 2) { high++; } if (high && q.length > 26) return false; if (q.length > 300) return true;
      for (let d = 0; d < 6; d++) { const j = this.at(this.gx[k] + DIR[d][0], this.gy[k] + DIR[d][1], this.gz[k] + DIR[d][2]); if (j >= 0 && !seen.has(j)) { seen.add(j); q.push(j); } }
    }
    return true;
  }
  damage(i, amount, vx, vy, vz, speed) {
    this.hp[i] -= amount;
    if (this.hp[i] <= 0) { this.break(i, vx, vy, vz, speed); return true; }
    return false;
  }
  splash(x, y, z, R, amount, vx, vy, vz, speed) {
    const l = this.near(x, y, z, R, []);
    let n = 0;
    for (const k of l) {
      if (this.state[k] !== 1) continue;
      const d = Math.hypot(this.x[k] - x, this.y[k] - y, this.z[k] - z);
      if (d > R + .2) continue;
      const f = 1 - d / (R + .5);
      if (this.damage(k, amount * f, vx * f, vy * f, vz * f, speed)) n++;
    }
    return n;
  }

  // 地面（か、下にある別の物）から力が伝わる道のりを数える。999 = 支えがない
  support(bi) {
    const B = this.blds[bi], { gx, gy, gz, type, state, cost } = this, lim = B.limit, buckets = Array.from({ length: lim + 3 }, () => []); let alive = 0;
    for (const i of B.cells) { cost[i] = 999; if (state[i] !== 1) continue; alive++; if (type[i] === T.WIN) continue; const u = gy[i] ? this.at(gx[i], gy[i] - 1, gz[i]) : -1; if (!gy[i] || (u >= 0 && this.bld[u] !== bi)) { cost[i] = 0; buckets[0].push(i); } }
    for (let k = 0; k <= lim; k++) {
      const q = buckets[k];
      for (let m = 0; m < q.length; m++) {
        const i = q[m]; if (cost[i] !== k || type[i] === T.WIN) continue;
        for (let d = 0; d < 6; d++) { const j = this.at(gx[i] + DIR[d][0], gy[i] + DIR[d][1], gz[i] + DIR[d][2]); if (j < 0 || this.bld[j] !== bi) continue; const nk = k + (d === 2 ? 0 : d === 3 ? 2 : 1); if (nk < cost[j] && nk <= lim) { cost[j] = nk; buckets[nk].push(j); } }
      }
    }
    return alive;
  }
  // 組み立てた時に支えのない所を、静かに取り除く
  prune() { const out = []; for (let r = 0; r < 3; r++) { let n = 0; for (let b = 0; b < this.blds.length; b++) { this.support(b); for (const i of this.blds[b].cells) if (this.state[i] === 1 && this.cost[i] >= 999) { this.drop(i); out.push(i); n++; } } if (!n) break; } return out; }
  // 支えの計算。地面から力が伝わらないセルを落とす。
  solve(bi) {
    const B = this.blds[bi], { gy, state, cost } = this, alive = this.support(bi); if (!alive) return;
    if (alive <= Math.max(6, B.cells.length * .05)) { this.release(B.cells.filter(i => state[i] === 1), null, false); return; }   // 壊し残しがわずかなら、ひとりでに崩れる
    const fall = [];
    // 骨組みがほとんど残っていない階か、重心が支えの外へ出た時だけ、上ごと崩れる。ふだんは支えを失った所だけが落ちる
    const maxG = B.layers.length, sup = new Int32Array(maxG), sx = new Float32Array(maxG), sz = new Float32Array(maxG);
    const bb = Array.from({ length: maxG }, () => [1e9, -1e9, 1e9, -1e9]);
    for (const i of B.cells) if (state[i] === 1 && cost[i] < 999 && this.isVert(i)) {
      const g = gy[i]; sup[g]++; sx[g] += this.x[i]; sz[g] += this.z[i];
      const b = bb[g]; b[0] = Math.min(b[0], this.x[i]); b[1] = Math.max(b[1], this.x[i]); b[2] = Math.min(b[2], this.z[i]); b[3] = Math.max(b[3], this.z[i]);
    }
    let cut = 999, lean = [0, 0];
    for (let g = 0; g < maxG - 2 && cut === 999; g++) {
      if (!B.layers[g] || B.layers[g] < 5) continue;
      let mx = 0, mz = 0, m = 0;
      for (const i of B.cells) if (state[i] === 1 && gy[i] > g && cost[i] < 999) { mx += this.x[i]; mz += this.z[i]; m++; }
      if (m < 6) break;
      mx /= m; mz /= m;
      const b = bb[g], r = sup[g] / B.layers[g];
      const rc = !B.tall, out = !rc && (mx < b[0] + .1 || mx > b[1] - .1 || mz < b[2] + .1 || mz > b[3] - .1);   // 建物はまとめて倒れない。倒れるのは煙突と塀だけ
      if ((rc ? sup[g] < 2 : r < B.ratio) || out) {
        cut = g;
        if (sup[g]) { lean = [mx - sx[g] / sup[g], mz - sz[g] / sup[g]]; }
      }
    }
    for (const i of B.cells) if (state[i] === 1 && (cost[i] >= 999 || gy[i] > cut)) fall.push(i);
    if (fall.length) this.release(fall, lean, cut !== 999);
  }

  release(list, lean, big) {
    for (const i of list) {
      this.state[i] = 2; this.standing--; this.grid[idx(this.gx[i], this.gy[i], this.gz[i])] = -1;
    }
    for (const i of list) { this.last = this.bld[i]; this.exposeAround(this.gx[i], this.gy[i], this.gz[i]); this.gone.push(i); }
    this.split(list, null, lean, big);
  }

  // つながっている塊ごとに分ける
  split(list, from, lean, big) {
    const key = new Map();
    for (const i of list) { key.set(idx(this.gx[i], this.gy[i], this.gz[i]), i); }
    const seen = new Set();
    for (const s of list) {
      if (seen.has(s)) continue;
      const comp = [s]; seen.add(s);
      for (let m = 0; m < comp.length; m++) {
        const i = comp[m];
        for (let d = 0; d < 6; d++) {
          const a = this.gx[i] + DIR[d][0], b = this.gy[i] + DIR[d][1], c = this.gz[i] + DIR[d][2];
          if (a < 0 || b < 0 || c < 0 || a >= NX || b >= NY || c >= NZ) continue;
          const j = key.get(idx(a, b, c));
          if (j !== undefined && !seen.has(j)) { seen.add(j); comp.push(j); }
        }
      }
      this.makeIsland(comp, from, lean, big);
    }
  }

  makeIsland(cells, from, lean, big) {
    let cx = 0, cy = 0, cz = 0;
    for (const i of cells) { cx += this.x[i]; cy += this.y[i]; cz += this.z[i]; }
    const n = cells.length; cx /= n; cy /= n; cz /= n;
    let I;
    if (from) {
      const p = xf(from, cx, cy, cz);
      const rx = p[0] - from.p[0], ry = p[1] - from.p[1], rz = p[2] - from.p[2];
      I = {
        cells, c: [cx, cy, cz], p, q: from.q.slice(),
        v: [from.v[0] + from.w[1] * rz - from.w[2] * ry, from.v[1] + from.w[2] * rx - from.w[0] * rz, from.v[2] + from.w[0] * ry - from.w[1] * rx],
        w: [from.w[0] + (Math.random() - .5) * .8, from.w[1], from.w[2] + (Math.random() - .5) * .8], hit: from.hit, t: 0,
      };
    } else {
      const L = lean ? Math.hypot(lean[0], lean[1]) : 0, k = L > .05 ? Math.min(.55, L * .3) / L : 0;
      const lx = lean ? lean[0] * k : 0, lz = lean ? lean[1] * k : 0;
      I = {
        cells, c: [cx, cy, cz], p: [cx, cy, cz], q: [0, 0, 0, 1], v: [lx, 0, lz],
        w: [lz * .55 + (Math.random() - .5) * .16, 0, -lx * .55 + (Math.random() - .5) * .16], hit: false, t: 0,
      };
    }
    if (n < 4) { for (const i of cells) this.crush(I, i); return; }
    if (!from && n >= SINK && !this.blds[this.bld[cells[0]]].tall) { I.sink = 1; I.v[0] = I.v[2] = 0; I.w = [0, 0, 0]; I.gap = this.gaps(cells); }
    this.islands.push(I);
    if (!from) this.on.release(n, cx, cy, cz, big);
  }

  // 塊の下に、あと何マス落ちられる空きがあるか。[最小の空き, 最初に触れるセル]。ガラスは支えにならないので素通り
  gaps(cells) {
    const own = new Set(); for (const i of cells) own.add(idx(this.gx[i], this.gy[i], this.gz[i])); let k = 99, touch = [];
    for (const i of cells) { if (this.type[i] === T.WIN) continue; const a = this.gx[i], c = this.gz[i]; let b = this.gy[i] - 1, n = 0, self = false; for (; b >= 0; b--, n++) { const q = idx(a, b, c); if (own.has(q)) { if (this.type[i] !== T.WIN) self = true; break; } const j = this.grid[q]; if (j >= 0 && this.type[j] !== T.WIN) break; if (n > k) break; } if (self) continue; if (n < k) { k = n; touch = [i]; } else if (n === k) touch.push(i); }
    return [k === 99 ? 0 : k, touch];
  }
  // 着地: 当たった所と、ひびの入った所だけが砕け、残りはその高さでまた立つ
  land(I, bodies) {
    const [k, touch] = this.gaps(I.cells), hit = new Set(touch), v = Math.abs(I.v[1]), pc = Math.min(.5, .15 + v * .05), pa = Math.min(.02, v * .002), blds = new Set(), keep = []; let sx = 0, sz = 0, sy = 1e9;
    for (const i of I.cells) {
      const y = this.y[i] - k * S; let dead = this.type[i] === T.WIN ? Math.random() < .5 : Math.random() < (hit.has(i) ? pc : pa); if (!dead) for (const m of bodies) if (y < (m.y || 0) + 3 * (m.K || 1) && y > (m.y || 0) - .2) { const dx = this.x[i] - m.x, dz = this.z[i] - m.z; if (Math.abs(dx * m.c - dz * m.s) < m.hx + .4 && Math.abs(dx * m.s + dz * m.c) < m.hz + .4) { dead = true; break; } }   // 重機や人の真上は、穴があいて閉じ込めない
      this.lower(i, k); if (dead) { this.state[i] = 3; this.on.broke(i, this.x[i], this.y[i], this.z[i], (Math.random() - .5) * 3, -.5, (Math.random() - .5) * 3, v, true); } else keep.push(i);
    }
    for (const i of keep) { const q = idx(this.gx[i], this.gy[i], this.gz[i]), j = this.grid[q]; if (j >= 0) { this.last = this.bld[j]; this.state[j] = 3; this.standing--; this.on.broke(j, this.x[j], this.y[j], this.z[j], 0, -.5, 0, v, true); } this.grid[q] = i; this.state[i] = 1; this.standing++; this.gone.push(i); blds.add(this.bld[i]); sx += this.x[i]; sz += this.z[i]; sy = Math.min(sy, this.y[i]); }
    this.relayer(blds); for (const b of blds) this.needSolve.add(b); I.done = true; I.p[1] = I.c[1] - k * S; if (keep.length) this.on.land(keep, k, sx / keep.length, sy, sz / keep.length, v);
  }

  crush(I, i, dx = 0, dz = 0) {
    this.state[i] = 3; I.dirty = true;
    const p = xf(I, this.x[i], this.y[i], this.z[i]);
    this.on.broke(i, p[0], p[1], p[2], I.v[0] * .4 + dx, Math.min(0, I.v[1]) * .35, I.v[2] * .4 + dz, Math.abs(I.v[1]), true);
  }

  update(dt, D, bodies) {
    this.solveT -= dt;
    if (this.needSolve.size && this.solveT <= 0) {
      this.solveT = .1;
      const l = [...this.needSolve]; this.needSolve.clear();
      for (const b of l) this.solve(b);
    }
    if (!this.islands.length) return;
    const list = this.islands; this.islands = [];
    const next = [];
    for (const I of list) {
      I.t += dt;
      if (I.sink) { I.v[1] -= 10.5 * dt; I.p[1] += I.v[1] * dt; if (I.c[1] - I.p[1] >= I.gap[0] * S) this.land(I, bodies); else next.push(I); continue; }
      I.v[1] -= 10.5 * dt;
      for (let k = 0; k < 3; k++) I.p[k] += I.v[k] * dt;
      rot(I.q, I.w, dt);
      const N = I.cells.length, keep = [];
      let nc = 0, tx = 0, tz = 0;
      const budget = 70;
      for (const i of I.cells) {
        const p = xf(I, this.x[i], this.y[i], this.z[i]);
        let h = D.heightAt(p[0], p[2]);
        let ch = 0; for (const c of bodies) if (!c.y && Math.hypot(p[0] - c.x, p[2] - c.z) < 1.9) ch = 2.9;
        if (ch > h) h = ch;
        let dead = false;
        if (p[1] - .2 < h && nc < budget) dead = true;
        else {
          const k = this.at(Math.floor((p[0] - OX) / S), Math.floor(p[1] / S), Math.floor((p[2] - OZ) / S));
          if (k >= 0 && I.t > .12) {
            if (I.v[1] < -2) this.damage(k, .25, I.v[0] * .3, -2, I.v[2] * .3, 3);
            if (nc < budget) dead = true;
          }
        }
        if (dead) {
          nc++;
          const ox = p[0] - I.p[0], oz = p[2] - I.p[2], l = Math.hypot(ox, oz) + .3;
          tx += ox; tz += oz;
          const out = Math.min(1.4, Math.abs(I.v[1]) * .2) * Math.random();
          this.crush(I, i, ox / l * out, oz / l * out);
        } else keep.push(i);
      }
      I.cells = keep;
      if (nc) {
        const f = nc / N;
        I.v[1] *= Math.max(.8, 1 - f * 1.6);
        if (I.v[1] > -2.2) I.v[1] = -2.2;
        // 先に当たった側を支点に、反対側へ傾く
        I.w[2] += tx / N * .12; I.w[0] -= tz / N * .12;
        I.w[0] *= .985; I.w[2] *= .985;
        // 衝撃で全体にひびが入り、いくつかに割れる
        if (!I.hit && Math.abs(I.v[1]) > 2.4 && keep.length > 14) {
          I.hit = true;
          const left = [], frac = .1;
          for (const i of keep) if (Math.random() < frac) this.crush(I, i); else left.push(i);
          this.split(left, I, null, false);
          continue;
        }
      }
      if (keep.length < 4) { for (const i of keep) this.crush(I, i); continue; }
      next.push(I);
    }
    this.islands.push(...next);
  }
}

export function xf(I, x, y, z) {
  const q = I.q, vx = x - I.c[0], vy = y - I.c[1], vz = z - I.c[2];
  const tx = 2 * (q[1] * vz - q[2] * vy), ty = 2 * (q[2] * vx - q[0] * vz), tz = 2 * (q[0] * vy - q[1] * vx);
  return [I.p[0] + vx + q[3] * tx + q[1] * tz - q[2] * ty, I.p[1] + vy + q[3] * ty + q[2] * tx - q[0] * tz, I.p[2] + vz + q[3] * tz + q[0] * ty - q[1] * tx];
}
function rot(q, w, dt) {
  const hx = w[0] * dt * .5, hy = w[1] * dt * .5, hz = w[2] * dt * .5, [X, Y, Z, W] = q;
  const a = X + hx * W + hy * Z - hz * Y, b = Y + hy * W + hz * X - hx * Z, c = Z + hz * W + hx * Y - hy * X, d = W - hx * X - hy * Y - hz * Z;
  const l = 1 / Math.hypot(a, b, c, d); q[0] = a * l; q[1] = b * l; q[2] = c * l; q[3] = d * l;
}
