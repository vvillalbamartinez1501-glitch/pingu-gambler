import * as THREE from 'three';
import {
  BoxCell,
  BoxCountOption,
  BoxPrizeType,
  BoxTrapType,
  BoxesState,
} from '../boxes/boxesEngine';
import { PenguinModel } from './penguinModel';

export interface Boxes3DAudioHooks {
  onBoxLevitate?: () => void;
  onBoxOpen?: () => void;
  onPrizeReveal?: (openedCount: number, isCleared: boolean) => void;
  onTrapBust?: () => void;
  onCashOut?: (multiplier: number) => void;
}

export interface Boxes3DSyncEvent {
  type: 'config' | 'start' | 'open_prize' | 'open_cleared' | 'open_trap' | 'cashout';
  boxIndex?: number;
  openedCount?: number;
  multiplier?: number;
}

interface BoxVisual {
  index: number;
  root: THREE.Group;
  bodyGroup: THREE.Group;
  lidPivot: THREE.Group;
  hitMesh: THREE.Mesh;
  baseMat: THREE.MeshStandardMaterial;
  lidMat: THREE.MeshStandardMaterial;
  ribbonMat: THREE.MeshStandardMaterial;
  contentRoot: THREE.Group;
  basePos: THREE.Vector3;
  // Animation state
  state: 'closed' | 'opening' | 'opened' | 'ghost_revealed';
  animTimer: number;
  lidAngle: number;
  liftY: number;
  revealedKind: 'prize' | 'trap' | null;
  pendingOpenSound: boolean;
  pendingRevealEvent: boolean;
  isClearedReveal: boolean;
  openedCountSnapshot: number;
}

interface ParticleItem {
  mesh: THREE.Mesh;
  mat: THREE.MeshBasicMaterial;
  vel: THREE.Vector3;
  rotSpeed: THREE.Vector3;
  life: number;
  maxLife: number;
  kind: 'confetti' | 'smoke';
}

interface BoxesNpcSeat {
  seatIndex: number;
  seatLabel: string;
  npcName: string;
  penguin: PenguinModel;
  stoolLocalPos: THREE.Vector3;
}

const TABLE_TOP_Y = 0.92;
const TABLE_W = 3.55;
const TABLE_D = 2.35;

function makeSignTexture(title: string, subtitle: string): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 144;
  const ctx = canvas.getContext('2d')!;

  const grad = ctx.createLinearGradient(0, 0, 512, 144);
  grad.addColorStop(0, '#071829');
  grad.addColorStop(0.5, '#0e2d48');
  grad.addColorStop(1, '#071829');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 512, 144);

  ctx.strokeStyle = '#f5b841';
  ctx.lineWidth = 5;
  ctx.strokeRect(8, 8, 496, 128);

  ctx.strokeStyle = 'rgba(56, 189, 248, 0.55)';
  ctx.lineWidth = 2;
  ctx.strokeRect(16, 16, 480, 112);

  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.shadowColor = 'rgba(56, 189, 248, 0.85)';
  ctx.shadowBlur = 14;
  ctx.fillStyle = '#fef3c7';
  ctx.font = 'bold 42px system-ui, -apple-system, sans-serif';
  ctx.fillText(title, 256, 58);

  ctx.shadowBlur = 6;
  ctx.fillStyle = '#7dd3fc';
  ctx.font = '600 20px system-ui, -apple-system, sans-serif';
  ctx.fillText(subtitle, 256, 102);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function buildPrizeMesh(prizeType: BoxPrizeType, ghost: boolean): THREE.Group {
  const g = new THREE.Group();
  const opacity = ghost ? 0.55 : 1.0;

  if (prizeType === 'gold_fish') {
    const matGold = new THREE.MeshStandardMaterial({
      color: 0xfbbf24,
      emissive: 0xd97706,
      emissiveIntensity: ghost ? 0.2 : 0.45,
      roughness: 0.22,
      metalness: 0.78,
      transparent: ghost,
      opacity,
    });
    const bodyGeo = new THREE.SphereGeometry(0.085, 12, 10);
    bodyGeo.scale(1.55, 0.9, 0.62);
    const body = new THREE.Mesh(bodyGeo, matGold);
    g.add(body);

    const tail = new THREE.Mesh(new THREE.ConeGeometry(0.065, 0.11, 4), matGold);
    tail.rotation.z = Math.PI / 2;
    tail.position.set(-0.14, 0, 0);
    g.add(tail);

    const eyeMat = new THREE.MeshBasicMaterial({ color: 0x0b1522 });
    for (const s of [-1, 1]) {
      const eye = new THREE.Mesh(new THREE.SphereGeometry(0.014, 6, 6), eyeMat);
      eye.position.set(0.075, 0.022, s * 0.042);
      g.add(eye);
    }
  } else if (prizeType === 'ice_gem') {
    const matGem = new THREE.MeshStandardMaterial({
      color: 0x38bdf8,
      emissive: 0x0284c7,
      emissiveIntensity: ghost ? 0.25 : 0.65,
      roughness: 0.12,
      metalness: 0.35,
      transparent: true,
      opacity: ghost ? 0.48 : 0.92,
    });
    const gem = new THREE.Mesh(new THREE.OctahedronGeometry(0.115, 0), matGem);
    gem.scale.set(0.88, 1.25, 0.88);
    g.add(gem);
  } else {
    // multiplier_star
    const matStar = new THREE.MeshStandardMaterial({
      color: 0xfde047,
      emissive: 0xf59e0b,
      emissiveIntensity: ghost ? 0.22 : 0.55,
      roughness: 0.2,
      metalness: 0.72,
      transparent: ghost,
      opacity,
    });
    const core = new THREE.Mesh(new THREE.IcosahedronGeometry(0.072, 0), matStar);
    g.add(core);
    const spikeGeo = new THREE.ConeGeometry(0.036, 0.12, 4);
    const dirs: Array<[number, number, number]> = [
      [0, 1, 0],
      [0, -1, 0],
      [1, 0, 0],
      [-1, 0, 0],
      [0, 0, 1],
      [0, 0, -1],
    ];
    for (const [dx, dy, dz] of dirs) {
      const spike = new THREE.Mesh(spikeGeo, matStar);
      const v = new THREE.Vector3(dx, dy, dz);
      spike.position.copy(v).multiplyScalar(0.085);
      spike.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), v);
      g.add(spike);
    }
  }

  return g;
}

