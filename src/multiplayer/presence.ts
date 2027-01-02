import type { ChibiPenguinPreset } from '../world3d/penguinChibiBuilder';
import type { WorldMode } from '../world3d/types';

export type PlayerActivity =
  | 'roaming'
  | 'poker'
  | 'slots'
  | 'blackjack'
  | 'roulette'
  | 'plinko'
  | 'scratch'
  | 'fish_run'
  | 'dolphin_crash'
  | 'dice'
  | 'mines'
  | 'pachinko'
  | 'penalties'
  | 'boxes'
  | 'golf_darts'
  | 'polar_tower';

export type PlayerAnimState = 'idle' | 'waddle' | 'playing' | 'win' | 'lose';

export interface Vec3State {
  x: number;
  y: number;
  z: number;
}

/**
 * Clean, network-serializable snapshot of a player's presence in the lounge.
 * Designed to be shared over WebRTC DataChannels or local mock simulators without locking any game.
 */
export interface PlayerPresence {
  id: string;
  name: string;
  preset: ChibiPenguinPreset;
  position: Vec3State;
  rotationY: number;
  activity: PlayerActivity;
  animState: PlayerAnimState;
  /** Optional timestamp (ms) of the last state update */
  updatedAt?: number;
}

export const ALL_PLAYER_ACTIVITIES: readonly PlayerActivity[] = [
  'roaming',
  'poker',
  'slots',
  'blackjack',
  'roulette',
  'plinko',
  'scratch',
  'fish_run',
  'dolphin_crash',
  'dice',
  'mines',
  'pachinko',
  'penalties',
  'boxes',
  'golf_darts',
  'polar_tower',
] as const;

export const ACTIVITY_LABELS: Record<PlayerActivity, string> = {
  roaming: 'Salón',
  poker: 'Póker',
  slots: 'Slots',
  blackjack: 'Blackjack',
  roulette: 'Ruleta',
  plinko: 'Plinko',
  scratch: 'Rasca y Gana',
  fish_run: 'Fish Run',
  dolphin_crash: 'Dolphin Crash',
  dice: 'Dice',
  mines: 'Mines',
  pachinko: 'Pachinko',
  penalties: 'Penaltis',
  boxes: 'Cajas',
  golf_darts: 'Golf & Darts',
  polar_tower: 'Torre Oso Polar',
};

export function getActivityLabel(activity: PlayerActivity): string {
  return ACTIVITY_LABELS[activity] ?? 'Salón';
}

export function formatPresenceTag(name: string, activity: PlayerActivity): string {
  if (activity === 'roaming') {
    return name;
  }
  return `${name} · ${getActivityLabel(activity)}`;
}

/**
 * Maps CasinoWorld's current WorldMode to a PlayerActivity for local presence broadcasting.
 */
export function worldModeToActivity(mode: WorldMode): PlayerActivity {
  switch (mode) {
    case 'poker':
    case 'transition_to_poker':
      return 'poker';
    case 'slots':
    case 'transition_to_slots':
      return 'slots';
    case 'blackjack':
    case 'transition_to_blackjack':
      return 'blackjack';
    case 'roulette':
    case 'transition_to_roulette':
      return 'roulette';
    case 'plinko':
    case 'transition_to_plinko':
      return 'plinko';
    case 'scratch':
    case 'transition_to_scratch':
      return 'scratch';
    case 'fishrun':
    case 'transition_to_fishrun':
      return 'fish_run';
    case 'dolphin':
    case 'transition_to_dolphin':
      return 'dolphin_crash';
    case 'dice':
    case 'transition_to_dice':
      return 'dice';
    case 'mines':
    case 'transition_to_mines':
      return 'mines';
    case 'boxes':
    case 'transition_to_boxes':
      return 'boxes';
    case 'golfdarts':
    case 'transition_to_golfdarts':
      return 'golf_darts';
    case 'polartower':
    case 'transition_to_polartower':
      return 'polar_tower';
    default:
      return 'roaming';
  }
}

export function clonePresence(p: PlayerPresence): PlayerPresence {
  return {
    id: p.id,
    name: p.name,
    preset: p.preset,
    position: { x: p.position.x, y: p.position.y, z: p.position.z },
    rotationY: p.rotationY,
    activity: p.activity,
    animState: p.animState,
    updatedAt: p.updatedAt,
  };
}
