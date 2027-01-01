import { describe, expect, it } from 'vitest';
import {
  decodeSignalBundle,
  encodeSignalBundle,
  generateRoomCode,
  normalizeRoomCode,
  roomCodeToPeerId,
} from './protocol';

describe('WebRTC P2P Protocol & Signal Bundles', () => {
  it('generates and normalizes room codes and peer IDs consistently', () => {
    const code = generateRoomCode();
    expect(code).toMatch(/^ICE-[A-Z0-9]{4}$/);

    expect(normalizeRoomCode('ab12')).toBe('ICE-AB12');
    expect(normalizeRoomCode(' ice-xy99 ')).toBe('ICE-XY99');
    expect(roomCodeToPeerId('ICE-AB12')).toBe('pingugambler-room-iceab12');
  });

  it('encodes and decodes manual SDP offer/answer bundles cleanly', () => {
    const fakeSdp = 'v=0\r\no=- 123456 2 IN IP4 127.0.0.1\r\ns=-\r\nt=0 0\r\na=group:BUNDLE 0\r\n';
    const token = encodeSignalBundle({
      v: 1,
      kind: 'offer',
      sdp: fakeSdp,
      roomCode: 'ICE-9K2M',
    });

    expect(token.startsWith('PG1:')).toBe(true);
    const decoded = decodeSignalBundle(token);
    expect(decoded).toEqual({
      v: 1,
      kind: 'offer',
      sdp: fakeSdp,
      roomCode: 'ICE-9K2M',
    });

    expect(decodeSignalBundle('INVALID_TOKEN')).toBeNull();
    expect(decodeSignalBundle('PG1:not-valid-base64!!!')).toBeNull();
  });
});
