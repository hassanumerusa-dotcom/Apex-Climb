import {DEFAULT_VEHICLE_ID, TRACK_ORDER, VEHICLE_ORDER} from './data';
import {SaveData, TrackId, UpgradeLevels, VehicleId} from './types';

const STORAGE_KEY = 'apex_climb_save_v1';
const DRIVER_STORAGE_KEY = 'apex_climb_driver_v1';
const CURRENT_SAVE_VERSION = 2;

const DEFAULT_UPGRADES: UpgradeLevels = {
  engine: 1,
  suspension: 1,
  tires: 1,
  fuel: 1,
};

function createAllUpgrades(
  existing?: Partial<Record<VehicleId, Partial<UpgradeLevels>>>
): Record<VehicleId, UpgradeLevels> {
  const result = {} as Record<VehicleId, UpgradeLevels>;
  for (const id of VEHICLE_ORDER) {
    result[id] = {...DEFAULT_UPGRADES, ...(existing?.[id] || {})};
  }
  return result;
}

export function createDefaultSave(): SaveData {
  return {
    saveVersion: CURRENT_SAVE_VERSION,
    coins: 2000,
    selectedVehicle: DEFAULT_VEHICLE_ID,
    selectedTrack: 'countryside',
    unlockedVehicles: [DEFAULT_VEHICLE_ID],
    unlockedTracks: ['countryside', 'desert'],
    upgrades: createAllUpgrades(),
    bestDistances: {
      countryside: 0,
      desert: 0,
      arctic: 0,
      moon: 0,
    },
    muted: false,
    musicEnabled: true,
    showControlHints: true,
    botMode: false,
    playerName: 'Racer',
  };
}

export function loadSaveData(): SaveData {
  const fallback = createDefaultSave();
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return fallback;
    const parsed = JSON.parse(raw) as Partial<SaveData>;

    const validTrackIds: TrackId[] = TRACK_ORDER;
    const rawUnlockedTracks = Array.isArray(parsed.unlockedTracks)
      ? parsed.unlockedTracks.filter((id): id is TrackId => validTrackIds.includes(id as TrackId))
      : fallback.unlockedTracks;
    const unlockedTracks = Array.from(
      new Set<TrackId>(['countryside', 'desert', ...rawUnlockedTracks])
    );

    const selectedTrack =
      parsed.selectedTrack && validTrackIds.includes(parsed.selectedTrack as TrackId)
        ? (parsed.selectedTrack as TrackId)
        : fallback.selectedTrack;

    const validVehicleIds = new Set<VehicleId>(VEHICLE_ORDER);
    const rawUnlockedVehicles = Array.isArray(parsed.unlockedVehicles)
      ? parsed.unlockedVehicles.filter((id): id is VehicleId =>
          validVehicleIds.has(id as VehicleId)
        )
      : [...fallback.unlockedVehicles];

    if (!rawUnlockedVehicles.includes(DEFAULT_VEHICLE_ID)) {
      rawUnlockedVehicles.unshift(DEFAULT_VEHICLE_ID);
    }

    const isLegacySave = !parsed.saveVersion || parsed.saveVersion < CURRENT_SAVE_VERSION;
    let selectedVehicle: VehicleId =
      parsed.selectedVehicle && validVehicleIds.has(parsed.selectedVehicle as VehicleId)
        ? (parsed.selectedVehicle as VehicleId)
        : DEFAULT_VEHICLE_ID;

    // Migrate pre-v2 saves from the old default 'jeep' onto the new starter 'ridge_hatch'
    if (isLegacySave && selectedVehicle === 'jeep') {
      selectedVehicle = DEFAULT_VEHICLE_ID;
    }

    return {
      saveVersion: CURRENT_SAVE_VERSION,
      coins: typeof parsed.coins === 'number' && parsed.coins >= 0 ? parsed.coins : fallback.coins,
      selectedVehicle,
      selectedTrack,
      unlockedVehicles: Array.from(new Set<VehicleId>(rawUnlockedVehicles)),
      unlockedTracks,
      upgrades: createAllUpgrades(parsed.upgrades),
      bestDistances: {
        countryside: parsed.bestDistances?.countryside ?? 0,
        desert: parsed.bestDistances?.desert ?? 0,
        arctic: parsed.bestDistances?.arctic ?? 0,
        moon: parsed.bestDistances?.moon ?? 0,
      },
      muted: Boolean(parsed.muted),
      musicEnabled: parsed.musicEnabled !== undefined ? Boolean(parsed.musicEnabled) : true,
      showControlHints:
        parsed.showControlHints !== undefined ? Boolean(parsed.showControlHints) : true,
      botMode: Boolean(parsed.botMode),
      playerName:
        typeof parsed.playerName === 'string' && parsed.playerName.trim().length > 0
          ? parsed.playerName.trim().slice(0, 16)
          : fallback.playerName,
    };
  } catch {
    return fallback;
  }
}

export function persistSaveData(data: SaveData): void {
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(data));
  } catch {
    // Ignore storage quota errors in restricted WebViews
  }
}

export function loadCustomDriverPhoto(): string | null {
  try {
    const val = window.localStorage.getItem(DRIVER_STORAGE_KEY);
    if (val && val.startsWith('data:image/')) {
      return val;
    }
    return null;
  } catch {
    return null;
  }
}

export function persistCustomDriverPhoto(dataUrl: string | null): void {
  try {
    if (!dataUrl) {
      window.localStorage.removeItem(DRIVER_STORAGE_KEY);
    } else {
      window.localStorage.setItem(DRIVER_STORAGE_KEY, dataUrl);
    }
  } catch {
    // Ignore storage quota errors in restricted WebViews
  }
}
