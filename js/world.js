// 地続きの世界。長さはm、x=東, z=南が正, y=高さ。
// 計算は「いま居る敷地」の座標で行うので、世界のほうを縮めてずらし、敷地に重ねる（setFrame）。
import * as THREE from 'three';
import { SITES, HW, HWY, MEGAP, buildSite } from './sites.js';
import { Plan } from './ruins.js';
import { Cells } from './building.js';
import { farGeometry, coarseGeometry, build as buildFree, bar, pen } from './mesh.js';
import { NX, NZ, S } from './physics.js';
import { U, setUnit, buildingMaterial, mergeStatic, SURF, SKINS } from './looks.js';
import { kit } from './kit.js';
import { HAZE, dome, padsMaterial, landMaterial, roadMaterial, waterMaterial, leafMaterial, plants, farTree, townMaterial } from './land.js';
import { scene, M, camera, view } from './core.js';
void NX, NZ;
const clamp = (v, a, b) => v < a ? a : v > b ? b : v, RND = s => () => (s = s * 16807 % 2147483647) / 2147483647, sm = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
export const W = new THREE.Group(); W.matrixAutoUpdate = false; scene.add(W);
export const SUN = new THREE.Vector3(-23.1, 25.3, 11).normalize();
// ---------- 座標 ----------
export const F = { id: 0, u: SITES[0].u, x: SITES[0].x, y: SITES[0].y, z: SITES[0].z };
export function setFrame(id) { const q = SITES[id]; F.id = id; F.u = q.u; F.x = q.x; F.y = q.y; F.z = q.z; W.matrix.makeScale(1 / q.u, 1 / q.u, 1 / q.u).setPosition(-q.x / q.u, -q.y / q.u, -q.z / q.u); W.matrixWorldNeedsUpdate = true; W.updateMatrixWorld(true); setUnit(q.u); U.uO.value.set(q.x, q.y, q.z); }
export const wx = x => x * F.u + F.x, wz = z => z * F.u + F.z, lx = X => (X - F.x) / F.u, lz = Z => (Z - F.z) / F.u, ly = Y => (Y - F.y) / F.u;

// ---------- 道 ----------
const MU = MEGAP.u, ZF = MEGAP.z + 21 * MU + 26, TWX = MEGAP.x + 42 * MU;   // 巨大廃墟の手前の道の位置、主塔の正面
const MAIN = [[8, 74], [8.5, 45], [7.8, 18], [7, -10], [5, -44], [2.4, -78], [.6, -118], [1, -146], [1, -184], [0, -212], [-.4, -250], [0, -300], [-.5, -350], [1, -400], [3, -440], [4, -500], [3, -560], [4, -620], [9, -664], [12, -740], [8, -830], [-10, -960], [20, -1120], [70, -1290], [120, -1440], [190, -1610], [245, -1790], [TWX, ZF]];
export const ROADS = [
  { id: 'main', p: MAIN, w: z => z > -186 ? 3.4 : 4.4, need: z => z > -12 ? 0 : z > -44 ? 1 : z > -80 ? 3 : z > -122 ? 4 : z > -130 ? 5 : z > -243 ? 7 : z > -276 ? 9 : z > -322 ? 11 : z > -380 ? 13 : z > -484 ? 15 : z > -590 ? 17 : z > -640 ? 18 : 22 },
  { id: 'eki', p: [[5.2, -43.8], [20, -43.6], [42, -43.4]], w: () => 2.6, need: () => 4 }, { id: 'hw', p: [[4, -51.6], [-20, -51.6], [-43, -52]], w: () => 2.7, need: () => 5 },
  { id: 'ind', p: [[-.3, -231], [40, -231], [74, -230], [80, -224]], w: () => 3.6, need: () => 9 }, { id: 'port', p: [[-.3, -253.6], [-50, -253.6], [-92, -254]], w: () => 3.6, need: () => 10 },
];
// 塀ぎわの敷地どうしをつなぐ通り抜け（道は描かない）
const LINKS = [[TWX, ZF + 10, TWX, ZF - 60, 40, 22], [-4, -545, -26, -545, 16, 18], [98, -232, 103, -250, 10, 10], [105, -288, 107, -306, 10, 11], [-119, -286, -119, -300, 12, 12], [-121, -346, -121, -360, 12, 13], [-66, -80, -66, -88, 9, 6], [-66, -128, -66, -136, 9, 7]];
for (const R of ROADS) { const c = new THREE.CatmullRomCurve3(R.p.map(q => new THREE.Vector3(q[0], 0, q[1])), false, 'catmullrom', .4), n = Math.ceil(c.getLength() / 3); c.arcLengthDivisions = n * 6; R.pts = c.getSpacedPoints(n).map(v => [v.x, v.z, 0]); R.len = c.getLength(); }
const RAIL = { p: [[84, 90], [86, 20], [87, -60], [91, -110], [103, -160], [128, -200], [142, -260], [150, -330], [156, -420], [176, -540], [220, -700], [300, -900], [420, -1200], [640, -1500]], w: () => 2.4 }, RIVER = [[460, -96], [300, -138], [200, -150], [120, -152], [40, -159], [-10, -165], [-46, -188], [-96, -211], [-150, -213], [-260, -205]];
const RP = (() => { const c = new THREE.CatmullRomCurve3(RIVER.map(q => new THREE.Vector3(q[0], 0, q[1]))); return c.getSpacedPoints(110).map(v => [v.x, v.z]); })();
{ const c = new THREE.CatmullRomCurve3(RAIL.p.map(q => new THREE.Vector3(q[0], 0, q[1]))), n = Math.ceil(c.getLength() / 6); RAIL.pts = c.getSpacedPoints(n).map(v => [v.x, v.z, 0]); }

// ---------- 地形の高さ ----------
const hs = (x, y) => { let h = Math.imul(x, 374761393) ^ Math.imul(y, 668265263); h = Math.imul(h ^ (h >>> 13), 1274126177); return ((h ^ (h >>> 16)) >>> 0) / 4294967296; };
export function vn(x, y) { const X = Math.floor(x), Y = Math.floor(y); let f = x - X, g = y - Y; f = f * f * (3 - 2 * f); g = g * g * (3 - 2 * g); return (hs(X, Y) * (1 - f) + hs(X + 1, Y) * f) * (1 - g) + (hs(X, Y + 1) * (1 - f) + hs(X + 1, Y + 1) * f) * g; }
const fbm = (x, y) => vn(x, y) * .55 + vn(x * 2.1 + 5, y * 2.1) * .28 + vn(x * 4.3, y * 4.3 + 9) * .17;
const seg = (x, z, P) => { let b = 1e9, k = 0; for (let i = 0; i < P.length; i++) { const d = (x - P[i][0]) ** 2 + (z - P[i][1]) ** 2; if (d < b) { b = d; k = i; } } let best = Math.sqrt(b), t = k; for (const j of [k - 1, k]) { if (j < 0 || j + 1 >= P.length) continue; const ax = P[j][0], az = P[j][1], bx = P[j + 1][0] - ax, bz = P[j + 1][1] - az, q = clamp(((x - ax) * bx + (z - az) * bz) / (bx * bx + bz * bz || 1), 0, 1), d = Math.hypot(x - ax - bx * q, z - az - bz * q); if (d <= best) { best = d; t = j + q; } } return [best, t]; };
const coast = z => z > -120 ? -300 - sm(-120, 60, z) * 420 : z > -470 ? -172 - sm(-200, -120, z) * 128 : -172 - sm(-470, -640, z) * 470 - sm(-1180, -1700, z) * 2300;
const WATER = -6; export const SEA = WATER;
function natural(x, z) {
  let h = 3 + (fbm(x * .011, z * .011) - .5) * 3.4 * sm(0, 90, Math.abs(x) + 30) + (vn(x * .07, z * .07) - .5) * .5; h += 5.2 * sm(-92, 4, z); 
  h += sm(175, 430, x) * (26 + 60 * fbm(x * .004 + 3, z * .004)) * sm(-1500, -200, -Math.abs(z + 380) - 400 + 600) ;   // 右手の丘
  { const dx = (x - MEGAP.x) / 2350, dz = (z - MEGAP.z) / 800, q = Math.max(0, 1 - dx * dx * dx * dx - dz * dz); h += (MEGAP.y - 3) * sm(0, .72, q) + 26 * (fbm(x * .006, z * .006) - .5) * sm(0, .3, q); }   // 巨大廃墟の丘
  h += 46 * sm(120, 520, z) * fbm(x * .005 + 2, z * .005) * 1.6;
  const c = coast(z), far = sm(-2900, -3900, z); if (x < c + 26) h = h + (-15 - h) * sm(26, -14, x - c);
  { const m = far * (60 + 420 * fbm(x * .0011 + 7, z * .0014)) * (.45 + .55 * sm(-900, 900, x)); if (m > 0) h = Math.max(h, m - 20 * (1 - far)); }   // 遠い山並み
  for (const [X, Z, R, T] of [[-820, -1050, 190, 46], [-1180, -820, 240, 60], [-1650, -1000, 260, 70]]) { const d = Math.hypot((x - X) / R, (z - Z) / R / .5); if (d < 1) h = Math.max(h, -15 + (T + 15) * (1 - d * d) * (.7 + .5 * fbm(x * .02, z * .02))); }   // 島
  if (z > -330 && z < 0 && x > -300) { const d = seg(x, z, RP)[0]; if (d < 24) h = h + (-10 - h) * sm(19, 10.5, d); }
  return h;
}
export function rectDist(q, x, z) { return Math.max(Math.abs(x - q.cx) - q.hx, Math.abs(z - q.z) - q.half); }   // 敷地の縁までの距離。中なら負
for (const R of ROADS) { const raw = R.pts.map(p => { let h = natural(p[0], p[1]); for (const q of SITES) { const d = rectDist(q, p[0], p[1]); if (d < 10) h = h + (q.y - h) * sm(10, 0, d); } return h; }); if (R.id === 'main') for (let i = 0; i < raw.length; i++) { const z = R.pts[i][1]; if (z < -142 && z > -188) raw[i] = 3.4; } let a = raw; for (let k = 0; k < 6; k++) a = a.map((v, i) => (v * 2 + a[Math.max(0, i - 1)] + a[Math.min(a.length - 1, i + 1)]) / 4); R.pts.forEach((p, i) => { p[2] = a[i]; }); }
{ let a = RAIL.pts.map(p => Math.max(3.5, natural(p[0], p[1]))); for (let k = 0; k < 40; k++) a = a.map((v, i) => (v * 2 + a[Math.max(0, i - 1)] + a[Math.min(a.length - 1, i + 1)]) / 4); RAIL.pts.forEach((p, i) => { p[2] = a[i] + .3; }); }
const lerpP = (P, t) => { const i = Math.min(P.length - 2, t | 0), f = t - i; return P[i][2] + (P[i + 1][2] - P[i][2]) * f; };
// 平らにした後の高さ。河はそのまま残す（橋は ground で足す）
export function H(x, z) {
  let h = natural(x, z); const wet = h < WATER + 5.5;
  if (!wet || z > -100) for (const R of ROADS) { if (x < -110 || x > (z < -900 ? 330 : 100) || z > 80 || z < ZF - 30) break; const [d, t] = seg(x, z, R.pts), w = R.w(z) + .8; if (d < w + 9) h = h + (lerpP(R.pts, t) - h) * sm(w + 9, w, d); }
  if (x > 60 && x < 700 && z > -1520) { const [d, t] = seg(x, z, RAIL.pts); if (d < 15 && !wet) h = h + (lerpP(RAIL.pts, t) - .35 - h) * sm(15, 3.6, d); }
  for (const q of SITES) { const m = 4 + 5 * q.u, d = rectDist(q, x, z); if (d < m) h = h + (q.y - h) * sm(m, .2, d); } return h;
}
const BR = { z0: -146, z1: -184, w: 5.2 };   // 川を渡る橋
export function ground(x, z) { const h = H(x, z); if (z < BR.z0 + 4 && z > BR.z1 - 4) { const [d, t] = seg(x, z, ROADS[0].pts); if (d < BR.w) return Math.max(h, lerpP(ROADS[0].pts, t) + .06); } return h; }

