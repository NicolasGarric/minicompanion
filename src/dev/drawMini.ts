/**
 * Drawn stand-ins for photos on the local version (owner request 2026-12-03: "fais des dessins pour
 * remplacer les photos"): a miniature on its base, shaped by its role, in the army's colours when it
 * is painted and grey primer when not. Dev only.
 */
import type { Role, Stage } from '../paint/hobby/store';

const hash = (s: string) => [...s].reduce((h, c) => (h * 31 + c.charCodeAt(0)) >>> 0, 7);
const shade = (hex: string, f: number) => {
  const n = parseInt(hex.slice(1), 16);
  const c = (v: number) => Math.max(0, Math.min(255, Math.round(v * f)));
  return `rgb(${c(n >> 16)}, ${c((n >> 8) & 255)}, ${c(n & 255)})`;
};

export async function drawMini(o: { name: string; role: Role; stage: Stage; colour: string }): Promise<Blob> {
  const W = 480, H = 640;
  const cv = document.createElement('canvas');
  cv.width = W;
  cv.height = H;
  const g = cv.getContext('2d')!;
  const h = hash(o.name);
  const painted = o.stage === 'painted' || o.stage === 'based';
  const primed = o.stage === 'primed';
  const body = painted ? o.colour : primed ? '#3a3a40' : '#9a9aa2';
  const trim = painted ? ['#ffd23f', '#e8e2d0', '#ff4f7b', '#7fd1c7'][h % 4] : primed ? '#55555c' : '#b8b8be';
  const metal = painted ? '#c9c3b5' : body;

  // Backdrop: a soft studio gradient with a halftone of the army ink
  const bg = g.createLinearGradient(0, 0, 0, H);
  bg.addColorStop(0, shade(o.colour, 1.9));
  bg.addColorStop(1, shade(o.colour, 0.55));
  g.fillStyle = bg;
  g.fillRect(0, 0, W, H);
  g.fillStyle = 'rgba(255,255,255,0.08)';
  for (let y = 10; y < H; y += 18) for (let x = (y / 18) % 2 ? 9 : 0; x < W; x += 18) { g.beginPath(); g.arc(x, y, 3, 0, 7); g.fill(); }

  // Base
  const baseY = 540;
  g.fillStyle = o.stage === 'based' ? '#6b5a3a' : '#2b2b2b';
  g.beginPath(); g.ellipse(W / 2, baseY, 150, 36, 0, 0, 7); g.fill();
  if (o.stage === 'based') {
    g.fillStyle = '#7fae4f';
    for (let i = 0; i < 9; i++) { g.beginPath(); g.ellipse(W / 2 - 120 + ((h >> i) % 240), baseY - 6 + (i % 3) * 6, 14, 5, 0, 0, 7); g.fill(); }
  }

  const figure = (cx: number, scale: number) => {
    g.save();
    g.translate(cx, baseY - 10);
    g.scale(scale, scale);
    // legs
    g.fillStyle = shade(body, 0.75);
    g.fillRect(-38, -150, 30, 150); g.fillRect(8, -150, 30, 150);
    // torso armour
    g.fillStyle = body;
    g.beginPath(); g.roundRect(-62, -300, 124, 160, 26); g.fill();
    // shoulder pads
    g.fillStyle = trim;
    g.beginPath(); g.ellipse(-70, -280, 34, 26, -0.3, 0, 7); g.fill();
    g.beginPath(); g.ellipse(70, -280, 34, 26, 0.3, 0, 7); g.fill();
    // belt and chest emblem
    g.fillStyle = shade(body, 0.6); g.fillRect(-62, -160, 124, 16);
    g.fillStyle = trim; g.beginPath(); g.moveTo(0, -270); g.lineTo(22, -235); g.lineTo(0, -200); g.lineTo(-22, -235); g.fill();
    // head and helmet
    g.fillStyle = painted ? '#e8c5a0' : body;
    g.beginPath(); g.arc(0, -330, 34, 0, 7); g.fill();
    g.fillStyle = metal;
    g.beginPath(); g.arc(0, -340, 36, Math.PI, 0); g.fill();
    g.fillStyle = painted ? '#ff4f7b' : shade(body, 0.6);
    g.fillRect(-26, -336, 52, 8);
    // weapon
    g.strokeStyle = metal; g.lineWidth = 16; g.lineCap = 'round';
    g.beginPath(); g.moveTo(60, -230); g.lineTo(130, h % 2 ? -360 : -150); g.stroke();
    g.restore();
  };

  if (o.role === 'support') {
    // A vehicle: hull, tracks, turret
    g.fillStyle = shade(body, 0.7); g.beginPath(); g.roundRect(70, 400, 340, 110, 30); g.fill();
    g.fillStyle = '#2b2b2b'; for (let i = 0; i < 6; i++) { g.beginPath(); g.arc(110 + i * 52, 505, 22, 0, 7); g.fill(); }
    g.fillStyle = body; g.beginPath(); g.roundRect(100, 300, 280, 130, 24); g.fill();
    g.fillStyle = trim; g.fillRect(100, 360, 280, 14);
    g.fillStyle = metal; g.beginPath(); g.roundRect(190, 240, 120, 80, 18); g.fill();
    g.strokeStyle = metal; g.lineWidth = 18; g.beginPath(); g.moveTo(300, 270); g.lineTo(430, 230); g.stroke();
  } else if (o.role === 'troop') {
    figure(150, 0.7); figure(330, 0.7); figure(240, 0.85);
  } else if (o.role === 'leader') {
    // Cape and banner
    g.fillStyle = painted ? shade(o.colour, 0.6) : shade(body, 0.8);
    g.beginPath(); g.moveTo(170, 230); g.lineTo(310, 230); g.lineTo(350, 520); g.lineTo(130, 520); g.fill();
    g.strokeStyle = metal; g.lineWidth = 8; g.beginPath(); g.moveTo(130, 520); g.lineTo(130, 90); g.stroke();
    g.fillStyle = trim; g.beginPath(); g.moveTo(130, 95); g.lineTo(230, 120); g.lineTo(130, 170); g.fill();
    figure(240, 1);
  } else {
    figure(240, 1.08);
  }

  // Unpainted: a thin "WIP" strip
  if (!painted) {
    g.fillStyle = 'rgba(0,0,0,0.55)'; g.fillRect(0, H - 54, W, 54);
    g.fillStyle = '#fff'; g.font = 'bold 28px sans-serif'; g.textAlign = 'center';
    g.fillText(o.stage.toUpperCase(), W / 2, H - 18);
  }
  return new Promise((ok, ko) => cv.toBlob((b) => (b ? ok(b) : ko(new Error('canvas'))), 'image/jpeg', 0.82));
}
