import { describe, expect, it } from 'vitest';
import { compareHands, evaluateHand } from './evaluator';
import { createInitialPlayers, PokerEngine } from './engine';
import { calculateSidePots, distributePots } from './pots';
import { Card, EvaluatedHand, HandCategory, Rank, Suit } from './types';

function c(rank: Rank, suit: Suit): Card {
  return { rank, suit, id: `${rank}${suit[0].toUpperCase()}` };
}

describe('Texas Holdem Hand Evaluator', () => {
  it('identifies Royal Flush over Straight Flush', () => {
    const royal = evaluateHand([
      c(14, 'spades'),
      c(13, 'spades'),
      c(12, 'spades'),
      c(11, 'spades'),
      c(10, 'spades'),
      c(2, 'hearts'),
      c(3, 'clubs'),
    ]);
    const sf = evaluateHand([
      c(13, 'hearts'),
      c(12, 'hearts'),
      c(11, 'hearts'),
      c(10, 'hearts'),
      c(9, 'hearts'),
      c(2, 'clubs'),
      c(3, 'diamonds'),
    ]);

    expect(royal.category).toBe(HandCategory.RoyalFlush);
    expect(sf.category).toBe(HandCategory.StraightFlush);
    expect(compareHands(royal, sf)).toBeGreaterThan(0);
  });

  it('identifies Ace-low wheel straight (A-2-3-4-5) and ranks it below 6-high straight', () => {
    const wheel = evaluateHand([
      c(14, 'spades'),
      c(2, 'hearts'),
      c(3, 'diamonds'),
      c(4, 'clubs'),
      c(5, 'spades'),
      c(9, 'hearts'),
      c(13, 'clubs'),
    ]);
    const sixHigh = evaluateHand([
      c(6, 'spades'),
      c(2, 'hearts'),
      c(3, 'diamonds'),
      c(4, 'clubs'),
      c(5, 'hearts'),
      c(9, 'clubs'),
      c(13, 'diamonds'),
    ]);

    expect(wheel.category).toBe(HandCategory.Straight);
    expect(wheel.tiebreakers[0]).toBe(5);
    expect(sixHigh.category).toBe(HandCategory.Straight);
    expect(sixHigh.tiebreakers[0]).toBe(6);
    expect(compareHands(sixHigh, wheel)).toBeGreaterThan(0);
  });

  it('ranks Full House, Flush, Trips, Two Pair, Pair, High Card properly', () => {
    const quads = evaluateHand([
      c(7, 'spades'), c(7, 'hearts'), c(7, 'diamonds'), c(7, 'clubs'), c(14, 'spades'),
    ]);
    const fullHouse = evaluateHand([
      c(13, 'spades'), c(13, 'hearts'), c(13, 'diamonds'), c(2, 'clubs'), c(2, 'spades'),
    ]);
    const flush = evaluateHand([
      c(14, 'hearts'), c(10, 'hearts'), c(8, 'hearts'), c(5, 'hearts'), c(2, 'hearts'),
    ]);
    const trips = evaluateHand([
      c(9, 'spades'), c(9, 'hearts'), c(9, 'diamonds'), c(14, 'clubs'), c(4, 'spades'),
    ]);
    const twoPair = evaluateHand([
      c(12, 'spades'), c(12, 'hearts'), c(4, 'diamonds'), c(4, 'clubs'), c(14, 'spades'),
    ]);
    const onePair = evaluateHand([
      c(11, 'spades'), c(11, 'hearts'), c(14, 'diamonds'), c(8, 'clubs'), c(3, 'spades'),
    ]);
    const highCard = evaluateHand([
      c(14, 'spades'), c(12, 'hearts'), c(9, 'diamonds'), c(6, 'clubs'), c(2, 'spades'),
    ]);

    expect(quads.category).toBe(HandCategory.FourOfAKind);
    expect(fullHouse.category).toBe(HandCategory.FullHouse);
    expect(flush.category).toBe(HandCategory.Flush);
    expect(trips.category).toBe(HandCategory.ThreeOfAKind);
    expect(twoPair.category).toBe(HandCategory.TwoPair);
    expect(onePair.category).toBe(HandCategory.OnePair);
    expect(highCard.category).toBe(HandCategory.HighCard);

    expect(compareHands(quads, fullHouse)).toBeGreaterThan(0);
    expect(compareHands(fullHouse, flush)).toBeGreaterThan(0);
    expect(compareHands(flush, trips)).toBeGreaterThan(0);
    expect(compareHands(trips, twoPair)).toBeGreaterThan(0);
    expect(compareHands(twoPair, onePair)).toBeGreaterThan(0);
    expect(compareHands(onePair, highCard)).toBeGreaterThan(0);
  });

  it('detects exact ties for split pots', () => {
    const board = [c(14, 'spades'), c(13, 'hearts'), c(12, 'diamonds'), c(11, 'clubs'), c(10, 'spades')];
    const p1 = evaluateHand([c(2, 'clubs'), c(3, 'hearts'), ...board]);
    const p2 = evaluateHand([c(4, 'diamonds'), c(5, 'clubs'), ...board]);
    expect(compareHands(p1, p2)).toBe(0);
  });
});

