// Procedural 3D Mesh Builder (Position, Normal, Color, UV, Indices)

export function createMeshBuilder() {
  const positions = [];
  const normals = [];
  const colors = [];
  const uvs = [];
  const indices = [];

  function pushVertex(px, py, pz, nx, ny, nz, r, g, b, u = 0, v = 0) {
    positions.push(px, py, pz);
    normals.push(nx, ny, nz);
    colors.push(r, g, b);
    uvs.push(u, v);
    return positions.length / 3 - 1;
  }

  function addQuad(v0, v1, v2, v3, c, uvScale = [1, 1]) {
    // Compute face normal
    const ax = v1[0] - v0[0], ay = v1[1] - v0[1], az = v1[2] - v0[2];
    const bx = v2[0] - v0[0], by = v2[1] - v0[1], bz = v2[2] - v0[2];
    let nx = ay * bz - az * by;
    let ny = az * bx - ax * bz;
    let nz = ax * by - ay * bx;
    const len = Math.hypot(nx, ny, nz) || 1;
    nx /= len; ny /= len; nz /= len;

    const i0 = pushVertex(v0[0], v0[1], v0[2], nx, ny, nz, c[0], c[1], c[2], 0, 0);
    const i1 = pushVertex(v1[0], v1[1], v1[2], nx, ny, nz, c[0], c[1], c[2], uvScale[0], 0);
    const i2 = pushVertex(v2[0], v2[1], v2[2], nx, ny, nz, c[0], c[1], c[2], uvScale[0], uvScale[1]);
    const i3 = pushVertex(v3[0], v3[1], v3[2], nx, ny, nz, c[0], c[1], c[2], 0, uvScale[1]);
    indices.push(i0, i1, i2, i0, i2, i3);
  }

  function addTri(v0, v1, v2, c) {
    const ax = v1[0] - v0[0], ay = v1[1] - v0[1], az = v1[2] - v0[2];
    const bx = v2[0] - v0[0], by = v2[1] - v0[1], bz = v2[2] - v0[2];
    let nx = ay * bz - az * by;
    let ny = az * bx - ax * bz;
    let nz = ax * by - ay * bx;
    const len = Math.hypot(nx, ny, nz) || 1;
    nx /= len; ny /= len; nz /= len;

    const i0 = pushVertex(v0[0], v0[1], v0[2], nx, ny, nz, c[0], c[1], c[2], 0, 0);
    const i1 = pushVertex(v1[0], v1[1], v1[2], nx, ny, nz, c[0], c[1], c[2], 1, 0);
    const i2 = pushVertex(v2[0], v2[1], v2[2], nx, ny, nz, c[0], c[1], c[2], 0.5, 1);
    indices.push(i0, i1, i2);
  }

  function addBox(cx, cy, cz, sx, sy, sz, c, rotX = 0, rotY = 0, rotZ = 0) {
    const hx = sx * 0.5, hy = sy * 0.5, hz = sz * 0.5;
    const pts = [
      [-hx, -hy,  hz], [ hx, -hy,  hz], [ hx,  hy,  hz], [-hx,  hy,  hz], // front
      [ hx, -hy, -hz], [-hx, -hy, -hz], [-hx,  hy, -hz], [ hx,  hy, -hz], // back
    ];
    const cxR = Math.cos(rotX), sxR = Math.sin(rotX);
    const cyR = Math.cos(rotY), syR = Math.sin(rotY);
    const czR = Math.cos(rotZ), szR = Math.sin(rotZ);

    const tPts = pts.map(([x, y, z]) => {
      // rotZ
      let x1 = x * czR - y * szR, y1 = x * szR + y * czR, z1 = z;
      // rotX
      let y2 = y1 * cxR - z1 * sxR, z2 = y1 * sxR + z1 * cxR, x2 = x1;
      // rotY
      let x3 = x2 * cyR + z2 * syR, z3 = -x2 * syR + z2 * cyR, y3 = y2;
      return [x3 + cx, y3 + cy, z3 + cz];
    });

    addQuad(tPts[0], tPts[1], tPts[2], tPts[3], c);
    addQuad(tPts[4], tPts[5], tPts[6], tPts[7], c);
    addQuad(tPts[3], tPts[2], tPts[7], tPts[6], c);
    addQuad(tPts[5], tPts[4], tPts[1], tPts[0], c);
    addQuad(tPts[1], tPts[4], tPts[7], tPts[2], c);
    addQuad(tPts[5], tPts[0], tPts[3], tPts[6], c);
  }

  function addCylinder(cx, cy, cz, rBottom, rTop, height, segs, c, capped = true) {
    const hy = height * 0.5;
    const bot = [], top = [];
    for (let i = 0; i <= segs; i++) {
      const a = (i / segs) * Math.PI * 2;
      const ca = Math.cos(a), sa = Math.sin(a);
      bot.push([cx + ca * rBottom, cy - hy, cz + sa * rBottom]);
      top.push([cx + ca * rTop, cy + hy, cz + sa * rTop]);
    }
    for (let i = 0; i < segs; i++) {
      // CCW winding when viewed from outside (+X/+Z outward)
      addQuad(bot[i + 1], bot[i], top[i], top[i + 1], c);
      if (capped) {
        if (rTop > 1e-4) addTri([cx, cy + hy, cz], top[i + 1], top[i], c);
        if (rBottom > 1e-4) addTri([cx, cy - hy, cz], bot[i], bot[i + 1], c);
      }
    }
  }

  function addSphere(cx, cy, cz, r, rings, segs, c) {
    for (let lat = 0; lat < rings; lat++) {
      const t0 = (lat / rings) * Math.PI;
      const t1 = ((lat + 1) / rings) * Math.PI;
      const y0 = Math.cos(t0) * r, r0 = Math.sin(t0) * r;
      const y1 = Math.cos(t1) * r, r1 = Math.sin(t1) * r;
      for (let lon = 0; lon < segs; lon++) {
        const p0 = (lon / segs) * Math.PI * 2;
        const p1 = ((lon + 1) / segs) * Math.PI * 2;
        const a = [cx + Math.cos(p0) * r0, cy + y0, cz + Math.sin(p0) * r0];
        const b = [cx + Math.cos(p1) * r0, cy + y0, cz + Math.sin(p1) * r0];
        const d = [cx + Math.cos(p1) * r1, cy + y1, cz + Math.sin(p1) * r1];
        const e = [cx + Math.cos(p0) * r1, cy + y1, cz + Math.sin(p0) * r1];
        if (lat === 0) addTri(a, d, e, c);
        else if (lat === rings - 1) addTri(a, b, e, c);
        else addQuad(a, b, d, e, c);
      }
    }
  }

  function addDisc(cx, cy, cz, r, segs, c) {
    for (let i = 0; i < segs; i++) {
      const a0 = (i / segs) * Math.PI * 2;
      const a1 = ((i + 1) / segs) * Math.PI * 2;
      const p0 = [cx + Math.cos(a0) * r, cy, cz + Math.sin(a0) * r];
      const p1 = [cx + Math.cos(a1) * r, cy, cz + Math.sin(a1) * r];
      addTri([cx, cy, cz], p1, p0, c);
    }
  }

  function addPlane(cx, cy, cz, w, d, c, doubleSided = false, vertical = false) {
    const hw = w * 0.5, hd = d * 0.5;
    if (vertical) {
      const p0 = [cx - hw, cy - hd, cz];
      const p1 = [cx + hw, cy - hd, cz];
      const p2 = [cx + hw, cy + hd, cz];
      const p3 = [cx - hw, cy + hd, cz];
      addQuad(p0, p1, p2, p3, c);
      if (doubleSided) addQuad(p1, p0, p3, p2, c);
    } else {
      const p0 = [cx - hw, cy, cz + hd];
      const p1 = [cx + hw, cy, cz + hd];
      const p2 = [cx + hw, cy, cz - hd];
      const p3 = [cx - hw, cy, cz - hd];
      addQuad(p0, p1, p2, p3, c);
      if (doubleSided) addQuad(p3, p2, p1, p0, c);
    }
  }

  return {
    addQuad,
    addTri,
    addBox,
    addCylinder,
    addSphere,
    addDisc,
    addPlane,
    build() {
      return {
        positions: new Float32Array(positions),
        normals: new Float32Array(normals),
        colors: new Float32Array(colors),
        uvs: new Float32Array(uvs),
        indices: new Uint32Array(indices),
        vertexCount: positions.length / 3,
        indexCount: indices.length
      };
    }
  };
}

