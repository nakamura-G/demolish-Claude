// 描画の土台（画面・光・視点・画質の自動調整）。全部の場面が共有する
import * as THREE from 'three';
import { loadAssets, makeMaterials, Sky } from './looks.js';
import { Stage } from './stage.js';
import { store } from './save.js';
import { Dust, Chips } from './effects.js';
import { Sound } from './sound.js';

export const $ = id => document.getElementById(id);
export const clamp = (v, a, b) => v < a ? a : v > b ? b : v, rand = (a, b) => a + Math.random() * (b - a), wrap = a => { while (a > Math.PI) a -= 2 * Math.PI; while (a < -Math.PI) a += 2 * Math.PI; return a; };
export const calm = matchMedia('(prefers-reduced-motion:reduce)').matches;
export const canvas = $('c');
export const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
renderer.toneMapping = THREE.ACESFilmicToneMapping; renderer.toneMappingExposure = 1.12;
renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFSoftShadowMap; renderer.shadowMap.autoUpdate = false;
canvas.addEventListener('webglcontextlost', e => { e.preventDefault(); setTimeout(() => location.reload(), 400); });
export const scene = new THREE.Scene(); scene.fog = new THREE.FogExp2(0xb4b9c6, .001);
export const camera = new THREE.PerspectiveCamera(48, 1, 1, 520);
export const AS = await loadAssets(renderer, k => { $('lp').style.width = (k * 100).toFixed(0) + '%'; });
scene.environment = AS.env; scene.environmentIntensity = 1.5;
const sun = new THREE.DirectionalLight(0xffecd2, 3.7); sun.castShadow = true;
Object.assign(sun.shadow.camera, { left: -29, right: 27, top: 30, bottom: -26, near: 2, far: 100 }); sun.target.position.set(0, 0, 0); sun.position.set(-23.1, 25.3, 11); sun.target.updateMatrixWorld();   // 影の範囲。敷地では動かさず、道の上では重機に合わせて動かす
sun.shadow.mapSize.set(2048, 2048); sun.shadow.bias = -.0005; sun.shadow.normalBias = .03; sun.shadow.radius = 2.2; scene.add(sun, sun.target); export function sunAt(x, z) { if (sun.target.position.x === x && sun.target.position.z === z) return; sun.target.position.set(x, 0, z); sun.position.set(x - 23.1, 25.3, z + 11); sun.target.updateMatrixWorld(); renderer.shadowMap.needsUpdate = true; }
export const M = makeMaterials(), aoSky = (M.human = AS.human, new Sky()), stage = new Stage(scene, M, AS), dust = new Dust(scene, 260), chips = new Chips(scene, 520), snd = new Sound(); export { aoSky as sky };

// ---------- 視点 ----------
export const view = { yaw: 0, zoom: 1, pitch: .56, base: .56, tilt: 0, sh: [0, 0], shK: '', u: 1, floor: null, glide: 0, w: 1, h: 1, shake: 1, trauma: 0, dist: 40 }, camF = new THREE.Vector3(1e9, 0, 0); const camV = new THREE.Vector3();
const baseFov = () => view.w < view.h ? 52 : 50;
// 工場の編集（望遠）から戻る時に、画角をなめらかに戻す
export function backFov(dt) { const f = baseFov(); if (camera.fov === f) return; camera.fov = Math.abs(camera.fov - f) < .1 ? f : camera.fov + (f - camera.fov) * Math.min(1, dt * 5); camera.updateProjectionMatrix(); }
// 拡大率は乗り物ごとに覚える（人に合わせて寄ったまま戦車に乗ると、戦車しか見えなくなるため）。人は手で使う道具どうしで共通
let zk = 'man'; const zooms = (() => { try { return JSON.parse(store.get('kaitai2.zooms') || '{}') || {}; } catch (e) { return {}; } })(), zmin = () => zk === 'man' ? .3 : .55;
export const setZoom = z => { view.zoom = clamp(z, zmin(), 1.7); };
export const saveZoom = () => { zooms[zk] = +view.zoom.toFixed(2); store.set('kaitai2.zooms', JSON.stringify(zooms)); };
export function zoomFor(k) { if (k === zk && view.zk) return; view.zk = true; const z0 = view.zoom; zk = k; setZoom(zooms[k] || 1); if (view.need) view.need *= z0 / view.zoom; }   // 乗り換えた瞬間は同じ寄り方から始めて、なめらかに変える
export function resize() { view.w = innerWidth; view.h = innerHeight; renderer.setPixelRatio(Math.min(devicePixelRatio || 1, Q.pr * Q.k)); renderer.setSize(view.w, view.h, false); camera.aspect = view.w / view.h; camera.fov = baseFov();   // 横画面でも、奥の巨大廃墟が画面の上に入る広さ
  camera.updateProjectionMatrix(); }
