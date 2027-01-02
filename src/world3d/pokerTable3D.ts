import * as THREE from 'three';
import type { SharedPokerViewState } from '../multiplayer/sharedTableManager';
import { Card, GameEvent, GameState, PenguinAccessory, Player, Street } from '../poker/types';
import { CardMesh } from './cardMesh';
import { ChipFlightManager, ChipStack3D } from './chipStack3D';
import { ChibiPenguinPreset } from './penguinChibiBuilder';
import { PenguinModel } from './penguinModel';

const FELT_Y = 1.045;
const COMMUNITY_CARD_SCALE = 1.42;
const COMMUNITY_CARD_SPACING = 0.6;
const COMMUNITY_CARD_Y = FELT_Y + 0.135;
const COMMUNITY_CARD_Z = 0.08;
const COMMUNITY_CARD_TILT = 0.32;

const HUMAN_CARD_SCALE = 1.24;
const BOT_CARD_SCALE = 1.12;

export interface PokerTable3DAudioHooks {
  onCardSlide?: () => void;
  onChipLand?: () => void;
  onCheck?: () => void;
  onFold?: () => void;
  onShowdown?: () => void;
  onWin?: () => void;
}

export interface SeatScreenAnchor {
  seatIndex: number;
  x: number;
  y: number;
  visible: boolean;
}

interface Seat3DLayout {
  seatIndex: number;
  chairPos: THREE.Vector3;
  chipPos: THREE.Vector3;
  betPos: THREE.Vector3;
  cardPositions: [THREE.Vector3, THREE.Vector3];
  cardFaceDownEuler: THREE.Euler;
  cardFaceUpEuler: THREE.Euler;
  dealerPuckPos: THREE.Vector3;
  accessory?: PenguinAccessory;
}

function createDealerPuckTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 128;
  canvas.height = 128;
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = '#f5b841';
  ctx.beginPath();
  ctx.arc(64, 64, 62, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = '#fffbeb';
  ctx.lineWidth = 8;
  ctx.beginPath();
  ctx.arc(64, 64, 54, 0, Math.PI * 2);
  ctx.stroke();
  ctx.fillStyle = '#09131f';
  ctx.font = 'bold 64px Georgia, serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('D', 64, 68);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export class PokerTable3D {
  public readonly group = new THREE.Group();
  private readonly audio: PokerTable3DAudioHooks;
  private readonly seats: Seat3DLayout[];
  private readonly botModels = new Map<number, PenguinModel>();
  private readonly seatPresets = new Map<number, ChibiPenguinPreset>();
  private readonly seatChipStacks = new Map<number, ChipStack3D>();
  private readonly seatBetStacks = new Map<number, ChipStack3D>();
  private readonly centerPotStack: ChipStack3D;
  private readonly chipFlights = new ChipFlightManager();
  private readonly dealerPuck: THREE.Mesh;
  private readonly dealerPuckTarget = new THREE.Vector3(0.75, FELT_Y + 0.015, 1.05);
  private readonly activeTurnRing: THREE.Mesh;

  private readonly holeCardMeshes = new Map<string, CardMesh>();
  private readonly communityCardMeshes: CardMesh[] = [];
  private readonly lastSeatBets = new Map<number, number>();
  private lastHandNumber = 0;
  private lastCommunityCount = 0;
  private lastShowdownHand = 0;
  private lastStreet: Street = 'idle';

  // Center pot sits cleanly behind the community cards so it never blocks them
  private readonly potCenterPos = new THREE.Vector3(0, FELT_Y, -0.84);
  private readonly deckOriginPos = new THREE.Vector3(-1.72, FELT_Y + 0.08, -0.92);
  private readonly tempVec = new THREE.Vector3();
  private playerSeated = false;

  constructor(audio: PokerTable3DAudioHooks = {}) {
    this.audio = audio;

    // Define 5 physical seats around the oval table
    this.seats = [
      // Seat 0: Human player (South, right in front of first-person camera)
      {
        seatIndex: 0,
        chairPos: new THREE.Vector3(0, 0, 2.85),
        chipPos: new THREE.Vector3(1.24, FELT_Y, 1.42),
        betPos: new THREE.Vector3(0.86, FELT_Y, 0.96),
        cardPositions: [
          new THREE.Vector3(-0.27, 1.42, 1.88),
          new THREE.Vector3(0.27, 1.42, 1.88),
        ],
        cardFaceDownEuler: new THREE.Euler(Math.PI, 0, 0),
        // Tilted directly toward the player's first-person eyes (+Z)
        cardFaceUpEuler: new THREE.Euler(0.84, 0, 0),
        dealerPuckPos: new THREE.Vector3(-0.88, FELT_Y + 0.016, 1.38),
      },
      // Seat 1: Sir Reginald (West-Northwest, clearly visible in first-person FOV)
      {
        seatIndex: 1,
        chairPos: new THREE.Vector3(-2.95, 0, -0.72),
        chipPos: new THREE.Vector3(-2.14, FELT_Y, -0.18),
        betPos: new THREE.Vector3(-1.78, FELT_Y, 0.18),
        cardPositions: [
          new THREE.Vector3(-2.06, FELT_Y + 0.008, -0.66),
          new THREE.Vector3(-1.78, FELT_Y + 0.008, -0.98),
        ],
        cardFaceDownEuler: new THREE.Euler(Math.PI, Math.PI / 3, 0),
        cardFaceUpEuler: new THREE.Euler(0.42, Math.PI / 6, 0),
        dealerPuckPos: new THREE.Vector3(-1.68, FELT_Y + 0.016, 0.56),
        accessory: 'tophat',
      },
      // Seat 2: Lady Frost (North-West / Top-Left)
      {
        seatIndex: 2,
        chairPos: new THREE.Vector3(-1.32, 0, -2.55),
        chipPos: new THREE.Vector3(-1.34, FELT_Y, -1.36),
        betPos: new THREE.Vector3(-0.98, FELT_Y, -0.82),
        cardPositions: [
          new THREE.Vector3(-0.82, FELT_Y + 0.008, -1.42),
          new THREE.Vector3(-0.36, FELT_Y + 0.008, -1.42),
        ],
        cardFaceDownEuler: new THREE.Euler(Math.PI, 0, 0),
        cardFaceUpEuler: new THREE.Euler(0.44, 0, 0),
        dealerPuckPos: new THREE.Vector3(-1.52, FELT_Y + 0.016, -0.98),
        accessory: 'monocle',
      },
      // Seat 3: Chill Bill (North-East / Top-Right)
      {
        seatIndex: 3,
        chairPos: new THREE.Vector3(1.32, 0, -2.55),
        chipPos: new THREE.Vector3(1.34, FELT_Y, -1.36),
        betPos: new THREE.Vector3(0.98, FELT_Y, -0.82),
        cardPositions: [
          new THREE.Vector3(0.36, FELT_Y + 0.008, -1.42),
          new THREE.Vector3(0.82, FELT_Y + 0.008, -1.42),
        ],
        cardFaceDownEuler: new THREE.Euler(Math.PI, 0, 0),
        cardFaceUpEuler: new THREE.Euler(0.44, 0, 0),
        dealerPuckPos: new THREE.Vector3(1.52, FELT_Y + 0.016, -0.98),
        accessory: 'sunglasses',
      },
      // Seat 4: Capitán Krill (East-Northeast, clearly visible in first-person FOV)
      {
        seatIndex: 4,
        chairPos: new THREE.Vector3(2.95, 0, -0.72),
        chipPos: new THREE.Vector3(2.14, FELT_Y, -0.18),
        betPos: new THREE.Vector3(1.78, FELT_Y, 0.18),
        cardPositions: [
          new THREE.Vector3(1.78, FELT_Y + 0.008, -0.98),
          new THREE.Vector3(2.06, FELT_Y + 0.008, -0.66),
        ],
        cardFaceDownEuler: new THREE.Euler(Math.PI, -Math.PI / 3, 0),
        cardFaceUpEuler: new THREE.Euler(0.42, -Math.PI / 6, 0),
        dealerPuckPos: new THREE.Vector3(1.68, FELT_Y + 0.016, 0.56),
        accessory: 'bowtie',
      },
    ];

    this.buildTableGeometry();
    this.buildSeatedPenguins();

    // Bankroll stacks + individual per-player street bet stacks
    for (const seat of this.seats) {
      const bankrollStack = new ChipStack3D(seat.chipPos, 8, { maxColumns: 4 });
      bankrollStack.setAmount(1000);
      this.seatChipStacks.set(seat.seatIndex, bankrollStack);
      this.group.add(bankrollStack.group);

      const betStack = new ChipStack3D(seat.betPos, 7, {
        maxColumns: 3,
        showLabel: true,
      });
      betStack.setAmount(0);
      this.seatBetStacks.set(seat.seatIndex, betStack);
      this.lastSeatBets.set(seat.seatIndex, 0);
      this.group.add(betStack.group);
    }

    this.centerPotStack = new ChipStack3D(this.potCenterPos, 9, {
      maxColumns: 6,
      showLabel: true,
      labelPrefix: 'BOTE ',
    });
    this.centerPotStack.setAmount(0);
    this.group.add(this.centerPotStack.group);
    this.group.add(this.chipFlights.group);

    // 3D Brass Dealer Puck
    const puckGeo = new THREE.CylinderGeometry(0.13, 0.13, 0.032, 20);
    const puckSide = new THREE.MeshStandardMaterial({ color: 0xd97706, roughness: 0.35, metalness: 0.65 });
    const puckTop = new THREE.MeshStandardMaterial({
      map: createDealerPuckTexture(),
      roughness: 0.45,
      metalness: 0.25,
    });
    this.dealerPuck = new THREE.Mesh(puckGeo, [puckSide, puckTop, puckSide]);
    this.dealerPuck.position.copy(this.dealerPuckTarget);
    this.dealerPuck.castShadow = true;
    this.group.add(this.dealerPuck);

    // Subtle 3D golden turn indicator ring highlighting the active seat's betting spot
    this.activeTurnRing = new THREE.Mesh(
      new THREE.RingGeometry(0.16, 0.21, 28),
      new THREE.MeshBasicMaterial({
        color: 0x38bdf8,
        transparent: true,
        opacity: 0.85,
        side: THREE.DoubleSide,
      })
    );
    this.activeTurnRing.rotation.x = -Math.PI / 2;
    this.activeTurnRing.position.set(0, FELT_Y + 0.008, 0);
    this.activeTurnRing.visible = false;
    this.group.add(this.activeTurnRing);
  }

  private buildTableGeometry(): void {
    const matDarkWood = new THREE.MeshStandardMaterial({
      color: 0x162230,
      roughness: 0.42,
      metalness: 0.25,
    });
    const matBrass = new THREE.MeshStandardMaterial({
      color: 0xe5b14a,
      roughness: 0.32,
      metalness: 0.78,
    });
    const matFelt = new THREE.MeshStandardMaterial({
      color: 0x0b4c53,
      roughness: 0.92,
      metalness: 0.0,
    });
    const matVelvet = new THREE.MeshStandardMaterial({
      color: 0x0f2e42,
      roughness: 0.78,
      metalness: 0.06,
    });

    // Pedestal base
    const tableBase = new THREE.Mesh(new THREE.CylinderGeometry(1.1, 1.35, 0.82, 20), matDarkWood);
    tableBase.scale.set(1.38, 1, 0.92);
    tableBase.position.y = 0.41;
    tableBase.castShadow = true;
    tableBase.receiveShadow = true;
    this.group.add(tableBase);

    // Outer padded walnut/ice rim
    const tableRim = new THREE.Mesh(new THREE.CylinderGeometry(2.26, 2.22, 0.2, 36), matDarkWood);
    tableRim.scale.set(1.36, 1, 0.92);
    tableRim.position.y = 0.92;
    tableRim.castShadow = true;
    tableRim.receiveShadow = true;
    this.group.add(tableRim);

    // Brass rail inlay
    const brassTrim = new THREE.Mesh(new THREE.TorusGeometry(2.18, 0.038, 10, 44), matBrass);
    brassTrim.rotation.x = Math.PI / 2;
    brassTrim.scale.set(1.36, 0.92, 1);
    brassTrim.position.y = 1.03;
    this.group.add(brassTrim);

    // Glacial-teal matte felt surface
    const feltTop = new THREE.Mesh(new THREE.CylinderGeometry(2.02, 2.02, 0.06, 36), matFelt);
    feltTop.scale.set(1.36, 1, 0.92);
    feltTop.position.y = 1.01;
    feltTop.receiveShadow = true;
    this.group.add(feltTop);

    // Subtle inner golden felt betting line
    const innerLine = new THREE.Mesh(new THREE.TorusGeometry(1.62, 0.008, 6, 44), matBrass);
    innerLine.rotation.x = Math.PI / 2;
    innerLine.scale.set(1.36, 0.92, 1);
    innerLine.position.y = FELT_Y + 0.002;
    this.group.add(innerLine);

    // Subtle recessed community board pad in the exact center of the table
    const boardPad = new THREE.Mesh(
      new THREE.PlaneGeometry(3.22, 0.92),
      new THREE.MeshLambertMaterial({
        color: 0x07363d,
      })
    );
    boardPad.rotation.x = -Math.PI / 2;
    boardPad.position.set(0, FELT_Y + 0.003, COMMUNITY_CARD_Z);
    boardPad.receiveShadow = true;
    this.group.add(boardPad);

    const slotBorderMat = new THREE.MeshBasicMaterial({
      color: 0xf5b841,
      transparent: true,
      opacity: 0.28,
    });
    for (let i = 0; i < 5; i++) {
      const slotX = (i - 2) * COMMUNITY_CARD_SPACING;
      const outline = new THREE.LineLoop(
        new THREE.BufferGeometry().setFromPoints([
          new THREE.Vector3(-0.27, 0, -0.37),
          new THREE.Vector3(0.27, 0, -0.37),
          new THREE.Vector3(0.27, 0, 0.37),
          new THREE.Vector3(-0.27, 0, 0.37),
        ]),
        slotBorderMat
      );
      outline.position.set(slotX, FELT_Y + 0.005, COMMUNITY_CARD_Z);
      this.group.add(outline);
    }

    // Subtle betting spot rings for each seat so player bets look anchored on the felt
    const betRingGeo = new THREE.RingGeometry(0.11, 0.135, 24);
    const betRingMat = new THREE.MeshBasicMaterial({
      color: 0xf5b841,
      transparent: true,
      opacity: 0.26,
      side: THREE.DoubleSide,
    });
    for (const seat of this.seats) {
      const ring = new THREE.Mesh(betRingGeo, betRingMat);
      ring.rotation.x = -Math.PI / 2;
      ring.position.set(seat.betPos.x, FELT_Y + 0.004, seat.betPos.z);
      this.group.add(ring);
    }

    // Decorative deck shoe on felt
    const deckBox = new THREE.Mesh(
      new THREE.BoxGeometry(0.4, 0.075, 0.56),
      new THREE.MeshStandardMaterial({ color: 0x0b253a, roughness: 0.45, metalness: 0.25 })
    );
    deckBox.position.set(this.deckOriginPos.x, FELT_Y + 0.038, this.deckOriginPos.z);
    deckBox.rotation.y = 0.25;
    deckBox.castShadow = true;
    this.group.add(deckBox);

    // 5 Luxury Velvet & Brass Chairs
    for (const seat of this.seats) {
      const chair = new THREE.Group();
      const ped = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.14, 0.48, 12), matBrass);
      ped.position.y = 0.24;
      const cushion = new THREE.Mesh(new THREE.CylinderGeometry(0.42, 0.4, 0.14, 16), matVelvet);
      cushion.position.y = 0.52;
      cushion.castShadow = true;
      cushion.receiveShadow = true;
      const back = new THREE.Mesh(new THREE.BoxGeometry(0.68, 0.65, 0.12), matVelvet);
      back.position.set(0, 0.88, -0.34);
      back.castShadow = true;
      const trim = new THREE.Mesh(new THREE.BoxGeometry(0.72, 0.05, 0.14), matBrass);
      trim.position.set(0, 1.22, -0.34);
      chair.add(ped, cushion, back, trim);

      chair.position.copy(seat.chairPos);
      chair.lookAt(0, 0, 0);
      this.group.add(chair);
    }
  }

  private buildSeatedPenguins(): void {
    const phases = [0, 0.2, 1.5, 2.8, 4.1];
    for (const seat of this.seats) {
      if (seat.seatIndex === 0 || !seat.accessory) continue;
      const model = new PenguinModel(seat.accessory, phases[seat.seatIndex], 0.96);
      model.group.position.set(seat.chairPos.x, 0.46, seat.chairPos.z);
      model.group.lookAt(0, 0.46, 0.2);
      this.botModels.set(seat.seatIndex, model);
      this.seatPresets.set(seat.seatIndex, seat.accessory);
      this.group.add(model.group);
    }
  }

  /**
   * Swaps a seat's Chibi Vinyl penguin model if a human/bot with a different preset sits there.
   */
  public setSeatPreset(seatIndex: number, preset: ChibiPenguinPreset): void {
    if (seatIndex <= 0 || seatIndex >= this.seats.length) return;
    if (this.seatPresets.get(seatIndex) === preset) return;
    const oldModel = this.botModels.get(seatIndex);
    if (oldModel) {
      this.group.remove(oldModel.group);
    }
    const seat = this.seats[seatIndex];
    const phases = [0, 0.2, 1.5, 2.8, 4.1];
    const nextModel = new PenguinModel(preset, phases[seatIndex] ?? 0.5, 0.96);
    nextModel.group.position.set(seat.chairPos.x, 0.46, seat.chairPos.z);
    nextModel.group.lookAt(0, 0.46, 0.2);
    this.botModels.set(seatIndex, nextModel);
    this.seatPresets.set(seatIndex, preset);
    this.group.add(nextModel.group);
  }

  /**
   * Synchronizes the 3D poker table with a Host-authoritative SharedPokerViewState,
   * rotating seats so `localPlayerId` always sits in front of the first-person camera (seat 0).
   */
  public syncSharedState(
    view: SharedPokerViewState,
    localPlayerId: string,
    event?: GameEvent,
    playAudio = true
  ): void {
    const snap = view.snapshot;
    const localSeatIdx = snap.seats.findIndex(
      (s) => s.seated && s.isHuman && s.id === localPlayerId
    );
    const shift = localSeatIdx >= 0 ? localSeatIdx : 0;
    const n = snap.seats.length;

    const mapIndex = (hostIdx: number): number => {
      if (hostIdx < 0) return -1;
      return (hostIdx - shift + n) % n;
    };

    const dummyCard = (seatIdx: number, r: number): Card => ({
      suit: 'spades',
      rank: 2,
      id: `hidden-${snap.handNumber}-${seatIdx}-${r}`,
    });

    const rotatedPlayers: Player[] = new Array(n);
    for (let hostIdx = 0; hostIdx < n; hostIdx++) {
      const s = snap.seats[hostIdx];
      const visualIdx = mapIndex(hostIdx);
      const isLocalSeat = visualIdx === 0;

      if (!isLocalSeat && s.seated) {
        this.setSeatPreset(visualIdx, s.preset);
      }

      let holeCards: Card[] = [];
      if (isLocalSeat && view.privatePayload?.holeCards?.length) {
        holeCards = view.privatePayload.holeCards;
      } else if (s.holeCards.length > 0) {
        holeCards = s.holeCards;
      } else if (s.hasHiddenCards) {
        holeCards = [dummyCard(visualIdx, 0), dummyCard(visualIdx, 1)];
      }

      rotatedPlayers[visualIdx] = {
        id: isLocalSeat ? 'human' : s.id,
        name: s.name,
        title: s.title,
        isHuman: isLocalSeat,
        seatIndex: visualIdx,
        accessory: s.accessory,
        accentColor: s.accentColor,
        chips: s.chips,
        holeCards,
        currentBet: s.currentBet,
        totalContribution: s.totalContribution,
        folded: s.folded,
        allIn: s.allIn,
        eliminated: s.eliminated,
        seated: s.seated,
        hasActedThisRound: s.hasActedThisRound,
        lastAction: s.lastAction,
        expression: s.expression,
        wonAmount: s.wonAmount,
        evaluatedHand: isLocalSeat ? view.privatePayload?.evaluatedHand ?? s.evaluatedHand : s.evaluatedHand,
      };
    }

    const mappedEvent: GameEvent | undefined = event
      ? {
          ...event,
          playerId: event.playerId === localPlayerId ? 'human' : event.playerId,
        }
      : undefined;

    const syntheticState: GameState = {
      handNumber: snap.handNumber,
      street: snap.street,
      smallBlind: snap.smallBlind,
      bigBlind: snap.bigBlind,
      dealerIndex: mapIndex(snap.dealerIndex),
      smallBlindIndex: mapIndex(snap.smallBlindIndex),
      bigBlindIndex: mapIndex(snap.bigBlindIndex),
      activePlayerIndex: mapIndex(snap.activePlayerIndex),
      currentBet: snap.currentBet,
      minRaiseDelta: snap.minRaiseDelta,
      communityCards: snap.communityCards,
      players: rotatedPlayers,
      pots: snap.pots,
      winners: snap.winners.map((w) => ({
        ...w,
        playerId: w.playerId === localPlayerId ? 'human' : w.playerId,
      })),
      winningCardIds: snap.winningCardIds,
      statusMessage: snap.statusMessage,
      handsWonByHuman: 0,
      isRunout: snap.isRunout,
    };

    // If showdown revealed real cards that were previously redacted placeholders, replace those meshes
    if (snap.street === 'showdown' && this.lastShowdownHand !== snap.handNumber) {
      for (const p of rotatedPlayers) {
        if (p.isHuman || p.folded || p.eliminated || p.holeCards.length < 2) continue;
        for (let r = 0; r < 2; r++) {
          const key = `${p.id}-${r}`;
          const existing = this.holeCardMeshes.get(key);
          const realCard = p.holeCards[r];
          if (existing && existing.card.id !== realCard.id) {
            const pos = existing.mesh.position.clone();
            const rot = existing.mesh.rotation.clone();
            this.group.remove(existing.mesh);
            existing.dispose();
            const revealed = new CardMesh(realCard, pos, rot, { scale: BOT_CARD_SCALE });
            this.group.add(revealed.mesh);
            this.holeCardMeshes.set(key, revealed);
          }
        }
      }
    }

    this.syncState(syntheticState, mappedEvent, playAudio);
  }

  public getBotColliders(): Array<{ kind: 'circle'; x: number; z: number; radius: number }> {
    return this.seats
      .filter((s) => s.seatIndex > 0)
      .map((s) => ({ kind: 'circle', x: s.chairPos.x, z: s.chairPos.z, radius: 0.75 }));
  }

  public getNpcChairWorldPositions(): Array<{ seatIndex: number; seatLabel: string; worldPos: THREE.Vector3 }> {
    this.group.updateMatrixWorld(true);
    const labels = ['', 'Silla Oeste', 'Silla Noroeste', 'Silla Noreste', 'Silla Este'];
    return this.seats
      .filter((s) => s.seatIndex > 0)
      .map((s) => ({
        seatIndex: s.seatIndex,
        seatLabel: labels[s.seatIndex] ?? `Silla ${s.seatIndex}`,
        worldPos: s.chairPos.clone().applyMatrix4(this.group.matrixWorld),
      }));
  }

  /** Lays player's private hole cards flat face-down when standing up, tilts them back when seated */
  public setPlayerSeated(seated: boolean): void {
    this.playerSeated = seated;
    const seat0 = this.seats[0];
    for (let r = 0; r < 2; r++) {
      const cm = this.holeCardMeshes.get(`human-${r}`);
      if (!cm) continue;
      if (seated) {
        cm.animateTo(
          seat0.cardPositions[r].clone(),
          new THREE.Euler(0.84, 0, r === 0 ? 0.07 : -0.07),
          { duration: 0.35, arcHeight: 0.08 }
        );
      } else {
        const flatPos = new THREE.Vector3(r === 0 ? -0.26 : 0.26, FELT_Y + 0.01, 1.44);
        cm.animateTo(flatPos, new THREE.Euler(Math.PI, 0, r === 0 ? 0.06 : -0.06), {
          duration: 0.32,
          arcHeight: 0.06,
        });
      }
    }
  }

  private clearAllCards(): void {
    for (const cm of this.holeCardMeshes.values()) {
      this.group.remove(cm.mesh);
      cm.dispose();
    }
    this.holeCardMeshes.clear();

    for (const cm of this.communityCardMeshes) {
      this.group.remove(cm.mesh);
      cm.dispose();
    }
    this.communityCardMeshes.length = 0;
  }

  /**
   * Synchronizes 3D table cards, chips, dealer puck, and penguin gestures with PokerEngine state.
   */
  public syncState(state: GameState, event?: GameEvent, playAudio = true): void {
    // 1. Update dealer puck target & active turn ring
    const dealerSeat = this.seats[state.dealerIndex];
    if (dealerSeat) {
      this.dealerPuckTarget.copy(dealerSeat.dealerPuckPos);
    }

    const activeSeat =
      state.street !== 'idle' && state.street !== 'showdown'
        ? this.seats[state.activePlayerIndex]
        : undefined;
    if (activeSeat) {
      this.activeTurnRing.visible = true;
      this.activeTurnRing.position.set(activeSeat.betPos.x, FELT_Y + 0.008, activeSeat.betPos.z);
    } else {
      this.activeTurnRing.visible = false;
    }

    // 2. Detect street transition -> sweep previous street's per-player bets into the center pot
    const isNewHand = state.handNumber !== this.lastHandNumber && state.handNumber > 0;
    const streetChanged =
      !isNewHand &&
      state.street !== this.lastStreet &&
      this.lastStreet !== 'idle' &&
      this.lastStreet !== 'showdown';

    if (streetChanged) {
      let sweptAny = false;
      for (const seat of this.seats) {
        const prevBet = this.lastSeatBets.get(seat.seatIndex) ?? 0;
        if (prevBet > 0) {
          sweptAny = true;
          const dest = this.potCenterPos.clone().add(
            new THREE.Vector3((Math.random() - 0.5) * 0.25, 0, (Math.random() - 0.5) * 0.16)
          );
          this.chipFlights.spawnBetSlide(seat.betPos, dest, prevBet);
        }
      }
      if (sweptAny && playAudio) {
        this.audio.onChipLand?.();
      }
    }
    this.lastStreet = state.street;

    // 3. Update bankroll stacks, per-player street bet stacks, and collected center pot
    const totalPot = state.players.reduce((sum, p) => sum + p.totalContribution, 0);
    const activeStreetBets =
      state.street === 'showdown'
        ? 0
        : state.players.reduce((sum, p) => sum + p.currentBet, 0);
    const collectedPot = Math.max(0, totalPot - activeStreetBets);
    this.centerPotStack.setAmount(state.street === 'showdown' ? totalPot : collectedPot);

    for (const p of state.players) {
      const shouldShowSeat = p.isHuman ? true : p.seated && p.chips > 0;
      const bankrollStack = this.seatChipStacks.get(p.seatIndex);
      if (bankrollStack) {
        bankrollStack.group.visible = shouldShowSeat;
        bankrollStack.setAmount(shouldShowSeat ? p.chips : 0);
      }

      const betStack = this.seatBetStacks.get(p.seatIndex);
      if (betStack) {
        const visibleBet = state.street === 'showdown' ? 0 : p.currentBet;
        betStack.setAmount(visibleBet, p.allIn && visibleBet > 0);
      }

      const model = this.botModels.get(p.seatIndex);
      if (model) {
        model.setOccupied(shouldShowSeat);
        model.setFolded(p.folded);

        // Update thinking/idle state when no one-shot gesture is triggered
        if (state.street !== 'showdown') {
          if (state.activePlayerIndex === p.seatIndex && !p.folded && !p.eliminated) {
            model.triggerGesture('thinking');
          } else if (event?.playerId !== p.id) {
            const activeSeat = this.seats[state.activePlayerIndex];
            if (activeSeat) {
              const dx = activeSeat.chairPos.x - this.seats[p.seatIndex].chairPos.x;
              model.setLookTarget(THREE.MathUtils.clamp(dx * 0.08, -0.35, 0.35), 0.08);
            }
          }
        }
      }
    }

    // 4. New hand -> deal all hole cards with smooth parabolic arcs
    if (isNewHand) {
      this.lastHandNumber = state.handNumber;
      this.lastCommunityCount = 0;
      this.lastShowdownHand = 0;
      this.clearAllCards();

      let dealIndex = 0;
      for (let round = 0; round < 2; round++) {
        for (const p of state.players) {
          if (p.eliminated || !p.holeCards[round]) continue;
          const card = p.holeCards[round];
          const seat = this.seats[p.seatIndex];
          const startEuler = new THREE.Euler(Math.PI, 0, 0);
          const scale = p.isHuman ? HUMAN_CARD_SCALE : BOT_CARD_SCALE;
          const cm = new CardMesh(card, this.deckOriginPos, startEuler, { scale });
          this.group.add(cm.mesh);
          this.holeCardMeshes.set(`${p.id}-${round}`, cm);

          const targetPos =
            p.isHuman && !this.playerSeated
              ? new THREE.Vector3(round === 0 ? -0.26 : 0.26, FELT_Y + 0.01, 1.44)
              : seat.cardPositions[round].clone();
          const targetEuler = p.isHuman
            ? this.playerSeated
              ? new THREE.Euler(0.84, 0, round === 0 ? 0.07 : -0.07)
              : new THREE.Euler(Math.PI, 0, round === 0 ? 0.06 : -0.06)
            : seat.cardFaceDownEuler.clone();

          cm.animateTo(targetPos, targetEuler, {
            duration: 0.4,
            delay: dealIndex * 0.07,
            arcHeight: 0.24,
            onStart: () => {
              if (playAudio && dealIndex % 2 === 0) {
                this.audio.onCardSlide?.();
              }
            },
          });
          dealIndex++;
        }
      }

      // Reset bot gestures for new hand
      for (const model of this.botModels.values()) {
        model.triggerGesture('idle');
      }
    }

    // 5. Deal new community cards (Flop, Turn, River) — large, tilted toward player in center of table
    if (state.communityCards.length > this.lastCommunityCount) {
      const startIdx = this.lastCommunityCount;
      for (let i = startIdx; i < state.communityCards.length; i++) {
        const card = state.communityCards[i];
        const cm = new CardMesh(
          card,
          this.deckOriginPos,
          new THREE.Euler(Math.PI, 0, 0),
          { scale: COMMUNITY_CARD_SCALE }
        );
        this.group.add(cm.mesh);
        this.communityCardMeshes.push(cm);

        const targetPos = new THREE.Vector3(
          (i - 2) * COMMUNITY_CARD_SPACING,
          COMMUNITY_CARD_Y,
          COMMUNITY_CARD_Z
        );
        cm.animateTo(targetPos, new THREE.Euler(COMMUNITY_CARD_TILT, 0, 0), {
          duration: 0.44,
          delay: (i - startIdx) * 0.12,
          arcHeight: 0.28,
          onStart: () => {
            if (playAudio) this.audio.onCardSlide?.();
          },
        });
      }
      this.lastCommunityCount = state.communityCards.length;
    }

    // 6. Event-driven animations & audio sync
    if (event) {
      const actor = state.players.find((p) => p.id === event.playerId);
      const actorSeat = actor ? this.seats[actor.seatIndex] : undefined;
      const actorModel = actor ? this.botModels.get(actor.seatIndex) : undefined;

      if (event.type === 'chip_bet' && actor && actorSeat) {
        actorModel?.triggerGesture('bet');
        const prevBet = this.lastSeatBets.get(actor.seatIndex) ?? 0;
        const betDelta = Math.max(5, actor.currentBet - prevBet);
        this.chipFlights.spawnBetSlide(actorSeat.chipPos, actorSeat.betPos, betDelta, () => {
          if (playAudio) this.audio.onChipLand?.();
        });
      } else if (event.type === 'check') {
        actorModel?.triggerGesture('check');
        if (playAudio) this.audio.onCheck?.();
      } else if (event.type === 'fold' && actor) {
        actorModel?.triggerGesture('fold');
        if (playAudio) this.audio.onFold?.();
        // Slide folded player's 3D cards face-down toward the deck muck
        for (let r = 0; r < 2; r++) {
          const cm = this.holeCardMeshes.get(`${actor.id}-${r}`);
          if (cm) {
            const muckPos = new THREE.Vector3(
              -1.45 + (Math.random() - 0.5) * 0.24,
              FELT_Y + 0.008 + r * 0.005,
              -0.88 + (Math.random() - 0.5) * 0.14
            );
            cm.animateTo(muckPos, new THREE.Euler(Math.PI, Math.random() * 0.8, 0), {
              duration: 0.38,
              arcHeight: 0.08,
            });
            cm.setHighlight(false, true);
          }
        }
      } else if (event.type === 'win') {
        if (actorModel) actorModel.triggerGesture('win');
        if (actor && actorSeat && actor.wonAmount > 0) {
          this.chipFlights.spawnBetSlide(this.potCenterPos, actorSeat.chipPos, actor.wonAmount);
        }
        if (playAudio) {
          if (event.playerId === 'human') this.audio.onWin?.();
          else this.audio.onChipLand?.();
        }
      } else if (event.type === 'showdown') {
        if (playAudio) {
          this.audio.onShowdown?.();
          if (state.players[0].wonAmount > 0) {
            setTimeout(() => this.audio.onWin?.(), 240);
          }
        }
      }
    }

    // 7. Showdown: flip surviving rivals' 3D cards face-up & tilted for readability, highlight winning 5 cards
    if (state.street === 'showdown' && this.lastShowdownHand !== state.handNumber) {
      this.lastShowdownHand = state.handNumber;
      const isRealShowdown = state.winners.some((w) => w.handName !== 'Por retiro');

      for (const p of state.players) {
        const seat = this.seats[p.seatIndex];
        const model = this.botModels.get(p.seatIndex);

        if (model && !p.eliminated) {
          if (p.wonAmount > 0) {
            model.triggerGesture('win');
          } else if (!p.folded) {
            model.triggerGesture('lose');
          }
        }

        if (p.wonAmount > 0 && seat) {
          this.chipFlights.spawnBetSlide(this.potCenterPos, seat.chipPos, p.wonAmount);
        }

        if (isRealShowdown && !p.folded && !p.isHuman) {
          for (let r = 0; r < 2; r++) {
            const cm = this.holeCardMeshes.get(`${p.id}-${r}`);
            if (cm) {
              const liftPos = seat.cardPositions[r].clone();
              liftPos.y = FELT_Y + 0.14;
              cm.animateTo(liftPos, seat.cardFaceUpEuler.clone(), {
                duration: 0.42,
                arcHeight: 0.18,
              });
            }
          }
        }

        // Highlight winning cards
        if (state.winningCardIds.length > 0) {
          for (let r = 0; r < 2; r++) {
            const cm = this.holeCardMeshes.get(`${p.id}-${r}`);
            if (cm) {
              const isWin = p.wonAmount > 0 && state.winningCardIds.includes(cm.card.id);
              cm.setHighlight(isWin, !isWin && !p.folded);
            }
          }
        }
      }

      if (state.winningCardIds.length > 0) {
        for (const cm of this.communityCardMeshes) {
          const isWin = state.winningCardIds.includes(cm.card.id);
          cm.setHighlight(isWin, !isWin);
        }
      }
    }

    // Record current bets for next diff
    for (const p of state.players) {
      this.lastSeatBets.set(p.seatIndex, state.street === 'showdown' ? 0 : p.currentBet);
    }
  }

  public getProjectedSeatAnchors(
    camera: THREE.PerspectiveCamera,
    viewportWidth: number,
    viewportHeight: number
  ): SeatScreenAnchor[] {
    const anchors: SeatScreenAnchor[] = [];
    for (const [seatIndex, model] of this.botModels.entries()) {
      if (!model.isOccupied() || !model.group.visible) {
        anchors.push({ seatIndex, x: -999, y: -999, visible: false });
        continue;
      }
      model.getHeadWorldPosition(this.tempVec);
      this.tempVec.project(camera);
      const visible = this.tempVec.z < 1 && this.tempVec.z > -1;
      const x = (this.tempVec.x * 0.5 + 0.5) * viewportWidth;
      const y = (-this.tempVec.y * 0.5 + 0.5) * viewportHeight;
      anchors.push({ seatIndex, x, y, visible });
    }
    return anchors;
  }

  public update(elapsed: number, dt: number): void {
    for (const model of this.botModels.values()) {
      model.update(elapsed, dt);
    }
    for (const cm of this.holeCardMeshes.values()) {
      cm.update(dt);
    }
    for (const cm of this.communityCardMeshes) {
      cm.update(dt);
    }
    this.chipFlights.update(dt);

    // Smoothly slide dealer puck to current dealer seat
    this.dealerPuck.position.lerp(this.dealerPuckTarget, Math.min(1, dt * 8));

    if (this.activeTurnRing.visible) {
      const pulse = 1 + Math.sin(elapsed * 5.2) * 0.09;
      this.activeTurnRing.scale.set(pulse, pulse, 1);
    }
  }
}
