import { Card, EvaluatedHand, HandCategory } from './types';

export const HAND_CATEGORY_NAMES: Record<HandCategory, string> = {
  [HandCategory.HighCard]: 'Carta Alta',
  [HandCategory.OnePair]: 'Pareja',
  [HandCategory.TwoPair]: 'Doble Pareja',
  [HandCategory.ThreeOfAKind]: 'Trío',
  [HandCategory.Straight]: 'Escalera',
  [HandCategory.Flush]: 'Color',
  [HandCategory.FullHouse]: 'Full House',
  [HandCategory.FourOfAKind]: 'Póker',
  [HandCategory.StraightFlush]: 'Escalera de Color',
  [HandCategory.RoyalFlush]: 'Escalera Real',
};

function computeScore(category: HandCategory, tiebreakers: number[]): number {
  // Base 15 encoding (ranks are 2..14), supports up to 5 tiebreakers safely within JS safe integer range
  let score = category;
  for (let i = 0; i < 5; i++) {
    score = score * 15 + (tiebreakers[i] ?? 0);
  }
  return score;
}

export function evaluateFiveCards(cards: Card[]): EvaluatedHand {
  if (cards.length !== 5) {
    throw new Error(`evaluateFiveCards requires exactly 5 cards, got ${cards.length}`);
  }

  const sorted = [...cards].sort((a, b) => b.rank - a.rank);
  const ranks = sorted.map((c) => c.rank);
  const isFlush = sorted.every((c) => c.suit === sorted[0].suit);

  // Check straight
  let isStraight = false;
  let straightHigh = 0;

  const uniqueRanks = Array.from(new Set(ranks));
  if (uniqueRanks.length === 5) {
    if (uniqueRanks[0] - uniqueRanks[4] === 4) {
      isStraight = true;
      straightHigh = uniqueRanks[0];
    } else if (
      uniqueRanks[0] === 14 &&
      uniqueRanks[1] === 5 &&
      uniqueRanks[2] === 4 &&
      uniqueRanks[3] === 3 &&
      uniqueRanks[4] === 2
    ) {
      // Wheel straight: A-2-3-4-5
      isStraight = true;
      straightHigh = 5;
    }
  }

  // Count rank frequencies
  const freqMap = new Map<number, number>();
  for (const r of ranks) {
    freqMap.set(r, (freqMap.get(r) ?? 0) + 1);
  }

  // Sort groups by frequency desc, then rank desc
  const groups = Array.from(freqMap.entries()).sort((a, b) => {
    if (b[1] !== a[1]) return b[1] - a[1];
    return b[0] - a[0];
  });

  let category: HandCategory;
  let tiebreakers: number[];

  if (isFlush && isStraight) {
    if (straightHigh === 14) {
      category = HandCategory.RoyalFlush;
      tiebreakers = [14];
    } else {
      category = HandCategory.StraightFlush;
      tiebreakers = [straightHigh];
    }
  } else if (groups[0][1] === 4) {
    category = HandCategory.FourOfAKind;
    tiebreakers = [groups[0][0], groups[1][0]];
  } else if (groups[0][1] === 3 && groups[1][1] === 2) {
    category = HandCategory.FullHouse;
    tiebreakers = [groups[0][0], groups[1][0]];
  } else if (isFlush) {
    category = HandCategory.Flush;
    tiebreakers = ranks;
  } else if (isStraight) {
    category = HandCategory.Straight;
    tiebreakers = [straightHigh];
  } else if (groups[0][1] === 3) {
    category = HandCategory.ThreeOfAKind;
    tiebreakers = [groups[0][0], groups[1][0], groups[2][0]];
  } else if (groups[0][1] === 2 && groups[1][1] === 2) {
    category = HandCategory.TwoPair;
    tiebreakers = [groups[0][0], groups[1][0], groups[2][0]];
  } else if (groups[0][1] === 2) {
    category = HandCategory.OnePair;
    tiebreakers = [groups[0][0], groups[1][0], groups[2][0], groups[3][0]];
  } else {
    category = HandCategory.HighCard;
    tiebreakers = ranks;
  }

  return {
    category,
    name: HAND_CATEGORY_NAMES[category],
    tiebreakers,
    score: computeScore(category, tiebreakers),
    bestFive: sorted,
  };
}

export function compareHands(a: EvaluatedHand, b: EvaluatedHand): number {
  return a.score - b.score;
}

/** Evaluates the best 5-card Texas Hold'em hand from 5 to 7 cards */
export function evaluateHand(cards: Card[]): EvaluatedHand {
  if (cards.length < 5) {
    throw new Error(`evaluateHand requires at least 5 cards, got ${cards.length}`);
  }
  if (cards.length === 5) {
    return evaluateFiveCards(cards);
  }

  let best: EvaluatedHand | null = null;
  const n = cards.length;
  const combo: Card[] = new Array(5);

  for (let i = 0; i < n - 4; i++) {
    combo[0] = cards[i];
    for (let j = i + 1; j < n - 3; j++) {
      combo[1] = cards[j];
      for (let k = j + 1; k < n - 2; k++) {
        combo[2] = cards[k];
        for (let l = k + 1; l < n - 1; l++) {
          combo[3] = cards[l];
          for (let m = l + 1; m < n; m++) {
            combo[4] = cards[m];
            const evaluated = evaluateFiveCards(combo);
            if (!best || evaluated.score > best.score) {
              best = evaluated;
            }
          }
        }
      }
    }
  }

  return best!;
}
