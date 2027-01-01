// 画面の表示: 上の情報、道具えらび、店、都市の地図、設定、案内
import * as THREE from 'three';
import { $, view, snd, Q, clamp, buzz, camera } from './core.js';
import { SV, on, emit, has, gear, buyTool, buyGear, lotOf, touch, restart } from './state.js';
import { TOOLS, TOOL, GEAR, CARRY, TOTE, MATS, MAT_KEYS, yen, yenS, ton } from './data.js';
import { SITES } from './sites.js';
import * as World from './world.js';
import * as Fac from './factory.js';
import { store } from './save.js';
import * as Play from './play.js';

export const img = id => `assets/m_${id}.webp`;
let shown = SV.yen, hintT = 0; const sheet = $('sheet'), panel = $('panel');
export const open_ = () => !sheet.hidden || !panel.hidden;
let toastN = 0; export function toast(t, sub = '') { const q = $('toast'); q.innerHTML = `<b>${t}</b>${sub ? `<small>${sub}</small>` : ''}`; q.classList.remove('on'); void q.offsetWidth; q.classList.add('on'); clearTimeout(toastN); toastN = setTimeout(() => q.classList.remove('on'), 2400); }
export function say(t, s = 5) { const h = $('hint'); h.innerHTML = t.replace(/[^、。]+[、。]?/g, m => `<span>${m}</span>`); h.classList.add('on'); hintT = s; }
on('say', say);

// ---------- 次の目標: 買える物のうちいちばん高い物。何も買えなければ、いちばん安い物とそこまでの金額 ----------
export function nextGoal() {
  const c = []; for (const t of TOOLS) if (!has(t.id) && (t.id !== 'rear' || gear('snow'))) c.push({ id: t.id, name: t.name, price: t.price, tab: t.tab || 'tool' }); const clears = Object.values(SV.lots).filter(l => l.st !== 'ruin').length; const top = Math.max(0, ...CARRY.filter(c => gear(c.id)).map(c => c.cap)); for (const g of GEAR) { const n = gear(g.id); if (g.tote && g.tote < top) continue; if (n < g.max && (g.id !== 'auto' || clears) && (!g.line || (gear('snow') && !n))) c.push({ id: g.id, name: g.name + (g.max > 1 && n ? ` ${n + 1}台目` : ''), price: g.price[n], tab: g.tab || 'gear' }); }
  c.sort((a, b) => a.price - b.price); let k = 0; while (k + 1 < c.length && c[k + 1].price <= SV.yen) k++; return c[k] || null;   // 買える物が何個かあれば、いちばん高い物を出す
}
export function goal() {
  const g = nextGoal(), b = $('goal'); if (!g) { b.hidden = true; return; } b.hidden = false; const ok = SV.yen >= g.price; b.classList.toggle('ok', ok); $('goalT').textContent = ok ? '購入可能' : '次の目標'; $('goalR').textContent = yenS(g.price); $('goalN').textContent = g.name; $('goalB').style.width = clamp(SV.yen / g.price * 100, 0, 100) + '%'; $('shopB').classList.toggle('new', ok);
  // もっと高い物が買えるようになった時だけ、点滅と音で知らせる。読み込んだ直後や、買って安い物へ戻った時は鳴らさない
  const p = ok ? g.price : 0; if (rung >= 0 && p > rung && SV.yen >= yen0) { b.classList.remove('ring'); void b.offsetWidth; b.classList.add('ring'); snd.register(); buzz(20); } rung = p; yen0 = SV.yen;
}
let rung = -1, yen0 = 0; $('goal').addEventListener('animationend', () => $('goal').classList.remove('ring'));
$('goal').onclick = () => { snd.start(); snd.tick(); const g = nextGoal(); shop(g ? g.tab : undefined); if (g) spot(g.id); }; $('shopB').onclick = () => { snd.tick(); shop(); }; $('gear').onclick = () => { snd.tick(); settings(); };

