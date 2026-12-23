import React, { useEffect, useState } from 'react';
import { Download, Settings, SlidersHorizontal, Square, Upload, Box } from 'lucide-react';
import { FloatingWindow } from './FloatingWindow';
import {
  CadMesh,
  LineSensorConfig,
  ProjectionSettings,
  RobotParameters,
  TopDownProjection,
} from '../types/robot';
import { ManualTurnMode, SimulationState, getEffectiveMaxWheelSpeedMmS } from '../sim/kinematics';
import { DEFAULT_TLINE_STOP_THRESHOLD, getLocalLineSensors } from '../sim/lineSensorSampler';
import { PRESET_ROBOTS } from '../cad/sampleMeshes';

export type SettingsTab = 'tuning' | 'cad';

interface SettingsModalProps {
  open: boolean;
  initialTab?: SettingsTab;
  onClose: () => void;
  mesh: CadMesh | null;
  projection: TopDownProjection | null;
  projectionSettings: ProjectionSettings;
  onUpdateProjectionSettings: (next: ProjectionSettings) => void;
  params: RobotParameters;
  onUpdateParams: (next: RobotParameters) => void;
  lineSensors: LineSensorConfig;
  onUpdateLineSensors: (next: LineSensorConfig) => void;
  simState: SimulationState;
  manualLinearPct: number;
  manualAngularPct: number;
  manualTurnMode: ManualTurnMode;
  onManualChange: (linearPct: number, angularPct: number, mode: ManualTurnMode) => void;
  onSelectPreset: (presetId: string) => void;
  onUploadClick: () => void;
  onDownloadSampleStl: () => void;
  cadError: string | null;
}

