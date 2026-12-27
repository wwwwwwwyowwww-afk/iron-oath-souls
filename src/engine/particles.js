import { clamp, vec3 } from './math.js';

export class ParticleSystem {
  constructor(renderer, maxParticles = 900) {
    this.renderer = renderer;
    this.maxParticles = maxParticles;
    this.particles = [];
    this.shockwaves = [];
    this.fxMesh = renderer.createDynamicFxMesh(maxParticles * 6 + 60 * 6);
  }

  spawn(p) {
    if (this.particles.length >= this.maxParticles) {
      this.particles.shift();
    }
    this.particles.push({
      x: p.x, y: p.y, z: p.z,
      vx: p.vx || 0, vy: p.vy || 0, vz: p.vz || 0,
      ax: p.ax || 0, ay: p.ay || 0, az: p.az || 0,
      size: p.size || 0.14,
      endSize: p.endSize !== undefined ? p.endSize : 0.02,
      r: p.r ?? 1, g: p.g ?? 0.7, b: p.b ?? 0.2,
      a: p.a ?? 1,
      age: 0,
      life: p.life || 0.5,
      bounce: p.bounce || 0,
      drag: p.drag || 0,
      stretch: p.stretch || 0,
      homingTarget: p.homingTarget || null
    });
  }

  spawnHitSparks(pos, normal, count = 36, color = [1.0, 0.55, 0.14]) {
    const nx = normal[0], ny = normal[1], nz = normal[2];
    for (let i = 0; i < count; i++) {
      // Random cone around impact normal
      const rx = (Math.random() - 0.5) * 1.8;
      const ry = Math.random() * 1.2;
      const rz = (Math.random() - 0.5) * 1.8;
      let dx = nx + rx, dy = ny + ry, dz = nz + rz;
      const l = Math.hypot(dx, dy, dz) || 1;
      dx /= l; dy /= l; dz /= l;
      const spd = 4.2 + Math.random() * 7.8;
      this.spawn({
        x: pos[0], y: pos[1], z: pos[2],
        vx: dx * spd, vy: dy * spd + 1.5, vz: dz * spd,
        ay: -13.5,
        size: 0.09 + Math.random() * 0.08,
        endSize: 0.015,
        r: color[0], g: color[1], b: color[2], a: 1.0,
        life: 0.24 + Math.random() * 0.38,
        bounce: 0.52,
        drag: 1.5,
        stretch: 0.028
      });
    }
    // Central impact flash star
    this.spawn({
      x: pos[0], y: pos[1], z: pos[2],
      size: 0.72, endSize: 0.05,
      r: 1.0, g: 0.92, b: 0.72, a: 1.0,
      life: 0.10
    });
  }

  spawnFireEmber(pos, radius = 0.22, color = [1.0, 0.45, 0.08], speedY = 2.4, size = 0.16) {
    const a = Math.random() * Math.PI * 2;
    const r = Math.random() * radius;
    this.spawn({
      x: pos[0] + Math.cos(a) * r,
      y: pos[1] + (Math.random() - 0.2) * 0.12,
      z: pos[2] + Math.sin(a) * r,
      vx: (Math.random() - 0.5) * 0.55,
      vy: speedY * (0.7 + Math.random() * 0.6),
      vz: (Math.random() - 0.5) * 0.55,
      ay: 1.2,
      size: size * (0.7 + Math.random() * 0.6),
      endSize: 0.01,
      r: color[0], g: color[1], b: color[2], a: 0.95,
      life: 0.35 + Math.random() * 0.45,
      drag: 0.8
    });
  }

  spawnHealMist(pos) {
    for (let i = 0; i < 28; i++) {
      const a = Math.random() * Math.PI * 2;
      const r = 0.25 + Math.random() * 0.45;
      this.spawn({
        x: pos[0] + Math.cos(a) * r,
        y: pos[1] + 0.3 + Math.random() * 0.9,
        z: pos[2] + Math.sin(a) * r,
        vx: Math.cos(a) * 0.4,
        vy: 1.6 + Math.random() * 1.4,
        vz: Math.sin(a) * 0.4,
        size: 0.16,
        endSize: 0.02,
        r: 1.0, g: 0.78, b: 0.25, a: 0.95,
        life: 0.55 + Math.random() * 0.35,
        drag: 1.2
      });
    }
  }

