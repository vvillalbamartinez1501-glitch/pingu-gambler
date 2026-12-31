import * as THREE from 'three';
import { createPenguin3D, Penguin3DAccessory } from './penguinMesh';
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

function createChipStack(
  x: number,
  y: number,
  z: number,
  count: number,
  color: number
): THREE.Group {
  const g = new THREE.Group();
  const mat = new THREE.MeshStandardMaterial({
    color,
    roughness: 0.3,
    metalness: 0.45,
  });
  const chipGeo = new THREE.CylinderGeometry(0.085, 0.085, 0.028, 14);
  for (let i = 0; i < count; i++) {
    const chip = new THREE.Mesh(chipGeo, mat);
    chip.position.set(
      (Math.random() - 0.5) * 0.012,
      i * 0.03 + 0.015,
      (Math.random() - 0.5) * 0.012
    );
    chip.castShadow = true;
    g.add(chip);
  }
  g.position.set(x, y, z);
  return g;
}

function createVelvetChair(x: number, z: number, faceX: number, faceZ: number): THREE.Group {
  const chair = new THREE.Group();
  const matVelvet = new THREE.MeshStandardMaterial({
    color: 0x0f2e42,
    roughness: 0.78,
    metalness: 0.06,
  });
  const matBrass = new THREE.MeshStandardMaterial({
    color: 0xd4a437,
    roughness: 0.28,
    metalness: 0.82,
  });

  const ped = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.14, 0.48, 12), matBrass);
  ped.position.y = 0.24;
  chair.add(ped);

  const seat = new THREE.Mesh(new THREE.CylinderGeometry(0.42, 0.4, 0.14, 16), matVelvet);
  seat.position.y = 0.52;
  seat.castShadow = true;
  seat.receiveShadow = true;
  chair.add(seat);

  const back = new THREE.Mesh(new THREE.BoxGeometry(0.68, 0.65, 0.12), matVelvet);
  back.position.set(0, 0.88, -0.34);
  back.castShadow = true;
  chair.add(back);

  const trim = new THREE.Mesh(new THREE.BoxGeometry(0.72, 0.05, 0.14), matBrass);
  trim.position.set(0, 1.22, -0.34);
  chair.add(trim);

  chair.position.set(x, 0, z);
  chair.lookAt(faceX, 0, faceZ);
  return chair;
}

