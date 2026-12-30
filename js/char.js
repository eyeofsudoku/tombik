// Loads a sculpted character, gives it cloth/hair shading, a drawn face and an IK rig.
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';

import { applyClip } from './mocap.js';
const v3 = (a) => new THREE.Vector3(a[0], a[1], a[2]);
const clamp = (x, a, b) => Math.min(b, Math.max(a, x));
export const lerp = (a, b, t) => a + (b - a) * t;

/* ---------- materials: patterns are computed from the un-posed position, so no textures to load ---------- */
const PATTERN = {
  fleece: `float n=fract(sin(dot(floor(vRest*420.),vec3(12.9,78.2,37.7)))*43758.5); diffuseColor.rgb*=.92+.16*n;`,
  cloth: `float tw=sin((vRest.x+vRest.y+vRest.z*.7)*900.); diffuseColor.rgb*=.97+.06*tw*(1.-smoothstep(.7,2.,fwidth((vRest.x+vRest.y+vRest.z*.7)*900.)));`,
denim: `float dn=sin((vRest.y*1.+vRest.x*.6+vRest.z*.6)*700.)*(1.-smoothstep(.7,2.,fwidth(vRest.y*700.))); float nn=fract(sin(dot(floor(vRest*330.),vec3(12.9,78.2,37.7)))*43758.5); diffuseColor.rgb*=.90+.09*dn+.16*nn;`,
  hair: (T) => `float hn=fract(sin(dot(floor(vRest*420.),vec3(12.9,78.2,37.7)))*43758.5); diffuseColor.rgb*=.95+.10*hn;`,
  beard: `float bx=atan(vRest.x,vRest.z+.01)*30.; float cx=floor(bx); float ro=fract(sin(cx*12.9898)*43758.5); float by=vRest.y*46.+ro*7.+bx*.12; float r2=fract(sin(cx*78.23+floor(by)*37.7)*43758.5); float st=smoothstep(.5,.1,abs(fract(bx)-.5))*sin(fract(by)*3.1416); diffuseColor.rgb*=.86+.26*st*r2+.08*r2;`,
  skin: (T) => `if(vStub>.01){ float acc=0.; for(int L=0;L<2;L++){ float sc=L==0?1.:1.37; float bx=atan(vRest.x,vRest.z+.01)*46.*sc+float(L)*3.7; float cx=floor(bx); float ro=fract(sin(cx*12.9898+float(L))*43758.5); float by=vRest.y*72.*sc+ro*9.; float r2=fract(sin(cx*78.23+floor(by)*37.7)*43758.5); acc=max(acc,smoothstep(.5,.12,abs(fract(bx)-.5))*sin(fract(by)*3.1416)*step(.25,r2)*(.55+.45*r2)); }
        diffuseColor.rgb=mix(diffuseColor.rgb,${T ? 'vec3(.56,.38,.28)' : 'vec3(.80,.62,.50)'},vStub*${T ? '.60' : '.42'}); diffuseColor.rgb=mix(diffuseColor.rgb,${T ? 'vec3(.22,.14,.10)' : 'vec3(.93,.88,.83)'},acc*vStub*${T ? '.50' : '.72'}); }
        float s=fract(sin(dot(floor(vRest*700.),vec3(12.9,78.2,37.7)))*43758.5); diffuseColor.rgb*=.985+.03*s;`,
};
function dress(name, color, T) {
  const m = new THREE.MeshStandardMaterial({ vertexColors: true, color, roughness: { skin: .52, rubber: .62, metal: .35 }[name] ?? .92, metalness: name === 'metal' ? .7 : 0 });
  const stub = name === 'skin', per = typeof PATTERN[name] === 'function', pat = per ? PATTERN[name](T) : PATTERN[name];
  m.onBeforeCompile = (s) => {
    s.uniforms.uFlash = m.userData.flash;
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vRest;' + (stub ? 'attribute float stub; varying float vStub;' : '')).replace('#include <begin_vertex>', '#include <begin_vertex>\nvRest=position;' + (stub ? 'vStub=stub;' : ''));
    s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vRest; uniform float uFlash;' + (stub ? 'varying float vStub;' : ''))
      .replace('#include <color_fragment>', '#include <color_fragment>\n{' + (pat || '') + '}')
      // warm rim so dark clothes stay readable against the room
      .replace('#include <opaque_fragment>', `float rim=pow(1.-clamp(dot(normalize(vViewPosition),normal),0.,1.),3.); outgoingLight+=rim*vec3(.075,.075,.08)*${name === 'skin' ? '.6' : '.8'};${stub ? ' outgoingLight+=diffuseColor.rgb*vec3(.10,.055,.03)*smoothstep(1.27,1.34,vRest.y);' : ''} outgoingLight=mix(outgoingLight,vec3(1.),uFlash);\n#include <opaque_fragment>`);
  };
  m.name0 = name; m.customProgramCacheKey = () => name + (per ? (T ? 'T' : 'M') : '');
  m.userData.flash = { value: 0 };
  return m;
}

