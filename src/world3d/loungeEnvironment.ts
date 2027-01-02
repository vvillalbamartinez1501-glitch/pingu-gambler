import * as THREE from 'three';
import { Blackjack3DAudioHooks, BlackjackTable3D } from './blackjackTable3D';
import { Boxes3DAudioHooks, BoxesTable3D } from './boxesTable3D';
import {
  ARCTIC_BAR_PLACEMENT,
  CASINO_ROOM,
  CASINO_STATIONS,
  stationCenterVector,
} from './casinoLayout';
import { Dice3DAudioHooks, DiceTable3D } from './diceTable3D';
import { DolphinCrash3DAudioHooks, DolphinCrashBay3D } from './dolphinCrashBay3D';
import { FishRun3DAudioHooks, FishRunTank3D } from './fishRunTank3D';
import { freezeStaticObject, makeMatrix, StaticMeshBatcher } from './geometryUtils';
import { GolfDarts3DAudioHooks, GolfDartsZone3D } from './golfDartsZone3D';
import { MinesTable3D, MinesTableAudioHooks } from './minesTable3D';
import { PenguinModel } from './penguinModel';
import { SLOT_SYMBOLS, SlotsEngine } from '../slots/slotsEngine';
import { Plinko3DAudioHooks, PlinkoBoard3D } from './plinkoBoard3D';
import { PolarTower3D, PolarTower3DAudioHooks } from './polarTower3D';
import { PokerTable3D, PokerTable3DAudioHooks } from './pokerTable3D';
import { Roulette3DAudioHooks, RouletteTable3D } from './rouletteTable3D';
import { ScratchKiosk3D, ScratchKioskAudioHooks } from './scratchKiosk3D';
import { SlotMachine3D, SlotMachineAudioHooks } from './slotMachine3D';
import {
  AnimatedEntity,
  Collider,
  EntityZone,
  GameId,
  LoungeSceneData,
  SlotsNpcController,
} from './types';

function createMarbleIceTexture(): THREE.CanvasTexture {
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;

  const grad = ctx.createRadialGradient(size / 2, size / 2, 10, size / 2, size / 2, size / 2);
  grad.addColorStop(0, '#0f2c3f');
  grad.addColorStop(0.55, '#091d2d');
  grad.addColorStop(1, '#05121d');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, size, size);

  ctx.strokeStyle = 'rgba(125, 211, 252, 0.09)';
  ctx.lineWidth = 1.5;
  const step = 32;
  for (let i = 0; i <= size; i += step) {
    ctx.beginPath();
    ctx.moveTo(i, 0);
    ctx.lineTo(i, size);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(0, i);
    ctx.lineTo(size, i);
    ctx.stroke();
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(4, 4);
  return tex;
}

function createBeaconRing(
  scene: THREE.Scene,
  x: number,
  z: number,
  color: number,
  innerRadius = 0.65,
  outerRadius = 0.82
): THREE.Mesh {
  const ring = new THREE.Mesh(
    new THREE.RingGeometry(innerRadius, outerRadius, 28),
    new THREE.MeshBasicMaterial({
      color,
      transparent: true,
      opacity: 0.65,
      side: THREE.DoubleSide,
    })
  );
  ring.rotation.x = -Math.PI / 2;
  ring.position.set(x, 0.02, z);
  scene.add(ring);
  return ring;
}

interface LoungePalette {
  matIceWall: THREE.MeshLambertMaterial;
  matCeiling: THREE.MeshLambertMaterial;
  matFrostColumn: THREE.MeshLambertMaterial;
  matBrass: THREE.MeshLambertMaterial;
  matDarkWood: THREE.MeshLambertMaterial;
  matNeonIce: THREE.MeshBasicMaterial;
  matAmberBulb: THREE.MeshBasicMaterial;
  matWindowGlass: THREE.MeshBasicMaterial;
  matPromenadeAccent: THREE.MeshBasicMaterial;
}

