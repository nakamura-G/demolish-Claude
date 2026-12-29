// 粉塵・飛び散る小片・音
import * as THREE from 'three';

export class Dust {
  constructor(scene, max) {
    this.max = max; this.i = 0; this.n = 0;
    const q = new THREE.PlaneGeometry(1, 1), g = this.geo = new THREE.InstancedBufferGeometry(); g.index = q.index; g.attributes.position = q.attributes.position; g.attributes.uv = q.attributes.uv;
    this.pos = new Float32Array(max * 4); this.dat = new Float32Array(max * 4);
    this.vel = new Float32Array(max * 3); this.life = new Float32Array(max * 2); this.base = new Float32Array(max * 2);
    this.aPos = new THREE.InstancedBufferAttribute(this.pos, 4).setUsage(THREE.DynamicDrawUsage); this.aDat = new THREE.InstancedBufferAttribute(this.dat, 4).setUsage(THREE.DynamicDrawUsage);
    g.setAttribute('iPos', this.aPos); g.setAttribute('iDat', this.aDat);
    const m = new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, uniforms: {},
      vertexShader: `attribute vec4 iPos; attribute vec4 iDat; varying vec2 vU; varying vec4 vD; varying float vR;
        void main(){ vU=uv; vD=iDat; vR=iDat.w; float a=iDat.w*6.28; vec2 p=mat2(cos(a),-sin(a),sin(a),cos(a))*position.xy*iPos.w; vec4 mv=viewMatrix*vec4(iPos.xyz,1.); mv.xy+=p; gl_Position=projectionMatrix*mv; }`,
      fragmentShader: `varying vec2 vU; varying vec4 vD; varying float vR;
        float h(vec2 p){return fract(sin(dot(p,vec2(41.3,289.1)))*43758.5);} float n(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(h(i),h(i+vec2(1,0)),f.x),mix(h(i+vec2(0,1)),h(i+vec2(1,1)),f.x),f.y);}
        void main(){ vec2 c=vU-.5; float d=length(c)*2.; if(d>1.) discard; vec2 q=vU*3.+vR*31.; float k=n(q)*.6+n(q*2.3)*.4; float a=smoothstep(1.,.15,d+(.5-k)*.7)*vD.x; if(a<.004) discard;
          vec3 col=mix(vec3(.52,.47,.40),vec3(.86,.80,.70),clamp(vU.y*.55+k*.6,0.,1.)); col=mix(col,vec3(.62,.36,.26)*1.15,vD.y*.55); gl_FragColor=vec4(col,a); #include <colorspace_fragment>
        }`.replace(' #include', '\n#include'),
    });
    this.mesh = new THREE.Mesh(g, m); this.mesh.frustumCulled = false; this.mesh.renderOrder = 5; scene.add(this.mesh);
  }
  add(x, y, z, size, alpha, life, vx = 0, vy = .4, vz = 0, red = 0) {
    const i = this.i = (this.i + 1) % this.max;
    this.pos.set([x, y, z, size], i * 4); this.vel.set([vx, vy, vz], i * 3); this.life[i * 2] = 0; this.life[i * 2 + 1] = life; this.base[i * 2] = size; this.base[i * 2 + 1] = alpha; this.dat[i * 4 + 1] = red; this.dat[i * 4 + 3] = Math.random();
  }
  update(dt) {
    for (let i = 0; i < this.max; i++) {
      const L = this.life[i * 2 + 1]; if (!L) { continue; }
      const t = this.life[i * 2] += dt, k = t / L;
      if (k >= 1) { this.life[i * 2 + 1] = 0; this.dat[i * 4] = 0; this.pos[i * 4 + 3] = 0; continue; }
      for (let a = 0; a < 3; a++) { this.pos[i * 4 + a] += this.vel[i * 3 + a] * dt; this.vel[i * 3 + a] *= 1 - 1.5 * dt; }
      this.pos[i * 4 + 3] = this.base[i * 2] * (.5 + 1.5 * Math.sqrt(k)); this.dat[i * 4] = this.base[i * 2 + 1] * Math.min(1, k * 9) * (1 - k) * (1 - k);
    }
    this.aPos.needsUpdate = this.aDat.needsUpdate = true;
  }
  clear() { this.life.fill(0); this.pos.fill(0); this.dat.fill(0); }
}

