import { mat4, segmentIntersectsCircleXZ, vec3 } from '../engine/math.js';
import {
  buildArenaAndCourtyardGeometry,
  buildBlacksmithGeometry,
  buildBonfireGeometry,
  buildFogWallGeometry,
  buildOrbGeometry,
  buildPillarGeometry,
  buildShadowDiscGeometry
} from '../engine/mesh.js';

export const PILLARS = [
  { x: -7.8, z: -7.8, r: 1.05 },
  { x:  7.8, z: -7.8, r: 1.05 },
  { x: -7.8, z:  7.8, r: 1.05 },
  { x:  7.8, z:  7.8, r: 1.05 }
];

export const BONFIRE_POS = [-3.8, 0, 23.0];
export const RESPAWN_POS = [-1.9, 0, 24.8];
export const BLACKSMITH_POS = [4.0, 0, 22.8];
export const FOGWALL_POS = [0, 0, 17.8];

export class World {
  constructor(renderer) {
    this.renderer = renderer;
    this.arenaMesh = renderer.uploadMesh(buildArenaAndCourtyardGeometry());
    this.pillarMesh = renderer.uploadMesh(buildPillarGeometry(0.92, 5.5));
    this.bonfireMesh = renderer.uploadMesh(buildBonfireGeometry());
    this.blacksmithMesh = renderer.uploadMesh(buildBlacksmithGeometry());
    this.shadowMesh = renderer.uploadMesh(buildShadowDiscGeometry());
    this.orbMesh = renderer.uploadMesh(buildOrbGeometry());

    // Dynamic quad for shimmering Fog Wall
    this.fogWallFx = renderer.createDynamicFxMesh(12);
    this._initFogWallQuad();

    this.fogWallState = 'ready'; // 'ready' | 'locked' | 'cleared'
    this.fightActive = false;

    this.droppedOrb = {
      active: false,
      x: 0, y: 0.75, z: 0,
      amount: 0
    };

    this.time = 0;
  }

  _initFogWallQuad() {
    const d = this.fogWallFx.data;
    const z = FOGWALL_POS[2];
    const hw = 3.1;
    const h = 5.4;
    const pts = [
      [-hw, 0, z, 0, 0], [ hw, 0, z, 1, 0], [ hw, h, z, 1, 1],
      [-hw, 0, z, 0, 0], [ hw, h, z, 1, 1], [-hw, h, z, 0, 1]
    ];
    for (let i = 0; i < 6; i++) {
      const o = i * 9;
      d[o] = pts[i][0]; d[o + 1] = pts[i][1]; d[o + 2] = pts[i][2];
      d[o + 3] = 0.85; d[o + 4] = 0.90; d[o + 5] = 0.98; d[o + 6] = 1.0;
      d[o + 7] = pts[i][3]; d[o + 8] = pts[i][4];
    }
  }

  setDroppedOrb(active, loc, amount) {
    this.droppedOrb.active = active && amount > 0;
    if (loc) {
      this.droppedOrb.x = loc[0];
      this.droppedOrb.y = 0.75;
      this.droppedOrb.z = loc[2];
    }
    this.droppedOrb.amount = amount || 0;
  }

