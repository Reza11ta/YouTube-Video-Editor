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
  if (id === 'filters') filterPreviews();
}
document.querySelectorAll('[data-tab]').forEach(btn => btn.onclick = () => tab(btn.dataset.tab));
function theme(mode) {
  document.documentElement.dataset.theme = mode;
  const next = mode === 'dark' ? 'light' : 'dark';
  buttonIcon('theme', next === 'dark' ? 'moon' : 'sun', 'Switch to ' + next + ' mode');
  $('theme').onclick = () => {
    theme(next);
    drawWave();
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
  return { clips: [], titles: [], music: null, frame: T.frame(),
    filter: 'Original', intensity: 100, fadeIn: 0, fadeOut: 0 };
}
const media = new Map();
let state = project(), current = 0, selected = -1, kind = 'video', titleIndex = 0;
let playing = false, muted = false, importing = false, serial = 0;
const total = () => T.duration(state.clips);
const player = () => media.get(T.locate(state.clips, current)?.clip.id)?.el;
const picture = $('picture'), context = picture.getContext('2d', {alpha: false});
const transport = document.querySelectorAll('.transport button');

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
      el.onseeked = () => {
        if (player() === el) { paint(); filterPreviews(); }
      };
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
    state.music = { ...T.span(item.id, item.duration), start: 0 };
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
    m.input?.dispose();
    URL.revokeObjectURL(m.el.src);
    m.el.removeAttribute('src');
    m.el.load();
  }
  media.clear();
  state = project();
  current = 0; selected = -1; kind = 'video'; titleIndex = 0;
  $('name').value = 'Untitled project';
  $('quality').value = '1080';
  fadeScope = 'video';
  $('scale').value = 0;
  clearHistory();
  tab('media'); tab('canvas');
}
$('new').onclick = async () => {
  if (importing) return;
  pause();
  if (media.size && !await message('Start a new project?', 'This clears the current edits and media library. Your original files stay on disk.', 'New project')) return;
  reset(); refresh();
};
$('name').onkeydown = e => { if (e.key === 'Enter') e.target.blur(); };
$('name').onblur = () => { if (!$('name').value.trim()) $('name').value = 'Untitled project'; };
async function loadFiles(files) {
  if (importing) return;
  importing = true;
  $('export').disabled = true;
  $('new').disabled = true;
  $('import').disabled = $('empty').disabled = true;
  $('import').querySelector('span').textContent = 'Reading files…';
  pause();
  let addedMusic = false, firstVideo = -1;
  try {
    for (const file of files) {
      try {
        const m = await read(file);
        if (!m.audio && !state.clips.length && $('name').value === 'Untitled project') {
          $('name').value = file.name.replace(/\.[^.]+$/, '');
        }
        if (!m.audio || !addedMusic) {
          remember();
          attach(m);
          if (!m.audio && firstVideo < 0) firstVideo = selected;
        }
        if (m.audio) addedMusic = true;
        prepare(m);
      } catch (err) {
        toast(file.name + ' · ' + err.message);
      }
    }
    if (firstVideo >= 0) {
      selected = firstVideo;
      current = T.duration(state.clips.slice(0,selected));
    }
    if (addedMusic) tab('audio');
  } finally {
    importing = false;
    $('new').disabled = $('import').disabled = $('empty').disabled = false;
    $('import').querySelector('span').innerHTML = icon('upload') + 'Import media';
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

// Only the defocused layer needs a low-resolution surface. Reuse it across frames.
const backdrop = document.createElement('canvas');
const blurContext = backdrop.getContext('2d', {alpha: false});
function draw(ctx, source, time) {
  const { width, height } = ctx.canvas;
  const sw = source.videoWidth || source.width, sh = source.videoHeight || source.height;
  const f = state.frame;
  const effect = filterStyle(state.filter, state.intensity);
  const point = T.locate(state.clips,time);
  const [x,y,w,h] = T.placement(f,width,height,sw,sh,point);
  if (f.blur && (x>0 || y>0 || x+w<width || y+h<height)) {
    const k = 192 / Math.min(width,height);
    const bw = Math.round(width*k), bh = Math.round(height*k);
    if (backdrop.width !== bw || backdrop.height !== bh) {
      backdrop.width = bw;
      backdrop.height = bh;
    }
    const scale = Math.max(bw/sw, bh/sh) * 1.16;
    blurContext.fillStyle = f.color;
    blurContext.fillRect(0,0,bw,bh);
    blurContext.filter = (effect === 'none' ? '' : effect + ' ') + 'blur(5px) brightness(66%)';
    blurContext.drawImage(source,(bw-sw*scale)/2,(bh-sh*scale)/2,sw*scale,sh*scale);
    blurContext.filter = 'none';
    ctx.drawImage(backdrop,0,0,width,height);
  } else {
    ctx.fillStyle = f.color;
    ctx.fillRect(0,0,width,height);
  }
  if (effect !== 'none') ctx.filter = effect;
  ctx.drawImage(source,x,y,w,h);
  if (effect !== 'none') ctx.filter = 'none';
  drawTitles(ctx,time);
  let opacity = state.fadeIn || state.fadeOut ? T.fade(state,time,total()) : 1;
  if (point.clip.fadeIn || point.clip.fadeOut) {
    opacity = Math.min(opacity,T.fade(point.clip,time-point.start,T.length(point.clip)));
  }
  if (opacity < 1) {
    ctx.fillStyle = 'rgba(0,0,0,'+(1-opacity)+')';
    ctx.fillRect(0,0,width,height);
  }
}
function paint() {
  const el = player();
  if (el?.readyState >= 2) draw(context, el, current);
}
function layout() {
  const [w,h] = T.resolution(state.frame.ratio);
  $('dimensions').textContent = w + ' × ' + h;
  const scale = Math.min(1, $('stage').clientWidth * devicePixelRatio / w, $('stage').clientHeight * devicePixelRatio / h);
  if (picture.width !== Math.round(w*scale)) picture.width = Math.round(w*scale);
  if (picture.height !== Math.round(h*scale)) picture.height = Math.round(h*scale);
  picture.style.width = w / h > $('stage').clientWidth / $('stage').clientHeight ? '100%' : 'auto';
  picture.style.height = picture.style.width === 'auto' ? '100%' : 'auto';
  paint();
}
function checkSound(el, volume) {
  if (Math.abs(el.volume-volume) > 1e-6) el.volume = volume;
  if (el.muted !== (muted || !volume)) el.muted = muted || !volume;
}
function syncVideoVolume() {
  const point = T.locate(state.clips, current);
  if (point) checkSound(media.get(point.clip.id).el, point.clip.volume);
}
function musicLength(m) {
  const available = total() - m.start;
  // The solo player also works before a video has been added.
  return available > 0 ? Math.min(T.length(m),available) : T.length(m);
}
function syncMusic(continuous = false) {
  const m = state.music;
  if (!m) return 0;
  const el = media.get(m.id).el;
  const time = T.musicTime(m, current);
  const gain = (m.fadeIn || m.fadeOut) ? T.fade(m,current-m.start,musicLength(m)) : 1;
  checkSound(el, m.volume * gain);
  if (!playing || time === null) { el.pause(); return 0; }
  if (el.playbackRate !== m.speed) el.playbackRate = m.speed;
  const drift = (el.currentTime - time) / m.speed;
  // Don't restart a song that finished just ahead of the picture.
  if (continuous && el.ended && drift < .5) return 0;
  if (continuous && !el.paused && Math.abs(drift) < .5) return el.seeking ? 0 : drift;
  if (el.paused || Math.abs(drift) > .08) el.currentTime = time;
  if (el.paused) el.play().catch(() => {});
  return 0;
}
function sync() {
  const point = T.locate(state.clips, current);
  const el = player();
  for (const item of media.values()) {
    if (item.el !== el && item.id !== state.music?.id) item.el.pause();
  }
  if (el) {
    el.playbackRate = T.timing(point.clip).speedAt(current-point.start);
    checkSound(el, point.clip.volume);
    const target = Math.min(point.source, point.clip.out - .0001);
    if (Math.abs(el.currentTime - target) > .0001) el.currentTime = Math.max(0,target);
    // A different file may already be at the requested frame, with no seeked event.
    if (!el.seeking && !$('filters').hidden && $('filters').dataset.source !== String(point.clip.id)) filterPreviews();
    if (playing && el.paused) el.play().catch(err => {
      if (err.name !== 'AbortError') { pause(); toast('Could not start playback.'); }
    });
  }
  // On startup let the first decoded video frame start the music clock.
  if (!playing || !state.music || !media.get(state.music.id).el.paused) syncMusic();
  paint();
  position();
  if (!playing && viewport.scrollWidth > viewport.clientWidth) {
    const x = rail.getBoundingClientRect().left + current * pps;
    const box = viewport.getBoundingClientRect();
    if (x < box.left || x > box.right) viewport.scrollLeft = current * pps - box.width / 2;
  }
}
let raf;
function tick() {
  if (!playing) return;
  let {clip, index, start, end} = T.locate(state.clips, current);
  const el = media.get(clip.id).el;
  if (el.readyState >= 2 && !el.seeking) {
    // Keep the decoder running across contiguous splits, even when the rate changes.
    // A single animation frame can cross several short clips.
    const source = el.currentTime;
    let next = state.clips[index+1];
    while (!el.ended && source >= clip.out && next?.id === clip.id && next.in === clip.out) {
      start = end;
      clip = next;
      end += T.length(clip);
      index++;
      next = state.clips[index+1];
    }
    if (source >= clip.out || el.ended) {
      current = end;
      if (!next) pause();
      sync();
    } else {
      checkSound(el, clip.volume);
      const clock = T.timing(clip);
      current = T.clamp(start + clock.elapsedAt(source), start, end);
      const speed = clock.speedAt(current-start);
      // Buffered audio can briefly lag a rate change. Ease the picture back into
      // sync instead of interrupting the music with a seek.
      const drift = syncMusic(true);
      const tolerance = el.playbackRate === speed ? .08 : .035;
      const rate = Math.abs(drift) > tolerance ? speed * (1 + .02 * Math.sign(drift)) : speed;
      if (el.playbackRate !== rate) el.playbackRate = rate;
      paint(); position();
    }
  }
  if (playing) raf = requestAnimationFrame(tick);
}
function pause() {
  stopSolo();
  if (playing) filterPreviews();
  playing = false;
  cancelAnimationFrame(raf);
  for (const {el} of media.values()) el.pause();
  buttonIcon('play', 'play', 'Play (Space)');
}
function togglePlay() {
  if (!total()) return;
  stopSolo();
  if (playing) return pause();
  if (current >= total() - .001) current = 0;
  playing = true;
  buttonIcon('play', 'pause', 'Pause (Space)');
  sync();
  raf = requestAnimationFrame(tick);
}
function seek(time, keepPlaying = false) {
  const end = total();
  if (solo || (playing && (!keepPlaying || time >= end))) pause();
  current = T.clamp(time, 0, end);
  sync();
}
$('play').onclick = togglePlay;
for (const button of document.querySelectorAll('[data-jump]')) {
  button.onclick = () => seek(current + Number(button.dataset.jump), true);
}
function stepTime(direction) {
  const point = T.locate(state.clips, current + (direction < 0 ? -1e-6 : 0));
  if (!point) return 0;
  const fps = media.get(point.clip.id).fps || 30;
  const clock = T.timing(point.clip);
  const source = clock.sourceAt(current-point.start);
  const target = T.clamp(source+direction/fps,point.clip.in,point.clip.out);
  return Math.abs(point.start+clock.elapsedAt(target)-current);
}
$('back').onclick = () => seek(current - stepTime(-1));
$('forward').onclick = () => seek(current + stepTime(1));
$('now').onfocus = e => { pause(); e.target.select(); };
$('now').onkeydown = e => {
  if (e.key === 'Escape') e.target.value = '';
  if (e.key === 'Enter' || e.key === 'Escape') e.target.blur();
};
$('now').onblur = e => {
  const value = e.target.value.trim();
  if (value !== stamp(current) && /^(?:\d+:)?\d+(?:\.\d+)?$/.test(value)) {
    const parts = value.split(':').map(Number);
    seek(parts.pop() + 60*(parts[0] || 0));
    viewport.scrollLeft = current*pps - viewport.clientWidth/2;
  }
  position();
};
$('monitorMute').onclick = () => {
  stopSolo();
  muted = !muted;
  buttonIcon('monitorMute', muted ? 'volume-x' : 'volume-2', muted ? 'Unmute preview' : 'Mute preview');
  syncVideoVolume();
  syncMusic();
};
$('fullscreen').onclick = () => document.fullscreenElement ? document.exitFullscreen() : $('monitor').requestFullscreen();
document.onfullscreenchange = () => buttonIcon('fullscreen', document.fullscreenElement ? 'minimize' : 'maximize', document.fullscreenElement ? 'Exit full screen' : 'Full screen');
new ResizeObserver(layout).observe($('stage'));

function refresh() {
  library();
  $('total').textContent = stamp(total());
  $('export').disabled = importing || !total();
  $('now').disabled = !total();
  picture.hidden = !total();
  $('empty').hidden = !!total();
  for (const button of transport) button.disabled = !total();
  layout();
  controls();
  tracks();
  sync();
}


// History stores edit decisions, never copies of the source files.
const past = [], future = [];
let unsaved = false;
window.addEventListener('beforeunload', event => {
  if (!unsaved || !media.size) return;
  event.preventDefault();
  event.returnValue = true;
});
function snapshot() { return structuredClone({ state, current, selected, kind, titleIndex }); }
function historyButtons() {
  $('undo').disabled = !past.length;
  $('redo').disabled = !future.length;
}
function remember() {
  unsaved = true;
  past.push(snapshot());
  if (past.length > 100) past.shift();
  future.length = 0;
  historyButtons();
}
function clearHistory() { unsaved = false; past.length = future.length = 0; historyButtons(); }
function restore(from, to) {
  if (!from.length) return;
  unsaved = true;
  pause();
  to.push(snapshot());
  ({ state, current, selected, kind, titleIndex } = from.pop());
  historyButtons();
  refresh();
}
$('undo').onclick = () => restore(past, future);
$('redo').onclick = () => restore(future, past);
$('split').onclick = () => {
  pause();
  if (!T.canSplit(T.locate(state.clips, current), current)) return;
  remember();
  selected = T.split(state.clips, current);
  kind = 'video';
  refresh();
};
function discard(only) {
  pause();
  remember();
  if (kind === 'music') state.music = null;
  else if (kind === 'title') state.titles.splice(titleIndex, 1);
  else {
    current = T.remove(state.clips, selected, current, only);
    selected = Math.min(selected, state.clips.length - 1);
  }
  kind = 'video';
  titleIndex = Math.max(0, Math.min(titleIndex, state.titles.length - 1));
  refresh();
}
$('keep').onclick = () => discard(true);
$('delete').onclick = () => discard(false);
function selection() {
  $('delete').disabled = kind === 'video' ? selected < 0 : kind === 'music' ? !state.music : !state.titles[titleIndex];
  $('keep').disabled = kind !== 'video' || state.clips.length < 2;
  for (const node of $('rail').querySelectorAll('[data-kind]')) {
    node.classList.toggle('chosen', kind === node.dataset.kind && (kind === 'music' ||
      Number(node.dataset.index) === (kind === 'video' ? selected : titleIndex)));
  }
}
async function prepare(item) {
  try {
    const input = item.input = new MB.Input({formats: MB.ALL_FORMATS, source: new MB.BlobSource(item.file)});
    if (item.audio) return await waveform(item);
    const track = await input.getPrimaryVideoTrack();
    if (!track || !await track.canDecode()) return;
    const sink = new MB.CanvasSink(track, {width: 160, height: 90, fit: 'cover', poolSize: 2});
    const {averagePacketRate} = await track.computePacketStats(100);
    if (Number.isFinite(averagePacketRate) && averagePacketRate>0) item.fps=averagePacketRate;
    const count = Math.min(48, Math.max(16, Math.ceil(item.duration / 2)));
    const ts = Array.from({length: count}, (_, i) => (i + .5) * item.duration / count);
    const frame = document.createElement('canvas');
    frame.width = 160; frame.height = 90;
    const thumbs = [];
    for await (const sample of sink.canvasesAtTimestamps(ts)) {
      if (!media.has(item.id)) break;
      if (sample) frame.getContext('2d').drawImage(sample.canvas, 0, 0);
      thumbs.push(sample ? frame.toDataURL('image/jpeg', .78) : item.poster);
    }
    item.thumbs = thumbs;
    if (media.has(item.id)) tracks();
  } catch (err) {
    if (media.has(item.id)) console.warn('Timeline preview unavailable', err);
  }
}

const rail = $('rail'), viewport = $('viewport');
let pps = 1;
function position() {
  if (document.activeElement !== $('now')) {
    const value = stamp(current);
    $('now').value = value;
    $('now').style.width = (value.length+.4)+'ch';
  }
  $('head').style.transform = `translateX(${current * pps}px)`;
  const point = T.locate(state.clips,current);
  $('split').disabled = !T.canSplit(point,current);
  const cursor = $('rampCursor');
  if (cursor) {
    cursor.style.display = point?.index === selected ? '' : 'none';
    if (point?.index === selected) {
      const x = 240*(current-point.start)/(point.end-point.start);
      cursor.setAttribute('transform','translate('+x+' 0)');
    }
  }
  const pos = current * pps - viewport.scrollLeft;
  if (playing && (pos > viewport.clientWidth - 16 || pos < 0)) viewport.scrollLeft = current * pps;
}
function fillRange(el) {
  el.style.setProperty('--pct', (el.value - el.min) * 100 / (el.max - el.min) + '%');
}
function trackLabel(name, symbol, button = '') {
  return `<div class="row track-label">${icon(symbol)}${name}${button}</div>`;
}
function clipLabel(clip) {
  const volume = clip.volume === 1 ? icon('film') :
    icon(clip.volume ? 'volume-2' : 'volume-x') + round(clip.volume*100) + '% · ';
  const speed = (clip.ramp ? 'Ramp · ' : '') + (clip.speed === 1 ? '' : clip.speed + '× · ');
  const motion = clip.motion ? icon({in:'zoom-in',out:'zoom-out',left:'move-horizontal',right:'move-horizontal'}[clip.motion.type]) : '';
  return volume + motion + speed + safe(media.get(clip.id).file.name);
}
function tracks() {
  updateTiming();
  const duration = total() || 10;
  const width = Math.max(1, viewport.clientWidth - 30) * Math.pow(64, $('scale').value / 100);
  pps = width / duration;
  rail.style.width = width + 'px';
  fillRange($('scale'));
  $('scale').disabled = !total();
  $('zoomOut').disabled = $('fit').disabled = !total() || !$('scale').valueAsNumber;
  $('zoomIn').disabled = !total() || $('scale').valueAsNumber === 100;
  const steps = [.01,.02,.05,.1,.2,.25,.5,1,2,5,10,15,30,60,120,300,600,1200,1800,3600];
  const step = steps.find(n => n * pps >= 69) || Math.ceil(70 / pps);
  const interval = step * pps;
  let ticks = '';
  for (let i=0; i*interval < width - 15; i++) {
    ticks += `<span style="left:${i*interval}px">${stamp(i*step, step < 1)}</span>`;
  }
  $('ruler').style.setProperty('--step', interval/5+'px');
  $('ruler').innerHTML = ticks;
  let start = 0;
  $('videoTrack').innerHTML = state.clips.map((clip, i) => {
    const item = media.get(clip.id), clock = T.timing(clip), size = clock.duration*pps;
    const count = Math.min(90, Math.max(1, Math.round(size / 94)));
    let film = '';
    for (let k=0; k<count; k++) {
      const time = clock.sourceAt((k+.5)/count*clock.duration);
      const frames = item.thumbs || [];
      const rate = frames.length / item.duration;
      const first = Math.max(0,Math.ceil(clip.in*rate-.5));
      const last = Math.ceil(clip.out*rate-.5)-1;
      const index = first <= last ? T.clamp(Math.floor(time*rate),first,last) : Math.floor(time*rate);
      const src = frames[index] || item.poster;
      film += `<img draggable="false" src="${src}" alt="">`;
    }
    const left = start * pps;
    start += clock.duration;
    return `<div class="block video-block" data-kind="video" data-index="${i}" style="left:${left}px;width:${size}px">
      <div class="frames">${film}</div><span>${clipLabel(clip)}</span></div>`;
  }).join('') || '<button id="addVideo">+ Add video</button>';
  if ($('addVideo')) $('addVideo').onclick = () => $('files').click();
  $('headers').innerHTML = '<div class="ruler-space"></div>' + trackLabel('Video','video') + trackLabel('Music','eighth-notes');
  titleLane();
  musicLane();
  drawWave();
  selection();
  position();
}
function musicLane() {
  const m = state.music;
  if (m && m.start >= total()) {
    $('musicTrack').innerHTML = '<button id="showMusic"></button>';
    $('showMusic').textContent = total() ? 'Music starts after the video · Edit timing' : media.get(m.id).file.name + ' · Edit music';
    $('showMusic').onclick = () => { kind = 'music'; tab('audio'); selection(); };
    return;
  }
  $('musicTrack').innerHTML = m ? `<div class="block music-block" data-kind="music" style="left:${m.start*pps}px;width:${Math.min(T.length(m),total()-m.start)*pps}px"><canvas id="wave"></canvas><span>${icon('eighth-notes')}${safe(media.get(m.id).file.name)}</span><i data-trim="left"></i><i data-trim="right"></i></div>` : '<button id="addMusic">+ Add music</button>';
  if ($('addMusic')) $('addMusic').onclick = () => { tab('audio'); $('musicFile').click(); };
}
function scaleTimeline(value) {
  const before = current * pps - viewport.scrollLeft;
  $('scale').value = value;
  tracks();
  viewport.scrollLeft = current * pps - T.clamp(before, 0, viewport.clientWidth * .8);
}
$('scale').oninput = e => scaleTimeline(e.target.valueAsNumber);
$('zoomOut').onclick = () => scaleTimeline($('scale').valueAsNumber - 12);
$('zoomIn').onclick = () => scaleTimeline($('scale').valueAsNumber + 12);
$('fit').onclick = () => scaleTimeline(0);
new ResizeObserver(tracks).observe(viewport);
function drag(event, move, finish = () => {}) {
  const target = event.currentTarget;
  target.setPointerCapture(event.pointerId);
  target.onpointermove = move;
  target.onlostpointercapture = e => {
    target.onpointermove = target.onlostpointercapture = null;
    finish(e);
  };
}
rail.onpointerdown = event => {
  if (!total() || event.button !== 0 || event.target.closest('button')) return;
  // Commit a pending value before selecting a different clip rebuilds its panel.
  if (document.activeElement.matches('.slider-value input')) document.activeElement.blur();
  const block = event.target.closest('[data-kind]');
  if (block) {
    kind = block.dataset.kind;
    if (kind === 'video') selected = Number(block.dataset.index);
    if (kind === 'music') {
      tab('audio');
      return editMusic(event);
    }
    if (kind === 'title') {
      titleIndex = Number(block.dataset.index);
      tab('text'); textPanel();
    }
    if (kind === 'video') { clipPanel(); audioPanel(); }
    selection();
  }
  const scrub = e => seek((e.clientX - rail.getBoundingClientRect().left) / pps);
  scrub(event);
  drag(event, scrub);
};
$('shortcuts').onclick = () => message('Keyboard shortcuts', [
  ['Play or pause','Space'],['Step back or forward','←  /  →'],['Jump one second','Shift + ←  /  →'],
  ['Go to start or end','Home  /  End'],['Split at playhead','S'],['Delete selection','Delete'],
  ['Undo','Ctrl + Z'],['Redo','Ctrl + Y']
].map(([key,action]) => `<div class="row keys">${key}<kbd>${action}</kbd></div>`).join(''));
document.onkeydown = event => {
  if (event.target.matches('textarea,input:not([type=range]),select') || document.querySelector('dialog[open]')) return;
  const cmd = event.ctrlKey || event.metaKey;
  const key = event.key.toLowerCase();
  const action = cmd ? {z: event.shiftKey ? 'redo' : 'undo', y: 'redo'}[key]
    : {s:'split',delete:'delete',backspace:'delete',' ':'play'}[key];
  if (action) { event.preventDefault(); $(action).click(); }
  if (!cmd && total() && ['arrowleft','arrowright','home','end'].includes(key)) {
    if (event.target.matches('input[type=range]')) return;
    event.preventDefault();
    const step = event.shiftKey ? 1 : stepTime(key === 'arrowleft' ? -1 : 1);
    seek(key === 'home' ? 0 : key === 'end' ? total() : current + (key === 'arrowleft' ? -step : step));
    viewport.scrollLeft = current*pps - viewport.clientWidth/2;
  }
};
refresh();
picture.onpointerdown = pan;
