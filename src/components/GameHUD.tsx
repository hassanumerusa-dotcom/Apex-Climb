import React, {useEffect, useRef} from 'react';
import {
  Bluetooth,
  Bot,
  Eye,
  Fuel,
  Music,
  Pause,
  UserRound,
  Volume2,
  VolumeX,
  Wifi,
} from 'lucide-react';
import {HudSnapshot, InputState, MultiplayerTransportMode} from '../game/types';

export interface MultiplayerHudInfo {
  transportMode: MultiplayerTransportMode;
  opponentName: string;
  opponentDist: number;
  opponentCrashed: boolean;
  pingMs: number | null;
  countdownLabel: string | null;
  localFinished: boolean;
  followRemote: boolean;
  onToggleFollowRemote: () => void;
  onOpenResults: () => void;
}

interface GameHUDProps {
  hud: HudSnapshot;
  muted: boolean;
  musicEnabled: boolean;
  showControlHints: boolean;
  botMode: boolean;
  inputRef: React.MutableRefObject<InputState>;
  botInputRef: React.MutableRefObject<InputState>;
  multiplayerHud?: MultiplayerHudInfo | null;
  onPause: () => void;
  onToggleMute: () => void;
  onToggleMusic: () => void;
  onToggleBotMode: () => void;
}

