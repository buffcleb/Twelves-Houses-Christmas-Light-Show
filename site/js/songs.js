// The programme. Put audio files in the music folder and list them here, in playing order.
// A plain file name is enough: '03-silent-night.mp3' appears as "Silent Night".
// To choose the title yourself: { file: '03-silent-night.mp3', title: 'Stille Nacht' }
export const LIST = [
  '01-Joy-to-the-World.mp3',
  '02-Jingle-Bells.mp3',
  '03-God-Rest-Ye-Merry-Gentlemen.mp3',
  '04-The-First-Noel.mp3',
  '05-O-Holy-Night.mp3',
  '06-We-Wish-You-a-Merry-Christmas.mp3',
];

const FOLDER = './music/';
const small = /^(a|an|and|at|by|for|in|of|on|the|to)$/i;
const titleOf = (file) => file.replace(/\.[^.]+$/, '').replace(/^\d+[\s._-]+/, '').split(/[\s_-]+/).filter(Boolean)
  .map((w, i) => (i && small.test(w) ? w.toLowerCase() : w[0].toUpperCase() + w.slice(1))).join(' ');

export const SONGS = LIST.map((s) => (typeof s === 'string' ? { file: s } : s)).map(({ file, title }) => ({
  title: title ?? titleOf(file), url: FOLDER + encodeURIComponent(file),
}));

/** Length in seconds, from the file's header. Asked one at a time, so a long list stays light. */
let queue = Promise.resolve();
export const lengthOf = (url) => (queue = queue.then(() => new Promise((done) => {
  const a = new Audio(), finish = (v) => { clearTimeout(timer); a.onloadedmetadata = a.onerror = null; a.removeAttribute('src'); a.load(); done(v); };
  const timer = setTimeout(finish, 8000, null);
  a.preload = 'metadata';
  a.onloadedmetadata = () => finish(Number.isFinite(a.duration) ? a.duration : null);
  a.onerror = () => finish(null);
  a.src = url;
})));
