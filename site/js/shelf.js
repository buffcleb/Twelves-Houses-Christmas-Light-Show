// Finished analyses, kept in the browser. Filed under the audio's own fingerprint,
// so a replaced file is listened to afresh. Every failure just means "not saved".
const VERSION = 1;                                        // raise this when analysis-worker.js changes

const ask = (r) => new Promise((ok, no) => { r.onsuccess = () => ok(r.result); r.onerror = () => no(r.error); });
let opening;
const open = () => (opening ??= new Promise((ok, no) => {
  const r = indexedDB.open('twelve-houses', VERSION);
  r.onupgradeneeded = () => { for (const n of [...r.result.objectStoreNames]) r.result.deleteObjectStore(n); r.result.createObjectStore('analyses'); };
  r.onsuccess = () => { r.result.onversionchange = () => r.result.close(); ok(r.result); };
  r.onerror = r.onblocked = () => no(r.error);
}));
const store = async (mode) => (await open()).transaction('analyses', mode).objectStore('analyses');

export async function fingerprint(bytes) {
  try { return [...new Uint8Array(await crypto.subtle.digest('SHA-256', bytes))].map((b) => b.toString(16).padStart(2, '0')).join(''); } catch { return null; }
}
export async function recall(key) { try { return key && await ask((await store('readonly')).get(key)); } catch { return null; } }
export async function save(key, data) { try { if (key) await ask((await store('readwrite')).put(data, key)); } catch { /* full or private: carry on */ } }
