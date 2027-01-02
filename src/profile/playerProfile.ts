import type { ChibiPenguinPreset } from '../world3d/penguinChibiBuilder';

export const PROFILE_STORAGE_KEY = 'pingu_gambler_profile_v1';
export const MAX_PLAYER_NAME_LENGTH = 18;
export const DEFAULT_PLAYER_PRESET: ChibiPenguinPreset = 'vip_player';

export const ARCTIC_CASINO_NAMES: readonly string[] = [
  'PinguAllIn',
  'DonEscarcha',
  'ChispaPolar',
  'CrupierGlacial',
  'BarónFoca',
  'AsDeHielo',
  'PipFish',
  'SrBanquisa',
  'FichasNieve',
  'ReyKoi',
  'Tundra21',
  'BolaZero',
  'PicoDorado',
  'KrillVIP',
  'GlaciarJack',
  'DuqueIglú',
  'SotaÁrtica',
  'NieveFuerte',
  'AletaReal',
  'CeroBajo',
  'PokerPingu',
  'MorsaSuerte',
  'AuroraBet',
  'PoloNorte7',
];

export interface PlayerSkinOption {
  id: ChibiPenguinPreset;
  label: string;
  icon: string;
  accentHex: string;
  description: string;
}

export const PLAYER_SKIN_OPTIONS: readonly PlayerSkinOption[] = [
  {
    id: 'vip_player',
    label: 'VIP',
    icon: '🎩',
    accentHex: '#f5bd45',
    description: 'Esmoquin nocturno y chistera dorada',
  },
  {
    id: 'scarf',
    label: 'Bufanda',
    icon: '🧣',
    accentHex: '#f97316',
    description: 'Gorro alpino, jersey ártico y bufanda',
  },
  {
    id: 'tophat',
    label: 'Chistera',
    icon: '👑',
    accentHex: '#be123c',
    description: 'Frac burdeos de gala y cadena de oro',
  },
  {
    id: 'monocle',
    label: 'Monóculo',
    icon: '🧐',
    accentHex: '#7dd3fc',
    description: 'Abrigo ártico, perlas y monóculo',
  },
  {
    id: 'sunglasses',
    label: 'Gafas',
    icon: '🕶️',
    accentHex: '#f59e0b',
    description: 'Gafas oscuras y chaqueta aviador',
  },
  {
    id: 'bowtie',
    label: 'Pajarita',
    icon: '🎀',
    accentHex: '#10b981',
    description: 'Gorro esmeralda, chaleco y pajarita',
  },
];

export const VALID_PLAYER_PRESETS: ReadonlySet<ChibiPenguinPreset> = new Set(
  PLAYER_SKIN_OPTIONS.map((opt) => opt.id)
);

export interface PlayerProfile {
  name: string;
  preset: ChibiPenguinPreset;
}

export function isValidPlayerPreset(value: unknown): value is ChibiPenguinPreset {
  return typeof value === 'string' && VALID_PLAYER_PRESETS.has(value as ChibiPenguinPreset);
}

export function getSkinOption(preset: ChibiPenguinPreset): PlayerSkinOption {
  return (
    PLAYER_SKIN_OPTIONS.find((opt) => opt.id === preset) ?? PLAYER_SKIN_OPTIONS[0]
  );
}

/**
 * Generates a thematic Arctic/penguin/casino display name.
 * Pass `excludeName` when rerolling so the player always gets a fresh name.
 */
export function generateArcticCasinoName(
  excludeName?: string,
  rng: () => number = Math.random
): string {
  const normalizedExclude = excludeName?.trim().toLowerCase();
  const pool = normalizedExclude
    ? ARCTIC_CASINO_NAMES.filter((n) => n.toLowerCase() !== normalizedExclude)
    : ARCTIC_CASINO_NAMES;
  const source = pool.length > 0 ? pool : ARCTIC_CASINO_NAMES;
  const idx = Math.floor(Math.max(0, Math.min(0.999999, rng())) * source.length);
  return source[idx];
}

export function sanitizePlayerName(raw: unknown): string | null {
  if (typeof raw !== 'string') return null;
  const trimmed = raw.trim().slice(0, MAX_PLAYER_NAME_LENGTH);
  if (!trimmed || trimmed.toLowerCase() === 'tú') return null;
  return trimmed;
}

export function loadOrCreatePlayerProfile(
  useStorage = true,
  rng: () => number = Math.random
): PlayerProfile {
  let savedName: string | null = null;
  let savedPreset: ChibiPenguinPreset | null = null;

  if (useStorage) {
    try {
      if (typeof localStorage !== 'undefined') {
        const raw = localStorage.getItem(PROFILE_STORAGE_KEY);
        if (raw) {
          const parsed = JSON.parse(raw) as { name?: unknown; preset?: unknown; skinId?: unknown };
          savedName = sanitizePlayerName(parsed.name);
          const candidatePreset = parsed.preset ?? parsed.skinId;
          if (isValidPlayerPreset(candidatePreset)) {
            savedPreset = candidatePreset;
          }
        }
      }
    } catch {
      // Ignore storage read errors
    }
  }

  const profile: PlayerProfile = {
    name: savedName ?? generateArcticCasinoName(undefined, rng),
    preset: savedPreset ?? DEFAULT_PLAYER_PRESET,
  };

  if (useStorage && (!savedName || !savedPreset)) {
    savePlayerProfile(profile, true);
  }

  return profile;
}

export function savePlayerProfile(
  profile: Partial<PlayerProfile>,
  useStorage = true
): PlayerProfile {
  const cleanName = sanitizePlayerName(profile.name) ?? generateArcticCasinoName();
  const cleanPreset: ChibiPenguinPreset = isValidPlayerPreset(profile.preset)
    ? profile.preset
    : DEFAULT_PLAYER_PRESET;

  const normalized: PlayerProfile = {
    name: cleanName,
    preset: cleanPreset,
  };

  if (useStorage) {
    try {
      if (typeof localStorage !== 'undefined') {
        localStorage.setItem(
          PROFILE_STORAGE_KEY,
          JSON.stringify({
            name: normalized.name,
            preset: normalized.preset,
            skinId: normalized.preset,
          })
        );
      }
    } catch {
      // Ignore storage write errors
    }
  }

  return normalized;
}
