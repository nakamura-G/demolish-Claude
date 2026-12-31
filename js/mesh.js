// 建物の見た目。セルの外に出ている面だけを集めて1枚の形にする。
// 格子の角は全部のセルで共有して動かすので、どれだけ崩れても隙間が出ない。
// 元からの面は平らなまま、割れた面だけが不規則に欠け、段々の割れ口は斜面に見える。
import * as THREE from 'three';
import { S, NX, NY, NZ, OX, OZ } from './physics.js';
import { T, insOf, DIR, idx } from './building.js';
import { SKINS, SURF } from './looks.js';

const CX = 16, CY = 20, CZ = 16, MX = NX / CX, MY = NY / CY, MZ = NZ / CZ;
// ---- 頂点をためておく場所（使い回す）----
let cap = 90000; let P = new Float32Array(cap * 3), N = new Int8Array(cap * 4), A = new Uint8Array(cap * 4), I = new Uint32Array(cap * 4), nv = 0, ni = 0;
function room(v, i) {
  if (nv + v > cap || ni + i > cap * 4) { cap = cap * 1.6 | 0; const g = (O, n) => { const q = new O.constructor(n); q.set(O); return q; }; P = g(P, cap * 3); N = g(N, cap * 4); A = g(A, cap * 4); I = g(I, cap * 4); }
}
let col = [255, 255, 255], code = 0;
function vert(x, y, z, nx, ny, nz) { const p = nv * 3, q = nv * 4; P[p] = x; P[p + 1] = y; P[p + 2] = z; N[q] = nx * 127; N[q + 1] = ny * 127; N[q + 2] = nz * 127; A[q] = code; A[q + 1] = col[0]; A[q + 2] = col[1]; A[q + 3] = col[2]; return nv++; }
const tri = (a, b, c) => { I[ni++] = a; I[ni++] = b; I[ni++] = c; };

const h1 = (x, y, z) => { let h = Math.imul(x, 374761393) ^ Math.imul(y, 668265263) ^ Math.imul(z, 1274126177); h = Math.imul(h ^ (h >>> 13), 1103515245); return ((h ^ (h >>> 16)) >>> 0) / 4294967296; };

// ---- 角・辺の中点・面の中心の位置（半セル刻みの座標で覚える）----
const HX = CX * 2 + 3, HY = CY * 2 + 3, HZ = CZ * 2 + 3; let Q = new Float32Array(HX * HY * HZ * 3), F = new Uint8Array(HX * HY * HZ), ST = new Int32Array(HX * HY * HZ), stamp = 0, bx = 0, by = 0, bz = 0;
let at = null, C = null;
// 塊のまわり2セル分までの「中身のあるセル」の写し。角や辺の計算を速くする
const LX = CX + 4, LY = CY + 4, LZ = CZ + 4, STR = [1, LX, LX * LY], loc = new Int32Array(LX * LY * LZ), occ = new Int32Array(8); let ox0 = 0, oy0 = 0, oz0 = 0;
const li = (a, b, c) => (a - ox0) + LX * ((b - oy0) + LY * (c - oz0));
function local(a0, b0, c0) { ox0 = a0 - 2; oy0 = b0 - 2; oz0 = c0 - 2; let k = 0; for (let c = 0; c < LZ; c++) for (let b = 0; b < LY; b++) for (let a = 0; a < LX; a++, k++) { const i = at(a + ox0, b + oy0, c + oz0); loc[k] = i >= 0 && C.type[i] !== T.WIN ? i : -1; } }

