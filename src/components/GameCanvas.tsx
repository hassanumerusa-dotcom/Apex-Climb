import React, {useEffect, useRef} from 'react';
import {gameAudio} from '../game/audio';
import {DEFAULT_VEHICLE_ID, TRACKS, VEHICLES} from '../game/data';
import {RemoteCarTracker} from '../game/multiplayer';
import {GameSimulation} from '../game/physics';
import {GameRenderer} from '../game/renderer';
import {
  GameOverSummary,
  GameScreen,
  HudSnapshot,
  InputState,
  MultiplayerStatePacket,
  TrackId,
  UpgradeLevels,
  VehicleId,
} from '../game/types';

export interface GameActionCallbacks {
  triggerNitro: () => void;
  triggerAbility: () => void;
  toggleFlight: () => void;
  turnJet: () => void;
  setJetThrottle: (value: number) => void;
}

interface GameCanvasProps {
  screen: GameScreen;
  runKey: number;
  vehicleId: VehicleId;
  trackId: TrackId;
  upgrades: UpgradeLevels;
  bestDistance: number;
  totalCoins: number;
  customDriverPhoto: string | null;
  pausedExternal?: boolean;
  inputRef: React.MutableRefObject<InputState>;
  actionRef?: React.MutableRefObject<GameActionCallbacks>;
  // Multiplayer props
  isMultiplayer?: boolean;
  countdownActive?: boolean;
  remoteTrackerRef?: React.MutableRefObject<RemoteCarTracker>;
  remoteDriverPhoto?: string | null;
  followRemote?: boolean;
  onEmitMultiplayerState?: (pkt: Omit<MultiplayerStatePacket, 'type' | 'seq' | 't'>) => void;
  onSpendBankCoins?: (amount: number) => void;
  onOpenSecretVault?: () => void;
  onHudUpdate: (hud: HudSnapshot) => void;
  onGameOver: (summary: GameOverSummary) => void;
}

