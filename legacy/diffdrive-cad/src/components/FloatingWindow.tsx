import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Maximize2, Minimize2, Minus, Square, X } from 'lucide-react';

let containerZCounter = 25;
let viewportZCounter = 60;

export type FloatingWindowMode = 'normal' | 'minimized' | 'maximized';

interface FloatingRect {
  x: number;
  y: number;
  width: number;
  height: number | null;
}

interface FloatingWindowProps {
  open: boolean;
  title: string;
  icon?: React.ReactNode;
  headerExtra?: React.ReactNode;
  onClose?: () => void;
  closeLabel?: string;
  boundsMode: 'viewport' | 'container';
  containerRef?: React.RefObject<HTMLElement | null>;
  initialWidth: number;
  initialHeight?: number | null;
  minWidth?: number;
  minHeight?: number;
  anchor?: 'center' | 'top-left' | 'top-right';
  offsetX?: number;
  offsetY?: number;
  dark?: boolean;
  children: React.ReactNode;
  ariaLabel?: string;
  bodyClassName?: string;
  windowClassName?: string;
}

export const FloatingWindow: React.FC<FloatingWindowProps> = ({
  open,
  title,
  icon,
  headerExtra,
  onClose,
  closeLabel = '閉じる',
  boundsMode,
  containerRef,
  initialWidth,
  initialHeight = null,
  minWidth = 240,
  minHeight = 160,
  anchor = 'top-right',
  offsetX = 12,
  offsetY = 12,
  dark = false,
  children,
  ariaLabel,
  bodyClassName = '',
  windowClassName = '',
}) => {
  const winRef = useRef<HTMLDivElement | null>(null);
  const prevOpenRef = useRef(false);

  const [mode, setMode] = useState<FloatingWindowMode>('normal');
  const [zIndex, setZIndex] = useState<number>(() =>
    boundsMode === 'viewport' ? ++viewportZCounter : ++containerZCounter
  );
  const [rect, setRect] = useState<FloatingRect>({
    x: offsetX,
    y: offsetY,
    width: initialWidth,
    height: initialHeight,
  });

  const bringToFront = useCallback(() => {
    setZIndex(boundsMode === 'viewport' ? ++viewportZCounter : ++containerZCounter);
  }, [boundsMode]);

  const getBounds = useCallback((): { width: number; height: number } => {
    if (boundsMode === 'container' && containerRef?.current) {
      const r = containerRef.current.getBoundingClientRect();
      return {
        width: Math.max(320, r.width),
        height: Math.max(260, r.height),
      };
    }
    return {
      width: typeof window !== 'undefined' ? window.innerWidth : 1280,
      height: typeof window !== 'undefined' ? window.innerHeight : 800,
    };
  }, [boundsMode, containerRef]);

  const clampRect = useCallback(
    (candidate: FloatingRect, currentMode: FloatingWindowMode): FloatingRect => {
      const b = getBounds();
      const pad = 8;
      const effMinW = Math.min(minWidth, Math.max(200, b.width - pad * 2));
      const width = Math.max(effMinW, Math.min(b.width - pad * 2, candidate.width));

      const minHeaderH = 42;
      let height = candidate.height;
      if (height !== null) {
        const effMinH = Math.min(minHeight, Math.max(120, b.height - pad * 2));
        height = Math.max(effMinH, Math.min(b.height - pad * 2, height));
      }

      const maxX = Math.max(pad, b.width - (currentMode === 'minimized' ? Math.min(width, 280) : width) - pad);
      const estH = currentMode === 'minimized' ? minHeaderH : (height ?? minHeaderH);
      const maxY = Math.max(pad, b.height - Math.min(estH, b.height - pad * 2) - pad);

      return {
        x: Math.max(pad, Math.min(maxX, candidate.x)),
        y: Math.max(pad, Math.min(maxY, candidate.y)),
        width,
        height,
      };
    },
    [getBounds, minHeight, minWidth]
  );

  // Initialize position & reset mode when opened
  useEffect(() => {
    if (open && !prevOpenRef.current) {
      const b = getBounds();
      const pad = 12;
      const w = Math.max(
        Math.min(minWidth, b.width - pad * 2),
        Math.min(initialWidth, b.width - pad * 2)
      );
      const h =
        initialHeight !== null
          ? Math.max(
              Math.min(minHeight, b.height - pad * 2),
              Math.min(initialHeight, b.height - pad * 2)
            )
          : null;

      let x = offsetX;
      let y = offsetY;
      if (anchor === 'center') {
        x = Math.round((b.width - w) * 0.5);
        const estH = h ?? Math.min(540, b.height - pad * 2);
        y = Math.max(pad, Math.round((b.height - estH) * 0.45));
      } else if (anchor === 'top-right') {
        x = Math.max(pad, b.width - w - offsetX);
        y = offsetY;
      }

      setMode('normal');
      setRect(clampRect({ x, y, width: w, height: h }, 'normal'));
      bringToFront();
    }
    prevOpenRef.current = open;
  }, [
    anchor,
    bringToFront,
    clampRect,
    getBounds,
    initialHeight,
    initialWidth,
    minHeight,
    minWidth,
    offsetX,
    offsetY,
    open,
  ]);

  // Keep inside bounds if viewport or canvas container resizes
  useEffect(() => {
    if (!open) return;
    const handleResize = () => {
      setRect((prev) => clampRect(prev, mode));
    };
    window.addEventListener('resize', handleResize);
    let ro: ResizeObserver | null = null;
    if (boundsMode === 'container' && containerRef?.current && typeof ResizeObserver !== 'undefined') {
      ro = new ResizeObserver(handleResize);
      ro.observe(containerRef.current);
    }
    return () => {
      window.removeEventListener('resize', handleResize);
      ro?.disconnect();
    };
  }, [boundsMode, clampRect, containerRef, mode, open]);

  // Drag title bar to move
  const startDrag = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.button !== 0) return;
    const targetEl = e.target as HTMLElement | null;
    if (targetEl?.closest('button, input, select, textarea, a, [data-no-drag="true"]')) {
      return;
    }
    if (mode === 'maximized') return;

    e.preventDefault();
    bringToFront();
    const startX = e.clientX;
    const startY = e.clientY;
    const originX = rect.x;
    const originY = rect.y;

    const onMove = (ev: PointerEvent) => {
      const dx = ev.clientX - startX;
      const dy = ev.clientY - startY;
      setRect((prev) => clampRect({ ...prev, x: originX + dx, y: originY + dy }, mode));
    };
    const onUp = () => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
    };
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
  };

  // Drag edges / corner to resize
  const startResize = (
    dir: 'e' | 's' | 'w' | 'se' | 'sw',
    e: React.PointerEvent<HTMLDivElement>
  ) => {
    if (e.button !== 0 || mode !== 'normal') return;
    e.preventDefault();
    e.stopPropagation();
    bringToFront();

    const startX = e.clientX;
    const startY = e.clientY;
    const domRect = winRef.current?.getBoundingClientRect();
    const originX = rect.x;
    const originY = rect.y;
    const originW = domRect ? domRect.width : rect.width;
    const originH = domRect ? domRect.height : (rect.height ?? 320);

    const onMove = (ev: PointerEvent) => {
      const dx = ev.clientX - startX;
      const dy = ev.clientY - startY;
      const b = getBounds();
      const pad = 8;

      let nextX = originX;
      let nextW = originW;
      let nextH: number | null = rect.height;

      if (dir.includes('e')) {
        nextW = Math.max(minWidth, Math.min(b.width - originX - pad, originW + dx));
      }
      if (dir.includes('w')) {
        const proposedX = Math.max(pad, Math.min(originX + originW - minWidth, originX + dx));
        nextW = originW + (originX - proposedX);
        nextX = proposedX;
      }
      if (dir.includes('s')) {
        nextH = Math.max(minHeight, Math.min(b.height - originY - pad, originH + dy));
      }

      setRect({
        x: nextX,
        y: originY,
        width: nextW,
        height: nextH,
      });
    };

    const onUp = () => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
    };
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
  };

  if (!open) return null;

  const isMaximized = mode === 'maximized';
  const isMinimized = mode === 'minimized';
  const bounds = getBounds();
  const maxPad = 10;

  const posStyle: React.CSSProperties = isMaximized
    ? {
        left: maxPad,
        top: maxPad,
        width: Math.max(240, bounds.width - maxPad * 2),
        height: Math.max(180, bounds.height - maxPad * 2),
        zIndex,
      }
    : isMinimized
    ? {
        left: rect.x,
        top: rect.y,
        width: 'auto',
        minWidth: 210,
        maxWidth: Math.min(rect.width, 360),
        zIndex,
      }
    : {
        left: rect.x,
        top: rect.y,
        width: rect.width,
        ...(rect.height !== null
          ? { height: rect.height }
          : { maxHeight: Math.max(180, bounds.height - rect.y - 10) }),
        zIndex,
      };

  const posClass = boundsMode === 'viewport' ? 'fixed' : 'absolute';

  return (
    <div
      ref={winRef}
      role={boundsMode === 'viewport' ? 'dialog' : undefined}
      aria-label={ariaLabel ?? title}
      onPointerDown={bringToFront}
      style={posStyle}
      className={`${posClass} flex flex-col rounded-xl border shadow-xl overflow-hidden transition-[box-shadow] ${
        dark
          ? 'bg-slate-900/96 border-slate-700 text-slate-100'
          : 'bg-white/98 border-slate-200 text-slate-900'
      } ${windowClassName}`}
    >
      {/* Draggable Tab-Like Header Bar */}
      <div
        onPointerDown={startDrag}
        onDoubleClick={(e) => {
          const targetEl = e.target as HTMLElement | null;
          if (targetEl?.closest('button, input, select, [data-no-drag="true"]')) return;
          if (isMinimized) {
            setMode('normal');
          } else {
            setMode((m) => (m === 'maximized' ? 'normal' : 'maximized'));
          }
        }}
        title={isMaximized ? 'ダブルクリックで元のサイズに戻す' : 'ドラッグで移動 · ダブルクリックで拡大/復元'}
        className={`shrink-0 flex items-center justify-between gap-2 px-3 py-2 border-b select-none touch-none ${
          isMaximized ? 'cursor-default' : 'cursor-grab active:cursor-grabbing'
        } ${
          dark
            ? 'bg-slate-800/90 border-slate-700 text-slate-100'
            : 'bg-slate-50/95 border-slate-200 text-slate-900'
        }`}
      >
        <div className="flex items-center gap-2 min-w-0 flex-1">
          {icon && <span className="shrink-0 flex items-center">{icon}</span>}
          <span className="text-xs font-bold truncate">{title}</span>
          {!isMinimized && headerExtra && (
            <div className="min-w-0 flex items-center" data-no-drag="true">
              {headerExtra}
            </div>
          )}
        </div>

        <div className="flex items-center gap-0.5 shrink-0" data-no-drag="true">
          <button
            type="button"
            onClick={() => setMode((m) => (m === 'minimized' ? 'normal' : 'minimized'))}
            title={isMinimized ? '元に戻す' : '縮小（タブ化）'}
            aria-label={isMinimized ? '元に戻す' : '縮小（タブ化）'}
            className={`p-1 rounded transition-colors cursor-pointer ${
              dark
                ? 'text-slate-400 hover:text-white hover:bg-slate-700'
                : 'text-slate-400 hover:text-slate-800 hover:bg-slate-200/70'
            }`}
          >
            {isMinimized ? (
              <Maximize2 className="w-3.5 h-3.5" aria-hidden="true" />
            ) : (
              <Minus className="w-3.5 h-3.5" aria-hidden="true" />
            )}
          </button>

          <button
            type="button"
            onClick={() => setMode((m) => (m === 'maximized' ? 'normal' : 'maximized'))}
            title={isMaximized ? '元のサイズに戻す' : '拡大（最大化）'}
            aria-label={isMaximized ? '元のサイズに戻す' : '拡大（最大化）'}
            className={`p-1 rounded transition-colors cursor-pointer ${
              dark
                ? 'text-slate-400 hover:text-white hover:bg-slate-700'
                : 'text-slate-400 hover:text-slate-800 hover:bg-slate-200/70'
            }`}
          >
            {isMaximized ? (
              <Minimize2 className="w-3.5 h-3.5" aria-hidden="true" />
            ) : (
              <Square className="w-3 h-3" aria-hidden="true" />
            )}
          </button>

          {onClose && (
            <button
              type="button"
              onClick={onClose}
              title={closeLabel}
              aria-label={closeLabel}
              className={`p-1 rounded transition-colors cursor-pointer ${
                dark
                  ? 'text-slate-400 hover:text-red-400 hover:bg-slate-700'
                  : 'text-slate-400 hover:text-red-600 hover:bg-red-50'
              }`}
            >
              <X className="w-3.5 h-3.5" aria-hidden="true" />
            </button>
          )}
        </div>
      </div>

      {/* Collapsible Scrollable Body */}
      {!isMinimized && (
        <div className={`flex-1 min-h-0 overflow-y-auto ${bodyClassName}`}>{children}</div>
      )}

      {/* Resize Handles (Edges + Bottom-Right Corner) */}
      {mode === 'normal' && (
        <>
          <div
            onPointerDown={(e) => startResize('e', e)}
            className="absolute top-2 bottom-3 right-0 w-1.5 cursor-ew-resize touch-none"
            aria-hidden="true"
          />
          <div
            onPointerDown={(e) => startResize('w', e)}
            className="absolute top-2 bottom-3 left-0 w-1.5 cursor-ew-resize touch-none"
            aria-hidden="true"
          />
          <div
            onPointerDown={(e) => startResize('s', e)}
            className="absolute left-3 right-3 bottom-0 h-1.5 cursor-ns-resize touch-none"
            aria-hidden="true"
          />
          <div
            onPointerDown={(e) => startResize('se', e)}
            title="ドラッグしてサイズ変更"
            className="absolute right-0 bottom-0 w-3.5 h-3.5 cursor-nwse-resize touch-none flex items-end justify-end p-0.5 opacity-60 hover:opacity-100"
            aria-hidden="true"
          >
            <svg width="8" height="8" viewBox="0 0 8 8" className="text-slate-400">
              <path d="M7 1L1 7M7 4L4 7" stroke="currentColor" strokeWidth="1.25" strokeLinecap="round" />
            </svg>
          </div>
          <div
            onPointerDown={(e) => startResize('sw', e)}
            className="absolute left-0 bottom-0 w-3 h-3 cursor-nesw-resize touch-none"
            aria-hidden="true"
          />
        </>
      )}
    </div>
  );
};
