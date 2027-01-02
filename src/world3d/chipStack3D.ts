import * as THREE from 'three';

const CHIP_RADIUS = 0.088;
const CHIP_HEIGHT = 0.025;
const sharedChipGeo = new THREE.CylinderGeometry(CHIP_RADIUS, CHIP_RADIUS, CHIP_HEIGHT, 20);

export interface ChipDenom {
  value: number;
  label: string;
  color: number;
  hex: string;
  stripe: string;
  textColor: string;
}

export const DENOMINATIONS: ChipDenom[] = [
  { value: 1000, label: '1K', color: 0x7c3aed, hex: '#7c3aed', stripe: '#f5d0fe', textColor: '#faf5ff' }, // Royal Violet
  { value: 500, label: '500', color: 0xd97706, hex: '#d97706', stripe: '#fef3c7', textColor: '#fffbeb' }, // Amber Gold
  { value: 100, label: '100', color: 0x059669, hex: '#059669', stripe: '#d1fae5', textColor: '#ecfdf5' }, // Glacial Emerald
  { value: 50, label: '50', color: 0xc026d3, hex: '#c026d3', stripe: '#fae8ff', textColor: '#ffffff' },   // Arctic Orchid
  { value: 25, label: '25', color: 0x0284c7, hex: '#0284c7', stripe: '#e0f2fe', textColor: '#f0f9ff' },   // Ice Cyan
  { value: 10, label: '10', color: 0xdbe4ee, hex: '#dbe4ee', stripe: '#1e3a5f', textColor: '#0f172a' },   // Frost White
  { value: 5, label: '5', color: 0xdc2626, hex: '#dc2626', stripe: '#fee2e2', textColor: '#fef2f2' },     // Ruby Red
  { value: 1, label: '1', color: 0xe2e8f0, hex: '#e2e8f0', stripe: '#334155', textColor: '#0f172a' },     // Ice Slate
];

const chipMatCache = new Map<number, THREE.MeshStandardMaterial[]>();

function getChipMaterials(denom: ChipDenom): THREE.MeshStandardMaterial[] {
  const cached = chipMatCache.get(denom.value);
  if (cached) return cached;

  // 1. Side striped edge texture
  const sideCanvas = document.createElement('canvas');
  sideCanvas.width = 128;
  sideCanvas.height = 32;
  const sctx = sideCanvas.getContext('2d')!;
  sctx.fillStyle = denom.hex;
  sctx.fillRect(0, 0, 128, 32);

  sctx.fillStyle = denom.stripe;
  for (let x = 0; x < 128; x += 24) {
    sctx.fillRect(x, 0, 8, 32);
  }

  const sideTex = new THREE.CanvasTexture(sideCanvas);
  sideTex.colorSpace = THREE.SRGBColorSpace;
  sideTex.wrapS = THREE.RepeatWrapping;

  // 2. Top/bottom casino inlay face texture with denomination value
  const topCanvas = document.createElement('canvas');
  topCanvas.width = 128;
  topCanvas.height = 128;
  const tctx = topCanvas.getContext('2d')!;

  tctx.fillStyle = denom.hex;
  tctx.fillRect(0, 0, 128, 128);

  // Outer dashed stripe segments around rim
  tctx.save();
  tctx.translate(64, 64);
  tctx.fillStyle = denom.stripe;
  for (let i = 0; i < 6; i++) {
    tctx.rotate(Math.PI / 3);
    tctx.fillRect(-7, -64, 14, 18);
  }
  tctx.restore();

  // Inner ring
  tctx.strokeStyle = denom.stripe;
  tctx.lineWidth = 4;
  tctx.beginPath();
  tctx.arc(64, 64, 42, 0, Math.PI * 2);
  tctx.stroke();

  // Center medallion
  tctx.fillStyle = denom.value === 10 || denom.value === 1 ? '#f1f5f9' : 'rgba(8, 18, 30, 0.42)';
  tctx.beginPath();
  tctx.arc(64, 64, 34, 0, Math.PI * 2);
  tctx.fill();

  tctx.fillStyle = denom.textColor;
  tctx.font = `900 ${denom.label.length >= 3 ? 28 : 34}px "JetBrains Mono", sans-serif`;
  tctx.textAlign = 'center';
  tctx.textBaseline = 'middle';
  tctx.fillText(denom.label, 64, 66);

  const topTex = new THREE.CanvasTexture(topCanvas);
  topTex.colorSpace = THREE.SRGBColorSpace;
  topTex.anisotropy = 4;

  // Clay-composite matte/satin finish (avoids harsh metallic glare)
  const sideMat = new THREE.MeshStandardMaterial({
    map: sideTex,
    roughness: 0.65,
    metalness: 0.14,
  });
  const topMat = new THREE.MeshStandardMaterial({
    map: topTex,
    roughness: 0.72,
    metalness: 0.1,
  });

  const mats = [sideMat, topMat, topMat];
  chipMatCache.set(denom.value, mats);
  return mats;
}

/**
 * Splits a denomination into exact lower-value denominations summing to the same value.
 */