export const GameCanvas: React.FC<GameCanvasProps> = ({
  screen,
  runKey,
  vehicleId,
  trackId,
  upgrades,
  bestDistance,
  totalCoins,
  customDriverPhoto,
  pausedExternal = false,
  inputRef,
  actionRef,
  isMultiplayer = false,
  countdownActive = false,
  remoteTrackerRef,
  remoteDriverPhoto = null,
  followRemote = false,
  onEmitMultiplayerState,
  onSpendBankCoins,
  onOpenSecretVault,
  onHudUpdate,
  onGameOver,
}) => {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const simRef = useRef<GameSimulation | null>(null);
  const rendererRef = useRef<GameRenderer | null>(null);
  const screenRef = useRef<GameScreen>(screen);
  const totalCoinsRef = useRef<number>(totalCoins);
  const pausedExternalRef = useRef<boolean>(pausedExternal);
  const gameOverFiredRef = useRef<boolean>(false);

  const isMultiplayerRef = useRef<boolean>(isMultiplayer);
  const countdownActiveRef = useRef<boolean>(countdownActive);
  const followRemoteRef = useRef<boolean>(followRemote);
  const emitMpRef = useRef(onEmitMultiplayerState);
  const spendBankCoinsRef = useRef(onSpendBankCoins);
  const openSecretVaultRef = useRef(onOpenSecretVault);
  const hudUpdateRef = useRef(onHudUpdate);

  screenRef.current = screen;
  totalCoinsRef.current = totalCoins;
  pausedExternalRef.current = pausedExternal;
  isMultiplayerRef.current = isMultiplayer;
  countdownActiveRef.current = countdownActive;
  followRemoteRef.current = followRemote;
  emitMpRef.current = onEmitMultiplayerState;
  spendBankCoinsRef.current = onSpendBankCoins;
  openSecretVaultRef.current = onOpenSecretVault;
  hudUpdateRef.current = onHudUpdate;

  // Bind instantaneous Nitro Boost, Special Abilities, and Flight toggles without React re-render lag
  useEffect(() => {
    if (!actionRef) return;
    actionRef.current = {
      triggerNitro: () => {
        const sim = simRef.current;
        if (
          !sim ||
          countdownActiveRef.current ||
          pausedExternalRef.current ||
          screenRef.current !== 'PLAYING'
        ) {
          return;
        }
        const res = sim.triggerNitro(totalCoinsRef.current);
        if (res.activated) {
          if (res.bankDeducted > 0) {
            spendBankCoinsRef.current?.(res.bankDeducted);
          }
          const remainingBank = Math.max(0, totalCoinsRef.current - res.bankDeducted);
          hudUpdateRef.current(sim.getHudSnapshot(remainingBank + sim.runCoins));
        }
      },
      triggerAbility: () => {
        const sim = simRef.current;
        if (
          !sim ||
          countdownActiveRef.current ||
          pausedExternalRef.current ||
          screenRef.current !== 'PLAYING'
        ) {
          return;
        }
        if (sim.triggerAbility()) {
          hudUpdateRef.current(sim.getHudSnapshot(totalCoinsRef.current + sim.runCoins));
        }
      },
      toggleFlight: () => {
        const sim = simRef.current;
        if (
          !sim ||
          countdownActiveRef.current ||
          pausedExternalRef.current ||
          screenRef.current !== 'PLAYING'
        ) {
          return;
        }
        if (sim.toggleFlight()) {
          hudUpdateRef.current(sim.getHudSnapshot(totalCoinsRef.current + sim.runCoins));
        }
      },
      turnJet: () => {
        const sim = simRef.current;
        if (
          !sim ||
          countdownActiveRef.current ||
          pausedExternalRef.current ||
          screenRef.current !== 'PLAYING'
        ) {
          return;
        }
        if (sim.turnJet()) {
          hudUpdateRef.current(sim.getHudSnapshot(totalCoinsRef.current + sim.runCoins));
        }
      },
      setJetThrottle: (value: number) => {
        const sim = simRef.current;
        if (
          !sim ||
          countdownActiveRef.current ||
          pausedExternalRef.current ||
          screenRef.current !== 'PLAYING'
        ) {
          return;
        }
        sim.setJetThrottle(value);
        hudUpdateRef.current(sim.getHudSnapshot(totalCoinsRef.current + sim.runCoins));
      },
    };
  }, [actionRef]);

  // Initialize / reset simulation whenever runKey, vehicleId, trackId, or upgrades change
  useEffect(() => {
    const vehicleCfg = VEHICLES[vehicleId] ?? VEHICLES[DEFAULT_VEHICLE_ID];
    const trackCfg = TRACKS[trackId] ?? TRACKS.countryside;
    const sim = new GameSimulation(vehicleCfg, trackCfg, upgrades, bestDistance);
    sim.setSinglePlayerMode(!isMultiplayerRef.current);
    simRef.current = sim;
    gameOverFiredRef.current = false;

    if (!rendererRef.current) {
      rendererRef.current = new GameRenderer();
    }
    rendererRef.current.setCustomDriverImage(customDriverPhoto);
    rendererRef.current.setRemoteDriverImage(remoteDriverPhoto);
    rendererRef.current.resetCamera(sim);
    onHudUpdate(sim.getHudSnapshot(totalCoinsRef.current));
  }, [runKey, vehicleId, trackId, upgrades, bestDistance, customDriverPhoto, remoteDriverPhoto, onHudUpdate]);

  // Keep Secret Vault restricted strictly to Single-Player mode
  useEffect(() => {
    if (simRef.current) {
      simRef.current.setSinglePlayerMode(!isMultiplayer);
    }
  }, [isMultiplayer]);

  // Sync custom & remote driver photos immediately without resetting active simulation
  useEffect(() => {
    if (rendererRef.current) {
      rendererRef.current.setCustomDriverImage(customDriverPhoto);
    }
  }, [customDriverPhoto]);

  useEffect(() => {
    if (rendererRef.current) {
      rendererRef.current.setRemoteDriverImage(remoteDriverPhoto);
    }
  }, [remoteDriverPhoto]);

  // Main isolated 60fps loop
  useEffect(() => {
    const canvas = canvasRef.current;
    const container = containerRef.current;
    if (!canvas || !container) return;

    const ctx = canvas.getContext('2d', {alpha: false});
    if (!ctx) return;

    let width = 1;
    let height = 1;
    let dpr = 1;

    const resize = () => {
      const rect = container.getBoundingClientRect();
      dpr = Math.min(window.devicePixelRatio || 1, 2);
      width = Math.max(1, Math.floor(rect.width));
      height = Math.max(1, Math.floor(rect.height));
      canvas.width = Math.floor(width * dpr);
      canvas.height = Math.floor(height * dpr);
    };

    resize();
    const ro = new ResizeObserver(resize);
    ro.observe(container);

    let rafId = 0;
    let lastTime = performance.now();
    let accumulator = 0;
    let hudTimer = 0;
    let netTimer = 0;
    let lastSentGas = false;
    let lastSentBrake = false;
    let lastSentNitro = false;
    let lastSentAbility = false;
    let lastSentJetFlying = false;
    let lastSentJetThrottle = 0.85;
    let totalTime = 0;
    const fixedDt = 1 / 60;

    const emitSnapshotNow = (sim: GameSimulation, gas: boolean, brake: boolean) => {
      const emitFn = emitMpRef.current;
      if (!emitFn) return;
      emitFn({
        x: Number(sim.v.x.toFixed(3)),
        y: Number(sim.v.y.toFixed(3)),
        vx: Number(sim.v.vx.toFixed(3)),
        vy: Number(sim.v.vy.toFixed(3)),
        theta: Number(sim.v.theta.toFixed(4)),
        omega: Number(sim.v.omega.toFixed(3)),
        rearComp: Number(sim.v.rearComp.toFixed(3)),
        frontComp: Number(sim.v.frontComp.toFixed(3)),
        wheelAngle: Number(sim.v.wheelAngle.toFixed(3)),
        wheelOmega: Number(sim.v.wheelOmega.toFixed(2)),
        fuel: Math.round(sim.v.fuel),
        rpmRatio: Number(sim.v.rpmRatio.toFixed(2)),
        gas,
        brake,
        dist: sim.maxDistance,
        crashed: sim.isGameOver,
        reason: sim.gameOverSummary?.reason,
        nitroActive: sim.isNitroActive,
        abilityActive: sim.isAbilityActive,
        jetFlying: sim.isFlying,
        jetYaw: Number(sim.jetYawVisual.toFixed(3)),
        jetThrottle: Number(sim.jetThrottle.toFixed(2)),
        gearDeploy: Number(sim.gearDeploy.toFixed(2)),
      });
    };

    const loop = (now: number) => {
      rafId = window.requestAnimationFrame(loop);
      const rawDt = (now - lastTime) / 1000;
      lastTime = now;
      const dt = Math.min(Math.max(rawDt, 0), 0.05);
      totalTime += dt;

      const sim = simRef.current;
      const renderer = rendererRef.current;
      if (!sim || !renderer) return;

      const curScreen = screenRef.current;
      const mpActive = isMultiplayerRef.current;

      // In multiplayer, keep simulation & remote sync running even while local match menu ('PAUSED') is open
      const shouldStepSim =
        curScreen === 'PLAYING' || (mpActive && (curScreen === 'PAUSED' || curScreen === 'GAME_OVER'));

      if (shouldStepSim && !pausedExternalRef.current) {
        if (!countdownActiveRef.current) {
          accumulator += dt;
          let substeps = 0;
          while (accumulator >= fixedDt && substeps < 4) {
            sim.step(fixedDt, inputRef.current);
            accumulator -= fixedDt;
            substeps++;
          }

          if (sim.secretVaultRequested) {
            sim.secretVaultRequested = false;
            inputRef.current = {gas: false, brake: false, ascend: false, descend: false};
            openSecretVaultRef.current?.();
          }

          if (sim.isGameOver && !gameOverFiredRef.current && sim.gameOverSummary) {
            gameOverFiredRef.current = true;
            if (mpActive) {
              emitSnapshotNow(sim, false, false);
            }
            onGameOver(sim.gameOverSummary);
          }

          if (mpActive && !sim.isGameOver) {
            netTimer += dt;
            const curGas = inputRef.current.gas;
            const curBrake = inputRef.current.brake;
            const curNitro = sim.isNitroActive;
            const curAbility = sim.isAbilityActive;
            const curJetFlying = sim.isFlying;
            const curJetThrottle = Number(sim.jetThrottle.toFixed(2));
            const inputChanged =
              curGas !== lastSentGas ||
              curBrake !== lastSentBrake ||
              curNitro !== lastSentNitro ||
              curAbility !== lastSentAbility ||
              curJetFlying !== lastSentJetFlying ||
              Math.abs(curJetThrottle - lastSentJetThrottle) >= 0.08;
            if (inputChanged || netTimer >= 0.033) {
              netTimer = 0;
              lastSentGas = curGas;
              lastSentBrake = curBrake;
              lastSentNitro = curNitro;
              lastSentAbility = curAbility;
              lastSentJetFlying = curJetFlying;
              lastSentJetThrottle = curJetThrottle;
              emitSnapshotNow(sim, curGas, curBrake);
            }
          }
        } else {
          // Idling on start line during 3-2-1 countdown
          gameAudio.updateEngine(0.22, false);
        }

        hudTimer += dt;
        if (hudTimer >= 0.066) {
          hudTimer = 0;
          onHudUpdate(sim.getHudSnapshot(totalCoinsRef.current + sim.runCoins));
        }
      } else if (curScreen !== 'PAUSED' && curScreen !== 'GAME_OVER' && !pausedExternalRef.current) {
        gameAudio.stopEngine();
      }

      let remoteRenderState = null;
      if (mpActive && remoteTrackerRef?.current) {
        remoteRenderState = remoteTrackerRef.current.update(dt);
      }

      ctx.save();
      ctx.scale(dpr, dpr);
      renderer.render(
        ctx,
        width,
        height,
        sim,
        totalTime,
        dt,
        remoteRenderState,
        mpActive && followRemoteRef.current
      );
      ctx.restore();
    };

    rafId = window.requestAnimationFrame(loop);

    return () => {
      window.cancelAnimationFrame(rafId);
      ro.disconnect();
    };
  }, [inputRef, onGameOver, onHudUpdate, remoteTrackerRef]);

  return (
    <div ref={containerRef} className="absolute inset-0 w-full h-full overflow-hidden">
      <canvas ref={canvasRef} className="block w-full h-full" />
    </div>
  );
};