// Weapon Mesh Builders (origin at grip, blade extending along +Y up to bladeLength)
export function buildGreatswordGeometry(style, bladeLen = 1.55) {
  const b = createMeshBuilder();
  // Colors by weapon style
  let hiltCol = [0.22, 0.16, 0.12];
  let guardCol = [0.48, 0.44, 0.36];
  let bladeCol = [0.72, 0.75, 0.80];
  let ridgeCol = [0.50, 0.54, 0.60];
  let width = 0.085;

  if (style === 'claymore') {
    guardCol = [0.72, 0.64, 0.42];
    bladeCol = [0.80, 0.83, 0.88];
    ridgeCol = [0.55, 0.59, 0.65];
    width = 0.095;
  } else if (style === 'obsidian') {
    hiltCol = [0.14, 0.10, 0.10];
    guardCol = [0.35, 0.22, 0.14];
    bladeCol = [0.14, 0.13, 0.16];
    ridgeCol = [0.95, 0.38, 0.08]; // glowing ember fuller!
    width = 0.13;
  } else if (style === 'cinder') {
    hiltCol = [0.18, 0.11, 0.09];
    guardCol = [0.85, 0.65, 0.24];
    bladeCol = [0.28, 0.24, 0.22];
    ridgeCol = [1.0, 0.72, 0.25];
    width = 0.12;
  }

  // Pommel & Grip (y: -0.34 to 0.04)
  b.addSphere(0, -0.34, 0, 0.045, 5, 8, guardCol);
  b.addCylinder(0, -0.15, 0, 0.026, 0.028, 0.34, 8, hiltCol);

  // Crossguard (y: 0.04)
  if (style === 'claymore' || style === 'cinder') {
    b.addBox(-0.15, 0.06, 0, 0.28, 0.036, 0.045, guardCol, 0, 0, -0.22);
    b.addBox( 0.15, 0.06, 0, 0.28, 0.036, 0.045, guardCol, 0, 0,  0.22);
  } else if (style === 'obsidian') {
    b.addBox(0, 0.04, 0, 0.44, 0.055, 0.065, guardCol);
    b.addBox(-0.20, 0.09, 0, 0.06, 0.11, 0.05, guardCol, 0, 0, 0.3);
    b.addBox( 0.20, 0.09, 0, 0.06, 0.11, 0.05, guardCol, 0, 0, -0.3);
  } else {
    b.addBox(0, 0.04, 0, 0.38, 0.04, 0.05, guardCol);
  }

  // Diamond-profile Greatsword Blade from y=0.06 to y=bladeLen
  const y0 = 0.06;
  const yTipBase = bladeLen - 0.24;
  const yTip = bladeLen;
  const t = 0.022; // half thickness
  const hw = width;
  const hw2 = width * 0.72;

  // Front and Back diamond bevels (left/right halves so central fuller/ridge catches light!)
  const fC0 = [0, y0, t], fC1 = [0, yTipBase, t * 0.7];
  const bC0 = [0, y0, -t], bC1 = [0, yTipBase, -t * 0.7];
  const l0 = [-hw, y0, 0], l1 = [-hw2, yTipBase, 0];
  const r0 = [ hw, y0, 0], r1 = [ hw2, yTipBase, 0];
  const tip = [0, yTip, 0];

  b.addQuad(l0, fC0, fC1, l1, bladeCol);
  b.addQuad(fC0, r0, r1, fC1, bladeCol);
  b.addQuad(r0, bC0, bC1, r1, bladeCol);
  b.addQuad(bC0, l0, l1, bC1, bladeCol);

  // Tip pyramid
  b.addTri(l1, fC1, tip, bladeCol);
  b.addTri(fC1, r1, tip, bladeCol);
  b.addTri(r1, bC1, tip, bladeCol);
  b.addTri(bC1, l1, tip, bladeCol);

  // Central fuller / spine accent
  b.addBox(0, (y0 + yTipBase) * 0.45, 0, width * 0.24, (yTipBase - y0) * 0.78, t * 2.18, ridgeCol);

  // Obsidian serrated notches along outer edge
  if (style === 'obsidian') {
    for (let i = 0; i < 4; i++) {
      const sy = y0 + 0.22 + i * 0.28;
      b.addBox(-hw * 0.92, sy, 0, 0.055, 0.09, 0.025, ridgeCol, 0, 0, 0.55);
      b.addBox( hw * 0.92, sy + 0.12, 0, 0.055, 0.09, 0.025, ridgeCol, 0, 0, -0.55);
    }
  }

  return b.build();
}

