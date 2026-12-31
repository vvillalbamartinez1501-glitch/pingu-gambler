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

interface ShavingParticle {
  active: boolean;
  pos: THREE.Vector3;
  vel: THREE.Vector3;
  rot: THREE.Euler;
  rotVel: THREE.Vector3;
  life: number;
  maxLife: number;
  scale: number;
  isGold: boolean;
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

  // Instanced shaving & celebration particles (single draw call!)
  private readonly particleCount = 90;
  private readonly particleMesh: THREE.InstancedMesh;
  private readonly particles: ShavingParticle[] = [];
  private readonly dummy = new THREE.Object3D();
  private readonly silverColor = new THREE.Color(0xdbeafe);
  private readonly frostColor = new THREE.Color(0x94a3b8);
  private readonly goldColor = new THREE.Color(0xfbbf24);

  private coinHovering = false;
  private coinPressing = false;
  private coinTargetLocal = new THREE.Vector3(0, 0, 0.05);
  private coinCurrentLocal = new THREE.Vector3(0, 0, 0.05);
  private cardPopTimer = 0;
  private winFlashTimer = 0;
  private selectedTier: ScratchTierId = 'copo';

  // Local coordinates for camera & player stand position
  private readonly localCamPos = new THREE.Vector3(0, 2.2, 1.46);
  private readonly localCamLook = new THREE.Vector3(0, 1.44, 0.14);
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

    // ===== 3. 3-Tier Ticket Display Rack (Left side of counter) =====
    const rackGroup = new THREE.Group();
    rackGroup.position.set(-1.12, 1.14, -0.02);
    rackGroup.rotation.y = 0.24;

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

