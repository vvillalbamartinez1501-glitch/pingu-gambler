import * as THREE from 'three';
import { rankToLabel, suitToSymbol } from '../poker/deck';
import { Card } from '../poker/types';

export const CARD_W = 0.38;
export const CARD_H = 0.009;
export const CARD_D = 0.54;

const sharedCardGeo = new THREE.BoxGeometry(CARD_W, CARD_H, CARD_D);
const sharedEdgeMat = new THREE.MeshLambertMaterial({ color: 0xd8e0e8 });

// Subtle golden highlight frame shown around winning cards without washing out the card face
const sharedHighlightGeo = new THREE.BoxGeometry(CARD_W + 0.036, CARD_H * 0.72, CARD_D + 0.036);
const sharedHighlightMat = new THREE.MeshBasicMaterial({
  color: 0xf5b841,
  transparent: true,
  opacity: 0.9,
});

const frontTextureCache = new Map<string, THREE.CanvasTexture>();
let cachedBackTexture: THREE.CanvasTexture | null = null;

function drawRoundedRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number
): void {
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
}

function getCardBackTexture(): THREE.CanvasTexture {
  if (cachedBackTexture) return cachedBackTexture;

  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 720;
  const ctx = canvas.getContext('2d')!;

  // Deep glacier blue matte card back
  const bg = ctx.createLinearGradient(0, 0, 512, 720);
  bg.addColorStop(0, '#103a58');
  bg.addColorStop(1, '#071c2e');
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, 512, 720);

  // Outer ivory border for crisp card silhouette on dark felt
  ctx.strokeStyle = '#dbe4ee';
  ctx.lineWidth = 14;
  ctx.strokeRect(7, 7, 498, 706);

  // Gold trim
  ctx.strokeStyle = '#e5ad3b';
  ctx.lineWidth = 10;
  drawRoundedRect(ctx, 28, 28, 456, 664, 18);
  ctx.stroke();

  // Inner frost lattice border
  ctx.strokeStyle = 'rgba(125, 211, 252, 0.45)';
  ctx.lineWidth = 4;
  drawRoundedRect(ctx, 48, 48, 416, 624, 12);
  ctx.stroke();

  // Diagonal subtle ice pattern
  ctx.save();
  drawRoundedRect(ctx, 48, 48, 416, 624, 12);
  ctx.clip();
  ctx.strokeStyle = 'rgba(125, 211, 252, 0.1)';
  ctx.lineWidth = 3;
  for (let i = -720; i < 720; i += 44) {
    ctx.beginPath();
    ctx.moveTo(i, 48);
    ctx.lineTo(i + 624, 672);
    ctx.stroke();
  }
  ctx.restore();

  // Center snowflake medallion
  ctx.fillStyle = 'rgba(8, 24, 38, 0.9)';
  ctx.beginPath();
  ctx.arc(256, 360, 108, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = '#e5ad3b';
  ctx.lineWidth = 8;
  ctx.stroke();

  ctx.fillStyle = '#bae6fd';
  ctx.font = 'bold 108px sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('❄', 256, 364);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 8;
  cachedBackTexture = tex;
  return tex;
}

