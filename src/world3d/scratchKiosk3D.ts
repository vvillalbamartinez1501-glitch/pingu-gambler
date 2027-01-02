import * as THREE from 'three';
import {
  SCRATCH_TIERS,
  ScratchTicket,
  ScratchTierId,
  ScratchWinTier,
} from '../scratch/scratchEngine';
import { PenguinModel } from './penguinModel';
import { ScratchCardCanvas } from './scratchCardCanvas';

export interface ScratchKioskAudioHooks {
  onScratchGrain?: (intensity: number) => void;
}

function createKioskSignTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 768;
  canvas.height = 192;
  const ctx = canvas.getContext('2d')!;

  const grad = ctx.createLinearGradient(0, 0, canvas.width, canvas.height);
  grad.addColorStop(0, '#071b2d');
  grad.addColorStop(0.5, '#0c2c44');
  grad.addColorStop(1, '#071b2d');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, canvas.width, canvas.height);

  ctx.strokeStyle = '#f5b841';
  ctx.lineWidth = 8;
  ctx.strokeRect(10, 10, canvas.width - 20, canvas.height - 20);

  ctx.strokeStyle = 'rgba(56, 189, 248, 0.55)';
  ctx.lineWidth = 2;
  ctx.strokeRect(22, 22, canvas.width - 44, canvas.height - 44);

  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = '#fef3c7';
  ctx.font = '700 58px "Cinzel", Georgia, serif';
  ctx.fillText('❄ GLACIAL SCRATCH ❄', canvas.width / 2, 78);

  ctx.fillStyle = '#7dd3fc';
  ctx.font = '700 26px "Inter", system-ui, sans-serif';
  ctx.fillText('BOLETOS RASCA Y GANA · PREMIOS AL INSTANTE', canvas.width / 2, 138);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function createMiniTicketTexture(label: string, price: number, bg: string, accent: string): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 192;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, 256, 192);
  ctx.strokeStyle = accent;
  ctx.lineWidth = 10;
  ctx.strokeRect(8, 8, 240, 176);

  // Silver foil strip
  ctx.fillStyle = '#cbd5e1';
  ctx.fillRect(28, 72, 200, 74);

  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = '#f8fafc';
  ctx.font = '700 28px "Cinzel", Georgia, serif';
  ctx.fillText(label.toUpperCase(), 128, 42);

  ctx.fillStyle = '#1e293b';
  ctx.font = '700 22px "Inter", sans-serif';
  ctx.fillText('❄ RASCA ❄', 128, 109);

  ctx.fillStyle = '#f5b841';
  ctx.font = '700 24px "JetBrains Mono", monospace';
  ctx.fillText(`🐟 ${price}`, 128, 166);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/**
 * Interactive 3D Glacial Scratch Kiosk with:
 * - Carved ice & brass ticket counter + glowing marquee + 3-tier ticket display rack
 * - Animated Chibi Vinyl vendor penguin with visor & win/loss reactions + golden flash burst
 * - High-DPI tilted 3D scratchable ticket card with UV raycasting
 * - 3D gold penguin coin following the cursor & 3D ice/silver shaving particles
 */
export class ScratchKiosk3D {
  public readonly group = new THREE.Group();
  public readonly ticketHitMesh: THREE.Mesh;
  public readonly cardCanvas: ScratchCardCanvas;

  private readonly audioHooks: ScratchKioskAudioHooks;
  private readonly vendor: PenguinModel;
  private readonly winHaloMesh: THREE.Mesh;
  private readonly coinGroup = new THREE.Group();
  private readonly tierDisplayMeshes = new Map<ScratchTierId, THREE.Mesh>();
  private readonly cardGroup = new THREE.Group();

  private coinHovering = false;
  private coinPressing = false;
  private coinTargetLocal = new THREE.Vector3(0, 0, 0.05);
  private coinCurrentLocal = new THREE.Vector3(0, 0, 0.05);
  private cardPopTimer = 0;
  private winFlashTimer = 0;
  private selectedTier: ScratchTierId = 'copo';

  // Local coordinates for perpendicular frontal camera & player stand position
  // Card center is at (0, 1.74, 0.24) upright (rotation = 0); camera shares Y=1.67
  // for strictly parallel framing with safe clearance above the bottom HUD dock.
  private readonly localCamPos = new THREE.Vector3(0, 1.67, 1.76);
  private readonly localCamLook = new THREE.Vector3(0, 1.67, 0.24);
  private readonly localStandPos = new THREE.Vector3(0, 0, 2.55);