// ---------- 毎コマの表示 ----------
// 増えた額を、入れた回収口の上に出す。数字は速く回って合計に追いつき、止まった所で一度だけ弾む
// 短く読みやすい金額。8,500円 / 1.23万円 / 45.6万円 / 777万円 / 1.23億円。end=止まった時は、末尾の 0 を省く
const short = (n, end) => { const [u, k] = n >= 1e12 ? [1e12, '兆'] : n >= 1e8 ? [1e8, '億'] : n >= 1e4 ? [1e4, '万'] : [1, '']; const v = n / u; let t = u === 1 || v >= 100 ? Math.floor(v).toLocaleString('ja-JP') : (v >= 10 ? Math.floor(v * 10) / 10 : Math.floor(v * 100) / 100).toFixed(v >= 10 ? 1 : 2); if (end && t.includes('.')) t = t.replace(/\.?0+$/, ''); return [t, k + '円']; };
const gains = [], gv = new THREE.Vector3();
function income(dt) {
  let k = 0; if (Play.G.on) for (const [key, p] of Play.pops) {
    p.t += dt; const left = p.y - p.s; p.s += Math.min(left, Math.max(left * 5, p.y * .9) * dt); if (p.y - p.s < .5) p.s = p.y;
    if (p.s < p.y) { p.q = 0; p.hit = 0; } else p.q = (p.q || 0) + dt; if (!p.hit && p.q > .05 && p.t > .3) { p.hit = 1; p.q = .05; } if (p.hit && !p.rang && p.n > 12 && p.t > .7) { p.rang = 1; snd.register(); }
    const T = p.q; if (p.t > 1.5 && T > 1.3) { Play.pops.delete(key); continue; }
    const a = p.at, pit = a.px === undefined, x = pit ? a.x : a.px, z = pit ? a.z : a.pz, far = pit && a.dist(Play.ex.x, Play.ex.z) > 9, h = pit ? 1.5 : 2.6; gv.set(x, h * Play.hf(), z).project(camera); let X = (gv.x + 1) / 2 * view.w, Y = (1 - gv.y) / 2 * view.h; const back = gv.z > 1, out = back || X < -20 || X > view.w + 20 || Y < -20 || Y > view.h + 20; if (out && (far || !pit)) continue;   // 遠くで自動で増えた分は、見えている時だけ出す
    if (back) { X = view.w - X; Y = view.h * .78; }
    const e = gains[k] || (gains[k] = $('pops').appendChild(document.createElement('div'))); k++; const [tx, un] = short(p.s + .001, p.hit), W = tx.length * 6 + 30, low = view.h < 480; X = clamp(X, W + (low ? 60 : 0), view.w - W - (low ? 60 : 0)); Y = clamp(Y, low ? 74 : 150, view.h * .8);
    const o = clamp((1.3 - T) * 4, 0, 1); e.innerHTML = `+${tx}<small>${un}</small>`; e.style.opacity = p.s < p.y || p.t < 1.2 ? 1 : o; e.style.transform = `translate(${X.toFixed(1)}px,${(Y - (1 - o) * 22).toFixed(1)}px) translate(-50%,-100%) scale(${(p.hit ? 1 + .28 * Math.max(0, 1 - T * 5) : 1 + .05 * Math.sin(p.t * 40)).toFixed(3)})`;
  }
  for (; k < gains.length; k++) if (gains[k].style.opacity !== '0') gains[k].style.opacity = 0;
}
export function frame(dt) {
  shown += (SV.yen - shown) * Math.min(1, dt * 9); if (Math.abs(SV.yen - shown) < 1 + SV.yen * 1e-6) shown = SV.yen; $('yen').textContent = SV.yen >= 1e8 ? yenS(shown) : yen(shown); if (hintT > 0 && (hintT -= dt) <= 0) $('hint').classList.remove('on');
  const G = Play.G; income(dt);
  if (G.on) { const g = document.body.className ? null : Play.guideTo(), w = $('way'); if (g) { w.style.transform = `translate(${((g.x * .5 + .5) * view.w - g.x * 50 - 34).toFixed(0)}px,${((.5 - g.y * .5) * view.h + (g.y > 0 ? 130 : 270) * g.y - 14).toFixed(0)}px)`; $('wayA').style.transform = `rotate(${Math.atan2(-g.y * view.h, g.x * view.w)}rad)`; $('wayT').textContent = g.name; } w.hidden = !g; w.classList.toggle('here', !!g && !!g.here); }
}
export const moving = () => shown !== SV.yen;
const act = $('act');
export function hud() {   // 0.2秒ごと
  goal(); const G = Play.G; if (!G.on) return; const l = SITES[G.id], bs = l.mega ? Play.boss() : 0, p = l.mega ? bs : G.done ? 1 : G.prog; $('siteN').textContent = G.off ? '道の上' : l.name; $('prog').hidden = G.off || (G.done && !(l.mega && bs < 1)); $('buildB').hidden = !(G.off || G.done) || lotOf(0).st === 'ruin'; $('buildT').textContent = Fac.built() ? '工場をいじる' : '工場を建てる'; $('bar').style.width = (p * 100).toFixed(1) + '%'; $('pct').textContent = Math.floor(p * 100) + '%';
  const e = Play.ex, n = G.load.n, k = e.kind; $('lineB').hidden = G.off || G.done; act.hidden = k === 'doz' || k === 'crn' || G.off || G.done; { const dr = k === 'man' && e.tool === 'drill' && !e.push; $('arm').hidden = G.off || G.done || !(k === 'exc' || k === 'crn' || dr); $('pad').textContent = dr ? '砕く' : 'アーム'; } if (Play.chestNear()) { act.hidden = false; act.className = 'hot full'; act.style.setProperty('--f', 1); $('actT').textContent = '開ける'; $('actN').textContent = ''; return; } if (e.hands && e.held) { const ok = Play.canDump(), h = e.num || n; act.classList.toggle('full', ok); act.classList.toggle('far', false); act.classList.toggle('hot', ok); $('actT').textContent = ok ? '投入' : 'おろす'; $('actN').textContent = h + '/' + e.cap; act.style.setProperty('--f', clamp(h / e.cap, 0, 1)); return; } if (k === 'tank') { $('actT').textContent = '発砲'; $('actN').textContent = ''; act.className = 'hot'; act.style.setProperty('--f', 0); return; } if (k === 'man') { $('actT').textContent = !e.push ? '運ぶ' : e.tool === 'drill' ? '砕く' : '壊す'; $('actN').textContent = n ? n + '個' : ''; act.className = ''; act.style.setProperty('--f', 0); return; }
  if (k === 'car') { const ok = Play.canDump(), full = n >= e.cap; act.classList.toggle('full', ok && n > 0); act.classList.toggle('far', false); act.classList.toggle('hot', ok && n > 0); $('actT').textContent = ok ? '投入' : full ? '満載' : 'おろす'; $('actN').textContent = n + '/' + e.cap; act.style.setProperty('--f', clamp(n / e.cap, 0, 1)); return; }
  const closed = e.mode !== 'open', ok = Play.canDump(), dump = (closed && ok) || (k === 'ldr' && ok && n > 3); act.classList.toggle('full', dump); act.classList.toggle('far', closed && !ok); $('actT').textContent = dump ? '投入' : closed ? 'おろす' : 'すくう'; $('actN').textContent = n ? n + '個' : ''; act.style.setProperty('--f', clamp(n / Play.fillOf(e), 0, 1)); act.classList.toggle('hot', !closed && !dump && n > Play.fillOf(e) * .5);
}
act.addEventListener('pointerdown', e => { e.preventDefault(); snd.start(); Play.action(); hud(); });