/* ---------- pose channels ---------- */
// Hands are metres from the shoulder in chest space (x outward, y up, z forward); feet are offsets from standing.
export const BASE = {
  bp: [0, 0, 0], br: [0, 0, 0], hp: [0, -.012, 0], hr: [0, 0, 0], sp: [0, 0, 0], hd: [0, 0, 0],
  lh: [.115, -.41, .03], rh: [.115, -.41, .03], lw: [0, 0, 0], rw: [0, 0, 0], le: [.35, -.2, -1], re: [.35, -.2, -1],
  lf: [0, 0, 0], rf: [0, 0, 0], lt: [0, 0, 0], rt: [0, 0, 0],
};
export const CH = Object.keys(BASE);
export const newPose = (o = {}) => { const p = {}; for (const c of CH) p[c] = (o[c] || BASE[c]).slice(); return p; };
export function mixPose(out, a, b, t) { for (const c of CH) for (let i = 0; i < 3; i++) out[c][i] = lerp(a[c][i], b[c][i], t); return out; }

const EASE = { s: (t) => t * t * (3 - 2 * t), in: (t) => t * t * t, out: (t) => 1 - (1 - t) ** 3, lin: (t) => t, back: (t) => 1 + 2.7 * (t - 1) ** 3 + 1.7 * (t - 1) ** 2 };
/** keys: [time, partialPose, ease]. Channels a key leaves out keep their previous value. */
export function clip(d, keys, extra = {}) {
  const tr = {};
  for (const [t, p, e] of keys) for (const c in p) (tr[c] ||= []).push([t, p[c], EASE[e || 's']]);
  return { d, tr, ...extra };
}
const _m = new THREE.Matrix4(), _q = new THREE.Quaternion(), _q2 = new THREE.Quaternion(), _e = new THREE.Euler();
const A = new THREE.Vector3(), B = new THREE.Vector3(), C = new THREE.Vector3(), D = new THREE.Vector3(), N = new THREE.Vector3();
function basis(q, dir, n) { // rotation whose x is dir and whose y is n made perpendicular
  A.copy(dir).normalize(); B.copy(n).addScaledVector(A, -n.dot(A)).normalize(); C.crossVectors(A, B); _m.makeBasis(A, B, C); return q.setFromRotationMatrix(_m);
}

export async function loadCharacter(url, who) { // url, or the file's bytes
  const l = new GLTFLoader(), gltf = typeof url === 'string' ? await l.loadAsync(url) : await l.parseAsync(url, '');
  return new Character(gltf, who);
}

