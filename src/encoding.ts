const BASE64_ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';

const ZERO = 0;
const ONE = 1;
const TWO = 2;
const THREE = 3;
const FOUR = 4;
const SHIFT_TWO = 2;
const SHIFT_FOUR = 4;
const SHIFT_SIX = 6;
const SHIFT_TWELVE = 12;
const SHIFT_EIGHTEEN = 18;
const MASK_TWO_BITS = 3;
const MASK_THREE_BITS = 7;
const MASK_FOUR_BITS = 15;
const MASK_FIVE_BITS = 31;
const MASK_SIX_BITS = 63;
const MASK_BYTE = 255;

const ASCII_MAX = 127;
const TWO_BYTE_MAX = 2047;
const THREE_BYTE_MAX = 65_535;
const SURROGATE_HIGH_START = 55_296;
const SURROGATE_LOW_END = 57_343;
const REPLACEMENT_CODE_POINT = 65_533;
const UTF8_CONT_PREFIX = 128;
const UTF8_CONT_MASK = 192;
const UTF8_TWO_PREFIX = 192;
const UTF8_TWO_MASK = 224;
const UTF8_THREE_PREFIX = 224;
const UTF8_THREE_MASK = 240;
const UTF8_FOUR_PREFIX = 240;
const UTF8_FOUR_MASK = 248;
const UTF8_TWO_MIN = 128;
const UTF8_THREE_MIN = 2048;
const UTF8_FOUR_MIN = 65_536;
const UNICODE_MAX = 1_114_111;
const REPLACEMENT_CHAR = '\uFFFD';

export interface ReadonlyBytes {
  readonly length: number;
  readonly byteLength: number;
  readonly [index: number]: number;
}

function encodeBase64Block(bytes: ReadonlyBytes, index: number): string {
  const b0 = Number(bytes[index]);
  const rawB1 = bytes[index + ONE];
  const rawB2 = bytes[index + TWO];
  const b1 = rawB1 ?? ZERO;
  const b2 = rawB2 ?? ZERO;

  const c0 = BASE64_ALPHABET.charAt(b0 >> SHIFT_TWO);
  const c1 = BASE64_ALPHABET.charAt(((b0 & MASK_TWO_BITS) << SHIFT_FOUR) | (b1 >> SHIFT_FOUR));
  const c2 =
    rawB1 === undefined
      ? '='
      : BASE64_ALPHABET.charAt(((b1 & MASK_FOUR_BITS) << SHIFT_TWO) | (b2 >> SHIFT_SIX));
  const c3 = rawB2 === undefined ? '=' : BASE64_ALPHABET.charAt(b2 & MASK_SIX_BITS);
  return `${c0}${c1}${c2}${c3}`;
}

/**
 * Encodes raw bytes into standard RFC 4648 Base64 (Hermes/Node-compatible).
 */
export function encodeBase64(bytes: ReadonlyBytes): string {
  let output = '';
  for (let index = ZERO; index < bytes.length; index += THREE) {
    output += encodeBase64Block(bytes, index);
  }
  return output;
}

function getBase64Padding(base64: string): number {
  if (base64.endsWith('==')) {
    return TWO;
  }
  return base64.endsWith('=') ? ONE : ZERO;
}

function readBase64Sextet(base64: string, pos: number, isPadded: boolean): number {
  if (isPadded) {
    return ZERO;
  }
  const value = BASE64_ALPHABET.indexOf(base64.charAt(pos));
  if (value < ZERO) {
    throw new RangeError('Invalid Base64 character.');
  }
  return value;
}

function decodeBase64Block(base64: string, index: number, padding: number): readonly number[] {
  const isLast = index + FOUR === base64.length;
  const effectivePad = isLast ? padding : ZERO;
  const c0 = readBase64Sextet(base64, index, false);
  const c1 = readBase64Sextet(base64, index + ONE, false);
  const c2 = readBase64Sextet(base64, index + TWO, effectivePad === TWO);
  const c3 = readBase64Sextet(base64, index + THREE, effectivePad >= ONE);
  return [
    ((c0 << SHIFT_TWO) | (c1 >> SHIFT_FOUR)) & MASK_BYTE,
    ((c1 << SHIFT_FOUR) | (c2 >> SHIFT_TWO)) & MASK_BYTE,
    ((c2 << SHIFT_SIX) | c3) & MASK_BYTE,
  ].slice(ZERO, THREE - effectivePad);
}

/**
 * Decodes a standard RFC 4648 Base64 string into raw bytes.
 * Throws a `RangeError` if the input is malformed.
 */
export function decodeBase64(base64: string): Uint8Array {
  if (base64.length === ZERO) {
    return new Uint8Array(ZERO);
  }
  if (base64.length % FOUR !== ZERO) {
    throw new RangeError('Invalid Base64 string length.');
  }

  const padding = getBase64Padding(base64);
  const bytes: number[] = [];
  for (let index = ZERO; index < base64.length; index += FOUR) {
    bytes.push(...decodeBase64Block(base64, index, padding));
  }
  return new Uint8Array(bytes);
}

