import { rankToLabel, suitToSymbol } from '../poker/deck';
import { Card } from '../poker/types';

export function renderCard(
  card: Card | null,
  options: {
    faceDown?: boolean;
    size?: 'sm' | 'md' | 'lg';
    highlight?: boolean;
    dimmed?: boolean;
    dealDelayMs?: number;
  } = {}
): string {
  const {
    faceDown = false,
    size = 'md',
    highlight = false,
    dimmed = false,
    dealDelayMs = 0,
  } = options;

  const sizeClass = `card-${size}`;
  const stateClasses = [
    highlight ? 'card-highlight' : '',
    dimmed ? 'card-dimmed' : '',
  ]
    .filter(Boolean)
    .join(' ');
  const delayStyle = dealDelayMs > 0 ? `style="animation-delay:${dealDelayMs}ms"` : '';

  if (faceDown || !card) {
    return `
      <div class="playing-card card-back ${sizeClass} ${stateClasses}" ${delayStyle} aria-label="Carta boca abajo">
        <div class="card-back-inner">
          <span class="card-snowflake" aria-hidden="true">❄</span>
        </div>
      </div>
    `;
  }

  const rank = rankToLabel(card.rank);
  const symbol = suitToSymbol(card.suit);
  const isRed = card.suit === 'hearts' || card.suit === 'diamonds';
  const colorClass = isRed ? 'suit-red' : 'suit-black';

  return `
    <div class="playing-card card-front ${sizeClass} ${colorClass} ${stateClasses}" data-card-id="${card.id}" ${delayStyle} aria-label="${rank} de ${card.suit}">
      <div class="card-corner card-corner-tl">
        <span class="card-rank">${rank}</span>
        <span class="card-suit-sm">${symbol}</span>
      </div>
      <div class="card-center-pip" aria-hidden="true">${symbol}</div>
      <div class="card-corner card-corner-br">
        <span class="card-rank">${rank}</span>
        <span class="card-suit-sm">${symbol}</span>
      </div>
    </div>
  `;
}
