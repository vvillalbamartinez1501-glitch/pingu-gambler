import * as THREE from 'three';
import { Blackjack3DAudioHooks, BlackjackTable3D } from './blackjackTable3D';
import { createPenguin3D } from './penguinMesh';
import { Plinko3DAudioHooks, PlinkoBoard3D } from './plinkoBoard3D';
import { PokerTable3D, PokerTable3DAudioHooks } from './pokerTable3D';
import { Roulette3DAudioHooks, RouletteTable3D } from './rouletteTable3D';
import { SlotMachine3D, SlotMachineAudioHooks } from './slotMachine3D';
import { AnimatedEntity, Collider, LoungeSceneData } from './types';

function createMarbleIceTexture(): THREE.CanvasTexture {
  const size = 512;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;

  const grad = ctx.createRadialGradient(size / 2, size / 2, 20, size / 2, size / 2, size / 2);
  grad.addColorStop(0, '#0f2c3f');
  grad.addColorStop(0.55, '#091d2d');
  grad.addColorStop(1, '#05121d');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, size, size);

  // Subtle icy marble tile lines
  ctx.strokeStyle = 'rgba(125, 211, 252, 0.09)';
  ctx.lineWidth = 2;
  const step = 64;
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

  // Soft frost veining
  ctx.strokeStyle = 'rgba(224, 242, 254, 0.05)';
  ctx.lineWidth = 1.5;
  for (let i = 0; i < 18; i++) {
    ctx.beginPath();
    const x0 = (i * 73) % size;
    const y0 = (i * 131) % size;
    ctx.moveTo(x0, y0);
    ctx.bezierCurveTo(x0 + 60, y0 + 25, x0 + 90, y0 - 30, x0 + 150, y0 + 40);
    ctx.stroke();
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(3, 3);
  return tex;
}

