import { EMPTY_CONTACT, buildRobotCollisionHull, createInitialObjectStates, resolveRobotCollisions, syncObjectStatesWithObstacles, } from './collisionPhysics.js';
import { DEFAULT_LINE_SENSOR_CONFIG, DEFAULT_TLINE_STOP_THRESHOLD, EMPTY_LINE_READINGS, getWorldLineSensors, } from './lineSensorSampler.js';
export function createInitialLinePidState() {
    return {
        integral: 0,
        lastError: 0,
        filteredError: 0,
        iirInitialized: false,
        lastPhase: -1,
        lastEndBlack: -1,
        tlineStage: 'trap',
        tlineHoldSpeedPwm: 120,
    };
}
// Constants faithfully matching attached motion_lib.cpp
const LINE_PHASE_ACC = 0;
const LINE_PHASE_CRUISE = 1;
const LINE_PHASE_DEC = 2;
const LINE_ACC_KP = 0.35;
const LINE_ACC_KI = 0.0;
const LINE_ACC_KD = 0.75;
const LINE_CRUISE_KP = 0.4;
const LINE_CRUISE_KI = 0.0;
const LINE_CRUISE_KD = 0.75;
const LINE_DEC_KP = 0.35;
const LINE_DEC_KI = 0.0;
const LINE_DEC_KD = 0.75;
const LINE_END_BLACK_KP = 0.0;
const LINE_END_BLACK_KI = 0.0;
const LINE_END_BLACK_KD = 0.0;
const LINE_MIN_SPEED_PWM = 120;
const LINE_ACC_RATIO = 0.25;
const LINE_DEC_RATIO = 0.20;
function smoothStep01(ratio) {
    const clamped = Math.max(0, Math.min(1, ratio));
    return clamped * clamped * (3 - 2 * clamped);
}
/**
 * Accepts both simulator percent (1..100 -> mapped to PWM 0..255) and
 * motion_lib.cpp raw PWM values (101..255).
 */
function resolvePowerToPwm(rawPower) {
    const p = Math.max(0, Math.abs(rawPower));
    if (p <= 100) {
        return (p / 100) * 255;
    }
    return Math.min(255, p);
}
function resolveInitialToPwm(rawPower, rawInitial) {
    const maxPwm = resolvePowerToPwm(rawPower);
    if (rawInitial === undefined) {
        return Math.min(maxPwm, LINE_MIN_SPEED_PWM);
    }
    const initAbs = Math.max(1, Math.abs(rawInitial));
    const initPwm = Math.abs(rawPower) <= 100 && initAbs <= 100 ? (initAbs / 100) * 255 : Math.min(255, initAbs);
    return Math.min(maxPwm, Math.max(1, initPwm));
}
function calcLineTrapezoidPwm(targetMm, nowMm, maxPwm, initialPwm) {
    const effMax = Math.max(initialPwm, maxPwm);
    const accDist = targetMm * LINE_ACC_RATIO;
    const decDist = targetMm * LINE_DEC_RATIO;
    const remain = targetMm - nowMm;
    if (accDist > 0 && nowMm < accDist) {
        const ratio = smoothStep01(nowMm / accDist);
        return {
            pwm: Math.min(effMax, initialPwm + (effMax - initialPwm) * ratio),
            phase: 'accel',
        };
    }
    if (decDist > 0 && remain < decDist) {
        const ratio = smoothStep01(remain / decDist);
        return {
            pwm: Math.max(initialPwm, Math.min(effMax, initialPwm + (effMax - initialPwm) * ratio)),
            phase: 'decel',
        };
    }
    return { pwm: effMax, phase: 'cruise' };
}
/**
 * Port of motion_lib.cpp `lineControlStep()` scaled cleanly across arbitrary dtSec.
 */
