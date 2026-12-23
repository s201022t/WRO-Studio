import { createInitialSimState, stepCommandSimulation, } from './kinematics.js';
import { DEFAULT_TLINE_STOP_THRESHOLD, localToWorldPoint, } from './lineSensorSampler.js';
function wrapRad(rad) {
    let r = ((((rad + Math.PI) % (2 * Math.PI)) + 2 * Math.PI) % (2 * Math.PI)) - Math.PI;
    if (r <= -Math.PI)
        r += 2 * Math.PI;
    return r;
}
function round1(val) {
    const r = Math.round(val * 10) / 10;
    return Object.is(r, -0) ? 0 : r;
}
function fmtNum(val) {
    const r = round1(val);
    return Number.isInteger(r) ? String(r) : r.toFixed(1);
}
function polylineLength(pts) {
    let len = 0;
    for (let i = 1; i < pts.length; i++) {
        len += Math.hypot(pts[i].x - pts[i - 1].x, pts[i].y - pts[i - 1].y);
    }
    return len;
}
function rdpSimplify(pts, epsilonMm) {
    if (pts.length <= 2)
        return pts;
    let maxDist = -1;
    let maxIdx = 0;
    const a = pts[0];
    const b = pts[pts.length - 1];
    const abx = b.x - a.x;
    const aby = b.y - a.y;
    const abLen = Math.hypot(abx, aby);
    for (let i = 1; i < pts.length - 1; i++) {
        const p = pts[i];
        const d = abLen < 1e-6
            ? Math.hypot(p.x - a.x, p.y - a.y)
            : Math.abs(abx * (a.y - p.y) - (a.x - p.x) * aby) / abLen;
        if (d > maxDist) {
            maxDist = d;
            maxIdx = i;
        }
    }
    if (maxDist > epsilonMm) {
        const left = rdpSimplify(pts.slice(0, maxIdx + 1), epsilonMm);
        const right = rdpSimplify(pts.slice(maxIdx), epsilonMm);
        return [...left.slice(0, -1), ...right];
    }
    return [a, b];
}
/**
 * Extract a clean topological graph of black trace lines (intersections, corners, endpoints)
 * from a mat sampler using width-filtered Zhang-Suen skeletonization.
 */