function buildTrapMesh(trapType: BoxTrapType, ghost: boolean): THREE.Group {
  const g = new THREE.Group();
  const opacity = ghost ? 0.5 : 1.0;

  if (trapType === 'boot') {
    const matBoot = new THREE.MeshStandardMaterial({
      color: 0x334155,
      emissive: 0x1e293b,
      emissiveIntensity: 0.2,
      roughness: 0.65,
      metalness: 0.15,
      transparent: ghost,
      opacity,
    });
    const matFrost = new THREE.MeshStandardMaterial({
      color: 0xbae6fd,
      roughness: 0.3,
      transparent: ghost,
      opacity,
    });
    const shaft = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.05, 0.14, 10), matBoot);
    shaft.position.set(-0.02, 0.03, 0);
    g.add(shaft);
    const cuff = new THREE.Mesh(new THREE.CylinderGeometry(0.062, 0.058, 0.032, 10), matFrost);
    cuff.position.set(-0.02, 0.1, 0);
    g.add(cuff);
    const foot = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.062, 0.092), matBoot);
    foot.position.set(0.03, -0.045, 0);
    g.add(foot);
  } else if (trapType === 'urchin') {
    const matUrchin = new THREE.MeshStandardMaterial({
      color: 0x581c87,
      emissive: 0x7e22ce,
      emissiveIntensity: ghost ? 0.15 : 0.35,
      roughness: 0.45,
      metalness: 0.2,
      transparent: ghost,
      opacity,
    });
    const core = new THREE.Mesh(new THREE.SphereGeometry(0.072, 10, 8), matUrchin);
    g.add(core);
    const spineGeo = new THREE.ConeGeometry(0.018, 0.11, 5);
    const dirs: Array<[number, number, number]> = [
      [0, 1, 0],
      [0, -1, 0],
      [1, 0, 0],
      [-1, 0, 0],
      [0, 0, 1],
      [0, 0, -1],
      [0.7, 0.7, 0],
      [-0.7, 0.7, 0],
      [0, 0.7, 0.7],
      [0, 0.7, -0.7],
    ];
    for (const [dx, dy, dz] of dirs) {
      const v = new THREE.Vector3(dx, dy, dz).normalize();
      const s = new THREE.Mesh(spineGeo, matUrchin);
      s.position.copy(v).multiplyScalar(0.095);
      s.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), v);
      g.add(s);
    }
  } else {
    // frost_bomb
    const matBomb = new THREE.MeshStandardMaterial({
      color: 0x1e293b,
      emissive: 0xef4444,
      emissiveIntensity: ghost ? 0.18 : 0.45,
      roughness: 0.35,
      metalness: 0.55,
      transparent: ghost,
      opacity,
    });
    const matBand = new THREE.MeshBasicMaterial({
      color: 0xfb7185,
      transparent: ghost,
      opacity,
    });
    const sphere = new THREE.Mesh(new THREE.SphereGeometry(0.092, 12, 10), matBomb);
    g.add(sphere);
    const ring = new THREE.Mesh(new THREE.TorusGeometry(0.094, 0.014, 6, 16), matBand);
    ring.rotation.x = Math.PI / 2;
    g.add(ring);
    const fuse = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.015, 0.06, 6), matBand);
    fuse.position.y = 0.11;
    g.add(fuse);
  }

  return g;
}

export class BoxesTable3D {
  public readonly group = new THREE.Group();
  private readonly boxesContainer = new THREE.Group();
  private readonly particlesContainer = new THREE.Group();
  private readonly audioHooks?: Boxes3DAudioHooks;

  private readonly hostPenguin: PenguinModel;
  private readonly npcSeats: BoxesNpcSeat[] = [];
  private readonly burstLight: THREE.PointLight;

  private boxVisuals: BoxVisual[] = [];
  private currentBoxCount: BoxCountOption = 9;
  private hoveredIndex: number | null = null;
  private isPlaying = false;
  private particles: ParticleItem[] = [];
  private shakeIntensity = 0;
  private shakeOffset = new THREE.Vector3();

