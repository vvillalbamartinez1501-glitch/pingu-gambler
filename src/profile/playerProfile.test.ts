import * as THREE from 'three';
import { beforeEach, describe, expect, it } from 'vitest';
import { EconomyManager } from '../economy/economyManager';
import { PlayerController } from '../world3d/playerController';
import {
  ARCTIC_CASINO_NAMES,
  DEFAULT_PLAYER_PRESET,
  generateArcticCasinoName,
  loadOrCreatePlayerProfile,
  PROFILE_STORAGE_KEY,
  savePlayerProfile,
} from './playerProfile';

function installMemoryLocalStorage() {
  const store = new Map<string, string>();
  const mockStorage = {
    getItem: (k: string) => store.get(k) ?? null,
    setItem: (k: string, v: string) => {
      store.set(k, String(v));
    },
    removeItem: (k: string) => {
      store.delete(k);
    },
    clear: () => {
      store.clear();
    },
    key: (i: number) => Array.from(store.keys())[i] ?? null,
    get length() {
      return store.size;
    },
  };
  Object.defineProperty(globalThis, 'localStorage', {
    value: mockStorage,
    configurable: true,
    writable: true,
  });
  return mockStorage;
}

describe('PlayerProfile & Arctic Casino Name Generator', () => {
  beforeEach(() => {
    installMemoryLocalStorage();
  });

  it('generates thematic Arctic casino names and avoids repeating excludeName on reroll', () => {
    const first = generateArcticCasinoName(undefined, () => 0);
    expect(ARCTIC_CASINO_NAMES).toContain(first);
    expect(first).not.toBe('Tú');

    const rerolled = generateArcticCasinoName(first, () => 0);
    expect(ARCTIC_CASINO_NAMES).toContain(rerolled);
    expect(rerolled).not.toBe(first);
  });

  it('creates and persists a profile on first load and replaces legacy "Tú" placeholder', () => {
    const created = loadOrCreatePlayerProfile(true, () => 0.25);
    expect(ARCTIC_CASINO_NAMES).toContain(created.name);
    expect(created.preset).toBe(DEFAULT_PLAYER_PRESET);

    // Reloading returns the exact same persisted profile
    const reloaded = loadOrCreatePlayerProfile(true, () => 0.9);
    expect(reloaded).toEqual(created);

    // Legacy "Tú" saved name is upgraded to a valid Arctic name
    localStorage.setItem(
      PROFILE_STORAGE_KEY,
      JSON.stringify({ name: 'Tú', preset: 'monocle' })
    );
    const upgraded = loadOrCreatePlayerProfile(true, () => 0.5);
    expect(upgraded.name).not.toBe('Tú');
    expect(ARCTIC_CASINO_NAMES).toContain(upgraded.name);
    expect(upgraded.preset).toBe('monocle');
  });

  it('persists custom name and skin in EconomyManager and preserves them across P2P economy sync', () => {
    const econ1 = new EconomyManager({ useStorage: true });
    econ1.setLocalProfile('DonEscarcha', 'sunglasses');
    expect(econ1.getLocalProfile()).toEqual({
      id: 'human',
      name: 'DonEscarcha',
      preset: 'sunglasses',
    });

    // Simulate page reload (F5)
    const econ2 = new EconomyManager({ useStorage: true });
    expect(econ2.getLocalProfile()).toEqual({
      id: 'human',
      name: 'DonEscarcha',
      preset: 'sunglasses',
    });

    // Shared pot history records the custom/Arctic name
    econ2.setMode('shared_pot');
    econ2.requestDebit(100, 'Ruleta');
    expect(econ2.getSharedPotHistory()[0].playerName).toBe('DonEscarcha');

    // Receiving a Host authoritative snapshot must NOT overwrite local chosen name/skin with fallback
    econ2.applyAuthoritativeState(
      {
        mode: 'competitive',
        startingChips: 1000,
        sharedPotBalance: 1000,
        players: [
          {
            id: 'peer-me',
            name: 'Invitado',
            preset: 'scarf',
            balance: 1250,
            activity: 'roaming',
          },
        ],
        sharedPotHistory: [],
        revision: 3,
      },
      'peer-me'
    );

    expect(econ2.getLocalProfile()).toEqual({
      id: 'human',
      name: 'DonEscarcha',
      preset: 'sunglasses',
    });
    expect(econ2.getActiveBalance()).toBe(1250);
  });

  it('swaps the 3D player rig live in PlayerController when changing skin', () => {
    const scene = new THREE.Scene();
    const dummyDom = {
      addEventListener: () => {},
    } as unknown as HTMLElement;
    const prevWindow = globalThis.window;
    Object.defineProperty(globalThis, 'window', {
      value: { addEventListener: () => {} },
      configurable: true,
      writable: true,
    });

    try {
      const saved = savePlayerProfile({ name: 'ChispaPolar', preset: 'scarf' }, true);
      const controller = new PlayerController(scene, dummyDom, {
        initialPreset: saved.preset,
        initialName: saved.name,
      });

      expect(controller.getPreset()).toBe('scarf');
      expect(controller.rig.preset).toBe('scarf');
      const initialChildren = controller.root.children.length;

      controller.setPreset('tophat');
      expect(controller.getPreset()).toBe('tophat');
      expect(controller.rig.preset).toBe('tophat');
      expect(controller.root.children.length).toBe(initialChildren);

      controller.setPreset('monocle');
      expect(controller.getPreset()).toBe('monocle');
      expect(controller.rig.preset).toBe('monocle');
      expect(controller.root.children.length).toBe(initialChildren);

      controller.dispose();
    } finally {
      Object.defineProperty(globalThis, 'window', {
        value: prevWindow,
        configurable: true,
        writable: true,
      });
    }
  });
});