// ---------- 入れる範囲。更地が増えるほど広がる ----------
export const openAt = (id, n) => n >= SITES[id].need;
const caps = []; for (const R of ROADS) for (let i = 0; i + 1 < R.pts.length; i++) { const a = R.pts[i], b = R.pts[i + 1]; caps.push([a[0], a[1], b[0], b[1], R.id === 'main' ? (a[1] > -150 ? 8.5 : a[1] > -186 ? 4.6 : 15) : 6.5, R.need((a[1] + b[1]) / 2), a[1] > 15]); } for (const L of LINKS) caps.push([...L, false]);
// トラックの通り道は、重機も通れる
function viaCaps() { for (const k in VIA) { const q = SITES[k], w = clamp(q.u * 5, 5, 26); let l = null; for (const p of [...VIA[k], [0, 0]]) { const e = typeof p === 'string' ? ROADS.find(r => r.id === p).pts.at(-1) : p; const g = p[0] === 0 && p[1] === 0 ? [clamp(l[0], q.x - q.u * 16, q.x + q.u * 16), clamp(l[1], q.z - q.u * 16, q.z + q.u * 16)] : e; if (l) caps.push([l[0], l[1], g[0], g[1], w, q.need, false]); l = g; } } }
// 開いた敷地のまわりは、道でなくても歩ける。となりの敷地や道へ、どの辺からでも真っすぐ行ける（川や海の中と、まだ開いていない敷地は除く）
const PIERS = [], ROUND = 14, dry = (x, z) => ground(x, z) > -1, inCap = (c, x, z, m = 0) => { const bx = c[2] - c[0], bz = c[3] - c[1], t = clamp(((x - c[0]) * bx + (z - c[1]) * bz) / (bx * bx + bz * bz || 1), 0, 1); return Math.hypot(x - c[0] - bx * t, z - c[1] - bz * t) < c[4] - m; };
// 129 より東には、壊せない背景の建物が立っている
export function around(x, z, n) { let k = false; for (const q of SITES) { const d = rectDist(q, x, z); if (n < q.need) { if (d < .3) return false; } else if (d < ROUND && !q.mega) k = true; } return k && x < 129 && dry(x, z) && !PIERS.some(p => Math.abs(p[0] - x) < 2 && Math.abs(p[1] - z) < 2); }
// wait: まだ組み立て終わっていない敷地。縁で待ってもらう
function free(x, z, n, wait) {
  if (wait >= 0 && rectDist(SITES[wait], x, z) < -.3) return false; for (const q of SITES) if (n >= q.need && rectDist(q, x, z) < -.6 * q.u) return true;
  for (const c of caps) if (n >= c[5] && !c[6] && inCap(c, x, z, -.01) && ground(x, z) > -1.6) return true; return around(x, z, n);
}
// 点(x,z)を、入れる範囲の中へ戻す。範囲内なら null
export function fit(x, z, n, wait) {
  if (free(x, z, n, wait)) return null; let b = null, bd = 1e9; const add = (X, Z) => { const d = (X - x) ** 2 + (Z - z) ** 2; if (d < bd && free(X, Z, n, wait)) { bd = d; b = [X, Z]; } };
  for (const q of SITES) { const o = n >= q.need, e = q.id === wait ? -.29 : o ? null : .31; if (e !== null && rectDist(q, x, z) < e) { const h = q.half + e, w = q.hx + e; add(q.cx - w, z); add(q.cx + w, z); add(x, q.z - h); add(x, q.z + h); } if (!o || q.id === wait) continue; for (const m of q.mega ? [-.61 * q.u] : [ROUND - .01, -.61 * q.u]) add(clamp(x, q.cx - q.hx - m, q.cx + q.hx + m), clamp(z, q.z - q.half - m, q.z + q.half + m)); }
  for (const c of caps) { if (n < c[5] || c[6]) continue; const bx = c[2] - c[0], bz = c[3] - c[1], t = clamp(((x - c[0]) * bx + (z - c[1]) * bz) / (bx * bx + bz * bz || 1), 0, 1), px = c[0] + bx * t, pz = c[1] + bz * t, l = Math.hypot(x - px, z - pz) || 1; add(px + (x - px) / l * c[4], pz + (z - pz) / l * c[4]); }
  if (bd > .05) for (let r = .1; r < 4 && r * r < bd; r += r < 1 ? .1 : .4) for (let k = 0; k < 24; k++) add(x + Math.cos(k * .2618) * r, z + Math.sin(k * .2618) * r);   // 水ぎわなど、縁が真っすぐでない所は、すぐ近くを探す
  return b;
}
export const span = n => { let a = -60, b = 60, c = -60, d = 40; for (const q of SITES) if (n >= q.need) { a = Math.min(a, q.cx - q.hx); b = Math.max(b, q.cx + q.hx); c = Math.min(c, q.z - 60); } return [a, b, c, d]; };
export const siteAt = (x, z, pad = 0) => { for (const q of SITES) if (Math.abs(x - q.cx) < q.hx + pad && Math.abs(z - q.z) < q.half + pad) return q.id; return -1; };