class Character {
  constructor(gltf, who) {
    this.who = who; this.T = who === 'T';
    this.root = new THREE.Group(); this.body = new THREE.Group(); this.root.add(this.body); this.body.add(gltf.scene);
    this.face = gltf.scene.userData.face; this.b = {}; this.parts = {}; this.mats = [];
    
    gltf.scene.traverse((o) => {
      if (o.isBone) this.b[o.name.replace('mixamorig', '')] = o;
      if (o.isSkinnedMesh) {
        o.material = dress(o.material.name, '#ffffff', this.T); o.castShadow = true; o.receiveShadow = true; o.frustumCulled = false;
        // colours were picked in sRGB; the renderer wants linear
        const c = o.geometry.attributes.color, f = new Float32Array(c.count * 3), k = new THREE.Color();
        for (let i = 0; i < c.count; i++) { k.setRGB(c.getX(i), c.getY(i), c.getZ(i), THREE.SRGBColorSpace); f.set([k.r, k.g, k.b], i * 3); }
        o.geometry.setAttribute('color', new THREE.BufferAttribute(f, 3)); if (o.material.name0 === 'skin') { const a = new Float32Array(c.count); if (c.itemSize === 4) for (let i = 0; i < c.count; i++) a[i] = 1 - c.getW(i); o.geometry.setAttribute('stub', new THREE.BufferAttribute(a, 1)); }
        this.parts[o.name] = o; this.mats.push(o.material);
      }
    });
    this.rest = {}; gltf.scene.updateMatrixWorld(true);
    for (const n in this.b) this.rest[n] = this.b[n].getWorldPosition(new THREE.Vector3());
    this.limb = {};
    for (const s of ['Left', 'Right']) {
      this.limb[s + 'A'] = this.mkLimb(s + 'Arm', s + 'ForeArm', s + 'Hand', new THREE.Vector3(0, 0, -1));
      this.limb[s + 'L'] = this.mkLimb(s + 'UpLeg', s + 'Leg', s + 'Foot', new THREE.Vector3(0, 0, 1));
    }
    this.pose = newPose(); this.cur = newPose(); this.from = newPose(); this.act = null; this.w = 0;
    this.sq = 1; this.sqv = 0;       // squash spring
    this.jig = new THREE.Vector2(); this.jigv = new THREE.Vector2();
    this.buildFace();
  }
  mkLimb(a, b, c, pole) {
    const u = this.rest[b].clone().sub(this.rest[a]), f = this.rest[c].clone().sub(this.rest[b]), n = new THREE.Vector3().crossVectors(u.clone().add(f), pole).normalize();
    return { a, b, c, l1: u.length(), l2: f.length(), q1: basis(new THREE.Quaternion(), u, n).invert(), q2: basis(new THREE.Quaternion(), f, n).invert() };
  }
  /** two-bone IK. target & pole are in the parent bone's space, relative to the joint */
  solve(L, target, pole) {
    const ba = this.b[L.a], bb = this.b[L.b]; let d = target.length(); const max = (L.l1 + L.l2) * .9985;
    const t = D.copy(target); if (d > max) { t.multiplyScalar(max / d); d = max; } d = Math.max(d, Math.abs(L.l1 - L.l2) + .01, .06);
    const dir = t.normalize().clone(); N.crossVectors(dir, pole).normalize(); const n = N.clone();
    const perp = new THREE.Vector3().crossVectors(n, dir).normalize();
    if (perp.dot(pole) < 0) perp.negate();
    const x = (L.l1 ** 2 - L.l2 ** 2 + d * d) / (2 * d), h = Math.sqrt(Math.max(0, L.l1 ** 2 - x * x));
    const el = dir.clone().multiplyScalar(x).addScaledVector(perp, h), fo = dir.clone().multiplyScalar(d).sub(el);
    ba.quaternion.copy(basis(_q, el, n)).multiply(L.q1);
    _q2.copy(basis(_q2, fo, n)).multiply(L.q2);
    bb.quaternion.copy(ba.quaternion).invert().multiply(_q2);
    return _q2;
  }
  apply(p) {
    const b = this.b, e = (o, r, k = 1) => o.quaternion.setFromEuler(_e.set(r[0] * k, r[1] * k, r[2] * k, 'YXZ'));
    e(this.body, p.br); const pv = A.set(0, .8, 0); const r = B.copy(pv).applyQuaternion(this.body.quaternion);
    this.body.position.set(p.bp[0] + pv.x - r.x, p.bp[1] + pv.y - r.y, p.bp[2] + pv.z - r.z);
    b.Hips.position.set(this.rest.Hips.x + p.hp[0], this.rest.Hips.y + p.hp[1], this.rest.Hips.z + p.hp[2]); e(b.Hips, p.hr);
    e(b.Spine, p.sp, .3); e(b.Spine1, p.sp, .35); e(b.Spine2, p.sp, .35);
    const hd = [p.hd[0] + this.jig.y, p.hd[1], p.hd[2] + this.jig.x]; e(b.Neck, hd, .35); e(b.Head, hd, .65);
    const hq = b.Hips.quaternion.clone(), hi = hq.clone().invert();
    for (const [s, sx, h, w, el, f, t] of [['Left', 1, p.lh, p.lw, p.le, p.lf, p.lt], ['Right', -1, p.rh, p.rw, p.re, p.rf, p.rt]]) {
      this.solve(this.limb[s + 'A'], new THREE.Vector3(h[0] * sx, h[1], h[2]), new THREE.Vector3(el[0] * sx, el[1], el[2]).normalize());
      b[s + 'Hand'].quaternion.setFromEuler(_e.set(w[0], w[1] * sx, w[2] * sx, 'XYZ'));
      const an = this.rest[s + 'Foot'], up = b[s + 'UpLeg'];
      const tg = new THREE.Vector3(an.x + f[0] * sx, an.y + f[1], an.z + f[2]).sub(b.Hips.position).applyQuaternion(hi).sub(up.position);
      const fw = this.solve(this.limb[s + 'L'], tg, new THREE.Vector3(.12 * sx, .1, 1).applyQuaternion(hi).normalize());
      const want = _q.setFromEuler(_e.set(t[0], t[1] * sx, t[2] * sx, 'YXZ')).premultiply(hi);
      b[s + 'Foot'].quaternion.copy(fw).invert().multiply(want);
      b[s + 'ToeBase'].quaternion.setFromEuler(_e.set(-clamp(t[0], 0, 1) * .7, 0, 0));
    }
  }
  play(c, o = {}) { this.from = newPose(this.cur); this.act = { c, t: 0, sp: o.speed || 1, ev: 0, on: o.on || {}, hold: o.hold, fin: o.done, fade: o.fade ?? .07 }; return c.d / (o.speed || 1); }
  stop() { this.act = null; }
  update(dt, base) { // base: pose from idle / locomotion
    const out = this.pose; const a = this.act;
    if (a) {
      a.t += dt * a.sp; const c = a.c, t = Math.min(a.t, c.d);
      for (const ch of CH) {
        const k = c.tr[ch]; let val = base[ch], from = this.from[ch];
        if (!k) { const f = clamp(a.t / a.fade, 0, 1); for (let i = 0; i < 3; i++) out[ch][i] = lerp(from[i], val[i], f); continue; }
        let j = 0; while (j < k.length && k[j][0] <= t) j++;
        const p0 = j ? k[j - 1][1] : from, t0 = j ? k[j - 1][0] : 0;
        const end = j >= k.length, p1 = end ? (c.loop || a.hold ? k[k.length - 1][1] : val) : k[j][1], t1 = end ? c.d : k[j][0], ez = end ? EASE.s : k[j][2];
        const u = t1 > t0 ? ez(clamp((t - t0) / (t1 - t0), 0, 1)) : 1; for (let i = 0; i < 3; i++) out[ch][i] = lerp(p0[i], p1[i], u);
      }
      const ks = Object.keys(a.on).map(Number).sort((x, y) => x - y); while (a.ev < ks.length && a.t >= ks[a.ev]) a.on[ks[a.ev++]]();
      if (a.t >= c.d && this.act === a) { if (c.loop) { a.t = 0; this.from = newPose(out); } else if (!a.hold) { this.act = null; this.blend = 0; this.from = newPose(out); } if (a.fin) { const f = a.fin; a.fin = null; f(); } }
    } else { const k = 1 - Math.exp(-dt * 13); mixPose(out, this.cur, base, k); }
    for (const c of CH) for (let i = 0; i < 3; i++) this.cur[c][i] = out[c][i];
    // springs: whole-body squash and head wobble
    const s = Math.min(dt, .033); this.sqv += ((1 - this.sq) * 260 - this.sqv * 13) * s; this.sq += this.sqv * s; const q = clamp(this.sq, .22, 1.6);
    this.body.scale.set(1 / Math.sqrt(q), q, 1 / Math.sqrt(q));
    this.jigv.x += (-this.jig.x * 190 - this.jigv.x * 7) * s; this.jigv.y += (-this.jig.y * 190 - this.jigv.y * 7) * s; this.jig.addScaledVector(this.jigv, s);
    this.apply(out); this.moStep(dt); this.updateFace(dt);
    for (const m of this.mats) m.userData.flash.value = Math.max(0, m.userData.flash.value - dt * 7);
  }
  /** play an Adobe move. o: {from,to,speed,root:[x,z],fade,out,loop,hold,on:{time:fn},done} (times are clip seconds) */
  mo(c, o = {}) {
    const from = o.from || 0, to = Math.min(o.to ?? c.d, c.d), i = Math.round(from * c.fps) * 3; this.old = this.m && this.m.w > .5 ? { c: this.m.c, t: this.m.t, r: this.m.r, b: this.m.b } : null;
    this.m = { c, t: from, from, to, sp: o.speed || 1, w: this.old ? 1 : 0, x: this.old ? 1 : 0, fade: o.fade ?? .09, out: o.out ?? .16, loop: o.loop, hold: o.hold, on: Object.keys(o.on || {}).map(Number).sort((a, b) => a - b).map((k) => [k, o.on[k]]), done: o.done, r: o.root || [0, 0], b: [c.ps[i], c.ps[i + 2]] };
    return (to - from) / this.m.sp;
  }
  moStop() { if (this.m) { this.m.end = true; } }
  moStep(dt) {
    const m = this.m; if (!m) return; m.t += dt * m.sp;
    while (m.on.length && m.t >= m.on[0][0]) m.on.shift()[1]();
    if (this.m !== m) return this.moStep(0);
    if (m.t >= m.to) { if (m.loop) m.t = m.from + (m.t - m.to); else { m.t = m.to; if (!m.hold) m.end = true; if (m.done) { const f = m.done; m.done = null; f(); if (this.m !== m) return this.moStep(0); } } }
    if (m.x > 0) { m.x = Math.max(0, m.x - dt / Math.max(.04, m.fade)); if (this.old) applyClip(this, this.old.c, this.old.t, 1, this.old.r, this.old.b); applyClip(this, m.c, m.t, 1 - m.x * m.x * (3 - 2 * m.x), m.r, m.b); return; }
    m.w = m.end ? m.w - dt / m.out : Math.min(1, m.w + dt / m.fade); if (m.w <= 0) { this.m = null; return; }
    applyClip(this, m.c, m.t, m.w * m.w * (3 - 2 * m.w), m.r, m.b);
  }
  flash(k = .6) { for (const m of this.mats) m.userData.flash.value = k; }
  worldOf(bone, off = [0, 0, 0]) { return this.b[bone].localToWorld(v3(off)); }

