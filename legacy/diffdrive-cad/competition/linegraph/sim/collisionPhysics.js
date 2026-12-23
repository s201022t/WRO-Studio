export const EMPTY_CONTACT = {
    inContact: false,
    labels: [],
    points: [],
    normals: [],
};
/**
 * Build robot footprint polygon in axle-centered local coordinates (mm)
 * and compute rotational inertia factor kGyr^2 = I / m.
 */
export function buildRobotCollisionHull(projection, params) {
    let raw;
    if (projection && projection.footprintHull.length >= 3) {
        raw = projection.footprintHull;
    }
    else {
        const hw = Math.max(40, (params.trackWidthMm + params.tireWidthMm) * 0.5);
        const hl = Math.max(55, params.trackWidthMm * 0.65);
        raw = [
            { x: -hw, y: -hl },
            { x: hw, y: -hl },
            { x: hw, y: hl },
            { x: -hw, y: hl },
        ];
    }
    let minX = Infinity;
    let maxX = -Infinity;
    let minY = Infinity;
    let maxY = -Infinity;
    let maxR2 = 0;
    const vertices = raw.map((p) => {
        const lx = p.x;
        const ly = p.y - params.axleOffsetMm;
        if (lx < minX)
            minX = lx;
        if (lx > maxX)
            maxX = lx;
        if (ly < minY)
            minY = ly;
        if (ly > maxY)
            maxY = ly;
        const r2 = lx * lx + ly * ly;
        if (r2 > maxR2)
            maxR2 = r2;
        return { x: lx, y: ly };
    });
    const spanX = Math.max(40, maxX - minX);
    const spanY = Math.max(40, maxY - minY);
    const kGyrSq = (spanX * spanX + spanY * spanY) / 12;
    return {
        vertices,
        kGyrSq,
        maxRadiusMm: Math.sqrt(maxR2),
    };
}
/**
 * Extract local convex-hull polygon for an obstacle/object (CAD hull if available, else box).
 */
export function getObstacleHullMetrics(obs) {
    let raw;
    if (obs.projection && obs.projection.footprintHull.length >= 3) {
        raw = obs.projection.footprintHull;
    }
    else {
        const hw = Math.max(5, obs.widthMm * 0.5);
        const hh = Math.max(5, obs.heightMm * 0.5);
        raw = [
            { x: -hw, y: -hh },
            { x: hw, y: -hh },
            { x: hw, y: hh },
            { x: -hw, y: hh },
        ];
    }
    let minX = Infinity;
    let maxX = -Infinity;
    let minY = Infinity;
    let maxY = -Infinity;
    let maxR2 = 0;
    for (const p of raw) {
        if (p.x < minX)
            minX = p.x;
        if (p.x > maxX)
            maxX = p.x;
        if (p.y < minY)
            minY = p.y;
        if (p.y > maxY)
            maxY = p.y;
        const r2 = p.x * p.x + p.y * p.y;
        if (r2 > maxR2)
            maxR2 = r2;
    }
    const spanX = Math.max(10, maxX - minX);
    const spanY = Math.max(10, maxY - minY);
    const kGyrSq = (spanX * spanX + spanY * spanY) / 12;
    return {
        vertices: raw,
        kGyrSq,
        maxRadiusMm: Math.sqrt(maxR2),
    };
}
export function createInitialObjectStates(obstacles) {
    const out = {};
    for (const obs of obstacles) {
        out[obs.id] = {
            xMm: obs.xMm,
            yMm: obs.yMm,
            thetaRad: obs.thetaRad ?? 0,
            vxMmS: 0,
            vyMmS: 0,
            omegaRadS: 0,
        };
    }
    return out;
}
export function syncObjectStatesWithObstacles(prevStates, obstacles) {
    const next = {};
    for (const obs of obstacles) {
        const existing = prevStates?.[obs.id];
        if (existing && obs.movable) {
            next[obs.id] = existing;
        }
        else {
            next[obs.id] = {
                xMm: obs.xMm,
                yMm: obs.yMm,
                thetaRad: obs.thetaRad ?? 0,
                vxMmS: 0,
                vyMmS: 0,
                omegaRadS: 0,
            };
        }
    }
    return next;
}
function localToWorld(pose, lp, sinT, cosT) {
    return {
        x: pose.xMm + lp.x * cosT + lp.y * sinT,
        y: pose.yMm - lp.x * sinT + lp.y * cosT,
    };
}
function transformPoly(pose, localVerts) {
    const sinT = Math.sin(pose.thetaRad);
    const cosT = Math.cos(pose.thetaRad);
    return localVerts.map((lp) => localToWorld(pose, lp, sinT, cosT));
}
function polygonCentroid(verts) {
    if (verts.length === 0)
        return { x: 0, y: 0 };
    let sx = 0;
    let sy = 0;
    for (const v of verts) {
        sx += v.x;
        sy += v.y;
    }
    return { x: sx / verts.length, y: sy / verts.length };
}
/**
 * Separating Axis Theorem (SAT) convex polygon intersection test.
 * Returns minimum penetration vector pushing polyA away from polyB, plus clipped contact center.
 */