function createLoungePalette(): LoungePalette {
  return {
    matIceWall: new THREE.MeshLambertMaterial({ color: 0x0d2638 }),
    matCeiling: new THREE.MeshLambertMaterial({ color: 0x06131f }),
    matFrostColumn: new THREE.MeshLambertMaterial({
      color: 0x7dd3fc,
      emissive: 0x0c4a6e,
      emissiveIntensity: 0.35,
    }),
    matBrass: new THREE.MeshLambertMaterial({ color: 0xe5b14a }),
    matDarkWood: new THREE.MeshLambertMaterial({ color: 0x162230 }),
    matNeonIce: new THREE.MeshBasicMaterial({ color: 0x38bdf8 }),
    matAmberBulb: new THREE.MeshBasicMaterial({ color: 0xfde68a }),
    matWindowGlass: new THREE.MeshBasicMaterial({
      color: 0x0b253a,
      transparent: true,
      opacity: 0.26,
      depthWrite: false,
    }),
    matPromenadeAccent: new THREE.MeshBasicMaterial({
      color: 0x1e4e6e,
      side: THREE.DoubleSide,
    }),
  };
}

/**
 * Builds the static octagonal Iceberg Lounge hall, floor, columns, chandelier,
 * and Arctic Bar into minimal batched draw calls.
 */