function getCardFrontTexture(card: Card): THREE.CanvasTexture {
  const existing = frontTextureCache.get(card.id);
  if (existing) return existing;

  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 720;
  const ctx = canvas.getContext('2d')!;

  // Matte anti-glare ivory paper tone (prevents blowout under overhead table spotlight)
  const bg = ctx.createLinearGradient(0, 0, 512, 720);
  bg.addColorStop(0, '#eef2f6');
  bg.addColorStop(1, '#e2e8f0');
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, 512, 720);

  // Crisp outer & inner border so adjacent cards separate cleanly
  ctx.strokeStyle = '#64748b';
  ctx.lineWidth = 10;
  ctx.strokeRect(5, 5, 502, 710);

  ctx.strokeStyle = '#cbd5e1';
  ctx.lineWidth = 4;
  drawRoundedRect(ctx, 20, 20, 472, 680, 18);
  ctx.stroke();

  const rank = rankToLabel(card.rank);
  const symbol = suitToSymbol(card.suit);
  const isRed = card.suit === 'hearts' || card.suit === 'diamonds';
  const color = isRed ? '#c81e1e' : '#0b1220';
  const accentBg = isRed ? 'rgba(200, 30, 30, 0.06)' : 'rgba(11, 18, 32, 0.05)';

  // Subtle center card court/pip panel for better visual anchor
  ctx.fillStyle = accentBg;
  drawRoundedRect(ctx, 96, 178, 320, 364, 24);
  ctx.fill();

  if (card.rank >= 11) {
    ctx.strokeStyle = isRed ? 'rgba(200, 30, 30, 0.28)' : 'rgba(15, 23, 42, 0.24)';
    ctx.lineWidth = 5;
    drawRoundedRect(ctx, 106, 188, 300, 344, 18);
    ctx.stroke();
  }

  ctx.fillStyle = color;

  // Large high-contrast top-left index (jumbo-index poker style for instant readability)
  const isTen = rank === '10';
  ctx.font = `900 ${isTen ? 96 : 112}px "JetBrains Mono", "Inter", sans-serif`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'top';
  ctx.fillText(rank, 84, 34);

  ctx.font = '92px sans-serif';
  ctx.fillText(symbol, 84, 138);

  // Large center pip
  ctx.font = '252px sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(symbol, 256, 372);

  // Bottom-right rotated jumbo index
  ctx.save();
  ctx.translate(428, 686);
  ctx.rotate(Math.PI);
  ctx.font = `900 ${isTen ? 96 : 112}px "JetBrains Mono", "Inter", sans-serif`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'top';
  ctx.fillText(rank, 0, 0);
  ctx.font = '92px sans-serif';
  ctx.fillText(symbol, 0, 104);
  ctx.restore();

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 8;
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
  private readonly frontMat: THREE.MeshLambertMaterial;
  private readonly backMat: THREE.MeshLambertMaterial;
  private readonly highlightFrame: THREE.Mesh;
  private anim: CardAnimState | null = null;

  constructor(
    card: Card,
    initialPos: THREE.Vector3,
    initialEuler: THREE.Euler,
    options: boolean | { castShadow?: boolean; scale?: number } = {}
  ) {
    this.card = card;
    const castShadow = typeof options === 'boolean' ? options : (options.castShadow ?? true);
    const scale = typeof options === 'boolean' ? 1 : (options.scale ?? 1);

    // MeshLambertMaterial has zero specular highlight, eliminating overhead spotlight glare
    this.frontMat = new THREE.MeshLambertMaterial({
      map: getCardFrontTexture(card),
      color: 0xe6ecf2,
      emissive: new THREE.Color(0x000000),
      emissiveIntensity: 0,
    });

    this.backMat = new THREE.MeshLambertMaterial({
      map: getCardBackTexture(),
      color: 0xf1f5f9,
    });

    // BoxGeometry face order: +x, -x, +y (top/front), -y (bottom/back), +z, -z
    const materials = [
      sharedEdgeMat,
      sharedEdgeMat,
      this.frontMat,
      this.backMat,
      sharedEdgeMat,
      sharedEdgeMat,
    ];

    this.mesh = new THREE.Mesh(sharedCardGeo, materials);
    this.mesh.castShadow = castShadow;
    this.mesh.receiveShadow = true;
    this.mesh.position.copy(initialPos);
    this.mesh.rotation.copy(initialEuler);
    if (scale !== 1) {
      this.mesh.scale.setScalar(scale);
    }

    // Golden backing frame that only appears on winning cards at showdown
    this.highlightFrame = new THREE.Mesh(sharedHighlightGeo, sharedHighlightMat);
    this.highlightFrame.position.y = -CARD_H * 0.35;
    this.highlightFrame.visible = false;
    this.mesh.add(this.highlightFrame);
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
    this.highlightFrame.visible = highlighted;
    if (highlighted) {
      this.frontMat.color.setHex(0xffffff);
      this.frontMat.emissive.setHex(0xf5b841);
      this.frontMat.emissiveIntensity = 0.12;
      this.frontMat.opacity = 1;
      this.frontMat.transparent = false;
    } else if (dimmed) {
      this.frontMat.color.setHex(0x9aa6b5);
      this.frontMat.emissive.setHex(0x000000);
      this.frontMat.emissiveIntensity = 0;
      this.frontMat.opacity = 0.72;
      this.frontMat.transparent = true;
    } else {
      this.frontMat.color.setHex(0xe6ecf2);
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
    this.backMat.dispose();
  }
}
