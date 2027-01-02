import * as THREE from 'three';
import { PenguinAccessory } from '../poker/types';
import { freezeStaticObject, makeMatrix, mergeAndDispose, prepGeoForMerge } from './geometryUtils';

export type ChibiPenguinPreset =
  | PenguinAccessory
  | 'dealer'
  | 'bartender'
  | 'vip_player';

export type PenguinVariant = 'emperor' | 'royal' | 'rockhopper' | 'gentoo';

export interface ChibiPenguinStyle {
  variant: PenguinVariant;
  featherColor: number;
  bellyColor: number;
  blushColor: number;
  beakColor: number;
  bodyScale: [number, number, number];
  headScale: number;
  headY: number;
}

export interface ChibiPenguinBuildOptions {
  seated?: boolean;
  scale?: number;
  castShadow?: boolean;
  /** Optional custom feather tint override */
  featherColor?: number;
  /** Optional custom accent tint override */
  accentColor?: number;
}

export interface ChibiPenguinRig {
  preset: ChibiPenguinPreset;
  group: THREE.Group;
  bodyPivot: THREE.Group;
  head: THREE.Group;
  /** Dedicated socket on the head for hats, visors, eyewear & headwear accessories */
  headAnchor: THREE.Group;
  lowerBeak: THREE.Group;
  eyelidsMesh: THREE.Mesh;
  leftWing: THREE.Group;
  rightWing: THREE.Group;
  leftFoot: THREE.Mesh;
  rightFoot: THREE.Mesh;
  baseHeadY: number;
  baseBodyY: number;
  baseFootY: number;
}

/**
 * Safe rotation clamps that keep head accessories clear of neckwear and
 * prevent flippers from clipping into the fitted coat/vest in any animation pose.
 */
export const PENGUIN_RIG_LIMITS = {
  minHeadPitch: -0.24,
  maxHeadPitch: 0.24,
  maxHeadYaw: 0.56,
  maxHeadRoll: 0.2,
  minWingOutZ: 0.24,
  maxWingOutZ: 1.28,
} as const;

/**
 * Strictly increasing radial clearances (+epsilon) above TORSO_PROFILE
 * so stacked garments never interpenetrate or Z-fight.
 */
export const GARMENT_LAYER_OFFSETS = {
  belly: 0.009,
  shirt: 0.017,
  coat: 0.027,
  sweater: 0.026,
  belt: 0.036,
  lapel: 0.035,
  trim: 0.042,
  neckwear: 0.044,
  wingShoulder: 0.058,
} as const;

export const CHIBI_PRESET_STYLES: Record<ChibiPenguinPreset, ChibiPenguinStyle> = {
  dealer: {
    variant: 'gentoo',
    featherColor: 0x162436,
    bellyColor: 0xf7f1e3,
    blushColor: 0xf497a9,
    beakColor: 0xf59e0b,
    bodyScale: [1.0, 1.0, 0.96],
    headScale: 1.02,
    headY: 1.035,
  },
  vip_player: {
    variant: 'emperor',
    featherColor: 0x132033,
    bellyColor: 0xfaf4e6,
    blushColor: 0xf598aa,
    beakColor: 0xf59e0b,
    bodyScale: [1.0, 1.02, 0.97],
    headScale: 1.03,
    headY: 1.055,
  },
  tophat: {
    variant: 'emperor',
    featherColor: 0x152538,
    bellyColor: 0xf8f2e4,
    blushColor: 0xf497a9,
    beakColor: 0xf59e0b,
    bodyScale: [0.98, 1.03, 0.95],
    headScale: 1.01,
    headY: 1.06,
  },
  monocle: {
    variant: 'royal',
    featherColor: 0x1c3148,
    bellyColor: 0xf7f1e4,
    blushColor: 0xf59fb0,
    beakColor: 0xf6a619,
    bodyScale: [0.96, 1.01, 0.94],
    headScale: 1.01,
    headY: 1.045,
  },
  sunglasses: {
    variant: 'rockhopper',
    featherColor: 0x132030,
    bellyColor: 0xf5efe0,
    blushColor: 0xf28ea1,
    beakColor: 0xf97316,
    bodyScale: [1.03, 0.98, 0.98],
    headScale: 1.04,
    headY: 1.025,
  },
  bowtie: {
    variant: 'gentoo',
    featherColor: 0x1a2f46,
    bellyColor: 0xf8f2e5,
    blushColor: 0xf69bad,
    beakColor: 0xf59e0b,
    bodyScale: [1.01, 0.99, 0.96],
    headScale: 1.02,
    headY: 1.03,
  },
  scarf: {
    variant: 'gentoo',
    featherColor: 0x1d334c,
    bellyColor: 0xf9f3e6,
    blushColor: 0xf69eb0,
    beakColor: 0xf59e0b,
    bodyScale: [1.0, 0.98, 0.96],
    headScale: 1.03,
    headY: 1.025,
  },
  bartender: {
    variant: 'gentoo',
    featherColor: 0x162638,
    bellyColor: 0xf7f0e2,
    blushColor: 0xf497a9,
    beakColor: 0xf59e0b,
    bodyScale: [1.0, 1.0, 0.96],
    headScale: 1.02,
    headY: 1.035,
  },
};

export function variantForPreset(preset: ChibiPenguinPreset): PenguinVariant {
  return CHIBI_PRESET_STYLES[preset].variant;
}

// ===== Canonical Sleek Chibi Torso Profile =====
// Slimmer, better-proportioned designer vinyl silhouette so jackets, vests, collars,
// scarves, belts, and bowties hug the surface cleanly with zero clipping or bulk.
const TORSO_PROFILE: ReadonlyArray<[number, number]> = [
  [0.01, 0.08],
  [0.19, 0.12],
  [0.31, 0.25],
  [0.345, 0.43],
  [0.315, 0.62],
  [0.255, 0.78],
  [0.205, 0.90],
  [0.01, 0.96],
];

/** Linearly interpolates the canonical chibi torso radius at any vertical coordinate y. */
export function torsoRadiusAt(y: number): number {
  if (y <= TORSO_PROFILE[0][1]) return TORSO_PROFILE[0][0];
  const last = TORSO_PROFILE[TORSO_PROFILE.length - 1];
  if (y >= last[1]) return last[0];
  for (let i = 0; i < TORSO_PROFILE.length - 1; i++) {
    const [r0, y0] = TORSO_PROFILE[i];
    const [r1, y1] = TORSO_PROFILE[i + 1];
    if (y >= y0 && y <= y1) {
      const t = (y - y0) / (y1 - y0);
      return r0 + (r1 - r0) * t;
    }
  }
  return 0.25;
}

