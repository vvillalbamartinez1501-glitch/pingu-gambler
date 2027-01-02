import * as THREE from 'three';
import {
  POLAR_TOWER_COLUMNS,
  POLAR_TOWER_DEFAULT_FLOORS,
  PolarTowerEngineState,
  PolarTowerTileState,
} from '../polartower/polarTowerEngine';
import { PenguinModel } from './penguinModel';

export interface PolarTower3DAudioHooks {
  onHoverTile?: () => void;
}

export type PolarTower3DEvent = 'start' | 'safe' | 'trap' | 'cashout' | 'summit' | 'reset';

interface TowerSlabVisual {
  floor: number;
  col: number;
  root: THREE.Group;
  slabGroup: THREE.Group;
  hitMesh: THREE.Mesh;
  slabMat: THREE.MeshStandardMaterial;
  bevelMat: THREE.MeshStandardMaterial;
  crackMesh: THREE.Mesh;
  safeBadge: THREE.Mesh;
  trapMarker: THREE.Group;
  state: PolarTowerTileState;
  hoverAmount: number;
  animTimer: number;
  baseY: number;
}

interface FloorLabelVisual {
  floor: number;
  mesh: THREE.Mesh;
  canvas: HTMLCanvasElement;
  ctx: CanvasRenderingContext2D;
  texture: THREE.CanvasTexture;
}

interface StylizedPolarBearRig {
  root: THREE.Group;
  bodyPivot: THREE.Group;
  head: THREE.Group;
  jaw: THREE.Group;
  leftArm: THREE.Group;
  rightArm: THREE.Group;
  baseY: number;
}

function createTowerSignTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 768;
  canvas.height = 176;
  const ctx = canvas.getContext('2d')!;

  const grad = ctx.createLinearGradient(0, 0, canvas.width, canvas.height);
  grad.addColorStop(0, '#071b2e');
  grad.addColorStop(0.5, '#0e3554');
  grad.addColorStop(1, '#071b2e');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, canvas.width, canvas.height);

  ctx.strokeStyle = '#f5b841';
  ctx.lineWidth = 8;
  ctx.strokeRect(10, 10, canvas.width - 20, canvas.height - 20);

  ctx.strokeStyle = 'rgba(125, 211, 252, 0.65)';
  ctx.lineWidth = 2;
  ctx.strokeRect(22, 22, canvas.width - 44, canvas.height - 44);

  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = '#fef3c7';
  ctx.font = '700 44px "Cinzel", Georgia, serif';
  ctx.fillText('🐻‍❄️ TORRE DEL OSO POLAR', canvas.width / 2, 70);

  ctx.fillStyle = '#7dd3fc';
  ctx.font = '700 23px "Inter", system-ui, sans-serif';
  ctx.fillText('4 CASILLAS · SUBE PISOS · CASH OUT', canvas.width / 2, 128);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function drawFloorBadge(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  floorNum: number,
  mult: number,
  mode: 'locked' | 'active' | 'cleared' | 'lost'
): void {
  ctx.clearRect(0, 0, w, h);

  const bg =
    mode === 'active'
      ? '#0c4a6e'
      : mode === 'cleared'
      ? '#065f46'
      : mode === 'lost'
      ? '#7f1d1d'
      : '#081e30';
  const border =
    mode === 'active'
      ? '#38bdf8'
      : mode === 'cleared'
      ? '#fbbf24'
      : mode === 'lost'
      ? '#fb7185'
      : 'rgba(125, 211, 252, 0.4)';

  ctx.fillStyle = bg;
  ctx.fillRect(4, 4, w - 8, h - 8);
  ctx.strokeStyle = border;
  ctx.lineWidth = mode === 'active' ? 6 : 4;
  ctx.strokeRect(6, 6, w - 12, h - 12);

  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = mode === 'active' ? '#e0f2fe' : '#94a3b8';
  ctx.font = '700 24px "Inter", system-ui, sans-serif';
  ctx.fillText(`P${floorNum}`, w * 0.25, h * 0.52);

  ctx.fillStyle = mode === 'cleared' || mode === 'active' ? '#fde68a' : '#cbd5e1';
  ctx.font = '700 30px "JetBrains Mono", monospace';
  const multText = mult >= 100 ? `×${Math.round(mult)}` : `×${mult.toFixed(2)}`;
  ctx.fillText(multText, w * 0.67, h * 0.52);
}

/**
 * Builds a stylized Chibi-Vinyl 3D Polar Bear matching the rounded aesthetic of the casino.
 */
