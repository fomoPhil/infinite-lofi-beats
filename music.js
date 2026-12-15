"use strict";

// Bjorklund Euclidean rhythm generator.
function bjorklund(steps, pulses) {
  const pattern = Array.from({ length: steps }, () => false);
  let bucket = 0;
  for (let i = 0; i < steps; i++) {
    bucket += pulses;
    if (bucket >= steps) {
      bucket -= steps;
      pattern[i] = true;
    }
  }
  return pattern;
}

const EUCLID_15_7 = bjorklund(15, 7);

// Eight lo-fi groove families inspired by Boom-Bap, J Dilla, SP-1200,
// Slow Honey, Bossa Lo-Fi, Push Pocket, Euclidean Drift, and Midnight Sway.
// Positions are sixteenth notes. Every bar anchors beat 1 for steady kick ducking.
const grooves = [
  {
    name: "Boom-bap",
    kicks: [[0, 6, 9], [0, 3, 10, 14]],
    bass: [[0, 6, 10], [0, 7, 10, 14]],
    hats: [0, 2, 4, 6, 7, 8, 10, 12, 14],
    swing: 0.056, snareLag: 0.022,
    hatMicro: [-0.007, 0.004, -0.006, 0.008],
    ghostKick: 3,
  },
  {
    name: "Dilla",
    kicks: [[0, 7, 10], [0, 5, 8, 11]],
    bass: [[0, 5, 10], [0, 8, 11]],
    hats: [0, 2, 3, 4, 6, 8, 10, 11, 12, 14, 15],
    swing: 0.068, snareLag: 0.032,
    hatMicro: [-0.015, 0.011, -0.012, 0.022],
    ghostKick: 3,
  },
  {
    name: "SP-1200",
    kicks: [[0, 3, 8, 14], [0, 6, 9]],
    bass: [[0, 3, 9, 14], [0, 6, 10]],
    hats: [0, 2, 5, 6, 8, 10, 13, 14],
    swing: 0.072, snareLag: 0.025,
    hatMicro: [0, 0.016, -0.004, 0.018],
    ghostKick: 14,
  },
  {
    name: "Slow Honey",
    kicks: [[0, 5, 10], [0, 7, 8, 13]],
    bass: [[0, 7, 10], [0, 5, 8, 13]],
    hats: [0, 2, 4, 7, 8, 10, 12, 15],
    swing: 0.044, snareLag: 0.028,
    hatMicro: [0.006, 0.019, 0.010, 0.024],
    ghostKick: 3,
    udu: true,
  },
  {
    name: "Bossa Lo-Fi",
    kicks: [[0, 6, 12], [0, 6, 10, 14]],
    bass: [[0, 6, 12], [0, 6, 10, 14]],
    hats: [0, 2, 4, 6, 8, 10, 12, 14],
    swing: 0.030, snareLag: 0.014,
    hatMicro: [-0.004, 0.006, -0.004, 0.007],
    clave: [0, 3, 6, 10, 12],
    udu: true,
  },
  {
    name: "Push Pocket",
    kicks: [[0, 7, 10], [0, 3, 10, 13]],
    bass: [[0, 7, 10], [0, 3, 10, 13]],
    hats: [0, 2, 4, 6, 8, 9, 10, 12, 14, 15],
    swing: 0.038, snareLag: -0.009,
    hatMicro: [-0.009, 0.005, -0.007, 0.009],
    ghostKick: 14,
  },
  {
    name: "Euclidean Drift",
    kicks: [[0, 6, 10], [0, 4, 9, 14]],
    bass: [[0, 6, 10], [0, 6, 9, 14]],
    hats: [0, 2, 4, 6, 8, 10, 12, 14],
    euclidean: EUCLID_15_7,
    swing: 0.052, snareLag: 0.020,
    hatMicro: [-0.006, 0.009, -0.005, 0.012],
    udu: true,
  },
  {
    name: "Midnight Sway",
    kicks: [[0, 9], [0, 7, 10]],
    bass: [[0, 6, 9], [0, 7, 10, 14]],
    hats: [0, 2, 4, 6, 8, 10, 12, 14],
    swing: 0.060, snareLag: 0.030,
    hatMicro: [0.005, 0.016, 0.008, 0.021],
    ghostKick: 13,
  },
];

// Four lo-fi harmonic modes.
const MODES = [
  {
    name: "Major",
    scale: [0, 2, 4, 5, 7, 9, 11],
    vamps: [[5, 3], [5, 1], [3, 0], [1, 4]],
    turns: [[1, 4, 2, 5], [5, 3, 1, 4], [3, 2, 1, 0], [5, 2, 3, 1]],
    avoidNinth: 2,
    altFifth: 4,
  },
  {
    name: "Dorian",
    scale: [0, 2, 3, 5, 7, 9, 10],
    vamps: [[0, 3], [0, 6], [1, 4], [3, 6]],
    turns: [[1, 4, 3, 0], [6, 3, 1, 4], [5, 3, 1, 0], [3, 2, 1, 0]],
    avoidNinth: 5,
    altFifth: 4,
  },
  {
    name: "Lydian",
    scale: [0, 2, 4, 6, 7, 9, 11],
    vamps: [[0, 1], [5, 0], [4, 1], [5, 4]],
    turns: [[1, 4, 2, 5], [0, 1, 5, 4], [4, 2, 1, 0], [5, 1, 4, 0]],
    avoidNinth: 6,
    altFifth: 4,
  },
  {
    name: "Aeolian",
    scale: [0, 2, 3, 5, 7, 8, 10],
    vamps: [[0, 5], [0, 6], [3, 5], [5, 6]],
    turns: [[3, 6, 2, 5], [5, 6, 3, 4], [0, 6, 5, 4], [3, 5, 6, 0]],
    avoidNinth: 1,
    altFifth: 4,
  },
];

