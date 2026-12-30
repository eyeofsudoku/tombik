// Loads a sculpted character, gives it cloth/hair shading, a drawn face and an IK rig.
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';

import { applyClip } from './mocap.js';
import { HEAD, dressHead, starGeo } from './head.js';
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

/** Tombik's hair mesh has a hidden strip that hangs down inside the neck and swung out through the collar when he leaned back: drop it */
function trimHair(g, low = .06) {
  const p = g.attributes.position, I = g.index.array, out = [];
  for (let i = 0; i < I.length; i += 3) if (Math.min(p.getY(I[i]), p.getY(I[i + 1]), p.getY(I[i + 2])) > low) out.push(I[i], I[i + 1], I[i + 2]);
  if (out.length < I.length) g.setIndex(out);
}

class Character {
  constructor(gltf, who) {
    this.who = who; this.T = who === 'T';
    this.root = new THREE.Group(); this.body = new THREE.Group(); this.root.add(this.body); this.body.add(gltf.scene);
    this.face = gltf.scene.userData.face; this.b = {}; this.parts = {}; this.mats = []; this.hm = {};
    
    gltf.scene.traverse((o) => {
      if (o.isBone) this.b[o.name.replace('mixamorig', '')] = o;
      if (o.isMesh && /^head_/.test(o.material.name)) { this.hm[o.name] = o; if (o.name === 'hair') trimHair(o.geometry); o.material = dressHead(o, this.T); this.mats.push(o.material); o.castShadow = o.receiveShadow = !/^(eye|teeth|tongue)/.test(o.name); o.frustumCulled = false; this.parts[o.name] = o; return; }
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
    // inner collar: keeps bare neck from showing through the gap under the hood
    const ic = new THREE.Mesh(new THREE.CylinderGeometry(.097, .118, .135, 32, 1, true), new THREE.MeshStandardMaterial({ color: this.T ? '#16243d' : '#26251f', roughness: .95, side: THREE.DoubleSide }));
    ic.position.set(0, 1.168, -.01).sub(this.rest.Spine2); ic.receiveShadow = true; ic.frustumCulled = false; this.b.Spine2.add(ic);
    this.limb = {};
    for (const s of ['Left', 'Right']) {
      this.limb[s + 'A'] = this.mkLimb(s + 'Arm', s + 'ForeArm', s + 'Hand', new THREE.Vector3(0, 0, -1));
      this.limb[s + 'L'] = this.mkLimb(s + 'UpLeg', s + 'Leg', s + 'Foot', new THREE.Vector3(0, 0, 1));
    }
    this.seat = 0; this.tap = 0;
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
    this.apply(out); this.moStep(dt); if (this.seat > .01) this.sit(dt); this.updateFace(dt);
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
  /** sitting: hips on the cushion, both shoes flat on the carpet in front of the armchair, whatever the clip's own chair was like */
  sit(dt) {
    const b = this.b, w = this.seat, hp = b.Hips.position; this.tap += dt;
    hp.y += (.485 + clamp(hp.y - .44, -.05, .05) * .3 - hp.y) * w; hp.z += (0 - hp.z) * w;
    const hi = b.Hips.quaternion.clone().invert(), q = new THREE.Quaternion();
    for (const [s, sx] of [['Left', 1], ['Right', -1]]) {
      const up = b[s + 'UpLeg'], leg = b[s + 'Leg'], ft = b[s + 'Foot'], toe = b[s + 'ToeBase'], old = [up, leg, ft, toe].map((o) => o.quaternion.clone());
      const beat = s === 'Right' ? Math.max(0, Math.sin(this.tap * 8)) * .22 : 0;
      const tg = new THREE.Vector3(.185 * sx, .112 + beat * .09, .33 + (s === 'Left' ? .03 : 0)).sub(hp).applyQuaternion(hi).sub(up.position);
      const fw = this.solve(this.limb[s + 'L'], tg, new THREE.Vector3(.18 * sx, .5, 1).applyQuaternion(hi).normalize());
      ft.quaternion.copy(fw).invert().multiply(q.setFromEuler(_e.set(-beat, .28 * sx, 0, 'YXZ')).premultiply(hi)); toe.quaternion.identity();
      [up, leg, ft, toe].forEach((o, i) => { q.copy(o.quaternion); o.quaternion.copy(old[i]).slerp(q, w); });
    }
  }
  flash(k = .6) { for (const m of this.mats) m.userData.flash.value = k; }
  worldOf(bone, off = [0, 0, 0]) { return this.b[bone].localToWorld(v3(off)); }

  /* the face (buildFace, updateFace, mood, drawing) lives in head.js */
  /** t from 0 (fresh) to 1 (done for) */
  damage(t) { const h = this.hurt; h.cheek = clamp(t / .2, 0, 1); h.bruise = [clamp((t - .22) / .12, 0, 1), clamp((t - .72) / .12, 0, 1)]; this.lumpT = t > .38 ? clamp(.6 + t * .7, 0, 1.25) : 0; h.dizzy = t > .56 ? 1 : 0; h.tooth = t > .66 ? 1 : 0; }
  heal() { Object.assign(this.hurt, { bruise: [0, 0], cheek: 0, tooth: 0, dizzy: 0, tears: 0, cream: 0, wet: 0 }); this.lumpT = 0; }
}
Object.assign(Character.prototype, HEAD);
export { starGeo };
