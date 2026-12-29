// 画面の表示: 上の情報、道具えらび、店、都市の地図、設定、案内
import { $, view, snd, Q, clamp, buzz } from './core.js';
import { SV, on, emit, has, tune, gear, buyTool, tuneTool, buyGear, lotOf, touch, restart } from './state.js';
import { TOOLS, TOOL, GEAR, MATS, MAT_KEYS, TUNE_MAX, tunePrice, yen, yenS, ton } from './data.js';
import { DISTRICTS, LOTS } from './sites.js';
import { store } from './save.js';
import * as Play from './play.js';

export const img = id => `assets/m_${id}.webp`, lotImg = id => `assets/l_${String(id).padStart(2, '0')}.webp`;
let shown = SV.yen, hintT = 0; const sheet = $('sheet'), panel = $('panel');
export const open_ = () => !sheet.hidden || !panel.hidden;
export function say(t, s = 5) { const h = $('hint'); h.innerHTML = t.replace(/[^、。]+[、。]?/g, m => `<span>${m}</span>`); h.classList.add('on'); hintT = s; }
on('say', say);

// ---------- 次の目標: いま買える、いちばん安い「まだ持っていない物」----------
export function nextGoal() {
  const c = []; for (const t of TOOLS) if (!has(t.id)) c.push({ name: t.name, price: t.price, kind: 'tool' }); const clears = Object.values(SV.lots).filter(l => l.st !== 'ruin').length; for (const g of GEAR) { const n = gear(g.id); if (n < g.max && (g.id !== 'auto' || clears)) c.push({ name: g.name + (g.max > 1 && n ? ` ${n + 1}台目` : ''), price: g.price[n], kind: 'gear' }); }
  c.sort((a, b) => a.price - b.price); return c[0] || null;
}
export function goal() {
  const g = nextGoal(), b = $('goal'); if (!g) { b.hidden = true; return; } b.hidden = false; const ok = SV.yen >= g.price; b.classList.toggle('ok', ok); $('goalT').textContent = ok ? '買えます' : '次の目標'; $('goalR').textContent = yenS(g.price); $('goalN').textContent = g.name; $('goalB').style.width = clamp(SV.yen / g.price * 100, 0, 100) + '%'; $('shopB').classList.toggle('new', ok);
}
$('goal').onclick = () => { snd.tick(); shop(); }; $('shopB').onclick = () => { snd.tick(); shop(); }; $('mapB').onclick = () => { snd.tick(); map(); }; $('gear').onclick = () => { snd.tick(); settings(); };

// ---------- 毎コマの表示 ----------
const pop = $('pop'); let popShow = 0;
export function frame(dt) {
  shown += (SV.yen - shown) * Math.min(1, dt * 9); if (Math.abs(SV.yen - shown) < 1 + SV.yen * 1e-6) shown = SV.yen; $('yen').textContent = SV.yen >= 1e8 ? yenS(shown) : yen(shown); if (hintT > 0 && (hintT -= dt) <= 0) $('hint').classList.remove('on');
  const G = Play.G; if (G.on && G.popT > 0) { pop.textContent = '+' + yen(G.popYen); pop.style.opacity = Math.min(1, G.popT * 3); popShow = 1; } else if (popShow) { pop.style.opacity = 0; popShow = 0; }
  if (G.on) { const g = Play.guideTo(), w = $('way'); if (g) { w.style.transform = `translate(${((g.x * .5 + .5) * view.w - g.x * 50 - 34).toFixed(0)}px,${((.5 - g.y * .5) * view.h + (g.y > 0 ? 130 : 270) * g.y - 14).toFixed(0)}px)`; $('wayA').style.transform = `rotate(${Math.atan2(-g.y * view.h, g.x * view.w)}rad)`; $('wayT').textContent = g.name; } w.hidden = !g; }
}
export const moving = () => shown !== SV.yen;
const act = $('act');
export function hud() {   // 0.2秒ごと
  goal(); const G = Play.G; if (!G.on) return; const l = LOTS[G.id], p = G.done ? 1 : G.prog; $('siteN').textContent = `${l.d.name}　${l.name}`; $('bar').style.width = (p * 100).toFixed(1) + '%'; $('pct').textContent = Math.floor(p * 100) + '%';
  const e = Play.ex, n = G.load.n, k = e.kind; act.hidden = k === 'doz' || k === 'crn'; if (k === 'man') { $('actT').textContent = e.push ? (e.tool === 'drill' ? '砕く' : '壊す') : '集める'; $('actN').textContent = n ? n + '個' : ''; act.className = ''; act.style.setProperty('--f', 0); return; }
  const closed = e.mode !== 'open', ok = Play.canDump(), dump = (closed && ok) || (k === 'ldr' && ok && n > 3); act.classList.toggle('full', dump); act.classList.toggle('far', closed && !ok); $('actT').textContent = dump ? '投入' : closed ? 'おろす' : 'すくう'; $('actN').textContent = n ? n + '個' : ''; act.style.setProperty('--f', clamp(n / e.B.cap, 0, 1)); act.classList.toggle('hot', !closed && !dump && n > e.B.cap * .5);
}
act.addEventListener('pointerdown', e => { e.preventDefault(); snd.start(); Play.action(); hud(); });

