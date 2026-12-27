import { mat4 } from './math.js';

const LIT_VS = `#version 300 es
precision highp float;

layout(location = 0) in vec3 aPos;
layout(location = 1) in vec3 aNormal;
layout(location = 2) in vec3 aColor;
layout(location = 3) in vec2 aUV;

uniform mat4 uModel;
uniform mat4 uViewProj;

out vec3 vWorldPos;
out vec3 vNormal;
out vec3 vColor;
out vec2 vUV;

void main() {
  vec4 wp = uModel * vec4(aPos, 1.0);
  vWorldPos = wp.xyz;
  vNormal = mat3(uModel) * aNormal;
  vColor = aColor;
  vUV = aUV;
  gl_Position = uViewProj * wp;
}
`;

const LIT_FS = `#version 300 es
precision highp float;

#define MAX_LIGHTS 6

in vec3 vWorldPos;
in vec3 vNormal;
in vec3 vColor;
in vec2 vUV;

uniform vec3 uCameraPos;
uniform vec3 uEmissive;
uniform vec3 uTint;
uniform float uAlpha;
uniform float uIsFloor;
uniform vec3 uFogColor;
uniform float uFogStart;
uniform float uFogEnd;

uniform int uNumLights;
uniform vec3 uLightPos[MAX_LIGHTS];
uniform vec3 uLightColor[MAX_LIGHTS];
uniform float uLightRadius[MAX_LIGHTS];

out vec4 fragColor;

void main() {
  vec3 N = normalize(vNormal);
  vec3 V = normalize(uCameraPos - vWorldPos);

  vec3 baseCol = vColor * uTint;

  // Procedural gothic stone tile lines & subtle moss/wear on floor
  if (uIsFloor > 0.5) {
    float gx = abs(fract(vWorldPos.x * 0.5) - 0.5);
    float gz = abs(fract(vWorldPos.z * 0.5) - 0.5);
    float tileEdge = smoothstep(0.02, 0.055, min(gx, gz));
    float r = length(vWorldPos.xz);
    float ringLine = smoothstep(0.05, 0.14, abs(fract(r * 0.25) - 0.5));
    float stoneVar = sin(vWorldPos.x * 1.7) * cos(vWorldPos.z * 1.7) * 0.04;
    baseCol *= (0.86 + 0.14 * tileEdge) * (0.93 + 0.07 * ringLine) + stoneVar;
  }

  // Hemisphere ambient
  float hemi = N.y * 0.5 + 0.5;
  vec3 ambient = mix(vec3(0.07, 0.07, 0.08), vec3(0.20, 0.23, 0.29), hemi);

  // Moonlight directional light
  vec3 L = normalize(vec3(0.45, 0.82, 0.35));
  float NdotL = max(dot(N, L), 0.0);
  vec3 H = normalize(L + V);
  float spec = pow(max(dot(N, H), 0.0), 28.0) * 0.35;
  vec3 dirLight = vec3(0.55, 0.60, 0.70) * NdotL + vec3(0.7, 0.74, 0.82) * spec;

  // Rim highlight for sharp gothic silhouettes
  float rim = pow(1.0 - max(dot(N, V), 0.0), 3.2) * 0.22;
  vec3 rimCol = vec3(0.32, 0.38, 0.48) * rim;

  // Dynamic point lights
  vec3 pointAccum = vec3(0.0);
  for (int i = 0; i < MAX_LIGHTS; i++) {
    if (i >= uNumLights) break;
    vec3 toL = uLightPos[i] - vWorldPos;
    float dist = length(toL);
    float rad = max(uLightRadius[i], 0.01);
    if (dist < rad) {
      vec3 ld = toL / max(dist, 0.001);
      float att = pow(1.0 - dist / rad, 1.8);
      float diff = max(dot(N, ld), 0.0);
      vec3 lh = normalize(ld + V);
      float pSpec = pow(max(dot(N, lh), 0.0), 24.0) * 0.4;
      pointAccum += uLightColor[i] * att * (diff + pSpec);
    }
  }

  vec3 lit = baseCol * (ambient + dirLight + pointAccum) + rimCol + uEmissive;

  // Atmospheric distance fog
  float camDist = length(uCameraPos - vWorldPos);
  float fogF = clamp((camDist - uFogStart) / max(uFogEnd - uFogStart, 0.01), 0.0, 1.0);
  lit = mix(lit, uFogColor, fogF * 0.88);

  fragColor = vec4(lit, uAlpha);
}
`;

