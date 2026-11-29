# SDR AIRTRACK for Chrome

[Open SDR AIRTRACK on GitHub Pages](https://ideagrey.github.io/SDR-AIRTRACK-Chrome/).

1. Plug in an RTL2832U RTL-SDR with a supported FC0013, R820T, or R828D tuner and a 1090 MHz antenna. Close any other application using the radio.
2. Open AIRTRACK in desktop Google Chrome. On the radar screen, select **Connect receiver** and choose your dongle in Chrome's USB dialog.
3. Use **Logs** and **Waterfall** to open the original AIRTRACK views in separate tabs. Keep the radar tab open while receiving.

The website uses Chrome's WebUSB API. USB capture, ADS-B decoding, and the 256-bin RF waterfall run in the browser. The original map and aircraft popups use broadcast data. OpenStreetMap serves the map tiles and ADSBdb supplies optional aircraft registration, model, operator, and route information.

**Settings** on the radar screen lets you enter the receiver's coordinates and toggle ADSBdb lookups. Leave the coordinates blank to center on the first aircraft with a decoded position. The browser stores these settings locally.

The browser decoder handles CRC-valid ADS-B DF17 frames. An airborne position appears once complementary CPR frames arrive within ten seconds. The aircraft log records telemetry changes and retains the latest 300 entries.

USB driver from [Web RTL-SDR 3.0.7](https://github.com/jtarrio/webrtlsdr), distributed under the [Apache 2.0 license](docs/vendor/LICENSE). Map rendering uses [Leaflet](https://leafletjs.com/).

The FC0013 path is adapted from [Osmocom librtlsdr](https://github.com/osmocom/rtl-sdr/blob/master/src/tuner_fc0013.c) under [GPL-2.0-or-later](docs/vendor/rtlsdr/COPYING-FC0013).
