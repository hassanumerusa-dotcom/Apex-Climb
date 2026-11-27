import React, {useEffect, useMemo, useRef, useState} from 'react';
import {ArrowLeft, Check, Lock, Plane, Sparkles, Wrench, Zap} from 'lucide-react';
import {
  ABILITY_BADGE_LABELS,
  getUpgradeCost,
  MAX_UPGRADE_LEVEL,
  UPGRADE_META,
  VEHICLE_CATEGORY_LABELS,
  VEHICLE_ORDER,
  VEHICLES,
} from '../game/data';
import {GameRenderer} from '../game/renderer';
import {
  SaveData,
  UpgradeKey,
  VehicleCategory,
  VehicleConfig,
  VehicleId,
} from '../game/types';

interface GarageModalProps {
  save: SaveData;
  customDriverPhoto?: string | null;
  onSelectVehicle: (id: VehicleId) => void;
  onUnlockVehicle: (id: VehicleId) => void;
  onUpgrade: (vehicleId: VehicleId, key: UpgradeKey) => void;
  onBack: () => void;
  onRaceNow: () => void;
}

const UPGRADE_KEYS: UpgradeKey[] = ['engine', 'suspension', 'tires', 'fuel'];

const CATEGORY_TABS: Array<VehicleCategory | 'all'> = [
  'all',
  'starter',
  'offroad',
  'monster',
  'sports',
  'supercar',
  'unusual',
  'aircraft',
];