export function extractLineGraph(sampler) {
    const stepMm = 3;
    const cols = Math.max(3, Math.floor(sampler.widthMm / stepMm) + 1);
    const rows = Math.max(3, Math.floor(sampler.heightMm / stepMm) + 1);
    const total = cols * rows;
    const rawBlack = new Uint8Array(total);
    const lineMask = new Uint8Array(total);
    for (let r = 0; r < rows; r++) {
        const yMm = Math.min(sampler.heightMm, r * stepMm);
        for (let c = 0; c < cols; c++) {
            const xMm = Math.min(sampler.widthMm, c * stepMm);
            const idx = r * cols + c;
            if (sampler.isBlackPixelMm(xMm, yMm)) {
                rawBlack[idx] = 1;
                // Intersection / trace-line membership requires BOTH pure black color AND thickness >= 10mm (and <= 54mm)
                if (r >= 1 &&
                    r < rows - 1 &&
                    c >= 1 &&
                    c < cols - 1 &&
                    sampler.isBlackLineAtMm(xMm, yMm, 10, 54)) {
                    lineMask[idx] = 1;
                }
            }
        }
    }
    // Light 1-cell hole fill among rawBlack cells inside lineMask + isolated speck removal
    const skel = new Uint8Array(lineMask);
    for (let r = 1; r < rows - 1; r++) {
        for (let c = 1; c < cols - 1; c++) {
            const idx = r * cols + c;
            let n = 0;
            for (let dr = -1; dr <= 1; dr++) {
                for (let dc = -1; dc <= 1; dc++) {
                    if (dr === 0 && dc === 0)
                        continue;
                    if (lineMask[(r + dr) * cols + (c + dc)])
                        n++;
                }
            }
            if (!lineMask[idx] && rawBlack[idx] && n >= 5) {
                skel[idx] = 1;
            }
            else if (lineMask[idx] && n <= 1) {
                skel[idx] = 0;
            }
        }
    }
    // Zhang-Suen morphological thinning
    const toDelete = [];
    for (let iter = 0; iter < 32; iter++) {
        let changed = false;
        for (let sub = 0; sub < 2; sub++) {
            toDelete.length = 0;
            for (let r = 1; r < rows - 1; r++) {
                const rowOff = r * cols;
                for (let c = 1; c < cols - 1; c++) {
                    const idx = rowOff + c;
                    if (!skel[idx])
                        continue;
                    // P2..P9 clockwise starting North (+row in grid = +Y)
                    const p2 = skel[(r + 1) * cols + c];
                    const p3 = skel[(r + 1) * cols + (c + 1)];
                    const p4 = skel[rowOff + (c + 1)];
                    const p5 = skel[(r - 1) * cols + (c + 1)];
                    const p6 = skel[(r - 1) * cols + c];
                    const p7 = skel[(r - 1) * cols + (c - 1)];
                    const p8 = skel[rowOff + (c - 1)];
                    const p9 = skel[(r + 1) * cols + (c - 1)];
                    const B = p2 + p3 + p4 + p5 + p6 + p7 + p8 + p9;
                    if (B < 2 || B > 6)
                        continue;
                    let A = 0;
                    if (!p2 && p3)
                        A++;
                    if (!p3 && p4)
                        A++;
                    if (!p4 && p5)
                        A++;
                    if (!p5 && p6)
                        A++;
                    if (!p6 && p7)
                        A++;
                    if (!p7 && p8)
                        A++;
                    if (!p8 && p9)
                        A++;
                    if (!p9 && p2)
                        A++;
                    if (A !== 1)
                        continue;
                    if (sub === 0) {
                        if (p2 * p4 * p6 !== 0)
                            continue;
                        if (p4 * p6 * p8 !== 0)
                            continue;
                    }
                    else {
                        if (p2 * p4 * p8 !== 0)
                            continue;
                        if (p2 * p6 * p8 !== 0)
                            continue;
                    }
                    toDelete.push(idx);
                }
            }
            if (toDelete.length > 0) {
                changed = true;
                for (let i = 0; i < toDelete.length; i++) {
                    skel[toDelete[i]] = 0;
                }
            }
        }
        if (!changed)
            break;
    }
    // Count 8-neighbors on skeleton
    const deg8 = new Uint8Array(total);
    const dirs8 = [
        [1, 0],
        [1, 1],
        [0, 1],
        [-1, 1],
        [-1, 0],
        [-1, -1],
        [0, -1],
        [1, -1],
    ];
    for (let r = 1; r < rows - 1; r++) {
        for (let c = 1; c < cols - 1; c++) {
            const idx = r * cols + c;
            if (!skel[idx])
                continue;
            let count = 0;
            for (const [dc, dr] of dirs8) {
                if (skel[(r + dr) * cols + (c + dc)])
                    count++;
            }
            deg8[idx] = count;
        }
    }
    // Cluster junction pixels (deg8 >= 3) within 14 mm into single intersection nodes
    const pixelNodeId = new Int32Array(total).fill(-1);
    const rawNodes = [];
    const junctionVisited = new Uint8Array(total);
    const junctionCells = [];
    for (let idx = 0; idx < total; idx++) {
        if (skel[idx] && deg8[idx] >= 3)
            junctionCells.push(idx);
    }
    for (const seed of junctionCells) {
        if (junctionVisited[seed])
            continue;
        const queue = [seed];
        const cluster = [];
        junctionVisited[seed] = 1;
        while (queue.length > 0) {
            const cur = queue.pop();
            cluster.push(cur);
            const cr = Math.floor(cur / cols);
            const cc = cur % cols;
            for (const other of junctionCells) {
                if (junctionVisited[other])
                    continue;
                const or = Math.floor(other / cols);
                const oc = other % cols;
                if (Math.abs(or - cr) <= 3 && Math.abs(oc - cc) <= 3) {
                    junctionVisited[other] = 1;
                    queue.push(other);
                }
            }
        }
        let sumX = 0;
        let sumY = 0;
        for (const p of cluster) {
            const pr = Math.floor(p / cols);
            const pc = p % cols;
            sumX += pc * stepMm;
            sumY += pr * stepMm;
        }
        const id = rawNodes.length;
        rawNodes.push({
            id,
            xMm: round1(sumX / cluster.length),
            yMm: round1(sumY / cluster.length),
            kind: 'junction',
        });
        for (const p of cluster) {
            pixelNodeId[p] = id;
        }
    }
    // Endpoint pixels (deg8 <= 1)
    for (let idx = 0; idx < total; idx++) {
        if (!skel[idx] || pixelNodeId[idx] !== -1)
            continue;
        if (deg8[idx] <= 1) {
            const r = Math.floor(idx / cols);
            const c = idx % cols;
            const id = rawNodes.length;
            rawNodes.push({
                id,
                xMm: round1(c * stepMm),
                yMm: round1(r * stepMm),
                kind: 'endpoint',
            });
            pixelNodeId[idx] = id;
        }
    }
    const rawEdges = [];
    const edgeVisited = new Uint8Array(total);
    const traceChain = (startNodeIdx, firstNextIdx) => {
        const startNodeId = pixelNodeId[startNodeIdx];
        const pts = [
            { x: rawNodes[startNodeId].xMm, y: rawNodes[startNodeId].yMm },
        ];
        let prev = startNodeIdx;
        let cur = firstNextIdx;
        let guard = 0;
        while (guard < 5000) {
            guard++;
            const curNodeId = pixelNodeId[cur];
            if (curNodeId !== -1 && curNodeId !== startNodeId) {
                pts.push({ x: rawNodes[curNodeId].xMm, y: rawNodes[curNodeId].yMm });
                rawEdges.push({ a: startNodeId, b: curNodeId, points: pts });
                return;
            }
            if (edgeVisited[cur])
                return;
            edgeVisited[cur] = 1;
            const cr = Math.floor(cur / cols);
            const cc = cur % cols;
            pts.push({ x: cc * stepMm, y: cr * stepMm });
            // Find next skeleton neighbor (preferring unvisited or non-prev node)
            let nextPix = -1;
            let fallbackNodePix = -1;
            for (const [dc, dr] of dirs8) {
                const nr = cr + dr;
                const nc = cc + dc;
                if (nr < 0 || nr >= rows || nc < 0 || nc >= cols)
                    continue;
                const nIdx = nr * cols + nc;
                if (!skel[nIdx] || nIdx === prev)
                    continue;
                if (pixelNodeId[nIdx] !== -1 && pixelNodeId[nIdx] !== startNodeId) {
                    fallbackNodePix = nIdx;
                    break;
                }
                if (pixelNodeId[nIdx] === -1 && !edgeVisited[nIdx]) {
                    nextPix = nIdx;
                    break;
                }
            }
            if (fallbackNodePix !== -1) {
                const endNodeId = pixelNodeId[fallbackNodePix];
                pts.push({ x: rawNodes[endNodeId].xMm, y: rawNodes[endNodeId].yMm });
                rawEdges.push({ a: startNodeId, b: endNodeId, points: pts });
                return;
            }
            if (nextPix === -1) {
                // Dead end reached without endpoint marker
                const endId = rawNodes.length;
                rawNodes.push({ id: endId, xMm: cc * stepMm, yMm: cr * stepMm, kind: 'endpoint' });
                pixelNodeId[cur] = endId;
                rawEdges.push({ a: startNodeId, b: endId, points: pts });
                return;
            }
            prev = cur;
            cur = nextPix;
        }
    };
    for (let idx = 0; idx < total; idx++) {
        if (pixelNodeId[idx] === -1)
            continue;
        const r = Math.floor(idx / cols);
        const c = idx % cols;
        for (const [dc, dr] of dirs8) {
            const nr = r + dr;
            const nc = c + dc;
            if (nr < 0 || nr >= rows || nc < 0 || nc >= cols)
                continue;
            const nIdx = nr * cols + nc;
            if (!skel[nIdx])
                continue;
            if (pixelNodeId[nIdx] === -1 && !edgeVisited[nIdx]) {
                traceChain(idx, nIdx);
            }
            else if (pixelNodeId[nIdx] !== -1 && pixelNodeId[nIdx] !== pixelNodeId[idx] && idx < nIdx) {
                const na = pixelNodeId[idx];
                const nb = pixelNodeId[nIdx];
                rawEdges.push({
                    a: na,
                    b: nb,
                    points: [
                        { x: rawNodes[na].xMm, y: rawNodes[na].yMm },
                        { x: rawNodes[nb].xMm, y: rawNodes[nb].yMm },
                    ],
                });
            }
        }
    }
    // Simplify chains & split sharp corners (> 34 deg bend) into explicit corner nodes
    const splitEdges = [];
    for (const edge of rawEdges) {
        const simplified = rdpSimplify(edge.points, 5.5);
        if (simplified.length <= 2) {
            splitEdges.push({ a: edge.a, b: edge.b, points: simplified });
            continue;
        }
        let curStartNode = edge.a;
        let chunk = [simplified[0]];
        for (let i = 1; i < simplified.length - 1; i++) {
            const pPrev = simplified[i - 1];
            const pCur = simplified[i];
            const pNext = simplified[i + 1];
            const d1 = Math.hypot(pCur.x - pPrev.x, pCur.y - pPrev.y);
            const d2 = Math.hypot(pNext.x - pCur.x, pNext.y - pCur.y);
            const ang1 = Math.atan2(pCur.x - pPrev.x, pCur.y - pPrev.y);
            const ang2 = Math.atan2(pNext.x - pCur.x, pNext.y - pCur.y);
            const bendDeg = Math.abs((wrapRad(ang2 - ang1) * 180) / Math.PI);
            chunk.push(pCur);
            if (bendDeg >= 34 && d1 >= 14 && d2 >= 14) {
                const cornerId = rawNodes.length;
                rawNodes.push({
                    id: cornerId,
                    xMm: round1(pCur.x),
                    yMm: round1(pCur.y),
                    kind: 'corner',
                });
                splitEdges.push({ a: curStartNode, b: cornerId, points: chunk });
                curStartNode = cornerId;
                chunk = [pCur];
            }
        }
        chunk.push(simplified[simplified.length - 1]);
        splitEdges.push({ a: curStartNode, b: edge.b, points: chunk });
    }
    // Prune tiny dead-end spurs (< 28 mm connected to degree-1 node) & tiny disconnected fragments (< 45 mm)
    let activeEdges = splitEdges.filter((e) => e.a !== e.b && polylineLength(e.points) >= 10);
    let pruned = true;
    while (pruned) {
        pruned = false;
        const degMap = new Map();
        for (const e of activeEdges) {
            degMap.set(e.a, (degMap.get(e.a) ?? 0) + 1);
            degMap.set(e.b, (degMap.get(e.b) ?? 0) + 1);
        }
        const nextEdges = [];
        for (const e of activeEdges) {
            const da = degMap.get(e.a) ?? 0;
            const db = degMap.get(e.b) ?? 0;
            const len = polylineLength(e.points);
            if (((da === 1 && db >= 3) || (db === 1 && da >= 3)) && len < 30) {
                pruned = true;
                continue;
            }
            if (da === 1 && db === 1 && len < 45) {
                pruned = true;
                continue;
            }
            nextEdges.push(e);
        }
        activeEdges = nextEdges;
    }
    // Contract tiny edges (< 24 mm) connecting two junction nodes (degree >= 3) into a single intersection
    let contracted = true;
    while (contracted) {
        contracted = false;
        const degMap = new Map();
        for (const e of activeEdges) {
            degMap.set(e.a, (degMap.get(e.a) ?? 0) + 1);
            degMap.set(e.b, (degMap.get(e.b) ?? 0) + 1);
        }
        for (let i = 0; i < activeEdges.length; i++) {
            const e = activeEdges[i];
            const da = degMap.get(e.a) ?? 0;
            const db = degMap.get(e.b) ?? 0;
            if (da >= 3 && db >= 3 && polylineLength(e.points) < 24) {
                const keepId = e.a;
                const dropId = e.b;
                const midX = round1((rawNodes[keepId].xMm + rawNodes[dropId].xMm) * 0.5);
                const midY = round1((rawNodes[keepId].yMm + rawNodes[dropId].yMm) * 0.5);
                rawNodes[keepId].xMm = midX;
                rawNodes[keepId].yMm = midY;
                const mergedPt = { x: midX, y: midY };
                const updated = [];
                for (let j = 0; j < activeEdges.length; j++) {
                    if (j === i)
                        continue;
                    const oe = activeEdges[j];
                    const na = oe.a === dropId ? keepId : oe.a;
                    const nb = oe.b === dropId ? keepId : oe.b;
                    if (na === nb)
                        continue;
                    const pts = [...oe.points];
                    if (na === keepId)
                        pts[0] = mergedPt;
                    if (nb === keepId)
                        pts[pts.length - 1] = mergedPt;
                    updated.push({ a: na, b: nb, points: pts });
                }
                activeEdges = updated;
                contracted = true;
                break;
            }
        }
    }
    // Remove collinear redundant degree-2 nodes left over after spur pruning
    let merged = true;
    while (merged) {
        merged = false;
        const incident = new Map();
        activeEdges.forEach((e, idx) => {
            if (!incident.has(e.a))
                incident.set(e.a, []);
            if (!incident.has(e.b))
                incident.set(e.b, []);
            incident.get(e.a).push(idx);
            incident.get(e.b).push(idx);
        });
        for (const [nodeId, edgeIdxs] of incident.entries()) {
            if (edgeIdxs.length !== 2)
                continue;
            const [i1, i2] = edgeIdxs;
            if (i1 === i2)
                continue;
            const e1 = activeEdges[i1];
            const e2 = activeEdges[i2];
            const pts1 = e1.b === nodeId ? e1.points : [...e1.points].reverse();
            const pts2 = e2.a === nodeId ? e2.points : [...e2.points].reverse();
            const otherA = e1.b === nodeId ? e1.a : e1.b;
            const otherB = e2.a === nodeId ? e2.b : e2.a;
            if (otherA === otherB)
                continue;
            const pA = pts1[Math.max(0, pts1.length - 2)];
            const pM = pts1[pts1.length - 1];
            const pB = pts2[Math.min(pts2.length - 1, 1)];
            const ang1 = Math.atan2(pM.x - pA.x, pM.y - pA.y);
            const ang2 = Math.atan2(pB.x - pM.x, pB.y - pM.y);
            const bendDeg = Math.abs((wrapRad(ang2 - ang1) * 180) / Math.PI);
            if (bendDeg < 15) {
                const combined = rdpSimplify([...pts1, ...pts2.slice(1)], 5);
                activeEdges[i1] = { a: otherA, b: otherB, points: combined };
                activeEdges.splice(i2, 1);
                merged = true;
                break;
            }
        }
    }
    // Filter out tiny disconnected decorative fragments (< 160 mm total edge length or < 140 mm spatial span)
    const compAdj = new Map();
    activeEdges.forEach((e, idx) => {
        if (!compAdj.has(e.a))
            compAdj.set(e.a, []);
        if (!compAdj.has(e.b))
            compAdj.set(e.b, []);
        compAdj.get(e.a).push(idx);
        compAdj.get(e.b).push(idx);
    });
    const visitedEdge = new Uint8Array(activeEdges.length);
    const keepEdge = new Uint8Array(activeEdges.length);
    for (let i = 0; i < activeEdges.length; i++) {
        if (visitedEdge[i])
            continue;
        const compEdges = [];
        const queue = [i];
        visitedEdge[i] = 1;
        let totalLen = 0;
        let minX = Infinity;
        let maxX = -Infinity;
        let minY = Infinity;
        let maxY = -Infinity;
        while (queue.length > 0) {
            const ei = queue.pop();
            compEdges.push(ei);
            const edge = activeEdges[ei];
            totalLen += polylineLength(edge.points);
            for (const p of edge.points) {
                if (p.x < minX)
                    minX = p.x;
                if (p.x > maxX)
                    maxX = p.x;
                if (p.y < minY)
                    minY = p.y;
                if (p.y > maxY)
                    maxY = p.y;
            }
            for (const nid of [edge.a, edge.b]) {
                for (const nei of compAdj.get(nid) ?? []) {
                    if (!visitedEdge[nei]) {
                        visitedEdge[nei] = 1;
                        queue.push(nei);
                    }
                }
            }
        }
        const bboxExtent = Math.max(maxX - minX, maxY - minY);
        if (totalLen >= 160 && bboxExtent >= 140) {
            for (const ei of compEdges)
                keepEdge[ei] = 1;
        }
    }
    activeEdges = activeEdges.filter((_, i) => keepEdge[i] === 1);
    // Final degree computation & build output
    const finalDeg = new Map();
    for (const e of activeEdges) {
        finalDeg.set(e.a, (finalDeg.get(e.a) ?? 0) + 1);
        finalDeg.set(e.b, (finalDeg.get(e.b) ?? 0) + 1);
    }
    const nodeIdMap = new Map();
    const nodes = [];
    for (const rn of rawNodes) {
        const d = finalDeg.get(rn.id) ?? 0;
        if (d === 0)
            continue;
        const strId = `n-${nodes.length}`;
        nodeIdMap.set(rn.id, strId);
        nodes.push({
            id: strId,
            xMm: round1(rn.xMm),
            yMm: round1(rn.yMm),
            kind: d >= 3 ? 'junction' : d === 1 ? 'endpoint' : 'corner',
            degree: d,
        });
    }
    const edges = activeEdges.map((e, idx) => {
        const pts = e.points.map((p) => ({ x: round1(p.x), y: round1(p.y) }));
        const p0 = pts[0];
        const p1 = pts[1] ?? pts[0];
        const pn1 = pts[pts.length - 2] ?? pts[0];
        const pn = pts[pts.length - 1];
        const startAngleRad = Math.atan2(p1.x - p0.x, p1.y - p0.y);
        const endAngleRad = Math.atan2(pn.x - pn1.x, pn.y - pn1.y);
        return {
            id: `e-${idx}`,
            a: nodeIdMap.get(e.a),
            b: nodeIdMap.get(e.b),
            points: pts,
            lengthMm: round1(polylineLength(pts)),
            startAngleRad,
            endAngleRad,
            isStraight: pts.length === 2,
        };
    });
    return {
        widthMm: sampler.widthMm,
        heightMm: sampler.heightMm,
        nodes,
        edges,
    };
}
/**
 * Snap a click coordinate to the nearest intersection node (if within snapRadiusMm)
 * or nearest point along the black-line graph.
 */