const FX_VS = `#version 300 es
precision highp float;

layout(location = 0) in vec3 aPos;
layout(location = 1) in vec4 aColor;
layout(location = 2) in vec2 aUV;

uniform mat4 uViewProj;

out vec4 vColor;
out vec2 vUV;

void main() {
  vColor = aColor;
  vUV = aUV;
  gl_Position = uViewProj * vec4(aPos, 1.0);
}
`;

const FX_FS = `#version 300 es
precision highp float;

in vec4 vColor;
in vec2 vUV;

uniform float uMode; // 0 = particle soft disc, 1 = trail ribbon, 2 = fog wall

uniform float uTime;

out vec4 fragColor;

void main() {
  if (uMode > 1.5) {
    // Shimmering Souls Fog Wall
    float edgeFade = smoothstep(0.0, 0.16, vUV.x) * smoothstep(1.0, 0.84, vUV.x) *
                     smoothstep(0.0, 0.12, vUV.y) * smoothstep(1.0, 0.88, vUV.y);
    float w1 = sin(vUV.x * 12.0 + uTime * 1.8 + sin(vUV.y * 6.0 - uTime * 1.2));
    float w2 = cos(vUV.y * 10.0 - uTime * 2.1 + cos(vUV.x * 8.0 + uTime));
    float mist = 0.55 + 0.45 * (w1 * 0.5 + w2 * 0.5);
    vec3 col = mix(vec3(0.45, 0.52, 0.62), vec3(0.88, 0.90, 0.96), mist);
    fragColor = vec4(col * 1.15, edgeFade * (0.36 + mist * 0.34) * vColor.a);
    return;
  }

  if (uMode > 0.5) {
    // Sword ribbon trail: U = along tail (0 head -> 1 tail), V = blade base (0) to tip (1)
    float tailFade = pow(clamp(1.0 - vUV.x, 0.0, 1.0), 1.9);
    float headSoft = smoothstep(0.0, 0.06, vUV.x);
    float bladeSharp = pow(clamp(vUV.y, 0.0, 1.0), 1.35);
    float alpha = tailFade * headSoft * bladeSharp * vColor.a;
    vec3 col = vColor.rgb * (0.9 + 0.8 * bladeSharp);
    fragColor = vec4(col, alpha);
    return;
  }

  // Particle soft glow disc
  vec2 d = vUV * 2.0 - 1.0;
  float r2 = dot(d, d);
  if (r2 > 1.0) discard;
  float falloff = pow(1.0 - r2, 1.8);
  fragColor = vec4(vColor.rgb, vColor.a * falloff);
}
`;

export class WebGLRenderer {
  constructor(canvas) {
    this.canvas = canvas;
    const gl = canvas.getContext('webgl2', {
      antialias: true,
      alpha: false,
      powerPreference: 'high-performance'
    });
    if (!gl) {
      throw new Error('WebGL2 is not supported in this browser.');
    }
    this.gl = gl;

    this.litProg = this._createProgram(LIT_VS, LIT_FS);
    this.fxProg = this._createProgram(FX_VS, FX_FS);

    this.litLocs = this._getUniforms(this.litProg, [
      'uModel', 'uViewProj', 'uCameraPos', 'uEmissive', 'uTint', 'uAlpha', 'uIsFloor',
      'uFogColor', 'uFogStart', 'uFogEnd', 'uNumLights'
    ]);
    for (let i = 0; i < 6; i++) {
      this.litLocs[`uLightPos[${i}]`] = gl.getUniformLocation(this.litProg, `uLightPos[${i}]`);
      this.litLocs[`uLightColor[${i}]`] = gl.getUniformLocation(this.litProg, `uLightColor[${i}]`);
      this.litLocs[`uLightRadius[${i}]`] = gl.getUniformLocation(this.litProg, `uLightRadius[${i}]`);
    }

    this.fxLocs = this._getUniforms(this.fxProg, ['uViewProj', 'uMode', 'uTime']);

    this.view = mat4.create();
    this.proj = mat4.create();
    this.viewProj = mat4.create();
    this.cameraPos = new Float32Array([0, 4, 10]);
    this.fogColor = new Float32Array([0.047, 0.055, 0.072]);

    gl.enable(gl.DEPTH_TEST);
    gl.enable(gl.CULL_FACE);
    gl.cullFace(gl.BACK);
  }