const VehicleMiniThumb: React.FC<{v: VehicleConfig}> = ({v}) => {
  const s = v.visualStyle;
  const wheelR =
    s === 'monster' || s === 'monster_6x6' || s === 'monster_shark' || s === 'monster_dozer' || s === 'monster_dragon'
      ? 6.5
      : 5;

  if (s === 'private_jet') {
    return (
      <svg viewBox="0 0 64 32" className="w-12 h-7 shrink-0">
        <path
          d="M5 18 L11 8 L17 8 L22 14 L46 14 L58 17 L48 21 L12 21 Z"
          fill={v.bodyColor}
          stroke={v.accentColor}
          strokeWidth="1.2"
        />
        <line x1="15" y1="18" x2="51" y2="18" stroke={v.secondaryColor} strokeWidth="1.8" />
        <ellipse cx="49" cy="16" rx="4" ry="1.8" fill="#0EA5E9" />
        <path d="M24 19 L39 19 L34 23 L22 23 Z" fill="#CBD5E1" />
        <circle cx="19" cy="24" r="3" fill="#0F172A" stroke={v.accentColor} strokeWidth="1.2" />
        <circle cx="48" cy="24" r="2.7" fill="#0F172A" stroke={v.accentColor} strokeWidth="1.2" />
      </svg>
    );
  }
  if (s === 'ufo') {
    return (
      <svg viewBox="0 0 64 32" className="w-12 h-7 shrink-0">
        <path d="M22 15 A10 8 0 0 1 42 15" fill="#38BDF8" fillOpacity="0.35" stroke={v.accentColor} strokeWidth="1.3" />
        <ellipse cx="32" cy="17" rx="22" ry="6" fill={v.bodyColor} stroke={v.secondaryColor} strokeWidth="1.5" />
        <circle cx="20" cy="17" r="1.6" fill="#FEF08A" />
        <circle cx="32" cy="17" r="1.6" fill="#38BDF8" />
        <circle cx="44" cy="17" r="1.6" fill="#FEF08A" />
      </svg>
    );
  }
  if (s === 'moto') {
    return (
      <svg viewBox="0 0 64 32" className="w-12 h-7 shrink-0">
        <path d="M15 22 L25 14 L39 12 L48 22" stroke={v.bodyColor} strokeWidth="3.2" fill="none" strokeLinecap="round" />
        <path d="M12 13 L42 11" stroke={v.accentColor} strokeWidth="2" />
        <circle cx="15" cy="23" r="5.5" fill="#0F172A" stroke={v.accentColor} strokeWidth="1.5" />
        <circle cx="48" cy="23" r="5.5" fill="#0F172A" stroke={v.accentColor} strokeWidth="1.5" />
      </svg>
    );
  }
  if (s === 'plane_car') {
    return (
      <svg viewBox="0 0 64 32" className="w-12 h-7 shrink-0">
        <path d="M6 19 L14 14 L46 13 L56 17 L48 22 L10 22 Z" fill={v.bodyColor} stroke={v.secondaryColor} strokeWidth="1.3" />
        <rect x="20" y="6" width="24" height="3.5" rx="1.5" fill={v.accentColor} />
        <rect x="56" y="11" width="2.5" height="12" fill="#E2E8F0" />
        <circle cx="18" cy="23" r="4.5" fill="#0F172A" stroke={v.accentColor} strokeWidth="1.4" />
        <circle cx="46" cy="23" r="4.5" fill="#0F172A" stroke={v.accentColor} strokeWidth="1.4" />
      </svg>
    );
  }
  if (s === 'train') {
    return (
      <svg viewBox="0 0 64 32" className="w-12 h-7 shrink-0">
        <rect x="8" y="8" width="14" height="14" rx="1.5" fill={v.bodyColor} stroke={v.accentColor} strokeWidth="1.3" />
        <rect x="22" y="11" width="28" height="11" rx="2" fill={v.bodyColor} stroke={v.accentColor} strokeWidth="1.3" />
        <rect x="40" y="5" width="5" height="6" fill={v.secondaryColor} />
        <circle cx="16" cy="24" r="4.8" fill="#0F172A" stroke={v.accentColor} strokeWidth="1.4" />
        <circle cx="32" cy="24" r="4.8" fill="#0F172A" stroke={v.accentColor} strokeWidth="1.4" />
        <circle cx="46" cy="24" r="4.8" fill="#0F172A" stroke={v.accentColor} strokeWidth="1.4" />
      </svg>
    );
  }
  if (s === 'hyper_wedge' || s === 'proto_lmp' || s === 'cyber') {
    return (
      <svg viewBox="0 0 64 32" className="w-12 h-7 shrink-0">
        <path
          d="M4 21 L7 12 L19 10 L32 9 L46 13 L59 18 L57 22 Z"
          fill={v.bodyColor}
          stroke={v.accentColor}
          strokeWidth="1.4"
        />
        <path d="M5 9 L14 9" stroke={v.accentColor} strokeWidth="2.2" />
        <circle cx="16" cy="23" r="4.8" fill="#09090B" stroke={v.accentColor} strokeWidth="1.5" />
        <circle cx="49" cy="23" r="4.8" fill="#09090B" stroke={v.accentColor} strokeWidth="1.5" />
      </svg>
    );
  }
  if (s === 'crawler') {
    return (
      <svg viewBox="0 0 64 32" className="w-12 h-7 shrink-0">
        <path
          d="M7 18 L12 8 L33 8 L45 12 L56 14 L57 19 Z"
          fill={v.bodyColor}
          stroke={v.accentColor}
          strokeWidth="1.5"
        />
        <line x1="15" y1="8" x2="32" y2="8" stroke={v.accentColor} strokeWidth="2.2" />
        <circle cx="13" cy="23" r="6" fill="#0F172A" stroke={v.accentColor} strokeWidth="1.6" />
        <circle cx="32" cy="23" r="6" fill="#0F172A" stroke={v.accentColor} strokeWidth="1.6" />
        <circle cx="51" cy="23" r="6" fill="#0F172A" stroke={v.accentColor} strokeWidth="1.6" />
      </svg>
    );
  }
  if (v.wheelCount === 3) {
    return (
      <svg viewBox="0 0 64 32" className="w-12 h-7 shrink-0">
        <path
          d="M8 18 L11 9 L31 8 L42 12 L55 14 L56 19 Z"
          fill={v.bodyColor}
          stroke={v.accentColor}
          strokeWidth="1.4"
        />
        <circle cx="14" cy="23" r={wheelR} fill="#0F172A" stroke={v.accentColor} strokeWidth="1.6" />
        <circle cx="32" cy="23" r={wheelR} fill="#0F172A" stroke={v.accentColor} strokeWidth="1.6" />
        <circle cx="50" cy="23" r={wheelR} fill="#0F172A" stroke={v.accentColor} strokeWidth="1.6" />
      </svg>
    );
  }
  return (
    <svg viewBox="0 0 64 32" className="w-12 h-7 shrink-0">
      <path
        d="M8 21 L10 11 L30 9 L40 13 L53 15 L55 21 Z"
        fill={v.bodyColor}
        stroke={v.accentColor}
        strokeWidth="1.4"
      />
      <circle cx="18" cy="23" r={wheelR} fill="#0F172A" stroke={v.accentColor} strokeWidth="1.6" />
      <circle cx="47" cy="23" r={wheelR} fill="#0F172A" stroke={v.accentColor} strokeWidth="1.6" />
    </svg>
  );
};

