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
export const scene = new THREE.Scene(); scene.fog = new THREE.Fog(0xb3aa9a, 50, 120);
export const camera = new THREE.PerspectiveCamera(48, 1, 1, 520);
export const AS = await loadAssets(renderer, k => { $('lp').style.width = (k * 100).toFixed(0) + '%'; });
scene.environment = AS.env; scene.environmentIntensity = 1.15;
const sun = new THREE.DirectionalLight(0xffe3bd, 3.5); sun.castShadow = true;
Object.assign(sun.shadow.camera, { left: -29, right: 27, top: 30, bottom: -26, near: 2, far: 100 }); sun.target.position.set(0, 0, 0); sun.position.set(-23.1, 25.3, 11); sun.target.updateMatrixWorld();   // 影の範囲は敷地に固定
sun.shadow.mapSize.set(2048, 2048); sun.shadow.bias = -.0005; sun.shadow.normalBias = .03; sun.shadow.radius = 2.2; scene.add(sun, sun.target);
export const M = makeMaterials(), sky = new Sky(), stage = new Stage(scene, M, AS), dust = new Dust(scene, 260), chips = new Chips(scene, 520), snd = new Sound();

// ---------- 視点 ----------
export const view = { yaw: 0, zoom: clamp(+store.get('kaitai2.zoom') || 1, .25, 1.6), pitch: .72, base: .72, tilt: 0, glide: 0, w: 1, h: 1, shake: 1, trauma: 0, dist: 40 }, camF = new THREE.Vector3(1e9, 0, 0); const camV = new THREE.Vector3();
export const saveZoom = () => store.set('kaitai2.zoom', view.zoom.toFixed(2));
export function resize() { view.w = innerWidth; view.h = innerHeight; renderer.setPixelRatio(Math.min(devicePixelRatio || 1, Q.pr)); renderer.setSize(view.w, view.h, false); camera.aspect = view.w / view.h; camera.fov = view.w < view.h ? 46 : 34; camera.updateProjectionMatrix(); }
// (x,z) を画面の手前側に置いて映す。need: 横に何単位映すか, ahead: 先をどれだけ広く映すか
export function look(dt, x, y, z, need, aheadK = 1, side = 0) {
  view.pitch += (clamp(view.base + view.tilt, .28, 1.2) - view.pitch) * Math.min(1, dt * 4);
  const portrait = view.w < view.h, t = Math.tan(camera.fov * Math.PI / 360), sy = Math.sin(view.yaw), cy = Math.cos(view.yaw); if (!portrait) need *= 1.58;
  const dist = need / (2 * t * camera.aspect) * view.zoom, ahead = (portrait ? .44 : .165) * need * view.zoom * aheadK; view.dist = dist; camV.set(x - sy * ahead + cy * side, y, z - cy * ahead - sy * side); if (camF.x > 1e8) camF.copy(camV); view.glide = Math.max(0, view.glide - dt); camF.lerp(camV, 1 - Math.exp(-dt * (view.glide ? 4 : 11)));
  const h = Math.sin(view.pitch) * dist, r = Math.cos(view.pitch) * dist; camera.position.set(camF.x + sy * r, camF.y + h, camF.z + cy * r); camera.lookAt(camF); if (camera.position.y < 1) camera.position.y = 1;
  if (!calm && view.shake && view.trauma > .05) { const k = view.trauma * view.trauma * [0, .0022, .006, .0135][view.shake] * dist, q = performance.now() * .001; camera.position.x += Math.sin(q * 27) * k; camera.position.y += Math.sin(q * 33 + 2) * k; }
  scene.fog.near = dist + 14; scene.fog.far = dist + 190; camera.updateMatrixWorld();
}

// ---------- 画質の自動調整 ----------
// 重い端末では細かさを下げる。効き目がなければ（30コマ制限の省電力モードなど）元に戻して、それ以上は下げない。決まった細かさは次の起動でも使う
const PR0 = Math.min(1.7, devicePixelRatio || 1), QK = 'kaitai2.pr';
export const Q = { cpu: 0, gap: 0, pr: Math.min(PR0, (+store.get(QK) || 9) * 1.12), sh: 2, acc: 0, n: 0, was: 0, miss: 0, lock: false, ok: false };
export function quality(ms) {
  if (ms > 90 || Q.lock || !Q.ok || document.hidden) return;
  Q.acc += ms; if (++Q.n < 40) return; const a = Q.acc / Q.n; Q.acc = Q.n = 0;
  if (Q.was) { if (a > Q.was * .94) Q.miss++; else Q.miss = 0; Q.was = 0; if (Q.miss >= 2) { Q.lock = true; Q.pr = Math.min(PR0, 1.5); store.set(QK, String(Q.pr)); resize(); return; } }
  if (a < 17.6) return; if (Q.cpu > 10 && Q.sh < 3) { Q.sh = 3; return; }   // 計算のほうが重い時は、まず影の更新を減らす
  if (Q.pr > 1.12) { Q.was = a; Q.pr = Math.max(1.1, Q.pr * clamp(17 / a, .78, .93)); store.set(QK, Q.pr.toFixed(2)); resize(); } else if (Q.sh < 3) Q.sh = 3;
}
let lastBuzz = 0; export const buzz = ms => { const t = performance.now(); if (view.shake && navigator.vibrate && t - lastBuzz > 200) { lastBuzz = t; try { navigator.vibrate(ms); } catch (e) { } } };