export function snapPointToLineGraph(graph, pt, intersectionSnapMm = 36) {
    if (graph.nodes.length === 0) {
        return { point: pt, snappedToIntersection: false };
    }
    let bestJunc = null;
    let bestJuncDist = Infinity;
    let bestNode = null;
    let bestNodeDist = Infinity;
    for (const n of graph.nodes) {
        const d = Math.hypot(n.xMm - pt.x, n.yMm - pt.y);
        if (n.kind === 'junction' && d < bestJuncDist) {
            bestJuncDist = d;
            bestJunc = n;
        }
        if (d < bestNodeDist) {
            bestNodeDist = d;
            bestNode = n;
        }
    }
    if (bestJunc && bestJuncDist <= intersectionSnapMm) {
        return {
            point: { x: round1(bestJunc.xMm), y: round1(bestJunc.yMm) },
            snappedToIntersection: true,
            nodeId: bestJunc.id,
        };
    }
    if (bestNode && bestNodeDist <= intersectionSnapMm * 0.75) {
        return {
            point: { x: round1(bestNode.xMm), y: round1(bestNode.yMm) },
            snappedToIntersection: bestNode.kind !== 'endpoint',
            nodeId: bestNode.id,
        };
    }
    // Project onto nearest edge polyline
    let bestProj = null;
    let bestProjDist = Infinity;
    for (const e of graph.edges) {
        for (let i = 0; i < e.points.length - 1; i++) {
            const a = e.points[i];
            const b = e.points[i + 1];
            const abx = b.x - a.x;
            const aby = b.y - a.y;
            const len2 = abx * abx + aby * aby;
            if (len2 < 1e-6)
                continue;
            const t = Math.max(0, Math.min(1, ((pt.x - a.x) * abx + (pt.y - a.y) * aby) / len2));
            const px = a.x + t * abx;
            const py = a.y + t * aby;
            const d = Math.hypot(px - pt.x, py - pt.y);
            if (d < bestProjDist) {
                bestProjDist = d;
                bestProj = { x: round1(px), y: round1(py) };
            }
        }
    }
    if (bestProj && bestProjDist <= 65) {
        return { point: bestProj, snappedToIntersection: false };
    }
    if (bestNode) {
        return {
            point: { x: round1(bestNode.xMm), y: round1(bestNode.yMm) },
            snappedToIntersection: bestNode.kind !== 'endpoint',
            nodeId: bestNode.id,
        };
    }
    return { point: pt, snappedToIntersection: false };
}
function buildDirectedSearchGraph(graph) {
    const nodes = new Map();
    const adj = new Map();
    for (const n of graph.nodes) {
        nodes.set(n.id, { x: n.xMm, y: n.yMm });
        adj.set(n.id, []);
    }
    for (const e of graph.edges) {
        const revPts = [...e.points].reverse();
        const p0 = revPts[0];
        const p1 = revPts[1] ?? p0;
        const pn1 = revPts[revPts.length - 2] ?? p0;
        const pn = revPts[revPts.length - 1];
        adj.get(e.a)?.push({
            from: e.a,
            to: e.b,
            points: e.points,
            lengthMm: e.lengthMm,
            startAngleRad: e.startAngleRad,
            endAngleRad: e.endAngleRad,
        });
        adj.get(e.b)?.push({
            from: e.b,
            to: e.a,
            points: revPts,
            lengthMm: e.lengthMm,
            startAngleRad: Math.atan2(p1.x - p0.x, p1.y - p0.y),
            endAngleRad: Math.atan2(pn.x - pn1.x, pn.y - pn1.y),
        });
    }
    return { nodes, adj };
}
function splitPolylineAtPoint(pts, target) {
    let bestDist = Infinity;
    let bestSeg = 0;
    let bestT = 0;
    let bestProj = pts[0];
    for (let i = 0; i < pts.length - 1; i++) {
        const a = pts[i];
        const b = pts[i + 1];
        const abx = b.x - a.x;
        const aby = b.y - a.y;
        const len2 = abx * abx + aby * aby;
        const t = len2 < 1e-6 ? 0 : Math.max(0, Math.min(1, ((target.x - a.x) * abx + (target.y - a.y) * aby) / len2));
        const px = a.x + t * abx;
        const py = a.y + t * aby;
        const d = Math.hypot(px - target.x, py - target.y);
        if (d < bestDist) {
            bestDist = d;
            bestSeg = i;
            bestT = t;
            bestProj = { x: round1(px), y: round1(py) };
        }
    }
    const beforePts = [...pts.slice(0, bestSeg + 1)];
    if (Math.hypot(bestProj.x - beforePts[beforePts.length - 1].x, bestProj.y - beforePts[beforePts.length - 1].y) >
        0.5) {
        beforePts.push(bestProj);
    }
    const afterPts = [bestProj];
    for (let i = bestSeg + 1; i < pts.length; i++) {
        if (Math.hypot(pts[i].x - afterPts[afterPts.length - 1].x, pts[i].y - afterPts[afterPts.length - 1].y) > 0.5) {
            afterPts.push(pts[i]);
        }
    }
    return {
        proj: bestProj,
        distToProj: bestDist,
        segIdx: bestSeg,
        t: bestT,
        beforePts,
        afterPts,
    };
}
/**
 * Insert a virtual node at the closest point along `graph` (optionally restricted to nodes reachable from `reachableFromNodeId`).
 */