// ---------- 道具えらび ----------
// 左下に「壊す」と「運ぶ」を別々のボタンで出す。使っていない方を押すとその場で持ち替え（最後に使った物）、使っている方をもう一度押すと、その種類だけの一覧が開く
const carrying = () => { const e = Play.ex; return e && e.kind === 'man' && e.push ? e.item : null; }, isHaul = id => !!TOTE[id] || (TOOL[id] && TOOL[id].tab === 'haul'), nameOf = id => TOTE[id] ? TOTE[id].name : TOOL[id].name, owns = id => id === 'hand' || (TOTE[id] ? gear(id) > 0 : has(id)), now = () => carrying() || SV.tool;
const lastOf = haul => { const id = haul ? SV.lastC : SV.lastB; return id && owns(id) && (TOTE[id] || TOOL[id]) && isHaul(id) === haul ? id : haul ? Play.tote() : has('drill') && SV.manTool === 'drill' ? 'drill' : 'hammer'; }, take = id => { if (id === now()) return; if (TOTE[id]) Play.carry(id); else Play.setTool(id); };
let trayT = 0; const tray = $('tray'), SW = [$('swapB'), $('swapC')];
export function toolView() {
  const id = now(), t = TOOL[SV.tool], h = isHaul(id); if (h) SV.lastC = id; else SV.lastB = id;
  SW.forEach((b, k) => { const on = !!k === h, q = on ? id : lastOf(!!k); b.classList.toggle('on', on); b.querySelector('img').src = img(q); b.querySelector('b').textContent = nameOf(q); }); $('pad').textContent = t.cls === 'crn' ? '鉄球' : 'アーム'; hud();
}
on('tool', toolView); on('push', toolView);
SW.forEach((b, k) => b.addEventListener('pointerdown', e => {
  e.preventDefault(); snd.start(); snd.tick(); const haul = !!k, id = now(); if (isHaul(id) !== haul) { tray.hidden = true; take(lastOf(haul)); return; } if (!tray.hidden) { tray.hidden = true; return; }
  const L = haul ? [...CARRY.filter(c => owns(c.id)), ...TOOLS.filter(t => t.tab === 'haul' && has(t.id))] : [...TOOLS, TOOL.tank].filter(t => t.tab !== 'haul' && has(t.id)); tray.className = haul ? 'hau' : 'brk'; tray.innerHTML = `<h4>${haul ? '運ぶ' : '壊す'}</h4>` + L.map(t => `<button data-t="${t.id}" class="${t.id === id ? 'sel' : ''}"><img src="${img(t.id)}" alt="">${t.name}${TOTE[t.id] ? `<i>${t.cap}個</i>` : ''}</button>`).join(''); tray.hidden = false; trayT = performance.now(); const s = tray.querySelector('.sel'); tray.scrollTop = s && s.offsetTop + s.offsetHeight > tray.clientHeight ? s.offsetTop - 30 : 0;
}));
tray.addEventListener('click', e => { const b = e.target.closest('button'); if (!b || performance.now() - trayT < 260) return; tray.hidden = true; take(b.dataset.t); });
export const closeTray = () => { tray.hidden = true; };

