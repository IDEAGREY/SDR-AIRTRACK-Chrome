// SPDX-License-Identifier: GPL-2.0-or-later
// 1090 MHz receive path adapted from Osmocom librtlsdr tuner_e4k.c.
// Copyright (C) 2011-2012 Harald Welte and Sylvain Munaut.
// License text is in COPYING-FC0013 (GNU GPL version 2).

const ADDRESS = 0xc8;
const STARTUP = [
  [0x00, 0x07], [0x05, 0], [0x06, 0], [0x7a, 0x96],
  [0x7e, 0x01], [0x7f, 0xfe], [0x82, 0], [0x86, 0x50],
  [0x87, 0x20], [0x88, 0x01], [0x9f, 0x7f], [0xa0, 0x07],
  [0x1d, 0x10], [0x1e, 0x04], [0x1f, 0x1a]
];

export class E4000 {
  static async maybeInit(com) {
    await com.openI2C();
    try {
      if (await com.getI2CReg(ADDRESS, 0x02).catch(() => null) !== 0x40) return null;
      const tuner = new E4000(com);
      await tuner.open();
      return tuner;
    } finally {
      await com.closeI2C();
    }
  }

  constructor(com) {
    this.com = com;
    this.clock = 28800000;
  }

  read(reg) {
    return this.com.getI2CReg(ADDRESS, reg);
  }

  write(reg, value) {
    return this.com.setI2CReg(ADDRESS, reg, value);
  }

  async update(reg, mask, value) {
    const current = await this.read(reg);
    const next = (current & ~mask) | (value & mask);
    if (next !== current) await this.write(reg, next);
  }

  async open() {
    await this.read(0).catch(() => {});
    for (const [reg, value] of STARTUP) await this.write(reg, value);
    await this.update(0x16, 0x7f, 0x01);
    await this.update(0x17, 0x3f, 0x12);
    // Closest mixer, RC and channel filters to the 2.4 MS/s capture bandwidth.
    await this.write(0x11, 0xec);
    await this.update(0x12, 0x3f, 26);
    for (const reg of [0x2d, 0x70, 0x71]) await this.update(reg, 0x03, 0);
  }

  async close() {
    await this.com.openI2C();
    try {
      await this.update(0x00, 0x02, 0);
    } finally {
      await this.com.closeI2C();
    }
  }

  setXtalFrequency(clock) {
    this.clock = clock;
  }

  getIntermediateFrequency() {
    return 0;
  }

  getMinimumFrequency() {
    return 50000000;
  }

  async setAutoGain() {
    await this.update(0x1a, 0x0f, 0x09);
    await this.update(0x20, 0x01, 0x01);
    await this.update(0x24, 0x07, 0);
  }

  async setManualGain(gain) {
    if (gain !== 19.7) throw new RangeError('AIRTRACK uses 19 dB E4000 gain');
    // E4000 gain steps differ from the FC0013. 15 dB LNA plus 4 dB mixer.
    await this.update(0x1a, 0x0f, 0);
    await this.update(0x20, 0x01, 0);
    await this.update(0x14, 0x0f, 10);
    await this.update(0x15, 0x01, 0);
  }

  async setFrequency(frequency) {
    if (frequency !== 1090000000) throw new RangeError('AIRTRACK tunes the E4000 to 1090 MHz');
    const divider = 4;
    const ratio = (frequency * divider) / this.clock;
    const integer = Math.floor(ratio);
    const fraction = Math.floor((ratio - integer) * 65536);
    await this.write(0x0d, 0x01);
    await this.write(0x09, integer);
    await this.write(0x0a, fraction & 0xff);
    await this.write(0x0b, fraction >>> 8);
    await this.write(0x78, 0x03);
    await this.update(0x07, 0x06, 0);
    await this.update(0x07, 0x06, 0x04);
    await this.update(0x10, 0x0f, 15);
    for (let attempt = 0; attempt < 4; attempt++) {
      if ((await this.read(0x07)) & 1) return this.clock * (integer + fraction / 65536) / divider;
      await new Promise(resolve => setTimeout(resolve, 10));
    }
    throw Error('E4000 could not lock at 1090 MHz. This frequency is near its hardware tuning gap.');
  }
}
