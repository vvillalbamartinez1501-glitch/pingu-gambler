import * as THREE from 'three';
import { Collider, GameId } from './types';

export interface CasinoRoomDimensions {
  /** Walkable circular bound inside the octagonal hall. */
  arenaRadius: number;
  /** Apothem (distance from center to each flat octagon wall). */
  wallRadius: number;
  /** Circumradius for the octagonal floor & ceiling slabs. */
  floorRadius: number;
  /** Interior ceiling height. */
  wallHeight: number;
  /** Distance from center to the 8 corner frost columns. */
  columnDistance: number;
  /** Radius of each corner column collider. */
  columnColliderRadius: number;
  /** Outer glowing neon border ring on the floor. */
  outerRingInner: number;
  outerRingOuter: number;
  /** Mid-promenade architectural accent ring separating center VIP from perimeter stations. */
  promenadeRingInner: number;
  promenadeRingOuter: number;
  /** Central VIP brass ring around the Poker table. */
  vipRingInner: number;
  vipRingOuter: number;
  /** Initial spawn position & camera defaults for the local player. */
  playerSpawn: { x: number; z: number };
}

/**
 * Enlarged Iceberg Lounge dimensions (~32% wider than the original 14.4m hall):
 * big enough to give every game station generous breathing room (~7.8m spacing)
 * while staying cozy and quick to traverse.
 */
export const CASINO_ROOM: Readonly<CasinoRoomDimensions> = {
  arenaRadius: 19.2,
  wallRadius: 20.5,
  floorRadius: 22.3,
  wallHeight: 8.4,
  columnDistance: 19.6,
  columnColliderRadius: 0.85,
  outerRingInner: 18.35,
  outerRingOuter: 18.55,
  promenadeRingInner: 9.4,
  promenadeRingOuter: 9.55,
  vipRingInner: 4.85,
  vipRingOuter: 5.05,
  playerSpawn: { x: 0, z: 8.6 },
};

export interface StationPlacement {
  x: number;
  z: number;
  rotationY: number;
  interactRadius: number;
  beaconColor: number;
  collider: Collider;
}

export interface BarPlacement {
  x: number;
  z: number;
  rotationY: number;
  collider: Collider;
}

/**
 * Computes a perimeter station's (x, z) and inward-facing rotationY from polar coordinates.
 * `angleRad = 0` is North (-Z), increasing clockwise (PI/2 = East, PI = South, 3*PI/2 = West).
 * Every 3D station's front points along local +Z, so `rotationY = -angleRad` faces the center.
 */
function polarStation(angleDeg: number, radius: number): { x: number; z: number; rotationY: number } {
  const rad = (angleDeg * Math.PI) / 180;
  return {
    x: Number((Math.sin(rad) * radius).toFixed(3)),
    z: Number((-Math.cos(rad) * radius).toFixed(3)),
    rotationY: -rad,
  };
}

/**
 * Single source of truth for all 13 game stations:
 * - Poker stays at the VIP center (0, 0).
 * - The 12 perimeter games + Arctic Bar occupy a symmetric 13-slot perimeter ring (~27.7° apart).
 */