// ---------- トラックの通り道 ----------
// 幹線に接していない敷地は、手前の敷地の端を通って入る
const VIA = { 6: ['eki'], 8: ['hw'], 9: ['hw', [-44.5, -62], [-44.5, -100]], 10: ['hw', [-44.5, -62], [-44.5, -146]], 14: ['ind'], 15: ['ind', [78, -228], [79, -262]], 18: ['ind', [78, -228], [80, -290], [84, -318]], 16: ['port'], 19: ['port', [-93, -258], [-94, -314]], 22: ['port', [-93, -258], [-94, -346], [-94, -376]], 27: [[TWX - 24, ZF], [MEGAP.x - 84 * MU, ZF]] };
const mainAt = z => { const P = ROADS[0].pts; let b = 0; for (let i = 0; i < P.length; i++) if (Math.abs(P[i][1] - z) < Math.abs(P[b][1] - z)) b = i; return b; };
function branch(id) {   // [幹線の番号, 幹線から敷地の門までの点の列]
  const q = SITES[id], v = VIA[id], M0 = ROADS[0].pts; if (v) { const o = []; let i = M0.length - 1; for (const p of v) if (typeof p === 'string') { const R = ROADS.find(r => r.id === p).pts; i = mainAt(R[0][1]); o.push(...R.slice(1)); } else o.push(p); const l = o[o.length - 1], h = q.u * 18.5; o.push([clamp(l[0], q.x - h, q.x + h), clamp(l[1], q.z - h, q.z + h)]); return [i, o]; }
  const z = clamp(q.z + q.half * .5, -662, 20), i = mainAt(z), s = Math.sign(M0[i][0] - q.x) || 1; return [i, [[q.x + s * q.u * 18.5, z]]];
}
// 幹線に面した敷地: 道から門までを必ずつなぐ（道の幅の外にすき間があると、入ることも出ることもできない）
viaCaps(); for (const q of SITES) if (!VIA[q.id]) { const [i, [g]] = branch(q.id), a = ROADS[0].pts[i]; caps.push([a[0], a[1], g[0], g[1], clamp(q.u * 5, 5, 26), q.need, false]); }
// from=-1 は街の外（手前）。side: 左側通行のずらし
export function route(from, to, side = .5) {
  const M0 = ROADS[0].pts, [ib, pb] = branch(to), [ia, pa] = from < 0 ? [0, []] : branch(from), P = [...pa.slice().reverse()], st = ib >= ia ? 1 : -1; for (let i = ia; i !== ib + st; i += st) P.push([M0[i][0], M0[i][1]]); P.push(...pb); const n = P.length;
  return P.map((p, i) => { if (i === n - 1) return p; const a = P[Math.max(0, i - 1)], b = P[Math.min(n - 1, i + 1)], l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1; return [p[0] + (b[1] - a[1]) / l * side, p[1] - (b[0] - a[0]) / l * side]; });
}

// ---------- 工場の土地。2mのマスで、更地はどこでも、道の上は高架だけ ----------
export const TILE = 2; const kinds = new Map(), rowCaps = new Map(), hts = new Map(); let kindKey = '', isClear = () => false, kindN = 0;
export const lotTiles = q => q.tiles || (q.tiles = [Math.ceil((q.cx - q.hx + .9) / TILE - .5), Math.ceil((q.z - q.half + .9) / TILE - .5), Math.floor((q.cx + q.hx - .9) / TILE - .5), Math.floor((q.z + q.half - .9) / TILE - .5)]);
export function setLand(n, clear) { const k = n + ':' + SITES.map(q => clear(q.id) ? 1 : 0).join(''); if (k === kindKey) return false; kindKey = k; kindN = n; isClear = clear; kinds.clear(); return true; }
// 0 = 使えない、1000 = 道など（高架だけ）、1+id = 更地
export function landAt(gx, gz) {
  const k = gx * 16384 + gz; let v = kinds.get(k); if (v !== undefined) return v; v = 0; const x = (gx + .5) * TILE, z = (gz + .5) * TILE; let no = false;
  for (const q of SITES) { const d = rectDist(q, x, z); if (d > 1.6) continue; if (!isClear(q.id)) { no = true; break; } const t = lotTiles(q); if (gx >= t[0] && gx <= t[2] && gz >= t[1] && gz <= t[3]) { v = 1 + q.id; break; } v = 1000; }
  if (no) v = 0; else if (!v) { let L = rowCaps.get(gz); if (!L) { L = caps.filter(c => z > Math.min(c[1], c[3]) - c[4] && z < Math.max(c[1], c[3]) + c[4]); rowCaps.set(gz, L); } for (const c of L) { if (kindN < c[5] || c[6]) continue; const bx = c[2] - c[0], bz = c[3] - c[1], t = clamp(((x - c[0]) * bx + (z - c[1]) * bz) / (bx * bx + bz * bz || 1), 0, 1); if (Math.hypot(x - c[0] - bx * t, z - c[1] - bz * t) < c[4] - .4) { v = 1000; break; } }  if (!v && around(x, z, kindN)) v = 1000; }
  kinds.set(k, v); return v;
}
// 高さ（4mおきに計って、間はなめらかに）。敷地の中は平ら
const node = (i, j) => { const k = i * 8192 + j; let v = hts.get(k); if (v === undefined) hts.set(k, v = ground(i * 4, j * 4)); return v; };
export function hgt(x, z) { for (const q of SITES) if (rectDist(q, x, z) < .1) return q.y; const X = x / 4, Z = z / 4, i = Math.floor(X), j = Math.floor(Z), f = X - i, g = Z - j; return (node(i, j) * (1 - f) + node(i + 1, j) * f) * (1 - g) + (node(i, j + 1) * (1 - f) + node(i + 1, j + 1) * f) * g; }
export const onPave = (x, z) => { for (const R of ROADS) if (z > R.pts[0][1] - 4000 && seg(x, z, R.pts)[0] < R.w(z) + .6) return true; return false; };

// ---------- 大地の形 ----------
const steps = (a, b, fn) => { const o = [a]; while (o[o.length - 1] < b) o.push(o[o.length - 1] + fn(o[o.length - 1])); return o; };
// 地面の三角形を、起伏と色の変わり目だけ残して減らす（二等辺三角形の入れ子。となりどうしで必ず頂点が合うので、すき間ができない）
function thin(X, Zs, P, G, nx, nz) {
  let T = 1; while (T < Math.max(nx, nz) - 1) T *= 2; const W = T + 1, er = new Float32Array(W * W), id = (i, j) => Math.min(i, nx - 1) + nx * Math.min(j, nz - 1), far = new Float32Array(nx * nz);
  for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) { const x = X[i], z = Zs[j]; let d = 1e9; for (const q of SITES) d = Math.min(d, rectDist(q, x, z)); for (const R of ROADS) d = Math.min(d, Math.max(0, seg(x, z, R.pts)[0] - R.w(z) - 6)); far[i + nx * j] = Math.max(0, d); }
  const gap = (a, b, m) => { const ax = P[a * 3], az = P[a * 3 + 2], bx = P[b * 3] - ax, bz = P[b * 3 + 2] - az, l = bx * bx + bz * bz; if (!l) return 0; const t = clamp(((P[m * 3] - ax) * bx + (P[m * 3 + 2] - az) * bz) / l, 0, 1); let e = Math.abs(P[m * 3 + 1] - P[a * 3 + 1] - (P[b * 3 + 1] - P[a * 3 + 1]) * t), c = 0; for (let k = 0; k < 4; k++) c = Math.max(c, Math.abs(G[m * 4 + k] - G[a * 4 + k] - (G[b * 4 + k] - G[a * 4 + k]) * t)); return (e + c / 255 * .9) / (.05 + .0035 * far[m]); };   // 道と敷地の近くは細かいまま
  const n = T * T * 2 - 2, par = n - T * T; for (let i = n - 1; i >= 0; i--) {   // 小さい三角形から大きい方へ、ずれを伝える
    let k = i + 2, ax = 0, ay = 0, bx = 0, by = 0, cx = 0, cy = 0; if (k & 1) bx = by = cx = T; else ax = ay = cy = T; while ((k >>= 1) > 1) { const mx = (ax + bx) >> 1, my = (ay + by) >> 1; if (k & 1) { bx = ax; by = ay; ax = cx; ay = cy; } else { ax = bx; ay = by; bx = cx; by = cy; } cx = mx; cy = my; }
    const mx = (ax + bx) >> 1, my = (ay + by) >> 1, cX = mx + my - ay, cY = my + ax - mx, m = my * W + mx; let e = gap(id(ax, ay), id(bx, by), id(mx, my)); if (i < par) { e = Math.max(e, er[((ay + cY) >> 1) * W + ((ax + cX) >> 1)], er[((by + cY) >> 1) * W + ((bx + cX) >> 1)]); } er[m] = Math.max(er[m], e);
  }
  const I = [], out = (a, b, c) => { const ux = P[b * 3] - P[a * 3], uz = P[b * 3 + 2] - P[a * 3 + 2], vx = P[c * 3] - P[a * 3], vz = P[c * 3 + 2] - P[a * 3 + 2], s = uz * vx - ux * vz; if (Math.abs(s) < 1e-6) return; if (s > 0) I.push(a, b, c); else I.push(a, c, b); };
  const go = (ax, ay, bx, by, cx, cy) => { const mx = (ax + bx) >> 1, my = (ay + by) >> 1; if (Math.abs(ax - cx) + Math.abs(ay - cy) > 1 && er[my * W + mx] > 1) { go(cx, cy, ax, ay, mx, my); go(bx, by, cx, cy, mx, my); } else out(id(ax, ay), id(bx, by), id(cx, cy)); }; go(0, 0, T, T, T, 0); go(T, T, 0, 0, 0, T); return I;
}
function landGeometry() {
  const X = steps(-3900, 3700, x => { const a = Math.abs(x < 0 ? x + 20 : x - 10); return a < 40 ? 3 : a < 100 ? 5 : a < 170 ? 7 : a < 520 ? 14 + (a - 170) * .05 : a < 1900 ? 44 : 60 + (a - 1900) * .12; }), Zr = steps(-900, 5600, d => d < -160 ? 60 : d < -60 ? 12 : d < 84 ? 3 : d < 190 ? 4 : d < 420 ? 6 : d < 700 ? 10 : d < 900 ? 16 : d < 1900 ? 26 : d < 2700 ? 60 : 130), Zs = Zr.map(d => -d);
  const nx = X.length, nz = Zs.length, P = new Float32Array(nx * nz * 3), G = new Uint8Array(nx * nz * 4), I = [];
  for (let j = 0, k = 0; j < nz; j++) for (let i = 0; i < nx; i++, k++) {
    const x = X[i], z = Zs[j]; let h = H(x, z), dirt = .1, urb = .12, dm = 1e9, low = 0; const st = Math.max(i ? X[i] - X[i - 1] : 0, j ? Math.abs(Zs[j] - Zs[j - 1]) : 0);
    for (const q of SITES) { const d = rectDist(q, x, z); dm = Math.min(dm, d / (6 + q.u * 5)); if (d < -.7 * st - .4) low = Math.max(low, 2.7 * q.u); }
    let rd = 1e9; if (x > -120 && x < (z < -900 ? 340 : 110) && z > ZF - 30) for (const R of ROADS) rd = Math.min(rd, seg(x, z, R.pts)[0] - R.w(z)); const near = Math.max(sm(1, 0, dm), sm(7, .5, rd)); dirt = .12 + .42 * near + .2 * (vn(x * .06, z * .06) - .5); urb = .1 + .6 * near; const rail = x > 60 && x < 720 && z > -1520 ? sm(5, 2, seg(x, z, RAIL.pts)[0]) : 0;
    let grass = (.68 + .3 * fbm(x * .02, z * .02)) * (1 - .40 * near) * (1 - .8 * rail), rock = h < -4.5 ? .75 : h < -1 ? .4 : sm(60, 130, h) * .25; if (z < -1500 && dm < 1.6) { rock = Math.max(rock, .5 * sm(1.6, .2, dm)); grass *= .7; } P[k * 3] = x; P[k * 3 + 1] = h - low; P[k * 3 + 2] = z; G[k * 4] = clamp(grass, 0, 1) * 255; G[k * 4 + 1] = clamp(urb, 0, 1) * 255; G[k * 4 + 2] = clamp(dirt + rail * .5, 0, 1) * 255; G[k * 4 + 3] = clamp(rock, 0, 1) * 255;
    if (i && j) { const a = k - nx - 1, b = k - nx, c = k - 1; if (hs(i, j) < .5) I.push(a, c, b, b, c, k); else I.push(a, c, k, a, k, b); }
  }
  for (let k = 0; k < I.length; k += 3) { const t = I[k + 1]; I[k + 1] = I[k + 2]; I[k + 2] = t; }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(P, 3)); g.setAttribute('aG', new THREE.BufferAttribute(G, 4, true)); g.setIndex(I); g.computeVertexNormals(); g.setIndex(thin(X, Zs, P, G, nx, nz)); return g;
}
// 点の列に沿った帯。at(p,i) は [高さ, 左右の高さの差は無視]
function ribbon(out, P, w, y, kind, skip) { let L = 0, prev = -1; for (let i = 0; i < P.length; i++) { const a = P[Math.max(0, i - 1)], b = P[Math.min(P.length - 1, i + 1)], l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1, sx = -(b[1] - a[1]) / l, sz = (b[0] - a[0]) / l; if (i) L += Math.hypot(P[i][0] - P[i - 1][0], P[i][1] - P[i - 1][1]); if (skip && skip(P[i])) { prev = -1; continue; } const W2 = w(P[i][1]), k = out.P.length / 3; for (const s of [-1, 0, 1]) { const X = P[i][0] + sx * s * W2, Z = P[i][1] + sz * s * W2; out.P.push(X, y(X, Z, P[i]), Z); out.R.push(s * W2, L, W2, kind); } if (prev >= 0) for (const q of [0, 1]) out.I.push(prev + q, prev + q + 1, k + q, prev + q + 1, k + q + 1, k + q); prev = k; } }
const toGeo = o => { const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(o.P, 3)); g.setAttribute('aR', new THREE.Float32BufferAttribute(o.R, 4)); g.setIndex(o.I); g.computeVertexNormals(); return g; };

