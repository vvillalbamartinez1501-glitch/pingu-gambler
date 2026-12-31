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

export const CHIBI_PRESET_STYLES: Record<ChibiPenguinPreset, ChibiPenguinStyle> = {
  dealer: {
    variant: 'gentoo',
    featherColor: 0x162436,
    bellyColor: 0xf7f1e3,
    blushColor: 0xf497a9,
    beakColor: 0xf59e0b,
    bodyScale: [1.0, 1.0, 0.98],
    headScale: 1.02,
    headY: 1.01,
  },
  vip_player: {
    variant: 'emperor',
    featherColor: 0x142235,
    bellyColor: 0xfaf4e6,
    blushColor: 0xf598aa,
    beakColor: 0xf59e0b,
    bodyScale: [1.02, 1.02, 1.0],
    headScale: 1.03,
    headY: 1.03,
  },
  tophat: {
    variant: 'emperor',
    featherColor: 0x152538,
    bellyColor: 0xf8f2e4,
    blushColor: 0xf497a9,
    beakColor: 0xf59e0b,
    bodyScale: [0.98, 1.04, 0.96],
    headScale: 1.0,
    headY: 1.04,
  },
  monocle: {
    variant: 'royal',
    featherColor: 0x1c3148,
    bellyColor: 0xf7f1e4,
    blushColor: 0xf59fb0,
    beakColor: 0xf6a619,
    bodyScale: [0.96, 1.01, 0.95],
    headScale: 1.0,
    headY: 1.02,
  },
  sunglasses: {
    variant: 'rockhopper',
    featherColor: 0x132030,
    bellyColor: 0xf5efe0,
    blushColor: 0xf28ea1,
    beakColor: 0xf97316,
    bodyScale: [1.05, 0.96, 1.01],
    headScale: 1.04,
    headY: 0.98,
  },
  bowtie: {
    variant: 'gentoo',
    featherColor: 0x1a2f46,
    bellyColor: 0xf8f2e5,
    blushColor: 0xf69bad,
    beakColor: 0xf59e0b,
    bodyScale: [1.03, 0.99, 1.0],
    headScale: 1.02,
    headY: 1.0,
  },
  scarf: {
    variant: 'gentoo',
    featherColor: 0x1d334c,
    bellyColor: 0xf9f3e6,
    blushColor: 0xf69eb0,
    beakColor: 0xf59e0b,
    bodyScale: [1.02, 0.98, 1.0],
    headScale: 1.03,
    headY: 0.99,
  },
  bartender: {
    variant: 'gentoo',
    featherColor: 0x162638,
    bellyColor: 0xf7f0e2,
    blushColor: 0xf497a9,
    beakColor: 0xf59e0b,
    bodyScale: [1.0, 1.0, 0.98],
    headScale: 1.02,
    headY: 1.01,
  },
};

export function variantForPreset(preset: ChibiPenguinPreset): PenguinVariant {
  return CHIBI_PRESET_STYLES[preset].variant;
}

