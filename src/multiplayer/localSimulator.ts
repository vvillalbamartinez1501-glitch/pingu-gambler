import { EconomyManager } from '../economy/economyManager';
import { getStationSpectatorSpot } from '../world3d/casinoLayout';
import { RemotePlayersManager } from '../world3d/remotePlayersManager';
import { ChibiPenguinPreset } from '../world3d/penguinChibiBuilder';
import { getActivityLabel, PlayerActivity, PlayerPresence } from './presence';

interface LoungeStationSpot {
  activity: PlayerActivity;
  x: number;
  z: number;
  facingYaw: number;
  typicalBets: number[];
}

/**
 * Walkable spectator/player spots derived directly from the centralized casino layout,
 * keeping clear of station colliders and the outer arena wall.
 */
const LOUNGE_SPOTS: readonly LoungeStationSpot[] = [
  { activity: 'plinko', ...getStationSpectatorSpot('plinko', 3.1), typicalBets: [20, 40, 50] },
  { activity: 'slots', ...getStationSpectatorSpot('slots', 2.8), typicalBets: [25, 50, 75] },
  { activity: 'roulette', ...getStationSpectatorSpot('roulette', 3.4), typicalBets: [30, 50, 100] },
  { activity: 'blackjack', ...getStationSpectatorSpot('blackjack', 3.4), typicalBets: [25, 50, 80] },
  { activity: 'dice', ...getStationSpectatorSpot('dice', 2.9), typicalBets: [20, 50, 60] },
  { activity: 'fish_run', ...getStationSpectatorSpot('fishrun', 3.2), typicalBets: [25, 40, 60] },
  { activity: 'scratch', ...getStationSpectatorSpot('scratch', 2.8), typicalBets: [20, 50, 100] },
  { activity: 'mines', ...getStationSpectatorSpot('mines', 2.9), typicalBets: [20, 40, 75] },
  { activity: 'boxes', ...getStationSpectatorSpot('boxes', 2.9), typicalBets: [25, 50, 75] },
  { activity: 'dolphin_crash', ...getStationSpectatorSpot('dolphin', 3.2), typicalBets: [30, 50, 80] },
  { activity: 'golf_darts', ...getStationSpectatorSpot('golfdarts', 3.1), typicalBets: [20, 40, 60] },
];

interface SimulatedBot {
  id: string;
  name: string;
  preset: ChibiPenguinPreset;
  x: number;
  z: number;
  rotationY: number;
  targetSpotIndex: number;
  state: 'walking' | 'playing';
  stateTimer: number;
  betCooldown: number;
  pendingBet: { amount: number; activity: PlayerActivity; resolveIn: number } | null;
  speed: number;
}

const BOT_PROFILES: ReadonlyArray<{
  id: string;
  name: string;
  preset: ChibiPenguinPreset;
  startSpotIndex: number;
}> = [
  { id: 'sim-ana', name: 'Ana', preset: 'scarf', startSpotIndex: 0 },
  { id: 'sim-luis', name: 'Luis', preset: 'tophat', startSpotIndex: 2 },
  { id: 'sim-sofia', name: 'Sofía', preset: 'monocle', startSpotIndex: 1 },
  { id: 'sim-mateo', name: 'Mateo', preset: 'sunglasses', startSpotIndex: 3 },
];

/**
 * Local mock multiplayer simulator (no network required).
 * Spawns independent remote Chibi Vinyl penguins that roam the lounge, play at stations,
 * react visually (win/lose), and submit real EconomyManager debits/credits.
 */
export class LocalMultiplayerSimulator {
  private readonly economy: EconomyManager;
  private readonly remotePlayers: RemotePlayersManager;
  private bots: SimulatedBot[] = [];
  private enabled = false;

  constructor(economy: EconomyManager, remotePlayers: RemotePlayersManager) {
    this.economy = economy;
    this.remotePlayers = remotePlayers;
  }

  public isEnabled(): boolean {
    return this.enabled;
  }

  public setEnabled(next: boolean): void {
    if (this.enabled === next) return;
    this.enabled = next;
    if (next) {
      this.spawnBots();
    } else {
      this.despawnBots();
    }
  }

  public toggle(): boolean {
    this.setEnabled(!this.enabled);
    return this.enabled;
  }

  /**
   * Triggers one immediate simulated bet + outcome from an active bot so users can
   * immediately verify leaderboard / shared pot updates during testing.
   */
  public triggerInstantPlay(): boolean {
    if (!this.enabled || this.bots.length === 0) return false;
    const bot = this.bots[Math.floor(Math.random() * this.bots.length)];
    const spot = LOUNGE_SPOTS[bot.targetSpotIndex];
    const bet = spot.typicalBets[Math.floor(Math.random() * spot.typicalBets.length)];
    const reason = getActivityLabel(spot.activity);

    const debit = this.economy.requestDebit(bet, reason, bot.id);
    if (!debit.ok) return false;

    const won = Math.random() < 0.52;
    if (won) {
      const mult = [1.5, 2, 2.5, 3][Math.floor(Math.random() * 4)];
      const payout = Math.round(bet * mult);
      this.economy.reportCredit(payout, reason, bot.id);
      this.remotePlayers.triggerReaction(bot.id, 'win', 1.8);
    } else {
      this.remotePlayers.triggerReaction(bot.id, 'lose', 1.4);
    }
    return true;
  }

