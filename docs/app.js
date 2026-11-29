import {RTL2832U} from './vendor/rtlsdr/rtl2832u.js';

const byId = id => document.getElementById(id);
const connect = byId('connect');
const map = globalThis.L?.map('map').setView([20, 0], 2);
if (map) {
  L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {
    attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>',
    maxZoom: 19
  }).addTo(map);
} else {
  byId('map').textContent = 'Map library unavailable. Aircraft telemetry is still available.';
}

for (const button of document.querySelectorAll('[data-view]')) {
  button.onclick = () => {
    for (const view of document.querySelectorAll('[data-view]')) {
      const selected = view === button;
      view.setAttribute('aria-pressed', selected);
      byId(view.dataset.view).hidden = !selected;
    }
    if (button.dataset.view === 'radar') map?.invalidateSize();
  };
}

const markers = new Map();
const lastLogged = new Map();
const entries = byId('entries');
const fft = byId('fft').getContext('2d');
const waterfall = byId('waterfall').getContext('2d');
let session;
let followedFirst = false;

function field(value, unit) {
  return value == null ? '—' : value + unit;
}

function renderAircraft(planes) {
  byId('active').textContent = planes.length;
  const positioned = planes.filter(p => Date.now() - p.positionTime < 30000);
  byId('positioned').textContent = positioned.length;
  byId('radar-state').textContent = 'LIVE';
  const list = byId('aircraft-list');
  list.className = planes.length ? '' : 'empty';
  list.replaceChildren();
  if (!planes.length) list.textContent = 'Listening for ADS-B aircraft';
  const active = new Set(planes.map(p => p.hex));
  for (const hex of lastLogged.keys()) if (!active.has(hex)) lastLogged.delete(hex);
  const onMap = new Set(positioned.map(p => p.hex));
  for (const [hex, marker] of markers) {
    if (!onMap.has(hex)) {
      marker.remove();
      markers.delete(hex);
    }
  }

  for (const p of [...planes].sort((a, b) => a.hex.localeCompare(b.hex))) {
    const name = p.flight || p.hex;
    const coords = onMap.has(p.hex) ? [p.lat, p.lon] : null;
    const label = document.createElement('button');
    label.className = 'plane-row';
    label.type = 'button';
    const ident = document.createElement('span');
    const altitude = document.createElement('span');
    ident.textContent = name;
    altitude.textContent = field(p.altitude, ' ft');
    label.append(ident, altitude);
    list.append(label);
    if (coords && map) {
      const icon = L.divIcon({className: 'plane-icon', iconSize: [24, 24], iconAnchor: [12, 12],
        html: '<div style="transform:rotate(' + ((p.track ?? 45) - 45) + 'deg)">✈</div>'});
      const marker = markers.get(p.hex) ?? L.marker(coords, {icon}).addTo(map);
      marker.setLatLng(coords).setIcon(icon);
      if (!marker.getTooltip()) marker.bindTooltip(name, {permanent: true, direction: 'right', className: 'plane-label'});
      else marker.setTooltipContent(name);
      const detail = document.createElement('div');
      detail.className = 'aircraft-details';
      detail.textContent = [name + ' · ' + p.hex, 'Altitude  ' + field(p.altitude, ' ft'),
        'Ground speed  ' + field(p.speed, ' kt'), 'Track  ' + field(p.track, '°'),
        'Vertical rate  ' + field(p.verticalRate, ' ft/min'),
        'Position  ' + coords.map(n => n.toFixed(5)).join(', ')].join('\n');
      if (marker.getPopup()) marker.setPopupContent(detail);
      else marker.bindPopup(detail);
      markers.set(p.hex, marker);
      if (!followedFirst) {
        map.setView(coords, 9);
        followedFirst = true;
      }
      label.onclick = () => { map.panTo(coords); marker.openPopup(); };
    } else {
      label.disabled = true;
    }
    const values = [p.hex, p.flight || '—', field(p.altitude, ' ft'), field(p.speed, ' kt'),
      field(p.track, '°'), coords?.map(n => n.toFixed(4)).join(', ') || '—'];
    const key = values.join('|');
    if (lastLogged.get(p.hex) !== key) {
      lastLogged.set(p.hex, key);
      if (entries.firstElementChild?.cells.length === 1) entries.replaceChildren();
      const row = entries.insertRow(0);
      for (const value of [new Date(p.seen).toLocaleTimeString(), ...values]) row.insertCell().textContent = value;
      if (entries.rows.length > 300) entries.deleteRow(-1);
    }
  }
}

