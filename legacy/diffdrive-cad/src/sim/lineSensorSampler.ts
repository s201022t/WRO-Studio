import {
  LineSensorConfig,
  LineSensorReadings,
  Point2D,
  RobotPose,
} from '../types/robot';

export const DEFAULT_TLINE_STOP_THRESHOLD = 30;
export const END_THRESHOLD = DEFAULT_TLINE_STOP_THRESHOLD;

export const DEFAULT_LINE_SENSOR_CONFIG: LineSensorConfig = {
  yMm: 29,
  centerXMm: 0,
  innerSpacingMm: 25,
  outerSpacingMm: 74.5,
  endForwardOffsetMm: 3,
  tlineStopThreshold: DEFAULT_TLINE_STOP_THRESHOLD,
};

export const EMPTY_LINE_READINGS: LineSensorReadings = {
  lEnd: 0,
  l: 0,
  r: 0,
  rEnd: 0,
};

export type LineSensorKey = 'lEnd' | 'l' | 'r' | 'rEnd';

export interface SensorLocalPoint {
  key: LineSensorKey;
  label: 'L_END' | 'L' | 'R' | 'R_END';
  localXMm: number;
  localYMm: number;
}

export interface SensorWorldPoint extends SensorLocalPoint {
  worldXMm: number;
  worldYMm: number;
}

/**
 * Compute the 4 sensor positions in robot local frame
 * (origin = axle center, +X = right, +Y = forward).
 * Outer sensors (L_END, R_END) can be shifted forward/backward via endForwardOffsetMm.
 */
export function getLocalLineSensors(config: LineSensorConfig): SensorLocalPoint[] {
  const innerHalf = Math.max(2, config.innerSpacingMm * 0.5);
  const outerHalf = Math.max(innerHalf + 4, config.outerSpacingMm * 0.5);
  const cx = config.centerXMm;
  const y = config.yMm;
  const yEnd = y + (config.endForwardOffsetMm ?? 0);

  return [
    { key: 'lEnd', label: 'L_END', localXMm: cx - outerHalf, localYMm: yEnd },
    { key: 'l', label: 'L', localXMm: cx - innerHalf, localYMm: y },
    { key: 'r', label: 'R', localXMm: cx + innerHalf, localYMm: y },
    { key: 'rEnd', label: 'R_END', localXMm: cx + outerHalf, localYMm: yEnd },
  ];
}

export function localToWorldPoint(pose: RobotPose, localXMm: number, localYMm: number): Point2D {
  const cosT = Math.cos(pose.thetaRad);
  const sinT = Math.sin(pose.thetaRad);
  return {
    x: pose.xMm + localXMm * cosT + localYMm * sinT,
    y: pose.yMm - localXMm * sinT + localYMm * cosT,
  };
}

export function worldToLocalPoint(pose: RobotPose, worldXMm: number, worldYMm: number): Point2D {
  const dx = worldXMm - pose.xMm;
  const dy = worldYMm - pose.yMm;
  const cosT = Math.cos(pose.thetaRad);
  const sinT = Math.sin(pose.thetaRad);
  return {
    x: dx * cosT - dy * sinT,
    y: dx * sinT + dy * cosT,
  };
}

export function getWorldLineSensors(
  pose: RobotPose,
  config: LineSensorConfig
): SensorWorldPoint[] {
  return getLocalLineSensors(config).map((s) => {
    const w = localToWorldPoint(pose, s.localXMm, s.localYMm);
    return {
      ...s,
      worldXMm: w.x,
      worldYMm: w.y,
    };
  });
}

export interface LineMatSampler {
  widthPx: number;
  heightPx: number;
  widthMm: number;
  heightMm: number;
  samplePixelMm: (xMm: number, yMm: number) => number;
  sampleWorldPoint: (xMm: number, yMm: number) => number;
  sampleSensors: (pose: RobotPose, config: LineSensorConfig) => LineSensorReadings;
  /** True when the pixel at (xMm, yMm) is genuinely black (low luminance and low chroma) */
  isBlackPixelMm: (xMm: number, yMm: number) => boolean;
  /** True when (xMm, yMm) is pure black AND belongs to a line of thickness [minWidthMm, maxWidthMm] */
  isBlackLineAtMm: (xMm: number, yMm: number, minWidthMm?: number, maxWidthMm?: number) => boolean;
}

