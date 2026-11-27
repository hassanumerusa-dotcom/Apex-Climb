import {useCallback, useEffect, useRef, useState} from 'react';
import {ChangeDriverModal} from './components/ChangeDriverModal';
import {GameActionCallbacks, GameCanvas} from './components/GameCanvas';
import {GameHUD} from './components/GameHUD';
import {GameOverModal} from './components/GameOverModal';
import {GarageModal} from './components/GarageModal';
import {MultiplayerModal} from './components/MultiplayerModal';
import {PauseModal} from './components/PauseModal';
import {SecretVaultModal} from './components/SecretVaultModal';
import {SettingsModal} from './components/SettingsModal';
import {TitleScreen} from './components/TitleScreen';
import {TrackSelectModal} from './components/TrackSelectModal';
import {gameAudio} from './game/audio';
import {
  DEFAULT_VEHICLE_ID,
  getUpgradeCost,
  INITIAL_NITRO_STOCK,
  MAX_NITRO_PER_GAME,
  MAX_UPGRADE_LEVEL,
  NITRO_BOOST_COST,
  TRACKS,
  VEHICLES,
} from './game/data';
import {
  compressDriverPhotoForNetwork,
  getNativeBluetoothStatus,
  isNativeLanAvailable,
  MultiplayerManager,
  MultiplayerSnapshot,
  RemoteCarTracker,
} from './game/multiplayer';
import {
  createDefaultSave,
  loadCustomDriverPhoto,
  loadSaveData,
  persistCustomDriverPhoto,
  persistSaveData,
} from './game/storage';
import {
  GameOverSummary,
  GameScreen,
  HudSnapshot,
  InputState,
  MultiplayerPlayerProfile,
  MultiplayerStatePacket,
  MultiplayerTransportMode,
  SaveData,
  TrackId,
  UpgradeKey,
  VehicleId,
} from './game/types';