/**
 * Builds a conformal curved shell that hugs TORSO_PROFILE between [yMin, yMax]
 * at radial offset `dr`, spanning angular arc [phiStart, phiStart + phiLength].
 * Includes every exact intermediate knee vertex from TORSO_PROFILE inside (yMin, yMax)
 * and compensates for polygonal chord sagitta so the outer shell NEVER dips inside the torso.
 * Note: in Three.js LatheGeometry, phi = 0 points along +Z (front of penguin).
 */
function createConformalTorsoShell(
  yMin: number,
  yMax: number,
  dr: number,
  phiStart: number,
  phiLength: number,
  radialSegments: number
): THREE.BufferGeometry {
  // Collect exact profile knees inside [yMin, yMax] so convex bulges (y=0.43, 0.62) never clip through
  const ys: number[] = [yMin];
  for (const [, py] of TORSO_PROFILE) {
    if (py > yMin + 0.008 && py < yMax - 0.008) {
      ys.push(py);
    }
  }
  ys.push(yMax);

  // Compensate angular chord sagitta (r * (sec(dPhi/2) - 1)) so mid-edges stay outside the base lathe
  const dPhi = phiLength / Math.max(1, radialSegments);
  const sagittaFactor = 1 / Math.cos(Math.min(Math.PI * 0.45, dPhi * 0.5)) - 1;

  const pts: THREE.Vector2[] = ys.map((y) => {
    const baseR = torsoRadiusAt(y);
    const r = Math.max(0.01, baseR + dr + baseR * sagittaFactor);
    return new THREE.Vector2(r, y);
  });
  return new THREE.LatheGeometry(pts, radialSegments, phiStart, phiLength);
}

// ===== Shared Chibi Vinyl Materials =====
interface SharedMaterials {
  vinylBody: THREE.MeshStandardMaterial;
  vinylAccessory: THREE.MeshStandardMaterial;
  buttonEye: THREE.MeshStandardMaterial;
  beakFoot: THREE.MeshStandardMaterial;
  gold: THREE.MeshStandardMaterial;
  casinoVisor: THREE.MeshStandardMaterial;
  iceLens: THREE.MeshStandardMaterial;
  darkLens: THREE.MeshStandardMaterial;
  shaker: THREE.MeshStandardMaterial;
  feathers: Map<number, THREE.MeshStandardMaterial>;
}

let sharedMats: SharedMaterials | null = null;

function getSharedMaterials(): SharedMaterials {
  if (sharedMats) return sharedMats;
  sharedMats = {
    vinylBody: new THREE.MeshStandardMaterial({
      vertexColors: true,
      roughness: 0.56,
      metalness: 0.06,
    }),
    vinylAccessory: new THREE.MeshStandardMaterial({
      vertexColors: true,
      roughness: 0.54,
      metalness: 0.06,
      polygonOffset: true,
      polygonOffsetFactor: -1,
      polygonOffsetUnits: -1,
    }),
    buttonEye: new THREE.MeshStandardMaterial({
      color: 0x0a101a,
      roughness: 0.08,
      metalness: 0.14,
    }),
    beakFoot: new THREE.MeshStandardMaterial({
      color: 0xf59e0b,
      roughness: 0.44,
      metalness: 0.06,
    }),
    gold: new THREE.MeshStandardMaterial({
      color: 0xf5bd45,
      roughness: 0.28,
      metalness: 0.78,
      polygonOffset: true,
      polygonOffsetFactor: -1,
      polygonOffsetUnits: -1,
    }),
    casinoVisor: new THREE.MeshStandardMaterial({
      color: 0x10b981,
      emissive: 0x064e3b,
      emissiveIntensity: 0.28,
      roughness: 0.16,
      metalness: 0.08,
      transparent: true,
      opacity: 0.64,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -2,
      polygonOffsetUnits: -2,
      side: THREE.DoubleSide,
    }),
    iceLens: new THREE.MeshStandardMaterial({
      color: 0x7dd3fc,
      roughness: 0.12,
      metalness: 0.18,
      transparent: true,
      opacity: 0.48,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -2,
      polygonOffsetUnits: -2,
      side: THREE.DoubleSide,
    }),
    darkLens: new THREE.MeshStandardMaterial({
      color: 0x0b1220,
      roughness: 0.1,
      metalness: 0.35,
      polygonOffset: true,
      polygonOffsetFactor: -1,
      polygonOffsetUnits: -1,
    }),
    shaker: new THREE.MeshStandardMaterial({
      color: 0xdbe4ef,
      roughness: 0.22,
      metalness: 0.85,
    }),
    feathers: new Map(),
  };
  return sharedMats;
}

function getFeatherMaterial(color: number): THREE.MeshStandardMaterial {
  const mats = getSharedMaterials();
  let mat = mats.feathers.get(color);
  if (!mat) {
    mat = new THREE.MeshStandardMaterial({
      color,
      roughness: 0.56,
      metalness: 0.06,
    });
    mats.feathers.set(color, mat);
  }
  return mat;
}

// ===== Shared Primitive Geometries =====
interface SharedPrimitives {
  wingGeo: THREE.BufferGeometry;
  footGeo: THREE.BufferGeometry;
  eyelidsGeo: THREE.BufferGeometry;
  lowerBeakGeo: THREE.BufferGeometry;
  buttonEyesGeo: THREE.BufferGeometry;
  shakerGeo: THREE.BufferGeometry;
}

let sharedPrimitives: SharedPrimitives | null = null;

