import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  CadMesh,
  CourseConfig,
  LineSensorConfig,
  ObstacleBox,
  ProjectionSettings,
  RobotParameters,
  RobotPose,
  RouteWaypoint,
  StartPoseOffset,
  TopDownProjection,
} from './types/robot';
import { PRESET_ROBOTS, exportMeshToBinarySTL } from './cad/sampleMeshes';
import { parseCadFile } from './cad/cadParser';
import { projectCadTopDown } from './cad/topDownProjector';
import { DEFAULT_SCRIPT, compileRobotScript } from './sim/scriptParser';
import {
  appendGeneratedLinesToScript,
  appendRouteCommandsToScript,
} from './sim/routeGenerator';
import { extractLineGraph, generateLineTraceRoute } from './sim/lineGraphPlanner';
import {
  DEFAULT_LINE_SENSOR_CONFIG,
  LineMatSampler,
} from './sim/lineSensorSampler';
import {
  COURSE_PRESETS,
  CoursePresetInfo,
  DEFAULT_WRO_HEIGHT_MM,
  DEFAULT_WRO_WIDTH_MM,
  getCoursePreset,
  loadCoursePresetsFromManifest,
} from './sim/courses';
import {
  LineSimulationContext,
  ManualTurnMode,
  SimulationState,
  createInitialSimState,
  sampleLineSensorsForPose,
  stepCommandSimulation,
  stepManualTeleop,
} from './sim/kinematics';
import { PanelLeftOpen } from 'lucide-react';
import { TopBar } from './components/TopBar';
import { ControlPanel } from './components/ControlPanel';
import { SimulationCanvas } from './components/SimulationCanvas';
import { TechSpecModal } from './components/TechSpecModal';
import { SettingsModal, SettingsTab } from './components/SettingsModal';
import { PlaybackTransportBar } from './components/PlaybackTransportBar';