export class Chips {   // 計算の軽い飾りの小片（ガラスや砂粒）
  constructor(scene, max) {
    this.max = max; this.i = 0; this.p = new Float32Array(max * 3).fill(-50); this.v = new Float32Array(max * 3); this.c = new Float32Array(max * 3); this.t = new Float32Array(max);
    const g = this.g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(this.p, 3)); g.setAttribute('color', new THREE.BufferAttribute(this.c, 3));
    this.o = new THREE.Points(g, new THREE.PointsMaterial({ size: .11, vertexColors: true })); this.o.frustumCulled = false; scene.add(this.o);
  }
  add(x, y, z, vx, vy, vz, r, g, b) { const i = this.i = (this.i + 1) % this.max; this.p.set([x, y, z], i * 3); this.v.set([vx, vy, vz], i * 3); this.c.set([r, g, b], i * 3); this.t[i] = 1.6 + Math.random(); this.g.attributes.color.needsUpdate = true; }
  update(dt) {
    let any = false;
    for (let i = 0; i < this.max; i++) { if (this.t[i] <= 0) continue; any = true; const k = i * 3; this.t[i] -= dt; if (this.t[i] <= 0) { this.p[k + 1] = -50; continue; } this.v[k + 1] -= 11 * dt; this.p[k] += this.v[k] * dt; this.p[k + 1] += this.v[k + 1] * dt; this.p[k + 2] += this.v[k + 2] * dt; if (this.p[k + 1] < .03) { this.p[k + 1] = .03; this.v[k + 1] *= -.3; this.v[k] *= .6; this.v[k + 2] *= .6; } }
    if (any) this.g.attributes.position.needsUpdate = true;
  }
}