function getSharedPrimitives(): SharedPrimitives {
  if (sharedPrimitives) return sharedPrimitives;

  // Short stubby rounded vinyl flipper (~56 tris)
  const wingGeo = new THREE.SphereGeometry(0.095, 7, 5);
  wingGeo.scale(0.46, 1.65, 0.86);

  // Cute plump amber-orange foot (~48 tris)
  const footGeo = new THREE.SphereGeometry(0.092, 6, 4);
  footGeo.scale(1.04, 0.42, 1.36);

  // Paired eyelids for micro-blink (~72 tris total)
  const lidBase = new THREE.SphereGeometry(0.052, 6, 4, 0, Math.PI * 2, 0, Math.PI * 0.55);
  const leftLid = prepGeoForMerge(lidBase, makeMatrix(-0.106, 0, 0));
  const rightLid = prepGeoForMerge(lidBase, makeMatrix(0.106, 0, 0));
  lidBase.dispose();
  const eyelidsGeo = mergeAndDispose([leftLid, rightLid]);

  // Glossy black vinyl button eyes (~84 tris total)
  const eyeBase = new THREE.SphereGeometry(0.047, 7, 4);
  const leftEye = prepGeoForMerge(eyeBase, makeMatrix(-0.106, 0.03, 0.268, 0, 0, 0, 1, 1.08, 0.65));
  const rightEye = prepGeoForMerge(eyeBase, makeMatrix(0.106, 0.03, 0.268, 0, 0, 0, 1, 1.08, 0.65));
  eyeBase.dispose();
  const buttonEyesGeo = mergeAndDispose([leftEye, rightEye]);

  // Articulated lower beak half (~40 tris)
  const lowerBeakGeo = new THREE.SphereGeometry(0.058, 6, 4);
  lowerBeakGeo.scale(0.95, 0.42, 1.04);
  lowerBeakGeo.translate(0, -0.008, 0.03);

  // Bartender shaker (~32 tris)
  const shakerGeo = new THREE.CylinderGeometry(0.048, 0.04, 0.19, 8);

  sharedPrimitives = {
    wingGeo,
    footGeo,
    eyelidsGeo,
    lowerBeakGeo,
    buttonEyesGeo,
    shakerGeo,
  };
  return sharedPrimitives;
}

// ===== Per-Preset Cached Merged Geometries =====
interface CachedPresetGeos {
  bodyGeo: THREE.BufferGeometry;
  bodyGoldGeo: THREE.BufferGeometry | null;
  headGeo: THREE.BufferGeometry;
  headAccessoryGeo: THREE.BufferGeometry | null;
  headGoldGeo: THREE.BufferGeometry | null;
  headGlassGeo: THREE.BufferGeometry | null;
  headVisorGeo: THREE.BufferGeometry | null;
  headDarkLensGeo: THREE.BufferGeometry | null;
}

const presetGeoCache = new Map<string, CachedPresetGeos>();

function createChibiTorsoLathe(): THREE.BufferGeometry {
  const pts = TORSO_PROFILE.map(([r, y]) => new THREE.Vector2(r, y));
  return new THREE.LatheGeometry(pts, 12);
}

// ===== Fitted Garment & Accessory Helpers =====

/**
 * Tailored open-front jacket or vest that wraps cleanly around the back and sides
 * of the torso, leaving a crisp front opening for the shirt/belly, plus optional lapels & gold buttons.
 */
function addTailoredCoatOrVest(
  bodyParts: THREE.BufferGeometry[],
  goldParts: THREE.BufferGeometry[],
  opts: {
    coatColor: number;
    shirtColor?: number;
    lapelColor?: number;
    beltColor?: number;
    goldBelt?: boolean;
    yMin?: number;
    yMax?: number;
    openHalfAngle?: number;
    buttonCount?: number;
    sx: number;
    sy: number;
    sz: number;
  }
): void {
  const {
    coatColor,
    shirtColor,
    lapelColor,
    beltColor,
    goldBelt = false,
    yMin = 0.2,
    yMax = 0.84,
    openHalfAngle = 0.44,
    buttonCount = 2,
    sx,
    sy,
    sz,
  } = opts;

  const bodyMat = makeMatrix(0, 0, 0, 0, 0, 0, sx, sy, sz);

  // Optional crisp dress shirt front panel sitting flush under the jacket opening
  if (shirtColor !== undefined) {
    const shirt = createConformalTorsoShell(
      Math.max(yMin, 0.28),
      yMax + 0.03,
      GARMENT_LAYER_OFFSETS.shirt,
      -openHalfAngle - 0.08,
      (openHalfAngle + 0.08) * 2,
      6
    );
    bodyParts.push(prepGeoForMerge(shirt, bodyMat, shirtColor));
    shirt.dispose();
  }

  // Main tailored wrap covering back & sides right up to the front lapels
  const coat = createConformalTorsoShell(
    yMin,
    yMax,
    GARMENT_LAYER_OFFSETS.coat,
    openHalfAngle,
    Math.PI * 2 - openHalfAngle * 2,
    12
  );
  bodyParts.push(prepGeoForMerge(coat, bodyMat, coatColor));
  coat.dispose();

  // Optional contrasting satin lapels aligned tangent to the torso slope along the front opening
  if (lapelColor !== undefined) {
    const lapelGeo = new THREE.BoxGeometry(0.04, 0.21, 0.018);
    const lapelY = 0.68;
    const r = torsoRadiusAt(lapelY) + GARMENT_LAYER_OFFSETS.lapel;
    // Torso slope between y=0.62 (0.315) and y=0.78 (0.255) tilts inward toward the neck (+0.34 rad)
    for (const side of [-1, 1]) {
      const ang = side * (openHalfAngle - 0.02);
      bodyParts.push(
        prepGeoForMerge(
          lapelGeo,
          makeMatrix(
            Math.sin(ang) * r * sx,
            lapelY * sy,
            Math.cos(ang) * r * sz,
            -0.34,
            ang,
            side * 0.1
          ),
          lapelColor
        )
      );
    }
    lapelGeo.dispose();
  }

  // Optional waist belt / cummerbund hugging torsoRadiusAt(y) strictly above the coat shell
  if (beltColor !== undefined || goldBelt) {
    const belt = createConformalTorsoShell(
      0.32,
      0.41,
      GARMENT_LAYER_OFFSETS.belt,
      0,
      Math.PI * 2,
      12
    );
    if (goldBelt) {
      goldParts.push(prepGeoForMerge(belt, bodyMat));
    } else {
      bodyParts.push(prepGeoForMerge(belt, bodyMat, beltColor));
    }
    belt.dispose();
  }

  // Crisp gold buttons positioned cleanly outside the shirt/belly layer
  if (buttonCount > 0) {
    const btn = new THREE.SphereGeometry(0.017, 5, 4);
    for (let i = 0; i < buttonCount; i++) {
      const by = 0.62 - i * 0.13;
      const bz = (torsoRadiusAt(by) + GARMENT_LAYER_OFFSETS.trim) * sz;
      goldParts.push(prepGeoForMerge(btn, makeMatrix(0, by * sy, bz)));
    }
    btn.dispose();
  }
}

/**
 * Fitted arctic sweater / knit pullover wrapping the entire torso with a decorative chest stripe.
 */