function isPureBlackRgba(r: number, g: number, b: number, a: number): boolean {
  if (a < 128) return false;
  const lum = 0.299 * r + 0.587 * g + 0.114 * b;
  const maxCh = Math.max(r, g, b);
  const minCh = Math.min(r, g, b);
  const chroma = maxCh - minCh;
  return lum <= 65 && maxCh <= 80 && chroma <= 28;
}

function isStrokeDarkNeutralRgba(r: number, g: number, b: number, a: number): boolean {
  if (a < 128) return false;
  const lum = 0.299 * r + 0.587 * g + 0.114 * b;
  const maxCh = Math.max(r, g, b);
  const minCh = Math.min(r, g, b);
  const chroma = maxCh - minCh;
  return lum <= 140 && chroma <= 32;
}

/**
 * Convert raw RGBA pixel into normalized reflectance 0..1023 (0 = white, 1023 = black line).
 * Colored surfaces (including dark green/blue/brown markings) are rejected so they read 0.
 */
function rgbaToLineIntensity(r: number, g: number, b: number, a: number): number {
  if (a < 20) return 0;
  // Perceived luminance 0..255
  const lum = 0.299 * r + 0.587 * g + 0.114 * b;
  const maxCh = Math.max(r, g, b);
  const minCh = Math.min(r, g, b);
  const chroma = maxCh - minCh;

  // Saturated or moderately colored zones (green/blue/red/yellow markings) should read ~0
  const effectiveLum = chroma > 30 ? Math.max(lum, 225) : lum;

  // Black line ~ lum <= 45 -> 1023, white/colored area ~ lum >= 225 -> 0
  const normalized = ((225 - effectiveLum) / (225 - 45)) * 1023;
  return Math.max(0, Math.min(1023, Math.round(normalized)));
}

/**
 * Create a line-sensor field sampler from raw RGBA bytes (also usable directly in Node tests).
 */