function buildHallArchitecture(
  scene: THREE.Scene,
  palette: LoungePalette,
  colliders: Collider[]
): void {
  const {
    wallRadius,
    floorRadius,
    wallHeight,
    columnDistance,
    columnColliderRadius,
    outerRingInner,
    outerRingOuter,
    promenadeRingInner,
    promenadeRingOuter,
    vipRingInner,
    vipRingOuter,
  } = CASINO_ROOM;

  // Floor slab
  const floorTex = createMarbleIceTexture();
  const floor = new THREE.Mesh(
    new THREE.CylinderGeometry(floorRadius, floorRadius, 0.2, 8),
    new THREE.MeshLambertMaterial({ map: floorTex })
  );
  floor.position.y = -0.1;
  freezeStaticObject(floor);
  scene.add(floor);

  // Outer glowing octagonal border ring
  const outerRing = new THREE.Mesh(
    new THREE.RingGeometry(outerRingInner, outerRingOuter, 8),
    new THREE.MeshBasicMaterial({
      color: 0x38bdf8,
      side: THREE.DoubleSide,
    })
  );
  outerRing.rotation.x = -Math.PI / 2;
  outerRing.rotation.z = Math.PI / 8;
  outerRing.position.y = 0.014;
  freezeStaticObject(outerRing);
  scene.add(outerRing);

  // Batched static architecture (walls, columns, floor inlays, ceiling, chandelier, bar)
  const archBatcher = new StaticMeshBatcher();
  const sideLen = 2 * wallRadius * Math.tan(Math.PI / 8);

  // Central VIP Brass Ring & Mid-Promenade Walkway Ring
  const vipRingGeo = new THREE.RingGeometry(vipRingInner, vipRingOuter, 44);
  archBatcher.add(vipRingGeo, palette.matBrass, makeMatrix(0, 0.012, 0, -Math.PI / 2, 0, 0));
  vipRingGeo.dispose();

  const promenadeRingGeo = new THREE.RingGeometry(promenadeRingInner, promenadeRingOuter, 56);
  archBatcher.add(
    promenadeRingGeo,
    palette.matPromenadeAccent,
    makeMatrix(0, 0.011, 0, -Math.PI / 2, 0, 0)
  );
  promenadeRingGeo.dispose();

  // Octagonal walls & corner frost columns
  const baseWallGeo = new THREE.BoxGeometry(sideLen, 1.35, 0.45);
  const headerWallGeo = new THREE.BoxGeometry(sideLen, 1.25, 0.45);
  const windowSpanH = wallHeight - 2.6;
  const glassGeo = new THREE.PlaneGeometry(sideLen - 0.6, windowSpanH);
  const mullionGeo = new THREE.BoxGeometry(0.12, windowSpanH + 0.05, 0.16);
  const solidWallGeo = new THREE.BoxGeometry(sideLen, wallHeight, 0.45);
  const neonTrimGeo = new THREE.BoxGeometry(sideLen - 1.4, 0.08, 0.08);
  const sconceGeo = new THREE.SphereGeometry(0.2, 10, 8);
  const shaftGeo = new THREE.CylinderGeometry(0.45, 0.52, wallHeight, 6);
  const colBaseGeo = new THREE.CylinderGeometry(0.66, 0.72, 0.38, 6);
  const colCapGeo = new THREE.CylinderGeometry(0.7, 0.6, 0.36, 6);

  for (let i = 0; i < 8; i++) {
    const angle = (i * Math.PI) / 4;
    const cx = Math.sin(angle) * wallRadius;
    const cz = -Math.cos(angle) * wallRadius;
    const wallM = makeMatrix(cx, 0, cz, 0, -angle, 0);

    const isWindowWall = i === 0 || i === 1 || i === 7 || i === 4;
    if (isWindowWall) {
      archBatcher.add(baseWallGeo, palette.matIceWall, wallM.clone().multiply(makeMatrix(0, 0.675, 0)));
      archBatcher.add(
        headerWallGeo,
        palette.matIceWall,
        wallM.clone().multiply(makeMatrix(0, wallHeight - 0.625, 0))
      );
      archBatcher.add(
        glassGeo,
        palette.matWindowGlass,
        wallM.clone().multiply(makeMatrix(0, 1.35 + windowSpanH / 2, 0))
      );
      for (const offsetX of [-sideLen * 0.24, 0, sideLen * 0.24]) {
        archBatcher.add(
          mullionGeo,
          palette.matBrass,
          wallM.clone().multiply(makeMatrix(offsetX, 1.35 + windowSpanH / 2, 0))
        );
      }
    } else {
      archBatcher.add(
        solidWallGeo,
        palette.matIceWall,
        wallM.clone().multiply(makeMatrix(0, wallHeight / 2, 0))
      );
      archBatcher.add(
        neonTrimGeo,
        palette.matNeonIce,
        wallM.clone().multiply(makeMatrix(0, wallHeight - 2.1, 0.26))
      );
      archBatcher.add(sconceGeo, palette.matAmberBulb, wallM.clone().multiply(makeMatrix(0, 4.0, 0.34)));
    }

    const colAngle = angle + Math.PI / 8;
    const colX = Math.sin(colAngle) * columnDistance;
    const colZ = -Math.cos(colAngle) * columnDistance;
    archBatcher.add(shaftGeo, palette.matFrostColumn, makeMatrix(colX, wallHeight / 2, colZ));
    archBatcher.add(colBaseGeo, palette.matBrass, makeMatrix(colX, 0.19, colZ));
    archBatcher.add(colCapGeo, palette.matBrass, makeMatrix(colX, wallHeight - 0.18, colZ));

    colliders.push({ kind: 'circle', x: colX, z: colZ, radius: columnColliderRadius });
  }

  baseWallGeo.dispose();
  headerWallGeo.dispose();
  glassGeo.dispose();
  mullionGeo.dispose();
  solidWallGeo.dispose();
  neonTrimGeo.dispose();
  sconceGeo.dispose();
  shaftGeo.dispose();
  colBaseGeo.dispose();
  colCapGeo.dispose();

  // Vaulted Ceiling
  const ceilingGeo = new THREE.CylinderGeometry(floorRadius, floorRadius, 0.3, 8);
  archBatcher.add(ceilingGeo, palette.matCeiling, makeMatrix(0, wallHeight + 0.15, 0));
  ceilingGeo.dispose();

  // Centerpiece Chandelier (proportioned to the 8.4m hall)
  const chandelierY = wallHeight - 2.5;
  const rodLen = wallHeight - chandelierY;
  const rodGeo = new THREE.CylinderGeometry(0.055, 0.055, rodLen, 8);
  archBatcher.add(rodGeo, palette.matBrass, makeMatrix(0, chandelierY + rodLen / 2, 0));
  rodGeo.dispose();

  const haloRadius = 1.85;
  const haloGeo = new THREE.TorusGeometry(haloRadius, 0.075, 8, 32);
  archBatcher.add(haloGeo, palette.matBrass, makeMatrix(0, chandelierY, 0, Math.PI / 2, 0, 0));
  haloGeo.dispose();

  const bulbGeo = new THREE.SphereGeometry(0.15, 8, 8);
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI * 2;
    archBatcher.add(
      bulbGeo,
      palette.matAmberBulb,
      makeMatrix(Math.cos(a) * haloRadius, chandelierY - 0.1, Math.sin(a) * haloRadius)
    );
  }
  bulbGeo.dispose();

  // Static Arctic Bar structure (WNW alcove, facing center)
  const barM = makeMatrix(
    ARCTIC_BAR_PLACEMENT.x,
    0,
    ARCTIC_BAR_PLACEMENT.z,
    0,
    ARCTIC_BAR_PLACEMENT.rotationY,
    0
  );
  const counterBodyGeo = new THREE.BoxGeometry(5.6, 1.15, 1.1);
  archBatcher.add(counterBodyGeo, palette.matIceWall, barM.clone().multiply(makeMatrix(0, 0.575, 0)));
  counterBodyGeo.dispose();

  const counterTopGeo = new THREE.BoxGeometry(5.85, 0.12, 1.32);
  archBatcher.add(counterTopGeo, palette.matFrostColumn, barM.clone().multiply(makeMatrix(0, 1.21, 0)));
  counterTopGeo.dispose();

  const barNeonGeo = new THREE.BoxGeometry(5.5, 0.06, 0.06);
  archBatcher.add(barNeonGeo, palette.matAmberBulb, barM.clone().multiply(makeMatrix(0, 1.12, 0.58)));
  barNeonGeo.dispose();

  const stoolPedGeo = new THREE.CylinderGeometry(0.05, 0.14, 0.72, 8);
  const stoolTopGeo = new THREE.CylinderGeometry(0.28, 0.28, 0.09, 12);
  for (const sx of [-1.8, 0, 1.8]) {
    archBatcher.add(stoolPedGeo, palette.matBrass, barM.clone().multiply(makeMatrix(sx, 0.36, 1.15)));
    archBatcher.add(stoolTopGeo, palette.matDarkWood, barM.clone().multiply(makeMatrix(sx, 0.75, 1.15)));
  }
  stoolPedGeo.dispose();
  stoolTopGeo.dispose();

  archBatcher.buildInto(scene);
  colliders.push(ARCTIC_BAR_PLACEMENT.collider);
}