export default function App() {
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const defaultPreset = PRESET_ROBOTS[0];
  const initialCoursePreset = getCoursePreset('wro2026_senior');

  const [mesh, setMesh] = useState<CadMesh>(() => defaultPreset.buildMesh());
  const [isParsingCad, setIsParsingCad] = useState(false);
  const [cadError, setCadError] = useState<string | null>(null);

  const [projectionSettings, setProjectionSettings] = useState<ProjectionSettings>({
    upAxis: 'z',
    yawDeg: 0,
    unit: 'mm',
    style: 'shaded',
    resolution: 512,
  });

  const [projection, setProjection] = useState<TopDownProjection | null>(null);

  const [params, setParams] = useState<RobotParameters>({
    trackWidthMm: 158,
    tireDiameterMm: 62.4,
    tireWidthMm: 26,
    speedCalibrationMode: 'mm_s',
    maxWheelSpeedMmS: 420,
    maxWheelRpm: 120,
    axleOffsetMm: 19.6,
    linearScale: 1.0,
    angularScale: 1.0,
    motionProfile: 's_curve',
    maxAccelMmS2: 900,
  });

  const [lineSensors, setLineSensors] = useState<LineSensorConfig>(DEFAULT_LINE_SENSOR_CONFIG);
  const [matSampler, setMatSampler] = useState<LineMatSampler | null>(null);
  const lineGraph = useMemo(() => (matSampler ? extractLineGraph(matSampler) : null), [matSampler]);

  const lineCtx = useMemo<LineSimulationContext>(
    () => ({ sensors: lineSensors, sampler: matSampler }),
    [lineSensors, matSampler]
  );
  const lineCtxRef = useRef<LineSimulationContext>(lineCtx);
  lineCtxRef.current = lineCtx;

  const [coursePresets, setCoursePresets] = useState<CoursePresetInfo[]>(COURSE_PRESETS);

  const [course, setCourse] = useState<CourseConfig>({
    presetId: initialCoursePreset.id,
    widthMm: DEFAULT_WRO_WIDTH_MM,
    heightMm: DEFAULT_WRO_HEIGHT_MM,
    opacity: 0.96,
    showGridOverMat: true,
    wallCollisionEnabled: true,
  });

  const [baseStartPose, setBaseStartPose] = useState<RobotPose>(initialCoursePreset.defaultStartPose);
  const [startOffset, setStartOffset] = useState<StartPoseOffset>({
    dxMm: 0,
    dyMm: 0,
    dThetaDeg: 0,
  });

  const startPose = useMemo<RobotPose>(
    () => ({
      xMm: baseStartPose.xMm + startOffset.dxMm,
      yMm: baseStartPose.yMm + startOffset.dyMm,
      thetaRad: baseStartPose.thetaRad + (startOffset.dThetaDeg * Math.PI) / 180,
    }),
    [baseStartPose, startOffset]
  );

  const trackWidthRef = useRef(params.trackWidthMm);
  trackWidthRef.current = params.trackWidthMm;
  const startOffsetRef = useRef(startOffset);
  startOffsetRef.current = startOffset;
  const obstaclesRef = useRef<ObstacleBox[]>([]);

  useEffect(() => {
    let active = true;
    loadCoursePresetsFromManifest().then((loaded) => {
      if (!active) return;
      setCoursePresets(loaded);
      setCourse((prev) => {
        const matched = loaded.find((c) => c.id === prev.presetId);
        if (matched) return prev;
        const first = loaded[0];
        if (!first) return prev;
        const off = startOffsetRef.current;
        const eff: RobotPose = {
          xMm: first.defaultStartPose.xMm + off.dxMm,
          yMm: first.defaultStartPose.yMm + off.dyMm,
          thetaRad: first.defaultStartPose.thetaRad + (off.dThetaDeg * Math.PI) / 180,
        };
        setBaseStartPose(first.defaultStartPose);
        setSimState(
          createInitialSimState(
            trackWidthRef.current,
            eff,
            lineCtxRef.current,
            obstaclesRef.current
          )
        );
        return {
          ...prev,
          presetId: first.id,
          widthMm: first.defaultWidthMm,
          heightMm: first.defaultHeightMm,
        };
      });
    });
    return () => {
      active = false;
    };
  }, []);

  const [script, setScript] = useState<string>(DEFAULT_SCRIPT);
  const [focusProgramSignal, setFocusProgramSignal] = useState(0);
  const parsedScript = useMemo(() => compileRobotScript(script), [script]);

  const [simState, setSimState] = useState<SimulationState>(() =>
    createInitialSimState(158, initialCoursePreset.defaultStartPose)
  );
  const [isPlaying, setIsPlaying] = useState(false);
  const [playbackSpeed, setPlaybackSpeed] = useState(1);

  // Refresh live line sensor readings immediately whenever sensor bar placement or course image updates
  useEffect(() => {
    setSimState((prev) => ({
      ...prev,
      lineReadings: sampleLineSensorsForPose(prev.pose, lineCtx),
    }));
  }, [lineCtx]);

  // Real-time manual control state
  const [manualLinearPct, setManualLinearPct] = useState(0);
  const [manualAngularPct, setManualAngularPct] = useState(0);
  const [manualTurnMode, setManualTurnMode] = useState<ManualTurnMode>('spin');
  const keysPressedRef = useRef<Set<string>>(new Set());

  const [obstacles, setObstacles] = useState<ObstacleBox[]>([]);
  obstaclesRef.current = obstacles;
  const collisionEnv = useMemo(
    () => ({ course, obstacles, projection }),
    [course, obstacles, projection]
  );
  const [techModal, setTechModal] = useState<{ open: boolean; tab: 'language' | 'api' }>({
    open: false,
    tab: 'language',
  });
  const [settingsModal, setSettingsModal] = useState<{ open: boolean; tab: SettingsTab }>({
    open: false,
    tab: 'tuning',
  });
  const [isLeftPanelOpen, setIsLeftPanelOpen] = useState(true);

  useEffect(() => {
    if (focusProgramSignal > 0) {
      setIsLeftPanelOpen(true);
    }
  }, [focusProgramSignal]);

  // Project CAD mesh to top-down 2D whenever mesh or projection settings change
  useEffect(() => {
    if (!mesh) return;
    try {
      const res = projectCadTopDown(mesh, projectionSettings);
      setProjection(res);
    } catch (err) {
      setCadError(err instanceof Error ? err.message : '2D投影に失敗しました。');
    }
  }, [mesh, projectionSettings]);

  const handleFileUpload = useCallback(async (file: File) => {
    setCadError(null);
    setIsParsingCad(true);
    setIsPlaying(false);
    try {
      const parsed = await parseCadFile(file);
      const proj = projectCadTopDown(parsed, projectionSettings);
      setMesh(parsed);
      setProjection(proj);
      setSimState(createInitialSimState(params.trackWidthMm, startPose, lineCtx, obstacles));
    } catch (err) {
      setCadError(err instanceof Error ? err.message : 'CADファイルの読み込みに失敗しました。');
    } finally {
      setIsParsingCad(false);
    }
  }, [lineCtx, obstacles, params.trackWidthMm, projectionSettings, startPose]);

  const handleSelectPreset = useCallback((presetId: string) => {
    const found = PRESET_ROBOTS.find((p) => p.id === presetId);
    if (!found) return;
    setCadError(null);
    setIsPlaying(false);
    const nextMesh = found.buildMesh();
    setMesh(nextMesh);
    setParams((prev) => ({
      ...prev,
      trackWidthMm: found.recommendedTrackWidthMm,
      tireDiameterMm: found.recommendedTireDiameterMm,
      axleOffsetMm: found.recommendedAxleOffsetMm,
    }));
    setSimState(
      createInitialSimState(found.recommendedTrackWidthMm, startPose, lineCtx, obstacles)
    );
  }, [lineCtx, obstacles, startPose]);

  const handleDownloadSampleStl = useCallback(() => {
    const bytes = exportMeshToBinarySTL(mesh);
    const blob = new Blob([bytes.buffer as ArrayBuffer], { type: 'application/octet-stream' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${mesh.name.replace(/\.[^.]+$/, '')}.stl`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  }, [mesh]);

  const handleResetSim = useCallback(() => {
    setIsPlaying(false);
    setManualLinearPct(0);
    setManualAngularPct(0);
    setSimState(createInitialSimState(params.trackWidthMm, startPose, lineCtx, obstacles));
  }, [lineCtx, obstacles, params.trackWidthMm, startPose]);

  const computeEffectivePose = useCallback(
    (base: RobotPose, offset: StartPoseOffset): RobotPose => ({
      xMm: base.xMm + offset.dxMm,
      yMm: base.yMm + offset.dyMm,
      thetaRad: base.thetaRad + (offset.dThetaDeg * Math.PI) / 180,
    }),
    []
  );

  const handleCourseChange = useCallback(
    (next: CourseConfig, switchPreset = false) => {
      setCourse(next);
      if (switchPreset) {
        setIsPlaying(false);
        setManualLinearPct(0);
        setManualAngularPct(0);
        const preset = getCoursePreset(next.presetId, coursePresets);
        setBaseStartPose(preset.defaultStartPose);
        const eff = computeEffectivePose(preset.defaultStartPose, startOffset);
        setSimState(createInitialSimState(params.trackWidthMm, eff, lineCtx, obstacles));
      }
    },
    [computeEffectivePose, coursePresets, lineCtx, obstacles, params.trackWidthMm, startOffset]
  );

  const handleSetBaseStartPose = useCallback(
    (nextBasePose: RobotPose) => {
      setIsPlaying(false);
      setManualLinearPct(0);
      setManualAngularPct(0);
      setBaseStartPose(nextBasePose);
      const eff = computeEffectivePose(nextBasePose, startOffset);
      setSimState(createInitialSimState(params.trackWidthMm, eff, lineCtx, obstacles));
    },
    [computeEffectivePose, lineCtx, obstacles, params.trackWidthMm, startOffset]
  );

  const handleSetStartOffset = useCallback(
    (nextOffset: StartPoseOffset) => {
      setIsPlaying(false);
      setManualLinearPct(0);
      setManualAngularPct(0);
      setStartOffset(nextOffset);
      const eff = computeEffectivePose(baseStartPose, nextOffset);
      setSimState(createInitialSimState(params.trackWidthMm, eff, lineCtx, obstacles));
    },
    [baseStartPose, computeEffectivePose, lineCtx, obstacles, params.trackWidthMm]
  );

  const handleResetToOfficialStart = useCallback(() => {
    const preset = getCoursePreset(course.presetId, coursePresets);
    handleSetBaseStartPose(preset.defaultStartPose);
  }, [course.presetId, coursePresets, handleSetBaseStartPose]);

  const handleAppendGeneratedRoute = useCallback(
    (
      waypoints: RouteWaypoint[],
      options: {
        driveSpeed: number;
        turnPower: number;
        mode?: 'direct' | 'line_trace';
        tlineMarginMm?: number;
      },
      autoRun = false
    ) => {
      if (waypoints.length === 0) return;
      const prevCount = parsedScript.error ? 0 : parsedScript.commands.length;

      let nextScript = script;
      if (options.mode === 'line_trace') {
        const res = generateLineTraceRoute(
          lineGraph,
          matSampler,
          simState.pose,
          waypoints,
          params,
          lineSensors,
          {
            driveSpeed: options.driveSpeed,
            turnPower: options.turnPower,
            tlineMarginMm: options.tlineMarginMm ?? 30,
          }
        );
        if (res.lines.length === 0) return;
        nextScript = appendGeneratedLinesToScript(
          script,
          res.lines,
          res.totalDistanceMm,
          res.stepCount
        ).script;
      } else {
        nextScript = appendRouteCommandsToScript(script, simState.pose, waypoints, options).script;
      }

      setManualLinearPct(0);
      setManualAngularPct(0);
      setScript(nextScript);
      setFocusProgramSignal((n) => n + 1);

      const compiled = compileRobotScript(nextScript);
      const startIndex = Math.min(prevCount, compiled.commands.length);
      setSimState((prev) => ({
        ...prev,
        runtime: {
          index: startIndex,
          progressValue: 0,
          targetValue: 0,
          commandElapsedSec: 0,
        },
        manualFilter: { leftVel: 0, rightVel: 0, leftAccel: 0, rightAccel: 0 },
        finished: false,
      }));

      if (autoRun && !compiled.error && compiled.commands.length > startIndex) {
        setIsPlaying(true);
      } else {
        setIsPlaying(false);
      }
    },
    [
      lineGraph,
      lineSensors,
      matSampler,
      params,
      parsedScript.commands.length,
      parsedScript.error,
      script,
      simState.pose,
    ]
  );

  const handleTogglePlay = useCallback(() => {
    if (parsedScript.error || parsedScript.commands.length === 0) return;
    setManualLinearPct(0);
    setManualAngularPct(0);
    if (simState.finished) {
      setSimState(createInitialSimState(params.trackWidthMm, startPose, lineCtx, obstacles));
      setIsPlaying(true);
    } else {
      setIsPlaying((p) => !p);
    }
  }, [
    lineCtx,
    obstacles,
    parsedScript.commands.length,
    parsedScript.error,
    params.trackWidthMm,
    simState.finished,
    startPose,
  ]);

  const handleStepCommand = useCallback(() => {
    if (parsedScript.error || parsedScript.commands.length === 0) return;
    const startIdx = simState.runtime.index;
    let next = simState;
    let guard = 0;
    while (!next.finished && next.runtime.index === startIdx && guard < 1200) {
      next = stepCommandSimulation(next, parsedScript.commands, params, 0.02, collisionEnv, lineCtx);
      guard++;
    }
    setSimState(next);
  }, [collisionEnv, lineCtx, params, parsedScript.commands, parsedScript.error, simState]);

  // Keyboard listener for WASD / Arrow manual teleop (when not typing in textarea/input)
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const el = e.target as HTMLElement | null;
      const tag = el?.tagName;
      if (tag === 'TEXTAREA' || tag === 'INPUT' || el?.isContentEditable) return;
      const k = e.key.toLowerCase();
      if (['w', 'a', 's', 'd', 'arrowup', 'arrowdown', 'arrowleft', 'arrowright'].includes(k)) {
        e.preventDefault();
        keysPressedRef.current.add(k);
      }
    };
    const onKeyUp = (e: KeyboardEvent) => {
      keysPressedRef.current.delete(e.key.toLowerCase());
    };
    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
    };
  }, []);

  // Main 60Hz simulation loop (handles both script playback & real-time manual speed/rotation)
  useEffect(() => {
    let rafId = 0;
    let lastTime = performance.now();

    const tick = (now: number) => {
      const rawDt = Math.min(0.05, (now - lastTime) / 1000);
      lastTime = now;

      const keys = keysPressedRef.current;
      let keyLin = 0;
      let keyAng = 0;
      if (keys.has('w') || keys.has('arrowup')) keyLin += 70;
      if (keys.has('s') || keys.has('arrowdown')) keyLin -= 70;
      if (keys.has('d') || keys.has('arrowright')) keyAng += 60; // + is Right
      if (keys.has('a') || keys.has('arrowleft')) keyAng -= 60;  // - is Left

      const activeLin = keyLin !== 0 ? keyLin : manualLinearPct;
      const activeAng = keyAng !== 0 ? keyAng : manualAngularPct;

      if (Math.abs(activeLin) > 0.5 || Math.abs(activeAng) > 0.5) {
        setSimState((prev) =>
          stepManualTeleop(
            prev,
            activeLin,
            activeAng,
            manualTurnMode,
            params,
            rawDt * playbackSpeed,
            collisionEnv,
            lineCtx
          )
        );
      } else if (isPlaying) {
        setSimState((prev) => {
          const next = stepCommandSimulation(
            prev,
            parsedScript.commands,
            params,
            rawDt * playbackSpeed,
            collisionEnv,
            lineCtx
          );
          if (next.finished) {
            setIsPlaying(false);
          }
          return next;
        });
      } else {
        // Coast down smoothly to 0 along S-curve after releasing manual keys/sliders
        setSimState((prev) => {
          if (
            Math.abs(prev.manualFilter.leftVel) > 0.5 ||
            Math.abs(prev.manualFilter.rightVel) > 0.5
          ) {
            return stepManualTeleop(
              prev,
              0,
              0,
              manualTurnMode,
              params,
              rawDt * playbackSpeed,
              collisionEnv,
              lineCtx
            );
          }
          return prev;
        });
      }

      rafId = requestAnimationFrame(tick);
    };

    rafId = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(rafId);
  }, [
    collisionEnv,
    isPlaying,
    lineCtx,
    manualAngularPct,
    manualLinearPct,
    manualTurnMode,
    params,
    parsedScript.commands,
    playbackSpeed,
  ]);

  const handleManualJog = useCallback((linearPct: number, angularPct: number) => {
    if (linearPct !== 0 || angularPct !== 0) {
      setIsPlaying(false);
    }
    setManualLinearPct(linearPct);
    setManualAngularPct(angularPct);
  }, []);

  const handleManualSliderChange = useCallback(
    (linearPct: number, angularPct: number, mode: ManualTurnMode) => {
      if (linearPct !== 0 || angularPct !== 0) {
        setIsPlaying(false);
      }
      setManualLinearPct(linearPct);
      setManualAngularPct(angularPct);
      setManualTurnMode(mode);
    },
    []
  );

  return (
    <div className="h-screen w-screen flex flex-col bg-slate-50 text-slate-900 overflow-hidden">
      <input
        ref={fileInputRef}
        type="file"
        accept=".step,.stp,.iges,.igs,.brep,.stl,.obj"
        className="hidden"
        onChange={(e) => {
          const file = e.target.files?.[0];
          if (file) {
            handleFileUpload(file);
          }
          e.target.value = '';
        }}
      />

      <TopBar
        onUploadClick={() => fileInputRef.current?.click()}
        onOpenTechModal={(tab) => setTechModal({ open: true, tab })}
        onOpenSettings={() => setSettingsModal((prev) => ({ ...prev, open: true }))}
        isLeftPanelOpen={isLeftPanelOpen}
        onToggleLeftPanel={() => setIsLeftPanelOpen((v) => !v)}
        onResetAll={handleResetSim}
      />

      <main className="flex-1 flex flex-col lg:flex-row min-h-0 overflow-hidden relative">
        {isLeftPanelOpen ? (
          <ControlPanel
            script={script}
            onScriptChange={(val) => {
              setIsPlaying(false);
              setScript(val);
            }}
            scriptError={parsedScript.error}
            commands={parsedScript.commands}
            simState={simState}
            isPlaying={isPlaying}
            playbackSpeed={playbackSpeed}
            onPlaybackSpeedChange={setPlaybackSpeed}
            onTogglePlay={handleTogglePlay}
            onStepCommand={handleStepCommand}
            onResetSim={handleResetSim}
            cadError={cadError}
            onOpenSettings={(tab = 'tuning') => setSettingsModal({ open: true, tab })}
            onCollapsePanel={() => setIsLeftPanelOpen(false)}
          />
        ) : (
          <button
            type="button"
            onClick={() => setIsLeftPanelOpen(true)}
            title="プログラム欄を開く"
            aria-label="プログラム欄を開く"
            className="hidden lg:inline-flex items-center gap-1.5 absolute left-0 top-1/2 -translate-y-1/2 z-20 px-2 py-3 rounded-r-xl border border-l-0 border-slate-300 bg-white/95 hover:bg-blue-50 text-slate-700 hover:text-blue-700 shadow-md transition-colors cursor-pointer"
          >
            <PanelLeftOpen className="w-4 h-4 shrink-0" aria-hidden="true" />
            <span className="text-[11px] font-bold [writing-mode:vertical-rl] tracking-wider">
              プログラム
            </span>
          </button>
        )}

        <div className="flex-1 flex flex-col min-w-0 min-h-0 overflow-hidden">
          {!isLeftPanelOpen && (
            <div className="shrink-0 bg-white border-b border-slate-200 px-3.5 py-2 flex flex-wrap items-center justify-between gap-3">
              <PlaybackTransportBar
                isPlaying={isPlaying}
                hasScriptError={!!parsedScript.error}
                commandCount={parsedScript.commands.length}
                isFinished={simState.finished}
                playbackSpeed={playbackSpeed}
                onPlaybackSpeedChange={setPlaybackSpeed}
                onTogglePlay={handleTogglePlay}
                onStepCommand={handleStepCommand}
                onResetSim={handleResetSim}
              />

              <div className="flex items-center gap-2 text-xs font-mono tabular-nums text-slate-500">
                {parsedScript.error ? (
                  <span className="text-red-600 font-sans font-semibold">
                    ✖ 構文エラーあり
                  </span>
                ) : (
                  <span>
                    ステップ:{' '}
                    {Math.min(
                      simState.runtime.index + (simState.finished ? 0 : 1),
                      parsedScript.commands.length
                    )}{' '}
                    / {parsedScript.commands.length}
                    {simState.finished && parsedScript.commands.length > 0 ? ' (完了)' : ''}
                  </span>
                )}
              </div>
            </div>
          )}

          <SimulationCanvas
            simState={simState}
            projection={projection}
            params={params}
            lineSensors={lineSensors}
            onUpdateLineSensors={setLineSensors}
            matSampler={matSampler}
            lineGraph={lineGraph}
            onMatSamplerReady={setMatSampler}
            obstacles={obstacles}
            course={course}
            coursePresets={coursePresets}
            baseStartPose={baseStartPose}
            startOffset={startOffset}
            startPose={startPose}
            onCourseChange={handleCourseChange}
            onSetStartPose={handleSetBaseStartPose}
            onSetStartOffset={handleSetStartOffset}
            onResetToOfficialStart={handleResetToOfficialStart}
            onAppendGeneratedRoute={handleAppendGeneratedRoute}
            onAddObstacle={(obstacle: ObstacleBox) => {
              setObstacles((prev) => [...prev, obstacle]);
              setSimState((prev) => ({
                ...prev,
                objectStates: {
                  ...prev.objectStates,
                  [obstacle.id]: {
                    xMm: obstacle.xMm,
                    yMm: obstacle.yMm,
                    thetaRad: obstacle.thetaRad,
                    vxMmS: 0,
                    vyMmS: 0,
                    omegaRadS: 0,
                  },
                },
              }));
            }}
            onRemoveObstacle={(id: string) =>
              setObstacles((prev) => prev.filter((o) => o.id !== id))
            }
            onToggleObstacleMovable={(id: string) =>
              setObstacles((prev) =>
                prev.map((o) =>
                  o.id === id
                    ? {
                        ...o,
                        movable: !o.movable,
                        massRatio: !o.movable ? (o.massRatio ?? 0.45) : undefined,
                      }
                    : o
                )
              )
            }
            onClearObstacles={() => {
              setObstacles([]);
              setSimState((prev) => ({ ...prev, objectStates: {} }));
            }}
            onManualJog={handleManualJog}
            onFileDrop={handleFileUpload}
            isParsingCad={isParsingCad}
          />
        </div>
      </main>

      <SettingsModal
        open={settingsModal.open}
        initialTab={settingsModal.tab}
        onClose={() => setSettingsModal((prev) => ({ ...prev, open: false }))}
        mesh={mesh}
        projection={projection}
        projectionSettings={projectionSettings}
        onUpdateProjectionSettings={setProjectionSettings}
        params={params}
        onUpdateParams={setParams}
        lineSensors={lineSensors}
        onUpdateLineSensors={setLineSensors}
        simState={simState}
        manualLinearPct={manualLinearPct}
        manualAngularPct={manualAngularPct}
        manualTurnMode={manualTurnMode}
        onManualChange={handleManualSliderChange}
        onSelectPreset={handleSelectPreset}
        onUploadClick={() => fileInputRef.current?.click()}
        onDownloadSampleStl={handleDownloadSampleStl}
        cadError={cadError}
      />

      <TechSpecModal
        open={techModal.open}
        tab={techModal.tab}
        onTabChange={(tab) => setTechModal({ open: true, tab })}
        onClose={() => setTechModal((prev) => ({ ...prev, open: false }))}
      />
    </div>
  );
}
