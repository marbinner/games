// No sequencer. Only a strike from the player starts a buffer source.
const Soundtrack = (() => {
  let ctx, master, room, bank, loading, analyser, impulse;
  const voices = new Set();
  const bins = new Uint8Array(512);
  const defaults = { volume: 80, depth: 80, room: 32 };
  const settings = { ...defaults };

  // A stereo room with a short predelay, leaving the direct attack intact.
  function hall() {
    const decay = ctx.createBuffer(2, Math.floor(ctx.sampleRate * 1.6), ctx.sampleRate);
    for (let channel = 0; channel < 2; channel++) {
      const samples = decay.getChannelData(channel);
      let filtered = 0;
      for (let i = Math.floor(.02*ctx.sampleRate); i < samples.length; i++) {
        filtered = .65 * filtered + .35 * (2*Math.random() - 1);
        samples[i] = filtered * Math.exp(-5*i/samples.length);
      }
    }
    return decay;
  }

  function unlock() {
    if (!ctx) {
      ctx = new AudioContext({ latencyHint: 'interactive' });
      master = ctx.createGain();
      const limiter = ctx.createDynamicsCompressor();
      limiter.threshold.value = -9;
      limiter.knee.value = 7;
      limiter.ratio.value = 10;
      limiter.attack.value = .002;
      limiter.release.value = .18;
      analyser = ctx.createAnalyser();
      analyser.fftSize = bins.length * 2;
      analyser.smoothingTimeConstant = .74;
      analyser.minDecibels = -74;
      analyser.maxDecibels = -12;
      master.connect(limiter).connect(analyser).connect(ctx.destination);
      room = ctx.createGain();
      room.connect(master);
      impulse = ctx.createConvolver();
      impulse.buffer = hall();
      impulse.connect(room);
      mix();
    }
    return ctx.resume();
  }

  function mix() {
    if (!ctx) return;
    master.gain.setTargetAtTime(1.18 * (settings.volume / 100) ** 1.5, ctx.currentTime, .01);
    room.gain.setTargetAtTime(settings.room / 100, ctx.currentTime, .01);
  }

  function spectrum() {
    analyser.getByteFrequencyData(bins);
    return bins;
  }

  async function load() {
    await unlock();
    if (bank) return;
    if (!loading) {
      loading = (async () => {
        const response = await fetch('music/piano.mp3');
        if (!response.ok) throw new Error('Unable to load the piano');
        const samples = await ctx.decodeAudioData(await response.arrayBuffer());
        if (samples.duration < 137.95) throw new Error('Incomplete piano samples');
        bank = samples;
      })().finally(() => { loading = null; });
    }
    await loading;
  }

  // make_piano.py packs two layers of 23 strikes (C1 to F#6) into
  // three-second slots. Pitch shifting never exceeds a semitone.
  function voice(when, pitch, hard, gain, hold, release) {
    if (!gain) return;
    const source = ctx.createBufferSource();
    const env = ctx.createGain();
    const index = Math.round((pitch - 24) / 3);
    source.buffer = bank;
    source.playbackRate.value = 2 ** ((pitch - 24 - index * 3) / 12);
    env.gain.value = gain;
    env.gain.setTargetAtTime(0, when + hold, release);
    source.connect(env);
    env.connect(master);
    env.connect(impulse);
    voices.add(env);
    source.onended = () => {
      voices.delete(env);
      env.disconnect();
    };
    source.start(when, (index + (hard ? 23 : 0)) * 3, 2.98);
    source.stop(when + Math.min(2.79, hold + release*7));
  }

  function strike({ pitch, bass, power, duration }) {
    const now = ctx.currentTime;
    const depth = settings.depth / 100;
    const sustained = duration > 1.6;
    const hold = Math.min(2.1, duration * .93);
    const release = Math.min(.14, duration * .24 + .022);
    const gain = (.56 + .32 * power) * (bass ? 1.08 : .95);
    voice(now, pitch, power >= .77 || (bass && power >= .5), gain, hold, release);
    // Octaves and accents share the same attack as the played melody.
    if (pitch >= 55 && pitch-12 !== bass) {
      voice(now, pitch-12, power >= .94, depth * gain * (.31 + power*.39), hold, release);
    }
    if (bass) {
      const sustain = sustained ? 2.1 : Math.max(.34, Math.min(.7, duration * 1.75));
      voice(now, bass, power >= .7, depth * gain * .91, sustain, .12);
      if (bass+12 !== pitch && bass+12 !== pitch-12) {
        voice(now, bass+12, false, depth * gain * .58, sustain, .105);
      }
    }
  }

  function stop() {
    if (!ctx) return;
    const now = ctx.currentTime;
    for (const env of voices) {
      env.gain.cancelScheduledValues(now);
      env.gain.setTargetAtTime(0, now, .008);
    }
    room.gain.setValueAtTime(0, now);
  }

  return { settings, defaults, unlock, mix, load, strike, stop, spectrum };
})();
