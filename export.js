'use strict';

// Decode on the source timeline, then encode on a new fixed-rate clock.
// No playback, screen capture, or wall-clock timers participate in the export.
MB.registerFlacEncoder();
const dialog = $('exportDialog');
let job, audioPreview;
const filename = () => ($('name').value.trim().replace(/[<>:"/\\|?*]/g, '-') || 'Video') + '.' + $('format').value;
function settings() {
  const [width,height] = T.resolution(state.frame.ratio, +$('quality').value);
  const fps = +$('fps').value, mp4 = $('format').value === 'mp4';
  const bitrate = Math.round(width*height*(fps > 60 ? 12 : fps > 30 ? 8 : 5.8));
  return {width,height,fps,bitrate,mp4};
}
function summary() {
  const {width,height,fps,mp4} = settings();
  $('exportName').textContent = filename();
  $('summary').textContent = `${width} × ${height}  ·  ${fps} fps  ·  ${stamp(total())}`;
  $('exportError').hidden = true;
  $('audioSummary').textContent = 'Checking audio…';
  const pending = audioPreview = sources().then(tracks => audioPlan(tracks,mp4));
  pending.then(plan => {
    if (pending !== audioPreview) return;
    const label = plan.copy ? 'Original audio' : 'Audio target';
    const rate = plan.bitrate ? Math.round(plan.bitrate/1000)+' kbps' : plan.codec === 'flac' ? 'Lossless' : '';
    $('audioSummary').textContent = plan.codec ? [label,plan.codec.toUpperCase(),rate].filter(Boolean).join(' · ') : 'No audio';
  }).catch(() => {
    if (pending === audioPreview) $('audioSummary').textContent = 'Could not read the audio settings.';
  });
}
$('settings').onchange = summary;
$('export').onclick = () => {
  pause();
  summary();
  updateCover();
  $('directOption').hidden = !window.showSaveFilePicker;
  $('direct').checked = !!window.showSaveFilePicker && total() >= 120;
  dialog.showModal();
};
function updateCover() {
  const ctx = $('cover').getContext('2d');
  ctx.fillStyle = '#0e0d14';
  ctx.fillRect(0,0,144,81);
  const k = Math.min(144/picture.width,81/picture.height);
  ctx.drawImage(picture,(144-picture.width*k)/2,(81-picture.height*k)/2,picture.width*k,picture.height*k);
  if (player()?.seeking) player().addEventListener('seeked', updateCover, {once:true});
}
$('closeExport').onclick = () => dialog.close();
dialog.oncancel = event => {
  if (job) { event.preventDefault(); job.abort(); }
};
$('cancelExport').onclick = () => job?.abort();
function busy(active) {
  $('settings').hidden = $('render').hidden = $('closeExport').hidden = active;
  $('progressBox').hidden = $('cancelExport').hidden = !active;
}
function progress(label, value) {
  $('status').textContent = label;
  $('progress').value = value;
  $('percent').textContent = Math.floor(value*100)+'%';
}
function download(blob) {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = filename();
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 60000);
}
$('render').onclick = async () => {
  if (job) return;
  job = new AbortController();
  const {signal} = job;
  busy(true);
  $('exportError').hidden = true;
  progress('Preparing media…',0);
  let file;
  try {
    const config = settings();
    if ($('direct').checked) {
      const ext = config.mp4 ? 'mp4' : 'webm';
      const handle = await window.showSaveFilePicker({suggestedName:filename(),
        types:[{description:'Video',accept:{['video/'+ext]:['.'+ext]}}]});
      file = await handle.createWritable();
    }
    const target = file
      ? new MB.StreamTarget(new WritableStream({write: chunk => file.write(chunk)}),{chunked:true,chunkSize:4*1024*1024})
      : new MB.BufferTarget();
    await encode(target, config, signal);
    signal.throwIfAborted();
    if (file) await file.close();
    else download(new Blob([target.buffer],{type:config.mp4?'video/mp4':'video/webm'}));
    unsaved = false;
    progress('Finished',1);
    dialog.close();
    toast(file ? 'Video saved to disk.' : 'Video exported. Check your downloads.');
  } catch (err) {
    if (file) await file.abort().catch(()=>{});
    if (err.name !== 'AbortError' && !signal.aborted) {
      console.error(err);
      $('exportError').hidden = false;
      $('exportError').textContent = err.message || 'Could not encode this project. Try WebM at 1080p.';
    }
  } finally {
    job = null;
    busy(false);
  }
};

async function sources() {
  const result = new Map();
  const ids = new Set(state.clips.map(c=>c.id));
  const audible = new Set(state.clips.filter(c=>c.volume>0).map(c=>c.id));
  if (state.music?.volume && state.music.start < total()) ids.add(state.music.id);
  for (const id of ids) {
    const item = media.get(id);
    const video = item.audio ? null : await item.input.getPrimaryVideoTrack();
    const audio = item.audio || audible.has(id) ? await item.input.getPrimaryAudioTrack() : null;
    if ((!item.audio && !video) || (video && !await video.canDecode()) ||
        (item.audio && !audio) || (audio && !await audio.canDecode())) {
      throw Error('Cannot decode '+item.file.name+'. Try an H.264 MP4 or MP3 source.');
    }
    result.set(id,{video,audio});
  }
  return result;
}

// Read audio packets only. File size also counts artwork, tags and video.
const audioRates = new WeakMap();
async function trackRate(track, music) {
  if (!audioRates.has(track)) {
    audioRates.set(track, (async () => {
      const metadata = await track.getAverageBitrate();
      const rate = music || !metadata
        ? (await track.computePacketStats(music ? Infinity : 512)).averageBitrate
        : metadata;
      return Number.isFinite(rate) && rate > 0 ? Math.round(rate/1000)*1000 : 0;
    })());
  }
  return audioRates.get(track);
}

async function audioPlan(tracks, mp4) {
  const m = state.music, song = tracks.get(m?.id)?.audio;
  const originals = [...tracks.values()].filter(t => t.video && t.audio);
  const track = song || originals[0]?.audio;
  if (!track) return {};
  const codec = await track.getCodec();
  const rate = await track.getSampleRate();
  const lossless = codec === 'flac' || codec.startsWith('pcm-') || codec === 'alac';
  const bitrate = lossless ? 0 : await trackRate(track, !!song);
  const clip = song ? m : state.clips[0];
  const unaltered = song
    ? !originals.length && m.start === 0 && m.volume === 1 && !m.fadeIn && !m.fadeOut
    : state.clips.length === 1 && clip.volume === 1;
  const compatible = mp4 ? ['aac','mp3','flac','opus'].includes(codec) : codec === 'opus';
  if (unaltered && compatible && clip.speed === 1 && clip.in === 0 &&
      clip.out === media.get(clip.id).duration && await track.getDecoderConfig()) {
    return {copy:track, codec, bitrate, sampleRate:rate};
  }

  // Keep a lossless mix lossless in MP4. WebM only offers lossy audio here.
  if (mp4 && (lossless || !bitrate || bitrate > 510000)) {
    const sampleRate = await MB.canEncodeAudio('flac',{sampleRate:rate,numberOfChannels:2}) ? rate : 48000;
    return {codec:'flac', sampleRate};
  }
  const target = bitrate && !lossless ? T.clamp(bitrate,6000,510000) : 510000;
  const config = {bitrate:target,bitrateMode:'constant',numberOfChannels:2};
  // Windows AAC supports only a few rates. Opus can carry the requested rate in either container.
  if (mp4 && await MB.canEncodeAudio('aac',{...config,sampleRate:rate})) {
    return {...config,codec:'aac',sampleRate:rate};
  }
  if (await MB.canEncodeAudio('opus',{...config,sampleRate:48000})) {
    return {...config,codec:'opus',sampleRate:48000};
  }
  if (mp4) return {codec:'flac',sampleRate:48000};
  throw Error('Cannot encode this audio in WebM. Try MP4.');
}

// Interleave the original compressed packets with the rendered video without decoding the song.
async function packetReader(track, source, end) {
  const packets = new MB.EncodedPacketSink(track).packets();
  let meta = {decoderConfig:await track.getDecoderConfig()}, next;
  return {
    close: () => packets.return(),
    async writeUntil(time) {
      next ??= await packets.next();
      while (!next.done && next.value.timestamp < Math.min(time,end)) {
        const packet = next.value;
        const remaining = end - packet.timestamp;
        await source.add(packet.duration > remaining ? packet.clone({duration:remaining}) : packet,meta);
        meta = undefined;
        next = await packets.next();
      }
    }
  };
}

// Windowed sinc keeps high frequencies clear and rejects frequencies above
// the output Nyquist limit when changing sample rate or playback speed.
const taps = 48, phases = 256;
function sampleKernel(step) {
  const cutoff = Math.min(1,1/step);
  return Array.from({length:phases+1},(_,phase) => {
    const weights = new Float32Array(taps);
    let sum = 0;
    for (let i=0; i<taps; i++) {
      const x = Math.PI * (i-taps/2+1-phase/phases);
      const window = .42 + .5*Math.cos(2*x/taps) + .08*Math.cos(4*x/taps);
      weights[i] = window * (x ? Math.sin(x*cutoff)/x : cutoff);
      sum += weights[i];
    }
    for (let i=0; i<taps; i++) weights[i] /= sum;
    return weights;
  });
}

// Keep a small overlap across packet boundaries. Skip filtering entirely at 1:1.
async function* audioPackets(track, clip, sampleRate) {
  const sink = new MB.AudioBufferSink(track);
  const packets = sink.buffers(Math.max(0,clip.in-.1),clip.out+.05);
  const half = taps/2;
  let previous, current, kernel, rate;
  try {
    current = (await packets.next()).value;
    while (current) {
      const next = (await packets.next()).value;
      const b = current.buffer;
      if (rate !== b.sampleRate) {
        rate = b.sampleRate;
        const step = rate * clip.speed / sampleRate;
        // Even a normal-speed frame can have a fractional sample offset in a ramp.
        kernel = clip.ramp ? sampleKernel(1) : step === 1 ? null : sampleKernel(step);
      }
      const channel = index => {
        const data = b.getChannelData(index);
        if (!kernel) return data;
        const padded = new Float32Array(data.length+taps);
        padded.set(data,half);
        if (previous && Math.abs(previous.timestamp+previous.duration-current.timestamp)*rate < .5) {
          const tail = previous.buffer.getChannelData(index).subarray(-half);
          padded.set(tail,half-tail.length);
        }
        if (next && Math.abs(current.timestamp+current.duration-next.timestamp)*rate < .5) {
          padded.set(next.buffer.getChannelData(index).subarray(0,half),half+data.length);
        }
        return padded;
      };
      const left = channel(0);
      yield {...current,left,right:b.numberOfChannels===1 ? left : channel(1),kernel};
      previous = current;
      current = next;
    }
  } finally { await packets.return(); }
}

// A global sample clock keeps neighboring clips aligned even at fractional speeds.
function audioReader(track, clip, start, volume, sampleRate, fadeDuration = 0) {
  if (!track || !volume) return null;
  const iterator = audioPackets(track,clip,sampleRate);
  const clock = T.timing(clip);
  let packet, finished = false;
  let fastKernel, lastStep;
  const first = Math.round(start*sampleRate), last = Math.round((start+clock.duration)*sampleRate);
  return {
    close: () => iterator.return(),
    async mix(dest, offset) {
      const left = dest.getChannelData(0), right = dest.getChannelData(1);
      const limit = Math.min(offset+dest.length,last);
      for (let n=Math.max(offset,first); n<limit; n++) {
        const elapsed = n/sampleRate-start;
        const time = clock.sourceAt(elapsed);
        while (!finished && (!packet || time >= packet.timestamp+packet.duration-1e-9)) {
          const next = await iterator.next();
          if (next.done) { finished=true; break; }
          packet = next.value;
        }
        if (finished) return;
        if (time < packet.timestamp-1e-9) continue;
        const pos = T.clamp((time-packet.timestamp)*packet.buffer.sampleRate,0,packet.buffer.length-1e-6);
        const {left:l,right:r,kernel} = packet;
        let a = 0, b = 0;
        if (kernel) {
          const i = Math.floor(pos);
          let bank = kernel;
          if (clip.ramp) {
            // Follow changing anti-alias cutoff in small steps, keeping one bank.
            const step = clock.speedAt(elapsed)*packet.buffer.sampleRate/sampleRate;
            if (step > 1) {
              const upper = Math.ceil(step*32)/32;
              if (upper !== lastStep) {
                fastKernel = sampleKernel(upper);
                lastStep = upper;
              }
              bank = fastKernel;
            }
          }
          const weights = bank[Math.round((pos-i)*phases)];
          for (let k=0; k<taps; k++) {
            a += l[i+1+k]*weights[k];
            b += r[i+1+k]*weights[k];
          }
        } else {
          const i = Math.min(Math.round(pos),l.length-1);
          a = l[i]; b = r[i];
        }
        const gain = fadeDuration ? volume * T.fade(clip,n/sampleRate-start,fadeDuration) : volume;
        left[n-offset] += gain * a;
        right[n-offset] += gain * b;
      }
    }
  };
}
// Link both channels and ease out of overload instead of clipping the mixed peaks.
function limitPeaks(buffer, limiter) {
  const l = buffer.getChannelData(0), r = buffer.getChannelData(1);
  const attack = 1/(buffer.sampleRate*.003), release = 1/(buffer.sampleRate*.08);
  const levels = new Float32Array(l.length);
  let level = 1;
  for (let i=l.length-1; i>=0; i--) {
    const peak = Math.max(Math.abs(l[i]),Math.abs(r[i]));
    level = Math.min(level+attack,peak>1 ? .99/peak : 1);
    levels[i] = level;
  }
  for (let i=0; i<l.length; i++) {
    limiter.gain = Math.min(limiter.gain+release,levels[i]);
    l[i] *= limiter.gain;
    r[i] *= limiter.gain;
  }
}
async function mixAudio(source, from, until, original, music, sampleRate, limiter) {
  const buffer = new AudioBuffer({length:until-from, numberOfChannels:2, sampleRate});
  await original?.mix(buffer,from);
  await music?.mix(buffer,from);
  limitPeaks(buffer,limiter);
  await source.add(buffer);
}

async function canCopyVideo(tracks, codec, width, height, fps) {
  const {clips,frame:f} = state, first = clips[0], last = clips.at(-1);
  // Splits used only for volume changes leave the original picture intact.
  if (clips.some((clip,i) => clip.id !== first.id || clip.speed !== 1 ||
      clip.in !== (i ? clips[i-1].out : 0) || clip.fadeIn || clip.fadeOut || clip.motion) ||
      last.out !== media.get(first.id).duration || state.titles.length ||
      state.fadeIn || state.fadeOut ||
      f.zoom !== 1 || f.x || f.y || filterStyle(state.filter,state.intensity) !== 'none') return false;
  const video = tracks.get(first.id).video;
  if (await video.getCodec() !== codec || await video.getRotation() !== 0 ||
      await video.getDisplayWidth() !== width || await video.getDisplayHeight() !== height ||
      await video.getCodedWidth() !== width || await video.getCodedHeight() !== height ||
      Math.abs(await video.getFirstTimestamp()) > .00001 || !await video.getDecoderConfig()) return false;
  const metrics = await video.computeFrameRateMetrics();
  return metrics.frameRateIsConstant && Math.abs(metrics.averageFrameRate-fps) < .001 &&
    Math.abs(await video.computeDuration()-last.out) < .5/fps;
}

async function encode(target, {width,height,fps,mp4,bitrate}, signal) {
  const tracks = await sources();
  const plan = await audioPlan(tracks,mp4);
  const {sampleRate} = plan;
  const codec = mp4 ? 'avc' : 'vp9';
  const copyVideo = await canCopyVideo(tracks,codec,width,height,fps);
  signal.throwIfAborted();
  if (!copyVideo && !await MB.canEncodeVideo(codec,{width,height,bitrate,frameRate:fps})) {
    throw Error('Your browser cannot encode these settings. Try '+(mp4?'WebM':'MP4')+' or a lower frame rate.');
  }
  const canvas = document.createElement('canvas');
  canvas.width=width; canvas.height=height;
  const ctx = canvas.getContext('2d',{alpha:false});
  ctx.imageSmoothingQuality='high';
  const format = mp4 ? new MB.Mp4OutputFormat({fastStart:false}) : new MB.WebMOutputFormat();
  const output = new MB.Output({target,format});
  const video = copyVideo ? new MB.EncodedVideoPacketSource(codec)
    : new MB.CanvasSource(canvas,{codec,bitrate,keyFrameInterval:2,latencyMode:'quality'});
  const audio = plan.copy ? new MB.EncodedAudioPacketSource(plan.codec)
    : plan.codec && new MB.AudioBufferSource(plan);
  output.addVideoTrack(video,{frameRate:fps});
  if (audio) output.addAudioTrack(audio);
  const m = state.music;
  const copied = plan.copy && await packetReader(plan.copy,audio,total());
  const music = !copied && m ? audioReader(tracks.get(m.id)?.audio,m,m.start,m.volume,sampleRate,
    m.fadeIn || m.fadeOut ? musicLength(m) : 0) : null;
  const frames = Math.ceil(total()*fps-1e-7);
  const limiter = {gain:1};
  const videoTrack = copyVideo && tracks.get(state.clips[0].id).video;
  const packets = copyVideo && new MB.EncodedPacketSink(videoTrack).packets();
  let meta = copyVideo ? {decoderConfig:await videoTrack.getDecoderConfig()} : undefined;
  let frame = 0, start = 0, sample = 0, updated = 0;
  // Advance one decoder-order stream across all audio boundaries, without restarting it.
  async function* copyThrough(endFrame) {
    while (frame < endFrame) {
      const packet = await packets.next();
      if (packet.done) return;
      yield packet.value;
    }
  }
  try {
    await output.start();
    for (const clip of state.clips) {
      signal.throwIfAborted();
      const source = tracks.get(clip.id);
      const first = await source.video.getFirstTimestamp();
      const clock = T.timing(clip);
      const end = start + clock.duration;
      const endFrame = Math.ceil(end*fps-1e-7);
      const endSample = audio ? Math.round(end*sampleRate) : 0;
      const original = copied ? null : audioReader(source.audio,clip,start,clip.volume,sampleRate);
      async function writeAudio(to) {
        if (copied) await copied.writeUntil(to/sampleRate);
        else if (to > sample) await mixAudio(audio,sample,to,original,music,sampleRate,limiter);
        sample = to;
      }
      function* timestamps() {
        for (let i=frame; i<endFrame; i++) {
          yield Math.max(first,clock.sourceAt(i/fps-start));
        }
      }
      try {
        const images = copyVideo ? copyThrough(clip === state.clips.at(-1) ? Infinity : endFrame)
          : new MB.CanvasSink(source.video,{poolSize:2}).canvasesAtTimestamps(timestamps());
        for await (const image of images) {
          signal.throwIfAborted();
          if (!image) throw Error('A frame could not be decoded in '+media.get(clip.id).file.name+'.');
          if (copyVideo) {
            await video.add(image,meta);
            meta = undefined;
          } else {
            draw(ctx,image.canvas,frame/fps);
            await video.add(frame/fps,1/fps);
          }
          frame++;
          if (audio && frame/fps-sample/sampleRate >= .2) {
            const to = Math.min(endSample, Math.round(frame/fps*sampleRate));
            await writeAudio(to);
          }
          if (performance.now()-updated > 100) {
            progress('Encoding frame '+frame+' of '+frames,frame/frames*.99);
            updated=performance.now();
            await new Promise(resolve=>setTimeout(resolve,0));
          }
        }
        if (audio && sample<endSample) await writeAudio(endSample);
      } finally { await original?.close(); }
      start=end;
    }
    signal.throwIfAborted();
    progress('Finalizing file…',.99);
    await output.finalize();
  } catch (error) {
    await output.cancel().catch(()=>{});
    throw error;
  } finally {
    if (packets) await packets.return();
    await copied?.close();
    await music?.close();
    canvas.width=canvas.height=1;
  }
}