function intersectConvexPolygons(polyA, polyB) {
    if (polyA.length < 3 || polyB.length < 3)
        return null;
    let minPen = Infinity;
    let bestNx = 0;
    let bestNy = 0;
    const centerA = polygonCentroid(polyA);
    const centerB = polygonCentroid(polyB);
    const dCenterX = centerA.x - centerB.x;
    const dCenterY = centerA.y - centerB.y;
    const testAxes = (poly) => {
        const n = poly.length;
        for (let i = 0; i < n; i++) {
            const a = poly[i];
            const b = poly[(i + 1) % n];
            const ex = b.x - a.x;
            const ey = b.y - a.y;
            const len = Math.hypot(ex, ey);
            if (len < 1e-6)
                continue;
            let ax = -ey / len;
            let ay = ex / len;
            let minA = Infinity;
            let maxA = -Infinity;
            for (const v of polyA) {
                const p = v.x * ax + v.y * ay;
                if (p < minA)
                    minA = p;
                if (p > maxA)
                    maxA = p;
            }
            let minB = Infinity;
            let maxB = -Infinity;
            for (const v of polyB) {
                const p = v.x * ax + v.y * ay;
                if (p < minB)
                    minB = p;
                if (p > maxB)
                    maxB = p;
            }
            const overlap = Math.min(maxA, maxB) - Math.max(minA, minB);
            if (overlap <= 0)
                return false;
            if (overlap < minPen) {
                if (dCenterX * ax + dCenterY * ay < 0) {
                    ax = -ax;
                    ay = -ay;
                }
                minPen = overlap;
                bestNx = ax;
                bestNy = ay;
            }
        }
        return true;
    };
    if (!testAxes(polyA))
        return null;
    if (!testAxes(polyB))
        return null;
    if (!Number.isFinite(minPen) || minPen <= 1e-6)
        return null;
    // Compute tangential-clipped contact point along bestN so wide-vs-narrow impacts get accurate torque
    const tx = -bestNy;
    const ty = bestNx;
    let minProjA = Infinity;
    for (const v of polyA) {
        const p = v.x * bestNx + v.y * bestNy;
        if (p < minProjA)
            minProjA = p;
    }
    let maxProjB = -Infinity;
    for (const v of polyB) {
        const p = v.x * bestNx + v.y * bestNy;
        if (p > maxProjB)
            maxProjB = p;
    }
    let tAmin = Infinity;
    let tAmax = -Infinity;
    for (const v of polyA) {
        const p = v.x * bestNx + v.y * bestNy;
        if (p <= minProjA + 0.5) {
            const t = v.x * tx + v.y * ty;
            if (t < tAmin)
                tAmin = t;
            if (t > tAmax)
                tAmax = t;
        }
    }
    let tBmin = Infinity;
    let tBmax = -Infinity;
    for (const v of polyB) {
        const p = v.x * bestNx + v.y * bestNy;
        if (p >= maxProjB - 0.5) {
            const t = v.x * tx + v.y * ty;
            if (t < tBmin)
                tBmin = t;
            if (t > tBmax)
                tBmax = t;
        }
    }
    const ovMin = Math.max(tAmin, tBmin);
    const ovMax = Math.min(tAmax, tBmax);
    let tContact;
    if (ovMax >= ovMin) {
        tContact = 0.5 * (ovMin + ovMax);
    }
    else {
        const midA = 0.5 * (tAmin + tAmax);
        const midB = 0.5 * (tBmin + tBmax);
        const clampA = Math.max(tBmin, Math.min(tBmax, midA));
        const clampB = Math.max(tAmin, Math.min(tAmax, midB));
        tContact = 0.5 * (clampA + clampB);
    }
    const nContact = 0.5 * (minProjA + maxProjB);
    return {
        nx: bestNx,
        ny: bestNy,
        pen: minPen,
        contactX: tContact * tx + nContact * bestNx,
        contactY: tContact * ty + nContact * bestNy,
    };
}
function applyPairImpulse(bodyA, bodyB, wx, wy, nx, ny, pen, mu) {
    if (pen <= 1e-6)
        return;
    const rAx = wx - bodyA.pose.xMm;
    const rAy = wy - bodyA.pose.yMm;
    // Clockwise +theta convention: dP/dtheta = (ry, -rx)
    const rACrossN = rAy * nx - rAx * ny;
    const wA = bodyA.invMass + bodyA.invInertia * rACrossN * rACrossN;
    let rBx = 0;
    let rBy = 0;
    let rBCrossN = 0;
    let wB = 0;
    if (bodyB && (bodyB.invMass > 0 || bodyB.invInertia > 0)) {
        rBx = wx - bodyB.pose.xMm;
        rBy = wy - bodyB.pose.yMm;
        rBCrossN = rBy * nx - rBx * ny;
        wB = bodyB.invMass + bodyB.invInertia * rBCrossN * rBCrossN;
    }
    const wSum = wA + wB;
    if (wSum <= 1e-12)
        return;
    const lambdaN = pen / wSum;
    if (bodyA.invMass > 0) {
        bodyA.pose.xMm += lambdaN * bodyA.invMass * nx;
        bodyA.pose.yMm += lambdaN * bodyA.invMass * ny;
        bodyA.pose.thetaRad += lambdaN * bodyA.invInertia * rACrossN;
    }
    if (bodyB && bodyB.invMass > 0) {
        bodyB.pose.xMm -= lambdaN * bodyB.invMass * nx;
        bodyB.pose.yMm -= lambdaN * bodyB.invMass * ny;
        bodyB.pose.thetaRad -= lambdaN * bodyB.invInertia * rBCrossN;
    }
    if (mu > 0) {
        const tx = -ny;
        const ty = nx;
        const dThetaA = bodyA.pose.thetaRad - bodyA.before.thetaRad;
        const dispAx = bodyA.pose.xMm - bodyA.before.xMm + dThetaA * rAy;
        const dispAy = bodyA.pose.yMm - bodyA.before.yMm - dThetaA * rAx;
        let dispBx = 0;
        let dispBy = 0;
        if (bodyB) {
            const dThetaB = bodyB.pose.thetaRad - bodyB.before.thetaRad;
            dispBx = bodyB.pose.xMm - bodyB.before.xMm + dThetaB * rBy;
            dispBy = bodyB.pose.yMm - bodyB.before.yMm - dThetaB * rBx;
        }
        const dpT = (dispAx - dispBx) * tx + (dispAy - dispBy) * ty;
        if (Math.abs(dpT) > 1e-6) {
            const rACrossT = rAy * tx - rAx * ty;
            const wTA = bodyA.invMass + bodyA.invInertia * rACrossT * rACrossT;
            let rBCrossT = 0;
            let wTB = 0;
            if (bodyB && (bodyB.invMass > 0 || bodyB.invInertia > 0)) {
                rBCrossT = rBy * tx - rBx * ty;
                wTB = bodyB.invMass + bodyB.invInertia * rBCrossT * rBCrossT;
            }
            const wTSum = wTA + wTB;
            if (wTSum > 1e-12) {
                const maxFric = mu * lambdaN;
                const lambdaT = Math.max(-maxFric, Math.min(maxFric, -dpT / wTSum));
                if (bodyA.invMass > 0) {
                    bodyA.pose.xMm += lambdaT * bodyA.invMass * tx;
                    bodyA.pose.yMm += lambdaT * bodyA.invMass * ty;
                    bodyA.pose.thetaRad += lambdaT * bodyA.invInertia * rACrossT;
                }
                if (bodyB && bodyB.invMass > 0) {
                    bodyB.pose.xMm -= lambdaT * bodyB.invMass * tx;
                    bodyB.pose.yMm -= lambdaT * bodyB.invMass * ty;
                    bodyB.pose.thetaRad -= lambdaT * bodyB.invInertia * rBCrossT;
                }
            }
        }
    }
}
/**
 * Resolve rigid-body contact with course walls, static obstacles, and movable CAD/box objects.
 * Uses iterative XPBD normal + Coulomb friction impulses so angled wall impacts square the robot,
 * 2-point static contacts lock sideslip, and movable objects slide & spin when pushed.
 */
