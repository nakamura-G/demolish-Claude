// 粉塵・飛び散る小片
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
    const q = this.k || 1; size *= q; vx *= q; vy *= q; vz *= q; const i = this.i = (this.i + 1) % this.max;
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
    this.o = new THREE.Points(g, new THREE.PointsMaterial({ size: .075, vertexColors: true })); this.o.frustumCulled = false; scene.add(this.o);
  }
  size(k) { if (this.k === k) return; this.k = k; this.o.material.size = .075 * k; }
  add(x, y, z, vx, vy, vz, r, g, b) { const q = this.k || 1; vx *= q; vy *= q; vz *= q; const i = this.i = (this.i + 1) % this.max; this.p.set([x, y, z], i * 3); this.v.set([vx, vy, vz], i * 3); this.c.set([r, g, b], i * 3); this.t[i] = 1.6 + Math.random(); this.g.attributes.color.needsUpdate = true; }
  update(dt) {
    let any = false;
    for (let i = 0; i < this.max; i++) { if (this.t[i] <= 0) continue; any = true; const k = i * 3; this.t[i] -= dt; if (this.t[i] <= 0) { this.p[k + 1] = -50; continue; } this.v[k + 1] -= 11 * (this.k || 1) * dt; this.p[k] += this.v[k] * dt; this.p[k + 1] += this.v[k + 1] * dt; this.p[k + 2] += this.v[k + 2] * dt; if (this.p[k + 1] < .03) { this.p[k + 1] = .03; this.v[k + 1] *= -.3; this.v[k] *= .6; this.v[k + 2] *= .6; } }
    if (any) this.g.attributes.position.needsUpdate = true;
  }
}
