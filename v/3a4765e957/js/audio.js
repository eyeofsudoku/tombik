// Effects and music are synthesised; M's voice is recorded (data/voice.js).
let ac, out, comp, musicBus, noiseBuf, spot, dry, ears, dst, muted = false, next = 0, step = 0, heat = 0, playing = false;
export function initAudio() {
  if (ac) { ac.resume(); return; }
  try { ac = new (window.AudioContext || window.webkitAudioContext)(); } catch { return; }
  comp = ac.createDynamicsCompressor(); comp.threshold.value = -14; out = ac.createGain(); out.gain.value = muted ? 0 : .9; out.connect(comp).connect(ac.destination);
  musicBus = ac.createGain(); musicBus.gain.value = .30; musicBus.connect(out);
  // Bully's place in the room: a 3D position plus the echo of a small office
  spot = ac.createPanner(); spot.panningModel = 'HRTF'; spot.distanceModel = 'inverse'; spot.refDistance = 3.2; spot.rolloffFactor = 1.3; dry = ac.createGain(); dry.connect(spot); spot.connect(out);
  const ir = ac.createBuffer(2, ac.sampleRate * .55 | 0, ac.sampleRate); for (let c = 0; c < 2; c++) { const q = ir.getChannelData(c); let lp = 0; for (let i = 0; i < q.length; i++) { const t = i / ac.sampleRate; lp += ((Math.random() * 2 - 1) - lp) * (.55 - t * .7); q[i] = lp * Math.exp(-t * 11); } for (const [t, g] of [[.011, .7], [.017, .55], [.026, .45], [.037, .3]]) q[(t + c * .0023) * ac.sampleRate | 0] += g; }
  const room = ac.createConvolver(), wet = ac.createGain(); room.buffer = ir; wet.gain.value = .5; spot.connect(room).connect(wet).connect(out); ears = ac.createAnalyser(); ears.fftSize = 512; ears.level = new Float32Array(512); dst = out;
  loadVoice();
  noiseBuf = ac.createBuffer(1, ac.sampleRate * 2, ac.sampleRate); const d = noiseBuf.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
}
export const setMuted = (m) => { muted = m; if (out) out.gain.setTargetAtTime(m ? 0 : .9, ac.currentTime, .02); };
export const isMuted = () => muted;
export const setHeat = (h) => { heat = h; };
export const setMusic = (p) => { playing = p; if (ac) next = Math.max(next, ac.currentTime + .05); };

