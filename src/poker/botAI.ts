import { evaluateHand } from './evaluator';
import {
  ActionConstraints,
  BotPersonality,
  Card,
  HandCategory,
  Player,
  PlayerAction,
  Street,
} from './types';

function clamp(v: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, v));
}

/**
 * Estimates preflop hand strength on a 0.0 - 1.0 scale.
 */
function preflopStrength(hole: Card[]): number {
  if (hole.length < 2) return 0.3;
  const [c1, c2] = hole[0].rank >= hole[1].rank ? [hole[0], hole[1]] : [hole[1], hole[0]];
  const high = c1.rank;
  const low = c2.rank;
  const suited = c1.suit === c2.suit;
  const gap = high - low;

  if (high === low) {
    // Pocket pairs: 22 ~ 0.56, 77 ~ 0.70, JJ ~ 0.86, AA ~ 0.99
    return clamp(0.52 + ((high - 2) / 12) * 0.47, 0.5, 0.99);
  }

  let score = 0.16;
  score += ((high - 2) / 12) * 0.34;
  score += ((low - 2) / 12) * 0.22;

  if (suited) score += 0.08;
  if (gap === 1) score += 0.06;
  else if (gap === 2) score += 0.03;
  else if (gap >= 5) score -= 0.05;

  // Premium broadway bump
  if (high === 14 && low >= 11) score += 0.12;
  if (high === 13 && low >= 12) score += 0.08;

  return clamp(score, 0.1, 0.95);
}

/**
 * Detects flush draw or open-ended straight draw on flop/turn.
 */
function drawBonus(hole: Card[], community: Card[]): number {
  if (community.length >= 5 || community.length < 3) return 0;
  const all = [...hole, ...community];
  let bonus = 0;

  // Flush draw (4 of same suit)
  const suitCounts = new Map<string, number>();
  for (const c of all) {
    suitCounts.set(c.suit, (suitCounts.get(c.suit) ?? 0) + 1);
  }
  for (const count of suitCounts.values()) {
    if (count === 4) {
      bonus += community.length === 3 ? 0.16 : 0.09;
      break;
    }
  }

  // Straight draw (4 distinct ranks within a 5-rank window)
  const ranks: number[] = Array.from(new Set(all.map((c) => c.rank))).sort((a, b) => a - b);
  if (ranks.includes(14)) ranks.unshift(1);
  for (let i = 0; i <= ranks.length - 4; i++) {
    if (ranks[i + 3] - ranks[i] <= 4) {
      bonus += community.length === 3 ? 0.12 : 0.06;
      break;
    }
  }

  return Math.min(bonus, 0.22);
}

/**
 * Estimates postflop hand strength on a 0.0 - 1.0 scale.
 */
function postflopStrength(hole: Card[], community: Card[]): number {
  const evaluated = evaluateHand([...hole, ...community]);
  const boardHigh = Math.max(...community.map((c) => c.rank));
  const holeHigh = Math.max(hole[0].rank, hole[1].rank);

  let base = 0.2;
  switch (evaluated.category) {
    case HandCategory.HighCard:
      base = 0.18 + (holeHigh / 14) * 0.14;
      break;
    case HandCategory.OnePair: {
      const pairRank = evaluated.tiebreakers[0];
      if (pairRank >= boardHigh) base = 0.62 + (pairRank / 14) * 0.1;
      else base = 0.44 + (pairRank / 14) * 0.12;
      break;
    }
    case HandCategory.TwoPair:
      base = 0.78 + (evaluated.tiebreakers[0] / 14) * 0.06;
      break;
    case HandCategory.ThreeOfAKind:
      base = 0.85 + (evaluated.tiebreakers[0] / 14) * 0.05;
      break;
    case HandCategory.Straight:
      base = 0.90;
      break;
    case HandCategory.Flush:
      base = 0.93;
      break;
    case HandCategory.FullHouse:
      base = 0.96;
      break;
    case HandCategory.FourOfAKind:
    case HandCategory.StraightFlush:
    case HandCategory.RoyalFlush:
      base = 0.99;
      break;
  }

  return clamp(base + drawBonus(hole, community), 0.12, 0.99);
}