function stepLinePidControl(pid, baseSpeedPwm, nowMm, targetMm, rightValue, leftValue, rightEndValue, leftEndValue, usePhasePid, dtSec, endThreshold = DEFAULT_TLINE_STOP_THRESHOLD) {
    const rawError = rightValue - leftValue;
    // Time-constant equivalent to LINE_IIR_ALPHA = 0.167 at 500 Hz (tau = 0.010 s)
    const iirAlpha = dtSec / (0.01 + dtSec);
    if (!pid.iirInitialized) {
        pid.filteredError = rawError;
        pid.iirInitialized = true;
    }
    else {
        pid.filteredError += iirAlpha * (rawError - pid.filteredError);
    }
    const error = pid.filteredError;
    let phase = LINE_PHASE_CRUISE;
    let kp = LINE_CRUISE_KP;
    let ki = LINE_CRUISE_KI;
    let kd = LINE_CRUISE_KD;
    if (usePhasePid) {
        const accDist = targetMm * LINE_ACC_RATIO;
        const decDist = targetMm * LINE_DEC_RATIO;
        const remain = targetMm - nowMm;
        if (accDist > 0 && nowMm < accDist) {
            phase = LINE_PHASE_ACC;
            kp = LINE_ACC_KP;
            ki = LINE_ACC_KI;
            kd = LINE_ACC_KD;
        }
        else if (decDist > 0 && remain < decDist) {
            phase = LINE_PHASE_DEC;
            kp = LINE_DEC_KP;
            ki = LINE_DEC_KI;
            kd = LINE_DEC_KD;
        }
    }
    const endBlack = rightEndValue >= endThreshold || leftEndValue >= endThreshold;
    if (endBlack) {
        kp = LINE_END_BLACK_KP;
        ki = LINE_END_BLACK_KI;
        kd = LINE_END_BLACK_KD;
    }
    const endBlackMode = endBlack ? 1 : 0;
    if (pid.lastPhase !== phase || pid.lastEndBlack !== endBlackMode) {
        pid.integral = 0;
        pid.lastError = error;
        pid.lastPhase = phase;
        pid.lastEndBlack = endBlackMode;
    }
    // Normalized to 100 Hz control tick (0.01 s) as in CONTROL_RATE_SCALE = 5.0 at 500 Hz
    const dt100Hz = Math.max(0.05, dtSec / 0.01);
    let turn = 0;
    if (!endBlack) {
        pid.integral = Math.max(-5000, Math.min(5000, pid.integral + error * dt100Hz));
        const derivative = (error - pid.lastError) / dt100Hz;
        turn = kp * error + ki * pid.integral + kd * derivative;
    }
    else {
        pid.integral = 0;
    }
    pid.lastError = error;
    let leftAbs = baseSpeedPwm;
    let rightAbs = baseSpeedPwm;
    if (turn > 0) {
        rightAbs = baseSpeedPwm - turn;
    }
    else {
        leftAbs = baseSpeedPwm + turn;
    }
    return {
        leftPwm: Math.max(0, Math.min(255, leftAbs)),
        rightPwm: Math.max(0, Math.min(255, rightAbs)),
    };
}
function advancePoseByWheelSpeeds(pose, vL, vR, trackW, dtSec) {
    const next = { ...pose };
    const vCenter = (vL + vR) * 0.5;
    const omega = (vL - vR) / trackW;
    if (Math.abs(omega) < 1e-5) {
        next.xMm += Math.sin(next.thetaRad) * vCenter * dtSec;
        next.yMm += Math.cos(next.thetaRad) * vCenter * dtSec;
    }
    else {
        const R = vCenter / omega;
        const dTheta = omega * dtSec;
        const rx = Math.cos(next.thetaRad);
        const ry = -Math.sin(next.thetaRad);
        const iccX = next.xMm + R * rx;
        const iccY = next.yMm + R * ry;
        const dx = next.xMm - iccX;
        const dy = next.yMm - iccY;
        const cosA = Math.cos(dTheta);
        const sinA = Math.sin(dTheta);
        next.xMm = iccX + (dx * cosA + dy * sinA);
        next.yMm = iccY + (-dx * sinA + dy * cosA);
        next.thetaRad += dTheta;
    }
    return next;
}
export function sampleLineSensorsForPose(pose, lineCtx) {
    if (!lineCtx?.sampler)
        return EMPTY_LINE_READINGS;
    return lineCtx.sampler.sampleSensors(pose, lineCtx.sensors ?? DEFAULT_LINE_SENSOR_CONFIG);
}
/**
 * Evaluate whether L_END / R_END are detecting a valid intersection line:
 * sensor reflectance >= endThreshold AND the underlying mark is pure black with thickness >= 10 mm.
 */
function evaluateTlineEndBlack(pose, readings, endThreshold, lineCtx) {
    const leftOver = readings.lEnd >= endThreshold;
    const rightOver = readings.rEnd >= endThreshold;
    if (!leftOver && !rightOver) {
        return { leftBlack: false, rightBlack: false };
    }
    const sampler = lineCtx?.sampler;
    if (!sampler) {
        return { leftBlack: leftOver, rightBlack: rightOver };
    }
    const worldSensors = getWorldLineSensors(pose, lineCtx?.sensors ?? DEFAULT_LINE_SENSOR_CONFIG);
    const lEndPt = worldSensors.find((s) => s.key === 'lEnd');
    const rEndPt = worldSensors.find((s) => s.key === 'rEnd');
    return {
        leftBlack: leftOver && (lEndPt ? sampler.isBlackLineAtMm(lEndPt.worldXMm, lEndPt.worldYMm, 10, 60) : false),
        rightBlack: rightOver && (rEndPt ? sampler.isBlackLineAtMm(rEndPt.worldXMm, rEndPt.worldYMm, 10, 60) : false),
    };
}
/**
 * Effective 100%-power wheel tangential speed in mm/s.
 * In RPM mode, speed scales directly with user-specified tireDiameterMm: v = (RPM / 60) * π * D
 */
export function getEffectiveMaxWheelSpeedMmS(params) {
    if (params.speedCalibrationMode === 'rpm') {
        const circumference = Math.PI * Math.max(10, params.tireDiameterMm);
        return (Math.max(10, params.maxWheelRpm) / 60) * circumference;
    }
    return Math.max(10, params.maxWheelSpeedMmS);
}
export function createInitialSimState(trackWidthMm = 200, initialPose = { xMm: 0, yMm: 0, thetaRad: 0 }, lineCtx, obstacles = []) {
    const pose = { ...initialPose };
    return {
        pose,
        totalDistanceMm: 0,
        elapsedSimSec: 0,
        trail: [computeTrailPoint(pose, trackWidthMm)],
        motion: {
            mode: 'idle',
            profilePhase: 'idle',
            leftWheelSpeedMmS: 0,
            rightWheelSpeedMmS: 0,
            icrWorldMm: null,
            stopWheel: null,
            commandProgress: 0,
            commandLabel: '待機中',
        },
        runtime: {
            index: 0,
            progressValue: 0,
            targetValue: 0,
            commandElapsedSec: 0,
        },
        manualFilter: {
            leftVel: 0,
            rightVel: 0,
            leftAccel: 0,
            rightAccel: 0,
        },
        contact: EMPTY_CONTACT,
        lineReadings: sampleLineSensorsForPose(pose, lineCtx),
        linePid: createInitialLinePidState(),
        objectStates: createInitialObjectStates(obstacles),
        finished: false,
    };
}
export function getWheelPositions(pose, trackWidthMm) {
    const half = trackWidthMm * 0.5;
    // Right unit vector when thetaRad=0 faces +Y and CW (+) is right
    const rx = Math.cos(pose.thetaRad);
    const ry = -Math.sin(pose.thetaRad);
    return {
        left: { x: pose.xMm - half * rx, y: pose.yMm - half * ry },
        right: { x: pose.xMm + half * rx, y: pose.yMm + half * ry },
    };
}
export function computeTrailPoint(pose, trackWidthMm) {
    const wheels = getWheelPositions(pose, trackWidthMm);
    return {
        cx: pose.xMm,
        cy: pose.yMm,
        lx: wheels.left.x,
        ly: wheels.left.y,
        rx: wheels.right.x,
        ry: wheels.right.y,
    };
}
export function getCommandTargetValue(cmd) {
    switch (cmd.type) {
        case 'tank':
        case 'line':
        case 'tline':
            return Math.abs(cmd.mm);
        case 'spin':
        case 'pivot':
            return (Math.abs(cmd.deg) * Math.PI) / 180;
        case 'wait':
            return cmd.ms / 1000;
    }
}
/**
 * Build a cosine-jerk-limited S-curve velocity profile:
 *   v(t) = 0.5 * vPeak * (1 - cos(pi * t / tAccel))   during acceleration
 *   v(t) = vPeak                                       during cruise
 *   v(t) = 0.5 * vPeak * (1 + cos(pi * u / tAccel))   during deceleration
 * Guarantees zero initial/final acceleration (smooth start & stop) and exact final displacement.
 */
