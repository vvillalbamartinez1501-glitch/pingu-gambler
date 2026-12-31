import * as THREE from 'three';

const CHIP_RADIUS = 0.088;
const CHIP_HEIGHT = 0.024;
const sharedChipGeo = new THREE.CylinderGeometry(CHIP_RADIUS, CHIP_RADIUS, CHIP_HEIGHT, 16);

interface ChipDenom {
  value: number;
  color: number;
  stripe: string;
}

const DENOMINATIONS: ChipDenom[] = [
  { value: 500, color: 0xf5b841, stripe: '#fffbeb' }, // Amber Gold
  { value: 100, color: 0x10b981, stripe: '#d1fae5' }, // Glacial Emerald
  { value: 25, color: 0x38bdf8, stripe: '#e0f2fe' },  // Ice Cyan
  { value: 10, color: 0xe2e8f0, stripe: '#0f2940' },  // Frost White
];

const chipMatCache = new Map<number, THREE.MeshStandardMaterial>();

function getChipMaterial(denom: ChipDenom): THREE.MeshStandardMaterial {
  const cached = chipMatCache.get(denom.value);
  if (cached) return cached;

  const canvas = document.createElement('canvas');
  canvas.width = 128;
  canvas.height = 32;
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = `#${denom.color.toString(16).padStart(6, '0')}`;
  ctx.fillRect(0, 0, 128, 32);

  ctx.fillStyle = denom.stripe;
  for (let x = 0; x < 128; x += 24) {
    ctx.fillRect(x, 0, 8, 32);
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;

  const mat = new THREE.MeshStandardMaterial({
    map: tex,
    roughness: 0.28,
    metalness: 0.35,
  });
  chipMatCache.set(denom.value, mat);
  return mat;
}

function breakdownChips(amount: number, maxVisualChips = 28): ChipDenom[] {
  if (amount <= 0) return [];
  const result: ChipDenom[] = [];
  let rem = Math.floor(amount);

  for (const d of DENOMINATIONS) {
    const count = Math.min(8, Math.floor(rem / d.value));
    for (let i = 0; i < count && result.length < maxVisualChips; i++) {
      result.push(d);
    }
    rem -= count * d.value;
  }

  if (result.length === 0 && amount > 0) {
    result.push(DENOMINATIONS[DENOMINATIONS.length - 1]);
  }
  return result;
}

export class ChipStack3D {
  public readonly group = new THREE.Group();
  private lastAmount = -1;
  private readonly maxPerColumn: number;

  constructor(position: THREE.Vector3, maxPerColumn = 8) {
    this.group.position.copy(position);
    this.maxPerColumn = maxPerColumn;
  }

  public setAmount(amount: number): void {
    const rounded = Math.max(0, Math.floor(amount));
    if (rounded === this.lastAmount) return;
    this.lastAmount = rounded;

    while (this.group.children.length > 0) {
      this.group.remove(this.group.children[0]);
    }

    const chips = breakdownChips(rounded, this.maxPerColumn * 4);
    const colOffsets: Array<[number, number]> = [
      [0, 0],
      [0.19, 0.04],
      [-0.19, 0.05],
      [0.05, -0.19],
    ];

    chips.forEach((denom, idx) => {
      const col = Math.floor(idx / this.maxPerColumn) % colOffsets.length;
      const row = idx % this.maxPerColumn;
      const [ox, oz] = colOffsets[col];

      const mesh = new THREE.Mesh(sharedChipGeo, getChipMaterial(denom));
      mesh.position.set(
        ox + Math.sin(idx * 2.1) * 0.006,
        row * (CHIP_HEIGHT + 0.002) + CHIP_HEIGHT / 2,
        oz + Math.cos(idx * 1.7) * 0.006
      );
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      this.group.add(mesh);
    });
  }
}

interface FlyingChip {
  group: THREE.Group;
  startPos: THREE.Vector3;
  endPos: THREE.Vector3;
  elapsed: number;
  duration: number;
  onLand?: () => void;
}

export class ChipFlightManager {
  public readonly group = new THREE.Group();
  private readonly flights: FlyingChip[] = [];

  public spawnBetSlide(
    fromPos: THREE.Vector3,
    toPos: THREE.Vector3,
    amount: number,
    onLand?: () => void
  ): void {
    const chips = breakdownChips(amount, 5);
    const stack = new THREE.Group();

    chips.forEach((denom, idx) => {
      const mesh = new THREE.Mesh(sharedChipGeo, getChipMaterial(denom));
      mesh.position.y = idx * (CHIP_HEIGHT + 0.002) + CHIP_HEIGHT / 2;
      mesh.castShadow = true;
      stack.add(mesh);
    });

    stack.position.copy(fromPos);
    this.group.add(stack);

    this.flights.push({
      group: stack,
      startPos: fromPos.clone(),
      endPos: toPos.clone(),
      elapsed: 0,
      duration: 0.42,
      onLand,
    });
  }

  public update(dt: number): void {
    for (let i = this.flights.length - 1; i >= 0; i--) {
      const f = this.flights[i];
      f.elapsed += dt;
      const t = Math.min(1, f.elapsed / f.duration);
      const eased = 1 - Math.pow(1 - t, 3);

      f.group.position.lerpVectors(f.startPos, f.endPos, eased);
      f.group.position.y += Math.sin(t * Math.PI) * 0.14;

      if (t >= 1) {
        this.group.remove(f.group);
        this.flights.splice(i, 1);
        f.onLand?.();
      }
    }
  }
}