function createSnowParticleTexture(): THREE.CanvasTexture {
  const size = 64;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  const grad = ctx.createRadialGradient(size / 2, size / 2, 2, size / 2, size / 2, size / 2);
  grad.addColorStop(0, 'rgba(240, 249, 255, 0.95)');
  grad.addColorStop(0.45, 'rgba(186, 230, 253, 0.5)');
  grad.addColorStop(1, 'rgba(186, 230, 253, 0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, size, size);
  return new THREE.CanvasTexture(canvas);
}

export function buildIcebergLounge(
  scene: THREE.Scene,
  pokerAudioHooks: PokerTable3DAudioHooks = {},
  slotAudioHooks: SlotMachineAudioHooks = {},
  blackjackAudioHooks: Blackjack3DAudioHooks = {},
  rouletteAudioHooks: Roulette3DAudioHooks = {},
  plinkoAudioHooks: Plinko3DAudioHooks = {}
): LoungeSceneData {
  const colliders: Collider[] = [];
  const animatedEntities: AnimatedEntity[] = [];
  const arenaRadius = 14.4;

  // Shared materials
  const matIceWall = new THREE.MeshStandardMaterial({
    color: 0x0d2638,
    roughness: 0.35,
    metalness: 0.22,
  });
  const matFrostColumn = new THREE.MeshStandardMaterial({
    color: 0x7dd3fc,
    roughness: 0.22,
    metalness: 0.15,
    emissive: 0x0c4a6e,
    emissiveIntensity: 0.38,
  });
  const matBrass = new THREE.MeshStandardMaterial({
    color: 0xe5b14a,
    roughness: 0.28,
    metalness: 0.84,
  });
  const matDarkWood = new THREE.MeshStandardMaterial({
    color: 0x162230,
    roughness: 0.42,
    metalness: 0.25,
  });
  const matNeonIce = new THREE.MeshStandardMaterial({
    color: 0x38bdf8,
    emissive: 0x38bdf8,
    emissiveIntensity: 1.35,
    roughness: 0.2,
  });
  const matAmberBulb = new THREE.MeshStandardMaterial({
    color: 0xfde68a,
    emissive: 0xf59e0b,
    emissiveIntensity: 1.8,
    roughness: 0.15,
  });

  // ===== 1. Floor & Carpeted VIP Center Ring =====
  const floorTex = createMarbleIceTexture();
  const floor = new THREE.Mesh(
    new THREE.CylinderGeometry(16.2, 16.2, 0.2, 8),
    new THREE.MeshStandardMaterial({
      map: floorTex,
      roughness: 0.24,
      metalness: 0.28,
    })
  );
  floor.position.y = -0.1;
  floor.receiveShadow = true;
  scene.add(floor);

  // Subtle brass inlay ring around the VIP Poker zone
  const vipRing = new THREE.Mesh(new THREE.RingGeometry(4.45, 4.62, 48), matBrass);
  vipRing.rotation.x = -Math.PI / 2;
  vipRing.position.y = 0.012;
  scene.add(vipRing);

  const outerRing = new THREE.Mesh(
    new THREE.RingGeometry(13.6, 13.78, 8),
    new THREE.MeshStandardMaterial({
      color: 0x38bdf8,
      emissive: 0x0ea5e9,
      emissiveIntensity: 0.55,
      side: THREE.DoubleSide,
    })
  );
  outerRing.rotation.x = -Math.PI / 2;
  outerRing.rotation.z = Math.PI / 8;
  outerRing.position.y = 0.014;
  scene.add(outerRing);

  // ===== 2. Octagonal Hall Walls, Panoramic Windows & Frost Columns =====
  const wallRadius = 15.6;
  const wallHeight = 7.4;
  const sideLen = 2 * wallRadius * Math.tan(Math.PI / 8);

  for (let i = 0; i < 8; i++) {
    const angle = (i * Math.PI) / 4;
    const cx = Math.sin(angle) * wallRadius;
    const cz = -Math.cos(angle) * wallRadius;

    const wallGroup = new THREE.Group();
    wallGroup.position.set(cx, 0, cz);
    wallGroup.rotation.y = -angle;

    const isWindowWall = i === 0 || i === 1 || i === 7 || i === 4;
    if (isWindowWall) {
      // Lower wainscot
      const base = new THREE.Mesh(new THREE.BoxGeometry(sideLen, 1.35, 0.45), matIceWall);
      base.position.y = 0.675;
      base.receiveShadow = true;
      wallGroup.add(base);

      // Upper header
      const header = new THREE.Mesh(new THREE.BoxGeometry(sideLen, 1.2, 0.45), matIceWall);
      header.position.y = wallHeight - 0.6;
      wallGroup.add(header);

      // Translucent frosty panoramic glass
      const glass = new THREE.Mesh(
        new THREE.PlaneGeometry(sideLen - 0.6, wallHeight - 2.55),
        new THREE.MeshStandardMaterial({
          color: 0x0b253a,
          roughness: 0.08,
          metalness: 0.25,
          transparent: true,
          opacity: 0.26,
        })
      );
      glass.position.y = 1.35 + (wallHeight - 2.55) / 2;
      wallGroup.add(glass);

      // Brass mullions
      for (const offsetX of [-sideLen * 0.22, sideLen * 0.22]) {
        const mullion = new THREE.Mesh(
          new THREE.BoxGeometry(0.12, wallHeight - 2.5, 0.16),
          matBrass
        );
        mullion.position.set(offsetX, 1.35 + (wallHeight - 2.5) / 2, 0);
        wallGroup.add(mullion);
      }
    } else {
      const solid = new THREE.Mesh(new THREE.BoxGeometry(sideLen, wallHeight, 0.45), matIceWall);
      solid.position.y = wallHeight / 2;
      solid.receiveShadow = true;
      wallGroup.add(solid);

      // Glacial neon horizontal trim
      const neonTrim = new THREE.Mesh(new THREE.BoxGeometry(sideLen - 1.2, 0.07, 0.08), matNeonIce);
      neonTrim.position.set(0, 5.4, 0.26);
      wallGroup.add(neonTrim);

      // Warm wall sconce
      const sconce = new THREE.Mesh(new THREE.SphereGeometry(0.18, 12, 10), matAmberBulb);
      sconce.position.set(0, 3.6, 0.34);
      wallGroup.add(sconce);
    }

    scene.add(wallGroup);

    // Corner Carved Frost Column
    const colAngle = angle + Math.PI / 8;
    const colDist = 14.7;
    const colX = Math.sin(colAngle) * colDist;
    const colZ = -Math.cos(colAngle) * colDist;

    const colGroup = new THREE.Group();
    colGroup.position.set(colX, 0, colZ);
    const shaft = new THREE.Mesh(new THREE.CylinderGeometry(0.42, 0.48, wallHeight, 6), matFrostColumn);
    shaft.position.y = wallHeight / 2;
    shaft.castShadow = true;
    shaft.receiveShadow = true;
    colGroup.add(shaft);

    const colBase = new THREE.Mesh(new THREE.CylinderGeometry(0.62, 0.68, 0.36, 6), matBrass);
    colBase.position.y = 0.18;
    colGroup.add(colBase);

    const colCap = new THREE.Mesh(new THREE.CylinderGeometry(0.66, 0.56, 0.34, 6), matBrass);
    colCap.position.y = wallHeight - 0.17;
    colGroup.add(colCap);

    scene.add(colGroup);
    colliders.push({ kind: 'circle', x: colX, z: colZ, radius: 0.85 });
  }

  // Vaulted Ceiling Ring
  const ceiling = new THREE.Mesh(
    new THREE.CylinderGeometry(16.2, 16.2, 0.3, 8),
    new THREE.MeshStandardMaterial({ color: 0x06131f, roughness: 0.7 })
  );
  ceiling.position.y = wallHeight + 0.15;
  scene.add(ceiling);

  // ===== 3. Exterior Polar Night: Aurora Borealis & Snow Particles =====
  const auroraGroup = new THREE.Group();
  const auroraSpecs = [
    { color: 0x38bdf8, y: 8.5, r: 28, phase: 0 },
    { color: 0x2dd4bf, y: 10.2, r: 32, phase: 1.7 },
    { color: 0x818cf8, y: 11.4, r: 35, phase: 3.1 },
  ];
  const auroraMeshes: Array<{ mesh: THREE.Mesh; phase: number }> = [];
  for (const spec of auroraSpecs) {
    const geo = new THREE.CylinderGeometry(spec.r, spec.r, 3.8, 36, 1, true, -Math.PI * 0.6, Math.PI * 1.2);
    const mat = new THREE.MeshBasicMaterial({
      color: spec.color,
      transparent: true,
      opacity: 0.15,
      side: THREE.DoubleSide,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    const ribbon = new THREE.Mesh(geo, mat);
    ribbon.position.y = spec.y;
    auroraGroup.add(ribbon);
    auroraMeshes.push({ mesh: ribbon, phase: spec.phase });
  }
  scene.add(auroraGroup);

  // Snow particles outside + subtle frost dust
  const snowCount = 420;
  const snowPositions = new Float32Array(snowCount * 3);
  const snowSpeeds = new Float32Array(snowCount);
  for (let i = 0; i < snowCount; i++) {
    const angle = Math.random() * Math.PI * 2;
    // Mostly outside the panoramic windows (r = 16.8..28), with a few subtle frost motes inside
    const r = i < 360 ? 16.8 + Math.random() * 11.5 : 2 + Math.random() * 12;
    snowPositions[i * 3] = Math.cos(angle) * r;
    snowPositions[i * 3 + 1] = Math.random() * 11;
    snowPositions[i * 3 + 2] = Math.sin(angle) * r;
    snowSpeeds[i] = 0.55 + Math.random() * 0.85;
  }
  const snowGeo = new THREE.BufferGeometry();
  snowGeo.setAttribute('position', new THREE.BufferAttribute(snowPositions, 3));
  const snowMat = new THREE.PointsMaterial({
    size: 0.24,
    map: createSnowParticleTexture(),
    transparent: true,
    opacity: 0.72,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });
  const snowPoints = new THREE.Points(snowGeo, snowMat);
  scene.add(snowPoints);

  animatedEntities.push({
    update: (elapsed, dt) => {
      for (const a of auroraMeshes) {
        a.mesh.rotation.y = Math.sin(elapsed * 0.14 + a.phase) * 0.22;
        const m = a.mesh.material as THREE.MeshBasicMaterial;
        m.opacity = 0.11 + Math.sin(elapsed * 0.55 + a.phase) * 0.05;
      }

      const posAttr = snowGeo.getAttribute('position') as THREE.BufferAttribute;
      for (let i = 0; i < snowCount; i++) {
        let y = posAttr.getY(i) - snowSpeeds[i] * dt;
        const x = posAttr.getX(i) + Math.sin(elapsed * 0.6 + i) * 0.004;
        if (y < 0.1) y = 11;
        posAttr.setXY(i, x, y);
      }
      posAttr.needsUpdate = true;
    },
  });

  // ===== 4. Lighting & Centerpiece Chandelier =====
  const hemiLight = new THREE.HemisphereLight(0x88d4f5, 0x091a28, 0.72);
  scene.add(hemiLight);

  // Main warm overhead pendant chandelier above the poker table
  const chandelier = new THREE.Group();
  chandelier.position.set(0, 5.2, 0);
  const rod = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, 2.2, 8), matBrass);
  rod.position.y = 1.1;
  chandelier.add(rod);

  const haloRing = new THREE.Mesh(new THREE.TorusGeometry(1.45, 0.07, 10, 32), matBrass);
  haloRing.rotation.x = Math.PI / 2;
  chandelier.add(haloRing);

  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2;
    const bulb = new THREE.Mesh(new THREE.SphereGeometry(0.14, 10, 10), matAmberBulb);
    bulb.position.set(Math.cos(a) * 1.45, -0.1, Math.sin(a) * 1.45);
    chandelier.add(bulb);
  }
  scene.add(chandelier);

  // Focal warm spotlight on the poker table (casts soft shadows)
  const tableSpot = new THREE.SpotLight(0xffcf7d, 48, 22, Math.PI / 3.1, 0.48, 1.4);
  tableSpot.position.set(0, 6.4, 0.4);
  tableSpot.target.position.set(0, 0.85, 0);
  tableSpot.castShadow = true;
  tableSpot.shadow.mapSize.set(1024, 1024);
  tableSpot.shadow.bias = -0.0005;
  scene.add(tableSpot, tableSpot.target);

  // Warm bar light + cool glacial accent light on slots
  const barLight = new THREE.PointLight(0xf59e0b, 18, 14, 1.6);
  barLight.position.set(-8.8, 3.6, -5.8);
  scene.add(barLight);

  const slotLight = new THREE.PointLight(0x38bdf8, 15, 14, 1.6);
  slotLight.position.set(9.2, 3.4, -3.5);
  scene.add(slotLight);

  // ===== 5. Centerpiece: Interactive 3D Texas Hold'em Poker Table =====
  const tableCenter = new THREE.Vector3(0, 0, 0);
  const pokerTable = new PokerTable3D(pokerAudioHooks);
  scene.add(pokerTable.group);

  // Table bounding box collider + seated bot chair colliders
  colliders.push({ kind: 'box', minX: -3.25, maxX: 3.25, minZ: -2.25, maxZ: 2.25 });
  colliders.push(...pokerTable.getBotColliders());

  animatedEntities.push({
    update: (elapsed, dt) => {
      pokerTable.update(elapsed, dt);
    },
  });

  // VIP Player Chair at South side (z = +2.75)
  const pokerSeatPos = new THREE.Vector3(0, 0, 2.75);

  // Glowing golden interaction ring on floor in front of VIP chair
  const beaconRing = new THREE.Mesh(
    new THREE.RingGeometry(0.68, 0.86, 32),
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

  animatedEntities.push({
    update: (elapsed) => {
      const s = 1 + Math.sin(elapsed * 3.2) * 0.07;
      beaconRing.scale.set(s, s, 1);
      (beaconRing.material as THREE.MeshBasicMaterial).opacity =
        0.42 + Math.sin(elapsed * 3.2) * 0.22;
    },
  });

  // ===== 6. Arctic Bar & Bartender Penguin (West-Northwest) =====
  const barGroup = new THREE.Group();
  barGroup.position.set(-9.2, 0, -5.8);
  barGroup.rotation.y = Math.PI / 5;

  const counterBody = new THREE.Mesh(new THREE.BoxGeometry(5.6, 1.15, 1.1), matIceWall);
  counterBody.position.y = 0.575;
  counterBody.castShadow = true;
  counterBody.receiveShadow = true;
  barGroup.add(counterBody);

  const counterTop = new THREE.Mesh(
    new THREE.BoxGeometry(5.85, 0.12, 1.32),
    matFrostColumn
  );
  counterTop.position.y = 1.21;
  barGroup.add(counterTop);

  const barNeon = new THREE.Mesh(new THREE.BoxGeometry(5.5, 0.06, 0.06), matAmberBulb);
  barNeon.position.set(0, 1.12, 0.58);
  barGroup.add(barNeon);

  // Backlit shelves with glowing arctic bottles
  const bottleColors = [0x38bdf8, 0xf59e0b, 0x34d399, 0xfb7185, 0xa78bfa];
  for (let i = 0; i < 7; i++) {
    const bottle = new THREE.Mesh(
      new THREE.CylinderGeometry(0.06, 0.08, 0.36, 10),
      new THREE.MeshStandardMaterial({
        color: bottleColors[i % bottleColors.length],
        emissive: bottleColors[i % bottleColors.length],
        emissiveIntensity: 0.45,
        roughness: 0.15,
      })
    );
    bottle.position.set(-2.0 + i * 0.66, 1.45, -0.2);
    barGroup.add(bottle);
  }

  // Bartender Penguin behind the bar
  const bartender = createPenguin3D('bartender', { scale: 1.02 });
  bartender.group.position.set(0, 0, -1.05);
  barGroup.add(bartender.group);

  animatedEntities.push({
    update: (elapsed) => {
      bartender.rightWing.rotation.x = -0.85 + Math.sin(elapsed * 7.5) * 0.25;
      bartender.rightWing.rotation.z = -0.25 + Math.cos(elapsed * 7.5) * 0.12;
      bartender.head.rotation.y = Math.sin(elapsed * 1.1) * 0.3;
      bartender.bodyPivot.position.y = Math.sin(elapsed * 3.5) * 0.02;
    },
  });

  // Bar stools
  for (const sx of [-1.8, 0, 1.8]) {
    const stoolPed = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.14, 0.72, 10), matBrass);
    stoolPed.position.set(sx, 0.36, 1.15);
    const stoolTop = new THREE.Mesh(new THREE.CylinderGeometry(0.28, 0.28, 0.09, 14), matDarkWood);
    stoolTop.position.set(sx, 0.75, 1.15);
    barGroup.add(stoolPed, stoolTop);
  }

  scene.add(barGroup);
  colliders.push({ kind: 'circle', x: -9.2, z: -5.8, radius: 3.15 });

  // ===== 7. Interactive Glacial Slots Bank (East Side) =====
  const slotsCenter = new THREE.Vector3(10.2, 0, -2.2);
  const slotsBank = new THREE.Group();
  slotsBank.position.copy(slotsCenter);
  slotsBank.rotation.y = -Math.PI / 2;

  // Flanking decorative Glacial Slots cabinets + Hero interactive center machine
  const leftSlot = new SlotMachine3D({}, false);
  leftSlot.group.position.set(-1.55, 0, 0);
  const heroSlot = new SlotMachine3D(slotAudioHooks, true);
  heroSlot.group.position.set(0, 0, 0);
  const rightSlot = new SlotMachine3D({}, false);
  rightSlot.group.position.set(1.55, 0, 0);

  slotsBank.add(leftSlot.group, heroSlot.group, rightSlot.group);
  scene.add(slotsBank);
  colliders.push({ kind: 'box', minX: 9.45, maxX: 11.1, minZ: -4.55, maxZ: 0.15 });

  // Glowing cyan/gold floor beacon ring inviting player to Glacial Slots
  const slotsBeaconRing = new THREE.Mesh(
    new THREE.RingGeometry(0.65, 0.82, 32),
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
    update: (elapsed, dt) => {
      leftSlot.update(elapsed + 1.1, dt);
      heroSlot.update(elapsed, dt);
      rightSlot.update(elapsed + 2.3, dt);
      const s = 1 + Math.sin(elapsed * 3.0 + 1.2) * 0.07;
      slotsBeaconRing.scale.set(s, s, 1);
      (slotsBeaconRing.material as THREE.MeshBasicMaterial).opacity =
        0.42 + Math.sin(elapsed * 3.0 + 1.2) * 0.22;
    },
  });

  // ===== 8. VIP Blackjack 3D Table (South-West) & Lounge Sofa (South-East) =====
  const blackjackCenter = new THREE.Vector3(-7.6, 0, 5.2);
  const blackjackTable = new BlackjackTable3D(blackjackAudioHooks);
  blackjackTable.group.position.copy(blackjackCenter);
  blackjackTable.group.rotation.y = Math.PI * 0.72;
  scene.add(blackjackTable.group);
  colliders.push({ kind: 'circle', x: blackjackCenter.x, z: blackjackCenter.z, radius: 2.55 });

  // Glowing emerald/gold floor beacon ring in front of the Blackjack VIP seat
  const bjStandWorld = blackjackTable.getStandPosWorld().pos;
  const blackjackBeaconRing = new THREE.Mesh(
    new THREE.RingGeometry(0.65, 0.82, 32),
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
    update: (elapsed, dt) => {
      blackjackTable.update(elapsed, dt);
      const s = 1 + Math.sin(elapsed * 3.1 + 2.4) * 0.07;
      blackjackBeaconRing.scale.set(s, s, 1);
      (blackjackBeaconRing.material as THREE.MeshBasicMaterial).opacity =
        0.42 + Math.sin(elapsed * 3.1 + 2.4) * 0.22;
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
    new THREE.RingGeometry(0.65, 0.82, 32),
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
    update: (elapsed, dt) => {
      rouletteTable.update(elapsed, dt);
      const s = 1 + Math.sin(elapsed * 3.0 + 3.6) * 0.07;
      rouletteBeaconRing.scale.set(s, s, 1);
      (rouletteBeaconRing.material as THREE.MeshBasicMaterial).opacity =
        0.42 + Math.sin(elapsed * 3.0 + 3.6) * 0.22;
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
    new THREE.RingGeometry(0.65, 0.82, 32),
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
    update: (elapsed, dt) => {
      plinkoBoard.update(elapsed, dt);
      const s = 1 + Math.sin(elapsed * 3.1 + 4.8) * 0.07;
      plinkoBeaconRing.scale.set(s, s, 1);
      (plinkoBeaconRing.material as THREE.MeshBasicMaterial).opacity =
        0.42 + Math.sin(elapsed * 3.1 + 4.8) * 0.22;
    },
  });

  // ===== 9. Roaming Ambient Penguin Guests =====
  const guest1 = createPenguin3D('tophat', { scale: 0.92 });
  scene.add(guest1.group);
  const guest2 = createPenguin3D('scarf', { scale: 0.9 });
  scene.add(guest2.group);

  animatedEntities.push({
    update: (elapsed) => {
      // Guest 1 strolling in an oval near the north-east hall
      const t1 = elapsed * 0.28;
      const x1 = 4.2 + Math.cos(t1) * 2.2;
      const z1 = -7.6 + Math.sin(t1) * 1.4;
      const nx1 = 4.2 + Math.cos(t1 + 0.05) * 2.2;
      const nz1 = -7.6 + Math.sin(t1 + 0.05) * 1.4;
      guest1.group.position.set(x1, 0, z1);
      guest1.group.lookAt(nx1, 0, nz1);
      guest1.bodyPivot.rotation.z = Math.sin(elapsed * 7.2) * 0.1;
      guest1.bodyPivot.position.y = Math.abs(Math.sin(elapsed * 7.2)) * 0.04;

      // Guest 2 chatting/nodding near the bar
      guest2.group.position.set(-5.8, 0, -4.6);
      guest2.group.lookAt(-8.5, 0, -5.8);
      guest2.head.rotation.x = Math.sin(elapsed * 2.4) * 0.08;
      guest2.head.rotation.y = Math.sin(elapsed * 1.1) * 0.22;
      guest2.bodyPivot.position.y = Math.sin(elapsed * 2.2) * 0.015;
    },
  });
  colliders.push({ kind: 'circle', x: -5.8, z: -4.6, radius: 0.65 });

  return {
    colliders,
    arenaRadius,
    animatedEntities,
    pokerTable,
    pokerTableCenter: tableCenter,
    pokerInteractRadius: 5.3,
    pokerSeatPos,
    // True first-person eye position of our seated penguin framing all 4 rivals & our cards
    pokerCameraPos: new THREE.Vector3(0, 2.22, 3.42),
    pokerCameraLookAt: new THREE.Vector3(0, 1.16, -0.62),
    beaconRing,
    slotMachine: heroSlot,
    slotsCenter,
    slotsInteractRadius: 4.3,
    slotsStandPos: new THREE.Vector3(7.9, 0, -2.2),
    // Full-screen focus camera right in front of the hero Glacial Slots machine
    slotsCameraPos: new THREE.Vector3(7.55, 1.56, -2.2),
    slotsCameraLookAt: new THREE.Vector3(10.1, 1.48, -2.2),
    slotsBeaconRing,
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
  };
}