function insertVirtualPointOnSearchGraph(env, rawPt, virtualId, reachableFromNodeId) {
    let allowedNodes = null;
    if (reachableFromNodeId && env.nodes.has(reachableFromNodeId)) {
        allowedNodes = new Set([reachableFromNodeId]);
        const q = [reachableFromNodeId];
        while (q.length > 0) {
            const cur = q.pop();
            for (const edge of env.adj.get(cur) ?? []) {
                if (!allowedNodes.has(edge.to)) {
                    allowedNodes.add(edge.to);
                    q.push(edge.to);
                }
            }
        }
    }
    // Check existing nodes within 16 mm
    let nearNodeId = null;
    let nearDist = Infinity;
    for (const [id, p] of env.nodes.entries()) {
        if (allowedNodes && !allowedNodes.has(id))
            continue;
        const d = Math.hypot(p.x - rawPt.x, p.y - rawPt.y);
        if (d < nearDist) {
            nearDist = d;
            nearNodeId = id;
        }
    }
    if (nearNodeId && nearDist <= 16) {
        return { nodeId: nearNodeId, point: env.nodes.get(nearNodeId) };
    }
    // Otherwise split closest undirected edge pair
    let bestFrom = '';
    let bestTo = '';
    let bestSplit = null;
    for (const [u, list] of env.adj.entries()) {
        if (allowedNodes && !allowedNodes.has(u))
            continue;
        for (const edge of list) {
            if (u >= edge.to)
                continue;
            if (allowedNodes && !allowedNodes.has(edge.to))
                continue;
            const sp = splitPolylineAtPoint(edge.points, rawPt);
            if (!bestSplit || sp.distToProj < bestSplit.distToProj) {
                bestSplit = sp;
                bestFrom = edge.from;
                bestTo = edge.to;
            }
        }
    }
    if (!bestSplit || !bestFrom || !bestTo) {
        return { nodeId: nearNodeId ?? virtualId, point: rawPt };
    }
    const lenBefore = polylineLength(bestSplit.beforePts);
    const lenAfter = polylineLength(bestSplit.afterPts);
    if (lenBefore < 12) {
        return { nodeId: bestFrom, point: env.nodes.get(bestFrom) };
    }
    if (lenAfter < 12) {
        return { nodeId: bestTo, point: env.nodes.get(bestTo) };
    }
    env.nodes.set(virtualId, bestSplit.proj);
    env.adj.set(virtualId, []);
    const removeEdge = (u, v) => {
        const list = env.adj.get(u);
        if (!list)
            return;
        const idx = list.findIndex((e) => e.to === v);
        if (idx !== -1)
            list.splice(idx, 1);
    };
    removeEdge(bestFrom, bestTo);
    removeEdge(bestTo, bestFrom);
    const addPair = (u, v, pts) => {
        const p0 = pts[0];
        const p1 = pts[1] ?? p0;
        const pn1 = pts[pts.length - 2] ?? p0;
        const pn = pts[pts.length - 1];
        env.adj.get(u)?.push({
            from: u,
            to: v,
            points: pts,
            lengthMm: polylineLength(pts),
            startAngleRad: Math.atan2(p1.x - p0.x, p1.y - p0.y),
            endAngleRad: Math.atan2(pn.x - pn1.x, pn.y - pn1.y),
        });
        const rev = [...pts].reverse();
        const r0 = rev[0];
        const r1 = rev[1] ?? r0;
        const rn1 = rev[rev.length - 2] ?? r0;
        const rn = rev[rev.length - 1];
        env.adj.get(v)?.push({
            from: v,
            to: u,
            points: rev,
            lengthMm: polylineLength(rev),
            startAngleRad: Math.atan2(r1.x - r0.x, r1.y - r0.y),
            endAngleRad: Math.atan2(rn.x - rn1.x, rn.y - rn1.y),
        });
    };
    addPair(bestFrom, virtualId, bestSplit.beforePts);
    addPair(virtualId, bestTo, bestSplit.afterPts);
    return { nodeId: virtualId, point: bestSplit.proj };
}
function findShortestEdgeSequence(env, startId, goalId, initialHeadingRad) {
    if (startId === goalId)
        return [];
    const bucket = (nodeId, ang) => ang === null ? `${nodeId}:init` : `${nodeId}:${Math.round((wrapRad(ang) * 180) / Math.PI / 15)}`;
    const dist = new Map();
    const prev = new Map();
    const pq = [];
    const startKey = bucket(startId, initialHeadingRad ?? null);
    dist.set(startKey, 0);
    pq.push({ key: startKey, nodeId: startId, cost: 0, angleRad: initialHeadingRad ?? null });
    let bestGoalKey = null;
    let bestGoalCost = Infinity;
    while (pq.length > 0) {
        let minIdx = 0;
        for (let i = 1; i < pq.length; i++) {
            if (pq[i].cost < pq[minIdx].cost)
                minIdx = i;
        }
        const cur = pq.splice(minIdx, 1)[0];
        if (cur.cost > (dist.get(cur.key) ?? Infinity))
            continue;
        if (cur.nodeId === goalId) {
            if (cur.cost < bestGoalCost) {
                bestGoalCost = cur.cost;
                bestGoalKey = cur.key;
            }
            break;
        }
        const outgoing = env.adj.get(cur.nodeId) ?? [];
        for (const edge of outgoing) {
            let turnPenalty = 0;
            if (cur.angleRad !== null) {
                const turnDeg = Math.abs((wrapRad(edge.startAngleRad - cur.angleRad) * 180) / Math.PI);
                if (turnDeg >= 15) {
                    turnPenalty = 25 + turnDeg * 0.4;
                }
            }
            const nextCost = cur.cost + edge.lengthMm + turnPenalty;
            const nextKey = bucket(edge.to, edge.endAngleRad);
            if (nextCost < (dist.get(nextKey) ?? Infinity)) {
                dist.set(nextKey, nextCost);
                prev.set(nextKey, { prevKey: cur.key, edge });
                pq.push({ key: nextKey, nodeId: edge.to, cost: nextCost, angleRad: edge.endAngleRad });
            }
        }
    }
    if (!bestGoalKey)
        return null;
    const seq = [];
    let traceKey = bestGoalKey;
    while (traceKey !== startKey) {
        const step = prev.get(traceKey);
        if (!step)
            break;
        seq.push(step.edge);
        traceKey = step.prevKey;
    }
    seq.reverse();
    return seq;
}
function mergeCollinearSegments(segments) {
    const runs = [];
    for (const seg of segments) {
        const prev = runs[runs.length - 1];
        if (prev && !prev.endsAtUserStop) {
            const turnDeg = Math.abs((wrapRad(seg.startAngleRad - prev.endAngleRad) * 180) / Math.PI);
            if (turnDeg < 15) {
                const mergedPts = [...prev.points, ...seg.points.slice(1)];
                prev.points = mergedPts;
                prev.lengthMm = polylineLength(mergedPts);
                prev.endAngleRad = seg.endAngleRad;
                prev.endsAtUserStop = seg.stopAfter;
                continue;
            }
        }
        runs.push({
            points: [...seg.points],
            lengthMm: seg.lengthMm,
            startAngleRad: seg.startAngleRad,
            endAngleRad: seg.endAngleRad,
            endsAtUserStop: seg.stopAfter,
        });
    }
    return runs;
}
/**
 * Compute distance from a projected sensor center `sensorWorld` along `polyline` to the end of `polyline`.
 */
