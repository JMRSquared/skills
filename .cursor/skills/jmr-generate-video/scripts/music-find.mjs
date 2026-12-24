// Find music a business may use in an advert, download the closest matches and record who to
// credit. Usage: node music-find.mjs <film.json> <music-dir> <words...>
//
// Three catalogues, best produced first:
//   Incompetech: Kevin MacLeod's library, CC BY 4.0, every piece tagged with feel, tempo and instruments
//   ccMixter:    instrumentals by many musicians, CC BY, ranked by listeners
//   Openverse:   anything else marked cc0, public domain, by or by-sa (often Jamendo or Freesound)
// Nothing marked nc (no commercial use) or nd (no edits) is taken: an advert is commercial and the
// track is always cut to the film.
import fs from 'node:fs';
import path from 'node:path';

const AGENT = { 'User-Agent': 'jmr-generate-video' };
const OPENVERSE_LICENCES = ['cc0', 'pdm', 'by', 'by-sa'];
// The owner called a downtempo track "very creepy", so these moods are left out of a promo.
const DARK = /\b(dark|darkness|ambient|downtempo|drone|horror|creepy|eerie|haunting|ominous|scary|sinister|suspense|tension|tense|sad|melancholy|gloomy|dystopian|noir|requiem|thriller|mysterious|somber)\b/i;
const MOOD_TEMPO = { calm: [70, 100], warm: [80, 110], bright: [100, 128], upbeat: [110, 135], driving: [120, 150] };
const SHARE = { incompetech: 4, ccmixter: 3, openverse: 2 };

const clean = (text) => String(text ?? '').replace(/[\x00-\x1f\x7f]+/g, ' ').trim();
const minutes = (mmss) => String(mmss).split(':').reduce((sum, part) => sum * 60 + Number(part), 0);

export function tempoRange(film) {
  const music = film.music ?? {};
  if (Array.isArray(music.bpm) && music.bpm.length === 2) return music.bpm.map(Number);
  return MOOD_TEMPO[music.mood] ?? MOOD_TEMPO.upbeat;
}

// Half and double time feel the same to a listener, so 65 bpm suits a film that wants 130.
export function tempoFits(bpm, [low, high]) {
  return [bpm, bpm * 2, bpm / 2].some((b) => b >= low - 6 && b <= high + 6);
}

export function matchIncompetech(pieces, words, range) {
  const wanted = words.map((w) => w.toLowerCase());
  return pieces
    .map((piece) => {
      const text = [piece.title, piece.feel, piece.description, piece.instruments].join(' ').toLowerCase();
      const hits = wanted.filter((w) => text.includes(w)).length;
      const seconds = minutes(piece.length || '0:0');
      return { piece, hits, seconds, text };
    })
    .filter(({ piece, hits, seconds, text }) => hits > 0 && seconds >= 60 && seconds <= 420
      && !DARK.test(text) && tempoFits(Number(piece.bpm) || 0, range))
    .sort((a, b) => b.hits - a.hits)
    .map(({ piece, seconds }) => ({
      source: 'incompetech',
      title: clean(piece.title),
      creator: 'Kevin MacLeod',
      license: 'by',
      licenseUrl: 'https://creativecommons.org/licenses/by/4.0/',
      page: 'https://incompetech.com/music/royalty-free/music.html',
      url: `https://incompetech.com/music/royalty-free/mp3-royaltyfree/${encodeURIComponent(piece.filename)}`,
      seconds,
      credit: `"${clean(piece.title)}" Kevin MacLeod (incompetech.com). Licensed under Creative Commons: By Attribution 4.0 License, http://creativecommons.org/licenses/by/4.0/`,
    }));
}

async function incompetech(words, range) {
  const response = await fetch('https://incompetech.com/music/royalty-free/pieces.json', { headers: AGENT });
  if (!response.ok) throw new Error(`Incompetech answered ${response.status}`);
  return matchIncompetech(await response.json(), words, range);
}

