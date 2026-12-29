// 進行。題字 → 現場 / 工場 / 地図 を行き来し、毎コマの計算と描画をまわす
import { $, canvas, renderer, scene, camera, clamp, view, resize, Q, quality, snd, stage, sky, dust, chips, look, camF } from './core.js';
import { SV, first, on, emit, flush, touch, lotOf, earn } from './state.js';
import * as Play from './play.js';
import * as UI from './ui.js';
import * as Fac from './factory.js';
import { LOTS, DISTRICTS } from './sites.js';
import { TOOL } from './data.js';
import { store } from './save.js';

let mode = 'title', busy = false; const wait = ms => new Promise(r => setTimeout(r, ms)), paint = () => new Promise(r => requestAnimationFrame(() => setTimeout(r, 0)));
function photo(w = 360) { render(true); const c = document.createElement('canvas'); c.width = c.height = w; const s = Math.min(canvas.width, canvas.height), g = c.getContext('2d'); g.drawImage(canvas, (canvas.width - s) / 2, Math.max(0, (canvas.height - s) * .3), s, s, 0, 0, w, w); return c.toDataURL('image/jpeg', .72); }
const render = sh => { if (sh) renderer.shadowMap.needsUpdate = true; renderer.render(scene, camera); };

async function goSite(id, quick) {
  if (busy) return; busy = true; const l = LOTS[id]; if (!quick) { UI.card(l.d.name, l.name, l.d.note); await wait(420); } await paint(); if (mode === 'fac') Fac.leave(); else if (mode === 'site') Play.leave(); await Play.enter(id); mode = 'site'; document.body.className = ''; $('play').hidden = false; $('fac').hidden = true; UI.toolView(); acc = 0; Play.camera_(1); Play.draw(1 / 60, 0); if (lotOf(id).st === 'ruin') UI.setBefore(null); await paint(); if (lotOf(id).st === 'ruin') { render(true); if (Play.G.prog < .02) UI.setBefore(null); } touch(); flush(); UI.hud(); if (!quick) { UI.cardOff(); teach(); } busy = false;
}
async function goFac(id) { if (busy) return; busy = true; const l = LOTS[id]; UI.card(l.name, '工場用地', '設備を置いて、瓦礫を資材に変える'); await wait(420); await paint(); if (mode === 'site') Play.leave(); else if (mode === 'fac') Fac.leave(); Fac.enter(id); mode = 'fac'; document.body.className = 'fac'; $('play').hidden = $('goal').hidden = true; $('fac').hidden = false; $('siteN').textContent = `${l.d.name}　${l.name}`; acc = 0; await paint(); UI.cardOff(); busy = false; flush(true); }
on('go', id => { if (mode === 'site' && Play.G.on && Play.G.id === id) return; goSite(id); }); on('fac', goFac); on('redo', async () => { if (mode !== 'site' || busy) return; busy = true; UI.card('', 'もう一度', ''); await wait(300); await Play.redo(); UI.toolView(); UI.cardOff(); busy = false; }); on('nextgen', () => { if (busy) return; if (mode === 'site') Play.leave(); SV.gen++; SV.lot = 0; touch(); flush(true); goSite(0); });   // 前の都市の工場は、そのまま動き続ける
on('gear', id => { if (id === 'auto' && mode === 'site') Play.syncAutos(); });
on('clear', id => { const bonus = Math.round((lotOf(id).yen || 0) * .15); setTimeout(() => { if (mode !== 'site' || Play.G.id !== id) return; earn(bonus, 0, 0, 'bonus'); UI.cleared(id, photo(), bonus); flush(true); }, 2600); });

