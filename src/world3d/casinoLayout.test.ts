import { describe, expect, it } from 'vitest';
import {
  ARCTIC_BAR_PLACEMENT,
  CASINO_ROOM,
  CASINO_STATIONS,
  getStationSpectatorSpot,
} from './casinoLayout';
import { Collider, GameId } from './types';

function colliderCenterAndRadius(c: Collider): { x: number; z: number; r: number } {
  if (c.kind === 'circle') {
    return { x: c.x, z: c.z, r: c.radius };
  }
  const cx = (c.minX + c.maxX) / 2;
  const cz = (c.minZ + c.maxZ) / 2;
  const r = Math.hypot((c.maxX - c.minX) / 2, (c.maxZ - c.minZ) / 2);
  return { x: cx, z: cz, r };
}

describe('casinoLayout', () => {
  const allEntries: Array<{ name: string; collider: Collider }> = [
    ...(Object.entries(CASINO_STATIONS) as Array<[GameId, (typeof CASINO_STATIONS)[GameId]]>).map(
      ([id, st]) => ({ name: id, collider: st.collider })
    ),
    { name: 'arctic_bar', collider: ARCTIC_BAR_PLACEMENT.collider },
  ];

  it('keeps every station and the Arctic Bar comfortably inside the octagonal walls', () => {
    for (const entry of allEntries) {
      const { x, z, r } = colliderCenterAndRadius(entry.collider);
      const maxExtent = Math.hypot(x, z) + r;
      expect(maxExtent, `${entry.name} extends beyond wallRadius`).toBeLessThan(
        CASINO_ROOM.wallRadius - 1.2
      );
    }
  });

  it('maintains generous walkable clearance between all stations (zero overlaps)', () => {
    for (let i = 0; i < allEntries.length; i++) {
      for (let j = i + 1; j < allEntries.length; j++) {
        const a = colliderCenterAndRadius(allEntries[i].collider);
        const b = colliderCenterAndRadius(allEntries[j].collider);
        const dist = Math.hypot(a.x - b.x, a.z - b.z);
        const clearance = dist - (a.r + b.r);
        expect(
          clearance,
          `Too little clearance between ${allEntries[i].name} and ${allEntries[j].name}`
        ).toBeGreaterThan(2.0);
      }
    }
  });

  it('places player spawn and all bot spectator spots inside walkable bounds and clear of Poker', () => {
    const spawnDist = Math.hypot(CASINO_ROOM.playerSpawn.x, CASINO_ROOM.playerSpawn.z);
    expect(spawnDist).toBeGreaterThan(4.5);
    expect(spawnDist).toBeLessThan(CASINO_ROOM.arenaRadius - 2.0);

    const perimeterGames = (Object.keys(CASINO_STATIONS) as GameId[]).filter(
      (id): id is Exclude<GameId, 'poker'> => id !== 'poker'
    );
    for (const id of perimeterGames) {
      const spot = getStationSpectatorSpot(id);
      const d = Math.hypot(spot.x, spot.z);
      expect(d, `${id} spectator spot too close to center`).toBeGreaterThan(5.0);
      expect(d, `${id} spectator spot outside arena`).toBeLessThan(CASINO_ROOM.arenaRadius - 1.0);
    }
  });
});
