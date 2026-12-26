// Works out when everything happens. Reading time comes from the number of words, so a line can
// never leave before it has been read, and every scene starts on a beat of the music.

const words = (text) => text.trim().split(/\s+/).length;
/** Seconds a finished line stays still before anything moves it. */
export const readTime = (text) => Math.max(1.4, 0.6 + 0.26 * words(text));

export const LETTER_STEP = 0.055;
export const WORD_STEP = 0.17;
export const CARD_STEP = 0.62;
export const CARD_LIFE = 2.4;
export const TAP_STEP = 0.7;

export function schedule(content) {
  const beat = 60 / content.music.bpm;
  const half = beat / 2;
  const snap = (t) => Math.ceil(t / half - 1e-6) * half;
  const s = {};

  s.opener = 0.3;
  s.openerRead = s.opener + content.opener.length * LETTER_STEP + 0.25;
  s.rise = snap(s.openerRead + readTime(content.opener));
  s.scroll = snap(s.rise + 0.8 + readTime(`${content.home.label} ${content.home.amount}`));
  s.leave = snap(s.scroll + 0.8 + Math.max(1.6, content.home.rows.length * 0.34));

  s.lineA = s.leave + 0.62;
  s.lineARead = s.lineA + words(content.question[0]) * WORD_STEP + 0.3;
  s.lineB = snap(s.lineARead + readTime(content.question[0]));
  s.lineBRead = s.lineB + words(content.question[1]) * WORD_STEP + 0.3;
  s.mark = snap(s.lineBRead + readTime(content.question[1]));
  s.name = s.mark + 1.5 * beat;
  s.nameRead = s.name + 0.6;

  s.white = Math.ceil((s.nameRead + 1.4) / beat) * beat;
  s.taps = content.pick.taps.map((_, i) => s.white + 1.1 + i * TAP_STEP);
  s.dive = snap(s.taps.at(-1) + 1.0);
  s.receipt = s.dive + 0.85;
  s.receiptZoom = snap(s.receipt + 0.5 + 1.2);
  s.whip = snap(s.receiptZoom + 0.7 + readTime(content.receipt.bar.join(' ')));

  s.spin = s.whip + 0.2;
  s.totalZoom = snap(s.spin + 1.25);
  s.cards = content.total.cards.map((_, i) => s.totalZoom + 0.6 + i * CARD_STEP);
  s.drop = snap(s.cards.at(-1) + 1.6);
  s.endMark = snap(s.drop + 0.8);
  s.endName = s.endMark + 1.5 * beat;
  s.endRead = s.endName + 0.9;
  s.end = Math.round((s.endRead + Math.max(2.2, readTime(content.address))) * 30) / 30;
  return s;
}

/** Every piece of film text with the moment it is complete and the moment it starts to leave. */
export function holds(content) {
  const s = schedule(content);
  return [
    { text: content.opener, from: s.openerRead, to: s.rise },
    { text: content.home.amount, from: s.rise + 0.8, to: s.scroll },
    { text: content.question[0], from: s.lineARead, to: s.lineB },
    { text: content.question[1], from: s.lineBRead, to: s.mark },
    { text: content.brand, from: s.nameRead, to: s.white },
    { text: content.receipt.bar.join(' '), from: s.receiptZoom + 0.7, to: s.whip },
    ...content.total.cards.map((c, i) => ({ text: c.title, from: s.cards[i] + 0.4, to: s.cards[i] + CARD_LIFE - 0.45 })),
    { text: content.address, from: s.endRead, to: s.end },
  ];
}
