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
    clips.splice(index, 1, { ...clip, out: source, fadeOut: 0 }, { ...clip, in: source, fadeIn: 0 });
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

  function placement(frame, width, height, sourceWidth, sourceHeight) {
    const scale = Math.min(width / sourceWidth, height / sourceHeight) * frame.zoom;
    const w = sourceWidth * scale, h = sourceHeight * scale;
    return [(width - w) / 2 + width * frame.x / 100, (height - h) / 2 + height * frame.y / 100, w, h];
  }

  return { clamp, length, duration, span, locate, canSplit, split, remove, musicTime, fade, resolution, frame, placement };
})();