export function buildBossWeaponGeometry(type) {
  const b = createMeshBuilder();
  if (type === 'warden_axe') {
    // Huge rusted iron battleaxe (length ~2.4m along +Y)
    b.addCylinder(0, 0.95, 0, 0.042, 0.048, 2.35, 8, [0.22, 0.16, 0.12]);
    b.addSphere(0, -0.24, 0, 0.065, 5, 8, [0.35, 0.34, 0.36]);
    // Axe head collar + dual-crescent heavy rusted blade + bright bevel edge
    b.addBox(0, 1.88, 0, 0.18, 0.24, 0.16, [0.30, 0.28, 0.28]);
    b.addBox(0.32, 1.90, 0, 0.46, 0.54, 0.055, [0.46, 0.35, 0.28]);
    b.addBox(0.56, 1.90, 0, 0.07, 0.62, 0.025, [0.85, 0.68, 0.32]); // keen iron-gold glint edge!
    b.addBox(-0.20, 1.90, 0, 0.22, 0.20, 0.04, [0.38, 0.32, 0.30]);
    b.addBox(0, 2.24, 0, 0.07, 0.34, 0.05, [0.65, 0.62, 0.58]); // spear point
  } else if (type === 'cinder_halberd') {
    // Tall blazing inquisitor greatspear / halberd (length ~2.7m)
    b.addCylinder(0, 1.10, 0, 0.036, 0.04, 2.55, 8, [0.18, 0.15, 0.16]);
    b.addBox(0, 2.15, 0, 0.14, 0.18, 0.12, [0.76, 0.55, 0.22]);
    b.addBox(0.24, 2.15, 0, 0.38, 0.44, 0.04, [0.88, 0.34, 0.12]);
    b.addBox(-0.18, 2.18, 0, 0.22, 0.10, 0.035, [0.85, 0.65, 0.25], 0, 0, -0.35);
    b.addBox(0, 2.55, 0, 0.08, 0.56, 0.04, [1.0, 0.72, 0.32]);
  } else {
    // Sovereign of Cinder colossal abyssal greatsword (length ~2.85m)
    b.addSphere(0, -0.38, 0, 0.07, 5, 8, [0.85, 0.66, 0.24]);
    b.addCylinder(0, -0.15, 0, 0.04, 0.042, 0.46, 8, [0.16, 0.12, 0.12]);
    b.addBox(0, 0.08, 0, 0.64, 0.07, 0.08, [0.85, 0.64, 0.22]);
    b.addBox(-0.28, 0.16, 0, 0.08, 0.16, 0.06, [0.85, 0.64, 0.22], 0, 0, 0.35);
    b.addBox( 0.28, 0.16, 0, 0.08, 0.16, 0.06, [0.85, 0.64, 0.22], 0, 0, -0.35);
    b.addBox(0, 1.35, 0, 0.22, 2.30, 0.065, [0.18, 0.17, 0.20]);
    b.addBox(0, 1.35, 0, 0.06, 2.10, 0.08, [0.95, 0.55, 0.18]);
    b.addBox(0, 2.66, 0, 0.13, 0.34, 0.04, [0.22, 0.20, 0.24]);
  }
  return b.build();
}

