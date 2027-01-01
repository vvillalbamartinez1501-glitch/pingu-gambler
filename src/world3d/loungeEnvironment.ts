import * as THREE from 'three';
import { Blackjack3DAudioHooks, BlackjackTable3D } from './blackjackTable3D';
import { Boxes3DAudioHooks, BoxesTable3D } from './boxesTable3D';
import { Dice3DAudioHooks, DiceTable3D } from './diceTable3D';
import { DolphinCrash3DAudioHooks, DolphinCrashBay3D } from './dolphinCrashBay3D';
import { FishRun3DAudioHooks, FishRunTank3D } from './fishRunTank3D';
import { freezeStaticObject, makeMatrix, StaticMeshBatcher } from './geometryUtils';
import { GolfDarts3DAudioHooks, GolfDartsZone3D } from './golfDartsZone3D';
import { MinesTable3D, MinesTableAudioHooks } from './minesTable3D';
import { PenguinModel } from './penguinModel';
import { SLOT_SYMBOLS, SlotsEngine } from '../slots/slotsEngine';
import { Plinko3DAudioHooks, PlinkoBoard3D } from './plinkoBoard3D';
import { PokerTable3D, PokerTable3DAudioHooks } from './pokerTable3D';
import { Roulette3DAudioHooks, RouletteTable3D } from './rouletteTable3D';
import { ScratchKiosk3D, ScratchKioskAudioHooks } from './scratchKiosk3D';
import { SlotMachine3D, SlotMachineAudioHooks } from './slotMachine3D';
import { AnimatedEntity, Collider, LoungeSceneData } from './types';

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
  tex.repeat.set(3, 3);
  return tex;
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
  dolphinAudioHooks: DolphinCrash3DAudioHooks = {}
): LoungeSceneData {
  const colliders: Collider[] = [];
  const animatedEntities: AnimatedEntity[] = [];
  const arenaRadius = 14.4;

  // Shared ultra-lightweight Lambert/Basic materials (zero PBR fragment overhead)
  const matIceWall = new THREE.MeshLambertMaterial({ color: 0x0d2638 });
  const matCeiling = new THREE.MeshLambertMaterial({ color: 0x06131f });
  const matFrostColumn = new THREE.MeshLambertMaterial({
    color: 0x7dd3fc,
    emissive: 0x0c4a6e,
    emissiveIntensity: 0.35,
  });
  const matBrass = new THREE.MeshLambertMaterial({ color: 0xe5b14a });
  const matDarkWood = new THREE.MeshLambertMaterial({ color: 0x162230 });
  const matNeonIce = new THREE.MeshBasicMaterial({ color: 0x38bdf8 });
  const matAmberBulb = new THREE.MeshBasicMaterial({ color: 0xfde68a });
  const matWindowGlass = new THREE.MeshBasicMaterial({
    color: 0x0b253a,
    transparent: true,
    opacity: 0.26,
    depthWrite: false,
  });

  // ===== 1. Floor & Carpeted VIP Center Ring =====
  const floorTex = createMarbleIceTexture();
  const floor = new THREE.Mesh(
    new THREE.CylinderGeometry(16.2, 16.2, 0.2, 8),
    new THREE.MeshLambertMaterial({ map: floorTex })
  );
  floor.position.y = -0.1;
  freezeStaticObject(floor);
  scene.add(floor);

  const outerRing = new THREE.Mesh(
    new THREE.RingGeometry(13.6, 13.78, 8),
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

  // ===== 2. Batched Octagonal Hall, Columns, Chandelier & Ceiling =====
  const archBatcher = new StaticMeshBatcher();
  const wallRadius = 15.6;
  const wallHeight = 7.4;
  const sideLen = 2 * wallRadius * Math.tan(Math.PI / 8);

  // VIP Brass Ring
  const vipRingGeo = new THREE.RingGeometry(4.45, 4.62, 40);
  archBatcher.add(vipRingGeo, matBrass, makeMatrix(0, 0.012, 0, -Math.PI / 2, 0, 0));
  vipRingGeo.dispose();

  // Reusable architectural primitive geometries
  const baseWallGeo = new THREE.BoxGeometry(sideLen, 1.35, 0.45);
  const headerWallGeo = new THREE.BoxGeometry(sideLen, 1.2, 0.45);
  const glassGeo = new THREE.PlaneGeometry(sideLen - 0.6, wallHeight - 2.55);
  const mullionGeo = new THREE.BoxGeometry(0.12, wallHeight - 2.5, 0.16);
  const solidWallGeo = new THREE.BoxGeometry(sideLen, wallHeight, 0.45);
  const neonTrimGeo = new THREE.BoxGeometry(sideLen - 1.2, 0.07, 0.08);
  const sconceGeo = new THREE.SphereGeometry(0.18, 10, 8);
  const shaftGeo = new THREE.CylinderGeometry(0.42, 0.48, wallHeight, 6);
  const colBaseGeo = new THREE.CylinderGeometry(0.62, 0.68, 0.36, 6);
  const colCapGeo = new THREE.CylinderGeometry(0.66, 0.56, 0.34, 6);

  for (let i = 0; i < 8; i++) {
    const angle = (i * Math.PI) / 4;
    const cx = Math.sin(angle) * wallRadius;
    const cz = -Math.cos(angle) * wallRadius;
    const wallM = makeMatrix(cx, 0, cz, 0, -angle, 0);

    const isWindowWall = i === 0 || i === 1 || i === 7 || i === 4;
    if (isWindowWall) {
      archBatcher.add(baseWallGeo, matIceWall, wallM.clone().multiply(makeMatrix(0, 0.675, 0)));
      archBatcher.add(headerWallGeo, matIceWall, wallM.clone().multiply(makeMatrix(0, wallHeight - 0.6, 0)));
      archBatcher.add(
        glassGeo,
        matWindowGlass,
        wallM.clone().multiply(makeMatrix(0, 1.35 + (wallHeight - 2.55) / 2, 0))
      );
      for (const offsetX of [-sideLen * 0.22, sideLen * 0.22]) {
        archBatcher.add(
          mullionGeo,
          matBrass,
          wallM.clone().multiply(makeMatrix(offsetX, 1.35 + (wallHeight - 2.5) / 2, 0))
        );
      }
    } else {
      archBatcher.add(solidWallGeo, matIceWall, wallM.clone().multiply(makeMatrix(0, wallHeight / 2, 0)));
      archBatcher.add(neonTrimGeo, matNeonIce, wallM.clone().multiply(makeMatrix(0, 5.4, 0.26)));
      archBatcher.add(sconceGeo, matAmberBulb, wallM.clone().multiply(makeMatrix(0, 3.6, 0.34)));
    }

    // Corner Carved Frost Column
    const colAngle = angle + Math.PI / 8;
    const colDist = 14.7;
    const colX = Math.sin(colAngle) * colDist;
    const colZ = -Math.cos(colAngle) * colDist;
    archBatcher.add(shaftGeo, matFrostColumn, makeMatrix(colX, wallHeight / 2, colZ));
    archBatcher.add(colBaseGeo, matBrass, makeMatrix(colX, 0.18, colZ));
    archBatcher.add(colCapGeo, matBrass, makeMatrix(colX, wallHeight - 0.17, colZ));

    colliders.push({ kind: 'circle', x: colX, z: colZ, radius: 0.85 });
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
  const ceilingGeo = new THREE.CylinderGeometry(16.2, 16.2, 0.3, 8);
  archBatcher.add(ceilingGeo, matCeiling, makeMatrix(0, wallHeight + 0.15, 0));
  ceilingGeo.dispose();

  // Centerpiece Chandelier (batched into same brass/bulb draw calls!)
  const rodGeo = new THREE.CylinderGeometry(0.05, 0.05, 2.2, 8);
  archBatcher.add(rodGeo, matBrass, makeMatrix(0, 6.3, 0));
  rodGeo.dispose();

  const haloGeo = new THREE.TorusGeometry(1.45, 0.07, 8, 28);
  archBatcher.add(haloGeo, matBrass, makeMatrix(0, 5.2, 0, Math.PI / 2, 0, 0));
  haloGeo.dispose();

  const bulbGeo = new THREE.SphereGeometry(0.14, 8, 8);
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2;
    archBatcher.add(bulbGeo, matAmberBulb, makeMatrix(Math.cos(a) * 1.45, 5.1, Math.sin(a) * 1.45));
  }
  bulbGeo.dispose();

  // Static Arctic Bar structure (batched!)
  const barM = makeMatrix(-9.2, 0, -5.8, 0, Math.PI / 5, 0);
  const counterBodyGeo = new THREE.BoxGeometry(5.6, 1.15, 1.1);
  archBatcher.add(counterBodyGeo, matIceWall, barM.clone().multiply(makeMatrix(0, 0.575, 0)));
  counterBodyGeo.dispose();

  const counterTopGeo = new THREE.BoxGeometry(5.85, 0.12, 1.32);
  archBatcher.add(counterTopGeo, matFrostColumn, barM.clone().multiply(makeMatrix(0, 1.21, 0)));
  counterTopGeo.dispose();

  const barNeonGeo = new THREE.BoxGeometry(5.5, 0.06, 0.06);
  archBatcher.add(barNeonGeo, matAmberBulb, barM.clone().multiply(makeMatrix(0, 1.12, 0.58)));
  barNeonGeo.dispose();

  const stoolPedGeo = new THREE.CylinderGeometry(0.05, 0.14, 0.72, 8);
  const stoolTopGeo = new THREE.CylinderGeometry(0.28, 0.28, 0.09, 12);
  for (const sx of [-1.8, 0, 1.8]) {
    archBatcher.add(stoolPedGeo, matBrass, barM.clone().multiply(makeMatrix(sx, 0.36, 1.15)));
    archBatcher.add(stoolTopGeo, matDarkWood, barM.clone().multiply(makeMatrix(sx, 0.75, 1.15)));
  }
  stoolPedGeo.dispose();
  stoolTopGeo.dispose();

  // Build ALL static hall + chandelier + bar geometry into just ~7 draw calls!
  archBatcher.buildInto(scene);

  // ===== 4. Ultra-Lightweight Lighting Rig (1 Hemisphere + 1 Directional, ZERO shadows / PointLights) =====
  const hemiLight = new THREE.HemisphereLight(0xbde8ff, 0x10283d, 1.45);
  scene.add(hemiLight);

  const keyDirLight = new THREE.DirectionalLight(0xffe6ba, 1.15);
  keyDirLight.position.set(4, 10, 6);
  keyDirLight.castShadow = false;
  scene.add(keyDirLight);

  // Kept disabled to satisfy LoungeSceneData interface with zero shader/shadow cost
  const tableSpot = new THREE.SpotLight(0xffd89b, 0, 1);
  tableSpot.visible = false;
  tableSpot.castShadow = false;

  // ===== 5. Centerpiece: Interactive 3D Texas Hold'em Poker Table =====
  const tableCenter = new THREE.Vector3(0, 0, 0);
  const pokerTable = new PokerTable3D(pokerAudioHooks);
  scene.add(pokerTable.group);

  colliders.push({ kind: 'box', minX: -3.25, maxX: 3.25, minZ: -2.25, maxZ: 2.25 });
  colliders.push(...pokerTable.getBotColliders());

  animatedEntities.push({
    zone: 'poker',
    update: (elapsed, dt) => {
      pokerTable.update(elapsed, dt);
    },
  });

  const pokerSeatPos = new THREE.Vector3(0, 0, 2.75);

  const beaconRing = new THREE.Mesh(
    new THREE.RingGeometry(0.68, 0.86, 28),
    new THREE.MeshBasicMaterial({
      color: 0xf5b841,
      transparent: true,
      opacity: 0.65,
      side: THREE.DoubleSide,
    })
  );
  beaconRing.rotation.x = -Math.PI / 2;
  beaconRing.position.set(0, 0.02, 3.85);
  scene.add(beaconRing);

  // ===== 6. Arctic Bar Collider (decorative bottles & bartender removed for max performance) =====
  colliders.push({ kind: 'circle', x: -9.2, z: -5.8, radius: 3.15 });

  // ===== 7. Interactive Glacial Slots Bank (East Side) =====
  const slotsCenter = new THREE.Vector3(10.2, 0, -2.2);
  const slotsBank = new THREE.Group();
  slotsBank.position.copy(slotsCenter);
  slotsBank.rotation.y = -Math.PI / 2;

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

  const slotsNpcController = {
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
  colliders.push({ kind: 'box', minX: 9.45, maxX: 11.1, minZ: -4.55, maxZ: 0.15 });

  const slotsBeaconRing = new THREE.Mesh(
    new THREE.RingGeometry(0.65, 0.82, 28),
    new THREE.MeshBasicMaterial({
      color: 0x38bdf8,
      transparent: true,
      opacity: 0.65,
      side: THREE.DoubleSide,
    })
  );
  slotsBeaconRing.rotation.x = -Math.PI / 2;
  slotsBeaconRing.position.set(8.45, 0.02, -2.2);
  scene.add(slotsBeaconRing);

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

  // ===== 8. VIP Blackjack 3D Table (South-West) =====
  const blackjackCenter = new THREE.Vector3(-7.6, 0, 5.2);
  const blackjackTable = new BlackjackTable3D(blackjackAudioHooks);
  blackjackTable.group.position.copy(blackjackCenter);
  blackjackTable.group.rotation.y = Math.PI * 0.72;
  scene.add(blackjackTable.group);
  colliders.push({ kind: 'circle', x: blackjackCenter.x, z: blackjackCenter.z, radius: 2.55 });

  const bjStandWorld = blackjackTable.getStandPosWorld().pos;
  const blackjackBeaconRing = new THREE.Mesh(
    new THREE.RingGeometry(0.65, 0.82, 28),
    new THREE.MeshBasicMaterial({
      color: 0x10b981,
      transparent: true,
      opacity: 0.65,
      side: THREE.DoubleSide,
    })
  );
  blackjackBeaconRing.rotation.x = -Math.PI / 2;
  blackjackBeaconRing.position.set(bjStandWorld.x, 0.02, bjStandWorld.z);
  scene.add(blackjackBeaconRing);

  animatedEntities.push({
    zone: 'blackjack',
    update: (elapsed, dt) => {
      blackjackTable.update(elapsed, dt);
    },
  });

  // ===== 8b. VIP Glacial Roulette 3D Table (South-East) =====
  const rouletteCenter = new THREE.Vector3(7.4, 0, 5.5);
  const rouletteTable = new RouletteTable3D(rouletteAudioHooks);
  rouletteTable.group.position.copy(rouletteCenter);
  rouletteTable.group.rotation.y = -Math.PI * 0.72;
  scene.add(rouletteTable.group);
  colliders.push({ kind: 'circle', x: rouletteCenter.x, z: rouletteCenter.z, radius: 2.65 });

  const rlStandWorld = rouletteTable.getStandPosWorld().pos;
  const rouletteBeaconRing = new THREE.Mesh(
    new THREE.RingGeometry(0.65, 0.82, 28),
    new THREE.MeshBasicMaterial({
      color: 0xe11d48,
      transparent: true,
      opacity: 0.65,
      side: THREE.DoubleSide,
    })
  );
  rouletteBeaconRing.rotation.x = -Math.PI / 2;
  rouletteBeaconRing.position.set(rlStandWorld.x, 0.02, rlStandWorld.z);
  scene.add(rouletteBeaconRing);

  animatedEntities.push({
    zone: 'roulette',
    update: (elapsed, dt) => {
      rouletteTable.update(elapsed, dt);
    },
  });

  // ===== 8c. Grand VIP Glacial Plinko 3D Wall (North) =====
  const plinkoCenter = new THREE.Vector3(0, 0, -11.4);
  const plinkoBoard = new PlinkoBoard3D(plinkoAudioHooks);
  plinkoBoard.group.position.copy(plinkoCenter);
  scene.add(plinkoBoard.group);
  colliders.push({ kind: 'box', minX: -2.4, maxX: 2.4, minZ: -12.3, maxZ: -10.5 });

  const plStandWorld = plinkoBoard.getStandPosWorld().pos;
  const plinkoBeaconRing = new THREE.Mesh(
    new THREE.RingGeometry(0.65, 0.82, 28),
    new THREE.MeshBasicMaterial({
      color: 0xa78bfa,
      transparent: true,
      opacity: 0.65,
      side: THREE.DoubleSide,
    })
  );
  plinkoBeaconRing.rotation.x = -Math.PI / 2;
  plinkoBeaconRing.position.set(plStandWorld.x, 0.02, plStandWorld.z);
  scene.add(plinkoBeaconRing);

  animatedEntities.push({
    zone: 'plinko',
    update: (elapsed, dt) => {
      plinkoBoard.update(elapsed, dt);
    },
  });

  // ===== 8d. Glacial Scratch 3D Ticket Kiosk (West) =====
  const scratchCenter = new THREE.Vector3(-11.0, 0, 0.0);
  const scratchKiosk = new ScratchKiosk3D(scratchAudioHooks);
  scratchKiosk.group.position.copy(scratchCenter);
  scratchKiosk.group.rotation.y = Math.PI / 2;
  scene.add(scratchKiosk.group);
  colliders.push({ kind: 'box', minX: -12.1, maxX: -10.1, minZ: -1.85, maxZ: 1.85 });

  const scStandWorld = scratchKiosk.getStandPosWorld().pos;
  const scratchBeaconRing = new THREE.Mesh(
    new THREE.RingGeometry(0.65, 0.82, 28),
    new THREE.MeshBasicMaterial({
      color: 0x38bdf8,
      transparent: true,
      opacity: 0.65,
      side: THREE.DoubleSide,
    })
  );
  scratchBeaconRing.rotation.x = -Math.PI / 2;
  scratchBeaconRing.position.set(scStandWorld.x, 0.02, scStandWorld.z);
  scene.add(scratchBeaconRing);

  animatedEntities.push({
    zone: 'scratch',
    update: (elapsed, dt) => {
      scratchKiosk.update(elapsed, dt);
    },
  });

  // ===== 8e. Interactive Glacial Fish Run 3D Channel (North-East) =====
  const fishRunCenter = new THREE.Vector3(8.0, 0, -8.8);
  const fishRunTank = new FishRunTank3D(fishRunAudioHooks);
  fishRunTank.group.position.copy(fishRunCenter);
  fishRunTank.group.rotation.y = -Math.PI / 4;
  scene.add(fishRunTank.group);
  colliders.push({ kind: 'circle', x: fishRunCenter.x, z: fishRunCenter.z, radius: 2.35 });

  const frStandWorld = fishRunTank.getStandPosWorld().pos;
  const fishRunBeaconRing = new THREE.Mesh(
    new THREE.RingGeometry(0.65, 0.82, 28),
    new THREE.MeshBasicMaterial({
      color: 0x2dd4bf,
      transparent: true,
      opacity: 0.65,
      side: THREE.DoubleSide,
    })
  );
  fishRunBeaconRing.rotation.x = -Math.PI / 2;
  fishRunBeaconRing.position.set(frStandWorld.x, 0.02, frStandWorld.z);
  scene.add(fishRunBeaconRing);

  animatedEntities.push({
    zone: 'fishrun',
    update: (elapsed, dt) => {
      fishRunTank.update(elapsed, dt);
    },
  });

  // ===== 8f. Glacial Dice 3D Digital Console (North-North-West) =====
  const diceCenter = new THREE.Vector3(-5.2, 0, -10.0);
  const diceTable = new DiceTable3D(diceAudioHooks);
  diceTable.group.position.copy(diceCenter);
  diceTable.group.rotation.y = 0.44;
  scene.add(diceTable.group);
  colliders.push({ kind: 'circle', x: diceCenter.x, z: diceCenter.z, radius: 1.9 });

  const diceStandWorld = diceTable.getStandPosWorld().pos;
  const diceBeaconRing = new THREE.Mesh(
    new THREE.RingGeometry(0.65, 0.82, 28),
    new THREE.MeshBasicMaterial({
      color: 0x34d399,
      transparent: true,
      opacity: 0.65,
      side: THREE.DoubleSide,
    })
  );
  diceBeaconRing.rotation.x = -Math.PI / 2;
  diceBeaconRing.position.set(diceStandWorld.x, 0.02, diceStandWorld.z);
  scene.add(diceBeaconRing);

  animatedEntities.push({
    zone: 'dice',
    update: (elapsed, dt) => {
      diceTable.update(elapsed, dt);
    },
  });

  // ===== 8g. Glacial Mines 3D Buscaminas Console (South-South-East) =====
  const minesCenter = new THREE.Vector3(5.6, 0, 10.5);
  const minesTable = new MinesTable3D(minesAudioHooks);
  minesTable.group.position.copy(minesCenter);
  minesTable.group.rotation.y = -Math.PI * 0.84;
  scene.add(minesTable.group);
  colliders.push({ kind: 'circle', x: minesCenter.x, z: minesCenter.z, radius: 2.0 });

  const minesStandWorld = minesTable.getStandPosWorld().pos;
  const minesBeaconRing = new THREE.Mesh(
    new THREE.RingGeometry(0.65, 0.82, 28),
    new THREE.MeshBasicMaterial({
      color: 0xfbbf24,
      transparent: true,
      opacity: 0.65,
      side: THREE.DoubleSide,
    })
  );
  minesBeaconRing.rotation.x = -Math.PI / 2;
  minesBeaconRing.position.set(minesStandWorld.x, 0.02, minesStandWorld.z);
  scene.add(minesBeaconRing);

  animatedEntities.push({
    zone: 'mines',
    update: (elapsed, dt) => {
      minesTable.update(elapsed, dt);
    },
  });

  // ===== 8h. Glacial Golf & Darts 3D Precision Zone (South-South-West) =====
  const golfDartsCenter = new THREE.Vector3(-5.0, 0, 10.4);
  const golfDartsZone = new GolfDartsZone3D(golfDartsAudioHooks);
  golfDartsZone.group.position.copy(golfDartsCenter);
  golfDartsZone.group.rotation.y = Math.PI * 0.85;
  scene.add(golfDartsZone.group);
  colliders.push({ kind: 'circle', x: golfDartsCenter.x, z: golfDartsCenter.z, radius: 2.15 });

  const gdStandWorld = golfDartsZone.getStandPosWorld().pos;
  const golfDartsBeaconRing = new THREE.Mesh(
    new THREE.RingGeometry(0.65, 0.82, 28),
    new THREE.MeshBasicMaterial({
      color: 0x38bdf8,
      transparent: true,
      opacity: 0.65,
      side: THREE.DoubleSide,
    })
  );
  golfDartsBeaconRing.rotation.x = -Math.PI / 2;
  golfDartsBeaconRing.position.set(gdStandWorld.x, 0.02, gdStandWorld.z);
  scene.add(golfDartsBeaconRing);

  animatedEntities.push({
    zone: 'golfdarts',
    update: (elapsed, dt) => {
      golfDartsZone.update(elapsed, dt);
    },
  });

  // ===== 8i. Glacial Boxes 3D Surprise Showcase (South) =====
  const boxesCenter = new THREE.Vector3(0.0, 0, 11.2);
  const boxesTable = new BoxesTable3D(boxesAudioHooks);
  boxesTable.group.position.copy(boxesCenter);
  boxesTable.group.rotation.y = Math.PI;
  scene.add(boxesTable.group);
  colliders.push({ kind: 'circle', x: boxesCenter.x, z: boxesCenter.z, radius: 1.95 });

  const bxStandWorld = boxesTable.getStandPosWorld().pos;
  const boxesBeaconRing = new THREE.Mesh(
    new THREE.RingGeometry(0.65, 0.82, 28),
    new THREE.MeshBasicMaterial({
      color: 0xf5b841,
      transparent: true,
      opacity: 0.65,
      side: THREE.DoubleSide,
    })
  );
  boxesBeaconRing.rotation.x = -Math.PI / 2;
  boxesBeaconRing.position.set(bxStandWorld.x, 0.02, bxStandWorld.z);
  scene.add(boxesBeaconRing);

  animatedEntities.push({
    zone: 'boxes',
    update: (elapsed, dt) => {
      boxesTable.update(elapsed, dt);
    },
  });

  // ===== 8j. Dolphin Crash 3D Panoramic Aquatic Bay (East-South-East) =====
  const dolphinCenter = new THREE.Vector3(11.4, 0, 2.6);
  const dolphinCrashBay = new DolphinCrashBay3D(dolphinAudioHooks);
  dolphinCrashBay.group.position.copy(dolphinCenter);
  dolphinCrashBay.group.rotation.y = -Math.PI * 0.6;
  scene.add(dolphinCrashBay.group);
  colliders.push({ kind: 'circle', x: dolphinCenter.x, z: dolphinCenter.z, radius: 2.35 });

  const dcStandWorld = dolphinCrashBay.getStandPosWorld().pos;
  const dolphinBeaconRing = new THREE.Mesh(
    new THREE.RingGeometry(0.65, 0.82, 28),
    new THREE.MeshBasicMaterial({
      color: 0x38bdf8,
      transparent: true,
      opacity: 0.65,
      side: THREE.DoubleSide,
    })
  );
  dolphinBeaconRing.rotation.x = -Math.PI / 2;
  dolphinBeaconRing.position.set(dcStandWorld.x, 0.02, dcStandWorld.z);
  scene.add(dolphinBeaconRing);

  animatedEntities.push({
    zone: 'dolphin',
    update: (elapsed, dt) => {
      dolphinCrashBay.update(elapsed, dt);
    },
  });

  // ===== 9. Roaming ambient penguins & per-frame beacon pulses removed for max performance =====
  return {
    colliders,
    arenaRadius,
    animatedEntities,
    tableSpot,
    pokerTable,
    pokerTableCenter: tableCenter,
    pokerInteractRadius: 5.3,
    pokerSeatPos,
    pokerCameraPos: new THREE.Vector3(0, 2.52, 3.22),
    pokerCameraLookAt: new THREE.Vector3(0, 1.06, -0.22),
    beaconRing,
    slotMachine: heroSlot,
    slotsCenter,
    slotsInteractRadius: 4.3,
    slotsStandPos: new THREE.Vector3(7.9, 0, -2.2),
    slotsCameraPos: new THREE.Vector3(7.55, 1.56, -2.2),
    slotsCameraLookAt: new THREE.Vector3(10.1, 1.48, -2.2),
    slotsBeaconRing,
    slotsNpcController,
    blackjackTable,
    blackjackCenter,
    blackjackInteractRadius: 4.9,
    blackjackBeaconRing,
    rouletteTable,
    rouletteCenter,
    rouletteInteractRadius: 5.1,
    rouletteBeaconRing,
    plinkoBoard,
    plinkoCenter,
    plinkoInteractRadius: 4.9,
    plinkoBeaconRing,
    scratchKiosk,
    scratchCenter,
    scratchInteractRadius: 4.5,
    scratchBeaconRing,
    fishRunTank,
    fishRunCenter,
    fishRunInteractRadius: 4.7,
    fishRunBeaconRing,
    diceTable,
    diceCenter,
    diceInteractRadius: 4.5,
    diceBeaconRing,
    minesTable,
    minesCenter,
    minesInteractRadius: 4.6,
    minesBeaconRing,
    golfDartsZone,
    golfDartsCenter,
    golfDartsInteractRadius: 4.7,
    golfDartsBeaconRing,
    boxesTable,
    boxesCenter,
    boxesInteractRadius: 4.4,
    boxesBeaconRing,
    dolphinCrashBay,
    dolphinCenter,
    dolphinInteractRadius: 4.7,
    dolphinBeaconRing,
  };
}