// ---------- 店 ----------
let tab = 'tool'; const X = `<button class="ic" data-x aria-label="閉じる"><svg viewBox="0 0 24 24"><path d="M6 6l12 12M18 6L6 18"/></svg></button>`;
function bars(s) { const n = ['壊す力', '運ぶ量', '速さ']; return `<div class="stat">${n.map((t, i) => `<span>${t}<i><u style="width:${s[i] * 10}%"></u></i></span>`).join('')}</div>`; }
const price = (p, label, cls) => `<button class="btn ${SV.yen >= p ? 'go' : 'no'}" ${cls}>${label}<span class="num">${yenS(p)}</span></button>`;
// 品物の所まで送り、枠をゆっくり2回だけ光らせる
function spot(id) { const b = sheet.querySelector(`[data-buy="${id}"],[data-gear="${id}"]`), it = b && b.closest('.item'), B = sheet.querySelector('.body'); if (!it) return; B.scrollTop += it.getBoundingClientRect().top - B.getBoundingClientRect().top - Math.max(8, (B.clientHeight - it.offsetHeight) / 2); it.classList.add('spot'); it.addEventListener('animationend', () => it.classList.remove('spot')); }
export function shop(t) {
  if (t) tab = t; closeTray(); sheet.hidden = false; const shown = q => q.id === 'rear' ? (gear('snow') > 0 || has('rear')) : true; const gl = q => (q.tab || 'gear') === tab && shown(q), tools = [...TOOLS, ...(has('tank') ? [TOOL.tank] : [])].filter(q => (q.tab || 'tool') === tab && shown(q)).map(q => {
    const h = has(q.id); return [h, `<div class="item${h ? ' got' : ''}"><img src="${img(q.id)}" alt=""><h3>${q.name}</h3><p class="feel">${q.feel}</p><p>${q.text}</p>${bars(q.stat)}<div class="row" style="grid-column:1/3">${h ? `${q.id === now() ? '<span class="own">使用中</span>' : `<button class="btn" data-use="${q.id}">使う</button>`}` : price(q.price, '買う', `data-buy="${q.id}"`)}</div></div>`];
  }), rows = GEAR.filter(gl).map(g => { const n = gear(g.id), full = n >= g.max; return [full, `<div class="item${full ? ' got' : ''}"><img src="assets/${g.line ? 'l' : 'm'}_${g.id}.webp" alt=""><h3>${g.name}${g.max > 1 ? ` <span class="num" style="color:var(--dim)">${n}/${g.max}台</span>` : ''}</h3><p>${g.text}</p><div class="row" style="grid-column:1/3">${n < g.max ? price(g.price[n], g.tote ? '買う' : '導入する', `data-gear="${g.id}"`) : g.tote ? (now() === g.id ? '<span class="own">使用中</span>' : `<button class="btn" data-use="${g.id}">使う</button>`) : '<span class="own">導入済み</span>'}</div></div>`]; }), all = [...rows, ...tools], list = [...all.filter(q => !q[0]), ...all.filter(q => q[0])].map(q => q[1]).join('');   // 持っていて、もう増やせない物は灰色にして一番下へ
  const y = sheet.querySelector('.body')?.scrollTop || 0; sheet.innerHTML = `<header><h2>道具と重機</h2><span class="num">${yenS(SV.yen)}</span>${X}</header><div class="tabs"><button data-tab="tool" class="${tab === 'tool' ? 'sel' : ''}">壊す</button><button data-tab="haul" class="${tab === 'haul' ? 'sel' : ''}">運ぶ</button><button data-tab="gear" class="${tab === 'gear' ? 'sel' : ''}">自動化</button></div><div class="body">${list}</div>`; if (!t) sheet.querySelector('.body').scrollTop = y;
}
sheet.addEventListener('click', e => {
  const b = e.target.closest('button'); if (!b) return; const d = b.dataset; snd.start();
  if ('x' in d) { snd.tick(); sheet.hidden = true; goal(); return; } if (d.tab) { snd.tick(); shop(d.tab); return; }
  if (d.buy) { if (buyTool(d.buy)) { snd.buy(); buzz(30); sheet.hidden = true; if (Play.G.on) { Play.setTool(d.buy); say(`<b>${TOOL[d.buy].name}</b>が届きました。${TOOL[d.buy].feel}`, 6); } else SV.tool = d.buy; emit('bought', d.buy); } else poor(TOOL[d.buy].price); return; }
  if (d.gear) { if (buyGear(d.gear)) { snd.buy(); if (TOTE[d.gear]) { sheet.hidden = true; buzz(30); goal(); toolView(); say(`<b>${TOTE[d.gear].name}</b>が届きました。瓦礫に近づくと、${TOTE[d.gear].cap}個まで積まれます`, 6); } else shop(); } else poor(GEAR.find(g => g.id === d.gear).price[gear(d.gear)]); return; }
  if (d.use) { sheet.hidden = true; if (Play.G.on) take(d.use); return; }
});
// メニューの外側をタップしたら閉じる。押し始めも離した所も外側の時だけ（つまみを外まで引っぱった時や、開いた直後の連打では閉じない）
for (const el of [sheet, panel]) { let at = 0, down = null; new MutationObserver(() => { if (!el.hidden) at = performance.now(); }).observe(el, { attributes: true, attributeFilter: ['hidden'] }); el.addEventListener('pointerdown', e => { down = performance.now() - at > 450 ? e.target : null; }); el.addEventListener('click', e => { if (e.target !== el || down !== el) return; snd.tick(); el.hidden = true; if (el === sheet) goal(); }); }
// 描画の重さ: 棒の長さ＝かかった時間。縦線が60コマに間に合う限界（16.7ミリ秒）
const bar_ = (n, v, max, c, t = v.toFixed(1)) => `<div class="pf"><span>${n}</span><i><u style="width:${clamp(v / max * 100, 0, 100)}%;background:${c}"></u>${max > 16.7 ? `<s style="left:${16.7 / max * 100}%"></s>` : ''}</i><em>${t}</em></div>`, heat = v => v > 16.7 ? '#e5533c' : v > 12 ? 'var(--amber)' : 'var(--green)';
export function bench(R) {
  const top = Math.max(1, ...R.L.map(q => q[1])), M = Math.max(25, R.all * 1.1), worst = R.L[0]; panel.hidden = false; panel.innerHTML = `<div><h2>描画の重さ</h2><p>1コマを描く時間（縦線より短ければ60fps）</p>${bar_('描画ぜんぶ', R.all, M, heat(R.all))}${bar_('影も描くコマ', R.shadow, M, heat(R.shadow))}${bar_('計算', R.cpu, M, heat(R.cpu))}<p style="margin-top:14px">描画の内訳（長いほど重い）</p>${R.L.map(([n, v]) => bar_(n, v, top, n === worst[0] ? '#e5533c' : 'var(--gold)')).join('')}${bar_('受け渡し', R.base, top, '#8a8477')}<p style="font-size:12px;color:var(--dim);margin-top:12px">単位はミリ秒。画素を4分の1にした時 ${R.half.toFixed(1)}　細かさ ${R.pr.toFixed(2)}　三角形 ${R.tri}千　命令 ${R.call}</p><button class="btn" data-perf>${perfOn ? '動きながらの表示を消す' : '動きながら表示する'}</button><button class="btn go" data-x>ゲームに戻る</button></div>`;
}
// 動きながらの表示。もともと測っている数字を1秒に4回書くだけなので、速さには響かない
export let perfOn = store.get('kaitai2.perf') === '1'; const PF = { f: 16.7, a: 0, b: 0, c: 0, t: 0 };
export function perfTick(ms, p, tri) {
  const q = $('perf'); if (q.hidden === perfOn) q.hidden = !perfOn; if (!perfOn) return; const k = .08; PF.f += (ms - PF.f) * k; PF.a += (p.phys - PF.a) * k; PF.b += (p.sync - PF.b) * k; PF.c += (p.draw - PF.c) * k; if ((PF.t += ms) < 250) return; PF.t = 0;
  const cpu = PF.a + PF.b + PF.c, gpu = Math.max(0, PF.f - cpu), late = PF.f > 18; q.innerHTML = bar_('1コマ', PF.f, 40, PF.f > 25 ? '#e5533c' : late ? 'var(--amber)' : 'var(--green)') + bar_('計算', PF.a, 40, 'var(--gold)') + bar_('絵の準備', PF.b + PF.c, 40, 'var(--gold)') + bar_(late ? 'GPU' : 'GPUと余裕', gpu, 40, late ? '#e5533c' : '#8a8477') + `<p>${late ? gpu > cpu ? '重いのは描画（GPU）' : '重いのは計算' : '間に合っています'}　三角形 ${Math.round(tri / 1000)}千</p>`;
}
function poor(p) { snd.impact(.3); say(`あと <b>${yenS(p - SV.yen)}</b> 足りません`, 2.5); $('hint').style.zIndex = 9; }