// ---------- 組み立て ----------
export const far = SITES.map(() => ({ mesh: null, rub: null })), PAD = 64;
export const padTex = new THREE.DataArrayTexture(new Uint8Array(PAD * PAD * 4 * SITES.length), PAD, PAD, SITES.length); padTex.magFilter = padTex.minFilter = THREE.LinearFilter; let pads = null;
export let farMat = null, farSee = null, flora = null, gates = []; const water = { m: null };
// 1枚の大きな形を、場所ごとの小さな形に分ける。画面の外の分を描かずに済む。頂点は共有し、どの三角形を描くかだけを分ける
function tiles(o, max = 4000) {
  const g = o.geometry, P = g.attributes.position.array, ps = g.attributes.position.itemSize, I = g.index ? g.index.array : Uint32Array.from({ length: P.length / ps }, (_, i) => i), n = I.length / 3, ce = k => { const v = [0, 0, 0]; for (let j = 0; j < 3; j++) for (let q = 0; q < 3; q++) v[q] += P[I[k * 3 + j] * ps + q] / 3; return v; }, cx = new Float32Array(n), cz = new Float32Array(n), out = []; for (let k = 0; k < n; k++) { const v = ce(k); cx[k] = v[0]; cz[k] = v[2]; }
  const cut = L => { if (L.length <= max) { out.push(L); return; } let a = 1e9, b = -1e9, c = 1e9, d = -1e9; for (const k of L) { a = Math.min(a, cx[k]); b = Math.max(b, cx[k]); c = Math.min(c, cz[k]); d = Math.max(d, cz[k]); } const K = b - a > d - c ? cx : cz; L.sort((p, q) => K[p] - K[q]); const h = L.length >> 1; cut(L.slice(0, h)); cut(L.slice(h)); }; cut(Array.from({ length: n }, (_, k) => k));
  const V3 = new THREE.Vector3(), big = P.length / ps > 65535; const R = out.map(L => { L.sort((a, b) => a - b); const q = new THREE.BufferGeometry(); for (const k in g.attributes) q.setAttribute(k, g.attributes[k]); const J = new (big ? Uint32Array : Uint16Array)(L.length * 3), box = new THREE.Box3(); L.forEach((k, i) => { for (let j = 0; j < 3; j++) { const v = J[i * 3 + j] = I[k * 3 + j]; box.expandByPoint(V3.set(P[v * ps], P[v * ps + 1], P[v * ps + 2])); } }); q.setIndex(new THREE.BufferAttribute(J, 1)); q.boundingBox = box; q.boundingSphere = box.getBoundingSphere(new THREE.Sphere()); q.boundingSphere.radius += 2; const m = new THREE.Mesh(q, o.material); m.position.copy(o.position); m.quaternion.copy(o.quaternion); m.scale.copy(o.scale); m.renderOrder = o.renderOrder; m.castShadow = o.castShadow; m.receiveShadow = o.receiveShadow; m.matrixAutoUpdate = false; m.updateMatrix(); return m; });
  return R;
}
let thinB = [];   // 電柱・線路・ガードレール。細いので、遠くでは描いても見えない
const split = G => { for (const o of [...G.children]) if (o.isMesh && !o.isInstancedMesh && (o.geometry.index ? o.geometry.index.count : o.geometry.attributes.position.count) > 12000) { const R = tiles(o, 3000); if (o.material.colorWrite === false) for (const m of R) { const q = m.geometry, n = q.index.count; q.setDrawRange(0, 0); m.onBeforeShadow = () => q.setDrawRange(0, n); m.onAfterShadow = () => q.setDrawRange(0, 0); } G.remove(o); G.add(...R); } };   // 影だけの形は、ふだんは何も描かない（mergeStatic と同じ）
const add = (o, cast = false, recv = true) => { o.matrixAutoUpdate = false; o.updateMatrix(); o.castShadow = cast; o.receiveShadow = recv; W.add(o); return o; };
export function buildLand() {
  scene.add(dome()); for (const m of tiles(new THREE.Mesh(landGeometry(), landMaterial()))) add(m).renderOrder = 3.5;   // 手前の物から先に描き、隠れる所の計算を省く
  { const o = { P: [], R: [], I: [] }; ROADS.forEach((R, i) => ribbon(o, R.pts, R.w, (x, z, p) => (p[1] < BR.z0 && p[1] > BR.z1 && !i ? p[2] : H(x, z)) + (i ? .045 : .06), 0)); ribbon(o, RAIL.pts, RAIL.w, (x, z, p) => p[2] + .02, 1); add(new THREE.Mesh(toGeo(o), roadMaterial())).renderOrder = 3.7; }
  { const m = water.m = waterMaterial(SUN), g = new THREE.PlaneGeometry(15000, 12000, 1, 1).rotateX(-Math.PI / 2), o = new THREE.Mesh(g, m); o.position.set(-900, WATER, -1500); o.renderOrder = 3.6; add(o, false, false); }
  // 敷地の地面
  { const P = [], N = [], A = [], I = []; for (const q of SITES) { const k = P.length / 3, h = q.half; for (const [a, b] of [[0, 0], [1, 0], [1, 1], [0, 1]]) { P.push(q.cx + (a * 2 - 1) * q.hx, q.y + .03, q.z + (b * 2 - 1) * h); N.push(0, 1, 0); A.push(a * .875 + .0625, b * .875 + .0625, q.id); } I.push(k, k + 2, k + 1, k, k + 3, k + 2); } const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(N, 3)); g.setAttribute('aP', new THREE.Float32BufferAttribute(A, 3)); g.setIndex(I); pads = add(new THREE.Mesh(g, padsMaterial(padTex))); pads.frustumCulled = false; }
  farMat = buildingMaterial(false, THREE.DoubleSide);
  farSee = buildingMaterial(true, THREE.DoubleSide); structures(); town(); plantsAll(); barriers();
}
// 作業中の敷地だけ、細かい地面に差しかえる
export function hidePad(id) { for (const q of SITES) lod(q.id); const p = pads.geometry.attributes.position; for (const q of SITES) for (let k = 0; k < 4; k++) p.setY(q.id * 4 + k, q.id === id ? -400 : q.y + .03); p.needsUpdate = true; }