const res = [0, 0, 0], gr = [0, 0, 0];
function corner(a, b, c, k) {
  const base = li(a, b, c); let n = 0, gx = 0, gy = 0, gz = 0;
  for (let q = 0; q < 8; q++) { const i = occ[q] = loc[base - (q & 1 ? 0 : 1) - (q & 2 ? 0 : LX) - (q & 4 ? 0 : LX * LY)]; if (i >= 0) { n++; gx += q & 1 ? 1 : -1; gy += q & 2 ? 1 : -1; gz += q & 4 ? 1 : -1; } }
  const gm = Math.max(Math.abs(gx), Math.abs(gy), Math.abs(gz), 1), f = .5 - n / 8; gr[0] = gx / gm; gr[1] = gy / gm; gr[2] = gz / gm; let jag = 0, roof = null, under = false, ring = null, sunk = 0;
  for (let ax = 0; ax < 3; ax++) {
    const bit = 1 << ax, dp = 1 << (ax * 2), dn = 2 << (ax * 2); let lock = 0, off = 0, open = 0;
    for (let q = 0; q < 8; q++) {
      if (q & bit) continue; const i = occ[q], j = occ[q | bit]; if ((i < 0) === (j < 0)) continue;
      const k2 = i >= 0 ? i : j, d = i >= 0 ? dp : dn;   // i が残っていれば +側の面、j が残っていれば -側の面
      if (C.orig[k2] & d) open++;
      else if (ax !== 1 && C.blds[C.bld[k2]].ring) ring = C.blds[C.bld[k2]].ring, sunk = C.dn[k2];   // 丸い塔・タンクは、本当の半径にそろえる
      else { lock++; if (C.thin[k2] & d) off += (i >= 0 ? -1 : 1) * insOf(C.type[k2], C.thin[k2], d) * S; if (ax === 1 && C.type[k2] === T.ROOF) { const B = C.blds[C.bld[k2]]; if (B.roofY) { if (i >= 0) { roof = B; under = false; } else if (!roof) { roof = B; under = true; } } } }
    }
    let v = 0;
    if (lock) v = off / lock;
    else if (open) { v = (gr[ax] * f * 1.25 + (h1(a * 3 + ax, b * 5 + 1, c * 7) - .5) * .5) * S; v = v > .27 ? .27 : v < -.27 ? -.27 : v; jag = 1; }
    res[ax] = v;
  }
  if (ring && !jag) { const dx = a - ring.x, dz = c - ring.z, l = Math.hypot(dx, dz) || 1, q = ring.R(b + sunk), t = l > q - ring.t * .55 ? q + .35 : q - ring.t + .35; res[0] = (ring.x + dx / l * t - a) * S; res[2] = (ring.z + dz / l * t - c) * S; }
  const p = k * 3, X = Q[p] = a * S + OX + res[0], Z = Q[p + 2] = c * S + OZ + res[2];
  Q[p + 1] = roof ? roof.roofY((X - OX) / S, (Z - OZ) / S) * S - (under ? .3 : 0) : b * S + res[1]; F[k] = jag;   // 屋根は、傾いた面そのものの高さにそろえる
}
function mid(A0, B0, C0, k) {   // 辺の中点（1つだけ奇数）か面の中心（2つ奇数）
  const ox = A0 & 1, oy = B0 & 1, oz = C0 & 1, p = k * 3; let x, y, z;
  if (ox + oy + oz === 1) {
    const u = pt(A0 - ox, B0 - oy, C0 - oz) * 3, w = pt(A0 + ox, B0 + oy, C0 + oz) * 3; x = (Q[u] + Q[w]) / 2; y = (Q[u + 1] + Q[w + 1]) / 2; z = (Q[u + 2] + Q[w + 2]) / 2;
    const base = li(A0 >> 1, B0 >> 1, C0 >> 1), al = ox ? 0 : oy ? 1 : 2; let any = 0;
    for (let ax = 0; ax < 3; ax++) {
      if (ax === al) continue; const oth = STR[3 - al - ax], st = STR[ax], d1 = 1 << (ax * 2), d2 = 2 << (ax * 2); let lock = 0, open = 0;
      for (let s = 0; s < 2; s++) { const i = loc[base - st - s * oth], i2 = loc[base - s * oth]; if ((i < 0) === (i2 < 0)) continue; if (C.orig[i >= 0 ? i : i2] & (i >= 0 ? d1 : d2)) open++; else lock++; }   // 辺のまわりの4セルを、この軸の向きに2組みる
      if (open && !lock) { const v = (h1(A0 * 3 + ax, B0 * 5, C0 * 7) - .5) * .34 * S; if (ax === 0) x += v; else if (ax === 1) y += v; else z += v; any = 1; }
    }
    F[k] = any | (F[u / 3] | F[w / 3] ? 2 : 0);
  } else {
    x = y = z = 0; for (let e = 0; e < 3; e++) { const X = e === 0 ? ox : 0, Y = e === 1 ? oy : 0, Z = e === 2 ? oz : 0; if (!X && !Y && !Z) continue; for (let s = -1; s < 2; s += 2) { const q = pt(A0 + s * X, B0 + s * Y, C0 + s * Z) * 3; x += Q[q]; y += Q[q + 1]; z += Q[q + 2]; } } x /= 4; y /= 4; z /= 4; F[k] = 0;
  }
  Q[p] = x; Q[p + 1] = y; Q[p + 2] = z;
}
function pt(A0, B0, C0) {   // 半セル座標 → 覚えてある位置の番号
  const k = (A0 - bx) + HX * ((B0 - by) + HY * (C0 - bz)); if (ST[k] === stamp) return k; ST[k] = stamp;
  if (A0 & 1 || B0 & 1 || C0 & 1) mid(A0, B0, C0, k); else corner(A0 >> 1, B0 >> 1, C0 >> 1, k); return k;
}
// 面ごとの4隅（外から見て反時計回り）。1 = 大きい側
const FACE = [[[1, 0, 1], [1, 0, 0], [1, 1, 0], [1, 1, 1]], [[0, 0, 0], [0, 0, 1], [0, 1, 1], [0, 1, 0]], [[0, 1, 1], [1, 1, 1], [1, 1, 0], [0, 1, 0]], [[0, 0, 0], [1, 0, 0], [1, 0, 1], [0, 0, 1]], [[0, 0, 1], [1, 0, 1], [1, 1, 1], [0, 1, 1]], [[1, 0, 0], [0, 0, 0], [0, 1, 0], [1, 1, 0]]];
const ids = new Int32Array(9), fq = new Int32Array(8);
function face(a, b, c, d, broken, lod) {
  const f = FACE[d], n = DIR[d]; room(9, 24); let rough = 0; const q = fq;
  for (let k = 0; k < 4; k++) { const v = f[k]; q[k] = pt((a + v[0]) * 2, (b + v[1]) * 2, (c + v[2]) * 2); }
  if (!lod) for (let k = 0; k < 4; k++) { const u = f[k], w = f[(k + 1) & 3]; q[4 + k] = pt(a * 2 + u[0] + w[0], b * 2 + u[1] + w[1], c * 2 + u[2] + w[2]); rough |= F[q[4 + k]] & 1; }
  const put = k => vert(Q[k * 3], Q[k * 3 + 1], Q[k * 3 + 2], n[0], n[1], n[2]);
  if (lod || (!rough && !broken)) { const i0 = put(q[0]), i1 = put(q[1]), i2 = put(q[2]), i3 = put(q[3]), x = (u, v) => (Q[q[u] * 3] - Q[q[v] * 3]) ** 2 + (Q[q[u] * 3 + 1] - Q[q[v] * 3 + 1]) ** 2 + (Q[q[u] * 3 + 2] - Q[q[v] * 3 + 2]) ** 2; if (x(0, 2) <= x(1, 3)) { tri(i0, i1, i2); tri(i0, i2, i3); } else { tri(i0, i1, i3); tri(i1, i2, i3); } return; }
  const m = pt(a * 2 + 1 + n[0], b * 2 + 1 + n[1], c * 2 + 1 + n[2]); for (let k = 0; k < 8; k++) ids[k] = put(q[k]);
  const e = broken ? (h1(a * 11 + d, b * 13, c * 17) - .5) * .4 * S : 0; ids[8] = vert(Q[m * 3] + n[0] * e, Q[m * 3 + 1] + n[1] * e, Q[m * 3 + 2] + n[2] * e, n[0], n[1], n[2]);
  for (let k = 0; k < 4; k++) { tri(ids[k], ids[4 + k], ids[8]); tri(ids[4 + k], ids[(k + 1) & 3], ids[8]); }
}