  _compileShader(type, src) {
    const gl = this.gl;
    const sh = gl.createShader(type);
    gl.shaderSource(sh, src);
    gl.compileShader(sh);
    if (!gl.getShaderParameter(sh, gl.COMPILE_STATUS)) {
      const info = gl.getShaderInfoLog(sh);
      gl.deleteShader(sh);
      throw new Error(`Shader compile error: ${info}`);
    }
    return sh;
  }

  _createProgram(vsSrc, fsSrc) {
    const gl = this.gl;
    const vs = this._compileShader(gl.VERTEX_SHADER, vsSrc);
    const fs = this._compileShader(gl.FRAGMENT_SHADER, fsSrc);
    const prog = gl.createProgram();
    gl.attachShader(prog, vs);
    gl.attachShader(prog, fs);
    gl.linkProgram(prog);
    if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) {
      throw new Error(`Program link error: ${gl.getProgramInfoLog(prog)}`);
    }
    gl.deleteShader(vs);
    gl.deleteShader(fs);
    return prog;
  }

  _getUniforms(prog, names) {
    const map = {};
    for (const n of names) {
      map[n] = this.gl.getUniformLocation(prog, n);
    }
    return map;
  }

  resize(width, height) {
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const w = Math.max(1, Math.floor(width * dpr));
    const h = Math.max(1, Math.floor(height * dpr));
    if (this.canvas.width !== w || this.canvas.height !== h) {
      this.canvas.width = w;
      this.canvas.height = h;
    }
    this.gl.viewport(0, 0, w, h);
    return { w, h, aspect: w / h };
  }

  uploadMesh(geom) {
    const gl = this.gl;
    const vao = gl.createVertexArray();
    gl.bindVertexArray(vao);

    const makeBuf = (loc, data, size) => {
      const buf = gl.createBuffer();
      gl.bindBuffer(gl.ARRAY_BUFFER, buf);
      gl.bufferData(gl.ARRAY_BUFFER, data, gl.STATIC_DRAW);
      gl.enableVertexAttribArray(loc);
      gl.vertexAttribPointer(loc, size, gl.FLOAT, false, 0, 0);
      return buf;
    };

    const bufs = [
      makeBuf(0, geom.positions, 3),
      makeBuf(1, geom.normals, 3),
      makeBuf(2, geom.colors, 3),
      makeBuf(3, geom.uvs, 2)
    ];

    const ibo = gl.createBuffer();
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, ibo);
    gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, geom.indices, gl.STATIC_DRAW);

    gl.bindVertexArray(null);
    return { vao, indexCount: geom.indexCount, bufs, ibo };
  }

  createDynamicFxMesh(maxVertices) {
    const gl = this.gl;
    const vao = gl.createVertexArray();
    gl.bindVertexArray(vao);

    // Interleaved: pos(3) + color(4) + uv(2) = 9 floats = 36 bytes
    const stride = 9 * 4;
    const vbo = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, vbo);
    gl.bufferData(gl.ARRAY_BUFFER, maxVertices * stride, gl.DYNAMIC_DRAW);

    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 3, gl.FLOAT, false, stride, 0);
    gl.enableVertexAttribArray(1);
    gl.vertexAttribPointer(1, 4, gl.FLOAT, false, stride, 3 * 4);
    gl.enableVertexAttribArray(2);
    gl.vertexAttribPointer(2, 2, gl.FLOAT, false, stride, 7 * 4);

    gl.bindVertexArray(null);
    return { vao, vbo, data: new Float32Array(maxVertices * 9), maxVertices };
  }

  beginFrame(eye, target, fovRad, aspect, lights) {
    const gl = this.gl;
    this.cameraPos.set(eye);
    mat4.lookAt(this.view, eye, target, [0, 1, 0]);
    mat4.perspective(this.proj, fovRad, aspect, 0.15, 110.0);
    mat4.multiply(this.viewProj, this.proj, this.view);

    gl.clearColor(this.fogColor[0], this.fogColor[1], this.fogColor[2], 1.0);
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);

    gl.useProgram(this.litProg);
    gl.uniformMatrix4fv(this.litLocs.uViewProj, false, this.viewProj);
    gl.uniform3fv(this.litLocs.uCameraPos, this.cameraPos);
    gl.uniform3fv(this.litLocs.uFogColor, this.fogColor);
    gl.uniform1f(this.litLocs.uFogStart, 18.0);
    gl.uniform1f(this.litLocs.uFogEnd, 54.0);

    const count = Math.min(lights.length, 6);
    gl.uniform1i(this.litLocs.uNumLights, count);
    for (let i = 0; i < count; i++) {
      const l = lights[i];
      gl.uniform3fv(this.litLocs[`uLightPos[${i}]`], l.pos);
      gl.uniform3fv(this.litLocs[`uLightColor[${i}]`], l.color);
      gl.uniform1f(this.litLocs[`uLightRadius[${i}]`], l.radius);
    }
  }

  drawMesh(gpuMesh, modelMat, opts = {}) {
    const gl = this.gl;
    gl.useProgram(this.litProg);
    gl.uniformMatrix4fv(this.litLocs.uModel, false, modelMat);
    gl.uniform3f(
      this.litLocs.uEmissive,
      opts.emissive ? opts.emissive[0] : 0,
      opts.emissive ? opts.emissive[1] : 0,
      opts.emissive ? opts.emissive[2] : 0
    );
    gl.uniform3f(
      this.litLocs.uTint,
      opts.tint ? opts.tint[0] : 1,
      opts.tint ? opts.tint[1] : 1,
      opts.tint ? opts.tint[2] : 1
    );
    gl.uniform1f(this.litLocs.uAlpha, opts.alpha !== undefined ? opts.alpha : 1.0);
    gl.uniform1f(this.litLocs.uIsFloor, opts.isFloor ? 1.0 : 0.0);

    gl.bindVertexArray(gpuMesh.vao);
    gl.drawElements(gl.TRIANGLES, gpuMesh.indexCount, gl.UNSIGNED_INT, 0);
  }

  drawShadowDisc(shadowMesh, x, z, radius, alpha = 0.42) {
    const gl = this.gl;
    const m = mat4.create();
    mat4.translate(m, m, [x, 0.032, z]);
    mat4.scale(m, m, [radius, 1, radius]);

    gl.enable(gl.BLEND);
    gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
    gl.depthMask(false);
    this.drawMesh(shadowMesh, m, { tint: [0.02, 0.02, 0.03], alpha });
    gl.depthMask(true);
    gl.disable(gl.BLEND);
  }

  drawDynamicFx(fxMesh, vertexCount, mode, additive = true, time = 0) {
    if (vertexCount <= 0) return;
    const gl = this.gl;
    gl.useProgram(this.fxProg);
    gl.uniformMatrix4fv(this.fxLocs.uViewProj, false, this.viewProj);
    gl.uniform1f(this.fxLocs.uMode, mode);
    gl.uniform1f(this.fxLocs.uTime, time);

    gl.disable(gl.CULL_FACE);
    gl.enable(gl.BLEND);
    if (additive) {
      gl.blendFunc(gl.SRC_ALPHA, gl.ONE);
    } else {
      gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
    }
    gl.depthMask(false);

    gl.bindVertexArray(fxMesh.vao);
    gl.bindBuffer(gl.ARRAY_BUFFER, fxMesh.vbo);
    gl.bufferSubData(gl.ARRAY_BUFFER, 0, fxMesh.data.subarray(0, vertexCount * 9));
    gl.drawArrays(gl.TRIANGLES, 0, vertexCount);

    gl.depthMask(true);
    gl.disable(gl.BLEND);
    gl.enable(gl.CULL_FACE);
  }
}
