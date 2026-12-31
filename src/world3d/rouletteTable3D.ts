import * as THREE from 'three';
import {
  createStandardBetSpot,
  EUROPEAN_WHEEL_ORDER,
  getPocketColor,
  PlacedBet,
  RouletteBetSpot,
  RouletteSpinResult,
} from '../roulette/rouletteEngine';
import { ChipStack3D } from './chipStack3D';
import { PenguinModel } from './penguinModel';

const FELT_Y = 1.045;
const WHEEL_X = -1.26;
const WHEEL_Z = -0.02;
const POCKET_COUNT = 37;
const POCKET_ANGLE = (Math.PI * 2) / POCKET_COUNT;

// Betting felt plane dimensions in local table space
const MAT_X = 0.84;
const MAT_Z = 0.05;
const MAT_W = 2.36;
const MAT_D = 1.36;

export interface Roulette3DAudioHooks {
  onBallTick?: (intensity: number) => void;
  onWin?: () => void;
  onLose?: () => void;
}

export type RouletteCameraFocus = 'table' | 'wheel';

let cachedWheelTex: THREE.CanvasTexture | null = null;
let cachedMatTex: THREE.CanvasTexture | null = null;

function getWheelFaceTexture(): THREE.CanvasTexture {
  if (cachedWheelTex) return cachedWheelTex;

  const size = 1024;
  const cx = size / 2;
  const cy = size / 2;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = '#091824';
  ctx.fillRect(0, 0, size, size);

  const outerR = 490;
  const innerR = 250;

  EUROPEAN_WHEEL_ORDER.forEach((num, idx) => {
    const startA = idx * POCKET_ANGLE - POCKET_ANGLE / 2 - Math.PI / 2;
    const endA = startA + POCKET_ANGLE;
    const color = getPocketColor(num);

    ctx.beginPath();
    ctx.moveTo(cx, cy);
    ctx.arc(cx, cy, outerR, startA, endA);
    ctx.closePath();

    ctx.fillStyle =
      color === 'green' ? '#059669' : color === 'red' ? '#b91c1c' : '#0f172a';
    ctx.fill();

    // Brass radial divider
    ctx.strokeStyle = '#e5b14a';
    ctx.lineWidth = 3;
    ctx.stroke();

    // Number label
    const midA = (startA + endA) / 2;
    ctx.save();
    ctx.translate(cx + Math.cos(midA) * 412, cy + Math.sin(midA) * 412);
    ctx.rotate(midA + Math.PI / 2);
    ctx.fillStyle = '#f8fafc';
    ctx.font = 'bold 34px "JetBrains Mono", monospace';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(String(num), 0, 0);
    ctx.restore();
  });

  // Inner brass ring & dark center wood
  ctx.beginPath();
  ctx.arc(cx, cy, innerR, 0, Math.PI * 2);
  ctx.fillStyle = '#132436';
  ctx.fill();
  ctx.strokeStyle = '#f5b841';
  ctx.lineWidth = 10;
  ctx.stroke();

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  cachedWheelTex = tex;
  return tex;
}

