"use strict";

function check(condition, message) {
  if (!condition) throw new Error(message);
}

function seeded() {
  let seed = 83;
  return () => (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 2 ** 32;
}

function checkMix() {
  const mix = compose(seeded());
  const songs = new Set();
  let last;
  let bars = 0;
  let blended = 0;
  let changes = 0;
  let signature = [];
  const textures = new Set();
  const rhythms = new Set();
  for (let i = 0; i < 10000; i++) {
    const bar = mix.next().value;
    const { events, keys, lead, bridge } = bar;
    if (last && last.bridge && !bridge) {
      check(blended === 8 && changes === 1, "Expected one handoff over eight bars");
      check([56, 64, 72].includes(bars), "Unexpected song length");
      check(textures.size >= 3 && rhythms.size >= 3, "Insufficient section contrast");
      textures.clear();
      rhythms.clear();
      const id = signature.join();
      check(!songs.has(id), "Repeated the same composition");
      songs.add(id);
      bars = blended = changes = 0;
      signature = [];
    }
    if (last && bar.track !== last.track) {
      check(bridge && blended === 4 && lead !== last.lead && keys !== last.keys, "Incorrect instrument change");
      changes++;
    }
    bars++;
    blended += Number(bridge);
    const kicks = events.filter(e => e.voice === "Kick");
    check(kicks[0].time < 0.1, "Missing downbeat");
    check(kicks.every((e, j) => j === 0 || e.time - kicks[j - 1].time > 0.15), "Colliding kick hits");
    check(events.filter(e => e.note < 48 && e.time < 0.1).length === 1, "Missing or doubled bass");
    check(new Set(bar.notes.map(n => n % 12)).size === 4, "Invalid chord voicing");
    const backing = events.filter(e => e.voice === keys);
    check(backing.length > 0 && backing.every(e => bar.notes.includes(e.note)), "Missing backing part");
    if (bars <= 8) check(!events.some(e => e.voice.includes("piano")), "Piano in opening groove");
    textures.add(keys);
    rhythms.add(events.filter(e => e.voice === "Kick").map(e => Math.round(e.time * 4)).join());
    signature.push(keys, ...bar.notes);
    for (const e of events) {
      check(e.time >= 0 && e.time < 4 && e.velocity > 0 && e.velocity <= 1, "Invalid timing or gain");
      if (e.note !== undefined) check(e.note >= 26 && e.note <= 72 && e.length > 0, "Note out of range");
    }
    last = bar;
  }
  check(songs.size > 130, "Mix did not progress");
}

// Keep the hook identifiable without copying the same rhythm into every
// four-bar phrase, even when the backing instrument changes.
function checkPhrasing() {
  const stream = compose(seeded());
  const hooks = new Set();
  const drums = new Set();
  const bass = new Set();
  for (let phrase = 0; phrase < 8; phrase++) {
    const bars = Array.from({ length: 4 }, () => stream.next().value);
    const pattern = keep => bars.map(bar => bar.events.filter(e => keep(e, bar))
      .map(e => Math.round(e.time * 4)).join(",")).join("|");
    hooks.add(pattern((e, bar) => e.voice === bar.lead));
    drums.add(pattern(e => e.voice === "Kick"));
    bass.add(pattern(e => ["Sub", "Finger bass", "Upright"].includes(e.voice)));
  }
  check(hooks.size >= 4, "Lead repeats one rhythm across sections");
  check(drums.size >= 4 && bass.size >= 4, "Rhythm section repeats every two bars");
}

// A second instrument answers in a gap at the end of a four-bar line.
function checkFills() {
  const stream = compose(seeded());
  const voices = new Set();
  const shapes = new Set();
  let count = 0;
  let last = -8;
  for (let i = 0; i < 1024; i++) {
    const bar = stream.next().value;
    const notes = bar.events.filter(e => e.fill);
    if (!notes.length) continue;
    count++;
    check(i % 4 === 3 && i - last >= 4 && !bar.bridge, "Fill crowds a phrase or transition");
    check(!bar.events.some(e => e.voice === bar.lead), "Fill overlaps lead");
    check(notes.length >= 2 && notes.length <= 3, "Unexpected fill density");
    check(notes.every(e => e.voice === notes[0].voice && e.velocity <= 0.6), "Fill too prominent");
    for (const e of notes) {
      check(e.time >= 2 && e.time + (e.length ?? 0) < 4, "Fill spills into downbeat");
      if (e.note !== undefined) check(bar.notes.includes(e.note), "Fill outside the chord");
      check(!bar.events.some(other => other !== e && other.voice === e.voice &&
        Math.abs(other.time - e.time) < 0.1), "Fill doubles a hit");
    }
    voices.add(notes[0].voice);
    shapes.add(notes.map(e => Math.round(e.time * 4)).join());
    last = i;
  }
  check(count >= 65 && count <= 125, "Fills should be occasional");
  check(voices.size >= 4 && shapes.size >= 4, "Fills lack instrumental or rhythmic variety");
}

async function checkBass() {
  const ctx = new OfflineAudioContext(2, 24000, 48000);
  const studio = createStudio(ctx, 60 / 74, seeded());
  studio.schedule({ events: [{ voice: "Finger bass", note: 50, velocity: 1, time: 0, length: 0.42, pan: 0 }] }, 0);
  const buffer = await ctx.startRendering();
  const left = buffer.getChannelData(0);
  const right = buffer.getChannelData(1);
  check(left.some(x => x > 0.04) && left.every((x, i) => x === right[i]), "High bass pickup left the mono bass bus");
}

async function checkControls() {
  const rate = 48000;
  const ctx = new OfflineAudioContext(2, rate, rate);
  const constant = new ConstantSourceNode(ctx);
  const channels = new ChannelMergerNode(ctx, { numberOfInputs: 2 });
  channels.connect(ctx.destination);
  constant.start();
  for (let i = 0; i < 8; i++) {
    const amp = new GainNode(ctx, { gain: 0 });
    constant.connect(amp).connect(channels, 0, 0);
    envelope(amp.gain, i * 0.03, i % 2 ? 0.4 : 1, 0.0015, 0.2);
  }
  const level = new GainNode(ctx, { gain: 0 });
  constant.connect(level).connect(channels, 0, 1);
  smooth(level.gain, 1, 0);
  const buffer = await ctx.startRendering();
  const hits = buffer.getChannelData(0);
  for (let i = 1; i < hits.length; i++) check(Math.abs(hits[i] - hits[i - 1]) < 0.05, "Envelope click");
  const settled = buffer.getChannelData(1).findIndex(v => v >= 0.99);
  check(Math.abs(settled - 0.03 * rate) <= 128, "Volume smoothing time");
}

async function checkMaster() {
  const rate = 48000;
  const ctx = new OfflineAudioContext(1, rate, rate);
  const master = createMaster(ctx);
  const sine = new OscillatorNode(ctx, { frequency: 1000 });
  sine.connect(new GainNode(ctx, { gain: 2 })).connect(master.input);
  sine.start();
  const data = (await ctx.startRendering()).getChannelData(0);
  check(data.some(x => x > 0.7) && data.every(x => Math.abs(x) < 0.9), "Master overload");
}

async function checkTransition(rate) {
  const beat = 60 / 74;
  const random = seeded();
  const mix = compose(random);
  const samples = Math.ceil(4 * beat * rate);
  const ctx = new OfflineAudioContext(2, 10 * samples, rate);
  const studio = createStudio(ctx, beat, random);
  let last;
  let bar = mix.next().value;
  while (!bar.bridge) {
    last = bar;
    bar = mix.next().value;
  }
  studio.schedule(last, 0);
  for (let i = 1; i < 10; i++) {
    studio.schedule(bar, i * 4 * beat);
    bar = mix.next().value;
  }
  const audio = await ctx.startRendering();
  for (const channel of [0, 1]) {
    const data = audio.getChannelData(channel);
    check(data.every(x => Math.abs(x) < 0.9), "Clipped or nonfinite output");
    // Natural rests can be very quiet at the ends of the plucked notes.
    // Look for gaps over half a beat, including across bar lines.
    const windowSize = Math.floor(rate * beat / 2);
    for (let start = 0; start + windowSize <= data.length; start += windowSize) {
      check(data.subarray(start, start + windowSize).some(x => Math.abs(x) > 0.003), "Silent half-beat");
    }
    const levels = [];
    for (let i = 0; i < 10; i++) {
      const slice = data.subarray(i * samples, (i + 1) * samples);
      const rms = Math.sqrt(slice.reduce((sum, x) => sum + x * x, 0) / samples);
      check(rms > 0.04 && rms < 0.2, "Unexpected output level");
      levels.push(rms);
    }
    check(Math.max(...levels) / Math.min(...levels) < 1.6, "Volume jump in transition");
  }
}

// A harder strike should change the tone, even after matching levels.
async function checkTouch() {
  const rate = 48000;
  async function strike(voice, velocity, variation = 0) {
    const ctx = new OfflineAudioContext(1, 0.25 * rate, rate);
    const random = seeded();
    if (variation) random();
    const studio = createStudio(ctx, 1, random);
    studio.schedule({ events: [{ voice, note: 57, velocity, time: 0, length: 1, pan: 0 }] }, 0);
    return (await ctx.startRendering()).getChannelData(0);
  }

  function brightness(data) {
    let power = 0;
    let difference = 0;
    for (let i = 1; i < data.length; i++) {
      power += data[i] ** 2;
      difference += (data[i] - data[i - 1]) ** 2;
    }
    return Math.sqrt(difference / power);
  }

  for (const voice of ["Electric piano", "Felt piano", "Nylon guitar"]) {
    const quiet = await strike(voice, 0.35);
    const strong = await strike(voice, 0.9);
    check(brightness(strong) > brightness(quiet) * 1.08, voice + " lacks a dynamic attack");
    const repeat = await strike(voice, 0.9);
    const alternate = await strike(voice, 0.9, 1);
    let signal = 0;
    let delta = 0;
    for (let i = 0; i < rate * 0.1; i++) {
      // Native graph summation order can differ at float precision.
      check(Math.abs(strong[i] - repeat[i]) < 1e-6, "Same seed changed " + voice);
      signal += strong[i] ** 2;
      delta += (strong[i] - alternate[i]) ** 2;
    }
    check(delta > 0.0001 * signal, "Identical strikes on " + voice);
  }
}

// Measure the fundamental with a Hann window and refine the spectral peak.
function pitchError(data, rate, hz) {
  const power = frequency => {
    const w = 2 * Math.PI * frequency / rate;
    let re = 0;
    let im = 0;
    for (let i = 0; i < data.length; i++) {
      const x = data[i] * (1 - Math.cos(2 * Math.PI * i / data.length));
      re += x * Math.cos(w * i);
      im += x * Math.sin(w * i);
    }
    return Math.log(re ** 2 + im ** 2);
  };
  const step = 0.5;
  const a = power(hz - step), b = power(hz), c = power(hz + step);
  const peak = hz + step * 0.5 * (a - c) / (a - 2 * b + c);
  return 1200 * Math.log2(peak / hz);
}

function checkStrings(rate) {
  const ctx = new OfflineAudioContext(1, 1, rate);
  for (const hz of [55, 110, 146.83, 220, 293.66, 440, 880, 1760, 2000]) {
    for (const voice of ["Felt piano", "Nylon guitar"]) {
      const render = () => stringNote(ctx, voice, hz, 0.5, 0.7, seeded()).getChannelData(0);
      const data = render();
      const repeat = render();
      check(data.every((x, i) => x === repeat[i]), "String excitation changed with the same seed");
      const cents = pitchError(data, rate, hz);
      check(Math.abs(cents) < 3, voice + " out of tune at " + hz + " Hz by " + cents + " cents");
    }
  }

  // The hammer dies away more quickly than the ringing strings.
  const piano = stringNote(ctx, "Felt piano", 220, 3.1, 0.7, seeded()).getChannelData(0);
  function energy(data, start, seconds) {
    return data.subarray(rate * start, rate * (start + seconds)).reduce((sum, x) => sum + x * x, 0);
  }
  const db = t => 10 * Math.log10(energy(piano, t, 0.1));
  check((db(1) - db(3)) / 2 < 0.5 * (db(0.1) - db(0.5)) / 0.4, "Missing piano decay stages");

  for (const hz of [110, 3520]) {
    for (const loss of [0.6, 3.6]) {
      for (const decay of [0.05, 60]) {
        const tuning = stringTuning(rate, hz, decay, loss, 1);
        const { k, tune, bend, feedback } = tuning;
        check(Math.abs(tune) < 1 && Math.abs(bend) < 1, "Unstable tuning filter");
        for (let i = 0; i < 4096; i++) {
          const w = Math.PI * i / 4095;
          const gain = feedback * k / Math.hypot(1 - (1 - k) * Math.cos(w), (1 - k) * Math.sin(w));
          check(gain <= 1 + 1e-12, "Active string loop");
        }
        const samples = new Float32Array(rate * 5);
        ringString(samples, exciteString(rate, hz, 0.7, 0.2, false, seeded()), tuning);
        check(samples.every(Number.isFinite) && energy(samples, 4, 1) < energy(samples, 0, 1), "Unstable string");
      }
    }
  }
}

async function run() {
  checkPhrasing();
  checkFills();
  await checkBass();
  checkMix();
  await checkTouch();
  checkStrings(44100);
  checkStrings(48000);
  await checkControls();
  await checkMaster();
  await checkTransition(44100);
  await checkTransition(48000);
}

const result = document.querySelector("#result");
run().then(() => { result.textContent = "Passed"; })
  .catch(error => { result.textContent = "Failed: " + error.stack; });
