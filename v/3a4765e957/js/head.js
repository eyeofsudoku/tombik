// The approved T and M heads: textured skin with a real mouth, eyes, lids and brows. Mixed into Character in char.js.
import * as THREE from 'three';
const clamp = (x, a, b) => Math.min(b, Math.max(a, x)), lerp = (a, b, t) => a + (b - a) * t;

/** textured head material with the same hit flash and soft rim as the clothes */
export function dressHead(o, T) {
  const src = o.material, name = src.name.replace('head_', ''), m = new THREE.MeshStandardMaterial({ map: src.map, color: src.color, roughness: src.roughness }); m.name0 = name; m.userData.flash = { value: 0 };
  if (m.map) m.map.anisotropy = 4;
  m.onBeforeCompile = (s) => { s.uniforms.uFlash = m.userData.flash;
    s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nuniform float uFlash;')
      .replace('#include <opaque_fragment>', `float rim=pow(1.-clamp(dot(normalize(vViewPosition),normal),0.,1.),3.); outgoingLight+=rim*vec3(.045,.045,.048);${name === 'skin' ? ' outgoingLight+=diffuseColor.rgb*vec3(.10,.055,.03);' : ''} outgoingLight=mix(outgoingLight,vec3(1.),uFlash);\n#include <opaque_fragment>`); };
  m.customProgramCacheKey = () => 'head' + (name === 'skin'); return m;
}