function getBettingMatTexture(): THREE.CanvasTexture {
  if (cachedMatTex) return cachedMatTex;

  const w = 1280;
  const h = 740;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d')!;

  // Deep glacial-teal felt
  const grad = ctx.createLinearGradient(0, 0, w, h);
  grad.addColorStop(0, '#0c4f57');
  grad.addColorStop(1, '#072f36');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, w, h);

  // Grid geometry inside texture (normalized fractions match hitbox builder!)
  const padX = 24;
  const padY = 24;
  const zeroW = 92;
  const colW = (w - padX * 2 - zeroW - 86) / 12; // 12 number columns
  const rowH = 148; // 3 rows of numbers = 444px
  const gridLeft = padX + zeroW;
  const gridTop = padY;

  ctx.strokeStyle = 'rgba(245, 184, 65, 0.78)';
  ctx.lineWidth = 4;

  // 0 cell
  ctx.fillStyle = '#047857';
  ctx.fillRect(padX, gridTop, zeroW, rowH * 3);
  ctx.strokeRect(padX, gridTop, zeroW, rowH * 3);
  ctx.fillStyle = '#f8fafc';
  ctx.font = 'bold 54px "JetBrains Mono", monospace';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('0', padX + zeroW / 2, gridTop + rowH * 1.5);

  // 1..36 number cells (row 0 = 3,6..36; row 1 = 2,5..35; row 2 = 1,4..34)
  for (let col = 0; col < 12; col++) {
    for (let row = 0; row < 3; row++) {
      const num = col * 3 + (3 - row);
      const x = gridLeft + col * colW;
      const y = gridTop + row * rowH;
      const color = getPocketColor(num);

      ctx.strokeRect(x, y, colW, rowH);

      ctx.fillStyle = color === 'red' ? '#b91c1c' : '#0f172a';
      ctx.beginPath();
      ctx.ellipse(x + colW / 2, y + rowH / 2, colW * 0.38, rowH * 0.34, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = 'rgba(245, 184, 65, 0.45)';
      ctx.lineWidth = 2;
      ctx.stroke();
      ctx.strokeStyle = 'rgba(245, 184, 65, 0.78)';
      ctx.lineWidth = 4;

      ctx.fillStyle = '#f8fafc';
      ctx.font = 'bold 38px "JetBrains Mono", monospace';
      ctx.fillText(String(num), x + colW / 2, y + rowH / 2 + 2);
    }
  }

  // 2:1 Column boxes on the right
  const colBoxX = gridLeft + colW * 12;
  const colBoxW = 86;
  for (let row = 0; row < 3; row++) {
    const y = gridTop + row * rowH;
    ctx.strokeRect(colBoxX, y, colBoxW, rowH);
    ctx.fillStyle = '#fde68a';
    ctx.font = 'bold 28px Inter, sans-serif';
    ctx.fillText('2:1', colBoxX + colBoxW / 2, y + rowH / 2);
  }

  // Dozens row
  const dozenY = gridTop + rowH * 3;
  const dozenH = 112;
  const dozenLabels = ['1st 12', '2nd 12', '3rd 12'];
  for (let d = 0; d < 3; d++) {
    const x = gridLeft + d * colW * 4;
    ctx.strokeRect(x, dozenY, colW * 4, dozenH);
    ctx.fillStyle = '#e0f2fe';
    ctx.font = 'bold 34px Cinzel, Georgia, serif';
    ctx.fillText(dozenLabels[d], x + colW * 2, dozenY + dozenH / 2);
  }

  // Even-money bottom row
  const extY = dozenY + dozenH;
  const extH = 112;
  const extLabels = [
    { text: '1-18', bg: null },
    { text: 'PAR', bg: null },
    { text: 'ROJO', bg: '#b91c1c' },
    { text: 'NEGRO', bg: '#0f172a' },
    { text: 'IMPAR', bg: null },
    { text: '19-36', bg: null },
  ];
  extLabels.forEach((item, i) => {
    const x = gridLeft + i * colW * 2;
    if (item.bg) {
      ctx.fillStyle = item.bg;
      ctx.fillRect(x + 6, extY + 6, colW * 2 - 12, extH - 12);
    }
    ctx.strokeRect(x, extY, colW * 2, extH);
    ctx.fillStyle = '#f8fafc';
    ctx.font = 'bold 28px Inter, sans-serif';
    ctx.fillText(item.text, x + colW, extY + extH / 2);
  });

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  cachedMatTex = tex;
  return tex;
}

export interface RouletteHitInfo {
  spot: RouletteBetSpot;
  localPos: THREE.Vector3;
  width: number;
  depth: number;
}

export class RouletteTable3D {
  public readonly group = new THREE.Group();
  public readonly betHitMeshes: THREE.Mesh[] = [];

  private readonly audio: Roulette3DAudioHooks;
  private readonly wheelRotor = new THREE.Group();
  private readonly ballMesh: THREE.Mesh;
  private readonly hoverMesh: THREE.Mesh;
  private readonly winDolly: THREE.Group;
  private readonly croupier: PenguinModel;
  private readonly observers: PenguinModel[] = [];
  private readonly chipsLayer = new THREE.Group();

  private readonly spotPositions = new Map<string, THREE.Vector3>();
  private readonly numberPositions = new Map<number, THREE.Vector3>();
  private readonly chipStacks = new Map<string, ChipStack3D>();