  constructor(audioHooks?: Boxes3DAudioHooks) {
    this.audioHooks = audioHooks;

    this.buildShowcaseTable();
    this.group.add(this.boxesContainer);
    this.group.add(this.particlesContainer);

    // Warm/icy reactive light above the boxes
    this.burstLight = new THREE.PointLight(0xfbbf24, 0, 5.5);
    this.burstLight.position.set(0, TABLE_TOP_Y + 0.85, 0);
    this.group.add(this.burstLight);

    // Chibi Vinyl Host Penguin behind the showcase
    this.hostPenguin = new PenguinModel('dealer', 0.6, 0.98, false);
    this.hostPenguin.group.position.set(0, 0.04, -1.52);
    this.hostPenguin.group.rotation.y = 0;
    this.group.add(this.hostPenguin.group);

    // 2 Chibi Vinyl Spectators on side stools
    this.buildSpectators();

    // Initial 9-box preview layout
    this.rebuildGrid(9);
  }

  private buildShowcaseTable(): void {
    const matDarkWood = new THREE.MeshStandardMaterial({
      color: 0x0b1a2c,
      roughness: 0.42,
      metalness: 0.28,
    });
    const matBrass = new THREE.MeshStandardMaterial({
      color: 0xd4af37,
      roughness: 0.26,
      metalness: 0.82,
    });
    const matFelt = new THREE.MeshStandardMaterial({
      color: 0x0c344f,
      emissive: 0x072338,
      emissiveIntensity: 0.45,
      roughness: 0.62,
      metalness: 0.12,
    });
    const matIceTrim = new THREE.MeshStandardMaterial({
      color: 0x38bdf8,
      emissive: 0x0ea5e9,
      emissiveIntensity: 0.65,
      roughness: 0.2,
      metalness: 0.3,
    });

    // Pedestal base
    const base = new THREE.Mesh(
      new THREE.BoxGeometry(TABLE_W - 0.55, 0.14, TABLE_D - 0.55),
      matDarkWood
    );
    base.position.y = 0.07;
    this.group.add(base);

    const pillar = new THREE.Mesh(
      new THREE.BoxGeometry(TABLE_W - 0.95, TABLE_TOP_Y - 0.24, TABLE_D - 0.95),
      matDarkWood
    );
    pillar.position.y = 0.14 + (TABLE_TOP_Y - 0.24) / 2;
    this.group.add(pillar);

    // Tabletop frame
    const topFrame = new THREE.Mesh(
      new THREE.BoxGeometry(TABLE_W, 0.14, TABLE_D),
      matDarkWood
    );
    topFrame.position.y = TABLE_TOP_Y - 0.07;
    topFrame.receiveShadow = true;
    this.group.add(topFrame);

    // Recessed glacier velvet top
    const topFelt = new THREE.Mesh(
      new THREE.BoxGeometry(TABLE_W - 0.24, 0.02, TABLE_D - 0.24),
      matFelt
    );
    topFelt.position.y = TABLE_TOP_Y + 0.005;
    topFelt.receiveShadow = true;
    this.group.add(topFelt);

    // Brass perimeter rails
    const railLongGeo = new THREE.BoxGeometry(TABLE_W + 0.04, 0.045, 0.06);
    for (const zSign of [-1, 1]) {
      const rail = new THREE.Mesh(railLongGeo, matBrass);
      rail.position.set(0, TABLE_TOP_Y + 0.015, zSign * (TABLE_D / 2 - 0.01));
      this.group.add(rail);
    }
    const railShortGeo = new THREE.BoxGeometry(0.06, 0.045, TABLE_D + 0.04);
    for (const xSign of [-1, 1]) {
      const rail = new THREE.Mesh(railShortGeo, matBrass);
      rail.position.set(xSign * (TABLE_W / 2 - 0.01), TABLE_TOP_Y + 0.015, 0);
      this.group.add(rail);
    }

    // Glowing ice-neon under-rim
    const neonFront = new THREE.Mesh(
      new THREE.BoxGeometry(TABLE_W - 0.3, 0.028, 0.03),
      matIceTrim
    );
    neonFront.position.set(0, TABLE_TOP_Y - 0.12, TABLE_D / 2 + 0.005);
    this.group.add(neonFront);

    // Backlight marquee sign behind the showcase
    const signTex = makeSignTexture('GLACIAL BOXES', 'ABRE CAJAS · COBRA A TIEMPO');
    const signMat = new THREE.MeshBasicMaterial({ map: signTex });
    const signBoard = new THREE.Mesh(new THREE.PlaneGeometry(2.05, 0.56), signMat);
    signBoard.position.set(0, 2.24, -1.96);
    this.group.add(signBoard);

    const signBack = new THREE.Mesh(new THREE.BoxGeometry(2.14, 0.64, 0.08), matDarkWood);
    signBack.position.set(0, 2.24, -2.01);
    this.group.add(signBack);

    const postGeo = new THREE.CylinderGeometry(0.032, 0.036, 2.0, 8);
    for (const sx of [-0.92, 0.92]) {
      const post = new THREE.Mesh(postGeo, matBrass);
      post.position.set(sx, 1.0, -2.01);
      this.group.add(post);
    }
  }

