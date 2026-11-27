import React from 'react';
import {ArrowLeft, Check, Lock, Play} from 'lucide-react';
import {TRACKS, TRACK_ORDER} from '../game/data';
import {SaveData, TrackId} from '../game/types';

interface TrackSelectModalProps {
  save: SaveData;
  onSelectTrack: (id: TrackId) => void;
  onUnlockTrack: (id: TrackId) => void;
  onBack: () => void;
  onRaceNow: () => void;
}

export const TrackSelectModal: React.FC<TrackSelectModalProps> = ({
  save,
  onSelectTrack,
  onUnlockTrack,
  onBack,
  onRaceNow,
}) => {
  return (
    <div className="absolute inset-0 bg-slate-950/92 flex flex-col p-4 sm:p-5 overflow-hidden">
      <div className="flex items-center justify-between gap-4 pb-3 border-b border-white/10 shrink-0">
        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={onBack}
            aria-label="Back to main menu"
            className="w-11 h-11 flex items-center justify-center rounded-xl bg-slate-800 border border-white/15 text-white hover:bg-slate-700"
          >
            <ArrowLeft className="w-5 h-5" />
          </button>
          <div>
            <h2 className="text-lg sm:text-xl font-black text-white leading-tight">
              Stage Selection
            </h2>
            <p className="text-xs text-slate-400">
              Select Countryside or Desert Dunes, or unlock extreme environments
            </p>
          </div>
        </div>

        <div className="flex items-center gap-3">
          <div className="flex items-center gap-2 bg-slate-900 border border-white/15 rounded-xl px-3.5 py-2">
            <span className="inline-flex items-center justify-center w-5 h-5 rounded-full bg-amber-400 text-amber-950 font-black text-xs">
              $
            </span>
            <span className="font-extrabold text-amber-300 tabular-nums">
              {save.coins.toLocaleString()}
            </span>
          </div>

          <button
            type="button"
            onClick={onRaceNow}
            className="inline-flex items-center gap-1.5 px-5 py-2.5 rounded-xl bg-emerald-500 text-slate-950 font-black text-sm hover:bg-emerald-400 whitespace-nowrap"
          >
            <Play className="w-4 h-4 fill-current" />
            Play Stage
          </button>
        </div>
      </div>

      <div className="flex-1 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5 pt-4 overflow-y-auto">
        {TRACK_ORDER.map((id) => {
          const track = TRACKS[id];
          const unlocked = save.unlockedTracks.includes(id) || track.unlockCost === 0;
          const selected = save.selectedTrack === id;
          const canAfford = save.coins >= track.unlockCost;
          const best = save.bestDistances[id] ?? 0;

          return (
            <div
              key={id}
              className={`rounded-xl border overflow-hidden flex flex-col justify-between bg-slate-900/90 transition-colors ${
                selected ? 'border-amber-400 ring-1 ring-amber-400/50' : 'border-white/15'
              }`}
            >
              <div
                className="h-24 p-3 flex flex-col justify-between relative"
                style={{
                  background: `linear-gradient(to bottom, ${track.skyTop}, ${track.skyBottom})`,
                }}
              >
                <div className="flex items-center gap-2">
                  {track.stageNumber && (
                    <span className="text-[11px] font-black text-slate-950 bg-emerald-400 px-2 py-0.5 rounded">
                      STAGE {track.stageNumber}
                    </span>
                  )}
                  <span className="text-xs font-bold text-white drop-shadow">
                    Best: <span className="tabular-nums">{best} m</span>
                  </span>
                </div>
                <div
                  className="h-5 -mx-3 -mb-3 border-t-4"
                  style={{
                    backgroundColor: track.groundFillTop,
                    borderColor: track.surfaceStrokeColor,
                  }}
                />
              </div>

              <div className="p-3.5 flex-1 flex flex-col justify-between gap-3">
                <div>
                  {track.stageTag && (
                    <div className="text-[11px] font-bold uppercase tracking-wider text-amber-300/90 mb-0.5">
                      {track.stageTag}
                    </div>
                  )}
                  <h3 className="font-black text-white text-base leading-tight">{track.name}</h3>
                  <p className="text-xs text-slate-400 mt-1">{track.subtitle}</p>
                  <div className="mt-2 text-xs text-slate-300 tabular-nums">
                    Gravity {(track.gravity / 13.5).toFixed(2)}g · Grip{' '}
                    {Math.round(track.surfaceGrip * 100)}%
                  </div>
                </div>

                {unlocked ? (
                  <button
                    type="button"
                    onClick={() => onSelectTrack(id)}
                    className={`w-full py-2.5 rounded-lg font-bold text-xs flex items-center justify-center gap-1.5 ${
                      selected
                        ? 'bg-amber-400 text-slate-950'
                        : 'bg-slate-800 text-white hover:bg-slate-700'
                    }`}
                  >
                    {selected && <Check className="w-3.5 h-3.5" />}
                    {selected ? 'Selected Stage' : 'Select Stage'}
                  </button>
                ) : (
                  <button
                    type="button"
                    disabled={!canAfford}
                    onClick={() => onUnlockTrack(id)}
                    className={`w-full py-2.5 rounded-lg font-bold text-xs flex items-center justify-center gap-1.5 tabular-nums ${
                      canAfford
                        ? 'bg-emerald-500 text-slate-950 hover:bg-emerald-400'
                        : 'bg-slate-800 text-slate-500 cursor-not-allowed'
                    }`}
                  >
                    <Lock className="w-3.5 h-3.5" />
                    Unlock · ${track.unlockCost.toLocaleString()}
                  </button>
                )}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
};
