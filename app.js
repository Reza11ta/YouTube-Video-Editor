'use strict';
const $ = id => document.getElementById(id);
const T = Timeline;
const icon = name => `<svg class="icon" aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">${icons[name]}</svg>`;
const safe = text => String(text).replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;').replaceAll('"', '&quot;');
const pad = n => String(n).padStart(2, '0');
const round = n => Number(n.toFixed(3));
function stamp(seconds, precise = true) {
  const cs = Math.round(seconds * 100);
  const time = pad(Math.floor(cs / 6000)) + ':' + pad(Math.floor(cs / 100) % 60);
  return precise ? time + '.' + pad(cs % 100) : time;
}
function buttonIcon(id, name, label) {
  $(id).innerHTML = icon(name);
  $(id).title = label;
  $(id).setAttribute('aria-label', label);
}
for (const el of document.querySelectorAll('[data-icon]')) {
  el.insertAdjacentHTML('afterbegin', icon(el.dataset.icon));
  if (el.title) el.setAttribute('aria-label', el.title);
}
function tab(id) {
  const panel = $(id).closest('aside');
  for (const btn of panel.querySelectorAll('[data-tab]')) {
    const on = btn.dataset.tab === id;
    btn.classList.toggle('active', on);
    btn.setAttribute('aria-pressed', on);
    $(btn.dataset.tab).hidden = !on;
  }
  panel.querySelector('.scroll').scrollTop = 0;
}
document.querySelectorAll('[data-tab]').forEach(btn => btn.onclick = () => tab(btn.dataset.tab));
function theme(mode) {
  document.documentElement.dataset.theme = mode;
  const next = mode === 'dark' ? 'light' : 'dark';
  buttonIcon('theme', next === 'dark' ? 'moon' : 'sun', 'Switch to ' + next + ' mode');
  $('theme').onclick = () => {
    theme(next);
    try { localStorage.setItem('theme', next); } catch {}
  };
}
theme(document.documentElement.dataset.theme || 'dark');
let notice;
function toast(text) {
  clearTimeout(notice);
  $('toast').hidden = false;
  $('toast').textContent = text;
  notice = setTimeout(() => $('toast').hidden = true, 4200);
}
function message(title, html, confirm) {
  const dialog = $('message');
  dialog.querySelector('h1').textContent = title;
  dialog.querySelector('.content').innerHTML = html;
  dialog.querySelector('[value=ok]').textContent = confirm || 'Close';
  dialog.querySelector('[value=cancel]').hidden = !confirm;
  dialog.returnValue = '';
  dialog.showModal();
  return new Promise(resolve => dialog.onclose = () => resolve(dialog.returnValue === 'ok'));
}

function project() {
  return { clips: [], titles: [], music: null, volume: 1, frame: T.frame() };
}
const media = new Map();
let state = project(), current = 0, selected = -1, kind = 'video', titleIndex = 0;
let playing = false, muted = false, sample = true, importing = false, serial = 0;
const total = () => T.duration(state.clips);
const player = () => media.get(T.locate(state.clips, current)?.clip.id)?.el;
const picture = $('picture'), context = picture.getContext('2d', {alpha: false});
const transport = ['play', 'back', 'forward', 'monitorMute', 'fullscreen'];

