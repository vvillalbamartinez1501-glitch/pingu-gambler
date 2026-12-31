import type * as THREE from 'three';
import type { BlackjackTable3D } from './blackjackTable3D';
import type { PlinkoBoard3D } from './plinkoBoard3D';
import type { PokerTable3D } from './pokerTable3D';
import type { RouletteTable3D } from './rouletteTable3D';
import type { SlotMachine3D } from './slotMachine3D';

export type WorldMode =
  | 'explore'
  | 'transition_to_poker'
  | 'poker'
  | 'transition_to_slots'
  | 'slots'
  | 'transition_to_blackjack'
  | 'blackjack'
  | 'transition_to_roulette'
  | 'roulette'
  | 'transition_to_plinko'
  | 'plinko'
  | 'transition_to_explore';

export type InteractZone = 'poker' | 'slots' | 'blackjack' | 'roulette' | 'plinko' | null;

export interface CircleCollider {
  kind: 'circle';
  x: number;
  z: number;
  radius: number;
}

export interface BoxCollider {
  kind: 'box';
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
}

export type Collider = CircleCollider | BoxCollider;

export interface AnimatedEntity {
  update: (elapsed: number, dt: number) => void;
}

export interface LoungeSceneData {
  colliders: Collider[];
  arenaRadius: number;
  animatedEntities: AnimatedEntity[];
  pokerTable: PokerTable3D;
  pokerTableCenter: THREE.Vector3;
  pokerInteractRadius: number;
  pokerSeatPos: THREE.Vector3;
  pokerCameraPos: THREE.Vector3;
  pokerCameraLookAt: THREE.Vector3;
  beaconRing: THREE.Mesh;
  slotMachine: SlotMachine3D;
  slotsCenter: THREE.Vector3;
  slotsInteractRadius: number;
  slotsStandPos: THREE.Vector3;
  slotsCameraPos: THREE.Vector3;
  slotsCameraLookAt: THREE.Vector3;
  slotsBeaconRing: THREE.Mesh;
  blackjackTable: BlackjackTable3D;
  blackjackCenter: THREE.Vector3;
  blackjackInteractRadius: number;
  blackjackBeaconRing: THREE.Mesh;
  rouletteTable: RouletteTable3D;
  rouletteCenter: THREE.Vector3;
  rouletteInteractRadius: number;
  rouletteBeaconRing: THREE.Mesh;
  plinkoBoard: PlinkoBoard3D;
  plinkoCenter: THREE.Vector3;
  plinkoInteractRadius: number;
  plinkoBeaconRing: THREE.Mesh;
}
