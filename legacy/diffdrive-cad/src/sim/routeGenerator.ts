import { RobotPose, RouteWaypoint } from '../types/robot';

export interface RouteGenerationOptions {
  driveSpeed: number;
  turnPower: number;
}

export interface GeneratedRouteResult {
  script: string;
  totalDistanceMm: number;
  stepCount: number;
}

export function wrapDeg(deg: number): number {
  let d = ((((deg + 180) % 360) + 360) % 360) - 180;
  if (d <= -180) d += 360;
  return d;
}

function wrapRad(rad: number): number {
  let r = ((((rad + Math.PI) % (2 * Math.PI)) + 2 * Math.PI) % (2 * Math.PI)) - Math.PI;
  if (r <= -Math.PI) r += 2 * Math.PI;
  return r;
}

function round1(val: number): number {
  const r = Math.round(val * 10) / 10;
  return Object.is(r, -0) ? 0 : r;
}

function fmtNum(val: number): string {
  const r = round1(val);
  return Number.isInteger(r) ? String(r) : r.toFixed(1);
}

/**
 * Generate spin/tank statements from `fromPose` (the current robot pose)
 * through all target waypoints, optionally ending at targetHeadingDeg.
 */
export function generateRouteStatements(
  fromPose: RobotPose,
  waypoints: RouteWaypoint[],
  options: RouteGenerationOptions,
  indent = ''
): { lines: string[]; totalDistanceMm: number; stepCount: number } {
  const driveSpeed = Math.max(5, Math.min(100, Math.round(options.driveSpeed || 70)));
  const turnPower = Math.max(5, Math.min(100, Math.round(options.turnPower || 55)));

  const lines: string[] = [];

  let curX = fromPose.xMm;
  let curY = fromPose.yMm;
  let curThetaRad = fromPose.thetaRad;
  let totalDistanceMm = 0;
  let stepCount = 0;

  waypoints.forEach((wp) => {
    const dx = wp.xMm - curX;
    const dy = wp.yMm - curY;
    const dist = Math.hypot(dx, dy);

    if (dist >= 0.5) {
      const desiredThetaRad = Math.atan2(dx, dy);
      const turnDeg = round1((wrapRad(desiredThetaRad - curThetaRad) * 180) / Math.PI);
      if (Math.abs(turnDeg) >= 0.1) {
        lines.push(`${indent}spin(${fmtNum(turnDeg)}, ${turnPower});`);
        curThetaRad += (turnDeg * Math.PI) / 180;
        stepCount++;
      }

      const moveDist = round1(dist);
      if (moveDist >= 0.1) {
        lines.push(`${indent}tank(${fmtNum(moveDist)}, ${driveSpeed});`);
        curX += Math.sin(curThetaRad) * moveDist;
        curY += Math.cos(curThetaRad) * moveDist;
        totalDistanceMm += moveDist;
        stepCount++;
      }
    }

    if (wp.targetHeadingDeg !== null && Number.isFinite(wp.targetHeadingDeg)) {
      const targetThetaRad = (wp.targetHeadingDeg * Math.PI) / 180;
      const finalTurnDeg = round1((wrapRad(targetThetaRad - curThetaRad) * 180) / Math.PI);
      if (Math.abs(finalTurnDeg) >= 0.1) {
        lines.push(`${indent}spin(${fmtNum(finalTurnDeg)}, ${turnPower});`);
        curThetaRad += (finalTurnDeg * Math.PI) / 180;
        stepCount++;
      }
    }
  });

  return { lines, totalDistanceMm, stepCount };
}

/**
 * Find the opening '{' and matching closing '}' indices for a C++ function
 * such as `main()` or `setup()`, skipping comments and string literals.
 */
