// Plays the Adobe (Mixamo) moves on our cartoon skeleton.
import * as THREE from 'three';
export const BONES = ['Hips', 'Spine', 'Spine1', 'Spine2', 'Neck', 'Head', ...['Left', 'Right'].flatMap((s) => ['Shoulder', 'Arm', 'ForeArm', 'Hand', 'UpLeg', 'Leg', 'Foot', 'ToeBase'].map((b) => s + b))];
const PARENT = { Hips: null, Spine: 'Hips', Spine1: 'Spine', Spine2: 'Spine1', Neck: 'Spine2', Head: 'Neck' };
for (const s of ['Left', 'Right']) Object.assign(PARENT, { [s + 'Shoulder']: 'Spine2', [s + 'Arm']: s + 'Shoulder', [s + 'ForeArm']: s + 'Arm', [s + 'Hand']: s + 'ForeArm', [s + 'UpLeg']: 'Hips', [s + 'Leg']: s + 'UpLeg', [s + 'Foot']: s + 'Leg', [s + 'ToeBase']: s + 'Foot' });
const NB = BONES.length;
/** raw clip frames hold world-space turns away from the T-pose; turn them into local turns for our A-pose rig */
export function buildClips(raw, char) {
  const rest = char.rest, align = {}, q = new THREE.Quaternion(), X = new THREE.Vector3(), out = {};
  const dir = (a, b) => rest[b].clone().sub(rest[a]).normalize();
  for (const n of BONES) align[n] = new THREE.Quaternion();
  for (const [s, k] of [['Left', 1], ['Right', -1]]) {
    X.set(k, 0, 0); align[s + 'Arm'].setFromUnitVectors(dir(s + 'Arm', s + 'ForeArm'), X); align[s + 'ForeArm'].setFromUnitVectors(dir(s + 'ForeArm', s + 'Hand'), X); align[s + 'Hand'].copy(align[s + 'ForeArm']);
    X.set(0, -1, 0); align[s + 'UpLeg'].setFromUnitVectors(dir(s + 'UpLeg', s + 'Leg'), X).slerp(q.identity(), .5); align[s + 'Leg'].setFromUnitVectors(dir(s + 'Leg', s + 'Foot'), X).slerp(q.identity(), .5);
  }
  const W = {}; for (const n of BONES) W[n] = new THREE.Quaternion(); const L = new THREE.Quaternion();
  for (const name in raw) {
    const c = raw[name], n = c.n, qs = new Float32Array(n * NB * 4), ps = new Float32Array(n * 3);
    for (let f = 0; f < n; f++) {
      const r = c.f[f].map((x) => x / 1000);
      BONES.forEach((b, i) => { W[b].set(r[i * 4], r[i * 4 + 1], r[i * 4 + 2], r[i * 4 + 3]).normalize().multiply(align[b]); });
      BONES.forEach((b, i) => { L.copy(W[b]); if (PARENT[b]) L.premultiply(q.copy(W[PARENT[b]]).invert()); L.toArray(qs, (f * NB + i) * 4); });
      ps.set(r.slice(NB * 4), f * 3);
    }
    out[name] = { name, n, fps: c.fps, d: (n - 1) / c.fps, qs, ps };
  }
  return out;
}
const A = new THREE.Quaternion(), B = new THREE.Quaternion(), V = new THREE.Vector3(), P = new THREE.Vector3();
/** put clip time t (seconds) on the bones, mixed with weight w over the pose that is there now. root: how much of the travel to keep [x, z]; returns nothing */
export function applyClip(char, c, t, w, root = [0, 0], base = [0, 0], face = 0) {
  const f = Math.min(c.n - 1.001, Math.max(0, t * c.fps)), i = f | 0, u = f - i, H = char.rest.Hips.y;
  for (let k = 0; k < NB; k++) {
    A.fromArray(c.qs, (i * NB + k) * 4); B.fromArray(c.qs, ((i + 1) * NB + k) * 4); A.slerp(B, u);
    char.b[BONES[k]].quaternion.slerp(A, w);
  }
  P.set(0, 0, 0); for (let k = 0; k < 3; k++) P.setComponent(k, c.ps[i * 3 + k] * (1 - u) + c.ps[(i + 1) * 3 + k] * u);
  V.set(char.rest.Hips.x + (P.x - base[0]) * H * root[0], P.y * H, char.rest.Hips.z + (P.z - base[1]) * H * root[1]);
  char.b.Hips.position.lerp(V, w);
  // keep the shoes on the carpet: our legs are shorter than the actor's
  char.body.position.multiplyScalar(1 - w); char.b.Hips.updateMatrixWorld(true); let low = 9; const inv = char.root.matrixWorld.elements[13], sy = char.body.scale.y || 1;
  for (const s of ['Left', 'Right']) { low = Math.min(low, (V.setFromMatrixPosition(char.b[s + 'Foot'].matrixWorld).y - inv) / sy - .105, (V.setFromMatrixPosition(char.b[s + 'ToeBase'].matrixWorld).y - inv) / sy - .03); }
  const lift = low < 0 ? -low : (c.float ? 0 : -Math.min(low, .10)); char.b.Hips.position.y += lift * w;
}