// ---------- 道具えらび ----------
let trayT = 0; const tray = $('tray'); export function toolView() { const t = TOOL[SV.tool]; $('swapI').src = img(t.id); $('swapN').textContent = t.name; $('arm').hidden = !(t.cls === 'exc' || t.cls === 'crn'); $('pad').textContent = t.cls === 'crn' ? '鉄球' : 'アーム'; hud(); }
on('tool', toolView); on('push', hud);
$('swap').addEventListener('pointerdown', e => { e.preventDefault(); snd.start(); snd.tick(); if (!tray.hidden) { tray.hidden = true; return; } tray.innerHTML = TOOLS.filter(t => has(t.id)).map(t => `<button data-t="${t.id}" class="${t.id === SV.tool ? 'sel' : ''}"><img src="${img(t.id)}" alt="">${t.name}</button>`).join(''); tray.hidden = false; trayT = performance.now(); const s = tray.querySelector('.sel'); if (s) tray.scrollLeft = s.offsetLeft - 90; });
tray.addEventListener('click', e => { const b = e.target.closest('button'); if (!b || performance.now() - trayT < 260) return; tray.hidden = true; if (b.dataset.t !== SV.tool) Play.setTool(b.dataset.t); });
export const closeTray = () => { tray.hidden = true; };

// ---------- 店 ----------
let tab = 'tool'; const X = `<button class="ic" data-x aria-label="閉じる"><svg viewBox="0 0 24 24"><path d="M6 6l12 12M18 6L6 18"/></svg></button>`;
function bars(s) { const n = ['壊す力', '運ぶ量', '速さ']; return `<div class="stat">${n.map((t, i) => `<span>${t}<i><u style="width:${s[i] * 10}%"></u></i></span>`).join('')}</div>`; }
const price = (p, label, cls) => `<button class="btn ${SV.yen >= p ? 'go' : 'no'}" ${cls}>${label}<span class="num">${yenS(p)}</span></button>`;
export function shop(t) {
  if (t) tab = t; closeTray(); sheet.hidden = false; const list = tab === 'tool' ? TOOLS.map(q => {
    const h = has(q.id), lv = tune(q.id); return `<div class="item"><img src="${img(q.id)}" alt=""><h3>${q.name}${lv ? ` <span class="num" style="color:var(--gold)">改${lv}</span>` : ''}</h3><p class="feel">${q.feel}</p><p>${q.text}</p>${bars(q.stat)}<div class="row" style="grid-column:1/3">${h ? `${q.id === SV.tool ? '<span class="own">使用中</span>' : `<button class="btn" data-use="${q.id}">使う</button>`}${lv < TUNE_MAX ? price(tunePrice(q, lv), `改造${lv + 1}　力と大きさ＋`, `data-tune="${q.id}"`) : '<span class="own">改造完了</span>'}` : price(q.price, '買う', `data-buy="${q.id}"`)}</div></div>`;
  }).join('') : GEAR.map(g => { const n = gear(g.id); return `<div class="item"><img src="assets/m_${g.id}.webp" alt=""><h3>${g.name}${g.max > 1 ? ` <span class="num" style="color:var(--dim)">${n}/${g.max}台</span>` : ''}</h3><p>${g.text}</p><div class="row" style="grid-column:1/3">${n < g.max ? price(g.price[n], '導入する', `data-gear="${g.id}"`) : '<span class="own">導入済み</span>'}</div></div>`; }).join('');
  const y = sheet.querySelector('.body')?.scrollTop || 0; sheet.innerHTML = `<header><h2>道具と重機</h2><span class="num">${yenS(SV.yen)}</span>${X}</header><div class="tabs"><button data-tab="tool" class="${tab === 'tool' ? 'sel' : ''}">道具・重機</button><button data-tab="gear" class="${tab === 'gear' ? 'sel' : ''}">現場の設備</button></div><div class="body">${list}</div>`; if (!t) sheet.querySelector('.body').scrollTop = y;
}
sheet.addEventListener('click', e => {
  const b = e.target.closest('button'); if (!b) return; const d = b.dataset; snd.start();
  if ('x' in d) { snd.tick(); sheet.hidden = true; goal(); return; } if (d.tab) { snd.tick(); shop(d.tab); return; }
  if (d.buy) { if (buyTool(d.buy)) { snd.buy(); buzz(30); sheet.hidden = true; if (Play.G.on) { Play.setTool(d.buy); say(`<b>${TOOL[d.buy].name}</b>が届きました。${TOOL[d.buy].feel}`, 6); } else SV.tool = d.buy; emit('bought', d.buy); } else poor(TOOL[d.buy].price); return; }
  if (d.tune) { if (tuneTool(d.tune)) { snd.buy(); if (Play.G.on && SV.tool === d.tune) Play.setTool(d.tune, true); shop(); } else poor(tunePrice(TOOL[d.tune], tune(d.tune))); return; } if (d.gear) { if (buyGear(d.gear)) { snd.buy(); shop(); } else poor(GEAR.find(g => g.id === d.gear).price[gear(d.gear)]); return; }
  if (d.use) { sheet.hidden = true; if (Play.G.on) Play.setTool(d.use); return; } if (d.lot) { snd.tick(); lotCard(+d.lot); return; } if ('gen' in d) { snd.buy(); sheet.hidden = true; emit('nextgen'); }
});
function poor(p) { snd.impact(.3); say(`あと <b>${yenS(p - SV.yen)}</b> 足りません`, 2.5); $('hint').style.zIndex = 9; }

