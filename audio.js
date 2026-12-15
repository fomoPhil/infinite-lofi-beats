"use strict";

// A string loses more energy at high frequencies on each trip to the bridge.
// Tune the delay after subtracting both the damping and dispersion delays.
function stringTuning(rate, hz, decay, loss, stiffness) {
  const w = 2 * Math.PI * hz / rate;
  // Solve for a one-pole filter with 'loss' dB/s of extra damping at hz.
  const damping = Math.expm1(Math.LN10 * loss / (10 * hz)) / (2 - 2 * Math.cos(w));
  const k = 2 / (1 + Math.sqrt(1 + 4 * damping));
  const lag = Math.atan2((1 - k) * Math.sin(w), 1 - (1 - k) * Math.cos(w)) / w;
  const dispersion = 2 * Math.atan(stiffness * Math.tan(w / 2)) / w;
  const delay = rate / hz - lag - dispersion;
  const size = Math.floor(delay - 0.5);
  const fraction = Math.tan(w * (delay - size) / 2) / Math.tan(w / 2);
  return {
    size, k, feedback: 10 ** (-3 / (decay * hz)),
    tune: (1 - fraction) / (1 + fraction),
    bend: (1 - stiffness) / (1 + stiffness),
  };
}

// Render into the note's own buffer ahead of the audio clock. The first
// period drives the loop. Thereafter the buffer itself is the delay line.
function ringString(samples, excitation, tuning) {
  const { size, k, feedback, tune, bend } = tuning;
  samples.set(excitation.subarray(0, size));
  let low = 0;
  let bent = 0;
  let tuned = 0;
  for (let i = size; i < samples.length; i++) {
    const previous = low;
    low += k * (samples[i - size] - low);
    const last = bent;
    bent = previous + bend * (low - bent);
    tuned = last + tune * (bent - tuned);
    samples[i] = feedback * tuned;
  }
}

// Strike position cancels selected harmonics. Felt and soft fingertips
// progressively suppress the rest as the player backs off.
function exciteString(rate, hz, velocity, position, piano, random) {
  const period = rate / hz;
  const data = new Float32Array(Math.ceil(period));
  const cutoff = (piano ? 0.51 : 0.65) + 3.8 * velocity ** 2;
  const phase = Math.PI * position;
  const limit = 0.47 * rate;
  // Fade the highest harmonics before the cutoff to avoid abrupt changes.
  for (let n = 1; n <= 20 && n * hz < limit; n++) {
    const fade = Math.min(1, (limit - n * hz) / (0.08 * limit));
    const comb = Math.sin(n * phase) / Math.sin(phase);
    const amplitude = fade * comb * Math.exp((1 - n) / cutoff) / n ** (piano ? 1.18 : 1.39);
    const variation = 0.9 + random() * 0.2;
    for (let i = 0; i < data.length; i++) {
      data[i] += amplitude * variation * Math.sin(2 * Math.PI * n * i / period);
    }
  }
  return data;
}

function stringNote(ctx, voice, hz, duration, velocity, random) {
  const rate = ctx.sampleRate;
  const piano = voice === "Felt piano";
  const upright = voice === "Upright";
  const guitar = voice === "Nylon guitar";
  const muted = voice === "Muted guitar";
  // A firmer attack moves the pick toward the bridge. A thumbed upright
  // note starts farther up the string than a fingered electric bass.
  const position = (piano ? 0.1 : upright ? 0.28 : muted ? 0.085 : 0.18)
    + random() * 0.045 + (piano ? 0 : (0.7 - velocity) * 0.086);
  const excitation = exciteString(rate, hz, velocity, position, piano, random);
  const buffer = ctx.createBuffer(1, Math.ceil(duration * rate), rate);
  const data = buffer.getChannelData(0);
  const decay = muted ? 0.75 + 0.6 * velocity : upright ? 5.9 : guitar ? 6.5 : 8.4;
  const loss = (muted ? 8.2 : upright ? 3.6 : 2.2) - velocity * 1.45;
  // The extra allpass on nylon and bass is just a one-sample delay.
  const stiffness = piano ? Math.max(1, 5 * rate / 48000 * Math.sqrt(220 / hz)) : 1;
  ringString(data, excitation, stringTuning(rate, hz, piano ? 2.4 : decay, loss, stiffness));
  if (piano) {
    // The paired string outlasts the initial hammer strike.
    const slow = new Float32Array(data.length);
    const second = hz * 2 ** ((0.8 + random() * 1.4) / 1200);
    ringString(slow, excitation, stringTuning(rate, second, 13, loss * 0.65, stiffness));
    for (let i = 0; i < data.length; i++) data[i] = 0.57 * data[i] + 0.43 * slow[i];
  }
  return buffer;
}