function remainingPolylineDistanceFromPoint(pts, sensorWorld) {
    const sp = splitPolylineAtPoint(pts, sensorWorld);
    return polylineLength(sp.afterPts);
}
/**
 * Check whether the end node of a trace run has a perpendicular/branching black line
 * where L_END / R_END will trigger a tline stop.
 */
function hasCrossingLineAtRunEnd(sampler, run, sensors) {
    const endPt = run.points[run.points.length - 1];
    const endTheta = run.endAngleRad;
    const rx = Math.cos(endTheta);
    const ry = -Math.sin(endTheta);
    const fx = Math.sin(endTheta);
    const fy = Math.cos(endTheta);
    const halfOuter = Math.max(12, sensors.outerSpacingMm * 0.5);
    const thresh = Math.max(1, Math.min(1023, sensors.tlineStopThreshold ?? DEFAULT_TLINE_STOP_THRESHOLD));
    // Sample sweeping L_END and R_END zones across [-12, +6] mm around endPt
    for (const fOff of [-10, -5, 0, 5]) {
        for (const side of [-1, 1]) {
            for (const latFrac of [0.75, 1.0, 1.15]) {
                const sx = endPt.x + fOff * fx + side * halfOuter * latFrac * rx;
                const sy = endPt.y + fOff * fy + side * halfOuter * latFrac * ry;
                if (sampler.sampleWorldPoint(sx, sy) >= thresh) {
                    return true;
                }
            }
        }
    }
    return false;
}
/**
 * Compute minimal tank/spin alignment sequence from `curPose` so that:
 * 1) robot faces `targetThetaRad`,
 * 2) robot is parallel to `(lineOrigin, targetThetaRad)`,
 * 3) sensor center `(centerXMm, yMm)` lies directly on `(lineOrigin, targetThetaRad)`.
 */