// ---------- 敷地の建物の遠景（同じ設計図から作るので、近づいても同じ形）----------
const TC = new Cells(100000), TP = new Plan();
export function makeFar(id, gen, C, rubble, saved) {   // C を渡せば、壊れ具合のとおりに作り直す
  const q = SITES[id], f = far[id]; if (!C) { TC.reset(); TC.on = {}; buildSite(TP, id, gen); TP.commit(TC); C = TC; if (saved && !saved.old && saved.cn === C.n) { for (let i = 0; i < C.n; i++) if (C.state[i] === 1 && !saved.up(i)) C.drop(i); if (saved.dn) C.shift(saved.dn); rubble = saved.P.map(p => [p[2], p[3], p[4], p[1], shapeType[p[0]]]); } } drop(f, 'mesh'); drop(f, 'rub'); drop(f, 'low');
  if (C.standing) { const g = farGeometry(C); g.computeBoundingSphere(); { let t = 0; for (let i = 0; i < C.n; i++) if (C.state[i] === 1 && C.gy[i] > t) t = C.gy[i]; f.top = (t + 1) * S; } const o = f.mesh = new THREE.Mesh(g, farMat); place(o, q); o.castShadow = o.receiveShadow = true; { const g2 = q.mega ? farGeometry(C, true) : coarseGeometry(C); g2.computeBoundingSphere(); const o2 = f.low = new THREE.Mesh(g2, farMat); place(o2, q); o2.visible = false; } }
  const list = rubble || []; if (list.length) { const o = f.rub = new THREE.Mesh(rubbleGeo(list, q.mega ? 700 : 420), farMat); place(o, q); o.castShadow = o.receiveShadow = true; } bakePad(id, C, list); show(id, id !== F.id || !live); return f;
}
// 重機と視点の間に入った、よその建物を透かす
const seen = new Set(); export const seenAny = () => seen.size > 0; export function seeFar(x, y, z, extra, cb) {
  const c = camera.position, dx = c.x - x, dy = c.y - y, dz = c.z - z; for (const q of SITES) { if (q.id === F.id || q.mega) continue; const f = far[q.id]; if (!f.mesh && q.id !== extra) continue; const k = q.u / F.u, X = lx(q.x), Y = ly(q.y), Z = lz(q.z), h = 16.5 * k, H2 = (f.top || 12) * k; let t0 = 0, t1 = 1; for (const [o, d, a, b] of [[x, dx, X - h, X + h], [y, dy, Y - 1, Y + H2], [z, dz, Z - h, Z + h]]) { if (Math.abs(d) < 1e-6) { if (o < a || o > b) t1 = -1; continue; } let p = (a - o) / d, r = (b - o) / d; if (p > r) [p, r] = [r, p]; t0 = Math.max(t0, p); t1 = Math.min(t1, r); } const hit = t0 < t1; if (hit === seen.has(q.id)) continue; if (hit) seen.add(q.id); else seen.delete(q.id); if (f.mesh) f.mesh.material = hit ? farSee : farMat; if (f.rub) f.rub.material = hit ? farSee : farMat; if (q.id === extra) cb(hit); } }
let live = false; export const setLive = v => { live = v; };
const place = (o, q) => { o.position.set(q.x, q.y, q.z); o.scale.setScalar(q.u); o.updateMatrix(); o.matrixAutoUpdate = false; W.add(o); o.updateMatrixWorld(true); }, drop = (f, k) => { if (f[k]) { W.remove(f[k]); f[k].geometry.dispose(); f[k] = null; } };
export function show(id, v) { far[id].on = v; lod(id); }
// 遠さに応じて、細かい形と粗い形を切り替える
function lod(id) { const f = far[id], q = SITES[id], d = q.mega ? Math.hypot(Math.max(0, rectDist(q, wx(camera.position.x), wz(camera.position.z))), camera.position.y * F.u) : Math.hypot(wx(camera.position.x) - q.x, wz(camera.position.z) - q.z, camera.position.y * F.u) - q.half, lo = q.mega ? !SITES[F.id].mega && d > (f.lo ? 800 : 850) : d > (f.lo ? 450 : 470);   // 巨大廃墟に居る間は、端から端まで全部を細かい形で出しておく
  f.lo = lo; const m = f.on && id !== bare, ro = 1 + clamp(d, 0, 1900) / 1000; for (const o of [f.mesh, f.low, f.rub]) if (o) { o.renderOrder = ro; o.receiveShadow = d < 40; } if (f.mesh) f.mesh.visible = m && !lo; if (f.low) f.low.visible = m && lo; if (f.rub) f.rub.visible = f.on && (q.mega ? SITES[F.id].mega || d < 850 : d < 170); }
export function clearFar(id) { drop(far[id], 'mesh'); drop(far[id], 'rub'); drop(far[id], 'low'); bakePad(id, null, []); }
// 足元の瓦礫（まだ入っていない敷地）
const RSURF = [null, 'FRAC', 'FRAC', 'FRAC', 'BRICK', 'GLASS', 'KAWARA', 'TIMBER', 'RUST', 'SHEET'];
function rubbleGeo(L, max) { const st = Math.max(1, L.length / max), r = RND(9), big = st > 1 ? 1.12 : 1; return buildFree(() => { for (let k = 0; k < L.length; k += st) { const [x, y, z, s, t] = L[k | 0]; pen(SURF[RSURF[t] || 'FRAC'], [200, 200, 200]); const a = s * big, long = t === 7 || t === 8; bar(x, y, z, a * (long ? 2.6 : 1.1 + r() * .8), a * (long ? .4 : .6 + r() * .5), a * (long ? .5 : 1 + r() * .7), r() * 3, (r() - .5) * .9); } }); }
export const shapeType = [1, 1, 1, 4, 8, 8, 4, 1, 1, 1, 1, 7, 7, 6, 9, 8];   // 瓦礫の形 → 上の表の種類
// 建物の影と汚れを、敷地の地面に焼く
const hmap = new Float32Array(368 * 80);
export function bakePad(id, C, list, clean) {
  const o = padTex.image.data, b0 = PAD * PAD * 4 * id, sx = SUN.x / SUN.y, sz = SUN.z / SUN.y, W = SITES[id].W || 80; hmap.fill(0); const dirt = new Float32Array(W * 80); if (C) for (let i = 0; i < C.n; i++) if (C.state[i] === 1) { const k = C.gx[i] + W * C.gz[i]; hmap[k] = Math.max(hmap[k], C.gy[i] + 1); if (C.gy[i] < 3) dirt[k] = 1; } for (const p of list) { const a = (p[0] + 24) / S | 0, c = (p[2] + 24) / S | 0; if (a > 0 && c > 0 && a < W && c < 80) dirt[a + W * c] += .7; }
  const near = (a, c) => { let v = 0; for (let j = -3; j <= 3; j++) for (let i = -3; i <= 3; i++) { const X = a + i, Z = c + j; if (X >= 0 && Z >= 0 && X < W && Z < 80) v += Math.min(1, dirt[X + W * Z]) / (1.5 + i * i + j * j); } return v; };
  for (let y = 0; y < PAD; y++) for (let x = 0; x < PAD; x++) { const X = x / (PAD - 1) * W, Z = y / (PAD - 1) * 80, k = b0 + (x + y * PAD) * 4; let l = 0; for (const [jx, jz] of [[0, 0], [.7, .5], [-.6, .6], [.4, -.7]]) { let hit = 0; for (let h = .6; h < 40; h += .9) { const a = X + jx + sx * h | 0, c = Z + jz + sz * h | 0; if (a < 0 || c < 0 || a >= W || c > 79) break; const q = hmap[a + W * c]; if (q > h && q < h + 14) { hit = 1; break; } } l += hit; } o[k] = clean ? 26 + 40 * vn(x * .2, y * .2) : clamp(86 + 60 * (vn(x * .16 + id, y * .16) - .5) + near(X | 0, Z | 0) * 26, 0, 255); o[k + 1] = 0; o[k + 2] = 255 * (1 - l / 4 * .62); o[k + 3] = 255; }
  padTex.needsUpdate = true;
}

