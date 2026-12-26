// Swiss kinetic showreel & graphic-motion insert renderer.
// Pure function of time on a single 2D canvas: three-colour palette (light, dark, one brand accent),
// a recurring geometric accent motif carrying transitions, light-to-dark polarity flip on the beat,
// continuous subtle drift and 7-sample shutter motion blur on fast transitions.
import content from './content.mjs';
import { schedule, sceneRange } from './schedule.mjs';

const root = document.getElementById('root');
const W = Number(root.dataset.width);
const H = Number(root.dataset.height);
const wide = W > H;
const unit = Math.min(W, H);
const S = schedule(content);
const C = content.colors;
const activeScene = (root.dataset.scene || '').trim();
const slice = activeScene ? sceneRange(content, activeScene) : { from: 0, to: S.end, duration: S.end };

// ---------- easing ----------
const clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v));
const lerp = (a, b, k) => a + (b - a) * k;
const seg = (t, from, dur) => clamp((t - from) / Math.max(dur, 1e-5));
const outExpo = (k) => (k >= 1 ? 1 : 1 - 2 ** (-10 * k));
const outCubic = (k) => 1 - (1 - k) ** 3;
const inCubic = (k) => k ** 3;
const inOut = (k) => (k < 0.5 ? 4 * k ** 3 : 1 - (-2 * k + 2) ** 3 / 2);

const make = (w, h) => {
  const c = document.createElement('canvas');
  c.width = Math.round(w);
  c.height = Math.round(h);
  return c;
};
const ctx = (c) => c.getContext('2d', { willReadFrequently: true });
const out = ctx(document.getElementById('film'));
const frame = make(W, H);
const g = ctx(frame);

// ---------- pictures ----------
const pictures = {};
async function load(src) {
  if (!src || pictures[src]) return;
  const img = new Image();
  img.src = src;
  try {
    await img.decode();
  } catch {
    throw new Error(`showreel: could not load picture ${src}`);
  }
  const k = Math.min(1, 1100 / Math.max(img.width, img.height)) * (src.endsWith('.svg') && img.width < 1100 ? 1100 / img.width : 1);
  const c = make(img.width * k, img.height * k);
  ctx(c).drawImage(img, 0, 0, c.width, c.height);
  pictures[src] = c;
}

function drawContain(x, src, cx, cy, w, h) {
  const im = pictures[src];
  if (!im) return false;
  const k = Math.min(w / im.width, h / im.height);
  x.imageSmoothingQuality = 'high';
  x.drawImage(im, cx - (im.width * k) / 2, cy - (im.height * k) / 2, im.width * k, im.height * k);
  return true;
}

function roundRect(x, rx, ry, rw, rh, r) {
  x.beginPath();
  x.roundRect(rx, ry, rw, rh, r);
}

function setFont(weight, size) {
  g.font = `${weight} ${Math.round(size)}px "Inter", sans-serif`;
}

// ---------- shared chapter header (top-left, Swiss hierarchy) ----------
function drawHeader(kicker, heading, sub, dark, enterK, leaveK = 0) {
  const padX = wide ? W * 0.08 : W * 0.14;
  const topY = wide ? H * 0.14 : H * 0.145;
  const yShift = (1 - outExpo(enterK)) * unit * 0.04 - inCubic(leaveK) * unit * 0.03;
  const alpha = clamp(outCubic(enterK) * (1 - leaveK), 0, 1);

  g.save();
  g.globalAlpha = alpha;
  g.textAlign = 'left';
  g.textBaseline = 'alphabetic';

  setFont(500, unit * 0.042);
  g.fillStyle = dark ? C.mutedDark : C.mutedLight;
  g.fillText(kicker, padX, topY + yShift);

  setFont(700, unit * 0.115);
  g.fillStyle = dark ? C.inkDark : C.inkLight;
  g.fillText(heading, padX, topY + unit * 0.115 + yShift);

  setFont(400, unit * 0.042);
  g.fillStyle = dark ? C.mutedDark : C.mutedLight;
  g.fillText(sub, padX, topY + unit * 0.18 + yShift);
  g.restore();
}