export const GarageModal: React.FC<GarageModalProps> = ({
  save,
  customDriverPhoto = null,
  onSelectVehicle,
  onUnlockVehicle,
  onUpgrade,
  onBack,
  onRaceNow,
}) => {
  const [categoryFilter, setCategoryFilter] = useState<VehicleCategory | 'all'>('all');
  const [inspectedId, setInspectedId] = useState<VehicleId>(save.selectedVehicle);
  const [previewAbilityFx, setPreviewAbilityFx] = useState<boolean>(false);

  const canvasContainerRef = useRef<HTMLDivElement | null>(null);
  const showcaseCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const rendererRef = useRef<GameRenderer | null>(null);

  const inspectedVehicle = VEHICLES[inspectedId] ?? VEHICLES[save.selectedVehicle];
  const inspectedRef = useRef<VehicleConfig>(inspectedVehicle);
  inspectedRef.current = inspectedVehicle;
  const fxPreviewRef = useRef<boolean>(previewAbilityFx);
  fxPreviewRef.current = previewAbilityFx;

  // Keep inspectedId synced when user switches active vehicle externally
  useEffect(() => {
    setInspectedId(save.selectedVehicle);
  }, [save.selectedVehicle]);

  useEffect(() => {
    if (!rendererRef.current) {
      rendererRef.current = new GameRenderer();
    }
    rendererRef.current.setCustomDriverImage(customDriverPhoto);
  }, [customDriverPhoto]);

  // 60fps Animated Vehicle Showroom Canvas Preview
  useEffect(() => {
    const container = canvasContainerRef.current;
    const canvas = showcaseCanvasRef.current;
    if (!container || !canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    if (!rendererRef.current) {
      rendererRef.current = new GameRenderer();
    }
    rendererRef.current.setCustomDriverImage(customDriverPhoto);

    let width = 320;
    let height = 140;
    let dpr = 1;

    const resize = () => {
      const rect = container.getBoundingClientRect();
      dpr = Math.min(window.devicePixelRatio || 1, 2);
      width = Math.max(120, Math.floor(rect.width));
      height = Math.max(96, Math.floor(rect.height));
      canvas.width = Math.floor(width * dpr);
      canvas.height = Math.floor(height * dpr);
    };

    resize();
    const ro = new ResizeObserver(resize);
    ro.observe(container);

    let rafId = 0;
    const start = performance.now();
    const renderLoop = (now: number) => {
      rafId = window.requestAnimationFrame(renderLoop);
      const timeSec = (now - start) / 1000;
      const r = rendererRef.current;
      if (!r) return;
      ctx.save();
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      r.renderVehicleShowcase(ctx, width, height, inspectedRef.current, timeSec, fxPreviewRef.current);
      ctx.restore();
    };
    rafId = window.requestAnimationFrame(renderLoop);

    return () => {
      window.cancelAnimationFrame(rafId);
      ro.disconnect();
    };
  }, [customDriverPhoto]);

  const filteredVehicles = useMemo(() => {
    if (categoryFilter === 'all') return VEHICLE_ORDER;
    return VEHICLE_ORDER.filter((id) => VEHICLES[id].category === categoryFilter);
  }, [categoryFilter]);

  const isInspectedUnlocked = save.unlockedVehicles.includes(inspectedVehicle.id);
  const isInspectedSelected = save.selectedVehicle === inspectedVehicle.id;
  const canAffordInspected = save.coins >= inspectedVehicle.unlockCost;
  const levels = save.upgrades[inspectedVehicle.id] ?? {
    engine: 1,
    suspension: 1,
    tires: 1,
    fuel: 1,
  };
  const approxTopKmh =
    inspectedVehicle.visualStyle === 'private_jet'
      ? 1680
      : Math.round(inspectedVehicle.maxWheelSpeed * inspectedVehicle.wheelRadius * 3.6 * 0.95);
  const clearanceM = (
    inspectedVehicle.wheelRestY +
    inspectedVehicle.wheelRadius -
    inspectedVehicle.chassisHeight * 0.5
  ).toFixed(2);

  return (
    <div className="absolute inset-0 bg-slate-950/94 flex flex-col p-3.5 sm:p-5 overflow-hidden">
      {/* Header */}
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
            <h2 className="text-lg sm:text-xl font-black text-white leading-tight">
              Garage &amp; Vehicle Showroom
            </h2>
            <p className="text-xs text-slate-400">
              {save.unlockedVehicles.length}/{VEHICLE_ORDER.length} unlocked · Inspect specs,
              special abilities &amp; performance upgrades
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2.5 sm:gap-3">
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

      {/* Category Filter Tabs */}
      <div className="flex items-center gap-1.5 py-2.5 border-b border-white/10 overflow-x-auto shrink-0">
        {CATEGORY_TABS.map((cat) => {
          const active = categoryFilter === cat;
          const count =
            cat === 'all'
              ? VEHICLE_ORDER.length
              : VEHICLE_ORDER.filter((id) => VEHICLES[id].category === cat).length;
          return (
            <button
              key={cat}
              type="button"
              onClick={() => setCategoryFilter(cat)}
              className={`px-3 py-1.5 rounded-lg text-xs font-bold whitespace-nowrap transition-colors shrink-0 ${
                active
                  ? 'bg-amber-400 text-slate-950'
                  : 'bg-slate-900 border border-white/10 text-slate-300 hover:bg-slate-800 hover:text-white'
              }`}
            >
              {cat === 'all' ? VEHICLE_CATEGORY_LABELS.all : `${VEHICLE_CATEGORY_LABELS[cat]} (${count})`}
            </button>
          );
        })}
      </div>

      {/* Landscape Split: Left Fleet Roster, Right Live Showroom + Specs + Ability + Tuning */}
      <div className="flex-1 grid grid-cols-1 md:grid-cols-12 gap-3.5 pt-3 min-h-0 overflow-y-auto md:overflow-hidden">
        {/* Left Roster Column */}
        <div className="md:col-span-5 flex flex-col gap-1.5 md:overflow-y-auto pr-1">
          {filteredVehicles.map((id) => {
            const v = VEHICLES[id];
            const unlocked = save.unlockedVehicles.includes(id);
            const selected = save.selectedVehicle === id;
            const inspected = inspectedId === id;
            const canAfford = save.coins >= v.unlockCost;

            return (
              <div
                key={id}
                onClick={() => {
                  setInspectedId(id);
                  if (unlocked && !selected) {
                    onSelectVehicle(id);
                  }
                }}
                role="button"
                tabIndex={0}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' || e.key === ' ') {
                    e.preventDefault();
                    setInspectedId(id);
                    if (unlocked && !selected) {
                      onSelectVehicle(id);
                    }
                  }
                }}
                className={`cursor-pointer flex items-center justify-between gap-2.5 p-2.5 rounded-xl border transition-colors ${
                  selected
                    ? 'bg-slate-800/95 border-amber-400'
                    : inspected
                      ? 'bg-slate-800/75 border-sky-400'
                      : 'bg-slate-900/80 border-white/10 hover:bg-slate-800/60'
                }`}
              >
                <div className="flex items-center gap-2.5 min-w-0">
                  <div className="w-14 h-10 rounded-lg bg-slate-950/90 border border-white/10 shrink-0 flex items-center justify-center">
                    <VehicleMiniThumb v={v} />
                  </div>
                  <div className="min-w-0">
                    <div className="font-bold text-white text-sm truncate">{v.name}</div>
                    <div className="text-[11px] font-semibold text-slate-400 truncate">
                      {VEHICLE_CATEGORY_LABELS[v.category]} ·{' '}
                      {v.ability ? ABILITY_BADGE_LABELS[v.ability.type] : 'Mach 1.38 Aircraft'}
                    </div>
                  </div>
                </div>

                {unlocked ? (
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      setInspectedId(id);
                      onSelectVehicle(id);
                    }}
                    className={`px-3 py-2 rounded-lg font-bold text-xs whitespace-nowrap shrink-0 flex items-center gap-1 ${
                      selected
                        ? 'bg-amber-400 text-slate-950'
                        : 'bg-slate-700 text-white hover:bg-slate-600'
                    }`}
                  >
                    {selected && <Check className="w-3.5 h-3.5" />}
                    {selected ? 'Equipped' : 'Select'}
                  </button>
                ) : (
                  <button
                    type="button"
                    disabled={!canAfford}
                    onClick={(e) => {
                      e.stopPropagation();
                      setInspectedId(id);
                      onUnlockVehicle(id);
                    }}
                    className={`px-3 py-2 rounded-lg font-bold text-xs whitespace-nowrap shrink-0 flex items-center gap-1 tabular-nums ${
                      canAfford
                        ? 'bg-emerald-500 text-slate-950 hover:bg-emerald-400'
                        : 'bg-slate-800 text-slate-400'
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

        {/* Right Showroom, Specs, Special Ability & Upgrades */}
        <div className="md:col-span-7 bg-slate-900/85 border border-white/10 rounded-xl p-3.5 sm:p-4 flex flex-col gap-3 md:overflow-y-auto">
          {/* Live Animated Vehicle Showroom Canvas */}
          <div className="relative rounded-xl overflow-hidden border border-white/10 bg-slate-950">
            <div ref={canvasContainerRef} className="w-full h-32 sm:h-40">
              <canvas ref={showcaseCanvasRef} className="block w-full h-full" />
            </div>

            <div className="absolute top-2.5 left-3 flex items-center gap-2 pointer-events-none">
              <span className="text-[10px] font-black uppercase tracking-wider text-amber-300 bg-slate-950/80 border border-white/10 px-2 py-1 rounded">
                {VEHICLE_CATEGORY_LABELS[inspectedVehicle.category]} · {inspectedVehicle.driveType}
                {inspectedVehicle.wheelCount === 3 ? ' · 6X6' : ''}
                {inspectedVehicle.canFly ? ' · FULL FLIGHT' : ''}
                {inspectedVehicle.noNitro ? ' · NO NITRO' : ''}
              </span>
            </div>

            <button
              type="button"
              onClick={() => setPreviewAbilityFx((v) => !v)}
              className={`absolute top-2.5 right-2.5 px-2.5 py-1 rounded-lg border text-[11px] font-bold inline-flex items-center gap-1 transition-colors whitespace-nowrap ${
                previewAbilityFx
                  ? 'bg-emerald-400 border-emerald-200 text-slate-950'
                  : 'bg-slate-950/80 border-white/15 text-slate-200 hover:bg-slate-800'
              }`}
            >
              <Sparkles className="w-3 h-3" />
              {inspectedVehicle.canFly
                ? previewAbilityFx
                  ? 'Flight FX On'
                  : 'Preview Flight'
                : previewAbilityFx
                  ? 'FX On'
                  : 'Preview Ability FX'}
            </button>
          </div>

          {/* Vehicle Title + Unlock / Select Action */}
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="min-w-0">
              <h3 className="text-base sm:text-lg font-black text-white leading-tight truncate">
                {inspectedVehicle.name}
              </h3>
              <p className="text-xs text-slate-400 truncate">{inspectedVehicle.tagline}</p>
            </div>

            {isInspectedUnlocked ? (
              <div className="flex items-center gap-2 shrink-0">
                {isInspectedSelected ? (
                  <span className="px-3 py-2 rounded-lg bg-amber-400/15 border border-amber-400/50 text-amber-300 font-black text-xs inline-flex items-center gap-1 whitespace-nowrap">
                    <Check className="w-3.5 h-3.5" />
                    Equipped
                  </span>
                ) : (
                  <button
                    type="button"
                    onClick={() => onSelectVehicle(inspectedVehicle.id)}
                    className="px-4 py-2 rounded-lg bg-amber-400 text-slate-950 font-black text-xs hover:bg-amber-300 whitespace-nowrap"
                  >
                    Equip Vehicle
                  </button>
                )}
              </div>
            ) : (
              <button
                type="button"
                disabled={!canAffordInspected}
                onClick={() => onUnlockVehicle(inspectedVehicle.id)}
                className={`px-4 py-2 rounded-lg font-black text-xs whitespace-nowrap inline-flex items-center gap-1.5 tabular-nums shrink-0 ${
                  canAffordInspected
                    ? 'bg-emerald-500 text-slate-950 hover:bg-emerald-400'
                    : 'bg-slate-800 border border-white/10 text-slate-400 cursor-not-allowed'
                }`}
              >
                <Lock className="w-3.5 h-3.5" />
                {canAffordInspected
                  ? `Unlock · $${inspectedVehicle.unlockCost.toLocaleString()}`
                  : `Need $${(inspectedVehicle.unlockCost - save.coins).toLocaleString()} More`}
              </button>
            )}
          </div>

          {/* Specs Bars + Engineering Telemetry */}
          <div className="bg-slate-950/75 border border-white/10 rounded-xl p-3 space-y-2.5">
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
              {(
                [
                  ['Power', inspectedVehicle.stats.power, 'bg-rose-400'],
                  ['Speed', inspectedVehicle.stats.speed, 'bg-sky-400'],
                  ['Climb Grip', inspectedVehicle.stats.grip, 'bg-emerald-400'],
                  ['Suspension', inspectedVehicle.stats.suspension, 'bg-amber-400'],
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

            <div className="grid grid-cols-4 gap-2 pt-2 border-t border-white/10 text-[11px] tabular-nums">
              <div>
                <div className="text-slate-400 text-[10px] font-semibold">PRICE</div>
                <div className="font-extrabold text-amber-300">
                  {inspectedVehicle.unlockCost === 0
                    ? 'FREE STARTER'
                    : `$${inspectedVehicle.unlockCost.toLocaleString()}`}
                </div>
              </div>
              <div>
                <div className="text-slate-400 text-[10px] font-semibold">TOP SPEED</div>
                <div className="font-extrabold text-white">{approxTopKmh} km/h</div>
              </div>
              <div>
                <div className="text-slate-400 text-[10px] font-semibold">MASS</div>
                <div className="font-extrabold text-white">{inspectedVehicle.mass.toFixed(2)} t</div>
              </div>
              <div>
                <div className="text-slate-400 text-[10px] font-semibold">CLEARANCE</div>
                <div className="font-extrabold text-white">{clearanceM} m</div>
              </div>
            </div>
          </div>

          {/* Dedicated Special Ability Card OR Supersonic Flight Systems Card */}
          {inspectedVehicle.ability ? (
            <div className="bg-emerald-950/35 border border-emerald-400/35 rounded-xl p-3 flex items-start justify-between gap-3">
              <div className="flex items-start gap-2.5 min-w-0">
                <div className="w-8 h-8 rounded-lg bg-emerald-500/20 border border-emerald-400/40 flex items-center justify-center shrink-0 mt-0.5">
                  <Zap className="w-4 h-4 text-emerald-300" />
                </div>
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-xs font-black text-emerald-300 uppercase tracking-wide">
                      Special Ability · {inspectedVehicle.ability.name}
                    </span>
                    <span className="text-[11px] font-bold text-slate-300 tabular-nums">
                      {ABILITY_BADGE_LABELS[inspectedVehicle.ability.type]}
                    </span>
                  </div>
                  <p className="text-xs text-slate-200 mt-0.5 leading-relaxed">
                    {inspectedVehicle.ability.description}
                  </p>
                </div>
              </div>

              <div className="text-right text-[10px] font-bold text-slate-300 tabular-nums shrink-0">
                <div>DUR {inspectedVehicle.ability.durationSec}s</div>
                <div className="text-slate-400">CD {inspectedVehicle.ability.cooldownSec}s</div>
              </div>
            </div>
          ) : inspectedVehicle.canFly ? (
            <div className="bg-sky-950/40 border border-sky-400/35 rounded-xl p-3 flex items-start justify-between gap-3">
              <div className="flex items-start gap-2.5 min-w-0">
                <div className="w-8 h-8 rounded-lg bg-sky-500/20 border border-sky-400/40 flex items-center justify-center shrink-0 mt-0.5">
                  <Plane className="w-4 h-4 text-sky-300" />
                </div>
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-xs font-black text-sky-300 uppercase tracking-wide">
                      Supersonic Aircraft Flight Systems
                    </span>
                    <span className="text-[11px] font-bold text-amber-300 tabular-nums">
                      MACH 1.38 · 1,000m / 3s
                    </span>
                  </div>
                  <p className="text-xs text-slate-200 mt-0.5 leading-relaxed">
                    Full pilot cockpit controls: Throttle Lever (0–100% + Max Afterburner), Climb &amp; Dive Pitch, heading Turn, and retractable landing gear Takeoff/Landing. No Nitro needed.
                  </p>
                </div>
              </div>
            </div>
          ) : null}

          {/* Performance Upgrades Grid */}
          {isInspectedUnlocked ? (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              {UPGRADE_KEYS.map((key) => {
                const meta = UPGRADE_META[key];
                const lvl = levels[key];
                const isMax = lvl >= MAX_UPGRADE_LEVEL;
                const cost = getUpgradeCost(key, lvl);
                const canAfford = !isMax && save.coins >= cost;

                return (
                  <div
                    key={key}
                    className="bg-slate-950/75 border border-white/10 rounded-xl p-2.5 flex flex-col justify-between gap-2"
                  >
                    <div>
                      <div className="flex items-center justify-between">
                        <span className="font-bold text-white text-xs sm:text-sm">{meta.label}</span>
                        <span className="text-xs font-bold text-amber-300 tabular-nums">
                          Lv {lvl}/{MAX_UPGRADE_LEVEL}
                        </span>
                      </div>
                      <p className="text-[11px] text-slate-400 mt-0.5">{meta.shortDesc}</p>

                      <div className="grid grid-cols-5 gap-1 mt-1.5">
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
                      onClick={() => onUpgrade(inspectedVehicle.id, key)}
                      className={`w-full py-1.5 rounded-lg font-bold text-xs tabular-nums transition-colors ${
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
          ) : (
            <div className="bg-slate-950/65 border border-dashed border-white/15 rounded-xl p-3 flex items-center justify-between gap-3">
              <div className="flex items-center gap-2.5 text-xs text-slate-300">
                <Wrench className="w-4 h-4 text-amber-400 shrink-0" />
                <span>
                  Unlock <strong className="text-white">{inspectedVehicle.name}</strong> to tune
                  Engine, Suspension, Tires, and Fuel Tank up to Lv {MAX_UPGRADE_LEVEL}.
                </span>
              </div>
              <span className="text-xs font-black text-amber-300 tabular-nums whitespace-nowrap">
                ${inspectedVehicle.unlockCost.toLocaleString()}
              </span>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
