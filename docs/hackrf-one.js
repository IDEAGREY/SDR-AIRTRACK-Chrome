// Receive-only HackRF One USB commands, following the libhackrf host protocol.
const MODE = 1;
const SAMPLE_RATE = 6;
const FILTER_BANDWIDTH = 7;
const FREQUENCY = 16;
const AMP = 17;
const LNA_GAIN = 19;
const VGA_GAIN = 20;
const ANTENNA_POWER = 23;

function words(first, second) {
  const data = new DataView(new ArrayBuffer(8));
  data.setUint32(0, first, true);
  data.setUint32(4, second, true);
  return data;
}

export class HackRfOne {
  constructor(usb) {
    this.usb = usb;
  }

  async write(request, value = 0, index = 0, data) {
    const result = await this.usb.controlTransferOut({requestType: 'vendor', recipient: 'device', request, value, index}, data);
    if (result.status !== 'ok' || result.bytesWritten !== (data?.byteLength ?? 0)) {
      throw Error('HackRF USB control request ' + request + ' failed');
    }
  }

  async gain(request, index) {
    const result = await this.usb.controlTransferIn({requestType: 'vendor', recipient: 'device', request, value: 0, index}, 1);
    if (result.status !== 'ok' || !result.data?.byteLength || !result.data.getUint8(0)) {
      throw Error('HackRF rejected gain request ' + request);
    }
  }

  async start() {
    await this.usb.claimInterface(0);
    await this.write(MODE);
    await this.write(SAMPLE_RATE, 0, 0, words(2400000, 1));
    const bandwidth = 1750000;
    await this.write(FILTER_BANDWIDTH, bandwidth & 0xffff, bandwidth >>> 16);
    await this.write(FREQUENCY, 0, 0, words(1090, 0));
    await this.write(AMP);
    await this.write(ANTENNA_POWER);
    await this.gain(LNA_GAIN, 24);
    await this.gain(VGA_GAIN, 20);
    await this.write(MODE, 1);
  }

  async readSamples(length) {
    const result = await this.usb.transferIn(1, length * 2);
    if (result.status !== 'ok' || !result.data?.byteLength || result.data.byteLength % 2) {
      throw Error('HackRF IQ read failed (' + result.status + ')');
    }
    const data = new Uint8Array(result.data.byteLength);
    for (let i = 0; i < data.length; i++) data[i] = result.data.getUint8(i) ^ 0x80;
    return {data: data.buffer};
  }

  async stop() {
    try {
      if (this.usb.opened) await this.write(MODE);
    } finally {
      if (this.usb.opened) await this.usb.close();
    }
  }

  async close() {
    await this.stop();
  }
}
