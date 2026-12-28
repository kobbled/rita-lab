// "Say it": the browser's speech synthesis, offline voices only, and a tapped rhythm that needs no voice.
import { h, toast } from './dom.js';
import { load, save } from './store.js';

const synth = window.speechSynthesis;
// Some browsers list voices that send the text to a server. RiTa Lab is offline only, so leave those out.
const localVoices = () => (synth?.getVoices() || []).filter(v => v.localService);
const opts = { voice: '', rate: 0.9, ...load('speak', {}) };

function currentVoice() {
  const list = localVoices();
  return list.find(v => v.voiceURI === opts.voice) || list.find(v => v.default && /^en/i.test(v.lang)) || list.find(v => /^en/i.test(v.lang)) || list[0];
}

export function stop() {
  synth?.cancel();
  if (audio) { audio.close(); audio = null; }
}

export function say(text) {
  const voice = currentVoice();
  if (!voice) { toast('No offline voice in this browser'); return; }
  stop();
  const u = new SpeechSynthesisUtterance(text);
  u.voice = voice;
  u.lang = voice.lang;
  u.rate = opts.rate;
  synth.speak(u);
}

let audio = null;
/** Tap a line's beats: pattern of '1' (strong) and '0' (weak), one tap per syllable. */
export function tap(pattern) {
  stop();
  const Ctx = window.AudioContext || window.webkitAudioContext;
  if (!Ctx) { toast('This browser can’t play sounds'); return; }
  audio = new Ctx();
  const step = 0.26 / opts.rate;
  [...pattern].forEach((b, i) => {
    const t = audio.currentTime + 0.05 + i * step;
    const osc = audio.createOscillator(), gain = audio.createGain();
    osc.frequency.value = b === '1' ? 520 : 300;
    gain.gain.setValueAtTime(0.0001, t);
    gain.gain.exponentialRampToValueAtTime(b === '1' ? 0.5 : 0.13, t + 0.01);
    gain.gain.exponentialRampToValueAtTime(0.0001, t + (b === '1' ? 0.2 : 0.1));
    osc.connect(gain).connect(audio.destination);
    osc.start(t);
    osc.stop(t + 0.25);
  });
}

export const sayButton = (text, label = '🔊 Say it') => h('button', { class: 'icon say', type: 'button', title: 'Read it aloud', 'aria-label': `Say “${text}”`, onclick: () => say(text) }, label);
export const tapButton = (pattern, label = '🥁') => h('button', { class: 'icon', type: 'button', title: 'Tap the rhythm', 'aria-label': 'Tap the rhythm', onclick: () => tap(pattern) }, label);

/** Voice and speed pickers. Voices can load late, so it repaints when they arrive. quiet: show nothing if there are no voices. */
export function voiceBar({ quiet = false } = {}) {
  const box = h('div', { class: 'row small filters' });
  const paint = () => {
    const list = localVoices().sort((a, b) => /^en/i.test(b.lang) - /^en/i.test(a.lang) || a.name.localeCompare(b.name));
    document.documentElement.classList.toggle('novoice', !list.length); // hides the 🔊 buttons
    const speed = h('select', { 'aria-label': 'Speed' }, [[0.6, 'Slow'], [0.9, 'Normal'], [1.2, 'Fast']].map(([v, t]) => h('option', { value: v }, t)));
    speed.value = String(opts.rate);
    speed.addEventListener('change', () => { opts.rate = Number(speed.value); save('speak', opts); });
    let voices = h('span', { class: 'muted' }, 'No offline voice in this browser. 🥁 taps the rhythm instead.');
    if (list.length) {
      voices = h('select', { 'aria-label': 'Voice' }, list.map(v => h('option', { value: v.voiceURI }, `${v.name} (${v.lang})`)));
      voices.value = currentVoice().voiceURI;
      voices.addEventListener('change', () => { opts.voice = voices.value; save('speak', opts); });
    }
    box.hidden = quiet && !list.length;
    box.replaceChildren(h('span', { class: 'muted' }, 'Voice:'), voices, speed);
  };
  paint();
  synth?.addEventListener?.('voiceschanged', () => { if (box.isConnected) paint(); });
  return box;
}
