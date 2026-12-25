// Works out when every showreel scene starts and ends on the music's beat grid.
// Supports both a full showreel and a single contextual graphic-motion insert via sceneRange().

const words = (text) => String(text ?? '').trim().split(/\s+/).filter(Boolean).length;

/** Seconds a finished line stays still before moving on. */
export const readTime = (text) => Math.max(1.4, 0.55 + 0.25 * words(text));

export const SCENES = ['opener', 'identity', 'interfaces', 'idea', 'counter', 'end', 'rackFocus', 'cardPick'];

export function schedule(content) {
  const bpm = content.music?.bpm || 112;
  const beat = 60 / bpm;
  const half = beat / 2;
  const snap = (t) => Math.ceil(t / half - 1e-6) * half;
  const snapBeat = (t) => Math.ceil(t / beat - 1e-6) * beat;
  const s = {};

  s.opener = 0;
  s.openerRead = 0.65;
  s.statement = snap(s.openerRead + Math.max(1.8, readTime(`${content.opener.number} ${content.opener.label}`)));
  s.statementRead = s.statement + 0.45;
  s.identity = snap(s.statementRead + readTime(content.statement.lines.join(' ')));

  const items = content.identity.items?.length ? content.identity.items : [{ year: '', name: content.brand }];
  s.identityItems = items.map((_, i) => s.identity + 0.45 + i * Math.max(1.65, 3 * beat));
  const identityDone = s.identityItems.at(-1) + Math.max(1.6, readTime(`${items.at(-1).year} ${items.at(-1).name}`));

  // Light-to-dark polarity flip lands cleanly on a beat.
  s.dark = snapBeat(identityDone + 0.25);
  s.interfaces = s.dark;
  s.interfacesRead = s.interfaces + 0.55;
  s.idea = snap(s.interfacesRead + Math.max(2.4, readTime(`${content.interfaces.heading} ${content.interfaces.ribbon}`)));
  s.ideaRead = s.idea + 0.5;
  s.counter = snap(s.ideaRead + Math.max(1.75, readTime(`${content.idea.heading} ${content.idea.word}`)));
  s.counterRead = s.counter + 0.7;
  s.endFlip = snapBeat(s.counterRead + Math.max(1.8, readTime(`${content.counter.finish} ${content.counter.label}`)));
  s.endRead = s.endFlip + 0.55;
  s.end = Math.round((s.endRead + Math.max(2.2, readTime(`${content.brand} ${content.address}`))) * 30) / 30;
  return s;
}

/** Start and end seconds for a single contextual insert scene. */
export function sceneRange(content, name) {
  const s = schedule(content);
  const ranges = {
    opener: [s.opener, s.statement],
    identity: [s.statement, s.dark],
    interfaces: [s.interfaces, s.idea],
    idea: [s.idea, s.counter],
    counter: [s.counter, s.endFlip],
    end: [s.endFlip, s.end],
    rackFocus: [0, 3.2],
    cardPick: [0, 3.2],
  };
  if (!ranges[name]) {
    throw new Error(`unknown scene "${name}". Choose one of: ${SCENES.join(', ')}.`);
  }
  const [from, to] = ranges[name];
  return { from, to, duration: Math.round((to - from) * 30) / 30 };
}

/** Every piece of on-screen copy with its readable hold window. */
export function holds(content, sceneName = '') {
  const s = schedule(content);
  const items = content.identity.items?.length ? content.identity.items : [{ year: '', name: content.brand }];
  const all = [
    { scene: 'opener', text: `${content.opener.number} ${content.opener.label}`, from: s.openerRead, to: s.statement },
    { scene: 'identity', text: content.statement.lines.join(' '), from: s.statementRead, to: s.identity },
    ...items.map((it, i) => ({
      scene: 'identity',
      text: `${it.year} ${it.name}`.trim(),
      from: s.identityItems[i],
      to: i + 1 < s.identityItems.length ? s.identityItems[i + 1] : s.dark,
    })),
    { scene: 'interfaces', text: `${content.interfaces.heading} ${content.interfaces.ribbon}`, from: s.interfacesRead, to: s.idea },
    { scene: 'idea', text: `${content.idea.heading} ${content.idea.word}`, from: s.ideaRead, to: s.counter },
    { scene: 'counter', text: `${content.counter.finish}${content.counter.suffix ?? ''} ${content.counter.label}`, from: s.counterRead, to: s.endFlip },
    { scene: 'end', text: `${content.brand} ${content.address}`, from: s.endRead, to: s.end },
  ];
  if (sceneName === 'rackFocus') {
    const lines = content.rackFocus?.lines || ['Delivered.', 'Where to?'];
    return [
      { scene: 'rackFocus', text: lines[0], from: 0.2, to: 1.65 },
      { scene: 'rackFocus', text: lines[1] || lines[0], from: 1.65, to: 3.15 },
    ];
  }
  if (sceneName === 'cardPick') {
    const title = content.cardPick?.title || 'Choose an option';
    return [{ scene: 'cardPick', text: title, from: 0.35, to: 3.05 }];
  }
  return sceneName ? all.filter((h) => h.scene === sceneName) : all;
}
