// All time values are seconds. Source in/out points never change when speed changes.
const Timeline = (() => {
  const clamp = (x, min, max) => Math.min(max, Math.max(min, x));
  // A ramp moves from normal speed to the target, holds, then returns to 1×.
  // Integrating smoothstep gives the source distance travelled in playback time.
  const ease = x => x*x*(3-2*x);
  const integral = x => x*x*x*(1-x/2);
  function ramp(inSeconds = .6, outSeconds = .6) {
    return {enter:{seconds:inSeconds, from:0, to:1}, exit:{seconds:outSeconds, from:1, to:0}};
  }
  function timing(clip) {
    const {speed, in:begin, out:finish} = clip;
    const span = finish-begin;
    if (!clip.ramp) return {
      duration:span/speed, speedAt:() => speed,
      sourceAt:t => begin+t*speed, elapsedAt:s => (s-begin)/speed
    };
    // A split can retain just part of either curve. Keep its original slope.
    function curve({seconds,from,to}) {
      const delta = to-from;
      const phase = t => from+delta*t;
      const distance = t => t+(speed-1)*(integral(phase(t))-integral(from))/delta;
      return {seconds, phase, distance, rate:t => 1+(speed-1)*ease(phase(t))};
    }
    const enter = curve(clip.ramp.enter), exit = curve(clip.ramp.exit);
    const needed = enter.seconds*enter.distance(1)+exit.seconds*exit.distance(1);
    const scale = needed > span ? span/needed : 1;
    const a = enter.seconds*scale, b = exit.seconds*scale;
    const hold = Math.max(0,span-needed)/speed;
    const duration = a+hold+b, middle = begin+a*enter.distance(1);
    const tail = finish-b*exit.distance(1);
    function speedAt(t) {
      if (a && t <= a+1e-9) return enter.rate(clamp(t/a,0,1));
      if (b && t >= a+hold-1e-9) return exit.rate(clamp((t-a-hold)/b,0,1));
      return speed;
    }
    function sourceAt(t) {
      if (t <= 0) return begin;
      if (t >= duration) return finish;
      if (t < a) return begin+a*enter.distance(t/a);
      if (t < a+hold || !b) return middle+(t-a)*speed;
      return tail+b*exit.distance((t-a-hold)/b);
    }
    // Only preview and seek need the inverse. Export reads sourceAt directly.
    function elapsedAt(source) {
      if (source <= begin) return 0;
      if (source >= finish) return duration;
      if (source >= middle && source <= tail) return a+(source-middle)/speed;
      let lo = source < middle ? 0 : a+hold, hi = source < middle ? a : duration;
      for (let i=0; i<36; i++) {
        const mid = (lo+hi)/2;
        if (sourceAt(mid) < source) lo = mid;
        else hi = mid;
      }
      return (lo+hi)/2;
    }
    function slice(start,end) {
      function part(c,offset,size) {
        const l = clamp(start-offset,0,size), r = clamp(end-offset,0,size);
        if (r-l < 1e-9) return null;
        return {seconds:r-l, from:c.phase(l/size), to:c.phase(r/size)};
      }
      const result = ramp(0,0);
      result.enter = part(enter,0,a) || result.enter;
      result.exit = part(exit,a+hold,b) || result.exit;
      return result.enter.seconds || result.exit.seconds ? result : null;
    }
    return {duration, speedAt, sourceAt, elapsedAt, slice, scale, hold};
  }
  const length = clip => clip.ramp ? timing(clip).duration : (clip.out-clip.in)/clip.speed;
  const duration = clips => clips.reduce((sum, clip) => sum + length(clip), 0);
  const span = (id, end) => ({ id, in: 0, out: end, speed: 1, volume: 1 });
  // Allow for floating-point rounding at an exact 120 fps frame boundary.
  const minPart = 1 / 120 - 1e-8;

  function locate(clips, time) {
    let start = 0;
    for (let i = 0; i < clips.length; i++) {
      const clip = clips[i], end = start + length(clip);
      if (time < end - 1e-8 || i === clips.length - 1) {
        const source = timing(clip).sourceAt(clamp(time-start,0,end-start));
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
    if (clip.ramp) {
      const clock = timing(clip), cut = time-point.start;
      left.ramp = clock.slice?.(0,cut) ?? null;
      right.ramp = clock.slice?.(cut,clock.duration) ?? null;
    }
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

  return { clamp, ramp, timing, length, duration, span, locate, canSplit, split, remove, musicTime, fade, resolution, frame, placement };
})();