function buildStylizedPolarBear(): StylizedPolarBearRig {
  const root = new THREE.Group();
  const bodyPivot = new THREE.Group();
  root.add(bodyPivot);

  const matFur = new THREE.MeshStandardMaterial({
    color: 0xf1f5f9,
    roughness: 0.54,
    metalness: 0.05,
  });
  const matBelly = new THREE.MeshStandardMaterial({
    color: 0xe0f2fe,
    roughness: 0.58,
    metalness: 0.04,
  });
  const matNose = new THREE.MeshStandardMaterial({
    color: 0x0f172a,
    roughness: 0.16,
    metalness: 0.15,
  });
  const matBlush = new THREE.MeshStandardMaterial({
    color: 0xf497a9,
    roughness: 0.5,
    metalness: 0.04,
  });
  const matCrownGold = new THREE.MeshStandardMaterial({
    color: 0xf5bd45,
    roughness: 0.26,
    metalness: 0.8,
  });
  const matScarf = new THREE.MeshStandardMaterial({
    color: 0x0284c7,
    roughness: 0.48,
    metalness: 0.08,
  });

  // Plump rounded torso
  const torso = new THREE.Mesh(new THREE.SphereGeometry(0.46, 14, 10), matFur);
  torso.scale.set(1.06, 1.15, 0.96);
  torso.position.set(0, 0.54, 0);
  bodyPivot.add(torso);

  // Soft frosty belly patch
  const belly = new THREE.Mesh(new THREE.SphereGeometry(0.35, 10, 8), matBelly);
  belly.scale.set(0.95, 1.05, 0.52);
  belly.position.set(0, 0.5, 0.28);
  bodyPivot.add(belly);

  // Cute chunky legs
  const legGeo = new THREE.SphereGeometry(0.16, 8, 6);
  for (const sx of [-0.24, 0.24]) {
    const leg = new THREE.Mesh(legGeo, matFur);
    leg.scale.set(0.95, 0.72, 1.25);
    leg.position.set(sx, 0.12, 0.1);
    bodyPivot.add(leg);
  }

  // Cute round tail
  const tail = new THREE.Mesh(new THREE.SphereGeometry(0.11, 7, 5), matFur);
  tail.position.set(0, 0.26, -0.44);
  bodyPivot.add(tail);

  // Royal polar scarf collar
  const scarf = new THREE.Mesh(new THREE.TorusGeometry(0.33, 0.065, 6, 14), matScarf);
  scarf.rotation.x = Math.PI / 2;
  scarf.position.set(0, 0.95, 0.02);
  bodyPivot.add(scarf);

  // Articulated arms / paws
  const armGeo = new THREE.SphereGeometry(0.145, 8, 6);
  armGeo.scale(0.85, 1.48, 0.95);
  armGeo.translate(0, -0.15, 0.06);

  const leftArm = new THREE.Group();
  leftArm.position.set(-0.46, 0.82, 0.06);
  leftArm.add(new THREE.Mesh(armGeo, matFur));
  bodyPivot.add(leftArm);

  const rightArm = new THREE.Group();
  rightArm.position.set(0.46, 0.82, 0.06);
  rightArm.add(new THREE.Mesh(armGeo, matFur));
  bodyPivot.add(rightArm);

  // Head group
  const head = new THREE.Group();
  head.position.set(0, 1.18, 0.04);
  bodyPivot.add(head);

  const skull = new THREE.Mesh(new THREE.SphereGeometry(0.36, 12, 10), matFur);
  skull.scale.set(1.08, 0.95, 1.02);
  head.add(skull);

  // Rounded bear ears
  const earGeo = new THREE.SphereGeometry(0.105, 8, 6);
  for (const sx of [-0.26, 0.26]) {
    const ear = new THREE.Mesh(earGeo, matFur);
    ear.position.set(sx, 0.27, -0.02);
    head.add(ear);
  }

  // Snout + black nose
  const snout = new THREE.Mesh(new THREE.SphereGeometry(0.15, 8, 6), matBelly);
  snout.scale.set(1.12, 0.82, 1.05);
  snout.position.set(0, -0.05, 0.31);
  head.add(snout);

  const nose = new THREE.Mesh(new THREE.SphereGeometry(0.062, 7, 5), matNose);
  nose.scale.set(1.25, 0.82, 0.9);
  nose.position.set(0, -0.01, 0.44);
  head.add(nose);

  // Articulated jaw (opens during roar!)
  const jaw = new THREE.Group();
  jaw.position.set(0, -0.12, 0.26);
  const jawMesh = new THREE.Mesh(new THREE.SphereGeometry(0.105, 7, 5), matFur);
  jawMesh.scale.set(1.1, 0.55, 1.0);
  jawMesh.position.set(0, -0.02, 0.06);
  jaw.add(jawMesh);
  head.add(jaw);

  // Glossy vinyl button eyes + tiny white catchlights + rosy blush
  const eyeGeo = new THREE.SphereGeometry(0.052, 7, 5);
  const catchGeo = new THREE.SphereGeometry(0.016, 5, 4);
  const catchMat = new THREE.MeshBasicMaterial({ color: 0xffffff });
  const blushGeo = new THREE.SphereGeometry(0.048, 6, 4);

  for (const sx of [-0.145, 0.145]) {
    const eye = new THREE.Mesh(eyeGeo, matNose);
    eye.position.set(sx, 0.06, 0.31);
    head.add(eye);

    const catchlight = new THREE.Mesh(catchGeo, catchMat);
    catchlight.position.set(sx + 0.016, 0.078, 0.355);
    head.add(catchlight);

    const blush = new THREE.Mesh(blushGeo, matBlush);
    blush.scale.set(1.2, 0.65, 0.4);
    blush.position.set(sx * 1.45, -0.04, 0.28);
    head.add(blush);
  }

  // Miniature golden Iceberg King crown
  const crownBase = new THREE.Mesh(new THREE.CylinderGeometry(0.13, 0.11, 0.11, 6), matCrownGold);
  crownBase.position.set(0, 0.36, 0.02);
  head.add(crownBase);

  return {
    root,
    bodyPivot,
    head,
    jaw,
    leftArm,
    rightArm,
    baseY: 0,
  };
}

