// 進行。題字 → 現場 / 建設 / 見渡す を、同じ1つの世界の中で行き来する（画面の切り替えはない）
import * as THREE from 'three';
import { $, canvas, renderer, scene, camera, clamp, view, resize, Q, quality, snd, stage, sky, dust, chips, look, camF, frameOf, sunAt, camAt, setCamAt, saveZoom, backFov } from './core.js';
import { SV, first, on, emit, flush, touch, lotOf, earn, adopt } from './state.js';
import * as World from './world.js';
import * as Play from './play.js';
import * as UI from './ui.js';
import * as Fac from './factory.js';
import * as Line from './line.js';
import { SITES } from './sites.js';
import { TOOL } from './data.js';
import { store, loadOld } from './save.js';

let mode = 'title', busy = false, lastSite = -1; const wait = ms => new Promise(r => setTimeout(r, ms)), paint = () => new Promise(r => requestAnimationFrame(() => setTimeout(r, 0)));
function photo(w = 360) { render(true); const c = document.createElement('canvas'); c.width = c.height = w; const s = Math.min(canvas.width, canvas.height), g = c.getContext('2d'); g.drawImage(canvas, (canvas.width - s) / 2, Math.max(0, (canvas.height - s) * .92), s, s, 0, 0, w, w); return c.toDataURL('image/jpeg', .72); }
const render = sh => { if (sh) renderer.shadowMap.needsUpdate = true; renderer.render(scene, camera); };
const setMode = m => { mode = m; document.body.className = m === 'line' || m === 'fac' ? 'fac line' : m === 'over' ? 'over' : ''; $('play').hidden = m !== 'site'; $('fac').hidden = m !== 'fac' && m !== 'line'; $('over').hidden = m !== 'over'; if (m !== 'site') $('goal').hidden = true; UI.labels(m === 'over'); };

// ---------- 視点のつなぎ。どこへ移っても、カメラは世界の中を飛んで行く ----------
let fl = null; const pv = new THREE.Vector3(), lookQ = new THREE.Quaternion(), M4 = new THREE.Matrix4();
const toWorld = p => [World.wx(p.x), p.y * World.F.u + World.F.y, World.wz(p.z)], toLocal = p => pv.set(World.lx(p[0]), World.ly(p[1]), World.lz(p[2]));
function flyFrom(d = 1.5, hop = .12) { fl = { p: toWorld(camera.position), q: camera.quaternion.clone(), t: 0, d, hop }; }
function flying(dt) { if (!fl) return; fl.t += dt / fl.d; if (fl.t >= 1) { fl = null; return; } const k = fl.t * fl.t * (3 - 2 * fl.t), b = toWorld(camera.position), l = Math.hypot(b[0] - fl.p[0], b[2] - fl.p[2]); toLocal([fl.p[0] + (b[0] - fl.p[0]) * k, fl.p[1] + (b[1] - fl.p[1]) * k + Math.sin(k * Math.PI) * l * fl.hop, fl.p[2] + (b[2] - fl.p[2]) * k]); camera.position.copy(pv); lookQ.copy(fl.q).slerp(camera.quaternion, k); camera.quaternion.copy(lookQ); camera.updateMatrixWorld(); }
function aimCam(p, t) { camera.position.copy(toLocal(p)); const a = camera.position.clone(); camera.quaternion.setFromRotationMatrix(M4.lookAt(a, toLocal(t), camera.up)); frameOf(Math.hypot(p[0] - t[0], p[1] - t[1], p[2] - t[2]) / World.F.u * .4); camera.updateMatrixWorld(); }

