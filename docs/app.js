const connect = document.getElementById('connect-receiver');
const usbStatus = document.getElementById('receiver-status');
let session;

async function run(current) {
  const usb = current.usb = await navigator.usb.requestDevice({
    filters: receiverUsbFilters
  });
  usbStatus.textContent = 'OPENING ' + (usb.productName || 'RTL-SDR');
  await usb.open();
  if (!usb.configuration) await usb.selectConfiguration(1);
  usbStatus.textContent = 'TUNING 1090 MHz';
  if (usb.vendorId === hackrfOneUsbId.vendorId && usb.productId === hackrfOneUsbId.productId) {
    const {HackRfOne} = await import('./hackrf-one.js');
    current.radio = new HackRfOne(usb);
    await current.radio.start();
  } else {
    const {RTL2832U} = await import('./vendor/rtlsdr/rtl2832u.js?v=rtl-tuners');
    current.radio = await RTL2832U.open(usb);
    await current.radio.setSampleRate(2400000);
    await current.radio.setCenterFrequency(1090000000);
    await current.radio.setGain(19.7);
    await current.radio.resetBuffer();
  }

  const worker = current.worker = new Worker('./radio-worker.js', {type: 'module'});
  connect.textContent = 'Disconnect';
  connect.disabled = false;
  while (!current.stopping) {
    const block = await current.radio.readSamples(65536);
    if (current.stopping) break;
    if (!block.data.byteLength) throw Error('The receiver returned no IQ samples.');
    await new Promise((resolve, reject) => {
      worker.onerror = error => reject(new Error(error.message || 'Radio processing stopped.'));
      worker.onmessage = ({data}) => {
        if (data.bins) publishFeed('/spectrum.json', {time: Date.now() / 1000, bins: data.bins});
        if (data.planes) {
          const now = Date.now();
          const aircraft = data.planes.map(p => ({
            hex: p.hex, flight: p.flight, alt_baro: p.altitude, gs: p.speed, track: p.track,
            baro_rate: p.verticalRate, squawk: p.squawk, lat: p.lat, lon: p.lon,
            seen: (now - p.seen) / 1000, seen_pos: (now - p.positionTime) / 1000
          }));
          publishFeed('/aircraft.json', {now: now / 1000, aircraft});
          updateEnrichment(aircraft);
        }
        if (data.ready) resolve();
      };
      worker.postMessage(block.data, [block.data]);
    });
    if (!current.stopping) usbStatus.textContent = 'USB CONNECTED';
  }
}

if (!navigator.usb) {
  connect.disabled = true;
  usbStatus.textContent = 'OPEN IN GOOGLE CHROME';
}
connect.addEventListener('click', async () => {
  if (session) {
    session.stopping = true;
    connect.disabled = true;
    usbStatus.textContent = 'DISCONNECTING';
    session.stopPromise = (session.radio?.stop?.() ?? session.usb?.close()).catch(() => {});
    return;
  }
  const current = session = {stopping: false};
  connect.disabled = true;
  usbStatus.textContent = 'SELECT SDR IN CHROME';
  let detail = 'USB OFFLINE';
  try {
    await run(current);
  } catch (error) {
    if (!current.stopping && error.name !== 'NotFoundError') {
      detail = 'USB ERROR: ' + error.message;
    } else if (!current.stopping) detail = 'NO RECEIVER SELECTED';
  } finally {
    current.worker?.terminate();
    await current.stopPromise;
    if (current.usb?.opened) {
      await current.radio?.close().catch(() => {});
      if (current.usb.opened) await current.usb.close().catch(() => {});
    }
    if (current.worker) {
      publishFeed('/aircraft.json', null);
      publishFeed('/spectrum.json', null);
    }
    session = null;
    usbStatus.textContent = detail;
    connect.textContent = 'Connect receiver';
    connect.disabled = false;
  }
});

const cache = new Map();
const queue = new Set();
let lookingUp = false;
let enrichment = {};

function airport(info) {
  if (!info?.name) return 'Unknown';
  const code = info.iata_code || info.icao_code;
  return code ? info.name + ' (' + code + ')' : info.name;
}

function updateEnrichment(aircraft) {
  if (localStorage.getItem('airtrack-enrichment') === 'off') {
    if (Object.keys(enrichment).length) publishFeed('/enrichment.json', enrichment = {});
    queue.clear();
    return;
  }
  enrichment = {};
  for (const {hex, flight} of aircraft) {
    const id = hex.toLowerCase();
    const airKey = 'aircraft/' + id;
    const routeKey = flight ? 'callsign/' + encodeURIComponent(flight) : null;
    for (const key of [airKey, routeKey]) {
      if (key && (cache.get(key)?.until ?? 0) < Date.now()) queue.add(key);
    }
    const plane = cache.get(airKey)?.value?.aircraft;
    const route = cache.get(routeKey)?.value?.flightroute;
    enrichment[id] = {
      registration: plane?.registration, manufacturer: plane?.manufacturer,
      model: plane?.type || plane?.icao_type,
      operator: route?.airline?.name || plane?.registered_owner,
      origin: airport(route?.origin), destination: airport(route?.destination)
    };
  }
  publishFeed('/enrichment.json', enrichment);
  if (!lookingUp && queue.size) lookup();
}

async function lookup() {
  lookingUp = true;
  while (queue.size && session && !session.stopping) {
    const key = queue.values().next().value;
    let value;
    try {
      const response = await fetch('https://api.adsbdb.com/v0/' + key, {signal: AbortSignal.timeout(5000)});
      if (response.ok) value = (await response.json()).response;
    } catch {}
    cache.set(key, {value, until: Date.now() + (value ? 21600000 : 300000)});
    queue.delete(key);
    await new Promise(resolve => setTimeout(resolve, 350));
  }
  lookingUp = false;
}