  /* ---------- face ---------- */
  depth(x, y) { const f = this.face, u = clamp((x - f.x[0]) / (f.x[1] - f.x[0]) * (f.x[2] - 1), 0, f.x[2] - 1.001), v = clamp((y - f.y[0]) / (f.y[1] - f.y[0]) * (f.y[2] - 1), 0, f.y[2] - 1.001);
    const i = u | 0, j = v | 0, a = u - i, b = v - j, z = (k, l) => f.z[l * f.x[2] + k]; return lerp(lerp(z(i, j), z(i + 1, j), a), lerp(z(i, j + 1), z(i + 1, j + 1), a), b); }
  buildFace() {
    const F = this.F = new THREE.Group(), T = this.T; const c = v3(this.face.c).sub(this.rest.Head); F.position.copy(c); this.b.Head.add(F);
    const skin = new THREE.Color(T ? '#eba67c' : '#eba47a'), std = (col, r = .6) => new THREE.MeshStandardMaterial({ color: col, roughness: r });
    // decal sheet that follows the face: mouth, bruises, blush, plasters
    const W = this.face.x[2], H = this.face.y[2], f = this.face, pos = [], uv = [], ix = [];
    for (let j = 0; j < H; j++) for (let i = 0; i < W; i++) { const x = lerp(f.x[0], f.x[1], i / (W - 1)), y = lerp(f.y[0], f.y[1], j / (H - 1)); pos.push(x, y, f.z[j * W + i] + (T ? .0036 : .0022)); uv.push(i / (W - 1), j / (H - 1)); }
    for (let j = 0; j < H - 1; j++) for (let i = 0; i < W - 1; i++) { const a = j * W + i, zs = [f.z[a], f.z[a + 1], f.z[a + W], f.z[a + W + 1]]; if (Math.max(...zs) - Math.min(...zs) > .050) continue; ix.push(a, a + 1, a + W + 1, a, a + W + 1, a + W); }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setIndex(ix); g.computeVertexNormals();
    this.cv = document.createElement('canvas'); this.cv.width = 640; this.cv.height = 864; this.cx = this.cv.getContext('2d');
    this.tex = new THREE.CanvasTexture(this.cv); this.tex.colorSpace = THREE.SRGBColorSpace; this.tex.anisotropy = 4;
    this.sheet = new THREE.Mesh(g, new THREE.MeshStandardMaterial({ map: this.tex, transparent: true, roughness: .55, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2, depthWrite: false })); this.sheet.renderOrder = 2; F.add(this.sheet);
    // eyes
    this.eye = []; const [ex0, ey, ez, R, yaw = 0] = f.eye || [.0545, .0005, .1300, .048];
    for (const s of [1, -1]) {
      const e = new THREE.Group(); e.position.set(ex0 * s, ey, ez); e.rotation.y = s * yaw; F.add(e); const fwd = new THREE.Group(); fwd.rotation.y = -s * yaw; e.add(fwd);   // the socket is turned outwards, the gaze is not
      const ball = new THREE.Mesh(new THREE.SphereGeometry(R, 28, 20), std('#f7f4ef', .25)); e.add(ball);
      const look = new THREE.Group(); fwd.add(look); look.userData.in = -s * .02;
      const cap = (ang, mat, r) => { const geo = new THREE.SphereGeometry(R * r, 32, 10, 0, Math.PI * 2, 0, ang); geo.rotateX(Math.PI / 2); const p = geo.attributes.position, u = geo.attributes.uv, m = R * r * Math.sin(ang); for (let i = 0; i < p.count; i++) u.setXY(i, .5 + p.getX(i) / m / 2, .5 + p.getY(i) / m / 2); return new THREE.Mesh(geo, mat); };
      const iris = cap(T ? .46 : .43, new THREE.MeshStandardMaterial({ map: irisTex(T ? ['#94a0a9', '#5b6871', '#262e35'] : ['#7a4a2a', '#4a2a17', '#21120a']), roughness: .15, transparent: true }), 1.006); look.add(iris);
      const spiral = cap(.80, new THREE.MeshBasicMaterial({ map: spiralTex(), transparent: true }), 1.010); spiral.visible = false; fwd.add(spiral);
      const gl = new THREE.Mesh(new THREE.SphereGeometry(R * .085, 10, 10), new THREE.MeshBasicMaterial({ color: '#fff' })); gl.position.set(.0050 - s * .006, .0085, R * .985); fwd.add(gl);
      const lidm = std(skin, .6), half = new THREE.SphereGeometry(R * 1.022, 32, 14, 0, Math.PI * 2, 0, Math.PI / 2);
      const up = new THREE.Mesh(half, lidm), lo = new THREE.Mesh(half, lidm); lo.scale.y = -1; lidm.side = THREE.DoubleSide; e.add(up, lo);
      const lash = new THREE.Mesh(new THREE.TorusGeometry(R * 1.026, .0013, 6, 32, Math.PI), std('#2c1e1a')); lash.rotation.x = Math.PI / 2; up.add(lash);
      // lash line and soft lower rim sit on the sculpted lids
      const rim = (pts, r0, col, dz) => { const cu = new THREE.CatmullRomCurve3(pts.map((p) => new THREE.Vector3(p[0] * s, p[1], p[2] + dz))), tg = new THREE.TubeGeometry(cu, 30, r0, 6, false), p = tg.attributes.position, t3 = new THREE.Vector3(); for (let i = 0; i <= 30; i++) { const c0 = cu.getPointAt(i / 30), k = .30 + .70 * Math.sin(Math.PI * clamp(i / 30 * .8 + .16, 0, 1)); for (let j = 0; j <= 6; j++) { const n = i * 7 + j; t3.fromBufferAttribute(p, n).sub(c0).multiplyScalar(k).add(c0); p.setXYZ(n, t3.x, t3.y, t3.z); } } const m = new THREE.Mesh(tg, std(col, .7)); F.add(m); return m; };
      rim(f.lids[0], .0025, '#2a1b17', -.0010); rim(f.lids[1], .0012, T ? '#8a4a33' : '#874730', -.0008);
      e.traverse((o) => { if (o.isMesh) o.castShadow = false; });
      // brow
      const bg = new THREE.Group(); F.add(bg); const pts = []; const y0 = .040;
      const bx = [.022, .032, .044, .057, .070, .082, .093, .104, .113], by = T ? [.0315, .0335, .0360, .0382, .0398, .0402, .0385, .0320, .0235] : [.0320, .0345, .0370, .0392, .0405, .0405, .0385, .0320, .0240];
      for (let i = 0; i <= 8; i++) pts.push(new THREE.Vector3(bx[i] * s, by[i], this.depth(bx[i] * s, by[i]) + .0030));
      const mid = pts[4].clone(), cur = new THREE.CatmullRomCurve3(pts.map((p) => p.clone().sub(mid))), th = .0120; bg.position.copy(mid);
      const tg = new THREE.TubeGeometry(cur, 22, th, 8, false), p = tg.attributes.position, tmp = new THREE.Vector3();
      for (let i = 0; i <= 22; i++) { const c0 = cur.getPointAt(i / 22), k = Math.min(1, .86 + i / 22 * 1.2) * (i > 15 ? 1 - .82 * ((i - 15) / 7) ** 1.5 : 1); for (let j = 0; j <= 8; j++) { const n = i * 9 + j; tmp.fromBufferAttribute(p, n).sub(c0).multiplyScalar(k); tmp.z *= .55; tmp.add(c0); p.setXYZ(n, tmp.x, tmp.y, tmp.z); } }
      tg.computeVertexNormals(); const cp = new THREE.Mesh(new THREE.SphereGeometry(th * .86, 12, 10), std(T ? '#84695b' : '#796b63', .9)); cp.scale.set(.55, 1, .55); cp.position.copy(pts[0]).sub(mid); bg.add(cp); const bm = new THREE.Mesh(tg, std(T ? '#84695b' : '#796b63', .9)); bg.add(bm);
      this.eye.push({ s, e, look, iris, spiral, up, lo, lidm, bg, by: mid.y, gl, R });
    }
    // removable injuries
    this.lump = new THREE.Group(); const lp = new THREE.Mesh(new THREE.SphereGeometry(.044, 24, 18), std('#ee7d74', .35)); lp.scale.set(1, 1.35, 1); lp.position.y = .025; this.lump.add(lp);
    for (const a of [.7, -.7]) { const pl = new THREE.Mesh(new THREE.BoxGeometry(.018, .058, .006), std('#f3dfb6')); pl.position.set(0, .050, .040); pl.rotation.set(-.35, 0, a); this.lump.add(pl); }
    this.lump.position.set(-.060, .195, .075); this.lump.rotation.set(.35, 0, .3); this.lump.scale.setScalar(.001); F.add(this.lump); this.lumpT = 0; this.lumpS = 0; this.lumpV = 0;
    this.halo = new THREE.Group(); this.halo.position.y = .33; F.add(this.halo); const st = starGeo(.034);
    for (let i = 0; i < 6; i++) { const m = i % 3 === 2 ? birdMesh() : new THREE.Mesh(st, new THREE.MeshStandardMaterial({ color: '#ffd23d', emissive: '#ff9d00', emissiveIntensity: .6, roughness: .3 })); const a = i / 6 * Math.PI * 2; m.position.set(Math.cos(a) * .24, 0, Math.sin(a) * .24); m.userData.a = a; this.halo.add(m); } this.halo.visible = false;
    this.def = { open: 1, brow: 0, ang: 0, mo: T ? 0 : .11, mc: 1, mw: 1, gx: 0, gy: 0 };   // the resting face of the sheets
    this.ex = { ...this.def }; this.exT = { ...this.ex }; this.over = null;
    this.hurt = { bruise: [0, 0], cheek: 0, tooth: 0, dizzy: 0, tears: 0, cream: 0, wet: 0 }; this.bl = 1; this.tm = 0; this.key = '';
  }
  mood(o, hold = 0) { if (hold) { this.over = { ...o }; this.overT = hold; } else this.baseEx = o; }
  updateFace(dt) {
    this.tm += dt; if (this.over && (this.overT -= dt) <= 0) this.over = null;
    const want = { ...this.def, ...(this.baseEx || {}), ...(this.over || {}) }, k = 1 - Math.exp(-dt * 20); for (const c in this.ex) this.ex[c] = lerp(this.ex[c], want[c], k);
    this.bl -= dt; const blink = this.bl < 0 ? Math.min(1, Math.abs(this.bl + .07) / .07) : 1; if (this.bl < -.14) this.bl = 1.5 + Math.random() * 3.5;
    const E = this.ex, h = this.hurt, dz = h.dizzy > .5; if (this.dz !== dz) { this.dz = dz; for (const e of this.eye) { e.spiral.visible = dz; e.gl.visible = !dz; } this.halo.visible = dz; }
    if (dz) { this.halo.rotation.y += dt * 4.2; for (const c of this.halo.children) { c.position.y = Math.sin(this.tm * 6 + c.userData.a * 2) * .02; c.rotation.y += dt * 5; } }
    this.eye.forEach((e, i) => {
      const br = h.bruise[i], o = clamp(E.open * (dz ? 1 : blink) * (1 - br * .42), 0, 1.35);
      e.up.rotation.x = lerp(.36, -.62, clamp(o, 0, 1.2)); e.gl.visible = !dz && o > .3; e.lo.rotation.x = lerp(.34, .62, clamp(o * 1.4, 0, 1)) + Math.max(0, E.sq || 0) * -.1;
      e.up.rotation.z = -E.ang * .35 * e.s * -1; e.look.rotation.set(-E.gy * .5, E.gx * .55 + e.look.userData.in, 0); e.spiral.rotation.z -= dt * 7 * e.s;
      e.lidm.color.set(this.T ? '#eba67c' : '#eba47a').lerp(new THREE.Color('#7a3f8f'), br * .85);
      e.bg.position.y = e.by + E.brow * .017 - br * .002; e.bg.rotation.z = -E.ang * .42 * e.s;
    });
    this.lumpV += ((this.lumpT - this.lumpS) * 170 - this.lumpV * 9) * Math.min(dt, .03); this.lumpS += this.lumpV * Math.min(dt, .03); this.lump.scale.setScalar(Math.max(.001, this.lumpS));
    const wob = E.mc < -.6 && E.mo > .3 ? Math.round(this.tm * 12) % 4 : 0;
    const key = [E.mo, E.mc, E.mw].map((x) => Math.round(x * 24)).join() + wob + h.bruise.map((x) => Math.round(x * 8)).join() + Math.round(h.cheek * 8) + h.tooth + Math.round(h.cream * 10) + (h.tears ? Math.round(this.tm * 10) % 10 : '');
    if (key !== this.key) { this.key = key; this.drawFace(wob); }
  }
  drawFace(wob) {
    const g = this.cx, h = this.hurt, E = this.ex, T = this.T, f = this.face, W = 640, H = 864, S = W / .30, X = (x) => (x - f.x[0]) * S, Y = (y) => H - (y - f.y[0]) / (f.y[1] - f.y[0]) * H; g.clearRect(0, 0, W, H);
    const blob = (x, y, r, col, a, sy = 1, soft = .6) => { g.save(); g.translate(X(x), Y(y)); g.scale(1, sy); const q = g.createRadialGradient(0, 0, 0, 0, 0, r * S); q.addColorStop(0, col); q.addColorStop(soft, col); q.addColorStop(1, 'rgba(0,0,0,0)'); g.globalAlpha = a; g.fillStyle = q; g.beginPath(); g.arc(0, 0, r * S, 0, 7); g.fill(); g.restore(); };
    this.eye.forEach((e, i) => { const b = h.bruise[i]; if (b > .02) { blob(e.s * .060, -.004, .066, 'rgba(196,170,60,.5)', b * .8, .9); blob(e.s * .059, -.004, .057, 'rgba(110,48,140,.95)', b, .86); blob(e.s * .062, -.026, .032, 'rgba(60,24,92,.9)', b * .8, .6); } });
    if (h.bruise[0] + h.bruise[1] > .02) { g.save(); g.globalCompositeOperation = 'destination-out'; for (const s of [1, -1]) { g.beginPath(); f.lids[0].forEach((p, i) => g[i ? 'lineTo' : 'moveTo'](X(p[0] * s), Y(p[1]))); [...f.lids[1]].reverse().forEach((p) => g.lineTo(X(p[0] * s), Y(p[1]))); g.closePath(); g.fill(); } g.restore(); }
    if (h.cheek > .02) for (const s of [1, -1]) blob(s * .092, -.062, .042, 'rgba(235,60,60,.75)', h.cheek * (s > 0 ? .85 : .6), .85, .15);
    // faint creases, as on the sheets (the folds themselves are sculpted)
    g.lineCap = 'round'; g.strokeStyle = 'rgba(170,88,56,.20)'; g.lineWidth = 5; for (const s of [1, -1]) { g.beginPath(); if (T) { g.moveTo(X(s * .040), Y(-.053)); g.quadraticCurveTo(X(s * .060), Y(-.064), X(s * .070), Y(-.078)); } else { g.moveTo(X(s * .040), Y(-.051)); g.quadraticCurveTo(X(s * .072), Y(-.066), X(s * .079), Y(-.097)); } g.stroke(); }
    if (!T) { g.strokeStyle = 'rgba(170,88,56,.16)'; g.lineWidth = 4; for (const s of [1, -1]) for (const [a, l] of [[.42, .011], [.05, .013], [-.34, .011]]) { g.beginPath(); g.moveTo(X(s * .098), Y(.004 + a * .010)); g.lineTo(X(s * (.098 + Math.cos(a) * l)), Y(.004 + a * .010 + Math.sin(a) * l)); g.stroke(); } }
    g.strokeStyle = 'rgba(170,88,56,.20)'; g.lineWidth = 3.5; for (const s of [1, -1]) { g.beginPath(); g.moveTo(X(s * .010), Y(.034)); g.quadraticCurveTo(X(s * .006), Y(.046), X(s * .009), Y(.058)); g.stroke(); }
    // mouth
    const wide = clamp(E.mo * 2.2, 0, 1), my = T ? -.105 : -.1015, w = (T ? lerp(.072, .050, wide) : lerp(.063, .058, wide)) * E.mw * (1 - E.mo * .12), c = E.mc * (T ? .013 : .0125) * (1 - .35 * wide) * (E.mc < 0 ? 2.6 : 1), sad = clamp(-E.mc, 0, 1), o = Math.max(0, E.mo) * (T ? .038 : .046), jit = wob ? (wob - 1.5) * .0016 : 0;
    g.lineCap = 'round'; g.lineJoin = 'round';
    if (o > .003) {
      const yC = my + c, ct = (my + o * lerp(.45, .75, sad) - .25 * yC) / .75, cb = (my - o * lerp(1.05, .55, sad) - .25 * yC) / .75, kx = lerp(.55, .85, wide), tb = my - .0042 - o * .04 + sad * .013;
      const path = () => { g.beginPath(); g.moveTo(X(-w), Y(yC)); g.bezierCurveTo(X(-w * .5), Y(ct + jit), X(w * .5), Y(ct - jit), X(w), Y(yC)); g.bezierCurveTo(X(w * kx), Y(cb), X(-w * kx), Y(cb), X(-w), Y(yC)); g.closePath(); };
      path(); g.fillStyle = '#4a1216'; g.fill(); g.save(); g.clip();
      g.fillStyle = '#e2606b'; g.beginPath(); g.ellipse(X(0), Y(my - o * 1.15), w * S * .62, o * S * .55, 0, 0, 7); g.fill();
      g.fillStyle = '#f6f2e6'; g.beginPath(); g.roundRect(X(-w), Y(my + .030), w * 2 * S, (my + .030 - tb) * S, 10); g.fill();
      g.strokeStyle = 'rgba(120,90,80,.26)'; g.lineWidth = 2; for (let i = -4; i <= 4; i++) { g.beginPath(); g.moveTo(X(i * .0140 + .007), Y(my + .02)); g.lineTo(X(i * .0140 + .007), Y(tb)); g.stroke(); }
      if (h.tooth) { g.fillStyle = '#4a1216'; g.fillRect(X(.007), Y(my + .02), .0140 * S, .034 * S); }
      g.restore(); path(); g.strokeStyle = '#8c4030'; g.lineWidth = lerp(3.6, 4.5, wide); g.stroke(); for (const s of [1, -1]) { g.beginPath(); g.moveTo(X(s * (w - .003)), Y(yC - .002)); g.quadraticCurveTo(X(s * (w + .004)), Y(yC + .001 * (1 - 2 * sad)), X(s * (w + .005)), Y(yC + .007 * (1 - 2 * sad))); g.stroke(); }
    } else {
      g.beginPath(); g.moveTo(X(-w), Y(my + c)); g.quadraticCurveTo(X(0), Y(my - c), X(w), Y(my + c)); g.strokeStyle = '#5e2a1b'; g.lineWidth = 7; g.stroke(); for (const s of [1, -1]) { g.beginPath(); g.moveTo(X(s * w), Y(my + c)); g.quadraticCurveTo(X(s * (w + .005)), Y(my + c + .002 * (1 - 2 * sad)), X(s * (w + .005)), Y(my + c + .008 * (1 - 2 * sad))); g.lineWidth = 4; g.stroke(); }
    }
    if (h.tears) { const p = (this.tm * 10 | 0) % 10 / 10; g.lineWidth = 17; for (const s of [1, -1]) { g.strokeStyle = 'rgba(120,205,255,.75)'; g.beginPath(); g.moveTo(X(s * .064), Y(-.028)); g.quadraticCurveTo(X(s * .090), Y(-.07), X(s * .092), Y(-.18)); g.stroke(); g.fillStyle = 'rgba(235,250,255,.95)'; for (let i = 0; i < 3; i++) { const y = -.034 - ((p + i / 3) % 1) * .14; g.beginPath(); g.ellipse(X(s * (.070 + .021 * Math.min(1, (-.034 - y) / .05))), Y(y), 5, 11, 0, 0, 7); g.fill(); } } }
    if (h.cream > .02) { g.globalAlpha = Math.min(1, h.cream * 1.5); for (const [x, y, r] of CREAM) { g.fillStyle = '#e9dcc6'; g.beginPath(); g.arc(X(x), Y(y) + 5, r * S * (.6 + .4 * h.cream), 0, 7); g.fill(); g.fillStyle = '#fffaf0'; g.beginPath(); g.arc(X(x), Y(y), r * S * (.6 + .4 * h.cream), 0, 7); g.fill(); } g.globalAlpha = 1; }
    this.tex.needsUpdate = true;
  }
  /** t from 0 (fresh) to 1 (done for) */
  damage(t) { const h = this.hurt; h.cheek = clamp(t / .2, 0, 1); h.bruise = [clamp((t - .22) / .12, 0, 1), clamp((t - .72) / .12, 0, 1)]; this.lumpT = t > .38 ? clamp(.6 + t * .7, 0, 1.25) : 0; h.dizzy = t > .56 ? 1 : 0; h.tooth = t > .66 ? 1 : 0; }
  heal() { Object.assign(this.hurt, { bruise: [0, 0], cheek: 0, tooth: 0, dizzy: 0, tears: 0, cream: 0, wet: 0 }); this.lumpT = 0; }
}
const CREAM = []; for (let i = 0; i < 46; i++) { const a = i * 2.4, r = Math.sqrt(i / 46) * .118; CREAM.push([Math.cos(a) * r, Math.sin(a) * r - .03, .018 + (i * 7 % 5) * .003]); }

