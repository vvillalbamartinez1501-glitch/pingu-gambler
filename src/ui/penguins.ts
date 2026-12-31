import { PenguinAccessory, PenguinExpression } from '../poker/types';

function renderEyes(expression: PenguinExpression, hasSunglasses: boolean): string {
  if (hasSunglasses && expression !== 'shocked') {
    return '';
  }

  switch (expression) {
    case 'happy':
      return `
        <path d="M27 37 Q31 32 35 37" fill="none" stroke="#081421" stroke-width="2.6" stroke-linecap="round"/>
        <path d="M45 37 Q49 32 53 37" fill="none" stroke="#081421" stroke-width="2.6" stroke-linecap="round"/>
        <circle cx="24" cy="41" r="2.3" fill="#fb7185" opacity="0.45"/>
        <circle cx="56" cy="41" r="2.3" fill="#fb7185" opacity="0.45"/>
      `;
    case 'folded':
      return `
        <line x1="27" y1="36" x2="35" y2="37" stroke="#081421" stroke-width="2.4" stroke-linecap="round"/>
        <line x1="45" y1="37" x2="53" y2="36" stroke="#081421" stroke-width="2.4" stroke-linecap="round"/>
      `;
    case 'thinking':
      return `
        <circle cx="31" cy="36" r="4.2" fill="#ffffff"/>
        <circle cx="49" cy="36" r="4.2" fill="#ffffff"/>
        <circle cx="32.5" cy="34.8" r="2" fill="#081421"/>
        <circle cx="50.5" cy="34.8" r="2" fill="#081421"/>
        <circle cx="33.2" cy="34" r="0.7" fill="#ffffff"/>
        <circle cx="51.2" cy="34" r="0.7" fill="#ffffff"/>
        <path d="M26 30 Q31 28 35 30" fill="none" stroke="#7dd3fc" stroke-width="1.6" stroke-linecap="round"/>
      `;
    case 'confident':
      return `
        <circle cx="31" cy="36" r="4" fill="#ffffff"/>
        <circle cx="49" cy="36" r="4" fill="#ffffff"/>
        <circle cx="31.5" cy="36.2" r="2" fill="#081421"/>
        <circle cx="49.5" cy="36.2" r="2" fill="#081421"/>
        <line x1="26" y1="31" x2="36" y2="33" stroke="#e2e8f0" stroke-width="1.8" stroke-linecap="round"/>
        <line x1="54" y1="31" x2="44" y2="33" stroke="#e2e8f0" stroke-width="1.8" stroke-linecap="round"/>
      `;
    case 'nervous':
      return `
        <circle cx="31" cy="36" r="4.6" fill="#ffffff"/>
        <circle cx="49" cy="36" r="4.6" fill="#ffffff"/>
        <circle cx="31" cy="36" r="1.6" fill="#081421"/>
        <circle cx="49" cy="36" r="1.6" fill="#081421"/>
        <path d="M59 27 C61 30 61 33 59 33 C57 33 57 30 59 27 Z" fill="#38bdf8" opacity="0.9"/>
      `;
    case 'shocked':
      return `
        <circle cx="31" cy="36" r="5" fill="#ffffff"/>
        <circle cx="49" cy="36" r="5" fill="#ffffff"/>
        <circle cx="31" cy="36" r="1.5" fill="#081421"/>
        <circle cx="49" cy="36" r="1.5" fill="#081421"/>
      `;
    default:
      return `
        <circle cx="31" cy="36" r="4.2" fill="#ffffff"/>
        <circle cx="49" cy="36" r="4.2" fill="#ffffff"/>
        <circle cx="31.4" cy="36" r="2.1" fill="#081421"/>
        <circle cx="49.4" cy="36" r="2.1" fill="#081421"/>
        <circle cx="32.2" cy="35" r="0.8" fill="#ffffff"/>
        <circle cx="50.2" cy="35" r="0.8" fill="#ffffff"/>
      `;
  }
}

function renderBeak(expression: PenguinExpression): string {
  if (expression === 'shocked') {
    return `
      <polygon points="40,47 34.5,40.5 45.5,40.5" fill="#f59e0b"/>
      <ellipse cx="40" cy="44" rx="2.6" ry="2.2" fill="#7c2d12"/>
    `;
  }
  if (expression === 'happy') {
    return `
      <polygon points="40,47.5 33.5,40 46.5,40" fill="#fbbf24"/>
      <path d="M35.5 41.2 Q40 44.5 44.5 41.2" fill="none" stroke="#b45309" stroke-width="1.2"/>
    `;
  }
  return `
    <polygon points="40,47 34,40.5 46,40.5" fill="#f59e0b"/>
    <polygon points="40,47 36,41 44,41" fill="#fbbf24" opacity="0.65"/>
  `;
}