export function createLineMatSamplerFromRgba(
  data: Uint8ClampedArray | Uint8Array,
  widthPx: number,
  heightPx: number,
  widthMm: number,
  heightMm: number
): LineMatSampler {
  const safeW = Math.max(1, widthPx);
  const safeH = Math.max(1, heightPx);
  const safeWMm = Math.max(1, widthMm);
  const safeHMm = Math.max(1, heightMm);

  const getPixelOffsetMm = (xMm: number, yMm: number): number => {
    if (xMm < 0 || xMm > safeWMm || yMm < 0 || yMm > safeHMm) {
      return -1;
    }
    const px = Math.max(0, Math.min(safeW - 1, Math.round((xMm / safeWMm) * (safeW - 1))));
    // Mat world Y=0 is at the bottom edge of the image (py = heightPx - 1)
    const py = Math.max(0, Math.min(safeH - 1, Math.round((1 - yMm / safeHMm) * (safeH - 1))));
    return (py * safeW + px) * 4;
  };

  const sampleSinglePixelMm = (xMm: number, yMm: number): number => {
    const idx = getPixelOffsetMm(xMm, yMm);
    if (idx < 0) return 0;
    return rgbaToLineIntensity(data[idx], data[idx + 1], data[idx + 2], data[idx + 3]);
  };

  const isBlackPixelMm = (xMm: number, yMm: number): boolean => {
    const idx = getPixelOffsetMm(xMm, yMm);
    if (idx < 0) return false;
    return isPureBlackRgba(data[idx], data[idx + 1], data[idx + 2], data[idx + 3]);
  };

  const isStrokeDarkAtMm = (xMm: number, yMm: number): boolean => {
    const idx = getPixelOffsetMm(xMm, yMm);
    if (idx < 0) return false;
    return isStrokeDarkNeutralRgba(data[idx], data[idx + 1], data[idx + 2], data[idx + 3]);
  };

  const isBlackLineAtMm = (
    xMm: number,
    yMm: number,
    minWidthMm = 10,
    maxWidthMm = 54
  ): boolean => {
    if (!isBlackPixelMm(xMm, yMm)) return false;

    const axes: ReadonlyArray<readonly [number, number]> = [
      [1, 0],
      [0, 1],
      [Math.SQRT1_2, Math.SQRT1_2],
      [Math.SQRT1_2, -Math.SQRT1_2],
    ];
    const step = 0.5;
    const maxHalfSteps = Math.max(24, Math.ceil((maxWidthMm * 0.75) / step));
    let minSpanMm = Infinity;

    for (const [dx, dy] of axes) {
      let posExit = -1;
      for (let s = 1; s <= maxHalfSteps; s++) {
        if (!isStrokeDarkAtMm(xMm + dx * s * step, yMm + dy * s * step)) {
          posExit = s * step;
          break;
        }
      }
      if (posExit < 0) continue;

      let negExit = -1;
      for (let s = 1; s <= maxHalfSteps; s++) {
        if (!isStrokeDarkAtMm(xMm - dx * s * step, yMm - dy * s * step)) {
          negExit = s * step;
          break;
        }
      }
      if (negExit < 0) continue;

      // Subtract one step because both posExit and negExit stepped just past the black boundary
      const spanMm = posExit + negExit - step;
      if (spanMm < minSpanMm) {
        minSpanMm = spanMm;
      }
    }

    return minSpanMm >= minWidthMm && minSpanMm <= maxWidthMm;
  };

  // Sample a ~4 mm optical spot (center + 4 surrounding points at r=2.5mm + 4 at r=4.2mm)
  // so crossing a ~20mm black line yields a smooth analog response for PD line tracing.
  const sampleWorldPoint = (xMm: number, yMm: number): number => {
    const r1 = 2.4;
    const r2 = 4.2;
    const sum =
      sampleSinglePixelMm(xMm, yMm) * 2 +
      sampleSinglePixelMm(xMm + r1, yMm) +
      sampleSinglePixelMm(xMm - r1, yMm) +
      sampleSinglePixelMm(xMm, yMm + r1) +
      sampleSinglePixelMm(xMm, yMm - r1) +
      sampleSinglePixelMm(xMm + r2, yMm) * 0.5 +
      sampleSinglePixelMm(xMm - r2, yMm) * 0.5 +
      sampleSinglePixelMm(xMm, yMm + r2) * 0.5 +
      sampleSinglePixelMm(xMm, yMm - r2) * 0.5;
    return Math.round(sum / 8);
  };

  const sampleSensors = (pose: RobotPose, config: LineSensorConfig): LineSensorReadings => {
    const worldSensors = getWorldLineSensors(pose, config);
    const out: LineSensorReadings = { lEnd: 0, l: 0, r: 0, rEnd: 0 };
    for (const s of worldSensors) {
      out[s.key] = sampleWorldPoint(s.worldXMm, s.worldYMm);
    }
    return out;
  };

  return {
    widthPx: safeW,
    heightPx: safeH,
    widthMm: safeWMm,
    heightMm: safeHMm,
    samplePixelMm: sampleSinglePixelMm,
    sampleWorldPoint,
    sampleSensors,
    isBlackPixelMm,
    isBlackLineAtMm,
  };
}

/**
 * Rasterize a loaded course HTMLImageElement into an offscreen pixel buffer
 * capped to ~1600px on the longest side (~1.5mm resolution on 2362x1143 WRO mat).
 */
export function createLineMatSamplerFromImage(
  img: HTMLImageElement,
  widthMm: number,
  heightMm: number
): LineMatSampler | null {
  if (typeof document === 'undefined') return null;
  const natW = img.naturalWidth || img.width;
  const natH = img.naturalHeight || img.height;
  if (natW <= 0 || natH <= 0) return null;

  const maxDim = 1600;
  const scale = Math.min(1, maxDim / Math.max(natW, natH));
  const w = Math.max(1, Math.round(natW * scale));
  const h = Math.max(1, Math.round(natH * scale));

  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  if (!ctx) return null;

  ctx.fillStyle = '#FFFFFF';
  ctx.fillRect(0, 0, w, h);
  ctx.drawImage(img, 0, 0, w, h);

  try {
    const imageData = ctx.getImageData(0, 0, w, h);
    return createLineMatSamplerFromRgba(imageData.data, w, h, widthMm, heightMm);
  } catch {
    return null;
  }
}