// ---------- Scene 1: Opener stat with animated hourglass sand ----------
function drawOpener(t) {
  const enter = seg(t, S.opener, 0.55);
  const leave = seg(t, S.statement - 0.3, 0.3);
  const progress = seg(t, S.opener, S.statement - S.opener);
  const drift = lerp(0.97, 1.03, progress);
  const scale = lerp(0.9, 1, outExpo(enter)) * drift * lerp(1, 0.86, inCubic(leave));
  const alpha = clamp(outCubic(enter) * (1 - leave), 0, 1);

  g.fillStyle = C.light;
  g.fillRect(0, 0, W, H);

  g.save();
  g.globalAlpha = alpha;
  g.translate(W / 2, H * 0.48);
  g.scale(scale, scale);

  const numText = String(content.opener.number);
  const numSize = unit * (numText.length <= 2 ? 0.56 : numText.length === 3 ? 0.42 : 0.32);
  setFont(600, numSize);
  g.textAlign = 'center';
  g.textBaseline = 'middle';

  // If hourglass is enabled and the stat ends in '8', animate accent sand pouring inside the 8's loops.
  if (content.opener.hourglass && numText.endsWith('8')) {
    const prefix = numText.slice(0, -1);
    const totalW = g.measureText(numText).width;
    const eightW = g.measureText('8').width;
    const cx = totalW / 2 - eightW / 2;
    const rTop = numSize * 0.18;
    const rBot = numSize * 0.21;
    const topY = -numSize * 0.175;
    const botY = numSize * 0.165;
    const drain = clamp(progress * 1.05, 0, 1);

    // Top sand reservoir
    g.save();
    g.beginPath();
    g.arc(cx, topY, rTop * 0.84, 0, Math.PI * 2);
    g.clip();
    const topLevel = lerp(topY - rTop * 0.2, topY + rTop * 0.88, drain);
    g.fillStyle = C.accent;
    g.fillRect(cx - rTop, topLevel, rTop * 2, rTop * 2);
    g.restore();

    // Bottom sand mound
    g.save();
    g.beginPath();
    g.arc(cx, botY, rBot * 0.84, 0, Math.PI * 2);
    g.clip();
    const moundH = lerp(0, rBot * 1.15, drain);
    g.fillStyle = C.accent;
    g.beginPath();
    g.moveTo(cx - rBot, botY + rBot);
    g.quadraticCurveTo(cx, botY + rBot - moundH * 1.45, cx + rBot, botY + rBot);
    g.closePath();
    g.fill();
    g.restore();

    // Falling stream of accent grains
    if (drain < 0.96) {
      g.fillStyle = C.accent;
      for (let i = 0; i < 8; i++) {
        const p = ((progress * 5.5 + i * 0.13) % 1);
        const py = lerp(topY + rTop * 0.72, botY + rBot * 0.7, p);
        const px = cx + Math.sin(i * 2.1 + progress * 18) * (unit * 0.004);
        g.beginPath();
        g.arc(px, py, unit * 0.0045, 0, Math.PI * 2);
        g.fill();
      }
    }

    // Crisp numeral outline on top
    g.fillStyle = C.inkLight;
    if (prefix) {
      g.fillText(prefix, -eightW / 2, 0);
    }
    g.fillText('8', cx, 0);
  } else {
    g.fillStyle = C.inkLight;
    g.fillText(numText, 0, 0);
    // Subtle accent dot under the numeral when there is no '8' hourglass
    g.fillStyle = C.accent;
    g.beginPath();
    g.arc(0, numSize * 0.38, unit * 0.016, 0, Math.PI * 2);
    g.fill();
  }

  // Subtitle below
  setFont(600, unit * 0.072);
  g.fillStyle = C.inkLight;
  g.fillText(content.opener.label, 0, numSize * 0.56);
  g.restore();
}

// ---------- Scene 2a: Statement ("I design / identities") with glowing accent dot ----------
function drawStatement(t) {
  const enter = seg(t, S.statement, 0.42);
  const leave = seg(t, S.identity - 0.25, 0.25);
  const progress = seg(t, S.statement, S.identity - S.statement);

  g.fillStyle = C.light;
  g.fillRect(0, 0, W, H);

  const lines = content.statement.lines;
  const fontSize = unit * (wide ? 0.13 : 0.155);
  const lineH = fontSize * 1.12;
  const baseX = wide ? W * 0.24 : W * 0.14;
  const centerY = H * 0.48;
  const drift = lerp(0.985, 1.02, progress);

  g.save();
  g.translate(W / 2, centerY);
  g.scale(drift, drift);
  g.translate(-W / 2, -centerY);

  // Subtle hairline accent ring pulsing behind the statement
  const ringR = lerp(unit * 0.04, unit * 0.17, outExpo(seg(t, S.statement + 0.18, 0.7)));
  g.strokeStyle = C.accent;
  g.globalAlpha = 0.22 * (1 - leave);
  g.lineWidth = Math.max(1.5, unit * 0.0022);
  g.beginPath();
  g.arc(W * 0.54, centerY - lineH * 0.08, ringR, 0, Math.PI * 2);
  g.stroke();

  g.globalAlpha = clamp(outCubic(enter) * (1 - leave), 0, 1);
  g.textAlign = 'left';
  g.textBaseline = 'middle';
  setFont(700, fontSize);
  g.fillStyle = C.inkLight;

  lines.forEach((line, idx) => {
    const lk = outExpo(seg(t, S.statement + idx * 0.12, 0.4));
    const y = centerY + (idx - (lines.length - 1) / 2) * lineH + (1 - lk) * unit * 0.045;
    g.fillText(line, baseX, y);

    // Highlight the last 'i' dot in the second line with the brand accent
    if (idx === lines.length - 1) {
      const iPos = line.lastIndexOf('i');
      if (iPos >= 0) {
        const beforeW = g.measureText(line.slice(0, iPos)).width;
        const charW = g.measureText('i').width;
        const dotX = baseX + beforeW + charW * 0.5;
        const dotY = y - fontSize * 0.34;
        const dotScale = lerp(0.4, 1.25, outExpo(seg(t, S.statement + 0.25, 0.5)));
        g.fillStyle = C.accent;
        g.beginPath();
        g.ellipse(dotX, dotY, unit * 0.015 * dotScale, unit * 0.011 * dotScale, 0, 0, Math.PI * 2);
        g.fill();
        g.fillStyle = C.inkLight;
      }
    }
  });
  g.restore();
}

