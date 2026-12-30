// 進み具合（保存される値）と、画面へ知らせる合図
import { fresh, load, save, wipe, wipeAll, store } from './save.js';
import { MATS, MAT_KEYS, TOOL, GEAR, tunePrice, TUNE_MAX } from './data.js';
export const SV = load() || fresh();
export const first = !store.get('kaitai3.save');
const L = {}; export const on = (e, f) => { (L[e] = L[e] || []).push(f); }, emit = (e, ...a) => { for (const f of L[e] || []) f(...a); };
let dirty = false; export const touch = () => { dirty = true; };
export const flush = force => { if (dirty || force) { dirty = false; save(SV); } };
export function adopt(o) { Object.assign(SV, o); dirty = true; emit('money'); }
export function restart() { wipe(); location.reload(); }
export async function restartAll() { await wipeAll(); location.reload(); }
export const lotOf = id => SV.lots[SV.gen + ':' + id] || (SV.lots[SV.gen + ':' + id] = { st: 'ruin', p: 0 });
export function earn(yen, kg, mat, tag) { SV.yen += yen; SV.earned += yen; if (kg) { SV.kg += kg; SV.mats[mat] += kg; } dirty = true; emit('earn', yen, tag); }
export function pay(yen) { if (SV.yen < yen) return false; SV.yen -= yen; dirty = true; emit('money'); return true; }
export const has = id => SV.own[id] !== undefined, tune = id => SV.own[id] || 0;
export function buyTool(id) { if (has(id) || !pay(TOOL[id].price)) return false; SV.own[id] = 0; touch(); flush(); emit('own', id); return true; }
export function tuneTool(id) { const lv = tune(id); if (!has(id) || lv >= TUNE_MAX || !pay(tunePrice(TOOL[id], lv))) return false; SV.own[id]++; touch(); flush(); emit('own', id); return true; }
export const gear = id => SV.gear[id] || 0;
export function buyGear(id) { const g = GEAR.find(q => q.id === id), n = gear(id); if (n >= g.max || !pay(g.price[n])) return false; SV.gear[id] = n + 1; touch(); flush(); emit('gear', id); return true; }
export const rawYen = (mat, kg) => kg * MATS[MAT_KEYS[mat]].yen * (gear('rolls') ? 1.25 : 1);