function drawSpectrum(bins) {
  const {width, height} = fft.canvas;
  fft.clearRect(0, 0, width, height);
  fft.strokeStyle = '#233b4a';
  fft.beginPath();
  for (let i = 1; i <= 4; i++) {
    fft.moveTo(0, height * i / 5);
    fft.lineTo(width, height * i / 5);
    fft.moveTo(width * i / 5, 0);
    fft.lineTo(width * i / 5, height);
  }
  fft.stroke();
  fft.strokeStyle = '#56efba';
  fft.lineWidth = 1.5;
  fft.beginPath();
  const level = db => Math.max(0, Math.min(1, (db + 70) / 60));
  const line = waterfall.createImageData(256, 1);
  for (const [i, db] of bins.entries()) {
    const value = level(db);
    fft.lineTo(i * width / (bins.length - 1), (1 - value) * (height - 1));
    line.data.set([Math.max(0, 510 * (value - 0.5)), Math.min(255, value * 380),
      36 + 170 * Math.sin(value * Math.PI), 255], i * 4);
  }
  fft.stroke();
  waterfall.drawImage(waterfall.canvas, 0, 1);
  waterfall.putImageData(line, 0, 0);
  byId('rf-state').textContent = 'LIVE';
}

function status(text, detail, online = false) {
  byId('connection').textContent = text;
  byId('connection').classList.toggle('online', online);
  byId('message').textContent = detail;
}

async function run(current) {
  const usb = current.usb = await navigator.usb.requestDevice({
    filters: [{vendorId: 0x0bda, productId: 0x2832}, {vendorId: 0x0bda, productId: 0x2838}]
  });
  await usb.open();
  current.radio = await RTL2832U.open(usb);
  await current.radio.setSampleRate(2400000);
  await current.radio.setCenterFrequency(1090000000);
  await current.radio.setGain(19.7);
  await current.radio.resetBuffer();
  const worker = current.worker = new Worker('./radio-worker.js', {type: 'module'});
  connect.textContent = 'Disconnect';
  connect.disabled = false;
  let firstBlock = true;
  while (!current.stopping) {
    const block = await current.radio.readSamples(65536);
    if (current.stopping) break;
    if (!block.data.byteLength) throw Error('The receiver returned no IQ samples.');
    await new Promise((resolve, reject) => {
      worker.onerror = error => reject(new Error(error.message || 'Radio processing stopped.'));
      worker.onmessage = ({data}) => {
        if (data.bins) drawSpectrum(data.bins);
        if (data.planes) renderAircraft(data.planes);
        if (data.ready) resolve();
      };
      worker.postMessage(block.data, [block.data]);
    });
    if (firstBlock && !current.stopping) {
      status('Receiving', usb.productName || 'RTL2832U connected', true);
      firstBlock = false;
    }
  }
}

if (!navigator.usb) {
  connect.disabled = true;
  status('Unavailable', 'Open this HTTPS page in desktop Google Chrome to use WebUSB.');
}
connect.onclick = async () => {
  if (session) {
    session.stopping = true;
    connect.disabled = true;
    status('Disconnecting', 'Releasing the USB receiver…');
    session.usb?.close().catch(() => {});
    return;
  }
  const current = session = {stopping: false};
  connect.disabled = true;
  followedFirst = false;
  status('Connecting', 'Select your RTL-SDR in Chrome’s USB device chooser.');
  let detail = 'Plug in your RTL-SDR, then select Connect receiver.';
  try {
    await run(current);
  } catch (error) {
    if (!current.stopping && error.name !== 'NotFoundError') {
      detail = 'USB receiver error. Close other SDR apps and reconnect. ' + error.message;
    } else if (!current.stopping) {
      detail = 'No receiver selected. Plug in an RTL2832U dongle and try again.';
    }
  } finally {
    current.worker?.terminate();
    if (current.usb?.opened) {
      await current.radio?.close().catch(() => {});
      if (current.usb.opened) await current.usb.close().catch(() => {});
    }
    renderAircraft([]);
    byId('aircraft-list').textContent = 'Waiting for receiver connection';
    byId('active').textContent = byId('positioned').textContent = '—';
    byId('radar-state').textContent = byId('rf-state').textContent = 'OFFLINE';
    session = null;
    status('Offline', detail);
    connect.textContent = 'Connect receiver';
    connect.disabled = false;
  }
};