export function buildKnightParts(armorStyle = 'medium') {
  // Colors vary by equipped armor set!
  let plate = [0.54, 0.57, 0.62];
  let trim = [0.76, 0.64, 0.38];
  let dark = [0.18, 0.19, 0.22];
  let cape = [0.46, 0.11, 0.11];
  let scaleArm = 1.0;

  if (armorStyle === 'light') {
    plate = [0.25, 0.27, 0.31];
    trim = [0.58, 0.62, 0.66];
    dark = [0.12, 0.13, 0.15];
    cape = [0.15, 0.26, 0.30];
    scaleArm = 0.88;
  } else if (armorStyle === 'heavy') {
    plate = [0.36, 0.37, 0.40];
    trim = [0.78, 0.58, 0.25];
    dark = [0.16, 0.15, 0.16];
    cape = [0.28, 0.18, 0.10];
    scaleArm = 1.24;
  }

  // Torso
  const torso = createMeshBuilder();
  torso.addBox(0, 0.22, 0, 0.44 * scaleArm, 0.48, 0.28 * scaleArm, plate);
  torso.addBox(0, 0.02, 0, 0.38 * scaleArm, 0.18, 0.24 * scaleArm, dark);
  torso.addBox(0, 0.42, 0, 0.48 * scaleArm, 0.09, 0.30 * scaleArm, trim);
  // Pauldrons
  torso.addBox(-0.30 * scaleArm, 0.38, 0, 0.20 * scaleArm, 0.18, 0.24 * scaleArm, plate, 0, 0, 0.25);
  torso.addBox( 0.30 * scaleArm, 0.38, 0, 0.20 * scaleArm, 0.18, 0.24 * scaleArm, plate, 0, 0, -0.25);

  // Helm
  const head = createMeshBuilder();
  head.addCylinder(0, 0.14, 0, 0.135, 0.125, 0.28, 8, plate);
  head.addSphere(0, 0.28, 0, 0.125, 5, 8, plate);
  head.addBox(0, 0.17, 0.125, 0.18, 0.04, 0.04, [0.06, 0.06, 0.08]); // visor slit
  head.addBox(0, 0.34, -0.02, 0.04, 0.10, 0.22, trim); // helm crest
  if (armorStyle === 'heavy') {
    head.addBox(-0.14, 0.26, 0, 0.05, 0.14, 0.06, trim, 0, 0, 0.3);
    head.addBox( 0.14, 0.26, 0, 0.05, 0.14, 0.06, trim, 0, 0, -0.3);
  }

  // Cape (pivot at upper back)
  const capeMesh = createMeshBuilder();
  capeMesh.addBox(0, -0.45, -0.02, 0.42, 0.90, 0.03, cape);

  // Limb segment (pivot at top joint, extends downward)
  const arm = createMeshBuilder();
  arm.addCylinder(0, -0.18, 0, 0.075 * scaleArm, 0.062 * scaleArm, 0.36, 8, plate);
  arm.addSphere(0, -0.38, 0, 0.065 * scaleArm, 4, 8, dark);

  const thigh = createMeshBuilder();
  thigh.addCylinder(0, -0.21, 0, 0.095 * scaleArm, 0.078 * scaleArm, 0.42, 8, dark);
  thigh.addSphere(0, -0.42, 0.015, 0.075 * scaleArm, 4, 8, plate); // knee joint

  const shin = createMeshBuilder();
  shin.addCylinder(0, -0.19, 0, 0.078 * scaleArm, 0.066 * scaleArm, 0.38, 8, plate);
  shin.addBox(0, -0.39, 0.04, 0.12 * scaleArm, 0.08, 0.22, dark);

  return {
    torso: torso.build(),
    head: head.build(),
    cape: capeMesh.build(),
    arm: arm.build(),
    thigh: thigh.build(),
    shin: shin.build()
  };
}

