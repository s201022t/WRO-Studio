import React, { useEffect, useRef, useState } from 'react';
import {
  Box,
  Lock,
  Move,
  RotateCcw,
  Upload,
} from 'lucide-react';
import { FloatingWindow } from './FloatingWindow';
import {
  CadMesh,
  CadUnit,
  ObstacleBox,
  Point2D,
  ProjectionSettings,
  ProjectionStyle,
  TopDownProjection,
  UpAxis,
} from '../types/robot';
import { parseCadFile } from '../cad/cadParser';
import { projectCadTopDown } from '../cad/topDownProjector';

export interface ObjectCadAsset {
  id: string;
  mesh: CadMesh;
  settings: ProjectionSettings;
  projection: TopDownProjection;
}

export interface ObjectPlacementTemplate {
  shapeMode: 'box' | 'cad';
  movable: boolean;
  massRatio: number;
  widthMm: number;
  heightMm: number;
  angleDeg: number;
  selectedCadId: string | null;
}

export const DEFAULT_OBJECT_PLACEMENT_TEMPLATE: ObjectPlacementTemplate = {
  shapeMode: 'box',
  movable: true,
  massRatio: 0.45,
  widthMm: 100,
  heightMm: 100,
  angleDeg: 0,
  selectedCadId: null,
};

interface ObjectPlacementModalProps {
  open: boolean;
  initialPoint: Point2D | null;
  template: ObjectPlacementTemplate;
  cadAssets: ObjectCadAsset[];
  objectIndex: number;
  onAddCadAsset: (asset: ObjectCadAsset) => void;
  onUpdateCadAsset: (asset: ObjectCadAsset) => void;
  onClose: () => void;
  onConfirm: (obstacle: ObstacleBox, nextTemplate: ObjectPlacementTemplate) => void;
}

const DEFAULT_OBJ_PROJ_SETTINGS: ProjectionSettings = {
  upAxis: 'z',
  yawDeg: 0,
  unit: 'mm',
  style: 'shaded',
  resolution: 256,
};