// ---------- Scene 2b: Framed Identity / Logo Medallion ----------
function drawIdentity(t) {
  const enter = seg(t, S.identity, 0.45);
  const flipOut = seg(t, S.dark - 0.32, 0.32);

  g.fillStyle = C.light;
  g.fillRect(0, 0, W, H);

  drawHeader(content.identity.kicker, content.identity.heading, content.identity.sub, false, enter, flipOut);

  const items = content.identity.items?.length ? content.identity.items : [{ year: '2026', name: content.brand, monogram: content.brand[0] || 'M' }];
  let idx = 0;
  for (let i = 0; i < S.identityItems.length; i++) {
    if (t >= S.identityItems[i]) idx = i;
  }
  const item = items[idx];
  const itemStart = S.identityItems[idx];
  const itemEnd = idx + 1 < S.identityItems.length ? S.identityItems[idx + 1] : S.dark;
  const itemK = seg(t, itemStart, itemEnd - itemStart);
  const itemEnter = outExpo(seg(t, itemStart, 0.38));

  const cx = W / 2;
  const cy = wide ? H * 0.54 : H * 0.48;
  const baseR = unit * (wide ? 0.19 : 0.21);
  const ringR = baseR * lerp(1.55, 1.72, itemK);

  // Outer hairline accent ring
  g.save();
  g.strokeStyle = C.accent;
  g.globalAlpha = 0.26 * outCubic(enter) * (1 - flipOut);
  g.lineWidth = Math.max(1.5, unit * 0.002);
  g.beginPath();
  g.arc(cx, cy, ringR, 0, Math.PI * 2);
  g.stroke();

  // Accent circular medallion
  const medScale = lerp(0.7, 1, itemEnter) * lerp(0.98, 1.03, itemK) * lerp(1, 0.85, inCubic(flipOut));
  g.globalAlpha = clamp(outCubic(enter) * (1 - flipOut), 0, 1);
  g.fillStyle = C.accent;
  g.beginPath();
  g.arc(cx, cy, baseR * medScale, 0, Math.PI * 2);
  g.fill();

  // Brand mark inside medallion (SVG/PNG or crisp geometric monogram)
  const markSize = baseR * 1.12 * medScale;
  const drewImg = item.image ? drawContain(g, item.image, cx, cy, markSize, markSize) : false;
  if (!drewImg) {
    setFont(800, markSize * 0.78);
    g.fillStyle = C.inkDark;
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.fillText((item.monogram || item.name?.[0] || 'M').toUpperCase(), cx, cy + markSize * 0.04);
  }

  // Year + client label below
  const labelY = cy + ringR + unit * 0.065;
  const labelX = wide ? W * 0.08 : W * 0.14;
  g.textAlign = 'left';
  g.textBaseline = 'alphabetic';
  setFont(700, unit * 0.082);
  g.fillStyle = C.inkLight;
  const yearText = String(item.year || '');
  g.fillText(yearText, labelX, labelY);
  const yearW = g.measureText(yearText).width;

  setFont(400, unit * 0.046);
  g.fillStyle = C.mutedLight;
  g.fillText(item.name || '', labelX + yearW + unit * 0.035, labelY);
  g.restore();

  // Polarity flip wipe into dark ground at S.dark
  if (flipOut > 0) {
    const wipeR = Math.hypot(W, H) * inCubic(flipOut);
    g.save();
    g.fillStyle = C.dark;
    g.beginPath();
    g.arc(cx, cy, wipeR, 0, Math.PI * 2);
    g.fill();
    g.restore();
  }
}

