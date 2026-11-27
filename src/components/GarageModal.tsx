import React from 'react';
import {ArrowLeft, Check, Lock, Sparkles, Wrench} from 'lucide-react';
import {
  getUpgradeCost,
  MAX_UPGRADE_LEVEL,
  UPGRADE_META,
  VEHICLES,
  VEHICLE_ORDER,
} from '../game/data';
import {SaveData, UpgradeKey, VehicleConfig, VehicleId} from '../game/types';

interface GarageModalProps {
  save: SaveData;
  onSelectVehicle: (id: VehicleId) => void;
  onUnlockVehicle: (id: VehicleId) => void;
  onUpgrade: (vehicleId: VehicleId, key: UpgradeKey) => void;
  onBack: () => void;
  onRaceNow: () => void;
}

const UPGRADE_KEYS: UpgradeKey[] = ['engine', 'suspension', 'tires', 'fuel'];

const VehicleSilhouetteIcon: React.FC<{v: VehicleConfig}> = ({v}) => {
  // Distinct crisp mini SVG silhouette per vehicle class so each sports car & rig stands out immediately
  if (v.id === 'gt_coupe') {
    return (
      <svg viewBox="0 0 64 32" className="w-12 h-7 shrink-0">
        <path
          d="M5 22 L7 14 L18 13 L26 8 L39 9 L46 14 L58 16 L59 22 Z"
          fill={v.bodyColor}
          stroke={v.secondaryColor}
          strokeWidth="1.4"
        />
        <path d="M5 13 L12 10 L11 14" stroke={v.accentColor} strokeWidth="2" fill="none" />
        <circle cx="17" cy="23" r="5" fill="#0F172A" stroke={v.secondaryColor} strokeWidth="1.5" />
        <circle cx="48" cy="23" r="5" fill="#0F172A" stroke={v.secondaryColor} strokeWidth="1.5" />
      </svg>
    );
  }
  if (v.id === 'hyper_wedge') {
    return (
      <svg viewBox="0 0 64 32" className="w-12 h-7 shrink-0">
        <path
          d="M4 21 L7 11 L17 11 L29 8 L44 13 L60 18 L57 22 Z"
          fill={v.bodyColor}
          stroke={v.accentColor}
          strokeWidth="1.4"
        />
        <path d="M5 9 L14 9" stroke={v.accentColor} strokeWidth="2.2" />
        <circle cx="16" cy="23" r="5" fill="#09090B" stroke={v.accentColor} strokeWidth="1.5" />
        <circle cx="49" cy="23" r="5" fill="#09090B" stroke={v.accentColor} strokeWidth="1.5" />
      </svg>
    );
  }
  if (v.id === 'proto_lmp') {
    return (
      <svg viewBox="0 0 64 32" className="w-12 h-7 shrink-0">
        <path
          d="M4 22 L6 12 L19 9 L31 11 L39 14 L49 12 L59 17 L59 22 Z"
          fill={v.secondaryColor}
          stroke={v.bodyColor}
          strokeWidth="1.5"
        />
        <path d="M8 18 L55 18" stroke={v.accentColor} strokeWidth="2" />
        <path d="M4 8 L15 8" stroke={v.bodyColor} strokeWidth="2.5" />
        <circle cx="16" cy="23" r="5.2" fill="#0F172A" stroke={v.accentColor} strokeWidth="1.6" />
        <circle cx="49" cy="23" r="5.2" fill="#0F172A" stroke={v.accentColor} strokeWidth="1.6" />
      </svg>
    );
  }
  if (v.id === 'bike') {
    return (
      <svg viewBox="0 0 64 32" className="w-12 h-7 shrink-0">
        <path
          d="M14 22 L25 14 L39 12 L48 22"
          stroke={v.bodyColor}
          strokeWidth="3.2"
          fill="none"
          strokeLinecap="round"
        />
        <path d="M12 13 L42 11" stroke={v.accentColor} strokeWidth="2.2" />
        <circle cx="15" cy="23" r="5.5" fill="#0F172A" stroke={v.accentColor} strokeWidth="1.5" />
        <circle cx="48" cy="23" r="5.5" fill="#0F172A" stroke={v.accentColor} strokeWidth="1.5" />
      </svg>
    );
  }
  if (v.id === 'monster') {
    return (
      <svg viewBox="0 0 64 32" className="w-12 h-7 shrink-0">
        <path
          d="M10 17 L12 8 L33 7 L43 11 L54 13 L55 18 Z"
          fill={v.bodyColor}
          stroke={v.accentColor}
          strokeWidth="1.5"
        />
        <circle cx="18" cy="23" r="7" fill="#0F172A" stroke={v.accentColor} strokeWidth="1.8" />
        <circle cx="46" cy="23" r="7" fill="#0F172A" stroke={v.accentColor} strokeWidth="1.8" />
      </svg>
    );
  }
  if (v.id === 'buggy') {
    return (
      <svg viewBox="0 0 64 32" className="w-12 h-7 shrink-0">
        <path
          d="M10 20 L13 13 L25 8 L39 10 L53 16 L52 21 Z"
          fill={v.bodyColor}
          stroke={v.accentColor}
          strokeWidth="1.4"
        />
        <path d="M8 9 L17 9" stroke={v.accentColor} strokeWidth="2" />
        <circle cx="17" cy="23" r="5.5" fill="#0F172A" stroke={v.accentColor} strokeWidth="1.5" />
        <circle cx="47" cy="23" r="5.5" fill="#0F172A" stroke={v.accentColor} strokeWidth="1.5" />
      </svg>
    );
  }
  // Default redesigned SUV (Apex Trailblazer)
  return (
    <svg viewBox="0 0 64 32" className="w-12 h-7 shrink-0">
      <path
        d="M8 21 L10 10 L31 9 L39 13 L53 15 L55 21 Z"
        fill={v.bodyColor}
        stroke={v.accentColor}
        strokeWidth="1.4"
      />
      <circle cx="18" cy="23" r="5.5" fill="#0F172A" stroke={v.accentColor} strokeWidth="1.5" />
      <circle cx="47" cy="23" r="5.5" fill="#0F172A" stroke={v.accentColor} strokeWidth="1.5" />
    </svg>
  );
};