function buildAlignmentMoves(curPose, run, sensors, driveSpeed, turnPower) {
    const targetTheta = run.startAngleRad;
    const p0 = run.points[0];
    const uL = { x: Math.sin(targetTheta), y: Math.cos(targetTheta) };
    const rL = { x: Math.cos(targetTheta), y: -Math.sin(targetTheta) };
    const curSensor = localToWorldPoint(curPose, sensors.centerXMm, sensors.yMm);
    const latErr = (curSensor.x - p0.x) * rL.x + (curSensor.y - p0.y) * rL.y;
    const angErrDeg = round1((wrapRad(targetTheta - curPose.thetaRad) * 180) / Math.PI);
    // Condition check: already facing target direction, parallel, and sensor centered on line
    if (Math.abs(angErrDeg) <= 2.5 && Math.abs(latErr) <= 3.5) {
        return [];
    }
    // If sensor center is already centered on the line (just rotated, e.g. 180 deg), spin around axle if centerX is ~0
    if (Math.abs(latErr) <= 4.5 && Math.abs(sensors.centerXMm) <= 2 && Math.abs(angErrDeg) >= 2.5) {
        const sAlong = (curSensor.x - p0.x) * uL.x + (curSensor.y - p0.y) * uL.y;
        const rotatedSensor = {
            x: curPose.xMm + sensors.centerXMm * rL.x + sensors.yMm * uL.x,
            y: curPose.yMm + sensors.centerXMm * rL.y + sensors.yMm * uL.y,
        };
        const rotLat = (rotatedSensor.x - p0.x) * rL.x + (rotatedSensor.y - p0.y) * rL.y;
        if (Math.abs(rotLat) <= 5 && sAlong >= -30 && sAlong <= Math.max(20, run.lengthMm - 25)) {
            return [
                {
                    id: `align-spin-only`,
                    type: 'spin',
                    deg: angErrDeg,
                    power: turnPower,
                    label: `spin(${fmtNum(angErrDeg)}, ${turnPower})`,
                },
            ];
        }
    }
    const cmds = [];
    let simPose = { ...curPose };
    // Try direct 2-step intersection connection: tank(d) + spin(theta)
    const u0 = { x: Math.sin(curPose.thetaRad), y: Math.cos(curPose.thetaRad) };
    const dotU0RL = u0.x * rL.x + u0.y * rL.y;
    if (Math.abs(dotU0RL) > 0.22) {
        const dpX = p0.x - curPose.xMm;
        const dpY = p0.y - curPose.yMm;
        const d = (dpX * rL.x + dpY * rL.y - sensors.centerXMm) / dotU0RL;
        const landedAxleX = curPose.xMm + d * u0.x;
        const landedAxleY = curPose.yMm + d * u0.y;
        const landedSensorX = landedAxleX + sensors.centerXMm * rL.x + sensors.yMm * uL.x;
        const landedSensorY = landedAxleY + sensors.centerXMm * rL.y + sensors.yMm * uL.y;
        const sAlong = (landedSensorX - p0.x) * uL.x + (landedSensorY - p0.y) * uL.y;
        if (d >= -65 && d <= 220 && sAlong >= -35 && sAlong <= Math.max(30, run.lengthMm - 15)) {
            const dRounded = round1(d);
            if (Math.abs(dRounded) >= 1.5) {
                cmds.push({
                    id: `align-tank-${cmds.length}`,
                    type: 'tank',
                    mm: dRounded,
                    speed: driveSpeed,
                    label: `tank(${fmtNum(dRounded)}, ${driveSpeed})`,
                });
                simPose.xMm += u0.x * dRounded;
                simPose.yMm += u0.y * dRounded;
            }
            const turnAfter = round1((wrapRad(targetTheta - simPose.thetaRad) * 180) / Math.PI);
            if (Math.abs(turnAfter) >= 0.5) {
                cmds.push({
                    id: `align-spin-${cmds.length}`,
                    type: 'spin',
                    deg: turnAfter,
                    power: turnPower,
                    label: `spin(${fmtNum(turnAfter)}, ${turnPower})`,
                });
            }
            return cmds;
        }
    }
    // Fallback for starting off-line (e.g., start box) or pure lateral offset:
    // Land sensor center at the best clamped projection Q along the start of `run`
    const curS = localToWorldPoint(curPose, sensors.centerXMm, sensors.yMm);
    const rawAlong = (curS.x - p0.x) * uL.x + (curS.y - p0.y) * uL.y;
    const maxEntryAlong = Math.max(0, run.lengthMm - 35);
    const clampedAlong = Math.max(0, Math.min(maxEntryAlong, rawAlong));
    const entryQ = {
        x: p0.x + clampedAlong * uL.x,
        y: p0.y + clampedAlong * uL.y,
    };
    const targetAxle = {
        x: entryQ.x - (sensors.centerXMm * rL.x + sensors.yMm * uL.x),
        y: entryQ.y - (sensors.centerXMm * rL.y + sensors.yMm * uL.y),
    };
    const dx = targetAxle.x - simPose.xMm;
    const dy = targetAxle.y - simPose.yMm;
    const distToAxle = Math.hypot(dx, dy);
    if (distToAxle >= 2.0) {
        const approachTheta = Math.atan2(dx, dy);
        const turnFwdDeg = round1((wrapRad(approachTheta - simPose.thetaRad) * 180) / Math.PI);
        const finalAfterFwdDeg = round1((wrapRad(targetTheta - approachTheta) * 180) / Math.PI);
        const revHeading = approachTheta + Math.PI;
        const turnRevDeg = round1((wrapRad(revHeading - simPose.thetaRad) * 180) / Math.PI);
        const finalAfterRevDeg = round1((wrapRad(targetTheta - revHeading) * 180) / Math.PI);
        // Only reverse for short corrections (<= 90 mm) when it substantially reduces total rotation
        const useReverse = distToAxle <= 90 &&
            Math.abs(turnRevDeg) + Math.abs(finalAfterRevDeg) + 25 <
                Math.abs(turnFwdDeg) + Math.abs(finalAfterFwdDeg);
        const turnToApproach = useReverse ? turnRevDeg : turnFwdDeg;
        if (Math.abs(turnToApproach) >= 0.5) {
            cmds.push({
                id: `entry-spin1-${cmds.length}`,
                type: 'spin',
                deg: turnToApproach,
                power: turnPower,
                label: `spin(${fmtNum(turnToApproach)}, ${turnPower})`,
            });
            simPose.thetaRad += (turnToApproach * Math.PI) / 180;
        }
        const moveMm = round1(useReverse ? -distToAxle : distToAxle);
        cmds.push({
            id: `entry-tank-${cmds.length}`,
            type: 'tank',
            mm: moveMm,
            speed: driveSpeed,
            label: `tank(${fmtNum(moveMm)}, ${driveSpeed})`,
        });
        simPose.xMm += Math.sin(simPose.thetaRad) * moveMm;
        simPose.yMm += Math.cos(simPose.thetaRad) * moveMm;
    }
    const finalAlignTurn = round1((wrapRad(targetTheta - simPose.thetaRad) * 180) / Math.PI);
    if (Math.abs(finalAlignTurn) >= 0.5) {
        cmds.push({
            id: `entry-spin2-${cmds.length}`,
            type: 'spin',
            deg: finalAlignTurn,
            power: turnPower,
            label: `spin(${fmtNum(finalAlignTurn)}, ${turnPower})`,
        });
    }
    return cmds;
}
function advanceSimWithCommands(simState, cmds, params, lineCtx) {
    if (cmds.length === 0)
        return simState;
    let state = {
        ...simState,
        runtime: { index: 0, progressValue: 0, targetValue: 0, commandElapsedSec: 0 },
        finished: false,
    };
    let guard = 0;
    while (!state.finished && guard < 3200) {
        state = stepCommandSimulation(state, cmds, params, 0.02, undefined, lineCtx);
        guard++;
    }
    return state;
}
/**
 * Plan the shortest black-line path from `fromPose` through `waypoints`, emitting:
 * - Minimal tank/spin entry & intersection connections (parallel + facing + sensor-centered),
 * - `tline(distSensorToNext - tlineMarginMm, speed)` to stop on black intersections,
 * - `line(distSensorToNext, speed)` when stopping at a non-intersecting point/endpoint.
 */