// (x,z) を画面の手前側に置き、その先に街と地平線が入るように映す。need: 横に何単位映すか, lead: 先へどれだけ寄せるか。flat=true は見下ろすだけ（工場・見渡し）
export function look(dt, x, y, z, need, lead = 1, side = 0, flat = false) {
  view.pitch += (clamp(view.base + (flat ? clamp(view.tilt, -.4, .5) : view.tilt), flat ? .2 : -1, 1.35) - view.pitch) * Math.min(1, dt * 7);
  const portrait = view.w < view.h, t = Math.tan(camera.fov * Math.PI / 360), sy = Math.sin(view.yaw), cy = Math.cos(view.yaw), E = Math.max(.12, view.pitch), up = E - view.pitch;   // これ以上カメラを下げられない所からは、その場で上を見上げる
   if (!portrait) need *= 2.7;
  const dist = need / (2 * t * camera.aspect) * view.zoom, ahead = .09 * need * view.zoom * lead; view.dist = dist; camV.set(x - sy * ahead + cy * side, y, z - cy * ahead - sy * side); if (camF.x > 1e8) camF.copy(camV); view.glide = Math.max(0, view.glide - dt); camF.lerp(camV, 1 - Math.exp(-dt * (view.glide ? 4 : 11)));
  const h = Math.sin(E) * dist, r = Math.cos(E) * dist, q = clamp((E - .66) / .5, 0, 1), P = E - (flat ? 0 : (portrait ? .17 : .22) * (1 - q * q * (3 - 2 * q))) - up; camera.position.set(camF.x + sy * r, camF.y + h, camF.z + cy * r); if (view.floor) { const g = view.floor(camera.position.x, camera.position.z) + dist * .09; if (camera.position.y < g) camera.position.y = g; }
  camera.rotation.set(-P, view.yaw, 0, 'YXZ'); frameOf(dist, !flat);
  if (!calm && view.shake && view.trauma > .05) { const k = view.trauma * view.trauma * [0, .0022, .006, .0135][view.shake] * dist, q2 = performance.now() * .001; camera.position.x += Math.sin(q2 * 27) * k; camera.position.y += Math.sin(q2 * 33 + 2) * k; }
  camera.updateMatrixWorld();
}
// 主人公を画面のどこに映すか（人が選ぶ。縦画面と横画面で別々に覚える）。絵をずらすだけで、遠近は変えない
const CK = 'kaitai2.cam', camP = (() => { try { const v = JSON.parse(store.get(CK) || '{}'); return { p: v.p || [0, 0], l: v.l || [0, 0] }; } catch (e) { return { p: [0, 0], l: [0, 0] }; } })(), way = () => view.w < view.h ? 'p' : 'l';
export const camAt = () => camP[way()], setCamAt = (x, y, save) => { camP[way()] = [clamp(x, -.38, .38), clamp(y, -.45, .2)]; if (save) store.set(CK, JSON.stringify(camP)); };
function lens(own) { const t = own ? camAt() : [0, 0], s = view.sh; for (const k of [0, 1]) { const d = t[k] - s[k]; s[k] = Math.abs(d) < .001 ? t[k] : s[k] + d * .25; } const key = s[0] + ',' + s[1] + ',' + view.w + ',' + view.h; if (key === view.shK) return; view.shK = key; if (s[0] || s[1]) camera.setViewOffset(view.w, view.h, -s[0] * view.w, -s[1] * view.h, view.w, view.h); else camera.clearViewOffset(); }
// 見える奥行きと、かすみ方。どの敷地の縮尺でも同じ見え方にそろえる
export function frameOf(dist, own) { lens(own); const n = view.cut || clamp(dist * .05, .06, 12), f = 7600 / view.u; if (Math.abs(camera.near - n) > n * .02 || camera.far !== f) { camera.near = n; camera.far = f; camera.updateProjectionMatrix(); } view.fk = (view.fk ?? 1) + (clamp(Math.pow(view.u, -.42), .42, 1) - (view.fk ?? 1)) * .03; scene.fog.density = .00052 * view.u * view.fk; }