function encodeCodePoint(codePoint: number): readonly number[] {
  if (codePoint <= ASCII_MAX) {
    return [codePoint];
  }
  if (codePoint <= TWO_BYTE_MAX) {
    return [
      UTF8_TWO_PREFIX | (codePoint >> SHIFT_SIX),
      UTF8_CONT_PREFIX | (codePoint & MASK_SIX_BITS),
    ];
  }
  if (codePoint <= THREE_BYTE_MAX) {
    return [
      UTF8_THREE_PREFIX | (codePoint >> SHIFT_TWELVE),
      UTF8_CONT_PREFIX | ((codePoint >> SHIFT_SIX) & MASK_SIX_BITS),
      UTF8_CONT_PREFIX | (codePoint & MASK_SIX_BITS),
    ];
  }
  return [
    UTF8_FOUR_PREFIX | (codePoint >> SHIFT_EIGHTEEN),
    UTF8_CONT_PREFIX | ((codePoint >> SHIFT_TWELVE) & MASK_SIX_BITS),
    UTF8_CONT_PREFIX | ((codePoint >> SHIFT_SIX) & MASK_SIX_BITS),
    UTF8_CONT_PREFIX | (codePoint & MASK_SIX_BITS),
  ];
}

/**
 * Encodes a JavaScript string into UTF-8 bytes without relying on `TextEncoder`.
 */
export function encodeUtf8(text: string): Uint8Array {
  const bytes: number[] = [];
  for (let index = ZERO; index < text.length; index += ONE) {
    const raw = Number(text.codePointAt(index));
    const isLoneSurrogate = raw >= SURROGATE_HIGH_START && raw <= SURROGATE_LOW_END;
    const codePoint = isLoneSurrogate ? REPLACEMENT_CODE_POINT : raw;
    if (codePoint > THREE_BYTE_MAX) {
      index += ONE;
    }
    bytes.push(...encodeCodePoint(codePoint));
  }
  return new Uint8Array(bytes);
}

function isContinuation(byte: number | undefined): byte is number {
  return byte !== undefined && (byte & UTF8_CONT_MASK) === UTF8_CONT_PREFIX;
}

interface DecodedSequence {
  readonly char: string;
  readonly length: number;
}

function decodeTwoByte(b0: number, b1: number | undefined): DecodedSequence {
  const cp = isContinuation(b1)
    ? ((b0 & MASK_FIVE_BITS) << SHIFT_SIX) | (b1 & MASK_SIX_BITS)
    : ZERO;
  return cp >= UTF8_TWO_MIN
    ? { char: String.fromCodePoint(cp), length: TWO }
    : { char: REPLACEMENT_CHAR, length: ONE };
}

function decodeThreeByte(bytes: ReadonlyBytes, index: number, b0: number): DecodedSequence {
  const b1 = bytes[index + ONE];
  const b2 = bytes[index + TWO];
  const cp =
    isContinuation(b1) && isContinuation(b2)
      ? ((b0 & MASK_FOUR_BITS) << SHIFT_TWELVE) |
        ((b1 & MASK_SIX_BITS) << SHIFT_SIX) |
        (b2 & MASK_SIX_BITS)
      : ZERO;
  const isSurrogate = cp >= SURROGATE_HIGH_START && cp <= SURROGATE_LOW_END;
  return cp >= UTF8_THREE_MIN && !isSurrogate
    ? { char: String.fromCodePoint(cp), length: THREE }
    : { char: REPLACEMENT_CHAR, length: ONE };
}

function decodeFourByte(bytes: ReadonlyBytes, index: number, b0: number): DecodedSequence {
  const b1 = bytes[index + ONE];
  const b2 = bytes[index + TWO];
  const b3 = bytes[index + THREE];
  const cp =
    isContinuation(b1) && isContinuation(b2) && isContinuation(b3)
      ? ((b0 & MASK_THREE_BITS) << SHIFT_EIGHTEEN) |
        ((b1 & MASK_SIX_BITS) << SHIFT_TWELVE) |
        ((b2 & MASK_SIX_BITS) << SHIFT_SIX) |
        (b3 & MASK_SIX_BITS)
      : ZERO;
  return cp >= UTF8_FOUR_MIN && cp <= UNICODE_MAX
    ? { char: String.fromCodePoint(cp), length: FOUR }
    : { char: REPLACEMENT_CHAR, length: ONE };
}

function decodeNextSequence(bytes: ReadonlyBytes, index: number): DecodedSequence {
  const b0 = Number(bytes[index]);
  if (b0 <= ASCII_MAX) {
    return { char: String.fromCodePoint(b0), length: ONE };
  }
  if ((b0 & UTF8_TWO_MASK) === UTF8_TWO_PREFIX) {
    return decodeTwoByte(b0, bytes[index + ONE]);
  }
  if ((b0 & UTF8_THREE_MASK) === UTF8_THREE_PREFIX) {
    return decodeThreeByte(bytes, index, b0);
  }
  if ((b0 & UTF8_FOUR_MASK) === UTF8_FOUR_PREFIX) {
    return decodeFourByte(bytes, index, b0);
  }
  return { char: REPLACEMENT_CHAR, length: ONE };
}

/**
 * Decodes UTF-8 bytes into a JavaScript string without relying on `TextDecoder`.
 */
export function decodeUtf8(bytes: ReadonlyBytes): string {
  let result = '';
  let index = ZERO;
  while (index < bytes.length) {
    const seq = decodeNextSequence(bytes, index);
    result += seq.char;
    index += seq.length;
  }
  return result;
}
