export type UpAxis = 'z' | 'y' | 'x';
export type CadUnit = 'mm' | 'cm' | 'm' | 'inch';
export type ProjectionStyle = 'shaded' | 'blueprint';

export interface CadMesh {
  /** Interleaved or flat triangle positions [x0,y0,z0, x1,y1,z1, ...] in original units */
  positions: Float32Array;
  /** Per-vertex normals matching positions length */
  normals: Float32Array;
  /** Optional triangle indices; if omitted, positions are non-indexed triangles */
  indices?: Uint32Array;
  triangleCount: number;
  name: string;
  format: 'STEP' | 'IGES' | 'BREP' | 'STL' | 'OBJ' | 'PRESET';
  parseTimeMs: number;
}

export interface ProjectionSettings {
  upAxis: UpAxis;
  yawDeg: 0 | 90 | 180 | 270;
  unit: CadUnit;
  style: ProjectionStyle;
  resolution: number;
}

export interface Point2D {
  x: number;
  y: number;
}

export interface TopDownProjection {
  imageDataUrl: string;
  /** Width perpendicular to robot forward axis (left-to-right in mm) */
  widthMm: number;
  /** Length along robot forward axis (back-to-front in mm) */
  lengthMm: number;
  /** Vertical height in mm */
  heightMm: number;
  /** 2D convex hull vertices in mm relative to bounding-box center (x=right, y=forward) */
  footprintHull: Point2D[];
  projectionTimeMs: number;
  rendererBackend: 'WebGL2 GPU' | 'Canvas2D Z-Buffer';
  triangleCount: number;
}

export interface RobotParameters {
  /** Distance between left and right wheel centers in mm (トレッド幅) */
  trackWidthMm: number;
  /** Tire outer diameter in mm (タイヤ径) */
  tireDiameterMm: number;
  /** Tire tread width in mm (タイヤ幅 - visual & contact indicator) */
  tireWidthMm: number;
  /** Speed calibration mode: tangential speed (mm/s) or motor shaft RPM */
  speedCalibrationMode: 'mm_s' | 'rpm';
  /** Maximum tangential speed of each wheel at 100% power (mm/s) when mode is 'mm_s' */
  maxWheelSpeedMmS: number;
  /** Maximum wheel RPM at 100% power when mode is 'rpm' */
  maxWheelRpm: number;
  /** Offset of differential drive axle center from CAD geometric center along forward axis (mm) */
  axleOffsetMm: number;
  /** Global linear speed multiplier */
  linearScale: number;
  /** Global rotational speed multiplier */
  angularScale: number;
  /** Motion velocity profile: S-curve jerk-limited or constant velocity */
  motionProfile: 's_curve' | 'constant';
  /** Nominal acceleration in mm/s^2 for S-curve ramps */
  maxAccelMmS2: number;
}

export type StopWheelSide = 'left' | 'right';
export type TlineStopMode = 'either' | 'left' | 'right';

export interface LineSensorConfig {
  /** Forward/backward position of the 4-sensor bar relative to axle center (mm, + = forward) */
  yMm: number;
  /** Left/right offset of the sensor bar center relative to robot centerline (mm, + = right) */
  centerXMm: number;
  /** Center-to-center spacing between inner L and R sensors (mm) */
  innerSpacingMm: number;
  /** Center-to-center spacing between outer L_END and R_END sensors (mm) */
  outerSpacingMm: number;
  /** Forward/backward offset of outer L_END and R_END sensors relative to inner L/R (mm, + = forward) */
  endForwardOffsetMm: number;
  /** Black-line detection threshold for tline/tlineL/tlineR stop judgment (1..1023, default 30) */
  tlineStopThreshold: number;
}

export interface LineSensorReadings {
  lEnd: number; // 0..1023 (0=white, 1023=black)
  l: number;    // 0..1023
  r: number;    // 0..1023
  rEnd: number; // 0..1023
}

export type RobotCommand =
  | {
      id: string;
      type: 'tank';
      mm: number;
      speed: number;
      line?: number;
      label: string;
    }
  | {
      id: string;
      type: 'spin';
      deg: number;
      power: number;
      line?: number;
      label: string;
    }
  | {
      id: string;
      type: 'pivot';
      deg: number;
      power: number;
      stopWheel: StopWheelSide;
      line?: number;
      label: string;
    }
  | {
      id: string;
      type: 'line';
      mm: number;
      power: number;
      brake: number;
      line?: number;
      label: string;
    }
  | {
      id: string;
      type: 'tline';
      mm: number;
      power: number;
      brake: number;
      initial?: number;
      stopMode: TlineStopMode;
      line?: number;
      label: string;
    }
  | {
      id: string;
      type: 'wait';
      ms: number;
      line?: number;
      label: string;
    };

export interface RobotPose {
  /** World X in mm (positive = right) */
  xMm: number;
  /** World Y in mm (positive = up/north) */
  yMm: number;
  /** Heading in radians (0 = +Y / up, positive = clockwise / right) */
  thetaRad: number;
}

export interface TrailPoint {
  cx: number;
  cy: number;
  lx: number;
  ly: number;
  rx: number;
  ry: number;
}

export interface ActiveMotionInfo {
  mode: 'idle' | 'tank' | 'spin' | 'pivot' | 'line' | 'tline' | 'wait' | 'manual';
  profilePhase: 'accel' | 'cruise' | 'decel' | 'idle';
  leftWheelSpeedMmS: number;
  rightWheelSpeedMmS: number;
  /** Instantaneous Center of Rotation in world mm, if finite (spin or pivot) */
  icrWorldMm: Point2D | null;
  stopWheel: StopWheelSide | null;
  commandProgress: number; // 0..1
  commandLabel: string;
}

export interface ObjectPoseState {
  xMm: number;
  yMm: number;
  thetaRad: number;
  vxMmS: number;
  vyMmS: number;
  omegaRadS: number;
}

export interface ObstacleBox {
  id: string;
  xMm: number;
  yMm: number;
  widthMm: number;
  heightMm: number;
  thetaRad: number;
  label: string;
  /** true = pushed/rotated by rigid-body physics; false = static immovable obstacle */
  movable: boolean;
  /** Relative mass factor when movable (default 0.45) */
  massRatio?: number;
  /** Optional top-down CAD projection for custom drawing and convex-hull collision */
  projection?: TopDownProjection | null;
  cadName?: string;
}

export interface WallContactInfo {
  inContact: boolean;
  labels: string[];
  points: Point2D[];
  normals: Point2D[];
}

export type CoursePresetId = 'none' | (string & {});

export interface CourseConfig {
  presetId: CoursePresetId;
  widthMm: number;
  heightMm: number;
  opacity: number;
  showGridOverMat: boolean;
  wallCollisionEnabled: boolean;
}

export interface StartPoseOffset {
  dxMm: number;
  dyMm: number;
  dThetaDeg: number;
}

export interface RouteWaypoint {
  id: string;
  xMm: number;
  yMm: number;
  /** Optional target heading in degrees (+Right / -Left, 0 = Up/+Y). null = keep travel heading */
  targetHeadingDeg: number | null;
}

