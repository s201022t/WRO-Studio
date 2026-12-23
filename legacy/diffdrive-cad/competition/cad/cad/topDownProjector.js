const UNIT_TO_MM = {
    mm: 1,
    cm: 10,
    m: 1000,
    inch: 25.4,
};
/**
 * Transform raw CAD vertices into normalized robot-space coordinates (in mm):
 * X = right (-width/2 .. +width/2)
 * Y = forward (-length/2 .. +length/2)
 * Z = up (0 .. height)
 */
function normalizeMeshToTopDown(mesh, settings) {
    const scale = UNIT_TO_MM[settings.unit];
    const srcPos = mesh.positions;
    const srcNorm = mesh.normals;
    const vertCount = srcPos.length / 3;
    const outPos = new Float32Array(srcPos.length);
    const outNorm = new Float32Array(srcNorm.length);
    // Treat the previous 180° orientation as the new 0° baseline
    const yawRad = ((settings.yawDeg + 180) * Math.PI) / 180;
    const cosY = Math.cos(yawRad);
    const sinY = Math.sin(yawRad);
    let minX = Infinity, maxX = -Infinity;
    let minY = Infinity, maxY = -Infinity;
    let minZ = Infinity, maxZ = -Infinity;
    for (let i = 0; i < vertCount; i++) {
        const idx = i * 3;
        const vx = srcPos[idx] * scale;
        const vy = srcPos[idx + 1] * scale;
        const vz = srcPos[idx + 2] * scale;
        const nx = srcNorm[idx];
        const ny = srcNorm[idx + 1];
        const nz = srcNorm[idx + 2];
        // Map selected UpAxis to +Z
        let ax = vx, ay = vy, az = vz;
        let anx = nx, any = ny, anz = nz;
        if (settings.upAxis === 'y') {
            ax = vx;
            ay = -vz;
            az = vy;
            anx = nx;
            any = -nz;
            anz = ny;
        }
        else if (settings.upAxis === 'x') {
            ax = vy;
            ay = vz;
            az = vx;
            anx = ny;
            any = nz;
            anz = nx;
        }
        // Apply yaw rotation around Up (+Z)
        const rx = ax * cosY - ay * sinY;
        const ry = ax * sinY + ay * cosY;
        const rz = az;
        const rnx = anx * cosY - any * sinY;
        const rny = anx * sinY + any * cosY;
        const rnz = anz;
        outPos[idx] = rx;
        outPos[idx + 1] = ry;
        outPos[idx + 2] = rz;
        outNorm[idx] = rnx;
        outNorm[idx + 1] = rny;
        outNorm[idx + 2] = rnz;
        if (rx < minX)
            minX = rx;
        if (rx > maxX)
            maxX = rx;
        if (ry < minY)
            minY = ry;
        if (ry > maxY)
            maxY = ry;
        if (rz < minZ)
            minZ = rz;
        if (rz > maxZ)
            maxZ = rz;
    }
    const cx = (minX + maxX) * 0.5;
    const cy = (minY + maxY) * 0.5;
    const widthMm = Math.max(1, maxX - minX);
    const lengthMm = Math.max(1, maxY - minY);
    const heightMm = Math.max(0.1, maxZ - minZ);
    // Center X, Y around 0 and shift Z to [0, heightMm]
    for (let i = 0; i < vertCount; i++) {
        const idx = i * 3;
        outPos[idx] -= cx;
        outPos[idx + 1] -= cy;
        outPos[idx + 2] -= minZ;
    }
    const footprintHull = compute2DConvexHull(outPos, vertCount);
    return {
        positions: outPos,
        normals: outNorm,
        widthMm,
        lengthMm,
        heightMm,
        footprintHull,
    };
}
/** Monotone Chain 2D Convex Hull over projected vertices (O(n log n) or grid-quantized O(n)) */
function compute2DConvexHull(positions, vertCount) {
    // Quantize points to 1mm grid to make hull ultra-fast even on 500k-triangle CAD meshes
    const buckets = new Map();
    const step = vertCount > 20000 ? 1 : 0.5;
    for (let i = 0; i < vertCount; i++) {
        const x = positions[i * 3];
        const y = positions[i * 3 + 1];
        const key = `${Math.round(x / step)},${Math.round(y / step)}`;
        if (!buckets.has(key)) {
            buckets.set(key, { x, y });
        }
    }
    const pts = Array.from(buckets.values());
    if (pts.length <= 3)
        return pts;
    pts.sort((a, b) => (a.x !== b.x ? a.x - b.x : a.y - b.y));
    const cross = (o, a, b) => (a.x - o.x) * (b.y - o.y) - (a.y - o.y) * (b.x - o.x);
    const lower = [];
    for (const p of pts) {
        while (lower.length >= 2 && cross(lower[lower.length - 2], lower[lower.length - 1], p) <= 0) {
            lower.pop();
        }
        lower.push(p);
    }
    const upper = [];
    for (let i = pts.length - 1; i >= 0; i--) {
        const p = pts[i];
        while (upper.length >= 2 && cross(upper[upper.length - 2], upper[upper.length - 1], p) <= 0) {
            upper.pop();
        }
        upper.push(p);
    }
    lower.pop();
    upper.pop();
    return lower.concat(upper);
}
/**
 * Generates an orthographic top-down 2D CAD drawing using WebGL2 GPU (Depth+Normal Sobel pass)
 * with automatic Canvas2D Z-buffer fallback for software environments.
 */