function addArcticSweater(
  bodyParts: THREE.BufferGeometry[],
  sweaterColor: number,
  stripeColor: number,
  sx: number,
  sy: number,
  sz: number
): void {
  const bodyMat = makeMatrix(0, 0, 0, 0, 0, 0, sx, sy, sz);
  const sweater = createConformalTorsoShell(
    0.22,
    0.86,
    GARMENT_LAYER_OFFSETS.sweater,
    0,
    Math.PI * 2,
    12
  );
  bodyParts.push(prepGeoForMerge(sweater, bodyMat, sweaterColor));
  sweater.dispose();

  const stripe = createConformalTorsoShell(
    0.50,
    0.61,
    GARMENT_LAYER_OFFSETS.belt,
    0,
    Math.PI * 2,
    12
  );
  bodyParts.push(prepGeoForMerge(stripe, bodyMat, stripeColor));
  stripe.dispose();
}

function addBowtieAtCollar(
  bodyParts: THREE.BufferGeometry[],
  goldParts: THREE.BufferGeometry[],
  wingColor: number,
  sy: number,
  sz: number,
  metallicGold = false
): void {
  const y = 0.83;
  const z = (torsoRadiusAt(y) + GARMENT_LAYER_OFFSETS.neckwear) * sz;
  const wing = new THREE.ConeGeometry(0.052, 0.102, 5);
  const leftMat = makeMatrix(-0.05, y * sy, z, 0, 0, -Math.PI / 2);
  const rightMat = makeMatrix(0.05, y * sy, z, 0, 0, Math.PI / 2);
  if (metallicGold) {
    goldParts.push(prepGeoForMerge(wing, leftMat));
    goldParts.push(prepGeoForMerge(wing, rightMat));
  } else {
    bodyParts.push(prepGeoForMerge(wing, leftMat, wingColor));
    bodyParts.push(prepGeoForMerge(wing, rightMat, wingColor));
  }
  wing.dispose();

  const knot = new THREE.SphereGeometry(0.026, 5, 4);
  goldParts.push(prepGeoForMerge(knot, makeMatrix(0, y * sy, z + 0.012)));
  knot.dispose();
}

function addNecktieAtCollar(
  bodyParts: THREE.BufferGeometry[],
  goldParts: THREE.BufferGeometry[],
  tieColor: number,
  sy: number,
  sz: number
): void {
  const yKnot = 0.825;
  const zKnot = (torsoRadiusAt(yKnot) + GARMENT_LAYER_OFFSETS.neckwear) * sz;
  const knot = new THREE.SphereGeometry(0.028, 5, 4);
  bodyParts.push(prepGeoForMerge(knot, makeMatrix(0, yKnot * sy, zKnot), tieColor));
  knot.dispose();

  const blade = new THREE.ConeGeometry(0.042, 0.21, 4);
  const yBlade = 0.70;
  const zBlade = (torsoRadiusAt(yBlade) + GARMENT_LAYER_OFFSETS.trim) * sz;
  bodyParts.push(
    prepGeoForMerge(blade, makeMatrix(0, yBlade * sy, zBlade, -0.32, 0, Math.PI, 1, 1, 0.32), tieColor)
  );
  blade.dispose();

  // Gold tie pin resting cleanly outside the tie blade
  const pin = new THREE.BoxGeometry(0.05, 0.012, 0.014);
  const yPin = 0.73;
  const zPin = (torsoRadiusAt(yPin) + GARMENT_LAYER_OFFSETS.neckwear + 0.006) * sz;
  goldParts.push(prepGeoForMerge(pin, makeMatrix(0, yPin * sy, zPin)));
  pin.dispose();
}

function addScarfAtNeck(
  bodyParts: THREE.BufferGeometry[],
  ringColor: number,
  tailColor: number,
  sx: number,
  sy: number,
  sz: number
): void {
  const yNeck = 0.855;
  const rNeck = torsoRadiusAt(yNeck) + GARMENT_LAYER_OFFSETS.neckwear;
  const ring = new THREE.TorusGeometry(rNeck, 0.044, 6, 12);
  bodyParts.push(
    prepGeoForMerge(ring, makeMatrix(0, yNeck * sy, 0.008, Math.PI / 2, 0, 0, sx, sz, 1), ringColor)
  );
  ring.dispose();

  // Fitted scarf tail resting cleanly along the front-right chest curve above sweater/coat
  const yTail = 0.67;
  const rTail = torsoRadiusAt(yTail) + GARMENT_LAYER_OFFSETS.neckwear + 0.004;
  const ang = 0.32;
  const tail = new THREE.BoxGeometry(0.09, 0.22, 0.032);
  bodyParts.push(
    prepGeoForMerge(
      tail,
      makeMatrix(
        Math.sin(ang) * rTail * sx,
        yTail * sy,
        Math.cos(ang) * rTail * sz,
        -0.34,
        ang,
        -0.1
      ),
      tailColor
    )
  );
  tail.dispose();
}

function addFurCollar(
  bodyParts: THREE.BufferGeometry[],
  collarColor: number,
  sx: number,
  sy: number,
  sz: number
): void {
  const y = 0.85;
  const r = torsoRadiusAt(y) + GARMENT_LAYER_OFFSETS.neckwear;
  const puff = new THREE.SphereGeometry(0.052, 5, 4);
  for (let i = 0; i < 7; i++) {
    const a = (i / 7) * Math.PI * 2;
    bodyParts.push(
      prepGeoForMerge(
        puff,
        makeMatrix(Math.sin(a) * r * sx, y * sy, Math.cos(a) * r * sz, 0, 0, 0, 1.24, 0.82, 1.04),
        collarColor
      )
    );
  }
  puff.dispose();
}

function addTopHatParts(
  headAccParts: THREE.BufferGeometry[],
  headGoldParts: THREE.BufferGeometry[],
  hatColor: number,
  tiltZ = -0.07
): void {
  // Seated cleanly above the skull crown (y=0.286) so the skull never pokes through the brim
  const hatBase = makeMatrix(0, 0.276, -0.008, -0.04, 0, tiltZ);
  const brim = new THREE.CylinderGeometry(0.295, 0.305, 0.032, 12);
  const crown = new THREE.CylinderGeometry(0.185, 0.205, 0.285, 12);
  const band = new THREE.CylinderGeometry(0.212, 0.214, 0.052, 12);

  headAccParts.push(prepGeoForMerge(brim, hatBase.clone(), hatColor));
  headAccParts.push(
    prepGeoForMerge(crown, hatBase.clone().multiply(makeMatrix(0, 0.155, 0)), hatColor)
  );
  headGoldParts.push(
    prepGeoForMerge(band, hatBase.clone().multiply(makeMatrix(0, 0.05, 0)))
  );

  brim.dispose();
  crown.dispose();
  band.dispose();
}

