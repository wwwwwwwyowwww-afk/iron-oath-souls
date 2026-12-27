import { clamp } from './math.js';

export class SwordTrail {
  constructor(renderer, maxPoints = 40) {
    this.renderer = renderer;
    this.maxPoints = maxPoints;
    this.samples = [];
    this.fxMesh = renderer.createDynamicFxMesh(maxPoints * 6);
  }

  addSample(basePos, tipPos, color = [0.75, 0.85, 1.0], life = 0.22) {
    this.samples.unshift({
      bx: basePos[0], by: basePos[1], bz: basePos[2],
      tx: tipPos[0], ty: tipPos[1], tz: tipPos[2],
      r: color[0], g: color[1], b: color[2],
      age: 0,
      life
    });
    if (this.samples.length > this.maxPoints) {
      this.samples.pop();
    }
  }

  update(dt) {
    for (let i = this.samples.length - 1; i >= 0; i--) {
      this.samples[i].age += dt;
      if (this.samples[i].age >= this.samples[i].life) {
        this.samples.splice(i, 1);
      }
    }
  }

  clear() {
    this.samples.length = 0;
  }

  render() {
    if (this.samples.length < 2) return;
    const data = this.fxMesh.data;
    let vCount = 0;
    const n = this.samples.length;

    const pushVert = (x, y, z, r, g, b, a, u, v) => {
      if (vCount >= this.fxMesh.maxVertices) return;
      const o = vCount * 9;
      data[o] = x; data[o + 1] = y; data[o + 2] = z;
      data[o + 3] = r; data[o + 4] = g; data[o + 5] = b; data[o + 6] = a;
      data[o + 7] = u; data[o + 8] = v;
      vCount++;
    };

    for (let i = 0; i < n - 1; i++) {
      const s0 = this.samples[i];
      const s1 = this.samples[i + 1];
      const u0 = clamp(s0.age / s0.life, 0, 1);
      const u1 = clamp(s1.age / s1.life, 0, 1);
      const a0 = 0.85 * (1 - u0);
      const a1 = 0.85 * (1 - u1);

      // Triangle 1: base0 -> tip0 -> tip1
      pushVert(s0.bx, s0.by, s0.bz, s0.r, s0.g, s0.b, a0, u0, 0);
      pushVert(s0.tx, s0.ty, s0.tz, s0.r, s0.g, s0.b, a0, u0, 1);
      pushVert(s1.tx, s1.ty, s1.tz, s1.r, s1.g, s1.b, a1, u1, 1);

      // Triangle 2: base0 -> tip1 -> base1
      pushVert(s0.bx, s0.by, s0.bz, s0.r, s0.g, s0.b, a0, u0, 0);
      pushVert(s1.tx, s1.ty, s1.tz, s1.r, s1.g, s1.b, a1, u1, 1);
      pushVert(s1.bx, s1.by, s1.bz, s1.r, s1.g, s1.b, a1, u1, 0);
    }

    this.renderer.drawDynamicFx(this.fxMesh, vCount, 1.0, true);
  }
}
