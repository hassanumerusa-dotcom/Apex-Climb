import React from 'react';
import {
  Bluetooth,
  Bot,
  Car,
  Map,
  Play,
  Settings,
  UserRound,
  Volume2,
  VolumeX,
  Wifi,
} from 'lucide-react';
import {TRACKS, VEHICLES} from '../game/data';
import {SaveData} from '../game/types';

interface TitleScreenProps {
  save: SaveData;
  customDriverPhoto: string | null;
  onStartRace: () => void;
  onOpenMultiplayer: () => void;
  onOpenBluetooth: () => void;
  onOpenChangeDriver: () => void;
  onOpenStages: () => void;
  onOpenGarage: () => void;
  onOpenSettings: () => void;
  onToggleMute: () => void;
  onToggleBotMode: () => void;
}

export const TitleScreen: React.FC<TitleScreenProps> = ({
  save,
  customDriverPhoto,
  onStartRace,
  onOpenMultiplayer,
  onOpenBluetooth,
  onOpenChangeDriver,
  onOpenStages,
  onOpenGarage,
  onOpenSettings,
  onToggleMute,
  onToggleBotMode,
}) => {
  const vehicle = VEHICLES[save.selectedVehicle];
  const track = TRACKS[save.selectedTrack];
  const best = save.bestDistances[save.selectedTrack] ?? 0;

  return (
    <div className="absolute inset-0 flex flex-col justify-between p-4 sm:p-6 bg-gradient-to-r from-slate-950/88 via-slate-950/55 to-slate-950/30">
      {/* Top Bar */}
      <div className="flex items-center justify-between gap-4">
        <div className="flex items-center gap-3 bg-slate-950/75 border border-white/15 rounded-xl px-3.5 py-2">
          <span className="inline-flex items-center justify-center w-6 h-6 rounded-full bg-amber-400 text-amber-950 font-black text-xs">
            $
          </span>
          <span className="text-base sm:text-lg font-extrabold text-amber-300 tabular-nums">
            {save.coins.toLocaleString()}
          </span>
          <span className="text-slate-500">·</span>
          <span className="text-xs sm:text-sm font-semibold text-slate-200 tabular-nums">
            Best {best} m
          </span>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={onToggleBotMode}
            className={`h-11 px-3.5 rounded-xl border font-extrabold text-xs inline-flex items-center gap-2 whitespace-nowrap transition-colors ${
              save.botMode
                ? 'bg-amber-400 border-amber-200 text-slate-950'
                : 'bg-slate-950/75 border-white/20 text-white hover:bg-slate-900'
            }`}
          >
            {save.botMode ? (
              <>
                <Bot className="w-4 h-4 shrink-0" />
                <span>Bot Mode</span>
              </>
            ) : (
              <>
                <UserRound className="w-4 h-4 text-sky-400 shrink-0" />
                <span>Human Mode</span>
              </>
            )}
          </button>

          <button
            type="button"
            onClick={onToggleMute}
            aria-label={save.muted ? 'Unmute audio' : 'Mute audio'}
            className="w-11 h-11 flex items-center justify-center rounded-xl bg-slate-950/75 border border-white/20 text-white hover:bg-slate-900 transition-colors"
          >
            {save.muted ? <VolumeX className="w-5 h-5 text-red-400" /> : <Volume2 className="w-5 h-5" />}
          </button>
        </div>
      </div>

      {/* Main Title, Menu Actions & Clean Oval Driver Card */}
      <div className="flex items-center justify-between gap-6 my-auto">
        <div className="max-w-xl">
          <svg
            viewBox="0 0 420 92"
            className="w-60 sm:w-76 h-auto mb-1.5 drop-shadow-[0_6px_18px_rgba(0,0,0,0.65)]"
            aria-label="Apex Climb"
          >
            <path d="M8 74 L34 18 L60 74 Z" fill="#F59E0B" />
            <path d="M22 74 L34 44 L46 74 Z" fill="#0F172A" />
            <text
              x="74"
              y="52"
              fill="#FFFFFF"
              fontFamily="Outfit, Trebuchet MS, sans-serif"
              fontWeight="900"
              fontSize="44"
              letterSpacing="1"
            >
              APEX CLIMB
            </text>
            <text
              x="76"
              y="78"
              fill="#FDE047"
              fontFamily="Outfit, Trebuchet MS, sans-serif"
              fontWeight="700"
              fontSize="15"
              letterSpacing="3"
            >
              2D HILL RACING
            </text>
          </svg>

          <p className="text-xs sm:text-sm font-semibold text-slate-200 mb-3.5">
            {vehicle.name} · {track.stageTag ? `${track.stageTag} (${track.name})` : track.name}
          </p>

          {/* Main Menu Actions */}
          <div className="flex flex-wrap items-center gap-2.5">
            <button
              type="button"
              onClick={onStartRace}
              className="inline-flex items-center gap-2.5 px-6 py-3 rounded-xl bg-gradient-to-b from-emerald-400 to-emerald-600 text-slate-950 font-black text-base shadow-xl hover:brightness-105 active:scale-95 transition-transform whitespace-nowrap"
            >
              <Play className="w-5 h-5 fill-current" />
              Play
            </button>

            <button
              type="button"
              onClick={onOpenMultiplayer}
              className="inline-flex items-center gap-2 px-4 py-3 rounded-xl bg-gradient-to-b from-sky-400 to-sky-600 text-slate-950 font-black text-sm shadow-xl hover:brightness-105 active:scale-95 transition-transform whitespace-nowrap"
            >
              <Wifi className="w-4 h-4" />
              2P Wi-Fi Race
            </button>

            <button
              type="button"
              onClick={onOpenBluetooth}
              className="inline-flex items-center gap-2 px-4 py-3 rounded-xl bg-gradient-to-b from-indigo-400 to-indigo-600 text-slate-950 font-black text-sm shadow-xl hover:brightness-105 active:scale-95 transition-transform whitespace-nowrap"
            >
              <Bluetooth className="w-4 h-4" />
              2P Bluetooth
            </button>

            <button
              type="button"
              onClick={onOpenStages}
              className="inline-flex items-center gap-2 px-4 py-3 rounded-xl bg-slate-900/90 border border-white/20 text-white font-bold text-sm hover:bg-slate-800 active:scale-95 transition-transform whitespace-nowrap"
            >
              <Map className="w-4 h-4 text-sky-400" />
              Stage Selection
            </button>

            <button
              type="button"
              onClick={onOpenGarage}
              className="inline-flex items-center gap-2 px-4 py-3 rounded-xl bg-slate-900/90 border border-white/20 text-white font-bold text-sm hover:bg-slate-800 active:scale-95 transition-transform whitespace-nowrap"
            >
              <Car className="w-4 h-4 text-amber-400" />
              Garage / Vehicle Upgrades
            </button>

            <button
              type="button"
              onClick={onOpenChangeDriver}
              className="inline-flex items-center gap-2 px-4 py-3 rounded-xl bg-slate-900/90 border border-white/20 text-white font-bold text-sm hover:bg-slate-800 active:scale-95 transition-transform whitespace-nowrap"
            >
              <UserRound className="w-4 h-4 text-emerald-400" />
              Change Driver
            </button>

            <button
              type="button"
              onClick={onOpenSettings}
              className="inline-flex items-center gap-2 px-4 py-3 rounded-xl bg-slate-900/90 border border-white/20 text-white font-bold text-sm hover:bg-slate-800 active:scale-95 transition-transform whitespace-nowrap"
            >
              <Settings className="w-4 h-4 text-slate-300" />
              Settings
            </button>
          </div>
        </div>

        {/* Clean Oval Driver Portrait Card (No black borders, blended into racing tee) */}
        <button
          type="button"
          onClick={onOpenChangeDriver}
          className="hidden sm:flex flex-col items-center bg-slate-950/75 border border-white/15 hover:border-amber-400/70 rounded-2xl px-4 py-3 shadow-2xl shrink-0 transition-colors"
        >
          <div
            className="w-24 h-28 overflow-hidden bg-slate-900"
            style={{borderRadius: '9999px'}}
          >
            <img
              src={customDriverPhoto ?? './assets/driver_front.jpg'}
              alt="Driver portrait"
              referrerPolicy="no-referrer"
              className={`w-full h-full object-cover ${
                customDriverPhoto ? 'object-center' : 'object-center scale-[1.85]'
              }`}
            />
          </div>
          <span className="mt-2 text-xs font-bold text-amber-300 tracking-wide">
            CHANGE DRIVER
          </span>
        </button>
      </div>

      {/* Single Flat Control-Hint Line */}
      <div className="text-xs sm:text-sm font-medium text-slate-300">
        Gas: D / → or Right Pedal · Brake: A / ← or Left Pedal · Pause: Esc
      </div>
    </div>
  );
};