function buildSCurvePlan(totalDist, vCruise, maxAccelMmS2, useSCurve) {
    if (totalDist <= 1e-6 || vCruise <= 1e-6) {
        return { totalDist: 0, vPeak: 0, tAccel: 0, tCruise: 0, tTotal: 0 };
    }
    if (!useSCurve) {
        const tTotal = totalDist / vCruise;
        return { totalDist, vPeak: vCruise, tAccel: 0, tCruise: tTotal, tTotal };
    }
    const aAvg = Math.max(50, maxAccelMmS2);
    const tAccelNom = vCruise / aAvg;
    const sRampTotal = vCruise * tAccelNom; // 0.5*v*tA + 0.5*v*tA
    if (totalDist >= sRampTotal) {
        const sCruise = totalDist - sRampTotal;
        const tCruise = sCruise / vCruise;
        return {
            totalDist,
            vPeak: vCruise,
            tAccel: tAccelNom,
            tCruise,
            tTotal: 2 * tAccelNom + tCruise,
        };
    }
    // Short displacement: pure S-curve accel + decel without cruise plateau
    const tAccel = Math.sqrt(totalDist / aAvg);
    const vPeak = aAvg * tAccel;
    return {
        totalDist,
        vPeak,
        tAccel,
        tCruise: 0,
        tTotal: 2 * tAccel,
    };
}
function evalSCurve(plan, tRaw) {
    const t = Math.max(0, Math.min(plan.tTotal, tRaw));
    if (plan.tAccel <= 1e-7) {
        return {
            s: Math.min(plan.totalDist, plan.vPeak * t),
            v: t < plan.tTotal - 1e-7 ? plan.vPeak : 0,
            phase: 'cruise',
        };
    }
    const sAccel = 0.5 * plan.vPeak * plan.tAccel;
    if (t < plan.tAccel) {
        const s = 0.5 * plan.vPeak * (t - (plan.tAccel / Math.PI) * Math.sin((Math.PI * t) / plan.tAccel));
        const v = 0.5 * plan.vPeak * (1 - Math.cos((Math.PI * t) / plan.tAccel));
        return { s, v, phase: 'accel' };
    }
    if (t <= plan.tAccel + plan.tCruise) {
        const s = sAccel + plan.vPeak * (t - plan.tAccel);
        return { s, v: plan.vPeak, phase: 'cruise' };
    }
    const u = t - (plan.tAccel + plan.tCruise);
    const sCruise = plan.vPeak * plan.tCruise;
    if (t >= plan.tTotal - 1e-7) {
        return { s: plan.totalDist, v: 0, phase: 'decel' };
    }
    const s = sAccel +
        sCruise +
        0.5 * plan.vPeak * (u + (plan.tAccel / Math.PI) * Math.sin((Math.PI * u) / plan.tAccel));
    const v = 0.5 * plan.vPeak * (1 + Math.cos((Math.PI * u) / plan.tAccel));
    return { s: Math.min(plan.totalDist, s), v, phase: 'decel' };
}
/**
 * Advance command-queue simulation by dtSec using exact differential-drive kinematics
 * and S-curve velocity profiling.
 * Rotation convention: positive (+) = Right turn (CW), negative (-) = Left turn (CCW).
 */