// ---- 細かい部品 ----
const V = (x, y, z) => [x, y, z], cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]], unit = a => { const l = Math.hypot(...a) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };
// 折れ線に沿った三角の棒（鉄筋・電線・つるなど）
export function rod(pts, r) {
  room(pts.length * 3 + 3, pts.length * 18); let prev = null;
  for (let i = 0; i < pts.length; i++) {
    const a = pts[Math.max(0, i - 1)], b = pts[Math.min(pts.length - 1, i + 1)], t = unit([b[0] - a[0], b[1] - a[1], b[2] - a[2]]), u = unit(cross(t, Math.abs(t[1]) > .9 ? [1, 0, 0] : [0, 1, 0])), w = cross(t, u), ring = [];
    for (let k = 0; k < 3; k++) { const q = k * 2.0944, n = [u[0] * Math.cos(q) + w[0] * Math.sin(q), u[1] * Math.cos(q) + w[1] * Math.sin(q), u[2] * Math.cos(q) + w[2] * Math.sin(q)]; ring.push(vert(pts[i][0] + n[0] * r, pts[i][1] + n[1] * r, pts[i][2] + n[2] * r, ...n)); }
    if (prev) for (let k = 0; k < 3; k++) { const m = (k + 1) % 3; tri(prev[k], prev[m], ring[k]); tri(prev[m], ring[m], ring[k]); } prev = ring;
  }
}
// 向きのそろった箱。cx.. は中心、w,h,d は大きさ
export function bar(cx, cy, cz, w, h, d, ry = 0, rz = 0) {
  room(24, 36); w /= 2; h /= 2; d /= 2; const c = Math.cos(ry), s = Math.sin(ry), e = Math.cos(rz), k = Math.sin(rz), R = (x, y, z) => { const X = x * e - y * k, Y = x * k + y * e; return [X * c + z * s, Y, -X * s + z * c]; };
  for (let f = 0; f < 6; f++) { const n = R(...DIR[f]), q = FACE[f].map(v => { const p = R((v[0] * 2 - 1) * w, (v[1] * 2 - 1) * h, (v[2] * 2 - 1) * d); return vert(cx + p[0], cy + p[1], cz + p[2], ...n); }); tri(q[0], q[1], q[2]); tri(q[0], q[2], q[3]); }
}
export function poly(pts, n) { room(pts.length, pts.length * 3); const q = pts.map(p => vert(...p, ...n)); for (let i = 1; i + 1 < q.length; i++) tri(q[0], q[i], q[i + 1]); }
export const pen = (c, rgb = [200, 200, 200]) => { code = c; col = rgb; };