// ---------- 移動。歩いて行けない遠さなら、見渡す画面から一気に運ぶ ----------
async function goSite(id) { if (busy) return; busy = true; try { flyFrom(2); if (mode === 'fac') Fac.leave(); await Play.goTo(id); const keep = fl; setMode('site'); fl = keep; view.yaw = 0; UI.toolView(); acc = 0; touch(); flush(); UI.hud(); } finally { busy = false; } }
function goFac(id) { if (busy || tour || mode === 'fac' || mode === 'line') return; $('hint').classList.remove('on'); flyFrom(1.3); setMode('fac'); Fac.enter(id); acc = 0; flush(true); }
function endFac() { flyFrom(1.3); Fac.leave(); setMode('site'); UI.toolView(); UI.hud(); flush(true); }
on('go', goSite); on('fac', goFac); on('endfac', () => mode === 'line' ? endLine() : endFac());
function goLine() { if (busy || tour || mode !== 'site' || Play.G.off || Play.G.done) return; $('hint').classList.remove('on'); flyFrom(1.2); Line.enter(); setMode('line'); } function endLine() { flyFrom(1.2); Line.leave(); setMode('site'); UI.toolView(); UI.hud(); } on('line', goLine);
on('redo', async () => { if (mode !== 'site' || busy) return; busy = true; UI.card('', 'もう一度', ''); await wait(300); await Play.redo(); UI.toolView(); UI.cardOff(); busy = false; });
on('nextgen', async () => { if (busy) return; busy = true; UI.card('', '街を元の廃墟に戻しています', ''); await wait(400); for (const k in SV.lots) delete SV.lots[k]; SV.fac = {}; SV.pile = {}; SV.gen++; SV.lot = 0; Play.G.done = true; Fac.reset(); touch(); flush(true); await Play.farAll(() => { }); await Play.restartAt(0); World.openGates(0); setMode('site'); UI.toolView(); UI.cardOff(); busy = false; });
on('gear', id => { if (id === 'snow') { SV.carry = 'snow'; if (Play.G.on) Play.carry('snow'); } if (id === 'auto' && Play.G.on) Play.syncAutos(); }); on('site', id => { Fac.solids(); if (mode === 'site') { UI.place(SITES[id]); lastSite = id; $('hint').classList.remove('on'); } });
on('edge', () => { const g = SITES.filter(q => Play.cleared() < q.need).sort((a, b) => a.need - b.need)[0]; if (g) UI.say(`この先はまだ入れません。あと<b>${g.need - Play.cleared()}か所</b>更地にすると、道が開きます`, 5); });
on('clear', id => { if (mode === 'line') endLine(); const bonus = Math.round((lotOf(id).yen || 0) * .15), n = Play.cleared(), neu = SITES.filter(q => q.need === n); setTimeout(() => { if (Play.G.id !== id) return; earn(bonus, 0, 0, 'bonus'); UI.cleared(id, photo(), bonus, neu, n === SITES.length); flush(true); }, 2600); });
// 新しい区画が開く瞬間を、上から見せる
let tour = null; on('tour', () => { const n = Play.cleared(), neu = SITES.filter(q => q.need === n); if (!neu.length) { World.openGates(n, 9); return; } tour = { q: neu, t: 0, n }; document.body.classList.add('tour'); $('hint').classList.remove('on'); flyFrom(1.6, .05); });
function touring(dt) { const T = tour, q = T.q[Math.min(T.q.length - 1, T.t / 3.4 | 0)], a = -.35 + (T.t % 3.4) * .06, R = q.half * (q.mega ? 5.2 : 3.4) + 10; T.t += dt; if (T.i !== q.id) { if (T.i !== undefined) flyFrom(1.3, .04); T.i = q.id; UI.place(q, true); snd.register(); } aimCam([q.cx + Math.sin(a) * R, q.y + R * .62, q.z + Math.cos(a) * R], [q.cx, q.y + q.half * .3, q.z]); sunAt(World.lx(q.cx), World.lz(q.z)); if (T.t > 1.2) World.openGates(T.n, dt); if (T.t > 3.4 * T.q.length) { tour = null; document.body.classList.remove('tour'); flyFrom(1.6, .05); World.openGates(T.n, 9); } }

