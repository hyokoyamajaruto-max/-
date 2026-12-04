import React, { useEffect, useRef, useState } from 'react';
import {
  Download,
  Film,
  HardDrive,
  Pause,
  Play,
  RotateCcw,
  Sparkles,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';

interface IntroTrailerModalProps {
  open: boolean;
  onClose: () => void;
  onStartGame: () => void;
  onSaveVideoToDrive?: (blob: Blob) => void;
}

const TOTAL_DURATION = 15.0;

interface TrailerCaption {
  start: number;
  end: number;
  kicker: string;
  headline: string;
  subline: string;
}

const CAPTIONS: TrailerCaption[] = [
  {
    start: 0,
    end: 3.6,
    kicker: '2026年 軌道防衛計画',
    headline: '地球低軌道に迫る未知の群れを迎え撃て',
    subline: 'HTML5 60fps ネイティブ描画エンジン搭載',
  },
  {
    start: 3.6,
    end: 7.6,
    kicker: 'PC ＆ タッチパネル完全両対応',
    headline: '直感的な操作と無敵フェーズダッシュで敵陣を突破',
    subline: 'WASD＋マウス照準 ／ 仮想アナログスティック両対応',
  },
  {
    start: 7.6,
    end: 11.4,
    kicker: 'AIプロキシ ＆ クラウド戦績',
    headline: 'Geminiセマンティック検索で最適装備を瞬時に提案',
    subline: 'Google検索グラウンディング・ランキング保存機能',
  },
  {
    start: 11.4,
    end: 15.0,
    kicker: '星屑のアーク：軌道防衛戦',
    headline: '今すぐ出撃し、最深ウェーブへ到達せよ',
    subline: 'PC・スマホ・タブレットから即プレイ可能',
  },
];

function renderTrailerFrame(
  ctx: CanvasRenderingContext2D,
  t: number,
  w: number,
  h: number,
): void {
  ctx.save();
  ctx.fillStyle = '#090D16';
  ctx.fillRect(0, 0, w, h);

  // Parallax starfield
  for (let i = 0; i < 90; i++) {
    const sx = (((i * 193) % w) - t * (14 + (i % 5) * 9) + w * 2) % w;
    const sy = (i * 137) % h;
    ctx.fillStyle = `rgba(226, 232, 240, ${0.25 + ((i * 17) % 55) / 100})`;
    ctx.beginPath();
    ctx.arc(sx, sy, (i % 3) + 0.8, 0, Math.PI * 2);
    ctx.fill();
  }

  // Orbital planet horizon arc
  const horizonGrad = ctx.createRadialGradient(w * 0.5, h * 1.48, h * 0.65, w * 0.5, h * 1.48, h * 1.1);
  horizonGrad.addColorStop(0, 'rgba(34, 211, 238, 0.32)');
  horizonGrad.addColorStop(0.5, 'rgba(14, 116, 144, 0.14)');
  horizonGrad.addColorStop(1, 'rgba(9, 13, 22, 0)');
  ctx.fillStyle = horizonGrad;
  ctx.fillRect(0, 0, w, h);

  ctx.strokeStyle = 'rgba(34, 211, 238, 0.25)';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.arc(w * 0.5, h * 1.55, h * 0.92, Math.PI * 1.15, Math.PI * 1.85);
  ctx.stroke();

  // Scene-specific choreography
  if (t < 3.6) {
    // Scene 1: Orbital Ring Reveal & Starfighter Launch
    const p = t / 3.6;
    const shipX = w * (0.2 + p * 0.55);
    const shipY = h * (0.58 - Math.sin(p * Math.PI) * 0.14);
    drawDemoShip(ctx, shipX, shipY, -0.15, 1.5, true);
    // Orbital defense ring lines
    ctx.strokeStyle = 'rgba(245, 158, 11, 0.35)';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.ellipse(w * 0.5, h * 0.55, 360, 110, -0.15, 0, Math.PI * 2);
    ctx.stroke();
  } else if (t < 7.6) {
    // Scene 2: Combat Action Showcase (Projectiles, Telegraph & Explosions)
    const localT = t - 3.6;
    const shipX = w * 0.32 + Math.sin(localT * 2.2) * 85;
    const shipY = h * 0.48 + Math.cos(localT * 3.1) * 55;
    drawDemoShip(ctx, shipX, shipY, 0.05, 1.35, localT > 1.8 && localT < 2.2);

    // Rapid player plasma bolts
    for (let b = 0; b < 7; b++) {
      const bx = shipX + 40 + ((localT * 620 + b * 110) % 620);
      const by = shipY + (b % 2 === 0 ? -9 : 9);
      ctx.fillStyle = '#22D3EE';
      ctx.beginPath();
      ctx.roundRect(bx, by - 3, 24, 6, 3);
      ctx.fill();
    }

    // Enemy drones & sniper telegraph
    for (let e = 0; e < 4; e++) {
      const ex = w * 0.72 + Math.sin(localT * 2 + e) * 45;
      const ey = h * (0.26 + e * 0.16);
      if (e === 1 && localT < 2.4) {
        ctx.strokeStyle = 'rgba(239, 68, 68, 0.75)';
        ctx.setLineDash([10, 6]);
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.moveTo(ex, ey);
        ctx.lineTo(shipX, shipY);
        ctx.stroke();
        ctx.setLineDash([]);
      }
      ctx.fillStyle = e === 0 ? '#F59E0B' : '#F43F5E';
      ctx.beginPath();
      ctx.arc(ex, ey, 16, 0, Math.PI * 2);
      ctx.fill();
    }

    // Explosion burst at localT ~ 2.4
    if (localT > 2.2) {
      const bt = (localT - 2.2) / 1.4;
      ctx.strokeStyle = `rgba(245, 158, 11, ${Math.max(0, 1 - bt)})`;
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.arc(w * 0.72, h * 0.42, 20 + bt * 90, 0, Math.PI * 2);
      ctx.stroke();
    }
  } else if (t < 11.4) {
    // Scene 3: Dual Control & AI Proxy Visualization
    const localT = t - 7.6;
    // Left Touch Joystick graphic
    ctx.strokeStyle = 'rgba(34, 211, 238, 0.6)';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.arc(w * 0.25, h * 0.46, 72, 0, Math.PI * 2);
    ctx.stroke();
    ctx.fillStyle = 'rgba(34, 211, 238, 0.35)';
    ctx.beginPath();
    ctx.arc(
      w * 0.25 + Math.cos(localT * 3) * 28,
      h * 0.46 + Math.sin(localT * 3) * 28,
      28,
      0,
      Math.PI * 2,
    );
    ctx.fill();

    // Center AI Proxy Network Node Ring
    for (let k = 0; k < 6; k++) {
      const a = (Math.PI * 2 * k) / 6 + localT * 0.8;
      const nx = w * 0.5 + Math.cos(a) * 110;
      const ny = h * 0.45 + Math.sin(a) * 110;
      ctx.strokeStyle = 'rgba(245, 158, 11, 0.4)';
      ctx.beginPath();
      ctx.moveTo(w * 0.5, h * 0.45);
      ctx.lineTo(nx, ny);
      ctx.stroke();
      ctx.fillStyle = '#F59E0B';
      ctx.beginPath();
      ctx.arc(nx, ny, 8, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.fillStyle = '#E2E8F0';
    ctx.beginPath();
    ctx.arc(w * 0.5, h * 0.45, 22, 0, Math.PI * 2);
    ctx.fill();

    // Right Touch Action Pad graphic
    ctx.strokeStyle = 'rgba(245, 158, 11, 0.75)';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.arc(w * 0.75, h * 0.46, 56, 0, Math.PI * 2);
    ctx.stroke();
  } else {
    // Scene 4: Title Crest Lockup
    const localT = (t - 11.4) / 3.6;
    const alpha = Math.min(1, localT * 2.5);
    ctx.globalAlpha = alpha;
    drawDemoShip(ctx, w * 0.5, h * 0.34, -Math.PI / 2, 1.9, true);
    ctx.textAlign = 'center';
    ctx.fillStyle = '#F8FAFC';
    ctx.font = '900 44px "Zen Kaku Gothic New", "Noto Sans JP", sans-serif';
    ctx.fillText('星屑のアーク：軌道防衛戦', w * 0.5, h * 0.54);
    ctx.fillStyle = '#F59E0B';
    ctx.font = '700 20px "JetBrains Mono", monospace';
    ctx.fillText('AETHER ARK · PC & TOUCH READY', w * 0.5, h * 0.61);
  }

  // Bottom Scrim + Kinetic Japanese Subtitles
  const cap = CAPTIONS.find((c) => t >= c.start && t < c.end) ?? CAPTIONS[CAPTIONS.length - 1];
  const scrim = ctx.createLinearGradient(0, h * 0.65, 0, h);
  scrim.addColorStop(0, 'rgba(9, 13, 22, 0)');
  scrim.addColorStop(1, 'rgba(9, 13, 22, 0.92)');
  ctx.fillStyle = scrim;
  ctx.fillRect(0, h * 0.65, w, h * 0.35);

  ctx.globalAlpha = 1;
  ctx.textAlign = 'left';
  ctx.fillStyle = '#F59E0B';
  ctx.font = '700 16px "Noto Sans JP", sans-serif';
  ctx.fillText(cap.kicker, 56, h - 108);

  ctx.fillStyle = '#F8FAFC';
  ctx.font = '900 30px "Zen Kaku Gothic New", "Noto Sans JP", sans-serif';
  ctx.fillText(cap.headline, 56, h - 68);

  ctx.fillStyle = '#94A3B8';
  ctx.font = '500 16px "Noto Sans JP", sans-serif';
  ctx.fillText(cap.subline, 56, h - 38);

  ctx.restore();
}

function drawDemoShip(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  angle: number,
  scale: number,
  boost: boolean,
): void {
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(angle);
  ctx.scale(scale, scale);

  ctx.fillStyle = boost ? '#F59E0B' : '#38BDF8';
  ctx.beginPath();
  ctx.moveTo(-12, -6);
  ctx.lineTo(boost ? -34 : -22, 0);
  ctx.lineTo(-12, 6);
  ctx.closePath();
  ctx.fill();

  ctx.fillStyle = '#F1F5F9';
  ctx.beginPath();
  ctx.moveTo(24, 0);
  ctx.lineTo(-14, 15);
  ctx.lineTo(-8, 0);
  ctx.lineTo(-14, -15);
  ctx.closePath();
  ctx.fill();

  ctx.fillStyle = '#22D3EE';
  ctx.beginPath();
  ctx.moveTo(11, 0);
  ctx.lineTo(-1, 5);
  ctx.lineTo(-1, -5);
  ctx.closePath();
  ctx.fill();

  ctx.restore();
}

export const IntroTrailerModal: React.FC<IntroTrailerModalProps> = ({
  open,
  onClose,
  onStartGame,
  onSaveVideoToDrive,
}) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [playing, setPlaying] = useState(true);
  const [muted, setMuted] = useState(false);
  const [currentTime, setCurrentTime] = useState(0);
  const [recording, setRecording] = useState(false);
  const [omniVideoUrl, setOmniVideoUrl] = useState<string | null>(null);
  const [omniLoading, setOmniLoading] = useState(false);
  const [omniError, setOmniError] = useState<string | null>(null);

  const timeRef = useRef(0);
  const playingRef = useRef(true);
  const mutedRef = useRef(false);
  const audioCtxRef = useRef<AudioContext | null>(null);
  const lastBeatRef = useRef(-1);

  useEffect(() => {
    playingRef.current = playing;
  }, [playing]);

  useEffect(() => {
    mutedRef.current = muted;
  }, [muted]);

  useEffect(() => {
    if (!open) return;
    timeRef.current = 0;
    lastBeatRef.current = -1;
    setCurrentTime(0);
    setPlaying(true);

    let rafId = 0;
    let lastTs = performance.now();

    const triggerTrailerPulse = (beatIdx: number) => {
      if (mutedRef.current) return;
      if (!audioCtxRef.current) {
        const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
        if (AudioCtx) audioCtxRef.current = new AudioCtx();
      }
      const ctx = audioCtxRef.current;
      if (!ctx) return;
      if (ctx.state === 'suspended') void ctx.resume();
      const notes = [220, 261.63, 329.63, 392.0, 440.0];
      const freq = notes[beatIdx % notes.length];
      const now = ctx.currentTime;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(freq, now);
      gain.gain.setValueAtTime(0.05, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.35);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now);
      osc.stop(now + 0.36);
    };

    const tick = (now: number) => {
      const dt = Math.min((now - lastTs) / 1000, 0.05);
      lastTs = now;
      if (playingRef.current) {
        timeRef.current += dt;
        if (timeRef.current >= TOTAL_DURATION) {
          timeRef.current = 0;
          lastBeatRef.current = -1;
        }
        const beat = Math.floor(timeRef.current * 2);
        if (beat !== lastBeatRef.current) {
          lastBeatRef.current = beat;
          triggerTrailerPulse(beat);
        }
        setCurrentTime(timeRef.current);
      }

      const canvas = canvasRef.current;
      if (canvas) {
        const ctx = canvas.getContext('2d');
        if (ctx) {
          renderTrailerFrame(ctx, timeRef.current, canvas.width, canvas.height);
        }
      }
      rafId = requestAnimationFrame(tick);
    };

    rafId = requestAnimationFrame(tick);
    return () => {
      cancelAnimationFrame(rafId);
    };
  }, [open]);

  if (!open) return null;

  const handleExportWebm = (target: 'download' | 'drive' = 'download') => {
    const canvas = canvasRef.current;
    if (!canvas || typeof MediaRecorder === 'undefined') {
      setOmniError('このブラウザは録画エクスポートに対応していません。');
      return;
    }
    setOmniError(null);
    setRecording(true);
    timeRef.current = 0;
    setCurrentTime(0);
    setPlaying(true);

    const stream = canvas.captureStream(30);
    const mimeType = MediaRecorder.isTypeSupported('video/webm;codecs=vp9')
      ? 'video/webm;codecs=vp9'
      : 'video/webm';
    const recorder = new MediaRecorder(stream, { mimeType });
    const chunks: BlobPart[] = [];
    recorder.ondataavailable = (ev) => {
      if (ev.data.size > 0) chunks.push(ev.data);
    };
    recorder.onstop = () => {
      const blob = new Blob(chunks, { type: mimeType });
      setRecording(false);
      if (target === 'drive' && onSaveVideoToDrive) {
        onSaveVideoToDrive(blob);
        return;
      }
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = 'stardust-ark-intro.webm';
      a.click();
      setTimeout(() => URL.revokeObjectURL(url), 5000);
    };
    recorder.start();
    setTimeout(() => {
      if (recorder.state === 'recording') {
        recorder.stop();
      }
    }, 6200);
  };

  const handleGenerateOmniVideo = async () => {
    setOmniLoading(true);
    setOmniError(null);
    try {
      const res = await fetch('/api/proxy/omni-video', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({}),
      });
      const data = await res.json();
      if (!res.ok) {
        setOmniError(data.error || 'AI動画生成に失敗しました。');
      } else {
        setOmniVideoUrl(data.dataUrl);
      }
    } catch (err) {
      setOmniError(err instanceof Error ? err.message : '通信エラーが発生しました。');
    } finally {
      setOmniLoading(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-4"
      role="dialog"
      aria-modal="true"
      aria-label="ゲーム紹介ムービーシアター"
    >
      <div className="w-full max-w-4xl rounded-xl border border-slate-700/70 bg-[#121927] shadow-2xl overflow-hidden">
        <div className="flex items-center justify-between border-b border-slate-800 px-5 py-3.5">
          <div className="flex items-center gap-2.5">
            <Film className="h-5 w-5 text-amber-400" />
            <h2 className="font-display text-lg font-bold text-slate-100">
              ゲーム紹介ムービー（公式トレーラー）
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="紹介ムービーを閉じる"
            className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-800 hover:text-white transition-colors"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="p-5 space-y-4">
          {omniVideoUrl ? (
            <video
              src={omniVideoUrl}
              controls
              autoPlay
              loop
              className="w-full aspect-video rounded-lg border border-slate-800 bg-black"
            />
          ) : (
            <canvas
              ref={canvasRef}
              width={1280}
              height={720}
              className="w-full aspect-video rounded-lg border border-slate-800 bg-[#090D16]"
            />
          )}

          {/* Timeline & Playback Controls */}
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => {
                  setOmniVideoUrl(null);
                  setPlaying((p) => !p);
                }}
                className="inline-flex items-center gap-1.5 rounded-lg bg-slate-800 px-3.5 py-2 text-xs font-bold text-slate-100 hover:bg-slate-700 transition-colors"
              >
                {playing ? <Pause className="h-4 w-4" /> : <Play className="h-4 w-4" />}
                <span>{playing ? '一時停止' : '再生'}</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  setOmniVideoUrl(null);
                  timeRef.current = 0;
                  setCurrentTime(0);
                  setPlaying(true);
                }}
                aria-label="最初から再生"
                className="inline-flex items-center gap-1.5 rounded-lg bg-slate-800 px-3 py-2 text-xs font-bold text-slate-200 hover:bg-slate-700 transition-colors"
              >
                <RotateCcw className="h-4 w-4" />
                <span>頭出し</span>
              </button>
              <button
                type="button"
                onClick={() => setMuted((m) => !m)}
                aria-label="音声ミュート切替"
                className="inline-flex items-center gap-1.5 rounded-lg bg-slate-800 px-3 py-2 text-xs font-bold text-slate-200 hover:bg-slate-700 transition-colors"
              >
                {muted ? <VolumeX className="h-4 w-4" /> : <Volume2 className="h-4 w-4" />}
              </button>
              <span className="font-mono-tabular text-xs text-slate-400 ml-1">
                {currentTime.toFixed(1)}s / {TOTAL_DURATION.toFixed(0)}s
              </span>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => handleExportWebm('download')}
                disabled={recording}
                className="inline-flex items-center gap-1.5 rounded-lg border border-cyan-500/40 bg-cyan-500/15 px-3.5 py-2 text-xs font-bold text-cyan-200 hover:bg-cyan-500/25 disabled:opacity-50 transition-colors"
              >
                <Download className="h-4 w-4" />
                <span>{recording ? '録画中 (約6秒)...' : 'WebM動画として保存'}</span>
              </button>

              {onSaveVideoToDrive && (
                <button
                  type="button"
                  onClick={() => handleExportWebm('drive')}
                  disabled={recording}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-emerald-500/40 bg-emerald-500/15 px-3.5 py-2 text-xs font-bold text-emerald-200 hover:bg-emerald-500/25 disabled:opacity-50 transition-colors"
                >
                  <HardDrive className="h-4 w-4" />
                  <span>Driveへ保存</span>
                </button>
              )}

              <button
                type="button"
                onClick={handleGenerateOmniVideo}
                disabled={omniLoading}
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-600 bg-slate-800 px-3.5 py-2 text-xs font-bold text-slate-200 hover:bg-slate-700 disabled:opacity-50 transition-colors"
              >
                <Sparkles className="h-4 w-4 text-amber-400" />
                <span>{omniLoading ? 'AI生成中...' : 'AI実写風トレーラー生成'}</span>
              </button>

              <button
                type="button"
                onClick={() => {
                  onClose();
                  onStartGame();
                }}
                className="inline-flex items-center gap-1.5 rounded-lg bg-amber-500 px-4 py-2 text-xs font-bold text-slate-950 hover:bg-amber-400 transition-colors"
              >
                <span>ゲームへ出撃</span>
              </button>
            </div>
          </div>

          <input
            type="range"
            min={0}
            max={TOTAL_DURATION}
            step={0.1}
            value={currentTime}
            aria-label="ムービー再生位置"
            onChange={(e) => {
              const val = Number(e.target.value);
              timeRef.current = val;
              setCurrentTime(val);
            }}
            className="w-full accent-amber-500 cursor-pointer"
          />

          {omniError && (
            <div className="rounded-lg border border-rose-500/40 bg-rose-950/50 px-3.5 py-2.5 text-xs text-rose-200">
              {omniError}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
