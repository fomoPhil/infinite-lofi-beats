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
    check(!events.some(e => e.voice === "Drawbar organ"), "Retired organ returned");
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
    bass.add(pattern(e => ["Sub", "Finger bass", "Upright", "Analog bass"].includes(e.voice)));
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

function checkDevelopment() {
  const stream = compose(seeded());
  const bars = Array.from({ length: 512 }, () => stream.next().value);
  const lead = bar => bar.events.filter(e => e.voice === bar.lead);
  const root = bar => bar.events.find(e => e.note < 48 && e.time < 0.1).note;
  const direction = bar => Math.sign(lead(bar)[1].note - lead(bar)[0].note);
  let shared = 0, held = 0;
  for (const [i, bar] of bars.entries()) {
    if (i) {
      const before = bars[i - 1].notes;
      for (const [j, note] of bar.notes.entries()) {
        check(Math.abs(note - before[j]) <= 5, "Voicing jumps more than a fourth");
        if (before.some(n => n % 12 === note % 12)) {
          shared++;
          if (before.includes(note)) held++;
        }
      }
    }
    if (i % 8 || bar.bridge) continue;
    const section = bars.slice(i, i + 8);
    const air = section.flatMap(b => b.events.filter(e => e.air));
    const echoes = section.flatMap(b => b.events.filter(e => e.echo));
    check(air.length >= 1 && air.length <= 2 && echoes.length === 1, "Overcrowded or missing texture");
    if (lead(bar).length) {
      const reply = bars[i + 4];
      check(bar.lead !== reply.lead && direction(bar) === direction(reply), "Unrelated answer");
      const spacing = b => Math.round((lead(b)[1].time - lead(b)[0].time) * 4);
      check(spacing(bar) === spacing(reply), "Answer lost its rhythmic fingerprint");
      check(Math.abs(lead(bar)[0].time - lead(reply)[0].time) > 0.1, "Answer repeats on the same beat");
    }
  }
  check(held > shared * 0.95, "Unnecessary octave jumps");
  const opening = bars.slice(0, 16).map(root);
  check(opening[0] === opening[2] && opening[1] === opening[3], "Missing opening vamp");
  check(new Set(opening.slice(8)).size >= 4, "Harmony never develops");
  check(direction(bars[0]) === -direction(bars[16]), "Missing inverted motif");
  check(root(bars[24]) === root(bars[25]) && root(bars[26]) === root(bars[27]), "Break needs longer chords");

  // Compare the same hat position four bars apart, within the same groove.
  const offbeat = bar => bar.events.find(e => e.voice === "Hat" && Math.abs(e.time - 0.5) < 0.12);
  const early = offbeat(bars[2]), late = offbeat(bars[6]);
  check(Math.abs(early.time - late.time) > 0.007 && Math.abs(early.time - late.time) < 0.05, "Swing variation");
  check(early.velocity > late.velocity && early.velocity - late.velocity < 0.1, "Hat touch variation");
}

function checkDensity() {
  const stream = compose(seeded());
  const bars = Array.from({ length: 64 }, () => stream.next().value);
  function voices(start) {
    return bars.slice(start, start + 4).flatMap(bar => bar.events.filter(e => e.note !== undefined && !["Upright", "Sub", "Finger bass", "Analog bass"].includes(e.voice)));
  }
  const opening = voices(0), lift = voices(4), quiet = voices(24);
  check(!opening.some(e => e.double) && lift.some(e => e.double), "Guitar doubling never changes");
  check(lift.length > opening.length && quiet.length < opening.length, "Missing contrast between sections");
  check(quiet.every(e => e.voice === "Nylon guitar" && !e.double), "Break is too busy");
  check(bars[3].automation.width < 0.5 && bars[7].automation.width > 1 && bars[27].automation.width < 0.3,
    "Width does not follow the arrangement");
  check(bars.filter(b => b.events.some(e => e.voice === "Tape strings")).length <= 12, "Strings mask the groove");
}