async function ccmixter(words, range) {
  const params = new URLSearchParams({ search: words.join(' '), search_type: 'any', tags: 'instrumental', lic: 'by', f: 'json', sort: 'rank', limit: '20' });
  const response = await fetch(`https://ccmixter.org/api/query?${params}`, { headers: AGENT });
  if (!response.ok) throw new Error(`ccMixter answered ${response.status}`);
  return (await response.json())
    .map((t) => {
      const mp3 = (t.files ?? []).find((f) => /\.mp3$/i.test(f.download_url ?? ''));
      const bpm = Number(t.upload_extra?.bpm) || 0;
      return mp3 && {
        source: 'ccmixter', title: clean(t.upload_name), creator: clean(t.user_real_name || t.user_name), license: 'by',
        licenseUrl: t.license_url, page: t.file_page_url, url: mp3.download_url, bpm,
        seconds: minutes(mp3.file_format_info?.ps ?? '0:0'), tags: t.upload_tags ?? '',
        credit: `"${clean(t.upload_name)}" by ${clean(t.user_real_name || t.user_name)} (ccmixter.org), licensed under ${t.license_url}`,
      };
    })
    .filter((t) => t && t.seconds >= 60 && !DARK.test(`${t.title} ${t.tags}`) && (!t.bpm || tempoFits(t.bpm, range)));
}

async function openverse(words) {
  const results = [];
  // Openverse serves at most 20 results a page to a client without an account.
  for (const page of [1, 2]) {
    const params = new URLSearchParams({ q: words.join(' '), license: OPENVERSE_LICENCES.join(','), page_size: '20', page: String(page) });
    const response = await fetch(`https://api.openverse.org/v1/audio/?${params}`, { headers: AGENT });
    if (!response.ok) break;
    results.push(...(await response.json()).results);
  }
  const tags = (t) => [t.title, t.genres, ...(t.tags ?? []).map((x) => x.name)].flat().join(' ');
  return results
    .filter((t) => t.duration >= 60000 && t.duration <= 420000 && OPENVERSE_LICENCES.includes(t.license) && !DARK.test(tags(t)))
    .sort((a, b) => OPENVERSE_LICENCES.indexOf(a.license) - OPENVERSE_LICENCES.indexOf(b.license))
    .map((t) => ({
      source: 'openverse', title: clean(t.title), creator: clean(t.creator), license: t.license, licenseUrl: t.license_url,
      page: t.foreign_landing_url, url: t.url, seconds: Math.round(t.duration / 1000),
      credit: `"${clean(t.title)}" by ${clean(t.creator)}, ${t.license.toUpperCase()} ${t.license_url ?? ''}`.trim(),
    }));
}

async function main() {
  const [filmPath, dir, ...words] = process.argv.slice(2);
  if (!filmPath || !dir || !words.length) {
    console.error('usage: node music-find.mjs <film.json> <music-dir> <words...>');
    process.exit(2);
  }
  const film = JSON.parse(fs.readFileSync(filmPath, 'utf8'));
  const range = tempoRange(film);
  fs.mkdirSync(dir, { recursive: true });
  const found = [];
  for (const [name, search] of Object.entries({ incompetech, ccmixter, openverse })) {
    try {
      const tracks = (await search(words, range)).slice(0, SHARE[name]);
      console.error(`music: ${name}: ${tracks.length} matches`);
      found.push(...tracks);
    } catch (error) {
      console.error(`music: ${name} could not be searched (${error.message}); the others still count.`);
    }
  }
  const kept = [];
  for (const [i, track] of found.entries()) {
    const file = path.join(dir, `candidate-${String(i + 1).padStart(2, '0')}.mp3`);
    try {
      const audio = await fetch(track.url, { headers: AGENT, redirect: 'follow' });
      if (!audio.ok) throw new Error(String(audio.status));
      fs.writeFileSync(file, Buffer.from(await audio.arrayBuffer()));
      kept.push({ file, ...track });
      console.error(`music: ${path.basename(file)}  ${track.title} by ${track.creator} (${track.source}, ${track.license})`);
    } catch (error) {
      console.error(`music: could not download ${track.title}: ${error.message}`);
    }
  }
  if (!kept.length) {
    console.error('music: nothing matched. Use one mood word and one genre or instrument, such as "bright ukulele" or "funky groove".');
    process.exit(1);
  }
  fs.writeFileSync(path.join(dir, 'candidates.json'), `${JSON.stringify(kept, null, 1)}\n`);
}

if (import.meta.url === `file://${process.argv[1]}`) await main();