// ---------- 画質の自動調整 ----------
// 重い端末では細かさを下げる。効き目がなければ（30コマ制限の省電力モードなど）元に戻して、それ以上は下げない。決まった細かさは次の起動でも使う
// それとは別に、壊している最中など一時的に重い時は、すぐに粗くして(k)コマ数を守り、落ち着いたら戻す
const PR0 = Math.min(1.7, devicePixelRatio || 1), QK = 'kaitai2.pr';
export const Q = { cpu: 0, gap: 0, pr: Math.min(PR0, (+store.get(QK) || 9) * 1.12), k: 1, sh: 2, acc: 0, n: 0, was: 0, miss: 0, lock: false, ok: false, a2: 0, n2: 0, good: 0, wait: 300, pre: 0, off: 0 };
const KS = [1, .82, .68];
function burst(ms) {   // 20コマごとに見る
  Q.a2 += ms; if (++Q.n2 < 20) return; const a = Q.a2 / 20; Q.a2 = Q.n2 = 0; const i = KS.indexOf(Q.k); if (Q.off > 0) { Q.off -= 20; return; }
  if (Q.pre) { const p = Q.pre; Q.pre = 0; if (a > p * .86) { Q.k = 1; Q.off = 3600; Q.sh = 3; resize(); return; } }   // 粗くしても速くならない（重いのは画素の数ではない）なら、元の細かさに戻して、しばらく触らない。絵が粗いまま遅い、が一番悪い
  if (a > 22 && i < 2 && Q.cpu < 16) { if (Q.good < 60 && i) Q.wait = Math.min(1800, Q.wait * 2); Q.k = KS[i + 1]; Q.pre = a; Q.good = 0; resize(); } else if (a < 18.2 && i) { if ((Q.good += 20) > Q.wait) { Q.k = KS[i - 1]; Q.good = 0; resize(); } } else Q.good = Math.max(0, Q.good - 20);
}
export function quality(ms) {
  if (ms > 90 || !Q.ok || document.hidden) return; burst(ms); if (Q.lock || Q.k < 1) { Q.acc = Q.n = 0; return; }
  Q.acc += ms; if (++Q.n < 40) return; const a = Q.acc / Q.n; Q.acc = Q.n = 0;
  if (Q.was) { if (a > Q.was * .94) Q.miss++; else Q.miss = 0; Q.was = 0; if (Q.miss >= 2) { Q.lock = true; Q.pr = Math.min(PR0, 1.5); store.set(QK, String(Q.pr)); resize(); return; } }
  if (a < 17.6) return; if (Q.cpu > 10 && Q.sh < 3) { Q.sh = 3; return; }   // 計算のほうが重い時は、まず影の更新を減らす
  if (Q.pr > 1.12) { Q.was = a; Q.pr = Math.max(1.1, Q.pr * clamp(17 / a, .78, .93)); store.set(QK, Q.pr.toFixed(2)); resize(); } else if (Q.sh < 3) Q.sh = 3;
}
let lastBuzz = 0; export const buzz = ms => { const t = performance.now(); if (view.shake && navigator.vibrate && t - lastBuzz > 200) { lastBuzz = t; try { navigator.vibrate(ms); } catch (e) { } } };