const FORMS = ["Classic Arc", "Slow Bloom", "Dub Cut", "Late Night"];

// Five crate/tape production personalities that color each song's space,
// saturation, kick feel, spring tank send, and subtle vinyl surface warmth.
const CRATES = [
  { name: "Warm Vinyl",    kick: "Dusty",    grit: 0.08, spring: 0.08, vinyl: 0.020, wearBias: 0.05, snareTune: 1.00 },
  { name: "SP-1200 Crate", kick: "Cassette", grit: 0.16, spring: 0.05, vinyl: 0.026, wearBias: 0.10, snareTune: 1.08 },
  { name: "Worn Cassette", kick: "808",      grit: 0.09, spring: 0.11, vinyl: 0.032, wearBias: 0.24, snareTune: 0.94 },
  { name: "Midnight Dub",  kick: "808",      grit: 0.12, spring: 0.28, vinyl: 0.018, wearBias: 0.14, snareTune: 0.97 },
  { name: "Living Room",   kick: "Felt",     grit: 0.04, spring: 0.16, vinyl: 0.014, wearBias: -0.05, snareTune: 1.03 },
];

// Deterministic occurrence hash for Elektron-style trig probability.
// audiolib:seq/elektron-sequencing#R16; audiolib:web/web-audio#R17
function trigHash(seed, songId, phrase, bar, lane, step) {
  let h = (seed ^ Math.imul(songId + 1, 0x9e3779b1)) >>> 0;
  h = Math.imul(h ^ ((phrase << 8) | (bar << 4) | step), 0x85ebca6b) >>> 0;
  h = Math.imul(h ^ Math.imul(lane + 3, 0xc2b2ae35), 0x27d4eb2d) >>> 0;
  return ((h ^ (h >>> 15)) >>> 0) / 4294967296;
}

