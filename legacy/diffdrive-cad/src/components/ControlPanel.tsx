import React from 'react';
import { Code2, PanelLeftClose, Settings } from 'lucide-react';
import { RobotCommand } from '../types/robot';
import { SimulationState } from '../sim/kinematics';
import { PlaybackTransportBar } from './PlaybackTransportBar';

interface ControlPanelProps {
  script: string;
  onScriptChange: (val: string) => void;
  scriptError: string | null;
  commands: RobotCommand[];
  simState: SimulationState;
  isPlaying: boolean;
  playbackSpeed: number;
  onPlaybackSpeedChange: (speed: number) => void;
  onTogglePlay: () => void;
  onStepCommand: () => void;
  onResetSim: () => void;
  cadError: string | null;
  onOpenSettings: (tab?: 'tuning' | 'cad') => void;
  onCollapsePanel: () => void;
}

export const ControlPanel: React.FC<ControlPanelProps> = ({
  script,
  onScriptChange,
  scriptError,
  commands,
  simState,
  isPlaying,
  playbackSpeed,
  onPlaybackSpeedChange,
  onTogglePlay,
  onStepCommand,
  onResetSim,
  cadError,
  onOpenSettings,
  onCollapsePanel,
}) => {
  const insertSnippet = (snippet: string) => {
    const trimmed = script.endsWith('\n') || script.length === 0 ? script : `${script}\n`;
    onScriptChange(`${trimmed}${snippet}\n`);
  };

  return (
    <aside className="w-full lg:w-[410px] xl:w-[440px] shrink-0 bg-white border-b lg:border-b-0 lg:border-r border-slate-200 flex flex-col h-[46vh] lg:h-full overflow-hidden">
      {/* Compact Header: Program Title + Settings & Collapse Actions */}
      <div className="px-4 py-2.5 border-b border-slate-200 bg-slate-50/70 flex items-center justify-between gap-2 shrink-0">
        <div className="flex items-center gap-2 min-w-0">
          <Code2 className="w-4 h-4 text-blue-600 shrink-0" aria-hidden="true" />
          <h2 className="text-xs font-bold text-slate-900 truncate">制御プログラム</h2>
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          <button
            type="button"
            onClick={() => onOpenSettings('tuning')}
            title="機体・センサ・速度・CAD投影設定を開く"
            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-slate-200 bg-white hover:bg-slate-100 text-xs font-semibold text-slate-700 transition-colors cursor-pointer"
          >
            <Settings className="w-3.5 h-3.5 text-slate-600" aria-hidden="true" />
            <span>設定</span>
          </button>

          <button
            type="button"
            onClick={onCollapsePanel}
            title="左のプログラム欄をしまう"
            aria-label="プログラム欄をしまう"
            className="inline-flex items-center gap-1 px-2 py-1 rounded-lg border border-slate-200 bg-white hover:bg-slate-100 text-xs font-medium text-slate-600 hover:text-slate-900 transition-colors cursor-pointer"
          >
            <PanelLeftClose className="w-3.5 h-3.5" aria-hidden="true" />
            <span className="hidden sm:inline">しまう</span>
          </button>
        </div>
      </div>

      {/* Main Programming Workspace */}
      <div className="flex-1 min-h-0 flex flex-col overflow-y-auto p-4 gap-3.5">
        {cadError && (
          <div className="rounded-md border border-red-200 bg-red-50 px-2.5 py-2 text-xs text-red-700 flex items-center justify-between gap-2 shrink-0">
            <span className="truncate">✖ {cadError}</span>
            <button
              type="button"
              onClick={() => onOpenSettings('cad')}
              className="text-[11px] font-semibold underline shrink-0 cursor-pointer"
            >
              CAD設定
            </button>
          </div>
        )}

        {/* Playback Transport Bar */}
        <div className="shrink-0">
          <PlaybackTransportBar
            isPlaying={isPlaying}
            hasScriptError={!!scriptError}
            commandCount={commands.length}
            isFinished={simState.finished}
            playbackSpeed={playbackSpeed}
            onPlaybackSpeedChange={onPlaybackSpeedChange}
            onTogglePlay={onTogglePlay}
            onStepCommand={onStepCommand}
            onResetSim={onResetSim}
          />
        </div>

        {/* Quick Insert Function Chips */}
        <div className="space-y-1.5 shrink-0">
          <div className="flex items-center justify-between text-[11px] text-slate-500">
            <span className="font-medium">C++構文・関数テンプレートを追記</span>
            <span className="font-mono">回転: +右 / -左</span>
          </div>
          <div className="flex flex-wrap gap-1.5">
            <button
              type="button"
              onClick={() => insertSnippet('tank(300, 70);')}
              className="px-2 py-1 rounded border border-slate-200 bg-slate-50 hover:bg-blue-50 hover:border-blue-200 text-[11px] font-mono text-slate-700 cursor-pointer"
            >
              + tank(300, 70)
            </button>
            <button
              type="button"
              onClick={() => insertSnippet('spin(90, 55);')}
              className="px-2 py-1 rounded border border-slate-200 bg-slate-50 hover:bg-blue-50 hover:border-blue-200 text-[11px] font-mono text-slate-700 cursor-pointer"
            >
              + spin(90, 55)
            </button>
            <button
              type="button"
              onClick={() => insertSnippet('pivot(90, 60, "right");')}
              className="px-2 py-1 rounded border border-slate-200 bg-slate-50 hover:bg-blue-50 hover:border-blue-200 text-[11px] font-mono text-slate-700 cursor-pointer"
            >
              + pivot(90, 60, "right")
            </button>
            <button
              type="button"
              onClick={() => insertSnippet('pivot(-90, 60, "left");')}
              className="px-2 py-1 rounded border border-slate-200 bg-slate-50 hover:bg-blue-50 hover:border-blue-200 text-[11px] font-mono text-slate-700 cursor-pointer"
            >
              + pivot(-90, 60, "left")
            </button>
            <button
              type="button"
              onClick={() => insertSnippet('line(500, 70);')}
              className="px-2 py-1 rounded border border-emerald-200 bg-emerald-50/70 hover:bg-emerald-100 text-[11px] font-mono text-emerald-800 cursor-pointer"
            >
              + line(500, 70)
            </button>
            <button
              type="button"
              onClick={() => insertSnippet('tline(300, 70);')}
              className="px-2 py-1 rounded border border-emerald-200 bg-emerald-50/70 hover:bg-emerald-100 text-[11px] font-mono text-emerald-800 cursor-pointer"
            >
              + tline(300, 70)
            </button>
            <button
              type="button"
              onClick={() =>
                insertSnippet('for (int i = 0; i < 4; i++) {\n  tank(300, 70);\n  spin(90, 55);\n}')
              }
              className="px-2 py-1 rounded border border-slate-200 bg-slate-50 hover:bg-blue-50 hover:border-blue-200 text-[11px] font-mono text-slate-700 cursor-pointer"
            >
              + for (int i = 0; ...)
            </button>
            <button
              type="button"
              onClick={() =>
                insertSnippet('void moveStep(int mm) {\n  tank(mm, 70);\n  pivot(90, 60, "right");\n}')
              }
              className="px-2 py-1 rounded border border-slate-200 bg-slate-50 hover:bg-blue-50 hover:border-blue-200 text-[11px] font-mono text-slate-700 cursor-pointer"
            >
              + void 関数()
            </button>
          </div>
        </div>

        {/* Code Editor (expands cleanly to fill available vertical height) */}
        <div className="flex-1 min-h-[200px] flex flex-col">
          <textarea
            value={script}
            onChange={(e) => onScriptChange(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Tab') {
                e.preventDefault();
                const el = e.currentTarget;
                const start = el.selectionStart;
                const end = el.selectionEnd;
                const nextVal = `${script.slice(0, start)}  ${script.slice(end)}`;
                onScriptChange(nextVal);
                requestAnimationFrame(() => {
                  el.selectionStart = el.selectionEnd = start + 2;
                });
              }
            }}
            spellCheck={false}
            aria-label="C++スタイル ロボット制御スクリプトエディタ"
            className="code-editor flex-1 min-h-[180px] w-full rounded-lg border border-slate-200 bg-slate-950 text-slate-100 p-3 text-xs leading-5 focus:outline-none focus:ring-2 focus:ring-blue-600/40 resize-none"
          />
          {scriptError && (
            <div className="mt-2 rounded-md border border-red-200 bg-red-50 px-2.5 py-2 text-xs text-red-700 shrink-0">
              ✖ 構文エラー: {scriptError}
            </div>
          )}
        </div>

        {/* Execution Command Queue */}
        <div className="border-t border-slate-200 pt-3 shrink-0">
          <div className="flex items-center justify-between text-xs mb-2">
            <span className="font-semibold text-slate-700">
              実行キュー ({commands.length} ステップ)
            </span>
            <span className="font-mono text-[11px] text-slate-500 tabular-nums">
              {Math.min(simState.runtime.index + (simState.finished ? 0 : 1), commands.length)} /{' '}
              {commands.length}
            </span>
          </div>

          <div className="max-h-40 overflow-y-auto divide-y divide-slate-100 border border-slate-200 rounded-lg">
            {commands.length === 0 ? (
              <div className="p-3 text-xs text-slate-400 text-center">
                有効なコマンドがありません
              </div>
            ) : (
              commands.map((cmd, i) => {
                const isActive = !simState.finished && i === simState.runtime.index;
                const isDone = simState.finished || i < simState.runtime.index;
                return (
                  <div
                    key={cmd.id}
                    className={`px-2.5 py-1.5 flex items-center justify-between text-xs font-mono tabular-nums ${
                      isActive
                        ? 'bg-blue-50 text-blue-800 font-semibold'
                        : isDone
                        ? 'text-slate-400 bg-slate-50/50'
                        : 'text-slate-700'
                    }`}
                  >
                    <div className="flex items-center gap-2 truncate">
                      <span className="w-5 text-[10px] text-slate-400">
                        {String(i + 1).padStart(2, '0')}
                      </span>
                      <span className="truncate">{cmd.label}</span>
                    </div>
                    <span className="text-[10px] shrink-0 ml-2">
                      {isActive
                        ? `${Math.round(simState.motion.commandProgress * 100)}%`
                        : isDone
                        ? '完了'
                        : '待機'}
                    </span>
                  </div>
                );
              })
            )}
          </div>
        </div>
      </div>
    </aside>
  );
};