export function buildIcebergLounge(scene: THREE.Scene): LoungeSceneData {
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
  const matFelt = new THREE.MeshStandardMaterial({
    color: 0x0b4c53,
    roughness: 0.82,
    metalness: 0.04,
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

  // ===== 5. Centerpiece: VIP Texas Hold'em Poker Table =====
  const tableCenter = new THREE.Vector3(0, 0, 0);
  const pokerTable = new THREE.Group();

  // Pedestal base
  const tableBase = new THREE.Mesh(new THREE.CylinderGeometry(1.1, 1.35, 0.82, 20), matDarkWood);
  tableBase.scale.set(1.38, 1, 0.92);
  tableBase.position.y = 0.41;
  tableBase.castShadow = true;
  tableBase.receiveShadow = true;
  pokerTable.add(tableBase);

  // Outer padded walnut/brass rim
  const tableRim = new THREE.Mesh(new THREE.CylinderGeometry(2.22, 2.18, 0.2, 32), matDarkWood);
  tableRim.scale.set(1.35, 1, 0.92);
  tableRim.position.y = 0.92;
  tableRim.castShadow = true;
  tableRim.receiveShadow = true;
  pokerTable.add(tableRim);

  // Brass rail inlay
  const brassTrim = new THREE.Mesh(new THREE.TorusGeometry(2.14, 0.038, 10, 40), matBrass);
  brassTrim.rotation.x = Math.PI / 2;
  brassTrim.scale.set(1.35, 0.92, 1);
  brassTrim.position.y = 1.03;
  pokerTable.add(brassTrim);

  // Glacial-teal felt surface
  const feltTop = new THREE.Mesh(new THREE.CylinderGeometry(1.98, 1.98, 0.06, 32), matFelt);
  feltTop.scale.set(1.35, 1, 0.92);
  feltTop.position.y = 1.01;
  feltTop.receiveShadow = true;
  pokerTable.add(feltTop);

  // Decorative chip stacks & cards on felt
  pokerTable.add(
    createChipStack(-0.4, 1.04, 0.1, 6, 0xf5b841),
    createChipStack(-0.18, 1.04, -0.08, 4, 0x38bdf8),
    createChipStack(0.25, 1.04, 0.06, 5, 0xf8fafc),
    createChipStack(1.5, 1.04, -0.7, 5, 0xf5b841),
    createChipStack(-1.55, 1.04, -0.6, 4, 0x10b981)
  );

  // Center community card placeholders on felt
  const cardGeo = new THREE.BoxGeometry(0.22, 0.012, 0.31);
  const cardMat = new THREE.MeshStandardMaterial({ color: 0xf1f5f9, roughness: 0.45 });
  for (let i = -2; i <= 2; i++) {
    const card = new THREE.Mesh(cardGeo, cardMat);
    card.position.set(i * 0.28, 1.046, 0);
    pokerTable.add(card);
  }

  scene.add(pokerTable);
  // Table bounding box collider
  colliders.push({ kind: 'box', minX: -3.25, maxX: 3.25, minZ: -2.25, maxZ: 2.25 });

  // 4 Seated Bot Penguins + 1 Empty Player VIP Chair (South side)
  const botSeats: Array<{ x: number; z: number; accessory: Penguin3DAccessory; phase: number }> = [
    { x: -3.55, z: 0.1, accessory: 'tophat', phase: 0.2 },     // Sir Reginald
    { x: -1.65, z: -2.65, accessory: 'monocle', phase: 1.5 },  // Lady Frost
    { x: 1.65, z: -2.65, accessory: 'sunglasses', phase: 2.8 },// Chill Bill
    { x: 3.55, z: 0.1, accessory: 'bowtie', phase: 4.1 },      // Capitán Krill
  ];

  for (const seat of botSeats) {
    scene.add(createVelvetChair(seat.x, seat.z, 0, 0));
    const rig = createPenguin3D(seat.accessory, { seated: true, scale: 0.94 });
    rig.group.position.set(seat.x, 0.46, seat.z);
    rig.group.lookAt(0, 0.46, 0);
    scene.add(rig.group);
    colliders.push({ kind: 'circle', x: seat.x, z: seat.z, radius: 0.72 });

    animatedEntities.push({
      update: (elapsed) => {
        rig.bodyPivot.position.y = 0.12 + Math.sin(elapsed * 2.1 + seat.phase) * 0.02;
        rig.head.rotation.y = Math.sin(elapsed * 0.9 + seat.phase) * 0.22;
        rig.head.rotation.x = Math.sin(elapsed * 1.4 + seat.phase) * 0.06;
      },
    });
  }

  // Empty VIP Player Chair at South side (z = +2.75)
  const pokerSeatPos = new THREE.Vector3(0, 0, 2.75);
  scene.add(createVelvetChair(pokerSeatPos.x, pokerSeatPos.z, 0, 0));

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

  // ===== 7. Decorative Standby Slot Machines (East Side) =====
  const slotsGroup = new THREE.Group();
  slotsGroup.position.set(10.0, 0, -2.6);
  slotsGroup.rotation.y = -Math.PI / 2.2;

  for (let i = 0; i < 4; i++) {
    const cabinet = new THREE.Group();
    cabinet.position.set((i - 1.5) * 1.38, 0, 0);

    const body = new THREE.Mesh(new THREE.BoxGeometry(1.05, 2.05, 0.85), matDarkWood);
    body.position.y = 1.025;
    body.castShadow = true;
    cabinet.add(body);

    const trim = new THREE.Mesh(new THREE.BoxGeometry(1.1, 0.12, 0.9), matBrass);
    trim.position.y = 2.06;
    cabinet.add(trim);

    // Dim standby screen
    const screen = new THREE.Mesh(
      new THREE.PlaneGeometry(0.76, 0.56),
      new THREE.MeshStandardMaterial({
        color: 0x0ea5e9,
        emissive: 0x0284c7,
        emissiveIntensity: 0.48,
        roughness: 0.15,
      })
    );
    screen.position.set(0, 1.42, 0.435);
    cabinet.add(screen);

    // Classic lever arm
    const leverRod = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.025, 0.42, 8), matBrass);
    leverRod.position.set(0.58, 1.35, 0.12);
    leverRod.rotation.z = -0.3;
    const leverKnob = new THREE.Mesh(new THREE.SphereGeometry(0.075, 10, 10), matAmberBulb);
    leverKnob.position.set(0.65, 1.55, 0.12);
    cabinet.add(leverRod, leverKnob);

    slotsGroup.add(cabinet);
  }
  scene.add(slotsGroup);
  colliders.push({ kind: 'circle', x: 10.0, z: -2.6, radius: 2.9 });

  // ===== 8. Lounge Sofas & Ice Coffee Tables (South-West & South-East) =====
  const sofaZones = [
    { x: -8.6, z: 6.4, rot: Math.PI / 4 },
    { x: 8.6, z: 6.4, rot: -Math.PI / 4 },
  ];

  for (const zone of sofaZones) {
    const zg = new THREE.Group();
    zg.position.set(zone.x, 0, zone.z);
    zg.rotation.y = zone.rot;

    const sofaMat = new THREE.MeshStandardMaterial({ color: 0x102c44, roughness: 0.8 });
    const sofaBase = new THREE.Mesh(new THREE.BoxGeometry(3.1, 0.55, 1.15), sofaMat);
    sofaBase.position.y = 0.275;
    sofaBase.castShadow = true;
    const sofaBack = new THREE.Mesh(new THREE.BoxGeometry(3.1, 0.72, 0.26), sofaMat);
    sofaBack.position.set(0, 0.72, -0.45);
    sofaBack.castShadow = true;

    const coffeeTable = new THREE.Mesh(new THREE.CylinderGeometry(0.75, 0.65, 0.42, 16), matFrostColumn);
    coffeeTable.position.set(0, 0.21, 1.45);
    coffeeTable.castShadow = true;

    const lantern = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.13, 0.26, 10), matAmberBulb);
    lantern.position.set(0, 0.55, 1.45);

    zg.add(sofaBase, sofaBack, coffeeTable, lantern);
    scene.add(zg);
    colliders.push({ kind: 'circle', x: zone.x, z: zone.z, radius: 2.35 });
  }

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
    pokerTableCenter: tableCenter,
    pokerInteractRadius: 5.3,
    pokerSeatPos,
    pokerCameraPos: new THREE.Vector3(0, 3.05, 4.75),
    pokerCameraLookAt: new THREE.Vector3(0, 1.05, -0.35),
    beaconRing,
  };
}
