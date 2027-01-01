// 進み具合（保存される値）と、画面へ知らせる合図
import { fresh, load, save, wipe, store } from './save.js';
import { MATS, MAT_KEYS, TOOL, GEAR, sizeMul } from './data.js';
export const SV = load() || fresh();
// 2.36 で値段をまるごと見直した（石1個3円）。前の保存のお金は、同じ物が買えるだけの額へ換算する（換算前の写しは kaitai3.save.yen1）
const WAS = [[0, 0], [9e4, 2e3], [6e5, 1.2e4], [1.3e6, 2.4e4], [4.2e6, 2.8e4], [9.5e6, 4.2e4], [2.4e7, 5.5e4], [6.5e7, 1e5], [1.1e8, 1.8e5], [2.6e8, 3.6e5], [1.8e9, 1.2e6], [4.5e9, 2.4e6]];   // [2.35 までの値段, 2.36 の値段]
const RATE = [3616, 313, 325, 266, 436, 472, 915, 604, 537, 780, 657, 682, 605, 1083, 737, 597, 1091, 1255, 678, 1292, 1267, 994, 926, 1369, 1414, 1120, 1596, 1803], OLDY = [14, 24, 52, 260, 3200];   // 敷地ごとの、売上の 前÷今。前の 1kg の値段
export const reprice = y => { if (!(y > 0)) return 0; const e = WAS[WAS.length - 1]; if (y >= e[0]) return Math.round(y * e[1] / e[0]); const i = WAS.findIndex(q => q[0] > y), a = WAS[i - 1], b = WAS[i]; return Math.round(a[1] + (b[1] - a[1]) * (y - a[0]) / (b[0] - a[0])); };
function redo(o) {
  if (!o.eco) redo1(o); if (o.eco === 2) { o.eco = 3; o.yen = (o.yen || 0) * 8; o.earned = (o.earned || 0) * 8; for (const l of Object.values(o.lots || {})) if (l.yen) l.yen *= 8; for (const S of Object.values(o.fac || {})) { S.earned = (S.earned || 0) * 8; S.rate = (S.rate || 0) * 8; } } return o;   // 2.37 で石を3円から25円にし、ほかの単価と値段も8倍ほどにそろえた
}
function redo1(o) {
  o.eco = 2; o.yen = reprice(o.yen); o.earned = reprice(o.earned); const n = (p, r) => { if (p) for (let i = 0; i < 5; i++) p[i] = (p[i] || 0) * OLDY[i] / r / [3, 5, 8, 20, 100][i]; };
  for (const k in o.lots || {}) { const l = o.lots[k]; if (l.yen) l.yen = Math.round(l.yen / (RATE[+k.split(':')[1]] || 900)); } for (const id in o.pile || {}) n(o.pile[id], RATE[id] || 900); n(o.pool, 900);
  for (const S of Object.values(o.fac || {})) { for (const k in S.stk || {}) n(S.stk[k], 900); S.earned = reprice(S.earned); S.rate = (S.rate || 0) / 900; S.kr = (S.kr || 0) / 190; } return o;
}
redo(SV);
// 2.18 までは巨大廃墟を5つの敷地(27〜31)に分けていた。1つにまとめたので、その途中の記録は最初からに戻す（全部終えていた人は終えたまま）
for (const g of new Set(Object.keys(SV.lots).map(k => k.split(':')[0]))) { const old = [28, 29, 30, 31].filter(i => SV.lots[g + ':' + i]); if (!old.length) continue; const a = SV.lots[g + ':27'], done = a && a.st !== 'ruin' && old.length === 4 && old.every(i => SV.lots[g + ':' + i].st !== 'ruin'); for (const i of old) { delete SV.lots[g + ':' + i]; delete SV.fac[g + ':' + i]; } if (!done) { SV.lots[g + ':27'] = { st: 'ruin', p: 0 }; delete SV.fac[g + ':27']; } }
if (SV.lot > 27) { SV.lot = 27; SV.pos = null; }
// 2.22 で道具の改造をなくした。前に払った改造代は全額返す
function untune(o) { for (const id of Object.keys(o.own || {})) { const lv = o.own[id] || 0; if (!lv) continue; for (let k = 0; k < lv; k++) o.yen += Math.round((TOOL[id]?.price || 12000) * [.35, .6, 1][k]); o.own[id] = 0; } return o; }
untune(SV);
if (!SV.fac) SV.fac = {};
export const first = !store.get('kaitai3.save');
const L = {}; export const on = (e, f) => { (L[e] = L[e] || []).push(f); }, emit = (e, ...a) => { for (const f of L[e] || []) f(...a); };
let dirty = false; export const touch = () => { dirty = true; };
export const flush = force => { if (dirty || force) { dirty = false; save(SV); } };
export function adopt(o) { Object.assign(SV, untune(redo(o))); dirty = true; emit('money'); }
export async function restart(all) { await wipe(all); location.reload(); }
export const lotOf = id => SV.lots[SV.gen + ':' + id] || (SV.lots[SV.gen + ':' + id] = { st: 'ruin', p: 0 });
export function earn(yen, kg, mat, tag) { SV.yen += yen; SV.earned += yen; if (kg) { SV.kg += kg; SV.mats[mat] += kg; } dirty = true; emit('earn', yen, tag); }
export function pay(yen) { if (SV.yen < yen) return false; SV.yen -= yen; dirty = true; emit('money'); return true; }
export const has = id => SV.own[id] !== undefined;
export function buyTool(id) { if (has(id) || !pay(TOOL[id].price)) return false; SV.own[id] = 0; touch(); flush(); emit('own', id); return true; }
export const gear = id => SV.gear[id] || 0;
export function buyGear(id) { const g = GEAR.find(q => q.id === id), n = gear(id); if (n >= g.max || !pay(g.price[n])) return false; SV.gear[id] = n + 1; touch(); flush(); emit('gear', id); return true; }
// 破片 n 個ぶんの買い取り額。w は敷地の縮尺
export const rawYen = (mat, n, w) => n * sizeMul(w) * MATS[MAT_KEYS[mat]].yen * (gear('rolls') ? 1.25 : 1);
