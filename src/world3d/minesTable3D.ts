import * as THREE from 'three';
import { MINES_GRID_SIZE, MinesEngineState, MinesTileState } from '../mines/minesEngine';
import { PenguinModel } from './penguinModel';

export interface MinesTableAudioHooks {
  onHoverTile?: () => void;
}

interface TileVisual {
  index: number;
  root: THREE.Group;
  hitMesh: THREE.Mesh;
  blockMesh: THREE.Mesh;
  blockMat: THREE.MeshStandardMaterial;
  bevelMat: THREE.MeshStandardMaterial;
  hoverRimMesh: THREE.Mesh;
  hoverRimMat: THREE.MeshBasicMaterial;
  gemGroup: THREE.Group;
  gemMat: THREE.MeshStandardMaterial;
  gemHaloMat: THREE.MeshBasicMaterial;
  mineGroup: THREE.Group;
  mineCoreMat: THREE.MeshStandardMaterial;
  mineBodyMat: THREE.MeshStandardMaterial;
  state: MinesTileState;
  revealAnim: number;
  hoverAmount: number;
}

function createMinesSignTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 768;
  canvas.height = 176;
  const ctx = canvas.getContext('2d')!;

  const grad = ctx.createLinearGradient(0, 0, canvas.width, canvas.height);
  grad.addColorStop(0, '#061828');
  grad.addColorStop(0.5, '#0b2c44');
  grad.addColorStop(1, '#061828');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, canvas.width, canvas.height);

  ctx.strokeStyle = '#f5b841';
  ctx.lineWidth = 8;
  ctx.strokeRect(10, 10, canvas.width - 20, canvas.height - 20);

  ctx.strokeStyle = 'rgba(56, 189, 248, 0.6)';
  ctx.lineWidth = 2;
  ctx.strokeRect(22, 22, canvas.width - 44, canvas.height - 44);

  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = '#fef3c7';
  ctx.font = '700 54px "Cinzel", Georgia, serif';
  ctx.fillText('❄ GLACIAL MINES ❄', canvas.width / 2, 72);

  ctx.fillStyle = '#7dd3fc';
  ctx.font = '700 24px "Inter", system-ui, sans-serif';
  ctx.fillText('5×5 HIELO · GEMAS DORADAS · CASH OUT', canvas.width / 2, 128);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/**
 * Interactive 3D Glacial Mines table/console:
 * - Carved ice, dark wood & brass console with tilted 5x5 beveled ice tile grid
 * - Raycastable tiles with luminous 3D hover, sink/open reveal animation
 * - 3D rising golden crystal gems for safe picks, 3D spiked mines + ice/spark particle explosion + camera shake
 * - Chibi Vinyl host penguin + 2 flanking spectator penguins with idle animations and reactions
 */
export class MinesTable3D {
  public readonly group = new THREE.Group();
  public readonly tileHitMeshes: THREE.Mesh[] = [];

  private readonly audioHooks: MinesTableAudioHooks;
  private readonly boardGroup = new THREE.Group();
  private readonly tiles: TileVisual[] = [];
  private readonly host: PenguinModel;
  private readonly spectators: PenguinModel[] = [];
  private readonly spectatorMeta = [
    { seatIndex: 0, seatLabel: 'Mines Izq.', npcName: 'Lady Frost', occupied: true },
    { seatIndex: 1, seatLabel: 'Mines Der.', npcName: 'Chill Bill', occupied: true },
  ];
  private readonly spectatorLocalPos = [
    new THREE.Vector3(-1.82, 0, 0.55),
    new THREE.Vector3(1.82, 0, 0.55),
  ];

  private hoveredIndex: number | null = null;
  private isPlaying = false;
  private shakeTimer = 0;
  private shakeDuration = 0.42;
  private shakeStrength = 0;
  private winGlowTimer = 0;
  private readonly frameRimMat: THREE.MeshStandardMaterial;

  // Local camera & stand coordinates:
  // Near-zenith / perpendicular framing over the gently tilted 5x5 board so all 25 tiles
  // (top row to bottom row) fit comfortably with margin between top HUD and bottom dock.
  private readonly localCamPos = new THREE.Vector3(0, 4.46, 0.76);
  private readonly localCamLook = new THREE.Vector3(0, 1.08, 0.06);
  private readonly localStandPos = new THREE.Vector3(0, 0, 2.35);

