/**
 * Home page background: a tabletop seen from above, printed like a risograph (halftone terrain,
 * hatched deployment zones, numbered objectives, units on their bases), with the app name
 * "airbrushed" by particles that leave the pointer. The pointer measures the distance from the
 * selected unit in inches; a click selects another unit.
 *
 * Colours come from the CSS inks (--paper, --ink1, --ink2, --ink3). No dependency. The loop stops
 * when the page is hidden or the element leaves the screen, and runs once with reduced motion.
 */
interface Unit {
  x: number;
  y: number;
  r: number;
  vy: number;
  side: 0 | 1;
}

/** A part of the site shown as an objective on the table (2026-12-03: the table is the site's map). */
export interface Spot {
  id: string;
  label: string;
  /** What is printed around the marker */
  kind: 'army' | 'paint' | 'play' | 'community';
}

export interface RisoTableOptions {
  title: string;
  spots?: Spot[];
  /** Called with the measured distance (inches) or null when the pointer leaves */
  onMeasure?: (inches: number | null) => void;
  /** The objective under the tape's end (null: none) */
  onSpot?: (id: string | null) => void;
  /** The selected unit reached an objective (after its move) */
  onGo?: (id: string) => void;
}

export interface RisoTable {
  stop: () => void;
  /** Light an objective from outside (links of the page), null to clear */
  highlight: (id: string | null) => void;
  /** Move the selected unit to an objective, then call onGo */
  go: (id: string) => void;
}