// ---------- 走行スティック（左下のどこに触れても、そこが中心になる）と右側の指 ----------
const stick = $('stick'), base = $('base'), knob = $('knob'); let sid = null, sc = [0, 0]; const keys = {};
function setStick(e) { const R = 44; let x = (e.clientX - sc[0]) / R, y = (e.clientY - sc[1]) / R; const l = Math.hypot(x, y); if (l > 1) { x /= l; y /= l; } knob.style.transform = `translate(${x * 30}px,${y * 30}px)`; Play.stickIn.v = l < .16 ? [0, 0] : [x, y]; }
stick.addEventListener('pointerdown', e => { e.preventDefault(); snd.start(); UI.closeTray(); sid = e.pointerId; try { stick.setPointerCapture(sid); } catch (_) { } const r = stick.getBoundingClientRect(), b = base.offsetWidth / 2; sc = [clamp(e.clientX, r.left + b, r.right - b), clamp(e.clientY, r.top + b, r.bottom - b)]; base.style.transform = `translate(${sc[0] - r.left - b - base.offsetLeft}px,${sc[1] - r.top - b - base.offsetTop}px)`; stick.classList.add('on'); setStick(e); });
stick.addEventListener('pointermove', e => { if (e.pointerId === sid) setStick(e); }); for (const t of ['pointerup', 'pointercancel', 'lostpointercapture']) stick.addEventListener(t, e => { if (e.pointerId === sid) { sid = null; Play.stickIn.v = null; knob.style.transform = base.style.transform = ''; stick.classList.remove('on'); } });
const inp = () => mode === 'fac' ? Fac.touchIn : mode === 'site' ? Play.touchIn : null;
canvas.addEventListener('pointerdown', e => { e.preventDefault(); snd.start(); UI.closeTray(); try { canvas.setPointerCapture(e.pointerId); } catch (_) { } inp()?.down(e); }); canvas.addEventListener('pointermove', e => inp()?.move(e)); for (const t of ['pointerup', 'pointercancel']) canvas.addEventListener(t, e => inp()?.up(e));
canvas.addEventListener('contextmenu', e => e.preventDefault()); canvas.addEventListener('wheel', e => { e.preventDefault(); view.zoom = clamp(view.zoom * (1 + e.deltaY * .001), .25, 1.6); }, { passive: false });
document.addEventListener('touchmove', e => { if (!e.target.closest || !e.target.closest('.panel,.body,#tray,#pal')) e.preventDefault(); }, { passive: false }); document.addEventListener('gesturestart', e => e.preventDefault()); document.addEventListener('dblclick', e => e.preventDefault());
for (const t of ['touchend', 'click']) document.addEventListener(t, () => snd.start(), { passive: true });   // iPhone は指を離した時にしか音を出せない
addEventListener('keydown', e => { keys[e.code] = 1; if (e.repeat) return; if (e.code === 'Space' && mode === 'site') { e.preventDefault(); Play.action(); UI.hud(); } }); addEventListener('keyup', e => { keys[e.code] = 0; });
addEventListener('blur', () => { for (const k in keys) keys[k] = 0; Play.touchIn.clear(); sid = null; Play.stickIn.v = null; });
function keyStick() { if (sid !== null) return; const x = (keys.KeyD || keys.ArrowRight ? 1 : 0) - (keys.KeyA || keys.ArrowLeft ? 1 : 0), y = (keys.KeyS || keys.ArrowDown ? 1 : 0) - (keys.KeyW || keys.ArrowUp ? 1 : 0); Play.stickIn.v = x || y ? [x, y] : null; }

