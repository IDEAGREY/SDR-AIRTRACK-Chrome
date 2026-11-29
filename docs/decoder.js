// Mode S extended squitter at 2.4 MS/s. The input is interleaved unsigned IQ.
const blocks = Array.from({length: 5}, (_, phase) => {
  const offsets = new Uint16Array(240);
  const leading = new Float32Array(240);
  const middle = new Float32Array(240);
  for (let chip = 0; chip < 240; chip++) {
    const fifths = phase + chip * 6;
    offsets[chip] = Math.floor(fifths / 5);
    leading[chip] = (5 - fifths % 5) / 5;
    middle[chip] = 1.2 - leading[chip];
    // At these five phases a chip spans at most two samples.
  }
  return {offsets, leading, middle};
});

function chip(magnitudes, start, {offsets, leading, middle}, index) {
  const offset = start + offsets[index];
  return magnitudes[offset] * leading[index] + magnitudes[offset + 1] * middle[index];
}

const frameSamples = 289;
const charset = '#ABCDEFGHIJKLMNOPQRSTUVWXYZ#####_###############0123456789######';
const mod = (value, divisor) => ((value % divisor) + divisor) % divisor;
const signedLatitude = value => value >= 270 ? value - 360 : value;

function checksum(bytes) {
  let remainder = 0;
  for (const byte of bytes) {
    remainder ^= byte << 16;
    for (let i = 0; i < 8; i++) {
      remainder = ((remainder << 1) ^ (remainder & 0x800000 ? 0xfff409 : 0)) & 0xffffff;
    }
  }
  return remainder;
}

export class Demodulator {
  tail = new Float32Array();
  scanFrom = 0;

  push(iq) {
    const magnitudes = new Float32Array(this.tail.length + (iq.length >> 1));
    magnitudes.set(this.tail);
    for (let i = 0; i < iq.length / 2; i++) {
      const re = iq[i * 2] - 127.5;
      const im = iq[i * 2 + 1] - 127.5;
      magnitudes[this.tail.length + i] = Math.sqrt(re * re + im * im);
    }
    const messages = [];
    let start = this.scanFrom;
    for (; start + frameSamples <= magnitudes.length; start++) {
      const first = Math.max(magnitudes[start], magnitudes[start + 1]);
      if (first < 4 || first < magnitudes[start + 5] * 1.35) continue;
      for (const phase of blocks) {
        const quiet = chip(magnitudes, start, phase, 5);
        const threshold = Math.max(5, quiet * 1.15);
        const a = chip(magnitudes, start, phase, 0);
        const b = chip(magnitudes, start, phase, 2);
        const c = chip(magnitudes, start, phase, 7);
        const d = chip(magnitudes, start, phase, 9);
        const high = Math.min(a, b, c, d);
        if (high < threshold) continue;
        const low = (chip(magnitudes, start, phase, 4) + quiet +
          chip(magnitudes, start, phase, 11) + chip(magnitudes, start, phase, 13)) / 4;
        if (high < low * 1.35) continue;
        const bytes = new Uint8Array(14);
        for (let bit = 0; bit < 112; bit++) {
          const index = 16 + bit * 2;
          bytes[bit >> 3] |= Number(chip(magnitudes, start, phase, index) > chip(magnitudes, start, phase, index + 1)) << (7 - bit % 8);
          if (bit === 4 && bytes[0] >> 3 !== 17) break;
        }
        if (bytes[0] >> 3 === 17 && checksum(bytes) === 0) {
          messages.push(bytes);
          start += frameSamples - 2;
          break;
        }
      }
    }
    const retainFrom = Math.max(0, magnitudes.length - frameSamples + 1);
    this.tail = magnitudes.slice(retainFrom);
    this.scanFrom = start - retainFrom;
    return messages;
  }
}

function longitudeZones(latitude) {
  if (Math.abs(latitude) >= 87) return Math.abs(latitude) === 87 ? 2 : 1;
  const cosine = Math.cos(latitude * Math.PI / 180);
  return Math.floor(2 * Math.PI / Math.acos(1 - (1 - Math.cos(Math.PI / 30)) / (cosine * cosine)));
}

function position(even, odd, useOdd) {
  const j = Math.floor(59 * even.lat - 60 * odd.lat + 0.5);
  const latEven = signedLatitude(6 * (mod(j, 60) + even.lat));
  const latOdd = signedLatitude(360 / 59 * (mod(j, 59) + odd.lat));
  const zones = longitudeZones(latEven);
  if (Math.abs(latEven) > 90 || Math.abs(latOdd) > 90 || zones !== longitudeZones(latOdd)) return null;
  const m = Math.floor(even.lon * (zones - 1) - odd.lon * zones + 0.5);
  const n = Math.max(1, zones - Number(useOdd));
  const lon = 360 / n * (mod(m, n) + (useOdd ? odd.lon : even.lon));
  return {lat: useOdd ? latOdd : latEven, lon: lon >= 180 ? lon - 360 : lon};
}

export function readMessage(bytes, aircraft, now) {
  const bits = (start, count) => {
    let value = 0;
    for (let i = start; i < start + count; i++) value = value * 2 + ((bytes[i >> 3] >> (7 - i % 8)) & 1);
    return value;
  };
  const hex = [...bytes.slice(1, 4)].map(byte => byte.toString(16).padStart(2, '0')).join('').toUpperCase();
  const plane = aircraft.get(hex) ?? {hex};
  plane.seen = now;
  aircraft.set(hex, plane);
  const type = bits(32, 5);
  if (type >= 1 && type <= 4) {
    plane.flight = Array.from({length: 8}, (_, i) => charset[bits(40 + 6 * i, 6)]).join('').replace(/[#_]/g, ' ').trim();
  } else if ((type >= 9 && type <= 18) || (type >= 20 && type <= 22)) {
    const altitude = bits(40, 12);
    if (type <= 18 && (altitude & 16)) plane.altitude = ((altitude >> 5 << 4) | (altitude & 15)) * 25 - 1000;
    const odd = bits(53, 1);
    plane[odd ? 'odd' : 'even'] = {lat: bits(54, 17) / 131072, lon: bits(71, 17) / 131072, time: now};
    if (plane.even && plane.odd && Math.abs(plane.even.time - plane.odd.time) <= 10000) {
      const coordinates = position(plane.even, plane.odd, odd);
      if (coordinates) Object.assign(plane, coordinates, {positionTime: now});
    }
  } else if (type === 19) {
    const subtype = bits(37, 3);
    const east = bits(46, 10);
    const north = bits(57, 10);
    if ((subtype === 1 || subtype === 2) && east && north) {
      const vx = (east - 1) * (bits(45, 1) ? -1 : 1);
      const vy = (north - 1) * (bits(56, 1) ? -1 : 1);
      plane.speed = Math.round(Math.hypot(vx, vy) * (subtype === 2 ? 4 : 1));
      plane.track = Math.round(mod(Math.atan2(vx, vy) * 180 / Math.PI, 360)) % 360;
    }
    const verticalRate = bits(69, 9);
    if (verticalRate) plane.verticalRate = (verticalRate - 1) * 64 * (bits(68, 1) ? -1 : 1);
  } else if (type === 28 && bits(37, 3) === 1) {
    const digit = (low, middle, high) => bits(low, 1) + 2 * bits(middle, 1) + 4 * bits(high, 1);
    const a = digit(44, 46, 48);
    const b = digit(50, 52, 54);
    const c = digit(43, 45, 47);
    const d = digit(51, 53, 55);
    plane.squawk = '' + a + b + c + d;
  }
}