function addClubBeanieParts(
  headAccParts: THREE.BufferGeometry[],
  capColor: number,
  cuffColor: number,
  pomColor: number
): void {
  // Scaled elliptically (1.06, 1.01, 1.03) to wrap the (1.05, 0.97, 1.01) skull cleanly with +epsilon clearance
  const dome = new THREE.SphereGeometry(0.304, 10, 5, 0, Math.PI * 2, 0, Math.PI * 0.52);
  const cuff = new THREE.TorusGeometry(0.286, 0.044, 5, 12);
  const pom = new THREE.SphereGeometry(0.066, 6, 4);

  const capMat = makeMatrix(0, 0.098, -0.012, -0.16, 0, 0.04, 1.06, 1.01, 1.03);
  headAccParts.push(prepGeoForMerge(dome, capMat.clone(), capColor));
  headAccParts.push(
    prepGeoForMerge(cuff, capMat.clone().multiply(makeMatrix(0, 0.016, 0, Math.PI / 2, 0, 0)), cuffColor)
  );
  headAccParts.push(
    prepGeoForMerge(pom, capMat.clone().multiply(makeMatrix(0, 0.325, -0.02)), pomColor)
  );

  dome.dispose();
  cuff.dispose();
  pom.dispose();
}

function getCachedPresetGeos(
  preset: ChibiPenguinPreset,
  featherColorOverride?: number
): CachedPresetGeos {
  const style = CHIBI_PRESET_STYLES[preset];
  const featherColor = featherColorOverride ?? style.featherColor;
  const cacheKey = `${preset}:${featherColor.toString(16)}`;
  const cached = presetGeoCache.get(cacheKey);
  if (cached) return cached;

  const [sx, sy, sz] = style.bodyScale;
  const bodyMat = makeMatrix(0, 0, 0, 0, 0, 0, sx, sy, sz);
  const bodyParts: THREE.BufferGeometry[] = [];
  const bodyGoldParts: THREE.BufferGeometry[] = [];
  const headParts: THREE.BufferGeometry[] = [];
  const headAccParts: THREE.BufferGeometry[] = [];
  const headGoldParts: THREE.BufferGeometry[] = [];
  const headGlassParts: THREE.BufferGeometry[] = [];
  const headVisorParts: THREE.BufferGeometry[] = [];
  const headDarkLensParts: THREE.BufferGeometry[] = [];

  // ===== 1. Sleek Chibi Vinyl Body (Lathe Torso + Conformal Cream Belly + Cute Tail) =====
  const torsoSrc = createChibiTorsoLathe();
  bodyParts.push(prepGeoForMerge(torsoSrc, bodyMat, featherColor));
  torsoSrc.dispose();

  // Conformal cream belly patch that hugs TORSO_PROFILE flush (+belly offset).
  // Omitted under full wrap-around knit sweaters (scarf) to save triangles and prevent hidden overlap.
  if (preset !== 'scarf') {
    const bellySrc = createConformalTorsoShell(
      0.14,
      0.87,
      GARMENT_LAYER_OFFSETS.belly,
      -0.78,
      1.56,
      8
    );
    bodyParts.push(prepGeoForMerge(bellySrc, bodyMat, style.bellyColor));
    bellySrc.dispose();
  }

  const tailSrc = new THREE.ConeGeometry(0.082, 0.13, 5);
  bodyParts.push(
    prepGeoForMerge(
      tailSrc,
      makeMatrix(0, 0.21 * sy, -(torsoRadiusAt(0.21) + 0.03) * sz, -1.15, 0, 0),
      featherColor
    )
  );
  tailSrc.dispose();

  // ===== 2. Chibi Vinyl Head (Round Skull + Soft Cheeks + Rosy Blush + Catchlights + Upper Beak) =====
  const skullSrc = new THREE.SphereGeometry(0.295, 11, 8);
  headParts.push(
    prepGeoForMerge(skullSrc, makeMatrix(0, 0, 0, 0, 0, 0, 1.05, 0.97, 1.01), featherColor)
  );
  skullSrc.dispose();

  const cheekSrc = new THREE.SphereGeometry(0.142, 6, 4);
  headParts.push(
    prepGeoForMerge(cheekSrc, makeMatrix(-0.098, -0.044, 0.214, 0, 0, 0, 0.95, 0.94, 0.52), style.bellyColor)
  );
  headParts.push(
    prepGeoForMerge(cheekSrc, makeMatrix(0.098, -0.044, 0.214, 0, 0, 0, 0.95, 0.94, 0.52), style.bellyColor)
  );
  cheekSrc.dispose();

  const blushSrc = new THREE.SphereGeometry(0.038, 5, 4);
  headParts.push(
    prepGeoForMerge(blushSrc, makeMatrix(-0.158, -0.052, 0.258, 0, -0.35, 0, 1.25, 0.65, 0.35), style.blushColor)
  );
  headParts.push(
    prepGeoForMerge(blushSrc, makeMatrix(0.158, -0.052, 0.258, 0, 0.35, 0, 1.25, 0.65, 0.35), style.blushColor)
  );
  blushSrc.dispose();

  const catchSrc = new THREE.SphereGeometry(0.014, 5, 4);
  headParts.push(prepGeoForMerge(catchSrc, makeMatrix(-0.09, 0.046, 0.298), 0xffffff));
  headParts.push(prepGeoForMerge(catchSrc, makeMatrix(0.122, 0.046, 0.298), 0xffffff));
  catchSrc.dispose();

  const upperBeakSrc = new THREE.SphereGeometry(0.072, 7, 5);
  headParts.push(
    prepGeoForMerge(
      upperBeakSrc,
      makeMatrix(0, -0.034, 0.305, 0.1, 0, 0, 1.12, 0.55, 1.18),
      style.beakColor
    )
  );
  upperBeakSrc.dispose();

  // ===== 3. Fitted Modular Outfits & Accessories =====
  if (preset === 'dealer') {
    // Casino Dealer: elliptical forehead band + hollow arched emerald visor seated above eyes + tuxedo vest
    const band = new THREE.TorusGeometry(0.288, 0.026, 6, 14);
    headAccParts.push(
      prepGeoForMerge(band, makeMatrix(0, 0.145, 0.005, Math.PI / 2 - 0.14, 0, 0, 1.06, 1.03, 1), 0xf8fafc)
    );
    band.dispose();

    const goldRim = new THREE.TorusGeometry(0.291, 0.011, 4, 14);
    headGoldParts.push(
      prepGeoForMerge(goldRim, makeMatrix(0, 0.164, 0.005, Math.PI / 2 - 0.14, 0, 0, 1.06, 1.03, 1))
    );
    goldRim.dispose();

    // Hollow curved visor brim starting strictly outside the headband so it never slices through the skull
    const visorBrim = new THREE.RingGeometry(0.278, 0.445, 10, 1, Math.PI * 0.08, Math.PI * 0.84);
    headVisorParts.push(
      prepGeoForMerge(visorBrim, makeMatrix(0, 0.142, 0.016, Math.PI / 2 + 0.14, 0, 0, 1.04, 1.0, 1.0))
    );
    visorBrim.dispose();

    addTailoredCoatOrVest(bodyParts, bodyGoldParts, {
      coatColor: 0x16202e,
      shirtColor: 0xf8fafc,
      lapelColor: 0x059669,
      beltColor: 0x0f172a,
      buttonCount: 2,
      sx,
      sy,
      sz,
    });
    addBowtieAtCollar(bodyParts, bodyGoldParts, 0x10b981, sy, sz, false);
  } else if (preset === 'vip_player') {
    // VIP Player: jaunty top hat + midnight tuxedo + crisp shirt + gold cummerbund + metallic gold bowtie
    addTopHatParts(headAccParts, headGoldParts, 0x141d2c, -0.07);
    addTailoredCoatOrVest(bodyParts, bodyGoldParts, {
      coatColor: 0x17253a,
      shirtColor: 0xfcfbf7,
      lapelColor: 0x0f172a,
      goldBelt: true,
      buttonCount: 2,
      sx,
      sy,
      sz,
    });
    addBowtieAtCollar(bodyParts, bodyGoldParts, 0xf5bd45, sy, sz, true);
  } else if (preset === 'tophat') {
    // Aristocrat High-Roller (Sir Reginald): burgundy gala coat + cream waistcoat + gold tie + pocket chain + top hat
    addTopHatParts(headAccParts, headGoldParts, 0x1a1d2a, 0.05);
    addTailoredCoatOrVest(bodyParts, bodyGoldParts, {
      coatColor: 0x5c1828,
      shirtColor: 0xf5ebd6,
      lapelColor: 0x3b0f1a,
      goldBelt: true,
      openHalfAngle: 0.48,
      buttonCount: 2,
      sx,
      sy,
      sz,
    });
    addNecktieAtCollar(bodyParts, bodyGoldParts, 0xd97706, sy, sz);

    // Subtle pocket-watch chain arc on right hip strictly outside the coat shell
    const chain = new THREE.TorusGeometry(0.062, 0.008, 4, 8, Math.PI);
    const rChain = torsoRadiusAt(0.46) + GARMENT_LAYER_OFFSETS.trim;
    const chainAng = 0.34;
    bodyGoldParts.push(
      prepGeoForMerge(
        chain,
        makeMatrix(
          Math.sin(chainAng) * rChain * sx,
          0.48 * sy,
          Math.cos(chainAng) * rChain * sz,
          0,
          chainAng,
          Math.PI
        )
      )
    );
    chain.dispose();
  } else if (preset === 'monocle') {
    // Arctic Socialite (Lady Frost): golden monocle clear of eye/eyelid + seated crystal fascinator + arctic tweed
    const ring = new THREE.TorusGeometry(0.072, 0.011, 5, 10);
    headGoldParts.push(prepGeoForMerge(ring, makeMatrix(0.108, 0.03, 0.326, 0, 0.2, 0)));
    ring.dispose();

    const lens = new THREE.CircleGeometry(0.064, 8);
    headGlassParts.push(prepGeoForMerge(lens, makeMatrix(0.108, 0.03, 0.326, 0, 0.2, 0)));
    lens.dispose();

    // Fine gold temple arm anchoring the monocle to the side of the head
    const arm = new THREE.BoxGeometry(0.012, 0.012, 0.14);
    headGoldParts.push(prepGeoForMerge(arm, makeMatrix(0.215, 0.025, 0.265, 0, -0.58, 0)));
    arm.dispose();

    // Seated gold fascinator base + crystal gem
    const fascinatorBase = new THREE.CylinderGeometry(0.056, 0.064, 0.022, 6);
    headGoldParts.push(prepGeoForMerge(fascinatorBase, makeMatrix(-0.08, 0.278, 0.042, 0.08, 0, 0.24)));
    fascinatorBase.dispose();

    const gem = new THREE.OctahedronGeometry(0.058, 0);
    headGlassParts.push(prepGeoForMerge(gem, makeMatrix(-0.085, 0.318, 0.048, 0.08, 0, 0.24)));
    gem.dispose();

    addTailoredCoatOrVest(bodyParts, bodyGoldParts, {
      coatColor: 0x2f5373,
      shirtColor: 0xf1f5f9,
      beltColor: 0x1e3a5f,
      yMin: 0.22,
      openHalfAngle: 0.42,
      buttonCount: 2,
      sx,
      sy,
      sz,
    });
    addFurCollar(bodyParts, 0xf1f5f9, sx, sy, sz);

    // Pearl necklace fitted cleanly outside the shirt/coat below the fur collar
    const pearl = new THREE.SphereGeometry(0.019, 4, 4);
    const yP = 0.77;
    const rP = torsoRadiusAt(yP) + GARMENT_LAYER_OFFSETS.trim;
    for (let i = -2; i <= 2; i++) {
      const a = i * 0.24;
      bodyParts.push(
        prepGeoForMerge(
          pearl,
          makeMatrix(Math.sin(a) * rP * sx, yP * sy, Math.cos(a) * rP * sz),
          0xffffff
        )
      );
    }
    pearl.dispose();
  } else if (preset === 'sunglasses') {
    // Cool High-Roller: round dark sunglasses positioned cleanly in front of eyes/eyelids + temple arms + tufts
    const rim = new THREE.TorusGeometry(0.066, 0.011, 5, 10);
    const darkLens = new THREE.CylinderGeometry(0.061, 0.061, 0.012, 10);
    const templeArm = new THREE.BoxGeometry(0.012, 0.014, 0.21);
    for (const side of [-1, 1]) {
      const yaw = side * 0.14;
      headGoldParts.push(prepGeoForMerge(rim, makeMatrix(side * 0.106, 0.032, 0.328, 0, yaw, 0)));
      headDarkLensParts.push(
        prepGeoForMerge(darkLens, makeMatrix(side * 0.106, 0.032, 0.327, Math.PI / 2, 0, -yaw))
      );
      headGoldParts.push(
        prepGeoForMerge(templeArm, makeMatrix(side * 0.242, 0.034, 0.232, 0, -side * 0.56, 0))
      );
    }
    rim.dispose();
    darkLens.dispose();
    templeArm.dispose();

    const bridge = new THREE.BoxGeometry(0.072, 0.015, 0.016);
    headGoldParts.push(prepGeoForMerge(bridge, makeMatrix(0, 0.044, 0.332)));
    bridge.dispose();

    const tuft = new THREE.ConeGeometry(0.028, 0.12, 5);
    headGoldParts.push(prepGeoForMerge(tuft, makeMatrix(-0.185, 0.178, 0.095, 0, 0, 0.72)));
    headGoldParts.push(prepGeoForMerge(tuft, makeMatrix(0.185, 0.178, 0.095, 0, 0, -0.72)));
    tuft.dispose();

    addTailoredCoatOrVest(bodyParts, bodyGoldParts, {
      coatColor: 0x262936,
      lapelColor: 0x3b3f54,
      goldBelt: true,
      openHalfAngle: 0.46,
      buttonCount: 0,
      sx,
      sy,
      sz,
    });
    addScarfAtNeck(bodyParts, 0xbe123c, 0xf59e0b, sx, sy, sz);
  } else if (preset === 'bowtie') {
    // Arctic Club Regular: emerald club beanie + warm tweed vest + dress shirt + emerald bowtie
    addClubBeanieParts(headAccParts, 0x0f766e, 0xf5bd45, 0xf8fafc);
    addTailoredCoatOrVest(bodyParts, bodyGoldParts, {
      coatColor: 0x3b5263,
      shirtColor: 0xf8f5eb,
      beltColor: 0x7c4a21,
      openHalfAngle: 0.42,
      buttonCount: 2,
      sx,
      sy,
      sz,
    });
    addBowtieAtCollar(bodyParts, bodyGoldParts, 0x10b981, sy, sz, false);
  } else if (preset === 'scarf') {
    // Cozy Arctic Guest: terracotta pom beanie + knit alpine sweater with stripe + warm knit scarf
    addClubBeanieParts(headAccParts, 0xc2410c, 0xf5f0e1, 0xf5bd45);
    addArcticSweater(bodyParts, 0x1e4d6b, 0xf5bd45, sx, sy, sz);
    addScarfAtNeck(bodyParts, 0xd97706, 0xf5bd45, sx, sy, sz);
  } else if (preset === 'bartender') {
    // Iceberg Lounge Bartender: crisp shirt + dark vest + crimson waist apron + crimson bowtie (+ shaker in wing)
    addTailoredCoatOrVest(bodyParts, bodyGoldParts, {
      coatColor: 0x192334,
      shirtColor: 0xf8fafc,
      beltColor: 0xbe123c,
      openHalfAngle: 0.44,
      buttonCount: 2,
      sx,
      sy,
      sz,
    });
    addBowtieAtCollar(bodyParts, bodyGoldParts, 0xe11d48, sy, sz, false);
  }

  const result: CachedPresetGeos = {
    bodyGeo: mergeAndDispose(bodyParts),
    bodyGoldGeo: bodyGoldParts.length > 0 ? mergeAndDispose(bodyGoldParts) : null,
    headGeo: mergeAndDispose(headParts),
    headAccessoryGeo: headAccParts.length > 0 ? mergeAndDispose(headAccParts) : null,
    headGoldGeo: headGoldParts.length > 0 ? mergeAndDispose(headGoldParts) : null,
    headGlassGeo: headGlassParts.length > 0 ? mergeAndDispose(headGlassParts) : null,
    headVisorGeo: headVisorParts.length > 0 ? mergeAndDispose(headVisorParts) : null,
    headDarkLensGeo: headDarkLensParts.length > 0 ? mergeAndDispose(headDarkLensParts) : null,
  };

  presetGeoCache.set(cacheKey, result);
  return result;
}