export function startRisoTable(host: HTMLElement, canvas: HTMLCanvasElement, opts: RisoTableOptions): RisoTable {
  const ctx = canvas.getContext('2d')!;
  const DPR = Math.min(2, window.devicePixelRatio || 1);
  const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const css = getComputedStyle(host);
  const ink = (name: string, fallback: string) => css.getPropertyValue(name).trim() || fallback;
  const paper = ink('--paper', '#f4ecdc'), ink1 = ink('--ink1', '#ff4f7b'), ink2 = ink('--ink2', '#1d2a5b'), ink3 = ink('--ink3', '#ffd23f');

  let size = '';
  let layerA: HTMLCanvasElement | null = null;
  let layerB: HTMLCanvasElement | null = null;
  let units: Unit[] = [];
  let selected = 0;
  let inch = 24;
  let targets: [number, number][] = [];
  let parts: { x: number; y: number; tx: number; ty: number; age: number }[] = [];
  let dot = 2;
  let raf = 0;
  let visible = true;
  let fontsReady = false;
  const p = { x: 0.85, y: 0.15, active: false };
  const spots = opts.spots ?? [];
  let spotAt: { x: number; y: number; r: number }[] = [];
  let hover: number = -1;
  let outside: number = -1;
  let move: { from: [number, number]; to: number; t0: number } | null = null;
  let tick = 0;

  let seed = 11;
  const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  const make = (w: number, h: number) => {
    const c = document.createElement('canvas');
    c.width = w;
    c.height = h;
    return c;
  };

  // Halftone screen: density alpha → dots on a rotated grid, like a riso master.
  function halftone(o: CanvasRenderingContext2D, density: HTMLCanvasElement, w: number, h: number, color: string, cell: number, angle: number) {
    const d = density.getContext('2d')!.getImageData(0, 0, w, h).data;
    o.fillStyle = color;
    const ca = Math.cos(angle), sa = Math.sin(angle), R = Math.hypot(w, h);
    for (let v = -R; v < R; v += cell) {
      for (let u = -R; u < R; u += cell) {
        const x = u * ca - v * sa + w / 2, y = u * sa + v * ca + h / 2;
        if (x < 0 || y < 0 || x >= w || y >= h) continue;
        const a = d[((y | 0) * w + (x | 0)) * 4 + 3] / 255;
        if (a < 0.03) continue;
        o.beginPath();
        o.arc(x, y, (cell / 2) * Math.sqrt(a) * 1.05, 0, Math.PI * 2);
        o.fill();
      }
    }
  }

  function build(w: number, h: number) {
    seed = 11;
    inch = 24 * DPR;
    // On narrow screens the text covers the left side: keep the terrain in the lower part.
    const narrow = w / DPR < 700;
    const yMin = narrow ? 0.8 : 0.2, ySpan = narrow ? 0.12 : 0.6, xMin = narrow ? 0.15 : 0.5;
    // Objectives first (the site's parts), so terrain keeps clear of them
    const POS_WIDE: [number, number][] = [[0.6, 0.72], [0.88, 0.6], [0.74, 0.44], [0.9, 0.28]];
    const POS_NARROW: [number, number][] = [[0.27, 0.68], [0.73, 0.68], [0.27, 0.83], [0.73, 0.83]];
    // On phones the objectives sit in the band the page keeps free at the bottom (two rows)
    spotAt = spots.map((_, i) => {
      const [fx, fy] = (narrow ? POS_NARROW : POS_WIDE)[i % 4];
      const y = narrow ? h - (fy < 0.75 ? 8.4 : 4.6) * inch : fy * h;
      return { x: fx * w, y, r: (narrow ? 1.05 : 1.25) * inch };
    });
    const clear = (x: number, y: number, pad: number) => spotAt.every((sp) => Math.hypot(sp.x - x, sp.y - y) > sp.r * 2.2 + pad);
    const place = (fx: () => number, fy: () => number, pad: number): [number, number] | null => {
      for (let k = 0; k < 30; k++) {
        const x = fx(), y = fy();
        if (clear(x, y, pad)) return [x, y];
      }
      return null;
    };
    const A = make(w, h), B = make(w, h);
    const a = A.getContext('2d')!, b = B.getContext('2d')!;
    // Deployment zones, hatched in ink 1
    const hatch = (y0: number, y1: number) => {
      a.save();
      a.beginPath();
      a.rect(0, y0, w, y1 - y0);
      a.clip();
      a.strokeStyle = ink1;
      a.globalAlpha = 0.33;
      a.lineWidth = 2 * DPR;
      for (let x = -h; x < w + h; x += 12 * DPR) {
        a.beginPath();
        a.moveTo(x, y0);
        a.lineTo(x + (y1 - y0), y1);
        a.stroke();
      }
      a.restore();
    };
    hatch(0, inch * 1.6);
    hatch(h - inch * 3, h);
    // Forests and hills (ink 2), ruins (ink 1), in halftone; terrain stays right of the title
    const dens = make(w, h), dc = dens.getContext('2d')!;
    dc.fillStyle = '#000';
    for (let i = 0; i < (narrow ? 1 : spots.length ? 2 : 4); i++) {
      const at = place(() => (xMin + rnd() * (0.95 - xMin)) * w, () => (yMin + rnd() * ySpan) * h, inch * 3);
      if (!at) continue;
      const [cx, cy] = at;
      for (let k = 0; k < 9; k++) {
        dc.globalAlpha = 0.5 + rnd() * 0.5;
        dc.beginPath();
        dc.arc(cx + (rnd() - 0.5) * inch * 4, cy + (rnd() - 0.5) * inch * 3, (0.5 + rnd() * 0.9) * inch, 0, Math.PI * 2);
        dc.fill();
      }
    }
    for (let i = 0; i < (narrow ? 1 : spots.length ? 1 : 2); i++) {
      const at = place(() => (xMin + 0.05 + rnd() * (0.9 - xMin)) * w, () => (yMin + 0.05 + rnd() * ySpan * 0.8) * h, inch * 6);
      if (!at) continue;
      const [cx, cy] = at;
      const g = dc.createRadialGradient(cx, cy, 0, cx, cy, inch * 4);
      g.addColorStop(0, 'rgba(0,0,0,0.7)');
      g.addColorStop(1, 'rgba(0,0,0,0)');
      dc.globalAlpha = 1;
      dc.fillStyle = g;
      dc.beginPath();
      dc.ellipse(cx, cy, inch * 5, inch * 3.5, rnd(), 0, Math.PI * 2);
      dc.fill();
    }
    halftone(b, dens, w, h, ink2, 7 * DPR, 0.4);
    const ruins = make(w, h), rc = ruins.getContext('2d')!;
    rc.fillStyle = '#000';
    rc.globalAlpha = 0.7;
    for (let i = 0; i < (narrow ? 2 : 4); i++) {
      const at = place(() => (xMin + rnd() * (0.9 - xMin)) * w, () => (yMin + rnd() * ySpan) * h, inch * 4);
      if (!at) continue;
      const [x, y] = at;
      const L = (2 + rnd() * 3) * inch, T = 0.6 * inch;
      rc.fillRect(x, y, L, T);
      rc.fillRect(x, y, T, L * 0.8);
    }
    halftone(a, ruins, w, h, ink1, 6 * DPR, 1.2);
    // The site's parts as objectives, each with its own printed terrain around it
    const art = make(w, h), ac = art.getContext('2d')!;
    ac.fillStyle = '#000';
    spots.forEach((sp, i) => {
      const { x, y, r } = spotAt[i];
      if (sp.kind === 'army') {
        // Bases of my army around the marker
        for (let k = 0; k < 6; k++) {
          const a0 = (k / 6) * Math.PI * 2 + 0.4;
          ac.globalAlpha = 0.9;
          ac.beginPath();
          ac.arc(x + Math.cos(a0) * r * 1.75, y + Math.sin(a0) * r * 1.35, r * (0.3 + rnd() * 0.12), 0, Math.PI * 2);
          ac.fill();
        }
      } else if (sp.kind === 'paint') {
        // Paint splashes and droplets
        for (let k = 0; k < 14; k++) {
          const a0 = rnd() * Math.PI * 2, d = r * (1.1 + rnd() * 1.4);
          ac.globalAlpha = 0.35 + rnd() * 0.6;
          ac.beginPath();
          ac.arc(x + Math.cos(a0) * d, y + Math.sin(a0) * d * 0.8, r * (0.12 + rnd() * 0.45), 0, Math.PI * 2);
          ac.fill();
        }
      } else if (sp.kind === 'play') {
        // Battle zone: a soft halftone crater
        const g = ac.createRadialGradient(x, y, r, x, y, r * 2.8);
        g.addColorStop(0, 'rgba(0,0,0,0.75)');
        g.addColorStop(1, 'rgba(0,0,0,0)');
        ac.globalAlpha = 1;
        ac.fillStyle = g;
        ac.beginPath();
        ac.arc(x, y, r * 2.8, 0, Math.PI * 2);
        ac.fill();
        ac.fillStyle = '#000';
      } else {
        // Community: a circle of other players' bases
        for (let k = 0; k < 9; k++) {
          const a0 = (k / 9) * Math.PI * 2;
          ac.globalAlpha = 0.6 + (k % 2) * 0.3;
          ac.beginPath();
          ac.arc(x + Math.cos(a0) * r * 1.9, y + Math.sin(a0) * r * 1.9, r * 0.26, 0, Math.PI * 2);
          ac.fill();
        }
      }
    });
    ac.globalAlpha = 1;
    // Army and community in ink 2, paint and battle zone in ink 1
    const inkOf = (kind: Spot['kind']) => (kind === 'army' || kind === 'community' ? b : a);
    for (const kind of ['army', 'community', 'paint', 'play'] as const) {
      const one = make(w, h), oc = one.getContext('2d')!;
      spots.forEach((sp, i) => {
        if (sp.kind !== kind) return;
        const { x, y, r } = spotAt[i];
        const R = r * 3.2;
        oc.drawImage(art, x - R, y - R, R * 2, R * 2, x - R, y - R, R * 2, R * 2);
      });
      halftone(inkOf(kind), one, w, h, kind === 'army' || kind === 'community' ? ink2 : ink1, (kind === 'play' ? 6 : 4) * DPR, kind === 'paint' ? 0.9 : 0.3);
    }
    // Two armies on their bases
    units = [];
    for (let i = 0; i < 5; i++) units.push({ x: (narrow ? 0.12 + i * 0.18 : 0.5 + i * 0.1) * w, y: h - inch * 1.5, r: (0.55 + rnd() * 0.25) * inch, vy: -0.05 - rnd() * 0.06, side: 0 });
    if (!narrow) for (let i = 0; i < 4; i++) units.push({ x: (0.55 + i * 0.11) * w, y: inch * 2.4, r: (0.55 + rnd() * 0.25) * inch, vy: 0.04 + rnd() * 0.05, side: 1 });
    selected = 0;
    layerA = A;
    layerB = B;
    buildTitle(w, h);
  }

  function buildTitle(w: number, h: number) {
    const o = make(w, h).getContext('2d')!;
    const fs = Math.min(w / (w / DPR < 700 ? 7.6 : 6.6), h / 6.2, 150 * DPR);
    o.font = `400 ${fs}px "Dela Gothic One", sans-serif`;
    o.fillStyle = '#000';
    o.textBaseline = 'top';
    const x0 = Math.max(16 * DPR, Math.min(64 * DPR, w * 0.05)), y0 = 28 * DPR;
    const words = opts.title.match(/^(Mini)(.+)$/);
    if (words) {
      o.fillText(words[1], x0, y0);
      o.fillText(words[2], x0, y0 + fs * 0.95);
    } else o.fillText(opts.title, x0, y0);
    const d = o.getImageData(0, 0, w, h).data;
    const gap = Math.max(3, Math.round(4.2 * DPR));
    const t: [number, number][] = [];
    for (let y = 0; y < Math.min(h, y0 + fs * 2.1); y += gap) for (let x = 0; x < w; x += gap) if (d[(y * w + x) * 4 + 3] > 128) t.push([x, y]);
    for (let i = t.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [t[i], t[j]] = [t[j], t[i]];
    }
    targets = t;
    parts = [];
    dot = gap * 0.42;
    // Let the page push its text below the particle title
    host.style.setProperty('--title-bottom', `${(y0 + fs * 2) / DPR}px`);
  }

  function frame() {
    const rect = canvas.getBoundingClientRect();
    const w = Math.max(1, Math.round(rect.width * DPR)), h = Math.max(1, Math.round(rect.height * DPR));
    if (`${w}x${h}` !== size) {
      size = `${w}x${h}`;
      canvas.width = w;
      canvas.height = h;
      build(w, h);
    }
    const misX = ((p.active ? p.x : 0.5) - 0.5) * 10 * DPR, misY = ((p.active ? p.y : 0.5) - 0.5) * 6 * DPR;
    ctx.globalCompositeOperation = 'source-over';
    ctx.fillStyle = paper;
    ctx.fillRect(0, 0, w, h);
    ctx.globalCompositeOperation = 'multiply';
    ctx.drawImage(layerA!, misX, misY);
    ctx.drawImage(layerB!, 0, 0);

    units.forEach((u, i) => {
      if (!reduce) {
        u.y += u.vy * DPR;
        if (u.side === 0 && (u.y < h * 0.62 || u.y > h - inch)) u.vy = -u.vy;
        if (u.side === 1 && (u.y > h * 0.38 || u.y < inch * 2)) u.vy = -u.vy;
      }
      ctx.fillStyle = u.side ? ink1 : ink2;
      ctx.globalAlpha = 0.9;
      ctx.beginPath();
      ctx.arc(u.x + (u.side ? misX : 0), u.y + (u.side ? misY : 0), u.r, 0, Math.PI * 2);
      ctx.fill();
      ctx.globalAlpha = 1;
      if (i === selected) {
        ctx.strokeStyle = ink2;
        ctx.lineWidth = 2.5 * DPR;
        ctx.beginPath();
        ctx.arc(u.x, u.y, u.r + 6 * DPR, 0, Math.PI * 2);
        ctx.stroke();
      }
    });

    // Objectives (markers, labels), the lit one in yellow
    tick++;
    const lit = move ? move.to : hover >= 0 ? hover : outside;
    spotAt.forEach((sp, i) => {
      const on = i === lit;
      ctx.lineWidth = 3 * DPR;
      if (on) {
        ctx.fillStyle = ink3;
        ctx.beginPath();
        ctx.arc(sp.x, sp.y, sp.r * 1.55, 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = ink2;
        ctx.setLineDash([sp.r * 0.35, sp.r * 0.25]);
        ctx.lineDashOffset = reduce ? 0 : -tick * 0.6 * DPR;
        ctx.beginPath();
        ctx.arc(sp.x, sp.y, sp.r * 1.55, 0, Math.PI * 2);
        ctx.stroke();
        ctx.setLineDash([]);
      }
      ctx.fillStyle = paper;
      ctx.strokeStyle = ink2;
      ctx.beginPath();
      ctx.arc(sp.x, sp.y, sp.r * 0.75, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.font = `400 ${Math.round(sp.r * 0.7)}px "Dela Gothic One", sans-serif`;
      ctx.fillStyle = ink2;
      ctx.fillText(String(i + 1), sp.x, sp.y + 1);
      // Label printed under the marker, with a misregistered pink pass
      const fs = Math.round(Math.max(13 * DPR, sp.r * 0.5));
      ctx.font = `400 ${fs}px "Dela Gothic One", sans-serif`;
      const ly = sp.y + sp.r * (on ? 1.55 : 1.1) + fs * 0.9;
      const tw = ctx.measureText(spots[i].label).width;
      ctx.fillStyle = paper;
      ctx.globalAlpha = 0.85;
      ctx.fillRect(sp.x - tw / 2 - 6 * DPR, ly - fs * 0.65, tw + 12 * DPR, fs * 1.3);
      ctx.globalAlpha = 1;
      ctx.fillStyle = ink1;
      ctx.fillText(spots[i].label, sp.x + 2 * DPR + misX * 0.3, ly + 1.5 * DPR);
      ctx.fillStyle = ink2;
      ctx.fillText(spots[i].label, sp.x, ly);
    });

    // The selected unit moving to the objective picked (then the page opens)
    if (move) {
      const su = units[selected];
      const to = spotAt[move.to];
      const k = Math.min(1, (performance.now() - move.t0) / 650);
      const e = k < 0.5 ? 2 * k * k : 1 - (-2 * k + 2) ** 2 / 2;
      if (su && to) {
        su.x = move.from[0] + (to.x - move.from[0]) * e;
        su.y = move.from[1] + (to.y - move.from[1]) * e;
        ctx.strokeStyle = ink2;
        ctx.lineWidth = 3 * DPR;
        ctx.setLineDash([inch * 0.5, inch * 0.5]);
        ctx.beginPath();
        ctx.moveTo(move.from[0], move.from[1]);
        ctx.lineTo(su.x, su.y);
        ctx.stroke();
        ctx.setLineDash([]);
      }
      if (k >= 1) {
        const id = spots[move.to]?.id;
        move = null;
        if (id) opts.onGo?.(id);
      }
    }

    const su = units[selected];
    if (p.active && su && !move) {
      let px = p.x * w, py = p.y * h;
      // The tape snaps to the objective under the pointer
      const near = spotAt.findIndex((sp) => Math.hypot(sp.x - px, sp.y - py) < sp.r * 1.6);
      if (near !== hover) {
        hover = near;
        opts.onSpot?.(near >= 0 ? spots[near].id : null);
        host.style.cursor = near >= 0 ? 'pointer' : '';
      }
      if (near >= 0) {
        px = spotAt[near].x;
        py = spotAt[near].y;
      }
      ctx.fillStyle = ink3;
      ctx.globalAlpha = 0.6;
      ctx.beginPath();
      ctx.arc(su.x, su.y, 12 * inch, 0, Math.PI * 2);
      ctx.fill();
      ctx.globalAlpha = 1;
      ctx.strokeStyle = ink2;
      ctx.lineWidth = 3 * DPR;
      ctx.setLineDash([inch * 0.5, inch * 0.5]);
      ctx.beginPath();
      ctx.moveTo(su.x, su.y);
      ctx.lineTo(px, py);
      ctx.stroke();
      ctx.setLineDash([]);
      opts.onMeasure?.(Math.max(0, Math.hypot(px - su.x, py - su.y) - su.r) / inch);
    }

    // Airbrushed title: grey primer first, then ink, with a misregistered pink pass
    const nx = (p.active ? p.x : 0.85) * w, ny = (p.active ? p.y : 0.12) * h;
    const batch = reduce ? targets.length : 70;
    for (let k = 0; k < batch && parts.length < targets.length; k++) {
      const [tx, ty] = targets[parts.length];
      parts.push(reduce ? { x: tx, y: ty, tx, ty, age: 99 } : { x: nx + (Math.random() - 0.5) * 24 * DPR, y: ny + (Math.random() - 0.5) * 24 * DPR, tx, ty, age: 0 });
    }
    const done = parts.length >= targets.length;
    for (const q of parts) {
      if (done && p.active) {
        const dx = q.x - nx, dy = q.y - ny, dd = Math.hypot(dx, dy), R = 60 * DPR;
        if (dd < R) {
          const k = (1 - dd / R) * 14 * DPR;
          q.x += (dx / (dd + 1)) * k;
          q.y += (dy / (dd + 1)) * k;
        }
      }
      q.x += (q.tx - q.x) * 0.09;
      q.y += (q.ty - q.y) * 0.09;
      q.age++;
      const s = Math.min(1, q.age / 70);
      ctx.fillStyle = ink1;
      ctx.globalAlpha = 0.55 * s;
      ctx.beginPath();
      ctx.arc(q.x + 3 * DPR + misX * 0.5, q.y + 2 * DPR, dot, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = s < 1 ? '#9a958c' : ink2;
      ctx.globalAlpha = 0.95;
      ctx.beginPath();
      ctx.arc(q.x, q.y, dot, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.globalAlpha = 1;
    ctx.globalCompositeOperation = 'source-over';
    if (!reduce && visible && !document.hidden) raf = requestAnimationFrame(frame);
  }

  const onMove = (e: PointerEvent) => {
    const r = host.getBoundingClientRect();
    p.x = (e.clientX - r.left) / r.width;
    p.y = (e.clientY - r.top) / r.height;
    p.active = true;
  };
  const onLeave = () => {
    p.active = false;
    opts.onMeasure?.(null);
    if (hover >= 0) opts.onSpot?.(null);
    hover = -1;
    host.style.cursor = '';
  };
  const go = (i: number) => {
    if (i < 0 || !spots[i]) return;
    const su = units[selected];
    if (reduce || !su || !visible) {
      opts.onGo?.(spots[i].id);
      return;
    }
    move = { from: [su.x, su.y], to: i, t0: performance.now() };
    restart();
  };
  const onDown = (e: PointerEvent) => {
    const r = host.getBoundingClientRect();
    const x = (e.clientX - r.left) * DPR, y = (e.clientY - r.top) * DPR;
    // Clicks on the page's links and buttons stay theirs
    if ((e.target as HTMLElement).closest('a, button, input, select, textarea')) return;
    const hit = spotAt.findIndex((sp) => Math.hypot(sp.x - x, sp.y - y) < sp.r * 1.6);
    if (hit >= 0) {
      go(hit);
      return;
    }
    let best = -1, bd = Infinity;
    units.forEach((u, i) => {
      const d = Math.hypot(u.x - x, u.y - y);
      if (d < bd) {
        bd = d;
        best = i;
      }
    });
    if (best >= 0 && bd < 60 * DPR) selected = best;
  };
  const restart = () => {
    cancelAnimationFrame(raf);
    if (fontsReady && visible && !document.hidden) raf = requestAnimationFrame(frame);
  };
  const io = new IntersectionObserver(([e]) => {
    visible = e.isIntersecting;
    restart();
  });
  host.addEventListener('pointermove', onMove);
  host.addEventListener('pointerleave', onLeave);
  host.addEventListener('pointerdown', onDown);
  document.addEventListener('visibilitychange', restart);
  io.observe(host);
  // Fonts must be ready before the title is sampled.
  void document.fonts
    .load(`400 64px "Dela Gothic One"`)
    .catch(() => undefined)
    .then(() => {
      fontsReady = true;
      size = ''; // rebuild with the real font
      restart();
    });

  return {
    stop: () => {
      cancelAnimationFrame(raf);
      io.disconnect();
      host.removeEventListener('pointermove', onMove);
      host.removeEventListener('pointerleave', onLeave);
      host.removeEventListener('pointerdown', onDown);
      document.removeEventListener('visibilitychange', restart);
    },
    highlight: (id) => {
      outside = id ? spots.findIndex((s) => s.id === id) : -1;
      if (reduce) restart();
    },
    go: (id) => go(spots.findIndex((s) => s.id === id)),
  };
}