  spawnIframeGlint(pos) {
    for (let i = 0; i < 16; i++) {
      const a = (i / 16) * Math.PI * 2;
      this.spawn({
        x: pos[0] + Math.cos(a) * 0.35,
        y: pos[1] + 0.8 + (Math.random() - 0.5) * 0.5,
        z: pos[2] + Math.sin(a) * 0.35,
        vx: Math.cos(a) * 2.4,
        vy: 0.8 + Math.random() * 1.0,
        vz: Math.sin(a) * 2.4,
        size: 0.18,
        endSize: 0.01,
        r: 0.55, g: 0.88, b: 1.0, a: 0.95,
        life: 0.30,
        drag: 2.5
      });
    }
  }

  spawnSoulBurst(fromPos, targetPos, count = 26) {
    for (let i = 0; i < count; i++) {
      const a = Math.random() * Math.PI * 2;
      const spd = 2.5 + Math.random() * 3.5;
      this.spawn({
        x: fromPos[0], y: fromPos[1] + 1.2, z: fromPos[2],
        vx: Math.cos(a) * spd,
        vy: 1.8 + Math.random() * 2.8,
        vz: Math.sin(a) * spd,
        size: 0.22,
        endSize: 0.05,
        r: 0.98, g: 0.84, b: 0.36, a: 1.0,
        life: 0.85 + Math.random() * 0.35,
        homingTarget: targetPos
      });
    }
  }

  spawnDeathAsh(pos, count = 48) {
    for (let i = 0; i < count; i++) {
      const a = Math.random() * Math.PI * 2;
      const r = Math.random() * 0.9;
      this.spawn({
        x: pos[0] + Math.cos(a) * r,
        y: pos[1] + 0.4 + Math.random() * 1.8,
        z: pos[2] + Math.sin(a) * r,
        vx: (Math.random() - 0.5) * 1.4,
        vy: 1.4 + Math.random() * 2.2,
        vz: (Math.random() - 0.5) * 1.4,
        size: 0.20,
        endSize: 0.02,
        r: 0.95, g: 0.55, b: 0.22, a: 0.85,
        life: 0.8 + Math.random() * 0.8,
        drag: 1.1
      });
    }
  }

  spawnRollDust(pos, count = 10, heavy = false) {
    for (let i = 0; i < count; i++) {
      const a = Math.random() * Math.PI * 2;
      const spd = (heavy ? 1.4 : 0.9) + Math.random() * 1.6;
      this.spawn({
        x: pos[0] + Math.cos(a) * 0.28,
        y: 0.12 + Math.random() * 0.18,
        z: pos[2] + Math.sin(a) * 0.28,
        vx: Math.cos(a) * spd,
        vy: 0.4 + Math.random() * 0.9,
        vz: Math.sin(a) * spd,
        size: heavy ? 0.26 : 0.18,
        endSize: heavy ? 0.48 : 0.34,
        r: 0.52, g: 0.54, b: 0.58, a: 0.42,
        life: 0.32 + Math.random() * 0.22,
        drag: 2.8
      });
    }
  }

  spawnShockwave(pos, color = [1.0, 0.48, 0.14], maxRadius = 6.0, duration = 0.48) {
    this.shockwaves.push({
      x: pos[0], y: 0.08, z: pos[2],
      color, maxRadius, duration, age: 0
    });
  }

  update(dt) {
    for (let i = this.particles.length - 1; i >= 0; i--) {
      const p = this.particles[i];
      p.age += dt;
      if (p.age >= p.life) {
        this.particles.splice(i, 1);
        continue;
      }
      if (p.homingTarget && p.age > 0.18) {
        const tx = p.homingTarget[0] - p.x;
        const ty = (p.homingTarget[1] + 1.0) - p.y;
        const tz = p.homingTarget[2] - p.z;
        const d = Math.hypot(tx, ty, tz) || 1;
        const pull = 28.0 * dt;
        p.vx += (tx / d) * pull;
        p.vy += (ty / d) * pull;
        p.vz += (tz / d) * pull;
        p.vx *= 0.94; p.vy *= 0.94; p.vz *= 0.94;
      } else {
        p.vx += p.ax * dt;
        p.vy += p.ay * dt;
        p.vz += p.az * dt;
        if (p.drag > 0) {
          const f = Math.max(0, 1 - p.drag * dt);
          p.vx *= f; p.vy *= f; p.vz *= f;
        }
      }
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.z += p.vz * dt;

      if (p.bounce > 0 && p.y < 0.04) {
        p.y = 0.04;
        p.vy = Math.abs(p.vy) * p.bounce;
        p.vx *= 0.75;
        p.vz *= 0.75;
      }
    }

    for (let i = this.shockwaves.length - 1; i >= 0; i--) {
      this.shockwaves[i].age += dt;
      if (this.shockwaves[i].age >= this.shockwaves[i].duration) {
        this.shockwaves.splice(i, 1);
      }
    }
  }