export function buildBossParts(bossId) {
  let primary = [0.34, 0.30, 0.29];
  let secondary = [0.18, 0.16, 0.17];
  let accent = [0.78, 0.56, 0.22];
  let eyeGlow = [0.95, 0.42, 0.12];
  let scale = 1.38;

  if (bossId === 'cinder_inquisitor') {
    primary = [0.22, 0.18, 0.20];
    secondary = [0.36, 0.12, 0.10];
    accent = [0.92, 0.45, 0.16];
    eyeGlow = [1.0, 0.55, 0.15];
    scale = 1.48;
  } else if (bossId === 'sovereign_cinder') {
    primary = [0.18, 0.19, 0.22];
    secondary = [0.12, 0.11, 0.14];
    accent = [0.95, 0.72, 0.28];
    eyeGlow = [1.0, 0.78, 0.30];
    scale = 1.66;
  }

  const torso = createMeshBuilder();
  torso.addBox(0, 0.32 * scale, 0, 0.58 * scale, 0.62 * scale, 0.36 * scale, primary);
  torso.addBox(0, 0.04 * scale, 0, 0.48 * scale, 0.22 * scale, 0.30 * scale, secondary);
  torso.addBox(0, 0.56 * scale, 0, 0.64 * scale, 0.12 * scale, 0.38 * scale, accent);
  // Massive boss pauldrons
  torso.addBox(-0.42 * scale, 0.52 * scale, 0, 0.28 * scale, 0.26 * scale, 0.32 * scale, primary, 0, 0, 0.30);
  torso.addBox( 0.42 * scale, 0.52 * scale, 0, 0.28 * scale, 0.26 * scale, 0.32 * scale, primary, 0, 0, -0.30);
  // Spikes / mantle
  torso.addBox(-0.48 * scale, 0.66 * scale, 0, 0.08 * scale, 0.22 * scale, 0.08 * scale, accent, 0, 0, 0.45);
  torso.addBox( 0.48 * scale, 0.66 * scale, 0, 0.08 * scale, 0.22 * scale, 0.08 * scale, accent, 0, 0, -0.45);

  const head = createMeshBuilder();
  head.addCylinder(0, 0.16 * scale, 0, 0.16 * scale, 0.14 * scale, 0.32 * scale, 8, primary);
  head.addSphere(0, 0.32 * scale, 0, 0.14 * scale, 5, 8, primary);
  head.addBox(0, 0.20 * scale, 0.14 * scale, 0.20 * scale, 0.045 * scale, 0.04 * scale, eyeGlow);
  if (bossId === 'warden') {
    head.addBox(-0.15 * scale, 0.30 * scale, 0, 0.05 * scale, 0.24 * scale, 0.06 * scale, accent, 0, 0, 0.35);
    head.addBox( 0.15 * scale, 0.30 * scale, 0, 0.05 * scale, 0.24 * scale, 0.06 * scale, accent, 0, 0, -0.35);
  } else if (bossId === 'cinder_inquisitor') {
    // Tall pointed inquisitor mitre helm
    head.addCylinder(0, 0.48 * scale, 0, 0.14 * scale, 0.03 * scale, 0.38 * scale, 6, secondary);
  } else {
    // Crown of Cinder spikes
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * Math.PI * 2;
      head.addBox(Math.cos(a) * 0.14 * scale, 0.40 * scale, Math.sin(a) * 0.14 * scale, 0.04 * scale, 0.24 * scale, 0.04 * scale, accent);
    }
  }

  const cape = createMeshBuilder();
  cape.addBox(0, -0.58 * scale, -0.02, 0.56 * scale, 1.15 * scale, 0.04, secondary);

  const arm = createMeshBuilder();
  arm.addCylinder(0, -0.24 * scale, 0, 0.10 * scale, 0.085 * scale, 0.48 * scale, 8, primary);
  arm.addSphere(0, -0.50 * scale, 0, 0.085 * scale, 4, 8, accent);

  const leg = createMeshBuilder();
  leg.addCylinder(0, -0.28 * scale, 0, 0.12 * scale, 0.10 * scale, 0.56 * scale, 8, secondary);
  leg.addCylinder(0, -0.72 * scale, 0, 0.10 * scale, 0.085 * scale, 0.44 * scale, 8, primary);
  leg.addBox(0, -0.96 * scale, 0.06 * scale, 0.16 * scale, 0.10 * scale, 0.28 * scale, secondary);

  return {
    torso: torso.build(),
    head: head.build(),
    cape: cape.build(),
    arm: arm.build(),
    leg: leg.build(),
    scale
  };
}