// ---------- 都市の地図 ----------
export const open = d => { if (!d) return true; const p = DISTRICTS[d - 1]; return p.lots.filter(l => lotOf(l.id).st !== 'ruin').length >= Math.min(2, p.lots.length); };
export const redev = () => LOTS.filter(l => lotOf(l.id).st !== 'ruin').length / LOTS.length;
export function map() {
  closeTray(); sheet.hidden = false; const r = redev(); sheet.innerHTML = `<header><h2>${SV.gen ? `第${SV.gen + 1}都市` : '都市の地図'}</h2><span class="num" style="font-size:18px;color:var(--ink)">再開発 ${Math.floor(r * 100)}%</span>${X}</header><div class="body">${DISTRICTS.map((d, i) => { const op = open(i), dn = d.lots.filter(l => lotOf(l.id).st !== 'ruin').length; return `<section class="dist"><h3>${d.name}<small>${op ? `${dn}/${d.lots.length} 更地` : '立入禁止'}</small></h3><p>${op ? d.note : `「${DISTRICTS[i - 1].name}」をあと${Math.min(2, DISTRICTS[i - 1].lots.length) - DISTRICTS[i - 1].lots.filter(l => lotOf(l.id).st !== 'ruin').length}か所更地にすると入れます`}</p><div class="lots ${op ? '' : 'lock'}">${d.lots.map(l => { const s = lotOf(l.id), here = SV.lot === l.id; return `<button class="lot ${s.st !== 'ruin' ? 'done' : ''} ${here ? 'here' : ''}" ${op ? `data-lot="${l.id}"` : 'disabled'}><img src="${s.st === 'ruin' ? lotImg(l.id) : s.st === 'fac' ? 'assets/l_fac.webp' : 'assets/l_flat.webp'}" alt="" loading="lazy">${op ? `<em>${s.st === 'fac' ? '工場' : s.st === 'clear' ? '更地' : s.p > .005 ? Math.floor(s.p * 100) + '%' : '未着手'}</em>` : ''}<span>${l.name}</span></button>`; }).join('')}</div></section>`; }).join('')}${r >= 1 ? '<button class="btn go" data-gen style="width:100%;min-height:54px">次の廃都へ向かう</button><p style="text-align:center">お金・重機・工場は持ったまま、<br>壊れ方の違う街へ進みます</p>' : ''}<dl>${MAT_KEYS.map((k, i) => `<dt>${MATS[k].name}の回収量</dt><dd>${ton(SV.mats[i])} t</dd>`).join('')}<dt>これまでの売上</dt><dd>${yenS(SV.earned)}</dd></dl></div>`;
  const h = sheet.querySelector('.here'); if (h) h.scrollIntoView({ block: 'center' });
}
function lotCard(id) {
  const l = LOTS[id], s = lotOf(id), here = SV.lot === id && Play.G.on === (s.st !== 'fac'); panel.hidden = false; panel.innerHTML = `<div><div class="ba" style="grid-template-columns:1fr"><figure><img style="aspect-ratio:1.6" src="${s.st === 'ruin' ? lotImg(id) : s.st === 'fac' ? 'assets/l_fac.webp' : 'assets/l_flat.webp'}" alt=""></figure></div><h2>${l.name}</h2><p>${l.d.name}　${l.d.note}</p>${s.st === 'ruin' ? `<p>解体率 <span class="num" style="color:var(--ink)">${Math.floor(s.p * 100)}%</span></p><button class="btn go" data-go="${id}">${here ? '現場に戻る' : s.p > .005 ? '続きから' : 'ここを解体する'}</button>` : `<p>更地になった土地です。設備を置いて、自分の工場にできます。</p><button class="btn go" data-fac="${id}">${s.st === 'fac' ? '工場へ行く' : 'ここに工場を建てる'}</button>`}<button class="btn" data-x>閉じる</button></div>`;
}
panel.addEventListener('click', e => {
  const b = e.target.closest('button'); if (!b) return; const d = b.dataset; snd.start(); if ('x' in d) { snd.tick(); panel.hidden = true; return; }
  if (d.go) { panel.hidden = sheet.hidden = true; emit('go', +d.go); } if (d.fac) { panel.hidden = sheet.hidden = true; emit('fac', +d.fac); } if ('map' in d) { panel.hidden = true; map(); }
  if (d.sh) { view.shake = +d.sh; store.set('kaitai2.shake', d.sh); view.trauma = .9; settings(); } if ('redo' in d) { if (d.redo) { panel.hidden = true; emit('redo'); } else { b.dataset.redo = '1'; b.textContent = 'もう一度押すと、この敷地が元の廃墟に戻ります'; } } if ('wipe' in d) { if (d.wipe) restart(); else { b.dataset.wipe = '1'; b.textContent = 'もう一度押すと、すべて消えます'; } } if ('help' in d) { panel.hidden = true; emit('help'); }
});

