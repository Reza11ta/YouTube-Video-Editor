'use strict';

function controls() {
  audioPanel();
  clipPanel();
  canvasPanel();
  filterPanel();
  textPanel();
}

// CSS swatches and both rendering canvases use the same color adjustments.
const looks = {
  'Original': () => 'none',
  'Cinematic': k => `contrast(${1+.27*k}) saturate(${1-.26*k}) brightness(${1-.07*k}) hue-rotate(${-8*k}deg)`,
  'Dark & Moody': k => `brightness(${1-.31*k}) contrast(${1+.28*k}) saturate(${1-.38*k})`,
  'Vintage': k => `sepia(${.56*k}) contrast(${1-.17*k}) brightness(${1+.09*k})`,
  'Black & White': k => `grayscale(${k}) contrast(${1+.12*k})`,
  'Warm': k => `sepia(${.34*k}) saturate(${1+.38*k}) brightness(${1+.04*k})`,
  'Cool': k => `invert(1) sepia(${.29*k}) invert(1) saturate(${1+.25*k}) brightness(${1+.07*k})`,
  'Racing': k => `saturate(${1+.72*k}) contrast(${1+.25*k}) brightness(${1+.06*k})`
};
function filterStyle(name, amount) {
  return amount ? looks[name](amount/100) : 'none';
}
function filterPanel() {
  $('filters').innerHTML = `
    <div class="row"><h2>Video filters</h2><div class="spacer"></div>
      <button id="resetFilter">${icon('rotate-ccw')}Reset</button></div>
    ${range('intensity','Intensity',state.intensity,0,100,1,'%')}
    <div class="looks">${Object.keys(looks).map(name =>
      `<button data-look="${safe(name)}" aria-pressed="${name===state.filter}">
        <img alt="" draggable="false" style="filter:${filterStyle(name,100)}">${safe(name)}
      </button>`).join('')}</div>
    <p>Applies to all video clips.</p>`;
  $('intensity').disabled = state.filter === 'Original';
  $('resetFilter').disabled = state.filter === 'Original' && state.intensity === 100;
  slider('intensity',value => { state.intensity = value; paint(); });
  function choose(name, intensity) {
    if (name === state.filter && intensity === state.intensity) return;
    remember();
    state.filter = name;
    state.intensity = intensity;
    filterPanel();
    paint();
  }
  $('resetFilter').onclick = () => choose('Original',100);
  $('filters').querySelector('.looks').onclick = e => {
    const btn = e.target.closest('[data-look]');
    if (btn) choose(btn.dataset.look,state.intensity);
  };
  filterPreviews();
}
function filterPreviews() {
  if ($('filters').hidden) return;
  const item = media.get(T.locate(state.clips,current)?.clip.id);
  const el = item?.el;
  $('filters').dataset.source = item?.id ?? '';
  let src = 'assets/intro.svg';
  if (el && el.readyState >= 2) {
    const tile = document.createElement('canvas');
    tile.width = 200; tile.height = 110;
    const k = Math.max(tile.width/el.videoWidth, tile.height/el.videoHeight);
    const w = el.videoWidth*k, h = el.videoHeight*k;
    tile.getContext('2d').drawImage(el,(tile.width-w)/2,(tile.height-h)/2,w,h);
    src = tile.toDataURL('image/jpeg',.9);
  } else if (el) src = item.poster;
  for (const img of $('filters').querySelectorAll('img')) img.src = src;
}

