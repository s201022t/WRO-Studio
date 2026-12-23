/**
 * High-speed CAD parser supporting:
 * - STEP (.stp, .step), IGES (.igs, .iges), BREP (.brep) via OpenCASCADE C++/WASM Web Worker
 * - STL (.stl) binary & ASCII via zero-overhead TypedArray parsing
 * - OBJ (.obj) via fast triangle-fan parser
 */
export async function parseCadFile(file) {
    const t0 = performance.now();
    const ext = file.name.split('.').pop()?.toLowerCase() ?? '';
    const buffer = await file.arrayBuffer();
    if (ext === 'stl') {
        return parseSTL(buffer, file.name, t0);
    }
    if (ext === 'obj') {
        return parseOBJ(buffer, file.name, t0);
    }
    if (ext === 'step' || ext === 'stp' || ext === 'iges' || ext === 'igs' || ext === 'brep') {
        const format = ext === 'step' || ext === 'stp' ? 'step' : ext === 'iges' || ext === 'igs' ? 'iges' : 'brep';
        return parseWithOCCTWorker(buffer, format, file.name, t0);
    }
    throw new Error(`未対応のファイル形式 (.${ext || '?'}) です。STEP (.step/.stp), IGES (.igs/.iges), STL (.stl), OBJ (.obj), BREP (.brep) に対応しています。`);
}
function parseSTL(buffer, name, startTime) {
    if (buffer.byteLength < 84) {
        throw new Error('STLファイルが破損しているか空です。');
    }
    const view = new DataView(buffer);
    const declaredTriangles = view.getUint32(80, true);
    const expectedBinarySize = 84 + declaredTriangles * 50;
    // Check if file is binary STL (matches size or non-ASCII header without "facet normal")
    const headerBytes = new Uint8Array(buffer, 0, Math.min(256, buffer.byteLength));
    const headerSnippet = new TextDecoder('ascii').decode(headerBytes);
    const looksAscii = headerSnippet.trimStart().startsWith('solid') && headerSnippet.includes('facet');
    if (!looksAscii || expectedBinarySize === buffer.byteLength) {
        const count = Math.min(declaredTriangles, Math.floor((buffer.byteLength - 84) / 50));
        if (count <= 0) {
            throw new Error('STLバイナリ内に三角形が見つかりませんでした。');
        }
        const positions = new Float32Array(count * 9);
        const normals = new Float32Array(count * 9);
        let offset = 84;
        for (let i = 0; i < count; i++) {
            let nx = view.getFloat32(offset, true);
            let ny = view.getFloat32(offset + 4, true);
            let nz = view.getFloat32(offset + 8, true);
            const ax = view.getFloat32(offset + 12, true);
            const ay = view.getFloat32(offset + 16, true);
            const az = view.getFloat32(offset + 20, true);
            const bx = view.getFloat32(offset + 24, true);
            const by = view.getFloat32(offset + 28, true);
            const bz = view.getFloat32(offset + 32, true);
            const cx = view.getFloat32(offset + 36, true);
            const cy = view.getFloat32(offset + 40, true);
            const cz = view.getFloat32(offset + 44, true);
            if (nx === 0 && ny === 0 && nz === 0) {
                const ux = bx - ax, uy = by - ay, uz = bz - az;
                const vx = cx - ax, vy = cy - ay, vz = cz - az;
                nx = uy * vz - uz * vy;
                ny = uz * vx - ux * vz;
                nz = ux * vy - uy * vx;
                const len = Math.hypot(nx, ny, nz) || 1;
                nx /= len;
                ny /= len;
                nz /= len;
            }
            const p = i * 9;
            positions[p] = ax;
            positions[p + 1] = ay;
            positions[p + 2] = az;
            positions[p + 3] = bx;
            positions[p + 4] = by;
            positions[p + 5] = bz;
            positions[p + 6] = cx;
            positions[p + 7] = cy;
            positions[p + 8] = cz;
            normals[p] = nx;
            normals[p + 1] = ny;
            normals[p + 2] = nz;
            normals[p + 3] = nx;
            normals[p + 4] = ny;
            normals[p + 5] = nz;
            normals[p + 6] = nx;
            normals[p + 7] = ny;
            normals[p + 8] = nz;
            offset += 50;
        }
        return {
            positions,
            normals,
            triangleCount: count,
            name,
            format: 'STL',
            parseTimeMs: performance.now() - startTime,
        };
    }
    // ASCII STL fallback
    const text = new TextDecoder().decode(buffer);
    const posList = [];
    const normList = [];
    const vertexRegex = /vertex\s+([-+]?\d*\.?\d+(?:[eE][-+]?\d+)?)\s+([-+]?\d*\.?\d+(?:[eE][-+]?\d+)?)\s+([-+]?\d*\.?\d+(?:[eE][-+]?\d+)?)/g;
    const verts = [];
    let match;
    while ((match = vertexRegex.exec(text)) !== null) {
        verts.push(parseFloat(match[1]), parseFloat(match[2]), parseFloat(match[3]));
        if (verts.length === 9) {
            const [ax, ay, az, bx, by, bz, cx, cy, cz] = verts;
            const ux = bx - ax, uy = by - ay, uz = bz - az;
            const vx = cx - ax, vy = cy - ay, vz = cz - az;
            let nx = uy * vz - uz * vy;
            let ny = uz * vx - ux * vz;
            let nz = ux * vy - uy * vx;
            const len = Math.hypot(nx, ny, nz) || 1;
            nx /= len;
            ny /= len;
            nz /= len;
            posList.push(ax, ay, az, bx, by, bz, cx, cy, cz);
            normList.push(nx, ny, nz, nx, ny, nz, nx, ny, nz);
            verts.length = 0;
        }
    }
    if (posList.length === 0) {
        throw new Error('ASCII STLから頂点データを読み取れませんでした。');
    }
    return {
        positions: new Float32Array(posList),
        normals: new Float32Array(normList),
        triangleCount: posList.length / 9,
        name,
        format: 'STL',
        parseTimeMs: performance.now() - startTime,
    };
}
function parseOBJ(buffer, name, startTime) {
    const text = new TextDecoder().decode(buffer);
    const vertices = [];
    const posOut = [];
    const normOut = [];
    const lines = text.split(/\r?\n/);
    for (let i = 0; i < lines.length; i++) {
        const line = lines[i].trim();
        if (!line || line.startsWith('#'))
            continue;
        if (line.startsWith('v ')) {
            const parts = line.split(/\s+/);
            if (parts.length >= 4) {
                vertices.push(parseFloat(parts[1]), parseFloat(parts[2]), parseFloat(parts[3]));
            }
        }
        else if (line.startsWith('f ')) {
            const parts = line.split(/\s+/).slice(1);
            const faceIdx = [];
            for (const token of parts) {
                const raw = parseInt(token.split('/')[0], 10);
                if (!Number.isNaN(raw)) {
                    const idx = raw > 0 ? raw - 1 : vertices.length / 3 + raw;
                    faceIdx.push(idx);
                }
            }
            for (let k = 1; k + 1 < faceIdx.length; k++) {
                const i0 = faceIdx[0] * 3;
                const i1 = faceIdx[k] * 3;
                const i2 = faceIdx[k + 1] * 3;
                if (i0 < 0 || i1 < 0 || i2 < 0 || i2 + 2 >= vertices.length)
                    continue;
                const ax = vertices[i0], ay = vertices[i0 + 1], az = vertices[i0 + 2];
                const bx = vertices[i1], by = vertices[i1 + 1], bz = vertices[i1 + 2];
                const cx = vertices[i2], cy = vertices[i2 + 1], cz = vertices[i2 + 2];
                const ux = bx - ax, uy = by - ay, uz = bz - az;
                const vx = cx - ax, vy = cy - ay, vz = cz - az;
                let nx = uy * vz - uz * vy;
                let ny = uz * vx - ux * vz;
                let nz = ux * vy - uy * vx;
                const len = Math.hypot(nx, ny, nz) || 1;
                nx /= len;
                ny /= len;
                nz /= len;
                posOut.push(ax, ay, az, bx, by, bz, cx, cy, cz);
                normOut.push(nx, ny, nz, nx, ny, nz, nx, ny, nz);
            }
        }
    }
    if (posOut.length === 0) {
        throw new Error('OBJファイルから面データを読み取れませんでした。');
    }
    return {
        positions: new Float32Array(posOut),
        normals: new Float32Array(normOut),
        triangleCount: posOut.length / 9,
        name,
        format: 'OBJ',
        parseTimeMs: performance.now() - startTime,
    };
}
function parseWithOCCTWorker(buffer, format, name, startTime) {
    return new Promise((resolve, reject) => {
        const worker = new Worker('/occt/occt-import-js-worker.js');
        const timeoutId = window.setTimeout(() => {
            worker.terminate();
            reject(new Error('CAD変換がタイムアウトしました。'));
        }, 30000);
        worker.onerror = (err) => {
            window.clearTimeout(timeoutId);
            worker.terminate();
            reject(new Error(`OpenCASCADE WASMワーカーでエラーが発生しました: ${err.message}`));
        };
        worker.onmessage = (ev) => {
            window.clearTimeout(timeoutId);
            worker.terminate();
            const res = ev.data;
            if (!res || !res.success || !res.meshes || res.meshes.length === 0) {
                reject(new Error('STEP/IGESモデル内にソリッドまたはメッシュが見つかりませんでした。'));
                return;
            }
            // Merge all sub-meshes into flat non-indexed Float32Arrays for ultra-fast GPU upload
            let totalTris = 0;
            for (const m of res.meshes) {
                if (m.index?.array) {
                    totalTris += Math.floor(m.index.array.length / 3);
                }
                else {
                    totalTris += Math.floor(m.attributes.position.array.length / 9);
                }
            }
            if (totalTris === 0) {
                reject(new Error('CADテッセレーション後の三角形数が0です。'));
                return;
            }
            const positions = new Float32Array(totalTris * 9);
            const normals = new Float32Array(totalTris * 9);
            let writeIdx = 0;
            for (const m of res.meshes) {
                const posArr = m.attributes.position.array;
                const normArr = m.attributes.normal?.array;
                const idxArr = m.index?.array;
                if (idxArr) {
                    for (let i = 0; i + 2 < idxArr.length; i += 3) {
                        const i0 = idxArr[i] * 3;
                        const i1 = idxArr[i + 1] * 3;
                        const i2 = idxArr[i + 2] * 3;
                        const ax = posArr[i0], ay = posArr[i0 + 1], az = posArr[i0 + 2];
                        const bx = posArr[i1], by = posArr[i1 + 1], bz = posArr[i1 + 2];
                        const cx = posArr[i2], cy = posArr[i2 + 1], cz = posArr[i2 + 2];
                        positions[writeIdx] = ax;
                        positions[writeIdx + 1] = ay;
                        positions[writeIdx + 2] = az;
                        positions[writeIdx + 3] = bx;
                        positions[writeIdx + 4] = by;
                        positions[writeIdx + 5] = bz;
                        positions[writeIdx + 6] = cx;
                        positions[writeIdx + 7] = cy;
                        positions[writeIdx + 8] = cz;
                        if (normArr) {
                            normals[writeIdx] = normArr[i0];
                            normals[writeIdx + 1] = normArr[i0 + 1];
                            normals[writeIdx + 2] = normArr[i0 + 2];
                            normals[writeIdx + 3] = normArr[i1];
                            normals[writeIdx + 4] = normArr[i1 + 1];
                            normals[writeIdx + 5] = normArr[i1 + 2];
                            normals[writeIdx + 6] = normArr[i2];
                            normals[writeIdx + 7] = normArr[i2 + 1];
                            normals[writeIdx + 8] = normArr[i2 + 2];
                        }
                        else {
                            const ux = bx - ax, uy = by - ay, uz = bz - az;
                            const vx = cx - ax, vy = cy - ay, vz = cz - az;
                            let nx = uy * vz - uz * vy;
                            let ny = uz * vx - ux * vz;
                            let nz = ux * vy - uy * vx;
                            const len = Math.hypot(nx, ny, nz) || 1;
                            nx /= len;
                            ny /= len;
                            nz /= len;
                            normals[writeIdx] = nx;
                            normals[writeIdx + 1] = ny;
                            normals[writeIdx + 2] = nz;
                            normals[writeIdx + 3] = nx;
                            normals[writeIdx + 4] = ny;
                            normals[writeIdx + 5] = nz;
                            normals[writeIdx + 6] = nx;
                            normals[writeIdx + 7] = ny;
                            normals[writeIdx + 8] = nz;
                        }
                        writeIdx += 9;
                    }
                }
                else {
                    for (let i = 0; i + 8 < posArr.length; i += 9) {
                        for (let k = 0; k < 9; k++) {
                            positions[writeIdx + k] = posArr[i + k];
                        }
                        if (normArr) {
                            for (let k = 0; k < 9; k++) {
                                normals[writeIdx + k] = normArr[i + k];
                            }
                        }
                        else {
                            const ax = posArr[i], ay = posArr[i + 1], az = posArr[i + 2];
                            const bx = posArr[i + 3], by = posArr[i + 4], bz = posArr[i + 5];
                            const cx = posArr[i + 6], cy = posArr[i + 7], cz = posArr[i + 8];
                            const ux = bx - ax, uy = by - ay, uz = bz - az;
                            const vx = cx - ax, vy = cy - ay, vz = cz - az;
                            let nx = uy * vz - uz * vy;
                            let ny = uz * vx - ux * vz;
                            let nz = ux * vy - uy * vx;
                            const len = Math.hypot(nx, ny, nz) || 1;
                            nx /= len;
                            ny /= len;
                            nz /= len;
                            normals[writeIdx] = nx;
                            normals[writeIdx + 1] = ny;
                            normals[writeIdx + 2] = nz;
                            normals[writeIdx + 3] = nx;
                            normals[writeIdx + 4] = ny;
                            normals[writeIdx + 5] = nz;
                            normals[writeIdx + 6] = nx;
                            normals[writeIdx + 7] = ny;
                            normals[writeIdx + 8] = nz;
                        }
                        writeIdx += 9;
                    }
                }
            }
            resolve({
                positions,
                normals,
                triangleCount: totalTris,
                name,
                format: format.toUpperCase(),
                parseTimeMs: performance.now() - startTime,
            });
        };
        const byteArray = new Uint8Array(buffer);
        worker.postMessage({
            format,
            buffer: byteArray,
            params: {
                linearUnit: 'millimeter',
                linearDeflectionType: 'bounding_box_ratio',
                linearDeflection: 0.01,
                angularDeflection: 0.4,
            },
        }, [byteArray.buffer]);
    });
}