interface SlotsBankBundle {
  heroSlot: SlotMachine3D;
  slotsCenter: THREE.Vector3;
  slotsStandPos: THREE.Vector3;
  slotsCameraPos: THREE.Vector3;
  slotsCameraLookAt: THREE.Vector3;
  slotsBeaconRing: THREE.Mesh;
  slotsNpcController: SlotsNpcController;
}

function buildSlotsBank(
  scene: THREE.Scene,
  matBrass: THREE.MeshLambertMaterial,
  slotAudioHooks: SlotMachineAudioHooks,
  colliders: Collider[],
  animatedEntities: AnimatedEntity[]
): SlotsBankBundle {
  const placement = CASINO_STATIONS.slots;
  const slotsCenter = stationCenterVector('slots');

  const slotsBank = new THREE.Group();
  slotsBank.position.copy(slotsCenter);
  slotsBank.rotation.y = placement.rotationY;

  const leftSlot = new SlotMachine3D({}, false);
  leftSlot.group.position.set(-1.55, 0, 0);
  const heroSlot = new SlotMachine3D(slotAudioHooks, true);
  heroSlot.group.position.set(0, 0, 0);
  const rightSlot = new SlotMachine3D({}, false);
  rightSlot.group.position.set(1.55, 0, 0);

  slotsBank.add(leftSlot.group, heroSlot.group, rightSlot.group);

  // 3 Luxury Casino Stools in front of the 3 Slot Machines + 2 Seated NPC Penguins
  const matSlotVelvet = new THREE.MeshLambertMaterial({ color: 0x0f2e42 });
  for (const sx of [-1.55, 0, 1.55]) {
    const stool = new THREE.Group();
    const ped = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.14, 0.56, 12), matBrass);
    ped.position.y = 0.28;
    const cushion = new THREE.Mesh(new THREE.CylinderGeometry(0.36, 0.34, 0.13, 16), matSlotVelvet);
    cushion.position.y = 0.58;
    const back = new THREE.Mesh(new THREE.BoxGeometry(0.56, 0.48, 0.1), matSlotVelvet);
    back.position.set(0, 0.85, 0.28);
    const trim = new THREE.Mesh(new THREE.BoxGeometry(0.6, 0.045, 0.12), matBrass);
    trim.position.set(0, 1.11, 0.28);
    stool.add(ped, cushion, back, trim);
    stool.position.set(sx, 0, 1.12);
    slotsBank.add(stool);
  }

  const slotNpcMeta = [
    { seatIndex: 0, seatLabel: 'Tragaperras Izq.', npcName: 'Sir Reginald', occupied: true },
    { seatIndex: 1, seatLabel: 'Tragaperras Der.', npcName: 'Capitán Krill', occupied: true },
  ];
  const slotNpcLocalPositions = [
    new THREE.Vector3(-1.55, 0, 1.12),
    new THREE.Vector3(1.55, 0, 1.12),
  ];
  const leftSlotNpc = new PenguinModel('tophat', 0.9, 0.92, false);
  leftSlotNpc.group.position.set(-1.55, 0.5, 1.12);
  leftSlotNpc.group.rotation.y = Math.PI;
  const rightSlotNpc = new PenguinModel('bowtie', 2.4, 0.92, false);
  rightSlotNpc.group.position.set(1.55, 0.5, 1.12);
  rightSlotNpc.group.rotation.y = Math.PI;
  const slotNpcModels = [leftSlotNpc, rightSlotNpc];
  const slotNpcMachines = [leftSlot, rightSlot];
  slotsBank.add(leftSlotNpc.group, rightSlotNpc.group);

  const slotsNpcController: SlotsNpcController = {
    getNpcSeats: () => slotNpcMeta.map((m) => ({ ...m })),
    setNpcOccupied: (seatIndex: number, occupied: boolean) => {
      const meta = slotNpcMeta[seatIndex];
      const model = slotNpcModels[seatIndex];
      if (!meta || !model || meta.occupied === occupied) return false;
      meta.occupied = occupied;
      model.setOccupied(occupied);
      return true;
    },
    getNpcChairWorldPositions: () => {
      slotsBank.updateMatrixWorld(true);
      return slotNpcMeta.map((meta, idx) => ({
        seatIndex: meta.seatIndex,
        seatLabel: meta.seatLabel,
        npcName: meta.npcName,
        occupied: meta.occupied,
        worldPos: slotNpcLocalPositions[idx].clone().applyMatrix4(slotsBank.matrixWorld),
      }));
    },
    triggerSeatedNpcSpins: () => {
      const npcSlotsEngine = new SlotsEngine();
      slotNpcMeta.forEach((meta, idx) => {
        if (!meta.occupied) return;
        const model = slotNpcModels[idx];
        const machine = slotNpcMachines[idx];
        model.triggerGesture('bet');
        const i0 = Math.floor(Math.random() * SLOT_SYMBOLS.length);
        const i1 = Math.floor(Math.random() * SLOT_SYMBOLS.length);
        const i2 = Math.floor(Math.random() * SLOT_SYMBOLS.length);
        const outcome = npcSlotsEngine.evaluateIndices([i0, i1, i2], 20);
        const win = outcome.payout > 0;
        machine.startSpinAnimation(outcome, () => {
          if (meta.occupied) {
            model.triggerGesture(win ? 'win' : 'lose');
          }
        });
      });
    },
  };

  scene.add(slotsBank);
  slotsBank.updateMatrixWorld(true);
  colliders.push(placement.collider);

  // Derive beacon, stand, and camera coordinates directly from the bank's world transform
  const beaconWorld = new THREE.Vector3(0, 0, 1.75).applyMatrix4(slotsBank.matrixWorld);
  const slotsStandPos = new THREE.Vector3(0, 0, 2.3).applyMatrix4(slotsBank.matrixWorld);
  const slotsCameraPos = new THREE.Vector3(0, 1.56, 2.65).applyMatrix4(slotsBank.matrixWorld);
  const slotsCameraLookAt = new THREE.Vector3(0, 1.48, 0.1).applyMatrix4(slotsBank.matrixWorld);

  const slotsBeaconRing = createBeaconRing(
    scene,
    beaconWorld.x,
    beaconWorld.z,
    placement.beaconColor
  );

  animatedEntities.push({
    zone: 'slots',
    update: (elapsed, dt) => {
      leftSlot.update(elapsed + 1.1, dt);
      heroSlot.update(elapsed, dt);
      rightSlot.update(elapsed + 2.3, dt);
      leftSlotNpc.update(elapsed, dt);
      rightSlotNpc.update(elapsed, dt);
    },
  });

  return {
    heroSlot,
    slotsCenter,
    slotsStandPos,
    slotsCameraPos,
    slotsCameraLookAt,
    slotsBeaconRing,
    slotsNpcController,
  };
}