function splitDenomination(denom: ChipDenom): ChipDenom[] | null {
  const byVal = (v: number) => DENOMINATIONS.find((d) => d.value === v)!;
  switch (denom.value) {
    case 1000:
      return [byVal(500), byVal(500)];
    case 500:
      return [byVal(100), byVal(100), byVal(100), byVal(100), byVal(100)];
    case 100:
      return [byVal(50), byVal(50)];
    case 50:
      return [byVal(25), byVal(25)];
    case 25:
      return [byVal(10), byVal(10), byVal(5)];
    case 10:
      return [byVal(5), byVal(5)];
    default:
      return null;
  }
}

/**
 * Returns a monotonic target visual chip count so larger bets ALWAYS look taller/richer
 * than smaller bets (e.g., 500 never renders as fewer chips than 40).
 */
function getTargetVisualChipCount(amount: number, maxVisualChips: number): number {
  if (amount <= 0) return 0;
  if (amount <= 10) return 1;
  if (amount <= 20) return 2;
  if (amount <= 35) return 3;
  // Smooth monotonic curve: 50 -> ~5, 100 -> ~7, 250 -> ~11, 500 -> ~15, 1000 -> ~20, 2500 -> ~28
  const desired = Math.round(2.6 + Math.pow(amount, 0.38) * 1.15);
  return Math.min(maxVisualChips, Math.max(2, desired));
}

export interface BreakdownChipsOptions {
  /**
   * When true (e.g. roulette spots), keeps the clean greedy denomination breakdown
   * without artificially splitting high chips into taller stacks.
   */
  compact?: boolean;
}

/**
 * Converts a chip amount into a visually representative array of casino chips.
 * Preserves exact denomination sum while ensuring larger amounts render with
 * proportionally more chips and higher-tier colors (or clean greedy stacks in compact mode).
 */
export function breakdownChips(
  amount: number,
  maxVisualChips = 36,
  options: BreakdownChipsOptions = {}
): ChipDenom[] {
  if (amount <= 0) return [];
  const rounded = Math.floor(amount);
  const result: ChipDenom[] = [];
  let rem = rounded;

  // 1. Greedy exact breakdown from highest to lowest denomination
  for (const d of DENOMINATIONS) {
    const count = Math.floor(rem / d.value);
    if (count > 0) {
      const toPush = Math.min(count, maxVisualChips - result.length);
      for (let i = 0; i < toPush; i++) {
        result.push(d);
      }
      rem -= toPush * d.value;
    }
    if (result.length >= maxVisualChips) break;
  }

  // Fallback safeguard for any positive amount
  if (result.length === 0 && rounded > 0) {
    result.push(DENOMINATIONS[DENOMINATIONS.length - 1]);
  }

  if (options.compact) {
    result.sort((a, b) => b.value - a.value);
    return result;
  }

  // 2. Expand/split chips when greedy count is too sparse for the bet size
  // (e.g., 100 as 1 chip -> split so 100 looks clearly larger than 40)
  const targetCount = getTargetVisualChipCount(rounded, maxVisualChips);
  let safety = 0;
  while (result.length < targetCount && safety < 24) {
    safety++;
    // Pick the lowest splittable denomination first, OR split a high chip if we have multiple
    // or if splitting it won't exceed maxVisualChips.
    let splitIdx = -1;
    // Prefer splitting chips where we have >= 2 of that denomination so we keep the high-tier color visible
    const counts = new Map<number, number>();
    for (const c of result) counts.set(c.value, (counts.get(c.value) ?? 0) + 1);

    for (let i = result.length - 1; i >= 0; i--) {
      const c = result[i];
      const replacement = splitDenomination(c);
      if (!replacement) continue;
      if (result.length - 1 + replacement.length > maxVisualChips) continue;
      if ((counts.get(c.value) ?? 0) >= 2 || c.value <= 100) {
        splitIdx = i;
        break;
      }
    }

    // Fallback: split the smallest splittable chip that fits
    if (splitIdx === -1) {
      for (let i = result.length - 1; i >= 0; i--) {
        const replacement = splitDenomination(result[i]);
        if (replacement && result.length - 1 + replacement.length <= maxVisualChips) {
          splitIdx = i;
          break;
        }
      }
    }

    if (splitIdx === -1) break;
    const replacement = splitDenomination(result[splitIdx])!;
    result.splice(splitIdx, 1, ...replacement);
  }

  // Sort highest denomination first so stacks organize cleanly by value tier
  result.sort((a, b) => b.value - a.value);
  return result;
}