function irisTex([a, b, c]) { const k = document.createElement('canvas'); k.width = k.height = 128; const g = k.getContext('2d'), q = g.createRadialGradient(64, 64, 14, 64, 64, 62); q.addColorStop(0, a); q.addColorStop(.65, b); q.addColorStop(.92, c); q.addColorStop(1, c); g.fillStyle = q; g.beginPath(); g.arc(64, 64, 62, 0, 7); g.fill(); g.strokeStyle = 'rgba(255,255,255,.16)'; for (let i = 0; i < 40; i++) { const t = i / 40 * 6.283; g.beginPath(); g.moveTo(64 + Math.cos(t) * 28, 64 + Math.sin(t) * 28); g.lineTo(64 + Math.cos(t) * 54, 64 + Math.sin(t) * 54); g.stroke(); } g.fillStyle = '#0b0b0e'; g.beginPath(); g.arc(64, 64, 26, 0, 7); g.fill(); const t = new THREE.CanvasTexture(k); t.colorSpace = THREE.SRGBColorSpace; return t; }
function spiralTex() { const k = document.createElement('canvas'); k.width = k.height = 128; const g = k.getContext('2d'); g.fillStyle = '#fff'; g.beginPath(); g.arc(64, 64, 64, 0, 7); g.fill(); g.strokeStyle = '#2b2140'; g.lineWidth = 9; g.lineCap = 'round'; g.beginPath(); for (let i = 0; i < 130; i++) { const a = i / 130 * Math.PI * 6, r = i / 130 * 58; g.lineTo(64 + Math.cos(a) * r, 64 + Math.sin(a) * r); } g.stroke(); const t = new THREE.CanvasTexture(k); t.colorSpace = THREE.SRGBColorSpace; return t; }
export function starGeo(r) { const s = new THREE.Shape(); for (let i = 0; i < 10; i++) { const a = i / 10 * Math.PI * 2 + Math.PI / 2, q = i % 2 ? r * .48 : r; s[i ? 'lineTo' : 'moveTo'](Math.cos(a) * q, Math.sin(a) * q); } const g = new THREE.ExtrudeGeometry(s, { depth: r * .25, bevelSize: r * .12, bevelThickness: r * .12, bevelSegments: 2 }); g.center(); return g; }
function birdMesh() { const g = new THREE.Group(), m = (c) => new THREE.MeshStandardMaterial({ color: c, roughness: .6 }); const b = new THREE.Mesh(new THREE.SphereGeometry(.026, 14, 12), m('#6fd0ff')); b.scale.set(1, .9, 1.25); const n = new THREE.Mesh(new THREE.ConeGeometry(.009, .022, 8), m('#ff9d2e')); n.rotation.x = Math.PI / 2; n.position.z = .04; const w = new THREE.Mesh(new THREE.BoxGeometry(.075, .004, .022), m('#3fa9e8')); w.position.y = .01; g.add(b, n, w); return g; }