  constructor(audioHooks: ScratchKioskAudioHooks = {}) {
    this.audioHooks = audioHooks;
    this.cardCanvas = new ScratchCardCanvas();

    const matWood = new THREE.MeshStandardMaterial({
      color: 0x132638,
      roughness: 0.45,
      metalness: 0.2,
    });
    const matFrost = new THREE.MeshStandardMaterial({
      color: 0x7dd3fc,
      roughness: 0.2,
      metalness: 0.15,
      emissive: 0x0c4a6e,
      emissiveIntensity: 0.32,
    });
    const matBrass = new THREE.MeshStandardMaterial({
      color: 0xe5b14a,
      roughness: 0.25,
      metalness: 0.85,
    });
    const matVelvet = new THREE.MeshStandardMaterial({
      color: 0x0b2234,
      roughness: 0.8,
      metalness: 0.05,
    });
    const matNeon = new THREE.MeshBasicMaterial({ color: 0x38bdf8 });

    // ===== 1. Counter Body & Frosted Countertop =====
    const counterBody = new THREE.Mesh(new THREE.BoxGeometry(3.2, 1.04, 1.24), matWood);
    counterBody.position.set(0, 0.52, 0);
    counterBody.castShadow = true;
    counterBody.receiveShadow = true;
    this.group.add(counterBody);

    // Front decorative brass trim & neon strip
    const frontTrim = new THREE.Mesh(new THREE.BoxGeometry(3.26, 0.07, 0.06), matBrass);
    frontTrim.position.set(0, 0.98, 0.62);
    this.group.add(frontTrim);

    const frontNeon = new THREE.Mesh(new THREE.BoxGeometry(2.96, 0.045, 0.04), matNeon);
    frontNeon.position.set(0, 0.18, 0.63);
    this.group.add(frontNeon);

    const counterTop = new THREE.Mesh(new THREE.BoxGeometry(3.42, 0.1, 1.42), matFrost);
    counterTop.position.set(0, 1.09, 0.04);
    counterTop.receiveShadow = true;
    this.group.add(counterTop);

    // ===== 2. Canopy Pillars & Glowing "GLACIAL SCRATCH" Marquee =====
    for (const px of [-1.46, 1.46]) {
      const pillar = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.065, 1.82, 12), matBrass);
      pillar.position.set(px, 2.02, -0.32);
      this.group.add(pillar);
    }

    const marqueeFrame = new THREE.Mesh(new THREE.BoxGeometry(3.22, 0.62, 0.24), matWood);
    marqueeFrame.position.set(0, 2.86, -0.32);
    this.group.add(marqueeFrame);

    const marqueeTrimTop = new THREE.Mesh(new THREE.BoxGeometry(3.3, 0.06, 0.28), matBrass);
    marqueeTrimTop.position.set(0, 3.18, -0.32);
    this.group.add(marqueeTrimTop);

    const signPlane = new THREE.Mesh(
      new THREE.PlaneGeometry(3.04, 0.52),
      new THREE.MeshBasicMaterial({ map: createKioskSignTexture() })
    );
    signPlane.position.set(0, 2.86, -0.19);
    this.group.add(signPlane);

    // ===== 3. 3-Tier Ticket Display Rack (Left side of counter, clear of hero card) =====
    const rackGroup = new THREE.Group();
    rackGroup.position.set(-1.18, 1.14, -0.08);
    rackGroup.rotation.y = 0.22;

    const rackBase = new THREE.Mesh(new THREE.BoxGeometry(0.86, 0.06, 0.44), matVelvet);
    rackBase.position.y = 0.03;
    rackGroup.add(rackBase);

    const rackBack = new THREE.Mesh(new THREE.BoxGeometry(0.86, 0.42, 0.05), matBrass);
    rackBack.position.set(0, 0.22, -0.18);
    rackBack.rotation.x = -0.25;
    rackGroup.add(rackBack);

    const tierBgColors: Record<ScratchTierId, string> = {
      copo: '#0c2c47',
      iceberg: '#09343a',
      rey: '#3b2407',
    };
    SCRATCH_TIERS.forEach((tier, idx) => {
      const tex = createMiniTicketTexture(
        tier.shortName,
        tier.price,
        tierBgColors[tier.id],
        tier.accentColor
      );
      const stack = new THREE.Mesh(
        new THREE.BoxGeometry(0.24, 0.3, 0.045),
        [
          matBrass,
          matBrass,
          matBrass,
          matBrass,
          new THREE.MeshStandardMaterial({ map: tex, roughness: 0.35, metalness: 0.15 }),
          matWood,
        ]
      );
      stack.position.set(-0.27 + idx * 0.27, 0.2, -0.04);
      stack.rotation.x = -0.3;
      rackGroup.add(stack);
      this.tierDisplayMeshes.set(tier.id, stack);
    });
    this.group.add(rackGroup);

    // ===== 4. Chibi Vinyl Vendor Penguin behind the counter =====
    this.vendor = new PenguinModel('dealer', 0.4, 1.05, false);
    this.vendor.group.position.set(0.82, 0.36, -0.78);
    this.vendor.group.rotation.y = -0.18;
    this.group.add(this.vendor.group);

    // Golden celebration halo behind vendor penguin (flashes on big/jackpot wins)
    this.winHaloMesh = new THREE.Mesh(
      new THREE.RingGeometry(0.45, 0.72, 32),
      new THREE.MeshBasicMaterial({
        color: 0xfde047,
        transparent: true,
        opacity: 0,
        side: THREE.DoubleSide,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      })
    );
    this.winHaloMesh.position.set(0.82, 1.56, -0.95);
    this.group.add(this.winHaloMesh);

    // ===== 5. Hero Upright 3D Scratch Ticket on Brass Pedestal Easel =====
    // Placed upright (parallel to frontal camera plane) and raised cleanly above
    // counterTop (y=1.14) so the bottom row never clips into the counter.
    const easelFoot = new THREE.Mesh(new THREE.BoxGeometry(0.62, 0.05, 0.22), matBrass);
    easelFoot.position.set(0, 1.165, 0.22);
    this.group.add(easelFoot);

    const easelStem = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.12, 0.08), matBrass);
    easelStem.position.set(0, 1.22, 0.21);
    this.group.add(easelStem);

    this.cardGroup.position.set(0, 1.74, 0.24);
    this.cardGroup.rotation.set(0, 0, 0);
    this.group.add(this.cardGroup);

    // Velvet/brass backing tray behind the ticket
    const easel = new THREE.Mesh(new THREE.BoxGeometry(1.34, 1.02, 0.03), matBrass);
    easel.position.set(0, 0, -0.02);
    this.cardGroup.add(easel);

    const cardMat = new THREE.MeshStandardMaterial({
      map: this.cardCanvas.texture,
      roughness: 0.32,
      metalness: 0.12,
      emissive: 0xffffff,
      emissiveMap: this.cardCanvas.texture,
      emissiveIntensity: 0.22,
    });
    this.ticketHitMesh = new THREE.Mesh(new THREE.PlaneGeometry(1.28, 0.96), cardMat);
    this.ticketHitMesh.position.set(0, 0, 0.002);
    this.cardGroup.add(this.ticketHitMesh);

    // ===== 6. 3D Gold Penguin Scratching Coin =====
    const coinDisc = new THREE.Mesh(
      new THREE.CylinderGeometry(0.056, 0.056, 0.012, 24),
      new THREE.MeshStandardMaterial({
        color: 0xf5b841,
        roughness: 0.2,
        metalness: 0.9,
        emissive: 0x78350f,
        emissiveIntensity: 0.22,
      })
    );
    coinDisc.rotation.x = Math.PI / 2;
    const coinRim = new THREE.Mesh(
      new THREE.TorusGeometry(0.056, 0.007, 8, 24),
      new THREE.MeshStandardMaterial({
        color: 0xfef08a,
        roughness: 0.18,
        metalness: 0.92,
      })
    );
    this.coinGroup.add(coinDisc, coinRim);
    this.coinGroup.visible = false;
    this.cardGroup.add(this.coinGroup);
  }

  public getCameraWorld(): { pos: THREE.Vector3; lookAt: THREE.Vector3 } {
    this.group.updateMatrixWorld(true);
    return {
      pos: this.localCamPos.clone().applyMatrix4(this.group.matrixWorld),
      lookAt: this.localCamLook.clone().applyMatrix4(this.group.matrixWorld),
    };
  }

  public getStandPosWorld(): { pos: THREE.Vector3; facingYaw: number; cameraYaw: number } {
    this.group.updateMatrixWorld(true);
    const pos = this.localStandPos.clone().applyMatrix4(this.group.matrixWorld);
    const rotY = this.group.rotation.y;
    // Player stands facing toward the kiosk (-localZ)
    return {
      pos,
      facingYaw: rotY + Math.PI,
      cameraYaw: rotY,
    };
  }

  public setSelectedTierPreview(tierId: ScratchTierId): void {
    this.selectedTier = tierId;
    if (!this.cardCanvas.hasActiveTicket()) {
      this.cardCanvas.showPreview(tierId);
    }
  }

  public loadPurchasedTicket(ticket: ScratchTicket): void {
    this.selectedTier = ticket.tierId;
    this.cardCanvas.loadTicket(ticket);
    this.cardPopTimer = 0.28;
    this.vendor.triggerGesture('bet');
  }

  public triggerAutoReveal(): void {
    this.cardCanvas.startAutoReveal();
    this.coinPressing = false;
  }

  public triggerVendorReaction(winTier: ScratchWinTier): void {
    if (winTier === 'jackpot' || winTier === 'big') {
      this.vendor.triggerGesture('win');
      this.winFlashTimer = winTier === 'jackpot' ? 2.4 : 1.5;
    } else if (winTier === 'small') {
      this.vendor.triggerGesture('check');
    } else {
      this.vendor.triggerGesture('lose');
    }
  }

  /** Updates 3D coin hover position & optionally scratches foil when pressing */
  public handleCardPointer(
    uv: THREE.Vector2 | null,
    isPressing: boolean,
    isDragContinue: boolean
  ): { progress: number; inScratchZone: boolean } {
    if (!uv || !this.cardCanvas.hasActiveTicket() || this.cardCanvas.isRevealed()) {
      this.coinHovering = false;
      this.coinPressing = false;
      this.cardCanvas.resetStroke();
      return { progress: this.cardCanvas.getProgress(), inScratchZone: false };
    }

    const localX = (uv.x - 0.5) * 1.28;
    const localY = (uv.y - 0.5) * 0.96;
    const wasHovering = this.coinHovering;
    this.coinHovering = true;
    this.coinPressing = isPressing;
    // Keep coin tight to the card surface (z=0.010..0.018) so perspective never offsets it from the scratch point
    this.coinTargetLocal.set(localX, localY, isPressing ? 0.01 : 0.018);
    if (!wasHovering) {
      this.coinCurrentLocal.copy(this.coinTargetLocal);
    }

    if (!isPressing) {
      this.cardCanvas.resetStroke();
      return { progress: this.cardCanvas.getProgress(), inScratchZone: true };
    }

    const res = this.cardCanvas.scratchAtUv(uv.x, uv.y, isDragContinue);
    if (res.scratchedNewCells > 0) {
      const intensity = Math.min(1.2, 0.45 + res.scratchedNewCells * 0.14);
      this.audioHooks.onScratchGrain?.(intensity);
    }

    return { progress: res.progress, inScratchZone: res.inScratchZone };
  }

  public clearPointer(): void {
    this.coinHovering = false;
    this.coinPressing = false;
    this.cardCanvas.resetStroke();
  }

  public update(elapsed: number, dt: number): void {
    this.cardCanvas.update(dt);
    this.vendor.update(elapsed, dt);

    // Subtle pop-in bounce when a freshly purchased ticket appears on the easel
    if (this.cardPopTimer > 0) {
      this.cardPopTimer = Math.max(0, this.cardPopTimer - dt);
      const t = 1 - this.cardPopTimer / 0.28;
      const scale = 0.88 + 0.12 * Math.sin(t * Math.PI * 0.5) + Math.sin(t * Math.PI) * 0.04;
      this.cardGroup.scale.setScalar(scale);
    } else {
      this.cardGroup.scale.setScalar(1);
    }

    // Highlight selected tier stack on the display rack
    for (const [tierId, mesh] of this.tierDisplayMeshes.entries()) {
      const targetY = tierId === this.selectedTier ? 0.24 + Math.sin(elapsed * 3.2) * 0.015 : 0.2;
      mesh.position.y += (targetY - mesh.position.y) * Math.min(1, dt * 8);
    }

    // Golden halo flash around vendor on Big Win / Jackpot
    if (this.winFlashTimer > 0) {
      this.winFlashTimer = Math.max(0, this.winFlashTimer - dt);
      const mat = this.winHaloMesh.material as THREE.MeshBasicMaterial;
      const pulse = 0.55 + 0.45 * Math.sin(elapsed * 14);
      mat.opacity = Math.min(1, this.winFlashTimer) * 0.72 * pulse;
      const s = 1 + (1 - Math.min(1, this.winFlashTimer / 1.5)) * 0.45 + pulse * 0.08;
      this.winHaloMesh.scale.setScalar(s);
    } else {
      (this.winHaloMesh.material as THREE.MeshBasicMaterial).opacity = 0;
    }

    // 1:1 3D coin tracking & subtle scraping tilt aligned with exact UV scratch point
    this.coinGroup.visible = this.coinHovering;
    if (this.coinHovering) {
      const alpha = 1 - Math.exp(-dt * 32);
      this.coinCurrentLocal.x = this.coinTargetLocal.x;
      this.coinCurrentLocal.y = this.coinTargetLocal.y;
      this.coinCurrentLocal.z += (this.coinTargetLocal.z - this.coinCurrentLocal.z) * alpha;
      this.coinGroup.position.copy(this.coinCurrentLocal);
      const targetTiltX = this.coinPressing ? 0.28 : 0.1;
      const targetTiltZ = this.coinPressing ? -0.14 + Math.sin(elapsed * 42) * 0.04 : -0.06;
      this.coinGroup.rotation.x += (targetTiltX - this.coinGroup.rotation.x) * alpha;
      this.coinGroup.rotation.z += (targetTiltZ - this.coinGroup.rotation.z) * alpha;
    }
  }
}