// ---------- Scene 3: Dark UI Card Wall + Kinetic Ribbon ----------
function drawUiCard(rx, ry, cw, ch, spec, seed) {
  const lightCard = Boolean(spec?.light);
  g.save();
  roundRect(g, rx, ry, cw, ch, cw * 0.08);
  g.fillStyle = lightCard ? '#ececef' : '#18181c';
  g.fill();
  g.strokeStyle = lightCard ? 'rgba(0,0,0,0.08)' : 'rgba(255,255,255,0.07)';
  g.lineWidth = 1;
  g.stroke();

  if (spec?.image && pictures[spec.image]) {
    g.clip();
    drawContain(g, spec.image, rx + cw / 2, ry + ch / 2, cw, ch);
    g.restore();
    return;
  }

  // Crisp Swiss UI wireframe inside the card
  const pad = cw * 0.12;
  const variant = seed % 4;
  if (variant === 0) {
    // Accent circle + lines
    g.fillStyle = C.accent;
    g.beginPath();
    g.arc(rx + cw * 0.5, ry + ch * 0.28, cw * 0.16, 0, Math.PI * 2);
    g.fill();
    g.fillStyle = lightCard ? '#222' : '#4a4a52';
    for (let i = 0; i < 3; i++) {
      g.fillRect(rx + pad, ry + ch * (0.56 + i * 0.1), cw * (0.76 - i * 0.14), ch * 0.04);
    }
  } else if (variant === 1) {
    // Mini bar chart with one accent bar
    const bars = 6;
    const bw = (cw - pad * 2) / (bars * 1.45);
    for (let i = 0; i < bars; i++) {
      const bh = ch * (0.14 + ((seed * 7 + i * 13) % 5) * 0.07);
      g.fillStyle = i === 3 ? C.accent : (lightCard ? '#26262a' : '#d2d2d8');
      g.fillRect(rx + pad + i * bw * 1.45, ry + ch * 0.68 - bh, bw, bh);
    }
    g.fillStyle = C.accent;
    g.beginPath();
    g.arc(rx + cw - pad * 1.2, ry + pad * 1.2, cw * 0.055, 0, Math.PI * 2);
    g.fill();
  } else if (variant === 2 && spec?.stat) {
    // Featured stat card
    g.fillStyle = lightCard ? C.inkLight : C.inkDark;
    setFont(700, cw * 0.16);
    g.textAlign = 'left';
    g.textBaseline = 'middle';
    g.fillText(spec.stat, rx + pad, ry + ch * 0.48);
    roundRect(g, rx + pad, ry + ch * 0.72, cw - pad * 2, ch * 0.14, ch * 0.05);
    g.fillStyle = C.accent;
    g.fill();
  } else {
    // Clean pill button + top accent dot
    g.fillStyle = lightCard ? '#d5d5dc' : '#2a2a30';
    g.fillRect(rx + pad, ry + pad, cw * 0.45, ch * 0.08);
    g.fillStyle = C.accent;
    g.beginPath();
    g.arc(rx + cw - pad * 1.3, ry + ch * 0.34, cw * 0.09, 0, Math.PI * 2);
    g.fill();
    roundRect(g, rx + pad, ry + ch * 0.76, cw - pad * 2, ch * 0.11, ch * 0.05);
    g.fillStyle = lightCard ? '#141418' : '#f2f2f5';
    g.fill();
  }
  g.restore();
}

function drawInterfaces(t) {
  const enter = seg(t, S.interfaces, 0.45);
  const leave = seg(t, S.idea - 0.3, 0.3);
  const progress = seg(t, S.interfaces, S.idea - S.interfaces);

  g.fillStyle = C.dark;
  g.fillRect(0, 0, W, H);

  drawHeader(content.interfaces.kicker, content.interfaces.heading, content.interfaces.sub, true, enter, leave);

  const cards = content.interfaces.cards?.length ? content.interfaces.cards : [{ light: false }, { light: true }];
  const cols = wide ? 10 : 7;
  const cw = (W * 1.15) / cols;
  const ch = cw * 1.34;
  const gapX = cw * 0.14;
  const gapY = ch * 0.14;
  const startY = wide ? H * 0.36 : H * 0.34;
  const ribbonRow = 2; // vertical gap for kinetic ribbon word

  g.save();
  g.globalAlpha = clamp(outCubic(enter) * (1 - leave), 0, 1);
  for (let row = 0; row < 5; row++) {
    const dir = row % 2 === 0 ? -1 : 1;
    const speed = (row === 1 || row === 3 ? 1.25 : 0.85) * unit * 0.26;
    const shift = dir * progress * speed;
    const extraGap = row >= ribbonRow ? ch * 0.52 : 0;
    const ry = startY + row * (ch + gapY) + extraGap;

    for (let col = -2; col < cols + 2; col++) {
      const rx = col * (cw + gapX) + shift;
      if (rx + cw < -40 || rx > W + 40) continue;
      const spec = cards[Math.abs(row * 5 + col) % cards.length];
      drawUiCard(rx, ry, cw, ch, spec, Math.abs(row * 11 + col * 3));
    }
  }

  // Kinetic ribbon word sweeping through the gap
  const ribbonY = startY + ribbonRow * (ch + gapY) + ch * 0.2;
  const ribbonX = lerp(W * 0.72, W * 0.42, inOut(progress));
  g.save();
  g.translate(ribbonX, ribbonY);
  g.rotate(0.055);
  setFont(700, unit * 0.115);
  g.fillStyle = C.inkDark;
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.fillText(content.interfaces.ribbon || '', 0, 0);
  g.restore();

  g.restore();
}