export const HEAD = {
  buildFace() {
    const T = this.T, f = this.face, H = this.hm, F = this.F = new THREE.Group(); F.position.set(...f.c).sub(this.rest.Head); this.b.Head.add(F);
    const std = (c, r = .6) => new THREE.MeshStandardMaterial({ color: c, roughness: r });
    this.morphed = [H.skin, H.teeth, H.tongue, H.decal];
    // sheet for bruises, blush, tears and cream; it lies on the face and moves with the mouth
    this.cv = document.createElement('canvas'); this.cv.width = 640; this.cv.height = 864; this.cx = this.cv.getContext('2d');
    this.tex = new THREE.CanvasTexture(this.cv); this.tex.colorSpace = THREE.SRGBColorSpace; this.tex.anisotropy = 4; this.sheet = H.decal;
    H.decal.material = new THREE.MeshStandardMaterial({ map: this.tex, transparent: true, roughness: .55, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2, depthWrite: false }); H.decal.renderOrder = 2; H.decal.castShadow = H.decal.receiveShadow = false;
    // the gap where a tooth used to be
    this.gap = new THREE.Mesh(new THREE.BoxGeometry(.0115, .024, .0016), std('#3a0d10')); { const p = H.teeth.geometry.attributes.position, v = new THREE.Vector3(); let best = 9, at = new THREE.Vector3(); for (let i = 0; i < p.count; i++) { v.fromBufferAttribute(p, i); const e = Math.abs(v.x - .0165) + Math.abs(H.teeth.geometry.attributes.uv.getY(i) - .62) * .02; if (e < best) { best = e; at.copy(v); } } this.gap.position.copy(at); this.gap.position.z += .0008; this.gap.rotation.y = .14; H.teeth.add(this.gap); this.gap.visible = false; }
    this.eye = []; const [ex, ey, ez, R] = f.eye, skin = new THREE.Color(T ? '#ef9f70' : '#ea9767');
    for (const s of [1, -1]) {
      const ball = s > 0 ? H.eyeL : H.eyeR, e = new THREE.Group(); e.position.set(ex * s, ey, ez); F.add(e);
      const sg = ball.geometry.clone(), uv = sg.attributes.uv; for (let i = 0; i < uv.count; i++) uv.setXY(i, .5 + (uv.getX(i) - .5 - s * .06) * 1.7, .5 + (uv.getY(i) - .5) * 1.7);
      const spiral = new THREE.Mesh(sg, new THREE.MeshBasicMaterial({ map: spiralTex() })); spiral.scale.setScalar(1.006); spiral.visible = false; e.add(spiral); spiral.material.map.center.set(.5, .5);
      const lidm = std(skin, .6); lidm.side = THREE.DoubleSide; const half = new THREE.SphereGeometry(R * 1.022, 48, 16, 0, Math.PI * 2, 0, Math.PI / 2), up = new THREE.Mesh(half, lidm), lo = new THREE.Mesh(half, lidm); lo.scale.y = -1; e.add(up, lo);
      const lash = new THREE.Mesh(new THREE.TorusGeometry(R * 1.026, .0016, 6, 48, Math.PI), std('#2c1e1a')); lash.rotation.x = Math.PI / 2; up.add(lash);
      const bg = s > 0 ? H.browL : H.browR; this.eye.push({ s, e, ball, spiral, up, lo, lash, lidm, bg, b0: bg.position.clone() });
    }
    this.lump = new THREE.Group(); const lp = new THREE.Mesh(new THREE.SphereGeometry(.044, 24, 18), std('#ee7d74', .35)); lp.scale.set(1, 1.35, 1); lp.position.y = .025; this.lump.add(lp);
    for (const a of [.7, -.7]) { const pl = new THREE.Mesh(new THREE.BoxGeometry(.018, .058, .006), std('#f3dfb6')); pl.position.set(0, .050, .040); pl.rotation.set(-.35, 0, a); this.lump.add(pl); }
    this.lump.position.set(-.060, .186, .070); this.lump.rotation.set(.35, 0, .3); this.lump.scale.setScalar(.001); F.add(this.lump); this.lumpT = 0; this.lumpS = 0; this.lumpV = 0;
    this.halo = new THREE.Group(); this.halo.position.y = .33; F.add(this.halo); const st = starGeo(.034);
    for (let i = 0; i < 6; i++) { const m = i % 3 === 2 ? birdMesh() : new THREE.Mesh(st, new THREE.MeshStandardMaterial({ color: '#ffd23d', emissive: '#ff9d00', emissiveIntensity: .6, roughness: .3 })); const a = i / 6 * Math.PI * 2; m.position.set(Math.cos(a) * .24, 0, Math.sin(a) * .24); m.userData.a = a; this.halo.add(m); } this.halo.visible = false;
    this.def = { open: 1, brow: 0, ang: 0, mo: 0, mc: 1, mw: 1, gx: 0, gy: 0 };   // all zero morphs: exactly the face on the sheets
    this.ex = { ...this.def }; this.over = null;
    this.hurt = { bruise: [0, 0], cheek: 0, tooth: 0, dizzy: 0, tears: 0, cream: 0, wet: 0 }; this.bl = 1; this.tm = 0; this.key = '';
  },
  mood(o, hold = 0) { if (hold) { this.over = { ...o }; this.overT = hold; } else this.baseEx = o; },
  updateFace(dt) {
    this.tm += dt; if (this.over && (this.overT -= dt) <= 0) this.over = null;
    const want = { ...this.def, ...(this.baseEx || {}), ...(this.over || {}) }, k = 1 - Math.exp(-dt * 20); for (const c in this.ex) this.ex[c] = lerp(this.ex[c], want[c], c === "mo" ? 1 - Math.exp(-dt * 30) : k);
    this.bl -= dt; const blink = this.bl < 0 ? Math.min(1, Math.abs(this.bl + .07) / .07) : 1; if (this.bl < -.14) this.bl = 1.5 + Math.random() * 3.5;
    const E = this.ex, h = this.hurt, dz = h.dizzy > .5; if (this.dz !== dz) { this.dz = dz; for (const e of this.eye) { e.spiral.visible = dz; e.ball.visible = !dz; } this.halo.visible = dz; }
    if (dz) { this.halo.rotation.y += dt * 4.2; for (const c of this.halo.children) { c.position.y = Math.sin(this.tm * 6 + c.userData.a * 2) * .02; c.rotation.y += dt * 5; } }
    // mouth: jaw, frown and pucker; a crying mouth wobbles
    const sob = E.mc < -.6 && E.mo > .3 ? Math.sin(this.tm * 26) * .05 : 0, jaw = clamp((E.mo - .05) * 1.0 + sob, 0, 1.15), sad = clamp((1 - E.mc) / 2, 0, 1), puck = clamp((1 - E.mw) * 1.6 + jaw * .22, -.4, 1);
    for (const m of this.morphed) { const w = m.morphTargetInfluences, d = m.morphTargetDictionary; w[d.JawOpen] = jaw; w[d.Frown] = sad; w[d.Pucker] = puck; }
    this.gap.visible = !!h.tooth; this.gap.position.y = (this.gap.userData.y ??= this.gap.position.y) - (this.T ? .0082 : .0025) * Math.min(1, jaw) + .006 * sad;
    this.eye.forEach((e, i) => {
      const br = h.bruise[i], o = clamp(E.open * (dz ? 1 : blink) * (1 - br * .42), 0, 1.35), y = clamp(o, 0, 1);
      e.up.rotation.x = lerp(.25, -.50, y); e.lo.rotation.x = lerp(.20, .52, y); e.lash.visible = y < .93; e.up.rotation.z = E.ang * .12 * e.s * (1 - y);
      e.ball.rotation.set(-E.gy * .22, E.gx * .24, 0); e.spiral.material.map.rotation -= dt * 7 * e.s;
      e.lidm.color.set(this.T ? '#ef9f70' : '#ea9767').lerp(new THREE.Color('#7a3f8f'), br * .85);
      const up = E.brow * .015 - br * .002; e.bg.position.set(e.b0.x, e.b0.y + up, e.b0.z - Math.max(0, up) * .25 + Math.abs(E.ang) * .001); e.bg.rotation.z = E.ang * -.34 * e.s;
    });
    this.lumpV += ((this.lumpT - this.lumpS) * 170 - this.lumpV * 9) * Math.min(dt, .03); this.lumpS += this.lumpV * Math.min(dt, .03); this.lump.scale.setScalar(Math.max(.001, this.lumpS));
    const key = h.bruise.map((x) => Math.round(x * 8)).join() + Math.round(h.cheek * 8) + '|' + Math.round(h.cream * 10) + (h.tears ? '|' + Math.round(this.tm * 10) % 10 : '');
    if (key !== this.key) { this.key = key; this.drawFace(); }
  },
  drawFace() {
    const g = this.cx, h = this.hurt, f = this.face, W = 640, H = 864, S = W / .30, X = (x) => (x - f.x[0]) * S, Y = (y) => H - (y - f.y[0]) / (f.y[1] - f.y[0]) * H; g.clearRect(0, 0, W, H);
    const blob = (x, y, r, col, a, sy = 1, soft = .6) => { g.save(); g.translate(X(x), Y(y)); g.scale(1, sy); const q = g.createRadialGradient(0, 0, 0, 0, 0, r * S); q.addColorStop(0, col); q.addColorStop(soft, col); q.addColorStop(1, 'rgba(0,0,0,0)'); g.globalAlpha = a; g.fillStyle = q; g.beginPath(); g.arc(0, 0, r * S, 0, 7); g.fill(); g.restore(); };
    this.eye.forEach((e, i) => { const b = h.bruise[i]; if (b > .02) { blob(e.s * .060, -.006, .062, 'rgba(196,170,60,.5)', b * .8, .85); blob(e.s * .060, -.005, .052, 'rgba(110,48,140,.92)', b, .80); blob(e.s * .060, -.026, .030, 'rgba(60,24,92,.85)', b * .8, .5); } });
    if (h.bruise[0] + h.bruise[1] > .02) { g.save(); g.globalCompositeOperation = 'destination-out'; for (const s of [1, -1]) { g.beginPath(); f.lid.forEach((p, i) => g[i ? 'lineTo' : 'moveTo'](X(p[0] * s), Y(p[1]))); g.closePath(); g.fill(); } g.restore(); }
    if (h.cheek > .02) for (const s of [1, -1]) blob(s * .084, -.052, .036, 'rgba(235,60,60,.70)', h.cheek * (s > 0 ? .85 : .6), .85, .15);
    g.lineCap = 'round'; const wet = h.tears, p = (this.tm * 10 | 0) % 10 / 10;
    if (wet) { g.lineWidth = 17; for (const s of [1, -1]) { g.strokeStyle = 'rgba(120,205,255,.75)'; g.beginPath(); g.moveTo(X(s * .066), Y(-.020)); g.quadraticCurveTo(X(s * .086), Y(-.06), X(s * .090), Y(-.165)); g.stroke(); g.fillStyle = 'rgba(235,250,255,.95)'; for (let i = 0; i < 3; i++) { const y = -.026 - ((p + i / 3) % 1) * .13; g.beginPath(); g.ellipse(X(s * (.069 + .019 * Math.min(1, (-.026 - y) / .05))), Y(y), 5, 11, 0, 0, 7); g.fill(); } } }
    if (h.cream > .02) { g.globalAlpha = Math.min(1, h.cream * 1.5); for (const [x, y, r] of CREAM) { g.fillStyle = '#e9dcc6'; g.beginPath(); g.arc(X(x), Y(y) + 5, r * S * (.6 + .4 * h.cream), 0, 7); g.fill(); g.fillStyle = '#fffaf0'; g.beginPath(); g.arc(X(x), Y(y), r * S * (.6 + .4 * h.cream), 0, 7); g.fill(); } g.globalAlpha = 1; }
    this.tex.needsUpdate = true;
  },
};

