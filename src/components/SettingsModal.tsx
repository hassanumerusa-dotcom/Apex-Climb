import React, {useState} from 'react';
import {ArrowLeft, Bot, Eye, Music, RotateCcw, Volume2, VolumeX} from 'lucide-react';
import {SaveData} from '../game/types';

interface SettingsModalProps {
  save: SaveData;
  hasCustomDriver: boolean;
  onToggleMute: () => void;
  onToggleMusic: () => void;
  onToggleControlHints: () => void;
  onToggleBotMode: () => void;
  onResetProgress: () => void;
  onBack: () => void;
}

export const SettingsModal: React.FC<SettingsModalProps> = ({
  save,
  hasCustomDriver,
  onToggleMute,
  onToggleMusic,
  onToggleControlHints,
  onToggleBotMode,
  onResetProgress,
  onBack,
}) => {
  const [confirmReset, setConfirmReset] = useState(false);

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
            <h2 className="text-lg sm:text-xl font-black text-white leading-tight">Settings</h2>
            <p className="text-xs text-slate-400">Audio, HUD controls & save preferences</p>
          </div>
        </div>
      </div>

      <div className="flex-1 flex items-center justify-center py-4 overflow-y-auto">
        <div className="w-full max-w-lg flex flex-col gap-3 bg-slate-900/85 border border-white/15 rounded-2xl p-4 sm:p-5">
          {/* Sound Effects */}
          <div className="flex items-center justify-between gap-4 bg-slate-950/60 border border-white/10 rounded-xl px-4 py-3">
            <div className="flex items-center gap-3">
              {save.muted ? (
                <VolumeX className="w-5 h-5 text-rose-400" />
              ) : (
                <Volume2 className="w-5 h-5 text-emerald-400" />
              )}
              <div>
                <div className="font-bold text-sm text-white">Sound Effects</div>
                <div className="text-xs text-slate-400">Engine rev, coins, fuel & landing audio</div>
              </div>
            </div>
            <button
              type="button"
              onClick={onToggleMute}
              className={`min-w-[84px] py-2 px-4 rounded-lg font-black text-xs transition-colors ${
                !save.muted
                  ? 'bg-emerald-500 text-slate-950'
                  : 'bg-slate-800 text-slate-300 border border-white/15'
              }`}
            >
              {!save.muted ? 'ON' : 'MUTED'}
            </button>
          </div>

          {/* Background Music */}
          <div className="flex items-center justify-between gap-4 bg-slate-950/60 border border-white/10 rounded-xl px-4 py-3">
            <div className="flex items-center gap-3">
              <Music
                className={`w-5 h-5 ${save.musicEnabled && !save.muted ? 'text-amber-400' : 'text-slate-500'}`}
              />
              <div>
                <div className="font-bold text-sm text-white">Background Music</div>
                <div className="text-xs text-slate-400">Upbeat synth track during races</div>
              </div>
            </div>
            <button
              type="button"
              onClick={onToggleMusic}
              className={`min-w-[84px] py-2 px-4 rounded-lg font-black text-xs transition-colors ${
                save.musicEnabled
                  ? 'bg-amber-400 text-slate-950'
                  : 'bg-slate-800 text-slate-300 border border-white/15'
              }`}
            >
              {save.musicEnabled ? 'ON' : 'OFF'}
            </button>
          </div>

          {/* Driver Control Mode */}
          <div className="flex items-center justify-between gap-4 bg-slate-950/60 border border-white/10 rounded-xl px-4 py-3">
            <div className="flex items-center gap-3">
              <Bot className={`w-5 h-5 ${save.botMode ? 'text-amber-400' : 'text-slate-400'}`} />
              <div>
                <div className="font-bold text-sm text-white">Driver Control Mode</div>
                <div className="text-xs text-slate-400">
                  Switch between Human driving and expert AI Bot Mode
                </div>
              </div>
            </div>
            <button
              type="button"
              onClick={onToggleBotMode}
              className={`min-w-[84px] py-2 px-4 rounded-lg font-black text-xs transition-colors ${
                save.botMode
                  ? 'bg-amber-400 text-slate-950'
                  : 'bg-slate-800 text-slate-200 border border-white/15'
              }`}
            >
              {save.botMode ? 'BOT MODE' : 'HUMAN'}
            </button>
          </div>

          {/* Pedal Key Hints */}
          <div className="flex items-center justify-between gap-4 bg-slate-950/60 border border-white/10 rounded-xl px-4 py-3">
            <div className="flex items-center gap-3">
              <Eye className="w-5 h-5 text-sky-400" />
              <div>
                <div className="font-bold text-sm text-white">Pedal Key Labels</div>
                <div className="text-xs text-slate-400">Show keyboard hints on Brake & Gas pedals</div>
              </div>
            </div>
            <button
              type="button"
              onClick={onToggleControlHints}
              className={`min-w-[84px] py-2 px-4 rounded-lg font-black text-xs transition-colors ${
                save.showControlHints
                  ? 'bg-sky-400 text-slate-950'
                  : 'bg-slate-800 text-slate-300 border border-white/15'
              }`}
            >
              {save.showControlHints ? 'SHOWN' : 'HIDDEN'}
            </button>
          </div>

          {/* Reset Save Data (2-step inline confirmation) */}
          <div className="flex items-center justify-between gap-4 bg-slate-950/60 border border-rose-500/20 rounded-xl px-4 py-3 mt-1">
            <div className="flex items-center gap-3">
              <RotateCcw className="w-5 h-5 text-rose-400" />
              <div>
                <div className="font-bold text-sm text-white">Reset Game Progress</div>
                <div className="text-xs text-slate-400">
                  Clears coins, upgrades & records{hasCustomDriver ? ' (keeps driver option)' : ''}
                </div>
              </div>
            </div>
            {!confirmReset ? (
              <button
                type="button"
                onClick={() => setConfirmReset(true)}
                className="py-2 px-4 rounded-lg font-bold text-xs bg-rose-950/80 border border-rose-500/40 text-rose-200 hover:bg-rose-900"
              >
                Reset
              </button>
            ) : (
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setConfirmReset(false)}
                  className="py-2 px-3 rounded-lg font-bold text-xs bg-slate-800 text-slate-200"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setConfirmReset(false);
                    onResetProgress();
                  }}
                  className="py-2 px-3 rounded-lg font-black text-xs bg-rose-500 text-white hover:bg-rose-400"
                >
                  Confirm
                </button>
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