// ---------- Scene 4: Typographic Wordplay Beat ("I design / ideas") ----------
function drawIdea(t) {
  const enter = seg(t, S.idea, 0.45);
  const leave = seg(t, S.counter - 0.3, 0.3);
  const progress = seg(t, S.idea, S.counter - S.idea);

  g.fillStyle = C.dark;
  g.fillRect(0, 0, W, H);

  drawHeader(content.idea.kicker, content.idea.heading, content.idea.sub, true, enter, leave);

  const word = String(content.idea.word || content.brand);
  const fontSize = unit * (word.length <= 5 ? 0.34 : word.length <= 8 ? 0.24 : 0.18);
  const cx = W / 2;
  const cy = H * 0.53;
  const drift = lerp(0.96, 1.04, progress);

  g.save();
  g.globalAlpha = clamp(outCubic(enter) * (1 - leave), 0, 1);
  g.translate(cx, cy);
  g.scale(drift * lerp(0.88, 1, outExpo(enter)), drift * lerp(0.88, 1, outExpo(enter)));

  setFont(700, fontSize);
  g.textAlign = 'left';
  g.textBaseline = 'middle';
  const totalW = g.measureText(word).width;
  const startX = -totalW / 2;

  // Draw word with dotless 'ı' where the first 'i' appears so the accent mark replaces its dot cleanly.
  const iPos = word.indexOf('i');
  const displayWord = iPos >= 0 ? `${word.slice(0, iPos)}ı${word.slice(iPos + 1)}` : word;

  // Subtle hairline accent ring behind the focal dot
  let markX = 0;
  let markY = -fontSize * 0.36;
  if (iPos >= 0) {
    const beforeW = g.measureText(word.slice(0, iPos)).width;
    const charW = g.measureText('i').width;
    markX = startX + beforeW + charW * 0.5;
  } else {
    markX = totalW / 2 + fontSize * 0.14;
    markY = fontSize * 0.18;
  }

  g.strokeStyle = C.accent;
  g.globalAlpha = 0.25 * outCubic(enter) * (1 - leave);
  g.lineWidth = Math.max(1.5, unit * 0.002);
  g.beginPath();
  g.arc(markX, markY + fontSize * 0.18, fontSize * 0.44 * lerp(0.85, 1.05, progress), 0, Math.PI * 2);
  g.stroke();

  g.globalAlpha = clamp(outCubic(enter) * (1 - leave), 0, 1);
  g.fillStyle = C.inkDark;
  g.fillText(displayWord, startX, 0);

  // Draw the accent mark (pill, dot or ring)
  g.save();
  g.translate(markX, markY);
  const pop = outExpo(seg(t, S.idea + 0.18, 0.45));
  g.scale(pop, pop);
  const r = fontSize * 0.135;
  g.fillStyle = C.accent;
  g.beginPath();
  g.arc(0, 0, r, 0, Math.PI * 2);
  g.fill();
  if (content.idea.accentStyle === 'pill') {
    g.rotate(-0.48);
    g.fillStyle = C.dark;
    g.fillRect(-r * 1.15, -r * 0.14, r * 2.3, r * 0.28);
  } else if (content.idea.accentStyle === 'ring') {
    g.fillStyle = C.dark;
    g.beginPath();
    g.arc(0, 0, r * 0.46, 0, Math.PI * 2);
    g.fill();
  }
  g.restore();

  g.restore();
}

