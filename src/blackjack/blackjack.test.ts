import { describe, expect, it } from 'vitest';
import { Card, Rank, Suit } from '../poker/types';
import { BlackjackEngine, scoreBlackjackHand } from './blackjackEngine';

function c(rank: Rank, suit: Suit): Card {
  return { rank, suit, id: `${rank}${suit[0].toUpperCase()}` };
}

describe('Blackjack Hand Scoring', () => {
  it('computes natural blackjack, soft totals, ace downgrades, bust, and split readiness', () => {
    const bj = scoreBlackjackHand([c(14, 'spades'), c(13, 'hearts')]);
    expect(bj.total).toBe(21);
    expect(bj.isBlackjack).toBe(true);
    expect(bj.isSoft).toBe(true);
    expect(bj.isBust).toBe(false);

    const soft17 = scoreBlackjackHand([c(14, 'diamonds'), c(6, 'clubs')]);
    expect(soft17.total).toBe(17);
    expect(soft17.isSoft).toBe(true);

    const downgraded = scoreBlackjackHand([c(14, 'spades'), c(8, 'hearts'), c(7, 'clubs')]);
    expect(downgraded.total).toBe(16);
    expect(downgraded.isSoft).toBe(false);
    expect(downgraded.isBust).toBe(false);

    const bust = scoreBlackjackHand([c(10, 'spades'), c(9, 'hearts'), c(5, 'diamonds')]);
    expect(bust.total).toBe(24);
    expect(bust.isBust).toBe(true);

    const pair = scoreBlackjackHand([c(13, 'spades'), c(12, 'hearts')]);
    expect(pair.canSplit).toBe(true);
  });
});

describe('BlackjackEngine Flow', () => {
  it('deals from a 6-deck shoe, plays stand + dealer turn to resolution, and computes payouts', () => {
    const engine = new BlackjackEngine();
    expect(engine.getState().shoeRemaining).toBe(312);

    const bet = engine.deal(1000);
    expect(bet).toBe(20);
    expect(engine.getState().playerCards).toHaveLength(2);
    expect(engine.getState().dealerCards).toHaveLength(2);

    if (engine.getState().phase === 'player_turn') {
      expect(engine.stand(980)).toBe(true);
      expect(engine.getState().phase).toBe('dealer_turn');
      expect(engine.getState().dealerHoleRevealed).toBe(true);

      let safety = 0;
      while (engine.getState().phase === 'dealer_turn' && safety < 15) {
        safety++;
        engine.stepDealer();
      }
    }

    const finalState = engine.getState();
    expect(finalState.phase).toBe('resolved');
    expect(finalState.dealerScore.total).toBeGreaterThanOrEqual(17);
    expect(['blackjack', 'win', 'lose', 'push']).toContain(finalState.outcome);
  });

  it('deals real cards only to occupied NPC chairs and lets you kick/call them', () => {
    const engine = new BlackjackEngine();
    expect(engine.getNpcSeats()).toHaveLength(2);
    expect(engine.setNpcOccupied(1, false)).toBe(true);

    engine.deal(1000);
    const state = engine.getState();
    // Occupied seat always receives at least 2 cards (may draw more if a natural blackjack auto-resolves the round)
    expect(state.npcSeats[0].cards.length).toBeGreaterThanOrEqual(2);
    expect(state.npcSeats[1].cards).toHaveLength(0);

    expect(engine.setNpcOccupied(1, true)).toBe(true);
    expect(engine.getNpcSeats()[1].occupied).toBe(true);
  });
});