// ---------- 見渡す: 自分の土地を空から眺め、行き先を選ぶ ----------
const ov = { x: 0, z: 0, d: 120, yaw: 0 }, ovp = new Map(); let ovFar = 0;
function openOver() { if (busy || tour) return; const e = Play.ex; if (mode === 'fac') Fac.leave(); flyFrom(1.4, .1); ov.x = World.wx(e.x); ov.z = World.wz(e.z) - 14 * World.F.u; ov.d = clamp(40 + World.F.u * 135, 115, 2200); ov.yaw = view.yaw; setMode('over'); } on('over', openOver); on('endover', () => { flyFrom(1.4, .1); setMode('site'); UI.toolView(); UI.hud(); });
function overCam() { const c = Math.cos(ov.yaw), s = Math.sin(ov.yaw), h = ov.d * .74, r = ov.d * .67, y = World.ground(ov.x, ov.z); aimCam([ov.x + s * r, y + h, ov.z + c * r], [ov.x, y, ov.z]); sunAt(Math.round(World.lx(ov.x) / 4) * 4, Math.round(World.lz(ov.z) / 4) * 4); }
const overIn = { down(e) { ovp.set(e.pointerId, [e.clientX, e.clientY]); }, up(e) { ovp.delete(e.pointerId); }, clear() { ovp.clear(); }, get n() { return ovp.size; }, move(e) {
  const p = ovp.get(e.pointerId); if (!p) return; const dx = e.clientX - p[0], dy = e.clientY - p[1], k = 2 * ov.d * Math.tan(camera.fov * Math.PI / 360) / view.h; if (ovp.size >= 2) { const o = [...ovp.entries()].find(q => q[0] !== e.pointerId)[1], a0 = Math.atan2(p[1] - o[1], p[0] - o[0]), l0 = Math.hypot(p[0] - o[0], p[1] - o[1]); p[0] = e.clientX; p[1] = e.clientY; ov.yaw += Math.atan2(p[1] - o[1], p[0] - o[0]) - a0; ov.d = clamp(ov.d * l0 / Math.max(20, Math.hypot(p[0] - o[0], p[1] - o[1])), 60, 1500); return; }
  p[0] = e.clientX; p[1] = e.clientY; const c = Math.cos(ov.yaw), s = Math.sin(ov.yaw), X = -dx * k, Z = -dy * k * 1.35, w = World.span(Play.cleared()); ov.x = clamp(ov.x + c * X + s * Z, w[0], w[1]); ov.z = clamp(ov.z - s * X + c * Z, w[2], w[3]);
} }; void ovFar;

