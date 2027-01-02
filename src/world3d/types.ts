import type * as THREE from 'three';
import type { BlackjackTable3D } from './blackjackTable3D';
import type { BoxesTable3D } from './boxesTable3D';
import type { DiceTable3D } from './diceTable3D';
import type { DolphinCrashBay3D } from './dolphinCrashBay3D';
import type { FishRunTank3D } from './fishRunTank3D';
import type { GolfDartsZone3D } from './golfDartsZone3D';
import type { MinesTable3D } from './minesTable3D';
import type { PlinkoBoard3D } from './plinkoBoard3D';
import type { PolarTower3D } from './polarTower3D';
import type { PokerTable3D } from './pokerTable3D';
import type { RouletteTable3D } from './rouletteTable3D';
import type { ScratchKiosk3D } from './scratchKiosk3D';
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
  | 'transition_to_scratch'
  | 'scratch'
  | 'transition_to_fishrun'
  | 'fishrun'
  | 'transition_to_dice'
  | 'dice'
  | 'transition_to_mines'
  | 'mines'
  | 'transition_to_golfdarts'
  | 'golfdarts'
  | 'transition_to_dolphin'
  | 'dolphin'
  | 'transition_to_boxes'
  | 'boxes'
  | 'transition_to_polartower'
  | 'polartower'
  | 'transition_to_explore';

export type GameId =
  | 'poker'
  | 'blackjack'
  | 'roulette'
  | 'slots'
  | 'plinko'
  | 'scratch'
  | 'fishrun'
  | 'dice'
  | 'mines'
  | 'golfdarts'
  | 'dolphin'
  | 'boxes'
  | 'polartower';

export type InteractZone = GameId | null;

export interface NpcSeatInfo {
  game: GameId;
  seatIndex: number;
  seatLabel: string;
  npcName: string;
  occupied: boolean;
  extraInfo?: string;
}

export interface WorldChairTarget {
  game: GameId;
  gameLabel: string;
  seatIndex: number;
  seatLabel: string;
  npcName: string;
  occupied: boolean;
  worldPos: THREE.Vector3;
}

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

export type EntityZone =
  | 'ambient'
  | 'poker'
  | 'slots'
  | 'blackjack'
  | 'roulette'
  | 'plinko'
  | 'scratch'
  | 'fishrun'
  | 'dice'
  | 'mines'
  | 'golfdarts'
  | 'dolphin'
  | 'boxes'
  | 'polartower';

export interface AnimatedEntity {
  zone?: EntityZone;
  update: (elapsed: number, dt: number) => void;
}

export interface SlotsNpcController {
  getNpcSeats: () => Array<{ seatIndex: number; seatLabel: string; npcName: string; occupied: boolean }>;
  setNpcOccupied: (seatIndex: number, occupied: boolean) => boolean;
  getNpcChairWorldPositions: () => Array<{
    seatIndex: number;
    seatLabel: string;
    npcName: string;
    occupied: boolean;
    worldPos: THREE.Vector3;
  }>;
  triggerSeatedNpcSpins: () => void;
}

export interface LoungeSceneData {
  colliders: Collider[];
  arenaRadius: number;
  animatedEntities: AnimatedEntity[];
  tableSpot: THREE.SpotLight;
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
  slotsNpcController: SlotsNpcController;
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
  scratchKiosk: ScratchKiosk3D;
  scratchCenter: THREE.Vector3;
  scratchInteractRadius: number;
  scratchBeaconRing: THREE.Mesh;
  fishRunTank: FishRunTank3D;
  fishRunCenter: THREE.Vector3;
  fishRunInteractRadius: number;
  fishRunBeaconRing: THREE.Mesh;
  diceTable: DiceTable3D;
  diceCenter: THREE.Vector3;
  diceInteractRadius: number;
  diceBeaconRing: THREE.Mesh;
  minesTable: MinesTable3D;
  minesCenter: THREE.Vector3;
  minesInteractRadius: number;
  minesBeaconRing: THREE.Mesh;
  golfDartsZone: GolfDartsZone3D;
  golfDartsCenter: THREE.Vector3;
  golfDartsInteractRadius: number;
  golfDartsBeaconRing: THREE.Mesh;
  dolphinCrashBay: DolphinCrashBay3D;
  dolphinCenter: THREE.Vector3;
  dolphinInteractRadius: number;
  dolphinBeaconRing: THREE.Mesh;
  boxesTable: BoxesTable3D;
  boxesCenter: THREE.Vector3;
  boxesInteractRadius: number;
  boxesBeaconRing: THREE.Mesh;
  polarTower: PolarTower3D;
  polarTowerCenter: THREE.Vector3;
  polarTowerInteractRadius: number;
  polarTowerBeaconRing: THREE.Mesh;
}