// ---------- 見渡す画面の札と、敷地の案内 ----------
export const redev = () => SITES.filter(q => lotOf(q.id).st !== 'ruin').length / SITES.length;
$('lineB').onclick = () => { snd.tick(); closeTray(); emit('line'); }; on('buygear', id => { if (buyGear(id)) { snd.buy(); } else poor(GEAR.find(g => g.id === id).price[gear(id)]); });
$('mapB').onclick = () => { snd.tick(); closeTray(); emit('over'); }; $('overX').onclick = () => { snd.tick(); emit('endover'); }; $('facX').onclick = () => { snd.tick(); emit('endfac'); }; $('buildB').onclick = () => { snd.tick(); closeTray(); emit('fac'); };
const box = $('labels'), tags = new Map(), v3 = new THREE.Vector3();
export function labels(on2) {
  box.hidden = !on2; if (!on2) return; box.innerHTML = ''; tags.clear(); const n = Play.cleared();
  const front = SITES.find(q => q.mega && lotOf(q.id).st === 'ruin'); for (const q of SITES) { const s = lotOf(q.id), op = n >= q.need, left = q.need - n; if (q.mega && s.st === 'ruin' && q !== (Play.G.on && SITES[Play.G.id].mega && lotOf(Play.G.id).st === 'ruin' ? SITES[Play.G.id] : front)) continue;   // 札は建物に1枚だけ
    if (!op && (left > 2 || (q.mega && left > 1))) continue; const b = document.createElement('button'); b.className = 'tag ' + (op ? s.st === 'ruin' ? '' : 'done' : 'lock'); b.innerHTML = `<b>${op ? q.name : q.area}</b><i>${!op ? `あと${left}か所で開く` : s.st !== 'ruin' ? '更地' : (q.mega ? Play.boss() : s.p) > .005 ? Math.floor((q.mega ? Play.boss() : s.p) * 100) + '%' : '未着手'}</i>`; if (op) b.onclick = () => { snd.tick(); siteCard(q.id); }; box.append(b); tags.set(q.id, b); }
  const me = document.createElement('div'); me.className = 'tag me'; me.textContent = 'いまここ'; box.append(me); tags.set(-1, me); $('overT').innerHTML = `更地 <span class="num">${n}</span>か所　回収 <span class="num">${ton(SV.kg)}</span>t　売上 <span class="num">${yenS(SV.earned)}</span>${Fac.total() > 1 ? `　工場 <span class="num">${yenS(Fac.total() * 60)}</span>/分` : ''}`;
}
// 画面の中で重なる札は、大事な順（いまここ・壊せる・これから・更地）に残す
const rank = id => { const q = SITES[id]; if (!q) return 0; const st = lotOf(id).st; return st !== 'ruin' ? (st === 'fac' ? 2 : 4) : q.need <= Play.cleared() ? 1 : 3 + q.need * .01; };
export function moveLabels() {
  const L = []; for (const [id, b] of tags) { const q = SITES[id]; if (q) v3.set(World.lx(q.cx), World.ly(q.y + q.half * (lotOf(id).st === 'ruin' ? .6 : .2)), World.lz(q.z)); else v3.set(Play.ex.x, (Play.ex.gy || 0) + 1, Play.ex.z); v3.project(camera); if (v3.z > 1 || Math.abs(v3.x) > 1.1 || Math.abs(v3.y) > 1.05) { b.style.visibility = 'hidden'; continue; } L.push({ b, r: rank(id), x: (v3.x + 1) / 2 * view.w, y: (1 - v3.y) / 2 * view.h, w: b._w || (b._w = b.offsetWidth), h: b._h || (b._h = b.offsetHeight) }); }
  L.sort((a, b) => a.r - b.r); const on = []; for (const o of L) { const hit = on.some(k => Math.abs(k.x - o.x) < (k.w + o.w) / 2 - 4 && o.y > k.y - k.h + 3 && o.y - o.h < k.y - 3); o.b.style.visibility = hit ? 'hidden' : ''; if (hit) continue; on.push(o); o.b.style.transform = `translate(-50%,-100%) translate(${o.x.toFixed(1)}px,${o.y.toFixed(1)}px)`; }
}
function siteCard(id) {
  const q = SITES[id], s = lotOf(id), here = Play.G.id === id && !Play.G.off; panel.hidden = false; 
  panel.innerHTML = `<div><h2>${q.name}</h2><p>${q.area}</p>${s.st === 'ruin' ? `<p>解体率 <span class="num" style="color:var(--ink)">${Math.floor((q.mega ? Play.boss() : here ? Play.G.prog : s.p) * 100)}%</span></p>` : ''}${s.st !== 'ruin' ? `<button class="btn go" data-fac="${id}">ここに工場を建てる</button>` : ''}<button class="btn ${s.st === 'ruin' ? 'go' : ''}" data-go="${id}">${here ? 'ここに戻る' : 'ここへ運んでもらう'}</button><button class="btn" data-x>閉じる</button></div>`;
}
// 宝箱から設計図を手に入れた。OK を押すまで閉じない
on('chest', () => { let im = ''; try { im = Play.tankPlan(); } catch (e) { im = img('tank'); } const q = $('got'); q.innerHTML = `<div><img src="${im}" alt="重機の設計図"><p>昔使われていたとされる<wbr>重機の設計図だ</p><b>${TOOL.tank.name}</b><span>が使えるようになった</span><button class="btn go">OK</button></div>`; q.hidden = false; requestAnimationFrame(() => q.classList.add('on')); buzz(60); q.querySelector('button').onclick = () => { snd.start(); snd.tick(); q.classList.remove('on'); setTimeout(() => { q.hidden = true; }, 260); Play.release(); toolView(); }; });
// 場所の名前を、入った時に出す
let placeT = 0; export function place(q, neu) { const e = $('place'); e.innerHTML = `<small>${neu ? '新しい区画が開きました' : q.area}</small><b>${neu ? q.area + '　' : ''}${q.name}</b>`; e.classList.add('on'); clearTimeout(placeT); placeT = setTimeout(() => e.classList.remove('on'), neu ? 3000 : 2400); }
panel.addEventListener('click', e => {
  const b = e.target.closest('button'); if (!b) return; const d = b.dataset; snd.start(); if ('x' in d) { snd.tick(); panel.hidden = true; return; }
  if (d.go) { panel.hidden = sheet.hidden = true; emit('go', +d.go); } if (d.fac) { panel.hidden = sheet.hidden = true; emit('fac', +d.fac); } if ('tour' in d) { panel.hidden = true; emit('tour'); }
  if (d.dbg === 'tank') { panel.hidden = true; buyTool('tank'); toolView(); } if (d.dbg === 'roof') { panel.hidden = true; emit('dbgMega', true); } if (d.dbg === 'mega') { panel.hidden = true; emit('dbgMega'); } if (d.dbg === 'perf' || 'perf' in d) { perfOn = !perfOn; store.set('kaitai2.perf', perfOn ? '1' : '0'); panel.hidden = true; return; } if (d.dbg === 'bench') { panel.hidden = true; say('測っています。数秒、画面に触れないでください', 6); emit('dbgBench'); } if (d.dbg === 'next') { panel.hidden = true; emit('dbgNext'); } if (d.dbg === 'fresh') { if (b.dataset.fresh) restart(true); else { b.dataset.fresh = '1'; b.textContent = 'もう一度押すと、最初に戻ります'; } }
  if (d.sh) { view.shake = +d.sh; store.set('kaitai2.shake', d.sh); view.trauma = .9; settings(); } if ('redo' in d) { if (d.redo) { panel.hidden = true; emit('redo'); } else { b.dataset.redo = '1'; b.textContent = 'もう一度押すと、この敷地が元の廃墟に戻ります'; } } if ('cam' in d) { panel.hidden = true; emit('camset'); } if ('help' in d) { panel.hidden = true; emit('help'); } if ('gen' in d) { if (d.gen) { panel.hidden = true; emit('nextgen'); } else { b.dataset.gen = '1'; b.textContent = 'もう一度押すと、街が元に戻ります'; } }
});