/**
 * Monumental 3D Polar Bear Tower ("La Torre del Oso Polar"):
 * - 9 vertical ice floors × 4 raycastable beveled ice slabs per floor
 * - Floating floor number & multiplier badges
 * - Stylized Chibi-Vinyl 3D Polar Bear guarding the summit with idle, roar/attack, and summit reactions
 * - Mini Chibi-Vinyl climber penguin hopping up floor-by-floor
 * - Chibi-Vinyl host + 2 spectators with idle & win/lose reactions
 * - Smooth vertical camera follow tracking the player's climb
 */
export class PolarTower3D {
  public readonly group = new THREE.Group();
  public readonly tileHitMeshes: THREE.Mesh[] = [];

  private readonly floors = POLAR_TOWER_DEFAULT_FLOORS;
  private readonly floorStartY = 0.78;
  private readonly floorSpacingY = 0.5;
  private readonly colSpacingX = 0.62;

  private readonly audioHooks: PolarTower3DAudioHooks;
  private readonly slabs: TowerSlabVisual[][] = [];
  private readonly floorLabels: FloorLabelVisual[] = [];
  private readonly polarBear: StylizedPolarBearRig;
  private readonly climber: PenguinModel;
  private readonly host: PenguinModel;
  private readonly spectators: PenguinModel[] = [];
  private readonly spectatorMeta = [
    { seatIndex: 0, seatLabel: 'Torre Izq.', npcName: 'Brrr-uno', occupied: true },
    { seatIndex: 1, seatLabel: 'Torre Der.', npcName: 'Sir Iceberg', occupied: true },
  ];
  private readonly spectatorLocalPos = [
    new THREE.Vector3(-2.15, 0, 0.85),
    new THREE.Vector3(2.15, 0, 0.85),
  ];

  private readonly pillarGlowMat: THREE.MeshStandardMaterial;
  private hoveredTile: { floor: number; col: number } | null = null;
  private isPlaying = false;

  // Climber hop interpolation
  private climberStart = new THREE.Vector3(0, 0.52, 0.78);
  private climberTarget = new THREE.Vector3(0, 0.52, 0.78);
  private climberHopT = 1;
  private climberFallTimer = 0;

  // Polar bear reaction state
  private bearAnim: 'idle' | 'attack' | 'summit' = 'idle';
  private bearAnimTimer = 0;

  // Camera follow & shake
  private targetCameraFocusY = 1.65;
  private smoothCameraFocusY = 1.65;
  private shakeTimer = 0;
  private shakeDuration = 0.48;
  private shakeStrength = 0;

  private readonly localStandPos = new THREE.Vector3(0, 0, 3.15);