async function read(file) {
  const audio = file.type.startsWith('audio/') || /\.(mp3|wav|aac|m4a|flac|ogg|opus)$/i.test(file.name);
  const el = document.createElement(audio ? 'audio' : 'video');
  el.src = URL.createObjectURL(file);
  el.preload = 'auto';
  el.preservesPitch = false;
  try {
    await new Promise((resolve, reject) => {
      const timer = setTimeout(() => reject(Error('Reading the file timed out.')), 20000);
      el.onloadeddata = () => { clearTimeout(timer); resolve(); };
      el.onerror = () => { clearTimeout(timer); reject(Error('This format cannot play here. Try MP4 or MP3.')); };
    });
    if (!Number.isFinite(el.duration) || el.duration <= 0 || (!audio && !el.videoWidth)) {
      throw Error('This file has no playable ' + (audio ? 'audio.' : 'video.'));
    }
    const item = { id: ++serial, file, el, audio, duration: el.duration };
    if (!audio) {
      const thumb = document.createElement('canvas');
      thumb.width = 480;
      thumb.height = Math.max(1, Math.round(480 * el.videoHeight / el.videoWidth));
      thumb.getContext('2d').drawImage(el, 0, 0, thumb.width, thumb.height);
      item.poster = thumb.toDataURL('image/jpeg', .88);
      el.onseeked = () => { if (player() === el) paint(); };
    }
    media.set(item.id, item);
    return item;
  } catch (error) {
    URL.revokeObjectURL(el.src);
    throw error;
  }
}
function library() {
  $('count').textContent = media.size;
  $('demoBadge').hidden = $('demoNote').hidden = !sample;
  $('assets').innerHTML = Array.from(media.values(), m => `
    <article class="asset" data-id="${m.id}">
      ${m.audio ? '' : `<button class="thumb" title="Find clip in timeline"><img alt="" src="${m.poster}"><small>${stamp(m.duration, false)}</small></button>`}
      <div class="row asset-info">
        ${m.audio ? `<div class="sound-icon">${icon('audio-lines')}</div>` : icon('film')}
        <span title="${safe(m.file.name)}">${safe(m.file.name)}${m.audio ? `<small>${stamp(m.duration,false)}</small>` : ''}</span>
        <button class="add" title="${m.audio ? 'Use as music' : 'Append to timeline'}">${icon('plus')}</button>
      </div>
    </article>`).join('');
}
function attach(item) {
  if (item.audio) {
    state.music = { ...T.span(item.id, item.duration), start: 0, volume: 1 };
    kind = 'music';
  } else {
    selected = state.clips.push(T.span(item.id, item.duration)) - 1;
    kind = 'video';
  }
}
$('assets').onclick = event => {
  const btn = event.target.closest('button');
  if (!btn) return;
  pause();
  const item = media.get(Number(btn.closest('article').dataset.id));
  const i = state.clips.findIndex(clip => clip.id === item.id);
  if (btn.classList.contains('thumb') && i >= 0) {
    selected = i;
    kind = 'video';
  } else {
    remember();
    attach(item);
  }
  if (item.audio) tab('audio');
  else current = T.duration(state.clips.slice(0, selected));
  refresh();
};
function reset() {
  pause();
  for (const m of media.values()) {
    URL.revokeObjectURL(m.el.src);
    m.el.removeAttribute('src');
    m.el.load();
  }
  media.clear();
  state = project();
  current = 0; selected = -1; kind = 'video'; titleIndex = 0;
  sample = false;
  $('name').value = 'Untitled project';
  $('scale').value = 0;
  clearHistory();
  tab('media'); tab('canvas');
}
$('new').onclick = async () => {
  if (importing) return;
  pause();
  if (media.size && !sample && !await message('Start a new project?', 'This clears the current edits and media library. Your original files stay on disk.', 'New project')) return;
  reset(); refresh();
};
$('name').onkeydown = e => { if (e.key === 'Enter') e.target.blur(); };
$('name').onblur = () => { if (!$('name').value.trim()) $('name').value = 'Untitled project'; };
async function loadFiles(files, isDemo = false) {
  if (importing) return;
  importing = true;
  pause();
  let addedMusic = false;
  try {
    for (const file of files) {
      try {
        const m = await read(file);
        if (sample && !isDemo && !m.audio) {
          media.delete(m.id);
          const musicItem = state.music && media.get(state.music.id);
          const customMusic = musicItem?.custom && musicItem;
          if (customMusic) media.delete(customMusic.id);
          const mix = state.music;
          reset();
          if (customMusic) { media.set(customMusic.id, customMusic); state.music = mix; }
          media.set(m.id, m);
        }
        if (!m.audio && !state.clips.length) $('name').value = file.name.replace(/\.[^.]+$/, '');
        if (!isDemo) { m.custom = true; remember(); }
        if (!m.audio || !addedMusic) attach(m);
        if (m.audio) addedMusic = true;
        prepare(m);
      } catch (err) {
        toast(file.name + ' · ' + err.message);
      }
    }
    if (isDemo && state.clips.length) {
      $('name').value = 'Sunset Drive';
      current = 2.25; kind = 'video'; selected = 0;
    } else if (addedMusic) tab('audio');
  } finally {
    importing = false;
    refresh();
  }
}
$('import').onclick = $('empty').onclick = () => $('files').click();
$('files').onchange = e => { loadFiles([...e.target.files]); e.target.value = ''; };
window.ondragover = e => {
  e.preventDefault();
  if (!document.querySelector('dialog[open]')) $('drop').hidden = false;
};
window.ondragleave = e => { if (!e.relatedTarget) $('drop').hidden = true; };
window.ondrop = e => {
  e.preventDefault();
  $('drop').hidden = true;
  if (!document.querySelector('dialog[open]')) loadFiles([...e.dataTransfer.files]);
};