function tone(f0, f1, d, { type = 'sine', v = .3, t = 0, a = .004, bus = dst, curve = 'exp' } = {}) {
  if (!ac) return; const s = ac.currentTime + t, o = ac.createOscillator(), g = ac.createGain(); o.type = type; o.frequency.setValueAtTime(f0, s); o.frequency.exponentialRampToValueAtTime(Math.max(20, f1), s + d);
  g.gain.setValueAtTime(.0001, s); g.gain.linearRampToValueAtTime(v, s + a); g.gain[curve === 'lin' ? 'linearRampToValueAtTime' : 'exponentialRampToValueAtTime'](.0005, s + d); o.connect(g).connect(bus); o.start(s); o.stop(s + d + .03); return o;
}
function noise(d, f, { q = 1, v = .4, t = 0, type = 'bandpass', f1 = f, a = .002, bus = dst } = {}) {
  if (!ac) return; const s = ac.currentTime + t, n = ac.createBufferSource(), b = ac.createBiquadFilter(), g = ac.createGain(); n.buffer = noiseBuf; b.type = type; b.Q.value = q; b.frequency.setValueAtTime(f, s); b.frequency.exponentialRampToValueAtTime(f1, s + d);
  g.gain.setValueAtTime(.0001, s); g.gain.linearRampToValueAtTime(v, s + a); g.gain.exponentialRampToValueAtTime(.0005, s + d); n.connect(b).connect(g).connect(bus); n.start(s, Math.random()); n.stop(s + d + .03);
}
const r = (a, b) => a + Math.random() * (b - a);
export const sfx = {
  whoosh: () => noise(.2, 500, { f1: 1900, v: .22, a: .07, q: 1.4 }),
  thud: () => { tone(r(150, 180), 48, .2, { v: .6 }); noise(.07, 900, { v: .35 }); },
  slap: () => { noise(.09, r(1500, 2100), { v: .9, q: .7 }); tone(320, 120, .07, { v: .3, type: 'triangle' }); },
  wood: () => { tone(r(620, 700), 420, .09, { v: .55, type: 'triangle' }); tone(170, 70, .14, { v: .5 }); noise(.03, 2600, { v: .4 }); },
  bong: () => { for (const [k, v] of [[1, .4], [2.76, .22], [5.4, .12], [8.9, .06]]) tone(r(295, 310) * k, 290 * k, 1.2 / Math.sqrt(k), { v }); noise(.03, 3500, { v: .5 }); },
  squeak: () => { const b = r(820, 1000); tone(b, b * 1.7, .09, { v: .22, type: 'square' }); tone(b * 1.6, b * .8, .16, { v: .2, type: 'square', t: .09 }); },
  chicken: () => { const b = r(700, 900); tone(b, b * 1.5, .12, { v: .2, type: 'sawtooth' }); tone(b * 1.5, b * .9, .3, { v: .18, type: 'sawtooth', t: .12 }); noise(.05, 1500, { v: .4 }); },
  wet: () => { noise(.16, 700, { v: .8, f1: 280, q: 2 }); noise(.09, 2400, { v: .4, t: .02 }); tone(240, 90, .12, { v: .3 }); },
  splash: () => { noise(.5, 1500, { v: .7, f1: 420, q: .7 }); for (let i = 0; i < 6; i++) tone(r(500, 1100), r(1200, 1900), .07, { v: .08, t: r(.03, .35) }); tone(300, 70, .13, { v: .5 }); },
  pillow: () => { noise(.18, 420, { v: .8, q: .6 }); tone(120, 60, .15, { v: .4 }); },
  keys: () => { for (let i = 0; i < 9; i++) noise(.025, r(2200, 5200), { v: .4, t: i * .022 + r(0, .01), q: 4 }); tone(200, 70, .12, { v: .4 }); },
  splat: () => { noise(.26, 900, { v: .8, f1: 220, q: 1.2 }); tone(190, 60, .2, { v: .4 }); },
  boing: () => { if (!ac) return; const s = ac.currentTime, o = tone(190, 150, .6, { v: .25, type: 'triangle' }), l = ac.createOscillator(), g = ac.createGain(); l.frequency.setValueAtTime(22, s); l.frequency.linearRampToValueAtTime(9, s + .6); g.gain.value = 75; l.connect(g).connect(o.frequency); l.start(); l.stop(s + .6); },
  quack: () => { for (const t of [0, .17]) { tone(420, 300, .14, { v: .26, type: 'sawtooth', t }); tone(1050, 800, .12, { v: .12, type: 'square', t }); } },
  boom: () => { tone(110, 26, .8, { v: .9 }); noise(.6, 260, { v: .9, type: 'lowpass', f1: 60 }); },
  charge: (d = .9) => { tone(140, 900, d, { v: .13, type: 'sawtooth', a: d * .8, curve: 'lin' }); tone(283, 1810, d, { v: .1, type: 'triangle', a: d * .8, curve: 'lin' }); noise(d, 400, { f1: 5000, v: .15, a: d * .85 }); },
  wind: (d = 2) => { noise(d, 260, { f1: 900, v: .7, a: d * .4, q: 1.8 }); },
  pop: (n = 0) => tone(520 * 2 ** ([0, 2, 4, 7, 9][n % 5] / 12), 1200, .08, { v: .2 }),
  milestone: (n) => { const base = 392 * 2 ** (Math.min(n, 9) / 12); [0, 4, 7, 12, 16].forEach((s, i) => { const f = base * 2 ** (s / 12); tone(f, f, .5, { v: .19, t: i * .065, type: 'triangle' }); tone(f * 2, f * 2, .35, { v: .08, t: i * .065 }); }); for (let i = 0; i < 9; i++) tone(r(2200, 4600), r(2400, 5000), .16, { v: .04, t: .25 + i * .04 }); noise(.5, 5000, { v: .12, t: .2, f1: 9000 }); },
  ready: () => { [0, 5, 9, 12, 17, 21, 24].forEach((s, i) => tone(330 * 2 ** (s / 12), 330 * 2 ** (s / 12), .4, { v: .16, t: i * .06, type: 'square' })); },
  pick: () => { tone(660, 990, .09, { v: .16, type: 'triangle' }); },
  step: () => noise(.05, 240, { v: .10, q: .8 }),
  win: () => { [[0, 0], [0, .14], [0, .28], [5, .42], [4, .70], [5, .84], [9, .98], [12, 1.26]].forEach(([s, t]) => { for (const k of [0, 4, 7]) tone(349 * 2 ** ((s + k) / 12), 349 * 2 ** ((s + k) / 12), t > 1.2 ? .9 : .2, { v: .1, t, type: 'sawtooth' }); }); for (let i = 0; i < 26; i++) noise(.09, r(900, 2200), { v: .13, t: 1.2 + i * .05 + r(0, .04) }); },
  pour: () => { for (let i = 0; i < 5; i++) tone(r(180, 260), r(400, 600), .12, { v: .06, t: i * .15 }); },
};