// A pointer gesture (or one keyboard edit) is a single undo operation.
function range(id, label, value, min, max, step, unit) {
  const limits = `min="${min}" max="${max}" step="0.01" value="${round(value)}"`;
  return `<div class="slider">
    <label for="${id}">${label}</label>
    <input id="${id}" type="range" ${limits} data-step="${step}">
    <label class="slider-value" title="Click to type a value">
      <input id="${id}Value" type="number" inputmode="decimal" ${limits} aria-label="${label} (${unit.trim()})">${unit}
    </label>
  </div>`;
}
function showSliderValue(el) {
  fillRange(el);
  $(el.id+'Value').value = el.value;
}
function slider(id, update, end = () => {}) {
  const el = $(id), field = $(id+'Value');
  field.disabled = el.disabled;
  showSliderValue(el);
  let active = false;
  function apply() {
    if (!active) remember();
    active = true;
    showSliderValue(el);
    update(el.valueAsNumber);
  }
  el.oninput = () => {
    // Keep dragging in familiar increments while allowing finer typed values.
    const step = Number(el.dataset.step);
    if (el.matches(':active')) el.value = Math.round(el.valueAsNumber / step) * step;
    if (field.value !== el.value) apply();
  };
  el.onchange = () => { active = false; end(); };
  field.onfocus = () => field.select();
  field.onkeydown = e => {
    if (e.key === 'Escape') field.value = el.value;
    if (e.key === 'Enter' || e.key === 'Escape') {
      e.preventDefault();
      field.blur();
    }
  };
  field.onblur = () => {
    const before = el.value;
    // The range normalizes precision and clamps the value to its limits.
    if (Number.isFinite(field.valueAsNumber)) el.value = field.value;
    field.value = el.value;
    if (el.value === before) return;
    apply();
    el.onchange();
  };
}
function number(id, label, value, min = 0, max = 999999, step = .01) {
  min = Math.min(min, value);
  max = Math.max(max, value);
  return `<label class="field">${label}<input type="number" id="${id}" value="${round(value)}" min="${min}" max="${max}" step="${step}"></label>`;
}
// Edits can shorten the picture without changing the source trims or caption times.
function updateTiming() {
  const end = total(), title = state.titles[titleIndex];
  if ($('musicStart')) $('musicStart').max = end ? Math.max(0,end-.01) : 999999;
  if (!title || !$('textStart')) return;
  $('textStart').max = Math.max(0,Math.min(end,title.end)-.01);
  $('textEnd').min = Math.min(title.end,title.start+.01);
  $('textEnd').max = Math.max(end,title.end);
  $('textEnd').disabled = title.start >= end;
  $('textStart').disabled = !end;
  $('titleTiming').textContent = !end ? 'Add a video to adjust timing.'
    : title.start >= end ? 'This text starts after the video ends. Set an earlier start time.'
    : title.end > end ? 'Text stops when the video ends.' : 'Drag the text in Preview to move it.';
}
function numeric(id, apply) {
  const el = $(id);
  el.onkeydown = e => { if (e.key === 'Enter') el.blur(); };
  el.onchange = () => {
    if (!Number.isFinite(el.valueAsNumber)) { el.value = el.defaultValue; return; }
    pause();
    remember();
    apply(T.clamp(el.valueAsNumber, +el.min, +el.max));
    el.value = el.defaultValue = round(T.clamp(el.valueAsNumber, +el.min, +el.max));
    // Keep the form mounted so a click on the next field still receives focus.
    const m = state.music, clip = state.clips[selected];
    if (clip) {
      $('clipIn').max = Math.max(clip.in,clip.out-.01);
      $('clipOut').min = Math.min(clip.out,clip.in+.01);
      $('clipInfo').textContent = 'Clip '+(selected+1)+' of '+state.clips.length+' · '+stamp(T.length(clip));
    }
    if (m) {
      $('musicIn').max = m.out-.01;
      $('musicOut').min = m.in+.01;
      $('musicEnd').min = m.start+.01;
      $('musicEnd').max = m.start+(media.get(m.id).duration-m.in)/m.speed;
      $('musicEnd').value = $('musicEnd').defaultValue = round(m.start+T.length(m));
      $('musicOut').value = $('musicOut').defaultValue = round(m.out);
    }
    $('total').textContent = stamp(total());
    tracks(); sync();
  };
}
function fadeFields(id, track) {
  const step = id === 'video' ? .01 : .1;
  return `<div class="pair fade-fields">
    ${number(id+'FadeIn','Fade in',track.fadeIn || 0,0,99999,step)}
    ${number(id+'FadeOut','Fade out',track.fadeOut || 0,0,99999,step)}
  </div>`;
}
function bindFades(id, track) {
  numeric(id+'FadeIn', n => track.fadeIn = n);
  numeric(id+'FadeOut', n => track.fadeOut = n);
}
// Keep the playhead on the same source frame when the selected clip changes length.
function retime(change) {
  const {clip,source,index} = T.locate(state.clips,current);
  change();
  current = T.duration(state.clips.slice(0,index)) + T.timing(clip).elapsedAt(source);
}
function drawRamp(clip) {
  if (!clip.ramp) return;
  const clock = T.timing(clip), duration = clock.duration;
  const points = [];
  for (let i=0; i<=240; i++) {
    const speed = clock.speedAt(duration*i/240);
    const y = 20-28*(speed-(1+clip.speed)/2)/Math.max(.05,Math.abs(1-clip.speed));
    points.push(i+','+y.toFixed(2));
  }
  $('rampLine').setAttribute('points',points.join(' '));
  const rates = [clock.speedAt(0)];
  if (clip.ramp.enter.seconds && clip.ramp.exit.seconds) rates.push(clip.speed);
  rates.push(clock.speedAt(duration));
  $('rampRates').textContent = rates.map(n => round(n)+'×').filter((v,i,all) => v!==all[i-1]).join(' → ');
  $('rampDuration').textContent = round(duration)+' s';
  $('rampNote').textContent = clip.speed===1 ? 'Type a target speed from 0.25× to 4× or drag the slider.'
    : clock.scale < .99999 ? 'Transitions shortened to fit this clip.'
    : !clip.ramp.enter.seconds && !clip.ramp.exit.seconds ? 'Set In or Out to smooth the speed change.' : '';
}
let fadeScope = 'video';
function clipPanel() {
  const clip = state.clips[selected];
  if (!clip) {
    $('clip').innerHTML = '<p>Select a video clip on the timeline to edit it.</p>';
    return;
  }
  const item = media.get(clip.id);
  $('clip').innerHTML = `
    <h2 class="filename">${safe(item.file.name)}</h2>
    <p id="clipInfo">Clip ${selected+1} of ${state.clips.length} · ${stamp(T.length(clip))}</p>
    <div class="group">
      ${range('clipVolume','Clip volume',clip.volume*100,0,100,1,'%')}
      ${range('videoSpeed',clip.ramp?'Target speed':'Clip speed',clip.speed,.25,4,.05,'×')}
      <div class="row ramp-row">
        <label for="speedRamp">Speed ramp</label><span class="spacer"></span>
        <button id="resetRamp" ${clip.ramp?'':'hidden'}>Reset to 1×</button>
        <input type="checkbox" role="switch" id="speedRamp" ${clip.ramp?'checked':''}
          title="Ease into the target speed and back to normal">
      </div>
      ${clip.ramp ? `<div class="ramp-controls">
        <div class="ramp-chart">
          <div class="row"><span id="rampRates"></span><span class="spacer"></span><span id="rampDuration"></span></div>
          <svg id="rampGraph" viewBox="0 0 240 40" preserveAspectRatio="none">
            <title>Click or drag to preview this clip</title>
            <polyline id="rampLine"/><line id="rampCursor" y2="40"/>
          </svg>
        </div>
        <div class="pair fade-fields">
          ${number('rampIn','In (s)',clip.ramp.enter.seconds,0,999,.1)}
          ${number('rampOut','Out (s)',clip.ramp.exit.seconds,0,999,.1)}
        </div>
        <small id="rampNote"></small>
      </div>` : ''}
      <button id="allSpeed" class="secondary" ${state.clips.length<2 || clip.ramp?'hidden':''}>${state.clips.some(c=>c.ramp)?'Set constant speed for all clips':'Apply speed to all clips'}</button>
    </div>
    <div class="group">
      <label class="row">Motion<span class="spacer"></span>
        <select id="clipMotion" aria-label="Clip motion">
          <option value="">None</option>
          <option value="in">Zoom in</option><option value="out">Zoom out</option>
          <option value="left">Pan left</option><option value="right">Pan right</option>
        </select>
      </label>
      <div id="motionControls" ${clip.motion ? '' : 'hidden'}>
        ${range('motionAmount','Amount',(clip.motion?.amount ?? .15)*100,1,50,1,'%')}
      </div>
    </div>
    <div class="group">
      <h3>Source range · seconds</h3>
      <div class="pair">${number('clipIn','In',clip.in,0,clip.out-.01)}${number('clipOut','Out',clip.out,clip.in+.01,item.duration)}</div>
    </div>
    <div class="group">
      <div class="row"><h3>Fade · seconds</h3><div class="spacer"></div>
        <select id="fadeScope" aria-label="Video fade scope">
          <option value="video">Full video</option><option value="clip">This clip</option>
        </select>
      </div>
      <div id="videoFades"></div>
    </div>`;
  const toClip = () => current = T.duration(state.clips.slice(0,selected));
  const showFades = () => {
    const target = fadeScope === 'video' ? state : clip;
    $('videoFades').innerHTML = fadeFields('video',target);
    bindFades('video',target);
  };
  $('fadeScope').value = fadeScope;
  $('fadeScope').onchange = e => { fadeScope = e.target.value; showFades(); };
  showFades();
  function updateCurve() {
    if (!clip.ramp) return;
    // After a split inside a transition, a new edit should reach its new target.
    clip.ramp.enter.to = 1;
    clip.ramp.exit.from = 1;
    drawRamp(clip);
  }
  function trim(edge,n) {
    clip[edge] = n;
    toClip();
    updateCurve();
  }
  numeric('clipIn', n => trim('in',n));
  numeric('clipOut', n => trim('out',n));
  function toggleRamp(enabled, reset = false) {
    pause(); remember();
    retime(() => {
      clip.ramp = enabled ? T.ramp() : null;
      if (reset) clip.speed = 1;
    });
    $('total').textContent = stamp(total());
    clipPanel(); tracks(); sync();
    if (enabled) $('videoSpeedValue').focus();
  }
  $('speedRamp').onchange = e => toggleRamp(e.target.checked);
  $('resetRamp').onclick = () => toggleRamp(false,true);
  if (clip.ramp) {
    drawRamp(clip);
    $('rampGraph').onpointerdown = event => {
      if (event.button !== 0) return;
      document.activeElement.blur();
      const box = event.currentTarget.getBoundingClientRect();
      const start = T.duration(state.clips.slice(0,selected)), length = T.length(clip);
      const scrub = e => seek(start+T.clamp((e.clientX-box.left)/box.width,0,1)*length);
      scrub(event);
      drag(event,scrub);
    };
    for (const [id,side] of [['rampIn','enter'],['rampOut','exit']]) {
      numeric(id,seconds => {
        retime(() => { clip.ramp[side].seconds = seconds; updateCurve(); });
      });
    }
  }
  const sameSpeed = () => state.clips.every(c => !c.ramp && c.speed === clip.speed);
  slider('videoSpeed', value => {
    pause();
    retime(() => { clip.speed = value; updateCurve(); });
    $('total').textContent = stamp(total());
    tracks();
  }, () => {
    $('clipInfo').textContent = 'Clip '+(selected+1)+' of '+state.clips.length+' · '+stamp(T.length(clip));
    $('allSpeed').disabled = sameSpeed();
    sync();
  });
  $('allSpeed').disabled = sameSpeed();
  $('allSpeed').onclick = () => {
    pause(); remember();
    state.clips.forEach(other => { other.speed = clip.speed; other.ramp = null; });
    toClip(); refresh();
  };
  $('clipMotion').value = clip.motion?.type || '';
  $('clipMotion').onchange = event => {
    remember();
    const type = event.target.value;
    clip.motion = type ? {type, amount:$('motionAmount').valueAsNumber/100, from:0, to:1} : null;
    $('motionControls').hidden = !type;
    $('videoTrack').children[selected].querySelector('span').innerHTML = clipLabel(clip);
    paint();
  };
  slider('motionAmount', value => { clip.motion.amount = value/100; paint(); });
  videoVolume('clipVolume');
}
function videoVolume(id) {
  slider(id, value => {
    const clip = state.clips[selected];
    clip.volume = value / 100;
    syncVideoVolume();
    $('videoTrack').children[selected].querySelector('span').innerHTML = clipLabel(clip);
    $('allVolume').disabled = state.clips.every(c => c.volume === clip.volume);
    const other = $(id === 'videoVolume' ? 'clipVolume' : 'videoVolume');
    if (other) {
      other.value = value;
      showSliderValue(other);
    }
  });
}
let solo, soloFrame;
function stopSolo() {
  if (!solo) return;
  cancelAnimationFrame(soloFrame);
  solo.pause();
  solo = null;
  if ($('solo')) buttonIcon('solo','play','Listen to music');
}
async function listen() {
  if (solo) return stopSolo();
  pause();
  const m = state.music;
  solo = media.get(m.id).el;
  solo.currentTime = m.in;
  solo.playbackRate = m.speed;
  solo.muted = false;
  solo.volume = m.fadeIn ? 0 : m.volume;
  buttonIcon('solo','pause','Stop listening');
  function check() {
    if (!solo || solo.ended) return stopSolo();
    const elapsed = (solo.currentTime-m.in)/m.speed, duration = musicLength(m);
    if (elapsed >= duration) return stopSolo();
    solo.volume = m.volume * T.fade(m,elapsed,duration);
    soloFrame = requestAnimationFrame(check);
  }
  try { await solo.play(); check(); } catch { stopSolo(); }
}
function audioPanel() {
  const m = state.music, item = m && media.get(m.id);
  const clip = state.clips[selected];
  const end = m ? m.start + T.length(m) : 0;
  $('audio').innerHTML = `
    <div class="row"><h2>Original audio</h2><div class="spacer"></div>
      <small>${clip ? 'Clip '+(selected+1)+' of '+state.clips.length : ''}</small>
    </div>
    ${clip ? `<div class="clip-level">
      ${range('videoVolume','Clip volume',clip.volume*100,0,100,1,'%')}
      <button class="secondary" id="allVolume" ${state.clips.length<2?'hidden':''}>Apply volume to all clips</button>
    </div>` : '<p>Add a video to adjust its volume.</p>'}
    <div class="group">
      <div class="row"><h2>Background music</h2><div class="spacer"></div>
        <button id="chooseMusic" title="Import music" class="secondary">${icon(m?'refresh-ccw':'plus')}${m?'':'Add'}</button>
        <input type="file" id="musicFile" hidden accept="audio/*,.m4a">
      </div>
      ${m ? `<div class="row song"><button id="solo" title="Listen to music">${icon('play')}</button>
        <span class="filename">${safe(item.file.name)}</span><button id="removeMusic" title="Remove music">${icon('trash')}</button></div>
        ${range('musicVolume','Volume',m.volume*100,0,100,1,'%')}
        ${range('musicSpeed','Speed',m.speed,.25,4,.05,'×')}
        <h3>Music fade · seconds</h3>
        ${fadeFields('music',m)}
        <h3>On timeline · seconds</h3>
        <div class="pair">${number('musicStart','Start',m.start,0,total()?Math.max(0,total()-.01):999999)}${number('musicEnd','End',end,m.start+.01,m.start+(item.duration-m.in)/m.speed)}</div>
        <h3>In music file · seconds</h3>
        <div class="pair">${number('musicIn','In',m.in,0,m.out-.01)}${number('musicOut','Out',m.out,m.in+.01,item.duration)}</div>
        <p>Drag music to move it. Drag either edge to trim. Audio stops when the video ends.</p>`
       : '<p>Import a song or add one from Media.</p>'}
    </div>`;
  if (clip) {
    videoVolume('videoVolume');
    $('allVolume').disabled = state.clips.every(c => c.volume === clip.volume);
    $('allVolume').onclick = () => {
      remember();
      state.clips.forEach(c => c.volume = clip.volume);
      $('allVolume').disabled = true;
      syncVideoVolume();
      tracks();
    };
  }
  $('chooseMusic').onclick = () => $('musicFile').click();
  $('musicFile').onchange = e => { if (e.target.files.length) loadFiles([...e.target.files]); };
  if (!m) return;
  bindFades('music',m);
  $('solo').onclick = listen;
  $('removeMusic').onclick = () => { kind = 'music'; discard(false); };
  slider('musicVolume', value => {
    m.volume = value/100;
    if (!solo) syncMusic();
  });
  slider('musicSpeed',value => {
    m.speed = value;
    item.el.playbackRate = value;
    $('musicEnd').value = $('musicEnd').defaultValue = round(m.start+T.length(m));
    if (!solo) syncMusic();
    tracks();
  }, () => { $('musicEnd').max = m.start+(item.duration-m.in)/m.speed; });
  numeric('musicStart', value => m.start = value);
  numeric('musicEnd', value => m.out = Math.min(item.duration, m.in + (value-m.start)*m.speed));
  numeric('musicIn', value => m.in = value);
  numeric('musicOut', value => m.out = value);
}
function editMusic(event) {
  const m = state.music, old = {...m}, trim = event.target.dataset.trim;
  const fileDuration = media.get(m.id).duration;
  let moved = false;
  pause(); selection();
  drag(event, e => {
    const dx = e.clientX - event.clientX;
    if (!moved && Math.abs(dx)<3) return;
    if (!moved) remember();
    moved = true;
    const delta = dx/pps;
    if (trim === 'left') {
      const diff = T.clamp(delta, -Math.min(old.start,old.in/m.speed), Math.max(0,Math.min(T.length(old),total()-old.start)-.02));
      m.in = old.in + diff*m.speed;
      m.start = old.start + diff;
    } else if (trim === 'right') {
      const end = Math.min(T.length(old),total()-old.start)+delta;
      m.out = T.clamp(m.in+end*m.speed, m.in+.01, fileDuration);
    } else m.start = T.clamp(old.start+delta, 0, Math.max(0,total()-.03));
    musicLane(); drawWave(); selection();
  }, () => {
    if (!moved && !trim) seek((event.clientX - rail.getBoundingClientRect().left)/pps);
    audioPanel();
  });
}

