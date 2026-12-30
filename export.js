'use strict';

// Decode on the source timeline, then encode on a new fixed-rate clock.
// No playback, screen capture, or wall-clock timers participate in the export.
const sampleRate = 48000;
const audioConfig = {numberOfChannels:2, sampleRate, bitrate:192000};
const dialog = $('exportDialog');
let job;
const filename = () => ($('name').value.trim().replace(/[<>:"/\\|?*]/g, '-') || 'Video') + '.' + $('format').value;
function settings() {
  const [width,height] = T.resolution(state.frame.ratio, +$('quality').value);
  const fps = +$('fps').value, mp4 = $('format').value === 'mp4';
  const bitrate = Math.round(width*height*(fps > 60 ? 12 : fps > 30 ? 8 : 5.8));
  return {width,height,fps,bitrate,mp4};
}
function summary() {
  const {width,height,fps} = settings();
  $('exportName').textContent = filename();
  $('summary').textContent = `${width} × ${height}  ·  ${fps} fps  ·  ${stamp(total())}`;
  $('exportError').hidden = true;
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
  if (state.music?.volume && state.music.start < total()) ids.add(state.music.id);
  for (const id of ids) {
    const item = media.get(id);
    const video = item.audio ? null : await item.input.getPrimaryVideoTrack();
    const audio = item.audio || state.volume ? await item.input.getPrimaryAudioTrack() : null;
    if ((!item.audio && !video) || (video && !await video.canDecode()) ||
        (item.audio && !audio) || (audio && !await audio.canDecode())) {
      throw Error('Cannot decode '+item.file.name+'. Try an H.264 MP4 or MP3 source.');
    }
    result.set(id,{video,audio});
  }
  return result;
}

// Hold only the current packet per track. The mix clock is a global sample index,
// so adjacent cuts share the exact same boundary even at fractional speeds.
function audioReader(track, clip, start, volume, fadeDuration = 0) {
  if (!track || !volume) return null;
  const iterator = new MB.AudioBufferSink(track).buffers(Math.max(0,clip.in-.1),clip.out+.05);
  let packet, finished = false, channels;
  const first = Math.round(start*sampleRate), last = Math.round((start+T.length(clip))*sampleRate);
  return {
    close: () => iterator.return(),
    async mix(dest, offset) {
      const left = dest.getChannelData(0), right = dest.getChannelData(1);
      const limit = Math.min(offset+dest.length,last);
      for (let n=Math.max(offset,first); n<limit; n++) {
        const time = clip.in + (n/sampleRate-start)*clip.speed;
        while (!finished && (!packet || time >= packet.timestamp+packet.duration-1e-9)) {
          const next = await iterator.next();
          if (next.done) { finished=true; break; }
          packet = next.value;
          const b = packet.buffer;
          channels = [b.getChannelData(0),b.getChannelData(Math.min(1,b.numberOfChannels-1))];
        }
        if (finished) return;
        if (time < packet.timestamp) continue;
        const pos = (time-packet.timestamp)*packet.buffer.sampleRate;
        const index = Math.min(Math.floor(pos),packet.buffer.length-1);
        const next = Math.min(index+1,packet.buffer.length-1), frac = pos-index;
        const [l,r] = channels;
        const gain = fadeDuration ? volume * T.fade(clip,n/sampleRate-start,fadeDuration) : volume;
        left[n-offset] += gain * (l[index]*(1-frac)+l[next]*frac);
        right[n-offset] += gain * (r[index]*(1-frac)+r[next]*frac);
      }
    }
  };
}
async function mixAudio(source, from, until, original, music) {
  const buffer = new AudioBuffer({length:until-from, numberOfChannels:2, sampleRate});
  await original?.mix(buffer,from);
  await music?.mix(buffer,from);
  for (let ch=0; ch<2; ch++) {
    const data = buffer.getChannelData(ch);
    for (let i=0; i<data.length; i++) data[i] = T.clamp(data[i],-1,1);
  }
  await source.add(buffer);
}

async function encode(target, {width,height,fps,mp4,bitrate}, signal) {
  const tracks = await sources();
  const hasAudio = [...tracks.values()].some(t=>t.audio);
  const codec = mp4 ? 'avc' : 'vp9', sound = mp4 ? 'aac' : 'opus';
  if (!await MB.canEncodeVideo(codec,{width,height,bitrate,frameRate:fps}) ||
      (hasAudio && !await MB.canEncodeAudio(sound,audioConfig))) {
    throw Error('Your browser cannot encode these settings. Try '+(mp4?'WebM':'MP4')+' or a lower frame rate.');
  }
  const canvas = document.createElement('canvas');
  canvas.width=width; canvas.height=height;
  const ctx = canvas.getContext('2d',{alpha:false});
  ctx.imageSmoothingQuality='high';
  const format = mp4 ? new MB.Mp4OutputFormat({fastStart:false}) : new MB.WebMOutputFormat();
  const output = new MB.Output({target,format});
  const video = new MB.CanvasSource(canvas,{codec,bitrate,keyFrameInterval:2});
  const audio = hasAudio && new MB.AudioBufferSource({codec:sound,bitrate:audioConfig.bitrate});
  output.addVideoTrack(video,{frameRate:fps});
  if (audio) output.addAudioTrack(audio);
  const m = state.music;
  const music = m && audioReader(tracks.get(m.id)?.audio,m,m.start,m.volume,
    m.fadeIn || m.fadeOut ? musicLength(m) : 0);
  const frames = Math.ceil(total()*fps-1e-7);
  let frame = 0, start = 0, sample = 0, updated = 0;
  try {
    await output.start();
    for (const clip of state.clips) {
      signal.throwIfAborted();
      const source = tracks.get(clip.id);
      const sink = new MB.CanvasSink(source.video,{poolSize:2});
      const first = await source.video.getFirstTimestamp();
      const end = start + T.length(clip);
      const endSample = Math.round(end*sampleRate);
      const original = audioReader(source.audio,clip,start,state.volume);
      function* timestamps() {
        for (let i=frame; i<Math.ceil(end*fps-1e-7); i++) {
          yield Math.max(first,clip.in+(i/fps-start)*clip.speed);
        }
      }
      try {
        for await (const image of sink.canvasesAtTimestamps(timestamps())) {
          signal.throwIfAborted();
          if (!image) throw Error('A frame could not be decoded in '+media.get(clip.id).file.name+'.');
          draw(ctx,image.canvas,frame/fps);
          await video.add(frame/fps,1/fps);
          frame++;
          if (audio && frame/fps-sample/sampleRate >= .2) {
            const to = Math.min(endSample, Math.round(frame/fps*sampleRate));
            if (to > sample) await mixAudio(audio,sample,to,original,music);
            sample=to;
          }
          if (performance.now()-updated > 100) {
            progress('Encoding frame '+frame+' of '+frames,frame/frames*.99);
            updated=performance.now();
            await new Promise(resolve=>setTimeout(resolve,0));
          }
        }
        if (audio && sample<endSample) await mixAudio(audio,sample,endSample,original,music);
        sample=endSample;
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
    await music?.close();
    canvas.width=canvas.height=1;
  }
}