// ---------- 最小限の案内。やってみせた事は出さない ----------
const T = { i: -1, n: 0, t: 0 }, STEPS = [
  { k: 'move', cls: 'man', text: '<b>左下</b>を倒して、廃屋の前まで歩く', ok: () => Play.G.moved > 1.2 }, { k: 'swing', cls: 'man', text: '<b>右側</b>を払うと、大槌を振る。払った向きに振り抜く', ok: () => Play.G.brokeN > 24 }, { k: 'push', cls: 'man', text: '瓦礫がたまったら<b>集める</b>。押し板に持ち替える', ok: () => Play.ex.push }, { k: 'pit', cls: 'man', text: '瓦礫を押して、縞の<b>回収口</b>へ落とす', ok: () => Play.G.n > 5 }, { k: 'loop', cls: 'man', text: '<b>壊す</b>を押すと大槌に戻る。お金がたまったら新しい道具へ', ok: () => T.t > 6 },
  { k: 'arm', cls: 'exc', text: '<b>右側</b>をなぞって腕を伸ばし、<b>手前に引く</b>とがっつり削れる', ok: () => Play.G.brokeN - T.n > 40 }, { k: 'scoop', cls: 'exc', text: '瓦礫も手前に引いて集め、<b>すくう</b>。回収口の近くで<b>投入</b>', ok: () => Play.ex.mode === 'dump' },
  { k: 'load', cls: 'ldr', text: '走るだけで瓦礫がたまる。<b>すくう</b>→ 回収口で<b>投入</b>', ok: () => Play.ex.mode === 'dump' }, { k: 'doz', cls: 'doz', text: '押して、そのまま<b>回収口</b>へ流し込む', ok: () => Play.G.popN > 8 }, { k: 'ball', cls: 'crn', text: '<b>右側</b>で腕先を振ると、鉄球が遅れて突っ込む。左右に大きく', ok: () => Play.G.brokeN - T.n > 60 },
];
function teach() { T.i = -1; } on('help', () => { SV.seen = {}; T.i = -1; touch(); });
function teaching(dt) {
  if (busy || UI.open_() || Play.G.done) return; const G = Play.G; if (Play.ex.moving) G.moved = (G.moved || 0) + dt; const s = STEPS[T.i]; if (s) { T.t += dt; if (TOOL[SV.tool].cls !== s.cls) { T.i = -1; return; } if (s.ok()) { SV.seen[s.k] = 1; touch(); T.i = -1; T.t = 0; $('hint').classList.remove('on'); T.gap = .6; } else if (T.t % 9 < dt) UI.say(s.text, 8.4); return; }
  if ((T.gap = (T.gap || 0) - dt) > 0) return; const n = STEPS.findIndex(q => q.cls === TOOL[SV.tool].cls && !SV.seen[q.k]); if (n < 0) return; T.i = n; T.t = 0; T.n = G.brokeN; UI.say(STEPS[n].text, 8.4);
}

// ---------- ループ ----------
let last = 0, acc = 0, rf = 0, manual = false, calmT = 0, skip = 0, fN = 0, fT = 0, uiT = 0, saveT = 0, titleT = 0; const perf = { phys: 0, sync: 0, draw: 0 };
function loop(now) {
  requestAnimationFrame(loop); fN++; if (now - fT > 500) { if (fT) $('fps').textContent = Math.round(fN * 1000 / (now - fT)); fN = 0; fT = now; }   // 端末が1秒に何回描けているか
  // 何も動いていない時は描く回数を半分にして、電池と熱を抑える
  if (mode !== 'site' || Play.busy() || Play.touchIn.n || Play.stickIn.v || view.glide || UI.moving()) calmT = 0; else calmT++; if ((calmT > 40 || UI.open_()) && (skip ^= 1)) return;
  const raw = now - last || 16, ms = Math.min(100, raw); last = now; tick(ms); if (!manual && calmT < 30 && !UI.open_()) quality(raw);
}
function tick(ms) {
  const dt = ms / 1000, time = performance.now() / 1000, paused = UI.open_() || busy, t0 = performance.now(); let n = 0;
  if (busy) { /* 場面の入れ替え中 */ } else if (mode === 'site') {
    keyStick(); const G = Play.G; if (!paused) { let k = 1; if (G.slow > 0) { G.slow -= dt; k = .5; } acc += dt * k; } Play.camera_(dt); Play.track(); while (acc >= 1 / 60 - .0008 && n < 3) { Play.step(); acc -= 1 / 60; n++; } if (n === 3) acc = 0; teaching(dt);
  } else if (mode === 'fac') Fac.update(paused ? 0 : dt, time); else title(dt);
  if (mode !== 'fac' && !paused) Fac.background(dt);
  const t1 = performance.now(); if (mode === 'site' && !busy) Play.draw(dt, time); dust.update(dt); chips.update(dt); UI.frame(dt); const t2 = performance.now();
  if ((uiT += dt) > .2) { uiT = 0; if (!$('hud').hidden) { if (busy) { } else if (mode === 'site') UI.hud(); else Fac.hud(); } } if ((saveT += dt) > 12) { saveT = 0; if (mode === 'site') Play.keep(); flush(); }
  if (rf++ % Q.sh === 0 && (rf < 9 || mode !== 'site' || Play.shadowBusy() || view.glide)) renderer.shadowMap.needsUpdate = true; if (!manual) renderer.render(scene, camera); const t3 = performance.now();
  Q.cpu += (t3 - t0 - Q.cpu) * .05; Q.gap += (Math.min(100, ms) - Q.gap) * .05; perf.phys = t1 - t0; perf.sync = t2 - t1; perf.draw = t3 - t2;
}
// 題字の裏: 廃墟の街を低い所からゆっくり見渡す
function title(dt) { titleT += dt; const a = -.35 + Math.sin(titleT * .06) * .22, R = 31; camera.fov = view.w < view.h ? 58 : 40; camera.updateProjectionMatrix(); camera.position.set(Math.sin(a) * R, 6.2 + Math.sin(titleT * .1) * .5, Math.cos(a) * R); camera.lookAt(Math.sin(a) * -20, 13.5, Math.cos(a) * -26); scene.fog.near = 40; scene.fog.far = 250; camera.updateMatrixWorld(); if (Play.G.on) Play.draw(dt, performance.now() / 1000); }
addEventListener('resize', resize); setInterval(() => { if (innerWidth !== view.w || innerHeight !== view.h) resize(); }, 500);   // iPhoneは復帰直後に古い画面の大きさを返すことがある
document.addEventListener('visibilitychange', () => { if (snd.ctx) document.hidden ? snd.ctx.suspend() : snd.ctx.resume(); if (document.hidden) { if (mode === 'site') Play.keep(); flush(true); } else Fac.catchUp(); }); addEventListener('pagehide', () => { if (mode === 'site') Play.keep(); flush(true); });

