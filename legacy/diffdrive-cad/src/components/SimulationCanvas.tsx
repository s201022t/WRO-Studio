import React, { useEffect, useMemo, useRef, useState, useCallback } from 'react';
import {
  Crosshair,
  Eye,
  EyeOff,
  Flag,
  Grid,
  Lock,
  MapPin,
  Maximize2,
  Moon,
  Move,
  Play,
  Plus,
  PlusSquare,
  RotateCcw,
  Ruler,
  Shield,
  SlidersHorizontal,
  Sun,
  Trash2,
  X,
} from 'lucide-react';
import {
  DEFAULT_OBJECT_PLACEMENT_TEMPLATE,
  ObjectCadAsset,
  ObjectPlacementModal,
  ObjectPlacementTemplate,
} from './ObjectPlacementModal';
import { FloatingWindow } from './FloatingWindow';
import {
  CourseConfig,
  CoursePresetId,
  LineSensorConfig,
  ObstacleBox,
  Point2D,
  RobotParameters,
  RobotPose,
  RouteWaypoint,
  StartPoseOffset,
  TopDownProjection,
} from '../types/robot';
import { SimulationState } from '../sim/kinematics';
import { CoursePresetInfo, getCoursePreset } from '../sim/courses';
import { generateRouteStatements, wrapDeg } from '../sim/routeGenerator';
import {
  LineGraph,
  generateLineTraceRoute,
  snapPointToLineGraph,
} from '../sim/lineGraphPlanner';
import {
  DEFAULT_TLINE_STOP_THRESHOLD,
  LineMatSampler,
  createLineMatSamplerFromImage,
  getLocalLineSensors,
  localToWorldPoint,
  worldToLocalPoint,
} from '../sim/lineSensorSampler';

interface SimulationCanvasProps {
  simState: SimulationState;
  projection: TopDownProjection | null;
  params: RobotParameters;
  lineSensors: LineSensorConfig;
  onUpdateLineSensors: (next: LineSensorConfig) => void;
  matSampler: LineMatSampler | null;
  lineGraph: LineGraph | null;
  onMatSamplerReady: (sampler: LineMatSampler | null) => void;
  obstacles: ObstacleBox[];
  course: CourseConfig;
  coursePresets: CoursePresetInfo[];
  baseStartPose: RobotPose;
  startOffset: StartPoseOffset;
  startPose: RobotPose;
  onCourseChange: (next: CourseConfig, switchPreset?: boolean) => void;
  onSetStartPose: (pose: RobotPose) => void;
  onSetStartOffset: (offset: StartPoseOffset) => void;
  onResetToOfficialStart: () => void;
  onAppendGeneratedRoute: (
    waypoints: RouteWaypoint[],
    options: {
      driveSpeed: number;
      turnPower: number;
      mode?: 'direct' | 'line_trace';
      tlineMarginMm?: number;
    },
    autoRun?: boolean
  ) => void;
  onAddObstacle: (obstacle: ObstacleBox) => void;
  onRemoveObstacle: (id: string) => void;
  onToggleObstacleMovable: (id: string) => void;
  onClearObstacles: () => void;
  onManualJog: (linearPct: number, angularPct: number) => void;
  onFileDrop: (file: File) => void;
  isParsingCad: boolean;
}