// ---------- 設定 ----------
export function settings() {
  closeTray(); panel.hidden = false; const v = Math.round((snd.on ? snd.vol : 0) * 100); panel.innerHTML = `<div><h2>設定</h2><label><p>音量</p><input type="range" id="vol" min="0" max="100" value="${v}" aria-label="音量"></label><p>画面の揺れ</p><div class="seg">${['なし', '弱', '中', '強'].map((t, i) => `<button data-sh="${i}" class="${view.shake === i ? 'sel' : ''}">${t}</button>`).join('')}</div><button class="btn" data-cam>カメラの位置を変える</button><button class="btn" data-help>操作の説明をもう一度</button><p style="font-size:12px;color:var(--dim);margin:12px 0 4px">デバッグ</p><button class="btn" data-dbg="mega">巨大廃墟へ移動</button><button class="btn" data-dbg="roof">主塔の屋上へ移動</button>${has('tank') ? '' : '<button class="btn" data-dbg="tank">戦車を使えるようにする</button>'}<button class="btn" data-dbg="bench">描画の重さを測る</button><button class="btn" data-dbg="perf">重さを動きながら${perfOn ? '表示しない' : '表示する'}</button><button class="btn" data-dbg="next">この敷地を片付けて次へ</button><button class="btn" data-dbg="fresh">完全に最初から</button>${Play.G.on ? '<button class="btn" data-redo>この敷地をやり直す</button>' : ''}<button class="btn go" data-x>ゲームに戻る</button><p style="font-size:12px">Ver ${document.documentElement.dataset.v}　画質 ${Q.pr.toFixed(2)}・計算 ${Q.cpu.toFixed(1)}ms・1コマ ${Q.gap.toFixed(1)}ms</p></div>`;
  $('vol').oninput = e => { const q = +e.target.value / 100; snd.start(); snd.volume(q); store.set('kaitai2.vol', String(q)); }; $('vol').onchange = () => snd.register();
}
{ const v = store.get('kaitai2.vol'); if (v !== null) snd.volume(+v); view.shake = +(store.get('kaitai2.shake') ?? store.get('kaitai.shake2') ?? 1); }