function findFunctionBraceRange(
  source: string,
  fnName: 'main' | 'setup'
): { openIdx: number; closeIdx: number } | null {
  const len = source.length;
  let i = 0;

  // Build masked copy with strings/comments replaced by spaces (same length & indices)
  const chars = source.split('');
  while (i < len) {
    const ch = source[i];
    const next = source[i + 1];
    if (ch === '/' && next === '/') {
      chars[i] = ' ';
      chars[i + 1] = ' ';
      i += 2;
      while (i < len && source[i] !== '\n') {
        chars[i] = ' ';
        i++;
      }
      continue;
    }
    if (ch === '/' && next === '*') {
      chars[i] = ' ';
      chars[i + 1] = ' ';
      i += 2;
      while (i < len && !(source[i] === '*' && source[i + 1] === '/')) {
        if (source[i] !== '\n') chars[i] = ' ';
        i++;
      }
      if (i + 1 < len) {
        chars[i] = ' ';
        chars[i + 1] = ' ';
        i += 2;
      }
      continue;
    }
    if (ch === '"' || ch === "'") {
      const quote = ch;
      chars[i] = ' ';
      i++;
      while (i < len) {
        const c = source[i];
        chars[i] = c === '\n' ? '\n' : ' ';
        if (c === '\\' && i + 1 < len) {
          i++;
          chars[i] = source[i] === '\n' ? '\n' : ' ';
          i++;
          continue;
        }
        i++;
        if (c === quote) break;
      }
      continue;
    }
    i++;
  }

  const masked = chars.join('');
  const fnRe = new RegExp(`\\b${fnName}\\s*\\([^()]*\\)\\s*\\{`);
  const m = fnRe.exec(masked);
  if (!m) return null;

  const openIdx = m.index + m[0].length - 1;
  let depth = 0;
  for (let p = openIdx; p < masked.length; p++) {
    if (masked[p] === '{') depth++;
    else if (masked[p] === '}') {
      depth--;
      if (depth === 0) {
        return { openIdx, closeIdx: p };
      }
    }
  }
  return null;
}

/**
 * Append newly generated route commands to the bottom of the existing script:
 * - Directly outputs statements if empty or top-level (no comments, no main() wrapper)
 * - If existing code explicitly defines `main()` / `setup()`, inserts inside before `return`
 */
export function appendGeneratedLinesToScript(
  existingScript: string,
  rawLines: string[],
  totalDistanceMm: number,
  stepCount: number
): GeneratedRouteResult {
  if (rawLines.length === 0) {
    return { script: existingScript, totalDistanceMm, stepCount };
  }

  const trimmed = existingScript.trim();
  if (!trimmed) {
    return {
      script: `${rawLines.join('\n')}\n`,
      totalDistanceMm,
      stepCount,
    };
  }

  const mainRange = findFunctionBraceRange(existingScript, 'main');
  const setupRange = mainRange ? null : findFunctionBraceRange(existingScript, 'setup');
  const targetRange = mainRange ?? setupRange;

  if (targetRange) {
    const indentedLines = rawLines.map((l) => (l.startsWith('  ') ? l : `  ${l}`));
    const block = `\n${indentedLines.join('\n')}\n`;

    const beforeClose = existingScript.slice(0, targetRange.closeIdx);
    const afterClose = existingScript.slice(targetRange.closeIdx);

    const returnMatch = beforeClose.match(/([ \t]*return\b[^;\n]*;[ \t]*(?:\r?\n)?[ \t]*)$/);
    if (returnMatch && returnMatch.index !== undefined) {
      const insertAt = returnMatch.index;
      const head = existingScript.slice(0, insertAt).replace(/[ \t]*$/, '');
      const tail = existingScript.slice(insertAt);
      const separator = head.endsWith('\n') ? '' : '\n';
      return {
        script: `${head}${separator}${block}${tail}`,
        totalDistanceMm,
        stepCount,
      };
    }

    const cleanBefore = beforeClose.replace(/[ \t]*$/, '');
    const separator = cleanBefore.endsWith('\n') ? '' : '\n';
    return {
      script: `${cleanBefore}${separator}${block}${afterClose}`,
      totalDistanceMm,
      stepCount,
    };
  }

  const cleanEnd = existingScript.replace(/\s+$/, '');
  return {
    script: `${cleanEnd}\n${rawLines.join('\n')}\n`,
    totalDistanceMm,
    stepCount,
  };
}

export function appendRouteCommandsToScript(
  existingScript: string,
  fromPose: RobotPose,
  waypoints: RouteWaypoint[],
  options: RouteGenerationOptions
): GeneratedRouteResult {
  if (waypoints.length === 0) {
    return { script: existingScript, totalDistanceMm: 0, stepCount: 0 };
  }
  const { lines, totalDistanceMm, stepCount } = generateRouteStatements(
    fromPose,
    waypoints,
    options,
    ''
  );
  return appendGeneratedLinesToScript(existingScript, lines, totalDistanceMm, stepCount);
}