async function waveform(item) {
  const audio = await item.input.getPrimaryAudioTrack();
  if (!audio || !await audio.canDecode()) return;
  // A fixed-size peak envelope avoids retaining decoded audio for long songs.
  const peaks = new Float32Array(Math.min(48000, Math.ceil(item.duration*320)));
  const sink = new MB.AudioBufferSink(audio);
  for await (const {buffer,timestamp} of sink.buffers()) {
    if (!media.has(item.id)) return;
    const data = buffer.getChannelData(0);
    for (let i=0; i<data.length; i+=4) {
      const index = Math.floor((timestamp+i/buffer.sampleRate)*peaks.length/item.duration);
      if (Math.abs(data[i]) > peaks[index]) peaks[index] = Math.abs(data[i]);
    }
  }
  item.peaks = peaks;
  drawWave();
}
function drawWave() {
  const wave = $('wave'), m = state.music;
  if (!m || !wave) return;
  const item = media.get(m.id);
  if (!item.peaks) return;
  const {peaks} = item;
  const width = wave.width = Math.min(10000,wave.clientWidth), height = wave.height = wave.clientHeight;
  const ctx = wave.getContext('2d');
  ctx.fillStyle = getComputedStyle(wave).color;
  const start = m.in/item.duration*peaks.length;
  const duration = musicLength(m);
  const samples = duration*m.speed*peaks.length/item.duration;
  for (let x=0; x<width; x+=3) {
    const first = Math.floor(start+x/width*samples);
    let peak = 0;
    for (let i=first; i<start+(x+3)/width*samples && i<peaks.length; i++) peak = Math.max(peak,peaks[i]);
    const h = Math.max(1,Math.round(peak*height*T.fade(m,x/width*duration,duration)));
    ctx.fillRect(x,(height-h)/2,2,h);
  }
}