// ---------- 走行スティック（左下のどこに触れても、そこが中心になる）と右側の指 ----------
const stick = $('stick'), base = $('base'), knob = $('knob'); let sid = null, sc = [0, 0]; const keys = {};
function setStick(e) { const R = 44; let x = (e.clientX - sc[0]) / R, y = (e.clientY - sc[1]) / R; const l = Math.hypot(x, y); if (l > 1) { x /= l; y /= l; } knob.style.transform = `translate(${x * 30}px,${y * 30}px)`; Play.stickIn.v = l < .16 ? [0, 0] : [x, y]; }
stick.addEventListener('pointerdown', e => { e.preventDefault(); snd.start(); UI.closeTray(); sid = e.pointerId; try { stick.setPointerCapture(sid); } catch (_) { } const r = stick.getBoundingClientRect(), b = base.offsetWidth / 2; sc = [clamp(e.clientX, r.left + b, r.right - b), clamp(e.clientY, r.top + b, r.bottom - b)]; base.style.transform = `translate(${sc[0] - r.left - b - base.offsetLeft}px,${sc[1] - r.top - b - base.offsetTop}px)`; stick.classList.add('on'); setStick(e); });
stick.addEventListener('pointermove', e => { if (e.pointerId === sid) setStick(e); }); for (const t of ['pointerup', 'pointercancel', 'lostpointercapture']) stick.addEventListener(t, e => { if (e.pointerId === sid) { sid = null; Play.stickIn.v = null; knob.style.transform = base.style.transform = ''; stick.classList.remove('on'); } });
const inp = () => tour ? null : mode === 'line' ? Line.touchIn : mode === 'fac' ? Fac.touchIn : mode === 'over' ? overIn : mode === 'site' ? Play.touchIn : null;
canvas.addEventListener('pointerdown', e => { e.preventDefault(); snd.start(); UI.closeTray(); try { canvas.setPointerCapture(e.pointerId); } catch (_) { } inp()?.down(e); }); canvas.addEventListener('pointermove', e => inp()?.move(e)); for (const t of ['pointerup', 'pointercancel']) canvas.addEventListener(t, e => inp()?.up(e));
canvas.addEventListener('contextmenu', e => e.preventDefault()); canvas.addEventListener('wheel', e => { e.preventDefault(); if (mode === 'over') ov.d = clamp(ov.d * (1 + e.deltaY * .001), 60, 1500); else view.zoom = clamp(view.zoom * (1 + e.deltaY * .001), .25, 2.2); }, { passive: false });
document.addEventListener('touchmove', e => { if (!e.target.closest || !e.target.closest('.panel,.body,#tray,#pal')) e.preventDefault(); }, { passive: false }); document.addEventListener('gesturestart', e => e.preventDefault()); document.addEventListener('dblclick', e => e.preventDefault());
for (const t of ['touchend', 'click']) document.addEventListener(t, () => snd.start(), { passive: true });   // iPhone は指を離した時にしか音を出せない
addEventListener('keydown', e => { keys[e.code] = 1; if (e.repeat) return; if (e.code === 'Space' && mode === 'site') { e.preventDefault(); Play.action(); UI.hud(); } }); addEventListener('keyup', e => { keys[e.code] = 0; });
for (const t of ['touchstart', 'touchend', 'touchcancel']) addEventListener(t, e => { if (sid !== null && ![...e.touches].some(q => stick.contains(q.target))) { sid = null; Play.stickIn.v = null; knob.style.transform = ''; } }, { capture: true, passive: true });   // 離れた合図の取りこぼし対策
// 画面に触れている指の数に合わせる。離れた合図が届かなかった指が残ると、1本指の操作が2本指として扱われてしまう
for (const t of ['touchstart', 'touchend', 'touchcancel']) addEventListener(t, e => { const n = [...e.touches].filter(q => q.target === canvas).length; for (const h of [Play.touchIn, Line.touchIn, Fac.touchIn]) h.trim(n); }, { capture: true, passive: true });
addEventListener('blur', () => { for (const k in keys) keys[k] = 0; Play.touchIn.clear(); sid = null; Play.stickIn.v = null; });
function keyStick() { if (sid !== null) return; const x = (keys.KeyD || keys.ArrowRight ? 1 : 0) - (keys.KeyA || keys.ArrowLeft ? 1 : 0), y = (keys.KeyS || keys.ArrowDown ? 1 : 0) - (keys.KeyW || keys.ArrowUp ? 1 : 0); Play.stickIn.v = x || y ? [x, y] : null; }