// ===== Shared Chibi Vinyl Materials =====
// Satin-matte vinyl finish: soft specular roll-off, lightweight MeshStandardMaterial (no heavy PBR textures)
interface SharedMaterials {
  vinylBody: THREE.MeshStandardMaterial;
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
    }),
    casinoVisor: new THREE.MeshStandardMaterial({
      color: 0x10b981,
      emissive: 0x064e3b,
      emissiveIntensity: 0.28,
      roughness: 0.16,
      metalness: 0.08,
      transparent: true,
      opacity: 0.64,
      side: THREE.DoubleSide,
    }),
    iceLens: new THREE.MeshStandardMaterial({
      color: 0x7dd3fc,
      roughness: 0.12,
      metalness: 0.18,
      transparent: true,
      opacity: 0.48,
      side: THREE.DoubleSide,
    }),
    darkLens: new THREE.MeshStandardMaterial({
      color: 0x0b1220,
      roughness: 0.1,
      metalness: 0.35,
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

  // Short stubby rounded vinyl flipper (~60 tris)
  const wingGeo = new THREE.SphereGeometry(0.11, 7, 5);
  wingGeo.scale(0.48, 1.65, 0.88);

  // Cute plump amber-orange foot (~48 tris)
  const footGeo = new THREE.SphereGeometry(0.098, 6, 4);
  footGeo.scale(1.06, 0.42, 1.38);

  // Paired eyelids for micro-blink (~72 tris total)
  const lidBase = new THREE.SphereGeometry(0.056, 6, 4, 0, Math.PI * 2, 0, Math.PI * 0.55);
  const leftLid = prepGeoForMerge(lidBase, makeMatrix(-0.115, 0, 0));
  const rightLid = prepGeoForMerge(lidBase, makeMatrix(0.115, 0, 0));
  lidBase.dispose();
  const eyelidsGeo = mergeAndDispose([leftLid, rightLid]);

  // Glossy black vinyl button eyes (~84 tris total)
  const eyeBase = new THREE.SphereGeometry(0.05, 7, 4);
  const leftEye = prepGeoForMerge(eyeBase, makeMatrix(-0.115, 0.032, 0.285, 0, 0, 0, 1, 1.08, 0.65));
  const rightEye = prepGeoForMerge(eyeBase, makeMatrix(0.115, 0.032, 0.285, 0, 0, 0, 1, 1.08, 0.65));
  eyeBase.dispose();
  const buttonEyesGeo = mergeAndDispose([leftEye, rightEye]);

  // Articulated lower beak half (~40 tris)
  const lowerBeakGeo = new THREE.SphereGeometry(0.062, 6, 4);
  lowerBeakGeo.scale(0.95, 0.42, 1.05);
  lowerBeakGeo.translate(0, -0.008, 0.032);

  // Bartender shaker (~36 tris)
  const shakerGeo = new THREE.CylinderGeometry(0.052, 0.042, 0.2, 8);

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
  headGoldGeo: THREE.BufferGeometry | null;
  headGlassGeo: THREE.BufferGeometry | null;
  headVisorGeo: THREE.BufferGeometry | null;
  headDarkLensGeo: THREE.BufferGeometry | null;
}

const presetGeoCache = new Map<string, CachedPresetGeos>();

/**
 * Creates a smooth chibi pear/vinyl torso using a compact LatheGeometry.
 * 12 radial segments x 7 vertical steps = ~168 triangles.
 */
function createChibiTorsoLathe(): THREE.BufferGeometry {
  const points: THREE.Vector2[] = [
    new THREE.Vector2(0.01, 0.07),
    new THREE.Vector2(0.24, 0.11),
    new THREE.Vector2(0.41, 0.26),
    new THREE.Vector2(0.44, 0.46),
    new THREE.Vector2(0.40, 0.68),
    new THREE.Vector2(0.34, 0.86),
    new THREE.Vector2(0.26, 0.99),
    new THREE.Vector2(0.01, 1.05),
  ];
  return new THREE.LatheGeometry(points, 12);
}

function addBowtieParts(
  target: THREE.BufferGeometry[],
  goldTarget: THREE.BufferGeometry[],
  y: number,
  z: number,
  wingColor: number,
  metallicGold = false
): void {
  const wing = new THREE.ConeGeometry(0.068, 0.125, 5);
  const leftMat = makeMatrix(-0.062, y, z, 0, 0, -Math.PI / 2);
  const rightMat = makeMatrix(0.062, y, z, 0, 0, Math.PI / 2);
  if (metallicGold) {
    goldTarget.push(prepGeoForMerge(wing, leftMat));
    goldTarget.push(prepGeoForMerge(wing, rightMat));
  } else {
    target.push(prepGeoForMerge(wing, leftMat, wingColor));
    target.push(prepGeoForMerge(wing, rightMat, wingColor));
  }
  wing.dispose();

  const knot = new THREE.SphereGeometry(0.034, 6, 4);
  goldTarget.push(prepGeoForMerge(knot, makeMatrix(0, y, z + 0.01)));
  knot.dispose();
}

function addVestParts(
  bodyParts: THREE.BufferGeometry[],
  goldParts: THREE.BufferGeometry[],
  vestColor: number,
  sx: number,
  sy: number,
  sz: number
): void {
  // Two rounded lapel/vest panels wrapping the chibi sides cleanly without clipping the cream belly
  const sidePanel = new THREE.SphereGeometry(0.38, 7, 5, -Math.PI * 0.45, Math.PI * 0.9, 0.25, Math.PI * 0.62);
  bodyParts.push(
    prepGeoForMerge(
      sidePanel,
      makeMatrix(-0.07 * sx, 0.56 * sy, 0.04 * sz, 0, -0.52, 0, 0.98 * sx, 0.94 * sy, 0.96 * sz),
      vestColor
    )
  );
  bodyParts.push(
    prepGeoForMerge(
      sidePanel,
      makeMatrix(0.07 * sx, 0.56 * sy, 0.04 * sz, 0, 0.52, 0, 0.98 * sx, 0.94 * sy, 0.96 * sz),
      vestColor
    )
  );
  sidePanel.dispose();

  // Subtle gold vest buttons on lower chest
  const btn = new THREE.SphereGeometry(0.022, 5, 4);
  for (let i = 0; i < 2; i++) {
    goldParts.push(
      prepGeoForMerge(btn, makeMatrix(0, (0.58 - i * 0.14) * sy, 0.39 * sz))
    );
  }
  btn.dispose();
}

function addTopHatParts(
  headParts: THREE.BufferGeometry[],
  headGoldParts: THREE.BufferGeometry[],
  tiltZ = -0.08
): void {
  const hatBase = makeMatrix(0, 0.29, -0.01, -0.04, 0, tiltZ);
  const brim = new THREE.CylinderGeometry(0.32, 0.33, 0.036, 14);
  const crown = new THREE.CylinderGeometry(0.20, 0.22, 0.32, 14);
  const band = new THREE.CylinderGeometry(0.224, 0.225, 0.058, 14);

  headParts.push(prepGeoForMerge(brim, hatBase.clone(), 0x161f2e));
  headParts.push(
    prepGeoForMerge(crown, hatBase.clone().multiply(makeMatrix(0, 0.17, 0)), 0x161f2e)
  );
  headGoldParts.push(
    prepGeoForMerge(band, hatBase.clone().multiply(makeMatrix(0, 0.055, 0)))
  );

  brim.dispose();
  crown.dispose();
  band.dispose();
}

function addClubBeanieParts(
  headParts: THREE.BufferGeometry[],
  capColor: number,
  cuffColor: number,
  pomColor: number
): void {
  const dome = new THREE.SphereGeometry(0.32, 10, 6, 0, Math.PI * 2, 0, Math.PI * 0.52);
  const cuff = new THREE.TorusGeometry(0.295, 0.048, 6, 14);
  const pom = new THREE.SphereGeometry(0.072, 6, 5);

  const capMat = makeMatrix(0, 0.11, -0.02, -0.18, 0, 0.06);
  headParts.push(prepGeoForMerge(dome, capMat.clone(), capColor));
  headParts.push(
    prepGeoForMerge(cuff, capMat.clone().multiply(makeMatrix(0, 0.02, 0, Math.PI / 2, 0, 0)), cuffColor)
  );
  headParts.push(
    prepGeoForMerge(pom, capMat.clone().multiply(makeMatrix(0, 0.34, -0.03)), pomColor)
  );

  dome.dispose();
  cuff.dispose();
  pom.dispose();
}

function addScarfParts(
  bodyParts: THREE.BufferGeometry[],
  ringColor: number,
  tailColor: number,
  sy: number
): void {
  const ring = new THREE.TorusGeometry(0.29, 0.064, 7, 14);
  const tail = new THREE.BoxGeometry(0.11, 0.28, 0.048);
  bodyParts.push(prepGeoForMerge(ring, makeMatrix(0, 0.89 * sy, 0.01, Math.PI / 2, 0, 0), ringColor));
  bodyParts.push(prepGeoForMerge(tail, makeMatrix(0.16, 0.72 * sy, 0.3, 0.08, 0.15, -0.22), tailColor));
  ring.dispose();
  tail.dispose();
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
  const bodyParts: THREE.BufferGeometry[] = [];
  const bodyGoldParts: THREE.BufferGeometry[] = [];
  const headParts: THREE.BufferGeometry[] = [];
  const headGoldParts: THREE.BufferGeometry[] = [];
  const headGlassParts: THREE.BufferGeometry[] = [];
  const headVisorParts: THREE.BufferGeometry[] = [];
  const headDarkLensParts: THREE.BufferGeometry[] = [];

  // ===== 1. Chibi Vinyl Body (Lathe Torso + Warm Cream Belly + Cute Tail) =====
  const torsoSrc = createChibiTorsoLathe();
  bodyParts.push(prepGeoForMerge(torsoSrc, makeMatrix(0, 0, 0, 0, 0, 0, sx, sy, sz), featherColor));
  torsoSrc.dispose();

  const bellySrc = new THREE.SphereGeometry(0.35, 9, 6);
  bodyParts.push(
    prepGeoForMerge(
      bellySrc,
      makeMatrix(0, 0.48 * sy, 0.21 * sz, 0, 0, 0, 0.92 * sx, 1.06 * sy, 0.56 * sz),
      style.bellyColor
    )
  );
  bellySrc.dispose();

  const tailSrc = new THREE.ConeGeometry(0.095, 0.14, 5);
  bodyParts.push(
    prepGeoForMerge(tailSrc, makeMatrix(0, 0.22 * sy, -0.4 * sz, -1.15, 0, 0), featherColor)
  );
  tailSrc.dispose();

  // ===== 2. Chibi Vinyl Head (Round Skull + Heart Cheeks + Rosy Blush + Catchlights + Upper Beak) =====
  const skullSrc = new THREE.SphereGeometry(0.32, 11, 8);
  headParts.push(
    prepGeoForMerge(skullSrc, makeMatrix(0, 0, 0, 0, 0, 0, 1.05, 0.97, 1.01), featherColor)
  );
  skullSrc.dispose();

  // Soft cream cheek pads forming the adorable chibi penguin face mask
  const cheekSrc = new THREE.SphereGeometry(0.155, 6, 4);
  headParts.push(
    prepGeoForMerge(cheekSrc, makeMatrix(-0.105, -0.048, 0.23, 0, 0, 0, 0.95, 0.94, 0.52), style.bellyColor)
  );
  headParts.push(
    prepGeoForMerge(cheekSrc, makeMatrix(0.105, -0.048, 0.23, 0, 0, 0, 0.95, 0.94, 0.52), style.bellyColor)
  );
  cheekSrc.dispose();

  // Subtle rosy coral vinyl blush under the eyes
  const blushSrc = new THREE.SphereGeometry(0.042, 6, 4);
  headParts.push(
    prepGeoForMerge(blushSrc, makeMatrix(-0.172, -0.056, 0.268, 0, -0.35, 0, 1.25, 0.65, 0.35), style.blushColor)
  );
  headParts.push(
    prepGeoForMerge(blushSrc, makeMatrix(0.172, -0.056, 0.268, 0, 0.35, 0, 1.25, 0.65, 0.35), style.blushColor)
  );
  blushSrc.dispose();

  // Crisp white vinyl catchlight dots on the glossy button eyes
  const catchSrc = new THREE.SphereGeometry(0.015, 5, 4);
  headParts.push(prepGeoForMerge(catchSrc, makeMatrix(-0.098, 0.05, 0.318), 0xffffff));
  headParts.push(prepGeoForMerge(catchSrc, makeMatrix(0.132, 0.05, 0.318), 0xffffff));
  catchSrc.dispose();

  // Upper beak (rounded chibi orange bill; lower half is articulated separately)
  const upperBeakSrc = new THREE.SphereGeometry(0.078, 7, 5);
  headParts.push(
    prepGeoForMerge(
      upperBeakSrc,
      makeMatrix(0, -0.036, 0.325, 0.1, 0, 0, 1.12, 0.55, 1.2),
      style.beakColor
    )
  );
  upperBeakSrc.dispose();

  // ===== 3. Modular Preset Accessories =====
  if (preset === 'dealer') {
    // Translucent emerald casino dealer visor + white/gold headband
    const band = new THREE.TorusGeometry(0.305, 0.032, 5, 12);
    headParts.push(prepGeoForMerge(band, makeMatrix(0, 0.145, 0.01, Math.PI / 2 - 0.18, 0, 0), 0xf8fafc));
    band.dispose();

    const goldRim = new THREE.TorusGeometry(0.308, 0.012, 4, 12);
    headGoldParts.push(prepGeoForMerge(goldRim, makeMatrix(0, 0.165, 0.01, Math.PI / 2 - 0.18, 0, 0)));
    goldRim.dispose();

    const visorBrim = new THREE.CylinderGeometry(0.35, 0.37, 0.016, 10, 1, false, -Math.PI * 0.42, Math.PI * 0.84);
    headVisorParts.push(
      prepGeoForMerge(visorBrim, makeMatrix(0, 0.13, 0.11, 0.24, 0, 0, 1.0, 1.0, 1.15))
    );
    visorBrim.dispose();

    // Dark dealer vest with gold buttons + emerald/gold bowtie
    addVestParts(bodyParts, bodyGoldParts, 0x1b2434, sx, sy, sz);
    addBowtieParts(bodyParts, bodyGoldParts, 0.82 * sy, 0.35 * sz, 0x10b981, false);
  } else if (preset === 'vip_player') {
    // Top hat with metallic gold band + metallic gold bowtie + dark VIP vest trim
    addTopHatParts(headParts, headGoldParts, -0.07);
    addVestParts(bodyParts, bodyGoldParts, 0x1a2639, sx, sy, sz);
    addBowtieParts(bodyParts, bodyGoldParts, 0.83 * sy, 0.36 * sz, 0xf5bd45, true);
  } else if (preset === 'tophat') {
    // Classic high-roller top hat + dark vest + burgundy/gold bowtie
    addTopHatParts(headParts, headGoldParts, 0.05);
    addVestParts(bodyParts, bodyGoldParts, 0x1d2536, sx, sy, sz);
    addBowtieParts(bodyParts, bodyGoldParts, 0.83 * sy, 0.35 * sz, 0xd97706, false);
  } else if (preset === 'monocle') {
    // Golden monocle + translucent ice lens + arctic tweed vest + pearl collar
    const ring = new THREE.TorusGeometry(0.082, 0.013, 5, 12);
    headGoldParts.push(prepGeoForMerge(ring, makeMatrix(0.115, 0.032, 0.312)));
    ring.dispose();

    const lens = new THREE.CircleGeometry(0.074, 10);
    headGlassParts.push(prepGeoForMerge(lens, makeMatrix(0.115, 0.032, 0.312)));
    lens.dispose();

    // Tiny crystal fascinator / pin on head
    const gem = new THREE.OctahedronGeometry(0.07, 0);
    headGlassParts.push(prepGeoForMerge(gem, makeMatrix(-0.08, 0.3, 0.06)));
    gem.dispose();

    // Arctic slate-tweed vest + pearl beads
    addVestParts(bodyParts, bodyGoldParts, 0x3b536b, sx, sy, sz);
    const pearl = new THREE.SphereGeometry(0.026, 5, 4);
    for (let i = -2; i <= 2; i++) {
      const a = i * 0.3;
      bodyParts.push(
        prepGeoForMerge(
          pearl,
          makeMatrix(Math.sin(a) * 0.25 * sx, 0.85 * sy, Math.cos(a) * 0.32 * sz),
          0xf8fafc
        )
      );
    }
    pearl.dispose();
  } else if (preset === 'sunglasses') {
    // Round dark retro sunglasses with golden rims & bridge
    const rim = new THREE.TorusGeometry(0.072, 0.012, 5, 12);
    const darkLens = new THREE.CylinderGeometry(0.068, 0.068, 0.014, 10);
    for (const side of [-1, 1]) {
      headGoldParts.push(prepGeoForMerge(rim, makeMatrix(side * 0.112, 0.032, 0.312)));
      headDarkLensParts.push(
        prepGeoForMerge(darkLens, makeMatrix(side * 0.112, 0.032, 0.31, Math.PI / 2, 0, 0))
      );
    }
    rim.dispose();
    darkLens.dispose();

    const bridge = new THREE.BoxGeometry(0.075, 0.018, 0.02);
    headGoldParts.push(prepGeoForMerge(bridge, makeMatrix(0, 0.044, 0.312)));
    bridge.dispose();

    // Stylized rockhopper golden tufts
    const tuft = new THREE.ConeGeometry(0.03, 0.13, 5);
    headGoldParts.push(prepGeoForMerge(tuft, makeMatrix(-0.2, 0.19, 0.1, 0, 0, 0.72)));
    headGoldParts.push(prepGeoForMerge(tuft, makeMatrix(0.2, 0.19, 0.1, 0, 0, -0.72)));
    tuft.dispose();

    // Warm burgundy club scarf
    addScarfParts(bodyParts, 0xbe123c, 0xf59e0b, sy);
  } else if (preset === 'bowtie') {
    // Arctic club beanie + tweed vest + emerald bowtie
    addClubBeanieParts(headParts, 0x0f766e, 0xf5bd45, 0xf8fafc);
    addVestParts(bodyParts, bodyGoldParts, 0x455a6e, sx, sy, sz);
    addBowtieParts(bodyParts, bodyGoldParts, 0.82 * sy, 0.35 * sz, 0x10b981, false);
  } else if (preset === 'scarf') {
    // Cozy arctic knit scarf + club pom beanie
    addClubBeanieParts(headParts, 0xc2410c, 0xf5f0e1, 0xf5bd45);
    addScarfParts(bodyParts, 0xd97706, 0xf5bd45, sy);
  } else if (preset === 'bartender') {
    // Dark bartender vest + crimson bowtie
    addVestParts(bodyParts, bodyGoldParts, 0x1c2536, sx, sy, sz);
    addBowtieParts(bodyParts, bodyGoldParts, 0.82 * sy, 0.35 * sz, 0xe11d48, false);
  }

  const result: CachedPresetGeos = {
    bodyGeo: mergeAndDispose(bodyParts),
    bodyGoldGeo: bodyGoldParts.length > 0 ? mergeAndDispose(bodyGoldParts) : null,
    headGeo: mergeAndDispose(headParts),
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

    // 2. Head group
    const head = new THREE.Group();
    head.position.set(0, style.headY, 0.02);
    head.scale.setScalar(style.headScale);
    bodyPivot.add(head);

    const headMesh = new THREE.Mesh(geos.headGeo, mats.vinylBody);
    headMesh.castShadow = castShadow;
    freezeStaticObject(headMesh);
    head.add(headMesh);

    // Glossy button eyes
    const eyesMesh = new THREE.Mesh(prims.buttonEyesGeo, mats.buttonEye);
    freezeStaticObject(eyesMesh);
    head.add(eyesMesh);

    // Optional head accessory layers
    if (geos.headGoldGeo) {
      const goldMesh = new THREE.Mesh(geos.headGoldGeo, mats.gold);
      freezeStaticObject(goldMesh);
      head.add(goldMesh);
    }
    if (geos.headGlassGeo) {
      const glassMesh = new THREE.Mesh(geos.headGlassGeo, mats.iceLens);
      freezeStaticObject(glassMesh);
      head.add(glassMesh);
    }
    if (geos.headVisorGeo) {
      const visorMesh = new THREE.Mesh(geos.headVisorGeo, mats.casinoVisor);
      freezeStaticObject(visorMesh);
      head.add(visorMesh);
    }
    if (geos.headDarkLensGeo) {
      const lensMesh = new THREE.Mesh(geos.headDarkLensGeo, mats.darkLens);
      freezeStaticObject(lensMesh);
      head.add(lensMesh);
    }

    // Eyelids for micro-blinking & sleepy/folded expressions
    const eyelidsMesh = new THREE.Mesh(prims.eyelidsGeo, matFeathers);
    eyelidsMesh.position.set(0, 0.032, 0.285);
    eyelidsMesh.rotation.x = -Math.PI * 0.68;
    head.add(eyelidsMesh);

    // Articulated lower beak
    const lowerBeak = new THREE.Group();
    lowerBeak.position.set(0, -0.056, 0.295);
    const lowerBeakMesh = new THREE.Mesh(prims.lowerBeakGeo, mats.beakFoot);
    freezeStaticObject(lowerBeakMesh);
    lowerBeak.add(lowerBeakMesh);
    head.add(lowerBeak);

    // 3. Short stubby rounded flippers
    const wingX = 0.4 * style.bodyScale[0];
    const wingY = 0.74 * style.bodyScale[1];

    const leftWing = new THREE.Group();
    leftWing.position.set(-wingX, wingY, 0.03);
    const lwMesh = new THREE.Mesh(prims.wingGeo, matFeathers);
    lwMesh.position.set(-0.03, -0.15, 0);
    lwMesh.castShadow = castShadow;
    freezeStaticObject(lwMesh);
    leftWing.add(lwMesh);
    leftWing.rotation.z = 0.26;
    bodyPivot.add(leftWing);

    const rightWing = new THREE.Group();
    rightWing.position.set(wingX, wingY, 0.03);
    const rwMesh = new THREE.Mesh(prims.wingGeo, matFeathers);
    rwMesh.position.set(0.03, -0.15, 0);
    rwMesh.castShadow = castShadow;
    freezeStaticObject(rwMesh);
    rightWing.add(rwMesh);
    rightWing.rotation.z = -0.26;
    bodyPivot.add(rightWing);

    if (preset === 'bartender') {
      const shaker = new THREE.Mesh(prims.shakerGeo, mats.shaker);
      shaker.position.set(0.05, -0.26, 0.13);
      shaker.rotation.x = 0.42;
      freezeStaticObject(shaker);
      rightWing.add(shaker);
    }

    // 4. Short warm-orange vinyl feet
    const baseFootY = 0.042;
    const footZ = seated ? 0.23 : 0.1;
    const leftFoot = new THREE.Mesh(prims.footGeo, mats.beakFoot);
    leftFoot.position.set(-0.155, baseFootY, footZ);
    leftFoot.rotation.y = 0.18;
    leftFoot.castShadow = castShadow;

    const rightFoot = new THREE.Mesh(prims.footGeo, mats.beakFoot);
    rightFoot.position.set(0.155, baseFootY, footZ);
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