function renderAccessory(accessory: PenguinAccessory, accentColor: string): string {
  switch (accessory) {
    case 'tophat':
      return `
        <ellipse cx="40" cy="20" rx="18" ry="3.4" fill="#111827" stroke="#334155" stroke-width="0.8"/>
        <rect x="28" y="4" width="24" height="16" rx="2.5" fill="#1e293b"/>
        <rect x="28" y="15.5" width="24" height="3.2" fill="#e5b14a"/>
        <rect x="30" y="6" width="3" height="8" rx="1" fill="#ffffff" opacity="0.14"/>
      `;
    case 'monocle':
      return `
        <circle cx="49" cy="36" r="6.2" fill="#bae6fd" fill-opacity="0.22" stroke="#f5b841" stroke-width="1.8"/>
        <path d="M55 38 Q59 46 56 56" fill="none" stroke="#f5b841" stroke-width="1.2" stroke-dasharray="2 1.5"/>
        <polygon points="40,12 35,20 45,20" fill="${accentColor}" opacity="0.9"/>
        <circle cx="40" cy="12" r="2.2" fill="#e0f2fe"/>
      `;
    case 'sunglasses':
      return `
        <rect x="23" y="31.5" width="15" height="9.2" rx="3" fill="#090d16" stroke="#94a3b8" stroke-width="1.2"/>
        <rect x="42" y="31.5" width="15" height="9.2" rx="3" fill="#090d16" stroke="#94a3b8" stroke-width="1.2"/>
        <line x1="38" y1="35" x2="42" y2="35" stroke="#94a3b8" stroke-width="1.5"/>
        <line x1="26" y1="34" x2="31" y2="39" stroke="#38bdf8" stroke-width="1.4" opacity="0.65"/>
        <line x1="45" y1="34" x2="50" y2="39" stroke="#38bdf8" stroke-width="1.4" opacity="0.65"/>
      `;
    case 'bowtie':
      return `
        <polygon points="40,56 30,51 30,61" fill="#10b981" stroke="#064e3b" stroke-width="0.9"/>
        <polygon points="40,56 50,51 50,61" fill="#10b981" stroke="#064e3b" stroke-width="0.9"/>
        <circle cx="40" cy="56" r="2.8" fill="#fbbf24"/>
      `;
    case 'scarf':
      return `
        <path d="M22 52 Q40 60 58 52 L56 59 Q40 66 24 59 Z" fill="#d97706"/>
        <path d="M24 55 Q40 62 56 55" fill="none" stroke="#fde68a" stroke-width="1.6" stroke-dasharray="4 3"/>
        <path d="M46 57 L52 57 L54 71 L47 71 Z" fill="#b45309"/>
        <line x1="48" y1="68" x2="53" y2="68" stroke="#fde68a" stroke-width="1.4"/>
      `;
  }
}

export function renderPenguinAvatar(
  accessory: PenguinAccessory,
  expression: PenguinExpression,
  accentColor: string
): string {
  const hasSunglasses = accessory === 'sunglasses';
  const crownGlow =
    expression === 'happy'
      ? `<circle cx="40" cy="40" r="36" fill="none" stroke="#fbbf24" stroke-width="2" stroke-dasharray="4 4" opacity="0.75"/>`
      : '';

  return `
    <svg class="penguin-svg expr-${expression}" viewBox="0 0 80 80" aria-hidden="true">
      <defs>
        <radialGradient id="pg-bg-${accessory}" cx="50%" cy="35%" r="65%">
          <stop offset="0%" stop-color="#193b52"/>
          <stop offset="100%" stop-color="#081521"/>
        </radialGradient>
        <linearGradient id="pg-body" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stop-color="#132235"/>
          <stop offset="100%" stop-color="#09131f"/>
        </linearGradient>
      </defs>
      <circle cx="40" cy="40" r="38" fill="url(#pg-bg-${accessory})" stroke="${accentColor}" stroke-width="1.8" stroke-opacity="0.55"/>
      ${crownGlow}
      <!-- Flippers -->
      <ellipse class="pg-wing-l" cx="17" cy="56" rx="6" ry="13" transform="rotate(20 17 56)" fill="#0f1e30"/>
      <ellipse class="pg-wing-r" cx="63" cy="56" rx="6" ry="13" transform="rotate(-20 63 56)" fill="#0f1e30"/>
      <!-- Body -->
      <ellipse cx="40" cy="58" rx="22" ry="22" fill="url(#pg-body)"/>
      <ellipse cx="40" cy="60" rx="14.5" ry="17" fill="#e8f4fc"/>
      <!-- Head -->
      <circle cx="40" cy="36" r="18.5" fill="url(#pg-body)"/>
      <!-- White cheek mask -->
      <ellipse cx="32.5" cy="38.5" rx="7.5" ry="8.5" fill="#e8f4fc"/>
      <ellipse cx="47.5" cy="38.5" rx="7.5" ry="8.5" fill="#e8f4fc"/>
      <ellipse cx="40" cy="43" rx="11" ry="6.5" fill="#e8f4fc"/>
      ${renderEyes(expression, hasSunglasses)}
      ${renderBeak(expression)}
      ${renderAccessory(accessory, accentColor)}
    </svg>
  `;
}