// ---------- Scene 5: Parting Dot-Matrix Counter with One Accent Dot ----------
function drawCounter(t) {
  const enter = seg(t, S.counter, 0.42);
  const leave = seg(t, S.endFlip - 0.28, 0.28);
  const progress = seg(t, S.counter, S.endFlip - S.counter);

  g.fillStyle = C.dark;
  g.fillRect(0, 0, W, H);

  const cols = wide ? 21 : 13;
  const rows = wide ? 11 : 17;
  const spacingX = W / (cols + 0.5);
  const spacingY = H / (rows + 0.5);
  const dotR = unit * 0.0135;
  const openK = outExpo(seg(t, S.counter + 0.12, 0.65));

  // Choose one signature accent dot near the lower band
  const accentRow = Math.min(rows - 4, Math.floor(rows * 0.64));
  const accentCol = Math.floor(cols * 0.65);

  g.save();
  g.globalAlpha = clamp(outCubic(enter) * (1 - leave), 0, 1);
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      const dx = (c + 0.75) * spacingX;
      const dy = (r + 0.75) * spacingY;
      // Clear a crisp rectangular window in the middle for the counter
      const inWindowX = Math.abs(dx - W / 2) < W * (wide ? 0.28 : 0.34) * openK;
      const inWindowY = Math.abs(dy - H / 2) < H * (wide ? 0.24 : 0.155) * openK;
      if (inWindowX && inWindowY) continue;

      const isAccent = r === accentRow && c === accentCol;
      g.fillStyle = isAccent ? C.accent : C.inkDark;
      const pulse = isAccent ? lerp(0.95, 1.25, Math.sin(progress * Math.PI)) : 1;
      g.beginPath();
      g.arc(dx, dy, dotR * pulse, 0, Math.PI * 2);
      g.fill();
    }
  }

  // Animated count-up in the open center
  const countK = outExpo(seg(t, S.counter + 0.18, 0.95));
  const val = Math.round(lerp(content.counter.start ?? 0, content.counter.finish, countK));
  const drift = lerp(0.97, 1.03, progress);
  g.translate(W / 2, H / 2);
  g.scale(drift, drift);
  g.textAlign = 'center';
  g.textBaseline = 'middle';

  setFont(700, unit * 0.22);
  g.fillStyle = C.inkDark;
  g.fillText(`${val}${content.counter.suffix ?? ''}`, 0, -unit * 0.03);

  setFont(600, unit * 0.068);
  g.fillStyle = C.inkDark;
  g.fillText(content.counter.label, 0, unit * 0.1);
  g.restore();
}

// ---------- Scene 6: End Card ----------
function drawEnd(t) {
  const enter = seg(t, S.endFlip, 0.45);
  const progress = seg(t, S.endFlip, S.end - S.endFlip);
  const dark = content.end?.theme === 'dark';

  g.fillStyle = dark ? C.dark : C.light;
  g.fillRect(0, 0, W, H);

  const cx = W / 2;
  const cy = H * 0.47;
  const drift = lerp(0.985, 1.015, progress);

  g.save();
  g.globalAlpha = outCubic(enter);
  g.translate(cx, cy);
  g.scale(drift, drift);

  // Signature hairline ring
  g.strokeStyle = C.accent;
  g.globalAlpha = 0.25 * outCubic(enter);
  g.lineWidth = Math.max(1.5, unit * 0.002);
  g.beginPath();
  g.arc(0, -unit * 0.04, unit * 0.24, 0, Math.PI * 2);
  g.stroke();

  g.globalAlpha = outCubic(enter);
  const drewLogo = content.end?.logo ? drawContain(g, content.end.logo, 0, -unit * 0.06, unit * 0.26, unit * 0.26) : false;
  if (!drewLogo) {
    // Accent dot motif above brand name
    g.fillStyle = C.accent;
    g.beginPath();
    g.arc(0, -unit * 0.14, unit * 0.026, 0, Math.PI * 2);
    g.fill();
  }

  g.textAlign = 'center';
  g.textBaseline = 'middle';
  setFont(700, unit * 0.092);
  g.fillStyle = dark ? C.inkDark : C.inkLight;
  g.fillText(content.brand, 0, drewLogo ? unit * 0.14 : 0);

  setFont(400, unit * 0.044);
  g.fillStyle = dark ? C.mutedDark : C.mutedLight;
  g.fillText(content.address, 0, drewLogo ? unit * 0.22 : unit * 0.09);
  g.restore();
}

