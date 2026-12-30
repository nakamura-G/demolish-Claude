// 音。すべてその場で合成する（音の素材ファイルは使わない）
export class Sound {
  constructor() { this.on = true; this.ctx = null; this.last = {}; this.voices = 0; }
  start() {
    if (this.ctx) { if (this.ctx.state !== 'running') this.ctx.resume().catch(() => { }); return; }
    const A = window.AudioContext || window.webkitAudioContext; if (!A) return;
    try {
      const c = this.ctx = new A(); c.resume().catch(() => { });
      const comp = c.createDynamicsCompressor(); comp.threshold.value = -16; comp.ratio.value = 5; comp.attack.value = .003; comp.release.value = .16;
      this.vol = this.vol ?? .9; this.master = c.createGain(); this.master.gain.value = this.on ? this.vol : 0; this.master.connect(comp); comp.connect(c.destination);
      const len = c.sampleRate * 2, b = this.noise = c.createBuffer(1, len, c.sampleRate), d = b.getChannelData(0); for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
      // 粒の音: まばらなパルス列。掻き集める音の元
      const gb = this.grain = c.createBuffer(1, len, c.sampleRate), e = gb.getChannelData(0);
      for (let k = 0; k < 520; k++) { const s = Math.random() * len | 0, a = .25 + Math.random() ** 3, f = .05 + Math.random() * .22, L = 200 + Math.random() * 900 | 0; for (let i = 0; i < L; i++) e[(s + i) % len] += Math.sin(i * f) * a * Math.exp(-i / (L * .22)) * (.7 + Math.random() * .6); }
      const loop = (buf, type, f, q) => { const s = c.createBufferSource(); s.buffer = buf; s.loop = true; const fl = c.createBiquadFilter(); fl.type = type; fl.frequency.value = f; fl.Q.value = q; const g = c.createGain(); g.gain.value = 0; s.connect(fl).connect(g).connect(this.master); s.start(); return { s, fl, g }; };
      this.scrape = loop(gb, 'lowpass', 3200, .5); this.drag = loop(b, 'bandpass', 420, .8); this.rumble = loop(b, 'lowpass', 120, .7); this.crush = loop(gb, 'bandpass', 700, .6); this.tracks = loop(gb, 'bandpass', 1500, 1.4);
      // エンジン
      this.eng = [46, 92.6, 138].map((f, i) => { const o = c.createOscillator(); o.type = i ? 'triangle' : 'sawtooth'; o.frequency.value = f; const g = c.createGain(); g.gain.value = [.05, .035, .014][i]; const fl = c.createBiquadFilter(); fl.type = 'lowpass'; fl.frequency.value = 260; o.connect(fl).connect(g).connect(this.master); o.start(); return { o, f, g }; });
      // 工場の機械音: 低いうなりと、一定の拍で鳴る打撃
      this.hum = loop(b, 'bandpass', 210, 2.2); this.belt = loop(gb, 'bandpass', 2300, 1.1); this.wind = loop(b, 'lowpass', 320, .4); this.wind.g.gain.value = .02;
      const h = this.hyd = c.createOscillator(); h.type = 'sine'; h.frequency.value = 400; const hg = this.hydG = c.createGain(); hg.gain.value = 0; h.connect(hg).connect(this.master); h.start();
    } catch (e) { this.ctx = null; }
  }
  volume(v) { this.vol = v; this.on = v > 0; if (this.ctx) this.master.gain.setTargetAtTime(v, this.ctx.currentTime, .03); }
  gate(k, ms) { const t = performance.now(); if (t - (this.last[k] || 0) < ms) return false; this.last[k] = t; return true; }
  burst(type, f0, f1, q, gain, dur, delay = 0, buf) {
    const c = this.ctx; if (!c || c.state !== 'running') return; const t = c.currentTime + delay, s = c.createBufferSource(); s.buffer = buf || this.noise; const fl = c.createBiquadFilter(); fl.type = type; fl.Q.value = q; fl.frequency.setValueAtTime(f0, t); fl.frequency.exponentialRampToValueAtTime(Math.max(30, f1), t + dur); const g = c.createGain(); g.gain.setValueAtTime(gain, t); g.gain.exponentialRampToValueAtTime(.0008, t + dur); s.connect(fl).connect(g).connect(this.master); s.start(t, Math.random() * 1.2, dur + .05);
  }
  tone(type, f0, f1, gain, dur, delay = 0) { const c = this.ctx; if (!c || c.state !== 'running') return; const t = c.currentTime + delay, o = c.createOscillator(); o.type = type; o.frequency.setValueAtTime(f0, t); o.frequency.exponentialRampToValueAtTime(Math.max(20, f1), t + dur); const g = c.createGain(); g.gain.setValueAtTime(gain, t); g.gain.exponentialRampToValueAtTime(.0008, t + dur); o.connect(g).connect(this.master); o.start(t); o.stop(t + dur + .02); }
  smash(p, brick) {   // p: 0..1
    if (!this.gate('smash', 45)) return; const v = .7 + Math.random() * .6;
    this.tone('sine', (brick ? 150 : 105) * v, 32, .3 + p * .55, .18 + p * .22);
    this.burst('lowpass', (brick ? 4200 : 2600) * v, 260, .6, .35 + p * .55, .16 + p * .3);
    this.burst('bandpass', (brick ? 2500 : 1500) * v, 700, 1.2, .5 + p * .5, .35 + p * .3, .02, this.grain);
  }
  hammer(p, kind) {   // 大槌: 重い打撃。kind 0=石 1=れんが 2=木 3=鉄
    const v = .92 + Math.random() * .16; this.tone('sine', [92, 118, 150, 130][kind] * v, 30, .75, .22); this.burst('lowpass', [2400, 3000, 1500, 5200][kind] * v, 200, .7, .85, .17);
    if (kind === 2) { this.burst('bandpass', 900 * v, 380, 2.2, .9, .16, .01, this.grain); this.burst('bandpass', 2600, 900, 1.6, .5, .22, .03, this.grain); }
    else if (kind === 3) for (const [f, g, d] of [[412, .1, .9], [1130, .07, .7], [1893, .05, .5], [2710, .03, .35]]) this.tone('sine', f * v, f * v * .995, g, d);
    else this.burst('bandpass', 1500 * v, 600, 1.2, .6 + p * .4, .34, .02, this.grain);
  }
  metal(p) { if (!this.gate('metal', 90)) return; const v = .7 + Math.random() * .7; for (const [f, g, d] of [[287, .07, .7], [664, .06, .55], [1290, .045, .4], [2140, .025, .25]]) this.tone('sine', f * v, f * v * .99, g * (.5 + p), d); this.burst('bandpass', 3200, 1200, 1.2, .16 + p * .3, .18); }
  wood(p) { if (!this.gate('wood', 60)) return; const v = .8 + Math.random() * .5; this.burst('bandpass', 1100 * v, 420, 2.6, .5 + p * .5, .13, 0, this.grain); this.tone('triangle', 230 * v, 90, .16 + p * .2, .09); this.burst('highpass', 2600, 1800, .7, .12 + p * .15, .09); }
  suck() { if (!this.gate('suck', 120)) return; this.burst('bandpass', 700 + Math.random() * 300, 1900, 1.6, .16, .22); }
  whoosh() { this.burst('bandpass', 420, 1500, .8, .2, .2); }
  drill() { if (!this.gate('drill', 55)) return; this.burst('lowpass', 1800, 300, .9, .5, .05); this.tone('square', 74, 58, .09, .05); }
  gulp(p) { if (!this.gate('gulp', 70)) return; this.tone('sine', 78 + Math.random() * 30, 34, .16 + p * .4, .22); this.burst('lowpass', 1300, 260, .6, .2 + p * .5, .3, 0, this.grain); }
  stamp() { if (!this.gate('stamp', 120)) return; this.tone('sine', 96, 40, .16, .12); this.burst('lowpass', 1600, 300, .8, .16, .09); }
  buy() { [0, 7, 12].forEach((s, i) => { const f = 392 * 2 ** (s / 12); this.tone('triangle', f, f, .13, .32, i * .07); }); this.metal(.4); }
  tick() { this.tone('triangle', 880, 880, .05, .05); }
  glass() { if (!this.gate('glass', 60)) return; for (let i = 0; i < 5; i++) this.tone('sine', 2400 + Math.random() * 4200, 2000 + Math.random() * 3000, .05, .07 + Math.random() * .22, Math.random() * .12); this.burst('highpass', 4200, 6500, .5, .2, .22); }
  collapse(p) { if (!this.gate('col', 350)) return; this.tone('sine', 62, 24, .9 * p, 1.3); this.burst('lowpass', 700, 70, .5, .95 * p, 1.9); this.burst('lowpass', 2600, 300, .5, .8 * p, 1.7, .08, this.grain); for (let i = 0; i < 4; i++) this.tone('sawtooth', 90 + Math.random() * 60, 40, .05 * p, .3, i * .13); }
  impact(p) { if (!this.gate('imp', 38)) return; const v = .7 + Math.random() * .7; this.tone('sine', 120 * v, 45, .08 + p * .3, .1); this.burst('bandpass', 1500 * v, 500, 1.1, .1 + p * .32, .07 + p * .12); }
  coin(k) { if (!this.gate('coin', 42)) return; const s = [0, 2, 4, 7, 9][k % 5] + 12 * Math.min(2, k / 5 | 0); const f = 620 * 2 ** (s / 12); this.tone('triangle', f, f, .085, .13); this.tone('sine', f * 2, f * 2, .04, .1, .02); }
  register() { [0, 4, 7, 12].forEach((s, i) => { const f = 784 * 2 ** (s / 12); this.tone('triangle', f, f, .13, .28, i * .055); }); this.burst('highpass', 5000, 8000, .5, .09, .16, .2); }
  clank() { if (!this.gate('clk', 90)) return; for (const f of [310, 523, 811]) this.tone('square', f * (.96 + Math.random() * .08), f * .97, .025, .12); }
  fanfare() { [0, 4, 7, 12, 7, 12, 16].forEach((s, i) => { const f = 523 * 2 ** (s / 12); this.tone('triangle', f, f, .15, .4, i * .11); }); }
  frame(o) {
    const c = this.ctx; if (!c || c.state !== 'running') return; const t = c.currentTime, S = (p, v, k = .06) => p.setTargetAtTime(v, t, k);
    S(this.scrape.g.gain, o.scrape * .85); S(this.scrape.s.playbackRate, .75 + o.scrape * .55); S(this.drag.g.gain, o.scrape * .16); S(this.rumble.g.gain, o.rumble * .9, .12); S(this.crush.g.gain, o.crush * .75); S(this.crush.s.playbackRate, .55 + o.crush * .25); S(this.tracks.g.gain, o.track * .12); S(this.hum.g.gain, (o.hum || 0) * .5, .2); S(this.belt.g.gain, (o.belt || 0) * .1, .2);
    const r = (1 + o.load * .38) * (o.pitch || 1), on = o.engine ?? 1; this.eng.forEach((e, i) => { S(e.o.frequency, e.f * r, .12); S(e.g.gain, [.05, .035, .014][i] * on, .15); }); S(this.hyd.frequency, 330 + o.arm * 260, .05); S(this.hydG.gain, Math.min(.02, o.arm * .012), .05);
  }
}