  // Wheel & Ball animation state
  private rotorAngle = 0;
  private ballAngle = 0;
  private ballRadius = 0.65;
  private ballHeight = FELT_Y + 0.14;
  private spinning = false;
  private spinElapsed = 0;
  private readonly spinDuration = 4.35;
  private ballStartAngle = 0;
  private ballTargetOffset = 0;
  private lastTickStep = 0;
  private pendingResult: RouletteSpinResult | null = null;
  private onSpinComplete: ((res: RouletteSpinResult) => void) | null = null;

  constructor(audio: Roulette3DAudioHooks = {}) {
    this.audio = audio;

    this.buildTableAndWheel();
    this.buildBettingMatAndHitboxes();

    // 3D Ivory Pearl Ball
    this.ballMesh = new THREE.Mesh(
      new THREE.SphereGeometry(0.036, 14, 12),
      new THREE.MeshStandardMaterial({
        color: 0xf8fafc,
        roughness: 0.12,
        metalness: 0.18,
      })
    );
    this.ballMesh.castShadow = true;
    this.ballMesh.position.set(WHEEL_X + this.ballRadius, this.ballHeight, WHEEL_Z);
    this.group.add(this.ballMesh);

    // Glowing Hover Highlight Plane
    this.hoverMesh = new THREE.Mesh(
      new THREE.PlaneGeometry(1, 1),
      new THREE.MeshBasicMaterial({
        color: 0xf5b841,
        transparent: true,
        opacity: 0.34,
        depthWrite: false,
      })
    );
    this.hoverMesh.rotation.x = -Math.PI / 2;
    this.hoverMesh.position.y = FELT_Y + 0.008;
    this.hoverMesh.visible = false;
    this.group.add(this.hoverMesh);

    // Diegetic Golden Crystal Winning Dolly
    this.winDolly = new THREE.Group();
    const dollyBase = new THREE.Mesh(
      new THREE.CylinderGeometry(0.055, 0.072, 0.18, 14),
      new THREE.MeshStandardMaterial({
        color: 0xfbbf24,
        emissive: 0xf59e0b,
        emissiveIntensity: 0.65,
        roughness: 0.15,
        metalness: 0.85,
      })
    );
    dollyBase.position.y = 0.09;
    const dollyRing = new THREE.Mesh(
      new THREE.RingGeometry(0.08, 0.115, 24),
      new THREE.MeshBasicMaterial({
        color: 0xfde68a,
        transparent: true,
        opacity: 0.85,
        side: THREE.DoubleSide,
      })
    );
    dollyRing.rotation.x = -Math.PI / 2;
    dollyRing.position.y = 0.01;
    this.winDolly.add(dollyBase, dollyRing);
    this.winDolly.visible = false;
    this.group.add(this.winDolly);

    this.group.add(this.chipsLayer);

    // Croupier Penguin beside the wheel + 2 Observer Penguins
    this.croupier = new PenguinModel('tophat', 0.3, 1.0);
    this.croupier.group.position.set(-0.35, 0.28, -1.42);
    this.croupier.group.rotation.y = 0; // faces +Z toward table
    this.group.add(this.croupier.group);

    const obs1 = new PenguinModel('monocle', 1.4, 0.94);
    obs1.group.position.set(-2.55, 0.32, 0.25);
    obs1.group.lookAt(WHEEL_X, 0.32, WHEEL_Z);
    const obs2 = new PenguinModel('sunglasses', 2.8, 0.94);
    obs2.group.position.set(2.58, 0.32, 0.1);
    obs2.group.lookAt(MAT_X, 0.32, MAT_Z);
    this.observers.push(obs1, obs2);
    this.group.add(obs1.group, obs2.group);
  }