// ---------- Standalone Insert: Warm Sunlit Rack-Focus Lines ----------
function drawRackFocus(localT) {
  const dur = 3.2;
  const lines = content.rackFocus?.lines || ['Delivered.', 'Where to?'];
  const flip = seg(localT, 1.35, 0.55);
  const enter = outExpo(seg(localT, 0, 0.4));

  // Warm sunlit surface with soft diagonal window shadows
  g.fillStyle = '#f6f2ea';
  g.fillRect(0, 0, W, H);
  g.save();
  g.filter = `blur(${Math.round(unit * 0.04)}px)`;
  g.translate(W / 2, H / 2);
  g.rotate(-0.46);
  g.fillStyle = 'rgba(138, 114, 92, 0.11)';
  const drift = Math.sin(localT * 0.5) * unit * 0.025;
  const span = Math.max(W, H) * 1.6;
  g.fillRect(-span / 2, -unit * 0.6 + drift, span, unit * 0.24);
  g.fillRect(-span / 2, unit * 0.18 + drift, span, unit * 0.3);
  g.restore();

  const fontSize = unit * (wide ? 0.11 : 0.125);
  const gap = fontSize * 1.25;
  const cy = H * 0.5;
  const scaleDrift = lerp(0.98, 1.025, localT / dur);

  g.save();
  g.translate(W / 2, cy);
  g.scale(scaleDrift, scaleDrift);
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  setFont(700, fontSize);

  // Line 1: starts crisp, rack-focuses into soft depth blur
  g.save();
  const blur1 = lerp(0, 14, inOut(flip));
  if (blur1 > 0.4) g.filter = `blur(${blur1.toFixed(1)}px)`;
  g.globalAlpha = enter * lerp(0.95, 0.26, inOut(flip));
  g.fillStyle = C.inkLight;
  g.fillText(lines[0] || '', 0, -gap * 0.45 - flip * unit * 0.02);
  g.restore();

  // Line 2: starts out of focus, snaps crisp
  g.save();
  const blur2 = lerp(16, 0, inOut(flip));
  if (blur2 > 0.4) g.filter = `blur(${blur2.toFixed(1)}px)`;
  g.globalAlpha = enter * lerp(0.24, 0.98, inOut(flip));
  g.fillStyle = C.inkLight;
  g.fillText(lines[1] || '', 0, gap * 0.52 + (1 - flip) * unit * 0.02);
  g.restore();

  g.restore();
}

// ---------- Standalone Insert: Frosted-Glass Floating UI Cursor-Pick Card ----------
function drawCardPick(localT) {
  const cfg = content.cardPick || {};
  const rows = cfg.rows?.length ? cfg.rows.slice(0, 3) : [{ name: 'Standard', meta: '2 min' }, { name: 'Priority', meta: '4 min' }];
  const enter = outExpo(seg(localT, 0, 0.48));
  const clickAt = 1.45;
  const activeIdx = localT >= clickAt ? (cfg.activeIndex ?? 0) : (rows.length > 1 ? 1 - (cfg.activeIndex ?? 0) : 0);
  const clickK = seg(localT, clickAt - 0.06, 0.24);

  // Warm ambient blurred backdrop
  const grad = g.createLinearGradient(0, 0, W, H);
  grad.addColorStop(0, '#2b241d');
  grad.addColorStop(0.55, '#59422b');
  grad.addColorStop(1, '#1b1d24');
  g.fillStyle = grad;
  g.fillRect(0, 0, W, H);
  g.save();
  g.filter = `blur(${Math.round(unit * 0.08)}px)`;
  g.fillStyle = 'rgba(255, 204, 128, 0.26)';
  g.beginPath(); g.arc(W * 0.78, H * 0.24, unit * 0.34, 0, Math.PI * 2); g.fill();
  g.fillStyle = C.accent;
  g.globalAlpha = 0.22;
  g.beginPath(); g.arc(W * 0.22, H * 0.76, unit * 0.3, 0, Math.PI * 2); g.fill();
  g.restore();

  const cw = wide ? W * 0.52 : W * 0.84;
  const rowH = cw * 0.17;
  const ch = cw * 0.34 + rows.length * (rowH + cw * 0.03) + cw * 0.18;
  const pad = cw * 0.065;
  const drift = lerp(0.97, 1.015, localT / 3.2);

  g.save();
  g.globalAlpha = enter;
  g.translate(W / 2, H / 2 + (1 - enter) * unit * 0.05);
  g.scale(lerp(0.92, 1, enter) * drift, lerp(0.92, 1, enter) * drift);

  // Frosted card
  g.save();
  g.shadowColor = 'rgba(0, 0, 0, 0.32)'; g.shadowBlur = 64; g.shadowOffsetY = 26;
  roundRect(g, -cw / 2, -ch / 2, cw, ch, cw * 0.052);
  g.fillStyle = 'rgba(250, 250, 252, 0.92)';
  g.fill();
  g.restore();

  setFont(700, cw * 0.058);
  g.fillStyle = C.inkLight;
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.fillText(cfg.title || 'Choose an option', 0, -ch / 2 + cw * 0.12);

  const listTop = -ch / 2 + cw * 0.21;
  rows.forEach((row, i) => {
    const ry = listTop + i * (rowH + cw * 0.03);
    const selected = i === activeIdx;
    roundRect(g, -cw / 2 + pad, ry, cw - pad * 2, rowH, cw * 0.028);
    g.fillStyle = selected ? '#ffffff' : 'rgba(240, 240, 244, 0.7)';
    g.fill();
    g.strokeStyle = selected ? C.inkLight : 'rgba(20, 20, 24, 0.12)';
    g.lineWidth = selected ? 3 : 1.5;
    g.stroke();

    // Accent badge
    g.fillStyle = selected ? C.accent : '#2a2a30';
    g.beginPath();
    g.arc(-cw / 2 + pad + rowH * 0.48, ry + rowH / 2, rowH * 0.22, 0, Math.PI * 2);
    g.fill();

    setFont(600, cw * 0.048);
    g.fillStyle = C.inkLight;
    g.textAlign = 'left';
    g.fillText(row.name, -cw / 2 + pad + rowH * 0.92, ry + rowH / 2);

    if (row.meta) {
      setFont(500, cw * 0.038);
      g.fillStyle = C.mutedLight;
      g.textAlign = 'right';
      g.fillText(row.meta, cw / 2 - pad - cw * 0.04, ry + rowH / 2);
    }
  });

  // Dark CTA bar
  const btnY = ch / 2 - cw * 0.18;
  const btnH = cw * 0.12;
  const press = clickK > 0 && clickK < 1 ? 1 - 0.025 * Math.sin(clickK * Math.PI) : 1;
  g.save();
  g.translate(0, btnY + btnH / 2);
  g.scale(press, press);
  roundRect(g, -cw / 2 + pad, -btnH / 2, cw - pad * 2, btnH, cw * 0.024);
  g.fillStyle = C.inkLight;
  g.fill();
  setFont(600, cw * 0.042);
  g.fillStyle = '#ffffff';
  g.textAlign = 'center';
  g.fillText(cfg.cta || `Confirm ${rows[activeIdx]?.name || ''}`, 0, 0);
  g.restore();

  // Animated pointer cursor gliding onto the selected row
  const targetY = listTop + (cfg.activeIndex ?? 0) * (rowH + cw * 0.03) + rowH * 0.65;
  const curK = outExpo(seg(localT, 0.35, 0.95));
  g.save();
  g.translate(lerp(cw * 0.38, cw * 0.26, curK), lerp(ch * 0.34, targetY, curK));
  g.fillStyle = '#1b1b1f';
  g.strokeStyle = '#ffffff';
  g.lineWidth = 2.5;
  g.beginPath();
  g.moveTo(0, 0); g.lineTo(0, cw * 0.068); g.lineTo(cw * 0.022, cw * 0.05); g.lineTo(cw * 0.052, cw * 0.052); g.closePath();
  g.fill(); g.stroke();
  g.restore();

  g.restore();
}

