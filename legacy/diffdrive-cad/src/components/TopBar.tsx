import React from 'react';
import { PanelLeftClose, PanelLeftOpen, Settings, Upload } from 'lucide-react';

interface TopBarProps {
  onUploadClick: () => void;
  onOpenTechModal: (tab: 'language' | 'api') => void;
  onOpenSettings: () => void;
  isLeftPanelOpen: boolean;
  onToggleLeftPanel: () => void;
  onResetAll: () => void;
}

export const TopBar: React.FC<TopBarProps> = ({
  onUploadClick,
  onOpenTechModal,
  onOpenSettings,
  isLeftPanelOpen,
  onToggleLeftPanel,
  onResetAll,
}) => {
  return (
    <header className="h-14 shrink-0 bg-white border-b border-slate-200 px-4 sm:px-5 flex items-center justify-between gap-4 sm:gap-8">
      {/* Zone 1: Panel Toggle + Single text element wordmark */}
      <div className="flex items-center gap-2.5 shrink-0">
        <button
          type="button"
          onClick={onToggleLeftPanel}
          title={isLeftPanelOpen ? 'プログラム欄をしまう' : 'プログラム欄を開く'}
          aria-label={isLeftPanelOpen ? 'プログラム欄をしまう' : 'プログラム欄を開く'}
          className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border text-xs font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
            isLeftPanelOpen
              ? 'border-slate-200 bg-slate-50 text-slate-700 hover:bg-slate-100'
              : 'border-blue-200 bg-blue-50 text-blue-700 hover:bg-blue-100'
          }`}
        >
          {isLeftPanelOpen ? (
            <PanelLeftClose className="w-3.5 h-3.5" aria-hidden="true" />
          ) : (
            <PanelLeftOpen className="w-3.5 h-3.5" aria-hidden="true" />
          )}
          <span className="hidden sm:inline">
            {isLeftPanelOpen ? 'プログラム' : 'プログラムを開く'}
          </span>
        </button>

        <span className="text-base font-bold tracking-tight text-slate-900 whitespace-nowrap shrink-0">
          DiffDrive CAD
        </span>
      </div>

      {/* Zone 2: Concise single-line navigation links */}
      <nav className="hidden lg:flex items-center gap-6 text-sm font-medium text-slate-600">
        <button
          type="button"
          onClick={() => onOpenTechModal('language')}
          className="hover:text-slate-900 hover:underline underline-offset-4 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
        >
          CAD高速変換言語の調査
        </button>
        <button
          type="button"
          onClick={() => onOpenTechModal('api')}
          className="hover:text-slate-900 hover:underline underline-offset-4 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
        >
          制御API (tank / spin / pivot)
        </button>
        <button
          type="button"
          onClick={onResetAll}
          className="hover:text-slate-900 hover:underline underline-offset-4 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
        >
          位置リセット
        </button>
      </nav>

      {/* Zone 3: Settings & Primary CAD Upload Action */}
      <div className="flex items-center gap-2 shrink-0">
        <button
          type="button"
          onClick={onOpenSettings}
          title="機体・センサ・速度・CAD投影設定"
          className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-slate-700 bg-white hover:bg-slate-50 border border-slate-200 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
        >
          <Settings className="w-3.5 h-3.5 text-slate-600" aria-hidden="true" />
          <span>設定</span>
        </button>

        <button
          type="button"
          onClick={onUploadClick}
          className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold text-white bg-blue-600 hover:bg-blue-700 active:bg-blue-800 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-600"
        >
          <Upload className="w-3.5 h-3.5" aria-hidden="true" />
          <span>CADをアップロード</span>
        </button>
      </div>
    </header>
  );
};
