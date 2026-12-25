// Everything the showreel or graphic-motion insert says and shows.
// Every stat, brand name, year and address must come from context.md.
export default {
  brand: 'REPLACE brand name',
  address: 'REPLACE web address',
  music: { bpm: 112 },
  colors: {
    light: '#efefef',
    dark: '#0a0a0c',
    accent: '#e52521',
    inkLight: '#111114',
    inkDark: '#f5f5f7',
    mutedLight: '#76767c',
    mutedDark: '#8b8b93',
  },

  opener: {
    number: 'REPLACE', // e.g. '28' or '12'
    label: 'REPLACE years of design',
    hourglass: true, // animates accent sand inside an '8' or a clean geometric hourglass
  },

  statement: {
    lines: ['REPLACE I design', 'REPLACE identities'],
  },

  identity: {
    kicker: 'REPLACE I design',
    heading: 'REPLACE identities',
    sub: 'REPLACE Logo & brand identity',
    items: [
      { year: '2026', name: 'REPLACE project', image: '', monogram: 'M' },
    ],
  },

  interfaces: {
    kicker: 'REPLACE I design',
    heading: 'REPLACE interfaces',
    sub: 'REPLACE UI/UX design',
    ribbon: 'REPLACE templates',
    cards: [
      // Optional real screenshots: { image: 'assets/img/screen-1.png', light: false }
      // When empty or image is omitted, crisp dark/light UI cards with accent marks render automatically.
      { image: '', light: false, stat: '40,000+' },
      { image: '', light: true },
      { image: '', light: false },
      { image: '', light: false },
      { image: '', light: true },
    ],
  },

  idea: {
    kicker: 'REPLACE I design',
    heading: 'REPLACE ideas',
    sub: 'REPLACE Graphic design',
    word: 'REPLACE', // short word (ideally with an 'i' whose dot becomes the accent mark)
    accentStyle: 'pill', // 'pill' | 'dot' | 'ring'
  },

  counter: {
    start: 0,
    finish: 256,
    suffix: '',
    label: 'REPLACE projects',
  },

  end: {
    logo: '', // optional SVG/PNG path in assets/img/
    theme: 'light', // 'light' | 'dark'
  },

  // Optional standalone 2 to 4 s insert scenes (--scene rackFocus | --scene cardPick)
  // for commercials, launch films and edited videos.
  rackFocus: {
    lines: ['Delivered.', 'Where to?'],
  },

  cardPick: {
    title: 'Choose an option',
    cta: 'Confirm',
    activeIndex: 0,
    rows: [
      { name: 'Standard', meta: '2 min' },
      { name: 'Priority', meta: '4 min' },
    ],
  },
};