  constructor(audioHooks: PolarTower3DAudioHooks = {}) {
    this.audioHooks = audioHooks;

    const matDarkIce = new THREE.MeshStandardMaterial({
      color: 0x0b2236,
      roughness: 0.4,
      metalness: 0.22,
    });
    const matBrass = new THREE.MeshStandardMaterial({
      color: 0xe5b14a,
      roughness: 0.28,
      metalness: 0.82,
    });
    const matFrost = new THREE.MeshStandardMaterial({
      color: 0x93c5fd,
      roughness: 0.22,
      metalness: 0.12,
      emissive: 0x0c4a6e,
      emissiveIntensity: 0.35,
    });
    this.pillarGlowMat = new THREE.MeshStandardMaterial({
      color: 0x38bdf8,
      roughness: 0.2,
      metalness: 0.18,
      emissive: 0x0284c7,
      emissiveIntensity: 0.55,
    });

    // ===== 1. Monumental Base Pedestal =====
    const plinth = new THREE.Mesh(new THREE.BoxGeometry(3.45, 0.16, 1.95), matBrass);
    plinth.position.set(0, 0.08, 0);
    this.group.add(plinth);

    const baseDeck = new THREE.Mesh(new THREE.BoxGeometry(3.2, 0.36, 1.72), matDarkIce);
    baseDeck.position.set(0, 0.34, 0);
    this.group.add(baseDeck);

    const frontStep = new THREE.Mesh(new THREE.BoxGeometry(2.7, 0.08, 0.62), matFrost);
    frontStep.position.set(0, 0.5, 0.72);
    this.group.add(frontStep);

    // Front brass title sign mounted on the pedestal
    const signTex = createTowerSignTexture();
    const signMesh = new THREE.Mesh(
      new THREE.PlaneGeometry(2.25, 0.46),
      new THREE.MeshBasicMaterial({ map: signTex })
    );
    signMesh.position.set(0, 0.32, 0.875);
    this.group.add(signMesh);

    // ===== 2. Vertical Glacial Tower Columns & Back Spine =====
    const summitY = this.floorStartY + this.floors * this.floorSpacingY + 0.14;
    const towerHeight = summitY - 0.45;

    const colGeo = new THREE.CylinderGeometry(0.11, 0.15, towerHeight, 6);
    for (const sx of [-1.42, 1.42]) {
      const col = new THREE.Mesh(colGeo, matFrost);
      col.position.set(sx, 0.45 + towerHeight / 2, -0.15);
      this.group.add(col);

      const trim = new THREE.Mesh(new THREE.BoxGeometry(0.06, towerHeight - 0.2, 0.06), this.pillarGlowMat);
      trim.position.set(sx * 0.93, 0.45 + towerHeight / 2, 0.08);
      this.group.add(trim);
    }

    const backWall = new THREE.Mesh(new THREE.BoxGeometry(2.76, towerHeight, 0.14), matDarkIce);
    backWall.position.set(0, 0.45 + towerHeight / 2, -0.34);
    this.group.add(backWall);

    // ===== 3. 9 Floors × 4 Beveled Ice Slabs + Floating Multiplier Badges =====
    const slabGeo = new THREE.BoxGeometry(0.52, 0.13, 0.44);
    const bevelGeo = new THREE.BoxGeometry(0.44, 0.04, 0.36);
    const hitGeo = new THREE.BoxGeometry(0.56, 0.26, 0.52);
    const hitMat = new THREE.MeshBasicMaterial({ visible: false });
    const badgeGeo = new THREE.OctahedronGeometry(0.085, 0);
    const badgeMat = new THREE.MeshStandardMaterial({
      color: 0xfbbf24,
      emissive: 0xd97706,
      emissiveIntensity: 0.6,
      roughness: 0.2,
      metalness: 0.65,
    });
    const crackGeo = new THREE.BoxGeometry(0.46, 0.02, 0.05);
    const crackMat = new THREE.MeshBasicMaterial({ color: 0xfb7185 });
    const clawGeo = new THREE.ConeGeometry(0.032, 0.14, 5);
    const clawMat = new THREE.MeshStandardMaterial({
      color: 0xf43f5e,
      emissive: 0x9f1239,
      emissiveIntensity: 0.7,
      roughness: 0.28,
    });
    const labelPlaneGeo = new THREE.PlaneGeometry(0.76, 0.26);

    for (let f = 0; f < this.floors; f++) {
      const y = this.floorStartY + f * this.floorSpacingY;

      // Subtle shelf ledge supporting each floor
      const ledge = new THREE.Mesh(new THREE.BoxGeometry(2.68, 0.055, 0.54), matDarkIce);
      ledge.position.set(0, y - 0.1, -0.02);
      this.group.add(ledge);

      // Floating floor number & multiplier badge on the right side
      const canvas = document.createElement('canvas');
      canvas.width = 256;
      canvas.height = 88;
      const ctx = canvas.getContext('2d')!;
      drawFloorBadge(ctx, 256, 88, f + 1, Math.pow(2, f + 1) * 0.985, 'locked');
      const texture = new THREE.CanvasTexture(canvas);
      texture.colorSpace = THREE.SRGBColorSpace;
      const labelMesh = new THREE.Mesh(
        labelPlaneGeo,
        new THREE.MeshBasicMaterial({ map: texture, transparent: true })
      );
      labelMesh.position.set(1.88, y + 0.02, 0.06);
      this.group.add(labelMesh);
      this.floorLabels.push({ floor: f, mesh: labelMesh, canvas, ctx, texture });

      const rowSlabs: TowerSlabVisual[] = [];
      for (let c = 0; c < POLAR_TOWER_COLUMNS; c++) {
        const x = (c - (POLAR_TOWER_COLUMNS - 1) / 2) * this.colSpacingX;
        const root = new THREE.Group();
        root.position.set(x, y, 0.08);

        const slabGroup = new THREE.Group();
        root.add(slabGroup);

        const slabMat = new THREE.MeshStandardMaterial({
          color: 0x153e5c,
          roughness: 0.26,
          metalness: 0.15,
          emissive: 0x0a253b,
          emissiveIntensity: 0.3,
          transparent: true,
          opacity: 1,
        });
        const bevelMat = new THREE.MeshStandardMaterial({
          color: 0x7dd3fc,
          roughness: 0.18,
          metalness: 0.1,
          emissive: 0x0284c7,
          emissiveIntensity: 0.28,
          transparent: true,
          opacity: 0.94,
        });

        const slabMesh = new THREE.Mesh(slabGeo, slabMat);
        const bevelMesh = new THREE.Mesh(bevelGeo, bevelMat);
        bevelMesh.position.y = 0.075;
        slabGroup.add(slabMesh, bevelMesh);

        // Crack line visible when a trap breaks
        const crackMesh = new THREE.Mesh(crackGeo, crackMat);
        crackMesh.position.set(0, 0.105, 0);
        crackMesh.rotation.y = 0.38;
        crackMesh.visible = false;
        slabGroup.add(crackMesh);

        // Golden crystal marker on safe picked slab
        const safeBadge = new THREE.Mesh(badgeGeo, badgeMat);
        safeBadge.position.set(0, 0.22, -0.08);
        safeBadge.visible = false;
        root.add(safeBadge);

        // 3D bear-claw / ice-spike trap marker
        const trapMarker = new THREE.Group();
        trapMarker.position.set(0, 0.14, 0.02);
        for (const ox of [-0.085, 0, 0.085]) {
          const claw = new THREE.Mesh(clawGeo, clawMat);
          claw.position.set(ox, 0.04, 0);
          claw.rotation.x = 0.22;
          trapMarker.add(claw);
        }
        trapMarker.visible = false;
        root.add(trapMarker);

        // Invisible raycast hit mesh
        const hitMesh = new THREE.Mesh(hitGeo, hitMat);
        hitMesh.position.y = 0.04;
        hitMesh.userData.polarTowerFloor = f;
        hitMesh.userData.polarTowerCol = c;
        root.add(hitMesh);
        this.tileHitMeshes.push(hitMesh);

        this.group.add(root);
        rowSlabs.push({
          floor: f,
          col: c,
          root,
          slabGroup,
          hitMesh,
          slabMat,
          bevelMat,
          crackMesh,
          safeBadge,
          trapMarker,
          state: 'locked',
          hoverAmount: 0,
          animTimer: 0,
          baseY: y,
        });
      }
      this.slabs.push(rowSlabs);
    }

    // ===== 4. Summit Ice Platform & Stylized 3D Polar Bear =====
    const summitBase = new THREE.Mesh(new THREE.BoxGeometry(3.25, 0.24, 1.15), matFrost);
    summitBase.position.set(0, summitY, -0.05);
    this.group.add(summitBase);

    const summitBrass = new THREE.Mesh(new THREE.BoxGeometry(3.34, 0.08, 1.22), matBrass);
    summitBrass.position.set(0, summitY - 0.14, -0.05);
    this.group.add(summitBrass);

    this.polarBear = buildStylizedPolarBear();
    this.polarBear.baseY = summitY + 0.12;
    this.polarBear.root.position.set(0, this.polarBear.baseY, 0.02);
    this.polarBear.root.scale.setScalar(0.88);
    this.group.add(this.polarBear.root);

    // ===== 5. Mini Chibi Vinyl Climber Penguin =====
    this.climber = new PenguinModel('vip_player', 0.4, 0.44, false);
    this.climber.group.position.copy(this.climberStart);
    this.climber.group.rotation.y = Math.PI; // facing the tower initially
    this.group.add(this.climber.group);

    // ===== 6. Chibi Vinyl Host & Flanking Spectators =====
    this.host = new PenguinModel('dealer', 1.2, 0.92, false);
    this.host.group.position.set(-1.95, 0, -0.2);
    this.host.group.rotation.y = 0.55;
    this.group.add(this.host.group);

    const specLeft = new PenguinModel('scarf', 0.6, 0.9, false);
    specLeft.group.position.copy(this.spectatorLocalPos[0]);
    specLeft.group.rotation.y = 0.95;
    const specRight = new PenguinModel('tophat', 2.3, 0.9, false);
    specRight.group.position.copy(this.spectatorLocalPos[1]);
    specRight.group.rotation.y = -0.95;
    this.spectators.push(specLeft, specRight);
    this.group.add(specLeft.group, specRight.group);
  }

