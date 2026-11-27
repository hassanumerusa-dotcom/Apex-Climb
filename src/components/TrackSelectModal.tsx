import React, {useMemo} from 'react';
import {ArrowLeft, Check, Lock, Mountain, Play} from 'lucide-react';
import {TRACKS, TRACK_ORDER} from '../game/data';
import {sampleTrackPreviewPoints} from '../game/terrain';
import {SaveData, TrackId} from '../game/types';

interface TrackSelectModalProps {
  save: SaveData;
  onSelectTrack: (id: TrackId) => void;
  onUnlockTrack: (id: TrackId) => void;
  onPlayTrack: (id: TrackId) => void;
  onBack: () => void;
  onRaceNow: () => void;
}

const TrackPreviewSvg: React.FC<{id: TrackId}> = ({id}) => {
  const track = TRACKS[id];

  const {fillPath, strokePath} = useMemo(() => {
    const span = track.terrainStyle === 'extreme_hills' ? 420 : 240;
    const pts = sampleTrackPreviewPoints(track, 44, span);
    const w = 220;
    const h = 76;

    const coords = pts.map((normY, idx) => {
      const px = (idx / Math.max(1, pts.length - 1)) * w;
      const py = h - 8 - normY * (h - 26);
      return [Number(px.toFixed(1)), Number(py.toFixed(1))] as const;
    });

    const line = coords
      .map(([px, py], idx) => `${idx === 0 ? 'M' : 'L'}${px} ${py}`)
      .join(' ');
    const area = `${line} L${w} ${h} L0 ${h} Z`;
    return {fillPath: area, strokePath: line};
  }, [track]);

  return (
    <svg
      viewBox="0 0 220 76"
      preserveAspectRatio="none"
      className="absolute inset-0 w-full h-full pointer-events-none"
      aria-hidden="true"
    >
      <path d={fillPath} fill={track.groundFillTop} />
      <path d={strokePath} fill="none" stroke={track.surfaceStrokeColor} strokeWidth="3.2" />
    </svg>
  );
};

export const TrackSelectModal: React.FC<TrackSelectModalProps> = ({
  save,
  onSelectTrack,
  onUnlockTrack,
  onPlayTrack,
  onBack,
  onRaceNow,
}) => {
  return (
    <div className="absolute inset-0 bg-slate-950/94 flex flex-col p-4 sm:p-5 overflow-hidden">
      <div className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-white/10 shrink-0">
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
            <h2 className="text-lg sm:text-xl font-black text-white leading-tight flex items-center gap-2">
              <Mountain className="w-5 h-5 text-amber-400 shrink-0" />
              <span>Stage Selection ({TRACK_ORDER.length} Maps)</span>
            </h2>
            <p className="text-xs text-slate-400">
              Select any stage to preview terrain profile or launch directly into the race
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
            Play {TRACKS[save.selectedTrack]?.name ?? 'Stage'}
          </button>
        </div>
      </div>

      <div className="flex-1 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-3.5 pt-4 overflow-y-auto pr-1">
        {TRACK_ORDER.map((id) => {
          const track = TRACKS[id];
          const unlocked = save.unlockedTracks.includes(id) || track.unlockCost === 0;
          const selected = save.selectedTrack === id;
          const canAfford = save.coins >= track.unlockCost;
          const best = save.bestDistances[id] ?? 0;

          return (
            <div
              key={id}
              onClick={() => {
                if (unlocked) onSelectTrack(id);
              }}
              role="button"
              tabIndex={0}
              onKeyDown={(e) => {
                if ((e.key === 'Enter' || e.key === ' ') && unlocked) {
                  e.preventDefault();
                  onSelectTrack(id);
                }
              }}
              className={`rounded-xl border overflow-hidden flex flex-col justify-between bg-slate-900/92 transition-all cursor-pointer ${
                selected
                  ? 'border-amber-400 ring-2 ring-amber-400/50 bg-slate-900'
                  : 'border-white/15 hover:border-white/35'
              }`}
            >
              <div
                className="h-24 p-3 flex flex-col justify-between relative overflow-hidden"
                style={{
                  background: `linear-gradient(to bottom, ${track.skyTop}, ${track.skyBottom})`,
                }}
              >
                <TrackPreviewSvg id={id} />
                <div className="relative z-10 flex items-center justify-between gap-2">
                  {track.stageNumber ? (
                    <span className="text-[10px] font-black text-slate-950 bg-emerald-400 px-2 py-0.5 rounded">
                      STAGE {track.stageNumber}
                    </span>
                  ) : (
                    <span className="text-[10px] font-black text-white bg-slate-950/70 border border-white/15 px-2 py-0.5 rounded">
                      {track.weatherType === 'none' ? 'CLEAR' : track.weatherType.toUpperCase()}
                    </span>
                  )}
                  <span className="text-[11px] font-bold text-white bg-slate-950/60 px-2 py-0.5 rounded tabular-nums">
                    Best: {best} m
                  </span>
                </div>
              </div>

              <div className="p-3.5 flex-1 flex flex-col justify-between gap-3">
                <div>
                  {track.stageTag && (
                    <div className="text-[10px] font-bold uppercase tracking-wider text-amber-300/95 mb-0.5">
                      {track.stageTag}
                    </div>
                  )}
                  <h3 className="font-black text-white text-base leading-tight">{track.name}</h3>
                  <p className="text-xs text-slate-400 mt-1 leading-snug">{track.subtitle}</p>
                  <div className="mt-2 text-[11px] font-semibold text-slate-300 tabular-nums">
                    Gravity {(track.gravity / 13.5).toFixed(2)}g · Grip{' '}
                    {Math.round(track.surfaceGrip * 100)}%
                  </div>
                </div>

                {unlocked ? (
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        onSelectTrack(id);
                      }}
                      className={`flex-1 py-2.5 px-3 rounded-lg font-bold text-xs flex items-center justify-center gap-1.5 whitespace-nowrap ${
                        selected
                          ? 'bg-amber-400 text-slate-950'
                          : 'bg-slate-800 text-white hover:bg-slate-700'
                      }`}
                    >
                      {selected && <Check className="w-3.5 h-3.5" />}
                      {selected ? 'Selected' : 'Select'}
                    </button>
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        onPlayTrack(id);
                      }}
                      className="py-2.5 px-3.5 rounded-lg font-black text-xs bg-emerald-500 text-slate-950 hover:bg-emerald-400 flex items-center justify-center gap-1 whitespace-nowrap"
                    >
                      <Play className="w-3.5 h-3.5 fill-current" />
                      Play
                    </button>
                  </div>
                ) : (
                  <button
                    type="button"
                    disabled={!canAfford}
                    onClick={(e) => {
                      e.stopPropagation();
                      onUnlockTrack(id);
                    }}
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