  private buildSpectators(): void {
    const matStoolBase = new THREE.MeshStandardMaterial({
      color: 0xd4af37,
      roughness: 0.3,
      metalness: 0.8,
    });
    const matCushion = new THREE.MeshStandardMaterial({
      color: 0x0f3b5c,
      roughness: 0.6,
    });

    const configs: Array<{
      seatIndex: number;
      seatLabel: string;
      npcName: string;
      preset: 'monocle' | 'scarf';
      pos: THREE.Vector3;
      rotY: number;
    }> = [
      {
        seatIndex: 0,
        seatLabel: 'Silla Izquierda',
        npcName: 'Duque Pingo',
        preset: 'monocle',
        pos: new THREE.Vector3(-2.35, 0, -0.15),
        rotY: Math.PI * 0.42,
      },
      {
        seatIndex: 1,
        seatLabel: 'Silla Derecha',
        npcName: 'Nieve Pop',
        preset: 'scarf',
        pos: new THREE.Vector3(2.35, 0, -0.15),
        rotY: -Math.PI * 0.42,
      },
    ];

    for (const cfg of configs) {
      const stool = new THREE.Group();
      const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.16, 0.48, 10), matStoolBase);
      leg.position.y = 0.24;
      stool.add(leg);
      const seat = new THREE.Mesh(new THREE.CylinderGeometry(0.26, 0.24, 0.08, 14), matCushion);
      seat.position.y = 0.5;
      stool.add(seat);
      stool.position.copy(cfg.pos);
      this.group.add(stool);

      const penguin = new PenguinModel(cfg.preset, cfg.seatIndex * 1.9 + 0.5, 0.9, false);
      penguin.group.position.set(cfg.pos.x, 0.52, cfg.pos.z);
      penguin.group.rotation.y = cfg.rotY;
      this.group.add(penguin.group);

