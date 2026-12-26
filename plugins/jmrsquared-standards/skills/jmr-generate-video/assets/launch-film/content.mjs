// Everything the film says and shows. Every price, name and claim must come from context.md.
// Pictures are transparent PNGs in assets/img (scripts/cutouts.mjs makes them from a 3D model).
const img = (name) => `assets/img/${name}.png`;

export default {
  brand: 'REPLACE brand name',
  address: 'REPLACE web address',
  music: { bpm: 100 }, // the tempo of the chosen track; scenes start on its beats
  voice: { // a narrator speaks a few short lines; `jmr-generate-video.sh voices` lists the voices
    ref: 'narrator:kara', temperature: 0.7,
    lines: [ // `at` is a moment in schedule.mjs, `offset` moves the line in seconds. 15 to 50 words in all
      { at: 'opener', offset: 0.2, text: 'REPLACE the viewer\'s situation, in six words or fewer.' },
      { at: 'rise', offset: 1.0, text: 'REPLACE the first number on the phone.' },
      { at: 'lineA', offset: 0.6, text: 'REPLACE the question, said the way a person asks it?' },
      { at: 'mark', offset: 0.15, text: 'REPLACE Meet the brand.' },
      { at: 'taps.0', offset: -0.3, text: 'REPLACE how you choose and pay.' },
      { at: 'receipt', offset: 0.35, text: 'REPLACE what happens after you pay.' },
      { at: 'endName', offset: -0.2, text: 'REPLACE the address, spelled the way it is said.' },
    ],
  },
  logo: {
    mark: 'assets/img/mark.svg', // the symbol alone
    nameLight: 'assets/img/name-light.svg', // the name alone, for the dark half
    nameDark: 'assets/img/name-dark.svg', // the name alone, for the white half
  },
  colors: {
    brand: '#2f5fb8', // top of the phone screens
    brandDeep: '#14284f', // the same colour, much darker
    glow: '#a9c8ff', // the light in the corner of the screens
    accent: '#5c94ff', // freshly typed letters
    screen: '#0c0e14', dark: '#0a0b10', light: '#f1f2f4', ink: '#12141a',
  },

  opener: 'REPLACE two to four words',
  home: {
    title: 'REPLACE brand', label: 'REPLACE what the number is', amount: 'REPLACE', note: 'REPLACE one fact', section: 'REPLACE list name', more: 'See all',
    rows: [ // five or six real items
      { name: 'REPLACE item', note: 'REPLACE detail', price: 'REPLACE', image: img('item-1') },
    ],
  },

  question: ['REPLACE What if', 'REPLACE the better outcome?'],

  pick: {
    title: 'REPLACE brand', name: 'REPLACE product', price: 'REPLACE', hint: 'REPLACE Choose a colour',
    start: 0, taps: [2, 1, 3], // which choices are tapped, in order; the last one is the one bought
    choices: [ // six real options; each may show its own picture
      { name: 'REPLACE option', color: '#2f5fb8', image: img('option-1') },
    ],
  },

  receipt: {
    title: 'REPLACE Order placed', sub: 'REPLACE web address', section: 'REPLACE Order details',
    lines: [['REPLACE product', 'REPLACE price']], // up to four
    total: ['Total', 'REPLACE'], bar: ['REPLACE Paid online', 'REPLACE'],
  },

  total: {
    title: 'REPLACE Your order', label: 'REPLACE what is counted', prefix: '', start: 0, finish: 0, section: 'REPLACE list name',
    rows: [{ name: 'REPLACE item', note: 'REPLACE detail', price: 'REPLACE', image: img('item-1') }],
    cards: [ // four to six; `add` moves the count, and start plus every `add` must equal finish
      { title: 'REPLACE item', big: 'REPLACE', unit: '', note: 'REPLACE detail', image: img('item-1'), tint: '#e3ebfa', add: 0 },
    ],
  },
};