/**
 * Modular Chibi Vinyl / Arctic Toy Penguin Builder.
 * Reuses cached BufferGeometries & lightweight satin-matte vinyl materials across all instances.
 */
export class PenguinChibiBuilder {
  public static build(
    preset: ChibiPenguinPreset,
    options: ChibiPenguinBuildOptions = {}
  ): ChibiPenguinRig {
    const { seated = false, scale = 1, castShadow = false, featherColor } = options;
    const style = CHIBI_PRESET_STYLES[preset];
    const resolvedFeather = featherColor ?? style.featherColor;
    const mats = getSharedMaterials();
    const prims = getSharedPrimitives();
    const matFeathers = getFeatherMaterial(resolvedFeather);
    const geos = getCachedPresetGeos(preset, resolvedFeather);

    const group = new THREE.Group();
    const bodyPivot = new THREE.Group();
    group.add(bodyPivot);

    // 1. Body mesh (1 draw call)
    const bodyMesh = new THREE.Mesh(geos.bodyGeo, mats.vinylBody);
    bodyMesh.castShadow = castShadow;
    bodyMesh.receiveShadow = castShadow;
    freezeStaticObject(bodyMesh);
    bodyPivot.add(bodyMesh);

    if (geos.bodyGoldGeo) {
      const bodyGold = new THREE.Mesh(geos.bodyGoldGeo, mats.gold);
      freezeStaticObject(bodyGold);
      bodyPivot.add(bodyGold);
    }

    // 2. Head group + dedicated headAnchor socket for headwear/eyewear accessories
    const head = new THREE.Group();
    head.position.set(0, style.headY, 0.015);
    head.scale.setScalar(style.headScale);
    bodyPivot.add(head);

    const headAnchor = new THREE.Group();
    headAnchor.name = 'HeadAccessoryAnchor';
    head.add(headAnchor);

    const headMesh = new THREE.Mesh(geos.headGeo, mats.vinylBody);
    headMesh.castShadow = castShadow;
    freezeStaticObject(headMesh);
    head.add(headMesh);

    // Glossy button eyes
    const eyesMesh = new THREE.Mesh(prims.buttonEyesGeo, mats.buttonEye);
    freezeStaticObject(eyesMesh);
    head.add(eyesMesh);

    // Optional head accessory layers mounted on headAnchor
    if (geos.headAccessoryGeo) {
      const accMesh = new THREE.Mesh(geos.headAccessoryGeo, mats.vinylAccessory);
      accMesh.castShadow = castShadow;
      freezeStaticObject(accMesh);
      headAnchor.add(accMesh);
    }
    if (geos.headGoldGeo) {
      const goldMesh = new THREE.Mesh(geos.headGoldGeo, mats.gold);
      freezeStaticObject(goldMesh);
      headAnchor.add(goldMesh);
    }
    if (geos.headGlassGeo) {
      const glassMesh = new THREE.Mesh(geos.headGlassGeo, mats.iceLens);
      freezeStaticObject(glassMesh);
      headAnchor.add(glassMesh);
    }
    if (geos.headVisorGeo) {
      const visorMesh = new THREE.Mesh(geos.headVisorGeo, mats.casinoVisor);
      freezeStaticObject(visorMesh);
      headAnchor.add(visorMesh);
    }
    if (geos.headDarkLensGeo) {
      const lensMesh = new THREE.Mesh(geos.headDarkLensGeo, mats.darkLens);
      freezeStaticObject(lensMesh);
      headAnchor.add(lensMesh);
    }

    // Eyelids for micro-blinking & sleepy/folded expressions
    const eyelidsMesh = new THREE.Mesh(prims.eyelidsGeo, matFeathers);
    eyelidsMesh.position.set(0, 0.03, 0.268);
    eyelidsMesh.rotation.x = -Math.PI * 0.68;
    head.add(eyelidsMesh);

    // Articulated lower beak
    const lowerBeak = new THREE.Group();
    lowerBeak.position.set(0, -0.052, 0.278);
    const lowerBeakMesh = new THREE.Mesh(prims.lowerBeakGeo, mats.beakFoot);
    freezeStaticObject(lowerBeakMesh);
    lowerBeak.add(lowerBeakMesh);
    head.add(lowerBeak);

    // 3. Short stubby rounded flippers fitted outside the tailored coat/sweater shoulder clearance
    const shoulderY = 0.73;
    const wingX = (torsoRadiusAt(shoulderY) + GARMENT_LAYER_OFFSETS.wingShoulder) * style.bodyScale[0];
    const wingY = shoulderY * style.bodyScale[1];

    const leftWing = new THREE.Group();
    leftWing.position.set(-wingX, wingY, 0.02);
    const lwMesh = new THREE.Mesh(prims.wingGeo, matFeathers);
    lwMesh.position.set(-0.032, -0.135, 0.008);
    lwMesh.castShadow = castShadow;
    freezeStaticObject(lwMesh);
    leftWing.add(lwMesh);
    leftWing.rotation.z = 0.28;
    bodyPivot.add(leftWing);

    const rightWing = new THREE.Group();
    rightWing.position.set(wingX, wingY, 0.02);
    const rwMesh = new THREE.Mesh(prims.wingGeo, matFeathers);
    rwMesh.position.set(0.032, -0.135, 0.008);
    rwMesh.castShadow = castShadow;
    freezeStaticObject(rwMesh);
    rightWing.add(rwMesh);
    rightWing.rotation.z = -0.28;
    bodyPivot.add(rightWing);

    if (preset === 'bartender') {
      const shaker = new THREE.Mesh(prims.shakerGeo, mats.shaker);
      shaker.position.set(0.045, -0.24, 0.12);
      shaker.rotation.x = 0.42;
      freezeStaticObject(shaker);
      rightWing.add(shaker);
    }

    // 4. Short warm-orange vinyl feet
    const baseFootY = 0.04;
    const footZ = seated ? 0.22 : 0.09;
    const leftFoot = new THREE.Mesh(prims.footGeo, mats.beakFoot);
    leftFoot.position.set(-0.14, baseFootY, footZ);
    leftFoot.rotation.y = 0.18;
    leftFoot.castShadow = castShadow;

    const rightFoot = new THREE.Mesh(prims.footGeo, mats.beakFoot);
    rightFoot.position.set(0.14, baseFootY, footZ);
    rightFoot.rotation.y = -0.18;
    rightFoot.castShadow = castShadow;

    group.add(leftFoot, rightFoot);

    const baseBodyY = seated ? 0.08 : 0;
    bodyPivot.position.y = baseBodyY;
    group.scale.setScalar(scale);

    return {
      preset,
      group,
      bodyPivot,
      head,
      headAnchor,
      lowerBeak,
      eyelidsMesh,
      leftWing,
      rightWing,
      leftFoot,
      rightFoot,
      baseHeadY: style.headY,
      baseBodyY,
      baseFootY,
    };
  }