function createAmountBadgeTexture(text: string, isAllIn = false): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 84;
  const ctx = canvas.getContext('2d')!;

  const r = 34;
  const x = 10;
  const y = 10;
  const w = 236;
  const h = 64;

  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.lineTo(x + w - r, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + r);
  ctx.lineTo(x + w, y + h - r);
  ctx.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
  ctx.lineTo(x + r, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - r);
  ctx.lineTo(x, y + r);
  ctx.quadraticCurveTo(x, y, x + r, y);
  ctx.closePath();

  ctx.fillStyle = isAllIn ? 'rgba(153, 27, 27, 0.94)' : 'rgba(6, 18, 30, 0.92)';
  ctx.fill();
  ctx.strokeStyle = isAllIn ? '#fca5a5' : '#f5b841';
  ctx.lineWidth = 5;
  ctx.stroke();

  ctx.fillStyle = isAllIn ? '#fef2f2' : '#fde68a';
  ctx.font = 'bold 34px "JetBrains Mono", "Inter", sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(text, 128, 44);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export interface ChipStackOptions {
  maxColumns?: number;
  showLabel?: boolean;
  labelPrefix?: string;
  compact?: boolean;
}

const COLUMN_OFFSETS: Array<[number, number]> = [
  [0, 0],
  [0.19, 0.04],
  [-0.19, 0.05],
  [0.05, -0.19],
  [-0.14, -0.16],
  [0.2, -0.15],
];

export class ChipStack3D {
  public readonly group = new THREE.Group();
  private readonly chipsGroup = new THREE.Group();
  private labelSprite: THREE.Sprite | null = null;
  private labelTexture: THREE.CanvasTexture | null = null;
  private lastAmount = -1;
  private lastAllIn = false;
  private readonly maxPerColumn: number;
  private readonly maxColumns: number;
  private readonly showLabel: boolean;
  private readonly labelPrefix: string;
  private readonly compact: boolean;

  constructor(
    position: THREE.Vector3,
    maxPerColumn = 8,
    options: ChipStackOptions = {}
  ) {
    this.group.position.copy(position);
    this.maxPerColumn = maxPerColumn;
    this.maxColumns = Math.min(COLUMN_OFFSETS.length, options.maxColumns ?? 4);
    this.showLabel = options.showLabel ?? false;
    this.labelPrefix = options.labelPrefix ?? '';
    this.compact = options.compact ?? false;
    this.group.add(this.chipsGroup);
  }

  public setAmount(amount: number, isAllIn = false): void {
    const rounded = Math.max(0, Math.floor(amount));
    if (rounded === this.lastAmount && isAllIn === this.lastAllIn) return;
    this.lastAmount = rounded;
    this.lastAllIn = isAllIn;

    while (this.chipsGroup.children.length > 0) {
      this.chipsGroup.remove(this.chipsGroup.children[0]);
    }

    if (rounded <= 0) {
      if (this.labelSprite) {
        this.labelSprite.visible = false;
      }
      return;
    }

    const maxVisualChips = this.maxPerColumn * this.maxColumns;
    const chips = breakdownChips(rounded, maxVisualChips, { compact: this.compact });

    // Organize neatly into columns: group by denomination tier where possible,
    // spilling into next column when a column reaches maxPerColumn.
    let col = 0;
    let row = 0;
    let maxHeight = 0;

    chips.forEach((denom, idx) => {
      if (row >= this.maxPerColumn) {
        col = (col + 1) % this.maxColumns;
        row = 0;
      }

      const [ox, oz] = COLUMN_OFFSETS[col];
      const y = row * (CHIP_HEIGHT + 0.0018) + CHIP_HEIGHT / 2;
      maxHeight = Math.max(maxHeight, y + CHIP_HEIGHT / 2);

      const mesh = new THREE.Mesh(sharedChipGeo, getChipMaterials(denom));
      mesh.position.set(
        ox + Math.sin(idx * 2.1) * 0.005,
        y,
        oz + Math.cos(idx * 1.7) * 0.005
      );
      mesh.rotation.y = (idx * 0.55) % (Math.PI * 2);
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      this.chipsGroup.add(mesh);

      row++;
    });

    if (this.showLabel) {
      const formatted = rounded.toLocaleString('es-ES');
      const text = isAllIn ? `ALL-IN ${formatted}` : `${this.labelPrefix}${formatted}`;
      if (this.labelTexture) {
        this.labelTexture.dispose();
      }
      this.labelTexture = createAmountBadgeTexture(text, isAllIn);

      if (!this.labelSprite) {
        const mat = new THREE.SpriteMaterial({
          map: this.labelTexture,
          transparent: true,
          depthTest: false,
        });
        this.labelSprite = new THREE.Sprite(mat);
        this.labelSprite.renderOrder = 20;
        this.group.add(this.labelSprite);
      } else {
        (this.labelSprite.material as THREE.SpriteMaterial).map = this.labelTexture;
        (this.labelSprite.material as THREE.SpriteMaterial).needsUpdate = true;
      }

      this.labelSprite.visible = true;
      this.labelSprite.scale.set(isAllIn ? 0.58 : 0.44, 0.145, 1);
      this.labelSprite.position.set(0, maxHeight + 0.13, 0);
    }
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
    const chips = breakdownChips(amount, 10);
    const stack = new THREE.Group();

    chips.forEach((denom, idx) => {
      const mesh = new THREE.Mesh(sharedChipGeo, getChipMaterials(denom));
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
      duration: 0.38,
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
