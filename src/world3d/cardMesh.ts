import * as THREE from 'three';
import { rankToLabel, suitToSymbol } from '../poker/deck';
import { Card } from '../poker/types';

const CARD_W = 0.38;
const CARD_H = 0.008;
const CARD_D = 0.54;

const sharedCardGeo = new THREE.BoxGeometry(CARD_W, CARD_H, CARD_D);
const sharedEdgeMat = new THREE.MeshStandardMaterial({ color: 0xe2e8f0, roughness: 0.5 });

const frontTextureCache = new Map<string, THREE.CanvasTexture>();
let cachedBackTexture: THREE.CanvasTexture | null = null;

function getCardBackTexture(): THREE.CanvasTexture {
  if (cachedBackTexture) return cachedBackTexture;

  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 360;
  const ctx = canvas.getContext('2d')!;

  // Deep glacier blue card back
  const bg = ctx.createLinearGradient(0, 0, 256, 360);
  bg.addColorStop(0, '#0f3652');
  bg.addColorStop(1, '#071c2e');
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, 256, 360);

  // Outer gold trim
  ctx.strokeStyle = '#f5b841';
  ctx.lineWidth = 10;
  ctx.strokeRect(14, 14, 228, 332);

  // Inner frost lattice border
  ctx.strokeStyle = 'rgba(125, 211, 252, 0.5)';
  ctx.lineWidth = 3;
  ctx.strokeRect(26, 26, 204, 308);

  // Diagonal subtle ice pattern
  ctx.strokeStyle = 'rgba(125, 211, 252, 0.1)';
  ctx.lineWidth = 2;
  for (let i = -360; i < 360; i += 24) {
    ctx.beginPath();
    ctx.moveTo(i, 26);
    ctx.lineTo(i + 308, 334);
    ctx.stroke();
  }

  // Stylized penguin + snowflake medallion in center
  ctx.fillStyle = 'rgba(8, 24, 38, 0.85)';
  ctx.beginPath();
  ctx.arc(128, 180, 56, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = '#f5b841';
  ctx.lineWidth = 4;
  ctx.stroke();

  ctx.fillStyle = '#bae6fd';
  ctx.font = 'bold 54px sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('❄', 128, 182);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  cachedBackTexture = tex;
  return tex;
}

function getCardFrontTexture(card: Card): THREE.CanvasTexture {
  const existing = frontTextureCache.get(card.id);
  if (existing) return existing;

  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 360;
  const ctx = canvas.getContext('2d')!;

  // Crisp ivory-frost face
  const bg = ctx.createLinearGradient(0, 0, 256, 360);
  bg.addColorStop(0, '#ffffff');
  bg.addColorStop(1, '#eef5fb');
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, 256, 360);

  // Subtle inner frame
  ctx.strokeStyle = '#cbd5e1';
  ctx.lineWidth = 6;
  ctx.strokeRect(6, 6, 244, 348);

  const rank = rankToLabel(card.rank);
  const symbol = suitToSymbol(card.suit);
  const isRed = card.suit === 'hearts' || card.suit === 'diamonds';
  const color = isRed ? '#dc2626' : '#0f172a';
  ctx.fillStyle = color;

  // Top-left index
  ctx.font = 'bold 48px "JetBrains Mono", monospace';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'top';
  ctx.fillText(rank, 42, 22);
  ctx.font = '42px sans-serif';
  ctx.fillText(symbol, 42, 70);

  // Center large pip
  ctx.font = '126px sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(symbol, 128, 186);

  // Bottom-right rotated index
  ctx.save();
  ctx.translate(214, 338);
  ctx.rotate(Math.PI);
  ctx.font = 'bold 48px "JetBrains Mono", monospace';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'top';
  ctx.fillText(rank, 0, 0);
  ctx.font = '42px sans-serif';
  ctx.fillText(symbol, 0, 48);
  ctx.restore();

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  frontTextureCache.set(card.id, tex);
  return tex;
}