function draw(ctx, source, time) {
  const { width, height } = ctx.canvas;
  ctx.drawImage(source, 0, 0, width, height);
}
function paint() {
  const el = player();
  if (el?.readyState >= 2) draw(context, el, current);
}
function layout() {
  const [w,h] = T.resolution(state.frame.ratio);
  $('dimensions').textContent = w + ' × ' + h;
  const scale = Math.min(1, $('stage').clientWidth * devicePixelRatio / w, $('stage').clientHeight * devicePixelRatio / h);
  picture.width = Math.round(w * scale);
  picture.height = Math.round(h * scale);
  picture.style.width = w / h > $('stage').clientWidth / $('stage').clientHeight ? '100%' : 'auto';
  picture.style.height = picture.style.width === 'auto' ? '100%' : 'auto';
  paint();
}
function checkSound(el, volume) {
  el.volume = volume;
  el.muted = muted || !volume;
}
function syncMusic() {
  const m = state.music;
  if (!m) return;
  const el = media.get(m.id).el;
  const time = T.musicTime(m, current);
  checkSound(el, m.volume);
  if (!playing || time === null) { el.pause(); return; }
  el.playbackRate = m.speed;
  if (el.paused || Math.abs(el.currentTime - time) > .08) el.currentTime = time;
  if (el.paused) el.play().catch(() => {});
}
function sync() {
  const point = T.locate(state.clips, current);
  const el = player();
  for (const item of media.values()) {
    if (item.el !== el && item.id !== state.music?.id) item.el.pause();
  }
  if (el) {
    el.playbackRate = point.clip.speed;
    checkSound(el, state.volume);
    const target = Math.min(point.source, point.clip.out - .0001);
    if (Math.abs(el.currentTime - target) > .0001) el.currentTime = Math.max(0,target);
    if (playing && el.paused) el.play().catch(err => {
      if (err.name !== 'AbortError') { pause(); toast('Could not start playback.'); }
    });
  }
  syncMusic();
  paint();
  position();
}
let raf;
function tick() {
  if (!playing) return;
  const point = T.locate(state.clips, current), el = player();
  if (el.readyState >= 2 && !el.seeking) {
    const time = point.start + (el.currentTime - point.clip.in) / point.clip.speed;
    if (time >= point.end - .001 || el.ended) {
      current = point.end;
      if (current >= total() - .001) { pause(); current = total(); }
      sync();
    } else {
      current = T.clamp(time, point.start, point.end);
      syncMusic(); paint(); position();
    }
  }
  if (playing) raf = requestAnimationFrame(tick);
}
function pause() {
  playing = false;
  cancelAnimationFrame(raf);
  for (const {el} of media.values()) el.pause();
  buttonIcon('play', 'play', 'Play (Space)');
}
function togglePlay() {
  if (!total()) return;
  if (playing) return pause();
  if (current >= total() - .001) current = 0;
  playing = true;
  buttonIcon('play', 'pause', 'Pause (Space)');
  sync();
  raf = requestAnimationFrame(tick);
}
function seek(time) {
  pause();
  current = T.clamp(time, 0, total());
  sync();
}
$('play').onclick = togglePlay;
$('back').onclick = () => seek(current - 1/30);
$('forward').onclick = () => seek(current + 1/30);
$('monitorMute').onclick = () => {
  muted = !muted;
  buttonIcon('monitorMute', muted ? 'volume-x' : 'volume-2', muted ? 'Unmute preview' : 'Mute preview');
  if (player()) checkSound(player(), state.volume);
  syncMusic();
};
$('fullscreen').onclick = () => document.fullscreenElement ? document.exitFullscreen() : $('monitor').requestFullscreen();
document.onfullscreenchange = () => buttonIcon('fullscreen', document.fullscreenElement ? 'minimize' : 'maximize', document.fullscreenElement ? 'Exit full screen' : 'Full screen');
new ResizeObserver(layout).observe($('stage'));
function position() { $('now').textContent = stamp(current); }
function remember() {}
function clearHistory() {}
function prepare() {}
function refresh() {
  library();
  $('total').textContent = stamp(total());
  picture.hidden = !total();
  $('empty').hidden = !!total();
  for (const id of transport) $(id).disabled = !total();
  layout();
  sync();
}
function start() {
  const files = demo.map((data,i) => new File([Uint8Array.from(atob(data), c => c.charCodeAt(0))],
    i ? 'Night Pulse.mp3' : 'Sunset Drive.mp4', {type: i ? 'audio/mpeg' : 'video/mp4'}));
  loadFiles(files, true);
}
start();