      this.npcSeats.push({
        seatIndex: cfg.seatIndex,
        seatLabel: cfg.seatLabel,
        npcName: cfg.npcName,
        penguin,
        stoolLocalPos: cfg.pos.clone(),
      });
    }
  }

  public rebuildGrid(boxCount: BoxCountOption): void {
    this.currentBoxCount = boxCount;
    this.hoveredIndex = null;

    // Clear previous box meshes
    while (this.boxesContainer.children.length > 0) {
      this.boxesContainer.remove(this.boxesContainer.children[0]);
    }
    this.boxVisuals = [];

    const cols = boxCount === 12 ? 4 : 3;
    const rows = boxCount === 6 ? 2 : 3;
    const boxSize = boxCount === 12 ? 0.42 : boxCount === 9 ? 0.46 : 0.52;
    const spacingX = boxCount === 12 ? 0.72 : boxCount === 9 ? 0.84 : 0.96;
    const spacingZ = boxCount === 6 ? 0.86 : 0.62;

    const totalW = (cols - 1) * spacingX;
    const totalD = (rows - 1) * spacingZ;

    const bodyH = boxSize * 0.68;
    const lidH = boxSize * 0.22;

    for (let i = 0; i < boxCount; i++) {
      const col = i % cols;
      const row = Math.floor(i / cols);
      const x = -totalW / 2 + col * spacingX;
      const z = -totalD / 2 + row * spacingZ;

      const root = new THREE.Group();
      const basePos = new THREE.Vector3(x, TABLE_TOP_Y + 0.02, z);
      root.position.copy(basePos);

      const bodyGroup = new THREE.Group();
      root.add(bodyGroup);

      const baseMat = new THREE.MeshStandardMaterial({
        color: 0x164e78,
        emissive: 0x0c4a6e,
        emissiveIntensity: 0.22,
        roughness: 0.28,
        metalness: 0.32,
        transparent: false,
        opacity: 1,
      });

      const lidMat = new THREE.MeshStandardMaterial({
        color: 0x22689a,
        emissive: 0x0ea5e9,
        emissiveIntensity: 0.24,
        roughness: 0.24,
        metalness: 0.36,
        transparent: false,
        opacity: 1,
      });

      const ribbonMat = new THREE.MeshStandardMaterial({
        color: 0xf5b841,
        emissive: 0xb45309,
        emissiveIntensity: 0.28,
        roughness: 0.22,
        metalness: 0.78,
        transparent: false,
        opacity: 1,
      });

      // Box base
      const baseMesh = new THREE.Mesh(
        new THREE.BoxGeometry(boxSize, bodyH, boxSize),
        baseMat
      );
      baseMesh.position.y = bodyH / 2;
      bodyGroup.add(baseMesh);

      // Gold ribbons around base
      const ribW = boxSize * 0.16;
      const ribX = new THREE.Mesh(
        new THREE.BoxGeometry(boxSize + 0.012, bodyH + 0.004, ribW),
        ribbonMat
      );
      ribX.position.y = bodyH / 2;
      bodyGroup.add(ribX);

      const ribZ = new THREE.Mesh(
        new THREE.BoxGeometry(ribW, bodyH + 0.004, boxSize + 0.012),
        ribbonMat
      );
      ribZ.position.y = bodyH / 2;
      bodyGroup.add(ribZ);

      // Articulated lid hinged at the back edge (-Z)
      const lidPivot = new THREE.Group();
      lidPivot.position.set(0, bodyH, -boxSize / 2);
      bodyGroup.add(lidPivot);

      const lidMesh = new THREE.Mesh(
        new THREE.BoxGeometry(boxSize + 0.04, lidH, boxSize + 0.04),
        lidMat
      );
      lidMesh.position.set(0, lidH / 2, boxSize / 2);
      lidPivot.add(lidMesh);

      const lidRibX = new THREE.Mesh(
        new THREE.BoxGeometry(boxSize + 0.05, lidH + 0.01, ribW),
        ribbonMat
      );
      lidRibX.position.set(0, lidH / 2, boxSize / 2);
      lidPivot.add(lidRibX);

      const lidRibZ = new THREE.Mesh(
        new THREE.BoxGeometry(ribW, lidH + 0.01, boxSize + 0.05),
        ribbonMat
      );
      lidRibZ.position.set(0, lidH / 2, boxSize / 2);
      lidPivot.add(lidRibZ);

      // Bow knot on top of lid
      const bowL = new THREE.Mesh(new THREE.TorusGeometry(0.045, 0.014, 6, 12), ribbonMat);
      bowL.position.set(-0.04, lidH + 0.03, boxSize / 2);
      bowL.rotation.y = 0.4;
      lidPivot.add(bowL);

      const bowR = new THREE.Mesh(new THREE.TorusGeometry(0.045, 0.014, 6, 12), ribbonMat);
      bowR.position.set(0.04, lidH + 0.03, boxSize / 2);
      bowR.rotation.y = -0.4;
      lidPivot.add(bowR);

      // Content container (holds revealed 3D prize or trap)
      const contentRoot = new THREE.Group();
      contentRoot.position.set(0, bodyH * 0.72, 0);
      bodyGroup.add(contentRoot);

      // Invisible hit proxy for smooth raycasting
      const hitMesh = new THREE.Mesh(
        new THREE.BoxGeometry(boxSize + 0.1, bodyH + lidH + 0.14, boxSize + 0.1),
        new THREE.MeshBasicMaterial({ visible: false })
      );
      hitMesh.position.y = (bodyH + lidH) / 2;
      hitMesh.userData.boxIndex = i;
      root.add(hitMesh);

      this.boxesContainer.add(root);
      this.boxVisuals.push({
        index: i,
        root,
        bodyGroup,
        lidPivot,
        hitMesh,
        baseMat,
        lidMat,
        ribbonMat,
        contentRoot,
        basePos,
        state: 'closed',
        animTimer: 0,
        lidAngle: 0,
        liftY: 0,
        revealedKind: null,
        pendingOpenSound: false,
        pendingRevealEvent: false,
        isClearedReveal: false,
        openedCountSnapshot: 0,
      });
    }
  }

  public getBoxHitMeshes(): THREE.Mesh[] {
    return this.boxVisuals.map((b) => b.hitMesh);
  }

  public setHoveredBox(index: number | null): void {
    this.hoveredIndex = index;
  }

  private clearContent(vis: BoxVisual): void {
    while (vis.contentRoot.children.length > 0) {
      vis.contentRoot.remove(vis.contentRoot.children[0]);
    }
  }

  private populateBoxContent(vis: BoxVisual, cell: BoxCell, ghost: boolean): void {
    this.clearContent(vis);
    const mesh =
      cell.kind === 'prize'
        ? buildPrizeMesh(cell.prizeType ?? 'gold_fish', ghost)
        : buildTrapMesh(cell.trapType ?? 'frost_bomb', ghost);
    vis.contentRoot.add(mesh);
    vis.revealedKind = cell.kind;
  }

  private revealUnopenedBoxesGhost(boxes: BoxCell[]): void {
    for (const cell of boxes) {
      const vis = this.boxVisuals[cell.index];
      if (!vis || vis.state === 'opened' || vis.state === 'opening') continue;
      vis.state = 'ghost_revealed';
      vis.animTimer = 0;
      this.populateBoxContent(vis, cell, true);

      // Semi-transparent arctic shell so remaining sealed prizes/traps are clearly readable
      vis.baseMat.transparent = true;
      vis.baseMat.opacity = 0.36;
      vis.lidMat.transparent = true;
      vis.lidMat.opacity = 0.36;
      vis.ribbonMat.transparent = true;
      vis.ribbonMat.opacity = 0.42;

      if (cell.kind === 'trap') {
        vis.baseMat.color.setHex(0x4c1d2e);
        vis.baseMat.emissive.setHex(0x9f1239);
        vis.baseMat.emissiveIntensity = 0.32;
      } else {
        vis.baseMat.color.setHex(0x164e63);
        vis.baseMat.emissive.setHex(0x0284c7);
        vis.baseMat.emissiveIntensity = 0.25;
      }
    }
  }

  public syncState(state: BoxesState, event?: Boxes3DSyncEvent): void {
    if (state.boxCount !== this.currentBoxCount || this.boxVisuals.length !== state.boxCount) {
      this.rebuildGrid(state.boxCount);
    }

    this.isPlaying = state.phase === 'playing';

    if (event?.type === 'config' || event?.type === 'start') {
      // Reset all boxes to fresh closed arctic gift boxes
      for (const vis of this.boxVisuals) {
        vis.state = 'closed';
        vis.animTimer = 0;
        vis.lidAngle = 0;
        vis.liftY = 0;
        vis.lidPivot.rotation.x = 0;
        vis.root.position.copy(vis.basePos);
        vis.bodyGroup.rotation.set(0, 0, 0);
        vis.revealedKind = null;
        this.clearContent(vis);

        vis.baseMat.transparent = false;
        vis.baseMat.opacity = 1;
        vis.baseMat.color.setHex(0x164e78);
        vis.baseMat.emissive.setHex(0x0c4a6e);
        vis.baseMat.emissiveIntensity = 0.22;

        vis.lidMat.transparent = false;
        vis.lidMat.opacity = 1;
        vis.lidMat.color.setHex(0x22689a);
        vis.lidMat.emissive.setHex(0x0ea5e9);
        vis.lidMat.emissiveIntensity = 0.24;

        vis.ribbonMat.transparent = false;
        vis.ribbonMat.opacity = 1;
        vis.ribbonMat.color.setHex(0xf5b841);
      }

      if (event.type === 'start') {
        this.hostPenguin.triggerGesture('bet');
        for (const s of this.npcSeats) {
          if (s.penguin.isOccupied()) s.penguin.triggerGesture('check');
        }
      }
      return;
    }

    if (
      (event?.type === 'open_prize' || event?.type === 'open_cleared' || event?.type === 'open_trap') &&
      event.boxIndex !== undefined
    ) {
      const vis = this.boxVisuals[event.boxIndex];
      const cell = state.boxes[event.boxIndex];
      if (vis && cell) {
        vis.state = 'opening';
        vis.animTimer = 0;
        vis.pendingOpenSound = true;
        vis.pendingRevealEvent = true;
        vis.isClearedReveal = event.type === 'open_cleared';
        vis.openedCountSnapshot = event.openedCount ?? state.openedSafeCount;
        this.populateBoxContent(vis, cell, false);
        this.audioHooks?.onBoxLevitate?.();
      }

      if (event.type === 'open_trap' || event.type === 'open_cleared') {
        // Reveal remaining unopened boxes in semi-transparency
        this.revealUnopenedBoxesGhost(state.boxes);
      }
      return;
    }

    if (event?.type === 'cashout') {
      this.revealUnopenedBoxesGhost(state.boxes);
      this.spawnParticles(new THREE.Vector3(0, TABLE_TOP_Y + 0.5, 0), 'confetti', 28);
      this.burstLight.color.setHex(0xfbbf24);
      this.burstLight.position.set(0, TABLE_TOP_Y + 0.9, 0);
      this.burstLight.intensity = 4.2;
      this.hostPenguin.triggerGesture('win');
      for (const s of this.npcSeats) {
        if (s.penguin.isOccupied()) s.penguin.triggerGesture('win');
      }
      this.audioHooks?.onCashOut?.(event.multiplier ?? state.currentMultiplier);
    }
  }

  private spawnParticles(origin: THREE.Vector3, kind: 'confetti' | 'smoke', count: number): void {
    const colors =
      kind === 'confetti'
        ? [0xfbbf24, 0x38bdf8, 0x34d399, 0xfef08a, 0xf472b6]
        : [0x94a3b8, 0xcbd5e1, 0x7dd3fc, 0xfb7185];

    const geo =
      kind === 'confetti'
        ? new THREE.BoxGeometry(0.045, 0.045, 0.012)
        : new THREE.SphereGeometry(0.055, 6, 6);

    for (let i = 0; i < count; i++) {
      const mat = new THREE.MeshBasicMaterial({
        color: colors[i % colors.length],
        transparent: true,
        opacity: kind === 'confetti' ? 0.95 : 0.72,
      });
      const mesh = new THREE.Mesh(geo, mat);
      mesh.position.copy(origin);
      this.particlesContainer.add(mesh);

      const angle = Math.random() * Math.PI * 2;
      const speed = kind === 'confetti' ? 0.8 + Math.random() * 1.4 : 0.35 + Math.random() * 0.65;
      const vel = new THREE.Vector3(
        Math.cos(angle) * speed,
        kind === 'confetti' ? 1.6 + Math.random() * 1.4 : 0.75 + Math.random() * 0.75,
        Math.sin(angle) * speed
      );
      const rotSpeed = new THREE.Vector3(
        (Math.random() - 0.5) * 10,
        (Math.random() - 0.5) * 10,
        (Math.random() - 0.5) * 10
      );

      this.particles.push({
        mesh,
        mat,
        vel,
        rotSpeed,
        life: 0,
        maxLife: kind === 'confetti' ? 1.1 + Math.random() * 0.45 : 0.85 + Math.random() * 0.4,
        kind,
      });
    }
  }

  public getShakeOffset(out = new THREE.Vector3()): THREE.Vector3 {
    return out.copy(this.shakeOffset);
  }

  public update(elapsed: number, dt: number): void {
    // 1. Decay reactive burst light & camera shake
    if (this.burstLight.intensity > 0.02) {
      this.burstLight.intensity = Math.max(0, this.burstLight.intensity - dt * 5.2);
    }
    if (this.shakeIntensity > 0.001) {
      this.shakeIntensity = Math.max(0, this.shakeIntensity - dt * 2.4);
      this.shakeOffset.set(
        (Math.random() - 0.5) * this.shakeIntensity * 0.14,
        (Math.random() - 0.5) * this.shakeIntensity * 0.1,
        0
      );
    } else {
      this.shakeOffset.set(0, 0, 0);
    }

    // 2. Host & spectator penguin animations
    if (this.hoveredIndex !== null && this.boxVisuals[this.hoveredIndex]) {
      const targetX = this.boxVisuals[this.hoveredIndex].basePos.x;
      this.hostPenguin.setLookTarget(THREE.MathUtils.clamp(targetX * 0.25, -0.45, 0.45), -0.16);
    } else {
      this.hostPenguin.setLookTarget(Math.sin(elapsed * 0.7) * 0.18, -0.06);
    }
    this.hostPenguin.update(elapsed, dt);

    for (const seat of this.npcSeats) {
      seat.penguin.update(elapsed, dt);
    }

    // 3. Box hover, opening, and reveal animations
    for (const vis of this.boxVisuals) {
      const isHovered = this.isPlaying && vis.state === 'closed' && this.hoveredIndex === vis.index;

      if (vis.state === 'closed') {
        const targetLift = isHovered ? 0.075 : 0;
        vis.liftY = THREE.MathUtils.lerp(vis.liftY, targetLift, Math.min(1, dt * 12));
        vis.root.position.y = vis.basePos.y + vis.liftY;

        if (isHovered) {
          // Luminous glow + subtle micro-vibration on hover
          vis.bodyGroup.rotation.z = Math.sin(elapsed * 28 + vis.index) * 0.045;
          vis.bodyGroup.rotation.x = Math.cos(elapsed * 24 + vis.index) * 0.03;
          vis.baseMat.emissive.setHex(0x38bdf8);
          vis.baseMat.emissiveIntensity = 0.65;
          vis.lidMat.emissive.setHex(0xfbbf24);
          vis.lidMat.emissiveIntensity = 0.55;
        } else {
          vis.bodyGroup.rotation.z = THREE.MathUtils.lerp(vis.bodyGroup.rotation.z, 0, Math.min(1, dt * 12));
          vis.bodyGroup.rotation.x = THREE.MathUtils.lerp(vis.bodyGroup.rotation.x, 0, Math.min(1, dt * 12));
          vis.baseMat.emissive.setHex(0x0c4a6e);
          vis.baseMat.emissiveIntensity = 0.22;
          vis.lidMat.emissive.setHex(0x0ea5e9);
          vis.lidMat.emissiveIntensity = 0.24;
        }
      } else if (vis.state === 'opening') {
        vis.animTimer += dt;
        const levitatePhase = 0.26;
        const openPhase = 0.62;

        if (vis.animTimer < levitatePhase) {
          // Levitate & tremble in anticipation
          const t = vis.animTimer / levitatePhase;
          vis.liftY = THREE.MathUtils.lerp(0.06, 0.26, t);
          vis.root.position.y = vis.basePos.y + vis.liftY;
          vis.bodyGroup.rotation.z = Math.sin(vis.animTimer * 48) * 0.095;
          vis.bodyGroup.rotation.x = Math.cos(vis.animTimer * 42) * 0.065;
          vis.contentRoot.scale.setScalar(0.01);
        } else {
          if (vis.pendingOpenSound) {
            vis.pendingOpenSound = false;
            this.audioHooks?.onBoxOpen?.();
          }

          const tOpen = Math.min(1, (vis.animTimer - levitatePhase) / (openPhase - levitatePhase));
          const ease = 1 - Math.pow(1 - tOpen, 3);
          vis.lidAngle = -1.95 * ease;
          vis.lidPivot.rotation.x = vis.lidAngle;
          vis.liftY = THREE.MathUtils.lerp(0.26, 0.02, ease);
          vis.root.position.y = vis.basePos.y + vis.liftY;
          vis.bodyGroup.rotation.z = THREE.MathUtils.lerp(vis.bodyGroup.rotation.z, 0, Math.min(1, dt * 14));
          vis.bodyGroup.rotation.x = THREE.MathUtils.lerp(vis.bodyGroup.rotation.x, 0, Math.min(1, dt * 14));
          vis.contentRoot.scale.setScalar(Math.max(0.01, ease));
          vis.contentRoot.position.y = 0.22 + ease * 0.24;

          if (vis.pendingRevealEvent && tOpen >= 0.45) {
            vis.pendingRevealEvent = false;
            const burstPos = vis.basePos.clone().add(new THREE.Vector3(0, 0.42, 0));

            if (vis.revealedKind === 'prize') {
              vis.baseMat.color.setHex(0x0f5132);
              vis.baseMat.emissive.setHex(0x10b981);
              vis.baseMat.emissiveIntensity = 0.45;
              this.spawnParticles(burstPos, 'confetti', vis.isClearedReveal ? 30 : 14);
              this.burstLight.color.setHex(0xfbbf24);
              this.burstLight.position.copy(burstPos).add(new THREE.Vector3(0, 0.35, 0));
              this.burstLight.intensity = vis.isClearedReveal ? 4.5 : 2.6;
              this.audioHooks?.onPrizeReveal?.(vis.openedCountSnapshot, vis.isClearedReveal);

              if (vis.isClearedReveal || vis.openedCountSnapshot >= 3) {
                this.hostPenguin.triggerGesture('win');
                for (const s of this.npcSeats) {
                  if (s.penguin.isOccupied()) s.penguin.triggerGesture('win');
                }
              } else {
                this.hostPenguin.triggerGesture('check');
              }
            } else {
              vis.baseMat.color.setHex(0x7f1d1d);
              vis.baseMat.emissive.setHex(0xef4444);
              vis.baseMat.emissiveIntensity = 0.55;
              this.spawnParticles(burstPos, 'smoke', 18);
              this.burstLight.color.setHex(0xfb7185);
              this.burstLight.position.copy(burstPos).add(new THREE.Vector3(0, 0.35, 0));
              this.burstLight.intensity = 3.2;
              this.shakeIntensity = 0.9;
              this.audioHooks?.onTrapBust?.();

              this.hostPenguin.triggerGesture('lose');
              for (const s of this.npcSeats) {
                if (s.penguin.isOccupied()) s.penguin.triggerGesture('lose');
              }
            }
          }

          if (tOpen >= 1) {
            vis.state = 'opened';
          }
        }
      } else if (vis.state === 'opened') {
        // Gentle floating spin for revealed prize/trap
        vis.contentRoot.rotation.y += dt * (vis.revealedKind === 'prize' ? 1.8 : 0.7);
        vis.contentRoot.position.y = 0.44 + Math.sin(elapsed * 3.0 + vis.index) * 0.03;
      } else if (vis.state === 'ghost_revealed') {
        vis.lidAngle = THREE.MathUtils.lerp(vis.lidAngle, -1.55, Math.min(1, dt * 8));
        vis.lidPivot.rotation.x = vis.lidAngle;
        vis.contentRoot.scale.setScalar(0.88);
        vis.contentRoot.position.y = 0.38;
        vis.contentRoot.rotation.y += dt * 0.9;
      }
    }

    // 4. Update particles
    for (let i = this.particles.length - 1; i >= 0; i--) {
      const p = this.particles[i];
      p.life += dt;
      if (p.life >= p.maxLife) {
        this.particlesContainer.remove(p.mesh);
        p.mat.dispose();
        this.particles.splice(i, 1);
        continue;
      }
      const progress = p.life / p.maxLife;
      if (p.kind === 'confetti') {
        p.vel.y -= 4.2 * dt;
      } else {
        p.vel.y += 0.35 * dt;
        p.mesh.scale.setScalar(1 + progress * 1.35);
      }
      p.mesh.position.addScaledVector(p.vel, dt);
      p.mesh.rotation.x += p.rotSpeed.x * dt;
      p.mesh.rotation.y += p.rotSpeed.y * dt;
      p.mesh.rotation.z += p.rotSpeed.z * dt;
      p.mat.opacity = (1 - progress) * (p.kind === 'confetti' ? 0.95 : 0.65);
    }
  }

  public getCameraWorld(): { pos: THREE.Vector3; lookAt: THREE.Vector3 } {
    this.group.updateMatrixWorld(true);
    const pos = new THREE.Vector3(0, 2.58, 2.72);
    const lookAt = new THREE.Vector3(0, 1.04, -0.15);
    return {
      pos: pos.applyMatrix4(this.group.matrixWorld),
      lookAt: lookAt.applyMatrix4(this.group.matrixWorld),
    };
  }

  public getStandPosWorld(): { pos: THREE.Vector3; facingYaw: number; cameraYaw: number } {
    this.group.updateMatrixWorld(true);
    const localStand = new THREE.Vector3(0, 0, 2.42);
    const worldStand = localStand.applyMatrix4(this.group.matrixWorld);
    const facingYaw = this.group.rotation.y + Math.PI;
    const cameraYaw = this.group.rotation.y;
    return { pos: worldStand, facingYaw, cameraYaw };
  }

  public getNpcSeats(): Array<{
    seatIndex: number;
    seatLabel: string;
    npcName: string;
    occupied: boolean;
  }> {
    return this.npcSeats.map((s) => ({
      seatIndex: s.seatIndex,
      seatLabel: s.seatLabel,
      npcName: s.npcName,
      occupied: s.penguin.isOccupied(),
    }));
  }

  public setNpcOccupied(seatIndex: number, occupied: boolean): boolean {
    const seat = this.npcSeats[seatIndex];
    if (!seat) return false;
    seat.penguin.setOccupied(occupied);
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
    return this.npcSeats.map((s) => ({
      seatIndex: s.seatIndex,
      seatLabel: s.seatLabel,
      npcName: s.npcName,
      occupied: s.penguin.isOccupied(),
      worldPos: s.stoolLocalPos.clone().applyMatrix4(this.group.matrixWorld),
    }));
  }
}