// One pull writes one bar. Only the current song and its successor are kept.
// Pass a bar back in to leave its song early: the next bar starts a blend of
// four to seven bars from there, and anything written after it is forgotten.
function* compose(random = () => crypto.getRandomValues(new Uint32Array(1))[0] / 2 ** 32) {
  const sessionSeed = Math.floor(random() * 0xffffffff) >>> 0;
  const pick = items => items[Math.floor(random() * items.length)];
  const change = (items, last) => pick(items.filter(item => item !== last));
  const rhythmPool = ["Muted guitar", "Nylon guitar", "Rubber guitar", "Pulse synth", "Halcyon keys", "Tape keys"];
  const keysPool = ["Felt piano", "Electric piano", "Tape keys", "Halcyon keys", "Rubber guitar"];
  const bassPool = ["Upright", "Sub", "Finger bass", "Analog bass"];
  const padPool = ["Tape strings", "Soft focus", "Ghost choir", "Memory grain"];
  const colors = [
    "Muted brass", "Bamboo flute", "Porch melodica", "Midnight koto",
    "Thumb kalimba", "Raindrop harp", "Vibraphone", "Hollow pluck",
    "Soft synth", "Music box", "Sea glass",
  ];

  // Each song has a two-bar call and an answering contour. Keep notes 0 and 1
  // inside bar 0 (steps <= 13) so the shifted answer also starts with a clear pair.
  function motif() {
    const rhythm = pick([
      [3, 6, 10, 19, 22], [6, 9, 11, 17, 24], [2, 7, 15, 18, 23],
      [5, 8, 14, 21, 26], [7, 10, 16, 19, 25], [4, 9, 13, 20, 25],
      [2, 6, 12, 18, 26],
    ]);
    const shape = pick([
      [0, 2, 1, -1, 0], [0, -1, -3, -2, -1], [0, 1, 3, 2, 1],
      [0, 2, 1, 0, -2], [0, -2, -1, 1, 0], [0, 3, 2, 0, -1],
    ]);
    return { rhythm, shape };
  }

  // Keep the opening interval and its spacing. The answer enters one
  // sixteenth later, then turns back toward home with a new cadence.
  function respond({ rhythm, shape }) {
    const cadence = pick([[14, 19, 26], [13, 17, 22], [15, 21, 25], [14, 20, 27]]);
    return {
      rhythm: [rhythm[0] + 1, rhythm[1] + 1, ...cadence],
      shape: [0, shape[1], shape[2], -Math.sign(shape[1]), 0],
    };
  }

  // Plan the changes across whole sections. Establish a two-chord vamp,
  // stretch the harmony in the break, then bring the original pair back.
  function progression(mode, phrases, key, nextKey) {
    const pair = pick(mode.vamps);
    const [a, b] = pair;
    const [c, d] = change(mode.vamps, pair);
    const turn = pick(mode.turns);
    const pivot = (nextKey - key + 12) % 12 === 7 ? 5 : 1;
    const sections = [
      [a, b, a, b, a, b, c, d],
      [a, b, c, d, ...turn],
      [c, d, c, d, ...turn],
      [c, c, d, d, b, b, ...turn.slice(2)],
      [...turn, c, d, a, b],
    ];
    if (phrases >= 7) sections.push([a, a, b, b, ...turn]);
    if (phrases === 8) sections.push([c, d, a, b, c, d, c, d]);
    sections.push([a, b, a, b, ...turn], [a, b, a, b, c, d, a, pivot]);
    return sections;
  }

  function song(last) {
    const id = last ? last.id + 1 : 0;
    const form = id === 0 ? "Classic Arc" : change(FORMS, last.form);
    const mode = id === 0 ? MODES[0] : change(MODES, last.mode);
    const crate = id === 0 ? CRATES[0] : change(CRATES, last.crate);
    const home = last ? change(rhythmPool, last.home) : "Muted guitar";
    const contrast = last ? change(rhythmPool, home) : pick(["Rubber guitar", "Pulse synth", "Halcyon keys", "Tape keys"]);
    const lead = last ? change(colors, last.lead) : pick(["Muted brass", "Bamboo flute", "Midnight koto", "Porch melodica"]);
    const groove = last ? change(grooves, last.groove) : pick([grooves[0], grooves[2]]);
    const call = motif();
    const pad = id === 0 ? "Tape strings" : pick(padPool);
    const keys = pick(keysPool.filter(k => k !== home && k !== contrast));
    const breakVoice = id === 0 ? "Nylon guitar"
      : pick(["Nylon guitar", "Rubber guitar", "Tape keys", "Halcyon keys"].filter(b => b !== home));
    const key = last ? (last.key + pick([5, 7])) % 12 : pick([0, 3, 5, 7, 8, 10]);
    // Tune 808 kick fundamental directly to the song's tonic in the warm 41-55 Hz pocket.
    const tonicMidi = 28 + ((key + 8) % 12); // E1 (41.2 Hz) .. D#2 (77.8 Hz) -> fold to [28, 33]
    const kickMidi = tonicMidi > 33 ? tonicMidi - 12 : tonicMidi;
    const kickTuneHz = 440 * 2 ** ((Math.max(28, Math.min(34, kickMidi)) - 69) / 12);
    return {
      id, form, mode, crate, home, contrast, lead, groove, pad, breakVoice, keys, key,
      kickStyle: crate.kick,
      kickTuneHz,
      snareTune: crate.snareTune,
      alternate: change(grooves, groove),
      reply: change(colors, lead),
      bass: last ? change(bassPool, last.bass) : "Sub",
      kit: last ? change(["Clap", "Rim", "Snare"], last.kit) : pick(["Clap", "Snare"]),
      call, response: respond(call),
      pocket: groove.snareLag ?? pick([0.014, 0.022, 0.032]),
      bassLine: pick([
        [0, 0, 7, 0], [0, 7, 0, 12], [0, 12, 7, 0],
        [0, 0, 12, 7], [0, 7, 10, 7], [0, 5, 7, 12],
      ]),
      phrases: pick([6, 7, 8]),
      grit: form === "Dub Cut" ? Math.max(crate.grit, 0.14) : form === "Late Night" ? Math.min(crate.grit, 0.07) : crate.grit,
    };
  }

  // Keep common tones in place. Choose the inversion with the least travel and
  // guard against any voice jumping more than a fourth (<= 5 semitones).
  const bassRoot = (key, scale, degree) => 26 + (key + scale[degree] + 10) % 12;
  let previous = [52, 56, 60, 64];
  function chordSteps(mode, degree, ninth) {
    if (degree === mode.altFifth) return [2, 6, 8, 12];
    return [ninth ? (degree === mode.avoidNinth ? 10 : 8) : 0, 2, 4, 6];
  }

  function harmony(key, mode, degree, ninth) {
    const chord = chordSteps(mode, degree, ninth);
    const pitches = chord.map(offset => 49 + (key + mode.scale[(degree + offset) % 7] + 11) % 12);
    pitches.sort((a, b) => a - b);
    let best = Infinity;
    let notes;
    while (pitches[3] <= 71) {
      let travel = 0;
      let maxJump = 0;
      let heldBonus = 0;
      for (let i = 0; i < 4; i++) {
        const d = Math.abs(pitches[i] - previous[i]);
        travel += d;
        if (d > maxJump) maxJump = d;
        if (previous.includes(pitches[i])) heldBonus -= 0.45;
      }
      const cost = travel + heldBonus + 0.45 * Math.abs(pitches[0] - 54) + (maxJump > 5 ? 80 * maxJump : 0);
      if (cost < best) {
        best = cost;
        notes = pitches.slice();
      }
      pitches.push(pitches.shift() + 12);
    }
    previous = notes;
    return notes;
  }

  // Anchor a phrase on a chord tone, then travel by scale steps. Only the
  // long landing notes have to agree exactly with the underlying chord.
  function melody(key, scale, degrees, { rhythm, shape }, reverse) {
    const step = i => scale[((i % 7) + 7) % 7] + 12 * Math.floor(i / 7);
    const home = i => 58 + (key + step(i) + 2) % 12;
    const choices = [0, 2, 4, 6].map(interval => degrees[0] + interval);
    const filtered = choices.filter(i => home(i) >= 61 && home(i) <= 66);
    const root = pick(filtered.length ? filtered : choices);
    const center = home(root);
    return rhythm.map((tick, i) => {
      const offset = reverse ? -shape[i] : shape[i];
      const raw = center + step(root + offset) - step(root);
      const note = Math.max(55, Math.min(72, raw));
      const gap = (rhythm[i + 1] ?? 32) - tick;
      return { tick, note, length: Math.min(1.18, gap * (i === 1 ? 0.14 : 0.2)) };
    });
  }

  // Treat each eight bars as a mixer pass. One part recedes by bar four
  // and comes back by bar eight. Bass color, room, shimmer, chorus, tape wear,
  // spring tank, vinyl warmth, and optional quiet rain breath evolve across the phrase.
  let desk = {
    chords: 0, hats: 0, bass: 0, echo: 1, room: 0.36, width: 1,
    shimmer: 0, chorus: 0.26, tapeWear: 0.35, echoFb: 0.32, djHp: 24, rain: 0, grit: 0.08,
    spring: 0.08, vinyl: 0.018,
  };
  let focus;
  function mixPhrase(breakdown, returning, bridge, opensOut, form, grit, crate, phrase) {
    focus = breakdown ? "break" : returning ? "hats" : bridge ? "chords"
      : form === "Dub Cut" && phrase === 1 ? "echo"
      : change(["chords", "hats", "echo"], focus);
    const entry = desk;
    const slowIntro = form === "Slow Bloom" && phrase === 0;
    const dubBreak = form === "Dub Cut" && breakdown;
    const nightBreak = (form === "Late Night" || form === "Slow Bloom") && breakdown;
    const clamp = (x, lo, hi) => Math.max(lo, Math.min(hi, x));
    const middle = {
      width: breakdown ? 0.22 : returning ? 1.22 : opensOut ? 0.45 : 1.14,
      chords: breakdown ? -36 : slowIntro ? -28 : focus === "chords" ? -26 - random() * 5 : -5 - random() * 7,
      hats: breakdown ? -7 : focus === "hats" ? -5 - random() * 2 : -1.5,
      echo: focus === "echo" || dubBreak ? 1.9 : 0.6 + random() * 0.6,
      shimmer: breakdown ? 0.36 : bridge ? 0.24 : returning ? 0.16 : 0.04,
      chorus: breakdown ? 0.36 : returning ? 0.38 : 0.20 + random() * 0.12,
      tapeWear: clamp((breakdown ? 0.72 : form === "Late Night" ? 0.56 : 0.26 + random() * 0.28) + crate.wearBias, 0.08, 0.95),
      echoFb: focus === "echo" || dubBreak ? 0.42 : 0.24 + random() * 0.12,
      djHp: dubBreak ? 165 : slowIntro ? 85 : 24,
      rain: nightBreak ? 0.078 : breakdown ? 0.048 : 0,
      spring: clamp(crate.spring + (dubBreak ? 0.14 : focus === "echo" ? 0.08 : 0), 0.02, 0.38),
      vinyl: clamp(crate.vinyl + (breakdown ? 0.012 : 0), 0.008, 0.045),
    };
    desk = {
      width: bridge ? 0.66 : returning ? 1.24 : opensOut ? 1.18 : 0.54,
      chords: -5 + random() * 8,
      hats: -1 + random() * 2.5,
      bass: entry.bass >= 0 ? -1.5 - random() * 2 : 0.5 + random(),
      echo: 0.65 + random() * 0.6,
      room: breakdown || focus === "echo" ? 0.68 : 0.20 + random() * 0.22,
      shimmer: bridge ? 0.26 : returning ? 0.18 : 0.02,
      chorus: returning ? 0.36 : 0.22 + random() * 0.10,
      tapeWear: clamp(0.22 + random() * 0.34 + crate.wearBias, 0.08, 0.92),
      echoFb: form === "Dub Cut" ? 0.38 : 0.26 + random() * 0.10,
      djHp: 24,
      rain: form === "Late Night" && bridge ? 0.032 : 0,
      grit,
      spring: clamp(crate.spring + (form === "Dub Cut" ? 0.08 : 0), 0.02, 0.36),
      vinyl: crate.vinyl,
    };
    return done => {
      const glide = (a, b, t) => a + (b - a) * (1 - Math.cos(Math.PI * t)) / 2;
      const arc = part => done <= 0.5
        ? glide(entry[part], middle[part], 2 * done)
        : glide(middle[part], desk[part], 2 * done - 1);
      return {
        chords: arc("chords"), hats: arc("hats"), echo: arc("echo"), width: arc("width"),
        bass: glide(entry.bass, desk.bass, done),
        room: glide(entry.room, desk.room, done),
        shimmer: arc("shimmer"), chorus: arc("chorus"), tapeWear: arc("tapeWear"),
        echoFb: arc("echoFb"), djHp: arc("djHp"), rain: arc("rain"),
        grit: glide(entry.grit, desk.grit, done),
        spring: arc("spring"),
        vinyl: arc("vinyl"),
      };
    };
  }

  let lastFill;
  let current = song();
  while (true) {
    let next = song(current);
    const sections = progression(current.mode, current.phrases, current.key, next.key);
    // The parts the blend starts from, and its first bar.
    let playing = { groove: current.groove, keys: current.home, kit: current.kit };
    let entrance = 0;
    for (let phrase = 0; phrase < sections.length; phrase++) {
      const degrees = sections[phrase];
      const bridge = phrase === current.phrases;
      const breakdown = phrase === 3;
      const returning = phrase === current.phrases - 1;
      const answer = phrase % 2 === 1 && !bridge;
      const groove = phrase === 2 || phrase === 4 ? current.alternate : playing.groove;
      const riff = pick([[2, 7, 10], [0, 6, 11], [3, 8, 14]]);
      const invert = phrase === 2 || phrase === 4;
      const call = melody(current.key, current.mode.scale, degrees, current.call, invert);
      const reply = melody(current.key, current.mode.scale, degrees.slice(4), current.response, invert);
      const pickups = pick([[1, 7], [2, 6], [3, 7]]);
      // Leave the blend and the first half of the breakdown to breathe.
      const fillBar = bridge ? -1 : breakdown ? 7 : phrase === 0 ? 3 : pick([3, 7, 7, -1]);
      // Sometimes the reply opens out. Other times the ensemble steps
      // away to expose the bass and the answering instrument.
      const opensOut = phrase === 0 || breakdown || (phrase > 1 && !answer);
      const automate = mixPhrase(breakdown, returning, bridge, opensOut, current.form, current.grit, current.crate, phrase);
      // Let one side of the dialogue trail into the gap. Leave the blend dry.
      const echoBar = bridge ? -1 : breakdown ? 5 : pick([1, 5]);
      const loosen = breakdown ? 0.013 : returning ? -0.011 : pick([-0.012, -0.008, 0.008, 0.012]);
      const halfTimeBreak = breakdown && (current.form === "Slow Bloom" || current.form === "Late Night");
      const dubActive = current.form === "Dub Cut" && !bridge && (phrase === 1 || phrase === 4);

      const first = bridge ? entrance : 0;
      for (let bar = first; bar < 8; bar++) {
        const mix = bridge ? (bar - first + 0.5) / (8 - first) : 0;
        const active = mix < 0.5 ? current : next;
        const feel = mix < 0.5 ? groove : next.groove;
        const side = bar % 2;
        const degree = degrees[bar];
        const notes = harmony(current.key, current.mode, degree, bar % 4 !== 3 || degree === degrees[bar - 1]);
        const bass = bassRoot(current.key, current.mode.scale, degree);
        const nextDegree = degrees[bar + 1] ?? sections[phrase + 1]?.[0] ?? degree;
        const following = bassRoot(current.key, current.mode.scale, nextDegree);
        const events = [];
        const turnaround = bar % 4 === 3;
        const pickupBar = pickups.includes(bar);
        const hasFill = bar === fillBar;
        const push = 0.006 * Math.sin(bar * Math.PI / 2);

        function add(voice, step, velocity, note, length, pan = 0, lag = 0, level = 1) {
          const grid = step / 4;
          // The band leans together for four bars, then pulls back. Keep
          // the kick's own touch and let the offbeats share the same swing.
          const whole = Math.floor(step);
          const lean = Math.sin(Math.PI * (bar + grid / 4) / 4);
          const swing = (feel.swing + loosen * lean) * (whole % 4 === 2 ? 1 : whole % 2 ? 0.48 : 0);
          const hatOff = voice === "Hat" && feel.hatMicro ? feel.hatMicro[whole % 4] : -0.007;
          const pocket = voice === "Kick" ? push
            : (voice === "Hat" ? hatOff : lag) + 0.32 * loosen * lean;
          const rawTime = grid + swing + pocket + (random() - 0.5) * 0.009;
          const time = Math.max(0, Math.min(3.96, rawTime));
          const touch = (0.94 + random() * 0.06) * (voice === "Kick" ? 1 : 1 + 0.045 * lean);
          const event = { voice, time, level, velocity: Math.min(1, Math.max(0.05, velocity * touch)), note, length, pan };
          events.push(event);
          return event;
        }

        // The kick keeps its two-bar hook. Ghost strokes, ratchets, and open
        // hats mark phrase endings using Elektron-style deterministic conditions.
        const sparse = breakdown && bar < 4;
        const slowStart = current.form === "Slow Bloom" && phrase === 0 && bar < 4;
        const thin = !bridge && !returning && (bar < 4) === opensOut;
        const full = !bridge && !thin && (returning || bar % 4 < 3);
        const kicks = (sparse || slowStart) ? [0, 10] : feel.kicks[side].slice();
        if (!sparse && !slowStart && pickupBar) {
          if (bar === 7 && kicks.at(-2) >= 10) kicks.pop();
          else kicks[kicks.length - 1] = bar === 7 ? 10 : 13;
        }
        if (!sparse && !slowStart && bar === 3 && kicks.length > 2) kicks.pop();

        // Elektron-style conditional ghost kick (2:2 + seeded probability) with PRE tracking.
        let ghostKickFired = false;
        if (!sparse && !slowStart && side && feel.ghostKick !== undefined && !hasFill) {
          const gk = feel.ghostKick;
          const clear = kicks.every(k => Math.abs(k - gk) >= 2);
          if (clear && trigHash(sessionSeed, current.id, phrase, bar, 1, gk) < 0.45) {
            kicks.push(gk);
            kicks.sort((a, b) => a - b);
            ghostKickFired = true;
          }
        }
        for (const step of kicks) {
          const isGhost = ghostKickFired && step === feel.ghostKick;
          const vel = step === 0 ? (sparse ? 0.78 : 1) : isGhost ? 0.44 : step > 12 ? 0.63 : 0.85;
          const ev = add("Kick", step, vel);
          ev.style = active.kickStyle;
          ev.tuneHz = active.kickTuneHz;
        }

        // Backbeat kit selection: half-time beat-3 sway in dreamy breaks, Brush in sparse starts.
        const kit = (sparse || slowStart) ? "Brush" : phrase === 2 ? "Rim" : mix < 0.5 ? playing.kit : next.kit;
        const backbeats = halfTimeBreak && bar < 4 ? [8] : [4, 12];
        for (const step of backbeats) {
          const hit = add(kit, step, step === 4 ? 0.93 : 1, undefined, undefined, 0, active.pocket);
          hit.snareTune = active.snareTune;
          if ((dubActive || active.crate.name === "Midnight Dub") && step === 12 && (bar === 3 || bar === 7)) {
            hit.dubThrow = true;
          }
          // NEI condition: silky tambourine layers onto backbeats in full/returning sections.
          if (full && !sparse && !slowStart && (returning || current.form === "Dub Cut")) {
            if (step === 12 || returning) add("Tambourine", step, 0.38, undefined, undefined, -0.34, active.pocket);
          }
        }

        // Ghost snare drags (2:2) and 4:4 ascending snare ratchet pickups (!FILL).
        if (!sparse && !slowStart && side && !hasFill) {
          const dragStep = bar === 7 ? 15 : 11;
          const g = add("Snare", dragStep, 0.28);
          g.snareTune = active.snareTune;
          if (bar === 7 && trigHash(sessionSeed, current.id, phrase, bar, 2, 15) < 0.55) {
            // Soft 2-hit ascending ratchet into next downbeat (audiolib:seq/elektron-sequencing#R25).
            const r = add("Snare", 15.48, 0.36);
            r.snareTune = active.snareTune;
          }
        }
        if (!sparse && !slowStart && pickupBar && !hasFill) add("Snare", 3, 0.21);

        // Hats: supports standard step grids AND 15-step Euclidean polyrhythmic rotation!
        let hats = mix >= 0.25 ? next.groove.hats : feel.hats;
        if (feel.euclidean && !bridge && current.id > 0) {
          hats = [];
          for (let s = 0; s < 16; s++) {
            if (s === 0 || feel.euclidean[(bar * 16 + s) % feel.euclidean.length]) hats.push(s);
          }
        }
        for (const step of hats) {
          if (((sparse || slowStart) && step % 4) || ((bar === 7 || hasFill) && step > 12)) continue;
          if (step % 4 && pickupBar && random() < 0.22) continue;
          const voice = step === 14 && bar % 4 === 3 ? "Open hat"
            : (answer || slowStart) ? "Shaker" : "Hat";
          // 4-tier velocity contour.
          const baseVel = step % 4 === 0 ? 0.84 : step % 2 ? 0.35 : 0.58;
          add(voice, step, baseVel);
          // Occasional 32nd-note soft hat flutter (ratchet fade-out) on bar 3/7 upbeat.
          if (voice === "Hat" && step === 10 && turnaround && !sparse && !hasFill
            && trigHash(sessionSeed, current.id, phrase, bar, 3, 10) < 0.32) {
            add("Hat", 10.5, 0.24);
          }
        }

        // Syncopated Conga / Woodblock / Clay Udu / Found-Sound Foley in second half of phrases.
        if (!sparse && !slowStart && bar >= 4) {
          const perc = feel.clave ? "Woodblock"
            : feel.udu && (current.id > 0 || phrase >= 2) ? "Udu" : "Conga";
          add(perc, side ? 3 : 7, perc === "Woodblock" ? 0.42 : perc === "Udu" ? 0.54 : 0.52);
          if (side && !hasFill) {
            const extra = (current.crate.name === "Worn Cassette" || current.form === "Late Night" || current.form === "Dub Cut")
              && trigHash(sessionSeed, current.id, phrase, bar, 5, 14) < 0.48 ? "Foley" : "Conga";
            const ev = add(extra, 14, extra === "Foley" ? 0.40 : 0.35);
            if (extra === "Foley" && current.crate.name === "Midnight Dub") ev.spring = true;
          }
        }

        // Short syncopated bass notes leave holes for the kick. Walk into the
        // next root at a phrase ending; answer PRE ghost kicks cleanly.
        const pattern = (sparse || slowStart) ? [0, 10] : feel.bass[side].slice();
        if (!sparse && !slowStart && pickupBar && pattern.at(-1) < 13) pattern.push(14);
        if (!sparse && !slowStart && bar === 3) pattern.splice(1, pattern.length - 1, 6, 13);
        const bassVoice = mix < 0.625 ? current.bass : next.bass;
        pattern.forEach((step, i) => {
          const space = ((pattern[i + 1] ?? 16) - step) / 4;
          const pickup = turnaround && bar < 7 && i === pattern.length - 1;
          const interval = (ghostKickFired && i === 1 && bass + 12 <= 47) ? 12
            : side && i === 1 ? 7 : active.bassLine[i % 4];
          const rawNote = pickup ? following + (following <= bass ? 1 : -1) : bass + interval;
          const note = Math.max(26, Math.min(step === 0 ? 47 : 54, rawNote));
          const sustain = step === 0 ? 0.91 : pickup ? 0.83 : (step % 2 ? 0.52 : 0.76);
          add(bassVoice, step, i === 0 ? 1 : pickup ? 0.61 : 0.79, note, space * sustain, 0, 0.026);
        });

        // Change the playing technique along with the instrument.
        const backing = bridge || returning ? playing.keys
          : breakdown ? current.breakVoice
          : phrase === 2 ? current.keys
          : answer ? current.contrast : current.home;

        function accompany(voice, level) {
          function chord(step, indexes, length, gain, spread) {
            indexes.forEach((i, j) => {
              const event = add(voice, step, gain, notes[i], length,
                (i - 1.5) * (thin ? 0.20 : 0.44), 0.022 + j * spread, level);
              if (voice.endsWith("guitar")) event.double = full && level > 0.6;
              if (voice === "Rubber guitar" && current.crate.name === "Midnight Dub") event.spring = 0.22;
            });
          }
          if (voice === "Tape strings" || voice === "Soft focus" || voice === "Ghost choir" || voice === "Memory grain") {
            const g = voice === "Soft focus" ? 0.78 : voice === "Ghost choir" ? 0.74 : voice === "Memory grain" ? 0.72 : 0.84;
            chord(0, side ? [1, 3] : [0, 2], 3.76, g, 0.036);
          } else if (voice === "Pulse synth") {
            chord(side ? 3 : 1, thin ? [1, 3] : [0, 1, 3], side ? 0.62 : 1.13, 0.92, 0.009);
            if (!thin && !hasFill) chord(side ? 9 : 11, [2, 1], 0.51, 0.69, 0.015);
          } else if (voice === "Halcyon keys") {
            // Neo-soul syncopated hybrid synth comping.
            chord(side ? 2 : 0, thin ? [0, 2] : [0, 1, 3], side ? 1.85 : 1.35, 0.86, 0.015);
            if (!thin && !hasFill) chord(side ? 10 : 9, [1, 2, 3], 0.72, 0.66, 0.018);
          } else if (voice === "Tape keys") {
            // Wurlitzer/Rhodes rootless comping: beat 1 hold, ghost stab, push.
            chord(0, thin ? [1, 3] : [0, 1, 2, 3], 1.25, 0.84, 0.014);
            if (!thin && !sparse) chord(6, [1, 2], 0.42, 0.58, 0.012);
            if (!thin && !hasFill) chord(10, [0, 2, 3], 0.88, 0.74, 0.016);
          } else if (voice === "Rubber guitar") {
            // Plunky rubber-bridge indie-soul rhythmic thumb comping.
            chord(0, thin ? [0, 2] : [0, 1, 3], 0.92, 0.90, 0.014);
            if (!thin && !sparse) chord(side ? 7 : 6, [1, 2], 0.52, 0.70, 0.013);
            if (!thin && !hasFill) chord(side ? 11 : 10, [0, 2, 3], 0.76, 0.80, 0.015);
          } else if (voice === "Muted guitar") {
            chord(riff[0], thin ? [0, 2] : [0, 2, 3], 0.53, 0.97, 0.012);
            chord(riff[1], thin ? [1] : [1, 2], 0.31, 0.68, 0.016);
            if (!thin && !hasFill && (!side || bar >= 4)) chord(riff[2], [3, 2, 1], 0.47, 0.83, 0.009);
          } else if (voice === "Nylon guitar") {
            for (const [i, step] of [0, 3, 6, side ? 9 : 10].entries()) {
              if (thin && (i === 1 || (sparse && i === 3))) continue;
              chord(step, [side ? [0, 2, 1, 3][i] : i], thin ? 1.1 : 1.64, i ? 0.8 : 1, 0);
            }
          } else {
            chord(side ? 2 : 0, thin ? [1, 3] : [0, 1, 2, 3], side ? 2.66 : 1.48, 0.83, 0.017);
            if (!thin && !side && !hasFill) chord(9, [1, 2, 3], 0.81, 0.65, 0.021);
          }
        }
        accompany(backing, Math.cos(mix * Math.PI / 2));
        if (bridge) accompany(next.home, Math.sin(mix * Math.PI / 2));
        if (full && !hasFill) {
          // Reserve long bows / Ghost choir / Memory grain / Soft focus pad for opening lift and final return.
          if (returning || phrase === 0) accompany(current.pad, returning ? 0.66 : 0.48);
          else if (!side) accompany(backing === "Muted guitar" ? "Nylon guitar" : "Muted guitar", 0.44);
        }

        // Occasional 1ST-bar Glass bowl or Memory grain meditative accent on non-sparse returning/late-night sections.
        if (current.id > 0 && !sparse && !bridge && bar === 0 && (returning || current.form === "Late Night")
          && trigHash(sessionSeed, current.id, phrase, bar, 4, 0) < 0.5) {
          add("Glass bowl", 0, 0.36, notes[3], 2.2, 0.34, 0.015, 0.76);
        }

        // Magnetic tape print-through: ghostly reverse swell of the upcoming chord blooming into beat 1!
        // Placed strictly outside sparse bars and fill bars so it never crowds fills or opening silence.
        if (!sparse && !bridge && !hasFill && bar === 7 && (current.id > 0 || phrase >= 2)
          && trigHash(sessionSeed, current.id, phrase, bar, 6, 12) < 0.52) {
          const nextRoot = Math.max(49, Math.min(70, 49 + (current.key + current.mode.scale[nextDegree] + 11) % 12));
          add("Reverse swell", 10, 0.42, nextRoot, 1.42, responseSign(phrase), 0, 0.85);
        }

        const response = bar >= 4;
        const trading = !bridge && response !== answer;
        const lead = trading ? current.reply : active.lead;
        const phraseBar = bar % 4;
        // The second half borrows the contour, shifts the entrance and
        // trims notes. A short answer across the rests completes the hook.
        if (!sparse && phraseBar < 2) {
          const line = trading ? reply : call;
          line.forEach(({ tick, note, length }, i) => {
            if (Math.floor(tick / 16) !== phraseBar || (response && i === 2)) return;
            const landing = i === line.length - 1 || i === 2;
            if (landing) {
              const candidates = notes.flatMap(n => [n, n + 12]).filter(n => n >= 55 && n <= 72);
              note = candidates.reduce((a, b) => Math.abs(b - note) < Math.abs(a - note) ? b : a);
            }
            const attack = [0.72, 0.46, 0.62, 0.54, 0.66][i];
            const event = add(lead, tick % 16, attack, note, length, response ? 0.30 : -0.32, 0.012);
            if (i === 0 && !bridge) event.air = (trading ? 0.7 : 0.42) + random() * 0.3;
            if (i === line.length - 1 && bar === echoBar) event.echo = true;
            // Expressive oshide bridge-press / meri flute scoop / Miles trumpet bend on held landing notes.
            if (landing && length >= 0.45 && (lead === "Midnight koto" || lead === "Bamboo flute" || lead === "Muted brass")
              && trigHash(sessionSeed, current.id, phrase, bar, 7, i) < 0.58) {
              event.bend = true;
            }
          });
        } else if (!sparse && phraseBar === 2 && (response || returning)) {
          add(lead, 6, 0.50, notes[3], 0.55, -0.22);
          const ev = add(lead, 9, 0.44, notes[2], 0.94, -0.22);
          if (lead === "Midnight koto") ev.bend = true;
        }

        if (hasFill) {
          // Answer on the opposite side from the lead. Use the current
          // voicing and lean into a note shared with the following chord.
          const choices = [
            "Nylon guitar", "Rubber guitar", "Vibraphone", "Hollow pluck", "Soft synth",
            "Music box", "Sea glass", "Glass bowl", "Midnight koto", "Thumb kalimba",
            "Raindrop harp", "Porch melodica", "Rim", "Woodblock", "Udu", "Foley",
          ];
          if (phrase > 0) choices.push("Electric piano");
          const voice = change(choices.filter(v => v !== kit && v !== lead && v !== backing), lastFill);
          lastFill = voice;
          const intervals = [0, ...chordSteps(current.mode, nextDegree, true)];
          const shared = notes.slice(1).filter(n => intervals.some(offset =>
            (current.key + current.mode.scale[(nextDegree + offset) % 7]) % 12 === n % 12));
          const land = pick(shared.length ? shared : notes.slice(1));
          const neighbor = notes[notes.indexOf(land) + (land === notes[3] ? -1 : 1)];
          const pan = response ? -0.40 : 0.40;
          function hit(step, velocity, note, length) {
            const ev = add(voice, step, velocity, note, length, pan, 0.012);
            // Keep fill strictly within [2, 4) with length not spilling into beat 1.
            if (ev.time < 2) ev.time = 2;
            if (length !== undefined && ev.time + ev.length >= 3.98) ev.length = Math.max(0.18, 3.95 - ev.time);
            ev.fill = true;
          }
          if (voice === "Rim" || voice === "Woodblock" || voice === "Udu" || voice === "Foley") {
            hit(10, 0.34);
            hit(13, 0.48);
            hit(15, 0.28);
          } else if (voice === "Nylon guitar" || voice === "Rubber guitar") {
            hit(8, 0.46, notes[0], 0.43);
            hit(10, 0.38, neighbor, 0.45);
            hit(13, 0.56, land, 0.54);
          } else if (voice === "Music box" || voice === "Sea glass" || voice === "Thumb kalimba" || voice === "Raindrop harp") {
            hit(9, 0.48, notes[1], 0.36);
            hit(11, 0.42, neighbor, 0.38);
            hit(14, 0.54, land, 0.36);
          } else if (voice === "Glass bowl" || voice === "Midnight koto") {
            hit(9, 0.46, neighbor, 0.68);
            hit(13, 0.52, land, 0.56);
          } else if (voice === "Vibraphone" || voice === "Porch melodica") {
            hit(9, 0.52, neighbor, 0.68);
            hit(14, 0.46, land, 0.34);
          } else {
            hit(11, 0.44, neighbor, 0.28);
            hit(13, 0.56, land, 0.55);
          }
        }

        // Occasional thumb-on-reel tape capstan sag at the end of phrase 2/4/6 in Dub/Cassette/Late Night vibes.
        const tapeSag = !bridge && !sparse && bar === 7 && (current.id > 0 || phrase === 4)
          && (current.crate.name === "Worn Cassette" || current.crate.name === "Midnight Dub" || current.form === "Dub Cut")
          && trigHash(sessionSeed, current.id, phrase, bar, 8, 15) < 0.45
          ? { depth: 0.032 + 0.016 * random(), span: 0.34 } : null;

        const heard = yield {
          events, bar, track: active.id, keys: mix < 0.5 ? backing : next.home, kit,
          lead, bridge, notes, form: active.form, mode: active.mode.name, groove: feel.name,
          crate: active.crate.name, tapeSag,
          automation: automate((bar - first + 1) / (8 - first)), following: nextDegree,
        };
        if (!heard) continue;

        // Carry on from the last bar anyone heard. Keep the chord it leads
        // into, and come out of the blend on a four-bar line.
        previous = heard.notes;
        desk = heard.automation;
        playing = { groove: grooves.find(g => g.name === heard.groove), keys: heard.keys, kit: heard.kit };
        entrance = (heard.bar + 1) % 4 || 4;
        sections[current.phrases][entrance] = heard.following;
        // Differ from what is playing now, and skip the form with a slow opening.
        const { key } = next;
        do next = { ...song(current), key };
        while (next.form === "Slow Bloom" || next.groove === playing.groove
          || next.home === heard.keys || next.lead === heard.lead || next.kit === heard.kit);
        phrase = current.phrases - 1;
        break;
      }
    }
    current = next;
  }
}

function responseSign(phrase) {
  return phrase % 2 ? -0.28 : 0.28;
}