interface MountableStation {
  group: THREE.Group;
  getStandPosWorld: () => { pos: THREE.Vector3 };
  update: (elapsed: number, dt: number) => void;
}

/**
 * Places a perimeter 3D station using CASINO_STATIONS, registers its collider,
 * creates its floor beacon ring, and hooks its animation update.
 */
function mountPerimeterStation<T extends MountableStation>(
  scene: THREE.Scene,
  gameId: Exclude<GameId, 'poker' | 'slots'>,
  station: T,
  colliders: Collider[],
  animatedEntities: AnimatedEntity[]
): { station: T; center: THREE.Vector3; interactRadius: number; beaconRing: THREE.Mesh } {
  const placement = CASINO_STATIONS[gameId];
  const center = stationCenterVector(gameId);

  station.group.position.copy(center);
  station.group.rotation.y = placement.rotationY;
  scene.add(station.group);
  colliders.push(placement.collider);

  const standWorld = station.getStandPosWorld().pos;
  const beaconRing = createBeaconRing(scene, standWorld.x, standWorld.z, placement.beaconColor);

  animatedEntities.push({
    zone: gameId as EntityZone,
    update: (elapsed, dt) => {
      station.update(elapsed, dt);
    },
  });

  return {
    station,
    center,
    interactRadius: placement.interactRadius,
    beaconRing,
  };
}

