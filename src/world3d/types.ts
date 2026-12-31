import type * as THREE from 'three';
import type { PokerTable3D } from './pokerTable3D';

export type WorldMode =
  | 'explore'
  | 'transition_to_poker'
  | 'poker'
  | 'transition_to_explore';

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
}
