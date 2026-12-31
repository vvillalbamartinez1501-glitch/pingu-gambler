import { compareHands } from './evaluator';
import { EvaluatedHand, Player, PotSlice, ShowdownWinner } from './types';

/**
 * Calculates main pot and side pots from players' total contributions in the hand.
 * Folded players' chips stay in the pots, but folded players are not eligible to win.
 */
export function calculateSidePots(players: Player[]): PotSlice[] {
  const contributors = players.filter((p) => p.totalContribution > 0);
  if (contributors.length === 0) return [];

  const uniqueLevels = Array.from(
    new Set(contributors.map((p) => p.totalContribution))
  ).sort((a, b) => a - b);

  const rawPots: PotSlice[] = [];
  let prevLevel = 0;

  for (const level of uniqueLevels) {
    const sliceHeight = level - prevLevel;
    if (sliceHeight <= 0) continue;

    const participating = contributors.filter((p) => p.totalContribution >= level);
    const amount = sliceHeight * participating.length;
    const eligiblePlayerIds = participating
      .filter((p) => !p.folded)
      .map((p) => p.id);

    // Merge with previous pot if eligible players are identical (e.g., a folded player created a level)
    const lastPot = rawPots[rawPots.length - 1];
    if (
      lastPot &&
      lastPot.eligiblePlayerIds.length === eligiblePlayerIds.length &&
      lastPot.eligiblePlayerIds.every((id, idx) => id === eligiblePlayerIds[idx])
    ) {
      lastPot.amount += amount;
    } else if (eligiblePlayerIds.length > 0) {
      rawPots.push({ amount, eligiblePlayerIds });
    } else if (lastPot) {
      // Dead money from folded players above the highest active bet (rare edge case)
      lastPot.amount += amount;
    } else {
      // Fallback: assign to any non-folded player
      const fallback = players.filter((p) => !p.folded && !p.eliminated).map((p) => p.id);
      rawPots.push({ amount, eligiblePlayerIds: fallback });
    }

    prevLevel = level;
  }

  return rawPots;
}

/**
 * Distributes each pot slice among the best hand(s) of its eligible players.
 * Handles exact ties (split pots) and awards odd chips clockwise starting left of the dealer.
 */
export function distributePots(
  pots: PotSlice[],
  players: Player[],
  evaluations: Map<string, EvaluatedHand>,
  dealerIndex: number
): ShowdownWinner[] {
  const winners: ShowdownWinner[] = [];
  const playerMap = new Map(players.map((p) => [p.id, p]));
  const totalSeats = players.length;

  const seatDistanceFromDealer = (playerId: string): number => {
    const p = playerMap.get(playerId);
    if (!p) return totalSeats;
    return (p.seatIndex - dealerIndex - 1 + totalSeats * 2) % totalSeats;
  };

  pots.forEach((pot, potIndex) => {
    if (pot.amount <= 0) return;

    const eligible = pot.eligiblePlayerIds.filter((id) => {
      const p = playerMap.get(id);
      return p && !p.folded;
    });

    if (eligible.length === 0) return;

    if (eligible.length === 1) {
      const soleId = eligible[0];
      const evalHand = evaluations.get(soleId);
      winners.push({
        playerId: soleId,
        amount: pot.amount,
        potIndex,
        handName: evalHand ? evalHand.name : 'Por retiro',
        winningCardIds: evalHand ? evalHand.bestFive.map((c) => c.id) : [],
      });
      return;
    }

    let bestHand: EvaluatedHand | null = null;
    let potWinners: string[] = [];

    for (const id of eligible) {
      const hand = evaluations.get(id);
      if (!hand) continue;
      if (!bestHand) {
        bestHand = hand;
        potWinners = [id];
      } else {
        const cmp = compareHands(hand, bestHand);
        if (cmp > 0) {
          bestHand = hand;
          potWinners = [id];
        } else if (cmp === 0) {
          potWinners.push(id);
        }
      }
    }

    if (potWinners.length === 0) return;

    // Sort winners clockwise from left of dealer for odd chip distribution
    potWinners.sort((a, b) => seatDistanceFromDealer(a) - seatDistanceFromDealer(b));

    const baseShare = Math.floor(pot.amount / potWinners.length);
    let remainder = pot.amount % potWinners.length;

    for (const winnerId of potWinners) {
      const extra = remainder > 0 ? 1 : 0;
      if (remainder > 0) remainder--;
      const hand = evaluations.get(winnerId)!;
      winners.push({
        playerId: winnerId,
        amount: baseShare + extra,
        potIndex,
        handName: hand.name,
        winningCardIds: hand.bestFive.map((c) => c.id),
      });
    }
  });

  return winners;
}