  public update(dt: number): void {
    if (!this.enabled || this.bots.length === 0) return;
    const clampedDt = Math.min(Math.max(dt, 0), 0.1);

    for (const bot of this.bots) {
      // Resolve pending bet if due
      if (bot.pendingBet) {
        bot.pendingBet.resolveIn -= clampedDt;
        if (bot.pendingBet.resolveIn <= 0) {
          const { amount, activity } = bot.pendingBet;
          bot.pendingBet = null;
          const won = Math.random() < 0.48;
          if (won) {
            const mults = [1.5, 1.8, 2.0, 2.5, 3.0];
            const mult = mults[Math.floor(Math.random() * mults.length)];
            const payout = Math.round(amount * mult);
            this.economy.reportCredit(payout, getActivityLabel(activity), bot.id);
            this.remotePlayers.triggerReaction(bot.id, 'win', 1.8);
          } else {
            this.remotePlayers.triggerReaction(bot.id, 'lose', 1.4);
          }
        }
      }

      const spot = LOUNGE_SPOTS[bot.targetSpotIndex];

      if (bot.state === 'walking') {
        const dx = spot.x - bot.x;
        const dz = spot.z - bot.z;
        const dist = Math.hypot(dx, dz);

        if (dist <= 0.22) {
          bot.x = spot.x;
          bot.z = spot.z;
          bot.rotationY = spot.facingYaw;
          bot.state = 'playing';
          bot.stateTimer = 7.0 + Math.random() * 7.0;
          bot.betCooldown = 1.4 + Math.random() * 2.2;
          this.economy.setPlayerActivity(bot.id, spot.activity);
        } else {
          const step = Math.min(dist, bot.speed * clampedDt);
          let nextX = bot.x + (dx / dist) * step;
          let nextZ = bot.z + (dz / dist) * step;

          // Keep smoothly clear of the central poker table (radius ~3.4)
          const centerDist = Math.hypot(nextX, nextZ);
          if (centerDist < 3.65 && centerDist > 0.001) {
            const push = 3.65 / centerDist;
            nextX *= push;
            nextZ *= push;
          }

          bot.rotationY = Math.atan2(nextX - bot.x, nextZ - bot.z);
          bot.x = nextX;
          bot.z = nextZ;
        }
      } else {
        // Playing at station
        bot.stateTimer -= clampedDt;
        bot.betCooldown -= clampedDt;

        if (!bot.pendingBet && bot.betCooldown <= 0) {
          bot.betCooldown = 3.2 + Math.random() * 3.0;
          const bet = spot.typicalBets[Math.floor(Math.random() * spot.typicalBets.length)];
          const reason = getActivityLabel(spot.activity);
          const debit = this.economy.requestDebit(bet, reason, bot.id);
          if (debit.ok) {
            bot.pendingBet = {
              amount: bet,
              activity: spot.activity,
              resolveIn: 1.4 + Math.random() * 1.1,
            };
          } else if (this.economy.getMode() === 'competitive') {
            // In competitive mode, give a broke bot a small rebuy so the lounge stays lively
            this.economy.reportCredit(Math.min(500, this.economy.getStartingChips()), 'Recarga', bot.id);
          }
        }

        if (bot.stateTimer <= 0 && !bot.pendingBet) {
          bot.targetSpotIndex = this.pickNextSpotIndex(bot.targetSpotIndex);
          bot.state = 'walking';
          this.economy.setPlayerActivity(bot.id, 'roaming');
        }
      }

      const presence: PlayerPresence = {
        id: bot.id,
        name: bot.name,
        preset: bot.preset,
        position: { x: bot.x, y: 0, z: bot.z },
        rotationY: bot.rotationY,
        activity: bot.state === 'playing' ? spot.activity : 'roaming',
        animState: bot.state === 'walking' ? 'waddle' : 'playing',
        updatedAt: Date.now(),
      };
      this.remotePlayers.upsertPlayer(presence);
    }
  }

  public dispose(): void {
    this.despawnBots();
  }

  private spawnBots(): void {
    this.despawnBots();
    const startChips = this.economy.getStartingChips();

    this.bots = BOT_PROFILES.map((profile, idx) => {
      const spot = LOUNGE_SPOTS[profile.startSpotIndex % LOUNGE_SPOTS.length];
      const bot: SimulatedBot = {
        id: profile.id,
        name: profile.name,
        preset: profile.preset,
        x: spot.x,
        z: spot.z,
        rotationY: spot.facingYaw,
        targetSpotIndex: profile.startSpotIndex % LOUNGE_SPOTS.length,
        state: 'playing',
        stateTimer: 5.0 + idx * 2.5 + Math.random() * 4.0,
        betCooldown: 1.2 + idx * 1.1,
        pendingBet: null,
        speed: 2.35 + (idx % 3) * 0.22,
      };

      this.economy.registerPlayer({
        id: bot.id,
        name: bot.name,
        preset: bot.preset,
        activity: spot.activity,
        balance: startChips,
        isBot: true,
      });

      this.remotePlayers.upsertPlayer({
        id: bot.id,
        name: bot.name,
        preset: bot.preset,
        position: { x: bot.x, y: 0, z: bot.z },
        rotationY: bot.rotationY,
        activity: spot.activity,
        animState: 'playing',
        updatedAt: Date.now(),
      });

      return bot;
    });
  }

  private despawnBots(): void {
    for (const bot of this.bots) {
      this.remotePlayers.removePlayer(bot.id);
      this.economy.unregisterPlayer(bot.id);
    }
    this.bots = [];
  }

  private pickNextSpotIndex(currentIndex: number): number {
    const used = new Set(this.bots.map((b) => b.targetSpotIndex));
    const candidates: number[] = [];
    for (let i = 0; i < LOUNGE_SPOTS.length; i++) {
      if (i !== currentIndex && !used.has(i)) {
        candidates.push(i);
      }
    }
    if (candidates.length === 0) {
      return (currentIndex + 1) % LOUNGE_SPOTS.length;
    }
    return candidates[Math.floor(Math.random() * candidates.length)];
  }
}
