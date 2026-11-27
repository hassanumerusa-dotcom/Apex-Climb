import {SaveData, TrackId, UpgradeLevels, VehicleId} from './types';

const STORAGE_KEY = 'apex_climb_save_v1';
const DRIVER_STORAGE_KEY = 'apex_climb_driver_v1';

const DEFAULT_UPGRADES: UpgradeLevels = {
  engine: 1,
  suspension: 1,
  tires: 1,
  fuel: 1,
};

export function createDefaultSave(): SaveData {
  return {
    coins: 2000,
    selectedVehicle: 'jeep',
    selectedTrack: 'countryside',
    unlockedVehicles: ['jeep'],
    unlockedTracks: ['countryside', 'desert'],
    upgrades: {
      jeep: {...DEFAULT_UPGRADES},
      bike: {...DEFAULT_UPGRADES},
      monster: {...DEFAULT_UPGRADES},
      buggy: {...DEFAULT_UPGRADES},
      gt_coupe: {...DEFAULT_UPGRADES},
      hyper_wedge: {...DEFAULT_UPGRADES},
      proto_lmp: {...DEFAULT_UPGRADES},
    },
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

    const validTrackIds: TrackId[] = ['countryside', 'desert', 'arctic', 'moon'];
    const rawUnlockedTracks = Array.isArray(parsed.unlockedTracks)
      ? (parsed.unlockedTracks.filter((id): id is TrackId =>
          validTrackIds.includes(id as TrackId)
        ))
      : fallback.unlockedTracks;
    const unlockedTracks = Array.from(
      new Set<TrackId>(['countryside', 'desert', ...rawUnlockedTracks])
    );

    const selectedTrack =
      parsed.selectedTrack && validTrackIds.includes(parsed.selectedTrack as TrackId)
        ? (parsed.selectedTrack as TrackId)
        : fallback.selectedTrack;

    const validVehicleIds: VehicleId[] = [
      'jeep',
      'bike',
      'monster',
      'buggy',
      'gt_coupe',
      'hyper_wedge',
      'proto_lmp',
    ];
    const unlockedVehicles = Array.isArray(parsed.unlockedVehicles)
      ? parsed.unlockedVehicles.filter((id): id is VehicleId =>
          validVehicleIds.includes(id as VehicleId)
        )
      : fallback.unlockedVehicles;
    if (!unlockedVehicles.includes('jeep')) {
      unlockedVehicles.unshift('jeep');
    }

    const selectedVehicle =
      parsed.selectedVehicle && validVehicleIds.includes(parsed.selectedVehicle as VehicleId)
        ? (parsed.selectedVehicle as VehicleId)
        : fallback.selectedVehicle;

    return {
      coins: typeof parsed.coins === 'number' && parsed.coins >= 0 ? parsed.coins : fallback.coins,
      selectedVehicle,
      selectedTrack,
      unlockedVehicles,
      unlockedTracks,
      upgrades: {
        jeep: {...DEFAULT_UPGRADES, ...(parsed.upgrades?.jeep || {})},
        bike: {...DEFAULT_UPGRADES, ...(parsed.upgrades?.bike || {})},
        monster: {...DEFAULT_UPGRADES, ...(parsed.upgrades?.monster || {})},
        buggy: {...DEFAULT_UPGRADES, ...(parsed.upgrades?.buggy || {})},
        gt_coupe: {...DEFAULT_UPGRADES, ...(parsed.upgrades?.gt_coupe || {})},
        hyper_wedge: {...DEFAULT_UPGRADES, ...(parsed.upgrades?.hyper_wedge || {})},
        proto_lmp: {...DEFAULT_UPGRADES, ...(parsed.upgrades?.proto_lmp || {})},
      },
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
