import * as THREE from 'three';
import { BlackjackEvent, BlackjackState } from '../blackjack/blackjackEngine';
import type { SharedBlackjackSnapshot } from '../multiplayer/sharedTableSession';
import { CardMesh } from './cardMesh';
import { ChipFlightManager, ChipStack3D } from './chipStack3D';
import { freezeStaticObject, makeMatrix, StaticMeshBatcher } from './geometryUtils';
import { ChibiPenguinPreset } from './penguinChibiBuilder';
import { PenguinModel } from './penguinModel';

const FELT_Y = 1.045;

export interface Blackjack3DAudioHooks {
  onCardSlide?: () => void;
  onChipLand?: () => void;
  onWin?: () => void;
  onLose?: () => void;
}

let cachedBjFeltTexture: THREE.CanvasTexture | null = null;

function getBlackjackFeltTexture(): THREE.CanvasTexture {
  if (cachedBjFeltTexture) return cachedBjFeltTexture;

  const size = 1024;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;

  // Rich glacial-emerald / arctic-teal felt gradient
  const grad = ctx.createRadialGradient(size / 2, size * 0.35, 60, size / 2, size * 0.5, size * 0.58);
  grad.addColorStop(0, '#0f5c5c');
  grad.addColorStop(0.55, '#0a3f46');
  grad.addColorStop(1, '#06262d');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, size, size);

  // Subtle golden semicircular arc lines
  ctx.strokeStyle = 'rgba(245, 184, 65, 0.55)';
  ctx.lineWidth = 5;
  ctx.beginPath();
  ctx.arc(size / 2, size * 0.28, 300, 0.12 * Math.PI, 0.88 * Math.PI);
  ctx.stroke();

  ctx.strokeStyle = 'rgba(125, 211, 252, 0.32)';
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.arc(size / 2, size * 0.28, 355, 0.1 * Math.PI, 0.9 * Math.PI);
  ctx.stroke();

  // Classic Blackjack felt markings
  ctx.fillStyle = 'rgba(253, 230, 138, 0.82)';
  ctx.font = 'bold 34px Cinzel, Georgia, serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('BLACKJACK PAYS 3 TO 2', size / 2, size * 0.45);

  ctx.fillStyle = 'rgba(186, 230, 253, 0.72)';
  ctx.font = 'bold 22px Inter, sans-serif';
  ctx.fillText('DEALER STANDS ON ALL 17  ·  ICEBERG LOUNGE', size / 2, size * 0.51);

  // 3 Golden betting circles (left rival, center player, right rival)
  const spots = [
    { x: size * 0.26, y: size * 0.67 },
    { x: size * 0.5, y: size * 0.74 },
    { x: size * 0.74, y: size * 0.67 },
  ];
  for (const s of spots) {
    ctx.strokeStyle = '#f5b841';
    ctx.lineWidth = 5;
    ctx.beginPath();
    ctx.arc(s.x, s.y, 44, 0, Math.PI * 2);
    ctx.stroke();

    ctx.strokeStyle = 'rgba(125, 211, 252, 0.38)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(s.x, s.y, 34, 0, Math.PI * 2);
    ctx.stroke();
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  cachedBjFeltTexture = tex;
  return tex;
}

export class BlackjackTable3D {
  public readonly group = new THREE.Group();
  private readonly audio: Blackjack3DAudioHooks;

  private readonly croupier: PenguinModel;
  private readonly sideRivals: PenguinModel[] = [];
  private readonly sidePresets: ChibiPenguinPreset[] = ['monocle', 'sunglasses'];
  private readonly sideStacks: ChipStack3D[] = [];
  private readonly sideChairLocalPositions: THREE.Vector3[] = [
    new THREE.Vector3(-1.92, 0, 0.92),
    new THREE.Vector3(1.92, 0, 0.92),
  ];
  private readonly playerChipStack: ChipStack3D;
  private readonly activeBetStack: ChipStack3D;
  private readonly chipFlights = new ChipFlightManager();

