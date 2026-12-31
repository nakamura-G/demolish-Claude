// 進み具合（保存される値）と、画面へ知らせる合図
import { fresh, load, save, wipe, store } from './save.js';
import { MATS, MAT_KEYS, TOOL, GEAR } from './data.js';
export const SV = load() || fresh();
// 2.18 までは巨大廃墟を5つの敷地(27〜31)に分けていた。1つにまとめたので、その途中の記録は最初からに戻す（全部終えていた人は終えたまま）
for (const g of new Set(Object.keys(SV.lots).map(k => k.split(':')[0]))) { const old = [28, 29, 30, 31].filter(i => SV.lots[g + ':' + i]); if (!old.length) continue; const a = SV.lots[g + ':27'], done = a && a.st !== 'ruin' && old.length === 4 && old.every(i => SV.lots[g + ':' + i].st !== 'ruin'); for (const i of old) { delete SV.lots[g + ':' + i]; delete SV.fac[g + ':' + i]; } if (!done) { SV.lots[g + ':27'] = { st: 'ruin', p: 0 }; delete SV.fac[g + ':27']; } }
if (SV.lot > 27) { SV.lot = 27; SV.pos = null; }
// 2.22 で道具の改造をなくした。前に払った改造代は全額返す
function untune(o) { for (const id of Object.keys(o.own || {})) { const lv = o.own[id] || 0; if (!lv) continue; for (let k = 0; k < lv; k++) o.yen += Math.round((TOOL[id]?.price || 60000) * [.35, .6, 1][k] / 10000) * 10000; o.own[id] = 0; } return o; }
untune(SV);
if (!SV.fac) SV.fac = {};
export const first = !store.get('kaitai3.save');
const L = {}; export const on = (e, f) => { (L[e] = L[e] || []).push(f); }, emit = (e, ...a) => { for (const f of L[e] || []) f(...a); };
let dirty = false; export const touch = () => { dirty = true; };
export const flush = force => { if (dirty || force) { dirty = false; save(SV); } };
export function adopt(o) { Object.assign(SV, untune(o)); dirty = true; emit('money'); }
export async function restart(all) { await wipe(all); location.reload(); }
export const lotOf = id => SV.lots[SV.gen + ':' + id] || (SV.lots[SV.gen + ':' + id] = { st: 'ruin', p: 0 });
export function earn(yen, kg, mat, tag) { SV.yen += yen; SV.earned += yen; if (kg) { SV.kg += kg; SV.mats[mat] += kg; } dirty = true; emit('earn', yen, tag); }
export function pay(yen) { if (SV.yen < yen) return false; SV.yen -= yen; dirty = true; emit('money'); return true; }
export const has = id => SV.own[id] !== undefined;
export function buyTool(id) { if (has(id) || !pay(TOOL[id].price)) return false; SV.own[id] = 0; touch(); flush(); emit('own', id); return true; }
export const gear = id => SV.gear[id] || 0;
export function buyGear(id) { const g = GEAR.find(q => q.id === id), n = gear(id); if (n >= g.max || !pay(g.price[n])) return false; SV.gear[id] = n + 1; touch(); flush(); emit('gear', id); return true; }
export const rawYen = (mat, kg) => kg * MATS[MAT_KEYS[mat]].yen * (gear('rolls') ? 1.25 : 1);