export function generateLineTraceRoute(graph, sampler, fromPose, waypoints, params, lineSensors, options, indent = '') {
    if (!graph || !sampler || graph.edges.length === 0) {
        return {
            lines: [],
            previewPath: [],
            snappedWaypoints: waypoints.map((w) => ({ x: w.xMm, y: w.yMm })),
            totalDistanceMm: 0,
            stepCount: 0,
            warning: '黒線コースが読み込まれていません',
        };
    }
    if (waypoints.length === 0) {
        return {
            lines: [],
            previewPath: [],
            snappedWaypoints: [],
            totalDistanceMm: 0,
            stepCount: 0,
        };
    }
    const driveSpeed = Math.max(5, Math.min(100, Math.round(options.driveSpeed || 70)));
    const turnPower = Math.max(5, Math.min(100, Math.round(options.turnPower || 55)));
    const marginMm = Math.max(0, options.tlineMarginMm ?? 30);
    const env = buildDirectedSearchGraph(graph);
    const snappedWaypoints = [];
    const targetNodeIds = [];
    waypoints.forEach((wp, idx) => {
        const snapped = snapPointToLineGraph(graph, { x: wp.xMm, y: wp.yMm });
        snappedWaypoints.push(snapped.point);
        const inserted = insertVirtualPointOnSearchGraph(env, snapped.point, `__wp_${idx}`);
        targetNodeIds.push(inserted.nodeId);
    });
    const sensorStart = localToWorldPoint(fromPose, lineSensors.centerXMm, lineSensors.yMm);
    const startNode = insertVirtualPointOnSearchGraph(env, sensorStart, '__start', targetNodeIds[0]);
    // Find shortest sequence across all legs (bridging disconnected components if user clicked across separate line islands)
    const fullSegments = [];
    let curNodeId = startNode.nodeId;
    let curArrivalAngle = fromPose.thetaRad;
    for (let w = 0; w < targetNodeIds.length; w++) {
        const goalId = targetNodeIds[w];
        let leg = findShortestEdgeSequence(env, curNodeId, goalId, curArrivalAngle);
        if (!leg) {
            // Disconnected line component: bridge from current node position onto the goal's component
            const curPos = env.nodes.get(curNodeId) ?? sensorStart;
            const bridgeNode = insertVirtualPointOnSearchGraph(env, curPos, `__bridge_${w}`, goalId);
            leg = findShortestEdgeSequence(env, bridgeNode.nodeId, goalId, curArrivalAngle);
        }
        if (!leg) {
            return {
                lines: [],
                previewPath: [],
                snappedWaypoints,
                totalDistanceMm: 0,
                stepCount: 0,
                warning: '黒線上の最短経路が見つかりませんでした',
            };
        }
        if (leg.length > 0) {
            leg.forEach((edge, eIdx) => {
                fullSegments.push({
                    ...edge,
                    stopAfter: eIdx === leg.length - 1,
                });
            });
            curNodeId = goalId;
            curArrivalAngle = leg[leg.length - 1].endAngleRad;
        }
    }
    const runs = mergeCollinearSegments(fullSegments);
    const previewPath = [{ x: fromPose.xMm, y: fromPose.yMm }];
    for (const run of runs) {
        for (const pt of run.points) {
            const last = previewPath[previewPath.length - 1];
            if (!last || Math.hypot(pt.x - last.x, pt.y - last.y) > 0.5) {
                previewPath.push(pt);
            }
        }
    }
    const lineCtx = { sensors: lineSensors, sampler };
    let simState = createInitialSimState(params.trackWidthMm, fromPose, lineCtx, []);
    const generatedLines = [];
    let totalDistanceMm = 0;
    let stepCount = 0;
    for (let rIdx = 0; rIdx < runs.length; rIdx++) {
        const run = runs[rIdx];
        if (run.lengthMm < 24 && !run.endsAtUserStop && rIdx < runs.length - 1) {
            continue;
        }
        // 1. Minimal alignment moves to satisfy the 3 entry conditions:
        //    facing target line direction, parallel to line, sensor center on line.
        const alignCmds = buildAlignmentMoves(simState.pose, run, lineSensors, driveSpeed, turnPower);
        for (const c of alignCmds) {
            generatedLines.push(`${indent}${c.label};`);
            stepCount++;
            if (c.type === 'tank')
                totalDistanceMm += Math.abs(c.mm);
        }
        simState = advanceSimWithCommands(simState, alignCmds, params, lineCtx);
        // 2. Measure distance from sensor center to next stop/turn intersection point
        const alignedSensor = localToWorldPoint(simState.pose, lineSensors.centerXMm, lineSensors.yMm);
        const distSensorToNext = remainingPolylineDistanceFromPoint(run.points, alignedSensor);
        if (distSensorToNext >= 3) {
            const endPt = run.points[run.points.length - 1];
            const hasBlackStop = distSensorToNext >= 12 && hasCrossingLineAtRunEnd(sampler, run, lineSensors);
            let traceCmd;
            let nextSimState;
            if (hasBlackStop) {
                const tlineMm = Math.max(0, round1(distSensorToNext - marginMm));
                const tlineCmd = {
                    id: `trace-tline-${rIdx}`,
                    type: 'tline',
                    mm: tlineMm,
                    power: driveSpeed,
                    brake: 1,
                    stopMode: 'either',
                    label: `tline(${fmtNum(tlineMm)}, ${driveSpeed})`,
                };
                const tlineSim = advanceSimWithCommands(simState, [tlineCmd], params, lineCtx);
                const stopSensor = localToWorldPoint(tlineSim.pose, lineSensors.centerXMm, lineSensors.yMm);
                const overshootDist = Math.hypot(stopSensor.x - endPt.x, stopSensor.y - endPt.y);
                // If tline stopped reliably near the target/intersection, use tline; otherwise fall back to line(mm)
                if (overshootDist <= 42) {
                    traceCmd = tlineCmd;
                    nextSimState = tlineSim;
                }
                else {
                    const lineMm = round1(distSensorToNext);
                    traceCmd = {
                        id: `trace-line-${rIdx}`,
                        type: 'line',
                        mm: lineMm,
                        power: driveSpeed,
                        brake: 1,
                        label: `line(${fmtNum(lineMm)}, ${driveSpeed})`,
                    };
                    nextSimState = advanceSimWithCommands(simState, [traceCmd], params, lineCtx);
                }
            }
            else {
                const lineMm = round1(distSensorToNext);
                traceCmd = {
                    id: `trace-line-${rIdx}`,
                    type: 'line',
                    mm: lineMm,
                    power: driveSpeed,
                    brake: 1,
                    label: `line(${fmtNum(lineMm)}, ${driveSpeed})`,
                };
                nextSimState = advanceSimWithCommands(simState, [traceCmd], params, lineCtx);
            }
            generatedLines.push(`${indent}${traceCmd.label};`);
            stepCount++;
            totalDistanceMm += distSensorToNext;
            simState = nextSimState;
        }
    }
    // Optional final heading spin on last waypoint
    const lastWp = waypoints[waypoints.length - 1];
    if (lastWp && lastWp.targetHeadingDeg !== null && Number.isFinite(lastWp.targetHeadingDeg)) {
        const targetTheta = (lastWp.targetHeadingDeg * Math.PI) / 180;
        const finalTurnDeg = round1((wrapRad(targetTheta - simState.pose.thetaRad) * 180) / Math.PI);
        if (Math.abs(finalTurnDeg) >= 0.5) {
            generatedLines.push(`${indent}spin(${fmtNum(finalTurnDeg)}, ${turnPower});`);
            stepCount++;
        }
    }
    return {
        lines: generatedLines,
        previewPath,
        snappedWaypoints,
        totalDistanceMm: round1(totalDistanceMm),
        stepCount,
    };
}