describe('Side Pots and Split Pot Distribution', () => {
  it('computes main and side pots with a short all-in and a folded contributor', () => {
    const players = createInitialPlayers(1000).slice(0, 4);
    // P0: all-in for 100
    players[0].totalContribution = 100;
    players[0].allIn = true;
    // P1: folded after putting in 200
    players[1].totalContribution = 200;
    players[1].folded = true;
    // P2: put in 500
    players[2].totalContribution = 500;
    // P3: put in 500
    players[3].totalContribution = 500;

    const pots = calculateSidePots(players);
    // Main pot: 100 * 4 = 400 (eligible: P0, P2, P3)
    // Side pot: (200-100)*3 + (500-200)*2 = 300 + 600 = 900 (eligible: P2, P3)
    expect(pots).toHaveLength(2);
    expect(pots[0].amount).toBe(400);
    expect(pots[0].eligiblePlayerIds).toEqual(['human', 'bot-2', 'bot-3']);
    expect(pots[1].amount).toBe(900);
    expect(pots[1].eligiblePlayerIds).toEqual(['bot-2', 'bot-3']);

    // Suppose P0 has the best hand (wins main pot 400), and P2 & P3 tie for side pot (450 each)
    const evals = new Map<string, EvaluatedHand>();
    evals.set('human', evaluateHand([c(14, 'spades'), c(14, 'hearts'), c(14, 'diamonds'), c(2, 'clubs'), c(3, 'spades')]));
    evals.set('bot-2', evaluateHand([c(10, 'spades'), c(10, 'hearts'), c(5, 'diamonds'), c(4, 'clubs'), c(2, 'spades')]));
    evals.set('bot-3', evaluateHand([c(10, 'diamonds'), c(10, 'clubs'), c(5, 'hearts'), c(4, 'spades'), c(2, 'clubs')]));

    const winners = distributePots(pots, players, evals, 0);
    const totalByPlayer = new Map<string, number>();
    for (const w of winners) {
      totalByPlayer.set(w.playerId, (totalByPlayer.get(w.playerId) ?? 0) + w.amount);
    }

    expect(totalByPlayer.get('human')).toBe(400);
    expect(totalByPlayer.get('bot-2')).toBe(450);
    expect(totalByPlayer.get('bot-3')).toBe(450);
  });
});

describe('PokerEngine flow', () => {
  it('deals blinds, rotates dealer, and plays a complete hand to showdown', () => {
    const engine = new PokerEngine(false);
    const started = engine.startNewHand();
    expect(started).toBe(true);

    const state = engine.getState();
    expect(state.street).toBe('preflop');
    expect(state.players.every((p) => p.holeCards.length === 2)).toBe(true);
    expect(engine.getTotalPot()).toBe(30); // SB 10 + BB 20

    // Play out hand by calling/checking everyone to showdown
    let safety = 0;
    while (engine.getState().street !== 'showdown' && safety < 60) {
      safety++;
      const s = engine.getState();
      if (s.isRunout) {
        engine.stepRunout();
        continue;
      }
      const constraints = engine.getActionConstraints();
      expect(constraints).not.toBeNull();
      if (constraints!.canCheck) {
        engine.applyAction({ type: 'check' });
      } else {
        engine.applyAction({ type: 'call' });
      }
    }

    const finalState = engine.getState();
    expect(finalState.street).toBe('showdown');
    expect(finalState.communityCards).toHaveLength(5);
    expect(finalState.winners.length).toBeGreaterThanOrEqual(1);

    // Total chips across all 5 players must always be conserved (5 * 1000 = 5000)
    const totalChips = finalState.players.reduce((sum, p) => sum + p.chips, 0);
    expect(totalChips).toBe(5000);
  });

  it('allows kicking and calling NPC penguins to customize active opponents', () => {
    const engine = new PokerEngine(false);
    expect(engine.getSeatedNpcCount()).toBe(4);

    // Kick 3 bots -> heads-up match (human + 1 bot)
    expect(engine.setSeatOccupied(2, false)).toBe(true);
    expect(engine.setSeatOccupied(3, false)).toBe(true);
    expect(engine.setSeatOccupied(4, false)).toBe(true);
    expect(engine.getSeatedNpcCount()).toBe(1);
    expect(engine.canStartNextHand()).toBe(true);

    expect(engine.startNewHand()).toBe(true);
    const state = engine.getState();
    expect(state.players[0].holeCards).toHaveLength(2);
    expect(state.players[1].holeCards).toHaveLength(2);
    expect(state.players[2].holeCards).toHaveLength(0);
    expect(state.players[3].holeCards).toHaveLength(0);
    expect(state.players[4].holeCards).toHaveLength(0);

    // Kicking the last remaining opponent mid-hand resolves the hand cleanly to showdown
    expect(engine.setSeatOccupied(1, false)).toBe(true);
    expect(engine.getSeatedNpcCount()).toBe(0);
    expect(engine.getState().street).toBe('showdown');
    expect(engine.canStartNextHand()).toBe(false);

    // Calling a penguin back enables dealing again
    expect(engine.setSeatOccupied(2, true)).toBe(true);
    expect(engine.getSeatedNpcCount()).toBe(1);
    expect(engine.canStartNextHand()).toBe(true);
  });
});
