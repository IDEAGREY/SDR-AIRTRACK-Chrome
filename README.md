# SDR AIRTRACK for Chrome

[Open the GitHub Pages dashboard](https://ideagrey.github.io/SDR-AIRTRACK-Chrome/).

1. Plug an RTL2832U RTL-SDR with a supported R820T/R828D tuner and a 1090 MHz antenna into your computer. Close any other application using the radio.
2. Open the dashboard in desktop Google Chrome.
3. Select **Connect receiver**, choose the dongle in Chrome's USB dialog, and grant access. The radar centers on the first aircraft with a decoded position.

Chrome accesses the RTL2832U using **WebUSB**. Capture, 1090 MHz ADS-B decoding, radar, aircraft logging, and the 256-bin RF waterfall run inside the browser. The receiver needs no companion server, Python, or Homebrew. The map uses bundled Leaflet and loads OpenStreetMap tiles over the internet. Aircraft data comes from your radio.

The decoder reads CRC-valid DF17 frames. Airborne position appears once complementary CPR frames arrive within ten seconds. Radar visibility depends on local reception. The session log records telemetry changes and retains the latest 300 entries. The browser version displays broadcast telemetry and omits the Mac version's external route and registration lookups.

USB driver from [Web RTL-SDR 3.0.7](https://github.com/jtarrio/webrtlsdr), distributed under the [Apache 2.0 license](docs/vendor/LICENSE).