export function projectCadTopDown(mesh, settings) {
    const t0 = performance.now();
    const normMesh = normalizeMeshToTopDown(mesh, settings);
    // Target canvas size matching physical aspect ratio with 4px margin for clean silhouette outlines
    const maxDim = settings.resolution;
    const aspect = normMesh.widthMm / normMesh.lengthMm;
    const pixelW = aspect >= 1 ? maxDim : Math.max(64, Math.round(maxDim * aspect));
    const pixelH = aspect >= 1 ? Math.max(64, Math.round(maxDim / aspect)) : maxDim;
    let imageDataUrl = '';
    let backend = 'WebGL2 GPU';
    try {
        imageDataUrl = renderWithWebGL2(normMesh, pixelW, pixelH, settings.style);
    }
    catch {
        backend = 'Canvas2D Z-Buffer';
        imageDataUrl = renderWithSoftwareZBuffer(normMesh, pixelW, pixelH, settings.style);
    }
    return {
        imageDataUrl,
        widthMm: normMesh.widthMm,
        lengthMm: normMesh.lengthMm,
        heightMm: normMesh.heightMm,
        footprintHull: normMesh.footprintHull,
        projectionTimeMs: performance.now() - t0,
        rendererBackend: backend,
        triangleCount: mesh.triangleCount,
    };
}
function renderWithWebGL2(mesh, width, height, style) {
    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const gl = canvas.getContext('webgl2', {
        alpha: true,
        antialias: false,
        preserveDrawingBuffer: true,
    });
    if (!gl) {
        throw new Error('WebGL2 unavailable');
    }
    // Pass 1: Orthographic Geometry Buffer (R: nx, G: ny, B: normalized Z, A: coverage 1.0)
    const vs1 = `#version 300 es
    in vec3 aPos;
    in vec3 aNorm;
    uniform vec3 uBounds; // halfW, halfL, height
    out vec3 vNorm;
    out float vHeight;
    void main() {
      // Pad 2% margin so outer silhouette edges are never clipped at pixel 0 or width-1
      float xNdc = (aPos.x / (uBounds.x * 1.04));
      float yNdc = (aPos.y / (uBounds.y * 1.04));
      float zNorm = clamp(aPos.z / max(uBounds.z, 0.001), 0.0, 1.0);
      gl_Position = vec4(xNdc, yNdc, 1.0 - zNorm * 1.98, 1.0);
      vNorm = aNorm;
      vHeight = zNorm;
    }
  `;
    const fs1 = `#version 300 es
    precision highp float;
    in vec3 vNorm;
    in float vHeight;
    out vec4 fragColor;
    void main() {
      vec3 n = normalize(vNorm);
      // Flip normal toward viewer if double-sided winding is inverted
      if (n.z < 0.0) n = -n;
      fragColor = vec4(n.x * 0.5 + 0.5, n.y * 0.5 + 0.5, vHeight, 1.0);
    }
  `;
    // Pass 2: Technical CAD Shading + Sobel Edge Detection (Silhouette + Crease Lines)
    const vs2 = `#version 300 es
    out vec2 vUv;
    void main() {
      vec2 pos = vec2((gl_VertexID == 1) ? 3.0 : -1.0, (gl_VertexID == 2) ? 3.0 : -1.0);
      vUv = pos * 0.5 + 0.5;
      gl_Position = vec4(pos, 0.0, 1.0);
    }
  `;
    const fs2 = `#version 300 es
    precision highp float;
    uniform sampler2D uGeomTex;
    uniform vec2 uTexel;
    uniform int uStyle; // 0 = shaded, 1 = blueprint
    in vec2 vUv;
    out vec4 fragColor;

    void main() {
      vec4 c = texture(uGeomTex, vUv);
      vec4 nL = texture(uGeomTex, vUv + vec2(-uTexel.x, 0.0));
      vec4 nR = texture(uGeomTex, vUv + vec2( uTexel.x, 0.0));
      vec4 nU = texture(uGeomTex, vUv + vec2(0.0,  uTexel.y));
      vec4 nD = texture(uGeomTex, vUv + vec2(0.0, -uTexel.y));
      vec4 nLU = texture(uGeomTex, vUv + vec2(-uTexel.x,  uTexel.y));
      vec4 nRU = texture(uGeomTex, vUv + vec2( uTexel.x,  uTexel.y));
      vec4 nLD = texture(uGeomTex, vUv + vec2(-uTexel.x, -uTexel.y));
      vec4 nRD = texture(uGeomTex, vUv + vec2( uTexel.x, -uTexel.y));

      float maxAlpha = max(max(c.a, max(nL.a, nR.a)), max(nU.a, nD.a));
      if (maxAlpha < 0.5) {
        fragColor = vec4(0.0);
        return;
      }

      // Outer silhouette detection (boundary between covered and transparent background)
      float minAlpha = min(min(c.a, min(nL.a, nR.a)), min(nU.a, nD.a));
      bool isOuterEdge = (c.a > 0.5 && minAlpha < 0.5) || (c.a < 0.5 && maxAlpha > 0.5);

      if (isOuterEdge) {
        fragColor = uStyle == 1
          ? vec4(0.059, 0.090, 0.165, 1.0) // crisp slate-900 ink
          : vec4(0.059, 0.090, 0.165, 1.0);
        return;
      }

      // Sobel gradient on depth (z) and normal (xy) for internal mechanical edges
      float dzX = (nR.b + 2.0 * nR.b + nRU.b + nRD.b - nL.b - 2.0 * nL.b - nLU.b - nLD.b) * 0.25;
      float dzY = (nU.b + 2.0 * nU.b + nLU.b + nRU.b - nD.b - 2.0 * nD.b - nLD.b - nRD.b) * 0.25;
      float depthEdge = length(vec2(dzX, dzY));

      float dnX = length(nR.rg - nL.rg);
      float dnY = length(nU.rg - nD.rg);
      float normEdge = length(vec2(dnX, dnY));

      float crease = clamp(depthEdge * 7.5 + normEdge * 2.2, 0.0, 1.0);

      // Reconstruct top-down normal
      vec2 nxy = c.rg * 2.0 - 1.0;
      float nz = sqrt(max(0.0, 1.0 - dot(nxy, nxy)));
      vec3 normal = normalize(vec3(nxy, nz));

      if (uStyle == 1) {
        // Blueprint orthographic line drawing
        float lineStrength = smoothstep(0.18, 0.55, crease);
        vec3 paper = mix(vec3(0.945, 0.965, 0.992), vec3(1.0, 1.0, 1.0), c.b * 0.6);
        vec3 ink = vec3(0.118, 0.227, 0.455); // Blueprint cobalt-navy linework
        fragColor = vec4(mix(paper, ink, lineStrength), 1.0);
      } else {
        // Technical Shaded CAD view
        vec3 lightDir = normalize(vec3(-0.32, 0.45, 0.84));
        float diffuse = max(0.0, dot(normal, lightDir));
        float elevTint = 0.72 + 0.28 * c.b;
        float shade = (0.44 + 0.56 * diffuse) * elevTint;
        vec3 baseMetal = mix(vec3(0.56, 0.63, 0.72), vec3(0.89, 0.92, 0.96), shade);
        // Subtle blue-slate tint for top surfaces, darker edge lines
        float lineStrength = smoothstep(0.22, 0.60, crease) * 0.88;
        vec3 edgeColor = vec3(0.09, 0.14, 0.23);
        fragColor = vec4(mix(baseMetal, edgeColor, lineStrength), 1.0);
      }
    }
  `;
    const compile = (type, src) => {
        const s = gl.createShader(type);
        gl.shaderSource(s, src);
        gl.compileShader(s);
        if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) {
            throw new Error(gl.getShaderInfoLog(s) || 'Shader error');
        }
        return s;
    };
    const link = (vsSrc, fsSrc) => {
        const p = gl.createProgram();
        gl.attachShader(p, compile(gl.VERTEX_SHADER, vsSrc));
        gl.attachShader(p, compile(gl.FRAGMENT_SHADER, fsSrc));
        gl.linkProgram(p);
        if (!gl.getProgramParameter(p, gl.LINK_STATUS)) {
            throw new Error(gl.getProgramInfoLog(p) || 'Link error');
        }
        return p;
    };
    const prog1 = link(vs1, fs1);
    const prog2 = link(vs2, fs2);
    // Create FBO + Texture + Depth Renderbuffer
    const geomTex = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, geomTex);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, width, height, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    const depthRb = gl.createRenderbuffer();
    gl.bindRenderbuffer(gl.RENDERBUFFER, depthRb);
    gl.renderbufferStorage(gl.RENDERBUFFER, gl.DEPTH_COMPONENT16, width, height);
    const fbo = gl.createFramebuffer();
    gl.bindFramebuffer(gl.FRAMEBUFFER, fbo);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, geomTex, 0);
    gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.RENDERBUFFER, depthRb);
    // Upload vertex buffers
    const vao = gl.createVertexArray();
    gl.bindVertexArray(vao);
    const posBuf = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, posBuf);
    gl.bufferData(gl.ARRAY_BUFFER, mesh.positions, gl.STATIC_DRAW);
    const aPos = gl.getAttribLocation(prog1, 'aPos');
    gl.enableVertexAttribArray(aPos);
    gl.vertexAttribPointer(aPos, 3, gl.FLOAT, false, 0, 0);
    const normBuf = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, normBuf);
    gl.bufferData(gl.ARRAY_BUFFER, mesh.normals, gl.STATIC_DRAW);
    const aNorm = gl.getAttribLocation(prog1, 'aNorm');
    gl.enableVertexAttribArray(aNorm);
    gl.vertexAttribPointer(aNorm, 3, gl.FLOAT, false, 0, 0);
    // Execute Pass 1
    gl.viewport(0, 0, width, height);
    gl.enable(gl.DEPTH_TEST);
    gl.depthFunc(gl.LESS);
    gl.clearColor(0, 0, 0, 0);
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    gl.useProgram(prog1);
    gl.uniform3f(gl.getUniformLocation(prog1, 'uBounds'), mesh.widthMm * 0.5, mesh.lengthMm * 0.5, mesh.heightMm);
    gl.drawArrays(gl.TRIANGLES, 0, mesh.positions.length / 3);
    // Execute Pass 2 to default framebuffer
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.disable(gl.DEPTH_TEST);
    gl.clearColor(0, 0, 0, 0);
    gl.clear(gl.COLOR_BUFFER_BIT);
    gl.useProgram(prog2);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, geomTex);
    gl.uniform1i(gl.getUniformLocation(prog2, 'uGeomTex'), 0);
    gl.uniform2f(gl.getUniformLocation(prog2, 'uTexel'), 1 / width, 1 / height);
    gl.uniform1i(gl.getUniformLocation(prog2, 'uStyle'), style === 'blueprint' ? 1 : 0);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    const dataUrl = canvas.toDataURL('image/png');
    // Cleanup GPU resources
    gl.deleteBuffer(posBuf);
    gl.deleteBuffer(normBuf);
    gl.deleteVertexArray(vao);
    gl.deleteTexture(geomTex);
    gl.deleteRenderbuffer(depthRb);
    gl.deleteFramebuffer(fbo);
    gl.deleteProgram(prog1);
    gl.deleteProgram(prog2);
    return dataUrl;
}
/**
 * Software Z-Buffer Fallback Rasterizer in TypedArrays + Canvas2D
 */