export function buildPillarGeometry(radius = 0.9, height = 5.4) {
  const b = createMeshBuilder();
  const stoneDark = [0.22, 0.23, 0.26];
  const stoneMid = [0.30, 0.31, 0.35];
  const stoneTrim = [0.38, 0.37, 0.39];

  // Plinth base
  b.addBox(0, 0.28, 0, radius * 2.4, 0.56, radius * 2.4, stoneDark);
  b.addBox(0, 0.68, 0, radius * 2.1, 0.24, radius * 2.1, stoneTrim);
  // Fluted main shaft (8-sided)
  b.addCylinder(0, height * 0.5 + 0.3, 0, radius, radius * 0.92, height - 1.0, 8, stoneMid);
  // Capital
  b.addBox(0, height - 0.15, 0, radius * 2.25, 0.35, radius * 2.25, stoneTrim);
  b.addBox(0, height + 0.15, 0, radius * 2.45, 0.28, radius * 2.45, stoneDark);
  return b.build();
}

export function buildArenaAndCourtyardGeometry() {
  const b = createMeshBuilder();
  const floorArena = [0.22, 0.23, 0.25];
  const floorCenter = [0.28, 0.27, 0.28];
  const rimCol = [0.32, 0.32, 0.35];
  const wallCol = [0.17, 0.18, 0.21];
  const wallTrim = [0.27, 0.27, 0.30];

  // Circular Arena Ground (radius 18.2m, y = 0)
  b.addDisc(0, 0, 0, 18.4, 40, floorArena);
  b.addDisc(0, 0.015, 0, 12.0, 32, [0.24, 0.25, 0.27]);
  b.addDisc(0, 0.025, 0, 5.5, 24, floorCenter);

  // Arena circular perimeter walls (leave South archway gap around z = +18, x in [-3.4, +3.4])
  const wallSegs = 36;
  const rWall = 18.4;
  for (let i = 0; i < wallSegs; i++) {
    const a0 = (i / wallSegs) * Math.PI * 2;
    const a1 = ((i + 1) / wallSegs) * Math.PI * 2;
    const am = (a0 + a1) * 0.5;
    const mx = Math.sin(am) * rWall;
    const mz = Math.cos(am) * rWall;
    // Skip South gate opening at z > 16 and |x| < 3.6
    if (mz > 16.0 && Math.abs(mx) < 3.6) continue;
    const segLen = 2 * rWall * Math.sin(Math.PI / wallSegs) + 0.3;
    b.addBox(mx, 3.0, mz, segLen, 6.0, 1.1, wallCol, 0, am, 0);
    b.addBox(mx, 0.45, mz, segLen, 0.9, 1.45, rimCol, 0, am, 0);
    // Battlement / buttress every 3 segments
    if (i % 3 === 0) {
      b.addBox(mx, 3.6, mz, 1.2, 7.2, 1.6, wallTrim, 0, am, 0);
    }
  }

  // South Gate Archway framing the Fog Wall (at z = 17.8)
  b.addBox(-3.6, 3.0, 17.8, 1.2, 6.0, 1.6, wallTrim);
  b.addBox( 3.6, 3.0, 17.8, 1.2, 6.0, 1.6, wallTrim);
  b.addBox(0, 5.8, 17.8, 8.6, 1.4, 1.7, wallTrim);

  // Sanctuary Courtyard Ground (South of Fog Wall: z = 17.8 to 31.5, x = -9 to +9)
  b.addPlane(0, 0.01, 24.8, 18.0, 14.2, [0.21, 0.21, 0.23]);
  // Courtyard side walls & back wall
  b.addBox(-8.6, 2.5, 24.8, 1.0, 5.0, 14.2, wallCol);
  b.addBox( 8.6, 2.5, 24.8, 1.0, 5.0, 14.2, wallCol);
  b.addBox(0, 2.5, 31.6, 18.2, 5.0, 1.0, wallCol);
  b.addBox(-8.6, 0.35, 24.8, 1.35, 0.7, 14.2, rimCol);
  b.addBox( 8.6, 0.35, 24.8, 1.35, 0.7, 14.2, rimCol);
  b.addBox(0, 0.35, 31.6, 18.2, 0.7, 1.35, rimCol);

  // Courtyard cobblestone path leading to Fog Wall
  b.addPlane(0, 0.025, 23.6, 3.4, 11.6, [0.29, 0.28, 0.29]);

  return b.build();
}