export function stepCommandSimulation(state, commands, params, dtSec, collisionEnv, lineCtx) {
    if (commands.length === 0 || state.runtime.index >= commands.length) {
        return {
            ...state,
            objectStates: syncObjectStatesWithObstacles(state.objectStates, collisionEnv?.obstacles ?? []),
            lineReadings: sampleLineSensorsForPose(state.pose, lineCtx),
            finished: commands.length > 0,
            motion: {
                mode: 'idle',
                profilePhase: 'idle',
                leftWheelSpeedMmS: 0,
                rightWheelSpeedMmS: 0,
                icrWorldMm: null,
                stopWheel: null,
                commandProgress: commands.length > 0 ? 1 : 0,
                commandLabel: commands.length > 0 ? 'プログラム完了' : 'コマンドなし',
            },
        };
    }
    let pose = { ...state.pose };
    let totalDistanceMm = state.totalDistanceMm;
    const elapsedSimSec = state.elapsedSimSec + dtSec;
    let idx = state.runtime.index;
    let prog = state.runtime.progressValue;
    let cmdElapsed = state.runtime.commandElapsedSec;
    let remainingDt = dtSec;
    let motion = state.motion;
    let contact = state.contact ?? EMPTY_CONTACT;
    let linePid = { ...state.linePid };
    let objectStates = syncObjectStatesWithObstacles(state.objectStates, collisionEnv?.obstacles ?? []);
    let lineReadings = sampleLineSensorsForPose(pose, lineCtx);
    const newTrailPoints = [];
    const trackW = Math.max(20, params.trackWidthMm);
    const maxV = getEffectiveMaxWheelSpeedMmS(params);
    const useSCurve = params.motionProfile !== 'constant';
    const hull = collisionEnv ? buildRobotCollisionHull(collisionEnv.projection, params) : null;
    let safetyCounter = 0;
    while (remainingDt > 1e-6 && idx < commands.length && safetyCounter < 256) {
        safetyCounter++;
        const cmd = commands[idx];
        const target = getCommandTargetValue(cmd);
        const needsFineSubstep = hull !== null || cmd.type === 'line' || cmd.type === 'tline';
        const stepDtBudget = needsFineSubstep ? Math.min(remainingDt, 0.005) : remainingDt;
        if (target <= 1e-6 && cmd.type !== 'tline') {
            idx++;
            prog = 0;
            cmdElapsed = 0;
            linePid = createInitialLinePidState();
            continue;
        }
        const poseBefore = { ...pose };
        let usedStepDt = stepDtBudget;
        let linearMoved = false;
        let commandDone = false;
        if (cmd.type === 'tank') {
            const speedRatio = Math.min(100, Math.abs(cmd.speed)) / 100;
            const vCruise = speedRatio * maxV * params.linearScale;
            if (vCruise <= 1e-4) {
                motion = {
                    mode: 'tank',
                    profilePhase: 'idle',
                    leftWheelSpeedMmS: 0,
                    rightWheelSpeedMmS: 0,
                    icrWorldMm: null,
                    stopWheel: null,
                    commandProgress: prog / target,
                    commandLabel: `${cmd.label} (速度0)`,
                };
                remainingDt = 0;
                break;
            }
            const plan = buildSCurvePlan(target, vCruise, params.maxAccelMmS2, useSCurve);
            const tNext = Math.min(plan.tTotal, cmdElapsed + stepDtBudget);
            const usedDt = Math.max(0, tNext - cmdElapsed);
            usedStepDt = usedDt;
            const nextEval = evalSCurve(plan, tNext);
            const isDone = tNext >= plan.tTotal - 1e-7;
            const stepDist = isDone ? Math.max(0, target - prog) : Math.max(0, nextEval.s - prog);
            const dir = (cmd.mm >= 0 ? 1 : -1) * (cmd.speed >= 0 ? 1 : -1);
            pose.xMm += Math.sin(pose.thetaRad) * dir * stepDist;
            pose.yMm += Math.cos(pose.thetaRad) * dir * stepDist;
            linearMoved = true;
            prog = isDone ? target : prog + stepDist;
            cmdElapsed = tNext;
            remainingDt -= usedDt;
            commandDone = isDone || prog >= target - 1e-6;
            motion = {
                mode: 'tank',
                profilePhase: nextEval.phase,
                leftWheelSpeedMmS: dir * nextEval.v,
                rightWheelSpeedMmS: dir * nextEval.v,
                icrWorldMm: null,
                stopWheel: null,
                commandProgress: Math.min(1, prog / target),
                commandLabel: cmd.label,
            };
        }
        else if (cmd.type === 'line') {
            const maxPwm = resolvePowerToPwm(cmd.power);
            if (maxPwm <= 1) {
                motion = {
                    mode: 'line',
                    profilePhase: 'idle',
                    leftWheelSpeedMmS: 0,
                    rightWheelSpeedMmS: 0,
                    icrWorldMm: null,
                    stopWheel: null,
                    commandProgress: prog / target,
                    commandLabel: `${cmd.label} (パワー0)`,
                };
                remainingDt = 0;
                break;
            }
            lineReadings = sampleLineSensorsForPose(pose, lineCtx);
            const endThreshold = Math.max(1, Math.min(1023, lineCtx?.sensors?.tlineStopThreshold ?? DEFAULT_TLINE_STOP_THRESHOLD));
            const minPwm = Math.min(maxPwm, LINE_MIN_SPEED_PWM);
            const trap = calcLineTrapezoidPwm(target, prog, maxPwm, minPwm);
            const { leftPwm, rightPwm } = stepLinePidControl(linePid, trap.pwm, prog, target, lineReadings.r, lineReadings.l, lineReadings.rEnd, lineReadings.lEnd, true, stepDtBudget, endThreshold);
            const vL = (leftPwm / 255) * maxV * params.linearScale;
            const vR = (rightPwm / 255) * maxV * params.linearScale;
            const vCenter = Math.max(1e-3, (vL + vR) * 0.5);
            const remainMm = Math.max(0, target - prog);
            const estStepDist = vCenter * stepDtBudget;
            const usedDt = estStepDist > remainMm ? remainMm / vCenter : stepDtBudget;
            usedStepDt = usedDt;
            pose = advancePoseByWheelSpeeds(pose, vL, vR, trackW, usedDt);
            linearMoved = true;
            const stepAvgDist = vCenter * usedDt;
            prog = Math.min(target, prog + stepAvgDist);
            cmdElapsed += usedDt;
            remainingDt -= usedDt;
            commandDone = prog >= target - 1e-4;
            motion = {
                mode: 'line',
                profilePhase: trap.phase,
                leftWheelSpeedMmS: vL,
                rightWheelSpeedMmS: vR,
                icrWorldMm: null,
                stopWheel: null,
                commandProgress: Math.min(1, prog / target),
                commandLabel: cmd.label,
            };
        }
        else if (cmd.type === 'tline') {
            const maxPwm = resolvePowerToPwm(cmd.power);
            const initPwm = resolveInitialToPwm(cmd.power, cmd.initial);
            if (maxPwm <= 1) {
                motion = {
                    mode: 'tline',
                    profilePhase: 'idle',
                    leftWheelSpeedMmS: 0,
                    rightWheelSpeedMmS: 0,
                    icrWorldMm: null,
                    stopWheel: null,
                    commandProgress: target > 0 ? Math.min(1, prog / target) : 0,
                    commandLabel: `${cmd.label} (パワー0)`,
                };
                remainingDt = 0;
                break;
            }
            lineReadings = sampleLineSensorsForPose(pose, lineCtx);
            const endThreshold = Math.max(1, Math.min(1023, lineCtx?.sensors?.tlineStopThreshold ?? DEFAULT_TLINE_STOP_THRESHOLD));
            if (linePid.tlineStage === 'trap' && prog >= target - 1e-4) {
                linePid.tlineStage = 'end';
                linePid.tlineHoldSpeedPwm = Math.max(initPwm, Math.min(maxPwm, linePid.tlineHoldSpeedPwm));
            }
            if (linePid.tlineStage === 'end') {
                const { leftBlack, rightBlack } = evaluateTlineEndBlack(pose, lineReadings, endThreshold, lineCtx);
                const stopDetected = cmd.stopMode === 'left'
                    ? leftBlack
                    : cmd.stopMode === 'right'
                        ? rightBlack
                        : leftBlack || rightBlack;
                const maxSafetyMm = Math.max(3500, target + 3000);
                if (stopDetected || prog >= maxSafetyMm) {
                    commandDone = true;
                    usedStepDt = 0;
                }
                else {
                    const holdPwm = Math.max(initPwm, Math.min(maxPwm, linePid.tlineHoldSpeedPwm));
                    const { leftPwm, rightPwm } = stepLinePidControl(linePid, holdPwm, prog, target, lineReadings.r, lineReadings.l, lineReadings.rEnd, lineReadings.lEnd, false, stepDtBudget, endThreshold);
                    const vL = (leftPwm / 255) * maxV * params.linearScale;
                    const vR = (rightPwm / 255) * maxV * params.linearScale;
                    const vCenter = (vL + vR) * 0.5;
                    pose = advancePoseByWheelSpeeds(pose, vL, vR, trackW, stepDtBudget);
                    linearMoved = true;
                    prog += Math.max(0, vCenter * stepDtBudget);
                    cmdElapsed += stepDtBudget;
                    remainingDt -= stepDtBudget;
                    // Re-check END sensor immediately after sub-step
                    const postReadings = sampleLineSensorsForPose(pose, lineCtx);
                    lineReadings = postReadings;
                    const postEnd = evaluateTlineEndBlack(pose, postReadings, endThreshold, lineCtx);
                    const postStop = cmd.stopMode === 'left'
                        ? postEnd.leftBlack
                        : cmd.stopMode === 'right'
                            ? postEnd.rightBlack
                            : postEnd.leftBlack || postEnd.rightBlack;
                    if (postStop || prog >= maxSafetyMm) {
                        commandDone = true;
                    }
                    motion = {
                        mode: 'tline',
                        profilePhase: 'cruise',
                        leftWheelSpeedMmS: vL,
                        rightWheelSpeedMmS: vR,
                        icrWorldMm: null,
                        stopWheel: null,
                        commandProgress: commandDone ? 1 : 0.92,
                        commandLabel: `${cmd.label} [END探索]`,
                    };
                }
            }
            else {
                // Stage 1: TLINE-TRAP (temporarily zero all PID gains whenever L_END or R_END detects black)
                const trap = calcLineTrapezoidPwm(target, prog, maxPwm, initPwm);
                linePid.tlineHoldSpeedPwm = trap.pwm;
                const { leftPwm, rightPwm } = stepLinePidControl(linePid, trap.pwm, prog, target, lineReadings.r, lineReadings.l, lineReadings.rEnd, lineReadings.lEnd, true, stepDtBudget, endThreshold);
                const vL = (leftPwm / 255) * maxV * params.linearScale;
                const vR = (rightPwm / 255) * maxV * params.linearScale;
                const vCenter = Math.max(1e-3, (vL + vR) * 0.5);
                const remainMm = Math.max(0, target - prog);
                const estStepDist = vCenter * stepDtBudget;
                const usedDt = estStepDist > remainMm ? remainMm / vCenter : stepDtBudget;
                usedStepDt = usedDt;
                pose = advancePoseByWheelSpeeds(pose, vL, vR, trackW, usedDt);
                linearMoved = true;
                prog = Math.min(target, prog + vCenter * usedDt);
                cmdElapsed += usedDt;
                remainingDt -= usedDt;
                if (prog >= target - 1e-4) {
                    linePid.tlineStage = 'end';
                }
                motion = {
                    mode: 'tline',
                    profilePhase: trap.phase,
                    leftWheelSpeedMmS: vL,
                    rightWheelSpeedMmS: vR,
                    icrWorldMm: null,
                    stopWheel: null,
                    commandProgress: target > 0 ? Math.min(0.9, (prog / target) * 0.9) : 0.9,
                    commandLabel: `${cmd.label} [台形区間]`,
                };
            }
        }
        else if (cmd.type === 'spin') {
            const pwrRatio = Math.min(100, Math.abs(cmd.power)) / 100;
            const vCruise = pwrRatio * maxV * params.angularScale;
            if (vCruise <= 1e-4) {
                motion = {
                    mode: 'spin',
                    profilePhase: 'idle',
                    leftWheelSpeedMmS: 0,
                    rightWheelSpeedMmS: 0,
                    icrWorldMm: { x: pose.xMm, y: pose.yMm },
                    stopWheel: null,
                    commandProgress: prog / target,
                    commandLabel: `${cmd.label} (パワー0)`,
                };
                remainingDt = 0;
                break;
            }
            const halfTrack = trackW * 0.5;
            const totalWheelArc = target * halfTrack;
            const plan = buildSCurvePlan(totalWheelArc, vCruise, params.maxAccelMmS2, useSCurve);
            const tNext = Math.min(plan.tTotal, cmdElapsed + stepDtBudget);
            const usedDt = Math.max(0, tNext - cmdElapsed);
            usedStepDt = usedDt;
            const nextEval = evalSCurve(plan, tNext);
            const isDone = tNext >= plan.tTotal - 1e-7;
            const curRad = nextEval.s / halfTrack;
            const stepRad = isDone ? Math.max(0, target - prog) : Math.max(0, curRad - prog);
            // Positive = Right turn (+thetaRad), Negative = Left turn (-thetaRad)
            const dThetaSign = (cmd.deg >= 0 ? 1 : -1) * (cmd.power >= 0 ? 1 : -1);
            pose.thetaRad += dThetaSign * stepRad;
            prog = isDone ? target : prog + stepRad;
            cmdElapsed = tNext;
            remainingDt -= usedDt;
            commandDone = isDone || prog >= target - 1e-6;
            motion = {
                mode: 'spin',
                profilePhase: nextEval.phase,
                leftWheelSpeedMmS: dThetaSign * nextEval.v,
                rightWheelSpeedMmS: -dThetaSign * nextEval.v,
                icrWorldMm: { x: pose.xMm, y: pose.yMm },
                stopWheel: null,
                commandProgress: Math.min(1, prog / target),
                commandLabel: cmd.label,
            };
        }
        else if (cmd.type === 'pivot') {
            const pwrRatio = Math.min(100, Math.abs(cmd.power)) / 100;
            const vCruise = pwrRatio * maxV * params.angularScale;
            if (vCruise <= 1e-4) {
                const wheels = getWheelPositions(pose, trackW);
                motion = {
                    mode: 'pivot',
                    profilePhase: 'idle',
                    leftWheelSpeedMmS: 0,
                    rightWheelSpeedMmS: 0,
                    icrWorldMm: cmd.stopWheel === 'left' ? wheels.left : wheels.right,
                    stopWheel: cmd.stopWheel,
                    commandProgress: prog / target,
                    commandLabel: `${cmd.label} (パワー0)`,
                };
                remainingDt = 0;
                break;
            }
            const totalMovingWheelArc = target * trackW;
            const plan = buildSCurvePlan(totalMovingWheelArc, vCruise, params.maxAccelMmS2, useSCurve);
            const tNext = Math.min(plan.tTotal, cmdElapsed + stepDtBudget);
            const usedDt = Math.max(0, tNext - cmdElapsed);
            usedStepDt = usedDt;
            const nextEval = evalSCurve(plan, tNext);
            const isDone = tNext >= plan.tTotal - 1e-7;
            const curRad = nextEval.s / trackW;
            const stepRad = isDone ? Math.max(0, target - prog) : Math.max(0, curRad - prog);
            // Positive = Right turn (CW, +thetaRad), Negative = Left turn (CCW, -thetaRad)
            const dThetaSign = (cmd.deg >= 0 ? 1 : -1) * (cmd.power >= 0 ? 1 : -1);
            const signedAlpha = dThetaSign * stepRad;
            const wheels = getWheelPositions(pose, trackW);
            const pivotPt = cmd.stopWheel === 'left' ? wheels.left : wheels.right;
            const dx = pose.xMm - pivotPt.x;
            const dy = pose.yMm - pivotPt.y;
            const cosA = Math.cos(signedAlpha);
            const sinA = Math.sin(signedAlpha);
            pose.xMm = pivotPt.x + (dx * cosA + dy * sinA);
            pose.yMm = pivotPt.y + (-dx * sinA + dy * cosA);
            pose.thetaRad += signedAlpha;
            prog = isDone ? target : prog + stepRad;
            cmdElapsed = tNext;
            remainingDt -= usedDt;
            commandDone = isDone || prog >= target - 1e-6;
            const leftVel = cmd.stopWheel === 'left' ? 0 : dThetaSign * nextEval.v;
            const rightVel = cmd.stopWheel === 'right' ? 0 : -dThetaSign * nextEval.v;
            motion = {
                mode: 'pivot',
                profilePhase: nextEval.phase,
                leftWheelSpeedMmS: leftVel,
                rightWheelSpeedMmS: rightVel,
                icrWorldMm: pivotPt,
                stopWheel: cmd.stopWheel,
                commandProgress: Math.min(1, prog / target),
                commandLabel: cmd.label,
            };
        }
        else if (cmd.type === 'wait') {
            const remTime = target - prog;
            const stepT = Math.min(remTime, stepDtBudget);
            usedStepDt = stepT;
            prog += stepT;
            cmdElapsed += stepT;
            remainingDt -= stepT;
            commandDone = prog >= target - 1e-6;
            motion = {
                mode: 'wait',
                profilePhase: 'idle',
                leftWheelSpeedMmS: 0,
                rightWheelSpeedMmS: 0,
                icrWorldMm: null,
                stopWheel: null,
                commandProgress: Math.min(1, prog / target),
                commandLabel: cmd.label,
            };
        }
        if (hull && collisionEnv && usedStepDt >= 0) {
            const resolved = resolveRobotCollisions(poseBefore, pose, hull, collisionEnv, objectStates, usedStepDt);
            pose = resolved.pose;
            contact = resolved.contact;
            objectStates = resolved.objectStates;
        }
        else {
            contact = EMPTY_CONTACT;
        }
        if (linearMoved) {
            totalDistanceMm += Math.hypot(pose.xMm - poseBefore.xMm, pose.yMm - poseBefore.yMm);
        }
        else if (cmd.type === 'spin' || cmd.type === 'pivot') {
            totalDistanceMm += Math.abs(pose.thetaRad - poseBefore.thetaRad) * (trackW * 0.5);
        }
        if (commandDone) {
            newTrailPoints.push(computeTrailPoint(pose, trackW));
            idx++;
            prog = 0;
            cmdElapsed = 0;
            linePid = createInitialLinePidState();
        }
    }
    lineReadings = sampleLineSensorsForPose(pose, lineCtx);
    const lastTrail = state.trail[state.trail.length - 1];
    const currentTrail = computeTrailPoint(pose, trackW);
    const trail = [...state.trail, ...newTrailPoints];
    if (!lastTrail ||
        Math.hypot(currentTrail.cx - lastTrail.cx, currentTrail.cy - lastTrail.cy) > 3 ||
        Math.hypot(currentTrail.lx - lastTrail.lx, currentTrail.ly - lastTrail.ly) > 3 ||
        Math.hypot(currentTrail.rx - lastTrail.rx, currentTrail.ry - lastTrail.ry) > 3) {
        trail.push(currentTrail);
    }
    const cappedTrail = trail.length > 3500 ? trail.slice(trail.length - 3500) : trail;
    const finished = idx >= commands.length;
    return {
        pose,
        totalDistanceMm,
        elapsedSimSec,
        trail: cappedTrail,
        motion: finished
            ? {
                mode: 'idle',
                profilePhase: 'idle',
                leftWheelSpeedMmS: 0,
                rightWheelSpeedMmS: 0,
                icrWorldMm: null,
                stopWheel: null,
                commandProgress: 1,
                commandLabel: 'プログラム完了',
            }
            : motion,
        runtime: {
            index: idx,
            progressValue: prog,
            targetValue: idx < commands.length ? getCommandTargetValue(commands[idx]) : 0,
            commandElapsedSec: cmdElapsed,
        },
        manualFilter: { leftVel: 0, rightVel: 0, leftAccel: 0, rightAccel: 0 },
        contact,
        lineReadings,
        linePid,
        objectStates,
        finished,
    };
}
/**
 * Second-order S-curve (jerk-limited) velocity filter for smooth manual teleop starts & stops.
 */