/* M's recorded voice: one mouth, so a new line cuts the old one off */
const bank = {}, last = {}; let cur = null, loading = false;
async function loadVoice() {
  if (loading) return; loading = true;
  try { const v = (await import('../data/voice.js')).default; for (const k in v) bank[k] = await Promise.all(v[k].map((b) => ac.decodeAudioData(Uint8Array.from(atob(b), (c) => c.charCodeAt(0)).buffer))); } catch (e) { console.error(e); }
}
export function hush(d = .04) { if (cur) { cur.g.gain.setTargetAtTime(0, ac.currentTime, d); cur.s.stop(ac.currentTime + d * 6); cur = null; } if (musicBus) musicBus.gain.setTargetAtTime(.3, ac.currentTime, .3); }
export function voice(k, { v = 1, rate = 1, duck = false } = {}) {
  const l = bank[k]; if (!ac || !l) return 0; hush(.012); let i = Math.floor(Math.random() * l.length); if (l.length > 1 && i === last[k]) i = (i + 1) % l.length; last[k] = i;
  const s = ac.createBufferSource(), g = ac.createGain(); s.buffer = l[i]; s.playbackRate.value = rate; g.gain.value = v; s.connect(g).connect(dry); g.connect(ears); s.start(); const d = s.buffer.duration / rate, me = cur = { s, g, t: ac.currentTime, d, k };
  if (duck) musicBus.gain.setTargetAtTime(.1, ac.currentTime, .08); s.onended = () => { if (cur === me) { cur = null; musicBus.gain.setTargetAtTime(.3, ac.currentTime, .4); } }; return d;
}
/** where Bully's head is, seen from the camera; sideways is stretched so it is easy to hear */
export function place(x, y, z) { if (!spot) return; const t = ac.currentTime, P = [x * 2.4, y, z]; ['positionX', 'positionY', 'positionZ'].forEach((k, i) => spot[k] ? spot[k].setTargetAtTime(P[i], t, .025) : 0); if (!spot.positionX) spot.setPosition(...P); }
/** play effects from Bully's place instead of the middle */
export function here(fn) { if (!ac) return; dst = dry; try { fn(); } finally { dst = out; } }
/** how far the voice opens the mouth, 0 to 1 */
export function loud() { if (!cur || !ears) return 0; ears.getFloatTimeDomainData(ears.level); let e = 0; for (const v of ears.level) e += v * v; return Math.min(1, Math.sqrt(e / 512) * 4.2); }
/** a hit reaction; returns the words when Bully says something worth a bubble */
let prev = '';
export function ouch(hurt, big) {
  if (!ac || !bank.aua) return ''; if (cur && !big && ac.currentTime - cur.t < .2) return '';
  const pool = big ? ['schrei', 'schrei', 'argh', 'auge'] : ['aua', 'aua', 'autsch', 'autsch', 'uff', 'ugh', 'argh', ...(hurt > .45 ? ['auge', 'mama'] : [])];
  let k; do k = pool[Math.floor(Math.random() * pool.length)]; while (k === prev); prev = k; voice(k, { rate: r(.96, 1.08) }); return { auge: 'Aah, mein Auge!', mama: 'Mama!', autsch: 'Autsch!', aua: 'Aua!' }[k] || '';
}

/* sneaky bass-and-clicks groove that gains layers and speed as the combo heats up */
const BASS = [0, -1, 0, 7, -1, 0, 3, -1, 5, -1, 5, 0, -1, 3, 2, -1], LEAD = [12, -1, 15, -1, 19, 17, -1, 15, -1, 12, -1, 10, 12, -1, -1, -1];
export function tickMusic() {
  if (!ac || !playing || muted) return; const sp = 60 / (104 + heat * 26) / 4; if (next < ac.currentTime - .3) next = ac.currentTime + .05;
  while (next < ac.currentTime + .14) { const t = next - ac.currentTime, i = step % 16, bar = (step >> 4) % 4, up = [0, 0, 5, 3][bar];
    if (BASS[i] >= 0) tone(65.4 * 2 ** ((BASS[i] + up) / 12), 65.4 * 2 ** ((BASS[i] + up) / 12), sp * 1.7, { v: .55, type: 'triangle', t, bus: musicBus });
    if (i % 8 === 0) tone(140, 45, .14, { v: .8, t, bus: musicBus }); if (i % 8 === 4) noise(.09, 1800, { v: .38, t, bus: musicBus }); if (i % 2 === 0 || heat > .5) noise(.025, 7500, { v: .15, t, bus: musicBus });
    if (heat > .3 && LEAD[i] >= 0) tone(261.6 * 2 ** ((LEAD[i] + up - 12) / 12), 261.6 * 2 ** ((LEAD[i] + up - 12) / 12), sp * 1.4, { v: .16, type: 'square', t, bus: musicBus });
    next += sp; step++; }
}
