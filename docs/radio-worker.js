import {Demodulator, readMessage} from './decoder.js';

const demodulator = new Demodulator();
const aircraft = new Map();
const size = 2048;
const windowWeights = Float64Array.from({length: size}, (_, i) => 0.5 - 0.5 * Math.cos(2 * Math.PI * i / (size - 1)));
let lastAircraft = 0;
let lastSpectrum = 0;

function fft(iq) {
  const real = new Float64Array(size);
  const imag = new Float64Array(size);
  for (let i = 0, j = 0; i < size; i++) {
    real[j] = (iq[2 * i] - 127.5) * windowWeights[i];
    imag[j] = (iq[2 * i + 1] - 127.5) * windowWeights[i];
    let bit = size >> 1;
    while (j & bit) { j ^= bit; bit >>= 1; }
    j ^= bit;
  }
  for (let len = 2; len <= size; len *= 2) {
    for (let j = 0; j < len / 2; j++) {
      const angle = -2 * Math.PI * j / len;
      const cos = Math.cos(angle);
      const sin = Math.sin(angle);
      for (let top = j; top < size; top += len) {
        const bottom = top + len / 2;
        const re = real[bottom] * cos - imag[bottom] * sin;
        const im = real[bottom] * sin + imag[bottom] * cos;
        real[bottom] = real[top] - re;
        imag[bottom] = imag[top] - im;
        real[top] += re;
        imag[top] += im;
      }
    }
  }
  const bins = new Float32Array(256).fill(-120);
  for (let i = 0; i < size; i++) {
    const bin = ((i + size / 2) % size) >> 3;
    const db = 20 * Math.log10(Math.max(0.13, Math.hypot(real[i], imag[i])) / 130000);
    bins[bin] = Math.max(bins[bin], db);
  }
  return bins;
}

self.onmessage = ({data}) => {
  const iq = new Uint8Array(data);
  const now = Date.now();
  for (const bytes of demodulator.push(iq)) readMessage(bytes, aircraft, now);
  if (now - lastSpectrum >= 200 && iq.length >= size * 2) {
    const bins = fft(iq);
    self.postMessage({bins}, [bins.buffer]);
    lastSpectrum = now;
  }
  if (now - lastAircraft >= 800) {
    for (const [hex, plane] of aircraft) if (now - plane.seen >= 30000) aircraft.delete(hex);
    self.postMessage({planes: [...aircraft.values()]});
    lastAircraft = now;
  }
  self.postMessage({ready: true});
};