  public getNpcSeats(): Array<{
    seatIndex: number;
    seatLabel: string;
    npcName: string;
    occupied: boolean;
  }> {
    return this.spectatorMeta.map((m) => ({ ...m }));
  }

  public setNpcOccupied(seatIndex: number, occupied: boolean): boolean {
    const meta = this.spectatorMeta[seatIndex];
    const model = this.spectators[seatIndex];
    if (!meta || !model || meta.occupied === occupied) return false;
    meta.occupied = occupied;
    model.setOccupied(occupied);
    return true;
  }

  public getNpcChairWorldPositions(): Array<{
    seatIndex: number;
    seatLabel: string;
    npcName: string;
    occupied: boolean;
    worldPos: THREE.Vector3;
  }> {
    this.group.updateMatrixWorld(true);
    return this.spectatorMeta.map((meta, idx) => ({
      ...meta,
      worldPos: this.spectatorLocalPos[idx].clone().applyMatrix4(this.group.matrixWorld),
    }));
  }

  public getStandPosWorld(): { pos: THREE.Vector3; facingYaw: number; cameraYaw: number } {
    this.group.updateMatrixWorld(true);
    const pos = this.localStandPos.clone().applyMatrix4(this.group.matrixWorld);
    const rotY = this.group.rotation.y;
    return {
      pos,
      facingYaw: rotY + Math.PI,
      cameraYaw: rotY,
    };
  }