const GREY = [200, 200, 200];
// 窓: 枠と、残ったガラス。隣も窓なら枠を省く
function window_(i, a, b, c, lod) {
  const xs = (C.ext[i] & 3) > 0, sg = C.ext[i] & (1 | 16) ? 1 : -1, w = (x, y, z) => { const j = at(x, y, z); return j >= 0 && C.type[j] === T.WIN; }, cx = OX + (a + .5) * S + (xs ? sg * .12 : 0), cy = (b + .5) * S, cz = OZ + (c + .5) * S + (xs ? 0 : sg * .12), H = S / 2;
  const L = xs ? w(a, b, c - 1) : w(a - 1, b, c), R = xs ? w(a, b, c + 1) : w(a + 1, b, c), U = w(a, b + 1, c), D = w(a, b - 1, c), t = .035, st = h1(a * 3 + 1, b * 3, c * 3);
  const box = (u, y, ww, hh, dd) => xs ? bar(cx, cy + y, cz + u, dd, hh, ww) : bar(cx + u, cy + y, cz, ww, hh, dd);
  if (lod) { pen(SURF.GLASS, GREY); const q = [[-H, -H], [H, -H], [H, H], [-H, H]].map(([u, y]) => xs ? [cx, cy + y, cz + u] : [cx + u, cy + y, cz]); poly((xs ? sg > 0 : sg < 0) ? q.reverse() : q, xs ? [sg, 0, 0] : [0, 0, sg]); return; }   // 遠景の窓は暗い面だけ
  pen(SURF.FRAME, C.blds[C.bld[i]].frame || GREY);
  if (!U) box(0, H - t / 2, S, t, .1); if (!D) box(0, -H + t / 2, S, t, .13); if (!L) box(-H + t / 2, 0, t, S, .09); if (!R) box(H - t / 2, 0, t, S, .09); if (!lod && L && st > .3) box(-H, 0, t, S, .06);
  pen(SURF.GLASS, GREY); const P2 = (u, y) => xs ? [cx, cy + y * H, cz + u * H] : [cx + u * H, cy + y * H, cz], n = xs ? [sg, 0, 0] : [0, 0, sg], flip = xs ? sg > 0 : sg < 0;
  const g = pts => poly((flip ? pts.slice().reverse() : pts).map(p => P2(...p)), n);
  g([[-1, -1], [1, -1], [1, 1], [-1, 1]]);
}
// 割れ口から垂れる鉄筋
function rebar(a, b, c, d, i) {
  const n = DIR[d], k = h1(a * 5 + d, b * 3, c * 9), col_ = C.type[i] === T.COL; if (d === 3 || k > (col_ ? .62 : .24)) return; pen(SURF.REBAR);
  const cx = C.x[i], cy = C.y[i], cz = C.z[i], m = col_ ? 4 : 2, u = Math.abs(n[1]) ? [1, 0, 0] : [n[2], 0, -n[0]], v = Math.abs(n[1]) ? [0, 0, 1] : [0, 1, 0], hh = [C.hx[i], C.hy[i], C.hz[i]], e = .3 - .12;
  for (let q = 0; q < m; q++) {
    const r = s => h1(a * 7 + q * 31 + s, b * 11 + d, c * 13), su = m === 4 ? (q & 1 ? .16 : -.16) : (q ? .15 : -.15) + (r(1) - .5) * .12, sv = m === 4 ? (q & 2 ? .16 : -.16) : (r(2) - .5) * hh[1] * .9, L = .3 + r(3) * r(6) * 1.5, dz = (r(4) - .5) * 1.1, dw = Math.abs(n[1]) ? (r(5) - .5) * 1.1 : -.35 - r(5) * 1.1, p = [];
    for (let s = 0; s < 4; s++) { const t = s / 3, f = e - .3 + t * L, w = t * t * L; p.push([cx + n[0] * f + u[0] * (su + dz * w) + v[0] * (sv + dw * w), cy + n[1] * f + v[1] * (sv + dw * w), cz + n[2] * f + u[2] * (su + dz * w) + v[2] * (sv + dw * w)]); }
    rod(p, .017);
  }
}
// 木造の割れ口: 折れた細い木材
function lath(a, b, c, d, i) {
  const n = DIR[d], k = h1(a * 5 + d, b * 3 + 2, c * 9); if (k > .5) return; pen(SURF.TIMBER); const u = Math.abs(n[1]) ? [1, 0, 0] : [n[2], 0, -n[0]];
  for (let q = 0; q < 2; q++) { const r = s => h1(a * 7 + q * 31 + s, b * 11 + d, c * 13) - .5, L = .3 + (r(1) + .5) * .5, o = u.map(t => t * r(2) * .4), s = [C.x[i] + o[0], C.y[i] + r(3) * .4, C.z[i] + o[2]]; rod([[s[0], s[1], s[2]], [s[0] + n[0] * (.2 + L) + r(4) * .2, s[1] + n[1] * (.2 + L) + r(5) * .25, s[2] + n[2] * (.2 + L) + r(6) * .2]], .032); }
}
// つた: 壁の面に貼りつく葉
function ivy(i, d) {
  const n = DIR[d], u = Math.abs(n[1]) ? [1, 0, 0] : [n[2], 0, -n[0]], v = Math.abs(n[1]) ? [0, 0, 1] : [0, 1, 0], o = [C.x[i] + n[0] * C.hx[i], C.y[i] + n[1] * C.hy[i], C.z[i] + n[2] * C.hz[i]], a = C.gx[i], b = C.gy[i], c = C.gz[i];
  for (let q = 0; q < 9; q++) {
    const r = s => h1(a * 19 + q * 37 + s, b * 23 + d, c * 29), x = (r(1) - .5) * .72, y = (r(2) - .5) * .72, s = .085 + r(3) * .075, f = .02 + r(4) * .09, t = r(5) * 6.28, g = .55 + r(6) * .75; pen(SURF.LEAF, [120 * g * (.75 + r(7) * .5), 150 * g, 70 * g]);
    const p = (k, l) => { const X = x + Math.cos(t + k) * l, Y = y + Math.sin(t + k) * l - .02, e = f + (k === 0 ? .04 : k > 3 ? -.0 : .01); return [o[0] + u[0] * X + v[0] * Y + n[0] * e, o[1] + u[1] * X + v[1] * Y + n[1] * e, o[2] + u[2] * X + v[2] * Y + n[2] * e]; };
    const w = [p(0, s * 1.5), p(1.2, s), p(2.6, s * .8), p(3.7, s * .8), p(5.1, s)], e1 = w[1].map((q2, k) => q2 - w[0][k]), e2 = w[2].map((q2, k) => q2 - w[0][k]), cr = cross(e1, e2); poly(cr[0] * n[0] + cr[1] * n[1] + cr[2] * n[2] > 0 ? w : w.reverse(), n);
  }
}

