import React, { useRef, useState } from 'react';
import { Crosshair, RefreshCw, Zap } from 'lucide-react';
import type { WeaponId } from '../lib/gameCatalog';

interface TouchControlsOverlayProps {
  visible: boolean;
  weaponId: WeaponId;
  dashReadyRatio: number;
  onMoveVector: (x: number, y: number) => void;
  onFireChange: (firing: boolean) => void;
  onDashPress: () => void;
  onCycleWeapon: () => void;
}

const WEAPON_SHORT: Record<WeaponId, string> = {
  plasma: 'プラズマ',
  scatter: '拡散レーザー',
  homing: '追尾ミサイル',
};

export const TouchControlsOverlay: React.FC<TouchControlsOverlayProps> = ({
  visible,
  weaponId,
  dashReadyRatio,
  onMoveVector,
  onFireChange,
  onDashPress,
  onCycleWeapon,
}) => {
  const stickRef = useRef<HTMLDivElement | null>(null);
  const activePointerId = useRef<number | null>(null);
  const [knobOffset, setKnobOffset] = useState({ x: 0, y: 0 });
  const [firingActive, setFiringActive] = useState(false);

  if (!visible) return null;

  const updateStickFromPointer = (clientX: number, clientY: number) => {
    const el = stickRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    const cx = rect.left + rect.width / 2;
    const cy = rect.top + rect.height / 2;
    const maxRadius = rect.width * 0.36;
    const dx = clientX - cx;
    const dy = clientY - cy;
    const dist = Math.hypot(dx, dy);
    const clamped = Math.min(dist, maxRadius);
    const angle = Math.atan2(dy, dx);
    const ox = dist > 0 ? Math.cos(angle) * clamped : 0;
    const oy = dist > 0 ? Math.sin(angle) * clamped : 0;
    setKnobOffset({ x: ox, y: oy });
    onMoveVector(ox / maxRadius, oy / maxRadius);
  };

  const resetStick = () => {
    activePointerId.current = null;
    setKnobOffset({ x: 0, y: 0 });
    onMoveVector(0, 0);
  };

  const dashReady = dashReadyRatio >= 0.999;

  return (
    <div
      className="fixed inset-x-0 bottom-0 z-20 pointer-events-none flex items-end justify-between px-5 pb-6 sm:px-8 sm:pb-8"
      aria-label="タッチパネル操作コントロール"
    >
      {/* Left Virtual Analog Joystick */}
      <div
        ref={stickRef}
        role="application"
        aria-label="移動ジョイスティック"
        onPointerDown={(e) => {
          e.preventDefault();
          activePointerId.current = e.pointerId;
          e.currentTarget.setPointerCapture(e.pointerId);
          updateStickFromPointer(e.clientX, e.clientY);
        }}
        onPointerMove={(e) => {
          if (activePointerId.current !== e.pointerId) return;
          updateStickFromPointer(e.clientX, e.clientY);
        }}
        onPointerUp={(e) => {
          if (activePointerId.current !== e.pointerId) return;
          resetStick();
        }}
        onPointerCancel={resetStick}
        className="pointer-events-auto touch-none-surface relative h-32 w-32 rounded-full border-2 border-cyan-400/40 bg-[#0F1624]/75 shadow-[0_0_24px_rgba(0,0,0,0.6)] flex items-center justify-center"
      >
        <div className="pointer-events-none absolute inset-4 rounded-full border border-slate-500/25" />
        <div
          style={{
            transform: `translate3d(${knobOffset.x}px, ${knobOffset.y}px, 0)`,
          }}
          className="pointer-events-none h-13 w-13 rounded-full border-2 border-cyan-300 bg-cyan-400/30 shadow-md transition-transform duration-75"
        />
        <span className="pointer-events-none absolute -top-6 text-[11px] font-medium text-slate-300 hud-stroke-text">
          移動スティック
        </span>
      </div>

      {/* Right Ergonomic Action Buttons */}
      <div className="pointer-events-auto flex items-end gap-3.5 touch-none-surface">
        <button
          type="button"
          aria-label="武器を切り替え"
          onPointerDown={(e) => {
            e.preventDefault();
            onCycleWeapon();
          }}
          className="flex h-13 w-13 flex-col items-center justify-center rounded-full border border-slate-500/60 bg-[#161F30]/90 text-slate-100 active:scale-95 transition-transform"
        >
          <RefreshCw className="h-4 w-4 text-cyan-300" />
          <span className="mt-0.5 text-[10px] font-bold leading-none whitespace-nowrap">
            {WEAPON_SHORT[weaponId].slice(0, 4)}
          </span>
        </button>

        <button
          type="button"
          aria-label="フェーズダッシュ"
          onPointerDown={(e) => {
            e.preventDefault();
            onDashPress();
          }}
          className={`relative flex h-16 w-16 flex-col items-center justify-center rounded-full border-2 transition-transform active:scale-95 ${
            dashReady
              ? 'border-amber-400 bg-amber-500/25 text-amber-200'
              : 'border-slate-600 bg-[#161F30]/80 text-slate-400'
          }`}
        >
          <Zap className="h-5 w-5" />
          <span className="mt-0.5 text-[11px] font-bold leading-none">回避</span>
        </button>

        <button
          type="button"
          aria-label="射撃ボタン"
          onPointerDown={(e) => {
            e.preventDefault();
            e.currentTarget.setPointerCapture(e.pointerId);
            setFiringActive(true);
            onFireChange(true);
          }}
          onPointerUp={(e) => {
            e.preventDefault();
            setFiringActive(false);
            onFireChange(false);
          }}
          onPointerCancel={() => {
            setFiringActive(false);
            onFireChange(false);
          }}
          className={`flex h-20 w-20 flex-col items-center justify-center rounded-full border-2 transition-transform active:scale-95 ${
            firingActive
              ? 'border-cyan-300 bg-cyan-400/40 text-white'
              : 'border-cyan-400/70 bg-cyan-500/20 text-cyan-100'
          }`}
        >
          <Crosshair className="h-7 w-7" />
          <span className="mt-1 text-xs font-bold leading-none">射撃</span>
        </button>
      </div>
    </div>
  );
};