export class Sound {
  constructor() { this.on = true; this.ctx = null; this.last = {}; this.voices = 0; }
  start() {
    if (this.ctx) { if (this.ctx.state !== 'running') this.ctx.resume().catch(() => { }); return; }
    const A = window.AudioContext || window.webkitAudioContext; if (!A) return;
    try {
      const c = this.ctx = new A(); c.resume().catch(() => { });
      const comp = c.createDynamicsCompressor(); comp.threshold.value = -16; comp.ratio.value = 5; comp.attack.value = .003; comp.release.value = .16;
      this.master = c.createGain(); this.master.gain.value = this.on ? .9 : 0; this.master.connect(comp); comp.connect(c.destination);
      const len = c.sampleRate * 2, b = this.noise = c.createBuffer(1, len, c.sampleRate), d = b.getChannelData(0); for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
      // 粒の音: まばらなパルス列。掻き集める音の元
      const gb = this.grain = c.createBuffer(1, len, c.sampleRate), e = gb.getChannelData(0);
      for (let k = 0; k < 520; k++) { const s = Math.random() * len | 0, a = .25 + Math.random() ** 3, f = .05 + Math.random() * .22, L = 200 + Math.random() * 900 | 0; for (let i = 0; i < L; i++) e[(s + i) % len] += Math.sin(i * f) * a * Math.exp(-i / (L * .22)) * (.7 + Math.random() * .6); }
      const loop = (buf, type, f, q) => { const s = c.createBufferSource(); s.buffer = buf; s.loop = true; const fl = c.createBiquadFilter(); fl.type = type; fl.frequency.value = f; fl.Q.value = q; const g = c.createGain(); g.gain.value = 0; s.connect(fl).connect(g).connect(this.master); s.start(); return { s, fl, g }; };
      this.scrape = loop(gb, 'lowpass', 3200, .5); this.drag = loop(b, 'bandpass', 420, .8); this.rumble = loop(b, 'lowpass', 120, .7); this.crush = loop(gb, 'bandpass', 700, .6); this.tracks = loop(gb, 'bandpass', 1500, 1.4);
      // エンジン
      this.eng = [46, 92.6, 138].map((f, i) => { const o = c.createOscillator(); o.type = i ? 'triangle' : 'sawtooth'; o.frequency.value = f; const g = c.createGain(); g.gain.value = [.05, .035, .014][i]; const fl = c.createBiquadFilter(); fl.type = 'lowpass'; fl.frequency.value = 260; o.connect(fl).connect(g).connect(this.master); o.start(); return { o, f, g }; });
      const h = this.hyd = c.createOscillator(); h.type = 'sine'; h.frequency.value = 400; const hg = this.hydG = c.createGain(); hg.gain.value = 0; h.connect(hg).connect(this.master); h.start();
    } catch (e) { this.ctx = null; }
  }
  mute(m) { this.on = !m; if (this.ctx) this.master.gain.setTargetAtTime(m ? 0 : .9, this.ctx.currentTime, .03); }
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
  glass() { if (!this.gate('glass', 60)) return; for (let i = 0; i < 5; i++) this.tone('sine', 2400 + Math.random() * 4200, 2000 + Math.random() * 3000, .05, .07 + Math.random() * .22, Math.random() * .12); this.burst('highpass', 4200, 6500, .5, .2, .22); }
  collapse(p) { if (!this.gate('col', 350)) return; this.tone('sine', 62, 24, .9 * p, 1.3); this.burst('lowpass', 700, 70, .5, .95 * p, 1.9); this.burst('lowpass', 2600, 300, .5, .8 * p, 1.7, .08, this.grain); for (let i = 0; i < 4; i++) this.tone('sawtooth', 90 + Math.random() * 60, 40, .05 * p, .3, i * .13); }
  impact(p) { if (!this.gate('imp', 38)) return; const v = .7 + Math.random() * .7; this.tone('sine', 120 * v, 45, .08 + p * .3, .1); this.burst('bandpass', 1500 * v, 500, 1.1, .1 + p * .32, .07 + p * .12); }
  coin(k) { if (!this.gate('coin', 42)) return; const s = [0, 2, 4, 7, 9][k % 5] + 12 * Math.min(2, k / 5 | 0); const f = 620 * 2 ** (s / 12); this.tone('triangle', f, f, .085, .13); this.tone('sine', f * 2, f * 2, .04, .1, .02); }
  register() { [0, 4, 7, 12].forEach((s, i) => { const f = 784 * 2 ** (s / 12); this.tone('triangle', f, f, .13, .28, i * .055); }); this.burst('highpass', 5000, 8000, .5, .09, .16, .2); }
  clank() { if (!this.gate('clk', 90)) return; for (const f of [310, 523, 811]) this.tone('square', f * (.96 + Math.random() * .08), f * .97, .025, .12); }
  fanfare() { [0, 4, 7, 12, 7, 12, 16].forEach((s, i) => { const f = 523 * 2 ** (s / 12); this.tone('triangle', f, f, .15, .4, i * .11); }); }
  frame(o) {
    const c = this.ctx; if (!c || c.state !== 'running') return; const t = c.currentTime, S = (p, v, k = .06) => p.setTargetAtTime(v, t, k);
    S(this.scrape.g.gain, o.scrape * .85); S(this.scrape.s.playbackRate, .75 + o.scrape * .55); S(this.drag.g.gain, o.scrape * .16); S(this.rumble.g.gain, o.rumble * .9, .12); S(this.crush.g.gain, o.crush * .75); S(this.crush.s.playbackRate, .55 + o.crush * .25); S(this.tracks.g.gain, o.track * .12);
    const r = 1 + o.load * .38; for (const e of this.eng) S(e.o.frequency, e.f * r, .12); S(this.hyd.frequency, 330 + o.arm * 260, .05); S(this.hydG.gain, Math.min(.02, o.arm * .012), .05);
  }
}