export const GameHUD: React.FC<GameHUDProps> = ({
  hud,
  muted,
  musicEnabled,
  showControlHints,
  botMode,
  inputRef,
  botInputRef,
  multiplayerHud = null,
  onPause,
  onToggleMute,
  onToggleMusic,
  onToggleBotMode,
}) => {
  const brakePointers = useRef<Set<number>>(new Set());
  const gasPointers = useRef<Set<number>>(new Set());
  const brakeBtnRef = useRef<HTMLButtonElement | null>(null);
  const gasBtnRef = useRef<HTMLButtonElement | null>(null);

  const applyButtonVisual = (el: HTMLButtonElement | null, active: boolean) => {
    if (!el) return;
    el.style.transform = active ? 'scale(0.93) translateY(3px)' : 'scale(1)';
    el.style.opacity = active ? '1' : '0.9';
  };

  const syncBrakeVisual = (active: boolean) => {
    inputRef.current.brake = active;
    applyButtonVisual(brakeBtnRef.current, active);
  };

  const syncGasVisual = (active: boolean) => {
    inputRef.current.gas = active;
    applyButtonVisual(gasBtnRef.current, active);
  };

  // Smoothly reflect live Bot Mode throttle/brake actions on the pedals without re-rendering React
  useEffect(() => {
    brakePointers.current.clear();
    gasPointers.current.clear();
    if (!botMode) {
      applyButtonVisual(brakeBtnRef.current, inputRef.current.brake);
      applyButtonVisual(gasBtnRef.current, inputRef.current.gas);
      return;
    }

    let rafId = 0;
    const tick = () => {
      applyButtonVisual(brakeBtnRef.current, botInputRef.current.brake);
      applyButtonVisual(gasBtnRef.current, botInputRef.current.gas);
      rafId = window.requestAnimationFrame(tick);
    };
    rafId = window.requestAnimationFrame(tick);
    return () => {
      window.cancelAnimationFrame(rafId);
    };
  }, [botMode, botInputRef, inputRef]);

  const fuelColor =
    hud.fuel <= 22 ? 'bg-red-500' : hud.fuel <= 45 ? 'bg-amber-400' : 'bg-emerald-500';

  return (
    <div className="pointer-events-none absolute inset-0 flex flex-col justify-between p-3 sm:p-4">
      {/* Top Perimeter Status Row */}
      <div className="flex items-start justify-between gap-3">
        {/* Left Cluster: Fuel, Coins, Distance */}
        <div className="flex flex-wrap items-center gap-3 sm:gap-5 bg-slate-950/75 border border-white/15 rounded-xl px-3.5 py-2 shadow-lg">
          {/* Fuel Gauge */}
          <div className="flex items-center gap-2">
            <Fuel
              className={`w-5 h-5 shrink-0 ${hud.lowFuel ? 'text-red-400' : 'text-rose-400'}`}
            />
            <div className="w-24 sm:w-32">
              <div className="flex items-center justify-between text-[11px] font-bold leading-none mb-1 text-slate-200 tabular-nums">
                <span>{hud.lowFuel ? 'LOW FUEL' : 'FUEL'}</span>
                <span>{hud.fuel}%</span>
              </div>
              <div className="w-full h-2.5 bg-slate-800 rounded-sm overflow-hidden border border-slate-700">
                <div
                  className={`h-full transition-all duration-100 ${fuelColor}`}
                  style={{width: `${Math.max(0, Math.min(100, hud.fuel))}%`}}
                />
              </div>
            </div>
          </div>

          <div className="h-7 w-px bg-white/15" />

          {/* Coins */}
          <div className="flex items-center gap-2">
            <span className="inline-flex items-center justify-center w-6 h-6 rounded-full bg-amber-400 text-amber-950 font-black text-xs border border-amber-200 shrink-0">
              $
            </span>
            <div>
              <div className="text-[10px] font-semibold text-slate-300 leading-none">COINS</div>
              <div className="text-base sm:text-lg font-extrabold text-amber-300 leading-tight tabular-nums">
                {hud.totalCoins.toLocaleString()}
              </div>
            </div>
          </div>

          <div className="h-7 w-px bg-white/15" />

          {/* Distance & Difficulty */}
          <div>
            <div className="text-[10px] font-semibold text-slate-300 leading-none">
              DIST · BEST {hud.bestDistance}m · LVL {hud.difficultyLevel}
            </div>
            <div className="text-base sm:text-lg font-extrabold text-white leading-tight tabular-nums">
              {hud.distance} m
            </div>
          </div>
        </div>

        {/* Center Opponent Strip (2P Multiplayer Mode) */}
        {multiplayerHud && (
          <div className="hidden md:flex items-center gap-3 bg-slate-950/80 border border-sky-400/35 rounded-xl px-3.5 py-2 shadow-lg">
            {multiplayerHud.transportMode === 'bt' ? (
              <Bluetooth className="w-4 h-4 text-indigo-400 shrink-0" />
            ) : (
              <Wifi className="w-4 h-4 text-sky-400 shrink-0" />
            )}
            <div className="text-xs font-extrabold text-white whitespace-nowrap">
              {multiplayerHud.opponentName}
            </div>
            <div className="text-xs font-black text-sky-300 tabular-nums whitespace-nowrap">
              {multiplayerHud.opponentDist} m
            </div>
            <div
              className={`text-[11px] font-bold tabular-nums whitespace-nowrap ${
                multiplayerHud.opponentCrashed
                  ? 'text-rose-400'
                  : multiplayerHud.opponentDist > hud.distance
                    ? 'text-amber-300'
                    : 'text-emerald-300'
              }`}
            >
              {multiplayerHud.opponentCrashed
                ? 'CRASHED'
                : `${multiplayerHud.opponentDist - hud.distance >= 0 ? '+' : ''}${
                    multiplayerHud.opponentDist - hud.distance
                  }m`}
            </div>
            {multiplayerHud.pingMs !== null && (
              <div className="text-[11px] font-semibold text-slate-400 tabular-nums whitespace-nowrap">
                {multiplayerHud.pingMs}ms
              </div>
            )}
          </div>
        )}

        {/* Right Cluster: Instant Human/Bot Mode Toggle, Audio & Pause (>= 44px touch targets) */}
        <div className="pointer-events-auto flex items-center gap-2 shrink-0">
          {!multiplayerHud && (
            <button
              type="button"
              onClick={onToggleBotMode}
              aria-label={botMode ? 'Switch to Human Mode' : 'Switch to Bot Mode'}
              className={`h-11 px-3 rounded-xl border font-extrabold text-xs inline-flex items-center gap-1.5 whitespace-nowrap transition-all active:scale-95 shadow-lg ${
                botMode
                  ? 'bg-amber-400 border-amber-200 text-slate-950'
                  : 'bg-slate-950/80 border-white/20 text-slate-100 hover:bg-slate-900'
              }`}
            >
              {botMode ? (
                <>
                  <Bot className="w-4 h-4 shrink-0" />
                  <span>Bot Mode</span>
                </>
              ) : (
                <>
                  <UserRound className="w-4 h-4 text-sky-400 shrink-0" />
                  <span>Human</span>
                </>
              )}
            </button>
          )}

          <button
            type="button"
            onClick={onToggleMusic}
            aria-label={musicEnabled ? 'Disable music' : 'Enable music'}
            className={`w-11 h-11 flex items-center justify-center rounded-xl border transition-transform active:scale-95 ${
              musicEnabled && !muted
                ? 'bg-slate-950/75 border-white/20 text-amber-300'
                : 'bg-slate-950/60 border-white/10 text-slate-400'
            }`}
          >
            <Music className="w-5 h-5" />
          </button>
          <button
            type="button"
            onClick={onToggleMute}
            aria-label={muted ? 'Unmute audio' : 'Mute audio'}
            className="w-11 h-11 flex items-center justify-center rounded-xl bg-slate-950/75 border border-white/20 text-slate-100 transition-transform active:scale-95"
          >
            {muted ? <VolumeX className="w-5 h-5 text-red-400" /> : <Volume2 className="w-5 h-5" />}
          </button>
          <button
            type="button"
            onClick={onPause}
            aria-label="Pause game"
            className="w-11 h-11 flex items-center justify-center rounded-xl bg-slate-950/80 border border-white/25 text-white transition-transform active:scale-95"
          >
            <Pause className="w-5 h-5" />
          </button>
        </div>
      </div>

      {/* Mobile Opponent Chip (visible on narrow screens) */}
      {multiplayerHud && (
        <div className="flex md:hidden justify-center -mt-1">
          <div className="inline-flex items-center gap-2.5 bg-slate-950/80 border border-sky-400/35 rounded-xl px-3 py-1 text-xs shadow">
            {multiplayerHud.transportMode === 'bt' ? (
              <Bluetooth className="w-3.5 h-3.5 text-indigo-400" />
            ) : (
              <Wifi className="w-3.5 h-3.5 text-sky-400" />
            )}
            <span className="font-bold text-white">{multiplayerHud.opponentName}</span>
            <span className="font-black text-sky-300 tabular-nums">{multiplayerHud.opponentDist}m</span>
            {multiplayerHud.opponentCrashed && (
              <span className="font-bold text-rose-400">CRASHED</span>
            )}
          </div>
        </div>
      )}

      {/* Synchronized Race Countdown Overlay */}
      {multiplayerHud?.countdownLabel && (
        <div className="my-auto flex flex-col items-center justify-center">
          <div className="px-8 py-4 rounded-2xl bg-slate-950/80 border border-amber-400/50 shadow-2xl text-center">
            <div className="text-xs font-bold tracking-widest text-sky-300 mb-1">
              {multiplayerHud.transportMode === 'bt'
                ? '2-PLAYER BLUETOOTH RACE'
                : '2-PLAYER WI-FI RACE'}
            </div>
            <div className="text-5xl sm:text-6xl font-black text-amber-300 tabular-nums leading-none">
              {multiplayerHud.countdownLabel}
            </div>
          </div>
        </div>
      )}

      {/* Spectate Bar when Local Player finishes before Opponent */}
      {multiplayerHud?.localFinished ? (
        <div className="pointer-events-auto flex flex-wrap items-center justify-center gap-3 pb-2">
          <div className="flex items-center gap-3 bg-slate-950/88 border border-white/20 rounded-2xl px-4 py-3 shadow-2xl">
            <div className="text-xs sm:text-sm font-bold text-slate-200">
              You finished at <span className="font-black text-white tabular-nums">{hud.distance} m</span> ·{' '}
              {multiplayerHud.opponentName} is at{' '}
              <span className="font-black text-sky-300 tabular-nums">
                {multiplayerHud.opponentDist} m
              </span>
            </div>
            <button
              type="button"
              onClick={multiplayerHud.onToggleFollowRemote}
              className={`px-3.5 py-2 rounded-xl text-xs font-black inline-flex items-center gap-1.5 whitespace-nowrap ${
                multiplayerHud.followRemote
                  ? 'bg-sky-400 text-slate-950'
                  : 'bg-slate-800 text-white border border-white/15'
              }`}
            >
              <Eye className="w-3.5 h-3.5" />
              {multiplayerHud.followRemote ? 'Following Opponent' : 'Watch Opponent'}
            </button>
            <button
              type="button"
              onClick={multiplayerHud.onOpenResults}
              className="px-3.5 py-2 rounded-xl bg-amber-400 text-slate-950 text-xs font-black whitespace-nowrap"
            >
              View Results
            </button>
          </div>
        </div>
      ) : (
      /* Bottom Controls: Brake Pedal, Speed/RPM Telemetry, Gas Pedal */
      <div className="flex items-end justify-between gap-4 pb-1">
        {/* BRAKE / REVERSE PEDAL */}
        <button
          ref={brakeBtnRef}
          type="button"
          onPointerDown={(e) => {
            if (botMode) return;
            e.preventDefault();
            e.currentTarget.setPointerCapture(e.pointerId);
            brakePointers.current.add(e.pointerId);
            syncBrakeVisual(true);
          }}
          onPointerUp={(e) => {
            brakePointers.current.delete(e.pointerId);
            if (!botMode) syncBrakeVisual(brakePointers.current.size > 0);
          }}
          onPointerCancel={(e) => {
            brakePointers.current.delete(e.pointerId);
            if (!botMode) syncBrakeVisual(brakePointers.current.size > 0);
          }}
          className={`pointer-events-auto w-24 h-24 sm:w-28 sm:h-28 rounded-2xl bg-gradient-to-b from-rose-600 to-rose-800 border-2 border-rose-300/70 shadow-2xl flex flex-col items-center justify-center text-white select-none ${
            botMode ? 'cursor-default' : 'active:brightness-110'
          }`}
        >
          <div className="w-12 h-2 rounded-full bg-rose-200/40 mb-2" />
          <span className="text-base sm:text-lg font-black tracking-wide">BRAKE</span>
          {botMode ? (
            <span className="text-[11px] font-bold text-amber-200">AUTO</span>
          ) : (
            showControlHints && (
              <span className="text-[11px] font-semibold text-rose-100/80">A / ←</span>
            )
          )}
        </button>

        {/* Compact Center Speed & RPM Bar */}
        <div className="hidden sm:flex items-center gap-4 bg-slate-950/70 border border-white/15 rounded-xl px-4 py-2 text-xs text-slate-200">
          <div className="tabular-nums">
            <span className="text-slate-400 mr-1.5">SPEED</span>
            <span className="font-extrabold text-sm text-white">{hud.speedKmh} km/h</span>
          </div>
          <div className="w-28">
            <div className="flex justify-between text-[10px] text-slate-400 mb-0.5">
              <span>RPM</span>
              <span className="tabular-nums">{Math.round(hud.rpmRatio * 100)}%</span>
            </div>
            <div className="h-2 bg-slate-800 rounded-sm overflow-hidden">
              <div
                className="h-full bg-gradient-to-r from-emerald-400 via-amber-400 to-red-500"
                style={{width: `${Math.round(hud.rpmRatio * 100)}%`}}
              />
            </div>
          </div>
        </div>

        {/* GAS / ACCELERATE PEDAL */}
        <button
          ref={gasBtnRef}
          type="button"
          onPointerDown={(e) => {
            if (botMode) return;
            e.preventDefault();
            e.currentTarget.setPointerCapture(e.pointerId);
            gasPointers.current.add(e.pointerId);
            syncGasVisual(true);
          }}
          onPointerUp={(e) => {
            gasPointers.current.delete(e.pointerId);
            if (!botMode) syncGasVisual(gasPointers.current.size > 0);
          }}
          onPointerCancel={(e) => {
            gasPointers.current.delete(e.pointerId);
            if (!botMode) syncGasVisual(gasPointers.current.size > 0);
          }}
          className={`pointer-events-auto w-24 h-24 sm:w-28 sm:h-28 rounded-2xl bg-gradient-to-b from-emerald-500 to-emerald-700 border-2 border-emerald-200/80 shadow-2xl flex flex-col items-center justify-center text-white select-none ${
            botMode ? 'cursor-default' : 'active:brightness-110'
          }`}
        >
          <div className="w-12 h-2 rounded-full bg-emerald-100/45 mb-2" />
          <span className="text-base sm:text-lg font-black tracking-wide">GAS</span>
          {botMode ? (
            <span className="text-[11px] font-bold text-amber-200">AUTO</span>
          ) : (
            showControlHints && (
              <span className="text-[11px] font-semibold text-emerald-100/80">D / →</span>
            )
          )}
        </button>
      </div>
      )}
    </div>
  );
};