function renderWithSoftwareZBuffer(mesh, width, height, style) {
    const size = width * height;
    const zBuf = new Float32Array(size).fill(-1);
    const nxBuf = new Float32Array(size);
    const nyBuf = new Float32Array(size);
    const nzBuf = new Float32Array(size);
    const pos = mesh.positions;
    const norm = mesh.normals;
    const triCount = pos.length / 9;
    const halfW = mesh.widthMm * 0.52;
    const halfL = mesh.lengthMm * 0.52;
    const invH = 1 / Math.max(mesh.heightMm, 0.001);
    const toPxX = (x) => ((x / halfW) * 0.5 + 0.5) * (width - 1);
    const toPxY = (y) => (0.5 - (y / halfL) * 0.5) * (height - 1);
    for (let t = 0; t < triCount; t++) {
        const i = t * 9;
        const x0 = toPxX(pos[i]), y0 = toPxY(pos[i + 1]), z0 = pos[i + 2] * invH;
        const x1 = toPxX(pos[i + 3]), y1 = toPxY(pos[i + 4]), z1 = pos[i + 5] * invH;
        const x2 = toPxX(pos[i + 6]), y2 = toPxY(pos[i + 7]), z2 = pos[i + 8] * invH;
        const minX = Math.max(0, Math.floor(Math.min(x0, x1, x2)));
        const maxX = Math.min(width - 1, Math.ceil(Math.max(x0, x1, x2)));
        const minY = Math.max(0, Math.floor(Math.min(y0, y1, y2)));
        const maxY = Math.min(height - 1, Math.ceil(Math.max(y0, y1, y2)));
        const area = (x1 - x0) * (y2 - y0) - (y1 - y0) * (x2 - x0);
        if (Math.abs(area) < 1e-4)
            continue;
        const invArea = 1 / area;
        let nx = (norm[i] + norm[i + 3] + norm[i + 6]) / 3;
        let ny = (norm[i + 1] + norm[i + 4] + norm[i + 7]) / 3;
        let nz = (norm[i + 2] + norm[i + 5] + norm[i + 8]) / 3;
        if (nz < 0) {
            nx = -nx;
            ny = -ny;
            nz = -nz;
        }
        for (let py = minY; py <= maxY; py++) {
            for (let px = minX; px <= maxX; px++) {
                const cx = px + 0.5;
                const cy = py + 0.5;
                const w0 = ((x1 - cx) * (y2 - cy) - (y1 - cy) * (x2 - cx)) * invArea;
                const w1 = ((x2 - cx) * (y0 - cy) - (y2 - cy) * (x0 - cx)) * invArea;
                const w2 = 1 - w0 - w1;
                if (w0 >= -0.001 && w1 >= -0.001 && w2 >= -0.001) {
                    const z = w0 * z0 + w1 * z1 + w2 * z2;
                    const idx = py * width + px;
                    if (z > zBuf[idx]) {
                        zBuf[idx] = z;
                        nxBuf[idx] = nx;
                        nyBuf[idx] = ny;
                        nzBuf[idx] = nz;
                    }
                }
            }
        }
    }
    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d');
    const img = ctx.createImageData(width, height);
    const d = img.data;
    for (let y = 0; y < height; y++) {
        for (let x = 0; x < width; x++) {
            const idx = y * width + x;
            const p = idx * 4;
            const z = zBuf[idx];
            const zL = x > 0 ? zBuf[idx - 1] : -1;
            const zR = x < width - 1 ? zBuf[idx + 1] : -1;
            const zU = y > 0 ? zBuf[idx - width] : -1;
            const zD = y < height - 1 ? zBuf[idx + width] : -1;
            const hasNeighbor = zL >= 0 || zR >= 0 || zU >= 0 || zD >= 0;
            const missingNeighbor = zL < 0 || zR < 0 || zU < 0 || zD < 0;
            if (z < 0 && !hasNeighbor)
                continue;
            if ((z >= 0 && missingNeighbor) || (z < 0 && hasNeighbor)) {
                d[p] = 15;
                d[p + 1] = 23;
                d[p + 2] = 42;
                d[p + 3] = 255;
                continue;
            }
            const dz = Math.hypot(zR - zL, zD - zU);
            const dn = Math.hypot(nxBuf[Math.min(size - 1, idx + 1)] - nxBuf[Math.max(0, idx - 1)], nyBuf[Math.min(size - 1, idx + 1)] - nyBuf[Math.max(0, idx - 1)]);
            const crease = Math.min(1, dz * 7 + dn * 2);
            const line = crease > 0.25 ? Math.min(1, (crease - 0.25) / 0.35) : 0;
            if (style === 'blueprint') {
                const bg = 240 + Math.round(z * 15);
                d[p] = Math.round(bg * (1 - line) + 30 * line);
                d[p + 1] = Math.round((bg + 4) * (1 - line) + 58 * line);
                d[p + 2] = Math.round(253 * (1 - line) + 116 * line);
                d[p + 3] = 255;
            }
            else {
                const dot = Math.max(0, nxBuf[idx] * -0.32 + nyBuf[idx] * 0.45 + nzBuf[idx] * 0.84);
                const shade = (0.44 + 0.56 * dot) * (0.72 + 0.28 * z);
                const r = Math.round((143 + 84 * shade) * (1 - line * 0.88) + 23 * line * 0.88);
                const g = Math.round((161 + 74 * shade) * (1 - line * 0.88) + 36 * line * 0.88);
                const b = Math.round((184 + 61 * shade) * (1 - line * 0.88) + 59 * line * 0.88);
                d[p] = r;
                d[p + 1] = g;
                d[p + 2] = b;
                d[p + 3] = 255;
            }
        }
    }
    ctx.putImageData(img, 0, 0);
    return canvas.toDataURL('image/png');
}
