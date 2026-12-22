// A single audio clock drives playback, the count-in, visuals and judgement.
const Soundtrack = (() => {
  let ctx, master, keys, bus, source, cached, current, analyser;
  const bins = new Uint8Array(512);
  const defaults = { volume: 75, clicks: 60, offset: 0 };
  const settings = { ...defaults };

  function unlock() {
    if (!ctx) {
      ctx = new AudioContext({ latencyHint: 'interactive' });
      master = ctx.createGain();
      master.connect(ctx.destination);
      analyser = ctx.createAnalyser();
      analyser.fftSize = bins.length * 2;
      analyser.smoothingTimeConstant = .74;
      analyser.minDecibels = -74;
      analyser.maxDecibels = -12;
      keys = ctx.createGain();
      keys.connect(master);
      mix();
    }
    return ctx.resume();
  }

  function mix() {
    if (!ctx) return;
    master.gain.setTargetAtTime(.88 * (settings.volume / 100) ** 1.5, ctx.currentTime, .01);
    keys.gain.setTargetAtTime(settings.clicks / 100, ctx.currentTime, .008);
  }

  function spectrum() {
    analyser.getByteFrequencyData(bins);
    return bins;
  }

  async function load(track) {
    await unlock();
    if (cached?.id === track.id) return cached.buffer;
    const response = await fetch('music/' + track.id + '.mp3');
    if (!response.ok) throw new Error('Unable to load the track');
    const buffer = await ctx.decodeAudioData(await response.arrayBuffer());
    cached = { id: track.id, buffer };
    return buffer;
  }

  function tone(target, when, hz, gain, duration, ratio = 1, type = 'sine') {
    const osc = ctx.createOscillator();
    const env = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(hz * ratio, when);
    osc.frequency.exponentialRampToValueAtTime(hz, when + .019);
    env.gain.setValueAtTime(0, when);
    env.gain.linearRampToValueAtTime(gain, when + .0025);
    env.gain.exponentialRampToValueAtTime(.0001, when + duration);
    osc.connect(env).connect(target);
    osc.start(when);
    osc.stop(when + duration);
  }

  // A soft wooden attack and a short, tuned bell. They start on the input
  // event itself so the feedback is immediate even between animation frames.
  function tap(pitch, grade) {
    if (!ctx || !settings.clicks) return;
    const when = ctx.currentTime;
    if (!pitch) return tone(keys, when, 115, .24, .075, 1.8, 'triangle');
    const hz = 440 * 2 ** ((pitch - 69) / 12);
    tone(keys, when, 940, .18, .035, 3.1, 'triangle');
    tone(keys, when, hz, .32, .18, 1.015);
    tone(keys, when, hz * 2, grade === 'perfect' ? .16 : .075, .127);
  }

  function stop() {
    if (!source) return;
    const now = ctx.currentTime;
    bus.gain.cancelScheduledValues(now);
    bus.gain.setTargetAtTime(0, now, .006);
    source.stop(now + .035);
    source = null;
    current = null;
  }

  function play(track, buffer, position = 0, preview = false) {
    stop();
    const beat = 60 / track.bpm;
    const lead = ctx.currentTime + .09;
    const start = lead + (preview ? 0 : 4*beat);
    const end = preview ? Math.min(buffer.duration, position + 32*beat) : buffer.duration;
    const origin = start - position;
    bus = ctx.createGain();
    bus.connect(master);
    bus.connect(analyser);
    bus.gain.setValueAtTime(1, ctx.currentTime);
    if (!preview) {
      for (let n = 0; n < 4; n++) {
        tone(bus, lead + n*beat, n ? 880 : 1320, .35, .105, 1.35);
        tone(bus, lead + n*beat, 235, .22, .115, 1.4, 'triangle');
      }
    }
    source = ctx.createBufferSource();
    source.buffer = buffer;
    const fade = ctx.createGain();
    fade.gain.setValueAtTime(0, start);
    fade.gain.linearRampToValueAtTime(1, start + (preview ? .06 : .002));
    fade.gain.setValueAtTime(1, origin + end - (preview ? .65 : .025));
    fade.gain.linearRampToValueAtTime(0, origin + end);
    source.connect(fade).connect(bus);
    source.start(start, position, end-position);
    current = { origin, end, beat, position, preview };
    return current;
  }

  function time(stamp = performance.now()) {
    // Translate a DOM input timestamp to the sample at the speakers. The
    // fallback estimates the output position on devices without timestamps.
    const output = ctx.getOutputTimestamp?.();
    const audible = output?.contextTime > 0 && output.performanceTime > 0
      ? output.contextTime + (stamp-output.performanceTime) / 1000
      : ctx.currentTime - (ctx.baseLatency || 0) - (ctx.outputLatency || 0) + (stamp-performance.now()) / 1000;
    return audible - current.origin - settings.offset / 1000;
  }

  return { settings, defaults, unlock, mix, load, play, stop, time, tap, spectrum };
})();
