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

// Deterministic per-key hash, so every key keeps its own small offsets.
function keyHash(seed, salt) {
  let x = (Math.imul(seed | 0, 0x9e3779b1) ^ Math.imul(salt | 0, 0x85ebca6b)) >>> 0;
  x = Math.imul(x ^ (x >>> 15), 0x2c1b3c6d) >>> 0;
  x = Math.imul(x ^ (x >>> 12), 0x297a2d39) >>> 0;
  return ((x ^ (x >>> 15)) >>> 0) / 4294967296;
}

function stringNote(ctx, voice, hz, duration, velocity, random, key) {
  const rate = ctx.sampleRate;
  const piano = voice === "Felt piano";
  const upright = voice === "Upright";
  const guitar = voice === "Nylon guitar";
  const muted = voice === "Muted guitar";
  // Give each piano key a subtle, repeatable felt individuality.
  const prep = piano && key !== undefined ? (keyHash(key, 1) - 0.5) * 0.024 : 0;
  const prepLoss = piano && key !== undefined ? 1 + (keyHash(key, 2) - 0.5) * 0.14 : 1;
  // A firmer attack moves the pick toward the bridge. A thumbed upright
  // note starts farther up the string than a fingered electric bass.
  const position = (piano ? 0.1 + prep : upright ? 0.28 : muted ? 0.085 : 0.18)
    + random() * 0.045 + (piano ? 0 : (0.7 - velocity) * 0.086);
  const excitation = exciteString(rate, hz, velocity, position, piano, random);
  const buffer = ctx.createBuffer(1, Math.ceil(duration * rate), rate);
  const data = buffer.getChannelData(0);
  const decay = muted ? 0.75 + 0.6 * velocity : upright ? 5.9 : guitar ? 6.5 : 8.4;
  const loss = ((muted ? 8.2 : upright ? 3.6 : 2.2) - velocity * 1.45) * prepLoss;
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

// 4-op phase modulation voice. Uses wrapped phase accumulators, 2-sample averaged
// feedback, and pitch-scaled index clamping to stay alias-free across registers.
// audiolib:synthesis/fm-pm#R1, R7, R9, R11, R12, R14; audiolib:web/web-audio-dsp#R24
function pmBellNote(ctx, hz, seconds, touch, variation) {
  const rate = ctx.sampleRate;
  const len = Math.max(1, Math.ceil(seconds * rate));
  const buffer = ctx.createBuffer(1, len, rate);
  const data = buffer.getChannelData(0);
  const twoPi = 2 * Math.PI;
  // Blend between warm DX Rhodes (ratio ~2) and nostalgic detuned chime.
  const ratio = 1.992 + 0.016 * variation;
  const inharm = 0.06 + 0.14 * variation;
  const modHz = hz * ratio;
  const excHz = hz * (ratio + 1 + inharm);
  const shimHz = hz * (2 + 0.72 * inharm);
  // Keep sidebands below 0.45 * fs (R7, R9).
  const headroom = Math.max(0, (0.45 * rate - hz) / Math.max(1, modHz));
  const maxIndexRad = Math.min(2.2, Math.max(0.15, (headroom - 2) * 0.45));
  const index = Math.min(maxIndexRad, (0.65 + 1.15 * touch) * (0.85 + 0.3 * variation));
  const fb = 0.07 + 0.06 * touch;
  const contourDecay = Math.exp(-1 / ((0.09 + 0.24 * touch) * rate));
  const excDecay = Math.exp(-1 / (0.075 * rate));
  const atkSamples = Math.max(1, Math.round(0.005 * rate));
  const incC = hz / rate;
  const incM = modHz / rate;
  const incE = excHz / rate;
  const incS = shimHz / rate;
  const useExc = excHz < 0.44 * rate;
  const useShim = shimHz < 0.44 * rate;
  let pC = 0, pM = 0, pE = 0, pS = 0;
  let fb1 = 0, fb2 = 0;
  let contour = 1, excEnv = 1;
  for (let i = 0; i < len; i++) {
    const atk = i < atkSamples ? i / atkSamples : 1;
    let exc = 0;
    if (useExc) {
      pE += incE;
      if (pE >= 1) pE -= 1;
      exc = Math.sin(twoPi * pE) * 0.36 * excEnv;
    }
    pM += incM;
    if (pM >= 1) pM -= 1;
    const avgFb = 0.5 * (fb1 + fb2) * fb;
    const modPhase = pM + (exc + avgFb) / twoPi;
    const mod = Math.sin(twoPi * (modPhase - Math.floor(modPhase)));
    fb2 = fb1;
    fb1 = mod;

    pC += incC;
    if (pC >= 1) pC -= 1;
    const pmCycles = 0.9 * Math.tanh(((index * contour * mod) / twoPi) * 1.111);
    const cPhase = pC + pmCycles;
    const carrier = Math.sin(twoPi * (cPhase - Math.floor(cPhase)));

    let shimmer = 0;
    if (useShim) {
      pS += incS;
      if (pS >= 1) pS -= 1;
      const sPhase = pS + 0.25 * pmCycles;
      shimmer = Math.sin(twoPi * (sPhase - Math.floor(sPhase))) * (0.06 + 0.22 * inharm) * contour;
    }
    data[i] = atk * (carrier + shimmer) * 0.77;
    contour *= contourDecay;
    excEnv *= excDecay;
  }
  return buffer;
}

// Music-box tine, modeled as a clamped-free cantilever bar.
// Uses zero-crossing sine phasors (re = gain, im = 0, read im) to avoid clicks.
// audiolib:synthesis/modal-resonators#R16, N11; audiolib:synthesis/wood-mallet-percussion#R11, R20
function tineBoxNote(ctx, hz, seconds, touch, random) {
  const rate = ctx.sampleRate;
  const len = Math.max(1, Math.ceil(seconds * rate));
  const buffer = ctx.createBuffer(1, len, rate);
  const data = buffer.getChannelData(0);
  const twoPi = 2 * Math.PI;
  const modes = [
    [1.0, 2.2, 0.72],
    [1.0015, 1.4, 0.11],
    [6.267, 0.34, 0.24 * (0.45 + 0.55 * touch)],
    [17.55, 0.08, 0.09 * touch * touch],
  ];
  const state = [];
  for (const [ratio, t60, gain] of modes) {
    const f = hz * ratio;
    if (f >= 0.45 * rate) continue;
    const r = Math.exp(-6.907755278982137 / (t60 * rate));
    const th = twoPi * f / rate;
    state.push({ re: gain, im: 0, cr: r * Math.cos(th), ci: r * Math.sin(th) });
  }
  // 4 ms resonant pin-pluck tick at 3.2-5.4 kHz.
  const pinLen = Math.min(len, Math.ceil(0.006 * rate));
  const pinHz = Math.min(0.42 * rate, 3300 + 1800 * touch + 400 * random());
  const pinW = twoPi * pinHz / rate;
  const pinR = Math.exp(-6.907755278982137 / (0.004 * rate));
  let b1 = 0, b2 = 0;
  const c1 = 2 * pinR * Math.cos(pinW), c2 = pinR * pinR;
  for (let i = 0; i < len; i++) {
    let y = 0;
    for (let m = 0; m < state.length; m++) {
      const s = state[m];
      y += s.im;
      const nr = s.re * s.cr - s.im * s.ci;
      const ni = s.re * s.ci + s.im * s.cr;
      s.re = nr;
      s.im = ni;
    }
    if (i < pinLen) {
      const env = Math.sin(Math.PI * i / pinLen);
      const exc = (2 * random() - 1) * env * 0.16 * touch;
      const bp = exc + c1 * b1 - c2 * b2;
      b2 = b1;
      b1 = bp;
      y += bp * 0.22;
    }
    data[i] = y;
  }
  return buffer;
}

// Undercut marimba / hollow wood bar using verified mode
// ratios 1 : 4.0 : 9.8, decreasing T60s, and velocity-scaled half-sine mallet
// contact filtering. Zero-crossing sine phasors prevent onset clicks.
// audiolib:synthesis/wood-mallet-percussion#R2, R9, R11, R12, R13, R20
function marimbaNote(ctx, hz, seconds, touch, random) {
  const rate = ctx.sampleRate;
  const len = Math.max(1, Math.ceil(seconds * rate));
  const buffer = ctx.createBuffer(1, len, rate);
  const data = buffer.getChannelData(0);
  const twoPi = 2 * Math.PI;
  // Softer touch stretches mallet contact time T, darkening upper modes (-12 dB/doubling).
  const malletT = (3.4 - 1.7 * touch) * 0.001;
  const malletWeight = f => {
    const u = f * malletT;
    const denom = 1 - 4 * u * u;
    if (Math.abs(denom) < 1e-4) return Math.PI / 4;
    return Math.min(1, Math.abs(Math.cos(Math.PI * u) / denom));
  };
  const detune = 0.996 + 0.008 * random();
  const specs = [
    [1.0, 0.56, 0.78],
    [1.0, 0.92, 0.24], // Resonator tube reinforcement at fundamental only (R14).
    [4.0 * detune, 0.095, 0.34],
    [9.8 * detune, 0.042, 0.14],
  ];
  const state = [];
  for (const [ratio, t60, baseGain] of specs) {
    const f = hz * ratio;
    if (f >= 0.45 * rate) continue;
    const gain = baseGain * malletWeight(f);
    const r = Math.exp(-6.907755278982137 / (t60 * rate));
    const th = twoPi * f / rate;
    state.push({ re: gain, im: 0, cr: r * Math.cos(th), ci: r * Math.sin(th) });
  }
  const clickLen = Math.min(len, Math.ceil(malletT * rate));
  for (let i = 0; i < len; i++) {
    let y = 0;
    for (let m = 0; m < state.length; m++) {
      const s = state[m];
      y += s.im;
      const nr = s.re * s.cr - s.im * s.ci;
      const ni = s.re * s.ci + s.im * s.cr;
      s.re = nr;
      s.im = ni;
    }
    if (i < clickLen) {
      y += 0.12 * touch * Math.sin(Math.PI * i / clickLen) * (0.6 + 0.4 * (2 * random() - 1));
    }
    data[i] = y * 0.74;
  }
  return buffer;
}

// Struck-glass transient (2.71x/5.14x) over three bands of stretched,
// stereo-fanned additive rotors.
// audiolib:synthesis/wood-mallet-percussion#R11, R20
function seaGlassNote(ctx, hz, seconds, touch, random) {
  const rate = ctx.sampleRate;
  const len = Math.max(1, Math.ceil(seconds * rate));
  const buffer = ctx.createBuffer(2, len, rate);
  const left = buffer.getChannelData(0);
  const right = buffer.getChannelData(1);
  const twoPi = 2 * Math.PI;
  const stretch = 16;
  // Dominant partial cluster across 3 decay bands.
  const partials = [
    [1, 0.62, 2.3],
    [2, 0.34, 1.8],
    [3, 0.16, 1.2],
    [6, 0.24 * (0.4 + 0.6 * touch), 0.72],
    [9, 0.14 * touch, 0.42],
    [14, 0.08 * touch * touch, 0.22],
  ];
  const rotors = [];
  for (let idx = 0; idx < partials.length; idx++) {
    const [n, gain, t60] = partials[idx];
    const scatter = (random() - 0.5) * 8;
    const f = hz * n ** (1 + 0.00052 * stretch) * 2 ** (scatter / 1200);
    if (f >= 0.45 * rate) continue;
    const r = Math.exp(-6.907755278982137 / (t60 * rate));
    const th = twoPi * f / rate;
    const pan = idx === 0 ? 0 : Math.sin((idx + 1) * 2.41) * 0.58;
    const gl = Math.cos((pan + 1) * Math.PI / 4);
    const gr = Math.sin((pan + 1) * Math.PI / 4);
    rotors.push({ re: gain, im: 0, cr: r * Math.cos(th), ci: r * Math.sin(th), gl, gr });
  }
  // Glass mallet transient (2.71x and 5.14x inharmonic pings).
  const hits = [];
  for (const [ratio, decayRate, amp] of [[2.71, 45, 0.32 * touch], [5.14, 77, 0.18 * touch]]) {
    const f = hz * ratio;
    if (f >= 0.45 * rate) continue;
    const r = Math.exp(-decayRate / rate);
    const th = twoPi * f / rate;
    hits.push({ re: amp, im: 0, cr: r * Math.cos(th), ci: r * Math.sin(th) });
  }
  const atk = Math.max(1, Math.round(0.004 * rate));
  for (let i = 0; i < len; i++) {
    const env = i < atk ? i / atk : 1;
    let l = 0, rSum = 0;
    for (let m = 0; m < rotors.length; m++) {
      const s = rotors[m];
      const nr = s.re * s.cr - s.im * s.ci;
      const ni = s.re * s.ci + s.im * s.cr;
      s.re = nr;
      s.im = ni;
      l += ni * s.gl;
      rSum += ni * s.gr;
    }
    let ping = 0;
    for (let h = 0; h < hits.length; h++) {
      const s = hits[h];
      const nr = s.re * s.cr - s.im * s.ci;
      const ni = s.re * s.ci + s.im * s.cr;
      s.re = nr;
      s.im = ni;
      ping += ni;
    }
    left[i] = env * (l + ping * 0.55) * 0.66;
    right[i] = env * (rSum + ping * 0.45) * 0.66;
  }
  return buffer;
}

// Modal singing bowl with Chaigne damping
// T60(f) = 1 / (b1 + 1.03e-7 * f^2) and stereo-rotating doublet pairs.
// audiolib:synthesis/modal-resonators#R12, R15; audiolib:synthesis/wood-mallet-percussion#R20
function glassBowlNote(ctx, hz, seconds, touch, random) {
  const rate = ctx.sampleRate;
  const len = Math.max(1, Math.ceil(seconds * rate));
  const buffer = ctx.createBuffer(2, len, rate);
  const left = buffer.getChannelData(0);
  const right = buffer.getChannelData(1);
  const twoPi = 2 * Math.PI;
  // Scale b1 for musical 2.5-3.5 s lo-fi phrasing while preserving f^2 upper rolloff.
  const b1 = 0.34;
  const b3 = 1.03e-7;
  // Doublet splits stay safely below critical-band roughness (audiolib:synthesis/modal-resonators#O1).
  const pairs = [
    [1.0, 1.05 + 0.35 * random(), 0.62, 0.48],
    [2.72, 1.8 + 0.5 * random(), 0.14 * (0.4 + 0.6 * touch), 0.58],
    [5.14, 2.4 + 0.6 * random(), 0.05 * touch, 0.65],
  ];
  const modes = [];
  for (const [ratio, beatHz, amp, lean] of pairs) {
    const fA = hz * ratio;
    const fB = fA + beatHz;
    if (fB >= 0.45 * rate) continue;
    const t60A = 1 / (b1 + b3 * fA * fA);
    const t60B = t60A * 0.68; // Beat fades gently into a pure ringing tail.
    for (const [f, t60, g, pan] of [[fA, t60A, amp, -lean], [fB, t60B, amp * 0.64, lean]]) {
      const r = Math.exp(-6.907755278982137 / (t60 * rate));
      const th = twoPi * f / rate;
      modes.push({
        re: g, im: 0, cr: r * Math.cos(th), ci: r * Math.sin(th),
        gl: Math.cos((pan + 1) * Math.PI / 4),
        gr: Math.sin((pan + 1) * Math.PI / 4),
      });
    }
  }
  const atk = Math.max(1, Math.round(0.014 * rate));
  for (let i = 0; i < len; i++) {
    const env = i < atk ? 0.5 * (1 - Math.cos(Math.PI * i / atk)) : 1;
    let l = 0, rSum = 0;
    for (let m = 0; m < modes.length; m++) {
      const s = modes[m];
      const nr = s.re * s.cr - s.im * s.ci;
      const ni = s.re * s.ci + s.im * s.cr;
      s.re = nr;
      s.im = ni;
      l += ni * s.gl;
      rSum += ni * s.gr;
    }
    left[i] = env * l * 0.62;
    right[i] = env * rSum * 0.62;
  }
  return buffer;
}

// Pre-rendered PhISEM stochastic shaker / tambourine hit (Sample Pack Machine cookbook).
// audiolib:synthesis/drums-hats-cymbals#N25
function phisemHit(ctx, kind, random) {
  const rate = ctx.sampleRate;
  const tamb = kind === "Tambourine";
  const dur = tamb ? 0.24 : 0.17;
  const len = Math.ceil(dur * rate);
  const buffer = ctx.createBuffer(1, len, rate);
  const data = buffer.getChannelData(0);
  const twoPi = 2 * Math.PI;
  const res = tamb
    ? [[2300, 0.96, 0.35], [5600, 0.985, 0.48], [8100, 0.985, 0.32]]
    : [[3200, 0.955, 0.65], [5400, 0.93, 0.35]];
  const filters = res
    .filter(([f]) => f < 0.44 * rate)
    .map(([f, rBase, gain]) => {
      // Normalize pole radius to actual sample rate from 44.1 kHz nominal.
      const r = rBase ** (44100 / rate);
      return { c1: 2 * r * Math.cos(twoPi * f / rate), c2: r * r, y1: 0, y2: 0, gain };
    });
  const sysDecay = (tamb ? 0.9988 : 0.9985) ** (44100 / rate);
  const sndDecay = (tamb ? 0.96 : 0.95) ** (44100 / rate);
  const prob = (tamb ? 0.032 : 0.055) * (44100 / rate);
  let shake = 1.0;
  let snd = 0;
  const atk = Math.max(1, Math.round((tamb ? 0.003 : 0.012) * rate));
  for (let i = 0; i < len; i++) {
    shake *= sysDecay;
    if (random() < prob) snd += shake;
    snd *= sndDecay;
    const exc = snd * (2 * random() - 1);
    let y = 0;
    for (let k = 0; k < filters.length; k++) {
      const f = filters[k];
      const out = exc + f.c1 * f.y1 - f.c2 * f.y2;
      f.y2 = f.y1;
      f.y1 = out;
      y += out * f.gain;
    }
    const env = i < atk ? i / atk : 1;
    data[i] = Math.tanh(y * 0.18) * env;
  }
  return buffer;
}

// Analytic PeriodicWave bank for Halcyon keys.
// Cached per AudioContext; Web Audio automatically band-limits PeriodicWave.
function halcyonWaves(ctx) {
  const N = 64;
  function make(fn, cosine = false) {
    const real = new Float32Array(N + 1);
    const imag = new Float32Array(N + 1);
    for (let k = 1; k <= N; k++) {
      const v = fn(k);
      if (cosine) real[k] = v;
      else imag[k] = v;
    }
    return ctx.createPeriodicWave(real, imag);
  }
  const gauss = (k, mu, sig) => Math.exp(-0.5 * ((k - mu) / sig) ** 2);
  return {
    velvet: make(k => (k % 2 ? 1 : 0.47) / k ** 1.28),
    pulse27: make(k => Math.sin(0.27 * Math.PI * k) / k, true),
    pulse43: make(k => Math.sin(0.43 * Math.PI * k) / k, true),
    reed: make(k => ((k % 2 ? 0.95 : 0.08) * (1 + 1.4 * gauss(k, 5, 1.6))) / k),
    bell: make(k => ({ 1: 1, 2: 0.54, 5: 0.305, 7: 0.39, 11: 0.095, 16: 0.06 }[k] || 0)),
    choir: make(k => k === 1 ? 1
      : (0.14 + 1.82 * gauss(k, 3.4, 1.1) + 2.95 * gauss(k, 8.6, 1.6) + 2.3 * gauss(k, 14, 1.7)) / k),
    // Quadrature triangle waves (0 deg cosine, 90 deg sine) for Juno-60 BBD chorus.
    // audiolib:fx/delay-chorus-bbd#R7, R13; audiolib:web/web-audio-dsp#R15
    triCos: make(k => k % 2 ? 1 / (k * k) : 0, true),
    triSin: make(k => k % 2 ? (((k - 1) >> 1) % 2 ? -1 : 1) / (k * k) : 0, false),
  };
}

// Offline 8-line Householder FDN impulse response.
// Whole-sample lengths preserve exact T60 without linear-read damping loss.
// audiolib:fx/fdn-reverb#R1, R3, R4, R8, R9, R15, R18, N1, N12, N13
function fdnRoom(ctx, t60, size, damp, shimmerMix = 0) {
  const rate = ctx.sampleRate;
  const len = Math.floor(rate * Math.min(3.0, Math.max(1.4, t60 * 0.9)));
  const buffer = ctx.createBuffer(2, len, rate);
  const outL = buffer.getChannelData(0);
  const outR = buffer.getChannelData(1);

  // 3 series input allpasses (g = 0.7) break up metallic percussion flutter.
  const apLens = [142, 379, 107].map(n => Math.max(8, Math.round(n * rate / 48000)));
  const apBufs = apLens.map(n => new Float32Array(n));
  const apIdx = new Int32Array(3);

  // 8 prime base lengths scaled by size and rounded to whole samples (R9).
  const base = [1237, 1381, 1607, 1811, 2053, 2251, 2503, 2749];
  const lineLens = base.map(n => Math.max(64, Math.round(n * size * rate / 48000)));
  const lines = lineLens.map(n => new Float32Array(n));
  const idx = new Int32Array(8);
  const gains = lineLens.map(L => 10 ** (-3 * L / (t60 * rate)));
  const kIn = [1.0, 0.9, 0.85, 0.95, 0.9, 1.0, 0.95, 0.85];
  const lp = new Float32Array(8);
  const o = new Float32Array(8);
  const dampKeep = 1 - Math.min(0.65, Math.max(0.05, damp * 0.6));

  // Early discrete studio reflections precede the diffuse tank.
  const earlyL = [[0.012, 0.34], [0.029, -0.21], [0.047, 0.14]];
  const earlyR = [[0.017, 0.32], [0.035, -0.19], [0.053, 0.13]];
  for (const [t, g] of earlyL) {
    const pos = Math.round(t * rate);
    if (pos < len) outL[pos] += g;
  }
  for (const [t, g] of earlyR) {
    const pos = Math.round(t * rate);
    if (pos < len) outR[pos] += g;
  }

  for (let i = 0; i < len; i++) {
    let x = i === 0 ? 1.0 : 0.0;
    for (let a = 0; a < 3; a++) {
      const buf = apBufs[a];
      const p = apIdx[a];
      const d = buf[p];
      const v = x + 0.7 * d;
      buf[p] = v;
      x = d - 0.7 * v;
      apIdx[a] = p + 1 < buf.length ? p + 1 : 0;
    }
    let sum = 0;
    for (let l = 0; l < 8; l++) {
      const raw = lines[l][idx[l]];
      lp[l] += dampKeep * (raw - lp[l]);
      if (Math.abs(lp[l]) < 1e-20) lp[l] = 0;
      o[l] = lp[l];
      sum += o[l];
    }
    const house = 0.25 * sum;
    for (let l = 0; l < 8; l++) {
      lines[l][idx[l]] = gains[l] * (o[l] - house) + x * kIn[l];
      idx[l] = idx[l] + 1 < lineLens[l] ? idx[l] + 1 : 0;
    }
    // Alternating-sign decorrelated stereo taps (N13).
    outL[i] += 0.35 * (o[0] + o[2] + o[4] + o[6] - 0.5 * (o[1] + o[5]));
    outR[i] += 0.35 * (o[1] + o[3] + o[5] + o[7] - 0.5 * (o[0] + o[4]));
  }

  // Optional dark octave-up shimmer blend for Dissolve-style breakdown clouds.
  if (shimmerMix > 0) {
    const shL = new Float32Array(len);
    const shR = new Float32Array(len);
    const delayStart = Math.floor(0.055 * rate);
    let lpL = 0, lpR = 0;
    const cut = 1 - Math.exp(-2 * Math.PI * 2600 / rate);
    for (let i = delayStart; i < len; i++) {
      const src = (i - delayStart) * 2;
      if (src >= len - 1) break;
      const env = Math.sin(Math.PI * Math.min(1, (i - delayStart) / (0.18 * rate)) * 0.5);
      lpL += cut * (outR[src] - lpL);
      lpR += cut * (outL[src] - lpR);
      shL[i] = lpL * env;
      shR[i] = lpR * env;
    }
    for (let i = 0; i < len; i++) {
      outL[i] += shL[i] * shimmerMix;
      outR[i] += shR[i] * shimmerMix;
    }
  }

  // Normalize stereo IR energy independently of sample rate.
  let energy = 0;
  for (let i = 0; i < len; i++) energy += outL[i] * outL[i] + outR[i] * outR[i];
  const scale = energy > 0 ? 0.56 / Math.sqrt(energy * 0.5) : 1;
  // Short fade-out at end avoids truncation click.
  const fade = Math.min(len, Math.floor(0.04 * rate));
  for (let i = 0; i < len; i++) {
    const tail = i > len - fade ? (len - i) / fade : 1;
    outL[i] *= scale * tail;
    outR[i] *= scale * tail;
  }
  return buffer;
}

// Pre-rendered stereo Vinyl + 6-band Rainfall meadow bed (VinylEngine + Rainfall).
// Mixed strictly POST-reverb and POST-delay (audiolib:fx/vinyl-noise#R3, R4, R11).
function vinylRainBuffer(ctx, random) {
  const rate = ctx.sampleRate;
  const seconds = 5.4; // Exact 3 rotations at 33 1/3 RPM (1.8 s/rev, #R12).
  const len = Math.floor(seconds * rate);
  const buffer = ctx.createBuffer(2, len, rate);
  const L = buffer.getChannelData(0);
  const R = buffer.getChannelData(1);
  const twoPi = 2 * Math.PI;
  // 4 soft Rain bands with frequency-dependent stereo decorrelation (Rainfall Meadow).
  const bands = [
    [420, 0.85, 0.24, 0.82],
    [1180, 1.05, 0.28, 0.58],
    [2900, 1.12, 0.20, 0.34],
    [5600, 1.15, 0.12, 0.16],
  ].filter(([f]) => f < 0.43 * rate).map(([f, q, gain, corr]) => {
    const w = twoPi * f / rate;
    const alpha = Math.sin(w) / (2 * q);
    const a0 = 1 + alpha;
    return {
      b0: alpha / a0, b2: -alpha / a0, a1: (-2 * Math.cos(w)) / a0, a2: (1 - alpha) / a0,
      gain, corr, s: Math.sqrt(1 - corr * corr),
      lx1: 0, lx2: 0, ly1: 0, ly2: 0, rx1: 0, rx2: 0, ry1: 0, ry2: 0,
    };
  });
  const rotW = twoPi / (1.8 * rate); // 33 1/3 RPM platter breathing (#N10).
  const clickProb = 5.5 / rate; // Bernoulli Poisson dust arrivals (#R3).
  let clickRem = 0, clickAmp = 0, clickPan = 0, clickLp = 0, clickMode = 0;
  for (let i = 0; i < len; i++) {
    const common = 2 * random() - 1;
    const indL = 2 * random() - 1;
    const indR = 2 * random() - 1;
    let sumL = 0, sumR = 0;
    for (let k = 0; k < bands.length; k++) {
      const b = bands[k];
      const xL = b.corr * common + b.s * indL;
      const xR = b.corr * common + b.s * indR;
      const yL = b.b0 * xL + b.b2 * b.lx2 - b.a1 * b.ly1 - b.a2 * b.ly2;
      b.lx2 = b.lx1; b.lx1 = xL; b.ly2 = b.ly1; b.ly1 = yL;
      const yR = b.b0 * xR + b.b2 * b.rx2 - b.a1 * b.ry1 - b.a2 * b.ry2;
      b.rx2 = b.rx1; b.rx1 = xR; b.ry2 = b.ry1; b.ry1 = yR;
      sumL += yL * b.gain;
      sumR += yR * b.gain;
    }
    const am = 1 + 0.17 * Math.sin(i * rotW);
    let dustL = 0, dustR = 0;
    if (clickRem <= 0 && random() < clickProb) {
      clickRem = 3 + Math.floor(random() * 8); // 3-10 sample burst (#N7).
      clickAmp = 0.06 * 10 ** ((random() * 14 - 7) / 20);
      clickPan = (random() - 0.5) * 0.8;
      clickMode = Math.floor(random() * 3); // 0 tick, 1 pop, 2 crackle.
      clickLp = 0;
    }
    if (clickRem > 0) {
      const raw = (2 * random() - 1) * clickAmp;
      const coeff = clickMode === 1 ? 0.18 : 0.55;
      clickLp += coeff * (raw - clickLp);
      const shaped = clickMode === 0 ? raw - clickLp : clickLp;
      dustL = shaped * (0.5 - clickPan * 0.5);
      dustR = shaped * (0.5 + clickPan * 0.5);
      clickRem--;
    }
    L[i] = sumL * am * 0.22 + dustL;
    R[i] = sumR * am * 0.22 + dustR;
  }
  // Crossfade seam smoothly so looping never clicks (#R12).
  const seam = Math.min(2048, Math.floor(0.03 * rate));
  for (let i = 0; i < seam; i++) {
    const t = i / seam;
    L[i] = L[i] * t + L[len - seam + i] * (1 - t);
    R[i] = R[i] * t + R[len - seam + i] * (1 - t);
  }
  return buffer;
}

// Each hit gets its own gain so a new velocity never steps on a ringing tail.
// audiolib:web/web-audio#R1, R2, R6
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
// audiolib:web/web-audio#R9, R10
function smooth(gain, value, time) {
  gain.setTargetAtTime(value, time, 0.03 / 4.605);
}

// Asymmetric warm saturation curve normalized over both halves to prevent overshoot.
// audiolib:dsp/nonlinear-stages#R12, R25; audiolib:web/web-audio-dsp#R20
function asymmetricCurve(drive, bias, points = 8193) {
  const raw = new Float32Array(points);
  const zero = Math.tanh(bias);
  let maxAbs = 0;
  for (let i = 0; i < points; i++) {
    const x = (2 * i) / (points - 1) - 1;
    const y = Math.tanh(drive * x + bias) - zero;
    raw[i] = y;
    const a = Math.abs(y);
    if (a > maxAbs) maxAbs = a;
  }
  const scale = maxAbs > 0 ? 1 / maxAbs : 1;
  for (let i = 0; i < points; i++) raw[i] *= scale;
  return raw;
}

// SP-1200 inspired 12-bit staircase curve (audiolib:synthesis/drum-machine-character#R1, N5).
function grit12BitCurve(points = 8193) {
  return Float32Array.from({ length: points }, (_, i) => {
    const x = (2 * i) / (points - 1) - 1;
    return Math.round(x * 2048) / 2048;
  });
}

function createMaster(ctx) {
  // 16 Hz Butterworth DC blocker preserves the 38 Hz 15 ips tape head bump.
  // audiolib:dsp/nonlinear-stages#R2, R26; audiolib:fx/tape-transport-noise#R1, R3, P1
  const input = new BiquadFilterNode(ctx, { type: "highpass", frequency: 16, Q: -3.01 });
  const headBump = new BiquadFilterNode(ctx, { type: "peaking", frequency: 38, Q: 1.0, gain: 1.8 });
  const tone = new BiquadFilterNode(ctx, { frequency: Math.min(9600, ctx.sampleRate * 0.45), Q: -3.01 });
  // Oversample the soft clipper to reduce aliasing (audiolib:web/web-audio-dsp#R17).
  const curve = Float32Array.from({ length: 16385 }, (_, i) => 0.86 * Math.tanh(1.55 * (i / 8192 - 1)));
  const warmth = new WaveShaperNode(ctx, { curve, oversample: "4x" });
  const volume = new GainNode(ctx);
  input.connect(headBump).connect(tone).connect(warmth).connect(volume).connect(ctx.destination);
  return { input, volume };
}

// Juno-60 style quadrature triangle BBD chorus on synth chords.
// Dry center survives mono playback; 180 Hz HPF prevents coherent LF boost.
// audiolib:fx/delay-chorus-bbd#R7, R8, R13, R25
function chorus(ctx, destination, waves) {
  const dry = new GainNode(ctx);
  dry.connect(new GainNode(ctx, { gain: 0.8 })).connect(destination);
  const send = new BiquadFilterNode(ctx, {
    type: "highpass", frequency: 180, Q: -3.01, channelCount: 1, channelCountMode: "explicit",
  });
  const bbdTone = new BiquadFilterNode(ctx, {
    type: "lowpass", frequency: Math.min(6800, ctx.sampleRate * 0.45), Q: -3.01,
  });
  dry.connect(send).connect(bbdTone);
  const stereo = new ChannelMergerNode(ctx, { numberOfInputs: 2 });
  const start = ctx.currentTime;
  const w = waves || halcyonWaves(ctx);
  for (let i = 0; i < 2; i++) {
    const tap = new DelayNode(ctx, { maxDelayTime: 0.025, delayTime: 0.012 });
    const lfo = new OscillatorNode(ctx, { frequency: 0.55 });
    lfo.setPeriodicWave(i ? w.triSin : w.triCos);
    lfo.connect(new GainNode(ctx, { gain: 0.00135 })).connect(tap.delayTime);
    lfo.start(start);
    bbdTone.connect(tap).connect(stereo, 0, i);
  }
  const wet = new GainNode(ctx, { gain: 0.24 });
  stereo.connect(wet).connect(destination);
  dry.wet = wet;
  return dry;
}

// Unity slope around zero. Only louder harmonic peaks round off. This is
// a tape-style soft knee, separate from transport wow and flutter.
// audiolib:dsp/nonlinear-stages#R9, R25
function tapeColor(ctx) {
  const curve = Float32Array.from({ length: 8193 }, (_, i) => Math.tanh(3.6 * (i / 4096 - 1)) / 3.6);
  return new WaveShaperNode(ctx, { curve, oversample: "4x" });
}

// Exact-inverse pre/de-emphasis around tape saturation so highs compress first
// while small-signal response stays flat (fixes Ferric E177).
// audiolib:fx/tape-hysteresis#R11, G8
function tapeStage(ctx) {
  const pre = new BiquadFilterNode(ctx, { type: "highshelf", frequency: 1400, gain: 4.2 });
  const sat = tapeColor(ctx);
  const de = new BiquadFilterNode(ctx, { type: "highshelf", frequency: 1400, gain: -4.2 });
  pre.connect(sat).connect(de);
  return { input: pre, output: de };
}

function createStudio(ctx, beat, random) {
  const { input, volume } = createMaster(ctx);
  const waves = halcyonWaves(ctx);
  const hzLimit = ctx.sampleRate * 0.45;

  // The lead, kick and bass bypass the backing filter. Only cymbals and
  // shakers see the high shelf, so a dark hat pass keeps the snare intact.
  const keys = new BiquadFilterNode(ctx, { type: "lowpass", frequency: Math.min(5400, hzLimit), Q: -3.01 });
  const hats = new BiquadFilterNode(ctx, { type: "highshelf", frequency: Math.min(4200, hzLimit), gain: 0 });
  const bassColor = new BiquadFilterNode(ctx, { type: "highshelf", frequency: 155, gain: 0 });
  const synth = chorus(ctx, keys, waves);
  const echoSend = new GainNode(ctx);
  const drumRoom = new GainNode(ctx, { gain: 0.32 });
  const guitarBody = new BiquadFilterNode(ctx, { type: "peaking", frequency: 198, Q: 2.4, gain: 2.7 });
  const neck = new BiquadFilterNode(ctx, { type: "peaking", frequency: 423, Q: 2, gain: 1.6 });
  guitarBody.connect(neck).connect(keys);

  // Shared nonlinearities for analog bass and vintage Halcyon converter age.
  const bassCurve = asymmetricCurve(2.0, 0.16);

  const halcyonAge = new WaveShaperNode(ctx, {
    curve: Float32Array.from({ length: 8193 }, (_, i) => {
      const x = (2 * i) / 8192 - 1;
      const q = Math.round(x * 127) / 127;
      return x + 0.14 * (q - x);
    }),
    oversample: "none",
  });
  halcyonAge.connect(synth);

  const drums = new GainNode(ctx);
  const percussionTone = new BiquadFilterNode(ctx, { frequency: Math.min(7500, hzLimit), Q: -3.01 });
  // Keep the initial stick impact and bring up quieter wire and skin tails
  // in parallel. The bass and kick bypass this short, driven room.
  const crush = new WaveShaperNode(ctx, {
    curve: Float32Array.from({ length: 8193 }, (_, i) => 0.136 * Math.tanh(10 * (i / 4096 - 1))),
    oversample: "4x",
  });
  // Optional subtle SP-1200 12-bit parallel grit filtered at 10.5 kHz.
  // audiolib:synthesis/drum-machine-character#R1, R2
  const spGrit = new WaveShaperNode(ctx, { curve: grit12BitCurve(), oversample: "none" });
  const spLp = new BiquadFilterNode(ctx, { frequency: Math.min(10500, hzLimit), Q: -3.01 });
  const spGain = new GainNode(ctx, { gain: 0.08 });

  const accents = new GainNode(ctx);
  const duck = new GainNode(ctx);
  const lowEnd = new GainNode(ctx);
  bassColor.connect(lowEnd);
  hats.connect(drums);
  lowEnd.connect(input);
  drums.connect(percussionTone);
  percussionTone.connect(new GainNode(ctx, { gain: 0.70 })).connect(input);
  percussionTone.connect(crush).connect(new GainNode(ctx, { gain: 0.42 })).connect(input);
  percussionTone.connect(spGrit).connect(spLp).connect(spGain).connect(input);
  duck.connect(new GainNode(ctx, { gain: 1.11 })).connect(input);

  // Worn tape on the harmonic bus only (BloomEffect Solid Lows principle).
  // Kick and bass stay rock-solid centered. Exact-inverse pre/de-emphasis
  // makes chord highs kiss the tape knee first.
  const tape = new DelayNode(ctx, { delayTime: 0.008, maxDelayTime: 0.025 });
  accents.connect(tape);
  const wowLfo1 = new OscillatorNode(ctx, { frequency: 0.29 });
  const wowLfo2 = new OscillatorNode(ctx, { frequency: 0.53 });
  const flutLfo = new OscillatorNode(ctx, { frequency: 7.91 });
  const wowGain = new GainNode(ctx, { gain: 0.00105 });
  wowLfo1.connect(wowGain).connect(tape.delayTime);
  wowLfo2.connect(new GainNode(ctx, { gain: 0.00042 })).connect(tape.delayTime);
  flutLfo.connect(new GainNode(ctx, { gain: 0.000032 })).connect(tape.delayTime);
  wowLfo1.start();
  wowLfo2.start();
  flutLfo.start();

  const tapeSat = tapeStage(ctx);
  const rolloff = new BiquadFilterNode(ctx, { frequency: Math.min(4720, hzLimit), Q: -3.01 });
  // Gentle MasterSweep-inspired DJ highpass for subtle transition lifts (Q -3.01).
  const djHp = new BiquadFilterNode(ctx, { type: "highpass", frequency: 24, Q: -3.01 });
  keys.connect(tape).connect(tapeSat.input);
  tapeSat.output.connect(rolloff).connect(djHp);

  // L/R = mono + width * (original - mono). Both branches sum to the
  // same center at every width. Bass and kick never enter this matrix.
  const spread = new GainNode(ctx);
  const center = new GainNode(ctx, { gain: 0, channelCount: 1, channelCountMode: "explicit" });
  djHp.connect(spread).connect(duck);
  djHp.connect(center).connect(duck);

  // 4-stage cascaded stereo ping-pong tape/dub echo (DAG, zero cycles).
  // Each repeat passes through progressively darker lowpass, unity-slope
  // 4x tape saturation tanh(1.2x)/1.2, and independent-phase slow tape wander.
  // Eliminates Chromium cycle-break 128-sample nondeterminism while guaranteeing decay.
  // audiolib:fx/delay-chorus-bbd#R15, R16, R20, N24
  const dark = new BiquadFilterNode(ctx, { frequency: Math.min(1850, hzLimit), Q: -3.01 });
  const echoHp = new BiquadFilterNode(ctx, { type: "highpass", frequency: 180, Q: -3.01 });
  accents.connect(echoSend).connect(dark).connect(echoHp);

  const unityLoopCurve = Float32Array.from({ length: 8193 }, (_, i) => Math.tanh(1.2 * (i / 4096 - 1)) / 1.2);
  const tapTime = Math.max(0.01, beat * 0.75);
  const echoFbNodes = [];
  const echoSpecs = [
    { pan: 0.46, gain: 0.20, lfoHz: 0.23, lpHz: 2600 },
    { pan: -0.38, gain: 0.20, lfoHz: 0.301, lpHz: 2100 },
    { pan: 0.36, gain: 0.18, lfoHz: 0.19, lpHz: 1650 },
    { pan: -0.30, gain: 0.15, lfoHz: 0.271, lpHz: 1350 },
  ];
  let echoHead = echoHp;
  for (let i = 0; i < echoSpecs.length; i++) {
    const spec = echoSpecs[i];
    const del = new DelayNode(ctx, { delayTime: tapTime, maxDelayTime: 2 });
    const lfo = new OscillatorNode(ctx, { frequency: spec.lfoHz });
    lfo.connect(new GainNode(ctx, { gain: 0.00075 })).connect(del.delayTime);
    lfo.start();
    echoHead.connect(del);
    del.connect(new StereoPannerNode(ctx, { pan: spec.pan }))
      .connect(new GainNode(ctx, { gain: spec.gain })).connect(tape);
    if (i < echoSpecs.length - 1) {
      const lp = new BiquadFilterNode(ctx, { frequency: Math.min(spec.lpHz, hzLimit), Q: -3.01 });
      const shaper = new WaveShaperNode(ctx, { curve: unityLoopCurve, oversample: "4x" });
      const fb = new GainNode(ctx, { gain: 0.42 });
      del.connect(lp).connect(shaper).connect(fb);
      echoFbNodes.push(fb);
      echoHead = fb;
    }
  }

  // Generate session-level noise, PhISEM percussion, 8-line Householder FDN
  // room + shimmer IRs, and post-reverb vinyl/rain meadow bed once per session.
  const noise = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate);
  const data = noise.getChannelData(0);
  for (let i = 0; i < data.length; i++) data[i] = 2 * random() - 1;
  const shakerHits = Array.from({ length: 4 }, () => phisemHit(ctx, "Shaker", random));
  const tambHits = Array.from({ length: 3 }, () => phisemHit(ctx, "Tambourine", random));

  // Aux-send 8-line Householder FDN reverb (HPF 240 Hz, LPF 3600 Hz, ducked return).
  // 1.55 s T60 / 1.6 s IR suits a boom-bap room (audiolib:fx/fdn-reverb#R28, R29).
  const room = fdnRoom(ctx, 1.55, 0.55, 0.36, 0);
  const reverb = new ConvolverNode(ctx, { buffer: room, disableNormalization: true });
  const roomHp = new BiquadFilterNode(ctx, { type: "highpass", frequency: 240, Q: -3.01 });
  const roomTone = new BiquadFilterNode(ctx, { frequency: Math.min(3600, hzLimit), Q: -3.01 });
  const roomDuck = new GainNode(ctx, { gain: 1 });
  djHp.connect(roomHp);
  percussionTone.connect(drumRoom).connect(roomHp);
  roomHp.connect(reverb).connect(roomTone).connect(roomDuck).connect(new GainNode(ctx, { gain: 0.44 })).connect(input);

  // Secondary Dissolve-inspired shimmer wash opened only in breakdowns/bridges.
  const shimmerBuf = fdnRoom(ctx, 2.6, 0.78, 0.45, 0.24);
  const shimmerConv = new ConvolverNode(ctx, { buffer: shimmerBuf, disableNormalization: true });
  const shimmerSend = new GainNode(ctx, { gain: 0 });
  const shimmerHp = new BiquadFilterNode(ctx, { type: "highpass", frequency: 320, Q: -3.01 });
  const shimmerLp = new BiquadFilterNode(ctx, { frequency: Math.min(3100, hzLimit), Q: -3.01 });
  djHp.connect(shimmerSend).connect(shimmerHp).connect(shimmerConv).connect(shimmerLp)
    .connect(new GainNode(ctx, { gain: 0.36 })).connect(input);

  // Breathing vinyl/rain meadow bed mixed strictly POST-reverb/delay (starts silent).
  // audiolib:fx/vinyl-noise#R11
  const rainBuf = vinylRainBuffer(ctx, random);
  const rainSrc = new AudioBufferSourceNode(ctx, { buffer: rainBuf, loop: true });
  const rainGain = new GainNode(ctx, { gain: 0 });
  rainSrc.connect(rainGain).connect(input);
  rainSrc.start();

  // audiolib:web/web-audio#R11, R12
  // Anchor once, then join bar endpoints on the audio clock. Reading .value
  // again here would read the current sound, several bars behind the queue.
  const automated = [
    keys.frequency, hats.gain, bassColor.gain, echoSend.gain, drumRoom.gain,
    spread.gain, center.gain, shimmerSend.gain, synth.wet.gain, rolloff.frequency,
    ...echoFbNodes.map(n => n.gain), djHp.frequency, rainGain.gain, spGain.gain,
  ];
  let automationStarted = false;
  function automate(target, start) {
    const end = start + 4 * beat;
    if (!automationStarted) {
      for (const param of automated) param.setValueAtTime(param.value, start);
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
    if (target.shimmer !== undefined) {
      shimmerSend.gain.linearRampToValueAtTime(Math.max(0, Math.min(0.45, target.shimmer)), end);
    }
    if (target.chorus !== undefined) {
      synth.wet.gain.linearRampToValueAtTime(Math.max(0.1, Math.min(0.42, target.chorus)), end);
    }
    if (target.tapeWear !== undefined) {
      const wear = Math.max(0, Math.min(1, target.tapeWear));
      const tapeHz = Math.min(hzLimit, Math.max(2600, 6200 * (3800 / 6200) ** wear));
      rolloff.frequency.exponentialRampToValueAtTime(tapeHz, end);
    }
    if (target.echoFb !== undefined) {
      // Strictly below 0.65 with unity-slope shaper so cascading repeats always decay (#R15, R16).
      const fb = Math.max(0.18, Math.min(0.62, target.echoFb * 1.35));
      for (const n of echoFbNodes) n.gain.linearRampToValueAtTime(fb, end);
    }
    if (target.djHp !== undefined) {
      const hpHz = Math.min(520, Math.max(20, target.djHp));
      djHp.frequency.exponentialRampToValueAtTime(hpHz, end);
    }
    if (target.rain !== undefined) {
      rainGain.gain.linearRampToValueAtTime(Math.max(0, Math.min(0.12, target.rain)), end);
    }
    if (target.grit !== undefined) {
      spGain.gain.linearRampToValueAtTime(Math.max(0.02, Math.min(0.18, target.grit)), end);
    }
  }

  let sources;
  function play(source, output, time, peak, attack, length, sustain, release) {
    const amp = new GainNode(ctx);
    source.connect(amp).connect(output);
    const end = envelope(amp.gain, time, peak, attack, length, sustain, release);
    if (source.buffer === noise) source.start(time, random() * 0.4);
    else source.start(time);
    source.stop(end);
    sources.push(source);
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

  // Per-key cumulative Reliquary tape wear for Tape strings (subtle aging across a session).
  const tapeWear = new Map();
  let previousBass;
  function pitched(event, time) {
    const { voice, note, length, pan, velocity: v } = event;
    const bass = ["Upright", "Sub", "Finger bass", "Analog bass"].includes(voice);
    const muted = voice === "Muted guitar";
    const guitar = muted || voice === "Nylon guitar";
    const output = bass ? bassColor : new StereoPannerNode(ctx, { pan });
    const lead = ["Vibraphone", "Hollow pluck", "Soft synth", "Bamboo flute", "Muted brass",
      "Music box", "Sea glass", "Glass bowl"].includes(voice);
    if (!bass) {
      const level = new GainNode(ctx, { gain: event.level ?? 1 });
      const bus = voice === "Halcyon keys" ? halcyonAge
        : (voice === "Pulse synth" || voice === "Soft focus") ? synth
        : lead ? accents : guitar ? guitarBody : keys;
      output.connect(level).connect(bus);
      // Only this note feeds the extra delay. Earlier tails stay intact.
      if (event.echo) level.connect(new GainNode(ctx, { gain: 1.15 })).connect(dark);
    }
    const hz = 440 * 2 ** ((note - 69) / 12);
    const duration = length * beat;
    const release = bass ? 0.12 : muted ? 0.072 : voice === "Soft focus" ? 0.85 : 0.49;
    const touch = v * (0.93 + 0.12 * random());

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
      const buffer = stringNote(ctx, voice, hz, duration + release + 0.01, touch, random, note);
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
        const second = stringNote(ctx, voice, hz * 0.9978, duration + release + 0.02, touch * 0.81, random, note);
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
    } else if (voice === "Tape keys") {
      // Electric piano on worn tape with a slow stereo autopan.
      const wobble = Float32Array.from({ length: 48 }, (_, i) => {
        const t = duration * i / 47;
        return 7.5 * Math.sin(2 * Math.PI * 0.62 * (time + t))
          + 2.0 * Math.sin(2 * Math.PI * 8.3 * (time + t));
      });
      const trem = Float32Array.from({ length: 48 }, (_, i) =>
        Math.max(-1, Math.min(1, pan + 0.24 * Math.sin((time + duration * i / 47) * 2 * Math.PI * 4.3))));
      output.pan.setValueCurveAtTime(trem, time, duration);
      const tone = new BiquadFilterNode(ctx, {
        frequency: Math.min(hzLimit, 1750 + 2750 * touch), Q: -2.2,
      });
      tone.connect(output);
      const layers = [
        ["sine", 1.0, 0.066, 0.006, duration, 0.34, 0.42],
        ["sine", 2.008, 0.036 * (0.45 + 0.55 * touch), 0.004, Math.min(duration, 0.38), 0.01, 0.12],
        ["triangle", 3.01, 0.024 * touch * touch, 0.003, Math.min(duration, 0.17), 0.01, 0.06],
      ];
      for (const [type, mult, level, atk, len, sus, rel] of layers) {
        if (hz * mult >= 0.45 * ctx.sampleRate) continue;
        const osc = new OscillatorNode(ctx, { type, frequency: hz * mult });
        osc.detune.setValueCurveAtTime(wobble, time, duration);
        play(osc, tone, time, level * touch, atk, len, sus, rel);
      }
      // Variable-length felt hammer noise thump.
      noiseBurst(tone, time, 820 + 500 * touch, 0.85, 0.028 * touch, 0.002, 0.022 - 0.008 * touch);
    } else if (voice === "Halcyon keys") {
      // Soft band-limited keys with drifting pitch and converter grit.
      const cal = Math.sin((note + 1) * 41.02);
      const filter = new BiquadFilterNode(ctx, { Q: -1.4 });
      filter.connect(output);
      // Keytrack 0.32 st/note around C4 + Halcyon thermal sag (audiolib:web/web-audio-dsp#R8).
      const baseSt = 72 + 0.32 * (note - 60) + cal * 2.1;
      const rest = Math.min(hzLimit, Math.max(120, 440 * 2 ** ((baseSt - 69) / 12)));
      const open = Math.min(hzLimit, rest * 2 ** ((9 + 19 * touch) / 12));
      filter.frequency.setValueAtTime(rest * 0.85, time);
      filter.frequency.exponentialRampToValueAtTime(open, time + 0.014);
      filter.frequency.exponentialRampToValueAtTime(rest, time + Math.min(duration, 0.48));
      const drift = Float32Array.from({ length: 48 }, (_, i) => {
        const t = time + duration * i / 47;
        return cal * 2.8 + 4.0 * Math.sin(2 * Math.PI * 0.217 * t + note);
      });
      const specs = [
        [waves.velvet, hz, -4, 0.044, 0.007, 0.42],
        [waves.bell, hz, 4, 0.024 * (0.4 + 0.6 * touch), 0.004, 0.24],
        [waves.reed, hz * 2, 2, 0.012 * touch, 0.011, 0.16],
      ];
      for (const [wave, freq, cents, gain, atk, sus] of specs) {
        if (freq >= 0.45 * ctx.sampleRate) continue;
        const osc = new OscillatorNode(ctx, { frequency: freq });
        osc.setPeriodicWave(wave);
        osc.detune.setValueCurveAtTime(drift.map(x => x + cents), time, duration);
        play(osc, filter, time, gain * touch, atk, duration, sus, 0.48);
      }
    } else if (voice === "Soft focus") {
      // Lush swelling pad.
      const filter = new BiquadFilterNode(ctx, { Q: -2.4 });
      filter.connect(output);
      const low = Math.min(hzLimit, 420 + 0.9 * hz);
      const high = Math.min(hzLimit, 1180 + 1.4 * hz + 520 * touch);
      filter.frequency.setValueAtTime(low, time);
      filter.frequency.exponentialRampToValueAtTime(high, time + Math.min(duration * 0.55, 1.3));
      filter.frequency.exponentialRampToValueAtTime(low * 1.15, time + duration);
      const drift = Float32Array.from({ length: 48 }, (_, i) =>
        4.5 * Math.sin(2 * Math.PI * 0.19 * (time + duration * i / 47) + note * 0.7));
      const layers = [
        [waves.velvet, hz, -7, 0.030],
        [null, hz, 8, 0.018],
        [waves.choir, hz * 2, 1, 0.015 * (0.5 + 0.5 * touch)],
      ];
      for (const [wave, freq, cents, gain] of layers) {
        if (freq >= 0.45 * ctx.sampleRate) continue;
        const osc = new OscillatorNode(ctx, { type: "sawtooth", frequency: freq });
        if (wave) osc.setPeriodicWave(wave);
        osc.detune.setValueCurveAtTime(drift.map(x => x + cents), time, duration);
        play(osc, filter, time + random() * 0.02, gain * touch, 0.34, duration, 0.85, release);
      }
    } else if (voice === "Tape strings") {
      // CoreVA dual-saw bows + Reliquary cumulative per-key tape wear.
      const wear = Math.min(0.65, (tapeWear.get(note) ?? 0));
      tapeWear.set(note, wear + 0.035);
      const filter = new BiquadFilterNode(ctx, { Q: -3.5 });
      const droop = 1 - 0.28 * wear;
      filter.frequency.setValueAtTime(Math.min(hzLimit, hz * 1.7 * droop), time);
      filter.frequency.exponentialRampToValueAtTime(Math.min(hzLimit, (780 + hz * (1.2 + touch)) * droop), time + 0.52);
      filter.frequency.exponentialRampToValueAtTime(Math.min(hzLimit, (550 + hz) * droop), time + duration);
      const wood = new BiquadFilterNode(ctx, { type: "peaking", frequency: 490, gain: 1.7, Q: 1.35 });
      filter.connect(wood).connect(output);
      noiseBurst(filter, time, 1330, 1.4, (0.025 + 0.012 * wear) * touch, 0.036, 0.37);
      for (const direction of [-1, 1]) {
        const bow = new OscillatorNode(ctx, { type: "sawtooth", frequency: hz });
        const cents = direction * (4 + 4 * random());
        const motion = inflection(duration, 7 * direction, 3 + 5 * wear).map(x => x + cents);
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
      const timbre = new BiquadFilterNode(ctx, { frequency: 800, Q: -3.01 });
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
      // Saw + 27%-duty pulse + sub sine
      // with slow per-voice analog drift (audiolib:web/web-audio-dsp#R14).
      const filter = new BiquadFilterNode(ctx, { Q: -1.8 });
      filter.connect(output);
      const rest = Math.min(hzLimit, 410 + 1.25 * hz);
      const open = Math.min(hzLimit, rest * 2 ** ((5 + 15 * touch) / 12));
      filter.frequency.setValueAtTime(rest * 0.77, time);
      filter.frequency.exponentialRampToValueAtTime(open, time + 0.022);
      filter.frequency.exponentialRampToValueAtTime(rest, time + Math.min(duration, 0.31));
      const drift = Float32Array.from({ length: 32 }, (_, i) =>
        3.5 * Math.sin(2 * Math.PI * 0.083 * (time + duration * i / 31) + note));
      const saw = new OscillatorNode(ctx, { type: "sawtooth", frequency: hz });
      saw.detune.setValueCurveAtTime(drift.map(x => x - 3), time, duration);
      play(saw, filter, time, 0.048 * touch, 0.014 + (1 - v) * 0.016, duration, 0.55, 0.29);
      const pulse = new OscillatorNode(ctx, { frequency: hz });
      pulse.setPeriodicWave(waves.pulse27);
      pulse.detune.setValueCurveAtTime(drift.map(x => x + 3), time, duration);
      play(pulse, filter, time, 0.024 * touch, 0.016 + (1 - v) * 0.014, duration, 0.52, 0.29);
      if (hz > 140) {
        const sub = new OscillatorNode(ctx, { type: "sine", frequency: hz * 0.5 });
        play(sub, filter, time, 0.016 * touch, 0.018, duration, 0.62, 0.26);
      }
    } else if (voice === "Analog bass") {
      // Strictly mono; velocity scales filter before drive and level AFTER drive (#R7).
      // audiolib:dsp/nonlinear-stages#R7; audiolib:synthesis/bass#R6, R14-R17
      const pre = new GainNode(ctx);
      const lp1 = new BiquadFilterNode(ctx, { Q: -1.1 });
      const lp2 = new BiquadFilterNode(ctx, { Q: -3.01 });
      const rest = Math.min(hzLimit, 175 + 1.45 * hz);
      const open = Math.min(hzLimit, rest * 2 ** ((7 + 18 * touch) / 12));
      for (const lp of [lp1, lp2]) {
        lp.frequency.setValueAtTime(rest * 0.9, time);
        lp.frequency.exponentialRampToValueAtTime(open, time + 0.014);
        lp.frequency.exponentialRampToValueAtTime(rest, time + Math.min(duration, 0.26));
      }
      const postSat = new WaveShaperNode(ctx, { curve: bassCurve, oversample: "4x" });
      const dc = new BiquadFilterNode(ctx, { type: "highpass", frequency: 14, Q: -3.01 });
      const velOut = new GainNode(ctx, { gain: 0.22 * (0.28 + 0.72 * v) });
      pre.connect(lp1).connect(lp2).connect(postSat).connect(dc).connect(velOut).connect(output);

      const saw = new OscillatorNode(ctx, { type: "sawtooth", frequency: hz });
      const pulse = new OscillatorNode(ctx, { frequency: hz });
      pulse.setPeriodicWave(waves.pulse43);
      const sub = new OscillatorNode(ctx, { type: "sine", frequency: hz > 58 ? hz * 0.5 : hz });
      const glideTau = slide ? 0.042 : 0.011;
      for (const [osc, det, level] of [[saw, 0, 0.42], [pulse, 3.5, 0.34], [sub, 0, 0.46]]) {
        osc.detune.setValueAtTime((slide || 10) + det, time);
        osc.detune.setTargetAtTime(det, time, glideTau);
        play(osc, pre, time, level, 0.007, duration, 0.68, release);
      }
      noiseBurst(pre, time, 460, 0.9, 0.06 * touch, 0.002, 0.025);
    } else if (voice === "Sub") {
      // Warm sub: clean mono fundamental + subtle saturated body
      // highpassed AFTER saturation so the bass line translates on small speakers.
      // audiolib:synthesis/bass#R14, R16, R17
      partial(1, 0.140, 0.012, 14);
      partial(1, 0.032, 0.008, 5, "triangle");
      partial(2, 0.068 * v, 0.006, 4.6);
      partial(3, 0.040 * v, 0.003, 1.9);
      partial(4, 0.024 * v, 0.006, 0.56);
      partial(5, 0.015 * v, 0.004, 0.29);
      const bodyOsc = new OscillatorNode(ctx, { type: "sine", frequency: hz });
      bodyOsc.detune.setValueAtTime(slide || 11, time);
      bodyOsc.detune.setTargetAtTime(0, time, slide ? 0.024 : 0.009);
      const bodySat = new WaveShaperNode(ctx, { curve: bassCurve, oversample: "4x" });
      const bodyHp = new BiquadFilterNode(ctx, { type: "highpass", frequency: 95, Q: -3.01 });
      const bodyAmp = new GainNode(ctx, { gain: 0.034 * v });
      bodySat.connect(bodyHp).connect(bodyAmp).connect(output);
      play(bodyOsc, bodySat, time, 0.65, 0.01, Math.min(duration, 1.8), 0.2, release);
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
      // Upgraded undercut marimba bar (audiolib:synthesis/wood-mallet-percussion#R2, R9, R20).
      const buffer = marimbaNote(ctx, hz, duration + release + 0.05, touch, random);
      play(new AudioBufferSourceNode(ctx, { buffer }), output, time, 0.095 * touch, 0.002, duration, 0.62, release);
    } else if (voice === "Soft synth") {
      // Alias-free 4-op phase modulation voice.
      const buffer = pmBellNote(ctx, hz, duration + release + 0.05, touch, random());
      play(new AudioBufferSourceNode(ctx, { buffer }), output, time, 0.072 * touch, 0.004, duration, 0.44, release);
    } else if (voice === "Music box") {
      // Cantilever bar + pin click.
      const buffer = tineBoxNote(ctx, hz, duration + release + 0.1, touch, random);
      play(new AudioBufferSourceNode(ctx, { buffer }), output, time, 0.078 * touch, 0.0015, duration, 0.52, release);
    } else if (voice === "Sea glass") {
      // Stereo additive glass chime.
      const buffer = seaGlassNote(ctx, hz, duration + release + 0.15, touch, random);
      play(new AudioBufferSourceNode(ctx, { buffer }), output, time, 0.088 * touch, 0.003, duration, 0.56, release);
    } else if (voice === "Glass bowl") {
      // Modal singing bowl accent.
      const buffer = glassBowlNote(ctx, hz, duration + release + 0.35, touch, random);
      play(new AudioBufferSourceNode(ctx, { buffer }), output, time, 0.084 * touch, 0.005, duration, 0.65, release);
    }

    if (event.air) {
      // A short brushed texture blooms behind the opening attack of a line.
      // Follows the instrument through tape and room without feeding the dub delay.
      const air = event.air * touch;
      const airOut = bass ? output : new StereoPannerNode(ctx, { pan });
      if (!bass) airOut.connect(tape);
      noiseBurst(airOut, time, 1640, 1.2, 0.016 * air, 0.11, 0.56);
      noiseBurst(airOut, time + 0.046, 3810, 1.7, 0.009 * air, 0.18, 0.53);
    }
  }

  // Exact SPICE-measured TR-808 six-square metallic cluster sharing one resonator.
  // Post-drive 10 kHz lowpass emulates SP-1200 ceiling (audiolib:synthesis/drums-hats-cymbals#R1).
  const metal = new BiquadFilterNode(ctx, { type: "bandpass", frequency: Math.min(7200, hzLimit), Q: 2.6 });
  const bright = new BiquadFilterNode(ctx, { type: "highpass", frequency: Math.min(4850, hzLimit), Q: -3.01 });
  const hatCeiling = new BiquadFilterNode(ctx, { type: "lowpass", frequency: Math.min(10000, hzLimit), Q: -3.01 });
  metal.connect(bright).connect(hatCeiling);
  for (const frequency of [205.3, 304.4, 369.6, 522.7, 540, 800]) {
    const plate = new OscillatorNode(ctx, { type: "square", frequency });
    plate.connect(metal);
    plate.start();
  }
  let openHat;

  function drum(event, time) {
    const { voice, velocity } = event;
    const hat = voice === "Hat" || voice === "Shaker" || voice === "Open hat" || voice === "Tambourine";
    const pan = event.fill ? event.pan : voice === "Tambourine" ? -0.26 : hat ? 0.24 : -0.105;
    const out = voice === "Kick" ? input : new GainNode(ctx);
    if (out !== input) out.connect(new StereoPannerNode(ctx, { pan })).connect(hat ? hats : drums);
    // Subtle micro-detune per hit prevents machine-gun repetition (beat-sequencer).
    const pitch = 2 ** (((random() - 0.5) * 0.22) / 12);
    const hit = velocity * (0.95 + 0.1 * random());

    function mode(hz, gain, length, bend = 1, offset = 0) {
      const start = time + offset;
      const osc = new OscillatorNode(ctx);
      osc.frequency.setValueAtTime(hz * pitch * bend, start);
      osc.frequency.exponentialRampToValueAtTime(hz * pitch, start + Math.min(length / 2, 0.035));
      return play(osc, out, start, hit * gain, 0.0017, length);
    }

    if (voice === "Kick") {
      // Short beater, shell knock (6*f0 resonance) and round skin tone.
      noiseBurst(out, time, 1300 + hit * 800, 0.82, 0.112 * hit ** 2, 0.001, 0.042);
      mode(109, 0.125, 0.174, 1.58);
      mode(176, 0.050, 0.105, 1.35);
      mode(306, 0.036 * hit, 0.095, 1.12); // 6*f0 warm boom-bap shell body.
      // Preserve kick sidechain ducking on bass and harmonic backing exactly.
      lowEnd.gain.setValueAtTime(1, time);
      lowEnd.gain.linearRampToValueAtTime(1 - 0.56 * hit, time + 0.008);
      lowEnd.gain.linearRampToValueAtTime(1, time + 0.146);
      duck.gain.setValueAtTime(1, time);
      duck.gain.linearRampToValueAtTime(1 - 0.19 * hit, time + 0.014);
      duck.gain.exponentialRampToValueAtTime(1, time + 0.21);
      // Gentle aux-reverb ducking lets tails bloom in pockets (audiolib:fx/fdn-reverb#R29).
      roomDuck.gain.setValueAtTime(1, time);
      roomDuck.gain.linearRampToValueAtTime(1 - 0.24 * hit, time + 0.008);
      roomDuck.gain.linearRampToValueAtTime(1, time + 0.16);
      const kick = new OscillatorNode(ctx);
      kick.frequency.setValueAtTime(161 + 28 * hit, time);
      kick.frequency.exponentialRampToValueAtTime(86 * pitch, time + 0.016);
      kick.frequency.exponentialRampToValueAtTime(58 * pitch, time + 0.069);
      kick.frequency.exponentialRampToValueAtTime(51 * pitch, time + 0.28);
      return play(kick, out, time, 0.34 * hit, 0.0019, 0.093, 0.32, 0.28);
    }

    if (voice === "Shaker" || voice === "Tambourine") {
      // PhISEM stochastic bead/jingle collisions + airy top shimmer.
      const bank = voice === "Tambourine" ? tambHits : shakerHits;
      const sample = bank[Math.floor(random() * bank.length)];
      const src = new AudioBufferSourceNode(ctx, { buffer: sample, playbackRate: pitch });
      const peak = (voice === "Tambourine" ? 0.16 : 0.19) * hit;
      play(src, out, time, peak, voice === "Tambourine" ? 0.002 : 0.008, sample.duration * 0.92, 0.3, 0.03);
      return src;
    }

    if (hat) {
      // The stick and the moving 808 metal bank have different spectra and lifetimes.
      const open = voice === "Open hat";
      const length = (open ? 0.48 : 0.114) * (0.85 + random() * 0.3);
      const strike = noiseBurst(out, time, 6450 * pitch, 1.27, 0.075 * hit, 0.002, length);
      noiseBurst(out, time + 0.009, 8900 * pitch, 1.88, 0.038 * hit, 0.01, Math.min(1.22 * length, 0.51));
      if (openHat) {
        openHat.setValueAtTime(1, time);
        openHat.linearRampToValueAtTime(0, time + 0.008);
        openHat = null;
      }
      if (open) openHat = out.gain;
      const ring = new GainNode(ctx, { gain: 0 });
      hatCeiling.connect(ring).connect(out);
      envelope(ring.gain, time, 0.086 * hit, 0.0017, length);
      strike.onended = () => hatCeiling.disconnect(ring);
      // The plates never stop, so taking back a hit means unplugging its ring.
      sources.push({ stop() { strike.onended = null; hatCeiling.disconnect(ring); } });
    } else if (voice === "Conga") {
      mode(189, 0.112, 0.29, 1.23);
      mode(314, 0.056, 0.17, 1.13);
      noiseBurst(out, time, 1740, 1.2, hit * 0.123, 0.001, 0.068);
    } else if (voice === "Woodblock") {
      // Tuned free-free wood bar ratio 1 : 2.756 (audiolib:synthesis/wood-mallet-percussion#R1).
      mode(820, 0.092, 0.072, 1.04);
      mode(2260, 0.044, 0.038, 1.02);
      noiseBurst(out, time, 2900 * pitch, 1.8, 0.11 * hit, 0.001, 0.018);
    } else if (voice === "Clap") {
      // Classic 0 / 12 / 25 ms humanized multi-slap + diffuse room tail.
      // audiolib:synthesis/drums-snare-clap#R12, N12
      mode(201, 0.102, 0.16, 1.17);
      const hp = new BiquadFilterNode(ctx, { type: "highpass", frequency: 600, Q: -3.01 });
      hp.connect(out);
      for (const [idx, offset] of [0, 0.012, 0.025].entries()) {
        const j = idx ? (random() - 0.5) * 0.003 : 0;
        noiseBurst(hp, time + offset + j, 1320 * pitch, 1.55, (0.31 - idx * 0.03) * hit, 0.001, 0.046);
      }
      noiseBurst(hp, time + 0.025, 2480, 1.05, 0.175 * hit, 0.003, 0.30);
    } else if (voice === "Rim") {
      mode(436, 0.072, 0.089, 1.06);
      mode(723, 0.049, 0.066, 1.03);
      mode(1379, 0.036, 0.06, 1, 0.002);
      noiseBurst(out, time, 2350, 0.91, 0.21 * hit, 0.001, 0.092);
      noiseBurst(out, time + 0.006, 1370, 1.4, 0.084 * hit, 0.004, 0.209);
    } else {
      // Two non-harmonic body modes (185 + 330 Hz, ratio 1.78) decaying faster
      // than the wire tail, finished with a warm 6 kHz dusty-kit lowpass.
      // audiolib:synthesis/drums-snare-clap#R1-R4, N1
      const brush = voice === "Brush";
      const snareBus = new BiquadFilterNode(ctx, { frequency: Math.min(6000, hzLimit), Q: -3.01 });
      snareBus.connect(out);
      const bodyMode = (hz, gain, len, bend) => {
        const osc = new OscillatorNode(ctx);
        osc.frequency.setValueAtTime(hz * pitch * bend, time);
        osc.frequency.exponentialRampToValueAtTime(hz * pitch, time + Math.min(len / 2, 0.03));
        play(osc, snareBus, time, hit * gain, 0.0017, len);
      };
      bodyMode(185, brush ? 0.068 : 0.128, 0.16, 1.19);
      bodyMode(330, brush ? 0.034 : 0.068, 0.11, 1.10);
      for (const delay of [0.018, 0.041, 0.078]) {
        const gain = 0.102 * hit * Math.exp(-delay * 14);
        noiseBurst(snareBus, time + delay, 2650 + 1300 * random(), 1.35, gain, 0.003, 0.114);
      }
      noiseBurst(snareBus, time, 1840 * pitch, 0.85, hit * (brush ? 0.14 : 0.30), brush ? 0.012 : 0.002, 0.24);
      noiseBurst(snareBus, time + 0.005, 3980 * pitch, 1.08, hit * 0.135, 0.006, brush ? 0.45 : 0.30);
      noiseBurst(snareBus, time + 0.019, 990, 1.27, hit * 0.074, brush ? 0.035 : 0.003, 0.31);
      // Optional dub throw on marked backbeat snares.
      if (event.echo || event.dubThrow) snareBus.connect(new GainNode(ctx, { gain: 0.72 })).connect(dark);
    }
  }

  let written = [];
  function schedule(bar, start) {
    let downbeat;
    sources = [];
    written = written.filter(item => item.start > ctx.currentTime);
    written.push({ start, sources });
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

  // Take back every bar from this bar line on. Ramps that end on the line stay,
  // so each setting carries on from where the last kept bar leaves it.
  // audiolib:web/web-audio#R5, R12
  function rewind(time) {
    for (const item of written) {
      if (item.start >= time) for (const source of item.sources) source.stop(0);
    }
    written = written.filter(item => item.start < time);
    for (const param of automated) param.cancelScheduledValues(time + beat);
    for (const { gain } of [lowEnd, duck, roomDuck]) gain.cancelScheduledValues(time);
  }
  return { schedule, rewind, volume };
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
  let blend;
  studio.volume.gain.setValueAtTime(level, ctx.currentTime);

  function fill(heard) {
    if (stopped) return;
    const now = ctx.currentTime;
    while (queue.length > 1 && queue[1].time <= now) queue.shift();
    if (next < now) next = now + 0.04;
    while (next < now + 12 * beat) {
      const bar = music.next(heard).value;
      heard = null;
      queue.push({ ...bar, time: next });
      if (bar.bridge && !(next < blend?.end)) blend = { start: next, end: next + (8 - bar.bar) * 4 * beat };
      studio.schedule(bar, next).onended = () => fill();
      next += 4 * beat;
    }
  }
  fill();

  return {
    meter,
    current() {
      return queue.findLast(item => item.time <= ctx.currentTime) ?? queue[0];
    },
    // Swap the bars nobody has heard yet for a blend into another song. It
    // starts at the next bar line that leaves time to write a bar.
    mixItUp() {
      const now = ctx.currentTime;
      const cut = queue.findIndex(item => item.time > now + 0.2);
      if (this.blending() !== null || cut < 1 || queue[cut - 1].bridge) return;
      next = queue[cut].time;
      queue.length = cut;
      studio.rewind(next);
      blend = null;
      fill(queue[cut - 1]);
      blend.start = now;
    },
    // How far a blend has come, from 0 to 1, or null when there is none.
    blending() {
      const now = ctx.currentTime;
      return now >= blend?.start && now < blend.end ? (now - blend.start) / (blend.end - blend.start) : null;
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