    // ===== 5. Hero Tilted 3D Scratch Ticket on Brass Easel =====
    this.cardGroup.position.set(0, 1.44, 0.2);
    this.cardGroup.rotation.x = -0.54;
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
      new THREE.CylinderGeometry(0.068, 0.068, 0.016, 24),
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
      new THREE.TorusGeometry(0.068, 0.008, 8, 24),
      new THREE.MeshStandardMaterial({
        color: 0xfef08a,
        roughness: 0.18,
        metalness: 0.92,
      })
    );
    this.coinGroup.add(coinDisc, coinRim);
    this.coinGroup.visible = false;
    this.cardGroup.add(this.coinGroup);

    // ===== 7. 3D Ice/Silver Shaving & Gold Sparkle Particles =====
    const flakeGeo = new THREE.OctahedronGeometry(0.014, 0);
    const flakeMat = new THREE.MeshBasicMaterial({ color: 0xffffff });
    this.particleMesh = new THREE.InstancedMesh(flakeGeo, flakeMat, this.particleCount);
    this.particleMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.particleMesh.frustumCulled = false;

    for (let i = 0; i < this.particleCount; i++) {
      this.particles.push({
        active: false,
        pos: new THREE.Vector3(),
        vel: new THREE.Vector3(),
        rot: new THREE.Euler(),
        rotVel: new THREE.Vector3(),
        life: 0,
        maxLife: 0.5,
        scale: 0,
        isGold: false,
      });
      this.dummy.position.set(0, -100, 0);
      this.dummy.scale.setScalar(0.0001);
      this.dummy.updateMatrix();
      this.particleMesh.setMatrixAt(i, this.dummy.matrix);
      this.particleMesh.setColorAt(i, this.silverColor);
    }
    this.particleMesh.instanceMatrix.needsUpdate = true;
    if (this.particleMesh.instanceColor) this.particleMesh.instanceColor.needsUpdate = true;
    this.cardGroup.add(this.particleMesh);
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
      this.spawnGoldBurst(winTier === 'jackpot' ? 38 : 22);
    } else if (winTier === 'small') {
      this.vendor.triggerGesture('check');
      this.spawnGoldBurst(10);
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
    this.coinHovering = true;
    this.coinPressing = isPressing;
    this.coinTargetLocal.set(localX, localY, isPressing ? 0.022 : 0.055);

    if (!isPressing) {
      this.cardCanvas.resetStroke();
      return { progress: this.cardCanvas.getProgress(), inScratchZone: true };
    }

    const res = this.cardCanvas.scratchAtUv(uv.x, uv.y, isDragContinue);
    if (res.scratchedNewCells > 0) {
      const intensity = Math.min(1.2, 0.45 + res.scratchedNewCells * 0.14);
      this.audioHooks.onScratchGrain?.(intensity);
      this.spawnShavings(localX, localY, Math.min(6, 1 + Math.ceil(res.scratchedNewCells * 0.6)));
    }

    return { progress: res.progress, inScratchZone: res.inScratchZone };
  }

  public clearPointer(): void {
    this.coinHovering = false;
    this.coinPressing = false;
    this.cardCanvas.resetStroke();
  }

  private spawnShavings(localX: number, localY: number, count: number): void {
    let spawned = 0;
    for (const p of this.particles) {
      if (p.active) continue;
      p.active = true;
      p.isGold = false;
      p.pos.set(
        localX + (Math.random() - 0.5) * 0.04,
        localY + (Math.random() - 0.5) * 0.04,
        0.025
      );
      const angle = Math.random() * Math.PI * 2;
      const speed = 0.25 + Math.random() * 0.55;
      p.vel.set(
        Math.cos(angle) * speed,
        Math.sin(angle) * speed + 0.35,
        0.45 + Math.random() * 0.55
      );
      p.rot.set(Math.random() * 6, Math.random() * 6, Math.random() * 6);
      p.rotVel.set(
        (Math.random() - 0.5) * 14,
        (Math.random() - 0.5) * 14,
        (Math.random() - 0.5) * 14
      );
      p.life = 0;
      p.maxLife = 0.32 + Math.random() * 0.26;
      p.scale = 0.65 + Math.random() * 0.75;
      spawned++;
      if (spawned >= count) break;
    }
  }

  private spawnGoldBurst(count: number): void {
    let spawned = 0;
    for (const p of this.particles) {
      if (p.active) continue;
      p.active = true;
      p.isGold = true;
      p.pos.set((Math.random() - 0.5) * 0.7, (Math.random() - 0.5) * 0.4, 0.05);
      p.vel.set(
        (Math.random() - 0.5) * 1.3,
        0.65 + Math.random() * 1.15,
        0.6 + Math.random() * 0.9
      );
      p.rot.set(Math.random() * 6, Math.random() * 6, Math.random() * 6);
      p.rotVel.set(
        (Math.random() - 0.5) * 10,
        (Math.random() - 0.5) * 10,
        (Math.random() - 0.5) * 10
      );
      p.life = 0;
      p.maxLife = 0.65 + Math.random() * 0.45;
      p.scale = 1.0 + Math.random() * 0.9;
      spawned++;
      if (spawned >= count) break;
    }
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

    // Smooth 3D coin tracking & scraping tilt
    this.coinGroup.visible = this.coinHovering;
    if (this.coinHovering) {
      const alpha = 1 - Math.exp(-dt * 28);
      this.coinCurrentLocal.lerp(this.coinTargetLocal, alpha);
      this.coinGroup.position.copy(this.coinCurrentLocal);
      const targetTiltX = this.coinPressing ? 0.58 : 0.22;
      const targetTiltZ = this.coinPressing ? -0.35 + Math.sin(elapsed * 42) * 0.06 : -0.15;
      this.coinGroup.rotation.x += (targetTiltX - this.coinGroup.rotation.x) * alpha;
      this.coinGroup.rotation.z += (targetTiltZ - this.coinGroup.rotation.z) * alpha;
    }

    // Update 3D frost/silver shavings & gold sparkle particles
    let anyParticleUpdated = false;
    for (let i = 0; i < this.particleCount; i++) {
      const p = this.particles[i];
      if (!p.active) continue;
      anyParticleUpdated = true;
      p.life += dt;
      if (p.life >= p.maxLife) {
        p.active = false;
        this.dummy.position.set(0, -100, 0);
        this.dummy.scale.setScalar(0.0001);
        this.dummy.updateMatrix();
        this.particleMesh.setMatrixAt(i, this.dummy.matrix);
        continue;
      }

      p.vel.y -= 2.4 * dt;
      p.vel.z -= 1.1 * dt;
      p.pos.addScaledVector(p.vel, dt);
      p.rot.x += p.rotVel.x * dt;
      p.rot.y += p.rotVel.y * dt;
      p.rot.z += p.rotVel.z * dt;

      const fade = 1 - p.life / p.maxLife;
      this.dummy.position.copy(p.pos);
      this.dummy.rotation.copy(p.rot);
      this.dummy.scale.setScalar(p.scale * fade);
      this.dummy.updateMatrix();
      this.particleMesh.setMatrixAt(i, this.dummy.matrix);
      this.particleMesh.setColorAt(
        i,
        p.isGold ? this.goldColor : i % 2 === 0 ? this.silverColor : this.frostColor
      );
    }

    if (anyParticleUpdated) {
      this.particleMesh.instanceMatrix.needsUpdate = true;
      if (this.particleMesh.instanceColor) {
        this.particleMesh.instanceColor.needsUpdate = true;
      }
    }
  }
}