function canvasPanel() {
  const f = state.frame;
  const ratios = ['16:9','9:16','1:1','4:5'];
  const yt = '<svg viewBox="0 0 28 22"><rect x="1" y="2" width="26" height="18" rx="5" fill="#ff394f"/><path d="M12 7l7 4-7 4" fill="#fff"/></svg>';
  const shorts = '<svg viewBox="0 0 26 28"><path d="M7 6L16 1a5.6 5.6 0 016 9l-3 2a5.6 5.6 0 010 10l-10 5a5.6 5.6 0 01-5-10l3-1A5.6 5.6 0 017 6" fill="#ff394f"/><path d="M11 10l7 4-7 4" fill="#fff"/></svg>';
  $('canvas').innerHTML = `
    <h2>YouTube presets</h2>
    <div class="pair presets">
      <button id="long" class="option ${f.ratio==='16:9'?'on':''}" title="YouTube Long Video">${yt}<span>Long video<small>1920 × 1080</small></span></button>
      <button id="shorts" class="option ${f.ratio==='9:16'?'on':''}" title="YouTube Shorts">${shorts}<span>Shorts<small>1080 × 1920</small></span></button>
    </div>
    <h3>Aspect ratio</h3>
    <div class="ratios">${ratios.map(r => `<button class="option ${r===f.ratio?'on':''}" data-ratio="${r}"><i></i>${r}</button>`).join('')}</div>
    <div class="group">
      <div class="row"><h2>Transform</h2><div class="spacer"></div><button id="center" title="Reset transform">${icon('rotate-ccw')}Reset</button></div>
      ${range('zoom','Zoom',f.zoom,.25,5,.01,'×')}
      <div class="pair">${number('posX','X %',f.x,-100,100,1)}${number('posY','Y %',f.y,-100,100,1)}</div>
      <p>Drag the video in Preview to reposition.</p>
    </div>
    <div class="group">
      <h2>Background</h2>
      <div class="row bg-controls">
        <button class="option ${f.blur?'':'on'}" id="solid"><i style="background:${f.color}"></i>Solid</button>
        <button class="option ${f.blur?'on':''}" id="blur"><i></i>Blur</button>
        <label title="Custom color" class="color-well"><input aria-label="Custom background color" id="background" type="color" value="${f.color}"></label>
      </div>
    </div>`;
  const set = (values, videoFades) => {
    remember();
    Object.assign(f,values);
    if (videoFades) {
      state.fadeIn = videoFades.fadeIn;
      state.fadeOut = videoFades.fadeOut;
      fadeScope = 'video';
      clipPanel();
    }
    canvasPanel(); layout();
  };
  const transform = { x:0, y:0, zoom:1 };
  $('center').onclick = () => set(transform);
  const preset = (frame, videoFades) => { $('quality').value = '1080'; set(frame, videoFades); };
  $('long').onclick = () => preset(T.frame());
  $('shorts').onclick = () => preset({...T.frame('9:16',2.51),blur:true}, {fadeIn:0.12, fadeOut:1.5});
  document.querySelectorAll('[data-ratio]').forEach(b => b.onclick = () => set({...transform,ratio:b.dataset.ratio}));
  slider('zoom',v => { f.zoom=v; paint(); });
  numeric('posX',v => f.x=v);
  numeric('posY',v => f.y=v);
  $('solid').onclick = () => set({blur:false});
  $('blur').onclick = () => set({blur:true});
  colorInput('background', value => {
    f.color = value; f.blur = false;
    $('solid').classList.add('on');
    $('solid').firstElementChild.style.background = value;
    $('blur').classList.remove('on');
  });
}
function colorInput(id,apply) {
  let editing = false;
  $(id).oninput = e => {
    if (!editing) remember();
    editing = true;
    apply(e.target.value);
    paint();
  };
  $(id).onchange = () => editing = false;
}
function pan(event) {
  if (event.button !== 0 || !total()) return;
  const hit = titleAt(event);
  const target = hit < 0 ? state.frame : state.titles[hit];
  if (hit >= 0) {
    pause();
    kind = 'title'; titleIndex = hit;
    textPanel(); tab('text'); selection();
  }
  const {x,y} = target, box = picture.getBoundingClientRect();
  let moving = false;
  drag(event, e => {
    const dx = e.clientX - event.clientX, dy = e.clientY - event.clientY;
    if (!moving && Math.abs(dx)+Math.abs(dy) < 3) return;
    if (!moving) { pause(); remember(); moving = true; if (hit < 0) tab('canvas'); }
    if (hit >= 0) {
      target.x = T.clamp(Math.round(x+100*dx/box.width),0,100);
      target.y = T.clamp(Math.round(y+100*dy/box.height),0,100);
      $('textX').value = target.x;
      $('textY').value = target.y;
      paint();
      return;
    }
    target.x = T.clamp(Math.round(x+100*dx/box.width),-100,100);
    target.y = T.clamp(Math.round(y+100*dy/box.height),-100,100);
    $('posX').value = target.x;
    $('posY').value = target.y;
    paint();
  }, () => { if (!moving && hit < 0) togglePlay(); });
}