// A tine moving in an offset pickup field. Differentiate the field per
// note so a harder hammer stroke changes the spectrum before notes sum.
// Model inspired by Pfeifle, DAFx 2017, magnetic pickup section.
function tineNote(ctx, hz, seconds, touch, variation) {
  const buffer = ctx.createBuffer(1, Math.ceil(seconds * ctx.sampleRate), ctx.sampleRate);
  const data = buffer.getChannelData(0);
  const step = 2 * Math.PI * hz / ctx.sampleRate;
  const field = x => 1 / (1 + (x - 0.86) ** 2);
  let previous = field(0);
  const ratio = 6.27 + 0.8 * variation;
  const tine = Math.exp(-0.78 / ctx.sampleRate);
  const strike = Math.exp(-28 / ctx.sampleRate);
  let movement = touch * 0.73;
  let transient = 0.032 * touch ** 2;
  for (let i = 0; i < data.length; i++) {
    const angle = i * step;
    const next = field(movement * Math.sin(angle) + transient * Math.sin(angle * ratio));
    data[i] = (next - previous) / step;
    previous = next;
    movement *= tine;
    transient *= strike;
  }
  return buffer;
}

// Each hit gets its own gain so a new velocity never steps on a ringing tail.
function envelope(gain, time, peak, attack, length, sustain = 0.001, release = 0) {
  const end = time + length;
  const floor = Math.max(0.0001, peak * 0.001);
  gain.setValueAtTime(0, time);
  gain.linearRampToValueAtTime(peak, time + attack);
  gain.exponentialRampToValueAtTime(Math.max(floor, peak * sustain), end);
  if (release) gain.exponentialRampToValueAtTime(floor, end + release);
  gain.linearRampToValueAtTime(0, end + release + 0.008);
  return end + release + 0.008;
}

// Reach 99% of the new level in 30 ms.
function smooth(gain, value, time) {
  gain.setTargetAtTime(value, time, 0.03 / 4.605);
}

function createMaster(ctx) {
  const input = new BiquadFilterNode(ctx, { type: "highpass", frequency: 24, Q: -3 });
  const tone = new BiquadFilterNode(ctx, { frequency: Math.min(9600, ctx.sampleRate * 0.45), Q: -3 });
  // Oversample the soft clipper to reduce aliasing.
  const curve = Float32Array.from({ length: 16385 }, (_, i) => 0.86 * Math.tanh(1.55 * (i / 8192 - 1)));
  const warmth = new WaveShaperNode(ctx, { curve, oversample: "4x" });
  const volume = new GainNode(ctx);
  input.connect(tone).connect(warmth).connect(volume).connect(ctx.destination);
  return { input, volume };
}

// Chorus on the plucked synth only. The dry center survives mono playback.
// audiolib:fx/delay-chorus-bbd#R7, R8
function chorus(ctx, destination) {
  const dry = new GainNode(ctx);
  dry.connect(new GainNode(ctx, { gain: 0.8 })).connect(destination);
  const send = new BiquadFilterNode(ctx, {
    type: "highpass", frequency: 180, Q: -3.01, channelCount: 1, channelCountMode: "explicit",
  });
  dry.connect(send);
  const stereo = new ChannelMergerNode(ctx, { numberOfInputs: 2 });
  const start = ctx.currentTime;
  for (let i = 0; i < 2; i++) {
    const tap = new DelayNode(ctx, { maxDelayTime: 0.02, delayTime: 0.012 });
    const lfo = new OscillatorNode(ctx, { frequency: 0.39 });
    if (i) lfo.setPeriodicWave(ctx.createPeriodicWave([0, 1], [0, 0]));
    lfo.connect(new GainNode(ctx, { gain: 0.0013 })).connect(tap.delayTime);
    lfo.start(start);
    send.connect(tap).connect(stereo, 0, i);
  }
  stereo.connect(new GainNode(ctx, { gain: 0.23 })).connect(destination);
  return dry;
}

// Unity slope around zero. Only louder harmonic peaks round off. This is
// a tape-style soft knee, separate from transport wow and flutter.
// audiolib:dsp/nonlinear-stages#R9, R25
function tapeColor(ctx) {
  const curve = Float32Array.from({ length: 8193 }, (_, i) => Math.tanh(3.6 * (i / 4096 - 1)) / 3.6);
  return new WaveShaperNode(ctx, { curve, oversample: "4x" });
}

