import type * as THREE from 'three';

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
  pokerTableCenter: THREE.Vector3;
  pokerInteractRadius: number;
  pokerSeatPos: THREE.Vector3;
  pokerCameraPos: THREE.Vector3;
  pokerCameraLookAt: THREE.Vector3;
  beaconRing: THREE.Mesh;
}