function textPanel() {
  const title = state.titles[titleIndex];
  $('text').innerHTML = `
    <button class="secondary wide" id="addText" ${total()?'':'disabled'}>${icon('plus')} Add text</button>
    ${title ? `<div class="group">
      <div class="row">
        <select id="titleList" aria-label="Text layer">${state.titles.map((t,i)=>`<option value="${i}" ${i===titleIndex?'selected':''}>${i+1}. ${safe(t.content)}</option>`).join('')}</select>
        <button id="removeText" title="Delete text">${icon('trash')}</button>
      </div>
      <textarea id="words" maxlength="500" aria-label="Text content" rows="3" placeholder="Enter text">${safe(title.content)}</textarea>
      <div class="row">${range('font','Size',title.size,18,180,1,' px')}<label class="color-well"><input type="color" aria-label="Text color" id="textColor" value="${title.color}"></label></div>
      <h3>Position</h3>
      <div class="pair">${number('textX','X %',title.x,0,100,1)}${number('textY','Y %',title.y,0,100,1)}</div>
      <h3>On timeline · seconds</h3>
      <div class="pair">${number('textStart','From',title.start,0,Math.min(total(),title.end)-.01)}${number('textEnd','To',title.end,title.start+.01,total())}</div>
      <p id="titleTiming"></p>
    </div>` : `<p class="empty-text">${total()?'Add a title or caption at the playhead.':'Import a video before adding text.'}</p>`}`;
  $('addText').onclick = () => {
    pause();
    remember();
    if (current >= total()-.01) current = Math.max(0,total()-3);
    titleIndex = state.titles.push({content:'Your text',start:current,end:Math.min(total(),current+3),
      size:74,color:'#ffffff',x:50,y:78}) - 1;
    kind = 'title'; refresh();
    $('words').select();
  };
  if (!title) return;
  updateTiming();
  $('removeText').onclick = () => { kind = 'title'; discard(false); };
  $('titleList').onchange = e => {
    titleIndex = +e.target.value; kind = 'title';
    seek(state.titles[titleIndex].start); selection(); textPanel();
  };
  let editing = false;
  $('words').oninput = e => {
    if (!editing) { remember(); editing = true; }
    title.content = e.target.value;
    $('titleList').selectedOptions[0].textContent = (titleIndex+1)+'. '+title.content;
    titleLane(); selection(); paint();
  };
  $('words').onblur = () => editing = false;
  slider('font', value => { title.size=value; paint(); });
  colorInput('textColor', value => title.color=value);
  numeric('textX', value => title.x=value);
  numeric('textY', value => title.y=value);
  numeric('textStart',value => { title.start=value; current=value; });
  numeric('textEnd',value => {
    title.end=value;
    if (current >= value) current=title.start;
  });
}
function titleLane() {
  const hasText = state.titles.length > 0;
  $('tracks').classList.toggle('has-text',hasText);
  $('titlesTrack').hidden = !hasText;
  if (hasText && $('headers').children.length === 3) $('headers').insertAdjacentHTML('beforeend',trackLabel('Text','type'));
  if (hasText && state.titles.every(t => t.start >= total())) {
    $('titlesTrack').innerHTML = '<button id="showText">Edit text timing</button>';
    $('showText').onclick = () => { kind = 'title'; tab('text'); selection(); };
    return;
  }
  $('titlesTrack').innerHTML = state.titles.map((t,i) =>
    `<div class="block title-block" style="left:${t.start*pps}px;width:${(t.end-t.start)*pps}px" data-kind="title" data-index="${i}"><span>${icon('type')}${safe(t.content)}</span></div>`
  ).join('');
}
let hitboxes = [];
function drawTitles(ctx,time) {
  const {width,height} = ctx.canvas, boxes = [];
  ctx.save();
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.lineJoin = 'round';
  state.titles.forEach((t,index) => {
    if (time<t.start || time>=t.end || !t.content) return;
    const x = width*t.x/100, y = height*t.y/100;
    const size = t.size*Math.min(width,height)/1080;
    ctx.font = `700 ${size}px Inter, "Segoe UI", sans-serif`;
    ctx.fillStyle = t.color;
    ctx.strokeStyle = '#0b0b11b0';
    ctx.lineWidth = size*.085;
    const lines = t.content.split('\n');
    let halfWidth = 0;
    lines.forEach((line,i) => {
      const top = y + (i-(lines.length-1)/2)*size*1.18;
      const w = Math.min(.96*width, ctx.measureText(line).width);
      halfWidth = Math.max(halfWidth,w/2);
      ctx.strokeText(line,x,top,.96*width);
      ctx.fillText(line,x,top,.96*width);
    });
    boxes.unshift({index,x,y,halfWidth,halfHeight:size*.59*lines.length});
  });
  ctx.restore();
  if (ctx === context) hitboxes = boxes;
}
function titleAt(e) {
  const b = picture.getBoundingClientRect();
  const x = (e.clientX-b.left)*picture.width/b.width;
  const y = (e.clientY-b.top)*picture.height/b.height;
  return hitboxes.find(box=>Math.abs(x-box.x)<=box.halfWidth && Math.abs(y-box.y)<=box.halfHeight)?.index ?? -1;
}