  /**
   * Returns a smooth frontal/slightly inclined camera framing that follows the player's climb
   * up the vertical tower, keeping current floor, next active floor, and summit visible.
   */
  public getCameraWorld(): { pos: THREE.Vector3; lookAt: THREE.Vector3 } {
    this.group.updateMatrixWorld(true);
    const focusY = this.smoothCameraFocusY;
    const localPos = new THREE.Vector3(0, focusY + 0.72, 4.55);
    const localLook = new THREE.Vector3(0.14, focusY + 0.16, 0.0);
    return {
      pos: localPos.applyMatrix4(this.group.matrixWorld),
      lookAt: localLook.applyMatrix4(this.group.matrixWorld),
    };
  }

  public getShakeOffset(out: THREE.Vector3): THREE.Vector3 {
    if (this.shakeTimer <= 0) {
      return out.set(0, 0, 0);
    }
    const ratio = this.shakeTimer / this.shakeDuration;
    const amp = this.shakeStrength * ratio * ratio;
    return out.set(
      (Math.random() - 0.5) * 2 * amp,
      (Math.random() - 0.5) * 2 * amp,
      (Math.random() - 0.5) * amp
    );
  }

  public setHoveredTile(hit: { floor: number; col: number } | null): void {
    const prevKey = this.hoveredTile ? `${this.hoveredTile.floor}:${this.hoveredTile.col}` : '';
    const nextKey = hit ? `${hit.floor}:${hit.col}` : '';
    if (prevKey === nextKey) return;
    this.hoveredTile = hit;
    if (hit && this.isPlaying) {
      const slab = this.slabs[hit.floor]?.[hit.col];
      if (slab && slab.state === 'active') {
        this.audioHooks.onHoverTile?.();
      }
    }
  }

  public syncState(state: PolarTowerEngineState, event?: PolarTower3DEvent): void {
    this.isPlaying = state.phase === 'playing';

    // Update slabs & floor badges
    for (let f = 0; f < this.floors; f++) {
      const row = state.grid[f];
      const badge = this.floorLabels[f];
      if (badge) {
        const mode: 'locked' | 'active' | 'cleared' | 'lost' =
          state.triggeredTile && state.triggeredTile.floor === f
            ? 'lost'
            : f < state.currentFloor
            ? 'cleared'
            : state.phase === 'playing' && f === state.currentFloor
            ? 'active'
            : 'locked';
        drawFloorBadge(
          badge.ctx,
          badge.canvas.width,
          badge.canvas.height,
          f + 1,
          state.multiplierTable[f] ?? 1,
          mode
        );
        badge.texture.needsUpdate = true;
      }

      if (!row) continue;
      for (let c = 0; c < POLAR_TOWER_COLUMNS; c++) {
        const tile = row[c];
        const visual = this.slabs[f]?.[c];
        if (!tile || !visual) continue;

        if (visual.state !== tile.state) {
          visual.state = tile.state;
          visual.animTimer = 0;
        }
        this.applySlabVisualState(visual);
      }
    }

    // Update camera vertical follow target
    const activeFloorForCam =
      state.phase === 'summit'
        ? this.floors - 1
        : state.phase === 'lost' && state.triggeredTile
        ? state.triggeredTile.floor
        : Math.min(this.floors - 1, state.currentFloor);
    const floorWorldY = this.floorStartY + activeFloorForCam * this.floorSpacingY;
    this.targetCameraFocusY = THREE.MathUtils.clamp(floorWorldY + 0.55, 1.55, 4.75);

    // Update climber position & reactions
    if (event === 'start' || event === 'reset') {
      this.climberStart.set(0, 0.52, 0.78);
      this.climberTarget.set(0, 0.52, 0.78);
      this.climberHopT = 1;
      this.climberFallTimer = 0;
      this.climber.group.position.copy(this.climberTarget);
      this.climber.group.rotation.set(0, Math.PI, 0);
      this.bearAnim = 'idle';
      this.bearAnimTimer = 0;
      if (event === 'start') {
        this.host.triggerGesture('bet');
      }
    } else if (event === 'safe' || event === 'summit') {
      const floorIdx = Math.max(0, state.currentFloor - 1);
      const colIdx = state.climberCol ?? 1;
      const targetX = (colIdx - (POLAR_TOWER_COLUMNS - 1) / 2) * this.colSpacingX;
      const targetY = this.floorStartY + floorIdx * this.floorSpacingY + 0.1;
      this.climberStart.copy(this.climber.group.position);
      this.climberTarget.set(targetX, targetY, 0.16);
      this.climberHopT = 0;
      this.climberFallTimer = 0;
      this.climber.triggerGesture('win');

      if (event === 'summit') {
        this.bearAnim = 'summit';
        this.bearAnimTimer = 0;
        this.host.triggerGesture('win');
        this.triggerSpectators('win');
      }
    } else if (event === 'trap' && state.triggeredTile) {
      const tx = (state.triggeredTile.col - (POLAR_TOWER_COLUMNS - 1) / 2) * this.colSpacingX;
      const ty = this.floorStartY + state.triggeredTile.floor * this.floorSpacingY + 0.08;
      this.climberStart.copy(this.climber.group.position);
      this.climberTarget.set(tx, ty, 0.22);
      this.climberHopT = 0;
      this.climberFallTimer = 0.01;
      this.climber.triggerGesture('lose');

      this.bearAnim = 'attack';
      this.bearAnimTimer = 0;
      this.shakeTimer = this.shakeDuration;
      this.shakeStrength = 0.11;
      this.host.triggerGesture('lose');
      this.triggerSpectators('lose');
    } else if (event === 'cashout') {
      this.climber.triggerGesture('win');
      this.host.triggerGesture('win');
      if (state.currentMultiplier >= 2.0) {
        this.triggerSpectators('win');
      }
    }
  }