interface CardAnimState {
  startPos: THREE.Vector3;
  endPos: THREE.Vector3;
  startQuat: THREE.Quaternion;
  endQuat: THREE.Quaternion;
  duration: number;
  delay: number;
  elapsed: number;
  arcHeight: number;
  started: boolean;
  onStart?: () => void;
}

export class CardMesh {
  public readonly mesh: THREE.Mesh;
  public readonly card: Card;
  private readonly frontMat: THREE.MeshStandardMaterial;
  private anim: CardAnimState | null = null;

  constructor(card: Card, initialPos: THREE.Vector3, initialEuler: THREE.Euler) {
    this.card = card;

    this.frontMat = new THREE.MeshStandardMaterial({
      map: getCardFrontTexture(card),
      roughness: 0.34,
      metalness: 0.04,
      emissive: new THREE.Color(0x000000),
      emissiveIntensity: 0,
    });

    const backMat = new THREE.MeshStandardMaterial({
      map: getCardBackTexture(),
      roughness: 0.42,
      metalness: 0.12,
    });

    // BoxGeometry face order: +x, -x, +y (top/front), -y (bottom/back), +z, -z
    const materials = [
      sharedEdgeMat,
      sharedEdgeMat,
      this.frontMat,
      backMat,
      sharedEdgeMat,
      sharedEdgeMat,
    ];

    this.mesh = new THREE.Mesh(sharedCardGeo, materials);
    this.mesh.castShadow = true;
    this.mesh.receiveShadow = true;
    this.mesh.position.copy(initialPos);
    this.mesh.rotation.copy(initialEuler);
  }

  public animateTo(
    targetPos: THREE.Vector3,
    targetEuler: THREE.Euler,
    options: {
      duration?: number;
      delay?: number;
      arcHeight?: number;
      onStart?: () => void;
    } = {}
  ): void {
    const { duration = 0.42, delay = 0, arcHeight = 0.22, onStart } = options;
    const endQuat = new THREE.Quaternion().setFromEuler(targetEuler);

    this.anim = {
      startPos: this.mesh.position.clone(),
      endPos: targetPos.clone(),
      startQuat: this.mesh.quaternion.clone(),
      endQuat,
      duration: Math.max(0.05, duration),
      delay,
      elapsed: 0,
      arcHeight,
      started: false,
      onStart,
    };
  }

  public setHighlight(highlighted: boolean, dimmed = false): void {
    if (highlighted) {
      this.frontMat.emissive.setHex(0xf5b841);
      this.frontMat.emissiveIntensity = 0.35;
      this.frontMat.opacity = 1;
      this.frontMat.transparent = false;
    } else if (dimmed) {
      this.frontMat.emissive.setHex(0x000000);
      this.frontMat.emissiveIntensity = 0;
      this.frontMat.opacity = 0.55;
      this.frontMat.transparent = true;
    } else {
      this.frontMat.emissive.setHex(0x000000);
      this.frontMat.emissiveIntensity = 0;
      this.frontMat.opacity = 1;
      this.frontMat.transparent = false;
    }
  }

  public update(dt: number): void {
    if (!this.anim) return;

    this.anim.elapsed += dt;
    if (this.anim.elapsed < this.anim.delay) return;

    if (!this.anim.started) {
      this.anim.started = true;
      this.anim.startPos.copy(this.mesh.position);
      this.anim.startQuat.copy(this.mesh.quaternion);
      this.anim.onStart?.();
    }

    const t = Math.min(1, (this.anim.elapsed - this.anim.delay) / this.anim.duration);
    // Ease out cubic
    const eased = 1 - Math.pow(1 - t, 3);

    this.mesh.position.lerpVectors(this.anim.startPos, this.anim.endPos, eased);
    this.mesh.position.y += Math.sin(t * Math.PI) * this.anim.arcHeight;
    this.mesh.quaternion.slerpQuaternions(this.anim.startQuat, this.anim.endQuat, eased);

    if (t >= 1) {
      this.mesh.position.copy(this.anim.endPos);
      this.mesh.quaternion.copy(this.anim.endQuat);
      this.anim = null;
    }
  }

  public dispose(): void {
    this.frontMat.dispose();
  }
}