  constructor(audioHooks: MinesTableAudioHooks = {}) {
    this.audioHooks = audioHooks;

    const matWood = new THREE.MeshStandardMaterial({
      color: 0x132436,
      roughness: 0.46,
      metalness: 0.22,
    });
    const matBrass = new THREE.MeshStandardMaterial({
      color: 0xe5b14a,
      roughness: 0.28,
      metalness: 0.84,
    });
    const matFrost = new THREE.MeshStandardMaterial({
      color: 0x7dd3fc,
      roughness: 0.2,
      metalness: 0.14,
      emissive: 0x0c4a6e,
      emissiveIntensity: 0.35,
    });
    const matDarkDeck = new THREE.MeshStandardMaterial({
      color: 0x04101c,
      roughness: 0.42,
      metalness: 0.24,
    });
    this.frameRimMat = new THREE.MeshStandardMaterial({
      color: 0x38bdf8,
      roughness: 0.22,
      metalness: 0.2,
      emissive: 0x0284c7,
      emissiveIntensity: 0.65,
    });

    // ===== 1. Console Pedestal & Frame =====
    const plinth = new THREE.Mesh(new THREE.BoxGeometry(2.75, 0.14, 2.25), matBrass);
    plinth.position.set(0, 0.07, 0);
    this.group.add(plinth);

    const body = new THREE.Mesh(new THREE.BoxGeometry(2.55, 0.74, 2.02), matWood);
    body.position.set(0, 0.48, 0);
    body.castShadow = true;
    body.receiveShadow = true;
    this.group.add(body);

    const frostBand = new THREE.Mesh(new THREE.BoxGeometry(2.64, 0.06, 2.1), matFrost);
    frostBand.position.set(0, 0.84, 0);
    this.group.add(frostBand);

    // Side brass trim pillars (kept cleanly below the board deck)
    const pillarGeo = new THREE.CylinderGeometry(0.055, 0.065, 0.76, 8);
    for (const [px, pz] of [
      [-1.24, -0.96],
      [1.24, -0.96],
      [-1.24, 0.96],
      [1.24, 0.96],
    ]) {
      const p = new THREE.Mesh(pillarGeo, matBrass);
      p.position.set(px, 0.46, pz);
      this.group.add(p);
    }

    // ===== 2. Nearly Flat Ergonomic 5x5 Board Deck =====
    this.boardGroup.position.set(0, 1.08, 0.06);
    this.boardGroup.rotation.x = 0.08; // subtle ergonomic tilt; camera sits nearly perpendicular
    this.group.add(this.boardGroup);

    const deckBase = new THREE.Mesh(new THREE.BoxGeometry(2.42, 0.1, 2.36), matDarkDeck);
    deckBase.position.set(0, -0.05, 0);
    deckBase.receiveShadow = true;
    this.boardGroup.add(deckBase);

    // Low-profile glowing glacial frame around the 5x5 grid (flush so it never occludes bottom row)
    const railH = new THREE.BoxGeometry(2.46, 0.028, 0.05);
    const railV = new THREE.BoxGeometry(0.05, 0.028, 2.4);
    const rTop = new THREE.Mesh(railH, this.frameRimMat);
    rTop.position.set(0, 0.004, -1.175);
    const rBot = new THREE.Mesh(railH, this.frameRimMat);
    rBot.position.set(0, 0.004, 1.175);
    const rLeft = new THREE.Mesh(railV, this.frameRimMat);
    rLeft.position.set(-1.205, 0.004, 0);
    const rRight = new THREE.Mesh(railV, this.frameRimMat);
    rRight.position.set(1.205, 0.004, 0);
    this.boardGroup.add(rTop, rBot, rLeft, rRight);

    // Shared geometries for the 25 tiles (crisp gap & silhouette)
    const tileSize = 0.35;
    const tileSpacing = 0.42;
    const blockGeo = new THREE.BoxGeometry(tileSize, 0.068, tileSize);
    const bevelGeo = new THREE.BoxGeometry(tileSize * 0.84, 0.024, tileSize * 0.84);
    const hitGeo = new THREE.BoxGeometry(tileSize * 0.98, 0.11, tileSize * 0.98);
    const hitMat = new THREE.MeshBasicMaterial({ visible: false });

    // Crisp square hover outline sitting flush around each tile's top perimeter
    const rimOuter = tileSize * 0.54;
    const rimInner = tileSize * 0.46;
    const hoverRimShape = new THREE.Shape();
    hoverRimShape.moveTo(-rimOuter, -rimOuter);
    hoverRimShape.lineTo(rimOuter, -rimOuter);
    hoverRimShape.lineTo(rimOuter, rimOuter);
    hoverRimShape.lineTo(-rimOuter, rimOuter);
    hoverRimShape.closePath();
    const hoverRimHole = new THREE.Path();
    hoverRimHole.moveTo(-rimInner, -rimInner);
    hoverRimHole.lineTo(-rimInner, rimInner);
    hoverRimHole.lineTo(rimInner, rimInner);
    hoverRimHole.lineTo(rimInner, -rimInner);
    hoverRimHole.closePath();
    hoverRimShape.holes.push(hoverRimHole);
    const hoverRimGeo = new THREE.ShapeGeometry(hoverRimShape);

    const gemOuterGeo = new THREE.OctahedronGeometry(0.105, 0);
    const gemHaloGeo = new THREE.RingGeometry(0.105, 0.148, 20);
    const mineSphereGeo = new THREE.SphereGeometry(0.092, 12, 10);
    const mineSpikeGeo = new THREE.ConeGeometry(0.024, 0.06, 6);
    const mineCoreGeo = new THREE.SphereGeometry(0.042, 8, 8);

    const spikeDirs: Array<[number, number, number]> = [
      [0, 1, 0],
      [1, 0, 0],
      [-1, 0, 0],
      [0, 0, 1],
      [0, 0, -1],
      [0.7, 0.7, 0],
      [-0.7, 0.7, 0],
      [0, 0.7, 0.7],
      [0, 0.7, -0.7],
    ];
    const upVec = new THREE.Vector3(0, 1, 0);

    for (let i = 0; i < MINES_GRID_SIZE * MINES_GRID_SIZE; i++) {
      const row = Math.floor(i / MINES_GRID_SIZE);
      const col = i % MINES_GRID_SIZE;
      const x = (col - (MINES_GRID_SIZE - 1) / 2) * tileSpacing;
      const z = (row - (MINES_GRID_SIZE - 1) / 2) * tileSpacing;

      const root = new THREE.Group();
      root.position.set(x, 0.04, z);

      const blockMat = new THREE.MeshStandardMaterial({
        color: 0x1b4f72,
        roughness: 0.24,
        metalness: 0.16,
        emissive: 0x0c2e47,
        emissiveIntensity: 0.38,
        transparent: true,
        opacity: 1,
      });
      const bevelMat = new THREE.MeshStandardMaterial({
        color: 0x93e1ff,
        roughness: 0.18,
        metalness: 0.12,
        emissive: 0x0284c7,
        emissiveIntensity: 0.38,
        transparent: true,
        opacity: 0.94,
      });

      const blockMesh = new THREE.Mesh(blockGeo, blockMat);
      const bevelMesh = new THREE.Mesh(bevelGeo, bevelMat);
      bevelMesh.position.y = 0.04;
      blockMesh.add(bevelMesh);
      root.add(blockMesh);

      // Luminous hover outline ring around tile perimeter
      const hoverRimMat = new THREE.MeshBasicMaterial({
        color: 0xfef08a,
        transparent: true,
        opacity: 0,
        side: THREE.DoubleSide,
        depthWrite: false,
      });
      const hoverRimMesh = new THREE.Mesh(hoverRimGeo, hoverRimMat);
      hoverRimMesh.rotation.x = -Math.PI / 2;
      hoverRimMesh.position.y = 0.056;
      hoverRimMesh.visible = false;
      root.add(hoverRimMesh);

      // Invisible raycast hit box (1:1 aligned with visible tile)
      const hitMesh = new THREE.Mesh(hitGeo, hitMat);
      hitMesh.position.y = 0.03;
      hitMesh.userData.minesTileIndex = i;
      root.add(hitMesh);
      this.tileHitMeshes.push(hitMesh);

      // Safe Gem (3D golden diamond/crystal, compact height so it never occludes rear tiles)
      const gemGroup = new THREE.Group();
      gemGroup.visible = false;
      const gemMat = new THREE.MeshStandardMaterial({
        color: 0xfbbf24,
        roughness: 0.16,
        metalness: 0.65,
        emissive: 0xf59e0b,
        emissiveIntensity: 0.6,
        transparent: true,
        opacity: 1,
      });
      const gemMesh = new THREE.Mesh(gemOuterGeo, gemMat);
      gemMesh.scale.set(0.95, 1.05, 0.95);
      gemMesh.position.y = 0.09;
      gemGroup.add(gemMesh);

      const gemHaloMat = new THREE.MeshBasicMaterial({
        color: 0xfde68a,
        transparent: true,
        opacity: 0.68,
        side: THREE.DoubleSide,
      });
      const gemHalo = new THREE.Mesh(gemHaloGeo, gemHaloMat);
      gemHalo.rotation.x = -Math.PI / 2;
      gemHalo.position.y = 0.014;
      gemGroup.add(gemHalo);
      root.add(gemGroup);

      // 3D Spiked Mine (compact height so it never occludes rear tiles)
      const mineGroup = new THREE.Group();
      mineGroup.visible = false;
      const mineBodyMat = new THREE.MeshStandardMaterial({
        color: 0x1e293b,
        roughness: 0.35,
        metalness: 0.78,
        emissive: 0x7f1d1d,
        emissiveIntensity: 0.35,
        transparent: true,
        opacity: 1,
      });
      const mineCoreMat = new THREE.MeshStandardMaterial({
        color: 0xfb7185,
        roughness: 0.2,
        metalness: 0.2,
        emissive: 0xe11d48,
        emissiveIntensity: 0.95,
        transparent: true,
        opacity: 1,
      });
      const mineSphere = new THREE.Mesh(mineSphereGeo, mineBodyMat);
      mineSphere.position.y = 0.085;
      mineGroup.add(mineSphere);

      for (const [dx, dy, dz] of spikeDirs) {
        const dir = new THREE.Vector3(dx, dy, dz).normalize();
        const spike = new THREE.Mesh(mineSpikeGeo, mineBodyMat);
        spike.position.copy(dir).multiplyScalar(0.098);
        spike.position.y += 0.085;
        spike.quaternion.setFromUnitVectors(upVec, dir);
        mineGroup.add(spike);
      }

      const mineCore = new THREE.Mesh(mineCoreGeo, mineCoreMat);
      mineCore.position.set(0, 0.155, 0);
      mineGroup.add(mineCore);
      root.add(mineGroup);

      this.boardGroup.add(root);
      this.tiles.push({
        index: i,
        root,
        hitMesh,
        blockMesh,
        blockMat,
        bevelMat,
        hoverRimMesh,
        hoverRimMat,
        gemGroup,
        gemMat,
        gemHaloMat,
        mineGroup,
        mineCoreMat,
        mineBodyMat,
        state: 'hidden',
        revealAnim: 0,
        hoverAmount: 0,
      });
    }

    // ===== 3. Back Marquee Sign (recessed cleanly behind the top board rail) =====
    const postGeo = new THREE.CylinderGeometry(0.045, 0.055, 1.05, 8);
    for (const px of [-1.08, 1.08]) {
      const post = new THREE.Mesh(postGeo, matBrass);
      post.position.set(px, 1.48, -1.2);
      this.group.add(post);
    }
    const signFrame = new THREE.Mesh(new THREE.BoxGeometry(2.38, 0.56, 0.1), matWood);
    signFrame.position.set(0, 2.02, -1.2);
    this.group.add(signFrame);

    const signFace = new THREE.Mesh(
      new THREE.PlaneGeometry(2.26, 0.48),
      new THREE.MeshBasicMaterial({ map: createMinesSignTexture() })
    );
    signFace.position.set(0, 2.02, -1.145);
    this.group.add(signFace);

    // ===== 4. Chibi Vinyl Host Penguin & 2 Flanking Spectators =====
    this.host = new PenguinModel('dealer', 0.4, 0.96, false);
    this.host.group.position.set(0, 0.16, -1.48);
    this.host.group.rotation.y = 0;
    this.group.add(this.host.group);

    const matVelvet = new THREE.MeshStandardMaterial({
      color: 0x0f2e42,
      roughness: 0.78,
      metalness: 0.06,
    });
    const presets: Array<'monocle' | 'sunglasses'> = ['monocle', 'sunglasses'];
    for (let i = 0; i < 2; i++) {
      const pos = this.spectatorLocalPos[i];
      const stool = new THREE.Group();
      const ped = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.14, 0.54, 10), matBrass);
      ped.position.y = 0.27;
      const cushion = new THREE.Mesh(new THREE.CylinderGeometry(0.34, 0.32, 0.12, 14), matVelvet);
      cushion.position.y = 0.56;
      stool.add(ped, cushion);
      stool.position.copy(pos);
      this.group.add(stool);