// ---------- 最小限の案内。やってみせた事は出さない ----------
const T = { i: -1, n: 0, t: 0 }, STEPS = [
  { k: 'move', cls: 'man', text: '<b>左下</b>を倒して、廃屋へ歩く', ok: () => Play.G.moved > 1.2 }, { k: 'look', cls: 'man', text: '<b>右側</b>をスライドすると、見る向きが変わる', ok: () => (Play.G.looked || 0) > 60 }, { k: 'swing2', cls: 'man', text: '壁に近づいて<b>タップ</b>すると、大槌で殴る', ok: () => Play.G.brokeN > 24 }, { k: 'push', cls: 'man', text: '瓦礫がたまったら<b>右下のボタン</b>。近づくと瓦礫を集められる', ok: () => Play.ex.push }, { k: 'pit', cls: 'man', text: '集めた瓦礫を、縞の<b>回収口</b>へ入れる', ok: () => Play.G.n > 5 }, { k: 'line', cls: 'man', text: '右上の<b>コンベア</b>で回収口までつなぐと、のせるだけで勝手に運ぶ', ok: () => Line.count() > 0 || T.t > 12 }, { k: 'loop', cls: 'man', text: '<b>壊す</b>を押すと大槌に戻る。お金がたまったら新しい道具へ', ok: () => T.t > 6 }, { k: 'stairs', cls: 'man', text: '建物は<b>入口</b>から中へ入れる。階段で、いちばん上まで登れる', ok: () => Play.ex.gy > 1.5 || T.t > 9 },
  { k: 'arm3', cls: 'exc', text: '右の<b>アーム</b>を倒した向きへ、腕が伸びる。戻すと手前に引く。当たった所が壊れる', ok: () => Play.G.brokeN - T.n > 40 }, { k: 'scoop', cls: 'exc', text: '瓦礫も手前に引いて集め、<b>すくう</b>。回収口の近くで<b>投入</b>', ok: () => Play.ex.mode === 'dump' },
  { k: 'load', cls: 'ldr', text: '走るだけで瓦礫がたまる。<b>すくう</b>→ 回収口で<b>投入</b>', ok: () => Play.ex.mode === 'dump' }, { k: 'car', cls: 'car', text: '瓦礫に<b>近づくだけ</b>で荷台に積まれる。回収口かコンベアの前で<b>投入</b>', ok: () => Play.ex.mode === 'dump' }, { k: 'doz', cls: 'doz', text: '押して、そのまま<b>回収口</b>へ流し込む', ok: () => Play.G.popN > 8 }, { k: 'ball', cls: 'crn', text: '右の<b>アーム</b>で腕先を振ると、鉄球が遅れて突っ込む。左右に大きく', ok: () => Play.G.brokeN - T.n > 60 },
];
function teach() { T.i = -1; } on('help', () => { SV.seen = {}; T.i = -1; touch(); });
function teaching(dt) {
  if (busy || fl || UI.open_() || Play.G.done || Play.G.off) return; const G = Play.G; if (Play.ex.moving) G.moved = (G.moved || 0) + dt; const s = STEPS[T.i]; if (s) { T.t += dt; if (TOOL[SV.tool].cls !== s.cls) { T.i = -1; return; } if (s.ok()) { SV.seen[s.k] = 1; touch(); T.i = -1; T.t = 0; $('hint').classList.remove('on'); T.gap = .6; } else if (T.t % 9 < dt) UI.say(s.text, 8.4); return; }
  if ((T.gap = (T.gap || 0) - dt) > 0) return; const n = STEPS.findIndex(q => q.cls === TOOL[SV.tool].cls && !SV.seen[q.k]); if (n < 0) return; T.i = n; T.t = 0; T.n = G.brokeN; UI.say(STEPS[n].text, 8.4);
}

// ---------- カメラの位置。主人公を、画面の好きな所までスライドで動かす ----------
{ const box = $('camset'), P = new Map(); on('camset', () => { if (mode !== 'site' || busy || tour) return; view.tilt = 0; $('hint').classList.remove('on'); document.body.classList.add('camset'); box.hidden = false; }); const end = () => { P.clear(); setCamAt(...camAt(), true); saveZoom(); box.hidden = true; document.body.classList.remove('camset'); UI.toolView(); UI.hud(); };
  box.addEventListener('pointerdown', e => { if (e.target.closest('button')) return; e.preventDefault(); try { box.setPointerCapture(e.pointerId); } catch (_) { } P.set(e.pointerId, [e.clientX, e.clientY]); });
  box.addEventListener('pointermove', e => { const p = P.get(e.pointerId); if (!p) return; const o = [...P.entries()].find(q => q[0] !== e.pointerId), l0 = o && Math.hypot(p[0] - o[1][0], p[1] - o[1][1]), dx = e.clientX - p[0], dy = e.clientY - p[1]; p[0] = e.clientX; p[1] = e.clientY; view.glide = .3; if (o) { view.zoom = clamp(view.zoom * l0 / Math.max(20, Math.hypot(p[0] - o[1][0], p[1] - o[1][1])), .25, 1.6); return; } const c = camAt(); setCamAt(c[0] + dx / view.w, c[1] + dy / view.h); });
  for (const t of ['pointerup', 'pointercancel']) box.addEventListener(t, e => P.delete(e.pointerId)); addEventListener('touchend', e => { if (!e.touches.length) P.clear(); }, { passive: true });
  $('camOk').onclick = () => { snd.tick(); end(); }; $('camBack').onclick = () => { snd.tick(); setCamAt(0, 0); view.zoom = 1; }; }

