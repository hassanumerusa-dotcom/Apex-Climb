import React from 'react';
import {Bluetooth, Car, Home, RotateCcw, Trophy, Wifi} from 'lucide-react';
import {GameOverSummary, MultiplayerTransportMode} from '../game/types';

export interface MultiplayerResultInfo {
  transportMode: MultiplayerTransportMode;
  localName: string;
  opponentName: string;
  opponentPhoto: string | null;
  opponentDist: number;
  opponentCrashed: boolean;
  opponentSummary: GameOverSummary | null;
  onRematch: () => void;
}

interface GameOverModalProps {
  summary: GameOverSummary;
  totalCoins: number;
  customDriverPhoto: string | null;
  multiplayerResult?: MultiplayerResultInfo | null;
  onPlayAgain: () => void;
  onOpenGarage: () => void;
  onExitMenu: () => void;
}

export const GameOverModal: React.FC<GameOverModalProps> = ({
  summary,
  totalCoins,
  customDriverPhoto,
  multiplayerResult = null,
  onPlayAgain,
  onOpenGarage,
  onExitMenu,
}) => {
  if (multiplayerResult) {
    const oppDist = multiplayerResult.opponentSummary?.distance ?? multiplayerResult.opponentDist;
    const oppStillRunning = !multiplayerResult.opponentCrashed && !multiplayerResult.opponentSummary;
    const outcome = oppStillRunning
      ? 'OPPONENT STILL RACING'
      : summary.distance > oppDist
        ? 'YOU WIN!'
        : summary.distance < oppDist
          ? `${multiplayerResult.opponentName.toUpperCase()} WINS!`
          : 'TIE RACE!';

    const outcomeColor = oppStillRunning
      ? 'text-sky-300'
      : summary.distance > oppDist
        ? 'text-emerald-400'
        : summary.distance < oppDist
          ? 'text-amber-300'
          : 'text-white';

    return (
      <div className="absolute inset-0 bg-slate-950/82 flex items-center justify-center p-4">
        <div className="w-full max-w-xl bg-slate-900 border border-white/15 rounded-2xl p-5 sm:p-6 shadow-2xl">
          <div className="flex items-center justify-between gap-3 mb-4">
            <div>
              <div
                className={`inline-flex items-center gap-1.5 text-xs font-extrabold ${
                  multiplayerResult.transportMode === 'bt' ? 'text-indigo-400' : 'text-sky-400'
                }`}
              >
                {multiplayerResult.transportMode === 'bt' ? (
                  <>
                    <Bluetooth className="w-3.5 h-3.5" />
                    2-PLAYER BLUETOOTH RESULTS
                  </>
                ) : (
                  <>
                    <Wifi className="w-3.5 h-3.5" />
                    2-PLAYER WI-FI RESULTS
                  </>
                )}
              </div>
              <h2 className={`text-2xl font-black leading-tight ${outcomeColor}`}>{outcome}</h2>
            </div>
            <div className="text-right">
              <div className="text-[11px] font-semibold text-slate-400">COINS EARNED</div>
              <div className="text-lg font-black text-amber-300 tabular-nums">
                +{summary.runCoins.toLocaleString()}
              </div>
            </div>
          </div>

          {/* Side-by-side Comparison */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 mb-5">
            <div className="bg-slate-950/80 border border-emerald-400/40 rounded-xl p-3.5 flex items-center gap-3">
              <div
                className="w-12 h-14 overflow-hidden bg-slate-900 shrink-0"
                style={{borderRadius: '9999px'}}
              >
                <img
                  src={customDriverPhoto ?? './assets/driver_front.jpg'}
                  alt={multiplayerResult.localName}
                  referrerPolicy="no-referrer"
                  className={`w-full h-full object-cover ${
                    customDriverPhoto ? 'object-center' : 'object-center scale-[1.85]'
                  }`}
                />
              </div>
              <div className="min-w-0 flex-1">
                <div className="text-[11px] font-black text-emerald-400">YOU</div>
                <div className="text-sm font-black text-white truncate">
                  {multiplayerResult.localName}
                </div>
                <div className="text-xl font-black text-white tabular-nums">
                  {summary.distance} m
                </div>
                <div className="text-[11px] text-slate-400 tabular-nums">
                  Flips: {summary.flips} · {summary.reason === 'crash' ? 'Crashed' : 'Out of fuel'}
                </div>
              </div>
            </div>

            <div className="bg-slate-950/80 border border-sky-400/40 rounded-xl p-3.5 flex items-center gap-3">
              <div
                className="w-12 h-14 overflow-hidden bg-slate-900 shrink-0"
                style={{borderRadius: '9999px'}}
              >
                <img
                  src={multiplayerResult.opponentPhoto ?? './assets/driver_front.jpg'}
                  alt={multiplayerResult.opponentName}
                  referrerPolicy="no-referrer"
                  className={`w-full h-full object-cover ${
                    multiplayerResult.opponentPhoto ? 'object-center' : 'object-center scale-[1.85]'
                  }`}
                />
              </div>
              <div className="min-w-0 flex-1">
                <div className="text-[11px] font-black text-sky-400">OPPONENT</div>
                <div className="text-sm font-black text-white truncate">
                  {multiplayerResult.opponentName}
                </div>
                <div className="text-xl font-black text-sky-300 tabular-nums">{oppDist} m</div>
                <div className="text-[11px] text-slate-400 tabular-nums">
                  {multiplayerResult.opponentSummary
                    ? `Flips: ${multiplayerResult.opponentSummary.flips} · ${
                        multiplayerResult.opponentSummary.reason === 'crash'
                          ? 'Crashed'
                          : 'Out of fuel'
                      }`
                    : oppStillRunning
                      ? 'Still racing live...'
                      : 'Finished'}
                </div>
              </div>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            <button
              type="button"
              onClick={multiplayerResult.onRematch}
              className="flex-1 min-w-[160px] py-3 px-4 rounded-xl bg-emerald-500 text-slate-950 font-black text-sm flex items-center justify-center gap-2 hover:bg-emerald-400 whitespace-nowrap"
            >
              <RotateCcw className="w-4 h-4" />
              Rematch (Lobby)
            </button>

            <button
              type="button"
              onClick={onExitMenu}
              className="py-3 px-4 rounded-xl bg-slate-800 border border-white/15 text-white font-bold text-sm flex items-center justify-center gap-2 hover:bg-slate-700 whitespace-nowrap"
            >
              <Home className="w-4 h-4" />
              {multiplayerResult.transportMode === 'bt'
                ? 'Leave Bluetooth Match'
                : 'Leave Wi-Fi Match'}
            </button>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="absolute inset-0 bg-slate-950/80 flex items-center justify-center p-4">
      <div className="w-full max-w-lg bg-slate-900 border border-white/15 rounded-2xl p-5 sm:p-6 shadow-2xl">
        <div className="flex items-center gap-4 mb-5">
          {/* Clean oval driver portrait matching in-vehicle oval face design */}
          <div
            className="w-16 h-20 overflow-hidden bg-slate-900 shrink-0"
            style={{borderRadius: '9999px'}}
          >
            <img
              src={customDriverPhoto ?? './assets/driver_front.jpg'}
              alt="Driver"
              referrerPolicy="no-referrer"
              className={`w-full h-full object-cover ${
                customDriverPhoto ? 'object-center' : 'object-center scale-[1.85]'
              }`}
            />
          </div>

          <div className="min-w-0 flex-1">
            <div
              className={`text-xs font-extrabold tracking-wide ${
                summary.reason === 'crash' ? 'text-rose-400' : 'text-amber-400'
              }`}
            >
              {summary.reason === 'crash' ? 'DRIVER DOWN · CRASH' : 'OUT OF FUEL'}
            </div>
            <h2 className="text-2xl font-black text-white leading-tight">Run Complete</h2>
            {summary.isNewBest && (
              <div className="inline-flex items-center gap-1.5 text-xs font-bold text-amber-300 mt-1">
                <Trophy className="w-3.5 h-3.5" />
                New Personal Best
              </div>
            )}
          </div>
        </div>

        {/* Summary Metrics */}
        <div className="grid grid-cols-3 gap-2.5 mb-5">
          <div className="bg-slate-950/75 border border-white/10 rounded-xl p-3">
            <div className="text-[11px] font-semibold text-slate-400">DISTANCE</div>
            <div className="text-xl font-black text-white tabular-nums">{summary.distance} m</div>
            <div className="text-[11px] text-slate-400 tabular-nums">Best {summary.bestDistance} m</div>
          </div>

          <div className="bg-slate-950/75 border border-white/10 rounded-xl p-3">
            <div className="text-[11px] font-semibold text-slate-400">COINS EARNED</div>
            <div className="text-xl font-black text-amber-300 tabular-nums">
              +{summary.runCoins.toLocaleString()}
            </div>
            <div className="text-[11px] text-slate-400 tabular-nums">
              Bank ${totalCoins.toLocaleString()}
            </div>
          </div>

          <div className="bg-slate-950/75 border border-white/10 rounded-xl p-3">
            <div className="text-[11px] font-semibold text-slate-400">FLIPS & TRICKS</div>
            <div className="text-xl font-black text-sky-300 tabular-nums">{summary.flips}</div>
            <div className="text-[11px] text-slate-400 tabular-nums">
              Bonus +{summary.trickBonusCoins}
            </div>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <button
            type="button"
            onClick={onPlayAgain}
            className="flex-1 min-w-[140px] py-3 px-4 rounded-xl bg-emerald-500 text-slate-950 font-black text-sm flex items-center justify-center gap-2 hover:bg-emerald-400 whitespace-nowrap"
          >
            <RotateCcw className="w-4 h-4" />
            Play Again
          </button>

          <button
            type="button"
            onClick={onOpenGarage}
            className="py-3 px-4 rounded-xl bg-amber-400 text-slate-950 font-black text-sm flex items-center justify-center gap-2 hover:bg-amber-300 whitespace-nowrap"
          >
            <Car className="w-4 h-4" />
            Upgrades
          </button>

          <button
            type="button"
            onClick={onExitMenu}
            className="py-3 px-4 rounded-xl bg-slate-800 border border-white/15 text-white font-bold text-sm flex items-center justify-center gap-2 hover:bg-slate-700 whitespace-nowrap"
          >
            <Home className="w-4 h-4" />
            Menu
          </button>
        </div>
      </div>
    </div>
  );
};