// a0..b1 の範囲にあるセルの面を全部書き出す
// 奥の巨大廃墟は、煤けて黒ずんだ色にする（割れ口だけ少し明るく残して、形が読めるように）
const shade = (a, b, c, d) => { const n = DIR[d]; let x = a + n[0], y = b + n[1], z = c + n[2]; for (let k = 0; k < 44; k++) { x -= .91; y += 1; z += .43; if (y >= NY) return 1; if (at(Math.round(x), Math.round(y), Math.round(z)) >= 0) return .42; } return 1; };   // 日が当たるか（影の計算が届かない遠くの区間に、影を塗っておく）
const SOOT = new Map(), soot = (c, k) => { let m = SOOT.get(k); if (!m) SOOT.set(k, m = new Map()); let v = m.get(c); if (!v) m.set(c, v = [c[0] * k * .97, c[1] * k * .98, c[2] * k * 1.03]); return v; };
function emit(list, lod) {
  for (const i of list) {
    const a = C.gx[i], b = C.gy[i], c = C.gz[i], t = C.type[i], B = C.blds[C.bld[i]];
    if (t === T.WIN) { window_(i, a, b, c, lod); continue; }
    const lk = li(a, b, c), sk = SKINS[C.skin[i]], ext = C.ext[i], tint = B.tint || GREY, od = C.orig[i];
    for (let d = 0; d < 6; d++) {
      if (d === 3 && b === 0) continue; if (loc[lk + (d & 1 ? -1 : 1) * STR[d >> 1]] >= 0) continue; const br = (od >> d & 1) === 1; if (lod && !br && !(ext >> d & 1) && (d !== 2 || C.at(a, b + 3, c) >= 0 || C.at(a, b + 5, c) >= 0) && !(B.deep && !plain && c > 18 && d !== 5)) continue;
      if (br) pen(sk.cut, GREY); else if (ext >> d & 1) { pen(d === 2 ? sk.top : sk.ext, d === 2 ? B.roofTint || GREY : tint); } else pen(d === 2 ? sk.floor : d === 3 ? sk.under : sk.in, d > 3 || d < 2 ? B.inTint || GREY : GREY);
      if (B.deep) col = soot(col, br ? .5 : lod ? .25 : .36);
      if (lod && (br || !(ext >> d & 1))) col = B.deep ? br ? [44, 43, 42] : [15, 15, 16] : br ? [120, 118, 112] : [62, 62, 60];   // 遠景は影を計算しないので、中を暗く塗っておく
      if (B.deep && (d === 1 || d === 2 || d === 4)) { const k = shade(a, b, c, d); if (k < 1) col = [col[0] * k, col[1] * k, col[2] * k]; }
      face(a, b, c, d, br, lod);
      if (lod) continue;
      if (br && sk.rebar) rebar(a, b, c, d, i); if (br && sk.lath) lath(a, b, c, d, i);
      if (!br && ext >> d & 1 && B.ivy && d !== 3) { const k = B.ivy(C.x[i], C.y[i], C.z[i], d); if (k > h1(a, b * 3 + d, c)) ivy(i, d); }
    }
  }
}
function bake(geo, lod) {   // ためた頂点を形に写す。入る大きさなら入れ物を使い回す
  const need = nv, ne = ni; let g = geo;
  if (!g || g.userData.cv < need || g.userData.ci < ne) {
    if (g) g.dispose(); g = new THREE.BufferGeometry(); const cv = lod ? need : Math.ceil(need * 1.5) + 256, ci = lod ? ne : Math.ceil(ne * 1.5) + 512; g.userData = { cv, ci };
    const a = (n, T2, k, norm) => { const q = new THREE.BufferAttribute(new T2(cv * k), k, norm); q.setUsage(THREE.DynamicDrawUsage); g.setAttribute(n, q); }; a('position', Float32Array, 3); a('normal', Int8Array, 4, true); a('aS', Uint8Array, 4, false); g.setIndex(new THREE.BufferAttribute(new Uint32Array(ci), 1).setUsage(THREE.DynamicDrawUsage));
  }
  const w = (q, src, n) => { q.array.set(src.subarray(0, n)); q.clearUpdateRanges(); q.addUpdateRange(0, n); q.needsUpdate = true; };
  w(g.attributes.position, P, need * 3); w(g.attributes.normal, N, need * 4); w(g.attributes.aS, A, need * 4); w(g.index, I, ne); g.setDrawRange(0, ne); return g;
}
function begin(cells, a0, b0, c0) { C = cells; local(a0, b0, c0); bx = a0 * 2 - 1; by = b0 * 2 - 1; bz = c0 * 2 - 1; if (++stamp > 2e9) stamp = 1; nv = ni = 0; }