  resolveMovementCollision(pos, entityRadius, inArenaFight) {
    let x = pos[0];
    let z = pos[2];

    // 1. Pillar circles
    for (const p of PILLARS) {
      const dx = x - p.x;
      const dz = z - p.z;
      const minD = p.r + entityRadius;
      const d = Math.hypot(dx, dz);
      if (d < minD) {
        const nx = d > 1e-4 ? dx / d : 1;
        const nz = d > 1e-4 ? dz / d : 0;
        x = p.x + nx * minD;
        z = p.z + nz * minD;
      }
    }

    // 2. Bonfire & Blacksmith obstacles in courtyard
    const props = [
      { x: BONFIRE_POS[0], z: BONFIRE_POS[2], r: 0.85 },
      { x: BLACKSMITH_POS[0], z: BLACKSMITH_POS[2], r: 1.2 }
    ];
    for (const pr of props) {
      const dx = x - pr.x;
      const dz = z - pr.z;
      const minD = pr.r + entityRadius;
      const d = Math.hypot(dx, dz);
      if (d < minD) {
        const nx = d > 1e-4 ? dx / d : 0;
        const nz = d > 1e-4 ? dz / d : 1;
        x = pr.x + nx * minD;
        z = pr.z + nz * minD;
      }
    }

    // 3. Fog wall blocker (z = 17.8)
    // Before fight starts: blocks entry unless player crosses via E; during fight: locks inside arena!
    if (this.fogWallState !== 'cleared') {
      if (inArenaFight) {
        if (z > FOGWALL_POS[2] - 0.55 - entityRadius) {
          z = FOGWALL_POS[2] - 0.55 - entityRadius;
        }
      } else {
        // Player in courtyard cannot accidentally walk into arena without interacting with Fog Wall
        if (z < FOGWALL_POS[2] + 0.55 + entityRadius && z > FOGWALL_POS[2] - 1.5) {
          z = FOGWALL_POS[2] + 0.55 + entityRadius;
        }
      }
    }

    // 4. Outer boundary (Arena circle vs Courtyard rectangle)
    if (z <= 17.8) {
      const maxR = 17.45 - entityRadius;
      const d = Math.hypot(x, z);
      // Allow gateway corridor if fogWallState === 'cleared'
      const inGateway = this.fogWallState === 'cleared' && Math.abs(x) < 2.4 && z > 15.0;
      if (!inGateway && d > maxR) {
        x = (x / d) * maxR;
        z = (z / d) * maxR;
      }
    } else {
      const halfW = 7.65 - entityRadius;
      if (x < -halfW) x = -halfW;
      if (x > halfW) x = halfW;
      if (z > 30.5 - entityRadius) z = 30.5 - entityRadius;
      if (this.fogWallState === 'cleared' && z < 18.2 && Math.abs(x) >= 2.4) {
        z = 18.2;
      }
    }

    pos[0] = x;
    pos[2] = z;
  }

  hasLineOfSight(ax, az, bx, bz) {
    for (const p of PILLARS) {
      if (segmentIntersectsCircleXZ(ax, az, bx, bz, p.x, p.z, p.r * 0.92)) {
        return false;
      }
    }
    return true;
  }

  getDynamicLights(player, boss) {
    const flicker = 0.88 + 0.12 * Math.sin(this.time * 13.7) + 0.08 * Math.cos(this.time * 23.1);
    const lights = [
      // Bonfire warm ember light
      {
        pos: new Float32Array([BONFIRE_POS[0], 1.15, BONFIRE_POS[2]]),
        color: new Float32Array([2.6 * flicker, 1.18 * flicker, 0.35 * flicker]),
        radius: 13.5
      },
      // Blacksmith Forge hearth light
      {
        pos: new Float32Array([BLACKSMITH_POS[0] + 0.9, 1.1, BLACKSMITH_POS[2] + 0.2]),
        color: new Float32Array([2.3 * flicker, 0.92 * flicker, 0.24 * flicker]),
        radius: 11.0
      }
    ];

    // Arena subtle center torch / skylight pool so arena always reads sharply
    lights.push({
      pos: new Float32Array([0, 7.5, 0]),
      color: new Float32Array([0.72, 0.78, 0.92]),
      radius: 26.0
    });

    // Obsidian / Cinder sword blade light
    if (player && player.weapon && player.weapon.ambientFire) {
      const mid = player.getBladeMidPoint();
      const tc = player.weapon.trailColor;
      lights.push({
        pos: new Float32Array([mid[0], mid[1] + 0.2, mid[2]]),
        color: new Float32Array([tc[0] * 1.9, tc[1] * 1.9, tc[2] * 1.9]),
        radius: 6.2
      });
    }

    // Boss phase-2 or telegraph glow light
    if (boss && boss.active && boss.state !== 'Dead') {
      const boost = boss.phase === 2 ? 1.8 : 0.8;
      const ac = boss.config.auraColor;
      lights.push({
        pos: new Float32Array([boss.pos[0], 1.9, boss.pos[2]]),
        color: new Float32Array([ac[0] * boost, ac[1] * boost, ac[2] * boost]),
        radius: boss.phase === 2 ? 9.5 : 5.5
      });
    }

    // Dropped Soul Orb light
    if (this.droppedOrb.active) {
      lights.push({
        pos: new Float32Array([this.droppedOrb.x, 1.1, this.droppedOrb.z]),
        color: new Float32Array([0.55, 1.65, 1.35]),
        radius: 6.5
      });
    }

    return lights;
  }