export function buildBonfireGeometry() {
  const b = createMeshBuilder();
  const stone = [0.25, 0.24, 0.24];
  const ash = [0.14, 0.13, 0.13];
  const ember = [0.85, 0.32, 0.08];
  const steel = [0.46, 0.45, 0.48];

  b.addCylinder(0, 0.08, 0, 0.95, 0.55, 0.16, 10, ash);
  b.addCylinder(0, 0.14, 0, 0.42, 0.25, 0.10, 8, ember);
  // Ring of stones
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI * 2;
    b.addBox(Math.cos(a) * 0.85, 0.14, Math.sin(a) * 0.85, 0.32, 0.24, 0.28, stone, 0, a, 0.15);
  }
  // Coiled Bonfire Sword planted at angle
  b.addBox(0, 0.75, 0, 0.06, 1.45, 0.04, steel, 0.12, 0.3, -0.08);
  b.addBox(0.06, 1.15, -0.04, 0.34, 0.05, 0.05, steel, 0.12, 0.3, -0.08);
  b.addSphere(0.09, 1.42, -0.08, 0.065, 4, 6, steel);
  return b.build();
}

export function buildBlacksmithGeometry() {
  const b = createMeshBuilder();
  const stone = [0.25, 0.24, 0.26];
  const ember = [0.95, 0.40, 0.08];
  const iron = [0.22, 0.23, 0.26];
  const leather = [0.36, 0.22, 0.14];
  const skin = [0.68, 0.52, 0.42];

  // Forge hearth
  b.addBox(0.9, 0.55, -0.4, 1.2, 1.1, 1.0, stone);
  b.addBox(0.9, 1.35, -0.65, 0.7, 0.9, 0.6, stone);
  b.addBox(0.9, 0.72, 0.05, 0.65, 0.45, 0.25, ember);
  // Anvil
  b.addBox(-0.6, 0.25, 0.2, 0.55, 0.5, 0.42, [0.28, 0.20, 0.14]); // wood stump
  b.addBox(-0.6, 0.65, 0.2, 0.72, 0.28, 0.28, iron);
  b.addBox(-0.98, 0.68, 0.2, 0.24, 0.18, 0.16, iron);
  // Blacksmith NPC standing behind anvil
  b.addCylinder(0, 0.45, -0.1, 0.13, 0.11, 0.9, 8, [0.18, 0.16, 0.16]);
  b.addBox(0, 1.15, -0.1, 0.48, 0.56, 0.30, leather);
  b.addSphere(0, 1.62, -0.1, 0.16, 5, 8, skin);
  b.addBox(0, 1.54, 0.03, 0.22, 0.18, 0.10, [0.55, 0.52, 0.48]); // beard
  b.addCylinder(-0.32, 1.20, 0.08, 0.09, 0.08, 0.42, 6, skin);
  b.addCylinder( 0.32, 1.20, 0.08, 0.09, 0.08, 0.42, 6, skin);
  b.addBox(0.32, 0.95, 0.32, 0.06, 0.42, 0.06, [0.35, 0.22, 0.14], 1.1, 0, 0); // hammer handle
  b.addBox(0.32, 0.85, 0.50, 0.14, 0.16, 0.22, iron);
  return b.build();
}

export function buildShadowDiscGeometry() {
  const b = createMeshBuilder();
  b.addDisc(0, 0, 0, 1.0, 16, [0, 0, 0]);
  return b.build();
}

export function buildFogWallGeometry() {
  const b = createMeshBuilder();
  b.addPlane(0, 2.7, 0, 6.2, 5.4, [0.85, 0.88, 0.94], true, true);
  return b.build();
}

export function buildOrbGeometry() {
  const b = createMeshBuilder();
  b.addSphere(0, 0, 0, 0.28, 6, 10, [0.45, 0.92, 0.82]);
  return b.build();
}
