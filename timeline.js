// All time values are seconds. Source in/out points never change when speed changes.
const Timeline = (() => {
  const clamp = (x, min, max) => Math.min(max, Math.max(min, x));
  const length = clip => (clip.out - clip.in) / clip.speed;
  const duration = clips => clips.reduce((sum, clip) => sum + length(clip), 0);
  const span = (id, end) => ({ id, in: 0, out: end, speed: 1, volume: 1 });
  // Allow for floating-point rounding at an exact 120 fps frame boundary.
  const minPart = 1 / 120 - 1e-8;

  function locate(clips, time) {
    let start = 0;
    for (let i = 0; i < clips.length; i++) {
      const clip = clips[i], end = start + length(clip);
      if (time < end - 1e-8 || i === clips.length - 1) {
        const source = clamp(clip.in + (time - start) * clip.speed, clip.in, clip.out);
        return { clip, index: i, start, end, source };
      }
      start = end;
    }
    return null;
  }

  function canSplit(point, time) {
    return !!point && time - point.start >= minPart && point.end - time >= minPart;
  }

  function split(clips, time) {
    const point = locate(clips, time);
    if (!canSplit(point, time)) return -1;
    const { index, clip, source } = point;
    // A split creates an internal cut, not another pair of fades.
    const left = { ...clip, out: source, fadeOut: 0 };
    const right = { ...clip, in: source, fadeIn: 0 };
    if (clip.motion) {
      // Keep the same camera position at the cut without linking the new controls.
      const {from,to} = clip.motion;
      const mid = from + (to-from)*(source-clip.in)/(clip.out-clip.in);
      left.motion = {...clip.motion, to:mid};
      right.motion = {...clip.motion, from:mid};
    }
    clips.splice(index, 1, left, right);
    return index + 1;
  }

  // Removing a clip closes the gap. Music and titles stay anchored to project time.
  function remove(clips, index, time, keepOnly = false) {
    const start = duration(clips.slice(0, index)), size = length(clips[index]);
    if (keepOnly) {
      clips.splice(0, clips.length, clips[index]);
      return clamp(time - start, 0, size);
    }
    clips.splice(index, 1);
    return clamp(time - clamp(time - start, 0, size), 0, duration(clips));
  }

  function musicTime(music, time) {
    if (!music || time < music.start || time >= music.start + length(music)) return null;
    return music.in + (time - music.start) * music.speed;
  }

  // Work in playback seconds. Scale overlapping ramps to meet at full strength.
  function fade(track, elapsed, duration) {
    const a = track.fadeIn || 0, b = track.fadeOut || 0;
    if (duration <= 0) return 0;
    const scale = Math.max(1, (a+b)/duration);
    if (a && elapsed*scale < a) return Math.max(0,elapsed*scale/a);
    if (b && (duration-elapsed)*scale < b) return Math.max(0,(duration-elapsed)*scale/b);
    return 1;
  }

  const sizes = {
    '16:9': [1920, 1080], '9:16': [1080, 1920],
    '1:1': [1080, 1080], '4:5': [1080, 1350]
  };
  function resolution(ratio, quality = 1080) {
    return sizes[ratio].map(value => Math.round(value * quality / 1080));
  }

  function frame(ratio = '16:9', zoom = 1) {
    return { ratio, zoom, x: 0, y: 0, blur: false, color: '#14141c' };
  }

  function placement(frame, width, height, sourceWidth, sourceHeight, point) {
    let scale = Math.min(width / sourceWidth, height / sourceHeight) * frame.zoom;
    let pan = 0;
    const motion = point?.clip.motion;
    if (motion) {
      const {type,amount,from,to} = motion;
      const progress = (point.source-point.clip.in)/(point.clip.out-point.clip.in);
      const t = from+(to-from)*progress;
      const eased = t*t*(3-2*t);
      if (type === 'left' || type === 'right') {
        // The extra crop keeps the moving edge inside the original composition.
        pan = (type === 'left' ? -1 : 1)*(eased-.5)*amount*Math.min(width,sourceWidth*scale);
        scale *= 1+amount;
      } else {
        scale *= 1+amount*(type === 'in' ? eased : 1-eased);
      }
    }
    const w = sourceWidth * scale, h = sourceHeight * scale;
    return [(width - w) / 2 + width * frame.x / 100 + pan, (height - h) / 2 + height * frame.y / 100, w, h];
  }

  return { clamp, length, duration, span, locate, canSplit, split, remove, musicTime, fade, resolution, frame, placement };
})();
