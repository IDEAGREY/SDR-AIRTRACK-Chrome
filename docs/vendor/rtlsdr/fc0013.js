// SPDX-License-Identifier: GPL-2.0-or-later
// FC0013 1090 MHz receive path adapted from Osmocom librtlsdr tuner_fc0013.c.
// Copyright (C) 2010 Fitipower Integrated Technology Inc
// Copyright (C) 2012 Hans-Frieder Vogt and Steve Markgraf

const ADDRESS = 0xc6;
const STARTUP = [0x09, 0x16, 0, 0, 0x17, 0x02, 0x2a, 0xff, 0x6e, 0xb8,
  0x82, 0xfe, 0x01, 0, 0, 0, 0, 0, 0, 0x50, 0x01];

export class FC0013 {
  static async maybeInit(com) {
    await com.openI2C();
    try {
      const id = await com.getI2CReg(ADDRESS, 0).catch(() => null);
      if (id !== 0xa3) return null;
      const tuner = new FC0013(com);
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

  read(register) {
    return this.com.getI2CReg(ADDRESS, register);
  }

  write(register, value) {
    return this.com.setI2CReg(ADDRESS, register, value);
  }

  async open() {
    for (const [index, value] of STARTUP.entries()) await this.write(index + 1, value);
  }

  async close() {}

  setXtalFrequency(clock) {
    this.clock = clock;
  }

  getIntermediateFrequency() {
    return 0;
  }

  getMinimumFrequency() {
    return 950000000;
  }

  async setAutoGain() {
    await this.write(0x0d, (await this.read(0x0d)) & ~0x08);
    await this.write(0x13, 0x0a);
  }

  async setManualGain(gain) {
    if (gain !== 19.7) throw new RangeError('AIRTRACK uses 19.7 dB FC0013 gain');
    await this.write(0x0d, (await this.read(0x0d)) | 0x08);
    await this.write(0x13, 0x0a);
    await this.write(0x14, ((await this.read(0x14)) & 0xe0) | 0x10);
  }

  async setFrequency(frequency) {
    if (frequency !== 1090000000) throw new RangeError('AIRTRACK tunes the FC0013 to 1090 MHz');
    await this.write(0x1d, ((await this.read(0x1d)) & 0xe3) | 0x1c);
    await this.write(0x07, (await this.read(0x07)) & 0xef);
    await this.write(0x14, ((await this.read(0x14)) & 0x1f) | 0x40);

    const vco = frequency * 2;
    const halfClock = Math.floor(this.clock / 2);
    const divider = Math.round(vco / halfClock);
    let prescaler = Math.floor(divider / 8);
    let swallow = divider % 8;
    if (swallow < 2) {
      swallow += 8;
      prescaler--;
    }
    let fraction = Math.floor(Math.floor((vco % halfClock) / 1000) * 32768 / Math.floor(halfClock / 1000));
    if (fraction >= 16384) fraction += 32768;
    const values = [swallow, prescaler, fraction >> 8, fraction & 0xff, 0x0f, 0x22];
    for (const [index, value] of values.entries()) await this.write(index + 1, value);
    await this.write(0x11, (await this.read(0x11)) & 0xfb);
    await this.calibrate();
    await this.write(0x0e, 0x00);
    if (((await this.read(0x0e)) & 0x3f) < 2) {
      await this.write(0x06, 0x2a);
      await this.calibrate();
    }
    return frequency;
  }

  async calibrate() {
    await this.write(0x0e, 0x80);
    await this.write(0x0e, 0x00);
  }
}