  private triggerSpectators(gesture: 'win' | 'lose'): void {
    this.spectators.forEach((spec, idx) => {
      if (this.spectatorMeta[idx]?.occupied) {
        spec.triggerGesture(gesture);
      }
    });
  }

  private applySlabVisualState(v: TowerSlabVisual): void {
    v.crackMesh.visible = false;
    v.safeBadge.visible = false;
    v.trapMarker.visible = false;
    v.slabGroup.rotation.set(0, 0, 0);
    v.slabGroup.position.set(0, 0, 0);

    switch (v.state) {
      case 'locked':
        v.slabMat.color.setHex(0x133854);
        v.slabMat.emissive.setHex(0x091f33);
        v.slabMat.emissiveIntensity = 0.28;
        v.slabMat.opacity = 0.96;
        v.bevelMat.color.setHex(0x7dd3fc);
        v.bevelMat.emissive.setHex(0x0369a1);
        v.bevelMat.emissiveIntensity = 0.22;
        v.bevelMat.opacity = 0.86;
        break;

      case 'active':
        v.slabMat.color.setHex(0x1d5f88);
        v.slabMat.emissive.setHex(0x0284c7);
        v.slabMat.emissiveIntensity = 0.65;
        v.slabMat.opacity = 1;
        v.bevelMat.color.setHex(0xe0f2fe);
        v.bevelMat.emissive.setHex(0x38bdf8);
        v.bevelMat.emissiveIntensity = 0.72;
        v.bevelMat.opacity = 1;
        break;

      case 'safe_picked':
        v.slabMat.color.setHex(0x059669);
        v.slabMat.emissive.setHex(0x10b981);
        v.slabMat.emissiveIntensity = 0.72;
        v.slabMat.opacity = 1;
        v.bevelMat.color.setHex(0xfde68a);
        v.bevelMat.emissive.setHex(0xf59e0b);
        v.bevelMat.emissiveIntensity = 0.65;
        v.bevelMat.opacity = 1;
        v.safeBadge.visible = true;
        break;

      case 'safe_unopened':
        v.slabMat.color.setHex(0x0f5132);
        v.slabMat.emissive.setHex(0x059669);
        v.slabMat.emissiveIntensity = 0.25;
        v.slabMat.opacity = 0.48;
        v.bevelMat.color.setHex(0x6ee7b7);
        v.bevelMat.emissive.setHex(0x047857);
        v.bevelMat.emissiveIntensity = 0.2;
        v.bevelMat.opacity = 0.45;
        break;

      case 'trap_triggered':
        v.slabMat.color.setHex(0x9f1239);
        v.slabMat.emissive.setHex(0xe11d48);
        v.slabMat.emissiveIntensity = 0.9;
        v.slabMat.opacity = 1;
        v.bevelMat.color.setHex(0xfda4af);
        v.bevelMat.emissive.setHex(0xf43f5e);
        v.bevelMat.emissiveIntensity = 0.85;
        v.bevelMat.opacity = 1;
        v.crackMesh.visible = true;
        v.trapMarker.visible = true;
        break;

      case 'trap_revealed':
        v.slabMat.color.setHex(0x4c1d2e);
        v.slabMat.emissive.setHex(0x9f1239);
        v.slabMat.emissiveIntensity = 0.3;
        v.slabMat.opacity = 0.48;
        v.bevelMat.color.setHex(0xfb7185);
        v.bevelMat.emissive.setHex(0x881337);
        v.bevelMat.emissiveIntensity = 0.25;
        v.bevelMat.opacity = 0.45;
        v.trapMarker.visible = true;
        break;
    }
  }