  private buildTableAndWheel(): void {
    const matWood = new THREE.MeshStandardMaterial({
      color: 0x162230,
      roughness: 0.38,
      metalness: 0.28,
    });
    const matBrass = new THREE.MeshStandardMaterial({
      color: 0xe5b14a,
      roughness: 0.24,
      metalness: 0.86,
    });
    const matFeltBase = new THREE.MeshStandardMaterial({
      color: 0x07343b,
      roughness: 0.84,
      metalness: 0.04,
    });

    // Twin pedestals
    for (const px of [-1.25, 1.05]) {
      const ped = new THREE.Mesh(new THREE.CylinderGeometry(0.42, 0.58, 0.84, 16), matWood);
      ped.position.set(px, 0.42, 0);
      ped.castShadow = true;
      ped.receiveShadow = true;
      this.group.add(ped);
    }

    // Main table slab & padded rail
    const tableBody = new THREE.Mesh(new THREE.BoxGeometry(4.48, 0.22, 2.08), matWood);
    tableBody.position.set(0, 0.92, 0);
    tableBody.castShadow = true;
    tableBody.receiveShadow = true;
    this.group.add(tableBody);

    const feltBase = new THREE.Mesh(new THREE.BoxGeometry(4.18, 0.04, 1.8), matFeltBase);
    feltBase.position.set(0, 1.025, 0);
    feltBase.receiveShadow = true;
    this.group.add(feltBase);

    // Brass edge rails
    for (const rz of [-0.94, 0.94]) {
      const rail = new THREE.Mesh(new THREE.BoxGeometry(4.28, 0.045, 0.045), matBrass);
      rail.position.set(0, 1.05, rz);
      this.group.add(rail);
    }

    // ===== 3D European Roulette Wheel =====
    const wheelBowl = new THREE.Group();
    wheelBowl.position.set(WHEEL_X, FELT_Y, WHEEL_Z);

    const outerRim = new THREE.Mesh(
      new THREE.TorusGeometry(0.74, 0.075, 12, 36),
      matWood
    );
    outerRim.rotation.x = Math.PI / 2;
    outerRim.position.y = 0.085;
    outerRim.castShadow = true;
    wheelBowl.add(outerRim);

    const brassTrack = new THREE.Mesh(
      new THREE.TorusGeometry(0.67, 0.02, 8, 36),
      matBrass
    );
    brassTrack.rotation.x = Math.PI / 2;
    brassTrack.position.y = 0.12;
    wheelBowl.add(brassTrack);

    // 8 Brass diamond ball deflectors on the outer bowl
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2;
      const deflector = new THREE.Mesh(new THREE.OctahedronGeometry(0.028, 0), matBrass);
      deflector.position.set(Math.cos(a) * 0.61, 0.095, Math.sin(a) * 0.61);
      wheelBowl.add(deflector);
    }

    // Rotating Inner Rotor
    this.wheelRotor.position.y = 0.045;
    const rotorDisc = new THREE.Mesh(
      new THREE.CylinderGeometry(0.57, 0.57, 0.04, 37),
      [
        matBrass,
        new THREE.MeshStandardMaterial({
          map: getWheelFaceTexture(),
          roughness: 0.32,
          metalness: 0.18,
        }),
        matWood,
      ]
    );
    rotorDisc.receiveShadow = true;
    this.wheelRotor.add(rotorDisc);

    // Central gleaming brass cone & 4-spoke spinner turret
    const cone = new THREE.Mesh(new THREE.ConeGeometry(0.22, 0.22, 20), matBrass);
    cone.position.y = 0.13;
    this.wheelRotor.add(cone);

    const finial = new THREE.Mesh(new THREE.SphereGeometry(0.055, 12, 12), matBrass);
    finial.position.y = 0.26;
    this.wheelRotor.add(finial);

    for (let s = 0; s < 4; s++) {
      const a = (s / 4) * Math.PI * 2;
      const spoke = new THREE.Mesh(new THREE.CylinderGeometry(0.014, 0.014, 0.26, 8), matBrass);
      spoke.rotation.z = Math.PI / 2;
      spoke.rotation.y = a;
      spoke.position.set(Math.cos(a) * 0.11, 0.19, Math.sin(a) * 0.11);
      this.wheelRotor.add(spoke);
    }

    wheelBowl.add(this.wheelRotor);
    this.group.add(wheelBowl);

