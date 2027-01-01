import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import {
  ALL_PLAYER_ACTIVITIES,
  formatPresenceTag,
  getActivityLabel,
  PlayerPresence,
  worldModeToActivity,
} from './presence';
import { RemotePlayersManager } from '../world3d/remotePlayersManager';

describe('PlayerPresence & RemotePlayersManager', () => {
  it('supports all required lounge and game activities with readable labels', () => {
    expect(ALL_PLAYER_ACTIVITIES).toContain('roaming');
    expect(ALL_PLAYER_ACTIVITIES).toContain('poker');
    expect(ALL_PLAYER_ACTIVITIES).toContain('slots');
    expect(ALL_PLAYER_ACTIVITIES).toContain('blackjack');
    expect(ALL_PLAYER_ACTIVITIES).toContain('roulette');
    expect(ALL_PLAYER_ACTIVITIES).toContain('plinko');
    expect(ALL_PLAYER_ACTIVITIES).toContain('scratch');
    expect(ALL_PLAYER_ACTIVITIES).toContain('fish_run');
    expect(ALL_PLAYER_ACTIVITIES).toContain('dolphin_crash');
    expect(ALL_PLAYER_ACTIVITIES).toContain('dice');
    expect(ALL_PLAYER_ACTIVITIES).toContain('mines');
    expect(ALL_PLAYER_ACTIVITIES).toContain('pachinko');
    expect(ALL_PLAYER_ACTIVITIES).toContain('penalties');
    expect(ALL_PLAYER_ACTIVITIES).toContain('boxes');
    expect(ALL_PLAYER_ACTIVITIES).toContain('golf_darts');

    expect(formatPresenceTag('Ana', 'plinko')).toBe('Ana · Plinko');
    expect(formatPresenceTag('Ana', 'roaming')).toBe('Ana');
    expect(getActivityLabel('dolphin_crash')).toBe('Dolphin Crash');
    expect(worldModeToActivity('fishrun')).toBe('fish_run');
    expect(worldModeToActivity('golfdarts')).toBe('golf_darts');
    expect(worldModeToActivity('explore')).toBe('roaming');
  });

  it('instantiates, interpolates (lerp), triggers reactions, and removes remote players cleanly', () => {
    const scene = new THREE.Scene();
    const manager = new RemotePlayersManager(scene, 10);

    const ana: PlayerPresence = {
      id: 'peer-ana',
      name: 'Ana',
      preset: 'scarf',
      position: { x: 0, y: 0, z: 0 },
      rotationY: 0,
      activity: 'roaming',
      animState: 'idle',
    };

    manager.upsertPlayer(ana);
    expect(manager.getPlayerCount()).toBe(1);
    expect(manager.hasPlayer('peer-ana')).toBe(true);

    // Move target and verify smooth lerp (doesn't teleport in one frame)
    manager.upsertPlayer({
      ...ana,
      position: { x: 10, y: 0, z: -4 },
      rotationY: Math.PI / 2,
      activity: 'plinko',
      animState: 'waddle',
    });

    manager.update(0.05, 1.0);
    const mid = manager.getRenderedTransform('peer-ana')!;
    expect(mid.x).toBeGreaterThan(0);
    expect(mid.x).toBeLessThan(10);
    expect(mid.z).toBeLessThan(0);
    expect(mid.z).toBeGreaterThan(-4);

    // Trigger win reaction and verify it overrides animState temporarily then expires
    manager.triggerReaction('peer-ana', 'win', 0.5);
    expect(manager.getRenderedTransform('peer-ana')?.animState).toBe('win');

    for (let i = 0; i < 12; i++) {
      manager.update(0.06, 1.1 + i * 0.06);
    }
    const settled = manager.getRenderedTransform('peer-ana')!;
    expect(settled.animState).toBe('waddle');
    expect(settled.x).toBeGreaterThan(9.5);

    manager.removePlayer('peer-ana');
    expect(manager.getPlayerCount()).toBe(0);
    manager.dispose();
  });
});
