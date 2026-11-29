// The scope uses geographic range and bearing, independent of map zoom.
const scopeCanvas = document.getElementById('radar-scope');
const scopeContext = scopeCanvas.getContext('2d');
const scopeRange = document.getElementById('scope-range');
const scopeCenter = document.getElementById('scope-center');
const toRadians = Math.PI / 180;

function aircraftBearing(origin, plane) {
  const from = origin.lat * toRadians;
  const to = plane.lat * toRadians;
  const delta = (plane.lon - origin.lng) * toRadians;
  return Math.atan2(Math.sin(delta) * Math.cos(to),
    Math.cos(from) * Math.sin(to) - Math.sin(from) * Math.cos(to) * Math.cos(delta));
}

function drawRadarScope(origin, planes, receiverCentered) {
  const contacts = planes.map(plane => ({
    distance: origin.distanceTo([plane.lat, plane.lon]) / 1852,
    bearing: aircraftBearing(origin, plane),
    track: plane.track
  }));
  const farthest = Math.max(0, ...contacts.map(contact => contact.distance));
  const range = 25 * 2 ** Math.max(0, Math.ceil(Math.log2(farthest / (25 * 0.96))));
  scopeRange.textContent = range + ' NM';
  scopeCenter.textContent = receiverCentered ? 'RECEIVER CENTER' : 'MAP CENTER';

  const ctx = scopeContext;
  const center = scopeCanvas.width / 2;
  const radius = center - 40;
  ctx.clearRect(0, 0, scopeCanvas.width, scopeCanvas.height);
  const background = ctx.createRadialGradient(center, center, 0, center, center, radius);
  background.addColorStop(0, '#0a261b');
  background.addColorStop(1, '#040e0b');
  ctx.fillStyle = background;
  ctx.fillRect(0, 0, scopeCanvas.width, scopeCanvas.height);

  ctx.save();
  ctx.translate(center, center);
  ctx.lineWidth = 1.5;
  ctx.strokeStyle = '#23523c';
  for (const fraction of [0.25, 0.5, 0.75, 1]) {
    ctx.beginPath();
    ctx.arc(0, 0, radius * fraction, 0, Math.PI * 2);
    ctx.stroke();
  }
  ctx.setLineDash([4, 6]);
  ctx.beginPath();
  ctx.moveTo(-radius, 0);
  ctx.lineTo(radius, 0);
  ctx.moveTo(0, -radius);
  ctx.lineTo(0, radius);
  ctx.stroke();
  ctx.setLineDash([]);

  ctx.font = '20px monospace';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = '#80bca0';
  const edge = radius + 18;
  ctx.fillText('N', 0, -edge);
  ctx.fillText('E', edge, 0);
  ctx.fillText('S', 0, edge);
  ctx.fillText('W', -edge, 0);

  ctx.strokeStyle = '#65f5a0';
  ctx.fillStyle = '#91ffb5';
  ctx.lineWidth = 2;
  ctx.shadowColor = '#43e583';
  ctx.shadowBlur = 9;
  for (const contact of contacts) {
    const offset = radius * contact.distance / range;
    const x = Math.sin(contact.bearing) * offset;
    const y = -Math.cos(contact.bearing) * offset;
    ctx.beginPath();
    ctx.arc(x, y, 5, 0, Math.PI * 2);
    ctx.fill();
    if (Number.isFinite(contact.track)) {
      const heading = contact.track * toRadians;
      ctx.beginPath();
      ctx.moveTo(x, y);
      ctx.lineTo(x + 15 * Math.sin(heading), y - 15 * Math.cos(heading));
      ctx.stroke();
    }
  }
  ctx.restore();
}