      const spec = new PenguinModel(presets[i], 1.2 + i * 1.9, 0.9, false);
      spec.group.position.set(pos.x, 0.48, pos.z);
      spec.group.rotation.y = i === 0 ? Math.PI * 0.36 : -Math.PI * 0.36;
      this.group.add(spec.group);
      this.spectators.push(spec);
    }
  }

  public getCameraTargetsWorld(): { pos: THREE.Vector3; lookAt: THREE.Vector3 } {
    this.group.updateMatrixWorld(true);
    return {
      pos: this.localCamPos.clone().applyMatrix4(this.group.matrixWorld),
      lookAt: this.localCamLook.clone().applyMatrix4(this.group.matrixWorld),
    };
  }

  public getStandPosWorld(): { pos: THREE.Vector3; yaw: number } {
    this.group.updateMatrixWorld(true);
    const pos = this.localStandPos.clone().applyMatrix4(this.group.matrixWorld);
    return { pos, yaw: this.group.rotation.y + Math.PI };
  }

  public getNpcSeats(): Array<{ seatIndex: number; seatLabel: string; npcName: string; occupied: boolean }> {
    return this.spectatorMeta.map((m) => ({ ...m }));
  }

  public setNpcOccupied(seatIndex: number, occupied: boolean): boolean {
    const meta = this.spectatorMeta[seatIndex];
    const model = this.spectators[seatIndex];
    if (!meta || !model || meta.occupied === occupied) return false;
    meta.occupied = occupied;
    model.setOccupied(occupied);
    return true;
  }

  public getNpcChairWorldPositions(): Array<{
    seatIndex: number;
    seatLabel: string;
    npcName: string;
    occupied: boolean;
    worldPos: THREE.Vector3;
  }> {
    this.group.updateMatrixWorld(true);
    return this.spectatorMeta.map((meta, idx) => ({
      seatIndex: meta.seatIndex,
      seatLabel: meta.seatLabel,
      npcName: meta.npcName,
      occupied: meta.occupied,
      worldPos: this.spectatorLocalPos[idx].clone().applyMatrix4(this.group.matrixWorld),
    }));
  }

  public setHoveredTile(index: number | null): void {
    if (this.hoveredIndex !== index) {
      this.hoveredIndex = index;
      if (index !== null && this.isPlaying) {
        const tile = this.tiles[index];
        if (tile && tile.state === 'hidden') {
          this.audioHooks.onHoverTile?.();
        }
      }
    }
  }

  public syncState(
    state: MinesEngineState,
    event?: 'start' | 'safe' | 'mine' | 'cashout' | 'reset',
    changedIndex?: number
  ): void {
    this.isPlaying = state.phase === 'playing';

    for (let i = 0; i < this.tiles.length; i++) {
      const vis = this.tiles[i];
      const model = state.tiles[i];
      if (!model) continue;

      if (vis.state !== model.state) {
        vis.state = model.state;
        vis.revealAnim = 0;
        this.applyTileVisualState(vis);
      }
    }

    if (event === 'start') {
      this.hoveredIndex = null;
      this.host.triggerGesture('bet');
      for (let i = 0; i < this.spectators.length; i++) {
        if (this.spectatorMeta[i].occupied) {
          this.spectators[i].triggerGesture('thinking');
        }
      }
    } else if (event === 'safe' && changedIndex !== undefined) {
      const isStreak = state.revealedCount >= 5;
      this.host.triggerGesture(isStreak ? 'win' : 'check');
      for (let i = 0; i < this.spectators.length; i++) {
        if (this.spectatorMeta[i].occupied) {
          this.spectators[i].triggerGesture(isStreak ? 'win' : 'check');
        }
      }
    } else if (event === 'mine' && changedIndex !== undefined) {
      this.shakeTimer = this.shakeDuration;
      this.shakeStrength = 0.085;
      this.host.triggerGesture('lose');
      for (let i = 0; i < this.spectators.length; i++) {
        if (this.spectatorMeta[i].occupied) {
          this.spectators[i].triggerGesture('fold');
        }
      }
    } else if (event === 'cashout') {
      this.winGlowTimer = 1.6;
      this.host.triggerGesture('win');
      for (let i = 0; i < this.spectators.length; i++) {
        if (this.spectatorMeta[i].occupied) {
          this.spectators[i].triggerGesture('win');
        }
      }
    }
  }

  private applyTileVisualState(vis: TileVisual): void {
    if (vis.state === 'hidden') {
      vis.blockMat.color.setHex(0x1b4f72);
      vis.blockMat.emissive.setHex(0x0c2e47);
      vis.blockMat.emissiveIntensity = 0.38;
      vis.blockMat.opacity = 1;
      vis.bevelMat.color.setHex(0x93e1ff);
      vis.bevelMat.emissive.setHex(0x0284c7);
      vis.bevelMat.emissiveIntensity = 0.38;
      vis.bevelMat.opacity = 0.94;
      vis.gemGroup.visible = false;
      vis.mineGroup.visible = false;
    } else if (vis.state === 'safe_revealed') {
      vis.blockMat.color.setHex(0x0d3b3e);
      vis.blockMat.emissive.setHex(0x065f46);
      vis.blockMat.emissiveIntensity = 0.55;
      vis.blockMat.opacity = 1;
      vis.bevelMat.color.setHex(0x34d399);
      vis.bevelMat.emissive.setHex(0x10b981);
      vis.bevelMat.emissiveIntensity = 0.55;
      vis.bevelMat.opacity = 0.95;
      vis.gemGroup.visible = true;
      vis.gemMat.opacity = 1;
      vis.gemMat.emissiveIntensity = 0.65;
      vis.gemHaloMat.opacity = 0.72;
      vis.mineGroup.visible = false;
    } else if (vis.state === 'safe_unopened') {
      vis.blockMat.color.setHex(0x0c2436);
      vis.blockMat.emissive.setHex(0x082f49);
      vis.blockMat.emissiveIntensity = 0.2;
      vis.blockMat.opacity = 0.45;
      vis.bevelMat.color.setHex(0x38bdf8);
      vis.bevelMat.emissive.setHex(0x0369a1);
      vis.bevelMat.emissiveIntensity = 0.15;
      vis.bevelMat.opacity = 0.35;
      vis.gemGroup.visible = true;
      vis.gemMat.opacity = 0.36;
      vis.gemMat.emissiveIntensity = 0.22;
      vis.gemHaloMat.opacity = 0.2;
      vis.mineGroup.visible = false;
    } else if (vis.state === 'mine_exploded') {
      vis.blockMat.color.setHex(0x5c1122);
      vis.blockMat.emissive.setHex(0xe11d48);
      vis.blockMat.emissiveIntensity = 0.95;
      vis.blockMat.opacity = 1;
      vis.bevelMat.color.setHex(0xfb7185);
      vis.bevelMat.emissive.setHex(0xf43f5e);
      vis.bevelMat.emissiveIntensity = 0.95;
      vis.bevelMat.opacity = 1;
      vis.gemGroup.visible = false;
      vis.mineGroup.visible = true;
      vis.mineBodyMat.opacity = 1;
      vis.mineCoreMat.opacity = 1;
      vis.mineCoreMat.emissiveIntensity = 1.25;
    } else if (vis.state === 'mine_revealed') {
      vis.blockMat.color.setHex(0x3a1420);
      vis.blockMat.emissive.setHex(0x881337);
      vis.blockMat.emissiveIntensity = 0.4;
      vis.blockMat.opacity = 0.65;
      vis.bevelMat.color.setHex(0xfda4af);
      vis.bevelMat.emissive.setHex(0x9f1239);
      vis.bevelMat.emissiveIntensity = 0.32;
      vis.bevelMat.opacity = 0.48;
      vis.gemGroup.visible = false;
      vis.mineGroup.visible = true;
      vis.mineBodyMat.opacity = 0.58;
      vis.mineCoreMat.opacity = 0.6;
      vis.mineCoreMat.emissiveIntensity = 0.55;
    }
  }

  public getShakeOffset(out: THREE.Vector3): THREE.Vector3 {
    if (this.shakeTimer <= 0) {
      return out.set(0, 0, 0);
    }
    const factor = (this.shakeTimer / this.shakeDuration) * this.shakeStrength;
    return out.set(
      (Math.random() - 0.5) * 2 * factor,
      (Math.random() - 0.5) * 1.5 * factor,
      (Math.random() - 0.5) * 1.2 * factor
    );
  }

  public update(elapsed: number, dt: number): void {
    const clampedDt = Math.min(dt, 0.05);

    if (this.shakeTimer > 0) {
      this.shakeTimer = Math.max(0, this.shakeTimer - clampedDt);
    }

    if (this.winGlowTimer > 0) {
      this.winGlowTimer = Math.max(0, this.winGlowTimer - clampedDt);
      const pulse = 0.65 + Math.sin(elapsed * 14) * 0.45;
      this.frameRimMat.color.setHex(0xfbbf24);
      this.frameRimMat.emissive.setHex(0xf59e0b);
      this.frameRimMat.emissiveIntensity = 0.7 + pulse * 0.6;
    } else {
      this.frameRimMat.color.setHex(0x38bdf8);
      this.frameRimMat.emissive.setHex(0x0284c7);
      this.frameRimMat.emissiveIntensity = 0.55 + Math.sin(elapsed * 2.2) * 0.14;
    }

    // Update all 25 tiles
    for (let i = 0; i < this.tiles.length; i++) {
      const vis = this.tiles[i];
      const isHovered = this.isPlaying && this.hoveredIndex === i && vis.state === 'hidden';
      const targetHover = isHovered ? 1 : 0;
      vis.hoverAmount += (targetHover - vis.hoverAmount) * Math.min(1, clampedDt * 14);

      if (vis.state === 'hidden') {
        vis.blockMesh.position.y = vis.hoverAmount * 0.022;
        vis.bevelMat.emissiveIntensity = 0.38 + vis.hoverAmount * 0.95;
        vis.blockMat.emissiveIntensity = 0.38 + vis.hoverAmount * 0.55;
        vis.hoverRimMesh.visible = vis.hoverAmount > 0.02;
        vis.hoverRimMesh.position.y = 0.056 + vis.hoverAmount * 0.022;
        vis.hoverRimMat.opacity = vis.hoverAmount * 0.95;
      } else {
        vis.hoverRimMesh.visible = false;
        vis.revealAnim = Math.min(1, vis.revealAnim + clampedDt * 5.2);
        const ease = 1 - Math.pow(1 - vis.revealAnim, 3);
        // Sink tile into deck
        vis.blockMesh.position.y = -0.036 * ease;

        if (vis.gemGroup.visible) {
          const isUnopened = vis.state === 'safe_unopened';
          const targetScale = isUnopened ? 0.68 : 1.0;
          const s = targetScale * ease;
          vis.gemGroup.scale.setScalar(Math.max(0.001, s));
          vis.gemGroup.position.y = (isUnopened ? 0.006 : 0.024) * ease + Math.sin(elapsed * 3.1 + i * 0.7) * (isUnopened ? 0.003 : 0.009);
          vis.gemGroup.rotation.y = elapsed * (isUnopened ? 0.8 : 1.7) + i * 0.5;
        }

        if (vis.mineGroup.visible) {
          const isExploded = vis.state === 'mine_exploded';
          const targetScale = isExploded ? 1.04 : 0.76;
          const s = targetScale * ease;
          vis.mineGroup.scale.setScalar(Math.max(0.001, s));
          vis.mineGroup.position.y = 0.014 * ease;
          if (isExploded) {
            vis.mineCoreMat.emissiveIntensity = 0.95 + Math.sin(elapsed * 16) * 0.5;
          }
        }
      }
    }

    // Update Chibi Vinyl host & spectators
    this.host.setLookTarget(Math.sin(elapsed * 0.7) * 0.18, -0.14);
    this.host.update(elapsed, clampedDt);
    for (let i = 0; i < this.spectators.length; i++) {
      this.spectators[i].update(elapsed, clampedDt);
    }
  }
}