// ---------- 高架・線路・電柱・橋・港・煙突（壊さない物）----------
function structures() {
  const r = RND(41), P = (HWY.h + 1) * .66 + 4;
  // 高架の続き。敷地の所は、壊せる高架が埋める
  const dk = { P: [], R: [], I: [] }, bars = []; const runs = [[[HW.x - 40, 118], [HW.x - 12, 60], [HW.x - 1, 6], [HW.x, -36.6]], [[HW.x, -179.6], [HW.x - 2, -205], [HW.x - 16, -240], [HW.x - 17, -300], [HW.x - 20, -400], [HW.x - 60, -520], [HW.x - 150, -680], [HW.x - 330, -860]]], hw = HW.w / 2, y0 = HW.y + .66;
  for (const R of runs) { const c = new THREE.CatmullRomCurve3(R.map(q => new THREE.Vector3(q[0], 0, q[1]))), n = Math.ceil(c.getLength() / 7), Q = c.getSpacedPoints(n).map(v => [v.x, v.z, y0]); ribbon(dk, Q, () => hw - .5, (x, z, p) => p[2] + .02, 2); Q.forEach((p, i) => { if (i + 1 < Q.length) { const b = Q[i + 1], a = Math.atan2(-(b[1] - p[1]), b[0] - p[0]), l = Math.hypot(b[0] - p[0], b[1] - p[1]) + .25, mx = (p[0] + b[0]) / 2, mz = (p[1] + b[1]) / 2; bars.push([mx, y0 - .45, mz, l, .85, hw * 2, a, 0]); for (const s of [-1, 1]) { const ox = Math.sin(a) * s * (hw - .2), oz = Math.cos(a) * s * (hw - .2); if (r() > .06) bars.push([mx + ox, y0 + .55, mz + oz, l, 1.1, .35, a, 0]); } if (i % 3 === 1) { const g = H(mx, mz); if (g > -5) { PIERS.push([mx, mz]); bars.push([mx, (y0 - 1.6 + g) / 2 - .5, mz, 2.0, y0 - 1.6 - g + 1, 2.8, a, 0]); bars.push([mx, y0 - 1.5, mz, 2.2, 1.3, hw * 1.7, a, 0]); } else bars.push([mx, y0 - 1.5, mz, 2.2, 1.3, hw * 1.7, a, 0], [mx, -2, mz, 2.6, y0 + 1, 3.2, a, 0]); } } }); }
  void P; add(new THREE.Mesh(toGeo(dk), roadMaterial()));
  // 川の橋、護岸
  for (const s of [-1, 1]) bars.push([1 + s * 4.9, 3.9 + .1, -165, 42, .9, .3, Math.PI / 2, 0]); bars.push([1, 2.95, -165, 42, .9, 10, Math.PI / 2, 0]); for (const z of [-158, -172]) bars.push([1, -3, z, 2, 11, 8, Math.PI / 2, 0]);
  { const c = RAIL.pts, i0 = c.findIndex(p => seg(p[0], p[1], RP)[0] < 15); if (i0 > 0) { const p = c[i0 + 2] || c[i0]; bars.push([p[0], p[2] - .75, p[1], 46, 1.0, 5.2, Math.atan2(-(c[i0 + 4][1] - c[i0][1]), c[i0 + 4][0] - c[i0][0]), 0]); } }
  const conc = add(new THREE.Mesh(buildFree(() => { for (const b of bars) { pen(SURF.CONC, [205, 204, 198]); bar(...b); } }), farMat), true); void conc;
  const G = new THREE.Group(), K = kit(M, G), { CY, tube } = K, box = (w, h, d, m, x = 0, y = 0, z = 0, p = G) => { const o = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), m); o.position.set(x, y, z); o.castShadow = o.receiveShadow = true; p.add(o); return o; }, V = box; W.add(G);
  // 線路と架線柱
  { const R = RAIL.pts; for (let i = 0; i + 1 < R.length && R[i][1] > -620; i++) { const a = R[i], b = R[i + 1], y = (a[2] + b[2]) / 2 + .2, l = Math.hypot(b[0] - a[0], b[1] - a[1]), an = Math.atan2(-(b[1] - a[1]), b[0] - a[0]), mx = (a[0] + b[0]) / 2, mz = (a[1] + b[1]) / 2; for (const s of [-1, 1]) { const o = V(l + .1, .16, .1, M.rust, mx + Math.sin(an) * s * .72, y + .08, mz + Math.cos(an) * s * .72, G, .02); o.rotation.y = an; o.rotation.z = Math.atan2(b[2] - a[2], l); } if (R[i][1] > -330) for (let k = 0; k < 8; k++) { const t = (k + .5) / 8, o = V(.24, .14, 2.3, M.conc, a[0] + (b[0] - a[0]) * t, a[2] + (b[2] - a[2]) * t + .1, a[1] + (b[1] - a[1]) * t, G, .02); o.rotation.y = an; o.castShadow = false; } if (i % 5 === 2 && R[i][1] > -520) { for (const s of [-1, 1]) V(.26, 7.4, .26, M.rust, mx + Math.sin(an) * s * 3.6, y + 3.5, mz + Math.cos(an) * s * 3.6, G, .03).rotation.y = an; for (const h of [6.2, 7.0]) V(.12, .12, 7.4, M.rust, mx, y + h, mz, G, .02).rotation.y = an; for (let k = -3; k <= 3; k++) { const o = V(.07, .07, 1.5, M.rust, mx + Math.sin(an) * k, y + 6.6, mz + Math.cos(an) * k, G, .01); o.rotation.set(k & 1 ? .6 : -.6, an, 0, 'YXZ'); } } } }
  // 道ばたの電柱と電線
  { const Q = []; const R = ROADS[0].pts; for (let i = 6; i < R.length; i += 9) { if (R[i][1] < -600) break; const a = R[i], b = R[Math.min(i + 1, R.length - 1)], l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1, w = ROADS[0].w(a[1]) + .9, x = a[0] + (b[1] - a[1]) / l * -w, z = a[1] - (b[0] - a[0]) / l * -w; if (z < -142 && z > -188) continue; const y = H(x, z), ln = (r() - .5) * .14, o = CY(.13, .19, 8.6, M.conc, x, y + 4.2, z, G, 'y', 8); o.rotation.z = ln; V(1.7, .1, .1, M.rust, x - ln * 7.6, y + 7.7, z, G, .02); V(1.4, .1, .1, M.rust, x - ln * 7.1, y + 7.1, z, G, .02); if (r() < .3) CY(.26, .26, .8, M.steel, x - ln * 6 + .4, y + 6.2, z, G, 'y', 10); Q.push([x - ln * 7.6, y + 7.8, z]); } for (let i = 0; i + 1 < Q.length; i++) if (Math.abs(Q[i][2] - Q[i + 1][2]) < 40) for (const s of [-.75, .75]) { if (r() < .22) continue; const a = Q[i], b = Q[i + 1]; tube([[a[0] + s, a[1], a[2]], [(a[0] + b[0]) / 2 + s, (a[1] + b[1]) / 2 - 1 - r() * .8, (a[2] + b[2]) / 2], [b[0] + s, b[1], b[2]]], .022, M.rubber, G, 6).castShadow = false; } }
  // 壊れたガードレール
  { const R = ROADS[0].pts; for (let i = 0; i + 1 < R.length; i++) { const z = R[i][1]; if (z < -140 && z > -190) continue; if (r() < .62) continue; const a = R[i], b = R[i + 1], an = Math.atan2(-(b[1] - a[1]), b[0] - a[0]), s = r() < .5 ? -1 : 1, w = ROADS[0].w(z) + .45, x = (a[0] + b[0]) / 2 + Math.sin(an) * s * w, zz = (a[1] + b[1]) / 2 + Math.cos(an) * s * w; if (siteAt(x, zz, -.5) >= 0) continue; const y = H(x, zz), o = V(3.1, .32, .06, M.white, x, y + .62, zz, G, .02); o.rotation.set((r() - .5) * .3, an, (r() - .5) * .08, 'YXZ'); V(.1, .75, .1, M.white, x, y + .36, zz, G, .02); } }
  mergeStatic(G); split(G); thinB = G.children.filter(o => o.isMesh);
  // 港の遠いクレーンと船、工場の煙突とタンク
  const G2 = new THREE.Group(), K2 = { ...kit(M, G2), V: box }; W.add(G2); const rp = M.rust, wh = M.white, B = (w, h, d, m, x, y, z, ry = 0, rz = 0) => { const o = K2.V(w, h, d, m, x, y, z, G2, .05); o.rotation.set(0, ry, rz); return o; };
  for (const [x, z, s, ry] of [[-196, -300, 1.1, .3], [-214, -372, 1.3, .1], [-232, -450, 1.2, -.2], [-420, -520, 1.5, .4]]) { const c = Math.cos(ry), n = Math.sin(ry), L = (a, b) => [x + (a * c + b * n) * s, z + (-a * n + b * c) * s]; for (const [a, b] of [[-7, -6], [7, -6], [-7, 6], [7, 6]]) { const p = L(a, b); B(1.4 * s, 30 * s, 1.4 * s, rp, p[0], 9 * s, p[1], ry); } for (const h of [8, 22]) { for (const b of [-6, 6]) { const p = L(0, b); B(14 * s, 1.4 * s, 1.2 * s, rp, p[0], h * s, p[1], ry); } for (const a of [-7, 7]) { const p = L(a, 0); B(1.2 * s, 1.4 * s, 12 * s, rp, p[0], h * s, p[1], ry); } } const p = L(-8, 0); B(58 * s, 1.9 * s, 2.6 * s, rp, p[0], 24.5 * s, p[1], ry); const m = L(5, 0); B(1.4 * s, 16 * s, 3 * s, rp, m[0], 32 * s, m[1], ry); const t = L(-14, 0); B(38 * s, .5 * s, .5 * s, rp, t[0], 32.5 * s, t[1], ry, .36); const q = L(16, 0); B(7 * s, 4 * s, 5 * s, wh, q[0], 27 * s, q[1], ry); }
  for (const [x, z, l, ry, t] of [[-330, -330, 92, .25, .02], [-520, -620, 130, -.1, 0], [-262, -248, 60, 1.2, .12]]) { const o = new THREE.Group(); o.position.set(x, WATER, z); o.rotation.set(t, ry, t * 1.6); G2.add(o); const w = l * .15, h = l * .09; K2.EX([[-l / 2, h], [-l / 2 + l * .02, -h * .3], [l * .42, -h * .3], [l * .5, h * 1.25], [l * .36, h], [-l / 2, h]], w, rp, o, .4); K2.V(l * .11, h * 1.9, w * .8, wh, -l * .38, h * 1.9, 0, o, .1); K2.V(l * .05, h * .9, w * .4, rp, -l * .4, h * 3.2, 0, o, .1); for (const a of [-.15, .05, .24]) { K2.V(l * .012, h * 1.8, l * .012, rp, l * a, h * 1.7, 0, o, .05); K2.V(l * .15, h * .12, w * .75, M.dark, l * (a + .02), h * 1.05, 0, o, .05); } }
  const red = M.vest; for (const [x, z, h, stripe] of [[196, -250, 62, 1], [212, -318, 48, 0], [178, -372, 54, 1], [236, -286, 40, 0], [204, -430, 66, 0]]) { const y = H(x, z); for (let k = 0; k < 7; k++) { const t0 = k / 7; K2.CY(2.6 - t0 * 1.0 - .15, 2.6 - t0 * 1.0, h / 7, stripe && !(k & 1) ? red : M.conc, x, y + h * (t0 + .071), z, G2, 'y', 14); } }
  for (const [x, z, R, h] of [[176, -214, 9, 13], [198, -202, 7.5, 11], [182, -302, 11, 15], [226, -352, 9, 12], [190, -398, 8, 14]]) { const y = H(x, z); K2.CY(R, R, h, r() < .5 ? wh : rp, x, y + h / 2 - .5, z, G2, 'y', 26); K2.CY(R * .1, R * 1.01, R * .22, rp, x, y + h - .5 + R * .11, z, G2, 'y', 26); } for (let i = 0; i < 26; i++) { const x = 172 + r() * 60, z = -210 - r() * 210, y = H(x, z), h = 6 + r() * 20; B(.9, h, .9, rp, x, y + h / 2, z); B(10 + r() * 26, .7, .7, rp, x, y + h * (.4 + r() * .5), z, r() < .5 ? 0 : 1.57); if (r() < .4) K2.CY(1.7, 1.7, h * 1.1, rp, x + 4, y + h * .55, z + 3, G2, 'y', 12); }
  mergeStatic(G2); split(G2);
}