function createStudio(ctx, beat, random) {
  const { input, volume } = createMaster(ctx);
  // The lead, kick and bass bypass the backing filter. Only cymbals and
  // shakers see the high shelf, so a dark hat pass keeps the snare intact.
  const hzLimit = ctx.sampleRate * 0.45;
  const keys = new BiquadFilterNode(ctx, { type: "lowpass", frequency: Math.min(5400, hzLimit), Q: -3 });
  const hats = new BiquadFilterNode(ctx, { type: "highshelf", frequency: Math.min(4200, hzLimit), gain: 0 });
  const bassColor = new BiquadFilterNode(ctx, { type: "highshelf", frequency: 155, gain: 0 });
  const synth = chorus(ctx, keys);
  const echoSend = new GainNode(ctx);
  const drumRoom = new GainNode(ctx, { gain: 0.32 });
  const guitarBody = new BiquadFilterNode(ctx, { type: "peaking", frequency: 198, Q: 2.4, gain: 2.7 });
  const neck = new BiquadFilterNode(ctx, { type: "peaking", frequency: 423, Q: 2, gain: 1.6 });
  guitarBody.connect(neck).connect(keys);
  const drums = new GainNode(ctx);
  const percussionTone = new BiquadFilterNode(ctx, { frequency: 7500, Q: -3 });
  // Keep the initial stick impact and bring up quieter wire and skin tails
  // in parallel. The bass and kick bypass this short, driven room.
  const crush = new WaveShaperNode(ctx, {
    curve: Float32Array.from({ length: 8193 }, (_, i) => 0.136 * Math.tanh(10 * (i / 4096 - 1))),
    oversample: "4x",
  });
  const accents = new GainNode(ctx);
  const duck = new GainNode(ctx);
  const lowEnd = new GainNode(ctx);
  bassColor.connect(lowEnd);
  hats.connect(drums);
  lowEnd.connect(input);
  drums.connect(percussionTone);
  percussionTone.connect(new GainNode(ctx, { gain: 0.72 })).connect(input);
  percussionTone.connect(crush).connect(new GainNode(ctx, { gain: 0.43 })).connect(input);
  duck.connect(new GainNode(ctx, { gain: 1.11 })).connect(input);

  // Worn tape on the harmonic bus only. Its speed wavers slowly with a
  // smaller flutter riding on top. Keep the kick, bass and snare centered.
  const tape = new DelayNode(ctx, { delayTime: 0.008, maxDelayTime: 0.02 });
  accents.connect(tape);
  for (const [frequency, depth] of [[0.29, 0.00124], [4.13, 0.000043]]) {
    const speed = new OscillatorNode(ctx, { frequency });
    speed.connect(new GainNode(ctx, { gain: depth })).connect(tape.delayTime);
    speed.start();
  }
  const rolloff = new BiquadFilterNode(ctx, { frequency: 4720, Q: -3 });
  keys.connect(tape).connect(tapeColor(ctx)).connect(rolloff);
  // L/R = mono + width * (original - mono). Both branches sum to the
  // same center at every width. Bass and kick never enter this matrix.
  const spread = new GainNode(ctx);
  const center = new GainNode(ctx, { gain: 0, channelCount: 1, channelCountMode: "explicit" });
  rolloff.connect(spread).connect(duck);
  rolloff.connect(center).connect(duck);

  // Two quiet, dark echoes behind the melodic accents. No feedback loop.
  const dark = new BiquadFilterNode(ctx, { frequency: 1790, Q: -3 });
  accents.connect(echoSend).connect(dark);
  for (const [beats, pan, gain] of [[0.75, 0.46, 0.19], [1.5, -0.38, 0.076]]) {
    const delay = new DelayNode(ctx, { delayTime: beat * beats, maxDelayTime: 2 });
    dark.connect(delay).connect(new StereoPannerNode(ctx, { pan }))
      .connect(new GainNode(ctx, { gain })).connect(tape);
  }

  // Generate the room response and drum noise locally, once per session.
  const noise = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate);
  const data = noise.getChannelData(0);
  for (let i = 0; i < data.length; i++) data[i] = 2 * random() - 1;
  const room = ctx.createBuffer(2, Math.floor(ctx.sampleRate * 1.6), ctx.sampleRate);
  for (let channel = 0; channel < 2; channel++) {
    const tail = room.getChannelData(channel);
    // Discrete wall reflections precede the diffuse field. Normalize its
    // energy for the sample rate, independently of the browser's defaults.
    const reflections = channel ? [0.019, 0.031, 0.053] : [0.012, 0.039, 0.047];
    reflections.forEach((t, i) => { tail[Math.round(t * ctx.sampleRate)] = [0.42, -0.24, 0.17][i]; });
    const scale = 0.55 * Math.sqrt(6 * 6.9 / tail.length);
    for (let i = Math.floor(0.028 * ctx.sampleRate); i < tail.length; i++) {
      tail[i] += (2 * random() - 1) * scale * Math.exp(-6.9 * i / tail.length);
    }
  }
  const reverb = new ConvolverNode(ctx, { buffer: room, disableNormalization: true });
  const roomTone = new BiquadFilterNode(ctx, { frequency: 3300, Q: -4 });
  rolloff.connect(reverb);
  percussionTone.connect(drumRoom).connect(reverb);
  reverb.connect(roomTone).connect(new GainNode(ctx, { gain: 0.44 })).connect(input);

  // audiolib:web/web-audio#R11, R12
  // Anchor once, then join bar endpoints on the audio clock. Reading .value
  // again here would read the current sound, several bars behind the queue.
  let automationStarted = false;
  function automate(target, start) {
    const end = start + 4 * beat;
    if (!automationStarted) {
      for (const param of [keys.frequency, hats.gain, bassColor.gain, echoSend.gain, drumRoom.gain, spread.gain, center.gain]) {
        param.setValueAtTime(param.value, start);
      }
      automationStarted = true;
    }
    // audiolib:web/web-audio-dsp#R3, R8
    const cutoff = Math.min(hzLimit, Math.max(10, 5400 * 2 ** (target.chords / 12)));
    keys.frequency.exponentialRampToValueAtTime(cutoff, end);
    hats.gain.linearRampToValueAtTime(target.hats, end);
    bassColor.gain.linearRampToValueAtTime(target.bass, end);
    echoSend.gain.linearRampToValueAtTime(target.echo, end);
    drumRoom.gain.linearRampToValueAtTime(target.room, end);
    const width = target.width ?? 1;
    spread.gain.linearRampToValueAtTime(width, end);
    center.gain.linearRampToValueAtTime(1 - width, end);
  }

  function play(source, output, time, peak, attack, length, sustain, release) {
    const amp = new GainNode(ctx);
    source.connect(amp).connect(output);
    const end = envelope(amp.gain, time, peak, attack, length, sustain, release);
    if (source.buffer === noise) source.start(time, random() * 0.4);
    else source.start(time);
    source.stop(end);
    return source;
  }

  function noiseBurst(output, time, center, q, peak, attack, length) {
    const band = new BiquadFilterNode(ctx, {
      type: "bandpass", frequency: Math.min(center, ctx.sampleRate * 0.45), Q: q,
    });
    const hiss = new AudioBufferSourceNode(ctx, { buffer: noise });
    band.connect(output);
    return play(hiss, band, time, peak, attack, length);
  }

  // Pressure, lip and bow motion vary over a sustained note. A common
  // curve for the partials keeps a single wind player in tune with itself.
  function inflection(duration, scoop, depth) {
    const phase = random() * Math.PI * 2;
    const speed = 4.65 + random() * 0.75;
    return Float32Array.from({ length: 64 }, (_, i) => {
      const t = duration * i / 63;
      const flutter = depth * Math.min(1, t * 3) * Math.sin(phase + speed * t * 2 * Math.PI);
      return scoop * Math.exp(-t * 34) + flutter - 4 * (t / duration) ** 4;
    });
  }

  let previousBass;
  function pitched(event, time) {
    const { voice, note, length, pan, velocity: v } = event;
    const bass = ["Upright", "Sub", "Finger bass"].includes(voice);
    const muted = voice === "Muted guitar";
    const guitar = muted || voice === "Nylon guitar";
    const output = bass ? bassColor : new StereoPannerNode(ctx, { pan });
    const lead = ["Vibraphone", "Hollow pluck", "Soft synth", "Bamboo flute", "Muted brass"].includes(voice);
    if (!bass) {
      const level = new GainNode(ctx, { gain: event.level ?? 1 });
      const bus = voice === "Pulse synth" ? synth : lead ? accents : guitar ? guitarBody : keys;
      output.connect(level).connect(bus);
      // Only this note feeds the extra delay. Earlier tails stay intact.
      if (event.echo) level.connect(new GainNode(ctx, { gain: 1.15 })).connect(dark);
    }
    const hz = 440 * 2 ** ((note - 69) / 12);
    const duration = length * beat;
    const release = bass ? 0.12 : muted ? 0.072 : 0.49;
    const touch = v * (0.93 + 0.12 * random());

    if (event.air) {
      // A short brushed texture blooms behind the opening attack of a line.
      // It follows the instrument through the tape and room, then dies away.
      const air = event.air * touch;
      noiseBurst(output, time, 1640, 1.2, 0.016 * air, 0.11, 0.56);
      noiseBurst(output, time + 0.046, 3810, 1.7, 0.009 * air, 0.18, 0.53);
    }

    // A short slide on connected bass notes. A fresh downbeat stays firm.
    const slide = bass && previousBass && event.time > 0.1 && time - previousBass.end < 0.25
      ? Math.max(-210, Math.min(210, (previousBass.note - note) * 100)) : 0;
    if (bass) previousBass = { note, end: time + duration };

    function partial(ratio, level, attack, decay, type = "sine") {
      const frequency = hz * ratio;
      if (frequency >= 0.47 * ctx.sampleRate) return;
      const fade = Math.min(1, (0.47 * ctx.sampleRate - frequency) / (0.0376 * ctx.sampleRate));
      const osc = new OscillatorNode(ctx, { type, frequency });
      if (bass) {
        osc.detune.setValueAtTime(slide || 13, time);
        osc.detune.setTargetAtTime(0, time, slide ? 0.019 : 0.009);
      }
      const hold = Math.min(duration, decay);
      play(osc, output, time, level * touch * fade, attack, hold, 0.001 ** (hold / decay), release);
    }

    if (guitar || ["Felt piano", "Upright", "Finger bass"].includes(voice)) {
      const piano = voice === "Felt piano";
      const buffer = stringNote(ctx, voice, hz, duration + release + 0.01, touch, random);
      const string = new AudioBufferSourceNode(ctx, { buffer });
      if (guitar || bass) {
        string.detune.setValueAtTime(slide || 5 + 12 * touch, time);
        string.detune.setTargetAtTime(0, time, slide ? 0.019 : 0.013);
      }
      const level = bass ? 0.164 : muted ? 0.097 : piano ? 0.084 : 0.091;
      play(string, output, time, level * v, piano ? 0.006 : 0.003, duration, 1, release);
      if (guitar && event.double !== false) {
        // A softer second player picks on the opposite side. Different
        // position, tuning and onset avoid a copy with a fixed comb delay.
        const second = stringNote(ctx, voice, hz * 0.9978, duration + release + 0.02, touch * 0.81, random);
        const far = new StereoPannerNode(ctx, { pan: pan < 0 ? 0.7 : -0.7 });
        far.connect(guitarBody);
        play(new AudioBufferSourceNode(ctx, { buffer: second }), far, time + 0.013 + random() * 0.014,
          level * v * 0.43 * (event.level ?? 1), 0.006, duration, 0.71, release);
      }
      if (guitar) {
        // A finger lifting off the string leaves a short muted rattle.
        noiseBurst(output, time + duration, 880 + hz, 1.5, 0.021 * v, 0.008, 0.071);
      }
      // Short hammer, nail or finger contact and soundboard resonance.
      noiseBurst(output, time, (bass ? 460 : piano ? 900 : 1750) * (0.6 + v), 0.96,
        (guitar ? 0.047 : 0.018) * v * v, 0.002, muted ? 0.032 : piano ? 0.084 : 0.055);
      if (bass) {
        const wood = voice === "Upright";
        partial(1, 0.042, 0.029, wood ? 8 : 13);
        partial(2, wood ? 0.033 : 0.024, 0.008, wood ? 1.85 : 2.8);
        if (wood) {
          noiseBurst(output, time + 0.01, 330, 2.2, 0.069 * touch, 0.008, 0.19);
        } else {
          partial(3, 0.031 * v, 0.004, 1.14);
          partial(5, 0.017 * v, 0.003, 0.48);
        }
      }
    } else if (voice === "Electric piano") {
      const damp = duration < 1 ? 0.13 : 0.32;
      const tremolo = Float32Array.from({ length: 48 }, (_, i) =>
        pan + 0.18 * Math.sin((time + duration * i / 47) * 2 * Math.PI * 2.8));
      output.pan.setValueCurveAtTime(tremolo, time, duration);
      // Cut the tine three semitones higher and slow the generated strike
      // back down. The pitch is unchanged but the metallic bloom lasts longer.
      const speed = 2 ** (-3 / 12);
      const buffer = tineNote(ctx, hz / speed, (duration + damp + 0.01) * speed, touch, random());
      const tine = new AudioBufferSourceNode(ctx, { buffer, playbackRate: speed });
      play(tine, output, time, 0.151, 0.005, duration, 1, damp);
      noiseBurst(output, time, 720, 0.75, 0.025 * touch ** 2, 0.003, 0.072);
      noiseBurst(output, time + duration, 470, 1.1, 0.011 * touch, 0.004, 0.063);
    } else if (voice === "Tape strings") {
      // Each bow settles at a slightly different speed and tuning.
      const filter = new BiquadFilterNode(ctx, { Q: -4 });
      filter.frequency.setValueAtTime(hz * 1.7, time);
      filter.frequency.exponentialRampToValueAtTime(780 + hz * (1.2 + touch), time + 0.52);
      filter.frequency.exponentialRampToValueAtTime(550 + hz, time + duration);
      const wood = new BiquadFilterNode(ctx, { type: "peaking", frequency: 490, gain: 1.7, Q: 1.35 });
      filter.connect(wood).connect(output);
      noiseBurst(filter, time, 1330, 1.4, 0.027 * touch, 0.036, 0.37);
      for (const direction of [-1, 1]) {
        const bow = new OscillatorNode(ctx, { type: "sawtooth", frequency: hz });
        const cents = direction * (3 + 3 * random());
        const motion = inflection(duration, 7 * direction, 3).map(x => x + cents);
        bow.detune.setValueCurveAtTime(motion, time, duration);
        const seat = new StereoPannerNode(ctx, { pan: direction * 0.51 });
        seat.connect(filter);
        const swell = new GainNode(ctx);
        swell.connect(seat);
        swell.gain.setValueAtTime(0.72, time);
        swell.gain.linearRampToValueAtTime(1, time + duration * (0.36 + random() * 0.23));
        swell.gain.linearRampToValueAtTime(0.62, time + duration);
        play(bow, swell, time + random() * 0.027, 0.034 * touch, 0.17 + random() * 0.12,
          duration, 0.92, 0.78);
      }
    } else if (voice === "Bamboo flute" || voice === "Muted brass") {
      // Breath precedes the pitch. Brass brightens after the lip attack,
      // while the flute pulses more in its upper partials than its core.
      const flute = voice === "Bamboo flute";
      noiseBurst(output, time, flute ? 2730 : 1020, 1.26, touch * (flute ? 0.049 : 0.024), 0.023, 0.38);
      noiseBurst(output, time + duration - 0.044, 2050, 1.2, touch * 0.017, 0.02, 0.13);
      const timbre = new BiquadFilterNode(ctx, { frequency: 800, Q: -3 });
      timbre.connect(output);
      timbre.frequency.setValueAtTime(670, time);
      timbre.frequency.exponentialRampToValueAtTime((flute ? 1750 : 1150) + 880 * v, time + 0.115);
      timbre.frequency.exponentialRampToValueAtTime(840, time + duration);
      const levels = flute ? [0.059, 0.016, 0.008, 0.003] : [0.054, 0.034, 0.026, 0.021, 0.011, 0.007];
      const breathPitch = inflection(duration, flute ? 11 : -32, flute ? 3.2 : 7);
      levels.forEach((amp, i) => {
        const osc = new OscillatorNode(ctx, { frequency: hz * (i + 1) });
        osc.detune.setValueCurveAtTime(breathPitch, time, duration);
        const start = time + (flute ? 0.019 : 0.006) + i * 0.005;
        const breath = new GainNode(ctx);
        breath.connect(timbre);
        if (i > 0) {
          const pulse = new OscillatorNode(ctx, { frequency: 5.1 });
          pulse.connect(new GainNode(ctx, { gain: flute ? 0.19 : 0.07 })).connect(breath.gain);
          pulse.start(start + 0.13);
          pulse.stop(start + duration + 0.24);
        }
        play(osc, breath, start, amp * touch, 0.034 + i * 0.013, duration, 0.54, 0.21);
      });
    } else if (voice === "Pulse synth") {
      // Short saw/pulse stabs. Touch controls the filter excursion and
      // the brightness of the transient independently of the note level.
      const filter = new BiquadFilterNode(ctx, { Q: -2 });
      filter.connect(output);
      const rest = Math.min(hzLimit, 410 + 1.25 * hz);
      const open = Math.min(hzLimit, rest * 2 ** ((5 + 15 * touch) / 12));
      filter.frequency.setValueAtTime(rest * 0.77, time);
      filter.frequency.exponentialRampToValueAtTime(open, time + 0.022);
      filter.frequency.exponentialRampToValueAtTime(rest, time + Math.min(duration, 0.31));
      for (const [type, gain] of [["sawtooth", 0.054], ["square", 0.020]]) {
        const osc = new OscillatorNode(ctx, { type, frequency: hz });
        play(osc, filter, time, gain * touch, 0.015 + (1 - v) * 0.017, duration, 0.55, 0.29);
      }
    } else if (voice === "Sub") {
      // The upper harmonics open for the finger attack and settle back
      // into the fundamental. Leave enough midrange for small speakers.
      partial(1, 0.142, 0.012, 14);
      partial(1, 0.033, 0.008, 5, "triangle");
      partial(2, 0.071 * v, 0.006, 4.6);
      partial(3, 0.042 * v, 0.003, 1.9);
      partial(4, 0.026 * v, 0.006, 0.56);
      partial(5, 0.017 * v, 0.004, 0.29);
    } else if (voice === "Vibraphone") {
      // A softer mallet excites fewer high bending modes. Let the bar
      // ring longer on a phrase ending than on a short pickup.
      const ring = event.echo ? 5.6 : 3.8;
      partial(1, 0.052, 0.014 - v * 0.009, ring);
      partial(1.005, 0.011, 0.012, ring * 0.79);
      partial(3.983, 0.022 * v ** 2, 0.003, 0.87);
      partial(9.18, 0.009 * v ** 2, 0.002, 0.18);
      noiseBurst(output, time, 1160, 1.1, 0.029 * touch, 0.002, 0.066);
    } else if (voice === "Hollow pluck") {
      // Two slightly mistuned wooden resonances answer a thumb pluck.
      const color = 0.96 + random() * 0.08;
      partial(1, 0.067, 0.005, 2.1);
      partial(2.01, 0.016 * color, 0.009, 0.66);
      partial(3.012, 0.028 * v, 0.002, 1.12);
      partial(5.05, 0.016 * v, 0.002, 0.43);
      noiseBurst(output, time, 1880 * color, 1.6, 0.035 * touch, 0.002, 0.063);
    } else if (voice === "Soft synth") {
      // A low-index, two-operator FM answer. The bright edge decays
      // independently, so the sustained portion stays out of the way.
      const carrier = new OscillatorNode(ctx, { frequency: hz });
      const mod = new OscillatorNode(ctx, { frequency: hz * 2.003 });
      play(mod, carrier.frequency, time, 2 * hz * (0.09 + 0.55 * touch), 0.006, 0.27, 0.025, 0.16);
      play(carrier, output, time, 0.055 * touch, 0.013, duration, 0.33, 0.38);
    }
  }

  // Six free-running square tones share one metallic resonator. Each
  // strike opens a new envelope on the same continuously moving spectrum.
  const metal = new BiquadFilterNode(ctx, { type: "bandpass", frequency: Math.min(6900, hzLimit), Q: 3.1 });
  const bright = new BiquadFilterNode(ctx, { type: "highpass", frequency: Math.min(4750, hzLimit), Q: -3 });
  metal.connect(bright);
  for (const frequency of [211, 317, 409, 533, 647, 839]) {
    const plate = new OscillatorNode(ctx, { type: "square", frequency });
    plate.connect(metal);
    plate.start();
  }
  let openHat;

  function drum(event, time) {
    const { voice, velocity } = event;
    const hat = voice === "Hat" || voice === "Shaker" || voice === "Open hat";
    const pan = event.fill ? event.pan : hat ? 0.24 : -0.105;
    const out = voice === "Kick" ? input : new GainNode(ctx);
    if (out !== input) out.connect(new StereoPannerNode(ctx, { pan })).connect(hat ? hats : drums);
    const pitch = 0.975 + 0.05 * random();
    const hit = velocity * (0.95 + 0.1 * random());

    function mode(hz, gain, length, bend = 1, offset = 0) {
      const start = time + offset;
      const osc = new OscillatorNode(ctx);
      osc.frequency.setValueAtTime(hz * pitch * bend, start);
      osc.frequency.exponentialRampToValueAtTime(hz * pitch, start + Math.min(length / 2, 0.035));
      return play(osc, out, start, hit * gain, 0.0017, length);
    }

    if (voice === "Kick") {
      // Short beater, shell and a round skin tone. Leave room for the bass.
      noiseBurst(out, time, 1300 + hit * 800, 0.82, 0.112 * hit ** 2, 0.001, 0.042);
      mode(109, 0.127, 0.174, 1.58);
      mode(176, 0.052, 0.105, 1.35);
      // The sub fills in just behind each kick, including high pickups.
      lowEnd.gain.setValueAtTime(1, time);
      lowEnd.gain.linearRampToValueAtTime(1 - 0.56 * hit, time + 0.008);
      lowEnd.gain.linearRampToValueAtTime(1, time + 0.146);
      duck.gain.setValueAtTime(1, time);
      duck.gain.linearRampToValueAtTime(1 - 0.19 * hit, time + 0.014);
      duck.gain.exponentialRampToValueAtTime(1, time + 0.21);
      const kick = new OscillatorNode(ctx);
      kick.frequency.setValueAtTime(161 + 28 * hit, time);
      kick.frequency.exponentialRampToValueAtTime(86 * pitch, time + 0.016);
      kick.frequency.exponentialRampToValueAtTime(58 * pitch, time + 0.069);
      kick.frequency.exponentialRampToValueAtTime(51 * pitch, time + 0.28);
      return play(kick, out, time, 0.34 * hit, 0.0019, 0.093, 0.32, 0.28);
    }

    if (hat) {
      // The stick and the moving metal have different spectra and lifetimes.
      const shaker = voice === "Shaker";
      const open = voice === "Open hat";
      const length = (open ? 0.48 : shaker ? 0.19 : 0.114) * (0.85 + random() * 0.3);
      const attack = shaker ? 0.014 : 0.002;
      const strike = noiseBurst(out, time, 6450 * pitch, 1.27, (shaker ? 0.096 : 0.079) * hit, attack, length);
      noiseBurst(out, time + 0.009, 9130 * pitch, 1.88, 0.043 * hit, 0.01, Math.min(1.22 * length, 0.51));
      if (!shaker) {
        if (openHat) {
          openHat.setValueAtTime(1, time);
          openHat.linearRampToValueAtTime(0, time + 0.008);
          openHat = null;
        }
        if (open) openHat = out.gain;
        const ring = new GainNode(ctx, { gain: 0 });
        bright.connect(ring).connect(out);
        envelope(ring.gain, time, 0.082 * hit, 0.0017, length);
        strike.onended = () => bright.disconnect(ring);
      }
    } else if (voice === "Conga") {
      mode(189, 0.112, 0.29, 1.23);
      mode(314, 0.056, 0.17, 1.13);
      noiseBurst(out, time, 1740, 1.2, hit * 0.123, 0.001, 0.068);
    } else if (voice === "Clap") {
      mode(201, 0.112, 0.18, 1.17);
      for (const offset of [0, 0.009, 0.021]) {
        noiseBurst(out, time + offset, 1520 * pitch, 1.13, 0.307 * hit, 0.001, 0.049);
      }
      noiseBurst(out, time + 0.019, 2840, 0.93, 0.182 * hit, 0.003, 0.35);
    } else if (voice === "Rim") {
      mode(436, 0.072, 0.089, 1.06);
      mode(723, 0.049, 0.066, 1.03);
      mode(1379, 0.036, 0.06, 1, 0.002);
      noiseBurst(out, time, 2350, 0.91, 0.21 * hit, 0.001, 0.092);
      noiseBurst(out, time + 0.006, 1370, 1.4, 0.084 * hit, 0.004, 0.209);
    } else {
      const brush = voice === "Brush";
      mode(183, brush ? 0.07 : 0.126, 0.23, 1.19);
      // Several wire contacts follow the drum head instead of fading
      // all the noise together from a single peak.
      for (const delay of [0.018, 0.041, 0.078]) {
        const gain = 0.105 * hit * Math.exp(-delay * 14);
        noiseBurst(out, time + delay, 2650 + 1300 * random(), 1.35, gain, 0.003, 0.114);
      }
      mode(294, 0.051, 0.13, 1.1);
      mode(411, 0.028, 0.1, 1.08);
      noiseBurst(out, time, 1840 * pitch, 0.85, hit * (brush ? 0.14 : 0.31), brush ? 0.012 : 0.002, 0.21);
      noiseBurst(out, time + 0.005, 3980 * pitch, 1.08, hit * 0.135, 0.006, brush ? 0.45 : 0.28);
      noiseBurst(out, time + 0.019, 990, 1.27, hit * 0.076, brush ? 0.035 : 0.003, 0.31);
    }
  }

  function schedule(bar, start) {
    let downbeat;
    if (bar.automation) automate(bar.automation, start);
    for (const event of bar.events) {
      const time = start + event.time * beat;
      if (event.note !== undefined) pitched(event, time);
      else {
        const source = drum(event, time);
        if (event.voice === "Kick" && !downbeat) downbeat = source;
      }
    }
    return downbeat;
  }
  return { schedule, volume };
}