// ---------- 設定 ----------
export function settings() {
  closeTray(); panel.hidden = false; const v = Math.round((snd.on ? snd.vol : 0) * 100); panel.innerHTML = `<div><h2>設定</h2><label><p>音量</p><input type="range" id="vol" min="0" max="100" value="${v}" aria-label="音量"></label><p>画面の揺れ</p><div class="seg">${['なし', '弱', '中', '強'].map((t, i) => `<button data-sh="${i}" class="${view.shake === i ? 'sel' : ''}">${t}</button>`).join('')}</div><button class="btn" data-help>操作の説明をもう一度</button>${Play.G.on ? '<button class="btn" data-redo>この敷地をやり直す</button>' : ''}<button class="btn" data-wipe>最初からはじめる</button><button class="btn go" data-x>ゲームに戻る</button><p style="font-size:12px">Ver ${document.documentElement.dataset.v}　画質 ${Q.pr.toFixed(2)}・計算 ${Q.cpu.toFixed(1)}ms・1コマ ${Q.gap.toFixed(1)}ms</p></div>`;
  $('vol').oninput = e => { const q = +e.target.value / 100; snd.start(); snd.volume(q); store.set('kaitai2.vol', String(q)); }; $('vol').onchange = () => snd.register();
}
{ const v = store.get('kaitai2.vol'); if (v !== null) snd.volume(+v); view.shake = +(store.get('kaitai2.shake') ?? store.get('kaitai.shake2') ?? 1); }

// ---------- 更地になった時 ----------
let before = null; export const setBefore = s => { before = s; };
export function cleared(id, after, bonus) {
  const l = LOTS[id], s = lotOf(id), t = s.time || 0, next = l.d.lots.find(q => lotOf(q.id).st === 'ruin') || LOTS.find(q => lotOf(q.id).st === 'ruin' && open(q.d.idx)); panel.hidden = false;
  panel.innerHTML = `<div><h2>${l.name}<br>更地になりました</h2><div class="ba"><figure><img src="${before || lotImg(id)}" alt=""><figcaption>着工前</figcaption></figure><figure><img src="${after}" alt=""><figcaption>いま</figcaption></figure></div><dl><dt>作業時間</dt><dd>${t / 60 | 0}分${String(t % 60).padStart(2, '0')}秒</dd><dt>この敷地の売上</dt><dd>${yenS(s.yen || 0)}</dd><dt>完了報酬</dt><dd style="color:var(--gold)">${yenS(bonus)}</dd></dl><button class="btn go" data-fac="${id}">ここに工場を建てる</button>${next ? `<button class="btn" data-go="${next.id}">次の廃墟へ「${next.name}」</button>` : ''}<button class="btn" data-map>地図を見る</button></div>`;
}
export function card(small, big, text) { $('cardS').textContent = small; $('cardB').textContent = big; $('cardP').textContent = text; $('card').classList.add('on'); } export const cardOff = () => $('card').classList.remove('on');
void touch;