// ---------- 起動 ----------
resize(); const start0 = LOTS[SV.lot] && lotOf(SV.lot).st === 'ruin' ? SV.lot : (LOTS.find(l => lotOf(l.id).st === 'ruin') || LOTS[0]).id;
await Play.enter(start0); Play.setSee(true); Play.camera_(1); Play.draw(1 / 60, 0); renderer.compile(scene, camera); Play.setSee(false); Play.draw(1 / 60, 0); title(0); render(true); Fac.catchUp(); $('titleP').textContent = first ? '大槌ひとつから、街をまるごと更地にする。' : `${LOTS[start0].d.name}　${LOTS[start0].name}　${Math.floor(Play.G.prog * 100)}%`; $('startB').textContent = first ? 'はじめる' : 'つづきから'; $('title').hidden = false; $('load').classList.add('off');
export function begin() { $('title').hidden = true; $('hud').hidden = false; mode = 'site'; resize(); view.glide = 2.2; Q.ok = true; UI.toolView(); UI.hud(); $('siteN').textContent = `${LOTS[Play.G.id].d.name}　${LOTS[Play.G.id].name}`; if (first && !SV.seen.move) camF.set(0, 7, -16); store.set('kaitai2.save', store.get('kaitai2.save') || JSON.stringify(SV)); }
$('startB').onclick = () => { snd.start(); snd.metal(.6); begin(); };
// 動作確認用（自動テストから操作する）
window.__g = { SV, Play, UI, Fac, G: Play.G, C: Play.C, D: Play.D, env: Play.env, get ex() { return Play.ex; }, get mode() { return mode; }, input: Play.input, view, perf, Q, renderer, scene, camera, sky, stage, begin, goSite, goFac, photo, LOTS, DISTRICTS, emit, touchIn: () => inp(), manual(v) { manual = v; }, draw() { Play.G.on && Play.camera_(1 / 60); if (mode === 'site') Play.draw(1 / 60, performance.now() / 1000); render(true); }, tick, run(n, draw) { const t = performance.now(); let mx = 0; for (let i = 0; i < n; i++) { const a = performance.now(); if (mode === 'site') { Play.camera_(1 / 60); Play.track(); Play.step(); if (i % 3 === 0) sky.step(Play.C, Play.D); } else Fac.update(1 / 60, i / 60); mx = Math.max(mx, performance.now() - a); } if (draw) this.draw(); return [(performance.now() - t) / n, mx]; } };
requestAnimationFrame(loop); void look;