// ---------- frame router + shutter motion blur ----------
function moment(t) {
  if (activeScene === 'rackFocus') { drawRackFocus(t); return; }
  if (activeScene === 'cardPick') { drawCardPick(t); return; }
  if (t < S.statement) drawOpener(t);
  else if (t < S.identity) drawStatement(t);
  else if (t < S.dark) drawIdentity(t);
  else if (t < S.idea) drawInterfaces(t);
  else if (t < S.counter) drawIdea(t);
  else if (t < S.endFlip) drawCounter(t);
  else drawEnd(t);
}

const FAST = [
  [S.statement - 0.3, 0.55],
  [S.identity - 0.25, 0.55],
  [S.dark - 0.32, 0.6],
  [S.idea - 0.3, 0.55],
  [S.counter - 0.3, 0.55],
  [S.endFlip - 0.28, 0.55],
];
const SHUTTER = 0.6 / 30;
const SAMPLES = 7;

export function renderAt(localT) {
  const t = clamp(slice.from + localT, slice.from, slice.to);
  const n = FAST.some(([a, d]) => t >= a && t <= a + d) ? SAMPLES : 1;
  for (let i = 0; i < n; i++) {
    let at = t + (n === 1 ? 0 : (i / (n - 1) - 0.5) * SHUTTER);
    // Never smear across the polarity flips
    if ((at < S.dark) !== (t < S.dark) || (at < S.endFlip) !== (t < S.endFlip)) at = t;
    moment(clamp(at, 0, S.end));
    out.globalAlpha = 1 / (i + 1);
    out.drawImage(frame, 0, 0);
  }
  out.globalAlpha = 1;
}

async function start() {
  const wanted = [
    ...(content.identity?.items || []).map((i) => i.image),
    ...(content.interfaces?.cards || []).map((c) => c.image),
    content.end?.logo,
  ].filter(Boolean);
  await Promise.all([document.fonts.load('700 40px Inter'), ...wanted.map(load)]);
  window.addEventListener('hf-seek', (e) => renderAt(e.detail.time));
  renderAt(window.__hfTime ?? 0);
  window.__film = { schedule: S, slice, renderAt };
}

window.__hf = window.__hf || {};
window.__hf.buildReady = window.__hf.buildReady || {};
window.__hf.buildReady.film = start();