export const CASINO_STATIONS: Readonly<Record<GameId, StationPlacement>> = (() => {
  const step = 360 / 13;
  const plinko = polarStation(0 * step, 15.8);
  const polartower = polarStation(1 * step, 15.8);
  const fishrun = polarStation(2 * step, 15.6);
  const dice = polarStation(3 * step, 15.4);
  const slots = polarStation(4 * step, 15.8);
  const dolphin = polarStation(5 * step, 15.6);
  const roulette = polarStation(6 * step, 15.4);
  const boxes = polarStation(7 * step, 15.4);
  const blackjack = polarStation(8 * step, 15.4);
  const golfdarts = polarStation(9 * step, 15.4);
  const scratch = polarStation(10 * step, 15.8);
  // Slot 11 (~304.6°) is reserved for the Arctic Bar
  const mines = polarStation(12 * step, 15.6);

  return {
    poker: {
      x: 0,
      z: 0,
      rotationY: 0,
      interactRadius: 5.0,
      beaconColor: 0xf5b841,
      collider: { kind: 'box', minX: -3.25, maxX: 3.25, minZ: -2.25, maxZ: 2.25 },
    },
    plinko: {
      ...plinko,
      interactRadius: 4.7,
      beaconColor: 0xa78bfa,
      collider: {
        kind: 'box',
        minX: plinko.x - 2.4,
        maxX: plinko.x + 2.4,
        minZ: plinko.z - 0.9,
        maxZ: plinko.z + 0.9,
      },
    },
    fishrun: {
      ...fishrun,
      interactRadius: 4.6,
      beaconColor: 0x2dd4bf,
      collider: { kind: 'circle', x: fishrun.x, z: fishrun.z, radius: 2.35 },
    },
    dice: {
      ...dice,
      interactRadius: 4.4,
      beaconColor: 0x34d399,
      collider: { kind: 'circle', x: dice.x, z: dice.z, radius: 1.9 },
    },
    slots: {
      ...slots,
      interactRadius: 4.5,
      beaconColor: 0x38bdf8,
      collider: {
        kind: 'box',
        minX: slots.x - 0.75,
        maxX: slots.x + 0.9,
        minZ: slots.z - 2.35,
        maxZ: slots.z + 2.35,
      },
    },
    dolphin: {
      ...dolphin,
      interactRadius: 4.6,
      beaconColor: 0x38bdf8,
      collider: { kind: 'circle', x: dolphin.x, z: dolphin.z, radius: 2.35 },
    },
    roulette: {
      ...roulette,
      interactRadius: 4.9,
      beaconColor: 0xe11d48,
      collider: { kind: 'circle', x: roulette.x, z: roulette.z, radius: 2.65 },
    },
    boxes: {
      ...boxes,
      interactRadius: 4.4,
      beaconColor: 0xf5b841,
      collider: { kind: 'circle', x: boxes.x, z: boxes.z, radius: 1.95 },
    },
    blackjack: {
      ...blackjack,
      interactRadius: 4.8,
      beaconColor: 0x10b981,
      collider: { kind: 'circle', x: blackjack.x, z: blackjack.z, radius: 2.55 },
    },
    golfdarts: {
      ...golfdarts,
      interactRadius: 4.6,
      beaconColor: 0x38bdf8,
      collider: { kind: 'circle', x: golfdarts.x, z: golfdarts.z, radius: 2.15 },
    },
    scratch: {
      ...scratch,
      interactRadius: 4.5,
      beaconColor: 0x38bdf8,
      collider: {
        kind: 'box',
        minX: scratch.x - 1.1,
        maxX: scratch.x + 0.9,
        minZ: scratch.z - 1.85,
        maxZ: scratch.z + 1.85,
      },
    },
    mines: {
      ...mines,
      interactRadius: 4.5,
      beaconColor: 0xfbbf24,
      collider: { kind: 'circle', x: mines.x, z: mines.z, radius: 2.0 },
    },
    polartower: {
      ...polartower,
      interactRadius: 4.8,
      beaconColor: 0x38bdf8,
      collider: { kind: 'circle', x: polartower.x, z: polartower.z, radius: 2.15 },
    },
  };
})();

/** Arctic Bar occupies slot 11 (~304.6°) perimeter alcove. */
export const ARCTIC_BAR_PLACEMENT: Readonly<BarPlacement> = (() => {
  const bar = polarStation((11 * 360) / 13, 15.6);
  return {
    ...bar,
    collider: { kind: 'circle', x: bar.x, z: bar.z, radius: 3.15 },
  };
})();

/**
 * Helper to compute a walkable spectator/bot spot standing in front of a perimeter station
 * (along its local +Z inward vector) and facing toward the station.
 */
export function getStationSpectatorSpot(
  gameId: Exclude<GameId, 'poker'>,
  standOffset = 3.2
): { x: number; z: number; facingYaw: number } {
  const st = CASINO_STATIONS[gameId];
  const inwardX = Math.sin(st.rotationY);
  const inwardZ = Math.cos(st.rotationY);
  return {
    x: Number((st.x + inwardX * standOffset).toFixed(2)),
    z: Number((st.z + inwardZ * standOffset).toFixed(2)),
    facingYaw: st.rotationY + Math.PI,
  };
}

export function stationCenterVector(gameId: GameId): THREE.Vector3 {
  const st = CASINO_STATIONS[gameId];
  return new THREE.Vector3(st.x, 0, st.z);
}