  private readonly playerCardMeshes: CardMesh[] = [];
  private readonly dealerCardMeshes: CardMesh[] = [];
  private readonly npcCardMeshes = new Map<number, CardMesh[]>();
  private lastHandNumber = 0;
  private lastPlayerCount = 0;
  private lastDealerCount = 0;
  private lastHoleRevealed = false;

  private readonly shoePos = new THREE.Vector3(1.12, FELT_Y + 0.09, -0.78);
  private readonly dealerTrayPos = new THREE.Vector3(0, FELT_Y + 0.02, -0.95);
  private readonly playerStackPos = new THREE.Vector3(0.76, FELT_Y, 1.38);
  private readonly playerBetPos = new THREE.Vector3(0, FELT_Y, 1.15);
  private cachedFirstPersonCam: { pos: THREE.Vector3; lookAt: THREE.Vector3 } | null = null;

  constructor(audio: Blackjack3DAudioHooks = {}) {
    this.audio = audio;

    this.buildTableGeometry();

    // Croupier Penguin behind the flat north edge facing +Z (the player)
    this.croupier = new PenguinModel('dealer', 0.4, 1.02);
    this.croupier.group.position.set(0, 0.28, -1.52);
    this.croupier.group.rotation.y = 0; // faces +Z
    this.group.add(this.croupier.group);

    // 2 Ambient Side Penguin Rivals flanking the player's center VIP seat
    const rivalConfigs: Array<{ x: number; z: number; acc: 'monocle' | 'sunglasses'; phase: number }> = [
      { x: -1.92, z: 0.92, acc: 'monocle', phase: 1.1 },
      { x: 1.92, z: 0.92, acc: 'sunglasses', phase: 2.7 },
    ];
    for (const rc of rivalConfigs) {
      const rival = new PenguinModel(rc.acc, rc.phase, 0.94);
      rival.group.position.set(rc.x, 0.44, rc.z);
      rival.group.lookAt(0, 0.44, -1.2);
      this.sideRivals.push(rival);
      this.group.add(rival.group);

      // Decorative chip stack for each side rival
      const sideStack = new ChipStack3D(
        new THREE.Vector3(rc.x * 0.62, FELT_Y, rc.z * 0.85),
        6
      );
      sideStack.setAmount(650);
      this.sideStacks.push(sideStack);
      this.group.add(sideStack.group);
    }

    // Player's personal 3D stack + active bet circle stack
    this.playerChipStack = new ChipStack3D(this.playerStackPos, 7);
    this.playerChipStack.setAmount(1000);
    this.activeBetStack = new ChipStack3D(this.playerBetPos, 6);
    this.activeBetStack.setAmount(0);
    this.group.add(
      this.playerChipStack.group,
      this.activeBetStack.group,
      this.chipFlights.group
    );
  }