  update(dt, particles) {
    this.time += dt;
    // Bonfire rising flames & embers
    if (Math.random() < dt * 36) {
      particles.spawnFireEmber(
        [BONFIRE_POS[0], 0.25, BONFIRE_POS[2]],
        0.24,
        [1.0, 0.56 + Math.random() * 0.28, 0.14],
        2.3,
        0.26
      );
    }
    if (Math.random() < dt * 16) {
      particles.spawnFireEmber(
        [BONFIRE_POS[0], 0.35, BONFIRE_POS[2]],
        0.12,
        [1.0, 0.85, 0.42],
        1.5,
        0.34
      );
    }
    // Forge hearth embers
    if (Math.random() < dt * 14) {
      particles.spawnFireEmber(
        [BLACKSMITH_POS[0] + 0.9, 0.75, BLACKSMITH_POS[2] + 0.05],
        0.24,
        [1.0, 0.38, 0.08],
        1.7,
        0.18
      );
    }
    // Dropped Soul Orb wisps
    if (this.droppedOrb.active) {
      this.droppedOrb.y = 0.78 + Math.sin(this.time * 3.2) * 0.14;
      if (Math.random() < dt * 12) {
        particles.spawnFireEmber(
          [this.droppedOrb.x, this.droppedOrb.y, this.droppedOrb.z],
          0.22,
          [0.45, 0.95, 0.85],
          1.2,
          0.16
        );
      }
    }
  }

  render() {
    const r = this.renderer;
    const identity = mat4.create();
    r.drawMesh(this.arenaMesh, identity, { isFloor: true });

    // Pillars
    for (const p of PILLARS) {
      const m = mat4.create();
      mat4.translate(m, m, [p.x, 0, p.z]);
      r.drawMesh(this.pillarMesh, m);
      r.drawShadowDisc(this.shadowMesh, p.x, p.z, 1.45, 0.45);
    }

    // Bonfire
    {
      const m = mat4.create();
      mat4.translate(m, m, BONFIRE_POS);
      r.drawMesh(this.bonfireMesh, m);
      r.drawShadowDisc(this.shadowMesh, BONFIRE_POS[0], BONFIRE_POS[2], 1.15, 0.4);
    }

    // Blacksmith
    {
      const m = mat4.create();
      mat4.translate(m, m, BLACKSMITH_POS);
      mat4.rotateY(m, m, -0.55);
      r.drawMesh(this.blacksmithMesh, m);
      r.drawShadowDisc(this.shadowMesh, BLACKSMITH_POS[0], BLACKSMITH_POS[2], 1.35, 0.4);
    }

    // Dropped Souls Orb
    if (this.droppedOrb.active) {
      const m = mat4.create();
      mat4.translate(m, m, [this.droppedOrb.x, this.droppedOrb.y, this.droppedOrb.z]);
      mat4.rotateY(m, m, this.time * 1.8);
      const pulse = 1.0 + Math.sin(this.time * 4.5) * 0.14;
      mat4.scale(m, m, [pulse, pulse, pulse]);
      r.drawMesh(this.orbMesh, m, { emissive: [0.35, 0.85, 0.72] });
      r.drawShadowDisc(this.shadowMesh, this.droppedOrb.x, this.droppedOrb.z, 0.55, 0.35);
    }
  }

  renderTranslucent() {
    if (this.fogWallState !== 'cleared') {
      this.renderer.drawDynamicFx(this.fogWallFx, 6, 2.0, false, this.time);
    }
  }
}
