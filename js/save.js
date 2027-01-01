// 保存。進み具合は localStorage、敷地ごとの壊れ具合は大きいので IndexedDB（使えなければ localStorage）
const KEY = 'kaitai3.save', OLD = 'kaitai2.save';   // 3 = 地続きの世界。前の版の保存(2)には手を付けない
export const store = { get(k) { try { return localStorage.getItem(k); } catch (e) { return null; } }, set(k, v) { try { localStorage.setItem(k, v); return true; } catch (e) { return false; } }, del(k) { try { localStorage.removeItem(k); } catch (e) { } } };
export function fresh() { return { v: 3, yen: 0, earned: 0, kg: 0, mats: [0, 0, 0, 0, 0], own: { hammer: 0 }, tool: 'hammer', push: false, gear: {}, lots: {}, lot: 0, gen: 0, fac: {}, pile: {}, seen: {}, time: 0, last: Date.now(), eco: 3 }; }
export function load() { try { const s = JSON.parse(store.get(KEY)); if (s && s.v === 3) { if (!s.eco) store.set(KEY + '.yen1', JSON.stringify(s)); return { ...fresh(), eco: 0, ...s }; } } catch (e) { } return null; }
// 前の版から引き継げる物: お金・道具・設備・回収した量（敷地の並びが変わったので、街は最初から）
export function loadOld() { try { const s = JSON.parse(store.get(OLD)); if (s && s.v === 1 && (s.earned > 0 || s.yen > 0)) return { yen: s.yen, earned: s.earned, kg: s.kg, mats: s.mats, own: s.own, tool: s.tool, gear: s.gear, pool: s.pool, seen: s.seen || {} }; } catch (e) { } return null; }
let sealed = false;   // 消した後は二度と書かない（再読み込みの時の自動保存が、消したデータを書き戻すのを防ぐ）
export function save(S) { if (sealed) return false; S.last = Date.now(); return store.set(KEY, JSON.stringify(S)); }
// 最初から: 今の保存と、今の街の壊れ具合を消す。all なら前の版の保存・設定も消す（同じ場所に別のゲームの保存もあるので、消すのは決まった名前だけ）
export async function wipe(all) {
  sealed = true; store.del(KEY); if (all) for (const k of [OLD, KEY + '.yen1', 'kaitai2.shake', 'kaitai2.vol', 'kaitai2.zoom', 'kaitai2.zooms']) store.del(k);
  const pre = all ? '' : 'w:'; try { for (const k of Object.keys(localStorage)) if (k.startsWith('kaitai2.lot.' + pre)) localStorage.removeItem(k); } catch (e) { }
  try { const d = await idb(); if (d) await new Promise(ok => { const t = d.transaction('lots', 'readwrite'), o = t.objectStore('lots'), q = o.getAllKeys(); q.onsuccess = () => { for (const k of q.result) if (String(k).startsWith(pre)) o.delete(k); }; t.oncomplete = t.onerror = t.onabort = ok; setTimeout(ok, 2500); }); } catch (e) { }
}
let dbp = null; function idb() { return dbp || (dbp = new Promise(ok => { try { const q = indexedDB.open('kaitai2', 1); q.onupgradeneeded = () => q.result.createObjectStore('lots'); q.onsuccess = () => ok(q.result); q.onerror = () => ok(null); setTimeout(() => ok(null), 2500); } catch (e) { ok(null); } })); }
const wait = q => new Promise((ok, ng) => { q.onsuccess = () => ok(q.result); q.onerror = () => ng(q.error); });
export async function putLot(id, buf) { if (sealed) return; try { const d = await idb(); if (d) { await wait(d.transaction('lots', 'readwrite').objectStore('lots').put(buf, id)); return; } } catch (e) { } let s = ''; const b = new Uint8Array(buf); for (let i = 0; i < b.length; i += 8192) s += String.fromCharCode(...b.subarray(i, i + 8192)); store.set('kaitai2.lot.' + id, btoa(s)); }
export async function getLot(id) { try { const d = await idb(); if (d) { const r = await wait(d.transaction('lots').objectStore('lots').get(id)); if (r) return r; } } catch (e) { } const t = store.get('kaitai2.lot.' + id); if (!t) return null; const s = atob(t), b = new Uint8Array(s.length); for (let i = 0; i < s.length; i++) b[i] = s.charCodeAt(i); return b.buffer; }
export async function delLot(id) { try { const d = await idb(); if (d) await wait(d.transaction('lots', 'readwrite').objectStore('lots').delete(id)); } catch (e) { } store.del('kaitai2.lot.' + id); }

// 建物の設計の版。2.21 で、壊す前から崩れている廃墟をやめて無傷から始めるようにしたので、それより前の敷地は最初からにする（お金と道具はそのまま）
const DESIGN = 1 << 30;
// 敷地の状態 <-> バイト列。立っているセルは1ビットずつ、瓦礫は12バイトずつ
export function packLot(C, D, kg0) {
  let n = 0; for (let i = 0; i < D.hi; i++) if (D.alive[i]) n++; const nb = Math.ceil(C.n / 8), v = new DataView(new ArrayBuffer(16 + nb + n * 14 + (C.dn.subarray(0, C.n).some(k => k) ? C.n : 0))); v.setUint32(0, C.n + DESIGN); v.setUint32(4, n); v.setFloat32(8, kg0); v.setUint16(12, Math.round(D.xr * 10)); let o = 16; for (let i = 0; i < C.n; i++) if (C.state[i] === 1) v.setUint8(o + (i >> 3), v.getUint8(o + (i >> 3)) | 1 << (i & 7)); o += nb;
  const q = (x, lo, hi) => Math.max(0, Math.min(65535, Math.round((x - lo) / (hi - lo) * 65535))); for (let i = 0; i < D.hi; i++) { if (!D.alive[i]) continue; v.setUint8(o, D.shape[i]); v.setUint8(o + 1, Math.round(D.r[i] * 400)); v.setUint16(o + 2, q(D.x[i], -20, 20 + D.xr)); v.setUint16(o + 4, q(D.y[i], 0, 20)); v.setUint16(o + 6, q(D.z[i], -20, 20)); v.setFloat32(o + 8, D.mass[i]); v.setUint16(o + 12, Math.floor(D.seed[i] * 65535)); o += 14; } if (v.byteLength > o) new Uint8Array(v.buffer, o).set(C.dn.subarray(0, C.n)); return v.buffer;   // 最後に、沈んだマスの数（2.15 から。無い保存はそのまま読める）
}
export function readLot(buf) {
  const v = new DataView(buf), c0 = v.getUint32(0), old = c0 < DESIGN, cn = old ? c0 : c0 - DESIGN, n = v.getUint32(4), kg0 = v.getFloat32(8), nb = Math.ceil(cn / 8), xr = v.getUint16(12) / 10, up = i => v.getUint8(16 + (i >> 3)) >> (i & 7) & 1, P = []; let o = 16 + nb; const q = (a, lo, hi) => lo + v.getUint16(o + a) / 65535 * (hi - lo); for (let i = 0; i < n; i++) { P.push([v.getUint8(o), v.getUint8(o + 1) / 400, q(2, -20, 20 + xr), q(4, 0, 20), q(6, -20, 20), v.getFloat32(o + 8), v.getUint16(o + 12) / 65535]); o += 14; } return { cn, old, kg0, up, P, dn: v.byteLength >= o + cn ? new Uint8Array(buf, o, cn) : null };
}