  render(eye) {
    const data = this.fxMesh.data;
    let vCount = 0;

    // Build camera-facing billboard basis
    const fwd = vec3.create();
    const right = vec3.create();
    const up = vec3.create();

    const pushQuad = (p0, p1, p2, p3, r, g, b, a) => {
      if (vCount + 6 > this.fxMesh.maxVertices) return;
      const verts = [
        [p0, 0, 0], [p1, 1, 0], [p2, 1, 1],
        [p0, 0, 0], [p2, 1, 1], [p3, 0, 1]
      ];
      for (const [pt, u, v] of verts) {
        const o = vCount * 9;
        data[o] = pt[0]; data[o + 1] = pt[1]; data[o + 2] = pt[2];
        data[o + 3] = r; data[o + 4] = g; data[o + 5] = b; data[o + 6] = a;
        data[o + 7] = u; data[o + 8] = v;
        vCount++;
      }
    };

    for (const p of this.particles) {
      const t = clamp(p.age / p.life, 0, 1);
      const s = p.size + (p.endSize - p.size) * t;
      const alpha = p.a * (1 - t * t);

      fwd[0] = eye[0] - p.x; fwd[1] = eye[1] - p.y; fwd[2] = eye[2] - p.z;
      vec3.normalize(fwd, fwd);
      vec3.cross(right, [0, 1, 0], fwd);
      if (vec3.length(right) < 1e-4) right[0] = 1;
      vec3.normalize(right, right);
      vec3.cross(up, fwd, right);

      const sx = p.stretch ? p.vx * p.stretch : 0;
      const sy = p.stretch ? p.vy * p.stretch : 0;
      const sz = p.stretch ? p.vz * p.stretch : 0;

      const rx = right[0] * s, ry = right[1] * s, rz = right[2] * s;
      const ux = up[0] * s + sx, uy = up[1] * s + sy, uz = up[2] * s + sz;

      pushQuad(
        [p.x - rx - ux, p.y - ry - uy, p.z - rz - uz],
        [p.x + rx - ux, p.y + ry - uy, p.z + rz - uz],
        [p.x + rx + ux, p.y + ry + uy, p.z + rz + uz],
        [p.x - rx + ux, p.y - ry + uy, p.z - rz + uz],
        p.r, p.g, p.b, alpha
      );
    }

    // Ground expanding shockwave rings
    for (const sw of this.shockwaves) {
      const t = clamp(sw.age / sw.duration, 0, 1);
      const rOuter = 0.6 + sw.maxRadius * Math.pow(t, 0.65);
      const rInner = Math.max(0.1, rOuter - (0.65 * (1 - t * 0.4)));
      const a = (1 - t) * 0.85;
      const segs = 24;
      for (let i = 0; i < segs; i++) {
        const a0 = (i / segs) * Math.PI * 2;
        const a1 = ((i + 1) / segs) * Math.PI * 2;
        const c0 = Math.cos(a0), s0 = Math.sin(a0);
        const c1 = Math.cos(a1), s1 = Math.sin(a1);
        pushQuad(
          [sw.x + c0 * rInner, sw.y, sw.z + s0 * rInner],
          [sw.x + c1 * rInner, sw.y, sw.z + s1 * rInner],
          [sw.x + c1 * rOuter, sw.y, sw.z + s1 * rOuter],
          [sw.x + c0 * rOuter, sw.y, sw.z + s0 * rOuter],
          sw.color[0], sw.color[1], sw.color[2], a
        );
      }
    }

    this.renderer.drawDynamicFx(this.fxMesh, vCount, 0.0, true);
  }
}