// ---------- 遠くの街 ----------
function town() {
  const P = [], N = [], A = [], I = [], r = RND(2024); let n = 0, seg4 = 4; const box = (x, z, w, d, h, ry, sd) => {
    const y = H(x, z) - 1.5, c = Math.cos(ry), s = Math.sin(ry), cx = [-w, w, w, -w], cz = [d, d, -d, -d], brk = r() < .42 ? .25 + r() * .5 : 0, ph = r() * 9, T = []; let L = 0; const topY = (a, b) => { const q = brk ? sm(.35, .75, vn(a * .09 + ph, b * .09)) * brk : 0; return y + h * (1 - q) + (vn(a * .4 + ph, b * .4) - .5) * (q > .02 ? 4 : .2); };
    for (let k = 0; k < 4; k++) { const ax = cx[k], az = cz[k], bx = cx[(k + 1) & 3], bz = cz[(k + 1) & 3], l = Math.hypot(bx - ax, bz - az), m = Math.max(1, Math.min(seg4, Math.round(l / 6))); const k0 = P.length / 3; for (let i = 0; i <= m; i++) { const t = i / m, X = ax + (bx - ax) * t, Z = az + (bz - az) * t, wx2 = x + X * c + Z * s, wz2 = z - X * s + Z * c, ty = topY(X, Z); P.push(wx2, y, wz2, wx2, ty, wz2); for (let q = 0; q < 2; q++) N.push(0, 1, 0); A.push(L + l * t, 0, sd, 0, L + l * t, ty - y, sd, 0); if (i < m) T.push([wx2, ty, wz2]); } for (let i = 0; i < m; i++) { const a = k0 + i * 2; I.push(a, a + 2, a + 1, a + 1, a + 2, a + 3); } L += l; }
    const k0 = P.length / 3; let ay = 0; for (const t of T) ay += t[1]; ay = ay / T.length - (brk ? 3 : .9); P.push(x, ay, z); N.push(0, 1, 0); A.push(0, 0, sd, 1); for (const t of T) { P.push(t[0], t[1] - (brk ? 1.5 : .8), t[2]); N.push(0, 1, 0); A.push(t[0], t[2], sd, 1); } for (let i = 0; i < T.length; i++) I.push(k0, k0 + 1 + i, k0 + 1 + (i + 1) % T.length); n++;
  };
  const ok = (x, z, m) => { if (natural(x, z) < -1.5) return false; for (const q of SITES) if (rectDist(q, x, z) < m + (q.mega ? 6 : 0)) return false; for (const R of ROADS) if (seg(x, z, R.pts)[0] < m + 5) return false; if (seg(x, z, RAIL.pts)[0] < m + 6) return false; if (Math.abs(x - HW.x) < m + 9 && z > -260) return false; return seg(x, z, RP)[0] > m + 14; };
  for (let i = 0; i < 5200 && n < 620; i++) { const z = -r() * 900 - 6, x = -330 + r() * 820, core = Math.abs(x - 5), w = 5 + r() * 9, d = 5 + r() * 8; if (z > -190 && core < 105) continue; if (x < -60 && z > -600) continue; if (z > -640 && core < 128 && x > -60) continue; if (z < -600 && SITES.some(q => q.mega && rectDist(q, x, z) < 70)) continue; if (x > 168 && x < 246 && z < -195 && z > -440) continue; const e = sm(700, 250, Math.abs(z + 520) + core * .6), h = 5 + r() * r() * (12 + 26 * e); if (!ok(x, z, Math.max(w, d))) continue; box(x, z, w, d, h, (r() - .5) * .35 + (vn(x * .004, z * .004) - .5) * 1.4, r()); }
  // 巨大廃墟のふもとまで続く街。ふつうの大きさのビルが並ぶことで、廃墟の大きさがわかる
  seg4 = 2; n = 0; for (let i = 0; i < 6000 && n < 760; i++) { const t = r(), z = -640 - t * 1290, x = 120 + (r() - .5) * (1150 + t * 1700), w = 6 + r() * 11, d = 6 + r() * 9; if (vn(x * .009 + 3, z * .009) < .3 + t * .22 || !ok(x, z, Math.max(w, d))) continue; if (SITES.some(q => q.mega && rectDist(q, x, z) < 70)) continue; box(x, z, w, d, 7 + r() * r() * 34 * (1.1 - t * .5), (r() - .5) * .3 + (vn(x * .004, z * .004) - .5) * 1.4, r()); }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(N, 3)); g.setAttribute('aW', new THREE.Float32BufferAttribute(A, 4)); g.setIndex(I); for (const m of tiles(new THREE.Mesh(g, townMaterial()))) add(m, false, false).renderOrder = 3;
}

