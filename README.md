# SDR AIRTRACK for Chrome

[Open SDR AIRTRACK on GitHub Pages](https://ideagrey.github.io/SDR-AIRTRACK-Chrome/).

1. Plug in a supported SDR with a 1090 MHz antenna. Close any other application using the radio.
2. Open AIRTRACK in desktop Google Chrome. On the radar screen, select **Connect receiver** and choose your dongle in Chrome's USB dialog.
3. Use **Logs** and **Waterfall** to open the original AIRTRACK views in separate tabs. Keep the radar tab open while receiving.

## Receiver compatibility

- **RTL2832U:** Fitipower FC0013, Rafael Micro R820T/R820T2/R860, and R828D tuners, including RTL-SDR Blog V3/V4. Chrome's chooser recognizes the USB IDs in Osmocom's librtlsdr device table. AIRTRACK identifies all six tuner families listed by librtlsdr. E4000 reception is experimental and requires the individual tuner to lock at 1090 MHz. [Its tuning gap varies by device](https://support.nooelec.com/hc/en-us/articles/360005807694-NESDR-SMArt-Series). FC0012 and FC2580 are identified by name, and their supported receive bands leave out 1090 MHz.
- **HackRF One:** Experimental receive-only support over WebUSB. AIRTRACK uses 2.4 MS/s to match the decoder. Hardware reception on this model has yet to be verified.

The website uses Chrome's WebUSB API. USB capture, ADS-B decoding, and the 256-bin RF waterfall run in the browser. The original map and aircraft popups use broadcast data. OpenStreetMap serves the map tiles and ADSBdb supplies optional aircraft registration, model, operator, and route information.

The radar centers on the first aircraft with a decoded position if the browser has no saved receiver coordinates.

The browser decoder handles CRC-valid ADS-B DF17 frames. An airborne position appears once complementary CPR frames arrive within ten seconds. The aircraft log records telemetry changes and retains the latest 300 entries.

USB driver from [Web RTL-SDR 3.0.7](https://github.com/jtarrio/webrtlsdr), distributed under the [Apache 2.0 license](docs/vendor/LICENSE). Map rendering uses [Leaflet](https://leafletjs.com/).

The FC0013 path is adapted from [Osmocom librtlsdr](https://github.com/osmocom/rtl-sdr/blob/master/src/tuner_fc0013.c) under [GPL-2.0-or-later](docs/vendor/rtlsdr/COPYING-FC0013).

The E4000 path is adapted from [Osmocom librtlsdr](https://github.com/osmocom/rtl-sdr/blob/master/src/tuner_e4k.c) under [GPL-2.0-or-later](docs/vendor/rtlsdr/COPYING-FC0013).