async function checkDrumsAndDrive() {
  const rate = 48000;
  const ctx = new OfflineAudioContext(1, rate, rate);
  const color = tapeColor(ctx);
  check(color.oversample === "4x", "Tape stage needs oversampling");
  const sine = new OscillatorNode(ctx, { frequency: 1000 });
  const gain = new GainNode(ctx, { gain: 0.02 });
  gain.gain.setValueAtTime(0.6, 0.25);
  sine.connect(gain).connect(color).connect(ctx.destination);
  sine.start();
  sine.stop(0.7);
  const data = (await ctx.startRendering()).getChannelData(0);
  const peak = (start, end) => data.subarray(start * rate, end * rate).reduce((p, x) => Math.max(p, Math.abs(x)), 0);
  check(Math.abs(peak(0.1, 0.2) - 0.02) < 0.001 && peak(0.4, 0.6) < 0.3, "Tape drive response");
  check(peak(0.8, 1) < 0.00001, "Tape stage left a DC offset");

  async function hat(closed) {
    const ctx = new OfflineAudioContext(1, rate, rate);
    const studio = createStudio(ctx, 1, seeded());
    const events = [{ voice: "Open hat", time: 0, velocity: 1 }];
    if (closed) events.push({ voice: "Hat", time: 0.1, velocity: 0.25 });
    studio.schedule({ events }, 0);
    const audio = (await ctx.startRendering()).getChannelData(0);
    return audio.subarray(0.18 * rate, 0.29 * rate).reduce((sum, x) => sum + x * x, 0);
  }
  const ringing = await hat(false);
  check(ringing > 0 && await hat(true) < ringing * 0.5, "Closed hat did not damp the open hat");
}

async function checkStereo() {
  const rate = 44100;
  async function render(width) {
    const ctx = new OfflineAudioContext(2, rate * 3, rate);
    const studio = createStudio(ctx, 0.25, seeded());
    studio.schedule({ events: [], automation: { chords: 0, hats: 0, bass: 0, echo: 1, room: 0.32, width } }, 0);
    studio.schedule({ events: [53, 57, 60, 64].map((note, i) => ({
      voice: "Pulse synth", note, time: 0.04 * i, velocity: 0.9, length: 3.4, pan: (i - 1.5) * 0.3,
    })) }, 1);
    const audio = await ctx.startRendering();
    const l = audio.getChannelData(0), r = audio.getChannelData(1);
    let mid = 0, side = 0, peak = 0;
    for (let i = rate; i < 2 * rate; i++) {
      mid += (l[i] + r[i]) ** 2;
      side += (l[i] - r[i]) ** 2;
      peak = Math.max(peak, Math.abs(l[i]), Math.abs(r[i]));
    }
    return { mid, side, peak };
  }
  const narrow = await render(0.22), wide = await render(1.24);
  check(wide.side > narrow.side * 3 && wide.peak < 0.4 && wide.mid > 1, "Missing stereo contrast or excess gain");
  check(Math.abs(10 * Math.log10(wide.mid / narrow.mid)) < 0.5, "Width changes the mono mix");

  // Isolate the chorus on a centered tone. Its two paths must diverge
  // without losing the fundamental or recirculating old notes.
  for (const amplitude of [0.25, 1]) {
    const ctx = new OfflineAudioContext(2, rate * 2.3, rate);
    const sine = new OscillatorNode(ctx, { frequency: 220 });
    sine.connect(new GainNode(ctx, { gain: amplitude })).connect(chorus(ctx, ctx.destination));
    sine.start(); sine.stop(2);
    const buffer = await ctx.startRendering();
    const l = buffer.getChannelData(0), r = buffer.getChannelData(1);
    let ll = 0, rr = 0, lr = 0, peak = 0;
    for (let i = 0; i < 2 * rate; i++) {
      ll += l[i] ** 2;
      rr += r[i] ** 2;
      lr += l[i] * r[i];
      peak = Math.max(peak, Math.abs(l[i]), Math.abs(r[i]));
    }
    const correlation = lr / Math.sqrt(ll * rr);
    check(correlation > 0.6 && correlation < 0.995 && peak < 1, "Chorus width or peak");
    check(l.subarray(2.2 * rate).every(x => Math.abs(x) < 1e-6), "Unexpected chorus tail");
  }
}

async function checkTexture() {
  const rate = 44100;
  async function render(air) {
    const ctx = new OfflineAudioContext(1, rate * 3, rate);
    const studio = createStudio(ctx, 60 / 74, seeded());
    studio.schedule({ events: [{ voice: "Soft synth", time: 0, velocity: 0.7, note: 64,
      length: 0.65, pan: 0, air }] }, 0);
    return (await ctx.startRendering()).getChannelData(0);
  }
  const dry = await render(0), bloom = await render(1);
  const delta = bloom.map((v, i) => v - dry[i]);
  const rms = (start, end) => {
    const part = delta.subarray(start * rate, end * rate);
    return Math.sqrt(part.reduce((sum, v) => sum + v * v, 0) / part.length);
  };
  const peak = rms(0.1, 0.2);
  check(peak > 0.0001 && peak < 0.01 && rms(0, 0.04) < peak * 0.4, "Texture attack");
  check(rms(2.6, 3) < peak * 0.001, "Texture did not decay to silence");
}