export const ObjectPlacementModal: React.FC<ObjectPlacementModalProps> = ({
  open,
  initialPoint,
  template,
  cadAssets,
  objectIndex,
  onAddCadAsset,
  onUpdateCadAsset,
  onClose,
  onConfirm,
}) => {
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const [shapeMode, setShapeMode] = useState<'box' | 'cad'>(template.shapeMode);
  const [movable, setMovable] = useState<boolean>(template.movable);
  const [massRatio, setMassRatio] = useState<number>(template.massRatio);
  const [widthMm, setWidthMm] = useState<number>(template.widthMm);
  const [heightMm, setHeightMm] = useState<number>(template.heightMm);
  const [xMm, setXMm] = useState<number>(initialPoint?.x ?? 500);
  const [yMm, setYMm] = useState<number>(initialPoint?.y ?? 500);
  const [angleDeg, setAngleDeg] = useState<number>(template.angleDeg);
  const [label, setLabel] = useState<string>(`オブジェクト #${objectIndex}`);
  const [selectedCadId, setSelectedCadId] = useState<string | null>(template.selectedCadId);

  const [isParsing, setIsParsing] = useState(false);
  const [cadError, setCadError] = useState<string | null>(null);
  const [isDragging, setIsDragging] = useState(false);

  useEffect(() => {
    if (!open) return;
    setShapeMode(template.shapeMode);
    setMovable(template.movable);
    setMassRatio(template.massRatio);
    setWidthMm(template.widthMm);
    setHeightMm(template.heightMm);
    setXMm(initialPoint ? Math.round(initialPoint.x) : 500);
    setYMm(initialPoint ? Math.round(initialPoint.y) : 500);
    setAngleDeg(template.angleDeg);
    const activeCad = cadAssets.find((a) => a.id === template.selectedCadId) ?? cadAssets[0] ?? null;
    setSelectedCadId(activeCad?.id ?? null);
    setLabel(
      template.shapeMode === 'cad' && activeCad
        ? `${activeCad.mesh.name.replace(/\.[^.]+$/, '')} #${objectIndex}`
        : `オブジェクト #${objectIndex}`
    );
    setCadError(null);
  }, [cadAssets, initialPoint, objectIndex, open, template]);

  if (!open) return null;

  const activeAsset = cadAssets.find((a) => a.id === selectedCadId) ?? null;

  const handleCadFile = async (file: File) => {
    setCadError(null);
    setIsParsing(true);
    try {
      const mesh = await parseCadFile(file);
      const settings: ProjectionSettings = { ...DEFAULT_OBJ_PROJ_SETTINGS };
      const projection = projectCadTopDown(mesh, settings);
      const asset: ObjectCadAsset = {
        id: `objcad-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        mesh,
        settings,
        projection,
      };
      onAddCadAsset(asset);
      setSelectedCadId(asset.id);
      setShapeMode('cad');
      const baseName = mesh.name.replace(/\.[^.]+$/, '');
      setLabel(`${baseName} #${objectIndex}`);
    } catch (err) {
      setCadError(err instanceof Error ? err.message : 'CADファイルの解析に失敗しました。');
    } finally {
      setIsParsing(false);
    }
  };

  const updateActiveCadSettings = (patch: Partial<ProjectionSettings>) => {
    if (!activeAsset) return;
    try {
      const nextSettings = { ...activeAsset.settings, ...patch };
      const nextProj = projectCadTopDown(activeAsset.mesh, nextSettings);
      onUpdateCadAsset({
        ...activeAsset,
        settings: nextSettings,
        projection: nextProj,
      });
      setCadError(null);
    } catch (err) {
      setCadError(err instanceof Error ? err.message : 'CAD再投影に失敗しました。');
    }
  };

  const canConfirm =
    !isParsing && (shapeMode === 'box' || (shapeMode === 'cad' && activeAsset !== null));

  const handleConfirm = () => {
    if (!canConfirm) return;
    const thetaRad = (angleDeg * Math.PI) / 180;
    const isCad = shapeMode === 'cad' && activeAsset !== null;
    const effW = isCad ? activeAsset.projection.widthMm : Math.max(10, widthMm);
    const effH = isCad ? activeAsset.projection.lengthMm : Math.max(10, heightMm);

    const newObstacle: ObstacleBox = {
      id: `obs-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
      xMm,
      yMm,
      widthMm: effW,
      heightMm: effH,
      thetaRad,
      label: label.trim() || `オブジェクト #${objectIndex}`,
      movable,
      massRatio: movable ? Math.max(0.1, Math.min(5, massRatio)) : undefined,
      projection: isCad ? activeAsset.projection : null,
      cadName: isCad ? activeAsset.mesh.name : undefined,
    };

    const nextTemplate: ObjectPlacementTemplate = {
      shapeMode,
      movable,
      massRatio,
      widthMm,
      heightMm,
      angleDeg,
      selectedCadId: isCad ? activeAsset.id : selectedCadId,
    };

    onConfirm(newObstacle, nextTemplate);
  };

  return (
    <FloatingWindow
      open={open}
      title="オブジェクト配置設定"
      icon={<Box className="w-4 h-4 text-blue-600" aria-hidden="true" />}
      onClose={onClose}
      boundsMode="viewport"
      anchor="center"
      initialWidth={540}
      initialHeight={610}
      minWidth={330}
      minHeight={280}
      bodyClassName="flex flex-col overflow-hidden"
    >
      <input
        ref={fileInputRef}
        type="file"
        accept=".step,.stp,.iges,.igs,.brep,.stl,.obj"
        className="hidden"
        onChange={(e) => {
          const file = e.target.files?.[0];
          if (file) handleCadFile(file);
          e.target.value = '';
        }}
      />

      <div className="p-4 space-y-4 flex-1 overflow-y-auto text-xs">
          {/* 1. Physics Mode Selection */}
          <div className="space-y-1.5">
            <div className="font-bold text-slate-800">1. 物理演算・衝突時の動作</div>
            <div className="grid grid-cols-2 gap-2.5">
              <button
                type="button"
                onClick={() => setMovable(true)}
                className={`text-left rounded-lg border-2 p-2.5 transition-colors cursor-pointer ${
                  movable
                    ? 'border-sky-600 bg-sky-50/80 text-slate-900'
                    : 'border-slate-200 bg-white hover:bg-slate-50 text-slate-700'
                }`}
              >
                <div className="flex items-center gap-1.5 font-bold text-xs">
                  <Move
                    className={`w-3.5 h-3.5 ${movable ? 'text-sky-600' : 'text-slate-400'}`}
                    aria-hidden="true"
                  />
                  <span>物理演算で動く（可動）</span>
                </div>
                <p className="mt-1 text-[11px] text-slate-500 leading-snug">
                  ロボットが当たると押されて移動・回転します。
                </p>
              </button>

              <button
                type="button"
                onClick={() => setMovable(false)}
                className={`text-left rounded-lg border-2 p-2.5 transition-colors cursor-pointer ${
                  !movable
                    ? 'border-red-600 bg-red-50/80 text-slate-900'
                    : 'border-slate-200 bg-white hover:bg-slate-50 text-slate-700'
                }`}
              >
                <div className="flex items-center gap-1.5 font-bold text-xs">
                  <Lock
                    className={`w-3.5 h-3.5 ${!movable ? 'text-red-600' : 'text-slate-400'}`}
                    aria-hidden="true"
                  />
                  <span>ぶつかっても動かない（固定）</span>
                </div>
                <p className="mt-1 text-[11px] text-slate-500 leading-snug">
                  固定障害物・壁としてロボットを止めたり沿わせたりします。
                </p>
              </button>
            </div>

            {movable && (
              <div className="flex items-center justify-between gap-2 rounded-lg border border-sky-200 bg-sky-50/50 px-2.5 py-1.5">
                <span className="text-[11px] font-medium text-slate-700">
                  重さ（押しにくさ）
                </span>
                <div className="flex items-center gap-1">
                  {[
                    { label: '軽(0.2)', val: 0.2 },
                    { label: '標準(0.45)', val: 0.45 },
                    { label: '重(1.0)', val: 1.0 },
                  ].map((preset) => (
                    <button
                      key={preset.val}
                      type="button"
                      onClick={() => setMassRatio(preset.val)}
                      className={`px-2 py-0.5 rounded border text-[10px] font-medium cursor-pointer ${
                        Math.abs(massRatio - preset.val) < 0.03
                          ? 'bg-sky-600 border-sky-600 text-white'
                          : 'bg-white border-slate-200 text-slate-700 hover:bg-slate-50'
                      }`}
                    >
                      {preset.label}
                    </button>
                  ))}
                  <input
                    type="number"
                    min={0.1}
                    max={5}
                    step={0.05}
                    value={massRatio}
                    onChange={(e) =>
                      setMassRatio(Math.max(0.1, Math.min(5, Number(e.target.value) || 0.45)))
                    }
                    className="w-14 px-1.5 py-0.5 rounded border border-slate-200 bg-white text-right font-mono text-[11px] tabular-nums"
                  />
                </div>
              </div>
            )}
          </div>

          {/* 2. Shape / CAD Upload */}
          <div className="space-y-2 border-t border-slate-200 pt-3">
            <div className="flex items-center justify-between gap-2">
              <span className="font-bold text-slate-800">2. 形状・CADデータ</span>
              <div className="inline-flex rounded-lg border border-slate-200 bg-slate-100 p-0.5">
                <button
                  type="button"
                  onClick={() => setShapeMode('box')}
                  className={`px-2.5 py-1 rounded-md text-[11px] font-semibold cursor-pointer ${
                    shapeMode === 'box'
                      ? 'bg-white text-slate-900 shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  箱型 (サイズ指定)
                </button>
                <button
                  type="button"
                  onClick={() => setShapeMode('cad')}
                  className={`px-2.5 py-1 rounded-md text-[11px] font-semibold cursor-pointer ${
                    shapeMode === 'cad'
                      ? 'bg-white text-slate-900 shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  CADデータをアップロード
                </button>
              </div>
            </div>

            {shapeMode === 'box' ? (
              <div className="space-y-2 rounded-lg border border-slate-200 bg-slate-50/70 p-2.5">
                <div className="grid grid-cols-2 gap-2.5 font-mono tabular-nums">
                  <label className="space-y-0.5">
                    <span className="font-sans text-[11px] text-slate-600">幅 W (mm)</span>
                    <input
                      type="number"
                      min={10}
                      max={1000}
                      step={1}
                      value={widthMm}
                      onChange={(e) =>
                        setWidthMm(Math.max(10, Math.min(1000, Number(e.target.value) || 10)))
                      }
                      className="w-full px-2 py-1 rounded border border-slate-200 bg-white text-right"
                    />
                  </label>
                  <label className="space-y-0.5">
                    <span className="font-sans text-[11px] text-slate-600">奥行 H (mm)</span>
                    <input
                      type="number"
                      min={10}
                      max={1000}
                      step={1}
                      value={heightMm}
                      onChange={(e) =>
                        setHeightMm(Math.max(10, Math.min(1000, Number(e.target.value) || 10)))
                      }
                      className="w-full px-2 py-1 rounded border border-slate-200 bg-white text-right"
                    />
                  </label>
                </div>
                <div className="flex items-center gap-1.5">
                  <span className="text-[11px] text-slate-500">プリセット:</span>
                  {[50, 100, 140, 200].map((s) => (
                    <button
                      key={s}
                      type="button"
                      onClick={() => {
                        setWidthMm(s);
                        setHeightMm(s);
                      }}
                      className="px-2 py-0.5 rounded border border-slate-200 bg-white hover:bg-slate-100 text-[10px] font-mono text-slate-700 cursor-pointer"
                    >
                      {s}×{s}
                    </button>
                  ))}
                </div>
              </div>
            ) : (
              <div className="space-y-2">
                <div
                  onDragOver={(e) => {
                    e.preventDefault();
                    setIsDragging(true);
                  }}
                  onDragLeave={() => setIsDragging(false)}
                  onDrop={(e) => {
                    e.preventDefault();
                    setIsDragging(false);
                    const file = e.dataTransfer.files?.[0];
                    if (file) handleCadFile(file);
                  }}
                  onClick={() => fileInputRef.current?.click()}
                  className={`rounded-lg border-2 border-dashed p-3 text-center transition-colors cursor-pointer ${
                    isDragging
                      ? 'border-blue-500 bg-blue-50'
                      : 'border-slate-300 bg-slate-50/70 hover:border-blue-400 hover:bg-blue-50/40'
                  }`}
                >
                  {isParsing ? (
                    <div className="flex items-center justify-center gap-2 text-blue-700 font-semibold">
                      <RotateCcw className="w-4 h-4 animate-spin" />
                      <span>CADデータ解析中...</span>
                    </div>
                  ) : (
                    <div className="space-y-1">
                      <div className="inline-flex items-center gap-1.5 font-semibold text-blue-700">
                        <Upload className="w-3.5 h-3.5" aria-hidden="true" />
                        <span>オブジェクトのCADファイルを選択 / ドロップ</span>
                      </div>
                      <div className="text-[10px] text-slate-500">
                        STEP (.stp/.step) · IGES (.igs/.iges) · STL (.stl) · OBJ (.obj) · BREP
                      </div>
                    </div>
                  )}
                </div>

                {cadError && (
                  <div className="rounded-lg border border-red-200 bg-red-50 px-2.5 py-1.5 text-[11px] text-red-700">
                    {cadError}
                  </div>
                )}

                {cadAssets.length > 0 && (
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span className="text-[10px] text-slate-500">読込済みCAD:</span>
                    {cadAssets.map((a) => (
                      <button
                        key={a.id}
                        type="button"
                        onClick={() => {
                          setSelectedCadId(a.id);
                          const baseName = a.mesh.name.replace(/\.[^.]+$/, '');
                          setLabel(`${baseName} #${objectIndex}`);
                        }}
                        className={`px-2 py-0.5 rounded border text-[10px] font-medium cursor-pointer ${
                          a.id === selectedCadId
                            ? 'bg-blue-600 border-blue-600 text-white'
                            : 'bg-white border-slate-200 text-slate-700 hover:bg-slate-50'
                        }`}
                      >
                        {a.mesh.name}
                      </button>
                    ))}
                  </div>
                )}

                {activeAsset && (
                  <div className="rounded-lg border border-slate-200 bg-slate-50/70 p-2.5 flex gap-3 items-center">
                    <div className="w-20 h-20 rounded-md border border-slate-200 bg-white flex items-center justify-center overflow-hidden shrink-0 p-1">
                      <img
                        src={activeAsset.projection.imageDataUrl}
                        alt={activeAsset.mesh.name}
                        className="max-w-full max-h-full object-contain"
                      />
                    </div>
                    <div className="flex-1 min-w-0 space-y-1.5">
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-semibold text-slate-900 truncate">
                          {activeAsset.mesh.name}
                        </span>
                        <span className="font-mono text-[10px] text-slate-500 shrink-0 tabular-nums">
                          {activeAsset.projection.widthMm.toFixed(1)} ×{' '}
                          {activeAsset.projection.lengthMm.toFixed(1)} mm
                        </span>
                      </div>
                      <div className="grid grid-cols-3 gap-1.5 text-[10px]">
                        <label className="space-y-0.5">
                          <span className="text-slate-500 block">上方向軸</span>
                          <select
                            value={activeAsset.settings.upAxis}
                            onChange={(e) =>
                              updateActiveCadSettings({ upAxis: e.target.value as UpAxis })
                            }
                            className="w-full px-1.5 py-1 rounded border border-slate-200 bg-white"
                          >
                            <option value="z">Z軸上</option>
                            <option value="y">Y軸上</option>
                            <option value="x">X軸上</option>
                          </select>
                        </label>
                        <label className="space-y-0.5">
                          <span className="text-slate-500 block">CAD回転</span>
                          <select
                            value={activeAsset.settings.yawDeg}
                            onChange={(e) =>
                              updateActiveCadSettings({
                                yawDeg: Number(e.target.value) as 0 | 90 | 180 | 270,
                              })
                            }
                            className="w-full px-1.5 py-1 rounded border border-slate-200 bg-white"
                          >
                            <option value={0}>0°</option>
                            <option value={90}>90°</option>
                            <option value={180}>180°</option>
                            <option value={270}>270°</option>
                          </select>
                        </label>
                        <label className="space-y-0.5">
                          <span className="text-slate-500 block">CAD単位</span>
                          <select
                            value={activeAsset.settings.unit}
                            onChange={(e) =>
                              updateActiveCadSettings({ unit: e.target.value as CadUnit })
                            }
                            className="w-full px-1.5 py-1 rounded border border-slate-200 bg-white"
                          >
                            <option value="mm">mm</option>
                            <option value="cm">cm</option>
                            <option value="m">m</option>
                            <option value="inch">inch</option>
                          </select>
                        </label>
                      </div>
                      <div className="flex items-center gap-2 text-[10px]">
                        <span className="text-slate-500">表示:</span>
                        {(['shaded', 'blueprint'] as ProjectionStyle[]).map((st) => (
                          <button
                            key={st}
                            type="button"
                            onClick={() => updateActiveCadSettings({ style: st })}
                            className={`px-2 py-0.5 rounded border cursor-pointer ${
                              activeAsset.settings.style === st
                                ? 'bg-slate-800 border-slate-800 text-white'
                                : 'bg-white border-slate-200 text-slate-600'
                            }`}
                          >
                            {st === 'shaded' ? '陰影CAD' : '青図'}
                          </button>
                        ))}
                      </div>
                    </div>
                  </div>
                )}
              </div>
            )}
          </div>

          {/* 3. Coordinates & Orientation & Name */}
          <div className="space-y-2 border-t border-slate-200 pt-3">
            <div className="font-bold text-slate-800">3. 配置座標・向き・名前</div>
            <div className="grid grid-cols-4 gap-2 font-mono tabular-nums">
              <label className="col-span-4 sm:col-span-1 space-y-0.5">
                <span className="font-sans text-[11px] text-slate-600">名前</span>
                <input
                  type="text"
                  value={label}
                  onChange={(e) => setLabel(e.target.value)}
                  className="w-full px-2 py-1 rounded border border-slate-200 bg-white font-sans"
                />
              </label>
              <label className="space-y-0.5">
                <span className="font-sans text-[11px] text-slate-600">X (mm)</span>
                <input
                  type="number"
                  step={1}
                  value={xMm}
                  onChange={(e) => setXMm(Number(e.target.value) || 0)}
                  className="w-full px-2 py-1 rounded border border-slate-200 bg-white text-right"
                />
              </label>
              <label className="space-y-0.5">
                <span className="font-sans text-[11px] text-slate-600">Y (mm)</span>
                <input
                  type="number"
                  step={1}
                  value={yMm}
                  onChange={(e) => setYMm(Number(e.target.value) || 0)}
                  className="w-full px-2 py-1 rounded border border-slate-200 bg-white text-right"
                />
              </label>
              <label className="space-y-0.5">
                <span className="font-sans text-[11px] text-slate-600">配置角度 (°)</span>
                <input
                  type="number"
                  step={5}
                  value={angleDeg}
                  onChange={(e) => setAngleDeg(Number(e.target.value) || 0)}
                  className="w-full px-2 py-1 rounded border border-slate-200 bg-white text-right"
                />
              </label>
            </div>
          </div>
        </div>

        {/* Footer */}
        <div className="flex items-center justify-end gap-2 px-4 py-3 border-t border-slate-200 bg-slate-50 shrink-0">
          <button
            type="button"
            onClick={onClose}
            className="px-3.5 py-1.5 rounded-lg border border-slate-200 bg-white hover:bg-slate-100 text-xs font-medium text-slate-700 cursor-pointer"
          >
            キャンセル
          </button>
          <button
            type="button"
            disabled={!canConfirm}
            onClick={handleConfirm}
            className={`px-4 py-1.5 rounded-lg text-xs font-semibold text-white transition-colors ${
              canConfirm
                ? 'bg-blue-600 hover:bg-blue-700 cursor-pointer'
                : 'bg-slate-300 cursor-not-allowed'
            }`}
          >
            この場所に配置する
          </button>
        </div>
    </FloatingWindow>
  );
};