  private buildTableGeometry(): void {
    const matDarkWood = new THREE.MeshStandardMaterial({
      color: 0x162230,
      roughness: 0.4,
      metalness: 0.28,
    });
    const matBrass = new THREE.MeshStandardMaterial({
      color: 0xe5b14a,
      roughness: 0.26,
      metalness: 0.85,
    });
    const matVelvet = new THREE.MeshStandardMaterial({
      color: 0x0f2e42,
      roughness: 0.78,
      metalness: 0.06,
    });

    const batcher = new StaticMeshBatcher();

    // Pedestal base, rim & tray
    const baseGeo = new THREE.CylinderGeometry(0.95, 1.2, 0.82, 16);
    batcher.add(baseGeo, matDarkWood, makeMatrix(0, 0.41, 0.25));
    baseGeo.dispose();

    const rimGeo = new THREE.CylinderGeometry(2.18, 2.14, 0.2, 32);
    batcher.add(rimGeo, matDarkWood, makeMatrix(0, 0.92, 0.12, 0, 0, 0, 1.15, 1, 0.88));
    rimGeo.dispose();

    const brassTrimGeo = new THREE.TorusGeometry(2.1, 0.036, 8, 36);
    batcher.add(brassTrimGeo, matBrass, makeMatrix(0, 1.03, 0.12, Math.PI / 2, 0, 0, 1.15, 0.88, 1));
    brassTrimGeo.dispose();

    const trayGeo = new THREE.BoxGeometry(0.86, 0.06, 0.28);
    batcher.add(trayGeo, matDarkWood, makeMatrix(0, FELT_Y + 0.025, -0.98));
    trayGeo.dispose();

    // 3 Velvet Chairs batched
    const pedGeo = new THREE.CylinderGeometry(0.07, 0.14, 0.48, 10);
    const cushionGeo = new THREE.CylinderGeometry(0.4, 0.38, 0.14, 14);
    const backGeo = new THREE.BoxGeometry(0.64, 0.62, 0.12);
    const trimGeo = new THREE.BoxGeometry(0.68, 0.05, 0.14);
    const chairDummy = new THREE.Object3D();
    const chairPositions = [
      new THREE.Vector3(-1.92, 0, 0.92),
      new THREE.Vector3(0, 0, 2.38),
      new THREE.Vector3(1.92, 0, 0.92),
    ];
    for (const pos of chairPositions) {
      chairDummy.position.copy(pos);
      chairDummy.lookAt(0, 0, -0.6);
      chairDummy.updateMatrix();
      const cm = chairDummy.matrix;
      batcher.add(pedGeo, matBrass, cm.clone().multiply(makeMatrix(0, 0.24, 0)));
      batcher.add(cushionGeo, matVelvet, cm.clone().multiply(makeMatrix(0, 0.52, 0)));
      batcher.add(backGeo, matVelvet, cm.clone().multiply(makeMatrix(0, 0.86, -0.32)));
      batcher.add(trimGeo, matBrass, cm.clone().multiply(makeMatrix(0, 1.19, -0.32)));
    }
    pedGeo.dispose();
    cushionGeo.dispose();
    backGeo.dispose();
    trimGeo.dispose();

    batcher.buildInto(this.group);

    // Custom marked Blackjack felt surface
    const feltGeo = new THREE.CylinderGeometry(1.96, 1.96, 0.06, 32);
    const feltMat = new THREE.MeshStandardMaterial({
      map: getBlackjackFeltTexture(),
      roughness: 0.82,
      metalness: 0.04,
    });
    const feltSideMat = new THREE.MeshStandardMaterial({ color: 0x072b32, roughness: 0.85 });
    const feltTop = new THREE.Mesh(feltGeo, [feltSideMat, feltMat, feltSideMat]);
    feltTop.scale.set(1.15, 1, 0.88);
    feltTop.rotation.y = Math.PI / 2;
    feltTop.position.set(0, 1.01, 0.12);
    freezeStaticObject(feltTop);
    this.group.add(feltTop);

    // 6-Deck Card Shoe
    const shoe = new THREE.Mesh(
      new THREE.BoxGeometry(0.32, 0.16, 0.52),
      new THREE.MeshStandardMaterial({
        color: 0x0f2d42,
        roughness: 0.2,
        metalness: 0.45,
      })
    );
    shoe.position.set(this.shoePos.x, FELT_Y + 0.08, this.shoePos.z);
    shoe.rotation.y = -0.35;
    freezeStaticObject(shoe);
    this.group.add(shoe);

    // Croupier Bankroll Chip Stacks (instanced/merged into 1 static group)
    const bankGeo = new THREE.CylinderGeometry(0.075, 0.075, 0.16, 10);
    const bankColors = [0xf5b841, 0x10b981, 0x38bdf8, 0xe2e8f0];
    const bankInst = new THREE.InstancedMesh(
      bankGeo,
      new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.3, metalness: 0.45 }),
      bankColors.length
    );
    bankColors.forEach((col, i) => {
      bankInst.setMatrixAt(i, makeMatrix(-0.27 + i * 0.18, FELT_Y + 0.07, -0.98, Math.PI / 2, 0, 0));
      bankInst.setColorAt(i, new THREE.Color(col));
    });
    bankInst.instanceMatrix.needsUpdate = true;
    if (bankInst.instanceColor) bankInst.instanceColor.needsUpdate = true;
    freezeStaticObject(bankInst);
    this.group.add(bankInst);
  }

  public getFirstPersonCameraWorld(): { pos: THREE.Vector3; lookAt: THREE.Vector3 } {
    if (!this.cachedFirstPersonCam) {
      this.group.updateMatrixWorld(true);
      this.cachedFirstPersonCam = {
        pos: new THREE.Vector3(0, 2.08, 2.75).applyMatrix4(this.group.matrixWorld),
        lookAt: new THREE.Vector3(0, 1.14, -0.45).applyMatrix4(this.group.matrixWorld),
      };
    }
    return this.cachedFirstPersonCam;
  }

  public getStandPosWorld(): { pos: THREE.Vector3; facingYaw: number; cameraYaw: number } {
    this.group.updateMatrixWorld(true);
    const localStand = new THREE.Vector3(0, 0, 3.35);
    const worldPos = localStand.applyMatrix4(this.group.matrixWorld);
    const rotY = this.group.rotation.y;
    return {
      pos: worldPos,
      facingYaw: rotY + Math.PI,
      cameraYaw: rotY,
    };
  }

  public getNpcChairWorldPositions(): Array<{ seatIndex: number; seatLabel: string; worldPos: THREE.Vector3 }> {
    this.group.updateMatrixWorld(true);
    const labels = ['Silla Izq.', 'Silla Der.'];
    return this.sideChairLocalPositions.map((pos, idx) => ({
      seatIndex: idx,
      seatLabel: labels[idx] ?? `Silla ${idx + 1}`,
      worldPos: pos.clone().applyMatrix4(this.group.matrixWorld),
    }));
  }

  /**
   * Swaps a side seat's Chibi Vinyl model when a remote human with a custom preset sits there.
   */
  public setSideSeatPreset(sideIdx: number, preset: ChibiPenguinPreset): void {
    if (sideIdx < 0 || sideIdx >= this.sideRivals.length) return;
    if (this.sidePresets[sideIdx] === preset) return;
    const oldModel = this.sideRivals[sideIdx];
    this.group.remove(oldModel.group);

    const pos = this.sideChairLocalPositions[sideIdx];
    const nextModel = new PenguinModel(preset, sideIdx === 0 ? 1.1 : 2.7, 0.94);
    nextModel.group.position.set(pos.x, 0.44, pos.z);
    nextModel.group.lookAt(0, 0.44, -1.2);
    this.sideRivals[sideIdx] = nextModel;
    this.sidePresets[sideIdx] = preset;
    this.group.add(nextModel.group);
  }

  /**
   * Synchronizes BlackjackTable3D with a Host-authoritative SharedBlackjackSnapshot.
   * Maps the local player to the center VIP camera seat and the other 2 seats to the left/right chairs.
   */
  public syncSharedState(
    snap: SharedBlackjackSnapshot,
    localPlayerId: string,
    event?: BlackjackEvent,
    playAudio = true
  ): void {
    const localSeat =
      snap.seats.find((s) => s.occupied && s.isHuman && s.playerId === localPlayerId) ??
      snap.seats[1];
    const otherSeats = snap.seats.filter((s) => s.seatIndex !== localSeat.seatIndex);

    otherSeats.forEach((seat, sideIdx) => {
      if (seat.occupied) {
        this.setSideSeatPreset(sideIdx, seat.preset);
      }
    });

    const mappedPhase =
      snap.phase === 'player_turns'
        ? snap.activeSeatIndex === localSeat.seatIndex
          ? 'player_turn'
          : 'player_turn'
        : snap.phase;

    const syntheticState: BlackjackState = {
      handNumber: snap.handNumber,
      phase: mappedPhase,
      bet: localSeat.bet,
      activeBet: localSeat.activeBet,
      playerCards: localSeat.cards,
      dealerCards: snap.dealerCards,
      dealerHoleRevealed: snap.dealerHoleRevealed,
      playerScore: localSeat.score,
      dealerScore: snap.dealerScore,
      dealerVisibleScore: snap.dealerVisibleScore,
      outcome: localSeat.outcome,
      payout: localSeat.payout,
      statusMessage: snap.statusMessage,
      canDouble: localSeat.canDouble,
      shoeRemaining: snap.shoeRemaining,
      npcSeats: otherSeats.map((s, idx) => ({
        seatIndex: idx,
        seatLabel: idx === 0 ? 'Silla Izq.' : 'Silla Der.',
        name: s.name,
        occupied: s.occupied,
        cards: s.cards,
        score: s.score,
        outcome: s.outcome,
        bet: s.activeBet || s.bet,
      })),
    };

    this.syncState(syntheticState, localSeat.balance, event, playAudio);

    // Live incremental card updates & turn gestures for side human seats during player_turns
    otherSeats.forEach((seat, sideIdx) => {
      if (!seat.occupied) return;
      const existing = this.npcCardMeshes.get(sideIdx) ?? [];
      const yaw = sideIdx === 0 ? 0.42 : -0.42;
      if (seat.cards.length > existing.length) {
        for (let ci = existing.length; ci < seat.cards.length; ci++) {
          const cm = new CardMesh(seat.cards[ci], this.shoePos, new THREE.Euler(Math.PI, yaw, 0));
          this.group.add(cm.mesh);
          existing.push(cm);
          cm.animateTo(
            this.getNpcCardTarget(sideIdx, ci, seat.cards.length),
            new THREE.Euler(0, yaw, 0),
            {
              duration: 0.36,
              arcHeight: 0.2,
              onStart: () => {
                if (playAudio) this.audio.onCardSlide?.();
              },
            }
          );
        }
        this.npcCardMeshes.set(sideIdx, existing);
      }

      const rival = this.sideRivals[sideIdx];
      const stack = this.sideStacks[sideIdx];
      if (stack) {
        stack.setAmount(seat.balance);
      }
      if (rival && snap.phase === 'player_turns') {
        if (snap.activeSeatIndex === seat.seatIndex) {
          rival.triggerGesture('thinking');
          this.croupier.setLookTarget(sideIdx === 0 ? -0.35 : 0.35, 0.08);
        } else if (seat.outcome === 'bust') {
          rival.triggerGesture('lose');
        }
      }
    });

    if (snap.phase === 'player_turns' && snap.activeSeatIndex === localSeat.seatIndex) {
      this.croupier.setLookTarget(0, 0.05);
    }
  }

  private clearNpcCards(seatIndex?: number): void {
    if (seatIndex !== undefined) {
      const list = this.npcCardMeshes.get(seatIndex);
      if (list) {
        for (const cm of list) {
          this.group.remove(cm.mesh);
          cm.dispose();
        }
        this.npcCardMeshes.delete(seatIndex);
      }
      return;
    }
    for (const list of this.npcCardMeshes.values()) {
      for (const cm of list) {
        this.group.remove(cm.mesh);
        cm.dispose();
      }
    }
    this.npcCardMeshes.clear();
  }

  private getNpcCardTarget(seatIndex: number, cardIdx: number, total: number): THREE.Vector3 {
    const side = seatIndex === 0 ? -1 : 1;
    const baseX = side * 1.12;
    const baseZ = 0.42;
    const spread = 0.16;
    const offset = (cardIdx - (total - 1) / 2) * spread;
    return new THREE.Vector3(baseX + offset, FELT_Y + 0.012 + cardIdx * 0.005, baseZ + cardIdx * 0.03);
  }

  private clearCards(): void {
    for (const cm of this.playerCardMeshes) {
      this.group.remove(cm.mesh);
      cm.dispose();
    }
    this.playerCardMeshes.length = 0;

    for (const cm of this.dealerCardMeshes) {
      this.group.remove(cm.mesh);
      cm.dispose();
    }
    this.dealerCardMeshes.length = 0;

    this.clearNpcCards();
  }

  private getPlayerCardTarget(idx: number, total: number): THREE.Vector3 {
    const spread = 0.25;
    const startX = -((total - 1) * spread) / 2;
    return new THREE.Vector3(startX + idx * spread, FELT_Y + 0.012 + idx * 0.005, 0.62);
  }

  private getDealerCardTarget(idx: number, total: number): THREE.Vector3 {
    const spread = 0.34;
    const startX = -((total - 1) * spread) / 2;
    return new THREE.Vector3(startX + idx * spread, FELT_Y + 0.012 + idx * 0.005, -0.35);
  }

  public syncState(
    state: BlackjackState,
    humanChips: number,
    event?: BlackjackEvent,
    playAudio = true
  ): void {
    this.playerChipStack.setAmount(humanChips);
    this.activeBetStack.setAmount(state.phase === 'betting' ? 0 : state.activeBet);

    // 0. Sync NPC chairs occupancy & chip stacks
    state.npcSeats.forEach((npc, i) => {
      const rival = this.sideRivals[i];
      if (rival) {
        rival.setOccupied(npc.occupied);
      }
      const stack = this.sideStacks[i];
      if (stack) {
        stack.group.visible = npc.occupied;
      }
      if (!npc.occupied) {
        this.clearNpcCards(i);
      }
    });

    // 1. New hand -> deal initial 2 player cards + 2 dealer cards (hole card face-down) + NPC cards
    if (state.handNumber !== this.lastHandNumber && state.handNumber > 0) {
      this.lastHandNumber = state.handNumber;
      this.lastPlayerCount = 0;
      this.lastDealerCount = 0;
      this.lastHoleRevealed = false;
      this.clearCards();

      this.croupier.triggerGesture('bet');
      for (const r of this.sideRivals) r.triggerGesture('idle');

      // Bet chips slide into betting circle
      this.chipFlights.spawnBetSlide(
        this.playerStackPos,
        this.playerBetPos,
        state.activeBet,
        () => {
          if (playAudio) this.audio.onChipLand?.();
        }
      );

      // Deal alternating cards with smooth arcs
      state.playerCards.forEach((card, i) => {
        const cm = new CardMesh(card, this.shoePos, new THREE.Euler(Math.PI, 0, 0), false);
        this.group.add(cm.mesh);
        this.playerCardMeshes.push(cm);
        cm.animateTo(
          this.getPlayerCardTarget(i, state.playerCards.length),
          new THREE.Euler(0.16, 0, (i - 0.5) * -0.04),
          {
            duration: 0.42,
            delay: i * 0.22,
            arcHeight: 0.26,
            onStart: () => {
              if (playAudio) this.audio.onCardSlide?.();
            },
          }
        );
      });
      this.lastPlayerCount = state.playerCards.length;

      state.dealerCards.forEach((card, i) => {
        const cm = new CardMesh(card, this.shoePos, new THREE.Euler(Math.PI, 0, 0), false);
        this.group.add(cm.mesh);
        this.dealerCardMeshes.push(cm);
        const faceUp = i === 0 || state.dealerHoleRevealed;
        cm.animateTo(
          this.getDealerCardTarget(i, state.dealerCards.length),
          new THREE.Euler(faceUp ? 0 : Math.PI, 0, 0),
          {
            duration: 0.42,
            delay: 0.11 + i * 0.22,
            arcHeight: 0.24,
            onStart: () => {
              if (playAudio) this.audio.onCardSlide?.();
            },
          }
        );
      });
      this.lastDealerCount = state.dealerCards.length;
      this.lastHoleRevealed = state.dealerHoleRevealed;

      // Deal initial cards to each occupied NPC chair
      state.npcSeats.forEach((npc, seatIdx) => {
        if (!npc.occupied || npc.cards.length === 0) return;
        const meshes: CardMesh[] = [];
        const yaw = seatIdx === 0 ? 0.42 : -0.42;
        npc.cards.forEach((card, ci) => {
          const cm = new CardMesh(card, this.shoePos, new THREE.Euler(Math.PI, yaw, 0));
          this.group.add(cm.mesh);
          meshes.push(cm);
          cm.animateTo(
            this.getNpcCardTarget(seatIdx, ci, npc.cards.length),
            new THREE.Euler(0, yaw, 0),
            {
              duration: 0.4,
              delay: 0.16 + seatIdx * 0.14 + ci * 0.16,
              arcHeight: 0.22,
            }
          );
        });
        this.npcCardMeshes.set(seatIdx, meshes);
      });
    }

    // 2. Player Hit or Double Down -> deal additional player cards
    if (state.playerCards.length > this.lastPlayerCount) {
      this.croupier.triggerGesture('bet');
      if (event?.type === 'double_down') {
        this.chipFlights.spawnBetSlide(
          this.playerStackPos,
          this.playerBetPos,
          state.activeBet / 2,
          () => {
            if (playAudio) this.audio.onChipLand?.();
          }
        );
      }

      for (let i = this.lastPlayerCount; i < state.playerCards.length; i++) {
        const card = state.playerCards[i];
        const cm = new CardMesh(card, this.shoePos, new THREE.Euler(Math.PI, 0, 0), false);
        this.group.add(cm.mesh);
        this.playerCardMeshes.push(cm);
        cm.animateTo(
          this.getPlayerCardTarget(i, state.playerCards.length),
          new THREE.Euler(0.16, 0, 0),
          {
            duration: 0.38,
            arcHeight: 0.24,
            onStart: () => {
              if (playAudio) this.audio.onCardSlide?.();
            },
          }
        );
      }
      // Gently recenter existing player cards
      for (let i = 0; i < this.lastPlayerCount; i++) {
        this.playerCardMeshes[i]?.animateTo(
          this.getPlayerCardTarget(i, state.playerCards.length),
          new THREE.Euler(0.16, 0, 0),
          { duration: 0.25, arcHeight: 0.02 }
        );
      }
      this.lastPlayerCount = state.playerCards.length;
    }

    // 3. Reveal dealer's hidden hole card
    if (state.dealerHoleRevealed && !this.lastHoleRevealed && this.dealerCardMeshes[1]) {
      this.lastHoleRevealed = true;
      this.croupier.triggerGesture('check');
      for (const r of this.sideRivals) r.setLookTarget(0, -0.05);
      this.dealerCardMeshes[1].animateTo(
        this.getDealerCardTarget(1, state.dealerCards.length),
        new THREE.Euler(0, 0, 0),
        {
          duration: 0.44,
          arcHeight: 0.18,
          onStart: () => {
            if (playAudio) this.audio.onCardSlide?.();
          },
        }
      );
    }

    // 4. Dealer Hit -> deal additional dealer cards
    if (state.dealerCards.length > this.lastDealerCount) {
      this.croupier.triggerGesture('bet');
      for (let i = this.lastDealerCount; i < state.dealerCards.length; i++) {
        const card = state.dealerCards[i];
        const cm = new CardMesh(card, this.shoePos, new THREE.Euler(Math.PI, 0, 0), false);
        this.group.add(cm.mesh);
        this.dealerCardMeshes.push(cm);
        cm.animateTo(
          this.getDealerCardTarget(i, state.dealerCards.length),
          new THREE.Euler(0, 0, 0),
          {
            duration: 0.4,
            arcHeight: 0.22,
            onStart: () => {
              if (playAudio) this.audio.onCardSlide?.();
            },
          }
        );
      }
      for (let i = 0; i < this.lastDealerCount; i++) {
        this.dealerCardMeshes[i]?.animateTo(
          this.getDealerCardTarget(i, state.dealerCards.length),
          new THREE.Euler(0, 0, 0),
          { duration: 0.25, arcHeight: 0.02 }
        );
      }
      this.lastDealerCount = state.dealerCards.length;
    }

    // 5. Hand Resolution -> penguin reactions + physical payout chip flights + NPC additional cards
    if (event?.type === 'resolved') {
      // Deal any extra cards drawn by NPCs during resolution
      state.npcSeats.forEach((npc, seatIdx) => {
        if (!npc.occupied) return;
        const existing = this.npcCardMeshes.get(seatIdx) ?? [];
        const yaw = seatIdx === 0 ? 0.42 : -0.42;
        for (let ci = existing.length; ci < npc.cards.length; ci++) {
          const cm = new CardMesh(npc.cards[ci], this.shoePos, new THREE.Euler(Math.PI, yaw, 0));
          this.group.add(cm.mesh);
          existing.push(cm);
          cm.animateTo(
            this.getNpcCardTarget(seatIdx, ci, npc.cards.length),
            new THREE.Euler(0, yaw, 0),
            { duration: 0.36, arcHeight: 0.2 }
          );
        }
        this.npcCardMeshes.set(seatIdx, existing);

        const rival = this.sideRivals[seatIdx];
        if (rival) {
          if (npc.outcome === 'blackjack' || npc.outcome === 'win') {
            rival.triggerGesture('win');
          } else if (npc.outcome === 'push') {
            rival.triggerGesture('check');
          } else if (npc.outcome === 'lose' || npc.outcome === 'bust') {
            rival.triggerGesture('lose');
          }
        }
      });

      if (state.outcome === 'blackjack' || state.outcome === 'win') {
        this.croupier.triggerGesture(state.dealerScore.isBust ? 'lose' : 'idle');
        for (const cm of this.playerCardMeshes) cm.setHighlight(true);

        // Slide winning chips from croupier tray to player stack
        this.chipFlights.spawnBetSlide(
          this.dealerTrayPos,
          this.playerStackPos,
          state.payout,
          () => {
            if (playAudio) this.audio.onChipLand?.();
          }
        );
        if (playAudio) this.audio.onWin?.();
      } else if (state.outcome === 'push') {
        this.croupier.triggerGesture('check');
        this.chipFlights.spawnBetSlide(
          this.playerBetPos,
          this.playerStackPos,
          state.activeBet,
          () => {
            if (playAudio) this.audio.onChipLand?.();
          }
        );
      } else if (state.outcome === 'lose' || state.outcome === 'bust') {
        this.croupier.triggerGesture('win');
        for (const cm of this.playerCardMeshes) cm.setHighlight(false, true);

        // Croupier collects lost chips
        this.chipFlights.spawnBetSlide(
          this.playerBetPos,
          this.dealerTrayPos,
          state.activeBet,
          () => {
            if (playAudio) this.audio.onChipLand?.();
          }
        );
        if (playAudio) this.audio.onLose?.();
      }
    }
  }

  public update(elapsed: number, dt: number): void {
    this.croupier.update(elapsed, dt);
    for (const r of this.sideRivals) {
      r.update(elapsed, dt);
    }
    for (const cm of this.playerCardMeshes) {
      cm.update(dt);
    }
    for (const cm of this.dealerCardMeshes) {
      cm.update(dt);
    }
    for (const list of this.npcCardMeshes.values()) {
      for (const cm of list) cm.update(dt);
    }
    this.chipFlights.update(dt);
  }
}