function stepJerkLimitedChannel(curVel, curAcc, targetVel, maxAcc, dt) {
    const err = targetVel - curVel;
    if (Math.abs(err) < 0.8 && Math.abs(curAcc) < 5) {
        return { vel: targetVel, acc: 0 };
    }
    // Critically damped 2nd-order tracking clamped by maxAcc for smooth S-curve transitions
    const wn = Math.max(4.5, Math.min(18, (maxAcc / 180) * 8));
    const desiredAcc = Math.max(-maxAcc * 1.4, Math.min(maxAcc * 1.4, wn * wn * err - 2 * wn * curAcc));
    const maxJerk = maxAcc * 14;
    const da = Math.max(-maxJerk * dt, Math.min(maxJerk * dt, desiredAcc - curAcc));
    const nextAcc = curAcc + da;
    let nextVel = curVel + nextAcc * dt;
    if ((err > 0 && nextVel > targetVel && curAcc > 0) || (err < 0 && nextVel < targetVel && curAcc < 0)) {
        nextVel = targetVel;
    }
    return { vel: nextVel, acc: nextAcc };
}
/**
 * Step real-time differential-drive teleop based on browser sliders or keyboard input.
 * linearPct: -100..100, angularPct: -100..100 (+ is Right / CW, - is Left / CCW)
 */