// ---------- 更地になった時 ----------
export function cleared(id, after, bonus, neu, all) {
  const l = SITES[id], s = lotOf(id); panel.hidden = false;
  panel.innerHTML = `<div><h2>${l.name}<br>更地になりました</h2><div class="ba" style="grid-template-columns:1fr"><figure><img style="aspect-ratio:1.5" src="${after}" alt=""></figure></div><dl><dt>この敷地の売上</dt><dd>${yenS(s.yen || 0)}</dd><dt>完了報酬</dt><dd style="color:var(--gold)">${yenS(bonus)}</dd></dl>${all ? '<p style="color:var(--gold)">見えていた物は、ぜんぶ無くなりました。</p><button class="btn go" data-x>更地の街へ</button><button class="btn" data-gen>街を元の廃墟に戻して、もう一度</button><p>お金と重機は持ったまま。工場はなくなります</p>' : neu.length ? `<p>道が開きます。新しく壊せる場所が <b style="color:var(--ink)">${neu.length}か所</b></p><button class="btn go" data-tour>見に行く</button>` : '<button class="btn go" data-x>つづける</button>'}</div>`;
}
export function card(small, big, text) { $('cardS').textContent = small; $('cardB').textContent = big; $('cardP').textContent = text; $('card').classList.add('on'); } export const cardOff = () => $('card').classList.remove('on');
void touch;