// ---------- 緑 ----------
const o3 = new THREE.Object3D();
function plantsAll() {
  const r = RND(515), L = [], T = []; const place2 = (x, z, k, s) => { const y = H(x, z); if (y < WATER + 1.4) return; L.push([x, y - .08, z, k, s, r() * 6.28]); };
  const free = (x, z, m) => { for (const q of SITES) if (rectDist(q, x, z) < m * (q.mega ? 2 : 1)) return false; for (const R of ROADS) if (seg(x, z, R.pts)[0] < R.w(z) + m + .4) return false; if (z > -190 && z < -142 && Math.abs(x) < 7) return false; return x < 60 || x > 320 || seg(x, z, RAIL.pts)[0] > 3 + m; };
  for (let i = 0; i < 9000 && L.length < 1500; i++) { const z = 40 - r() * r() * 720 * 1.15, x = (r() - .5) * 2 * (60 + (40 - z) * .42) + 4; if (z < -650 || x < -160 || x > 175) continue; const dn = fbm(x * .03 + 11, z * .03), near = z > -190; if (dn < (near ? .34 : .42) + r() * .22) continue; const k = r() < (near ? .42 : .7) ? (r() < .6 ? 0 : 1) : 2, m = k === 2 ? .5 : 1.4; if (!free(x, z, m) || (z > 11 && Math.abs(x) < 34)) continue; place2(x, z, k, k === 2 ? .7 + r() * 1.1 : (.62 + r() * .62) * (near ? .85 : 1.25)); }
  for (let i = 0; i < 1300; i++) { const a = r(), z = -640 - a * 1290, x = -560 + r() * 1350; if (!free(x, z, z < -640 ? 11 : 3)) continue; place2(x, z, r() < .7 ? 0 : 2, 1.8 + r() * 1.6); } for (let i = 0; i < 260; i++) { const x = 170 + r() * 260, z = 30 - r() * 640; if (free(x, z, 3)) place2(x, z, r() < .7 ? 0 : 1, 1.4 + r() * 1.2); }
  for (let i = 0; i < 420; i++) { const z = 52 + r() * r() * 330, x = -260 + r() * 520; if (Math.abs(x - 8) < 7 || !free(x, z, 1.5) || fbm(x * .02, z * .02) < .4) continue; place2(x, z, r() < .75 ? 0 : 2, .9 + r() * 1.5); }
  void T; flora = new Flora(L);
  { const n = 3600, o = new THREE.InstancedMesh(farTree(), flora.m[0][0].material, n); let k = 0; for (let i = 0; i < n * 3 && k < n; i++) { const t = r(), z = MEGAP.z + (r() < .78 ? 335 + t * 400 : -330 - t * 420), x = MEGAP.x + (r() - .5) * 4100, h0 = natural(x, z); if (h0 < 0 || fbm(x * .006, z * .006) < .36 + r() * .12 || SITES.some(q => q.mega && rectDist(q, x, z) < 14) || (Math.abs(x - 180) < 170 && seg(x, z, ROADS[0].pts)[0] < 26)) continue; const s = 2.6 + r() * 2.2; o3.position.set(x, H(x, z) - s * 1.9, z); o3.rotation.y = r() * 6.28; o3.scale.set(s, s, s); o3.updateMatrix(); o.setMatrixAt(k++, o3.matrix); } o.count = k; o.frustumCulled = false; o.matrixAutoUpdate = false; o.renderOrder = 5; W.add(o); forest = o; }
}
class Flora {   // 近くは葉の1枚ずつ、中ほどは粗い葉、遠くはかたまりで描く
  constructor(L) { this.L = L; const m = leafMaterial(SUN), G = plants(); this.m = G.map((g, k) => { const n = L.filter(q => q[3] === k).length, mk = (geo, cap, cast) => { const o = new THREE.InstancedMesh(geo, m, Math.max(1, cap)); o.castShadow = cast; o.receiveShadow = cast; o.frustumCulled = false; o.count = 0; o.matrixAutoUpdate = false; o.renderOrder = 4; W.add(o); return o; }; return [mk(g[0], Math.min(n, 26), true), mk(g[1], Math.min(n, 110), true), mk(g[2], n, false), mk(g[3], n, false)]; }); this.x = 1e9; this.z = 0; this.yaw = 9; }
  update(force) {
    const c = camera.position, X = wx(c.x), Z = wz(c.z), Y = c.y * F.u + F.y, e = camera.matrixWorld.elements, dx = -e[8], dz = -e[10], q = Math.hypot(dx, dz) || 1, ya = Math.atan2(dx, dz), R = 30, R2 = 110; if (!force && Math.hypot(X - this.x, Z - this.z) < 3 && Math.abs(ya - this.yaw) < .12) return; this.x = X; this.z = Z; this.yaw = ya; const n = this.m.map(() => [0, 0, 0, 0]), tn = Math.tan(camera.fov * Math.PI / 360) * Math.max(1, camera.aspect) * (1 + 2 * Math.abs(view.sh[0])) + .25, fx = dx / q, fz = dz / q, S2 = this.S || (this.S = []); S2.length = 0;
    for (let i = 0; i < this.L.length; i++) { const p = this.L[i], ax = p[0] - X, az = p[2] - Z, f = ax * fx + az * fz, s = Math.abs(ax * fz - az * fx); if (f < -14 || s > Math.max(0, f) * tn + 16) continue; if (this.eye && f > 0) { const t = clamp((ax * this.eye[0] + az * this.eye[1]) / this.eye[2], 0, 1); if (t < .93 && Math.hypot(ax - this.eye[0] * t, az - this.eye[1] * t) < 3.2 * p[4] + this.eye[3]) continue; } const d = Math.hypot(ax, az, Y - p[1]) / p[4]; if (p[3] === 2 && d > 260) continue; S2.push([d, p]); } S2.sort((a, b) => a[0] - b[0]);
    for (const [d, p] of S2) { const m = this.m[p[3]], k2 = n[p[3]]; let k = d < R ? 0 : d < R2 ? 1 : d < 200 ? 2 : 3; while (k < 2 && k2[k] >= m[k].instanceMatrix.count) k++; if (k2[k] >= m[k].instanceMatrix.count) continue; o3.position.set(p[0], p[1], p[2]); o3.rotation.y = p[5]; o3.scale.setScalar(p[4]); o3.updateMatrix(); m[k].setMatrixAt(k2[k]++, o3.matrix); }
    this.m.forEach((m, k) => m.forEach((o, j) => { o.count = n[k][j]; o.visible = o.count > 0; if (o.count) { o.instanceMatrix.clearUpdateRanges(); o.instanceMatrix.addUpdateRange(0, o.count * 16); o.instanceMatrix.needsUpdate = true; } }));
  }
}

// ---------- 通行止め。領域が広がると開く ----------
function barriers() {
  const mk = (x, z, a, w, need) => { const g = new THREE.Group(), K = kit(M, g); g.position.set(x, ground(x, z), z); g.rotation.y = a; const n = Math.round(w * 2 / 1.7); for (let i = 0; i < n; i++) { const s = -w + (i + .5) * w * 2 / n; if (i % 2) { const b = K.EX([[-.3, 0], [.3, 0], [.3, .12], [.13, .34], [.09, .82], [-.09, .82], [-.13, .34], [-.3, .12]], 1.55, M.conc, g, .02); b.position.set(s, 0, .38 + (i % 3) * .12); b.rotation.y = Math.PI / 2 + (i % 5 - 2) * .06; } for (const q of [-.55, .55]) K.V(.07, 1.15, .07, M.rust, s + q, .57, q > 0 ? .12 : -.12, g, .01).rotation.x = q > 0 ? .2 : -.2; K.V(1.45, .2, .05, M.hazard, s, .98, 0, g, .01); K.V(1.45, .2, .05, M.hazard, s, .6, 0, g, .01); } for (const s of [-w - .3, w + .3]) K.V(.12, 1.9, .12, M.rust, s, .95, 0, g, .01); K.V(1.5, .62, .05, M.white, 0, 1.55, .1, g, .01); mergeStatic(g); W.add(g); g.userData = { need, y: g.position.y, t: 0 }; gates.push(g); };
  const R = ROADS[0].pts; let last = R[0] ? ROADS[0].need(R[0][1]) : 0; for (let i = 1; i < R.length; i++) { const n = ROADS[0].need(R[i][1]); if (n > last && R[i][1] < 0) { const a = R[i - 1], b = R[Math.min(i + 1, R.length - 1)]; mk(R[i][0], R[i][1], Math.atan2(-(b[1] - a[1]), b[0] - a[0]) + Math.PI / 2, ROADS[0].w(R[i][1]) + 1.2, n); } last = Math.max(last, n); }
  for (const Q of ROADS.slice(1)) { const a = Q.pts[2], b = Q.pts[3]; mk(a[0], a[1], Math.atan2(-(b[1] - a[1]), b[0] - a[0]) + Math.PI / 2, Q.w() + .8, Q.need()); }
}
export function openGates(n, dt = 9) { let any = false; for (const g of gates) { const u = g.userData; if (n < u.need) { g.visible = true; g.scale.y = 1; u.t = 0; continue; } if (!g.visible) continue; u.t += dt; g.scale.y = Math.max(.001, 1 - u.t / 1.4); g.position.y = u.y - u.t * .4; any = true; if (u.t > 1.4) g.visible = false; } if (any) W.updateMatrixWorld(); return any; }
export const frontier = n => gates.filter(g => n < g.userData.need).sort((a, b) => a.userData.need - b.userData.need)[0];
// at: 重機の位置（計算の座標）。視点との間に入る木は描かない
let forest = null; export function update(dt, at) { U.uT.value += dt; if (forest) forest.visible = wz(camera.position.z) < -420; if (at) { const x = wx(at.x) - wx(camera.position.x), z = wz(at.z) - wz(camera.position.z); flora.eye = [x, z, x * x + z * z || 1, at.K * F.u * 1.4]; } else flora.eye = null; flora.update(); if (lodN++ % 12 === 0) { for (const q of SITES) lod(q.id); const X = wx(camera.position.x), Z = wz(camera.position.z); for (const o of thinB) { const s = o.geometry.boundingSphere; if (s) o.visible = Math.hypot(s.center.x - X, s.center.z - Z) - s.radius < 380; } } }
let lodN = 0, bare = -1; export function hideMesh(id) { const o = bare; bare = id; if (o >= 0) lod(o); if (id >= 0) lod(id); }   // 直前に居た敷地は細かい形のまま残っているので、建物の遠景は隠す
export { HAZE };