export function stepManualTeleop(state, linearPct, angularPct, turnMode, params, dtSec, collisionEnv, lineCtx) {
    const trackW = Math.max(20, params.trackWidthMm);
    const maxV = getEffectiveMaxWheelSpeedMmS(params);
    const vFwd = (linearPct / 100) * maxV * params.linearScale;
    const vTurn = (angularPct / 100) * maxV * params.angularScale;
    let targetVL = 0;
    let targetVR = 0;
    let pivotStopSide = null;
    if (Math.abs(linearPct) < 0.5 && Math.abs(angularPct) > 0.5 && turnMode !== 'spin') {
        if (turnMode === 'pivot-left') {
            targetVL = 0;
            targetVR = -vTurn;
            pivotStopSide = 'left';
        }
        else {
            targetVL = vTurn;
            targetVR = 0;
            pivotStopSide = 'right';
        }
    }
    else {
        targetVL = vFwd + vTurn;
        targetVR = vFwd - vTurn;
    }
    let vL = targetVL;
    let vR = targetVR;
    let nextFilter = { leftVel: vL, rightVel: vR, leftAccel: 0, rightAccel: 0 };
    if (params.motionProfile !== 'constant') {
        const fL = stepJerkLimitedChannel(state.manualFilter.leftVel, state.manualFilter.leftAccel, targetVL, params.maxAccelMmS2, dtSec);
        const fR = stepJerkLimitedChannel(state.manualFilter.rightVel, state.manualFilter.rightAccel, targetVR, params.maxAccelMmS2, dtSec);
        vL = fL.vel;
        vR = fR.vel;
        nextFilter = {
            leftVel: vL,
            rightVel: vR,
            leftAccel: fL.acc,
            rightAccel: fR.acc,
        };
    }
    if (Math.abs(vL) < 0.5 && Math.abs(vR) < 0.5 && Math.abs(targetVL) < 0.5 && Math.abs(targetVR) < 0.5) {
        return {
            ...state,
            objectStates: syncObjectStatesWithObstacles(state.objectStates, collisionEnv?.obstacles ?? []),
            lineReadings: sampleLineSensorsForPose(state.pose, lineCtx),
            manualFilter: { leftVel: 0, rightVel: 0, leftAccel: 0, rightAccel: 0 },
            motion: {
                mode: 'idle',
                profilePhase: 'idle',
                leftWheelSpeedMmS: 0,
                rightWheelSpeedMmS: 0,
                icrWorldMm: null,
                stopWheel: null,
                commandProgress: 0,
                commandLabel: '手動待機中',
            },
        };
    }
    let pose = { ...state.pose };
    const vCenter = (vL + vR) * 0.5;
    const omega = (vL - vR) / trackW;
    let icr = null;
    let stopWheel = null;
    let contact = EMPTY_CONTACT;
    let objectStates = syncObjectStatesWithObstacles(state.objectStates, collisionEnv?.obstacles ?? []);
    const hull = collisionEnv ? buildRobotCollisionHull(collisionEnv.projection, params) : null;
    const subSteps = hull ? Math.max(1, Math.min(32, Math.ceil(dtSec / 0.008))) : 1;
    const subDt = dtSec / subSteps;
    let distStep = 0;
    for (let s = 0; s < subSteps; s++) {
        const poseBefore = { ...pose };
        if (Math.abs(omega) < 1e-5) {
            pose.xMm += Math.sin(pose.thetaRad) * vCenter * subDt;
            pose.yMm += Math.cos(pose.thetaRad) * vCenter * subDt;
        }
        else if (pivotStopSide && (Math.abs(vL) < 0.5 || Math.abs(vR) < 0.5)) {
            stopWheel = pivotStopSide;
            const wheels = getWheelPositions(pose, trackW);
            const pivotPt = stopWheel === 'left' ? wheels.left : wheels.right;
            icr = pivotPt;
            const dTheta = omega * subDt;
            const dx = pose.xMm - pivotPt.x;
            const dy = pose.yMm - pivotPt.y;
            const cosA = Math.cos(dTheta);
            const sinA = Math.sin(dTheta);
            pose.xMm = pivotPt.x + (dx * cosA + dy * sinA);
            pose.yMm = pivotPt.y + (-dx * sinA + dy * cosA);
            pose.thetaRad += dTheta;
        }
        else {
            const R = vCenter / omega;
            const dTheta = omega * subDt;
            const rx = Math.cos(pose.thetaRad);
            const ry = -Math.sin(pose.thetaRad);
            const iccX = pose.xMm + R * rx;
            const iccY = pose.yMm + R * ry;
            const dx = pose.xMm - iccX;
            const dy = pose.yMm - iccY;
            const cosA = Math.cos(dTheta);
            const sinA = Math.sin(dTheta);
            pose.xMm = iccX + (dx * cosA + dy * sinA);
            pose.yMm = iccY + (-dx * sinA + dy * cosA);
            pose.thetaRad += dTheta;
            if (Math.abs(vL + vR) < 1e-2) {
                icr = { x: pose.xMm, y: pose.yMm };
            }
        }
        if (hull && collisionEnv) {
            const resolved = resolveRobotCollisions(poseBefore, pose, hull, collisionEnv, objectStates, subDt);
            pose = resolved.pose;
            contact = resolved.contact;
            objectStates = resolved.objectStates;
        }
        distStep +=
            Math.hypot(pose.xMm - poseBefore.xMm, pose.yMm - poseBefore.yMm) +
                Math.abs(pose.thetaRad - poseBefore.thetaRad) * (trackW * 0.25);
    }
    const currentTrail = computeTrailPoint(pose, trackW);
    const lastTrail = state.trail[state.trail.length - 1];
    const trail = !lastTrail ||
        Math.hypot(currentTrail.cx - lastTrail.cx, currentTrail.cy - lastTrail.cy) > 3 ||
        Math.hypot(currentTrail.lx - lastTrail.lx, currentTrail.ly - lastTrail.ly) > 3 ||
        Math.hypot(currentTrail.rx - lastTrail.rx, currentTrail.ry - lastTrail.ry) > 3
        ? [...state.trail, currentTrail].slice(-3500)
        : state.trail;
    const avgAccel = Math.abs(nextFilter.leftAccel) + Math.abs(nextFilter.rightAccel);
    const phase = Math.abs(targetVL) + Math.abs(targetVR) < 0.5
        ? 'decel'
        : avgAccel > 40
            ? 'accel'
            : 'cruise';
    return {
        ...state,
        pose,
        totalDistanceMm: state.totalDistanceMm + distStep,
        elapsedSimSec: state.elapsedSimSec + dtSec,
        trail,
        manualFilter: nextFilter,
        contact,
        objectStates,
        lineReadings: sampleLineSensorsForPose(pose, lineCtx),
        motion: {
            mode: 'manual',
            profilePhase: phase,
            leftWheelSpeedMmS: vL,
            rightWheelSpeedMmS: vR,
            icrWorldMm: icr,
            stopWheel,
            commandProgress: 0,
            commandLabel: `手動操縦 (L:${Math.round(vL)} / R:${Math.round(vR)} mm/s)`,
        },
    };
}