export const GarageModal: React.FC<GarageModalProps> = ({
  save,
  onSelectVehicle,
  onUnlockVehicle,
  onUpgrade,
  onBack,
  onRaceNow,
}) => {
  const activeVehicle = VEHICLES[save.selectedVehicle];
  const levels = save.upgrades[save.selectedVehicle];

  return (
    <div className="absolute inset-0 bg-slate-950/92 flex flex-col p-4 sm:p-5 overflow-hidden">
      {/* Header */}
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
              Garage &amp; Vehicle Upgrades
            </h2>
            <p className="text-xs text-slate-400">
              Unlock premium off-roaders &amp; futuristic sports cars with in-game coins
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
            className="px-5 py-2.5 rounded-xl bg-emerald-500 text-slate-950 font-black text-sm hover:bg-emerald-400 whitespace-nowrap"
          >
            Race
          </button>
        </div>
      </div>

      {/* Landscape Split: Left Vehicles List, Right Specs + Tuning Bay */}
      <div className="flex-1 grid grid-cols-1 md:grid-cols-12 gap-4 pt-3 min-h-0 overflow-y-auto">
        {/* Vehicles Column */}
        <div className="md:col-span-5 flex flex-col gap-2 overflow-y-auto pr-1">
          {VEHICLE_ORDER.map((id) => {
            const v = VEHICLES[id];
            const unlocked = save.unlockedVehicles.includes(id);
            const selected = save.selectedVehicle === id;
            const canAfford = save.coins >= v.unlockCost;
            const isSports = v.category === 'sports';

            return (
              <div
                key={id}
                className={`flex items-center justify-between gap-2.5 p-2.5 rounded-xl border transition-colors ${
                  selected
                    ? 'bg-slate-800/95 border-amber-400'
                    : isSports
                      ? 'bg-slate-900/90 border-sky-400/25'
                      : 'bg-slate-900/80 border-white/10'
                }`}
              >
                <div className="flex items-center gap-2.5 min-w-0">
                  <div className="w-14 h-10 rounded-lg bg-slate-950/90 border border-white/15 shrink-0 flex items-center justify-center">
                    <VehicleSilhouetteIcon v={v} />
                  </div>
                  <div className="min-w-0">
                    <div className="flex items-center gap-1.5">
                      <span className="font-bold text-white text-sm truncate">{v.name}</span>
                      {isSports && (
                        <span className="inline-flex items-center gap-0.5 text-[10px] font-black uppercase text-sky-300 bg-sky-950/90 border border-sky-400/30 px-1.5 py-0.5 rounded">
                          <Sparkles className="w-2.5 h-2.5" />
                          Sports
                        </span>
                      )}
                    </div>
                    <div className="text-xs text-slate-400 truncate">{v.tagline}</div>
                  </div>
                </div>

                {unlocked ? (
                  <button
                    type="button"
                    onClick={() => onSelectVehicle(id)}
                    className={`px-3 py-2 rounded-lg font-bold text-xs whitespace-nowrap shrink-0 flex items-center gap-1 ${
                      selected
                        ? 'bg-amber-400 text-slate-950'
                        : 'bg-slate-700 text-white hover:bg-slate-600'
                    }`}
                  >
                    {selected && <Check className="w-3.5 h-3.5" />}
                    {selected ? 'Selected' : 'Select'}
                  </button>
                ) : (
                  <button
                    type="button"
                    disabled={!canAfford}
                    onClick={() => onUnlockVehicle(id)}
                    className={`px-3 py-2 rounded-lg font-bold text-xs whitespace-nowrap shrink-0 flex items-center gap-1 tabular-nums ${
                      canAfford
                        ? 'bg-emerald-500 text-slate-950 hover:bg-emerald-400'
                        : 'bg-slate-800 text-slate-500 cursor-not-allowed'
                    }`}
                  >
                    <Lock className="w-3.5 h-3.5" />
                    ${v.unlockCost.toLocaleString()}
                  </button>
                )}
              </div>
            );
          })}
        </div>

        {/* Specs & Upgrades Column */}
        <div className="md:col-span-7 bg-slate-900/80 border border-white/10 rounded-xl p-4 flex flex-col justify-between gap-3">
          <div>
            <div className="flex items-center justify-between mb-2">
              <div className="flex items-center gap-3">
                <div className="px-2.5 py-1.5 rounded-lg bg-slate-950 border border-white/10">
                  <VehicleSilhouetteIcon v={activeVehicle} />
                </div>
                <div>
                  <div className="text-[11px] font-bold uppercase tracking-wider text-amber-400">
                    {activeVehicle.category === 'sports'
                      ? 'SPORTS CAR SERIES'
                      : activeVehicle.category === 'premium'
                        ? 'PREMIUM EDITION'
                        : 'DEFAULT ALL-ROUNDER'}
                  </div>
                  <h3 className="text-base sm:text-lg font-black text-white leading-tight">
                    {activeVehicle.name}
                  </h3>
                </div>
              </div>
              <Wrench className="w-5 h-5 text-slate-400" />
            </div>

            {/* Compact Vehicle Base Spec Comparison Bars */}
            <div className="grid grid-cols-4 gap-2 bg-slate-950/65 border border-white/10 rounded-lg p-2.5">
              {(
                [
                  ['Power', activeVehicle.stats.power, 'bg-rose-400'],
                  ['Speed', activeVehicle.stats.speed, 'bg-sky-400'],
                  ['Climb Grip', activeVehicle.stats.grip, 'bg-emerald-400'],
                  ['Suspension', activeVehicle.stats.suspension, 'bg-amber-400'],
                ] as const
              ).map(([label, val, barColor]) => (
                <div key={label}>
                  <div className="flex items-center justify-between text-[10px] font-bold text-slate-300 mb-1 tabular-nums">
                    <span>{label}</span>
                    <span>{val}</span>
                  </div>
                  <div className="h-1.5 bg-slate-800 rounded-sm overflow-hidden">
                    <div className={`h-full ${barColor}`} style={{width: `${val}%`}} />
                  </div>
                </div>
              ))}
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 my-auto">
            {UPGRADE_KEYS.map((key) => {
              const meta = UPGRADE_META[key];
              const lvl = levels[key];
              const isMax = lvl >= MAX_UPGRADE_LEVEL;
              const cost = getUpgradeCost(key, lvl);
              const canAfford = !isMax && save.coins >= cost;

              return (
                <div
                  key={key}
                  className="bg-slate-950/75 border border-white/10 rounded-xl p-3 flex flex-col justify-between gap-2"
                >
                  <div>
                    <div className="flex items-center justify-between">
                      <span className="font-bold text-white text-sm">{meta.label}</span>
                      <span className="text-xs font-bold text-amber-300 tabular-nums">
                        Lv {lvl}/{MAX_UPGRADE_LEVEL}
                      </span>
                    </div>
                    <p className="text-xs text-slate-400 mt-0.5">{meta.shortDesc}</p>

                    <div className="grid grid-cols-5 gap-1 mt-2">
                      {[1, 2, 3, 4, 5].map((step) => (
                        <div
                          key={step}
                          className={`h-1.5 rounded-sm ${
                            step <= lvl ? 'bg-amber-400' : 'bg-slate-800'
                          }`}
                        />
                      ))}
                    </div>
                  </div>

                  <button
                    type="button"
                    disabled={isMax || !canAfford}
                    onClick={() => onUpgrade(save.selectedVehicle, key)}
                    className={`w-full py-2 rounded-lg font-bold text-xs tabular-nums transition-colors ${
                      isMax
                        ? 'bg-slate-800 text-emerald-400 cursor-default'
                        : canAfford
                          ? 'bg-amber-400 text-slate-950 hover:bg-amber-300'
                          : 'bg-slate-800 text-slate-500 cursor-not-allowed'
                    }`}
                  >
                    {isMax ? 'Max Level' : `Upgrade · $${cost.toLocaleString()}`}
                  </button>
                </div>
              );
            })}
          </div>
        </div>
      </div>
    </div>
  );
};