// ---------- ループ ----------
let last = 0, acc = 0, rf = 0, manual = false, calmT = 0, skip = 0, fN = 0, fT = 0, uiT = 0, saveT = 0, titleT = 0; const perf = { phys: 0, sync: 0, draw: 0 };
function loop(now) {
  requestAnimationFrame(loop); fN++; if (now - fT > 500) { if (fT) $('fps').textContent = Math.round(fN * 1000 / (now - fT)); fN = 0; fT = now; }   // 端末が1秒に何回描けているか
  // 何も動いていない時は描く回数を半分にして、電池と熱を抑える
  if (mode !== 'site' || Play.busy() || Play.touchIn.n || Play.stickIn.v || view.glide || fl || tour || UI.moving()) calmT = 0; else calmT++; if ((calmT > 40 || UI.open_()) && (skip ^= 1)) return;
  const raw = now - last || 16, ms = Math.min(100, raw); last = now; if (!manual && calmT < 30 && !UI.open_()) quality(raw); if (!manual) tick(ms);
}
function tick(ms) {
  const dt = ms / 1000, time = performance.now() / 1000, paused = UI.open_(), t0 = performance.now(); let n = 0; const sim = mode === 'site' || mode === 'over' || mode === 'line';
  if (sim && !busy) { if (!tour) keyStick(); if (mode !== 'site' || tour) Play.stickIn.v = null; const G = Play.G; if (!paused) { let k = 1; if (G.slow > 0) { G.slow -= dt; k = .5; } acc += dt * k; } if (!tour && mode === 'site') { Play.camera_(dt); Play.track(); } const fr = World.F.id; const lim = Q.cpu > 13 ? 2 : 3; while (acc >= 1 / 60 - .0008 && n < lim) { Play.step(); acc -= 1 / 60; n++; } if (n === lim) acc = 0; if (World.F.id !== fr && !tour && mode === 'site') Play.camera_(1e-4); if (mode === 'site' && !tour) teaching(dt); } else if (mode === 'site') Play.camera_(dt);
  if (mode === 'title') title(dt); else { Fac.update(paused ? 0 : dt, time); if (tour) touring(dt); else if (mode === 'over') overCam(); else if (mode === 'line') Line.cam(dt, !!fl); else if (mode === 'fac') Fac.cam(dt, !!fl); flying(dt); if (mode !== 'fac' && mode !== 'title') backFov(dt); Line.update(paused ? 0 : dt, time); }
  const t1 = performance.now(); Play.draw(dt, time, tour || fl ? 'fly' : mode); World.update(dt, mode === 'site' && !tour ? Play.ex : null); dust.update(dt); chips.update(dt); UI.frame(dt); if (mode === 'over') UI.moveLabels(); const t2 = performance.now();
  if ((uiT += dt) > .2) { uiT = 0; if (!$('hud').hidden && !busy) { if (mode === 'site') UI.hud(); else if (mode === 'fac') Fac.hud(); else if (mode === 'line') Line.hud(); } } if ((saveT += dt) > 12) { saveT = 0; if (mode !== 'title') Play.keep(); flush(); }
  if (rf++ % (Q.k < 1 ? 4 : Q.sh) === 0 && (rf < 9 || mode !== 'site' || Play.shadowBusy() || view.glide || fl)) renderer.shadowMap.needsUpdate = true; if (!manual) renderer.render(scene, camera); const t3 = performance.now();
  Q.cpu += (t3 - t0 - Q.cpu) * .05; Q.gap += (Math.min(100, ms) - Q.gap) * .05; perf.phys = t1 - t0; perf.sync = t2 - t1; perf.draw = t3 - t2; UI.perfTick(ms, perf, renderer.info.render.triangles);
}
// 題字の裏: 高台から、これから壊していく街と、その奥にそびえる物を見渡す
function title(dt) { titleT += dt; const a = Math.sin(titleT * .05) * 1.6, p = view.w < view.h; aimCam([p ? -5 + a : 14 + a, 21.5 + Math.sin(titleT * .09) * .4, p ? 34 : 30], p ? [22 + a * .4, 15.5, -190] : [8 + a * .4, 13, -190]); }
addEventListener('resize', resize); setInterval(() => { if (innerWidth !== view.w || innerHeight !== view.h) resize(); }, 500);   // iPhoneは復帰直後に古い画面の大きさを返すことがある
document.addEventListener('visibilitychange', () => { if (snd.ctx) document.hidden ? snd.ctx.suspend() : snd.ctx.resume(); if (document.hidden) { if (mode !== 'title') Play.keep(); flush(true); } else Fac.catchUp(); }); addEventListener('pagehide', () => { if (mode !== 'title') Play.keep(); flush(true); });