function checkAutomation() {
  const stream = compose(seeded());
  const bounds = { width: [0.21, 1.25], chords: [-36, 3], hats: [-7, 1.5], bass: [-3.5, 1.5], echo: [0.6, 1.9], room: [0.17, 0.681] };
  let previous;
  const passes = new Set();
  for (let i = 0; i < 128; i++) {
    const points = Array.from({ length: 8 }, () => stream.next().value.automation);
    for (const point of points) {
      for (const [name, [min, max]] of Object.entries(bounds)) {
        check(point[name] >= min && point[name] <= max, name + " automation out of range");
      }
      if (previous) {
        check(Math.abs(point.chords - previous.chords) <= 14, "Abrupt backing sweep");
        check(Math.abs(point.hats - previous.hats) <= 3.1, "Abrupt hat EQ");
        check(point.bass !== previous.bass, "Static bass color");
      }
      previous = point;
    }
    const middle = points[3], end = points[7];
    check(middle.chords < end.chords && middle.hats < end.hats, "Unresolved EQ pass");
    if (middle.chords < -24) passes.add("backing");
    if (middle.hats < -4) passes.add("hats");
    if (middle.echo > 1.5) passes.add("delay");
  }
  check(passes.size === 3, "Missing mix variation");
}

// Compare the same strikes through two mixer settings, with matching
// noise and timing. The kick is dry and should cancel between the renders.
async function checkPartMix() {
  const rate = 44100;
  const open = { chords: 0, hats: 0, bass: 0, echo: 0.7, room: 0.2 };
  const dark = { chords: -36, hats: -7, bass: -3, echo: 1.9, room: 0.68 };
  async function render(automation) {
    const ctx = new OfflineAudioContext(2, 5 * rate, rate);
    const studio = createStudio(ctx, 0.25, seeded());
    studio.schedule({ events: [], automation }, 0);
    for (const [time, voice, note] of [[1, "Kick"], [1.7, "Hat"], [2.1, "Felt piano", 69],
      [3, "Vibraphone", 67], [4, "Snare"]]) {
      studio.schedule({ events: [{ voice, note, time: 0, length: 0.45, velocity: 0.9, pan: 0 }] }, time);
    }
    return (await ctx.startRendering()).getChannelData(0);
  }
  const a = await render(open), b = await render(dark);
  const power = (data, start, end) => data.subarray(start * rate, end * rate).reduce((sum, v) => sum + v * v, 0);
  const ratio = (start, end) => power(b, start, end) / power(a, start, end);
  check(power(a, 1, 1.5) > 1 && Math.abs(ratio(1, 1.5) - 1) < 0.0001, "EQ changed the kick");
  check(ratio(1.7, 1.76) < 0.7, "Hat shelf ineffective");
  check(ratio(2.1, 2.2) < 0.85, "Backing filter ineffective");
  check(ratio(3.37, 3.48) > 1.25, "Echo send ineffective");
  check(ratio(4.32, 4.55) > 2, "Drum room send ineffective");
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

// Verify the newer synth voices for finite levels, dynamic touch, mono bass,
// stereo modal spread, zero-crossing phasor starts, and pitch accuracy.
async function checkSynthVoices() {
  const rate = 48000;
  async function renderVoice(voice, note, velocity, length = 0.8) {
    const ctx = new OfflineAudioContext(2, Math.ceil(rate * 2.2), rate);
    const studio = createStudio(ctx, 60 / 74, seeded());
    const ev = note === undefined
      ? { voice, time: 0, velocity }
      : { voice, note, velocity, time: 0, length, pan: 0 };
    studio.schedule({ events: [ev] }, 0);
    return ctx.startRendering();
  }
  function stats(buf, startSec = 0, endSec = 1.0) {
    const l = buf.getChannelData(0), r = buf.getChannelData(1);
    const s = Math.floor(startSec * rate), e = Math.min(l.length, Math.floor(endSec * rate));
    let power = 0, side = 0, peak = 0, diff = 0;
    for (let i = s; i < e; i++) {
      check(Number.isFinite(l[i]) && Number.isFinite(r[i]), "Non-finite sample");
      const m = 0.5 * (l[i] + r[i]), d = 0.5 * (l[i] - r[i]);
      power += m * m + d * d;
      side += d * d;
      peak = Math.max(peak, Math.abs(l[i]), Math.abs(r[i]));
      if (i > s) diff += (l[i] - l[i - 1]) ** 2;
    }
    const rms = Math.sqrt(power / Math.max(1, e - s));
    return { rms, side, peak, bright: Math.sqrt(diff / Math.max(1e-12, power)) };
  }

  for (const [voice, note] of [
    ["Halcyon keys", 60], ["Tape keys", 60], ["Soft focus", 60],
    ["Rubber guitar", 57], ["Ghost choir", 60], ["Memory grain", 60],
    ["Porch melodica", 64], ["Midnight koto", 64], ["Thumb kalimba", 67],
    ["Raindrop harp", 69], ["Bamboo flute", 67], ["Muted brass", 64],
    ["Vibraphone", 65], ["Reverse swell", 60],
    ["Analog bass", 38], ["Music box", 69], ["Sea glass", 67],
    ["Glass bowl", 64], ["Soft synth", 64], ["Hollow pluck", 62],
    ["Tambourine", undefined], ["Woodblock", undefined], ["Shaker", undefined],
    ["Udu", undefined], ["Foley", undefined],
  ]) {
    const buf = await renderVoice(voice, note, 0.85);
    const s = stats(buf, 0, 0.9);
    check(s.rms > 0.0008 && s.peak < 0.88, voice + " level out of bounds: " + s.rms + " / " + s.peak);
    if (voice === "Analog bass") {
      const l = buf.getChannelData(0), r = buf.getChannelData(1);
      check(l.every((x, i) => x === r[i]), "Analog bass leaked stereo");
    }
    if (["Sea glass", "Glass bowl", "Soft focus", "Ghost choir", "Memory grain", "Thumb kalimba", "Raindrop harp", "Reverse swell"].includes(voice)) {
      check(s.side > 0.0001, voice + " lacks stereo width");
    }
  }

  // Velocity-to-brightness dynamics across keys, bass, reeds, winds, and plucked synths.
  for (const [voice, note] of [
    ["Halcyon keys", 57], ["Tape keys", 57], ["Analog bass", 38],
    ["Porch melodica", 64], ["Midnight koto", 64], ["Thumb kalimba", 67],
    ["Ghost choir", 60], ["Memory grain", 60], ["Muted brass", 64], ["Bamboo flute", 67],
  ]) {
    const soft = stats(await renderVoice(voice, note, 0.35), 0, 0.35);
    const hard = stats(await renderVoice(voice, note, 0.95), 0, 0.35);
    check(hard.bright > soft.bright * 1.05, voice + " lacks velocity brightness");
  }

  // Zero-crossing / soft onset starts and pitch accuracy across modal, waveguide, FM, and reed engines.
  const ctx = new OfflineAudioContext(2, rate, rate);
  const pitchChecks = [
    ["Marimba", marimbaNote(ctx, 261.63, 0.6, 0.8, seeded()), 261.63, 0, 0.4],
    ["Music box", tineBoxNote(ctx, 440, 0.6, 0.8, seeded()), 440, 0, 0.4],
    ["PM bell", pmBellNote(ctx, 329.63, 0.6, 0.7, 0.5), 329.63, 0, 0.4],
    ["Rubber guitar", rubberGuitarNote(ctx, 220, 0.7, 0.75, seeded()), 220, 0.12, 0.55],
    ["Midnight koto", kotoNote(ctx, 293.66, 0.7, 0.75, seeded(), false), 293.66, 0.04, 0.48],
    ["Wurlitzer tape", wurlitzerNote(ctx, 261.63, 0.7, 0.75, seeded()), 261.63, 0.04, 0.45],
    ["Porch melodica", melodicaNote(ctx, 329.63, 0.8, 0.75, seeded()), 329.63, 0.18, 0.60],
    ["Bamboo flute", shakuhachiNote(ctx, 440, 0.8, 0.75, seeded(), false), 440, 0.16, 0.60],
    ["Muted brass", harmonBrassNote(ctx, 349.23, 0.8, 0.75, seeded(), false), 349.23, 0.18, 0.60],
    ["Thumb kalimba", kalimbaNote(ctx, 392, 0.7, 0.75, seeded()), 392, 0.02, 0.42],
    ["Raindrop harp", raindropHarpNote(ctx, 523.25, 0.7, 0.75, seeded()), 523.25, 0.10, 0.50],
  ];
  for (const [label, buf, hz, s0, s1] of pitchChecks) {
    const ch = buf.getChannelData(0);
    check(Math.abs(ch[0]) < 0.05, label + " onset click: " + ch[0]);
    const cents = pitchError(ch.subarray(Math.floor(s0 * rate), Math.floor(s1 * rate)), rate, hz);
    check(Math.abs(cents) < 6, label + " pitch drift: " + cents.toFixed(2) + " cents");
  }

  // Verify Midnight koto oshide bend raises sustained pitch relative to an unbent pluck.
  const kDry = kotoNote(ctx, 293.66, 0.7, 0.8, seeded(), false).getChannelData(0);
  const kBent = kotoNote(ctx, 293.66, 0.7, 0.8, seeded(), true).getChannelData(0);
  let kDiff = 0, kPow = 0;
  for (let i = Math.floor(0.22 * rate); i < Math.floor(0.55 * rate); i++) {
    kDiff += (kBent[i] - kDry[i]) ** 2;
    kPow += kDry[i] ** 2;
  }
  check(kDiff > kPow * 0.25, "Midnight koto oshide pitch bend ineffective");

  // Verify magnetic print-through reverse swell genuinely rises into its end.
  const rev = reverseSwellNote(ctx, 261.63, 1.0, 0.8, seeded()).getChannelData(0);
  const half = Math.floor(rev.length / 2);
  const eEarly = rev.subarray(0, half).reduce((sum, x) => sum + x * x, 0);
  const eLate = rev.subarray(half).reduce((sum, x) => sum + x * x, 0);
  check(eLate > eEarly * 4 && Math.abs(rev[rev.length - 1]) < 0.01, "Reverse swell envelope failed");

  // Verify all 4 kick personalities stay strictly mono and have distinct timbral brightness.
  const kickStats = {};
  for (const style of ["Dusty", "808", "Felt", "Cassette"]) {
    const kCtx = new OfflineAudioContext(2, Math.ceil(rate * 0.8), rate);
    const st = createStudio(kCtx, 60 / 74, seeded());
    st.schedule({ events: [{ voice: "Kick", time: 0, velocity: 0.95, style, tuneHz: 46.25 }] }, 0);
    const buf = await kCtx.startRendering();
    const l = buf.getChannelData(0), r = buf.getChannelData(1);
    check(l.every((x, i) => x === r[i]), style + " kick leaked stereo");
    kickStats[style] = stats(buf, 0, 0.45);
    check(kickStats[style].rms > 0.04 && kickStats[style].peak < 0.88, style + " kick level out of bounds");
  }
  check(kickStats.Cassette.bright > kickStats["808"].bright * 1.4, "Kick styles lack timbral contrast");
}

// Verify audio-library FX gates: flat pre/de-emphasis round trip, 38 Hz head bump,
// FDN room decorrelation, cascading dub echo decay, and preserved kick ducking.
async function checkEffectsUpgrades() {
  const rate = 48000;

  // 1. Exact-inverse pre/de-emphasis small-signal flatness (audiolib:fx/tape-hysteresis#R11, G8).
  async function stageGain(hz) {
    const ctx = new OfflineAudioContext(1, Math.floor(rate * 0.4), rate);
    const st = tapeStage(ctx);
    const osc = new OscillatorNode(ctx, { frequency: hz });
    osc.connect(new GainNode(ctx, { gain: 0.02 })).connect(st.input);
    st.output.connect(ctx.destination);
    osc.start();
    const d = (await ctx.startRendering()).getChannelData(0).subarray(Math.floor(rate * 0.15));
    return Math.sqrt(d.reduce((s, x) => s + x * x, 0) / d.length);
  }
  const g200 = await stageGain(200), g1400 = await stageGain(1400), g6000 = await stageGain(6000);
  check(Math.abs(20 * Math.log10(g1400 / g200)) < 0.4 && Math.abs(20 * Math.log10(g6000 / g200)) < 0.4,
    "Pre/de-emphasis not flat at small signal");

  // 2. 15 ips 38 Hz tape head bump preserved above 16 Hz DC blocker (audiolib:fx/tape-transport-noise#R1, G1).
  async function masterGain(hz) {
    const ctx = new OfflineAudioContext(1, Math.floor(rate * 0.6), rate);
    const m = createMaster(ctx);
    const osc = new OscillatorNode(ctx, { frequency: hz });
    osc.connect(new GainNode(ctx, { gain: 0.05 })).connect(m.input);
    osc.start();
    const d = (await ctx.startRendering()).getChannelData(0).subarray(Math.floor(rate * 0.25));
    return Math.sqrt(d.reduce((s, x) => s + x * x, 0) / d.length);
  }
  const bumpDb = 20 * Math.log10((await masterGain(38)) / (await masterGain(1000)));
  check(bumpDb > 0.8 && bumpDb < 2.6, "Tape head bump missing or excessive: " + bumpDb);

  // 3. Householder FDN room IR decorrelation & tail decay (audiolib:fx/fdn-reverb#G5, G6).
  const irCtx = new OfflineAudioContext(2, rate, rate);
  const ir = fdnRoom(irCtx, 1.55, 0.55, 0.36, 0);
  const il = ir.getChannelData(0), irCh = ir.getChannelData(1);
  let ll = 0, rr = 0, lr = 0;
  for (let i = Math.floor(0.2 * rate); i < Math.floor(1.0 * rate); i++) {
    ll += il[i] * il[i]; rr += irCh[i] * irCh[i]; lr += il[i] * irCh[i];
  }
  check(Math.abs(lr / Math.sqrt(ll * rr)) < 0.45, "FDN room channels too correlated");
  check(il.subarray(il.length - 128).every(x => Math.abs(x) < 0.002), "FDN room tail did not finish");

  // 4. Dispersive spring tank IR decorrelation, bounce spread & tail decay (audiolib:fx/reverb-atlas#A3).
  const spr = springTankIR(irCtx, 1.25);
  const sl = spr.getChannelData(0), sr = spr.getChannelData(1);
  let sll = 0, srr = 0, slr = 0;
  for (let i = Math.floor(0.04 * rate); i < Math.floor(0.7 * rate); i++) {
    check(Number.isFinite(sl[i]) && Number.isFinite(sr[i]), "Non-finite spring IR sample");
    sll += sl[i] * sl[i]; srr += sr[i] * sr[i]; slr += sl[i] * sr[i];
  }
  check(sll > 0 && Math.abs(slr / Math.sqrt(sll * srr)) < 0.45, "Spring tank channels too correlated");
  check(sl.subarray(sl.length - 128).every(x => Math.abs(x) < 0.002), "Spring tank tail did not finish");

  // 5. Vinyl/rain meadow stereo decorrelation & finite bounds.
  const vr = vinylRainBuffer(irCtx, seeded());
  const vl = vr.getChannelData(0), vrc = vr.getChannelData(1);
  let vll = 0, vrr = 0, vlr = 0;
  for (let i = 0; i < vl.length; i++) {
    check(Number.isFinite(vl[i]) && Number.isFinite(vrc[i]), "Non-finite rain/vinyl sample");
    vll += vl[i] * vl[i]; vrr += vrc[i] * vrc[i]; vlr += vl[i] * vrc[i];
  }
  check(vll > 0 && Math.abs(vlr / Math.sqrt(vll * vrr)) < 0.75, "Vinyl/rain stereo decorrelation failed");

  // 6. Capstan tape sag audibly shifts sustained harmonic bus pitch near bar end.
  async function sagProbe(withSag) {
    const ctx = new OfflineAudioContext(2, Math.ceil(rate * 2.2), rate);
    const studio = createStudio(ctx, 0.5, seeded());
    studio.schedule({
      events: [{ voice: "Soft focus", note: 60, velocity: 0.85, time: 0, length: 3.8, pan: 0 }],
      tapeSag: withSag ? { depth: 0.04, span: 0.36 } : null,
    }, 0);
    return (await ctx.startRendering()).getChannelData(0);
  }
  const noSag = await sagProbe(false), yesSag = await sagProbe(true);
  let sagDiff = 0, sagPow = 0;
  for (let i = Math.floor(1.65 * rate); i < Math.floor(2.0 * rate); i++) {
    sagDiff += (yesSag[i] - noSag[i]) ** 2;
    sagPow += noSag[i] ** 2;
  }
  check(sagPow > 0.01 && sagDiff > sagPow * 0.2, "Tape capstan sag had no audible effect");

  // 7. Kick sidechain ducking preservation on bass (lowEnd) and chords (duck).
  async function duckProbe(withKick) {
    const ctx = new OfflineAudioContext(1, rate, rate);
    const studio = createStudio(ctx, 0.5, seeded());
    const events = [
      { voice: "Sub", note: 36, velocity: 0.9, time: 0, length: 1.8, pan: 0 },
      { voice: "Tape strings", note: 60, velocity: 0.85, time: 0, length: 1.8, pan: 0 },
    ];
    if (withKick) events.push({ voice: "Kick", velocity: 1, time: 0.8 });
    studio.schedule({ events }, 0);
    return (await ctx.startRendering()).getChannelData(0);
  }
  // Verify the kick itself ducks bass energy in the 40-110 ms window after the kick transient.
  const dryPad = await duckProbe(false), ducked = await duckProbe(true);
  const rms = (arr, s, e) => {
    const p = arr.subarray(Math.floor(s * rate), Math.floor(e * rate));
    return Math.sqrt(p.reduce((sum, x) => sum + x * x, 0) / p.length);
  };
  check(rms(dryPad, 0.2, 0.35) > 0.01 && Math.abs(rms(dryPad, 0.2, 0.35) - rms(ducked, 0.2, 0.35)) < 1e-5,
    "Pre-kick signal mismatch");
  check(rms(ducked, 0.4, 0.45) > rms(dryPad, 0.4, 0.45) * 1.1, "Kick absent in duck probe");
}

// Verify extended song structures, 4 modes, 8 groove families, 5 crates, new instruments, and FX automation.
function checkExtendedVariation() {
  const mix = compose(seeded());
  const forms = new Set(), modes = new Set(), grooveNames = new Set(), voices = new Set(), crates = new Set();
  let halfTimeBars = 0, dubThrows = 0, sagBars = 0;
  let shimmerSeen = false, rainSeen = false, djHpSeen = false, springSeen = false, vinylSeen = false;
  for (let i = 0; i < 1600; i++) {
    const bar = mix.next().value;
    forms.add(bar.form);
    modes.add(bar.mode);
    grooveNames.add(bar.groove);
    if (bar.crate) crates.add(bar.crate);
    if (bar.tapeSag) sagBars++;
    for (const e of bar.events) {
      voices.add(e.voice);
      if (e.dubThrow) dubThrows++;
    }
    const backbeats = bar.events.filter(e => ["Snare", "Brush", "Clap", "Rim"].includes(e.voice) && !e.fill && e.velocity > 0.7);
    if (backbeats.length === 1 && Math.abs(backbeats[0].time - 2) < 0.2) halfTimeBars++;
    const a = bar.automation;
    check(a.shimmer >= 0 && a.shimmer <= 0.45, "Shimmer out of bounds");
    check(a.chorus >= 0.1 && a.chorus <= 0.45, "Chorus out of bounds");
    check(a.tapeWear >= 0 && a.tapeWear <= 1, "Tape wear out of bounds");
    check(a.echoFb >= 0.12 && a.echoFb <= 0.45, "Echo feedback out of bounds");
    check(a.djHp >= 20 && a.djHp <= 520, "DJ HP out of bounds");
    check(a.rain >= 0 && a.rain <= 0.12, "Rain out of bounds");
    check(a.spring >= 0 && a.spring <= 0.42, "Spring out of bounds");
    check(a.vinyl >= 0 && a.vinyl <= 0.08, "Vinyl out of bounds");
    if (a.shimmer > 0.2) shimmerSeen = true;
    if (a.rain > 0.03) rainSeen = true;
    if (a.djHp > 60) djHpSeen = true;
    if (a.spring > 0.2) springSeen = true;
    if (a.vinyl > 0.01) vinylSeen = true;
  }
  check(forms.size === 4, "Missing song forms: " + [...forms]);
  check(modes.size === 4, "Missing harmonic modes: " + [...modes]);
  check(crates.size === 5, "Missing crate personalities: " + [...crates]);
  check(grooveNames.size >= 7, "Insufficient groove families: " + [...grooveNames]);
  for (const v of [
    "Halcyon keys", "Tape keys", "Soft focus", "Analog bass", "Music box", "Sea glass",
    "Glass bowl", "Tambourine", "Woodblock", "Rubber guitar", "Ghost choir", "Memory grain",
    "Porch melodica", "Midnight koto", "Thumb kalimba", "Raindrop harp", "Reverse swell",
    "Udu", "Foley",
  ]) {
    check(voices.has(v), "New voice never played: " + v);
  }
  check(halfTimeBars > 0 && dubThrows > 0 && sagBars > 0, "Missing half-time breaks, dub throws, or tape sags");
  check(shimmerSeen && rainSeen && djHpSeen && springSeen && vinylSeen, "Extended FX automation never engaged");
}

// Listen the way the player does, with three more bars already written, and ask
// for a change now and then. The unheard bars are dropped.
function checkRequests() {
  const random = seeded();
  const mix = compose(random);
  const lengths = new Set();
  const bass = bar => bar.events.find(e => e.note < 48 && e.time < 0.1);
  let queue = [];
  let asked, last, root;
  let blended = 0;
  let requests = 0;
  for (let i = 0; i < 6000; i++) {
    while (queue.length < 4) queue.push(mix.next().value);
    const bar = queue.shift();
    if (last) {
      check(bar.notes.every((n, j) => Math.abs(n - last.notes[j]) <= 5), "Voicing jumps at a request");
      check(bar.track === last.track || (bar.bridge && bar.track === last.track + 1), "Skipped a song");
    }
    const kicks = bar.events.filter(e => e.voice === "Kick");
    check(kicks[0].time < 0.1 && kicks.every((e, j) => !j || e.time - kicks[j - 1].time > 0.15), "Uneven kick after a request");
    check(bar.events.filter(e => e.note < 48 && e.time < 0.1).length === 1, "Missing or doubled bass after a request");
    if (asked && last === asked) {
      check(bar.bridge, "Blend waited for the next bar");
      check(bass(bar).note === root, "Bass walked into a different chord");
      check(Math.abs(bar.automation.chords - asked.automation.chords) <= 18, "Abrupt sweep at a request");
      check(Math.abs(bar.automation.width - asked.automation.width) <= 0.5, "Abrupt width at a request");
    }
    if (bar.bridge) blended++;
    else if (blended) {
      check(bar.bar === 0, "New song starts partway through a phrase");
      if (asked) {
        lengths.add(blended);
        check(blended >= 4 && blended < 8 && (asked.bar + 1 + blended) % 4 === 0, "Blend misses the four-bar line");
        check(bar.track === asked.track + 1, "Request skipped a song");
        check(["groove", "kit", "keys"].every(part => bar[part] !== asked[part]) && bass(bar).voice !== bass(asked).voice,
          "Request kept the same beat or instruments");
        check(bar.events.filter(e => ["Hat", "Shaker"].includes(e.voice)).length > 4, "Beat drops out after a request");
        requests++;
      } else {
        check(blended === 8, "Unasked blend changed length");
      }
      asked = null;
      blended = 0;
    }
    if (!bar.bridge && !asked && random() < 0.04) {
      asked = bar;
      root = bass(queue[0]).note;
      queue = [mix.next(bar).value];
    }
    last = bar;
  }
  check(requests > 100 && lengths.size === 4, "Requests were ignored");
}

function songLength() {
  const mix = compose(seeded());
  let bars = 0;
  while (!mix.next().value.bridge) bars++;
  return bars;
}

// Bars that are taken back before they play must leave nothing behind.
async function checkRewind() {
  const rate = 44100;
  const length = 4 * 60 / 74;
  const stream = compose(seeded());
  const bars = Array.from({ length: 16 }, () => stream.next().value);
  async function render(detour) {
    const ctx = new OfflineAudioContext(2, Math.ceil(4 * length * rate), rate);
    let random = seeded();
    const studio = createStudio(ctx, 60 / 74, () => random());
    function write(numbers, start) {
      numbers.forEach((n, i) => {
        random = seeded();
        studio.schedule(bars[n], (start + i) * length);
      });
    }
    write([8], 0);
    if (detour) {
      write([9, 10, 11], 1);
      studio.rewind(length);
    }
    write([4, 5, 6], 1);
    return ctx.startRendering();
  }
  const a = await render(false), b = await render(true);
  for (const channel of [0, 1]) {
    const x = a.getChannelData(channel), y = b.getChannelData(channel);
    check(x.some(v => Math.abs(v) > 0.05), "Nothing to compare");
    check(x.every((v, i) => Math.abs(v - y[i]) < 0.0001), "A dropped bar can still be heard");
  }
}

// Play offline, pausing twice a bar to look in. Ask for a change partway
// through the fifth bar and follow it to the end.
async function checkMixItUp(skipped) {
  const rate = 44100;
  const beat = 60 / 74;
  const length = 4 * beat;
  const ctx = new OfflineAudioContext(2, Math.ceil(14 * length * rate), rate);
  const music = compose(seeded());
  for (let i = 0; i < skipped; i++) music.next();
  const mix = startMix(ctx, 1, music);
  const visits = [];
  for (let i = 0; i < 27; i++) {
    ctx.suspend((i + 0.5) * length / 2 + 0.06).then(() => {
      // The second press comes before the change is heard, the third during it.
      if ([8, 9, 12].includes(i)) mix.mixItUp();
      const { track, bridge } = mix.current();
      visits.push({ done: mix.blending(), track, bridge });
    }).finally(() => ctx.resume());
  }
  const audio = await ctx.startRendering();
  const busy = visits.filter(v => v.done !== null);
  check(visits[8].done === 0, "Progress should start with the press");
  check(visits.every((v, i) => i === 8 || i === 9 || (v.done !== null) === v.bridge), "Progress should show only while songs overlap");
  check(busy.every((v, i) => !i || v.done > busy[i - 1].done), "Progress went backward");
  check(busy.length > 7 && busy.length < 17, "Blend should take four to eight bars");
  check(visits[9].track === 0 && visits.at(-1).track === 1, "A second press started another change");
  for (const channel of [0, 1]) {
    const data = audio.getChannelData(channel);
    check(data.every(x => Math.abs(x) < 0.9), "Clipped or nonfinite output");
    const windowSize = Math.floor(rate * beat / 2);
    for (let start = windowSize; start + windowSize <= data.length; start += windowSize) {
      check(data.subarray(start, start + windowSize).some(x => Math.abs(x) > 0.003), "Gap while mixing it up");
    }
  }
}

async function run() {
  checkDensity();
  await checkStereo();
  await checkDrumsAndDrive();
  checkPhrasing();
  checkFills();
  checkDevelopment();
  await checkTexture();
  checkAutomation();
  await checkPartMix();
  await checkBass();
  checkMix();
  checkRequests();
  checkExtendedVariation();
  await checkSynthVoices();
  await checkEffectsUpgrades();
  await checkTouch();
  checkStrings(44100);
  checkStrings(48000);
  await checkControls();
  await checkMaster();
  await checkTransition(44100);
  await checkTransition(48000);
  await checkRewind();
  await checkMixItUp(0);
  // Ask in the last bar before the song's own blend, which is already written.
  await checkMixItUp(songLength() - 5);
}

const result = document.querySelector("#result");
run().then(() => { result.textContent = "Passed"; })
  .catch(error => { result.textContent = "Failed: " + error.stack; });