export class CellMesh {
  constructor(cells, mat, scene) {
    this.C = cells; this.mat = mat; this.scene = scene; this.grid = (a, b, c) => cells.at(a, b, c); this.chunks = []; this.dirty = new Set(); this.cost = 0; this.loose = new Int32Array(NX * NY * NZ).fill(-1);
    for (let k = 0; k < MX * MY * MZ; k++) { const m = new THREE.Mesh(new THREE.BufferGeometry(), mat); m.castShadow = m.receiveShadow = true; m.frustumCulled = true; m.visible = false; m.matrixAutoUpdate = false; scene.add(m); this.chunks.push(m); } this.wide = false; this.px = 0; this.scan = 0;
  }
  setMaterial(m) { this.mat = m; this.sel = null; for (const q of this.chunks) if (!q.userData.lod) q.material = m; for (const I2 of this.C.islands) if (I2.mesh) I2.mesh.material = m; }
  // 塊ごとに素材を選ぶ。sel(塊) が素材を返す
  choose(sel) { this.sel = sel; for (const q of this.chunks) if (q.visible && !q.userData.lod) { const m = sel(q); if (q.material !== m) q.material = m; } }
  touch(a, b, c) { for (let x = Math.max(0, a - 1) / CX | 0; x <= (Math.min(NX - 1, a + 1) / CX | 0); x++) for (let y = Math.max(0, b - 1) / CY | 0; y <= (Math.min(NY - 1, b + 1) / CY | 0); y++) for (let z = Math.max(0, c - 1) / CZ | 0; z <= (Math.min(NZ - 1, c + 1) / CZ | 0); z++) this.dirty.add(x + MX * (y + MY * z)); }
  rebuild(k) {
    const x = k % MX, y = (k / MX | 0) % MY, z = k / MX / MY | 0, a0 = x * CX, b0 = y * CY, c0 = z * CZ, G = this.C.grid, L = this.list || (this.list = []); L.length = 0;
    for (let b = b0; b < b0 + CY; b++) for (let c = c0; c < c0 + CZ; c++) { let q = idx(a0, b, c); for (let a = 0; a < CX; a++, q++) if (G[q] >= 0) L.push(G[q]); }
    const m = this.chunks[k]; if (!L.length) { m.visible = false; return; }
    const lod = this.wide && Math.abs(OX + (a0 + CX / 2) * S - this.px) > 46; m.userData.lod = lod; m.material = lod && this.farMat ? this.farMat : this.sel ? this.sel(m) : this.mat; at = this.grid; plain = false; begin(this.C, a0, b0, c0); emit(L, lod); if (!nv) { m.visible = false; return; }
    m.geometry = bake(m.geometry.userData.cv ? m.geometry : null); m.visible = true; m.geometry.boundingSphere = new THREE.Sphere(new THREE.Vector3(OX + (a0 + CX / 2) * S, (b0 + CY / 2) * S, OZ + (c0 + CZ / 2) * S), Math.hypot(CX, CY, CZ) / 2 * S + 1);
  }
  all() { for (let k = 0; k < this.chunks.length; k++) this.rebuild(k); this.dirty.clear(); this.C.gone.length = 0; }
  // 落ちる塊
  island(I2) {
    const Ce = this.C, g = this.loose; let a0 = 1e9, b0 = 1e9, c0 = 1e9, a1 = 0, b1 = 0, c1 = 0;
    for (const i of I2.cells) { const a = Ce.gx[i], b = Ce.gy[i], c = Ce.gz[i]; g[idx(a, b, c)] = i; a0 = Math.min(a0, a); b0 = Math.min(b0, b); c0 = Math.min(c0, c); a1 = Math.max(a1, a); b1 = Math.max(b1, b); c1 = Math.max(c1, c); }
    at = (a, b, c) => a < 0 || b < 0 || c < 0 || a >= NX || b >= NY || c >= NZ ? -1 : g[idx(a, b, c)]; nv = ni = 0; C = Ce;
    // 大きい塊は、覚え書きの範囲に収まるように分けて書き出す
    let first = true; for (let x = a0; x <= a1; x += CX) for (let y = b0; y <= b1; y += CY) for (let z = c0; z <= c1; z += CZ) {
      const L = I2.cells.filter(i => Ce.gx[i] >= x && Ce.gx[i] < x + CX && Ce.gy[i] >= y && Ce.gy[i] < y + CY && Ce.gz[i] >= z && Ce.gz[i] < z + CZ); if (!L.length) continue;
      const v = nv, e = ni; begin(Ce, x, y, z); if (!first) { nv = v; ni = e; } first = false; emit(L, false);
    }
    for (const i of I2.cells) g[idx(Ce.gx[i], Ce.gy[i], Ce.gz[i])] = -1;
    if (!I2.mesh) { I2.mesh = new THREE.Mesh(new THREE.BufferGeometry(), this.mat); I2.mesh.castShadow = I2.mesh.receiveShadow = true; I2.mesh.frustumCulled = false; I2.mesh.matrixAutoUpdate = false; this.scene.add(I2.mesh); this.live.add(I2); }
    I2.mesh.geometry = bake(I2.mesh.geometry.userData.cv ? I2.mesh.geometry : null); I2.dirty = false; I2.age = 0;
  }
  live = new Set();
  // 壊れた所のまわりだけ作り直す。1コマに作り直すのは budget 個まで
  update(budget = 3) {
    const Ce = this.C; for (const i of Ce.gone) this.touch(Ce.gx[i], Ce.gy[i], Ce.gz[i]); Ce.gone.length = 0;
    if (this.wide && !this.dirty.size) for (let q = 0; q < 12; q++) { const k = this.scan = (this.scan + 1) % this.chunks.length, m = this.chunks[k]; if (!m.visible) continue; const d = Math.abs(OX + (k % MX * CX + CX / 2) * S - this.px); if (m.userData.lod ? d < 40 : d > 52) { this.dirty.add(k); break; } }   // 横に長い敷地: 近づいた所は細かく、離れた所は粗く作り直す
    let n = 0; const t0 = performance.now(); for (const k of this.dirty) { this.dirty.delete(k); this.rebuild(k); const t = performance.now() - t0; if (++n >= budget ? t > 3 : t > 5) break; }
    for (const I2 of this.live) if (!Ce.islands.includes(I2)) { if (I2.done && this.dirty.size && (I2.wait = (I2.wait || 0) + 1) < 40) { I2.mesh.matrix.makeTranslation(0, I2.p[1] - I2.c[1], 0); I2.mesh.matrixWorldNeedsUpdate = true; continue; }   // 着地した塊は、組み直しが済むまで見せておく
      this.scene.remove(I2.mesh); I2.mesh.geometry.dispose(); this.live.delete(I2); }
    for (const I2 of Ce.islands) { I2.age = (I2.age || 0) + 1; if (!I2.mesh || (I2.dirty && I2.age > (I2.cells.length > 300 ? 4 : 2))) this.island(I2); M4.compose(VV.set(I2.p[0], I2.p[1], I2.p[2]), QQ.set(I2.q[0], I2.q[1], I2.q[2], I2.q[3]), ONE); M4.multiply(T4.makeTranslation(-I2.c[0], -I2.c[1], -I2.c[2])); I2.mesh.matrix.copy(M4); I2.mesh.matrixWorldNeedsUpdate = true; }
    if (n) this.cost += (performance.now() - t0 - this.cost) * .2; return n > 0 || Ce.islands.length > 0;
  }
}
const M4 = new THREE.Matrix4(), T4 = new THREE.Matrix4(), QQ = new THREE.Quaternion(), VV = new THREE.Vector3(), ONE = new THREE.Vector3(1, 1, 1);
// 遠景の形から三角形を減らす: 同じ平面にあって見た目も同じ四角どうしを、縦横につないで大きな1枚にする。見た目は変わらない
function slim(g) {
  const P = g.attributes.position.array, N = g.attributes.normal.array, A = g.attributes.aS.array, I = g.index.array, M = new Map(), rest = [], q = v => Math.round(v * 1000);
  for (let i = 0; i < I.length; i += 6) {
    const v = [...new Set([I[i], I[i + 1], I[i + 2], I[i + 3], I[i + 4], I[i + 5]])], a = v[0], n = [N[a * 4], N[a * 4 + 1], N[a * 4 + 2]], ax = n.findIndex(k => Math.abs(k) === 127); if (v.length !== 4 || ax < 0) { rest.push(i); continue; }
    const u = (ax + 1) % 3, w = (ax + 2) % 3; let u0 = 1e9, u1 = -1e9, w0 = 1e9, w1 = -1e9, ok = true; for (const k of v) { const x = q(P[k * 3 + u]), y = q(P[k * 3 + w]); u0 = Math.min(u0, x); u1 = Math.max(u1, x); w0 = Math.min(w0, y); w1 = Math.max(w1, y); }
    const d = q(P[a * 3 + ax]); for (const k of v) { const x = q(P[k * 3 + u]), y = q(P[k * 3 + w]); if (q(P[k * 3 + ax]) !== d || (x !== u0 && x !== u1) || (y !== w0 && y !== w1)) ok = false; for (let j = 0; j < 4; j++) if (A[k * 4 + j] !== A[a * 4 + j]) ok = false; }
    if (!ok || u0 === u1 || w0 === w1) { rest.push(i); continue; } const key = ax + (n[ax] > 0 ? '+' : '-') + d + ',' + A[a * 4] + ',' + A[a * 4 + 1] + ',' + A[a * 4 + 2] + ',' + A[a * 4 + 3]; let L = M.get(key); if (!L) M.set(key, L = []); L.push([u0, u1, w0, w1]);
  }
  const p2 = [], n2 = [], a2 = [], i2 = []; let c = 0;
  for (const i of rest) { const m = new Map(); for (let k = 0; k < 6; k++) { const v = I[i + k]; if (!m.has(v)) { m.set(v, c++); p2.push(P[v * 3], P[v * 3 + 1], P[v * 3 + 2]); n2.push(N[v * 4], N[v * 4 + 1], N[v * 4 + 2], 0); a2.push(A[v * 4], A[v * 4 + 1], A[v * 4 + 2], A[v * 4 + 3]); } i2.push(m.get(v)); } }
  const join = (L, a, b, s, e) => { L.sort((x, y) => x[a] - y[a] || x[b] - y[b] || x[s] - y[s]); const o = []; for (const r of L) { const t = o[o.length - 1]; if (t && t[a] === r[a] && t[b] === r[b] && Math.abs(t[e] - r[s]) < 2) t[e] = Math.max(t[e], r[e]); else o.push(r); } return o; };
  for (const [key, L0] of M) {
    const ax = +key[0], sg = key[1] === '+' ? 1 : -1, z = key.slice(2).split(',').map(Number), d = z[0] / 1000, u = (ax + 1) % 3, w = (ax + 2) % 3; for (const [u0, u1, w0, w1] of join(join(L0, 2, 3, 0, 1), 0, 1, 2, 3)) {
      for (const [x, y] of [[u0, w0], [u1, w0], [u1, w1], [u0, w1]]) { const v = [0, 0, 0], n = [0, 0, 0, 0]; v[ax] = d; v[u] = x / 1000; v[w] = y / 1000; n[ax] = 127 * sg; p2.push(...v); n2.push(...n); a2.push(z[1], z[2], z[3], z[4]); } if (sg > 0) i2.push(c, c + 1, c + 2, c, c + 2, c + 3); else i2.push(c, c + 2, c + 1, c, c + 3, c + 2); c += 4;
    }
  }
  const o = new THREE.BufferGeometry(); o.setAttribute('position', new THREE.BufferAttribute(new Float32Array(p2), 3)); o.setAttribute('normal', new THREE.BufferAttribute(new Int8Array(n2), 4, true)); o.setAttribute('aS', new THREE.BufferAttribute(new Uint8Array(a2), 4, false)); o.setIndex(new THREE.BufferAttribute(c > 65535 ? new Uint32Array(i2) : new Uint16Array(i2), 1)); return o;
}
// 遠くに置く廃墟: 粗い形を1枚にまとめて返す
let plain = false;   // true なら、中の面をさらに省く（巨大廃墟を遠くから見る時）
export function farGeometry(cells, far) {
  plain = !!far;  at = (a, b, c) => cells.at(a, b, c); nv = ni = 0; let first = true;
  for (let x = 0; x < NX; x += CX) for (let y = 0; y < NY; y += CY) for (let z = 0; z < NZ; z += CZ) { const L = []; for (let b = y; b < y + CY; b++) for (let c = z; c < z + CZ; c++) for (let a = x; a < x + CX; a++) { const i = cells.grid[idx(a, b, c)]; if (i >= 0) L.push(i); } if (!L.length) continue; const v = nv, e = ni; begin(cells, x, y, z); if (!first) { nv = v; ni = e; } first = false; emit(L, true); }
  return slim(bake(null, true));
}
// もっと遠く用: 2x2x2 セルを1つにまとめた、さらに粗い形
const NX2 = NX / 2, NY2 = NY / 2, NZ2 = NZ / 2, cn = new Uint8Array(NX2 * NY2 * NZ2), cw = new Uint8Array(NX2 * NY2 * NZ2), ci = new Int32Array(NX2 * NY2 * NZ2);
export function coarseGeometry(Ce) {
  cn.fill(0); cw.fill(0); ci.fill(-1); for (let i = 0; i < Ce.n; i++) { if (Ce.state[i] !== 1) continue; const k = (Ce.gx[i] >> 1) + NX2 * ((Ce.gz[i] >> 1) + NZ2 * (Ce.gy[i] >> 1)); if (Ce.type[i] === T.WIN) cw[k]++; else { cn[k]++; if (ci[k] < 0 || Ce.ext[i] & 48) ci[k] = i; } }
  const on = (a, b, c) => { if (a < 0 || b < 0 || c < 0 || a >= NX2 || b >= NY2 || c >= NZ2) return 0; const k = a + NX2 * (c + NZ2 * b); return cn[k] + cw[k] >= 3 ? cn[k] >= cw[k] ? 1 : 2 : 0; };
  nv = ni = 0; for (let b = 0; b < NY2; b++) for (let c = 0; c < NZ2; c++) for (let a = 0; a < NX2; a++) {
    const s = on(a, b, c); if (!s) continue; const k = a + NX2 * (c + NZ2 * b), i = ci[k], sk = i >= 0 ? SKINS[Ce.skin[i]] : null, B = i >= 0 ? Ce.blds[Ce.bld[i]] : null, od = i >= 0 ? Ce.orig[i] : 0, ex = i >= 0 ? Ce.ext[i] : 0;
    for (let d = 0; d < 6; d++) {
      if (d === 3) continue; const n = DIR[d]; if (on(a + n[0], b + n[1], c + n[2])) continue; if (s === 2) pen(SURF.GLASS, GREY); else if (d === 2) pen(sk.top, B.roofTint || GREY); else if (ex >> d & 1) pen(sk.ext, B.tint || GREY); else if (od >> d & 1) { pen(sk.cut, [120, 118, 112]); } else { pen(sk.in, [70, 70, 68]); }
      room(4, 6); const q = FACE[d].map(v => { const x = a + v[0], y = b + v[1], z = c + v[2], j = () => 0; return vert(x * 2 * S + OX + j(1), y ? y * 2 * S + j(2) : 0, z * 2 * S + OZ + j(3), n[0], n[1], n[2]); }); tri(q[0], q[1], q[2]); tri(q[0], q[2], q[3]);
    }
  }
  return slim(bake(null, true));
}
// 自由な部品（階段・配管など）を同じ素材で作る
export function build(fn) { nv = ni = 0; fn(); return bake(null, true); }