// ---------- 起動 ----------
const bar = k => { $('lp').style.width = (k * 100).toFixed(0) + '%'; }; $('loadT').textContent = '街を組み立てています'; bar(0); await paint(); resize(); World.setFrame(0); World.buildLand(); bar(.25); await paint(); await Play.farAll(k => bar(.25 + k * .6)); World.openGates(Play.cleared(), 9);
const start0 = SITES[SV.lot] ? SV.lot : 0, sp0 = SV.pos, sp = sp0 && sp0.length && World.rectDist(SITES[start0], sp0[0], sp0[1]) < SITES[start0].half * 3 ? sp0 : null, at0 = sp && sp.length ? [(sp[0] - SITES[start0].x) / SITES[start0].u, (sp[1] - SITES[start0].z) / SITES[start0].u, sp[2]] : first ? [4.5, 13.5, 1.9] : Play.startAt(start0);
await Play.enter(start0, at0); bar(.95); Play.setSee(true); Play.camera_(1); Play.draw(1 / 60, 0, 'site'); renderer.compile(scene, camera); Play.setSee(false); title(0); Play.draw(1 / 60, 0, 'title'); World.update(0); render(true); Fac.catchUp(); const old = first ? loadOld() : null; $('titleP').textContent = first ? 'この街を、ぜんぶ更地にする。' : `更地 ${Play.cleared()}か所　${SITES[start0].name}`; $('startB').textContent = first ? 'はじめる' : 'つづきから'; $('keepB').hidden = !old; $('title').hidden = false; $('load').classList.add('off');
export function begin() { $('title').hidden = true; $('hud').hidden = false; flyFrom(first && !SV.seen.move ? 3.4 : 1.8, 0); setMode('site'); view.yaw = 0; view.glide = 2.2; Q.ok = true; UI.toolView(); UI.hud(); UI.place(SITES[Play.G.id]); store.set('kaitai3.save', store.get('kaitai3.save') || JSON.stringify(SV)); }
$('startB').onclick = () => { snd.start(); snd.metal(.6); begin(); }; $('keepB').onclick = () => { snd.start(); snd.buy(); adopt(old); Play.setTool(SV.own[SV.tool] === undefined ? 'hammer' : SV.tool, true); if (SV.gear.auto) Play.syncAutos(); stage.setPit(!!SV.gear.rolls, Play.G.id === 0); flush(true); begin(); };
// 動作確認用（自動テストから操作する）
window.__g = { Line, SV, Play, UI, Fac, World, SITES, G: Play.G, get C() { return Play.C; }, get D() { return Play.D; }, env: Play.env, get ex() { return Play.ex; }, get mode() { return mode; }, get tour() { return tour; }, get fl() { return fl; }, ov, input: Play.input, view, perf, Q, renderer, scene, camera, sky, stage, begin, goSite, goFac, endFac, openOver, photo, emit, aimCam, touchIn: () => inp(), manual(v) { manual = v; }, draw() { if (mode === 'title') title(0); else if (mode === 'site' && !tour) Play.camera_(1 / 60); Play.draw(1 / 60, performance.now() / 1000, mode); World.update(1 / 60, mode === 'site' ? Play.ex : null); render(true); }, tick, run(n, draw) { const t = performance.now(); let mx = 0; for (let i = 0; i < n; i++) { const a = performance.now(); if (mode === 'site') { Play.camera_(1 / 60); Play.track(); Play.step(); if (i % 3 === 0) sky.step(Play.C, Play.D); } Fac.update(1 / 60, i / 60); Line.update(1 / 60, i / 60); mx = Math.max(mx, performance.now() - a); } if (draw) this.draw(); return [(performance.now() - t) / n, mx]; } };
requestAnimationFrame(loop); void look; void camF;
document.getElementById('verT').textContent = 'Ver ' + document.documentElement.dataset.v;
on('dbgMega', async roof => { if (busy || (mode !== 'site' && mode !== 'fac')) return; SV.dbgAll = 1; touch(); const id = SITES.length - 1; if (Play.G.id !== id || Play.G.off || mode === 'fac') await goSite(id); if (roof === true) Play.toRoof(); flush(true); });
// 描画の重さを測る: 今の画面を、種類ごとに外して描き、かかった時間を並べる。readPixels で描き終わるまで待つので、その端末の本当の時間が出る
on('dbgBench', async () => {
  if (mode !== 'site' || busy) return; busy = true; const was = manual; manual = true; await wait(300); const gl = renderer.getContext(), px = new Uint8Array(4), pr = renderer.getPixelRatio();
  const time = (sh = false) => { const t = performance.now(); for (let i = 0; i < 3; i++) { if (sh) renderer.shadowMap.needsUpdate = true; renderer.render(scene, camera); } gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px); return (performance.now() - t) / 3; }, med = a => a.sort((x, y) => x - y)[a.length >> 1];   // 3コマ続けて描いてから待つ（待つ分の時間を薄め、時計の粗さもならす）
  const L = {}, name = o => { const m = Array.isArray(o.material) ? o.material[0] : o.material, k = m.customProgramCacheKey ? String(m.customProgramCacheKey()) : ''; if (o.isSkinnedMesh) return '主人公'; if (k === 'bldfalse2') return '遠くの建物'; if (k.startsWith('bld')) return '目の前の建物'; if (k === 'gland' || k === 'gpatch' || k === 'groad' || k === 'gpads') return '地面と道'; if (k === 'town') return '背景の街'; if (k === 'weed') return '草'; if (o.isInstancedMesh && m.isShaderMaterial && o.renderOrder === 4) return '木'; if (m.isShaderMaterial) return '空・水・粉塵'; if (k.startsWith('gear')) return '機械と小物'; return 'そのほか'; };
  scene.traverseVisible(o => { if (o.isMesh || o.isPoints || o.isLine) (L[name(o)] ||= []).push(o); }); const K = Object.keys(L), show = (k, v) => { for (const o of L[k]) o.visible = v; }; for (let i = 0; i < 4; i++) time(); const tri = renderer.info.render.triangles, call = renderer.info.render.calls, D = { all: [], shadow: [], half: [], base: [] }, E = K.map(() => []);
  for (let r = 0; r < 7; r++) { await paint(); const a = time(); D.all.push(a); D.shadow.push(time(true)); K.forEach((k, i) => { show(k, false); const b = time(); show(k, true); E[i].push((a + time()) / 2 - b); }); K.forEach(k => show(k, false)); D.base.push(time()); K.forEach(k => show(k, true)); }   // 毎回すぐ前後の値と比べる（端末の速さが途中で変わっても、ずれにくい）
  renderer.setPixelRatio(pr / 2); time(); for (let i = 0; i < 5; i++) D.half.push(time()); renderer.setPixelRatio(pr); manual = was; busy = false; last = 0; resize();
  UI.bench({ all: med(D.all), shadow: med(D.shadow), half: med(D.half), base: med(D.base), cpu: perf.phys + perf.sync, pr, tri: Math.round(tri / 1000), call, L: K.map((k, i) => [k, Math.max(0, med(E[i]))]).sort((a, b) => b[1] - a[1]) });
});
on('dbgNext', () => { if (mode !== 'site' || busy || Play.G.done) { emit('say', '敷地の中で押すと、その敷地を片付けます', 3); return; } Play.clearNow(); });
