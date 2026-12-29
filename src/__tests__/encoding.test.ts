import { decodeBase64, decodeUtf8, encodeBase64, encodeUtf8 } from '../encoding';

function makeDeterministicBytes(length: number): Uint8Array {
  const bytes = new Uint8Array(length);
  let state = 1_234_567 + length * 31;
  for (let i = 0; i < length; i += 1) {
    state = (state * 1_664_525 + 1_013_904_223) >>> 0;
    bytes[i] = state & 255;
  }
  return bytes;
}

function findBase64Mismatches(count: number): number[] {
  const mismatches: number[] = [];
  for (let len = 0; len < count; len += 1) {
    const bytes = makeDeterministicBytes(len);
    const expected = Buffer.from(bytes).toString('base64');
    const roundTrip = decodeBase64(encodeBase64(bytes));
    if (encodeBase64(bytes) !== expected || !Buffer.from(roundTrip).equals(bytes)) {
      mismatches.push(len);
    }
  }
  return mismatches;
}

describe('base64 encoding', () => {
  it('encodes empty and padded inputs', () => {
    expect(encodeBase64(new Uint8Array(0))).toBe('');
    expect(encodeBase64(new Uint8Array([65]))).toBe('QQ==');
    expect(encodeBase64(new Uint8Array([65, 66]))).toBe('QUI=');
    expect(encodeBase64(new Uint8Array([65, 66, 67]))).toBe('QUJD');
  });

  it('decodes empty and padded inputs', () => {
    expect(decodeBase64('')).toStrictEqual(new Uint8Array(0));
    expect(decodeBase64('QQ==')).toStrictEqual(new Uint8Array([65]));
    expect(decodeBase64('QUI=')).toStrictEqual(new Uint8Array([65, 66]));
    expect(decodeBase64('QUJD')).toStrictEqual(new Uint8Array([65, 66, 67]));
  });

  it('matches Node Buffer Base64 across 200 deterministic binary payloads', () => {
    expect(findBase64Mismatches(200)).toStrictEqual([]);
  });

  it('rejects malformed Base64 strings', () => {
    expect(() => decodeBase64('ABC')).toThrow(RangeError);
    expect(() => decodeBase64('AB$D')).toThrow(RangeError);
    expect(() => decodeBase64('AB\u00FF=')).toThrow(RangeError);
    expect(() => decodeBase64('A=AA')).toThrow(RangeError);
    expect(() => decodeBase64('====')).toThrow(RangeError);
  });
});

describe('utf8 encoding', () => {
  it('encodes and decodes ASCII, 2-byte, 3-byte, and 4-byte Unicode strings', () => {
    const samples = ['', 'hello BLE', 'café ñ', '日本語 ✓', '🔒📡🚀 BLE-Lite'];
    const results = samples.map((sample) => {
      const encoded = encodeUtf8(sample);
      return {
        matchesNode: Buffer.from(encoded).equals(Buffer.from(sample, 'utf8')),
        decoded: decodeUtf8(encoded),
      };
    });
    expect(results).toStrictEqual(samples.map((decoded) => ({ matchesNode: true, decoded })));
  });

  it('replaces lone UTF-16 surrogates with U+FFFD during encoding', () => {
    expect(decodeUtf8(encodeUtf8('\uD800'))).toBe('\uFFFD');
    expect(decodeUtf8(encodeUtf8('\uDC00'))).toBe('\uFFFD');
    expect(decodeUtf8(encodeUtf8('a\uD800b'))).toBe('a\uFFFDb');
  });

  it('replaces invalid lead and 2-byte UTF-8 sequences with U+FFFD', () => {
    expect(decodeUtf8(new Uint8Array([255]))).toBe('\uFFFD');
    expect(decodeUtf8(new Uint8Array([192, 128]))).toBe('\uFFFD\uFFFD');
    expect(decodeUtf8(new Uint8Array([194]))).toBe('\uFFFD');
  });

  it('replaces malformed 3-byte UTF-8 sequences with U+FFFD', () => {
    expect(decodeUtf8(new Uint8Array([224, 128, 128]))).toBe('\uFFFD\uFFFD\uFFFD');
    expect(decodeUtf8(new Uint8Array([237, 160, 128]))).toBe('\uFFFD\uFFFD\uFFFD');
    expect(decodeUtf8(new Uint8Array([226, 130]))).toBe('\uFFFD\uFFFD');
  });

  it('replaces malformed 4-byte UTF-8 sequences with U+FFFD', () => {
    expect(decodeUtf8(new Uint8Array([240, 128, 128, 128]))).toBe('\uFFFD\uFFFD\uFFFD\uFFFD');
    expect(decodeUtf8(new Uint8Array([244, 144, 128, 128]))).toBe('\uFFFD\uFFFD\uFFFD\uFFFD');
    expect(decodeUtf8(new Uint8Array([240, 159, 148]))).toBe('\uFFFD\uFFFD\uFFFD');
  });
});