export const SettingsModal: React.FC<SettingsModalProps> = ({
  open,
  initialTab = 'tuning',
  onClose,
  mesh,
  projection,
  projectionSettings,
  onUpdateProjectionSettings,
  params,
  onUpdateParams,
  lineSensors,
  onUpdateLineSensors,
  simState,
  manualLinearPct,
  manualAngularPct,
  manualTurnMode,
  onManualChange,
  onSelectPreset,
  onUploadClick,
  onDownloadSampleStl,
  cadError,
}) => {
  const [activeTab, setActiveTab] = useState<SettingsTab>(initialTab);

  useEffect(() => {
    if (open) {
      setActiveTab(initialTab);
    }
  }, [initialTab, open]);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [onClose, open]);

  if (!open) return null;

  const effectiveMaxSpeed = getEffectiveMaxWheelSpeedMmS(params);
  const tireCircumference = Math.PI * Math.max(10, params.tireDiameterMm);

  return (
    <FloatingWindow
      open={open}
      title="機体・センサ・CAD設定"
      ariaLabel="ロボット・センサ・CAD設定"
      icon={<Settings className="w-4 h-4 text-blue-600" aria-hidden="true" />}
      onClose={onClose}
      closeLabel="設定を閉じる"
      boundsMode="viewport"
      anchor="center"
      initialWidth={900}
      initialHeight={660}
      minWidth={380}
      minHeight={260}
      bodyClassName="flex flex-col overflow-hidden"
      headerExtra={
        <div className="flex items-center gap-1 p-0.5 bg-slate-200/70 rounded-lg ml-2">
          <button
            type="button"
            onClick={() => setActiveTab('tuning')}
            className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-md text-[11px] font-semibold transition-colors whitespace-nowrap cursor-pointer ${
              activeTab === 'tuning'
                ? 'bg-white text-slate-900 shadow-xs'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            <SlidersHorizontal className="w-3 h-3" aria-hidden="true" />
            <span>機体・センサ・速度調整</span>
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('cad')}
            className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-md text-[11px] font-semibold transition-colors whitespace-nowrap cursor-pointer ${
              activeTab === 'cad'
                ? 'bg-white text-slate-900 shadow-xs'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            <Box className="w-3 h-3" aria-hidden="true" />
            <span>CADモデル・投影設定</span>
          </button>
        </div>
      }
    >
      <div className="flex-1 overflow-y-auto p-5">
          {activeTab === 'tuning' && (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
              {/* Left Column: Chassis Dimensions & 4-Line Sensor Array */}
              <div className="space-y-5">
                {/* Section 1: User-Defined Differential-Drive Dimensions */}
                <section className="space-y-3 rounded-xl border border-slate-200 p-4 bg-white">
                  <div className="flex items-center justify-between">
                    <h3 className="text-xs font-bold text-slate-900">
                      機体寸法パラメータ（ユーザー指定）
                    </h3>
                    <span className="text-[11px] font-mono text-slate-500 tabular-nums">
                      周長 {tireCircumference.toFixed(1)} mm
                    </span>
                  </div>

                  {/* Tire Diameter */}
                  <div className="space-y-1">
                    <div className="flex items-center justify-between text-xs">
                      <label htmlFor="settings-tire-dia-input" className="font-medium text-slate-700">
                        タイヤ径 (mm)
                      </label>
                      <div className="flex items-center gap-1">
                        <input
                          id="settings-tire-dia-input"
                          type="number"
                          min={15}
                          max={300}
                          step={0.1}
                          value={params.tireDiameterMm}
                          onChange={(e) => {
                            const val = Math.max(15, Math.min(300, Number(e.target.value) || 15));
                            onUpdateParams({ ...params, tireDiameterMm: val });
                          }}
                          className="w-16 px-2 py-0.5 text-right font-mono text-xs tabular-nums border border-slate-200 rounded bg-white"
                        />
                        <span className="text-[11px] text-slate-400 font-mono">mm</span>
                      </div>
                    </div>
                    <input
                      type="range"
                      min={20}
                      max={200}
                      step={0.1}
                      value={params.tireDiameterMm}
                      onChange={(e) =>
                        onUpdateParams({ ...params, tireDiameterMm: Number(e.target.value) })
                      }
                      className="w-full accent-blue-600 cursor-pointer"
                    />
                  </div>

                  {/* Track Width (Tread) */}
                  <div className="space-y-1">
                    <div className="flex items-center justify-between text-xs">
                      <label htmlFor="settings-track-width-input" className="font-medium text-slate-700">
                        トレッド幅 (左右輪間距離 mm)
                      </label>
                      <div className="flex items-center gap-1">
                        <input
                          id="settings-track-width-input"
                          type="number"
                          min={40}
                          max={800}
                          step={0.5}
                          value={params.trackWidthMm}
                          onChange={(e) => {
                            const val = Math.max(40, Math.min(800, Number(e.target.value) || 40));
                            onUpdateParams({ ...params, trackWidthMm: val });
                          }}
                          className="w-16 px-2 py-0.5 text-right font-mono text-xs tabular-nums border border-slate-200 rounded bg-white"
                        />
                        <span className="text-[11px] text-slate-400 font-mono">mm</span>
                      </div>
                    </div>
                    <input
                      type="range"
                      min={60}
                      max={500}
                      step={0.5}
                      value={params.trackWidthMm}
                      onChange={(e) =>
                        onUpdateParams({ ...params, trackWidthMm: Number(e.target.value) })
                      }
                      className="w-full accent-blue-600 cursor-pointer"
                    />
                  </div>

                  {/* Tire Width */}
                  <div className="space-y-1">
                    <div className="flex items-center justify-between text-xs">
                      <label htmlFor="settings-tire-width-input" className="font-medium text-slate-700">
                        タイヤ幅 (mm)
                      </label>
                      <div className="flex items-center gap-1">
                        <input
                          id="settings-tire-width-input"
                          type="number"
                          min={6}
                          max={100}
                          step={0.5}
                          value={params.tireWidthMm}
                          onChange={(e) => {
                            const val = Math.max(6, Math.min(100, Number(e.target.value) || 6));
                            onUpdateParams({ ...params, tireWidthMm: val });
                          }}
                          className="w-16 px-2 py-0.5 text-right font-mono text-xs tabular-nums border border-slate-200 rounded bg-white"
                        />
                        <span className="text-[11px] text-slate-400 font-mono">mm</span>
                      </div>
                    </div>
                    <input
                      type="range"
                      min={8}
                      max={60}
                      step={0.5}
                      value={params.tireWidthMm}
                      onChange={(e) =>
                        onUpdateParams({ ...params, tireWidthMm: Number(e.target.value) })
                      }
                      className="w-full accent-blue-600 cursor-pointer"
                    />
                  </div>

                  {/* Axle Offset */}
                  <div className="space-y-1">
                    <div className="flex items-center justify-between text-xs">
                      <label htmlFor="settings-axle-offset-input" className="font-medium text-slate-700">
                        車軸オフセット（CAD中心からの前後位置）
                      </label>
                      <div className="flex items-center gap-1">
                        <input
                          id="settings-axle-offset-input"
                          type="number"
                          min={-250}
                          max={250}
                          step={0.1}
                          value={params.axleOffsetMm}
                          onChange={(e) => {
                            const val = Math.max(-250, Math.min(250, Number(e.target.value) || 0));
                            onUpdateParams({ ...params, axleOffsetMm: val });
                          }}
                          className="w-16 px-2 py-0.5 text-right font-mono text-xs tabular-nums border border-slate-200 rounded bg-white"
                        />
                        <span className="text-[11px] text-slate-400 font-mono">mm</span>
                      </div>
                    </div>
                    <input
                      type="range"
                      min={-150}
                      max={150}
                      step={0.1}
                      value={params.axleOffsetMm}
                      onChange={(e) =>
                        onUpdateParams({ ...params, axleOffsetMm: Number(e.target.value) })
                      }
                      className="w-full accent-blue-600 cursor-pointer"
                    />
                  </div>
                </section>

                {/* Section 1b: 4-Sensor Placement & Width */}
                <section className="space-y-3 rounded-xl border border-slate-200 p-4 bg-white">
                  <div className="flex items-center justify-between gap-2">
                    <h3 className="text-xs font-bold text-slate-900">
                      4連ライントレースセンサ配置
                    </h3>
                    <button
                      type="button"
                      onClick={() => {
                        const evenInner = Math.max(
                          6,
                          Math.round((lineSensors.outerSpacingMm / 3) * 2) / 2
                        );
                        onUpdateLineSensors({
                          ...lineSensors,
                          innerSpacingMm: evenInner,
                          outerSpacingMm: Math.max(evenInner + 6, lineSensors.outerSpacingMm),
                        });
                      }}
                      className="px-2 py-0.5 rounded border border-slate-200 bg-slate-50 hover:bg-slate-100 text-[10px] font-semibold text-slate-700 cursor-pointer"
                    >
                      等間隔にする
                    </button>
                  </div>

                  {/* Live 4-Sensor Meter */}
                  <div className="grid grid-cols-4 gap-1.5">
                    {getLocalLineSensors(lineSensors).map((s) => {
                      const val = simState.lineReadings[s.key];
                      const endThresh =
                        lineSensors.tlineStopThreshold ?? DEFAULT_TLINE_STOP_THRESHOLD;
                      const isBlack =
                        s.key === 'lEnd' || s.key === 'rEnd' ? val >= endThresh : val >= 900;
                      return (
                        <div
                          key={s.key}
                          className={`rounded-md border px-1.5 py-1 text-center font-mono tabular-nums ${
                            isBlack
                              ? 'bg-amber-50 border-amber-400 text-amber-900'
                              : 'bg-slate-50 border-slate-200 text-slate-700'
                          }`}
                        >
                          <div className="text-[9px] text-slate-500 font-semibold">{s.label}</div>
                          <div className="text-[11px] font-bold">{val}</div>
                          <div className="mt-0.5 h-1 rounded-full bg-slate-200 overflow-hidden">
                            <div
                              className={`h-full ${isBlack ? 'bg-amber-500' : 'bg-slate-800'}`}
                              style={{
                                width: `${Math.min(100, Math.round((val / 1023) * 100))}%`,
                              }}
                            />
                          </div>
                        </div>
                      );
                    })}
                  </div>

                  {/* Forward/Backward Location Y */}
                  <div className="space-y-1">
                    <div className="flex items-center justify-between text-xs">
                      <label htmlFor="settings-sensor-y-input" className="font-medium text-slate-700">
                        センサ前後位置 Y（車軸中心から）
                      </label>
                      <div className="flex items-center gap-1">
                        <input
                          id="settings-sensor-y-input"
                          type="number"
                          min={-250}
                          max={250}
                          step={0.5}
                          value={lineSensors.yMm}
                          onChange={(e) => {
                            const val = Math.max(-250, Math.min(250, Number(e.target.value) || 0));
                            onUpdateLineSensors({ ...lineSensors, yMm: val });
                          }}
                          className="w-16 px-2 py-0.5 text-right font-mono text-xs tabular-nums border border-slate-200 rounded bg-white"
                        />
                        <span className="text-[11px] text-slate-400 font-mono">mm</span>
                      </div>
                    </div>
                    <input
                      type="range"
                      min={-180}
                      max={220}
                      step={0.5}
                      value={lineSensors.yMm}
                      onChange={(e) =>
                        onUpdateLineSensors({ ...lineSensors, yMm: Number(e.target.value) })
                      }
                      className="w-full accent-emerald-600 cursor-pointer"
                    />
                  </div>

                  {/* Lateral Center X */}
                  <div className="space-y-1">
                    <div className="flex items-center justify-between text-xs">
                      <label htmlFor="settings-sensor-x-input" className="font-medium text-slate-700">
                        左右オフセット X（+右 / -左）
                      </label>
                      <div className="flex items-center gap-1">
                        {Math.abs(lineSensors.centerXMm) > 0.05 && (
                          <button
                            type="button"
                            onClick={() => onUpdateLineSensors({ ...lineSensors, centerXMm: 0 })}
                            className="px-1.5 py-0.5 rounded border border-slate-200 bg-slate-50 hover:bg-slate-100 text-[10px] text-slate-600 cursor-pointer"
                          >
                            0に戻す
                          </button>
                        )}
                        <input
                          id="settings-sensor-x-input"
                          type="number"
                          min={-150}
                          max={150}
                          step={0.5}
                          value={lineSensors.centerXMm}
                          onChange={(e) => {
                            const val = Math.max(-150, Math.min(150, Number(e.target.value) || 0));
                            onUpdateLineSensors({ ...lineSensors, centerXMm: val });
                          }}
                          className="w-16 px-2 py-0.5 text-right font-mono text-xs tabular-nums border border-slate-200 rounded bg-white"
                        />
                        <span className="text-[11px] text-slate-400 font-mono">mm</span>
                      </div>
                    </div>
                    <input
                      type="range"
                      min={-100}
                      max={100}
                      step={0.5}
                      value={lineSensors.centerXMm}
                      onChange={(e) =>
                        onUpdateLineSensors({ ...lineSensors, centerXMm: Number(e.target.value) })
                      }
                      className="w-full accent-emerald-600 cursor-pointer"
                    />
                  </div>

                  {/* Inner Width L <-> R */}
                  <div className="space-y-1">
                    <div className="flex items-center justify-between text-xs">
                      <label
                        htmlFor="settings-sensor-inner-w-input"
                        className="font-medium text-slate-700"
                      >
                        内側センサ幅 (L ↔ R)
                      </label>
                      <div className="flex items-center gap-1">
                        <input
                          id="settings-sensor-inner-w-input"
                          type="number"
                          min={6}
                          max={200}
                          step={0.5}
                          value={lineSensors.innerSpacingMm}
                          onChange={(e) => {
                            const nextInner = Math.max(6, Math.min(200, Number(e.target.value) || 6));
                            onUpdateLineSensors({
                              ...lineSensors,
                              innerSpacingMm: nextInner,
                              outerSpacingMm: Math.max(nextInner + 6, lineSensors.outerSpacingMm),
                            });
                          }}
                          className="w-16 px-2 py-0.5 text-right font-mono text-xs tabular-nums border border-slate-200 rounded bg-white"
                        />
                        <span className="text-[11px] text-slate-400 font-mono">mm</span>
                      </div>
                    </div>
                    <input
                      type="range"
                      min={8}
                      max={120}
                      step={0.5}
                      value={lineSensors.innerSpacingMm}
                      onChange={(e) => {
                        const nextInner = Number(e.target.value);
                        onUpdateLineSensors({
                          ...lineSensors,
                          innerSpacingMm: nextInner,
                          outerSpacingMm: Math.max(nextInner + 6, lineSensors.outerSpacingMm),
                        });
                      }}
                      className="w-full accent-emerald-600 cursor-pointer"
                    />
                  </div>

                  {/* Outer Width L_END <-> R_END */}
                  <div className="space-y-1">
                    <div className="flex items-center justify-between text-xs">
                      <label
                        htmlFor="settings-sensor-outer-w-input"
                        className="font-medium text-slate-700"
                      >
                        外側センサ幅 (END全幅)
                      </label>
                      <div className="flex items-center gap-1">
                        <input
                          id="settings-sensor-outer-w-input"
                          type="number"
                          min={12}
                          max={300}
                          step={0.5}
                          value={lineSensors.outerSpacingMm}
                          onChange={(e) => {
                            const rawOuter = Math.max(12, Math.min(300, Number(e.target.value) || 12));
                            onUpdateLineSensors({
                              ...lineSensors,
                              outerSpacingMm: Math.max(lineSensors.innerSpacingMm + 6, rawOuter),
                            });
                          }}
                          className="w-16 px-2 py-0.5 text-right font-mono text-xs tabular-nums border border-slate-200 rounded bg-white"
                        />
                        <span className="text-[11px] text-slate-400 font-mono">mm</span>
                      </div>
                    </div>
                    <input
                      type="range"
                      min={Math.max(16, lineSensors.innerSpacingMm + 6)}
                      max={240}
                      step={0.5}
                      value={lineSensors.outerSpacingMm}
                      onChange={(e) =>
                        onUpdateLineSensors({
                          ...lineSensors,
                          outerSpacingMm: Math.max(
                            lineSensors.innerSpacingMm + 6,
                            Number(e.target.value)
                          ),
                        })
                      }
                      className="w-full accent-emerald-600 cursor-pointer"
                    />
                  </div>

                  {/* Outer Sensors Forward Offset (L_END / R_END) */}
                  <div className="space-y-1">
                    <div className="flex items-center justify-between text-xs">
                      <label
                        htmlFor="settings-sensor-end-fwd-input"
                        className="font-medium text-slate-700"
                      >
                        両端センサ前出し (L_END / R_END)
                      </label>
                      <div className="flex items-center gap-1">
                        {Math.abs(lineSensors.endForwardOffsetMm ?? 0) > 0.05 && (
                          <button
                            type="button"
                            onClick={() =>
                              onUpdateLineSensors({ ...lineSensors, endForwardOffsetMm: 0 })
                            }
                            className="px-1.5 py-0.5 rounded border border-slate-200 bg-slate-50 hover:bg-slate-100 text-[10px] text-slate-600 cursor-pointer"
                          >
                            横一列(0)
                          </button>
                        )}
                        <input
                          id="settings-sensor-end-fwd-input"
                          type="number"
                          min={-60}
                          max={120}
                          step={0.5}
                          value={lineSensors.endForwardOffsetMm ?? 0}
                          onChange={(e) => {
                            const val = Math.max(-60, Math.min(120, Number(e.target.value) || 0));
                            onUpdateLineSensors({ ...lineSensors, endForwardOffsetMm: val });
                          }}
                          className="w-16 px-2 py-0.5 text-right font-mono text-xs tabular-nums border border-slate-200 rounded bg-white"
                        />
                        <span className="text-[11px] text-slate-400 font-mono">mm</span>
                      </div>
                    </div>
                    <input
                      type="range"
                      min={-40}
                      max={80}
                      step={0.5}
                      value={lineSensors.endForwardOffsetMm ?? 0}
                      onChange={(e) =>
                        onUpdateLineSensors({
                          ...lineSensors,
                          endForwardOffsetMm: Number(e.target.value),
                        })
                      }
                      className="w-full accent-emerald-600 cursor-pointer"
                    />
                  </div>

                  {/* tline Stop Judgment Threshold */}
                  <div className="space-y-1">
                    <div className="flex items-center justify-between text-xs">
                      <label
                        htmlFor="settings-sensor-tline-thresh-input"
                        className="font-medium text-slate-700"
                      >
                        tline 停止判定閾値 (END ≥)
                      </label>
                      <div className="flex items-center gap-1">
                        {(lineSensors.tlineStopThreshold ?? DEFAULT_TLINE_STOP_THRESHOLD) !==
                          DEFAULT_TLINE_STOP_THRESHOLD && (
                          <button
                            type="button"
                            onClick={() =>
                              onUpdateLineSensors({
                                ...lineSensors,
                                tlineStopThreshold: DEFAULT_TLINE_STOP_THRESHOLD,
                              })
                            }
                            className="px-1.5 py-0.5 rounded border border-slate-200 bg-slate-50 hover:bg-slate-100 text-[10px] text-slate-600 cursor-pointer"
                          >
                            既定({DEFAULT_TLINE_STOP_THRESHOLD})
                          </button>
                        )}
                        <input
                          id="settings-sensor-tline-thresh-input"
                          type="number"
                          min={1}
                          max={1023}
                          step={1}
                          value={lineSensors.tlineStopThreshold ?? DEFAULT_TLINE_STOP_THRESHOLD}
                          onChange={(e) => {
                            const raw = Math.round(
                              Number(e.target.value) || DEFAULT_TLINE_STOP_THRESHOLD
                            );
                            const val = Math.max(1, Math.min(1023, raw));
                            onUpdateLineSensors({ ...lineSensors, tlineStopThreshold: val });
                          }}
                          className="w-16 px-2 py-0.5 text-right font-mono text-xs tabular-nums border border-slate-200 rounded bg-white"
                        />
                        <span className="text-[11px] text-slate-400 font-mono">/1023</span>
                      </div>
                    </div>
                    <input
                      type="range"
                      min={1}
                      max={1023}
                      step={1}
                      value={lineSensors.tlineStopThreshold ?? DEFAULT_TLINE_STOP_THRESHOLD}
                      onChange={(e) =>
                        onUpdateLineSensors({
                          ...lineSensors,
                          tlineStopThreshold: Math.max(1, Math.min(1023, Number(e.target.value))),
                        })
                      }
                      className="w-full accent-amber-600 cursor-pointer"
                    />
                  </div>

                  <div className="text-[10px] font-mono tabular-nums text-slate-500 bg-slate-50 border border-slate-200 rounded px-2 py-1 space-y-0.5">
                    <div>
                      X:{' '}
                      {getLocalLineSensors(lineSensors)
                        .map((s) => `${s.label}:${s.localXMm.toFixed(1)}`)
                        .join(' / ')}{' '}
                      mm
                    </div>
                    <div>
                      Y: L/R={lineSensors.yMm.toFixed(1)} / END=
                      {(lineSensors.yMm + (lineSensors.endForwardOffsetMm ?? 0)).toFixed(1)} mm ·
                      tline停止≥{lineSensors.tlineStopThreshold ?? DEFAULT_TLINE_STOP_THRESHOLD}
                    </div>
                  </div>
                </section>
              </div>

              {/* Right Column: Speed Calibration & Real-time Manual Controls */}
              <div className="space-y-5">
                {/* Section 2: Speed & Rotation Calibration */}
                <section className="space-y-3 rounded-xl border border-slate-200 p-4 bg-white">
                  <div className="flex items-center justify-between">
                    <h3 className="text-xs font-bold text-slate-900">速度・回転キャリブレーション</h3>
                    <span className="text-[11px] font-mono text-blue-600 tabular-nums">
                      100% = {effectiveMaxSpeed.toFixed(0)} mm/s
                    </span>
                  </div>

                  <div className="grid grid-cols-2 gap-1 p-1 bg-slate-100 rounded-lg">
                    <button
                      type="button"
                      onClick={() => onUpdateParams({ ...params, speedCalibrationMode: 'mm_s' })}
                      className={`py-1 px-2 text-[11px] font-semibold rounded transition-colors cursor-pointer ${
                        params.speedCalibrationMode === 'mm_s'
                          ? 'bg-white text-slate-900 shadow-xs'
                          : 'text-slate-600'
                      }`}
                    >
                      車輪周速 (mm/s)
                    </button>
                    <button
                      type="button"
                      onClick={() => onUpdateParams({ ...params, speedCalibrationMode: 'rpm' })}
                      className={`py-1 px-2 text-[11px] font-semibold rounded transition-colors cursor-pointer ${
                        params.speedCalibrationMode === 'rpm'
                          ? 'bg-white text-slate-900 shadow-xs'
                          : 'text-slate-600'
                      }`}
                    >
                      回転数 (RPM×タイヤ径)
                    </button>
                  </div>

                  {params.speedCalibrationMode === 'mm_s' ? (
                    <div className="space-y-1">
                      <div className="flex items-center justify-between text-xs">
                        <span className="font-medium text-slate-700">100%時の最大車輪速度</span>
                        <span className="font-mono tabular-nums">
                          {params.maxWheelSpeedMmS} mm/s
                        </span>
                      </div>
                      <input
                        type="range"
                        min={100}
                        max={1500}
                        step={10}
                        value={params.maxWheelSpeedMmS}
                        onChange={(e) =>
                          onUpdateParams({ ...params, maxWheelSpeedMmS: Number(e.target.value) })
                        }
                        className="w-full accent-blue-600 cursor-pointer"
                      />
                    </div>
                  ) : (
                    <div className="space-y-1">
                      <div className="flex items-center justify-between text-xs">
                        <span className="font-medium text-slate-700">100%時の最大タイヤ回転数</span>
                        <span className="font-mono tabular-nums">{params.maxWheelRpm} RPM</span>
                      </div>
                      <input
                        type="range"
                        min={20}
                        max={600}
                        step={5}
                        value={params.maxWheelRpm}
                        onChange={(e) =>
                          onUpdateParams({ ...params, maxWheelRpm: Number(e.target.value) })
                        }
                        className="w-full accent-blue-600 cursor-pointer"
                      />
                    </div>
                  )}

                  <div className="grid grid-cols-2 gap-3">
                    <div className="space-y-1">
                      <div className="flex items-center justify-between text-[11px]">
                        <span className="font-medium text-slate-700">並進倍率</span>
                        <span className="font-mono tabular-nums">
                          {params.linearScale.toFixed(2)}x
                        </span>
                      </div>
                      <input
                        type="range"
                        min={0.2}
                        max={2.0}
                        step={0.05}
                        value={params.linearScale}
                        onChange={(e) =>
                          onUpdateParams({ ...params, linearScale: Number(e.target.value) })
                        }
                        className="w-full accent-blue-600 cursor-pointer"
                      />
                    </div>

                    <div className="space-y-1">
                      <div className="flex items-center justify-between text-[11px]">
                        <span className="font-medium text-slate-700">旋回倍率</span>
                        <span className="font-mono tabular-nums">
                          {params.angularScale.toFixed(2)}x
                        </span>
                      </div>
                      <input
                        type="range"
                        min={0.2}
                        max={2.0}
                        step={0.05}
                        value={params.angularScale}
                        onChange={(e) =>
                          onUpdateParams({ ...params, angularScale: Number(e.target.value) })
                        }
                        className="w-full accent-blue-600 cursor-pointer"
                      />
                    </div>
                  </div>

                  {/* Motion Profile (S-Curve vs Constant) */}
                  <div className="pt-2 space-y-2 border-t border-slate-100">
                    <div className="flex items-center justify-between text-xs">
                      <span className="font-medium text-slate-700">加減速プロファイル</span>
                      <span className="font-mono text-[11px] text-slate-500">
                        {params.motionProfile === 's_curve' ? 'S字加減速' : '等速(加減速なし)'}
                      </span>
                    </div>
                    <div className="grid grid-cols-2 gap-1 p-1 bg-slate-100 rounded-lg">
                      <button
                        type="button"
                        onClick={() => onUpdateParams({ ...params, motionProfile: 's_curve' })}
                        className={`py-1 px-2 text-[11px] font-semibold rounded transition-colors cursor-pointer ${
                          params.motionProfile === 's_curve'
                            ? 'bg-white text-slate-900 shadow-xs'
                            : 'text-slate-600'
                        }`}
                      >
                        S字加減速
                      </button>
                      <button
                        type="button"
                        onClick={() => onUpdateParams({ ...params, motionProfile: 'constant' })}
                        className={`py-1 px-2 text-[11px] font-semibold rounded transition-colors cursor-pointer ${
                          params.motionProfile === 'constant'
                            ? 'bg-white text-slate-900 shadow-xs'
                            : 'text-slate-600'
                        }`}
                      >
                        等速
                      </button>
                    </div>

                    {params.motionProfile === 's_curve' && (
                      <div className="space-y-1">
                        <div className="flex items-center justify-between text-xs">
                          <span className="font-medium text-slate-700">
                            S字加速度（立ち上がり鋭さ）
                          </span>
                          <span className="font-mono tabular-nums">{params.maxAccelMmS2} mm/s²</span>
                        </div>
                        <input
                          type="range"
                          min={200}
                          max={3000}
                          step={50}
                          value={params.maxAccelMmS2}
                          onChange={(e) =>
                            onUpdateParams({ ...params, maxAccelMmS2: Number(e.target.value) })
                          }
                          className="w-full accent-blue-600 cursor-pointer"
                        />
                      </div>
                    )}
                  </div>
                </section>

                {/* Section 3: Browser Live Speed & Rotation Manual Simulation */}
                <section className="space-y-3 rounded-xl border border-slate-200 p-4 bg-white">
                  <div className="flex items-center justify-between">
                    <h3 className="text-xs font-bold text-slate-900">リアルタイム速度・回転操作</h3>
                    <button
                      type="button"
                      onClick={() => onManualChange(0, 0, manualTurnMode)}
                      className="inline-flex items-center gap-1 px-2 py-1 rounded border border-slate-200 bg-slate-50 hover:bg-slate-100 text-[11px] font-semibold text-slate-700 cursor-pointer"
                    >
                      <Square className="w-2.5 h-2.5 fill-current" aria-hidden="true" />
                      <span>停止 (0%)</span>
                    </button>
                  </div>

                  <div className="grid grid-cols-3 gap-1 p-1 bg-slate-100 rounded-lg">
                    {(
                      [
                        { id: 'spin', label: '超信地 (Spin)' },
                        { id: 'pivot-left', label: '信地 左軸' },
                        { id: 'pivot-right', label: '信地 右軸' },
                      ] as const
                    ).map((m) => (
                      <button
                        key={m.id}
                        type="button"
                        onClick={() => onManualChange(manualLinearPct, manualAngularPct, m.id)}
                        className={`py-1 px-1.5 text-[11px] font-semibold rounded transition-colors whitespace-nowrap cursor-pointer ${
                          manualTurnMode === m.id
                            ? 'bg-white text-slate-900 shadow-xs'
                            : 'text-slate-600'
                        }`}
                      >
                        {m.label}
                      </button>
                    ))}
                  </div>

                  <div className="space-y-1">
                    <div className="flex items-center justify-between text-xs">
                      <span className="font-medium text-slate-700">直進・後退速度</span>
                      <span className="font-mono tabular-nums">
                        {manualLinearPct > 0 ? '+' : ''}
                        {manualLinearPct}%
                      </span>
                    </div>
                    <input
                      type="range"
                      min={-100}
                      max={100}
                      step={5}
                      value={manualLinearPct}
                      onChange={(e) =>
                        onManualChange(Number(e.target.value), manualAngularPct, manualTurnMode)
                      }
                      className="w-full accent-blue-600 cursor-pointer"
                    />
                  </div>

                  <div className="space-y-1">
                    <div className="flex items-center justify-between text-xs">
                      <span className="font-medium text-slate-700">回転 (-左 / +右)</span>
                      <span className="font-mono tabular-nums">
                        {manualAngularPct > 0
                          ? `+${manualAngularPct}% (右)`
                          : manualAngularPct < 0
                          ? `${manualAngularPct}% (左)`
                          : '0%'}
                      </span>
                    </div>
                    <input
                      type="range"
                      min={-100}
                      max={100}
                      step={5}
                      value={manualAngularPct}
                      onChange={(e) =>
                        onManualChange(manualLinearPct, Number(e.target.value), manualTurnMode)
                      }
                      className="w-full accent-blue-600 cursor-pointer"
                    />
                  </div>
                </section>
              </div>
            </div>
          )}

          {activeTab === 'cad' && (
            <div className="space-y-5">
              {/* CAD Model Summary Card */}
              <div className="p-4 rounded-xl border border-slate-200 bg-slate-50/70">
                <div className="flex items-start gap-3.5">
                  <div className="w-16 h-16 shrink-0 rounded-lg border border-slate-200 bg-white flex items-center justify-center overflow-hidden p-1">
                    {projection?.imageDataUrl ? (
                      <img
                        src={projection.imageDataUrl}
                        alt="生成されたロボット上面2D図"
                        className="max-w-full max-h-full object-contain"
                      />
                    ) : (
                      <span className="text-[10px] text-slate-400">未読込</span>
                    )}
                  </div>

                  <div className="flex-1 min-w-0">
                    <div className="flex items-center justify-between gap-2">
                      <h3 className="text-sm font-bold text-slate-900 truncate">
                        {mesh ? mesh.name : 'CAD未選択'}
                      </h3>
                      <button
                        type="button"
                        onClick={onUploadClick}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-blue-200 bg-blue-50 hover:bg-blue-100 text-xs font-semibold text-blue-700 whitespace-nowrap shrink-0 cursor-pointer"
                      >
                        <Upload className="w-3.5 h-3.5" aria-hidden="true" />
                        <span>CADを変更</span>
                      </button>
                    </div>

                    {projection && mesh ? (
                      <div className="mt-1 space-y-0.5 text-xs text-slate-500 font-mono tabular-nums">
                        <div className="truncate">
                          {mesh.format} · {projection.triangleCount.toLocaleString()} tris ·{' '}
                          {projection.projectionTimeMs.toFixed(1)} ms ({projection.rendererBackend})
                        </div>
                        <div>
                          実寸: {projection.widthMm.toFixed(1)} × {projection.lengthMm.toFixed(1)} ×{' '}
                          {projection.heightMm.toFixed(1)} mm
                        </div>
                      </div>
                    ) : (
                      <p className="mt-1 text-xs text-slate-500">
                        STEP / IGES / STL / OBJ ファイルを読み込めます
                      </p>
                    )}
                  </div>
                </div>

                {cadError && (
                  <div className="mt-3 rounded-md border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700">
                    ✖ {cadError}
                  </div>
                )}
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                {/* Preset CAD Robots */}
                <section className="space-y-3 rounded-xl border border-slate-200 p-4 bg-white">
                  <div className="flex items-center justify-between">
                    <h3 className="text-xs font-bold text-slate-900">サンプルロボットCAD</h3>
                    <button
                      type="button"
                      onClick={onDownloadSampleStl}
                      className="inline-flex items-center gap-1 text-xs font-semibold text-blue-600 hover:text-blue-700 cursor-pointer"
                    >
                      <Download className="w-3.5 h-3.5" aria-hidden="true" />
                      <span>STL書き出し</span>
                    </button>
                  </div>
                  <div className="space-y-2">
                    {PRESET_ROBOTS.map((p) => {
                      const active =
                        mesh?.name.includes(p.buildMesh().name.split('.')[0]) || false;
                      return (
                        <button
                          key={p.id}
                          type="button"
                          onClick={() => onSelectPreset(p.id)}
                          className={`w-full text-left px-3 py-2.5 rounded-lg border transition-colors cursor-pointer ${
                            active
                              ? 'border-blue-600 bg-blue-50/70'
                              : 'border-slate-200 hover:bg-slate-50'
                          }`}
                        >
                          <div className="text-xs font-semibold text-slate-900">{p.name}</div>
                          <div className="text-[11px] text-slate-500 mt-0.5">{p.subtitle}</div>
                        </button>
                      );
                    })}
                  </div>
                </section>

                {/* Coordinate & Projection Controls */}
                <section className="space-y-3 rounded-xl border border-slate-200 p-4 bg-white">
                  <h3 className="text-xs font-bold text-slate-900">上面2D投影・座標軸設定</h3>

                  <div>
                    <div className="text-xs font-medium text-slate-700 mb-1">
                      CADの上方向 (Up軸)
                    </div>
                    <div className="grid grid-cols-3 gap-1 p-1 bg-slate-100 rounded-lg">
                      {(
                        [
                          { id: 'z', label: 'Z上 (標準)' },
                          { id: 'y', label: 'Y上' },
                          { id: 'x', label: 'X上' },
                        ] as const
                      ).map((ax) => (
                        <button
                          key={ax.id}
                          type="button"
                          onClick={() =>
                            onUpdateProjectionSettings({ ...projectionSettings, upAxis: ax.id })
                          }
                          className={`py-1.5 text-xs font-medium rounded transition-colors cursor-pointer ${
                            projectionSettings.upAxis === ax.id
                              ? 'bg-white text-slate-900 shadow-xs'
                              : 'text-slate-600'
                          }`}
                        >
                          {ax.label}
                        </button>
                      ))}
                    </div>
                  </div>

                  <div>
                    <div className="text-xs font-medium text-slate-700 mb-1">
                      機体前方の向き補正 (Yaw)
                    </div>
                    <div className="grid grid-cols-4 gap-1 p-1 bg-slate-100 rounded-lg">
                      {([0, 90, 180, 270] as const).map((deg) => (
                        <button
                          key={deg}
                          type="button"
                          onClick={() =>
                            onUpdateProjectionSettings({ ...projectionSettings, yawDeg: deg })
                          }
                          className={`py-1.5 font-mono text-xs font-medium rounded transition-colors cursor-pointer ${
                            projectionSettings.yawDeg === deg
                              ? 'bg-white text-slate-900 shadow-xs'
                              : 'text-slate-600'
                          }`}
                        >
                          {deg}°
                        </button>
                      ))}
                    </div>
                  </div>

                  <div>
                    <div className="text-xs font-medium text-slate-700 mb-1">CADデータの単位</div>
                    <div className="grid grid-cols-4 gap-1 p-1 bg-slate-100 rounded-lg">
                      {(['mm', 'cm', 'm', 'inch'] as const).map((u) => (
                        <button
                          key={u}
                          type="button"
                          onClick={() =>
                            onUpdateProjectionSettings({ ...projectionSettings, unit: u })
                          }
                          className={`py-1.5 font-mono text-xs font-medium rounded transition-colors cursor-pointer ${
                            projectionSettings.unit === u
                              ? 'bg-white text-slate-900 shadow-xs'
                              : 'text-slate-600'
                          }`}
                        >
                          {u}
                        </button>
                      ))}
                    </div>
                  </div>

                  <div>
                    <div className="text-xs font-medium text-slate-700 mb-1">
                      2D上面図の描画スタイル
                    </div>
                    <div className="grid grid-cols-2 gap-1 p-1 bg-slate-100 rounded-lg">
                      <button
                        type="button"
                        onClick={() =>
                          onUpdateProjectionSettings({ ...projectionSettings, style: 'shaded' })
                        }
                        className={`py-1.5 text-xs font-medium rounded transition-colors cursor-pointer ${
                          projectionSettings.style === 'shaded'
                            ? 'bg-white text-slate-900 shadow-xs'
                            : 'text-slate-600'
                        }`}
                      >
                        テクニカルシェード
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          onUpdateProjectionSettings({ ...projectionSettings, style: 'blueprint' })
                        }
                        className={`py-1.5 text-xs font-medium rounded transition-colors cursor-pointer ${
                          projectionSettings.style === 'blueprint'
                            ? 'bg-white text-slate-900 shadow-xs'
                            : 'text-slate-600'
                        }`}
                      >
                        CADライン図面
                      </button>
                    </div>
                  </div>

                  <div>
                    <div className="text-xs font-medium text-slate-700 mb-1">投影解像度</div>
                    <div className="grid grid-cols-3 gap-1 p-1 bg-slate-100 rounded-lg">
                      {[384, 512, 768].map((res) => (
                        <button
                          key={res}
                          type="button"
                          onClick={() =>
                            onUpdateProjectionSettings({ ...projectionSettings, resolution: res })
                          }
                          className={`py-1.5 font-mono text-xs font-medium rounded transition-colors cursor-pointer ${
                            projectionSettings.resolution === res
                              ? 'bg-white text-slate-900 shadow-xs'
                              : 'text-slate-600'
                          }`}
                        >
                          {res}px
                        </button>
                      ))}
                    </div>
                  </div>
                </section>
              </div>
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="px-5 py-2.5 border-t border-slate-200 bg-slate-50/70 flex items-center justify-end shrink-0">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-1.5 rounded-lg bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold cursor-pointer"
          >
            閉じる
          </button>
        </div>
    </FloatingWindow>
  );
};