interface PersonalityTuning {
  tightness: number; // higher = folds more marginal hands
  aggression: number; // higher = raises more often
  bluffRate: number; // 0..0.25
}

const PERSONALITY_PROFILES: Record<BotPersonality, PersonalityTuning> = {
  tight: { tightness: 0.1, aggression: 0.35, bluffRate: 0.05 },
  balanced: { tightness: 0.0, aggression: 0.5, bluffRate: 0.1 },
  aggressive: { tightness: -0.07, aggression: 0.72, bluffRate: 0.18 },
  tricky: { tightness: -0.02, aggression: 0.58, bluffRate: 0.16 },
};

export function decideBotAction(
  bot: Player,
  communityCards: Card[],
  street: Street,
  constraints: ActionConstraints,
  bigBlind: number
): PlayerAction {
  const profile = PERSONALITY_PROFILES[bot.personality ?? 'balanced'];
  const rawStrength =
    street === 'preflop' || communityCards.length < 3
      ? preflopStrength(bot.holeCards)
      : postflopStrength(bot.holeCards, communityCards);

  // Add slight human-like noise so bots aren't robotic
  const noise = (Math.random() - 0.5) * 0.12;
  const strength = clamp(rawStrength + noise - profile.tightness, 0.05, 0.99);

  const callAmount = constraints.callAmount;
  const potOdds =
    callAmount > 0 ? callAmount / Math.max(1, constraints.potTotal + callAmount) : 0;

  const isBluffing = Math.random() < profile.bluffRate;

  // Helper to pick a reasonable raise size
  const pickRaiseAmount = (multiplier: number): number => {
    const baseTarget = Math.max(
      constraints.minRaiseTo,
      Math.round((bot.currentBet + callAmount + Math.max(bigBlind, constraints.potTotal * multiplier)) / 5) * 5
    );
    return clamp(baseTarget, constraints.minRaiseTo, constraints.maxRaiseTo);
  };

  // Case 1: Can check for free
  if (constraints.canCheck) {
    if (constraints.canRaise) {
      if (strength >= 0.72) {
        // Tricky bots sometimes slow-play monsters
        if (bot.personality === 'tricky' && Math.random() < 0.35) {
          return { type: 'check' };
        }
        if (Math.random() < 0.45 + profile.aggression * 0.45) {
          const mult = strength > 0.88 ? 0.75 : 0.55;
          return { type: 'raise', amount: pickRaiseAmount(mult) };
        }
      } else if (isBluffing && street !== 'preflop') {
        return { type: 'raise', amount: pickRaiseAmount(0.5) };
      }
    }
    return { type: 'check' };
  }

  // Case 2: Facing a bet
  const stackRatio = callAmount / Math.max(1, bot.chips);

  // Very strong hand -> raise or call
  if (strength >= 0.8) {
    if (constraints.canRaise && Math.random() < 0.4 + profile.aggression * 0.45) {
      const mult = strength > 0.9 ? 0.9 : 0.6;
      return { type: 'raise', amount: pickRaiseAmount(mult) };
    }
    return { type: 'call' };
  }

  // Good hand -> call, occasionally raise
  if (strength >= 0.58) {
    if (
      constraints.canRaise &&
      stackRatio < 0.35 &&
      Math.random() < profile.aggression * 0.35
    ) {
      return { type: 'raise', amount: pickRaiseAmount(0.5) };
    }
    // If facing an enormous all-in with just a medium pair, think twice
    if (stackRatio > 0.7 && strength < 0.66) {
      return Math.random() < 0.45 ? { type: 'call' } : { type: 'fold' };
    }
    return { type: 'call' };
  }

  // Marginal hand -> compare against pot odds
  const requiredStrength = Math.max(0.32, potOdds + 0.14);
  if (strength >= requiredStrength && stackRatio < 0.45) {
    return { type: 'call' };
  }

  // Cheap call preflop or small bet
  if (callAmount <= bigBlind && strength >= 0.28) {
    return { type: 'call' };
  }

  // Occasional bluff raise
  if (constraints.canRaise && isBluffing && stackRatio < 0.25 && Math.random() < 0.45) {
    return { type: 'raise', amount: pickRaiseAmount(0.55) };
  }

  return { type: 'fold' };
}
