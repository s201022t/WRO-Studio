import React from 'react';
import { Pause, Play, RotateCcw, SkipForward } from 'lucide-react';

interface PlaybackTransportBarProps {
  isPlaying: boolean;
  hasScriptError: boolean;
  commandCount: number;
  isFinished: boolean;
  playbackSpeed: number;
  onPlaybackSpeedChange: (speed: number) => void;
  onTogglePlay: () => void;
  onStepCommand: () => void;
  onResetSim: () => void;
}

export const PlaybackTransportBar: React.FC<PlaybackTransportBarProps> = ({
  isPlaying,
  hasScriptError,
  commandCount,
  isFinished,
  playbackSpeed,
  onPlaybackSpeedChange,
  onTogglePlay,
  onStepCommand,
  onResetSim,
}) => {
  return (
    <div className="flex flex-wrap items-center justify-between gap-2">
      <div className="flex items-center gap-1.5">
        <button
          type="button"
          onClick={onTogglePlay}
          disabled={hasScriptError || commandCount === 0}
          className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-40 ${
            isPlaying
              ? 'bg-amber-600 hover:bg-amber-700 text-white'
              : 'bg-blue-600 hover:bg-blue-700 text-white'
          }`}
        >
          {isPlaying ? (
            <>
              <Pause className="w-3.5 h-3.5" aria-hidden="true" />
              <span>一時停止</span>
            </>
          ) : (
            <>
              <Play className="w-3.5 h-3.5" aria-hidden="true" />
              <span>実行</span>
            </>
          )}
        </button>

        <button
          type="button"
          onClick={onStepCommand}
          disabled={isPlaying || hasScriptError || isFinished || commandCount === 0}
          title="1コマンドだけ進める"
          className="inline-flex items-center gap-1 px-2.5 py-2 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-xs font-medium text-slate-700 disabled:opacity-40 whitespace-nowrap shrink-0 cursor-pointer"
        >
          <SkipForward className="w-3.5 h-3.5" aria-hidden="true" />
          <span>ステップ</span>
        </button>

        <button
          type="button"
          onClick={onResetSim}
          title="ロボットをスタート位置に戻す"
          className="inline-flex items-center gap-1 px-2.5 py-2 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-xs font-medium text-slate-700 whitespace-nowrap shrink-0 cursor-pointer"
        >
          <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
          <span>リセット</span>
        </button>
      </div>

      <div className="flex items-center gap-1 text-xs">
        {[0.5, 1, 2, 4].map((spd) => (
          <button
            key={spd}
            type="button"
            onClick={() => onPlaybackSpeedChange(spd)}
            className={`px-2 py-1 rounded font-mono text-[11px] tabular-nums transition-colors cursor-pointer ${
              playbackSpeed === spd
                ? 'bg-slate-900 text-white'
                : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
            }`}
          >
            {spd}x
          </button>
        ))}
      </div>
    </div>
  );
};