export const SimulationCanvas: React.FC<SimulationCanvasProps> = ({
  simState,
  projection,
  params,
  lineSensors,
  onUpdateLineSensors,
  matSampler,
  lineGraph,
  onMatSamplerReady,
  obstacles,
  course,
  coursePresets,
  baseStartPose,
  startOffset,
  startPose,
  onCourseChange,
  onSetStartPose,
  onSetStartOffset,
  onResetToOfficialStart,
  onAppendGeneratedRoute,
  onAddObstacle,
  onRemoveObstacle,
  onToggleObstacleMovable,
  onClearObstacles,
  onManualJog,
  onFileDrop,
  isParsingCad,
}) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const containerRef = useRef<HTMLDivElement | null>(null);
  const cadImageRef = useRef<HTMLImageElement | null>(null);
  const objectImagesRef = useRef<Map<string, HTMLImageElement>>(new Map());
  const courseImageRef = useRef<HTMLImageElement | null>(null);

  const [darkField, setDarkField] = useState(false);
  const [followRobot, setFollowRobot] = useState(false);
  const [showTelemetry, setShowTelemetry] = useState(true);
  const [showOverlay, setShowOverlay] = useState(true);
  const [showTrails, setShowTrails] = useState(true);
  const [showHull, setShowHull] = useState(false);
  const [placeSensorMode, setPlaceSensorMode] = useState(false);
  const [placeObstacleMode, setPlaceObstacleMode] = useState(false);
  const [pendingObstaclePoint, setPendingObstaclePoint] = useState<Point2D | null>(null);
  const [objectTemplate, setObjectTemplate] = useState<ObjectPlacementTemplate>(
    DEFAULT_OBJECT_PLACEMENT_TEMPLATE
  );
  const [objectCadAssets, setObjectCadAssets] = useState<ObjectCadAsset[]>([]);
  const [showObjectList, setShowObjectList] = useState(false);
  const [pickStartMode, setPickStartMode] = useState(false);
  const [showOffsetBar, setShowOffsetBar] = useState(false);
  const [measureMode, setMeasureMode] = useState(false);
  const [measureStart, setMeasureStart] = useState<Point2D | null>(null);
  const [measurements, setMeasurements] = useState<Array<{ id: string; a: Point2D; b: Point2D }>>([]);
  const [waypointMode, setWaypointMode] = useState(false);
  const [showRoutePanel, setShowRoutePanel] = useState(false);
  const [routeMode, setRouteMode] = useState<'line_trace' | 'direct'>('line_trace');
  const [tlineMarginMm, setTlineMarginMm] = useState(30);
  const [waypoints, setWaypoints] = useState<RouteWaypoint[]>([]);
  const [finalHeadingEnabled, setFinalHeadingEnabled] = useState(true);
  const [finalHeadingDeg, setFinalHeadingDeg] = useState(0);
  const [routeDriveSpeed, setRouteDriveSpeed] = useState(70);
  const [routeTurnPower, setRouteTurnPower] = useState(55);
  const [isDraggingFile, setIsDraggingFile] = useState(false);
  const [cursorWorldMm, setCursorWorldMm] = useState<Point2D | null>(null);

  const hasLineNetwork = course.presetId !== 'none' && (lineGraph?.edges.length ?? 0) > 0;
  const effectiveRouteMode: 'line_trace' | 'direct' =
    routeMode === 'line_trace' && hasLineNetwork ? 'line_trace' : 'direct';

  // Camera state: pan in world mm, scale in px per mm
  const cameraRef = useRef({
    centerXMm: course.widthMm * 0.5,
    centerYMm: course.heightMm * 0.5,
    pxPerMm: 0.38,
  });
  const dragRef = useRef<{ active: boolean; lastX: number; lastY: number }>({
    active: false,
    lastX: 0,
    lastY: 0,
  });
  const dragSensorRef = useRef(false);
  const [zoomDisplay, setZoomDisplay] = useState(38);

  const activeCoursePreset = getCoursePreset(course.presetId, coursePresets);
  const courseDimsRef = useRef({ widthMm: course.widthMm, heightMm: course.heightMm });
  courseDimsRef.current = { widthMm: course.widthMm, heightMm: course.heightMm };

  // Load projected CAD image whenever data URL updates
  useEffect(() => {
    if (!projection?.imageDataUrl) {
      cadImageRef.current = null;
      return;
    }
    const img = new Image();
    img.onload = () => {
      cadImageRef.current = img;
    };
    img.src = projection.imageDataUrl;
  }, [projection?.imageDataUrl]);

  // Preload CAD top-down images for placed course objects
  useEffect(() => {
    for (const obs of obstacles) {
      const url = obs.projection?.imageDataUrl;
      if (!url || objectImagesRef.current.has(url)) continue;
      const img = new Image();
      img.onload = () => {
        objectImagesRef.current.set(url, img);
      };
      img.src = url;
    }
  }, [obstacles]);

  // Load WRO course mat image whenever course preset changes & build reflectance sampler
  useEffect(() => {
    const url = activeCoursePreset.imageUrl;
    if (!url) {
      courseImageRef.current = null;
      onMatSamplerReady(null);
      return;
    }
    let cancelled = false;
    const img = new Image();
    img.onload = () => {
      if (cancelled) return;
      courseImageRef.current = img;
      const { widthMm, heightMm } = courseDimsRef.current;
      onMatSamplerReady(createLineMatSamplerFromImage(img, widthMm, heightMm));
    };
    img.onerror = () => {
      if (cancelled) return;
      courseImageRef.current = null;
      onMatSamplerReady(null);
    };
    img.src = url;
    return () => {
      cancelled = true;
    };
  }, [activeCoursePreset.imageUrl, onMatSamplerReady]);

  // Rebuild sampler if course widthMm / heightMm changes while image is already loaded
  useEffect(() => {
    if (course.presetId === 'none' || !courseImageRef.current) {
      if (course.presetId === 'none') onMatSamplerReady(null);
      return;
    }
    onMatSamplerReady(
      createLineMatSamplerFromImage(courseImageRef.current, course.widthMm, course.heightMm)
    );
  }, [course.heightMm, course.presetId, course.widthMm, onMatSamplerReady]);

  const fitCourseToViewport = useCallback(() => {
    const container = containerRef.current;
    if (!container) return;
    const rect = container.getBoundingClientRect();
    if (rect.width < 50 || rect.height < 50) return;

    if (course.presetId === 'none') {
      cameraRef.current = {
        centerXMm: simState.pose.xMm,
        centerYMm: simState.pose.yMm + 120,
        pxPerMm: 0.72,
      };
      setZoomDisplay(72);
      return;
    }

    const padX = 56;
    const padY = 56;
    const scaleX = (rect.width - padX) / Math.max(100, course.widthMm);
    const scaleY = (rect.height - padY) / Math.max(100, course.heightMm);
    const nextPx = Math.max(0.12, Math.min(2.5, Math.min(scaleX, scaleY)));
    cameraRef.current = {
      centerXMm: course.widthMm * 0.5,
      centerYMm: course.heightMm * 0.5,
      pxPerMm: nextPx,
    };
    setZoomDisplay(Math.round(nextPx * 100));
  }, [course.heightMm, course.presetId, course.widthMm, simState.pose.xMm, simState.pose.yMm]);

  // Fit course when preset changes or on initial mount
  useEffect(() => {
    const id = requestAnimationFrame(() => {
      fitCourseToViewport();
    });
    return () => cancelAnimationFrame(id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [course.presetId]);

  const resolvedWaypoints = useMemo(
    () =>
      waypoints.map((wp, idx) => ({
        ...wp,
        targetHeadingDeg:
          idx === waypoints.length - 1
            ? finalHeadingEnabled
              ? finalHeadingDeg
              : null
            : wp.targetHeadingDeg,
      })),
    [finalHeadingDeg, finalHeadingEnabled, waypoints]
  );

  const routePreview = useMemo(() => {
    if (effectiveRouteMode === 'line_trace' && lineGraph && matSampler) {
      const res = generateLineTraceRoute(
        lineGraph,
        matSampler,
        simState.pose,
        resolvedWaypoints,
        params,
        lineSensors,
        {
          driveSpeed: routeDriveSpeed,
          turnPower: routeTurnPower,
          tlineMarginMm,
        }
      );
      return {
        totalDistanceMm: res.totalDistanceMm,
        stepCount: res.stepCount,
        previewPath: res.previewPath,
        lines: res.lines,
        warning: res.warning,
      };
    }

    const { lines, totalDistanceMm, stepCount } = generateRouteStatements(
      simState.pose,
      resolvedWaypoints,
      {
        driveSpeed: routeDriveSpeed,
        turnPower: routeTurnPower,
      }
    );
    const previewPath: Point2D[] = [
      { x: simState.pose.xMm, y: simState.pose.yMm },
      ...resolvedWaypoints.map((w) => ({ x: w.xMm, y: w.yMm })),
    ];
    return {
      totalDistanceMm,
      stepCount,
      previewPath,
      lines,
      warning: undefined as string | undefined,
    };
  }, [
    effectiveRouteMode,
    lineGraph,
    lineSensors,
    matSampler,
    params,
    resolvedWaypoints,
    routeDriveSpeed,
    routeTurnPower,
    simState.pose,
    tlineMarginMm,
  ]);

  // Check collision between CAD hull/bounding box, course walls, and obstacles
  const checkCollision = useCallback((): string | null => {
    if (simState.contact?.inContact && simState.contact.labels.length > 0) {
      return simState.contact.labels.join('・');
    }
    if (!projection || obstacles.length === 0) return null;
    const { pose } = simState;
    const sinT = Math.sin(pose.thetaRad);
    const cosT = Math.cos(pose.thetaRad);

    const hull =
      projection.footprintHull.length >= 3
        ? projection.footprintHull
        : [
            { x: -projection.widthMm / 2, y: -projection.lengthMm / 2 },
            { x: projection.widthMm / 2, y: -projection.lengthMm / 2 },
            { x: projection.widthMm / 2, y: projection.lengthMm / 2 },
            { x: -projection.widthMm / 2, y: projection.lengthMm / 2 },
          ];

    for (const obs of obstacles) {
      const dyn = simState.objectStates?.[obs.id];
      const ox = dyn ? dyn.xMm : obs.xMm;
      const oy = dyn ? dyn.yMm : obs.yMm;
      const otheta = dyn ? dyn.thetaRad : obs.thetaRad ?? 0;
      const sinO = Math.sin(otheta);
      const cosO = Math.cos(otheta);
      const hw = obs.widthMm / 2;
      const hh = obs.heightMm / 2;

      for (const p of hull) {
        const lx = p.x;
        const ly = p.y - params.axleOffsetMm;
        const wx = pose.xMm + lx * cosT + ly * sinT;
        const wy = pose.yMm - lx * sinT + ly * cosT;
        const dx = wx - ox;
        const dy = wy - oy;
        const olx = dx * cosO - dy * sinO;
        const oly = dx * sinO + dy * cosO;
        if (Math.abs(olx) <= hw && Math.abs(oly) <= hh) {
          return `${obs.label}${obs.movable ? '(可動)' : '(固定)'}`;
        }
      }
    }
    return null;
  }, [obstacles, params.axleOffsetMm, projection, simState]);

  const collisionLabel = checkCollision();

  const screenToWorld = useCallback((clientX: number, clientY: number): Point2D => {
    const canvas = canvasRef.current;
    if (!canvas) return { x: 0, y: 0 };
    const rect = canvas.getBoundingClientRect();
    const sx = clientX - rect.left;
    const sy = clientY - rect.top;
    const cam = cameraRef.current;
    const wx = cam.centerXMm + (sx - rect.width / 2) / cam.pxPerMm;
    const wy = cam.centerYMm - (sy - rect.height / 2) / cam.pxPerMm;
    return { x: wx, y: wy };
  }, []);

  // Render loop synced to simState & camera
  useEffect(() => {
    let rafId = 0;
    const render = () => {
      const canvas = canvasRef.current;
      const container = containerRef.current;
      if (!canvas || !container) {
        rafId = requestAnimationFrame(render);
        return;
      }

      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      const rect = container.getBoundingClientRect();
      const targetW = Math.max(1, Math.floor(rect.width * dpr));
      const targetH = Math.max(1, Math.floor(rect.height * dpr));
      if (canvas.width !== targetW || canvas.height !== targetH) {
        canvas.width = targetW;
        canvas.height = targetH;
      }

      const ctx = canvas.getContext('2d');
      if (!ctx) return;

      if (followRobot) {
        cameraRef.current.centerXMm += (simState.pose.xMm - cameraRef.current.centerXMm) * 0.14;
        cameraRef.current.centerYMm += (simState.pose.yMm - cameraRef.current.centerYMm) * 0.14;
      }

      const cam = cameraRef.current;
      const w = rect.width;
      const h = rect.height;

      ctx.save();
      ctx.scale(dpr, dpr);

      // 1. Viewport Background
      ctx.fillStyle = darkField ? '#0B111E' : '#F1F5F9';
      ctx.fillRect(0, 0, w, h);

      const worldToScreenX = (wx: number) => w / 2 + (wx - cam.centerXMm) * cam.pxPerMm;
      const worldToScreenY = (wy: number) => h / 2 - (wy - cam.centerYMm) * cam.pxPerMm;

      // 2. WRO Course Mat (drawn in metric space [0, widthMm] x [0, heightMm])
      if (course.presetId !== 'none') {
        const x0 = worldToScreenX(0);
        const y0 = worldToScreenY(course.heightMm);
        const matW = course.widthMm * cam.pxPerMm;
        const matH = course.heightMm * cam.pxPerMm;

        // Table surface shadow/backdrop
        ctx.fillStyle = '#FFFFFF';
        ctx.fillRect(x0, y0, matW, matH);

        if (courseImageRef.current) {
          ctx.save();
          ctx.globalAlpha = course.opacity;
          ctx.drawImage(courseImageRef.current, x0, y0, matW, matH);
          ctx.restore();
        }

        // Crisp WRO table outer border (thicker solid frame when wall collision is active)
        ctx.strokeStyle = darkField ? '#475569' : '#0F172A';
        ctx.lineWidth = course.wallCollisionEnabled ? 3.5 : 2;
        ctx.strokeRect(x0, y0, matW, matH);

        // Highlight contacted course wall segment(s)
        if (course.wallCollisionEnabled && simState.contact?.inContact) {
          const hitLabels = simState.contact.labels;
          ctx.save();
          ctx.strokeStyle = '#D97706';
          ctx.lineWidth = 4.5;
          if (hitLabels.includes('コース左壁')) {
            ctx.beginPath();
            ctx.moveTo(x0, y0);
            ctx.lineTo(x0, y0 + matH);
            ctx.stroke();
          }
          if (hitLabels.includes('コース右壁')) {
            ctx.beginPath();
            ctx.moveTo(x0 + matW, y0);
            ctx.lineTo(x0 + matW, y0 + matH);
            ctx.stroke();
          }
          if (hitLabels.includes('コース上壁')) {
            ctx.beginPath();
            ctx.moveTo(x0, y0);
            ctx.lineTo(x0 + matW, y0);
            ctx.stroke();
          }
          if (hitLabels.includes('コース下壁')) {
            ctx.beginPath();
            ctx.moveTo(x0, y0 + matH);
            ctx.lineTo(x0 + matW, y0 + matH);
            ctx.stroke();
          }
          ctx.restore();
        }
      }

      // 3. Metric Grid (100mm minor / 500mm major)
      const drawGrid = course.presetId === 'none' || course.showGridOverMat;
      if (drawGrid) {
        const minWx = cam.centerXMm - w / (2 * cam.pxPerMm);
        const maxWx = cam.centerXMm + w / (2 * cam.pxPerMm);
        const minWy = cam.centerYMm - h / (2 * cam.pxPerMm);
        const maxWy = cam.centerYMm + h / (2 * cam.pxPerMm);

        const minorStep = cam.pxPerMm < 0.25 ? 500 : 100;
        const majorStep = cam.pxPerMm < 0.25 ? 2000 : 500;

        const startX = Math.floor(minWx / minorStep) * minorStep;
        const startY = Math.floor(minWy / minorStep) * minorStep;
        const overMat = course.presetId !== 'none';

        ctx.lineWidth = 1;
        for (let gx = startX; gx <= maxWx; gx += minorStep) {
          const sx = worldToScreenX(gx);
          const isMajor = Math.abs(gx % majorStep) < 1e-3;
          ctx.strokeStyle = overMat
            ? isMajor
              ? 'rgba(15, 23, 42, 0.24)'
              : 'rgba(15, 23, 42, 0.08)'
            : isMajor
            ? darkField
              ? 'rgba(148, 163, 184, 0.20)'
              : 'rgba(148, 163, 184, 0.42)'
            : darkField
            ? 'rgba(148, 163, 184, 0.07)'
            : 'rgba(203, 213, 225, 0.55)';
          ctx.beginPath();
          ctx.moveTo(sx, 0);
          ctx.lineTo(sx, h);
          ctx.stroke();
        }

        for (let gy = startY; gy <= maxWy; gy += minorStep) {
          const sy = worldToScreenY(gy);
          const isMajor = Math.abs(gy % majorStep) < 1e-3;
          ctx.strokeStyle = overMat
            ? isMajor
              ? 'rgba(15, 23, 42, 0.24)'
              : 'rgba(15, 23, 42, 0.08)'
            : isMajor
            ? darkField
              ? 'rgba(148, 163, 184, 0.20)'
              : 'rgba(148, 163, 184, 0.42)'
            : darkField
            ? 'rgba(148, 163, 184, 0.07)'
            : 'rgba(203, 213, 225, 0.55)';
          ctx.beginPath();
          ctx.moveTo(0, sy);
          ctx.lineTo(w, sy);
          ctx.stroke();
        }
      }

      // Origin axes (0,0)
      const ox = worldToScreenX(0);
      const oy = worldToScreenY(0);
      ctx.strokeStyle = darkField ? 'rgba(56, 189, 248, 0.55)' : 'rgba(37, 99, 235, 0.45)';
      ctx.lineWidth = 1.25;
      ctx.beginPath();
      ctx.moveTo(ox - 14, oy);
      ctx.lineTo(ox + 14, oy);
      ctx.moveTo(ox, oy - 14);
      ctx.lineTo(ox, oy + 14);
      ctx.stroke();

      // Enter World Metric Space (1 unit = 1 mm, Y-up mapped via scale)
      ctx.save();
      ctx.translate(w / 2, h / 2);
      ctx.scale(cam.pxPerMm, -cam.pxPerMm);
      ctx.translate(-cam.centerXMm, -cam.centerYMm);

      // Start Pose Marker (Base + Offset)
      ctx.save();
      const hasOffset =
        Math.abs(startOffset.dxMm) > 0.05 ||
        Math.abs(startOffset.dyMm) > 0.05 ||
        Math.abs(startOffset.dThetaDeg) > 0.05;
      if (hasOffset) {
        ctx.strokeStyle = 'rgba(100, 116, 139, 0.65)';
        ctx.lineWidth = 1.25 / cam.pxPerMm;
        ctx.setLineDash([5 / cam.pxPerMm, 4 / cam.pxPerMm]);
        ctx.beginPath();
        ctx.arc(baseStartPose.xMm, baseStartPose.yMm, 14 / cam.pxPerMm, 0, Math.PI * 2);
        ctx.stroke();

        ctx.beginPath();
        ctx.moveTo(baseStartPose.xMm, baseStartPose.yMm);
        ctx.lineTo(startPose.xMm, startPose.yMm);
        ctx.stroke();
        ctx.setLineDash([]);
      }
      ctx.strokeStyle = 'rgba(37, 99, 235, 0.65)';
      ctx.lineWidth = 1.75 / cam.pxPerMm;
      ctx.beginPath();
      ctx.arc(startPose.xMm, startPose.yMm, 18 / cam.pxPerMm, 0, Math.PI * 2);
      ctx.moveTo(startPose.xMm, startPose.yMm);
      ctx.lineTo(
        startPose.xMm + Math.sin(startPose.thetaRad) * (28 / cam.pxPerMm),
        startPose.yMm + Math.cos(startPose.thetaRad) * (28 / cam.pxPerMm)
      );
      ctx.stroke();
      ctx.restore();

      // 4. Course Objects (Static & Movable CAD/Box Obstacles)
      for (const obs of obstacles) {
        const dyn = simState.objectStates?.[obs.id];
        const ox = dyn ? dyn.xMm : obs.xMm;
        const oy = dyn ? dyn.yMm : obs.yMm;
        const otheta = dyn ? dyn.thetaRad : obs.thetaRad ?? 0;

        ctx.save();
        ctx.translate(ox, oy);
        ctx.rotate(-otheta);

        const cadUrl = obs.projection?.imageDataUrl;
        const cadImg = cadUrl ? objectImagesRef.current.get(cadUrl) : undefined;
        const strokeColor = obs.movable ? '#0284C7' : '#DC2626';
        const fillColor = obs.movable
          ? darkField
            ? 'rgba(14, 165, 233, 0.14)'
            : 'rgba(14, 165, 233, 0.10)'
          : darkField
          ? 'rgba(239, 68, 68, 0.16)'
          : 'rgba(220, 38, 38, 0.14)';

        if (obs.projection && cadImg) {
          ctx.save();
          ctx.scale(1, -1);
          const hw = obs.projection.widthMm * 0.5;
          const hl = obs.projection.lengthMm * 0.5;
          ctx.drawImage(cadImg, -hw, -hl, obs.projection.widthMm, obs.projection.lengthMm);
          ctx.restore();

          if (obs.projection.footprintHull.length >= 3) {
            ctx.strokeStyle = strokeColor;
            ctx.lineWidth = (showHull ? 1.8 : 1.2) / cam.pxPerMm;
            if (obs.movable) {
              ctx.setLineDash([4 / cam.pxPerMm, 3 / cam.pxPerMm]);
            }
            ctx.beginPath();
            const hullPts = obs.projection.footprintHull;
            ctx.moveTo(hullPts[0].x, hullPts[0].y);
            for (let i = 1; i < hullPts.length; i++) {
              ctx.lineTo(hullPts[i].x, hullPts[i].y);
            }
            ctx.closePath();
            if (showHull) {
              ctx.fillStyle = fillColor;
              ctx.fill();
            }
            ctx.stroke();
            ctx.setLineDash([]);
          }
        } else {
          ctx.fillStyle = fillColor;
          ctx.strokeStyle = strokeColor;
          ctx.lineWidth = 2 / cam.pxPerMm;
          if (obs.movable) {
            ctx.setLineDash([5 / cam.pxPerMm, 3 / cam.pxPerMm]);
          }
          ctx.fillRect(-obs.widthMm / 2, -obs.heightMm / 2, obs.widthMm, obs.heightMm);
          ctx.strokeRect(-obs.widthMm / 2, -obs.heightMm / 2, obs.widthMm, obs.heightMm);
          ctx.setLineDash([]);
        }
        ctx.restore();
      }

      // 5. Wheel & Center Trails
      if (showTrails && simState.trail.length > 1) {
        const trail = simState.trail;

        // Left wheel trail (Cyan)
        ctx.strokeStyle = '#06B6D4';
        ctx.lineWidth = 2 / cam.pxPerMm;
        ctx.beginPath();
        ctx.moveTo(trail[0].lx, trail[0].ly);
        for (let i = 1; i < trail.length; i++) ctx.lineTo(trail[i].lx, trail[i].ly);
        ctx.stroke();

        // Right wheel trail (Amber)
        ctx.strokeStyle = '#F59E0B';
        ctx.beginPath();
        ctx.moveTo(trail[0].rx, trail[0].ry);
        for (let i = 1; i < trail.length; i++) ctx.lineTo(trail[i].rx, trail[i].ry);
        ctx.stroke();

        // Center axle trail (Cobalt dashed)
        ctx.strokeStyle = '#2563EB';
        ctx.lineWidth = 2.4 / cam.pxPerMm;
        ctx.setLineDash([8 / cam.pxPerMm, 6 / cam.pxPerMm]);
        ctx.beginPath();
        ctx.moveTo(trail[0].cx, trail[0].cy);
        for (let i = 1; i < trail.length; i++) ctx.lineTo(trail[i].cx, trail[i].cy);
        ctx.stroke();
        ctx.setLineDash([]);
      }

      // 6. Instantaneous Center of Rotation (ICR) & sweep radius during spin / pivot
      if (simState.motion.icrWorldMm) {
        const icr = simState.motion.icrWorldMm;
        const r = Math.hypot(simState.pose.xMm - icr.x, simState.pose.yMm - icr.y);
        if (r > 2) {
          ctx.strokeStyle = 'rgba(217, 119, 6, 0.55)';
          ctx.lineWidth = 1.5 / cam.pxPerMm;
          ctx.setLineDash([6 / cam.pxPerMm, 5 / cam.pxPerMm]);
          ctx.beginPath();
          ctx.arc(icr.x, icr.y, r, 0, Math.PI * 2);
          ctx.stroke();
          ctx.setLineDash([]);
        }
        const cr = 14 / cam.pxPerMm;
        ctx.strokeStyle = '#D97706';
        ctx.lineWidth = 2 / cam.pxPerMm;
        ctx.beginPath();
        ctx.arc(icr.x, icr.y, cr * 0.55, 0, Math.PI * 2);
        ctx.moveTo(icr.x - cr, icr.y);
        ctx.lineTo(icr.x + cr, icr.y);
        ctx.moveTo(icr.x, icr.y - cr);
        ctx.lineTo(icr.x, icr.y + cr);
        ctx.stroke();
      }

      // 7. Robot Body (CAD Top-Down Projection + Kinematics Overlay)
      const { pose } = simState;
      ctx.save();
      ctx.translate(pose.xMm, pose.yMm);
      ctx.rotate(-pose.thetaRad);

      if (projection && cadImageRef.current) {
        ctx.save();
        ctx.scale(1, -1);
        const halfW = projection.widthMm * 0.5;
        const halfL = projection.lengthMm * 0.5;
        ctx.drawImage(
          cadImageRef.current,
          -halfW,
          -halfL + params.axleOffsetMm,
          projection.widthMm,
          projection.lengthMm
        );
        ctx.restore();
      }

      if (showHull && projection && projection.footprintHull.length >= 3) {
        ctx.save();
        ctx.strokeStyle = collisionLabel ? '#DC2626' : '#0891B2';
        ctx.fillStyle = collisionLabel
          ? 'rgba(220, 38, 38, 0.16)'
          : 'rgba(8, 145, 178, 0.08)';
        ctx.lineWidth = 1.75 / cam.pxPerMm;
        ctx.beginPath();
        const hull = projection.footprintHull;
        ctx.moveTo(hull[0].x, hull[0].y - params.axleOffsetMm);
        for (let i = 1; i < hull.length; i++) {
          ctx.lineTo(hull[i].x, hull[i].y - params.axleOffsetMm);
        }
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
        ctx.restore();
      }

      if (showOverlay) {
        const halfTrack = params.trackWidthMm * 0.5;
        const tireDia = Math.max(12, params.tireDiameterMm);
        const tireW = Math.max(6, params.tireWidthMm);

        ctx.strokeStyle = 'rgba(37, 99, 235, 0.85)';
        ctx.lineWidth = 1.75 / cam.pxPerMm;
        ctx.beginPath();
        ctx.moveTo(-halfTrack, 0);
        ctx.lineTo(halfTrack, 0);
        ctx.stroke();

        const drawWheel = (side: 'left' | 'right', xPos: number, velMmS: number) => {
          const isStoppedPivot = simState.motion.stopWheel === side;
          ctx.fillStyle = isStoppedPivot
            ? 'rgba(217, 119, 6, 0.35)'
            : 'rgba(37, 99, 235, 0.22)';
          ctx.strokeStyle = isStoppedPivot ? '#D97706' : '#2563EB';
          ctx.lineWidth = (isStoppedPivot ? 2.5 : 1.75) / cam.pxPerMm;

          ctx.fillRect(xPos - tireW / 2, -tireDia / 2, tireW, tireDia);
          ctx.strokeRect(xPos - tireW / 2, -tireDia / 2, tireW, tireDia);

          if (Math.abs(velMmS) > 1) {
            const arrowLen = Math.max(-140, Math.min(140, velMmS * 0.25));
            const dir = arrowLen >= 0 ? 1 : -1;
            ctx.strokeStyle = dir > 0 ? '#059669' : '#DC2626';
            ctx.lineWidth = 2.2 / cam.pxPerMm;
            ctx.beginPath();
            ctx.moveTo(xPos, 0);
            ctx.lineTo(xPos, arrowLen);
            ctx.lineTo(xPos - 6 / cam.pxPerMm, arrowLen - dir * (8 / cam.pxPerMm));
            ctx.moveTo(xPos, arrowLen);
            ctx.lineTo(xPos + 6 / cam.pxPerMm, arrowLen - dir * (8 / cam.pxPerMm));
            ctx.stroke();
          }
        };

        drawWheel('left', -halfTrack, simState.motion.leftWheelSpeedMmS);
        drawWheel('right', halfTrack, simState.motion.rightWheelSpeedMmS);

        const fwdArrow = (projection ? projection.lengthMm * 0.48 : 90) + 28;
        ctx.strokeStyle = '#2563EB';
        ctx.lineWidth = 2 / cam.pxPerMm;
        ctx.beginPath();
        ctx.moveTo(0, 0);
        ctx.lineTo(0, fwdArrow);
        ctx.lineTo(-7 / cam.pxPerMm, fwdArrow - 10 / cam.pxPerMm);
        ctx.moveTo(0, fwdArrow);
        ctx.lineTo(7 / cam.pxPerMm, fwdArrow - 10 / cam.pxPerMm);
        ctx.stroke();

        ctx.fillStyle = '#2563EB';
        ctx.beginPath();
        ctx.arc(0, 0, 4.5 / cam.pxPerMm, 0, Math.PI * 2);
        ctx.fill();
      }

      // 7a. 4-Sensor Line-Trace Array (with optional forward offset on outer L_END/R_END)
      {
        const localSensors = getLocalLineSensors(lineSensors);

        // Reference stem from axle center (0,0) to inner sensor bar center
        ctx.save();
        ctx.strokeStyle = placeSensorMode ? 'rgba(5, 150, 105, 0.85)' : 'rgba(100, 116, 139, 0.55)';
        ctx.lineWidth = 1.25 / cam.pxPerMm;
        ctx.setLineDash([4 / cam.pxPerMm, 3 / cam.pxPerMm]);
        ctx.beginPath();
        ctx.moveTo(0, 0);
        ctx.lineTo(lineSensors.centerXMm, lineSensors.yMm);
        ctx.stroke();
        ctx.setLineDash([]);

        // Rigid mounting bracket polyline connecting L_END -> L -> R -> R_END
        ctx.strokeStyle = placeSensorMode ? '#059669' : '#334155';
        ctx.lineWidth = (placeSensorMode ? 4.5 : 3) / cam.pxPerMm;
        ctx.lineJoin = 'round';
        ctx.beginPath();
        ctx.moveTo(localSensors[0].localXMm, localSensors[0].localYMm);
        for (let i = 1; i < localSensors.length; i++) {
          ctx.lineTo(localSensors[i].localXMm, localSensors[i].localYMm);
        }
        ctx.stroke();

        const padRadius = Math.max(4.5, 5 / cam.pxPerMm);
        const endThresh = lineSensors.tlineStopThreshold ?? DEFAULT_TLINE_STOP_THRESHOLD;
        for (const s of localSensors) {
          const val = simState.lineReadings[s.key];
          const isBlack = s.key === 'lEnd' || s.key === 'rEnd' ? val >= endThresh : val >= 900;
          const isMid = val >= 300 && !isBlack;

          if (isBlack) {
            ctx.fillStyle = 'rgba(245, 158, 11, 0.35)';
            ctx.beginPath();
            ctx.arc(s.localXMm, s.localYMm, padRadius * 1.65, 0, Math.PI * 2);
            ctx.fill();
          }

          // Interior shade reflects live normalized 0..1023 (0=white, 1023=black)
          const shade = Math.max(15, Math.min(255, Math.round(255 - (val / 1023) * 235)));
          ctx.fillStyle = `rgb(${shade}, ${shade}, ${shade})`;
          ctx.strokeStyle = isBlack
            ? '#F59E0B'
            : isMid
            ? '#10B981'
            : placeSensorMode
            ? '#059669'
            : '#0284C7';
          ctx.lineWidth = (isBlack ? 2.4 : 1.75) / cam.pxPerMm;
          ctx.beginPath();
          ctx.arc(s.localXMm, s.localYMm, padRadius, 0, Math.PI * 2);
          ctx.fill();
          ctx.stroke();
        }
        ctx.restore();
      }

      ctx.restore(); // exit robot pose
      ctx.restore(); // exit world metric space

      // Sensor labels in crisp screen space when zoomed in or editing sensor placement
      if (placeSensorMode || cam.pxPerMm >= 0.48) {
        ctx.save();
        ctx.font = '600 10px "JetBrains Mono", monospace';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'bottom';
        for (const s of getLocalLineSensors(lineSensors)) {
          const wp = localToWorldPoint(pose, s.localXMm, s.localYMm);
          const sx = worldToScreenX(wp.x);
          const sy = worldToScreenY(wp.y) - 9;
          const shortTag = s.key === 'lEnd' ? 'LE' : s.key === 'rEnd' ? 'RE' : s.label;
          ctx.fillStyle = darkField ? 'rgba(226, 232, 240, 0.92)' : 'rgba(15, 23, 42, 0.85)';
          ctx.fillText(shortTag, sx, sy);
        }
        ctx.restore();
      }

      // 7a-2. Object labels in screen space
      if (obstacles.length > 0 && cam.pxPerMm >= 0.25) {
        ctx.save();
        ctx.font = '600 10px "Inter", "Noto Sans JP", sans-serif';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'bottom';
        for (const obs of obstacles) {
          const dyn = simState.objectStates?.[obs.id];
          const ox = dyn ? dyn.xMm : obs.xMm;
          const oy = dyn ? dyn.yMm : obs.yMm;
          const sx = worldToScreenX(ox);
          const sy = worldToScreenY(oy + Math.max(obs.widthMm, obs.heightMm) * 0.5) - 6;
          const tag = `${obs.label} (${obs.movable ? '可動' : '固定'})`;
          ctx.fillStyle = obs.movable
            ? darkField
              ? 'rgba(125, 211, 252, 0.95)'
              : '#0369A1'
            : darkField
            ? 'rgba(252, 165, 165, 0.95)'
            : '#B91C1C';
          ctx.fillText(tag, sx, sy);
        }
        ctx.restore();
      }

      // 7b. Active Wall/Obstacle Contact Point Indicators (crisp screen coordinates)
      if (simState.contact?.inContact && simState.contact.points.length > 0) {
        ctx.save();
        for (const cp of simState.contact.points) {
          const cx = worldToScreenX(cp.x);
          const cy = worldToScreenY(cp.y);
          ctx.fillStyle = 'rgba(245, 158, 11, 0.35)';
          ctx.beginPath();
          ctx.arc(cx, cy, 8, 0, Math.PI * 2);
          ctx.fill();

          ctx.fillStyle = '#D97706';
          ctx.strokeStyle = '#FFFFFF';
          ctx.lineWidth = 1.5;
          ctx.beginPath();
          ctx.arc(cx, cy, 4, 0, Math.PI * 2);
          ctx.fill();
          ctx.stroke();
        }
        ctx.restore();
      }

      // 8. Waypoint Route Preview, Line Intersections & Final Heading (crisp screen coordinates)
      if (
        waypoints.length > 0 ||
        (waypointMode && (cursorWorldMm || (effectiveRouteMode === 'line_trace' && lineGraph)))
      ) {
        ctx.save();

        // Highlight clickable black-line intersections & corners in line_trace waypoint mode
        let snappedCursor: { point: Point2D; snappedToIntersection: boolean; nodeId?: string } | null =
          null;
        if (waypointMode && effectiveRouteMode === 'line_trace' && lineGraph) {
          if (cursorWorldMm) {
            snappedCursor = snapPointToLineGraph(lineGraph, cursorWorldMm);
          }

          for (const node of lineGraph.nodes) {
            if (node.kind === 'endpoint') continue;
            const nx = worldToScreenX(node.xMm);
            const ny = worldToScreenY(node.yMm);
            const isHovered = snappedCursor?.nodeId === node.id;
            const r = node.kind === 'junction' ? 5.5 : 4;

            ctx.fillStyle = isHovered
              ? 'rgba(16, 185, 129, 0.9)'
              : node.kind === 'junction'
              ? 'rgba(14, 165, 233, 0.35)'
              : 'rgba(14, 165, 233, 0.18)';
            ctx.strokeStyle = isHovered
              ? '#FFFFFF'
              : node.kind === 'junction'
              ? 'rgba(2, 132, 199, 0.9)'
              : 'rgba(56, 189, 248, 0.7)';
            ctx.lineWidth = isHovered ? 2 : 1.4;
            ctx.beginPath();
            ctx.arc(nx, ny, isHovered ? r + 2 : r, 0, Math.PI * 2);
            ctx.fill();
            ctx.stroke();
          }

          if (snappedCursor && !snappedCursor.nodeId) {
            const sx = worldToScreenX(snappedCursor.point.x);
            const sy = worldToScreenY(snappedCursor.point.y);
            ctx.fillStyle = 'rgba(16, 185, 129, 0.85)';
            ctx.strokeStyle = '#FFFFFF';
            ctx.lineWidth = 1.5;
            ctx.beginPath();
            ctx.arc(sx, sy, 5, 0, Math.PI * 2);
            ctx.fill();
            ctx.stroke();
          }
        }

        const pts: Point2D[] =
          waypoints.length > 0 && routePreview.previewPath.length >= 2
            ? routePreview.previewPath
            : [
                { x: simState.pose.xMm, y: simState.pose.yMm },
                ...waypoints.map((wp) => ({ x: wp.xMm, y: wp.yMm })),
              ];

        if (pts.length >= 2) {
          ctx.strokeStyle = '#059669';
          ctx.lineWidth = 2.5;
          ctx.setLineDash([7, 5]);
          ctx.beginPath();
          ctx.moveTo(worldToScreenX(pts[0].x), worldToScreenY(pts[0].y));
          for (let i = 1; i < pts.length; i++) {
            ctx.lineTo(worldToScreenX(pts[i].x), worldToScreenY(pts[i].y));
          }
          ctx.stroke();
          ctx.setLineDash([]);
        }

        if (waypointMode && cursorWorldMm) {
          const targetCursor = snappedCursor ? snappedCursor.point : cursorWorldMm;
          const last = pts[pts.length - 1];
          ctx.strokeStyle = 'rgba(5, 150, 105, 0.5)';
          ctx.lineWidth = 1.6;
          ctx.setLineDash([4, 4]);
          ctx.beginPath();
          ctx.moveTo(worldToScreenX(last.x), worldToScreenY(last.y));
          ctx.lineTo(worldToScreenX(targetCursor.x), worldToScreenY(targetCursor.y));
          ctx.stroke();
          ctx.setLineDash([]);
        }

        waypoints.forEach((wp, idx) => {
          const sx = worldToScreenX(wp.xMm);
          const sy = worldToScreenY(wp.yMm);
          const isFinal = idx === waypoints.length - 1;

          if (isFinal && finalHeadingEnabled) {
            const rad = (finalHeadingDeg * Math.PI) / 180;
            const lenPx = 34;
            const ax = sx + Math.sin(rad) * lenPx;
            const ay = sy - Math.cos(rad) * lenPx;
            ctx.strokeStyle = '#047857';
            ctx.lineWidth = 2.5;
            ctx.beginPath();
            ctx.moveTo(sx, sy);
            ctx.lineTo(ax, ay);
            ctx.stroke();

            const headAngle = Math.atan2(ay - sy, ax - sx);
            ctx.beginPath();
            ctx.moveTo(ax, ay);
            ctx.lineTo(
              ax - 9 * Math.cos(headAngle - Math.PI / 6),
              ay - 9 * Math.sin(headAngle - Math.PI / 6)
            );
            ctx.moveTo(ax, ay);
            ctx.lineTo(
              ax - 9 * Math.cos(headAngle + Math.PI / 6),
              ay - 9 * Math.sin(headAngle + Math.PI / 6)
            );
            ctx.stroke();
          }

          if (isFinal) {
            ctx.strokeStyle = 'rgba(5, 150, 105, 0.35)';
            ctx.lineWidth = 2;
            ctx.beginPath();
            ctx.arc(sx, sy, 14, 0, Math.PI * 2);
            ctx.stroke();
          }

          ctx.fillStyle = isFinal ? '#059669' : '#10B981';
          ctx.strokeStyle = '#FFFFFF';
          ctx.lineWidth = 2;
          ctx.beginPath();
          ctx.arc(sx, sy, 9.5, 0, Math.PI * 2);
          ctx.fill();
          ctx.stroke();

          ctx.font = '700 10px "JetBrains Mono", monospace';
          ctx.fillStyle = '#FFFFFF';
          ctx.textAlign = 'center';
          ctx.textBaseline = 'middle';
          ctx.fillText(String(idx + 1), sx, sy + 0.5);
        });
        ctx.textAlign = 'start';
        ctx.textBaseline = 'alphabetic';
        ctx.restore();
      }

      // 9. Ruler / Measure Segments (drawn in crisp screen coordinates)
      const drawRulerSegment = (a: Point2D, b: Point2D, isPreview: boolean) => {
        const ax = worldToScreenX(a.x);
        const ay = worldToScreenY(a.y);
        const bx = worldToScreenX(b.x);
        const by = worldToScreenY(b.y);
        const dx = b.x - a.x;
        const dy = b.y - a.y;
        const distMm = Math.hypot(dx, dy);
        const angleDeg = (Math.atan2(dx, dy) * 180) / Math.PI;

        ctx.save();
        ctx.strokeStyle = isPreview ? '#0284C7' : '#DC2626';
        ctx.lineWidth = 2;
        ctx.setLineDash(isPreview ? [6, 4] : []);
        ctx.beginPath();
        ctx.moveTo(ax, ay);
        ctx.lineTo(bx, by);
        ctx.stroke();
        ctx.setLineDash([]);

        // Endpoints
        for (const [px, py] of [
          [ax, ay],
          [bx, by],
        ]) {
          ctx.fillStyle = '#FFFFFF';
          ctx.strokeStyle = isPreview ? '#0284C7' : '#DC2626';
          ctx.lineWidth = 2;
          ctx.beginPath();
          ctx.arc(px, py, 4.5, 0, Math.PI * 2);
          ctx.fill();
          ctx.stroke();
        }

        // Midpoint label
        if (distMm >= 1) {
          const mx = (ax + bx) * 0.5;
          const my = (ay + by) * 0.5;
          const angStr = `${angleDeg >= 0 ? '+' : ''}${angleDeg.toFixed(1)}°`;
          const text = `${distMm.toFixed(1)} mm (${angStr})`;
          ctx.font = '600 11px "JetBrains Mono", monospace';
          const tw = ctx.measureText(text).width;
          const padX = 6;
          const boxW = tw + padX * 2;
          const boxH = 20;
          ctx.fillStyle = 'rgba(15, 23, 42, 0.88)';
          ctx.beginPath();
          ctx.roundRect(mx - boxW * 0.5, my - boxH - 6, boxW, boxH, 4);
          ctx.fill();
          ctx.fillStyle = '#FFFFFF';
          ctx.fillText(text, mx - tw * 0.5, my - 12);
        }
        ctx.restore();
      };

      for (const m of measurements) {
        drawRulerSegment(m.a, m.b, false);
      }
      if (measureMode && measureStart && cursorWorldMm) {
        drawRulerSegment(measureStart, cursorWorldMm, true);
      }

      // 10. Scale Bar (bottom-left)
      const desiredPx = 100;
      const rawMm = desiredPx / cam.pxPerMm;
      const niceSteps = [50, 100, 200, 500, 1000, 2000, 5000];
      const scaleMm = niceSteps.find((s) => s >= rawMm * 0.75) ?? 5000;
      const barPx = scaleMm * cam.pxPerMm;

      const sbX = 20;
      const sbY = h - 22;
      ctx.strokeStyle = darkField ? '#CBD5E1' : '#334155';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(sbX, sbY - 5);
      ctx.lineTo(sbX, sbY);
      ctx.lineTo(sbX + barPx, sbY);
      ctx.lineTo(sbX + barPx, sbY - 5);
      ctx.stroke();

      ctx.font = '600 11px "JetBrains Mono", monospace';
      ctx.fillStyle = darkField ? '#E2E8F0' : '#1E293B';
      ctx.fillText(`${scaleMm} mm`, sbX, sbY - 9);

      ctx.restore();
      rafId = requestAnimationFrame(render);
    };

    rafId = requestAnimationFrame(render);
    return () => cancelAnimationFrame(rafId);
  }, [
    baseStartPose.xMm,
    baseStartPose.yMm,
    collisionLabel,
    course.heightMm,
    course.opacity,
    course.presetId,
    course.showGridOverMat,
    course.wallCollisionEnabled,
    course.widthMm,
    cursorWorldMm,
    darkField,
    effectiveRouteMode,
    finalHeadingDeg,
    finalHeadingEnabled,
    followRobot,
    lineGraph,
    lineSensors,
    measureMode,
    measureStart,
    measurements,
    obstacles,
    params,
    placeSensorMode,
    projection,
    routePreview.previewPath,
    showHull,
    showOverlay,
    showTrails,
    simState,
    startOffset.dThetaDeg,
    startOffset.dxMm,
    startOffset.dyMm,
    startPose.thetaRad,
    startPose.xMm,
    startPose.yMm,
    waypointMode,
    waypoints,
  ]);

  const handleWheel = (e: React.WheelEvent<HTMLCanvasElement>) => {
    e.preventDefault();
    const factor = e.deltaY < 0 ? 1.12 : 0.89;
    const before = screenToWorld(e.clientX, e.clientY);
    const nextPx = Math.max(0.1, Math.min(4.0, cameraRef.current.pxPerMm * factor));
    cameraRef.current.pxPerMm = nextPx;

    const canvas = canvasRef.current;
    if (canvas) {
      const rect = canvas.getBoundingClientRect();
      const sx = e.clientX - rect.left;
      const sy = e.clientY - rect.top;
      cameraRef.current.centerXMm = before.x - (sx - rect.width / 2) / nextPx;
      cameraRef.current.centerYMm = before.y + (sy - rect.height / 2) / nextPx;
    }
    setZoomDisplay(Math.round(nextPx * 100));
  };

  // Cancel in-progress measurement or placement modes on Escape
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        if (measureStart) {
          setMeasureStart(null);
        } else if (measureMode) {
          setMeasureMode(false);
        }
        setWaypointMode(false);
        setPickStartMode(false);
        setPlaceObstacleMode(false);
        setPlaceSensorMode(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [measureMode, measureStart]);

  const updateSensorBarFromWorldPoint = useCallback(
    (worldPt: Point2D) => {
      const local = worldToLocalPoint(simState.pose, worldPt.x, worldPt.y);
      const nextX = Math.max(-150, Math.min(150, Math.round(local.x * 2) / 2));
      const nextY = Math.max(-250, Math.min(250, Math.round(local.y * 2) / 2));
      onUpdateLineSensors({
        ...lineSensors,
        centerXMm: nextX,
        yMm: nextY,
      });
    },
    [lineSensors, onUpdateLineSensors, simState.pose]
  );

  const isNearSensorBar = useCallback(
    (worldPt: Point2D): boolean => {
      const local = worldToLocalPoint(simState.pose, worldPt.x, worldPt.y);
      const halfSpan = Math.max(20, lineSensors.outerSpacingMm * 0.5 + 12);
      const tolMm = Math.max(12, 14 / cameraRef.current.pxPerMm);
      const yEnd = lineSensors.yMm + (lineSensors.endForwardOffsetMm ?? 0);
      const minY = Math.min(lineSensors.yMm, yEnd) - tolMm;
      const maxY = Math.max(lineSensors.yMm, yEnd) + tolMm;
      return (
        local.y >= minY &&
        local.y <= maxY &&
        local.x >= lineSensors.centerXMm - halfSpan &&
        local.x <= lineSensors.centerXMm + halfSpan
      );
    },
    [lineSensors, simState.pose]
  );

  const handleMouseDown = (e: React.MouseEvent<HTMLCanvasElement>) => {
    if (placeSensorMode && e.button === 0) {
      const pt = screenToWorld(e.clientX, e.clientY);
      updateSensorBarFromWorldPoint(pt);
      dragSensorRef.current = true;
      return;
    }
    if (waypointMode && e.button === 0) {
      const pt = screenToWorld(e.clientX, e.clientY);
      const snapped =
        effectiveRouteMode === 'line_trace' && lineGraph
          ? snapPointToLineGraph(lineGraph, pt).point
          : { x: Math.round(pt.x), y: Math.round(pt.y) };
      setWaypoints((prev) => [
        ...prev,
        {
          id: `wp-${Date.now()}-${prev.length}`,
          xMm: snapped.x,
          yMm: snapped.y,
          targetHeadingDeg: null,
        },
      ]);
      setShowRoutePanel(true);
      return;
    }
    if (waypointMode && e.button === 2) {
      setWaypointMode(false);
      return;
    }
    if (measureMode && e.button === 0) {
      const pt = screenToWorld(e.clientX, e.clientY);
      if (!measureStart) {
        setMeasureStart(pt);
      } else {
        setMeasurements((prev) => [
          ...prev,
          { id: `m-${Date.now()}`, a: measureStart, b: pt },
        ]);
        setMeasureStart(null);
      }
      return;
    }
    if (measureMode && e.button === 2) {
      setMeasureStart(null);
      return;
    }
    if (pickStartMode && e.button === 0) {
      const pt = screenToWorld(e.clientX, e.clientY);
      onSetStartPose({
        xMm: Math.round(pt.x),
        yMm: Math.round(pt.y),
        thetaRad: baseStartPose.thetaRad,
      });
      setPickStartMode(false);
      return;
    }
    if (placeObstacleMode && e.button === 0) {
      const pt = screenToWorld(e.clientX, e.clientY);
      setPendingObstaclePoint({ x: Math.round(pt.x), y: Math.round(pt.y) });
      setPlaceObstacleMode(false);
      return;
    }
    if (e.button === 0) {
      const pt = screenToWorld(e.clientX, e.clientY);
      if (isNearSensorBar(pt)) {
        dragSensorRef.current = true;
        updateSensorBarFromWorldPoint(pt);
        return;
      }
    }
    dragRef.current = { active: true, lastX: e.clientX, lastY: e.clientY };
  };

  const handleMouseMove = (e: React.MouseEvent<HTMLCanvasElement>) => {
    const worldPt = screenToWorld(e.clientX, e.clientY);
    setCursorWorldMm(worldPt);
    if (dragSensorRef.current) {
      updateSensorBarFromWorldPoint(worldPt);
      return;
    }
    if (!dragRef.current.active) return;
    const dx = e.clientX - dragRef.current.lastX;
    const dy = e.clientY - dragRef.current.lastY;
    dragRef.current.lastX = e.clientX;
    dragRef.current.lastY = e.clientY;
    cameraRef.current.centerXMm -= dx / cameraRef.current.pxPerMm;
    cameraRef.current.centerYMm += dy / cameraRef.current.pxPerMm;
  };

  const handleMouseUp = () => {
    dragRef.current.active = false;
    dragSensorRef.current = false;
  };

  const hasStartOffset =
    Math.abs(startOffset.dxMm) > 0.01 ||
    Math.abs(startOffset.dyMm) > 0.01 ||
    Math.abs(startOffset.dThetaDeg) > 0.01;

  const headingDeg = (simState.pose.thetaRad * 180) / Math.PI;
  const wrappedHeadingDeg = ((((headingDeg + 180) % 360) + 360) % 360) - 180;
  const rawStartDeg = Math.round((baseStartPose.thetaRad * 180) / Math.PI);
  const normalizedStartDeg = ((((rawStartDeg + 180) % 360) + 360) % 360) - 180;
  const startHeadingDeg = normalizedStartDeg === -180 ? 180 : normalizedStartDeg;
  const tireCircumference = Math.PI * Math.max(10, params.tireDiameterMm);
  const leftRpm = (simState.motion.leftWheelSpeedMmS / tireCircumference) * 60;
  const rightRpm = (simState.motion.rightWheelSpeedMmS / tireCircumference) * 60;

  return (
    <div className="flex-1 flex flex-col min-h-0 min-w-0 overflow-hidden">
      {/* Course Mat Setup Strip */}
      <div className="shrink-0 bg-white border-b border-slate-200 px-3.5 py-2 flex flex-wrap items-center justify-between gap-2.5 text-xs">
        <div className="flex flex-wrap items-center gap-2.5">
          <label htmlFor="course-preset-select" className="font-semibold text-slate-700 whitespace-nowrap">
            コース背景:
          </label>
          <select
            id="course-preset-select"
            value={course.presetId}
            onChange={(e) => {
              const id = e.target.value as CoursePresetId;
              const preset = getCoursePreset(id, coursePresets);
              onCourseChange(
                {
                  ...course,
                  presetId: id,
                  widthMm: preset.defaultWidthMm,
                  heightMm: preset.defaultHeightMm,
                },
                true
              );
            }}
            className="px-2.5 py-1.5 rounded-lg border border-slate-200 bg-white font-semibold text-slate-900 text-xs focus:outline-none focus:ring-2 focus:ring-blue-600/30 cursor-pointer"
          >
            {coursePresets.map((c) => (
              <option key={c.id} value={c.id}>
                {c.label}
              </option>
            ))}
          </select>

          <div className="flex items-center gap-1 font-mono tabular-nums text-slate-600">
            <span className="text-[11px] font-sans font-medium text-slate-500">W</span>
            <input
              type="number"
              aria-label="コース幅 (mm)"
              min={200}
              max={10000}
              step={1}
              value={course.widthMm}
              onChange={(e) =>
                onCourseChange({
                  ...course,
                  widthMm: Math.max(200, Math.min(10000, Number(e.target.value) || 2362)),
                })
              }
              className="w-[68px] px-1.5 py-1 rounded border border-slate-200 bg-slate-50 text-right text-xs text-slate-900"
            />
            <span className="text-slate-400">×</span>
            <span className="text-[11px] font-sans font-medium text-slate-500">H</span>
            <input
              type="number"
              aria-label="コース高さ (mm)"
              min={200}
              max={10000}
              step={1}
              value={course.heightMm}
              onChange={(e) =>
                onCourseChange({
                  ...course,
                  heightMm: Math.max(200, Math.min(10000, Number(e.target.value) || 1143)),
                })
              }
              className="w-[68px] px-1.5 py-1 rounded border border-slate-200 bg-slate-50 text-right text-xs text-slate-900"
            />
            <span className="text-[11px] text-slate-500">mm</span>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          {course.presetId !== 'none' && (
            <>
              <button
                type="button"
                onClick={() =>
                  onCourseChange({ ...course, showGridOverMat: !course.showGridOverMat })
                }
                className={`inline-flex items-center gap-1 px-2 py-1 rounded-md border text-[11px] font-medium transition-colors whitespace-nowrap cursor-pointer ${
                  course.showGridOverMat
                    ? 'bg-slate-900 border-slate-900 text-white'
                    : 'bg-white border-slate-200 text-slate-600 hover:bg-slate-50'
                }`}
              >
                <Grid className="w-3 h-3" aria-hidden="true" />
                <span>グリッド</span>
              </button>

              <button
                type="button"
                onClick={() =>
                  onCourseChange({
                    ...course,
                    wallCollisionEnabled: !course.wallCollisionEnabled,
                  })
                }
                title="コース外周の壁との物理当たり判定・壁当て補正を切り替え"
                className={`inline-flex items-center gap-1 px-2 py-1 rounded-md border text-[11px] font-medium transition-colors whitespace-nowrap cursor-pointer ${
                  course.wallCollisionEnabled
                    ? 'bg-amber-600 border-amber-600 text-white'
                    : 'bg-white border-slate-200 text-slate-600 hover:bg-slate-50'
                }`}
              >
                <Shield className="w-3 h-3" aria-hidden="true" />
                <span>壁判定</span>
              </button>

              <button
                type="button"
                onClick={onResetToOfficialStart}
                className="px-2 py-1 rounded-md border border-slate-200 bg-white hover:bg-slate-50 text-[11px] font-medium text-slate-700 whitespace-nowrap cursor-pointer"
              >
                WRO枠へ移動
              </button>
            </>
          )}

          <button
            type="button"
            onClick={() => {
              setPlaceObstacleMode(false);
              setMeasureMode(false);
              setMeasureStart(null);
              setWaypointMode(false);
              setPickStartMode((v) => !v);
            }}
            className={`inline-flex items-center gap-1 px-2 py-1 rounded-md border text-[11px] font-medium transition-colors whitespace-nowrap cursor-pointer ${
              pickStartMode
                ? 'bg-blue-600 border-blue-600 text-white'
                : 'bg-white border-slate-200 text-slate-700 hover:bg-slate-50'
            }`}
          >
            <MapPin className="w-3 h-3" aria-hidden="true" />
            <span>{pickStartMode ? '開始点をクリック' : '開始位置指定'}</span>
          </button>

          <select
            aria-label="初期向き"
            value={startHeadingDeg}
            onChange={(e) => {
              const deg = Number(e.target.value);
              onSetStartPose({
                ...baseStartPose,
                thetaRad: (deg * Math.PI) / 180,
              });
            }}
            className="px-2 py-1 rounded-md border border-slate-200 bg-white text-[11px] font-mono text-slate-700 cursor-pointer"
          >
            <option value={0}>向き: 0° (上)</option>
            <option value={90}>向き: +90° (右)</option>
            <option value={180}>向き: 180° (下)</option>
            <option value={-90}>向き: -90° (左)</option>
          </select>

          <button
            type="button"
            onClick={() => setShowOffsetBar((v) => !v)}
            className={`inline-flex items-center gap-1 px-2 py-1 rounded-md border text-[11px] font-medium transition-colors whitespace-nowrap cursor-pointer ${
              showOffsetBar || hasStartOffset
                ? 'bg-blue-50 border-blue-300 text-blue-700'
                : 'bg-white border-slate-200 text-slate-700 hover:bg-slate-50'
            }`}
          >
            <SlidersHorizontal className="w-3 h-3" aria-hidden="true" />
            <span>
              {hasStartOffset
                ? `オフセット (${startOffset.dxMm >= 0 ? '+' : ''}${startOffset.dxMm}, ${
                    startOffset.dyMm >= 0 ? '+' : ''
                  }${startOffset.dyMm})`
                : 'オフセット'}
            </span>
          </button>

          <button
            type="button"
            onClick={fitCourseToViewport}
            className="inline-flex items-center gap-1 px-2 py-1 rounded-md border border-slate-200 bg-white hover:bg-slate-50 text-[11px] font-medium text-slate-700 whitespace-nowrap cursor-pointer"
          >
            <Maximize2 className="w-3 h-3" aria-hidden="true" />
            <span>全体表示</span>
          </button>
        </div>
      </div>

      {/* Start Position Offset Bar */}
      {showOffsetBar && (
        <div className="shrink-0 bg-slate-50 border-b border-slate-200 px-3.5 py-1.5 flex flex-wrap items-center justify-between gap-2 text-[11px]">
          <div className="flex flex-wrap items-center gap-2.5">
            <span className="font-semibold text-slate-700">スタート位置オフセット</span>
            <span className="font-mono text-slate-500 tabular-nums">
              基準: ({Math.round(baseStartPose.xMm)}, {Math.round(baseStartPose.yMm)})
            </span>

            <label className="inline-flex items-center gap-1 text-slate-600">
              <span>ΔX</span>
              <input
                type="number"
                step={0.5}
                value={startOffset.dxMm}
                onChange={(e) =>
                  onSetStartOffset({
                    ...startOffset,
                    dxMm: Number(e.target.value) || 0,
                  })
                }
                className="w-16 px-1.5 py-0.5 rounded border border-slate-200 bg-white text-right font-mono tabular-nums text-slate-900"
              />
              <span className="text-slate-400">mm</span>
            </label>

            <label className="inline-flex items-center gap-1 text-slate-600">
              <span>ΔY</span>
              <input
                type="number"
                step={0.5}
                value={startOffset.dyMm}
                onChange={(e) =>
                  onSetStartOffset({
                    ...startOffset,
                    dyMm: Number(e.target.value) || 0,
                  })
                }
                className="w-16 px-1.5 py-0.5 rounded border border-slate-200 bg-white text-right font-mono tabular-nums text-slate-900"
              />
              <span className="text-slate-400">mm</span>
            </label>

            <label className="inline-flex items-center gap-1 text-slate-600">
              <span>角度</span>
              <input
                type="number"
                step={0.5}
                min={-180}
                max={180}
                value={startOffset.dThetaDeg}
                onChange={(e) =>
                  onSetStartOffset({
                    ...startOffset,
                    dThetaDeg: Number(e.target.value) || 0,
                  })
                }
                className="w-14 px-1.5 py-0.5 rounded border border-slate-200 bg-white text-right font-mono tabular-nums text-slate-900"
              />
              <span className="text-slate-400">°</span>
            </label>
          </div>

          <div className="flex items-center gap-2">
            <span className="font-mono tabular-nums text-slate-600">
              開始: X {startPose.xMm.toFixed(1)} · Y {startPose.yMm.toFixed(1)} ·{' '}
              {((startPose.thetaRad * 180) / Math.PI).toFixed(1)}°
            </span>
            {hasStartOffset && (
              <button
                type="button"
                onClick={() => onSetStartOffset({ dxMm: 0, dyMm: 0, dThetaDeg: 0 })}
                className="px-2 py-0.5 rounded border border-slate-200 bg-white hover:bg-slate-100 text-slate-700 font-medium cursor-pointer"
              >
                0に戻す
              </button>
            )}
          </div>
        </div>
      )}

      {/* Main 2D Canvas Stage */}
      <div
        ref={containerRef}
        className="relative flex-1 min-h-[380px] overflow-hidden select-none"
        onDragOver={(e) => {
          e.preventDefault();
          setIsDraggingFile(true);
        }}
        onDragLeave={() => setIsDraggingFile(false)}
        onDrop={(e) => {
          e.preventDefault();
          setIsDraggingFile(false);
          const file = e.dataTransfer.files?.[0];
          if (file) onFileDrop(file);
        }}
      >
        <canvas
          ref={canvasRef}
          onWheel={handleWheel}
          onMouseDown={handleMouseDown}
          onMouseMove={handleMouseMove}
          onMouseUp={handleMouseUp}
          onContextMenu={(e) => {
            if (measureMode || waypointMode) e.preventDefault();
          }}
          onMouseLeave={() => {
            handleMouseUp();
            setCursorWorldMm(null);
          }}
          onDoubleClick={fitCourseToViewport}
          className={`w-full h-full block ${
            placeSensorMode
              ? 'cursor-move'
              : placeObstacleMode || pickStartMode || measureMode || waypointMode
              ? 'cursor-crosshair'
              : 'cursor-grab active:cursor-grabbing'
          }`}
        />

        {/* Floating Telemetry Window */}
        <FloatingWindow
          open={showTelemetry}
          title="姿勢・車輪テレメトリ"
          onClose={() => setShowTelemetry(false)}
          closeLabel="テレメトリを非表示にする"
          boundsMode="container"
          containerRef={containerRef}
          anchor="top-left"
          offsetX={12}
          offsetY={12}
          initialWidth={320}
          minWidth={230}
          minHeight={140}
          dark={darkField}
          bodyClassName="px-3 py-2.5 text-xs"
          headerExtra={
            <span className="font-mono text-[10px] text-blue-500 font-medium tabular-nums truncate max-w-[110px] ml-1">
              {simState.motion.commandLabel}
            </span>
          }
        >
          <div>

            <div className="grid grid-cols-3 gap-x-3 gap-y-1 font-mono tabular-nums">
              <div>
                <div className="text-[10px] text-slate-400">X座標</div>
                <div className="text-xs font-semibold">
                  {simState.pose.xMm.toFixed(1)}{' '}
                  <span className="text-[10px] font-normal text-slate-400">mm</span>
                </div>
              </div>
              <div>
                <div className="text-[10px] text-slate-400">Y座標</div>
                <div className="text-xs font-semibold">
                  {simState.pose.yMm.toFixed(1)}{' '}
                  <span className="text-[10px] font-normal text-slate-400">mm</span>
                </div>
              </div>
              <div>
                <div className="text-[10px] text-slate-400">方位 (+右/-左)</div>
                <div className="text-xs font-semibold">
                  {wrappedHeadingDeg >= 0 ? '+' : ''}
                  {wrappedHeadingDeg.toFixed(1)}°
                </div>
              </div>

              <div>
                <div className="text-[10px] text-slate-400">左輪速度</div>
                <div className="text-[11px] font-medium">
                  {Math.round(simState.motion.leftWheelSpeedMmS)}{' '}
                  <span className="text-[10px] text-slate-400">mm/s</span>
                </div>
              </div>
              <div>
                <div className="text-[10px] text-slate-400">右輪速度</div>
                <div className="text-[11px] font-medium">
                  {Math.round(simState.motion.rightWheelSpeedMmS)}{' '}
                  <span className="text-[10px] text-slate-400">mm/s</span>
                </div>
              </div>
              <div>
                <div className="text-[10px] text-slate-400">累計走行</div>
                <div className="text-[11px] font-medium">
                  {Math.round(simState.totalDistanceMm)}{' '}
                  <span className="text-[10px] text-slate-400">mm</span>
                </div>
              </div>
            </div>

            <div className="mt-1.5 pt-1.5 border-t border-slate-200/70 flex items-center justify-between text-[10px] font-mono tabular-nums text-slate-500">
              <span>
                RPM (L/R): {leftRpm.toFixed(0)} / {rightRpm.toFixed(0)}
              </span>
              <span>
                {params.motionProfile === 's_curve'
                  ? `S字: ${
                      simState.motion.profilePhase === 'accel'
                        ? '加速'
                        : simState.motion.profilePhase === 'cruise'
                        ? '定速'
                        : simState.motion.profilePhase === 'decel'
                        ? '減速'
                        : '待機'
                    }`
                  : '等速'}
                {' · '}径{params.tireDiameterMm} / 幅{params.trackWidthMm}
              </span>
            </div>

            {/* Live 4-Line Sensor Bar Readout */}
            <div className="mt-1.5 pt-1.5 border-t border-slate-200/70 grid grid-cols-4 gap-1 font-mono tabular-nums text-center">
              {(
                [
                  { key: 'lEnd', label: 'L_END', val: simState.lineReadings.lEnd },
                  { key: 'l', label: 'L', val: simState.lineReadings.l },
                  { key: 'r', label: 'R', val: simState.lineReadings.r },
                  { key: 'rEnd', label: 'R_END', val: simState.lineReadings.rEnd },
                ] as const
              ).map((item) => {
                const endThresh =
                  lineSensors.tlineStopThreshold ?? DEFAULT_TLINE_STOP_THRESHOLD;
                const isBlack =
                  item.key === 'lEnd' || item.key === 'rEnd'
                    ? item.val >= endThresh
                    : item.val >= 900;
                return (
                  <div
                    key={item.label}
                    className={`rounded px-1 py-0.5 border text-[10px] ${
                      isBlack
                        ? 'bg-amber-500/20 border-amber-500 text-amber-700 dark:text-amber-300 font-bold'
                        : darkField
                        ? 'bg-slate-800/80 border-slate-700 text-slate-300'
                        : 'bg-slate-50 border-slate-200 text-slate-600'
                    }`}
                  >
                    <div className="text-[9px] opacity-75">{item.label}</div>
                    <div>{item.val}</div>
                  </div>
                );
              })}
              </div>
          </div>
        </FloatingWindow>

        {collisionLabel && (
          <div className="pointer-events-none absolute top-14 left-1/2 -translate-x-1/2 z-20 rounded-lg border border-amber-300 bg-amber-50/95 px-3 py-1.5 text-xs font-semibold text-amber-800 shadow-xs">
            ● 物理接触中: {collisionLabel}（壁沿い姿勢補正）
          </div>
        )}

        {/* Top-Right Canvas Toolbar */}
        <div className="absolute top-3 right-3 flex flex-wrap items-center justify-end gap-1.5">
          <button
            type="button"
            onClick={() => setFollowRobot((v) => !v)}
            className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              followRobot
                ? 'bg-blue-600 border-blue-600 text-white'
                : darkField
                ? 'bg-slate-900/90 border-slate-700 text-slate-200 hover:bg-slate-800'
                : 'bg-white/95 border-slate-200 text-slate-700 hover:bg-slate-50'
            }`}
          >
            <Crosshair className="w-3.5 h-3.5" aria-hidden="true" />
            <span>追従</span>
          </button>

          <button
            type="button"
            onClick={() => setShowTelemetry((v) => !v)}
            title="姿勢・車輪テレメトリの表示/非表示"
            className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              showTelemetry
                ? darkField
                  ? 'bg-slate-800 border-slate-600 text-white'
                  : 'bg-slate-900 border-slate-900 text-white'
                : darkField
                ? 'bg-slate-900/90 border-slate-700 text-slate-300'
                : 'bg-white/95 border-slate-200 text-slate-700'
            }`}
          >
            {showTelemetry ? <Eye className="w-3.5 h-3.5" /> : <EyeOff className="w-3.5 h-3.5" />}
            <span>テレメトリ</span>
          </button>

          <button
            type="button"
            onClick={() => setShowOverlay((v) => !v)}
            className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              showOverlay
                ? darkField
                  ? 'bg-slate-800 border-slate-600 text-white'
                  : 'bg-slate-900 border-slate-900 text-white'
                : darkField
                ? 'bg-slate-900/90 border-slate-700 text-slate-300'
                : 'bg-white/95 border-slate-200 text-slate-700'
            }`}
          >
            {showOverlay ? <Eye className="w-3.5 h-3.5" /> : <EyeOff className="w-3.5 h-3.5" />}
            <span>車輪・軸</span>
          </button>

          <button
            type="button"
            onClick={() => setShowTrails((v) => !v)}
            className={`px-2.5 py-1.5 rounded-lg border text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              showTrails
                ? darkField
                  ? 'bg-slate-800 border-slate-600 text-white'
                  : 'bg-slate-900 border-slate-900 text-white'
                : darkField
                ? 'bg-slate-900/90 border-slate-700 text-slate-300'
                : 'bg-white/95 border-slate-200 text-slate-700'
            }`}
          >
            軌跡
          </button>

          <button
            type="button"
            onClick={() => setShowHull((v) => !v)}
            className={`px-2.5 py-1.5 rounded-lg border text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              showHull
                ? darkField
                  ? 'bg-slate-800 border-slate-600 text-white'
                  : 'bg-slate-900 border-slate-900 text-white'
                : darkField
                ? 'bg-slate-900/90 border-slate-700 text-slate-300'
                : 'bg-white/95 border-slate-200 text-slate-700'
            }`}
          >
            外形凸包
          </button>

          <button
            type="button"
            onClick={() => {
              setPickStartMode(false);
              setPlaceObstacleMode(false);
              setMeasureMode(false);
              setMeasureStart(null);
              setWaypointMode(false);
              setPlaceSensorMode((v) => !v);
            }}
            title="ロボット上でドラッグまたは数値入力して4連ラインセンサの幅と配置を設定"
            className={`inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              placeSensorMode
                ? 'bg-emerald-600 border-emerald-600 text-white'
                : darkField
                ? 'bg-slate-900/90 border-slate-700 text-slate-200 hover:bg-slate-800'
                : 'bg-white/95 border-slate-200 text-slate-700 hover:bg-slate-50'
            }`}
          >
            <SlidersHorizontal className="w-3.5 h-3.5" aria-hidden="true" />
            <span>{placeSensorMode ? 'センサ配置中' : 'センサ配置'}</span>
          </button>

          <button
            type="button"
            onClick={() => {
              setPickStartMode(false);
              setPlaceObstacleMode(false);
              setPlaceSensorMode(false);
              setMeasureStart(null);
              setWaypointMode(false);
              setMeasureMode((v) => !v);
            }}
            className={`inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              measureMode
                ? 'bg-sky-600 border-sky-600 text-white'
                : darkField
                ? 'bg-slate-900/90 border-slate-700 text-slate-200 hover:bg-slate-800'
                : 'bg-white/95 border-slate-200 text-slate-700 hover:bg-slate-50'
            }`}
          >
            <Ruler className="w-3.5 h-3.5" aria-hidden="true" />
            <span>{measureMode ? (measureStart ? '終点をクリック' : '始点をクリック') : 'メジャー'}</span>
          </button>

          {measurements.length > 0 && (
            <button
              type="button"
              onClick={() => {
                setMeasurements([]);
                setMeasureStart(null);
              }}
              title="メジャー計測をクリア"
              className={`px-2 py-1.5 rounded-lg border text-[11px] font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                darkField
                  ? 'bg-slate-900/90 border-slate-700 text-slate-300 hover:bg-slate-800'
                  : 'bg-white/95 border-slate-200 text-slate-600 hover:bg-slate-50'
              }`}
            >
              計測クリア
            </button>
          )}

          <button
            type="button"
            onClick={() => {
              setPickStartMode(false);
              setPlaceObstacleMode(false);
              setMeasureMode(false);
              setMeasureStart(null);
              const next = !waypointMode;
              setWaypointMode(next);
              if (next) setShowRoutePanel(true);
            }}
            className={`inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              waypointMode
                ? 'bg-emerald-600 border-emerald-600 text-white'
                : waypoints.length > 0 || showRoutePanel
                ? 'bg-emerald-50 border-emerald-300 text-emerald-700 hover:bg-emerald-100'
                : darkField
                ? 'bg-slate-900/90 border-slate-700 text-slate-200 hover:bg-slate-800'
                : 'bg-white/95 border-slate-200 text-slate-700 hover:bg-slate-50'
            }`}
          >
            <Flag className="w-3.5 h-3.5" aria-hidden="true" />
            <span>
              {waypointMode
                ? 'クリックで点追加'
                : waypoints.length > 0
                ? `経路生成 (${waypoints.length})`
                : '経路生成'}
            </span>
          </button>

          <button
            type="button"
            onClick={() => {
              setPickStartMode(false);
              setPlaceSensorMode(false);
              setMeasureMode(false);
              setMeasureStart(null);
              setWaypointMode(false);
              setShowObjectList(false);
              setPlaceObstacleMode((v) => !v);
            }}
            title="コース上をクリックしてCAD/箱オブジェクトを配置（可動・固定を選択可）"
            className={`inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              placeObstacleMode
                ? 'bg-amber-600 border-amber-600 text-white'
                : darkField
                ? 'bg-slate-900/90 border-slate-700 text-slate-200 hover:bg-slate-800'
                : 'bg-white/95 border-slate-200 text-slate-700 hover:bg-slate-50'
            }`}
          >
            <PlusSquare className="w-3.5 h-3.5" aria-hidden="true" />
            <span>
              {placeObstacleMode
                ? '配置先をクリック'
                : obstacles.length > 0
                ? `オブジェクト (${obstacles.length})`
                : 'オブジェクト'}
            </span>
          </button>

          {obstacles.length > 0 && (
            <>
              <button
                type="button"
                onClick={() => {
                  setPlaceObstacleMode(false);
                  setPlaceSensorMode(false);
                  setShowRoutePanel(false);
                  setShowObjectList((v) => !v);
                }}
                title="配置済みオブジェクトの一覧・可動/固定切替"
                className={`px-2 py-1.5 rounded-lg border text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  showObjectList
                    ? 'bg-sky-600 border-sky-600 text-white'
                    : darkField
                    ? 'bg-slate-900/90 border-slate-700 text-slate-200 hover:bg-slate-800'
                    : 'bg-white/95 border-slate-200 text-slate-700 hover:bg-slate-50'
                }`}
              >
                一覧
              </button>
              <button
                type="button"
                onClick={() => {
                  setShowObjectList(false);
                  onClearObstacles();
                }}
                title="オブジェクトをすべて削除"
                className={`inline-flex items-center gap-1 px-2 py-1.5 rounded-lg border text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  darkField
                    ? 'bg-slate-900/90 border-slate-700 text-red-400 hover:bg-slate-800'
                    : 'bg-white/95 border-slate-200 text-red-600 hover:bg-red-50'
                }`}
              >
                <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
              </button>
            </>
          )}

          <button
            type="button"
            onClick={fitCourseToViewport}
            title="コース全体を表示"
            className={`inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              darkField
                ? 'bg-slate-900/90 border-slate-700 text-slate-200 hover:bg-slate-800'
                : 'bg-white/95 border-slate-200 text-slate-700 hover:bg-slate-50'
            }`}
          >
            <span className="font-mono tabular-nums">{zoomDisplay}%</span>
          </button>

          <button
            type="button"
            onClick={() => setDarkField((v) => !v)}
            title="グリッド背景テーマ切替"
            className={`p-1.5 rounded-lg border transition-colors cursor-pointer ${
              darkField
                ? 'bg-slate-900/90 border-slate-700 text-amber-300 hover:bg-slate-800'
                : 'bg-white/95 border-slate-200 text-slate-700 hover:bg-slate-50'
            }`}
          >
            {darkField ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
          </button>
        </div>

        {/* Waypoint Route Generator Floating Window */}
        <FloatingWindow
          open={showRoutePanel}
          title="目標座標・自動経路生成"
          icon={<Flag className="w-3.5 h-3.5 text-emerald-600" aria-hidden="true" />}
          onClose={() => {
            setShowRoutePanel(false);
            setWaypointMode(false);
          }}
          boundsMode="container"
          containerRef={containerRef}
          anchor="top-right"
          offsetX={12}
          offsetY={56}
          initialWidth={340}
          minWidth={260}
          minHeight={200}
          dark={darkField}
          bodyClassName="p-3 space-y-2.5 text-xs"
          headerExtra={
            <button
              type="button"
              onClick={() => {
                const last = waypoints[waypoints.length - 1];
                setWaypoints((prev) => [
                  ...prev,
                  {
                    id: `wp-${Date.now()}-${prev.length}`,
                    xMm: last ? last.xMm + 200 : Math.round(simState.pose.xMm + 200),
                    yMm: last ? last.yMm : Math.round(simState.pose.yMm + 200),
                    targetHeadingDeg: null,
                  },
                ]);
              }}
              title="座標を数値で追加"
              className="ml-1 inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded border border-slate-200 bg-white hover:bg-slate-100 text-[10px] font-semibold text-slate-700 cursor-pointer"
            >
              <Plus className="w-3 h-3" aria-hidden="true" />
              <span>点追加</span>
            </button>
          }
        >

            {/* Mode Toggle: Line-Trace Shortest Path vs Direct Straight */}
            <div className="grid grid-cols-2 gap-1 p-0.5 rounded-lg bg-slate-100 border border-slate-200">
              <button
                type="button"
                disabled={!hasLineNetwork}
                onClick={() => setRouteMode('line_trace')}
                title={
                  hasLineNetwork
                    ? '黒線の交差点をクリックして最短ライントレース経路を生成'
                    : '黒線コース画像が選択されていません'
                }
                className={`py-1 px-1.5 rounded-md text-[11px] font-semibold transition-colors cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed ${
                  effectiveRouteMode === 'line_trace'
                    ? 'bg-emerald-600 text-white shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                ライン最短 (tline/line)
              </button>
              <button
                type="button"
                onClick={() => setRouteMode('direct')}
                className={`py-1 px-1.5 rounded-md text-[11px] font-semibold transition-colors cursor-pointer ${
                  effectiveRouteMode === 'direct'
                    ? 'bg-slate-800 text-white shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                直線移動 (tank/spin)
              </button>
            </div>

            <div
              className={`flex items-center justify-between px-2 py-1 rounded-md border text-[10px] font-mono tabular-nums ${
                darkField
                  ? 'bg-emerald-950/40 border-emerald-800/70 text-emerald-300'
                  : 'bg-emerald-50/80 border-emerald-200 text-emerald-800'
              }`}
            >
              <span>現在位置から下段に追記</span>
              <span>
                X:{Math.round(simState.pose.xMm)} Y:{Math.round(simState.pose.yMm)}{' '}
                {(() => {
                  const d = Math.round(wrapDeg((simState.pose.thetaRad * 180) / Math.PI));
                  return `${d > 0 ? '+' : ''}${d}°`;
                })()}
              </span>
            </div>

            {waypoints.length === 0 ? (
              <div className="py-2 text-[11px] text-slate-500 leading-relaxed">
                {effectiveRouteMode === 'line_trace'
                  ? 'コース上の黒線・交差点（青/緑の丸）をクリックして目標ポイントを打つか、「+ 点追加」で座標を入力してください。'
                  : 'コース上をクリックして目標ポイントを打つか、右上の「+ 点追加」で座標を入力してください。'}
              </div>
            ) : (
              <div className="max-h-36 overflow-y-auto space-y-1.5 pr-0.5">
                {waypoints.map((wp, idx) => (
                  <div
                    key={wp.id}
                    className={`flex items-center gap-1.5 px-2 py-1 rounded-lg border text-[11px] font-mono tabular-nums ${
                      darkField
                        ? 'bg-slate-800/70 border-slate-700'
                        : 'bg-slate-50 border-slate-200'
                    }`}
                  >
                    <span
                      className={`w-4 h-4 shrink-0 rounded-full text-[10px] font-bold flex items-center justify-center text-white ${
                        idx === waypoints.length - 1 ? 'bg-emerald-600' : 'bg-emerald-500'
                      }`}
                    >
                      {idx + 1}
                    </span>
                    <span className="text-slate-400">X</span>
                    <input
                      type="number"
                      step={1}
                      value={wp.xMm}
                      onChange={(e) => {
                        const val = Number(e.target.value) || 0;
                        setWaypoints((prev) =>
                          prev.map((item) => (item.id === wp.id ? { ...item, xMm: val } : item))
                        );
                      }}
                      className="w-[62px] px-1 py-0.5 rounded border border-slate-200 bg-white text-right text-slate-900"
                    />
                    <span className="text-slate-400">Y</span>
                    <input
                      type="number"
                      step={1}
                      value={wp.yMm}
                      onChange={(e) => {
                        const val = Number(e.target.value) || 0;
                        setWaypoints((prev) =>
                          prev.map((item) => (item.id === wp.id ? { ...item, yMm: val } : item))
                        );
                      }}
                      className="w-[62px] px-1 py-0.5 rounded border border-slate-200 bg-white text-right text-slate-900"
                    />
                    <span className="text-slate-400 text-[10px]">mm</span>
                    <button
                      type="button"
                      onClick={() =>
                        setWaypoints((prev) => prev.filter((item) => item.id !== wp.id))
                      }
                      aria-label={`目標点 ${idx + 1} を削除`}
                      className="ml-auto p-0.5 text-slate-400 hover:text-red-600 cursor-pointer"
                    >
                      <X className="w-3 h-3" aria-hidden="true" />
                    </button>
                  </div>
                ))}
              </div>
            )}

            {/* Final Heading Spec */}
            <div className="pt-1.5 border-t border-slate-200/70 space-y-1.5">
              <div className="flex items-center justify-between">
                <label className="inline-flex items-center gap-1.5 text-[11px] font-semibold cursor-pointer">
                  <input
                    type="checkbox"
                    checked={finalHeadingEnabled}
                    onChange={(e) => setFinalHeadingEnabled(e.target.checked)}
                    className="accent-emerald-600 cursor-pointer"
                  />
                  <span>最終的な向き (+右/-左)</span>
                </label>

                {finalHeadingEnabled && (
                  <div className="flex items-center gap-1 font-mono tabular-nums">
                    <input
                      type="number"
                      min={-180}
                      max={180}
                      step={1}
                      value={finalHeadingDeg}
                      onChange={(e) => {
                        const v = Math.max(-180, Math.min(180, Number(e.target.value) || 0));
                        setFinalHeadingDeg(v);
                      }}
                      className="w-16 px-1.5 py-0.5 rounded border border-slate-200 bg-white text-right text-slate-900"
                    />
                    <span className="text-slate-400">°</span>
                  </div>
                )}
              </div>

              {finalHeadingEnabled && (
                <div className="grid grid-cols-4 gap-1">
                  {[
                    { deg: 0, label: '0° 上' },
                    { deg: 90, label: '+90° 右' },
                    { deg: 180, label: '180° 下' },
                    { deg: -90, label: '-90° 左' },
                  ].map((opt) => (
                    <button
                      key={opt.deg}
                      type="button"
                      onClick={() => setFinalHeadingDeg(opt.deg)}
                      className={`py-0.5 rounded border text-[10px] font-mono cursor-pointer ${
                        finalHeadingDeg === opt.deg
                          ? 'bg-emerald-600 border-emerald-600 text-white font-semibold'
                          : 'bg-slate-50 border-slate-200 text-slate-700 hover:bg-slate-100'
                      }`}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>
              )}

              <div className="grid grid-cols-2 gap-2 pt-0.5 text-[11px]">
                <label className="flex items-center justify-between gap-1">
                  <span className="text-slate-500">直進速度</span>
                  <div className="flex items-center gap-0.5 font-mono tabular-nums">
                    <input
                      type="number"
                      min={10}
                      max={100}
                      step={5}
                      value={routeDriveSpeed}
                      onChange={(e) =>
                        setRouteDriveSpeed(Math.max(10, Math.min(100, Number(e.target.value) || 70)))
                      }
                      className="w-12 px-1 py-0.5 rounded border border-slate-200 bg-white text-right text-slate-900"
                    />
                    <span className="text-slate-400">%</span>
                  </div>
                </label>

                <label className="flex items-center justify-between gap-1">
                  <span className="text-slate-500">旋回パワー</span>
                  <div className="flex items-center gap-0.5 font-mono tabular-nums">
                    <input
                      type="number"
                      min={10}
                      max={100}
                      step={5}
                      value={routeTurnPower}
                      onChange={(e) =>
                        setRouteTurnPower(Math.max(10, Math.min(100, Number(e.target.value) || 55)))
                      }
                      className="w-12 px-1 py-0.5 rounded border border-slate-200 bg-white text-right text-slate-900"
                    />
                    <span className="text-slate-400">%</span>
                  </div>
                </label>
              </div>

              {effectiveRouteMode === 'line_trace' && (
                <label className="flex items-center justify-between gap-2 pt-0.5 text-[11px]">
                  <span
                    className="text-slate-600"
                    title="tline(mm, speed) の mm = センサ中心から次の交差点までの距離 − 指定mm"
                  >
                    tline 手前マージン (指定mm)
                  </span>
                  <div className="flex items-center gap-1 font-mono tabular-nums">
                    <input
                      type="number"
                      min={0}
                      max={400}
                      step={1}
                      value={tlineMarginMm}
                      onChange={(e) =>
                        setTlineMarginMm(Math.max(0, Math.min(400, Number(e.target.value) || 0)))
                      }
                      className="w-14 px-1 py-0.5 rounded border border-slate-200 bg-white text-right text-slate-900"
                    />
                    <span className="text-slate-400">mm</span>
                  </div>
                </label>
              )}
            </div>

            {routePreview.warning && (
              <div className="px-2 py-1 rounded border border-amber-300 bg-amber-50 text-amber-800 text-[10px]">
                {routePreview.warning}
              </div>
            )}

            {waypoints.length > 0 && routePreview.lines.length > 0 && (
              <pre
                className={`max-h-20 overflow-y-auto rounded-md border px-2 py-1 text-[10px] font-mono leading-snug ${
                  darkField
                    ? 'bg-slate-950/70 border-slate-700 text-emerald-300'
                    : 'bg-slate-50 border-slate-200 text-slate-700'
                }`}
              >
                {routePreview.lines.join('\n')}
              </pre>
            )}

            {/* Summary & Generate Actions */}
            <div className="pt-1.5 border-t border-slate-200/70 space-y-2">
              <div className="flex items-center justify-between text-[10px] font-mono tabular-nums text-slate-500">
                <span>総移動距離: {routePreview.totalDistanceMm.toFixed(1)} mm</span>
                <span>{routePreview.stepCount} コマンド</span>
              </div>

              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  disabled={waypoints.length === 0 || routePreview.lines.length === 0}
                  onClick={() => {
                    setWaypointMode(false);
                    onAppendGeneratedRoute(
                      resolvedWaypoints,
                      {
                        driveSpeed: routeDriveSpeed,
                        turnPower: routeTurnPower,
                        mode: effectiveRouteMode,
                        tlineMarginMm,
                      },
                      false
                    );
                  }}
                  className="flex-1 py-1.5 px-2 rounded-lg border border-emerald-600 text-emerald-700 bg-emerald-50 hover:bg-emerald-100 text-[11px] font-semibold disabled:opacity-40 cursor-pointer"
                >
                  プログラムに追記
                </button>
                <button
                  type="button"
                  disabled={waypoints.length === 0 || routePreview.lines.length === 0}
                  onClick={() => {
                    setWaypointMode(false);
                    onAppendGeneratedRoute(
                      resolvedWaypoints,
                      {
                        driveSpeed: routeDriveSpeed,
                        turnPower: routeTurnPower,
                        mode: effectiveRouteMode,
                        tlineMarginMm,
                      },
                      true
                    );
                  }}
                  className="flex-1 inline-flex items-center justify-center gap-1 py-1.5 px-2 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-[11px] font-semibold disabled:opacity-40 cursor-pointer"
                >
                  <Play className="w-3 h-3" aria-hidden="true" />
                  <span>追記して実行</span>
                </button>
                {waypoints.length > 0 && (
                  <button
                    type="button"
                    onClick={() => setWaypoints([])}
                    title="目標点をすべてクリア"
                    className="p-1.5 rounded-lg border border-slate-200 text-slate-500 hover:text-red-600 hover:bg-red-50 cursor-pointer"
                  >
                    <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                  </button>
                )}
              </div>
            </div>
        </FloatingWindow>

        {/* Sensor Placement & Width Floating Window */}
        <FloatingWindow
          open={placeSensorMode}
          title="4連センサ配置"
          icon={<SlidersHorizontal className="w-3.5 h-3.5 text-emerald-600" aria-hidden="true" />}
          onClose={() => setPlaceSensorMode(false)}
          boundsMode="container"
          containerRef={containerRef}
          anchor="top-right"
          offsetX={12}
          offsetY={56}
          initialWidth={300}
          minWidth={240}
          minHeight={180}
          dark={darkField}
          bodyClassName="p-3 space-y-2 text-xs"
        >

            <div className="text-[11px] text-slate-500">
              ロボット上のセンサバーをクリック／ドラッグして場所を移動できます。
            </div>

            <div className="grid grid-cols-2 gap-2 text-[11px] font-mono tabular-nums">
              <label className="space-y-0.5">
                <span className="font-sans text-slate-500">前後 Y (mm)</span>
                <input
                  type="number"
                  step={0.5}
                  min={-250}
                  max={250}
                  value={lineSensors.yMm}
                  onChange={(e) =>
                    onUpdateLineSensors({
                      ...lineSensors,
                      yMm: Math.max(-250, Math.min(250, Number(e.target.value) || 0)),
                    })
                  }
                  className="w-full px-2 py-1 rounded border border-slate-200 bg-white text-right text-slate-900"
                />
              </label>

              <label className="space-y-0.5">
                <span className="font-sans text-slate-500">左右 X (mm)</span>
                <input
                  type="number"
                  step={0.5}
                  min={-150}
                  max={150}
                  value={lineSensors.centerXMm}
                  onChange={(e) =>
                    onUpdateLineSensors({
                      ...lineSensors,
                      centerXMm: Math.max(-150, Math.min(150, Number(e.target.value) || 0)),
                    })
                  }
                  className="w-full px-2 py-1 rounded border border-slate-200 bg-white text-right text-slate-900"
                />
              </label>

              <label className="space-y-0.5">
                <span className="font-sans text-slate-500">L-R 幅 (mm)</span>
                <input
                  type="number"
                  step={0.5}
                  min={6}
                  max={200}
                  value={lineSensors.innerSpacingMm}
                  onChange={(e) => {
                    const v = Math.max(6, Math.min(200, Number(e.target.value) || 6));
                    onUpdateLineSensors({
                      ...lineSensors,
                      innerSpacingMm: v,
                      outerSpacingMm: Math.max(v + 6, lineSensors.outerSpacingMm),
                    });
                  }}
                  className="w-full px-2 py-1 rounded border border-slate-200 bg-white text-right text-slate-900"
                />
              </label>

              <label className="space-y-0.5">
                <span className="font-sans text-slate-500">END全幅 (mm)</span>
                <input
                  type="number"
                  step={0.5}
                  min={12}
                  max={300}
                  value={lineSensors.outerSpacingMm}
                  onChange={(e) => {
                    const v = Math.max(12, Math.min(300, Number(e.target.value) || 12));
                    onUpdateLineSensors({
                      ...lineSensors,
                      outerSpacingMm: Math.max(lineSensors.innerSpacingMm + 6, v),
                    });
                  }}
                  className="w-full px-2 py-1 rounded border border-slate-200 bg-white text-right text-slate-900"
                />
              </label>

              <label className="space-y-0.5">
                <span className="font-sans text-slate-500">両端前出し (mm)</span>
                <input
                  type="number"
                  step={0.5}
                  min={-60}
                  max={120}
                  value={lineSensors.endForwardOffsetMm ?? 0}
                  onChange={(e) =>
                    onUpdateLineSensors({
                      ...lineSensors,
                      endForwardOffsetMm: Math.max(-60, Math.min(120, Number(e.target.value) || 0)),
                    })
                  }
                  className="w-full px-2 py-1 rounded border border-slate-200 bg-white text-right text-slate-900"
                />
              </label>

              <label className="space-y-0.5">
                <span className="font-sans text-slate-500">tline停止閾値 (≥)</span>
                <input
                  type="number"
                  step={1}
                  min={1}
                  max={1023}
                  value={lineSensors.tlineStopThreshold ?? DEFAULT_TLINE_STOP_THRESHOLD}
                  onChange={(e) =>
                    onUpdateLineSensors({
                      ...lineSensors,
                      tlineStopThreshold: Math.max(
                        1,
                        Math.min(1023, Math.round(Number(e.target.value) || DEFAULT_TLINE_STOP_THRESHOLD))
                      ),
                    })
                  }
                  className="w-full px-2 py-1 rounded border border-slate-200 bg-white text-right text-slate-900"
                />
              </label>
            </div>

            <div className="flex items-center gap-1.5 pt-0.5">
              <button
                type="button"
                onClick={() =>
                  onUpdateLineSensors({
                    ...lineSensors,
                    centerXMm: 0,
                  })
                }
                className="flex-1 py-1 px-1.5 rounded border border-slate-200 bg-slate-50 hover:bg-slate-100 text-[10px] font-medium text-slate-700 cursor-pointer"
              >
                中央(X=0)
              </button>
              <button
                type="button"
                onClick={() => {
                  const evenInner = Math.max(6, Math.round((lineSensors.outerSpacingMm / 3) * 2) / 2);
                  onUpdateLineSensors({
                    ...lineSensors,
                    innerSpacingMm: evenInner,
                    outerSpacingMm: Math.max(evenInner + 6, lineSensors.outerSpacingMm),
                  });
                }}
                className="flex-1 py-1 px-1.5 rounded border border-slate-200 bg-slate-50 hover:bg-slate-100 text-[10px] font-medium text-slate-700 cursor-pointer"
              >
                等間隔
              </button>
              <button
                type="button"
                onClick={() =>
                  onUpdateLineSensors({
                    ...lineSensors,
                    endForwardOffsetMm: 0,
                  })
                }
                className="flex-1 py-1 px-1.5 rounded border border-slate-200 bg-slate-50 hover:bg-slate-100 text-[10px] font-medium text-slate-700 cursor-pointer"
              >
                横一列(0)
              </button>
            </div>
        </FloatingWindow>

        {/* Bottom-Left Active Measurement Detail (above scale bar) */}
        {(measureStart && cursorWorldMm) || measurements.length > 0 ? (() => {
          const activeSeg =
            measureStart && cursorWorldMm
              ? { a: measureStart, b: cursorWorldMm }
              : measurements[measurements.length - 1];
          const dx = activeSeg.b.x - activeSeg.a.x;
          const dy = activeSeg.b.y - activeSeg.a.y;
          const dist = Math.hypot(dx, dy);
          const ang = (Math.atan2(dx, dy) * 180) / Math.PI;
          return (
            <div
              className={`pointer-events-none absolute bottom-11 left-3 rounded-lg border px-3 py-1.5 text-[11px] font-mono tabular-nums ${
                darkField
                  ? 'bg-slate-900/92 border-slate-700 text-slate-100'
                  : 'bg-white/95 border-slate-200 text-slate-800'
              }`}
            >
              メジャー: <span className="font-bold text-blue-600">{dist.toFixed(1)} mm</span> · ΔX{' '}
              {dx >= 0 ? '+' : ''}
              {dx.toFixed(1)} · ΔY {dy >= 0 ? '+' : ''}
              {dy.toFixed(1)} · 方位 {ang >= 0 ? '+' : ''}
              {ang.toFixed(1)}°
            </div>
          );
        })() : null}

        {/* Bottom-Right Quick Manual Jog Pad & Cursor Coordinates */}
        <div className="absolute bottom-3 right-3 flex flex-col items-end gap-2">
          {cursorWorldMm && (
            <div
              className={`px-2.5 py-1 rounded border font-mono text-[11px] tabular-nums ${
                darkField
                  ? 'bg-slate-900/90 border-slate-700 text-slate-300'
                  : 'bg-white/90 border-slate-200 text-slate-600'
              }`}
            >
              カーソル: X {cursorWorldMm.x.toFixed(0)} mm · Y {cursorWorldMm.y.toFixed(0)} mm
            </div>
          )}

          <div
            className={`rounded-lg border p-2 ${
              darkField ? 'bg-slate-900/92 border-slate-700' : 'bg-white/95 border-slate-200'
            }`}
          >
            <div className="text-[10px] font-medium text-slate-400 text-center mb-1.5">
              手動ジョグ (WASD / 矢印)
            </div>
            <div className="grid grid-cols-3 gap-1 w-[132px]">
              <div />
              <button
                type="button"
                onMouseDown={() => onManualJog(65, 0)}
                onMouseUp={() => onManualJog(0, 0)}
                onMouseLeave={() => onManualJog(0, 0)}
                onTouchStart={() => onManualJog(65, 0)}
                onTouchEnd={() => onManualJog(0, 0)}
                className="h-9 rounded bg-slate-100 hover:bg-blue-50 active:bg-blue-600 active:text-white text-slate-800 text-xs font-semibold border border-slate-200 cursor-pointer"
              >
                前進
              </button>
              <div />
              <button
                type="button"
                onMouseDown={() => onManualJog(0, -55)}
                onMouseUp={() => onManualJog(0, 0)}
                onMouseLeave={() => onManualJog(0, 0)}
                onTouchStart={() => onManualJog(0, -55)}
                onTouchEnd={() => onManualJog(0, 0)}
                className="h-9 rounded bg-slate-100 hover:bg-blue-50 active:bg-blue-600 active:text-white text-slate-800 text-xs font-semibold border border-slate-200 cursor-pointer"
              >
                左(-)
              </button>
              <button
                type="button"
                onMouseDown={() => onManualJog(-55, 0)}
                onMouseUp={() => onManualJog(0, 0)}
                onMouseLeave={() => onManualJog(0, 0)}
                onTouchStart={() => onManualJog(-55, 0)}
                onTouchEnd={() => onManualJog(0, 0)}
                className="h-9 rounded bg-slate-100 hover:bg-blue-50 active:bg-blue-600 active:text-white text-slate-800 text-xs font-semibold border border-slate-200 cursor-pointer"
              >
                後退
              </button>
              <button
                type="button"
                onMouseDown={() => onManualJog(0, 55)}
                onMouseUp={() => onManualJog(0, 0)}
                onMouseLeave={() => onManualJog(0, 0)}
                onTouchStart={() => onManualJog(0, 55)}
                onTouchEnd={() => onManualJog(0, 0)}
                className="h-9 rounded bg-slate-100 hover:bg-blue-50 active:bg-blue-600 active:text-white text-slate-800 text-xs font-semibold border border-slate-200 cursor-pointer"
              >
                右(+)
              </button>
            </div>
          </div>
        </div>

        {/* Drag & Drop CAD Overlay */}
        {isDraggingFile && (
          <div className="absolute inset-0 bg-blue-600/12 border-2 border-dashed border-blue-600 flex items-center justify-center z-20 pointer-events-none">
            <div className="bg-white border border-blue-200 rounded-xl px-6 py-4 text-center shadow-sm">
              <div className="text-sm font-bold text-slate-900">
                CADファイルをドロップして上面2D図を生成
              </div>
              <div className="text-xs text-slate-500 mt-1">
                STEP (.stp/.step) · IGES (.igs/.iges) · STL (.stl) · OBJ (.obj) · BREP
              </div>
            </div>
          </div>
        )}

        {/* Loading Indicator while OpenCASCADE WASM parses STEP/IGES */}
        {isParsingCad && (
          <div className="absolute inset-0 bg-slate-900/25 flex items-center justify-center z-30">
            <div className="bg-white border border-slate-200 rounded-xl px-5 py-4 flex items-center gap-3 shadow-sm">
              <RotateCcw className="w-4 h-4 text-blue-600 animate-spin" />
              <div>
                <div className="text-xs font-bold text-slate-900">
                  CADジオメトリ解析・上面図生成中...
                </div>
                <div className="text-[11px] text-slate-500">
                  WebAssembly (OpenCASCADE) + GPU投影
                </div>
              </div>
            </div>
          </div>
        )}
        {/* Placed Objects Manager Floating Window */}
        <FloatingWindow
          open={showObjectList && obstacles.length > 0}
          title={`配置済みオブジェクト (${obstacles.length})`}
          onClose={() => setShowObjectList(false)}
          boundsMode="container"
          containerRef={containerRef}
          anchor="top-right"
          offsetX={12}
          offsetY={56}
          initialWidth={310}
          minWidth={230}
          minHeight={150}
          dark={darkField}
          bodyClassName="p-3 space-y-2 text-xs"
        >
            <div className="space-y-1.5">
              {obstacles.map((obs) => {
                const dyn = simState.objectStates?.[obs.id];
                const ox = Math.round(dyn ? dyn.xMm : obs.xMm);
                const oy = Math.round(dyn ? dyn.yMm : obs.yMm);
                return (
                  <div
                    key={obs.id}
                    className={`flex items-center justify-between gap-2 rounded-lg border px-2 py-1.5 ${
                      darkField ? 'border-slate-700 bg-slate-800/70' : 'border-slate-200 bg-slate-50'
                    }`}
                  >
                    <div className="min-w-0">
                      <div className="font-semibold truncate text-[11px]">{obs.label}</div>
                      <div className="font-mono text-[10px] text-slate-500 tabular-nums">
                        ({ox}, {oy}) · {Math.round(obs.widthMm)}×{Math.round(obs.heightMm)}mm
                        {obs.cadName ? ' · CAD' : ''}
                      </div>
                    </div>
                    <div className="flex items-center gap-1 shrink-0">
                      <button
                        type="button"
                        onClick={() => onToggleObstacleMovable(obs.id)}
                        title="可動 / 固定を切り替え"
                        className={`inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded border text-[10px] font-semibold cursor-pointer ${
                          obs.movable
                            ? 'bg-sky-50 border-sky-300 text-sky-700 hover:bg-sky-100'
                            : 'bg-red-50 border-red-300 text-red-700 hover:bg-red-100'
                        }`}
                      >
                        {obs.movable ? (
                          <Move className="w-2.5 h-2.5" aria-hidden="true" />
                        ) : (
                          <Lock className="w-2.5 h-2.5" aria-hidden="true" />
                        )}
                        <span>{obs.movable ? '可動' : '固定'}</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => onRemoveObstacle(obs.id)}
                        aria-label="削除"
                        className="p-1 rounded text-slate-400 hover:text-red-600 cursor-pointer"
                      >
                        <X className="w-3 h-3" aria-hidden="true" />
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
        </FloatingWindow>

        {/* Object Placement & CAD Upload Popup Modal */}
        <ObjectPlacementModal
          open={pendingObstaclePoint !== null}
          initialPoint={pendingObstaclePoint}
          template={objectTemplate}
          cadAssets={objectCadAssets}
          objectIndex={obstacles.length + 1}
          onAddCadAsset={(asset) => setObjectCadAssets((prev) => [asset, ...prev])}
          onUpdateCadAsset={(updated) =>
            setObjectCadAssets((prev) =>
              prev.map((a) => (a.id === updated.id ? updated : a))
            )
          }
          onClose={() => setPendingObstaclePoint(null)}
          onConfirm={(obstacle, nextTemplate) => {
            setObjectTemplate(nextTemplate);
            onAddObstacle(obstacle);
            setPendingObstaclePoint(null);
          }}
        />
      </div>
    </div>
  );
};