// Use the audio clock, including in background
// tabs. Each completed downbeat queues another bar about ten seconds ahead.
function startMix(ctx, level, music = compose()) {
  const beat = 60 / 74;
  const studio = createStudio(ctx, beat, Math.random);
  const meter = new AnalyserNode(ctx, { fftSize: 1024, smoothingTimeConstant: 0.78 });
  studio.volume.connect(meter);
  const start = ctx.currentTime + 0.06;
  const queue = [];
  let next = start;
  let stopped = false;
  studio.volume.gain.setValueAtTime(level, ctx.currentTime);

  function fill() {
    if (stopped) return;
    const now = ctx.currentTime;
    while (queue.length > 1 && queue[1].time <= now) queue.shift();
    if (next < now) next = now + 0.04;
    while (next < now + 12 * beat) {
      const bar = music.next().value;
      queue.push({ time: next, track: bar.track, keys: bar.keys, lead: bar.lead });
      studio.schedule(bar, next).onended = fill;
      next += 4 * beat;
    }
  }
  fill();

  return {
    meter,
    current() {
      return queue.findLast(item => item.time <= ctx.currentTime) ?? queue[0];
    },
    setVolume(value) {
      smooth(studio.volume.gain, value, ctx.currentTime);
    },
    stop() {
      stopped = true;
      smooth(studio.volume.gain, 0, ctx.currentTime);
      setTimeout(() => ctx.close(), 80);
    },
  };
}