  public update(elapsed: number, dt: number): void {
    // Smooth vertical camera target tracking
    const camDamp = 1 - Math.exp(-dt * 4.5);
    this.smoothCameraFocusY += (this.targetCameraFocusY - this.smoothCameraFocusY) * camDamp;

    if (this.shakeTimer > 0) {
      this.shakeTimer = Math.max(0, this.shakeTimer - dt);
    }

    // Subtle pillar glow pulse
    this.pillarGlowMat.emissiveIntensity = 0.48 + Math.sin(elapsed * 2.4) * 0.14;

    // Update slabs (active pulse, hover lift, trap crack/drop animation)
    for (let f = 0; f < this.floors; f++) {
      for (let c = 0; c < POLAR_TOWER_COLUMNS; c++) {
        const v = this.slabs[f][c];
        v.animTimer += dt;

        const isHovered =
          this.isPlaying &&
          v.state === 'active' &&
          this.hoveredTile?.floor === f &&
          this.hoveredTile?.col === c;
        const hoverTarget = isHovered ? 1 : 0;
        v.hoverAmount += (hoverTarget - v.hoverAmount) * Math.min(1, dt * 14);

        if (v.state === 'active') {
          const pulse = 0.58 + Math.sin(elapsed * 4.2 + c * 0.7) * 0.14 + v.hoverAmount * 0.42;
          v.slabMat.emissiveIntensity = pulse;
          v.bevelMat.emissiveIntensity = pulse + 0.1;
          v.slabGroup.position.y = v.hoverAmount * 0.055;
          v.slabGroup.position.z = v.hoverAmount * 0.06;
        } else if (v.state === 'safe_picked') {
          v.safeBadge.rotation.y = elapsed * 2.1 + c;
          v.safeBadge.position.y = 0.22 + Math.sin(elapsed * 3.4 + f) * 0.025;
        } else if (v.state === 'trap_triggered') {
          const t = Math.min(1, v.animTimer / 0.35);
          const ease = 1 - Math.pow(1 - t, 3);
          v.slabGroup.position.y = -0.09 * ease;
          v.slabGroup.rotation.x = 0.34 * ease;
          v.slabGroup.rotation.z = (c < 2 ? -0.16 : 0.16) * ease;
          v.trapMarker.scale.setScalar(0.65 + ease * 0.55);
        }
      }
    }

    // Climber parabolic hop animation
    if (this.climberHopT < 1) {
      this.climberHopT = Math.min(1, this.climberHopT + dt * 3.4);
      const t = this.climberHopT;
      const arcY = Math.sin(t * Math.PI) * 0.34;
      this.climber.group.position.lerpVectors(this.climberStart, this.climberTarget, t);
      this.climber.group.position.y += arcY;
      this.climber.group.rotation.y = Math.PI * (1 - t); // turns toward viewer after landing
    } else if (this.climberFallTimer > 0) {
      this.climberFallTimer += dt;
      const recoil = Math.min(1, this.climberFallTimer / 0.45);
      this.climber.group.rotation.x = -0.45 * Math.sin(recoil * Math.PI * 0.5);
    }

    // Stylized Polar Bear idle / roar-attack / summit animations
    this.bearAnimTimer += dt;
    const pb = this.polarBear;
    if (this.bearAnim === 'attack') {
      const t = Math.min(1, this.bearAnimTimer / 1.35);
      const strike = Math.sin(Math.min(1, t * 2.2) * Math.PI);
      pb.bodyPivot.position.y = strike * 0.16;
      pb.bodyPivot.rotation.x = strike * 0.32;
      pb.head.rotation.x = -strike * 0.35;
      pb.head.rotation.y = Math.sin(this.bearAnimTimer * 18) * 0.12 * (1 - t);
      pb.jaw.rotation.x = strike * 0.62;
      pb.leftArm.rotation.x = -strike * 1.45;
      pb.rightArm.rotation.x = -strike * 1.45;
      pb.leftArm.rotation.z = strike * 0.45;
      pb.rightArm.rotation.z = -strike * 0.45;
      if (this.bearAnimTimer >= 1.45) {
        this.bearAnim = 'idle';
        this.bearAnimTimer = 0;
      }
    } else if (this.bearAnim === 'summit') {
      const bounce = Math.abs(Math.sin(elapsed * 5.2)) * 0.14;
      pb.bodyPivot.position.y = bounce;
      pb.bodyPivot.rotation.x = 0.08;
      pb.head.rotation.x = Math.sin(elapsed * 5.2) * 0.14;
      pb.head.rotation.y = Math.sin(elapsed * 2.6) * 0.22;
      pb.jaw.rotation.x = 0.12;
      pb.leftArm.rotation.x = -0.9 - Math.sin(elapsed * 8) * 0.35;
      pb.rightArm.rotation.x = -0.9 + Math.sin(elapsed * 8) * 0.35;
      pb.leftArm.rotation.z = 0.35;
      pb.rightArm.rotation.z = -0.35;
    } else {
      // Calm majestic idle breathing & scanning
      pb.bodyPivot.position.y = Math.sin(elapsed * 1.8) * 0.025;
      pb.bodyPivot.rotation.x = 0;
      pb.head.rotation.x = Math.sin(elapsed * 1.3) * 0.06;
      pb.head.rotation.y = Math.sin(elapsed * 0.75) * 0.34;
      pb.jaw.rotation.x = 0;
      pb.leftArm.rotation.x = Math.sin(elapsed * 1.6) * 0.08;
      pb.rightArm.rotation.x = -Math.sin(elapsed * 1.6) * 0.08;
      pb.leftArm.rotation.z = 0.12;
      pb.rightArm.rotation.z = -0.12;
    }

    // Update Chibi Vinyl penguins
    this.climber.update(elapsed, dt);
    this.host.update(elapsed, dt);
    for (const spec of this.spectators) {
      spec.update(elapsed, dt);
    }
  }
}