const CREAM = []; for (let i = 0; i < 46; i++) { const a = i * 2.4, r = Math.sqrt(i / 46) * .118; CREAM.push([Math.cos(a) * r, Math.sin(a) * r - .03, .018 + (i * 7 % 5) * .003]); }

function spiralTex() { const k = document.createElement('canvas'); k.width = k.height = 128; const g = k.getContext('2d'); g.fillStyle = '#fff'; g.beginPath(); g.arc(64, 64, 64, 0, 7); g.fill(); g.strokeStyle = '#2b2140'; g.lineWidth = 9; g.lineCap = 'round'; g.beginPath(); for (let i = 0; i < 130; i++) { const a = i / 130 * Math.PI * 6, r = i / 130 * 58; g.lineTo(64 + Math.cos(a) * r, 64 + Math.sin(a) * r); } g.stroke(); const t = new THREE.CanvasTexture(k); t.colorSpace = THREE.SRGBColorSpace; return t; }
export function starGeo(r) { const s = new THREE.Shape(); for (let i = 0; i < 10; i++) { const a = i / 10 * Math.PI * 2 + Math.PI / 2, q = i % 2 ? r * .48 : r; s[i ? 'lineTo' : 'moveTo'](Math.cos(a) * q, Math.sin(a) * q); } const g = new THREE.ExtrudeGeometry(s, { depth: r * .25, bevelSize: r * .12, bevelThickness: r * .12, bevelSegments: 2 }); g.center(); return g; }
function birdMesh() { const g = new THREE.Group(), m = (c) => new THREE.MeshStandardMaterial({ color: c, roughness: .6 }); const b = new THREE.Mesh(new THREE.SphereGeometry(.026, 14, 12), m('#6fd0ff')); b.scale.set(1, .9, 1.25); const n = new THREE.Mesh(new THREE.ConeGeometry(.009, .022, 8), m('#ff9d2e')); n.rotation.x = Math.PI / 2; n.position.z = .04; const w = new THREE.Mesh(new THREE.BoxGeometry(.075, .004, .022), m('#3fa9e8')); w.position.y = .01; g.add(b, n, w); return g; }