export function resolveRobotCollisions(poseBefore, poseCandidate, hull, env, prevObjectStates, dtSec = 0) {
    const nextObjectStates = syncObjectStatesWithObstacles(prevObjectStates, env.obstacles);
    const checkWalls = env.course.presetId !== 'none' && env.course.wallCollisionEnabled !== false;
    const hasObstacles = env.obstacles.length > 0;
    if (!checkWalls && !hasObstacles) {
        return {
            pose: { ...poseCandidate },
            contact: EMPTY_CONTACT,
            objectStates: nextObjectStates,
        };
    }
    const W = env.course.widthMm;
    const H = env.course.heightMm;
    const floorDamp = dtSec > 0 ? Math.exp(-16 * dtSec) : 0;
    const workingObs = env.obstacles.map((obs) => {
        const st = nextObjectStates[obs.id];
        const before = { xMm: st.xMm, yMm: st.yMm, thetaRad: st.thetaRad };
        const pose = { ...before };
        if (obs.movable && dtSec > 0) {
            const vx = st.vxMmS * floorDamp;
            const vy = st.vyMmS * floorDamp;
            const om = st.omegaRadS * floorDamp;
            pose.xMm += vx * dtSec;
            pose.yMm += vy * dtSec;
            pose.thetaRad += om * dtSec;
        }
        const metrics = getObstacleHullMetrics(obs);
        const mass = obs.movable ? Math.max(0.1, obs.massRatio ?? 0.45) : Infinity;
        const invMass = obs.movable ? 1 / mass : 0;
        const invInertia = obs.movable ? invMass / metrics.kGyrSq : 0;
        return {
            obs,
            metrics,
            body: { pose, before, invMass, invInertia },
        };
    });
    const robotBodyAgainstStatic = {
        pose: { ...poseCandidate },
        before: { xMm: poseBefore.xMm, yMm: poseBefore.yMm, thetaRad: poseBefore.thetaRad },
        invMass: 1,
        invInertia: 1 / hull.kGyrSq,
    };
    // Against movable objects, driven robot acts heavier (invMass = 0.25) so it pushes blocks cleanly,
    // yet still stops if the movable object gets wedged against a wall or static obstacle.
    const ROBOT_PUSH_INV_MASS = 0.25;
    const robotBodyAgainstMovable = {
        pose: robotBodyAgainstStatic.pose,
        before: robotBodyAgainstStatic.before,
        invMass: ROBOT_PUSH_INV_MASS,
        invInertia: ROBOT_PUSH_INV_MASS / hull.kGyrSq,
    };
    const verts = hull.vertices;
    const FRICTION_MU = 0.42;
    const ITERATIONS = 12;
    let hitLeft = false;
    let hitRight = false;
    let hitBottom = false;
    let hitTop = false;
    const hitStaticAxisLocked = { lockX: false, lockY: false };
    const hitStaticObsIds = new Set();
    const solveWallForPolygon = (body, localVerts, mu, trackRobotWalls) => {
        if (!checkWalls)
            return false;
        let corrected = false;
        const nv = localVerts.length;
        for (let k = 0; k < nv; k++) {
            const lp = localVerts[k];
            // Left wall x >= 0
            {
                const wp = localToWorld(body.pose, lp, Math.sin(body.pose.thetaRad), Math.cos(body.pose.thetaRad));
                if (wp.x < 0) {
                    if (trackRobotWalls)
                        hitLeft = true;
                    applyPairImpulse(body, null, wp.x, wp.y, 1, 0, -wp.x, mu);
                    corrected = true;
                }
            }
            // Right wall x <= W
            {
                const wp = localToWorld(body.pose, lp, Math.sin(body.pose.thetaRad), Math.cos(body.pose.thetaRad));
                if (wp.x > W) {
                    if (trackRobotWalls)
                        hitRight = true;
                    applyPairImpulse(body, null, wp.x, wp.y, -1, 0, wp.x - W, mu);
                    corrected = true;
                }
            }
            // Bottom wall y >= 0
            {
                const wp = localToWorld(body.pose, lp, Math.sin(body.pose.thetaRad), Math.cos(body.pose.thetaRad));
                if (wp.y < 0) {
                    if (trackRobotWalls)
                        hitBottom = true;
                    applyPairImpulse(body, null, wp.x, wp.y, 0, 1, -wp.y, mu);
                    corrected = true;
                }
            }
            // Top wall y <= H
            {
                const wp = localToWorld(body.pose, lp, Math.sin(body.pose.thetaRad), Math.cos(body.pose.thetaRad));
                if (wp.y > H) {
                    if (trackRobotWalls)
                        hitTop = true;
                    applyPairImpulse(body, null, wp.x, wp.y, 0, -1, wp.y - H, mu);
                    corrected = true;
                }
            }
        }
        return corrected;
    };
    const runSolverPass = (iters, mu, trackHits) => {
        for (let iter = 0; iter < iters; iter++) {
            let anyCorrected = false;
            // 1. Robot vs Course Walls
            if (checkWalls) {
                if (solveWallForPolygon(robotBodyAgainstStatic, verts, mu, trackHits)) {
                    anyCorrected = true;
                }
            }
            // 2. Movable Objects vs Course Walls
            if (checkWalls && hasObstacles) {
                for (const item of workingObs) {
                    if (!item.obs.movable)
                        continue;
                    if (solveWallForPolygon(item.body, item.metrics.vertices, mu * 0.8, false)) {
                        anyCorrected = true;
                    }
                }
            }
            // 3. Object vs Object (Movable vs Static, Movable vs Movable)
            if (workingObs.length > 1) {
                for (let i = 0; i < workingObs.length; i++) {
                    const a = workingObs[i];
                    for (let j = i + 1; j < workingObs.length; j++) {
                        const b = workingObs[j];
                        if (!a.obs.movable && !b.obs.movable)
                            continue;
                        const maxD = a.metrics.maxRadiusMm + b.metrics.maxRadiusMm + 2;
                        if (Math.hypot(a.body.pose.xMm - b.body.pose.xMm, a.body.pose.yMm - b.body.pose.yMm) >
                            maxD) {
                            continue;
                        }
                        const polyA = transformPoly(a.body.pose, a.metrics.vertices);
                        const polyB = transformPoly(b.body.pose, b.metrics.vertices);
                        const sat = intersectConvexPolygons(polyA, polyB);
                        if (sat) {
                            applyPairImpulse(a.body, b.body, sat.contactX, sat.contactY, sat.nx, sat.ny, sat.pen, mu * 0.7);
                            anyCorrected = true;
                        }
                    }
                }
            }
            // 4. Robot vs All Objects (Static & Movable)
            if (hasObstacles) {
                const rPose = robotBodyAgainstStatic.pose;
                for (const item of workingObs) {
                    const oPose = item.body.pose;
                    const maxD = hull.maxRadiusMm + item.metrics.maxRadiusMm + 2;
                    if (Math.hypot(rPose.xMm - oPose.xMm, rPose.yMm - oPose.yMm) > maxD) {
                        continue;
                    }
                    const robotWorldPoly = transformPoly(rPose, verts);
                    const obsWorldPoly = transformPoly(oPose, item.metrics.vertices);
                    const sat = intersectConvexPolygons(robotWorldPoly, obsWorldPoly);
                    if (sat) {
                        if (item.obs.movable) {
                            applyPairImpulse(robotBodyAgainstMovable, item.body, sat.contactX, sat.contactY, sat.nx, sat.ny, sat.pen, mu * 0.65);
                        }
                        else {
                            if (trackHits)
                                hitStaticObsIds.add(item.obs.id);
                            applyPairImpulse(robotBodyAgainstStatic, null, sat.contactX, sat.contactY, sat.nx, sat.ny, sat.pen, mu);
                        }
                        anyCorrected = true;
                    }
                }
            }
            if (!anyCorrected)
                break;
        }
    };
    runSolverPass(ITERATIONS, FRICTION_MU, true);
    // If 2+ distinct robot hull points (span >= 4 mm) press against the same wall or unrotated static box face,
    // lock tangential translation along that wall so the robot does not slide sideways.
    const MULTI_CONTACT_EPS = 0.5;
    const MIN_MULTI_SPAN_MM = 4.0;
    let lockedAxis = false;
    const hasMultiSpanAlongY = (pred, worldVerts) => {
        let minY = Infinity;
        let maxY = -Infinity;
        let count = 0;
        for (const wp of worldVerts) {
            if (pred(wp)) {
                count++;
                if (wp.y < minY)
                    minY = wp.y;
                if (wp.y > maxY)
                    maxY = wp.y;
            }
        }
        return count >= 2 && maxY - minY >= MIN_MULTI_SPAN_MM;
    };
    const hasMultiSpanAlongX = (pred, worldVerts) => {
        let minX = Infinity;
        let maxX = -Infinity;
        let count = 0;
        for (const wp of worldVerts) {
            if (pred(wp)) {
                count++;
                if (wp.x < minX)
                    minX = wp.x;
                if (wp.x > maxX)
                    maxX = wp.x;
            }
        }
        return count >= 2 && maxX - minX >= MIN_MULTI_SPAN_MM;
    };
    const rPose = robotBodyAgainstStatic.pose;
    if (hitLeft || hitRight || hitBottom || hitTop || hitStaticObsIds.size > 0) {
        const midVerts = transformPoly(rPose, verts);
        let lockX = false;
        let lockY = false;
        if (hitTop && hasMultiSpanAlongX((wp) => wp.y >= H - MULTI_CONTACT_EPS, midVerts)) {
            lockX = true;
        }
        if (hitBottom && hasMultiSpanAlongX((wp) => wp.y <= MULTI_CONTACT_EPS, midVerts)) {
            lockX = true;
        }
        if (hitLeft && hasMultiSpanAlongY((wp) => wp.x <= MULTI_CONTACT_EPS, midVerts)) {
            lockY = true;
        }
        if (hitRight && hasMultiSpanAlongY((wp) => wp.x >= W - MULTI_CONTACT_EPS, midVerts)) {
            lockY = true;
        }
        if (hitStaticObsIds.size > 0) {
            for (const item of workingObs) {
                if (item.obs.movable || !hitStaticObsIds.has(item.obs.id))
                    continue;
                // Axis-aligned shortcut for rectangular/unrotated static obstacles
                const obsWorldPoly = transformPoly(item.body.pose, item.metrics.vertices);
                const nEdge = obsWorldPoly.length;
                for (let e = 0; e < nEdge; e++) {
                    const a = obsWorldPoly[e];
                    const b = obsWorldPoly[(e + 1) % nEdge];
                    const ex = b.x - a.x;
                    const ey = b.y - a.y;
                    const elen = Math.hypot(ex, ey);
                    if (elen < 1e-6)
                        continue;
                    const ux = ex / elen;
                    const uy = ey / elen;
                    const nx = -uy;
                    const ny = ux;
                    let countOnEdge = 0;
                    let minProj = Infinity;
                    let maxProj = -Infinity;
                    for (const wp of midVerts) {
                        const distPlane = Math.abs((wp.x - a.x) * nx + (wp.y - a.y) * ny);
                        const tProj = (wp.x - a.x) * ux + (wp.y - a.y) * uy;
                        if (distPlane <= MULTI_CONTACT_EPS && tProj >= -MULTI_CONTACT_EPS && tProj <= elen + MULTI_CONTACT_EPS) {
                            countOnEdge++;
                            if (tProj < minProj)
                                minProj = tProj;
                            if (tProj > maxProj)
                                maxProj = tProj;
                        }
                    }
                    if (countOnEdge >= 2 && maxProj - minProj >= MIN_MULTI_SPAN_MM) {
                        // Remove tangential displacement along (ux, uy)
                        const dx = rPose.xMm - poseBefore.xMm;
                        const dy = rPose.yMm - poseBefore.yMm;
                        const tang = dx * ux + dy * uy;
                        rPose.xMm -= tang * ux;
                        rPose.yMm -= tang * uy;
                        lockedAxis = true;
                    }
                }
            }
        }
        if (lockX && !hitStaticAxisLocked.lockX) {
            rPose.xMm = poseBefore.xMm;
            lockedAxis = true;
        }
        if (lockY && !hitStaticAxisLocked.lockY) {
            rPose.yMm = poseBefore.yMm;
            lockedAxis = true;
        }
    }
    if (lockedAxis) {
        runSolverPass(4, 0, false);
    }
    // Re-clamp movable object velocity & store updated objectStates
    for (const item of workingObs) {
        if (item.obs.movable) {
            const p = item.body.pose;
            const b = item.body.before;
            let vx = 0;
            let vy = 0;
            let om = 0;
            if (dtSec > 1e-5) {
                const rawVx = (p.xMm - b.xMm) / dtSec;
                const rawVy = (p.yMm - b.yMm) / dtSec;
                const rawOm = (p.thetaRad - b.thetaRad) / dtSec;
                const speed = Math.hypot(rawVx, rawVy);
                const MAX_OBJ_SPEED = 700;
                const scale = speed > MAX_OBJ_SPEED ? MAX_OBJ_SPEED / speed : 1;
                vx = rawVx * scale * 0.45;
                vy = rawVy * scale * 0.45;
                om = Math.max(-8, Math.min(8, rawOm)) * 0.45;
            }
            nextObjectStates[item.obs.id] = {
                xMm: p.xMm,
                yMm: p.yMm,
                thetaRad: p.thetaRad,
                vxMmS: Math.abs(vx) < 0.5 ? 0 : vx,
                vyMmS: Math.abs(vy) < 0.5 ? 0 : vy,
                omegaRadS: Math.abs(om) < 0.01 ? 0 : om,
            };
        }
    }
    // Collect active contact points/labels (within 0.75 mm contact margin for UI feedback)
    const CONTACT_EPS = 0.75;
    const labelsSet = new Set();
    const points = [];
    const normals = [];
    const finalWorldVerts = transformPoly(rPose, verts);
    if (checkWalls) {
        for (const wp of finalWorldVerts) {
            if (wp.x <= CONTACT_EPS) {
                labelsSet.add('コース左壁');
                points.push({ x: Math.max(0, wp.x), y: wp.y });
                normals.push({ x: 1, y: 0 });
            }
            if (wp.x >= W - CONTACT_EPS) {
                labelsSet.add('コース右壁');
                points.push({ x: Math.min(W, wp.x), y: wp.y });
                normals.push({ x: -1, y: 0 });
            }
            if (wp.y <= CONTACT_EPS) {
                labelsSet.add('コース下壁');
                points.push({ x: wp.x, y: Math.max(0, wp.y) });
                normals.push({ x: 0, y: 1 });
            }
            if (wp.y >= H - CONTACT_EPS) {
                labelsSet.add('コース上壁');
                points.push({ x: wp.x, y: Math.min(H, wp.y) });
                normals.push({ x: 0, y: -1 });
            }
        }
    }
    if (hasObstacles) {
        for (const item of workingObs) {
            const obsPoly = transformPoly(item.body.pose, item.metrics.vertices);
            // Slight 1mm margin expand check via SAT or distance
            const maxD = hull.maxRadiusMm + item.metrics.maxRadiusMm + 4;
            if (Math.hypot(rPose.xMm - item.body.pose.xMm, rPose.yMm - item.body.pose.yMm) > maxD) {
                continue;
            }
            // Expand robot poly slightly around centroid by CONTACT_EPS for steady contact indicator
            const c = polygonCentroid(finalWorldVerts);
            const expandedVerts = finalWorldVerts.map((v) => {
                const dx = v.x - c.x;
                const dy = v.y - c.y;
                const len = Math.hypot(dx, dy);
                if (len < 1e-6)
                    return v;
                return { x: v.x + (dx / len) * CONTACT_EPS, y: v.y + (dy / len) * CONTACT_EPS };
            });
            const sat = intersectConvexPolygons(expandedVerts, obsPoly);
            if (sat) {
                labelsSet.add(`${item.obs.label}${item.obs.movable ? '(可動)' : '(固定)'}`);
                points.push({ x: sat.contactX, y: sat.contactY });
                normals.push({ x: sat.nx, y: sat.ny });
            }
        }
    }
    return {
        pose: { ...rPose },
        contact: labelsSet.size > 0
            ? {
                inContact: true,
                labels: Array.from(labelsSet),
                points,
                normals,
            }
            : EMPTY_CONTACT,
        objectStates: nextObjectStates,
    };
}
// Keep unused nVerts check away from TS strict error if any
export function getHullVertexCount(hull) {
    return hull.vertices.length;
}