  /**
   * Computes the effective triangle count of a built rig (useful for performance budgets & tests).
   */
  public static countTriangles(root: THREE.Object3D): number {
    let total = 0;
    root.traverse((obj) => {
      if (obj instanceof THREE.Mesh) {
        const geo = obj.geometry;
        if (geo.index) {
          total += geo.index.count / 3;
        } else {
          const pos = geo.getAttribute('position');
          if (pos) total += pos.count / 3;
        }
      }
    });
    return Math.round(total);
  }
}

/**
 * Cleanly disposes all shared geometries and materials cached by PenguinChibiBuilder.
 * Call when tearing down the 3D casino world.
 */
export function disposeChibiPenguinResources(): void {
  for (const geos of presetGeoCache.values()) {
    geos.bodyGeo.dispose();
    geos.bodyGoldGeo?.dispose();
    geos.headGeo.dispose();
    geos.headAccessoryGeo?.dispose();
    geos.headGoldGeo?.dispose();
    geos.headGlassGeo?.dispose();
    geos.headVisorGeo?.dispose();
    geos.headDarkLensGeo?.dispose();
  }
  presetGeoCache.clear();

  if (sharedPrimitives) {
    sharedPrimitives.wingGeo.dispose();
    sharedPrimitives.footGeo.dispose();
    sharedPrimitives.eyelidsGeo.dispose();
    sharedPrimitives.lowerBeakGeo.dispose();
    sharedPrimitives.buttonEyesGeo.dispose();
    sharedPrimitives.shakerGeo.dispose();
    sharedPrimitives = null;
  }

  if (sharedMats) {
    sharedMats.vinylBody.dispose();
    sharedMats.vinylAccessory.dispose();
    sharedMats.buttonEye.dispose();
    sharedMats.beakFoot.dispose();
    sharedMats.gold.dispose();
    sharedMats.casinoVisor.dispose();
    sharedMats.iceLens.dispose();
    sharedMats.darkLens.dispose();
    sharedMats.shaker.dispose();
    for (const m of sharedMats.feathers.values()) {
      m.dispose();
    }
    sharedMats.feathers.clear();
    sharedMats = null;
  }
}