export default function App() {
  const [save, setSave] = useState<SaveData>(() => loadSaveData());
  const [customDriverPhoto, setCustomDriverPhoto] = useState<string | null>(() =>
    loadCustomDriverPhoto()
  );
  const [screen, setScreen] = useState<GameScreen>('TITLE_MENU');
  const [runKey, setRunKey] = useState<number>(1);
  const [gameOverSummary, setGameOverSummary] = useState<GameOverSummary | null>(null);
  const [secretVaultOpen, setSecretVaultOpen] = useState<boolean>(false);
  const initialVehicle = VEHICLES[save.selectedVehicle] ?? VEHICLES[DEFAULT_VEHICLE_ID];
  const [hud, setHud] = useState<HudSnapshot>({
    distance: 0,
    bestDistance: save.bestDistances[save.selectedTrack] ?? 0,
    runCoins: 0,
    totalCoins: save.coins,
    fuel: 100,
    rpmRatio: 0.15,
    speedKmh: 0,
    airtimeActive: false,
    flipsInRun: 0,
    lowFuel: false,
    difficultyLevel: 1,
    nitroEnabled: !initialVehicle.noNitro,
    nitroStock: initialVehicle.noNitro ? 0 : INITIAL_NITRO_STOCK,
    nitroUsed: 0,
    nitroMaxPerGame: MAX_NITRO_PER_GAME,
    nitroCollectedTotal: initialVehicle.noNitro ? 0 : INITIAL_NITRO_STOCK,
    nitroCost: NITRO_BOOST_COST,
    nitroActiveRatio: 0,
    nitroRechargeRatio: 1,
    nitroCanRecharge: true,
    nitroBlockedReason: initialVehicle.noNitro
      ? 'no_nitro'
      : save.coins >= NITRO_BOOST_COST
        ? 'ready'
        : 'no_coins',
    abilityName: initialVehicle.ability.name,
    abilityType: initialVehicle.ability.type,
    abilityActiveRatio: 0,
    abilityCooldownRatio: 1,
    abilityReady: true,
    canFly: Boolean(initialVehicle.canFly),
    isFlying: false,
    jetHeading: 1,
    altitudeMeters: 0,
    extraAbilities: (initialVehicle.extraAbilities || []).map((ab) => ({
      name: ab.name,
      type: ab.type,
      activeRatio: 0,
      cooldownRatio: 1,
      ready: true,
    })),
  });

  // Multiplayer state
  const [mpSnap, setMpSnap] = useState<MultiplayerSnapshot>(() => {
    const btStatus = getNativeBluetoothStatus();
    return {
      active: false,
      mode: isNativeLanAvailable() ? 'lan' : 'ws',
      role: null,
      phase: 'IDLE',
      roomCode: '',
      localIp: '',
      localPort: 19842,
      trackId: save.selectedTrack,
      pingMs: null,
      errorMessage: null,
      peerProfile: null,
      discoveredHosts: [],
      countdownSec: null,
      btSupported: btStatus.supported,
      btEnabled: btStatus.enabled,
      btHasPermissions: btStatus.hasPermissions,
      btDeviceName: btStatus.deviceName,
      btDevices: [],
      btDiscovering: false,
      btPairingAddress: null,
    };
  });
  const [countdownActive, setCountdownActive] = useState<boolean>(false);
  const [countdownLabel, setCountdownLabel] = useState<string | null>(null);
  const [localMpFinished, setLocalMpFinished] = useState<boolean>(false);
  const [followRemote, setFollowRemote] = useState<boolean>(false);
  const [remoteSummary, setRemoteSummary] = useState<GameOverSummary | null>(null);
  const [opponentHud, setOpponentHud] = useState<{dist: number; crashed: boolean}>({
    dist: 0,
    crashed: false,
  });

  const inputRef = useRef<InputState>({gas: false, brake: false, ascend: false, descend: false});
  const actionRef = useRef<GameActionCallbacks>({
    triggerNitro: () => {},
    triggerAbility: () => {},
    triggerExtraAbility: () => {},
    toggleFlight: () => {},
  });
  const screenRef = useRef<GameScreen>(screen);
  screenRef.current = screen;
  const selectedVehicleRef = useRef<VehicleId>(save.selectedVehicle);
  selectedVehicleRef.current = save.selectedVehicle;
  const secretVaultOpenRef = useRef<boolean>(secretVaultOpen);
  secretVaultOpenRef.current = secretVaultOpen;

  const mpSnapRef = useRef<MultiplayerSnapshot>(mpSnap);
  mpSnapRef.current = mpSnap;
  const localMpFinishedRef = useRef<boolean>(localMpFinished);
  localMpFinishedRef.current = localMpFinished;

  const remoteTrackerRef = useRef<RemoteCarTracker>(new RemoteCarTracker());
  const mpManagerRef = useRef<MultiplayerManager | null>(null);
  const countdownTimersRef = useRef<number[]>([]);

  const clearCountdownTimers = useCallback(() => {
    countdownTimersRef.current.forEach((id) => window.clearTimeout(id));
    countdownTimersRef.current = [];
  }, []);

  // Build compressed profile for Wi-Fi / Bluetooth sharing
  const buildLocalProfile = useCallback(async (): Promise<MultiplayerPlayerProfile> => {
    const netPhoto = await compressDriverPhotoForNetwork(customDriverPhoto);
    return {
      name: save.playerName || 'Racer',
      vehicleId: save.selectedVehicle,
      upgrades: save.upgrades[save.selectedVehicle],
      driverPhoto: netPhoto,
    };
  }, [customDriverPhoto, save.playerName, save.selectedVehicle, save.upgrades]);

  // Initialize MultiplayerManager once
  useEffect(() => {
    const mgr = new MultiplayerManager({
      onSnapshot: (snap) => {
        setMpSnap(snap);
      },
      onPeerProfile: (profile) => {
        remoteTrackerRef.current.profile = profile;
      },
      onStartCountdown: (_trackId, delayMs) => {
        clearCountdownTimers();
        gameAudio.unlock();
        inputRef.current = {gas: false, brake: false, ascend: false, descend: false};
        setSecretVaultOpen(false);
        remoteTrackerRef.current.reset();
        setGameOverSummary(null);
        setRemoteSummary(null);
        setLocalMpFinished(false);
        setFollowRemote(false);
        setOpponentHud({dist: 0, crashed: false});

        setCountdownActive(true);
        setCountdownLabel('3');
        setRunKey((k) => k + 1);
        setScreen('PLAYING');
        gameAudio.startEngine();
        gameAudio.startMusic();
        gameAudio.playClick();

        const stepMs = Math.max(450, Math.round(delayMs / 3));
        const t1 = window.setTimeout(() => {
          setCountdownLabel('2');
          gameAudio.playClick();
        }, stepMs);
        const t2 = window.setTimeout(() => {
          setCountdownLabel('1');
          gameAudio.playClick();
        }, stepMs * 2);
        const t3 = window.setTimeout(() => {
          setCountdownActive(false);
          setCountdownLabel('GO!');
          gameAudio.playFlip();
          mgr.markRacing();
        }, delayMs);
        const t4 = window.setTimeout(() => {
          setCountdownLabel(null);
        }, delayMs + 650);
        countdownTimersRef.current = [t1, t2, t3, t4];
      },
      onRemoteState: (pkt: MultiplayerStatePacket) => {
        remoteTrackerRef.current.applyPacket(pkt);
      },
      onRemoteFinish: (summary: GameOverSummary) => {
        remoteTrackerRef.current.finishedSummary = summary;
        remoteTrackerRef.current.crashed = true;
        remoteTrackerRef.current.dist = Math.max(remoteTrackerRef.current.dist, summary.distance);
        setRemoteSummary(summary);
        setOpponentHud({dist: summary.distance, crashed: true});
        if (localMpFinishedRef.current && screenRef.current === 'PLAYING') {
          gameAudio.stopEngine();
          gameAudio.stopMusic();
          setScreen('GAME_OVER');
        }
      },
      onRematch: () => {
        clearCountdownTimers();
        inputRef.current = {gas: false, brake: false, ascend: false, descend: false};
        setSecretVaultOpen(false);
        gameAudio.stopEngine();
        gameAudio.stopMusic();
        setCountdownActive(false);
        setCountdownLabel(null);
        setLocalMpFinished(false);
        setFollowRemote(false);
        setGameOverSummary(null);
        setRemoteSummary(null);
        setScreen('MULTIPLAYER_LOBBY');
      },
    });

    mpManagerRef.current = mgr;
    return () => {
      clearCountdownTimers();
      mgr.disconnect(false);
      mpManagerRef.current = null;
    };
  }, [clearCountdownTimers]);

  // Sync audio state & save persistence
  useEffect(() => {
    gameAudio.setSettings(save.muted, save.musicEnabled);
    persistSaveData(save);
  }, [save]);

  // Keep peer updated if player changes vehicle/name/photo while in lobby
  useEffect(() => {
    const mgr = mpManagerRef.current;
    if (!mgr || mpSnap.phase !== 'LOBBY_READY') return;
    void buildLocalProfile().then((prof) => {
      mgr.updateLocalProfile(prof);
    });
  }, [buildLocalProfile, mpSnap.phase]);

  const handleSaveDriver = useCallback((dataUrl: string | null) => {
    gameAudio.playClick();
    setCustomDriverPhoto(dataUrl);
    persistCustomDriverPhoto(dataUrl);
    if (dataUrl) {
      setScreen('TITLE_MENU');
    }
  }, []);

  const handleSpendBankCoins = useCallback((amount: number) => {
    if (amount <= 0) return;
    setSave((prev) => ({
      ...prev,
      coins: Math.max(0, prev.coins - amount),
    }));
  }, []);

  const handleClaimVaultCoins = useCallback((amount: number) => {
    if (amount <= 0) return;
    gameAudio.playUpgrade();
    setSave((prev) => ({
      ...prev,
      coins: prev.coins + amount,
    }));
  }, []);

  const startRace = useCallback(() => {
    gameAudio.unlock();
    gameAudio.playClick();
    clearCountdownTimers();
    mpManagerRef.current?.disconnect();
    inputRef.current = {gas: false, brake: false, ascend: false, descend: false};
    setSecretVaultOpen(false);
    setCountdownActive(false);
    setCountdownLabel(null);
    setLocalMpFinished(false);
    setFollowRemote(false);
    setGameOverSummary(null);
    setRemoteSummary(null);
    setRunKey((k) => k + 1);
    setScreen('PLAYING');
    gameAudio.startEngine();
    gameAudio.startMusic();
  }, [clearCountdownTimers]);

  const pauseRace = useCallback(() => {
    if (screenRef.current !== 'PLAYING') return;
    inputRef.current = {gas: false, brake: false, ascend: false, descend: false};
    if (!mpSnapRef.current.active) {
      gameAudio.stopEngine();
      gameAudio.stopMusic();
    }
    setScreen('PAUSED');
  }, []);

  const resumeRace = useCallback(() => {
    gameAudio.unlock();
    gameAudio.playClick();
    inputRef.current = {gas: false, brake: false, ascend: false, descend: false};
    setScreen('PLAYING');
    gameAudio.startEngine();
    gameAudio.startMusic();
  }, []);

  const exitToMenu = useCallback(() => {
    gameAudio.playClick();
    clearCountdownTimers();
    mpManagerRef.current?.disconnect();
    inputRef.current = {gas: false, brake: false, ascend: false, descend: false};
    setSecretVaultOpen(false);
    gameAudio.stopEngine();
    gameAudio.stopMusic();
    setCountdownActive(false);
    setCountdownLabel(null);
    setLocalMpFinished(false);
    setFollowRemote(false);
    setGameOverSummary(null);
    setRemoteSummary(null);
    setRunKey((k) => k + 1);
    setScreen('TITLE_MENU');
  }, [clearCountdownTimers]);

  const handleGameOver = useCallback((summary: GameOverSummary) => {
    inputRef.current = {gas: false, brake: false, ascend: false, descend: false};
    setSecretVaultOpen(false);
    setGameOverSummary(summary);
    setSave((prev) => {
      const trackKey = mpSnapRef.current.active ? mpSnapRef.current.trackId : prev.selectedTrack;
      const prevBest = prev.bestDistances[trackKey] ?? 0;
      return {
        ...prev,
        coins: prev.coins + summary.runCoins,
        bestDistances: {
          ...prev.bestDistances,
          [trackKey]: Math.max(prevBest, summary.distance),
        },
      };
    });

    if (mpSnapRef.current.active) {
      mpManagerRef.current?.sendFinish(summary);
      setLocalMpFinished(true);
      const tracker = remoteTrackerRef.current;
      if (tracker.crashed || tracker.finishedSummary) {
        gameAudio.stopEngine();
        gameAudio.stopMusic();
        setScreen('GAME_OVER');
      } else {
        // Keep watching opponent live while local player waits!
        gameAudio.stopEngine();
        setFollowRemote(true);
      }
      return;
    }

    gameAudio.stopEngine();
    gameAudio.stopMusic();
    setScreen('GAME_OVER');
  }, []);

  const handleHudUpdate = useCallback((snapshot: HudSnapshot) => {
    setHud(snapshot);
    if (mpSnapRef.current.active) {
      const tracker = remoteTrackerRef.current;
      setOpponentHud({
        dist: tracker.dist,
        crashed: tracker.crashed,
      });
    }
  }, []);

  const handleEmitMpState = useCallback(
    (pkt: Omit<MultiplayerStatePacket, 'type' | 'seq' | 't'>) => {
      mpManagerRef.current?.sendState(pkt);
    },
    []
  );

  // Keyboard controls + Nitro / Ability / Private Jet Flight controls + blur safety
  useEffect(() => {
    const isJetEquipped = () => Boolean(VEHICLES[selectedVehicleRef.current]?.canFly);

    const onKeyDown = (e: KeyboardEvent) => {
      if (secretVaultOpenRef.current) {
        if (e.key === 'Escape') {
          e.preventDefault();
          setSecretVaultOpen(false);
        }
        return;
      }

      if (e.key === 'ArrowRight' || e.key === 'd' || e.key === 'D') {
        inputRef.current.gas = true;
      } else if (e.key === 'ArrowLeft' || e.key === 'a' || e.key === 'A') {
        inputRef.current.brake = true;
      } else if (e.key === 'ArrowUp' || e.key === 'w' || e.key === 'W') {
        if (screenRef.current === 'PLAYING') {
          e.preventDefault();
          if (isJetEquipped()) {
            inputRef.current.ascend = true;
          } else if (!e.repeat) {
            actionRef.current.triggerAbility();
          }
        }
      } else if (e.key === 'ArrowDown' || e.key === 's' || e.key === 'S') {
        if (screenRef.current === 'PLAYING' && isJetEquipped()) {
          e.preventDefault();
          inputRef.current.descend = true;
        }
      } else if (e.key === 'f' || e.key === 'F') {
        if (!e.repeat && screenRef.current === 'PLAYING') {
          e.preventDefault();
          actionRef.current.toggleFlight();
        }
      } else if (e.key === 'n' || e.key === 'N' || e.key === 'Shift') {
        if (!e.repeat && screenRef.current === 'PLAYING') {
          e.preventDefault();
          actionRef.current.triggerNitro();
        }
      } else if (e.key === 'e' || e.key === 'E') {
        if (!e.repeat && screenRef.current === 'PLAYING') {
          e.preventDefault();
          actionRef.current.triggerAbility();
        }
      } else if (e.key === '1' || e.key === 'q' || e.key === 'Q') {
        if (!e.repeat && screenRef.current === 'PLAYING') {
          e.preventDefault();
          actionRef.current.triggerExtraAbility(0);
        }
      } else if (e.key === '2' || e.key === 'r' || e.key === 'R') {
        if (!e.repeat && screenRef.current === 'PLAYING') {
          e.preventDefault();
          actionRef.current.triggerExtraAbility(1);
        }
      } else if (e.key === 'Escape' || e.key === 'p' || e.key === 'P') {
        if (screenRef.current === 'PLAYING') {
          pauseRace();
        } else if (screenRef.current === 'PAUSED') {
          resumeRace();
        }
      } else if (e.key === 'Enter' || e.key === ' ') {
        if (e.key === ' ' && screenRef.current === 'PLAYING') {
          if (!e.repeat) {
            e.preventDefault();
            if (isJetEquipped()) {
              actionRef.current.toggleFlight();
            } else {
              actionRef.current.triggerNitro();
            }
          }
        } else if (
          !mpSnapRef.current.active &&
          (screenRef.current === 'TITLE_MENU' || screenRef.current === 'GAME_OVER')
        ) {
          e.preventDefault();
          startRace();
        }
      }
    };

    const onKeyUp = (e: KeyboardEvent) => {
      if (e.key === 'ArrowRight' || e.key === 'd' || e.key === 'D') {
        inputRef.current.gas = false;
      } else if (e.key === 'ArrowLeft' || e.key === 'a' || e.key === 'A') {
        inputRef.current.brake = false;
      } else if (e.key === 'ArrowUp' || e.key === 'w' || e.key === 'W') {
        inputRef.current.ascend = false;
      } else if (e.key === 'ArrowDown' || e.key === 's' || e.key === 'S') {
        inputRef.current.descend = false;
      }
    };

    const onBlur = () => {
      inputRef.current.gas = false;
      inputRef.current.brake = false;
      inputRef.current.ascend = false;
      inputRef.current.descend = false;
    };

    const onVisibilityChange = () => {
      if (document.hidden) {
        onBlur();
        if (screenRef.current === 'PLAYING' && !mpSnapRef.current.active) {
          pauseRace();
        }
      }
    };

    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    window.addEventListener('blur', onBlur);
    document.addEventListener('visibilitychange', onVisibilityChange);

    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
      window.removeEventListener('blur', onBlur);
      document.removeEventListener('visibilitychange', onVisibilityChange);
      gameAudio.stopEngine();
      gameAudio.stopMusic();
    };
  }, [pauseRace, resumeRace, startRace]);

  // Garage / Stage / Settings mutations
  const toggleMute = () => {
    gameAudio.unlock();
    setSave((prev) => {
      const nextMuted = !prev.muted;
      if (!nextMuted && screenRef.current === 'PLAYING') {
        gameAudio.setSettings(false, prev.musicEnabled);
        gameAudio.startEngine();
        if (prev.musicEnabled) gameAudio.startMusic();
      }
      return {...prev, muted: nextMuted};
    });
  };

  const toggleMusic = () => {
    gameAudio.unlock();
    setSave((prev) => {
      const nextMusic = !prev.musicEnabled;
      gameAudio.setSettings(prev.muted, nextMusic);
      if (nextMusic && !prev.muted && screenRef.current === 'PLAYING') {
        gameAudio.startMusic();
      }
      return {...prev, musicEnabled: nextMusic};
    });
  };

  const toggleControlHints = () => {
    gameAudio.playClick();
    setSave((prev) => ({...prev, showControlHints: !prev.showControlHints}));
  };

  const resetProgress = () => {
    gameAudio.playClick();
    const fresh = createDefaultSave();
    setSave((prev) => ({
      ...fresh,
      muted: prev.muted,
      musicEnabled: prev.musicEnabled,
      showControlHints: prev.showControlHints,
      playerName: prev.playerName,
    }));
  };

  const selectVehicle = (id: VehicleId) => {
    gameAudio.playClick();
    setSave((prev) => ({...prev, selectedVehicle: id}));
  };

  const unlockVehicle = (id: VehicleId) => {
    const cost = VEHICLES[id].unlockCost;
    setSave((prev) => {
      if (prev.unlockedVehicles.includes(id) || prev.coins < cost) return prev;
      gameAudio.playUpgrade();
      return {
        ...prev,
        coins: prev.coins - cost,
        unlockedVehicles: [...prev.unlockedVehicles, id],
        selectedVehicle: id,
      };
    });
  };

  const upgradeVehicle = (vehicleId: VehicleId, key: UpgradeKey) => {
    setSave((prev) => {
      const curLvl = prev.upgrades[vehicleId][key];
      if (curLvl >= MAX_UPGRADE_LEVEL) return prev;
      const cost = getUpgradeCost(key, curLvl);
      if (prev.coins < cost) return prev;
      gameAudio.playUpgrade();
      return {
        ...prev,
        coins: prev.coins - cost,
        upgrades: {
          ...prev.upgrades,
          [vehicleId]: {
            ...prev.upgrades[vehicleId],
            [key]: curLvl + 1,
          },
        },
      };
    });
  };

  const selectTrack = (id: TrackId) => {
    gameAudio.playClick();
    setSave((prev) => ({...prev, selectedTrack: id}));
  };

  const unlockTrack = (id: TrackId) => {
    const cost = TRACKS[id].unlockCost;
    setSave((prev) => {
      if (prev.unlockedTracks.includes(id) || prev.coins < cost) return prev;
      gameAudio.playUpgrade();
      return {
        ...prev,
        coins: prev.coins - cost,
        unlockedTracks: [...prev.unlockedTracks, id],
        selectedTrack: id,
      };
    });
  };

  // Multiplayer callbacks
  const handleHostMpGame = useCallback(
    async (trackId: TrackId) => {
      gameAudio.unlock();
      gameAudio.playClick();
      const profile = await buildLocalProfile();
      mpManagerRef.current?.hostGame(profile, trackId);
    },
    [buildLocalProfile]
  );

  const handleJoinMpGame = useCallback(
    async (target: {code?: string; ip?: string; port?: number; address?: string}) => {
      gameAudio.unlock();
      gameAudio.playClick();
      const profile = await buildLocalProfile();
      mpManagerRef.current?.joinGame(profile, target);
    },
    [buildLocalProfile]
  );

  const handleRematch = useCallback(() => {
    gameAudio.playClick();
    clearCountdownTimers();
    gameAudio.stopEngine();
    gameAudio.stopMusic();
    setLocalMpFinished(false);
    setFollowRemote(false);
    setGameOverSummary(null);
    setRemoteSummary(null);
    mpManagerRef.current?.sendRematch();
    setScreen('MULTIPLAYER_LOBBY');
  }, [clearCountdownTimers]);

  const activeTrackId = mpSnap.active ? mpSnap.trackId : save.selectedTrack;

  return (
    <main className="relative w-screen h-screen overflow-hidden bg-slate-950 select-none">
      {/* Live 60 FPS Canvas Playfield */}
      <GameCanvas
        screen={screen}
        runKey={runKey}
        vehicleId={save.selectedVehicle}
        trackId={activeTrackId}
        upgrades={save.upgrades[save.selectedVehicle]}
        bestDistance={save.bestDistances[activeTrackId] ?? 0}
        totalCoins={save.coins}
        customDriverPhoto={customDriverPhoto}
        pausedExternal={secretVaultOpen}
        inputRef={inputRef}
        actionRef={actionRef}
        isMultiplayer={mpSnap.active}
        countdownActive={countdownActive}
        remoteTrackerRef={remoteTrackerRef}
        remoteDriverPhoto={mpSnap.peerProfile?.driverPhoto ?? null}
        followRemote={followRemote}
        onEmitMultiplayerState={handleEmitMpState}
        onSpendBankCoins={handleSpendBankCoins}
        onOpenSecretVault={() => {
          inputRef.current = {gas: false, brake: false, ascend: false, descend: false};
          setSecretVaultOpen(true);
        }}
        onHudUpdate={handleHudUpdate}
        onGameOver={handleGameOver}
      />

      {screen === 'TITLE_MENU' && (
        <TitleScreen
          save={save}
          customDriverPhoto={customDriverPhoto}
          onStartRace={startRace}
          onOpenMultiplayer={() => {
            gameAudio.unlock();
            gameAudio.playClick();
            setScreen('MULTIPLAYER_LOBBY');
          }}
          onOpenChangeDriver={() => {
            gameAudio.unlock();
            gameAudio.playClick();
            setScreen('CHANGE_DRIVER');
          }}
          onOpenStages={() => {
            gameAudio.unlock();
            gameAudio.playClick();
            setScreen('STAGE_SELECT');
          }}
          onOpenGarage={() => {
            gameAudio.unlock();
            gameAudio.playClick();
            setScreen('GARAGE');
          }}
          onOpenSettings={() => {
            gameAudio.unlock();
            gameAudio.playClick();
            setScreen('SETTINGS');
          }}
          onToggleMute={toggleMute}
        />
      )}

      {screen === 'MULTIPLAYER_LOBBY' && (
        <MultiplayerModal
          save={save}
          customDriverPhoto={customDriverPhoto}
          mp={mpSnap}
          onUpdatePlayerName={(name) => {
            setSave((prev) => ({...prev, playerName: name}));
          }}
          onSelectMode={(mode: MultiplayerTransportMode) => {
            gameAudio.playClick();
            mpManagerRef.current?.setMode(mode);
          }}
          onHostGame={handleHostMpGame}
          onJoinGame={handleJoinMpGame}
          onChangeHostTrack={(tid) => {
            gameAudio.playClick();
            mpManagerRef.current?.setHostTrack(tid);
          }}
          onStartMatch={() => {
            gameAudio.unlock();
            gameAudio.playClick();
            mpManagerRef.current?.startRace();
          }}
          onDisconnect={() => {
            gameAudio.playClick();
            mpManagerRef.current?.disconnect();
          }}
          onStartDiscovery={() => {
            mpManagerRef.current?.startDiscovery();
          }}
          onStopDiscovery={() => {
            mpManagerRef.current?.stopDiscovery();
          }}
          onRequestBtPermissions={() => {
            gameAudio.playClick();
            mpManagerRef.current?.requestBluetoothPermissions();
          }}
          onEnableBluetooth={() => {
            gameAudio.playClick();
            mpManagerRef.current?.enableBluetooth();
          }}
          onRequestBtDiscoverable={() => {
            gameAudio.playClick();
            mpManagerRef.current?.requestBluetoothDiscoverable();
          }}
          onPairBtDevice={(address) => {
            gameAudio.playClick();
            mpManagerRef.current?.pairBluetoothDevice(address);
          }}
          onBack={() => {
            gameAudio.playClick();
            mpManagerRef.current?.disconnect();
            setScreen('TITLE_MENU');
          }}
        />
      )}

      {screen === 'CHANGE_DRIVER' && (
        <ChangeDriverModal
          currentPhoto={customDriverPhoto}
          onSaveDriver={handleSaveDriver}
          onBack={() => {
            gameAudio.playClick();
            setScreen('TITLE_MENU');
          }}
        />
      )}

      {screen === 'GARAGE' && (
        <GarageModal
          save={save}
          customDriverPhoto={customDriverPhoto}
          onSelectVehicle={selectVehicle}
          onUnlockVehicle={unlockVehicle}
          onUpgrade={upgradeVehicle}
          onBack={() => {
            gameAudio.playClick();
            setScreen('TITLE_MENU');
          }}
          onRaceNow={startRace}
        />
      )}

      {screen === 'STAGE_SELECT' && (
        <TrackSelectModal
          save={save}
          onSelectTrack={selectTrack}
          onUnlockTrack={unlockTrack}
          onBack={() => {
            gameAudio.playClick();
            setScreen('TITLE_MENU');
          }}
          onRaceNow={startRace}
        />
      )}

      {screen === 'SETTINGS' && (
        <SettingsModal
          save={save}
          hasCustomDriver={Boolean(customDriverPhoto)}
          onToggleMute={toggleMute}
          onToggleMusic={toggleMusic}
          onToggleControlHints={toggleControlHints}
          onResetProgress={resetProgress}
          onBack={() => {
            gameAudio.playClick();
            setScreen('TITLE_MENU');
          }}
        />
      )}

      {(screen === 'PLAYING' || screen === 'PAUSED') && (
        <GameHUD
          hud={hud}
          muted={save.muted}
          musicEnabled={save.musicEnabled}
          showControlHints={save.showControlHints}
          inputRef={inputRef}
          multiplayerHud={
            mpSnap.active
              ? {
                  transportMode: mpSnap.mode,
                  opponentName: mpSnap.peerProfile?.name || 'Player 2',
                  opponentDist: opponentHud.dist,
                  opponentCrashed: opponentHud.crashed,
                  pingMs: mpSnap.pingMs,
                  countdownLabel,
                  localFinished: localMpFinished,
                  followRemote,
                  onToggleFollowRemote: () => {
                    gameAudio.playClick();
                    setFollowRemote((f) => !f);
                  },
                  onOpenResults: () => {
                    gameAudio.playClick();
                    gameAudio.stopEngine();
                    gameAudio.stopMusic();
                    setScreen('GAME_OVER');
                  },
                }
              : null
          }
          onPause={pauseRace}
          onToggleMute={toggleMute}
          onToggleMusic={toggleMusic}
          onTriggerNitro={() => actionRef.current.triggerNitro()}
          onTriggerAbility={() => actionRef.current.triggerAbility()}
          onTriggerExtraAbility={(idx) => actionRef.current.triggerExtraAbility(idx)}
          onToggleFlight={() => actionRef.current.toggleFlight()}
        />
      )}

      {secretVaultOpen && screen === 'PLAYING' && !mpSnap.active && (
        <SecretVaultModal
          currentCoins={save.coins + hud.runCoins}
          onClaimCoins={handleClaimVaultCoins}
          onClose={() => {
            gameAudio.playClick();
            setSecretVaultOpen(false);
          }}
        />
      )}

      {screen === 'PAUSED' && (
        <PauseModal
          isMultiplayer={mpSnap.active}
          transportMode={mpSnap.mode}
          onResume={resumeRace}
          onRestart={startRace}
          onExitMenu={exitToMenu}
        />
      )}

      {screen === 'GAME_OVER' && gameOverSummary && (
        <GameOverModal
          summary={gameOverSummary}
          totalCoins={save.coins}
          customDriverPhoto={customDriverPhoto}
          multiplayerResult={
            mpSnap.active
              ? {
                  transportMode: mpSnap.mode,
                  localName: save.playerName || 'You',
                  opponentName: mpSnap.peerProfile?.name || 'Player 2',
                  opponentPhoto: mpSnap.peerProfile?.driverPhoto ?? null,
                  opponentDist: opponentHud.dist,
                  opponentCrashed: opponentHud.crashed,
                  opponentSummary: remoteSummary,
                  onRematch: handleRematch,
                }
              : null
          }
          onPlayAgain={startRace}
          onOpenGarage={() => {
            gameAudio.playClick();
            setScreen('GARAGE');
          }}
          onExitMenu={exitToMenu}
        />
      )}
    </main>
  );
}
