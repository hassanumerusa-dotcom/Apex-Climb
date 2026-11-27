import React from 'react';
import {Home, Play, RotateCcw} from 'lucide-react';
import {MultiplayerTransportMode} from '../game/types';

interface PauseModalProps {
  isMultiplayer?: boolean;
  transportMode?: MultiplayerTransportMode | null;
  onResume: () => void;
  onRestart: () => void;
  onExitMenu: () => void;
}

export const PauseModal: React.FC<PauseModalProps> = ({
  isMultiplayer = false,
  transportMode = null,
  onResume,
  onRestart,
  onExitMenu,
}) => {
  const isBt = transportMode === 'bt';
  return (
    <div className="absolute inset-0 bg-slate-950/75 flex items-center justify-center p-4">
      <div className="w-full max-w-sm bg-slate-900 border border-white/15 rounded-2xl p-6 shadow-2xl text-center">
        <h2 className="text-2xl font-black text-white mb-1">
          {isMultiplayer ? (isBt ? 'Bluetooth Match' : 'Wi-Fi Match') : 'Race Paused'}
        </h2>
        <p className="text-xs text-slate-400 mb-5">
          {isMultiplayer
            ? 'Live race continues in real time while menu is open'
            : 'Take a breather or tune your ride'}
        </p>

        <div className="flex flex-col gap-2.5">
          <button
            type="button"
            onClick={onResume}
            className="w-full py-3 rounded-xl bg-emerald-500 text-slate-950 font-black text-sm flex items-center justify-center gap-2 hover:bg-emerald-400"
          >
            <Play className="w-4 h-4 fill-current" />
            {isMultiplayer ? 'Return to Race' : 'Resume'}
          </button>

          {!isMultiplayer && (
            <button
              type="button"
              onClick={onRestart}
              className="w-full py-3 rounded-xl bg-slate-800 border border-white/15 text-white font-bold text-sm flex items-center justify-center gap-2 hover:bg-slate-700"
            >
              <RotateCcw className="w-4 h-4" />
              Restart Run
            </button>
          )}

          <button
            type="button"
            onClick={onExitMenu}
            className="w-full py-3 rounded-xl bg-slate-950 border border-white/10 text-slate-300 font-bold text-sm flex items-center justify-center gap-2 hover:bg-slate-800"
          >
            <Home className="w-4 h-4" />
            {isMultiplayer ? (isBt ? 'Leave Bluetooth Match' : 'Leave Wi-Fi Match') : 'Main Menu'}
          </button>
        </div>
      </div>
    </div>
  );
};