export function buildIcebergLounge(
  scene: THREE.Scene,
  pokerAudioHooks: PokerTable3DAudioHooks = {},
  slotAudioHooks: SlotMachineAudioHooks = {},
  blackjackAudioHooks: Blackjack3DAudioHooks = {},
  rouletteAudioHooks: Roulette3DAudioHooks = {},
  plinkoAudioHooks: Plinko3DAudioHooks = {},
  scratchAudioHooks: ScratchKioskAudioHooks = {},
  fishRunAudioHooks: FishRun3DAudioHooks = {},
  diceAudioHooks: Dice3DAudioHooks = {},
  minesAudioHooks: MinesTableAudioHooks = {},
  golfDartsAudioHooks: GolfDarts3DAudioHooks = {},
  boxesAudioHooks: Boxes3DAudioHooks = {},
  dolphinAudioHooks: DolphinCrash3DAudioHooks = {},
  polarTowerAudioHooks: PolarTower3DAudioHooks = {}
): LoungeSceneData {
  const colliders: Collider[] = [];
  const animatedEntities: AnimatedEntity[] = [];
  const palette = createLoungePalette();

  // ===== 1. Octagonal Hall, Floor, Columns, Chandelier & Arctic Bar =====
  buildHallArchitecture(scene, palette, colliders);

  // ===== 2. Ultra-Lightweight Lighting Rig (1 Hemisphere + 1 Directional, ZERO shadows / PointLights) =====
  const hemiLight = new THREE.HemisphereLight(0xbde8ff, 0x10283d, 1.45);
  scene.add(hemiLight);

  const keyDirLight = new THREE.DirectionalLight(0xffe6ba, 1.15);
  keyDirLight.position.set(6, 12, 8);
  keyDirLight.castShadow = false;
  scene.add(keyDirLight);

  // Kept disabled to satisfy LoungeSceneData interface with zero shader/shadow cost
  const tableSpot = new THREE.SpotLight(0xffd89b, 0, 1);
  tableSpot.visible = false;
  tableSpot.castShadow = false;

  // ===== 3. Centerpiece: Interactive 3D Texas Hold'em Poker Table =====
  const pokerPlacement = CASINO_STATIONS.poker;
  const pokerTableCenter = stationCenterVector('poker');
  const pokerTable = new PokerTable3D(pokerAudioHooks);
  scene.add(pokerTable.group);

  colliders.push(pokerPlacement.collider);
  colliders.push(...pokerTable.getBotColliders());

  animatedEntities.push({
    zone: 'poker',
    update: (elapsed, dt) => {
      pokerTable.update(elapsed, dt);
    },
  });

  const pokerSeatPos = new THREE.Vector3(0, 0, 2.75);
  const beaconRing = createBeaconRing(scene, 0, 3.85, pokerPlacement.beaconColor, 0.68, 0.86);

  // ===== 4. Perimeter Stations (Symmetric 12-Slot Clock-Face Ring) =====
  const slots = buildSlotsBank(
    scene,
    palette.matBrass,
    slotAudioHooks,
    colliders,
    animatedEntities
  );

  const plinko = mountPerimeterStation(
    scene,
    'plinko',
    new PlinkoBoard3D(plinkoAudioHooks),
    colliders,
    animatedEntities
  );
  const fishRun = mountPerimeterStation(
    scene,
    'fishrun',
    new FishRunTank3D(fishRunAudioHooks),
    colliders,
    animatedEntities
  );
  const dice = mountPerimeterStation(
    scene,
    'dice',
    new DiceTable3D(diceAudioHooks),
    colliders,
    animatedEntities
  );
  const dolphin = mountPerimeterStation(
    scene,
    'dolphin',
    new DolphinCrashBay3D(dolphinAudioHooks),
    colliders,
    animatedEntities
  );
  const roulette = mountPerimeterStation(
    scene,
    'roulette',
    new RouletteTable3D(rouletteAudioHooks),
    colliders,
    animatedEntities
  );
  const boxes = mountPerimeterStation(
    scene,
    'boxes',
    new BoxesTable3D(boxesAudioHooks),
    colliders,
    animatedEntities
  );
  const blackjack = mountPerimeterStation(
    scene,
    'blackjack',
    new BlackjackTable3D(blackjackAudioHooks),
    colliders,
    animatedEntities
  );
  const golfDarts = mountPerimeterStation(
    scene,
    'golfdarts',
    new GolfDartsZone3D(golfDartsAudioHooks),
    colliders,
    animatedEntities
  );
  const scratch = mountPerimeterStation(
    scene,
    'scratch',
    new ScratchKiosk3D(scratchAudioHooks),
    colliders,
    animatedEntities
  );
  const mines = mountPerimeterStation(
    scene,
    'mines',
    new MinesTable3D(minesAudioHooks),
    colliders,
    animatedEntities
  );
  const polarTower = mountPerimeterStation(
    scene,
    'polartower',
    new PolarTower3D(polarTowerAudioHooks),
    colliders,
    animatedEntities
  );

  return {
    colliders,
    arenaRadius: CASINO_ROOM.arenaRadius,
    animatedEntities,
    tableSpot,
    pokerTable,
    pokerTableCenter,
    pokerInteractRadius: pokerPlacement.interactRadius,
    pokerSeatPos,
    pokerCameraPos: new THREE.Vector3(0, 2.52, 3.22),
    pokerCameraLookAt: new THREE.Vector3(0, 1.06, -0.22),
    beaconRing,
    slotMachine: slots.heroSlot,
    slotsCenter: slots.slotsCenter,
    slotsInteractRadius: CASINO_STATIONS.slots.interactRadius,
    slotsStandPos: slots.slotsStandPos,
    slotsCameraPos: slots.slotsCameraPos,
    slotsCameraLookAt: slots.slotsCameraLookAt,
    slotsBeaconRing: slots.slotsBeaconRing,
    slotsNpcController: slots.slotsNpcController,
    blackjackTable: blackjack.station,
    blackjackCenter: blackjack.center,
    blackjackInteractRadius: blackjack.interactRadius,
    blackjackBeaconRing: blackjack.beaconRing,
    rouletteTable: roulette.station,
    rouletteCenter: roulette.center,
    rouletteInteractRadius: roulette.interactRadius,
    rouletteBeaconRing: roulette.beaconRing,
    plinkoBoard: plinko.station,
    plinkoCenter: plinko.center,
    plinkoInteractRadius: plinko.interactRadius,
    plinkoBeaconRing: plinko.beaconRing,
    scratchKiosk: scratch.station,
    scratchCenter: scratch.center,
    scratchInteractRadius: scratch.interactRadius,
    scratchBeaconRing: scratch.beaconRing,
    fishRunTank: fishRun.station,
    fishRunCenter: fishRun.center,
    fishRunInteractRadius: fishRun.interactRadius,
    fishRunBeaconRing: fishRun.beaconRing,
    diceTable: dice.station,
    diceCenter: dice.center,
    diceInteractRadius: dice.interactRadius,
    diceBeaconRing: dice.beaconRing,
    minesTable: mines.station,
    minesCenter: mines.center,
    minesInteractRadius: mines.interactRadius,
    minesBeaconRing: mines.beaconRing,
    golfDartsZone: golfDarts.station,
    golfDartsCenter: golfDarts.center,
    golfDartsInteractRadius: golfDarts.interactRadius,
    golfDartsBeaconRing: golfDarts.beaconRing,
    boxesTable: boxes.station,
    boxesCenter: boxes.center,
    boxesInteractRadius: boxes.interactRadius,
    boxesBeaconRing: boxes.beaconRing,
    dolphinCrashBay: dolphin.station,
    dolphinCenter: dolphin.center,
    dolphinInteractRadius: dolphin.interactRadius,
    dolphinBeaconRing: dolphin.beaconRing,
    polarTower: polarTower.station,
    polarTowerCenter: polarTower.center,
    polarTowerInteractRadius: polarTower.interactRadius,
    polarTowerBeaconRing: polarTower.beaconRing,
  };
}