    // Warm overhead pendant light
    const light = new THREE.PointLight(0xffd280, 18, 13, 1.5);
    light.position.set(0, 3.65, 0.2);
    this.group.add(light);
  }

  private buildBettingMatAndHitboxes(): void {
    const matPlane = new THREE.Mesh(
      new THREE.PlaneGeometry(MAT_W, MAT_D),
      new THREE.MeshStandardMaterial({
        map: getBettingMatTexture(),
        roughness: 0.8,
        metalness: 0.04,
      })
    );
    matPlane.rotation.x = -Math.PI / 2;
    matPlane.position.set(MAT_X, FELT_Y + 0.004, MAT_Z);
    matPlane.receiveShadow = true;
    this.group.add(matPlane);

    const invisibleMat = new THREE.MeshBasicMaterial({ visible: false });

    // Map texture pixel coords (1280 x 740) -> local table XZ coords
    const pxToX = (px: number) => MAT_X - MAT_W / 2 + (px / 1280) * MAT_W;
    const pyToZ = (py: number) => MAT_Z - MAT_D / 2 + (py / 740) * MAT_D;
    const pwToW = (pw: number) => (pw / 1280) * MAT_W;
    const phToD = (ph: number) => (ph / 740) * MAT_D;

    const addHitbox = (
      spot: RouletteBetSpot,
      cxPx: number,
      cyPx: number,
      wPx: number,
      hPx: number,
      yOffset = 0.01
    ) => {
      const lx = pxToX(cxPx);
      const lz = pyToZ(cyPx);
      const lw = pwToW(wPx);
      const ld = phToD(hPx);

      const mesh = new THREE.Mesh(new THREE.PlaneGeometry(lw, ld), invisibleMat);
      mesh.rotation.x = -Math.PI / 2;
      mesh.position.set(lx, FELT_Y + yOffset, lz);
      const info: RouletteHitInfo = {
        spot,
        localPos: new THREE.Vector3(lx, FELT_Y + 0.006, lz),
        width: lw,
        depth: ld,
      };
      mesh.userData.hitInfo = info;
      this.group.add(mesh);
      this.betHitMeshes.push(mesh);
      this.spotPositions.set(spot.id, info.localPos);

      if (spot.kind === 'straight') {
        this.numberPositions.set(spot.numbers[0], info.localPos);
      }
    };

    const padX = 24;
    const padY = 24;
    const zeroW = 92;
    const colW = (1280 - padX * 2 - zeroW - 86) / 12;
    const rowH = 148;
    const gridLeft = padX + zeroW;
    const gridTop = padY;

    // 0 Straight
    addHitbox(createStandardBetSpot('straight', [0]), padX + zeroW / 2, gridTop + rowH * 1.5, zeroW - 8, rowH * 3 - 8);

    // 1..36 Straight + Splits + Corners
    for (let col = 0; col < 12; col++) {
      for (let row = 0; row < 3; row++) {
        const num = col * 3 + (3 - row);
        const cx = gridLeft + col * colW + colW / 2;
        const cy = gridTop + row * rowH + rowH / 2;
        addHitbox(createStandardBetSpot('straight', [num]), cx, cy, colW * 0.72, rowH * 0.72, 0.01);

        // Horizontal split with right neighbor (num, num+3)
        if (col < 11) {
          addHitbox(
            createStandardBetSpot('split', [num, num + 3]),
            gridLeft + (col + 1) * colW,
            cy,
            colW * 0.28,
            rowH * 0.56,
            0.014
          );
        }

        // Vertical split with lower neighbor (num, num-1)
        if (row < 2) {
          addHitbox(
            createStandardBetSpot('split', [num, num - 1]),
            cx,
            gridTop + (row + 1) * rowH,
            colW * 0.56,
            rowH * 0.28,
            0.014
          );
        }

        // Corner intersection (4 numbers)
        if (col < 11 && row < 2) {
          addHitbox(
            createStandardBetSpot('corner', [num, num - 1, num + 3, num + 2]),
            gridLeft + (col + 1) * colW,
            gridTop + (row + 1) * rowH,
            colW * 0.3,
            rowH * 0.3,
            0.018
          );
        }
      }
    }

    // 2:1 Columns
    const colBoxX = gridLeft + colW * 12;
    for (let row = 0; row < 3; row++) {
      const nums = Array.from({ length: 12 }, (_, c) => c * 3 + (3 - row));
      addHitbox(
        createStandardBetSpot('column', nums, `Columna ${3 - row} (2:1)`),
        colBoxX + 43,
        gridTop + row * rowH + rowH / 2,
        82,
        rowH - 8
      );
    }

    // Dozens
    const dozenY = gridTop + rowH * 3;
    const dozenH = 112;
    const dozenNames = ['1ª Docena 1-12 (2:1)', '2ª Docena 13-24 (2:1)', '3ª Docena 25-36 (2:1)'];
    for (let d = 0; d < 3; d++) {
      const nums = Array.from({ length: 12 }, (_, i) => d * 12 + i + 1);
      addHitbox(
        createStandardBetSpot('dozen', nums, dozenNames[d]),
        gridLeft + d * colW * 4 + colW * 2,
        dozenY + dozenH / 2,
        colW * 4 - 8,
        dozenH - 8
      );
    }

    // Even-money outside bets
    const extY = dozenY + dozenH;
    const extH = 112;
    const extKinds: Array<'low' | 'even' | 'red' | 'black' | 'odd' | 'high'> = [
      'low',
      'even',
      'red',
      'black',
      'odd',
      'high',
    ];
    extKinds.forEach((kind, i) => {
      addHitbox(
        createStandardBetSpot(kind, []),
        gridLeft + i * colW * 2 + colW,
        extY + extH / 2,
        colW * 2 - 8,
        extH - 8
      );
    });
  }

  public setHoverInfo(info: RouletteHitInfo | null): void {
    if (!info) {
      this.hoverMesh.visible = false;
      return;
    }
    this.hoverMesh.visible = true;
    this.hoverMesh.position.set(info.localPos.x, FELT_Y + 0.008, info.localPos.z);
    this.hoverMesh.scale.set(info.width, info.depth, 1);
  }

  public syncBets(bets: PlacedBet[]): void {
    const activeIds = new Set(bets.map((b) => b.spot.id));

    for (const [id, stack] of this.chipStacks.entries()) {
      if (!activeIds.has(id)) {
        this.chipsLayer.remove(stack.group);
        this.chipStacks.delete(id);
      }
    }

    for (const bet of bets) {
      const pos = this.spotPositions.get(bet.spot.id);
      if (!pos) continue;

      let stack = this.chipStacks.get(bet.spot.id);
      if (!stack) {
        stack = new ChipStack3D(pos, 6);
        stack.group.scale.setScalar(0.76);
        this.chipStacks.set(bet.spot.id, stack);
        this.chipsLayer.add(stack.group);
      }
      stack.setAmount(bet.amount);
    }
  }

  public startWheelSpin(
    result: RouletteSpinResult,
    onComplete: (res: RouletteSpinResult) => void
  ): void {
    this.spinning = true;
    this.spinElapsed = 0;
    this.pendingResult = result;
    this.onSpinComplete = onComplete;
    this.winDolly.visible = false;
    this.hoverMesh.visible = false;
    this.lastTickStep = 0;

    this.croupier.triggerGesture('bet');
    for (const obs of this.observers) obs.triggerGesture('thinking');

    // Compute exact local pocket angle on the rotor so ball settles inside the winning slot
    // On the canvas texture, pocket idx is drawn at angle = idx * POCKET_ANGLE - PI/2
    // On Cylinder top cap (+Y), canvas angle theta maps to world XZ around Y.
    this.ballStartAngle = this.ballAngle;
    this.ballTargetOffset = result.pocketIndex * POCKET_ANGLE - Math.PI / 2;
  }

  public getCameraWorld(focus: RouletteCameraFocus): { pos: THREE.Vector3; lookAt: THREE.Vector3 } {
    this.group.updateMatrixWorld(true);
    const localPos =
      focus === 'wheel'
        ? new THREE.Vector3(-1.18, 2.28, 1.32)
        : new THREE.Vector3(0.32, 2.66, 2.38);
    const localLook =
      focus === 'wheel'
        ? new THREE.Vector3(WHEEL_X, FELT_Y + 0.06, WHEEL_Z)
        : new THREE.Vector3(0.18, FELT_Y, 0.04);
    return {
      pos: localPos.applyMatrix4(this.group.matrixWorld),
      lookAt: localLook.applyMatrix4(this.group.matrixWorld),
    };
  }

  public getStandPosWorld(): { pos: THREE.Vector3; facingYaw: number; cameraYaw: number } {
    this.group.updateMatrixWorld(true);
    const localStand = new THREE.Vector3(0, 0, 2.95);
    const worldPos = localStand.applyMatrix4(this.group.matrixWorld);
    const rotY = this.group.rotation.y;
    return {
      pos: worldPos,
      facingYaw: rotY + Math.PI,
      cameraYaw: rotY,
    };
  }

  public update(elapsed: number, dt: number): void {
    this.croupier.update(elapsed, dt);
    for (const obs of this.observers) obs.update(elapsed, dt);

    // Gentle continuous clockwise rotor rotation (faster during spin)
    const rotorSpeed = this.spinning
      ? THREE.MathUtils.lerp(2.6, 0.7, Math.min(1, this.spinElapsed / this.spinDuration))
      : 0.42;
    this.rotorAngle -= rotorSpeed * dt;
    this.wheelRotor.rotation.y = this.rotorAngle;

    if (this.spinning && this.pendingResult) {
      this.spinElapsed += dt;
      const t = Math.min(1, this.spinElapsed / this.spinDuration);

      // Ball spins counter-clockwise opposite to rotor, then locks into winning pocket
      const finalWorldAngle = -this.rotorAngle + this.ballTargetOffset;
      const totalRevs = 6 * Math.PI * 2;
      const easedAngle = 1 - Math.pow(1 - t, 3);
      const targetUnwrapped =
        this.ballStartAngle +
        totalRevs +
        ((((finalWorldAngle - this.ballStartAngle) % (Math.PI * 2)) + Math.PI * 2) %
          (Math.PI * 2));
      this.ballAngle = THREE.MathUtils.lerp(this.ballStartAngle, targetUnwrapped, easedAngle);

      // Spiral inward from outer track (0.65) to pocket ring (0.42) during t = 0.45..0.88
      if (t < 0.45) {
        this.ballRadius = 0.65;
        this.ballHeight = FELT_Y + 0.135;
      } else if (t < 0.9) {
        const dropT = (t - 0.45) / 0.45;
        this.ballRadius = THREE.MathUtils.lerp(0.65, 0.42, dropT);
        // 3 realistic bounces over brass frets
        const bounce = Math.abs(Math.sin(dropT * Math.PI * 3.5)) * (1 - dropT) * 0.085;
        this.ballHeight = FELT_Y + 0.08 + bounce;
      } else {
        this.ballRadius = 0.42;
        this.ballHeight = FELT_Y + 0.075;
      }

      // Rhythmic ball pocket ticks as it slows
      const tickStep = Math.floor(this.ballAngle / (POCKET_ANGLE * 2));
      if (tickStep !== this.lastTickStep && t < 0.92) {
        this.lastTickStep = tickStep;
        this.audio.onBallTick?.(1 - t * 0.6);
      }

      this.ballMesh.position.set(
        WHEEL_X + Math.cos(this.ballAngle) * this.ballRadius,
        this.ballHeight,
        WHEEL_Z + Math.sin(this.ballAngle) * this.ballRadius
      );

      if (t >= 1) {
        this.spinning = false;
        const res = this.pendingResult;
        this.pendingResult = null;

        // Place glowing golden dolly on the winning number cell
        const winPos = this.numberPositions.get(res.winningNumber);
        if (winPos) {
          this.winDolly.position.set(winPos.x, FELT_Y + 0.008, winPos.z);
          this.winDolly.visible = true;
        }

        // Penguin reactions & audio
        if (res.totalPayout > 0) {
          this.croupier.triggerGesture('check');
          for (const obs of this.observers) obs.triggerGesture('win');
          this.audio.onWin?.();
        } else {
          this.croupier.triggerGesture('idle');
          for (const obs of this.observers) obs.triggerGesture('lose');
          this.audio.onLose?.();
        }

        const cb = this.onSpinComplete;
        this.onSpinComplete = null;
        cb?.(res);
      }
    } else {
      // Ball rides settled inside its pocket with the gently rotating wheel
      const settledAngle = -this.rotorAngle + this.ballTargetOffset;
      this.ballMesh.position.set(
        WHEEL_X + Math.cos(settledAngle) * this.ballRadius,
        this.ballHeight,
        WHEEL_Z + Math.sin(settledAngle) * this.ballRadius
      );
    }
  }
}
