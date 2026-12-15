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
  const cutoff = (piano ? 0.58 : 0.72) + 4.1 * velocity ** 2;
  const phase = Math.PI * position;
  const limit = 0.47 * rate;
  // Fade the highest harmonics before the cutoff to avoid abrupt changes.
  for (let n = 1; n <= 22 && n * hz < limit; n++) {
    const fade = Math.min(1, (limit - n * hz) / (0.08 * limit));
    const comb = Math.sin(n * phase) / Math.sin(phase);
    const amplitude = fade * comb * Math.exp((1 - n) / cutoff) / n ** (piano ? 1.15 : 1.34);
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
  const decay = muted ? 0.78 + 0.62 * velocity : upright ? 5.9 : guitar ? 6.6 : 8.4;
  const loss = ((muted ? 7.8 : upright ? 3.5 : 2.1) - velocity * 1.45) * prepLoss;
  // The extra allpass on nylon and bass is just a one-sample delay.
  const stiffness = piano ? Math.max(1, 5 * rate / 48000 * Math.sqrt(220 / hz)) : 1;
  ringString(data, excitation, stringTuning(rate, hz, piano ? 2.4 : decay, loss, stiffness));
  if (piano) {
    // The paired string outlasts the initial hammer strike (audiolib:synthesis/physical-model-realism#R28, R30).
    const slow = new Float32Array(data.length);
    const second = hz * 2 ** ((0.8 + random() * 1.4) / 1200);
    ringString(slow, excitation, stringTuning(rate, second, 13, loss * 0.65, stiffness));
    for (let i = 0; i < data.length; i++) data[i] = 0.57 * data[i] + 0.43 * slow[i];
  }
  return buffer;
}

// Foam-damped rubber-bridge acoustic guitar: heavy bridge high-frequency loss,
// commuted hollow-body resonance, and tension-modulation pitch drop on firmer plucks.
// audiolib:synthesis/physical-model-realism#R11, R18, R19, R32, N20
function rubberGuitarNote(ctx, hz, seconds, touch, random) {
  const rate = ctx.sampleRate;
  const len = Math.max(1, Math.ceil(seconds * rate));
  const buffer = ctx.createBuffer(1, len, rate);
  const data = buffer.getChannelData(0);
  const twoPi = 2 * Math.PI;
  // Commuted body impulse + soft thumb pluck (pick-position comb at 0.24).
  const period = rate / hz;
  const baseDelay = Math.max(4, period - 0.5);
  const ringLen = Math.max(16, Math.ceil(baseDelay) + 8);
  const ring = new Float32Array(ringLen);
  const exc = exciteString(rate, hz, Math.min(1, 0.38 + 0.62 * touch), 0.23 + random() * 0.04, false, random);
  // Subtle hollow body thump resonances (104 Hz air + 218 Hz top plate) baked into initial period.
  const b1W = twoPi * 104 / rate, b2W = twoPi * 218 / rate;
  const b1R = Math.exp(-16 / rate), b2R = Math.exp(-26 / rate);
  let r1 = 0.22 * touch, i1 = 0, r2 = 0.16 * touch, i2 = 0;
  const c1 = b1R * Math.cos(b1W), s1 = b1R * Math.sin(b1W);
  const c2 = b2R * Math.cos(b2W), s2 = b2R * Math.sin(b2W);
  const initLen = Math.min(ringLen, exc.length);
  for (let i = 0; i < initLen; i++) ring[i] = exc[i];
  // Heavy rubber-bridge one-zero lowpass kills highs quickly while fundamental thumps warmly.
  const lpC = 0.58 + 0.16 * touch; // c in [0.58, 0.74] -> passive one-zero (R2).
  const oneZeroLag = 1 - lpC;
  const t60 = 1.45 + 0.95 * touch;
  const fb = 10 ** (-3 / (t60 * hz));
  const glideSemis = 0.14 * touch * touch; // ~16 cents downward tension-modulation bloom at ff (N20).
  const glideDecay = Math.exp(-1 / (0.072 * rate));
  let glide = glideSemis;
  let w = 0;
  let prev = 0;
  let dcX = 0, dcY = 0; // Post-loop DC blocker only (R38).
  const dcP = 1 - 2 * Math.PI * 18 / rate;
  const atk = Math.max(1, Math.round(0.0018 * rate));
  for (let i = 0; i < len; i++) {
    const curHz = hz * 2 ** (glide / 12);
    const d = Math.max(2, rate / curHz - oneZeroLag);
    let rp = w - d;
    while (rp < 0) rp += ringLen;
    const i0 = Math.floor(rp) % ringLen;
    const i1Idx = (i0 + 1) % ringLen;
    const fr = rp - Math.floor(rp);
    const y = ring[i0] * (1 - fr) + ring[i1Idx] * fr;
    const lp = lpC * y + (1 - lpC) * prev;
    prev = y;
    ring[w] = fb * lp;
    w = (w + 1) % ringLen;
    glide *= glideDecay;
    // Commuted wood-box body thump decays naturally alongside the string.
    const nr1 = r1 * c1 - i1 * s1, ni1 = r1 * s1 + i1 * c1; r1 = nr1; i1 = ni1;
    const nr2 = r2 * c2 - i2 * s2, ni2 = r2 * s2 + i2 * c2; r2 = nr2; i2 = ni2;
    const raw = y * 0.72 + (i1 + i2 * 0.75) * 0.30;
    const out = raw - dcX + dcP * dcY;
    dcX = raw; dcY = out;
    const env = i < atk ? i / atk : 1;
    data[i] = out * env * 0.82;
  }
  return buffer;
}

// Expressive silk-string koto with bamboo plectrum attack, paulownia body resonance,
// and optional oshide (left-hand bridge press) pitch bend after the strike.
// audiolib:synthesis/physical-model-realism#R11, R18, R32
function kotoNote(ctx, hz, seconds, touch, random, bend = false) {
  const rate = ctx.sampleRate;
  const len = Math.max(1, Math.ceil(seconds * rate));
  const buffer = ctx.createBuffer(1, len, rate);
  const data = buffer.getChannelData(0);
  const twoPi = 2 * Math.PI;
  const lpC = 0.68 + 0.18 * touch;
  const oneZeroLag = 1 - lpC;
  const ringLen = Math.max(32, Math.ceil(rate / (hz * 0.85)) + 8);
  const ring = new Float32Array(ringLen);
  const exc = exciteString(rate, hz, Math.min(1, 0.55 + 0.45 * touch), 0.12 + random() * 0.03, false, random);
  for (let i = 0; i < Math.min(ringLen, exc.length); i++) ring[i] = exc[i];
  const t60 = 2.8 + 1.5 * touch;
  const fb = 10 ** (-3 / (t60 * hz));
  const bendTarget = bend ? (random() < 0.65 ? 1.0 : 2.0) : 0; // +1 or +2 semitone oshide press.
  const bendStart = Math.floor(0.11 * rate);
  const bendRise = Math.max(1, Math.floor(0.17 * rate));
  const vibStart = Math.floor(0.19 * rate);
  const vibHz = 4.9 + 0.7 * random();
  // Bamboo plectrum (tsume) scrape + paulownia hollow box resonance (320 Hz).
  const scrapeLen = Math.min(len, Math.ceil(0.011 * rate));
  const scrW = twoPi * Math.min(0.42 * rate, 3100 + 1200 * touch) / rate;
  const scrR = Math.exp(-6.9078 / (0.008 * rate));
  const sc1 = 2 * scrR * Math.cos(scrW), sc2 = scrR * scrR;
  let sb1 = 0, sb2 = 0;
  const boxW = twoPi * 315 / rate, boxR = Math.exp(-22 / rate);
  let br = 0.16 * touch, bi = 0;
  const bc = boxR * Math.cos(boxW), bs = boxR * Math.sin(boxW);
  let w = 0, prev = 0, dcX = 0, dcY = 0;
  const dcP = 1 - 2 * Math.PI * 22 / rate;
  const atk = Math.max(1, Math.round(0.0015 * rate));
  for (let i = 0; i < len; i++) {
    let bendSt = 0;
    if (bendTarget > 0 && i > bendStart) {
      const u = Math.min(1, (i - bendStart) / bendRise);
      const lift = 0.5 - 0.5 * Math.cos(Math.PI * u);
      const relax = i > bendStart + bendRise * 2.2
        ? Math.max(0.35, 1 - (i - bendStart - bendRise * 2.2) / (0.45 * rate)) : 1;
      bendSt = bendTarget * lift * relax;
    }
    if (bend && i > vibStart) {
      const vt = (i - vibStart) / rate;
      bendSt += 0.08 * Math.min(1, vt * 4) * Math.sin(twoPi * vibHz * vt);
    }
    const curHz = hz * 2 ** (bendSt / 12);
    const d = Math.max(2, rate / curHz - oneZeroLag);
    let rp = w - d;
    while (rp < 0) rp += ringLen;
    const i0 = Math.floor(rp) % ringLen;
    const i1 = (i0 + 1) % ringLen;
    const fr = rp - Math.floor(rp);
    const y = ring[i0] * (1 - fr) + ring[i1] * fr;
    const lp = lpC * y + (1 - lpC) * prev;
    prev = y;
    ring[w] = fb * lp;
    w = (w + 1) % ringLen;
    let scrape = 0;
    if (i < scrapeLen) {
      const env = Math.sin(Math.PI * i / scrapeLen);
      const ex = (2 * random() - 1) * env * 0.20 * touch;
      const bp = ex + sc1 * sb1 - sc2 * sb2;
      sb2 = sb1; sb1 = bp;
      scrape = bp * 0.26;
    }
    const nbr = br * bc - bi * bs, nbi = br * bs + bi * bc; br = nbr; bi = nbi;
    const raw = y * 0.72 + scrape + bi * 0.20;
    const out = raw - dcX + dcP * dcY;
    dcX = raw; dcY = out;
    const env = i < atk ? i / atk : 1;
    data[i] = out * env * 0.85;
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
  let movement = touch * 0.76;
  let transient = 0.036 * touch ** 2;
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

// Asymmetric reed electric piano (Wurlitzer 200A character) on worn tape:
// sweet bell on soft touch, warm gritty reed bark on harder strokes, plus hammer felt.
// audiolib:dsp/nonlinear-stages#R20
function wurlitzerNote(ctx, hz, seconds, touch, random) {
  const rate = ctx.sampleRate;
  const len = Math.max(1, Math.ceil(seconds * rate));
  const buffer = ctx.createBuffer(1, len, rate);
  const data = buffer.getChannelData(0);
  const twoPi = 2 * Math.PI;
  const drive = 1.05 + 2.35 * touch * touch;
  const bias = 0.16 + 0.18 * touch;
  const zero = Math.tanh(bias);
  const norm = Math.max(Math.abs(Math.tanh(drive + bias) - zero), Math.abs(Math.tanh(-drive + bias) - zero));
  const bodyDec = Math.exp(-1 / ((1.25 + 0.7 * touch) * rate));
  const barkDec = Math.exp(-1 / ((0.14 + 0.16 * touch) * rate));
  const overDec = Math.exp(-1 / (0.065 * rate));
  const atk = Math.max(1, Math.round(0.004 * rate));
  const inc1 = hz / rate;
  const inc2 = (hz * 2.003) / rate;
  const inc3 = (hz * 2.94) / rate;
  const use2 = hz * 2.003 < 0.44 * rate;
  const use3 = hz * 2.94 < 0.44 * rate;
  const wowFreq = 0.58 + 0.15 * random();
  const wowPhase = twoPi * random();
  let p1 = 0, p2 = 0, p3 = 0;
  let env1 = 1, env2 = 1, env3 = 1;
  let dcX = 0, dcY = 0;
  const dcP = 1 - twoPi * 24 / rate;
  // Warm built-in speaker resonance around 720 Hz (gain-normalized 2-pole resonator).
  const spW = twoPi * 720 / rate, spR = 0.90 ** (44100 / rate);
  const spIn = (1 - spR) * Math.sin(spW);
  const sc1 = 2 * spR * Math.cos(spW), sc2 = spR * spR;
  let sy1 = 0, sy2 = 0;
  for (let i = 0; i < len; i++) {
    const t = i / rate;
    const drift = 1 + 0.0040 * Math.sin(twoPi * wowFreq * t + wowPhase) + 0.0010 * Math.sin(twoPi * 7.8 * t);
    p1 += inc1 * drift; if (p1 >= 1) p1 -= 1;
    let raw = Math.sin(twoPi * p1) * env1;
    if (use2) {
      p2 += inc2 * drift; if (p2 >= 1) p2 -= 1;
      raw += 0.34 * touch * Math.sin(twoPi * p2) * env2;
    }
    if (use3) {
      p3 += inc3 * drift; if (p3 >= 1) p3 -= 1;
      raw += 0.28 * touch * touch * Math.sin(twoPi * p3) * env3;
    }
    const shaped = (Math.tanh(drive * raw + bias) - zero) / norm;
    const dc = shaped - dcX + dcP * dcY;
    dcX = shaped; dcY = dc;
    const sp = dc * spIn + sc1 * sy1 - sc2 * sy2;
    sy2 = sy1; sy1 = sp;
    const a = i < atk ? i / atk : 1;
    data[i] = a * (dc * 0.78 + sp * 0.22) * 0.76;
    env1 *= bodyDec;
    env2 *= barkDec;
    env3 *= overDec;
  }
  return buffer;
}

// Free-reed dub melodica / porch harmonium: band-limited wavetable asymmetric reed,
// real breath-pressure downward pitch sag on hard attacks, velocity-bright reed formants,
// air leak, and subtle mechanical key click.
function melodicaNote(ctx, hz, seconds, touch, random) {
  const rate = ctx.sampleRate;
  const len = Math.max(1, Math.ceil(seconds * rate));
  const buffer = ctx.createBuffer(1, len, rate);
  const data = buffer.getChannelData(0);
  const twoPi = 2 * Math.PI;
  // Precompute band-limited free-reed wavetable (1024 pts, velocity-sculpted upper tilt).
  const T = 1024;
  const table = new Float32Array(T);
  const maxH = Math.min(14, Math.floor(0.42 * rate / hz));
  const tilt = 1.65 - 0.65 * touch;
  for (let k = 1; k <= maxH; k++) {
    const nasal = 1 + (0.4 + 0.65 * touch) * Math.exp(-0.5 * ((k - 3.5) / 1.4) ** 2);
    const amp = (k % 2 ? 1.0 : 0.68) * nasal / k ** tilt;
    for (let j = 0; j < T; j++) table[j] += amp * Math.sin(twoPi * k * j / T);
  }
  // Two reed-chamber formant resonators (920 Hz wood/plastic body + 2150 Hz reed bite).
  const mkRes = (f, q) => {
    const w = twoPi * Math.min(0.43 * rate, f) / rate;
    const a = Math.sin(w) / (2 * q), a0 = 1 + a;
    return { b0: a / a0, b2: -a / a0, a1: -2 * Math.cos(w) / a0, a2: (1 - a) / a0, x1: 0, x2: 0, y1: 0, y2: 0 };
  };
  const f1 = mkRes(920, 1.9);
  const f2 = mkRes(2150, 2.3);
  const airF = mkRes(2900, 1.1);
  const tick = (flt, x) => {
    const y = flt.b0 * x + flt.b2 * flt.x2 - flt.a1 * flt.y1 - flt.a2 * flt.y2;
    flt.x2 = flt.x1; flt.x1 = x; flt.y2 = flt.y1; flt.y1 = y;
    return y;
  };
  const vibHz = 4.7 + 0.7 * random();
  const vibPh = twoPi * random();
  const atkSec = 0.028 + 0.022 * (1 - touch);
  const f2Gain = 0.12 + 0.36 * touch * touch;
  const lpCut = 1 - Math.exp(-twoPi * (1450 + 3600 * touch) / rate);
  let phase = 0, lpState = 0;
  for (let i = 0; i < len; i++) {
    const t = i / rate;
    const breath = Math.min(1, t / atkSec) * (1 - 0.14 * Math.min(1, t / Math.max(0.25, seconds)));
    // Real free reeds pull slightly flat under heavy blowing pressure (-14 cents max), settling into tune.
    const sagCents = -(8 + 8 * touch) * Math.exp(-t * 14)
      + 4.5 * Math.min(1, Math.max(0, (t - 0.14) * 3.5)) * Math.sin(twoPi * vibHz * t + vibPh);
    phase += (hz * 2 ** (sagCents / 1200)) / rate;
    if (phase >= 1) phase -= 1;
    const pos = phase * T;
    const i0 = pos | 0;
    const reed = table[i0] + (pos - i0) * (table[(i0 + 1) & (T - 1)] - table[i0]);
    const sat = Math.tanh(reed * (0.72 + 0.88 * touch) * breath);
    lpState += lpCut * (sat - lpState);
    const body = tick(f1, lpState) * 0.55 + tick(f2, lpState) * f2Gain + lpState * 0.48;
    const leak = tick(airF, (2 * random() - 1) * breath * 0.18 * (0.4 + 0.6 * touch));
    const clack = i < 0.005 * rate ? Math.sin(Math.PI * i / (0.005 * rate)) * (2 * random() - 1) * 0.14 * touch : 0;
    data[i] = (body + leak + clack) * 0.64;
  }
  return buffer;
}

// Breathy bamboo shakuhachi flute: jet-inspired odd-cubic saturation + DC blocker,
// airy edge chiff on attack, expressive micro-scoop into pitch, and pulsing upper partials.
// audiolib:synthesis/woodwinds#R11, R12, R13, R16, R19
function shakuhachiNote(ctx, hz, seconds, touch, random, bend = false) {
  const rate = ctx.sampleRate;
  const len = Math.max(1, Math.ceil(seconds * rate));
  const buffer = ctx.createBuffer(1, len, rate);
  const data = buffer.getChannelData(0);
  const twoPi = 2 * Math.PI;
  const chiffW = twoPi * Math.min(0.42 * rate, 2450 + 600 * touch) / rate;
  const chiffA = Math.sin(chiffW) / (2 * 1.4), ca0 = 1 + chiffA;
  const cb0 = chiffA / ca0, cb2 = -chiffA / ca0, ca1 = -2 * Math.cos(chiffW) / ca0, ca2 = (1 - chiffA) / ca0;
  let cx1 = 0, cx2 = 0, cy1 = 0, cy2 = 0;
  const airW = twoPi * Math.min(0.42 * rate, hz * 2.02) / rate;
  const airA = Math.sin(airW) / (2 * 3.2), aa0 = 1 + airA;
  const ab0 = airA / aa0, ab2 = -airA / aa0, aa1 = -2 * Math.cos(airW) / aa0, aa2 = (1 - airA) / aa0;
  let ax1 = 0, ax2 = 0, ay1 = 0, ay2 = 0;
  const vibHz = 5.1 + 0.65 * random();
  const vibPh = twoPi * random();
  const scoop = bend ? -58 : -18 - 10 * random(); // Subtle Japanese meri scoop into note.
  let phase = 0;
  let dcX = 0, dcY = 0;
  const dcP = 0.992; // In-path DC blocker after odd-cubic jet shaper (R13).
  for (let i = 0; i < len; i++) {
    const t = i / rate;
    const onset = Math.min(1, t / 0.048);
    const breath = onset * (0.85 + 0.15 * Math.sin(Math.PI * Math.min(1, t / Math.max(0.25, seconds))));
    const cents = scoop * Math.exp(-t * (bend ? 11 : 22))
      + (3.8 + 2.5 * touch) * Math.min(1, Math.max(0, (t - 0.14) * 3.2)) * Math.sin(twoPi * vibHz * t + vibPh);
    phase += (hz * 2 ** (cents / 1200)) / rate;
    if (phase >= 1) phase -= 1;
    // Jet turbulence + odd-cubic soft nonlinearity (R12) yields authentic hollow flute overtones.
    const rawNoise = 2 * random() - 1;
    const chiff = cb0 * rawNoise + cb2 * cx2 - ca1 * cy1 - ca2 * cy2;
    cx2 = cx1; cx1 = rawNoise; cy2 = cy1; cy1 = chiff;
    const edgeAir = ab0 * rawNoise + ab2 * ax2 - aa1 * ay1 - aa2 * ay2;
    ax2 = ax1; ax1 = rawNoise; ay2 = ay1; ay1 = edgeAir;
    const drive = (0.58 + 0.34 * touch) * breath * Math.sin(twoPi * phase)
      + 0.16 * touch * Math.sin(twoPi * 2 * phase) * (0.7 + 0.3 * Math.sin(twoPi * 5.2 * t));
    const jetIn = Math.max(-1.1, Math.min(1.1, drive + 0.06 * edgeAir));
    // Odd cubic x - 0.36 x^3 preserves fundamental and blooms warm 3rd harmonic on overblow.
    const jet = jetIn - 0.36 * jetIn * jetIn * jetIn;
    const dc = jet - dcX + dcP * dcY;
    dcX = jet; dcY = dc;
    const chiffEnv = Math.exp(-t * 14) * Math.min(1, t / 0.012);
    const steadyAir = 0.08 * breath * touch;
    data[i] = (dc * 0.72 + chiff * (0.38 * chiffEnv + steadyAir) * (0.6 + 0.4 * touch) + edgeAir * 0.14 * breath) * 0.85;
  }
  return buffer;
}

// Harmon-mute jazz trumpet: dual-wavetable brass lip-buzz brightening after attack
// through nasal stem-in mute metallic formants (580 Hz, 1680 Hz, 3050 Hz) + warm scoop.
function harmonBrassNote(ctx, hz, seconds, touch, random, bend = false) {
  const rate = ctx.sampleRate;
  const len = Math.max(1, Math.ceil(seconds * rate));
  const buffer = ctx.createBuffer(1, len, rate);
  const data = buffer.getChannelData(0);
  const twoPi = 2 * Math.PI;
  const T = 1024;
  const darkTbl = new Float32Array(T);
  const brightTbl = new Float32Array(T);
  const maxH = Math.min(12, Math.floor(0.42 * rate / hz));
  for (let k = 1; k <= maxH; k++) {
    const aDark = Math.exp(-(k - 1) * 0.46) / Math.sqrt(k);
    const aBright = Math.exp(-(k - 1) * 0.18) / Math.sqrt(k);
    for (let j = 0; j < T; j++) {
      const s = Math.sin(twoPi * k * j / T);
      darkTbl[j] += aDark * s;
      brightTbl[j] += aBright * s;
    }
  }
  const mkBand = (f, q) => {
    const w = twoPi * Math.min(0.43 * rate, f) / rate;
    const a = Math.sin(w) / (2 * q), a0 = 1 + a;
    return { b0: a / a0, b2: -a / a0, a1: -2 * Math.cos(w) / a0, a2: (1 - a) / a0, x1: 0, x2: 0, y1: 0, y2: 0 };
  };
  const bell = mkBand(580, 1.3);
  const mute1 = mkBand(1680, 3.1);
  const mute2 = mkBand(3050, 3.6);
  const tick = (flt, x) => {
    const y = flt.b0 * x + flt.b2 * flt.x2 - flt.a1 * flt.y1 - flt.a2 * flt.y2;
    flt.x2 = flt.x1; flt.x1 = x; flt.y2 = flt.y1; flt.y1 = y;
    return y;
  };
  const vibHz = 4.9 + 0.6 * random();
  const vibPh = twoPi * random();
  const scoop = bend ? -75 : -34 - 12 * random();
  let phase = 0;
  for (let i = 0; i < len; i++) {
    const t = i / rate;
    const lipBloom = Math.min(1, t / 0.085); // Brass brightens AFTER the lip attack.
    const env = Math.min(1, t / 0.024) * (1 - 0.12 * (t / Math.max(0.25, seconds)));
    const cents = scoop * Math.exp(-t * 24)
      + 5.5 * Math.min(1, Math.max(0, (t - 0.16) * 3)) * Math.sin(twoPi * vibHz * t + vibPh);
    phase += (hz * 2 ** (cents / 1200)) / rate;
    if (phase >= 1) phase -= 1;
    const bright = lipBloom * touch;
    const pos = phase * T;
    const i0 = pos | 0;
    const fr = pos - i0;
    const i1 = (i0 + 1) & (T - 1);
    const darkV = darkTbl[i0] + fr * (darkTbl[i1] - darkTbl[i0]);
    const brightV = brightTbl[i0] + fr * (brightTbl[i1] - brightTbl[i0]);
    const buzz = darkV + bright * (brightV - darkV);
    const driven = Math.tanh(buzz * (0.65 + 0.55 * bright));
    const breath = Math.exp(-t * 28) * (2 * random() - 1) * 0.12 * touch;
    const out = driven * 0.42 + tick(bell, driven) * 0.46 + tick(mute1, driven + breath) * 0.44
      + tick(mute2, driven) * (0.14 + 0.28 * bright);
    data[i] = env * out * 0.64;
  }
  return buffer;
}

// Dusty 1970s tape-sampled soul vocal choir ("Ghost choir"):
// Precomputed glottal wavetable -> 3 parallel morphing vocal-tract formants (oo -> oh -> ah)
// across 3 slightly detuned stereo singers with organic delayed vibrato and breath aspiration.
function ghostChoirNote(ctx, hz, seconds, touch, random) {
  const rate = ctx.sampleRate;
  const len = Math.max(1, Math.ceil(seconds * rate));
  const buffer = ctx.createBuffer(2, len, rate);
  const L = buffer.getChannelData(0);
  const R = buffer.getChannelData(1);
  const twoPi = 2 * Math.PI;
  const T = 1024;
  const glotTbl = new Float32Array(T);
  const maxH = Math.min(16, Math.floor(0.42 * rate / hz));
  const tilt = 1.55 - 0.25 * touch;
  for (let k = 1; k <= maxH; k++) {
    const a = 1 / k ** tilt;
    for (let j = 0; j < T; j++) glotTbl[j] += a * Math.sin(twoPi * k * j / T);
  }
  // Vowel pairs: [F1, F2, F3] start -> end for slow haunting morph.
  const vowels = [
    [[330, 780, 2320], [490, 960, 2480]],   // oo -> oh
    [[450, 880, 2420], [640, 1140, 2560]],  // oh -> ah
    [[310, 840, 2280], [380, 1520, 2520]],  // mm -> eh
  ];
  const [vA, vB] = vowels[Math.floor(random() * vowels.length)];
  const singers = [
    { det: -5.2 + random() * 1.6, pan: -0.68, vibHz: 4.9 + random() * 0.4, vibPh: twoPi * random(), ph: random() },
    { det: (random() - 0.5) * 1.8, pan: 0.02, vibHz: 5.3 + random() * 0.4, vibPh: twoPi * random(), ph: random() },
    { det: 5.0 + random() * 1.6, pan: 0.66, vibHz: 5.1 + random() * 0.4, vibPh: twoPi * random(), ph: random() },
  ];
  // Update formant biquad coefficients every 64 samples (smooth, ~1.3 ms, ultra-fast).
  const block = 64;
  for (const s of singers) {
    const gl = Math.cos((s.pan + 1) * Math.PI / 4);
    const gr = Math.sin((s.pan + 1) * Math.PI / 4);
    const fmts = [
      { q: 5.0, g: 1.0, b0: 0, b2: 0, a1: 0, a2: 0, x1: 0, x2: 0, y1: 0, y2: 0 },
      { q: 6.2, g: 0.58 * (0.65 + 0.35 * touch), b0: 0, b2: 0, a1: 0, a2: 0, x1: 0, x2: 0, y1: 0, y2: 0 },
      { q: 7.2, g: 0.28 * touch, b0: 0, b2: 0, a1: 0, a2: 0, x1: 0, x2: 0, y1: 0, y2: 0 },
    ];
    let phase = s.ph;
    const baseHz = hz * 2 ** (s.det / 1200);
    for (let i = 0; i < len; i++) {
      if ((i & (block - 1)) === 0) {
        const u = Math.min(1, i / Math.max(1, len - 1));
        const m = 0.5 - 0.5 * Math.cos(Math.PI * u);
        for (let f = 0; f < 3; f++) {
          const cf = Math.min(0.42 * rate, vA[f] + (vB[f] - vA[f]) * m);
          const w = twoPi * cf / rate;
          const a = Math.sin(w) / (2 * fmts[f].q), a0 = 1 + a;
          fmts[f].b0 = a / a0; fmts[f].b2 = -a / a0;
          fmts[f].a1 = -2 * Math.cos(w) / a0; fmts[f].a2 = (1 - a) / a0;
        }
      }
      const t = i / rate;
      const vib = 7.0 * Math.min(1, Math.max(0, (t - 0.22) * 2.2)) * Math.sin(twoPi * s.vibHz * t + s.vibPh);
      phase += (baseHz * 2 ** (vib / 1200)) / rate;
      if (phase >= 1) phase -= 1;
      const pos = phase * T;
      const i0 = pos | 0;
      const glot = glotTbl[i0] + (pos - i0) * (glotTbl[(i0 + 1) & (T - 1)] - glotTbl[i0]) + (2 * random() - 1) * 0.085;
      let out = 0;
      for (let f = 0; f < 3; f++) {
        const flt = fmts[f];
        const y = flt.b0 * glot + flt.b2 * flt.x2 - flt.a1 * flt.y1 - flt.a2 * flt.y2;
        flt.x2 = flt.x1; flt.x1 = glot; flt.y2 = flt.y1; flt.y1 = y;
        out += y * flt.g;
      }
      const swell = Math.min(1, t / 0.20);
      const val = swell * out * 0.42;
      L[i] += val * gl;
      R[i] += val * gr;
    }
  }
  return buffer;
}

// Resonant gourd thumb kalimba with metal-ring sympathetic sizzle buzz on hard plucks.
// Zero-crossing sine phasors avoid clicks (audiolib:synthesis/wood-mallet-percussion#R20).
function kalimbaNote(ctx, hz, seconds, touch, random) {
  const rate = ctx.sampleRate;
  const len = Math.max(1, Math.ceil(seconds * rate));
  const buffer = ctx.createBuffer(2, len, rate);
  const L = buffer.getChannelData(0);
  const R = buffer.getChannelData(1);
  const twoPi = 2 * Math.PI;
  // Flat steel tine modes + hollow gourd fundamental boost.
  const specs = [
    [1.0, 1.85, 0.74],
    [1.0, 0.42, 0.24], // Gourd body warmth.
    [2.91 + 0.03 * random(), 0.26, 0.22 * (0.4 + 0.6 * touch)],
    [5.76 + 0.08 * random(), 0.09, 0.10 * touch * touch],
  ];
  const state = [];
  for (const [ratio, t60, gain] of specs) {
    const f = hz * ratio;
    if (f >= 0.45 * rate) continue;
    const r = Math.exp(-6.907755278982137 / (t60 * rate));
    const th = twoPi * f / rate;
    state.push({ re: gain, im: 0, cr: r * Math.cos(th), ci: r * Math.sin(th) });
  }
  // Traditional bottlecap / metal-ring buzz rattle excited on harder thumb strokes.
  const buzzActive = touch > 0.48;
  const bzW = twoPi * Math.min(0.43 * rate, 4600 + 1200 * random()) / rate;
  const bzR = Math.exp(-6.9078 / (0.0035 * rate));
  const bc1 = 2 * bzR * Math.cos(bzW), bc2 = bzR * bzR;
  let bb1 = 0, bb2 = 0, bzEnv = buzzActive ? (touch - 0.45) * 0.48 : 0;
  const bzDec = Math.exp(-1 / (0.095 * rate));
  // Thumb nail pluck click.
  const clickLen = Math.min(len, Math.ceil(0.0045 * rate));
  // Alternating left/right thumb position derived from pitch parity.
  const thumbPan = (Math.round(69 + 12 * Math.log2(hz / 440)) % 2 ? 0.34 : -0.34);
  const gl = Math.cos((thumbPan + 1) * Math.PI / 4);
  const gr = Math.sin((thumbPan + 1) * Math.PI / 4);
  for (let i = 0; i < len; i++) {
    let y = 0;
    for (let m = 0; m < state.length; m++) {
      const s = state[m];
      y += s.im;
      const nr = s.re * s.cr - s.im * s.ci;
      const ni = s.re * s.ci + s.im * s.cr;
      s.re = nr; s.im = ni;
    }
    let buzz = 0;
    if (bzEnv > 0.002) {
      // Nonlinearly gated by fundamental oscillation so buzz rattles at tine rate!
      const gate = Math.max(0, Math.abs(state[0].im) - 0.14);
      const ex = (2 * random() - 1) * gate * bzEnv * 0.9;
      const bp = ex + bc1 * bb1 - bc2 * bb2;
      bb2 = bb1; bb1 = bp;
      buzz = bp * 0.24;
      bzEnv *= bzDec;
    }
    if (i < clickLen) {
      y += Math.sin(Math.PI * i / clickLen) * (2 * random() - 1) * 0.11 * touch;
    }
    L[i] = (y * gl + buzz * gr) * 0.72;
    R[i] = (y * gr + buzz * gl) * 0.72;
  }
  return buffer;
}

// Tuned water-droplet cistern harp: Minnaert upward-chirping bubble onset
// seamlessly blooming into stereo glassy harmonic water-cistern rings.
// audiolib:synthesis/procedural-nature#R2, R3, R4; audiolib:synthesis/wood-mallet-percussion#R20
function raindropHarpNote(ctx, hz, seconds, touch, random) {
  const rate = ctx.sampleRate;
  const len = Math.max(1, Math.ceil(seconds * rate));
  const buffer = ctx.createBuffer(2, len, rate);
  const L = buffer.getChannelData(0);
  const R = buffer.getChannelData(1);
  const twoPi = 2 * Math.PI;
  // Harmonic stone-cistern ring partials (zero-crossing start, stereo fanned).
  const partials = [
    [1.0, 1.95, 0.54, -0.18],
    [2.0, 1.25, 0.24 * (0.5 + 0.5 * touch), 0.38],
    [3.004, 0.72, 0.11 * touch, -0.52],
    [5.01, 0.32, 0.055 * touch * touch, 0.58],
  ];
  const rings = [];
  for (const [ratio, t60, g, pan] of partials) {
    const f = hz * ratio;
    if (f >= 0.45 * rate) continue;
    const r = Math.exp(-6.907755278982137 / (t60 * rate));
    const th = twoPi * f / rate;
    rings.push({
      re: g, im: 0, cr: r * Math.cos(th), ci: r * Math.sin(th),
      gl: Math.cos((pan + 1) * Math.PI / 4), gr: Math.sin((pan + 1) * Math.PI / 4),
    });
  }
  // Primary Minnaert liquid plop: rises smoothly from 0.91*hz -> hz (xi-style upward bubble chirp).
  const dropDec = Math.exp(-1 / (0.042 * rate));
  const sat1Hz = Math.min(0.42 * rate, hz * (3.1 + 0.3 * random()));
  const sat2Hz = Math.min(0.42 * rate, hz * (4.7 + 0.4 * random()));
  let pDrop = 0, pSat1 = 0, pSat2 = 0;
  let dropAmp = 0.52 * (0.6 + 0.4 * touch);
  let satAmp = 0.16 * touch;
  const satDec = Math.exp(-1 / (0.015 * rate));
  const atk = Math.max(1, Math.round(0.004 * rate));
  for (let i = 0; i < len; i++) {
    const t = i / rate;
    const env = i < atk ? i / atk : 1;
    // Upward Minnaert bubble frequency chirp (R4).
    const fDrop = hz * (0.91 + 0.095 * (1 - Math.exp(-t / 0.022)));
    pDrop += fDrop / rate; if (pDrop >= 1) pDrop -= 1;
    const drop = Math.sin(twoPi * pDrop) * dropAmp;
    dropAmp *= dropDec;
    let s1 = 0, s2 = 0;
    if (satAmp > 0.0005) {
      pSat1 += (sat1Hz * (1 + 2.8 * t)) / rate; if (pSat1 >= 1) pSat1 -= 1;
      pSat2 += (sat2Hz * (1 + 3.4 * t)) / rate; if (pSat2 >= 1) pSat2 -= 1;
      s1 = Math.sin(twoPi * pSat1) * satAmp;
      s2 = Math.sin(twoPi * pSat2) * satAmp * 0.75;
      satAmp *= satDec;
    }
    let l = 0, rSum = 0;
    // Let the cistern bloom smoothly out of the droplet plop (~14 ms).
    const bloom = Math.min(1, t / 0.016);
    for (let m = 0; m < rings.length; m++) {
      const s = rings[m];
      const nr = s.re * s.cr - s.im * s.ci;
      const ni = s.re * s.ci + s.im * s.cr;
      s.re = nr; s.im = ni;
      l += ni * s.gl;
      rSum += ni * s.gr;
    }
    L[i] = env * (drop * 0.55 + s1 + bloom * l) * 0.72;
    R[i] = env * (drop * 0.55 + s2 + bloom * rSum) * 0.72;
  }
  return buffer;
}

// Micro-granular reverse-tape chord cloud ("Memory grain"):
// 18 overlapping stereo grains with backward-leaning asymmetric windows (75% rise, 25% fall),
// mixing root, subtle detune, whisper fifth, and warm octave shimmer grains.
function memoryGrainNote(ctx, hz, seconds, touch, random) {
  const rate = ctx.sampleRate;
  const len = Math.max(1, Math.ceil(seconds * rate));
  const buffer = ctx.createBuffer(2, len, rate);
  const L = buffer.getChannelData(0);
  const R = buffer.getChannelData(1);
  const twoPi = 2 * Math.PI;
  const grainCount = Math.min(20, Math.max(10, Math.round(seconds * 7)));
  const ratios = [1, 1, 1, 1, 2, 1.5, 0.5];
  for (let g = 0; g < grainCount; g++) {
    const ratio = g < 4 ? 1 : ratios[Math.floor(random() * ratios.length)];
    const f = hz * ratio * 2 ** (((random() - 0.5) * 14) / 1200);
    if (f < 55 || f >= 0.42 * rate) continue;
    const gDur = 0.14 + random() * 0.24;
    const gLen = Math.min(len, Math.max(64, Math.floor(gDur * rate)));
    const start = Math.floor(random() * Math.max(1, len - gLen));
    const pan = (random() - 0.5) * 1.45;
    const gl = Math.cos((Math.max(-1, Math.min(1, pan)) + 1) * Math.PI / 4);
    const gr = Math.sin((Math.max(-1, Math.min(1, pan)) + 1) * Math.PI / 4);
    const amp = (ratio === 1 ? 0.24 : ratio === 2 ? 0.11 * touch : 0.09) * (0.7 + 0.3 * random());
    const ph0 = twoPi * random();
    const w = twoPi * f / rate;
    const w2 = 2 * w;
    const has2 = f * 2 < 0.42 * rate;
    // Reverse-leaning envelope: slow 72% swell, crisp 28% drop (tape memory halo).
    const peakIdx = Math.floor(gLen * 0.72);
    for (let i = 0; i < gLen; i++) {
      const env = i < peakIdx
        ? 0.5 * (1 - Math.cos(Math.PI * i / peakIdx))
        : 0.5 * (1 + Math.cos(Math.PI * (i - peakIdx) / Math.max(1, gLen - peakIdx)));
      const sig = Math.sin(ph0 + w * i) + (has2 ? 0.22 * touch * Math.sin(ph0 + w2 * i) : 0);
      const val = env * sig * amp;
      L[start + i] += val * gl;
      R[start + i] += val * gr;
    }
  }
  // Gentle fade-in/out on the cloud boundaries.
  const edge = Math.min(Math.floor(len * 0.12), Math.floor(0.06 * rate));
  for (let i = 0; i < edge; i++) {
    const f = i / edge;
    L[i] *= f; R[i] *= f;
    L[len - 1 - i] *= f; R[len - 1 - i] *= f;
  }
  return buffer;
}

// Magnetic tape print-through ("Reverse swell"): synthesizes a rich harmonic felt-bell
// chord strike forward and reverses it in time so a ghostly echo swells cleanly into beat 1.
function reverseSwellNote(ctx, hz, seconds, touch, random) {
  const rate = ctx.sampleRate;
  const len = Math.max(64, Math.ceil(seconds * rate));
  const buffer = ctx.createBuffer(2, len, rate);
  const L = buffer.getChannelData(0);
  const R = buffer.getChannelData(1);
  const twoPi = 2 * Math.PI;
  const specs = [
    [1.0, 0.55, 0.62, -0.42],
    [1.5, 0.42, 0.24, 0.46],
    [2.0, 0.34, 0.28 * touch, -0.35],
    [3.006, 0.22, 0.12 * touch, 0.52],
  ];
  const modes = [];
  for (const [ratio, t60, g, pan] of specs) {
    const f = hz * ratio * 2 ** (((random() - 0.5) * 6) / 1200);
    if (f >= 0.43 * rate) continue;
    const r = Math.exp(-6.907755278982137 / (t60 * rate));
    const th = twoPi * f / rate;
    modes.push({
      re: g, im: 0, cr: r * Math.cos(th), ci: r * Math.sin(th),
      gl: Math.cos((pan + 1) * Math.PI / 4), gr: Math.sin((pan + 1) * Math.PI / 4),
    });
  }
  // Render forward decay directly in reverse index order!
  const tailFade = Math.min(len, Math.floor(0.016 * rate));
  const startFade = Math.min(len, Math.floor(0.04 * rate));
  for (let i = 0; i < len; i++) {
    let l = 0, rSum = 0;
    for (let m = 0; m < modes.length; m++) {
      const s = modes[m];
      const nr = s.re * s.cr - s.im * s.ci;
      const ni = s.re * s.ci + s.im * s.cr;
      s.re = nr; s.im = ni;
      l += ni * s.gl;
      rSum += ni * s.gr;
    }
    const idx = len - 1 - i;
    const cut = i < tailFade ? i / tailFade : 1;
    const lead = idx < startFade ? idx / startFade : 1;
    L[idx] = l * cut * lead * 0.58;
    R[idx] = rSum * cut * lead * 0.58;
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
    const pan = idx === 0 ? 0 : Math.sin((idx + 1) * 2.41) * 0.66;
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
    left[i] = env * (l + ping * 0.55) * 0.68;
    right[i] = env * (rSum + ping * 0.45) * 0.68;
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
    [1.0, 1.05 + 0.35 * random(), 0.62, 0.52],
    [2.72, 1.8 + 0.5 * random(), 0.14 * (0.4 + 0.6 * touch), 0.62],
    [5.14, 2.4 + 0.6 * random(), 0.05 * touch, 0.68],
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
    left[i] = env * l * 0.64;
    right[i] = env * rSum * 0.64;
  }
  return buffer;
}

// Pre-rendered PhISEM stochastic shaker / tambourine hit.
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
    ? [[2300, 0.96, 0.35], [5600, 0.985, 0.48], [8100, 0.985, 0.34]]
    : [[3200, 0.955, 0.62], [5800, 0.935, 0.42]];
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
    data[i] = Math.tanh(y * 0.19) * env;
  }
  return buffer;
}

// Found-sound lo-fi micro-percussion bank: cassette transport button clunk,
// mechanical typewriter tap, and metallic lighter flint spark.
function foleyHit(ctx, variant, random) {
  const rate = ctx.sampleRate;
  const len = Math.ceil(0.095 * rate);
  const buffer = ctx.createBuffer(1, len, rate);
  const data = buffer.getChannelData(0);
  const twoPi = 2 * Math.PI;
  // Variant 0: cassette deck plastic/spring double-clunk; 1: typewriter tap; 2: flint spark.
  const specs = variant === 0
    ? [[390, 0.022, 0.42, 0], [1640, 0.014, 0.34, 0], [520, 0.026, 0.32, 0.017], [2480, 0.012, 0.25, 0.017]]
    : variant === 1
      ? [[1180, 0.016, 0.46, 0], [3420, 0.010, 0.36, 0], [6200, 0.006, 0.22, 0.003]]
      : [[2950, 0.012, 0.34, 0], [5400, 0.018, 0.40, 0.004], [7900, 0.014, 0.30, 0.009]];
  for (const [f, t60, g, off] of specs) {
    if (f >= 0.44 * rate) continue;
    const start = Math.floor(off * rate);
    const r = Math.exp(-6.9078 / (t60 * rate));
    const th = twoPi * f * (0.96 + 0.08 * random()) / rate;
    let re = g, im = 0;
    const cr = r * Math.cos(th), ci = r * Math.sin(th);
    for (let i = start; i < len; i++) {
      data[i] += im;
      const nr = re * cr - im * ci;
      const ni = re * ci + im * cr;
      re = nr; im = ni;
    }
  }
  const sparkLen = Math.min(len, Math.floor((variant === 2 ? 0.024 : 0.009) * rate));
  for (let i = 0; i < sparkLen; i++) {
    const env = Math.sin(Math.PI * i / sparkLen);
    data[i] += (2 * random() - 1) * env * (variant === 2 ? 0.34 : 0.22);
  }
  for (let i = 0; i < len; i++) data[i] = Math.tanh(data[i] * 1.15) * 0.72;
  return buffer;
}

// Analytic PeriodicWave bank for Halcyon keys, Pulse synth, Soft focus, and BBD chorus.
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
  const dampKeep = 1 - Math.min(0.65, Math.max(0.05, damp * 0.56));

  // Richer 6-tap discrete wooden studio early reflections precede the diffuse tank.
  const earlyL = [[0.009, 0.30], [0.019, -0.24], [0.031, 0.19], [0.044, -0.14], [0.058, 0.11], [0.074, -0.08]];
  const earlyR = [[0.013, 0.29], [0.023, -0.22], [0.037, 0.18], [0.049, -0.13], [0.064, 0.10], [0.079, -0.07]];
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

  // Optional dark octave + fifth shimmer cloud for breakdowns & haunted transitions.
  if (shimmerMix > 0) {
    const shL = new Float32Array(len);
    const shR = new Float32Array(len);
    const delayStart = Math.floor(0.052 * rate);
    let lpL = 0, lpR = 0;
    const cut = 1 - Math.exp(-2 * Math.PI * 3100 / rate);
    for (let i = delayStart; i < len; i++) {
      const dt = i - delayStart;
      const srcOct = dt * 2;
      const srcFifth = Math.floor(dt * 1.5);
      if (srcFifth >= len - 1) break;
      const env = Math.sin(Math.PI * Math.min(1, dt / (0.18 * rate)) * 0.5);
      const vL = (srcOct < len ? outR[srcOct] * 0.72 : 0) + outL[srcFifth] * 0.36;
      const vR = (srcOct < len ? outL[srcOct] * 0.72 : 0) + outR[srcFifth] * 0.36;
      lpL += cut * (vL - lpL);
      lpR += cut * (vR - lpR);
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

// Offline dispersive spring reverb tank impulse response using Parker-style
// cascaded stretched allpass chains for authentic downward-chirped dub spring drip.
// audiolib:fx/reverb-atlas#A3, R5
function springTankIR(ctx, t60 = 1.25) {
  const rate = ctx.sampleRate;
  const len = Math.floor(rate * Math.min(1.6, Math.max(1.0, t60)));
  const buffer = ctx.createBuffer(2, len, rate);
  const outL = buffer.getChannelData(0);
  const outR = buffer.getChannelData(1);

  // Stretched allpass chain: M = 6 samples at 48 kHz -> peak dispersion near ~3.5 kHz.
  const M = Math.max(4, Math.round(6 * rate / 48000));
  const stages = 12;
  const aCoef = 0.66;
  const mkChain = () => ({
    bufs: Array.from({ length: stages }, () => new Float32Array(M)),
    idx: new Int32Array(stages),
  });
  const chL = mkChain();
  const chR = mkChain();
  function runChain(ch, x) {
    let v = x;
    for (let s = 0; s < stages; s++) {
      const b = ch.bufs[s], p = ch.idx[s];
      const d = b[p];
      const w = v - aCoef * d;
      b[p] = w;
      v = d + aCoef * w;
      ch.idx[s] = p + 1 < M ? p + 1 : 0;
    }
    return v;
  }

  // Dual coupled helical springs (~37 ms and ~43 ms round-trip times).
  const lenA = Math.max(128, Math.round(0.037 * rate));
  const lenB = Math.max(128, Math.round(0.043 * rate));
  const lineA = new Float32Array(lenA);
  const lineB = new Float32Array(lenB);
  const gA = 10 ** (-3 * lenA / (t60 * rate));
  const gB = 10 ** (-3 * lenB / (t60 * rate));
  const lpCut = 1 - Math.exp(-2 * Math.PI * 3300 / rate);
  const hpCut = 1 - Math.exp(-2 * Math.PI * 220 / rate);
  let pA = 0, pB = 0;
  let lpA = 0, lpB = 0, hpA = 0, hpB = 0;

  for (let i = 0; i < len; i++) {
    const imp = i === 0 ? 1.0 : 0.0;
    const rawA = lineA[pA];
    const rawB = lineB[pB];
    const dA = runChain(chL, rawA);
    const dB = runChain(chR, rawB);
    lpA += lpCut * (dA - lpA);
    lpB += lpCut * (dB - lpB);
    hpA += hpCut * (lpA - hpA);
    hpB += hpCut * (lpB - hpB);
    const fA = lpA - hpA;
    const fB = lpB - hpB;
    // Slight cross-coupling mimics twin springs mounted in a shared tank chassis.
    lineA[pA] = imp + gA * (0.88 * fA - 0.16 * fB);
    lineB[pB] = imp * 0.92 + gB * (0.88 * fB + 0.16 * fA);
    pA = pA + 1 < lenA ? pA + 1 : 0;
    pB = pB + 1 < lenB ? pB + 1 : 0;
    outL[i] = fA * 0.72 + fB * 0.28;
    outR[i] = fB * 0.72 - fA * 0.28;
  }

  let energy = 0;
  for (let i = 0; i < len; i++) energy += outL[i] * outL[i] + outR[i] * outR[i];
  const scale = energy > 0 ? 0.50 / Math.sqrt(energy * 0.5) : 1;
  const fade = Math.min(len, Math.floor(0.05 * rate));
  for (let i = 0; i < len; i++) {
    const tail = i > len - fade ? (len - i) / fade : 1;
    outL[i] *= scale * tail;
    outR[i] *= scale * tail;
  }
  return buffer;
}

// Pre-rendered stereo Vinyl + Rainfall meadow bed with refined Kellett pink surface bed
// and sparse Minnaert water-bubble droplets. Mixed strictly POST-reverb and POST-delay.
// audiolib:fx/vinyl-noise#R3, R4, R11, R12; audiolib:synthesis/procedural-nature#R3, R4, R18
function vinylRainBuffer(ctx, random, crackleOnly = false) {
  const rate = ctx.sampleRate;
  const seconds = 5.4; // Exact 3 rotations at 33 1/3 RPM (1.8 s/rev, #R12).
  const len = Math.floor(seconds * rate);
  const buffer = ctx.createBuffer(2, len, rate);
  const L = buffer.getChannelData(0);
  const R = buffer.getChannelData(1);
  const twoPi = 2 * Math.PI;
  // 4 soft Rain bands with frequency-dependent stereo decorrelation.
  const bands = crackleOnly ? [] : [
    [420, 0.85, 0.22, 0.80],
    [1180, 1.05, 0.26, 0.55],
    [2900, 1.12, 0.20, 0.32],
    [5600, 1.15, 0.13, 0.15],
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
  // Paul Kellett refined 6-section pink noise filter for silky vinyl groove hiss (R18).
  const mkPink = () => ({ b0: 0, b1: 0, b2: 0, b3: 0, b4: 0, b5: 0, b6: 0 });
  const pL = mkPink(), pR = mkPink();
  const pink = (p, w) => {
    p.b0 = 0.99886 * p.b0 + w * 0.0555179;
    p.b1 = 0.99332 * p.b1 + w * 0.0750759;
    p.b2 = 0.96900 * p.b2 + w * 0.1538520;
    p.b3 = 0.86650 * p.b3 + w * 0.3104856;
    p.b4 = 0.55000 * p.b4 + w * 0.5329522;
    p.b5 = -0.7616 * p.b5 - w * 0.0168980;
    const y = (p.b0 + p.b1 + p.b2 + p.b3 + p.b4 + p.b5 + p.b6 + w * 0.5362) * 0.08;
    p.b6 = w * 0.115926;
    return y;
  };
  const rotW = twoPi / (1.8 * rate); // 33 1/3 RPM platter breathing (#N10).
  const clickProb = (crackleOnly ? 4.2 : 5.5) / rate; // Bernoulli Poisson dust arrivals (#R3).
  let clickRem = 0, clickAmp = 0, clickPan = 0, clickLp = 0, clickMode = 0;
  for (let i = 0; i < len; i++) {
    const common = 2 * random() - 1;
    const indL = 2 * random() - 1;
    const indR = 2 * random() - 1;
    let sumL = pink(pL, 0.55 * common + 0.45 * indL) * (crackleOnly ? 0.16 : 0.10);
    let sumR = pink(pR, 0.55 * common + 0.45 * indR) * (crackleOnly ? 0.16 : 0.10);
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
      clickAmp = (crackleOnly ? 0.085 : 0.06) * 10 ** ((random() * 14 - 7) / 20);
      clickPan = (random() - 0.5) * 0.88;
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
    L[i] = sumL * am * 0.24 + dustL;
    R[i] = sumR * am * 0.24 + dustR;
  }
  // Sprinkle sparse authentic Minnaert water-drop bubbles into the rain bed (R3, R4).
  if (!crackleOnly) {
    for (let d = 0; d < 22; d++) {
      const rM = 0.0006 + random() * 0.0022; // 0.6-2.8 mm bubble radius -> 1.1-5.4 kHz.
      const f0 = 3.28 / rM;
      if (f0 >= 0.42 * rate) continue;
      const damp = 0.13 / rM + 0.0072 * rM ** -1.5;
      const sigma = 0.1 * damp; // Drop-made bubble rise (R4).
      const start = Math.floor(random() * (len - Math.ceil(0.05 * rate)));
      const amp = 0.018 * (0.4 + 0.6 * random());
      const pan = (random() - 0.5) * 1.4;
      const gl = Math.cos((Math.max(-1, Math.min(1, pan)) + 1) * Math.PI / 4);
      const gr = Math.sin((Math.max(-1, Math.min(1, pan)) + 1) * Math.PI / 4);
      const dLen = Math.min(len - start, Math.ceil(5 / damp * rate));
      let ph = 0;
      for (let j = 0; j < dLen; j++) {
        const t = j / rate;
        ph += (f0 * (1 + sigma * t)) / rate;
        const y = Math.sin(twoPi * ph) * Math.exp(-damp * t) * amp;
        L[start + j] += y * gl;
        R[start + j] += y * gr;
      }
    }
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
  const hzLimit = ctx.sampleRate * 0.45;
  // 16 Hz Butterworth DC blocker preserves the 38 Hz 15 ips tape head bump.
  // audiolib:dsp/nonlinear-stages#R2, R26; audiolib:fx/tape-transport-noise#R1, R3, P1
  const input = new BiquadFilterNode(ctx, { type: "highpass", frequency: 16, Q: -3.01 });
  const headBump = new BiquadFilterNode(ctx, { type: "peaking", frequency: 38, Q: 1.0, gain: 1.8 });
  // Gentle console clarity EQ: tidy 160 Hz low-mid boxiness and add silky presence/air.
  const mudCarve = new BiquadFilterNode(ctx, { type: "peaking", frequency: 160, Q: 1.1, gain: -1.6 });
  const presence = new BiquadFilterNode(ctx, { type: "peaking", frequency: 2700, Q: 0.85, gain: 2.2 });
  const sheen = new BiquadFilterNode(ctx, { type: "highshelf", frequency: 5200, gain: 1.6 });
  // Soft-knee bus glue compressor compensated for Web Audio's built-in makeup so small
  // signals stay unity while musical transients glue together (audiolib:fx/dynamics-comp-limiter#R6, N14).
  const glue = new DynamicsCompressorNode(ctx, {
    threshold: -15, knee: 12, ratio: 2.2, attack: 0.015, release: 0.16,
  });
  // Compensate DynamicsCompressorNode's automatic (1/curve(1))^0.6 makeup (~+3.4 dB at -15/2.2/12).
  const glueTrim = new GainNode(ctx, { gain: 0.60 });
  const tone = new BiquadFilterNode(ctx, { frequency: Math.min(11500, hzLimit), Q: -3.01 });
  // Oversample the soft clipper to reduce aliasing and guarantee < -1 dBFS ceiling (audiolib:web/web-audio-dsp#R17).
  const curve = Float32Array.from({ length: 16385 }, (_, i) => 0.875 * Math.tanh(1.65 * (i / 8192 - 1)));
  const warmth = new WaveShaperNode(ctx, { curve, oversample: "4x" });
  const volume = new GainNode(ctx);
  input.connect(headBump).connect(mudCarve).connect(presence).connect(sheen).connect(glue).connect(glueTrim)
    .connect(tone).connect(warmth).connect(volume).connect(ctx.destination);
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
    type: "lowpass", frequency: Math.min(7400, ctx.sampleRate * 0.45), Q: -3.01,
  });
  dry.connect(send).connect(bbdTone);
  const stereo = new ChannelMergerNode(ctx, { numberOfInputs: 2 });
  const start = ctx.currentTime;
  const w = waves || halcyonWaves(ctx);
  for (let i = 0; i < 2; i++) {
    const tap = new DelayNode(ctx, { maxDelayTime: 0.025, delayTime: 0.012 });
    const lfo = new OscillatorNode(ctx, { frequency: 0.55 });
    lfo.setPeriodicWave(i ? w.triSin : w.triCos);
    lfo.connect(new GainNode(ctx, { gain: 0.00145 })).connect(tap.delayTime);
    lfo.start(start);
    bbdTone.connect(tap).connect(stereo, 0, i);
  }
  const wet = new GainNode(ctx, { gain: 0.28 });
  stereo.connect(wet).connect(destination);
  dry.wet = wet;
  return dry;
}

// Unity slope around zero with subtle warm asymmetric tape bias. Only louder
// harmonic peaks round off; small-signal gain stays unity.
// audiolib:dsp/nonlinear-stages#R9, R25
function tapeColor(ctx) {
  const drive = 3.5;
  const bias = 0.07;
  const zero = Math.tanh(bias);
  // Slope at zero is drive * sech^2(bias); divide by it for exact unity small-signal slope.
  const slope0 = drive * (1 - zero * zero);
  const curve = Float32Array.from({ length: 8193 }, (_, i) => {
    const x = i / 4096 - 1;
    return (Math.tanh(drive * x + bias) - zero) / slope0;
  });
  return new WaveShaperNode(ctx, { curve, oversample: "4x" });
}

// Exact-inverse pre/de-emphasis around tape saturation so highs compress first
// while small-signal response stays flat. DC blocker clears slight bias offset.
// audiolib:fx/tape-hysteresis#R11, G8; audiolib:dsp/nonlinear-stages#R2
function tapeStage(ctx) {
  const pre = new BiquadFilterNode(ctx, { type: "highshelf", frequency: 1500, gain: 4.0 });
  const sat = tapeColor(ctx);
  const dc = new BiquadFilterNode(ctx, { type: "highpass", frequency: 14, Q: -3.01 });
  const de = new BiquadFilterNode(ctx, { type: "highshelf", frequency: 1500, gain: -4.0 });
  pre.connect(sat).connect(dc).connect(de);
  return { input: pre, output: de };
}

function createStudio(ctx, beat, random) {
  const { input, volume } = createMaster(ctx);
  const waves = halcyonWaves(ctx);
  const hzLimit = ctx.sampleRate * 0.45;

  // The lead, kick and bass bypass the backing filter. Only cymbals and
  // shakers see the high shelf, so a dark hat pass keeps the snare intact.
  const keys = new BiquadFilterNode(ctx, { type: "lowpass", frequency: Math.min(7200, hzLimit), Q: -2.8 });
  const hats = new BiquadFilterNode(ctx, { type: "highshelf", frequency: Math.min(4400, hzLimit), gain: 0 });
  const bassColor = new BiquadFilterNode(ctx, { type: "highshelf", frequency: 165, gain: 0 });
  const synth = chorus(ctx, keys, waves);
  const echoSend = new GainNode(ctx);
  const drumRoom = new GainNode(ctx, { gain: 0.36 });
  // Acoustic guitar commuted body resonances: 103 Hz air + 198 Hz top plate + 423 Hz neck.
  // audiolib:synthesis/physical-model-realism#N2, N3
  const guitarAir = new BiquadFilterNode(ctx, { type: "peaking", frequency: 103, Q: 2.2, gain: 1.9 });
  const guitarBody = new BiquadFilterNode(ctx, { type: "peaking", frequency: 198, Q: 2.3, gain: 2.8 });
  const neck = new BiquadFilterNode(ctx, { type: "peaking", frequency: 423, Q: 1.9, gain: 1.7 });
  guitarBody.connect(guitarAir).connect(neck).connect(keys);

  // Felt piano warm wooden soundboard cabinet body EQ.
  const pianoBody = new BiquadFilterNode(ctx, { type: "peaking", frequency: 245, Q: 1.5, gain: 2.1 });
  const pianoAir = new BiquadFilterNode(ctx, { type: "peaking", frequency: 1180, Q: 1.1, gain: 1.4 });
  pianoBody.connect(pianoAir).connect(keys);

  // Shared nonlinearities for analog bass, kick warmth, and vintage converter age.
  const bassCurve = asymmetricCurve(2.0, 0.16);
  const kickSatCurve = asymmetricCurve(1.45, 0.08);
  const kickSat = new WaveShaperNode(ctx, { curve: kickSatCurve, oversample: "4x" });
  const kickDc = new BiquadFilterNode(ctx, { type: "highpass", frequency: 18, Q: -3.01 });
  kickSat.connect(kickDc).connect(input);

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
  const percussionTone = new BiquadFilterNode(ctx, { frequency: Math.min(8600, hzLimit), Q: -3.01 });
  // Keep the initial stick impact and bring up quieter wire and skin tails
  // in parallel. The bass and kick bypass this short, driven room.
  const crush = new WaveShaperNode(ctx, {
    curve: Float32Array.from({ length: 8193 }, (_, i) => 0.148 * Math.tanh(10 * (i / 4096 - 1))),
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
  percussionTone.connect(new GainNode(ctx, { gain: 0.82 })).connect(input);
  percussionTone.connect(crush).connect(new GainNode(ctx, { gain: 0.46 })).connect(input);
  percussionTone.connect(spGrit).connect(spLp).connect(spGain).connect(input);
  duck.connect(new GainNode(ctx, { gain: 1.15 })).connect(input);

  // Worn stereo tape transport on the harmonic bus only (kick and bass stay rock-solid).
  // Split L/R capstan lines add subtle analog azimuth drift plus tape-sag dip capability.
  const tape = new GainNode(ctx);
  accents.connect(tape);
  keys.connect(tape);
  const tapeSplit = new ChannelSplitterNode(ctx, { numberOfOutputs: 2 });
  const tapeMerge = new ChannelMergerNode(ctx, { numberOfInputs: 2 });
  const tapeL = new DelayNode(ctx, { delayTime: 0.011, maxDelayTime: 0.25 });
  const tapeR = new DelayNode(ctx, { delayTime: 0.0112, maxDelayTime: 0.25 });
  tape.connect(tapeSplit);
  tapeSplit.connect(tapeL, 0);
  tapeSplit.connect(tapeR, 1);
  tapeL.connect(tapeMerge, 0, 0);
  tapeR.connect(tapeMerge, 0, 1);

  const wowLfo1 = new OscillatorNode(ctx, { frequency: 0.27 });
  const wowLfo2 = new OscillatorNode(ctx, { frequency: 0.51 });
  const flutLfo = new OscillatorNode(ctx, { frequency: 7.43 });
  const azimLfo = new OscillatorNode(ctx, { frequency: 0.37 });
  const wowGain = new GainNode(ctx, { gain: 0.00105 });
  const wow2Gain = new GainNode(ctx, { gain: 0.00044 });
  const flutGain = new GainNode(ctx, { gain: 0.000034 });
  const azimPos = new GainNode(ctx, { gain: 0.00016 });
  const azimNeg = new GainNode(ctx, { gain: -0.00016 });
  wowLfo1.connect(wowGain);
  wowLfo2.connect(wow2Gain);
  flutLfo.connect(flutGain);
  for (const mod of [wowGain, wow2Gain, flutGain]) {
    mod.connect(tapeL.delayTime);
    mod.connect(tapeR.delayTime);
  }
  azimLfo.connect(azimPos).connect(tapeL.delayTime);
  azimLfo.connect(azimNeg).connect(tapeR.delayTime);
  wowLfo1.start();
  wowLfo2.start();
  flutLfo.start();
  azimLfo.start();

  const tapeSat = tapeStage(ctx);
  const rolloff = new BiquadFilterNode(ctx, { frequency: Math.min(6200, hzLimit), Q: -3.01 });
  // Gentle DJ highpass for subtle transition lifts (Q -3.01).
  const djHp = new BiquadFilterNode(ctx, { type: "highpass", frequency: 24, Q: -3.01 });
  tapeMerge.connect(tapeSat.input);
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
  // audiolib:fx/delay-chorus-bbd#R15, R16, R20, N24
  const dark = new BiquadFilterNode(ctx, { frequency: Math.min(2200, hzLimit), Q: -3.01 });
  const echoHp = new BiquadFilterNode(ctx, { type: "highpass", frequency: 190, Q: -3.01 });
  accents.connect(echoSend).connect(dark).connect(echoHp);

  const unityLoopCurve = Float32Array.from({ length: 8193 }, (_, i) => Math.tanh(1.2 * (i / 4096 - 1)) / 1.2);
  const tapTime = Math.max(0.01, beat * 0.75);
  const echoFbNodes = [];
  const echoSpecs = [
    { pan: 0.54, gain: 0.23, lfoHz: 0.23, lpHz: 2900 },
    { pan: -0.46, gain: 0.22, lfoHz: 0.301, lpHz: 2300 },
    { pan: 0.44, gain: 0.19, lfoHz: 0.19, lpHz: 1800 },
    { pan: -0.36, gain: 0.16, lfoHz: 0.271, lpHz: 1450 },
  ];
  let echoHead = echoHp;
  for (let i = 0; i < echoSpecs.length; i++) {
    const spec = echoSpecs[i];
    const del = new DelayNode(ctx, { delayTime: tapTime, maxDelayTime: 2 });
    const lfo = new OscillatorNode(ctx, { frequency: spec.lfoHz });
    lfo.connect(new GainNode(ctx, { gain: 0.0008 })).connect(del.delayTime);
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

  // Generate session-level noise, PhISEM percussion, found-sound foley,
  // 8-line FDN room + shimmer IRs, dispersive spring tank IR, and vinyl/rain beds once per session.
  const noise = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate);
  const data = noise.getChannelData(0);
  for (let i = 0; i < data.length; i++) data[i] = 2 * random() - 1;
  const shakerHits = Array.from({ length: 4 }, () => phisemHit(ctx, "Shaker", random));
  const tambHits = Array.from({ length: 3 }, () => phisemHit(ctx, "Tambourine", random));
  const foleyHits = [0, 1, 2].map(v => foleyHit(ctx, v, random));

  // Aux-send 8-line Householder FDN reverb (HPF 240 Hz, LPF 4300 Hz, ducked return).
  // audiolib:fx/fdn-reverb#R28, R29
  const room = fdnRoom(ctx, 1.65, 0.58, 0.34, 0);
  const reverb = new ConvolverNode(ctx, { buffer: room, disableNormalization: true });
  const roomHp = new BiquadFilterNode(ctx, { type: "highpass", frequency: 240, Q: -3.01 });
  const roomTone = new BiquadFilterNode(ctx, { frequency: Math.min(4300, hzLimit), Q: -3.01 });
  const roomDuck = new GainNode(ctx, { gain: 1 });
  djHp.connect(roomHp);
  percussionTone.connect(drumRoom).connect(roomHp);
  roomHp.connect(reverb).connect(roomTone).connect(roomDuck).connect(new GainNode(ctx, { gain: 0.54 })).connect(input);

  // Secondary dispersive spring tank reverb (dub throws, melodica, rubber guitar, koto).
  const springBuf = springTankIR(ctx, 1.25);
  const springConv = new ConvolverNode(ctx, { buffer: springBuf, disableNormalization: true });
  const springSend = new GainNode(ctx, { gain: 0.06 });
  const springBus = new GainNode(ctx);
  const springHp = new BiquadFilterNode(ctx, { type: "highpass", frequency: 260, Q: -3.01 });
  const springLp = new BiquadFilterNode(ctx, { frequency: Math.min(3700, hzLimit), Q: -3.01 });
  accents.connect(springSend).connect(springBus);
  springBus.connect(springHp).connect(springConv).connect(springLp)
    .connect(new GainNode(ctx, { gain: 0.42 })).connect(input);

  // Secondary octave+fifth shimmer wash opened in breakdowns, bridges & haunted pads.
  const shimmerBuf = fdnRoom(ctx, 2.7, 0.80, 0.42, 0.28);
  const shimmerConv = new ConvolverNode(ctx, { buffer: shimmerBuf, disableNormalization: true });
  const shimmerSend = new GainNode(ctx, { gain: 0 });
  const shimmerHp = new BiquadFilterNode(ctx, { type: "highpass", frequency: 320, Q: -3.01 });
  const shimmerLp = new BiquadFilterNode(ctx, { frequency: Math.min(3500, hzLimit), Q: -3.01 });
  djHp.connect(shimmerSend).connect(shimmerHp).connect(shimmerConv).connect(shimmerLp)
    .connect(new GainNode(ctx, { gain: 0.40 })).connect(input);

  // Breathing vinyl/rain meadow bed + ultra-subtle crate vinyl floor, strictly POST-reverb/delay.
  // audiolib:fx/vinyl-noise#R11
  const rainBuf = vinylRainBuffer(ctx, random, false);
  const rainSrc = new AudioBufferSourceNode(ctx, { buffer: rainBuf, loop: true });
  const rainGain = new GainNode(ctx, { gain: 0 });
  rainSrc.connect(rainGain).connect(input);
  rainSrc.start();

  const vinylBuf = vinylRainBuffer(ctx, random, true);
  const vinylSrc = new AudioBufferSourceNode(ctx, { buffer: vinylBuf, loop: true });
  const vinylGain = new GainNode(ctx, { gain: 0 });
  vinylSrc.connect(vinylGain).connect(input);
  vinylSrc.start();

  // audiolib:web/web-audio#R11, R12
  // Anchor once, then join bar endpoints on the audio clock. Reading .value
  // again here would read the current sound, several bars behind the queue.
  const automated = [
    keys.frequency, hats.gain, bassColor.gain, echoSend.gain, drumRoom.gain,
    spread.gain, center.gain, shimmerSend.gain, synth.wet.gain, rolloff.frequency,
    ...echoFbNodes.map(n => n.gain), djHp.frequency, rainGain.gain, spGain.gain,
    springSend.gain, vinylGain.gain, wowGain.gain,
  ];
  let automationStarted = false;
  function automate(target, start) {
    const end = start + 4 * beat;
    if (!automationStarted) {
      for (const param of automated) param.setValueAtTime(param.value, start);
      automationStarted = true;
    }
    // audiolib:web/web-audio-dsp#R3, R8
    const cutoff = Math.min(hzLimit, Math.max(10, 7200 * 2 ** (target.chords / 12)));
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
      synth.wet.gain.linearRampToValueAtTime(Math.max(0.1, Math.min(0.45, target.chorus)), end);
    }
    if (target.tapeWear !== undefined) {
      const wear = Math.max(0, Math.min(1, target.tapeWear));
      const tapeHz = Math.min(hzLimit, Math.max(3000, 7600 * (3900 / 7600) ** wear));
      rolloff.frequency.exponentialRampToValueAtTime(tapeHz, end);
      wowGain.gain.linearRampToValueAtTime(0.00065 + 0.00105 * wear, end);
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
      spGain.gain.linearRampToValueAtTime(Math.max(0.02, Math.min(0.20, target.grit)), end);
    }
    if (target.spring !== undefined) {
      springSend.gain.linearRampToValueAtTime(Math.max(0, Math.min(0.42, target.spring)), end);
    }
    if (target.vinyl !== undefined) {
      vinylGain.gain.linearRampToValueAtTime(Math.max(0, Math.min(0.08, target.vinyl)), end);
    }
  }

  // Capstan tape sag: thumb-on-reel pitch dip on the harmonic bus that catches cleanly into beat 1.
  function scheduleTapeSag(start, depth = 0.036, span = 0.36) {
    const t0 = start + 4 * beat - span;
    const peak = t0 + span * 0.72;
    const tEnd = start + 4 * beat + 0.04;
    for (const [node, base] of [[tapeL, 0.011], [tapeR, 0.0112]]) {
      node.delayTime.setValueAtTime(base, t0);
      node.delayTime.linearRampToValueAtTime(base + depth, peak);
      node.delayTime.linearRampToValueAtTime(base, tEnd);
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

  // Per-key cumulative tape wear for Tape strings (subtle aging across a session).
  const tapeWear = new Map();
  let previousBass;
  function pitched(event, time) {
    const { voice, note, length, pan, velocity: v } = event;
    const bass = ["Upright", "Sub", "Finger bass", "Analog bass"].includes(voice);
    const muted = voice === "Muted guitar";
    const rubber = voice === "Rubber guitar";
    const guitar = muted || voice === "Nylon guitar" || rubber;
    const output = bass ? bassColor : new StereoPannerNode(ctx, { pan });
    const lead = [
      "Vibraphone", "Hollow pluck", "Soft synth", "Bamboo flute", "Muted brass",
      "Music box", "Sea glass", "Glass bowl", "Porch melodica", "Midnight koto",
      "Thumb kalimba", "Raindrop harp", "Reverse swell",
    ].includes(voice);
    if (!bass) {
      const level = new GainNode(ctx, { gain: event.level ?? 1 });
      const bus = voice === "Halcyon keys" ? halcyonAge
        : (voice === "Pulse synth" || voice === "Soft focus") ? synth
        : voice === "Felt piano" ? pianoBody
        : lead ? accents : guitar ? guitarBody : keys;
      output.connect(level).connect(bus);
      // Only this note feeds the extra delay or spring reverb. Earlier tails stay intact.
      if (event.echo) level.connect(new GainNode(ctx, { gain: 1.22 })).connect(dark);
      if (event.spring || voice === "Porch melodica" || (voice === "Midnight koto" && event.bend)) {
        level.connect(new GainNode(ctx, { gain: event.spring ?? 0.34 })).connect(springBus);
      }
    }
    const hz = 440 * 2 ** ((note - 69) / 12);
    const duration = length * beat;
    const release = bass ? 0.12 : muted || rubber ? 0.085
      : (voice === "Soft focus" || voice === "Ghost choir" || voice === "Memory grain") ? 0.92
      : voice === "Reverse swell" ? 0.015 : 0.49;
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

    if (rubber) {
      const buffer = rubberGuitarNote(ctx, hz, duration + release + 0.03, touch, random);
      const src = new AudioBufferSourceNode(ctx, { buffer });
      play(src, output, time, 0.145 * v, 0.0025, duration, 0.92, release);
      if (event.double !== false) {
        const second = rubberGuitarNote(ctx, hz * 0.9982, duration + release + 0.03, touch * 0.82, random);
        const far = new StereoPannerNode(ctx, { pan: pan < 0 ? 0.72 : -0.72 });
        far.connect(guitarBody);
        play(new AudioBufferSourceNode(ctx, { buffer: second }), far, time + 0.014 + random() * 0.013,
          0.145 * v * 0.44 * (event.level ?? 1), 0.004, duration, 0.74, release);
      }
      // Subtle finger pad damp at release.
      noiseBurst(output, time + duration, 760 + hz * 0.6, 1.4, 0.019 * v, 0.006, 0.055);
    } else if (guitar || ["Felt piano", "Upright", "Finger bass"].includes(voice)) {
      const piano = voice === "Felt piano";
      const buffer = stringNote(ctx, voice, hz, duration + release + 0.01, touch, random, note);
      const string = new AudioBufferSourceNode(ctx, { buffer });
      if (guitar || bass) {
        string.detune.setValueAtTime(slide || 5 + 12 * touch, time);
        string.detune.setTargetAtTime(0, time, slide ? 0.019 : 0.013);
      }
      const level = bass ? 0.158 : muted ? 0.120 : piano ? 0.098 : 0.114;
      play(string, output, time, level * v, piano ? 0.006 : 0.003, duration, 1, release);
      if (guitar && event.double !== false) {
        // A softer second player picks on the opposite side. Different
        // position, tuning and onset avoid a copy with a fixed comb delay.
        const second = stringNote(ctx, voice, hz * 0.9978, duration + release + 0.02, touch * 0.81, random, note);
        const far = new StereoPannerNode(ctx, { pan: pan < 0 ? 0.74 : -0.74 });
        far.connect(guitarBody);
        play(new AudioBufferSourceNode(ctx, { buffer: second }), far, time + 0.013 + random() * 0.014,
          level * v * 0.46 * (event.level ?? 1), 0.006, duration, 0.71, release);
      }
      if (guitar) {
        // A finger lifting off the string leaves a short muted rattle; occasional subtle fret squeak.
        noiseBurst(output, time + duration, 880 + hz, 1.5, 0.024 * v, 0.008, 0.071);
        if (event.time < 0.35 && random() < 0.18) {
          noiseBurst(output, time, 2900 + 600 * random(), 6.5, 0.012 * v, 0.005, 0.045);
        }
      }
      if (piano) {
        // Sympathetic open-string octave shimmer + quiet felt damper-release thump.
        if (hz * 2 < 0.45 * ctx.sampleRate) {
          const symp = new OscillatorNode(ctx, { type: "sine", frequency: hz * 2 });
          play(symp, output, time + 0.02, 0.009 * touch, 0.06, duration * 0.9, 0.25, 0.42);
        }
        noiseBurst(output, time + duration, 420, 1.2, 0.012 * touch, 0.005, 0.062);
      }
      // Short hammer, nail or finger contact and soundboard resonance.
      noiseBurst(output, time, (bass ? 460 : piano ? 950 : 1850) * (0.6 + v), 0.96,
        (guitar ? 0.056 : 0.024) * v * v, 0.002, muted ? 0.032 : piano ? 0.082 : 0.055);
      if (bass) {
        const wood = voice === "Upright";
        partial(1, 0.040, 0.029, wood ? 8 : 13);
        partial(2, wood ? 0.036 : 0.028, 0.008, wood ? 1.85 : 2.8);
        if (wood) {
          noiseBurst(output, time + 0.01, 340, 2.2, 0.072 * touch, 0.008, 0.19);
        } else {
          partial(3, 0.036 * v, 0.004, 1.14);
          partial(5, 0.020 * v, 0.003, 0.48);
        }
      }
    } else if (voice === "Electric piano") {
      const damp = duration < 1 ? 0.14 : 0.34;
      const tremolo = Float32Array.from({ length: 48 }, (_, i) =>
        Math.max(-1, Math.min(1, pan + 0.28 * Math.sin((time + duration * i / 47) * 2 * Math.PI * 2.8))));
      output.pan.setValueCurveAtTime(tremolo, time, duration);
      // Cut the tine three semitones higher and slow the generated strike
      // back down. The pitch is unchanged but the metallic bloom lasts longer.
      const speed = 2 ** (-3 / 12);
      const buffer = tineNote(ctx, hz / speed, (duration + damp + 0.01) * speed, touch, random());
      const tine = new AudioBufferSourceNode(ctx, { buffer, playbackRate: speed });
      play(tine, output, time, 0.188, 0.005, duration, 1, damp);
      noiseBurst(output, time, 760, 0.75, 0.031 * touch ** 2, 0.003, 0.072);
      noiseBurst(output, time + duration, 470, 1.1, 0.014 * touch, 0.004, 0.063);
    } else if (voice === "Tape keys") {
      // Upgraded Wurlitzer 200A reed bark on worn tape with stereo suitcase autopan.
      const trem = Float32Array.from({ length: 48 }, (_, i) =>
        Math.max(-1, Math.min(1, pan + 0.30 * Math.sin((time + duration * i / 47) * 2 * Math.PI * 4.2))));
      output.pan.setValueCurveAtTime(trem, time, duration);
      const tone = new BiquadFilterNode(ctx, {
        frequency: Math.min(hzLimit, 1650 + 3400 * touch), Q: -1.9,
      });
      tone.connect(output);
      const buffer = wurlitzerNote(ctx, hz, duration + release + 0.05, touch, random);
      play(new AudioBufferSourceNode(ctx, { buffer }), tone, time, 0.118 * (0.45 + 0.55 * touch), 0.003, duration, 0.62, release);
      // Variable-length felt hammer noise thump.
      noiseBurst(tone, time, 880 + 560 * touch, 0.85, 0.034 * touch, 0.002, 0.022 - 0.008 * touch);
    } else if (voice === "Halcyon keys") {
      // Soft band-limited keys with drifting pitch and converter grit.
      const cal = Math.sin((note + 1) * 41.02);
      const filter = new BiquadFilterNode(ctx, { Q: -1.1 });
      filter.connect(output);
      // Keytrack 0.32 st/note around C4 + thermal sag (audiolib:web/web-audio-dsp#R8).
      const baseSt = 73 + 0.32 * (note - 60) + cal * 2.1;
      const rest = Math.min(hzLimit, Math.max(120, 440 * 2 ** ((baseSt - 69) / 12)));
      const open = Math.min(hzLimit, rest * 2 ** ((10 + 20 * touch) / 12));
      filter.frequency.setValueAtTime(rest * 0.85, time);
      filter.frequency.exponentialRampToValueAtTime(open, time + 0.014);
      filter.frequency.exponentialRampToValueAtTime(rest, time + Math.min(duration, 0.48));
      const drift = Float32Array.from({ length: 48 }, (_, i) => {
        const t = time + duration * i / 47;
        return cal * 2.8 + 4.0 * Math.sin(2 * Math.PI * 0.217 * t + note);
      });
      const specs = [
        [waves.velvet, hz, -4.5, 0.056, 0.007, 0.44],
        [waves.bell, hz, 4.5, 0.032 * (0.4 + 0.6 * touch), 0.004, 0.26],
        [waves.reed, hz * 2, 2, 0.016 * touch, 0.011, 0.18],
      ];
      for (const [wave, freq, cents, gain, atk, sus] of specs) {
        if (freq >= 0.45 * ctx.sampleRate) continue;
        const osc = new OscillatorNode(ctx, { frequency: freq });
        osc.setPeriodicWave(wave);
        osc.detune.setValueCurveAtTime(drift.map(x => x + cents), time, duration);
        play(osc, filter, time, gain * touch, atk, duration, sus, 0.48);
      }
    } else if (voice === "Soft focus") {
      // Lush swelling stereo pad.
      const filter = new BiquadFilterNode(ctx, { Q: -2.1 });
      filter.connect(output);
      const low = Math.min(hzLimit, 460 + 0.95 * hz);
      const high = Math.min(hzLimit, 1380 + 1.55 * hz + 640 * touch);
      filter.frequency.setValueAtTime(low, time);
      filter.frequency.exponentialRampToValueAtTime(high, time + Math.min(duration * 0.55, 1.3));
      filter.frequency.exponentialRampToValueAtTime(low * 1.15, time + duration);
      const drift = Float32Array.from({ length: 48 }, (_, i) =>
        4.5 * Math.sin(2 * Math.PI * 0.19 * (time + duration * i / 47) + note * 0.7));
      const layers = [
        [waves.velvet, hz, -8, 0.038],
        [null, hz, 8.5, 0.023],
        [waves.choir, hz * 2, 1.5, 0.019 * (0.5 + 0.5 * touch)],
      ];
      for (const [wave, freq, cents, gain] of layers) {
        if (freq >= 0.45 * ctx.sampleRate) continue;
        const osc = new OscillatorNode(ctx, { type: "sawtooth", frequency: freq });
        if (wave) osc.setPeriodicWave(wave);
        osc.detune.setValueCurveAtTime(drift.map(x => x + cents), time, duration);
        play(osc, filter, time + random() * 0.02, gain * touch, 0.32, duration, 0.85, release);
      }
    } else if (voice === "Ghost choir") {
      // Dusty tape-sampled soul vocal choir with morphing formants.
      const buffer = ghostChoirNote(ctx, hz, duration + release + 0.1, touch, random);
      play(new AudioBufferSourceNode(ctx, { buffer }), output, time, 0.25 * touch, 0.16, duration, 0.88, release);
    } else if (voice === "Memory grain") {
      // Haunted micro-granular reverse-tape chord cloud.
      const buffer = memoryGrainNote(ctx, hz, duration + release + 0.15, touch, random);
      play(new AudioBufferSourceNode(ctx, { buffer }), output, time, 0.24 * touch, 0.12, duration, 0.86, release);
    } else if (voice === "Reverse swell") {
      // Magnetic print-through backward swell landing into the next bar's downbeat.
      const buffer = reverseSwellNote(ctx, hz, duration, touch, random);
      play(new AudioBufferSourceNode(ctx, { buffer }), output, time, 0.21 * touch, 0.02, duration, 0.98, 0.012);
    } else if (voice === "Tape strings") {
      // Chamber bowed tape ensemble with wood-box violin/cello formants + cumulative key wear.
      const wear = Math.min(0.65, (tapeWear.get(note) ?? 0));
      tapeWear.set(note, wear + 0.035);
      const filter = new BiquadFilterNode(ctx, { Q: -3.2 });
      const droop = 1 - 0.28 * wear;
      filter.frequency.setValueAtTime(Math.min(hzLimit, hz * 1.9 * droop), time);
      filter.frequency.exponentialRampToValueAtTime(Math.min(hzLimit, (920 + hz * (1.35 + touch)) * droop), time + 0.48);
      filter.frequency.exponentialRampToValueAtTime(Math.min(hzLimit, (640 + hz) * droop), time + duration);
      const wood1 = new BiquadFilterNode(ctx, { type: "peaking", frequency: 480, gain: 2.2, Q: 1.4 });
      const wood2 = new BiquadFilterNode(ctx, { type: "peaking", frequency: 1220, gain: 1.6, Q: 1.6 });
      filter.connect(wood1).connect(wood2).connect(output);
      noiseBurst(filter, time, 1480, 1.35, (0.030 + 0.012 * wear) * touch, 0.036, 0.37);
      for (const direction of [-1, 1]) {
        const bow = new OscillatorNode(ctx, { type: "sawtooth", frequency: hz });
        const cents = direction * (5 + 4 * random());
        const motion = inflection(duration, 7 * direction, 3.2 + 5 * wear).map(x => x + cents);
        bow.detune.setValueCurveAtTime(motion, time, duration);
        const seat = new StereoPannerNode(ctx, { pan: direction * 0.62 });
        seat.connect(filter);
        const swell = new GainNode(ctx);
        swell.connect(seat);
        swell.gain.setValueAtTime(0.72, time);
        swell.gain.linearRampToValueAtTime(1, time + duration * (0.36 + random() * 0.23));
        swell.gain.linearRampToValueAtTime(0.62, time + duration);
        play(bow, swell, time + random() * 0.027, 0.042 * touch, 0.17 + random() * 0.12,
          duration, 0.92, 0.78);
      }
    } else if (voice === "Bamboo flute") {
      // Breathy shakuhachi waveguide-inspired voice.
      const buffer = shakuhachiNote(ctx, hz, duration + release + 0.05, touch, random, Boolean(event.bend));
      play(new AudioBufferSourceNode(ctx, { buffer }), output, time, 0.132 * touch, 0.012, duration, 0.72, 0.24);
    } else if (voice === "Muted brass") {
      // Harmon-mute Miles-style jazz trumpet.
      const buffer = harmonBrassNote(ctx, hz, duration + release + 0.05, touch, random, Boolean(event.bend));
      play(new AudioBufferSourceNode(ctx, { buffer }), output, time, 0.136 * touch, 0.010, duration, 0.74, 0.22);
    } else if (voice === "Porch melodica") {
      // Free-reed dub melodica with breath-coupled pitch sag.
      const buffer = melodicaNote(ctx, hz, duration + release + 0.05, touch, random);
      play(new AudioBufferSourceNode(ctx, { buffer }), output, time, 0.122 * touch, 0.012, duration, 0.76, 0.20);
    } else if (voice === "Midnight koto") {
      // Silk-string koto with bamboo plectrum & optional oshide bridge-press bend.
      const buffer = kotoNote(ctx, hz, duration + release + 0.12, touch, random, Boolean(event.bend));
      play(new AudioBufferSourceNode(ctx, { buffer }), output, time, 0.142 * touch, 0.002, duration, 0.68, release);
    } else if (voice === "Thumb kalimba") {
      // Resonant gourd kalimba with bottlecap buzz rattle on firm strokes.
      const buffer = kalimbaNote(ctx, hz, duration + release + 0.12, touch, random);
      play(new AudioBufferSourceNode(ctx, { buffer }), output, time, 0.20 * touch, 0.0018, duration, 0.58, release);
    } else if (voice === "Raindrop harp") {
      // Minnaert water-bubble onset blooming into glassy cistern resonance.
      const buffer = raindropHarpNote(ctx, hz, duration + release + 0.16, touch, random);
      play(new AudioBufferSourceNode(ctx, { buffer }), output, time, 0.25 * touch, 0.0025, duration, 0.60, release);
    } else if (voice === "Pulse synth") {
      // Saw + 27%-duty pulse + sub sine with slow per-voice analog drift (audiolib:web/web-audio-dsp#R14).
      const filter = new BiquadFilterNode(ctx, { Q: -1.4 });
      filter.connect(output);
      const rest = Math.min(hzLimit, 460 + 1.35 * hz);
      const open = Math.min(hzLimit, rest * 2 ** ((6 + 16 * touch) / 12));
      filter.frequency.setValueAtTime(rest * 0.77, time);
      filter.frequency.exponentialRampToValueAtTime(open, time + 0.020);
      filter.frequency.exponentialRampToValueAtTime(rest, time + Math.min(duration, 0.32));
      const drift = Float32Array.from({ length: 32 }, (_, i) =>
        3.5 * Math.sin(2 * Math.PI * 0.083 * (time + duration * i / 31) + note));
      const saw = new OscillatorNode(ctx, { type: "sawtooth", frequency: hz });
      saw.detune.setValueCurveAtTime(drift.map(x => x - 3.5), time, duration);
      play(saw, filter, time, 0.060 * touch, 0.013 + (1 - v) * 0.015, duration, 0.55, 0.29);
      const pulse = new OscillatorNode(ctx, { frequency: hz });
      pulse.setPeriodicWave(waves.pulse27);
      pulse.detune.setValueCurveAtTime(drift.map(x => x + 3.5), time, duration);
      play(pulse, filter, time, 0.030 * touch, 0.015 + (1 - v) * 0.014, duration, 0.52, 0.29);
      if (hz > 140) {
        const sub = new OscillatorNode(ctx, { type: "sine", frequency: hz * 0.5 });
        play(sub, filter, time, 0.019 * touch, 0.018, duration, 0.62, 0.26);
      }
    } else if (voice === "Analog bass") {
      // Strictly mono; velocity scales filter before drive and level AFTER drive (#R7).
      // audiolib:dsp/nonlinear-stages#R7; audiolib:synthesis/bass#R6, R14-R17
      const pre = new GainNode(ctx);
      const lp1 = new BiquadFilterNode(ctx, { Q: -0.9 });
      const lp2 = new BiquadFilterNode(ctx, { Q: -3.01 });
      const rest = Math.min(hzLimit, 185 + 1.55 * hz);
      const open = Math.min(hzLimit, rest * 2 ** ((8 + 19 * touch) / 12));
      for (const lp of [lp1, lp2]) {
        lp.frequency.setValueAtTime(rest * 0.9, time);
        lp.frequency.exponentialRampToValueAtTime(open, time + 0.014);
        lp.frequency.exponentialRampToValueAtTime(rest, time + Math.min(duration, 0.26));
      }
      const postSat = new WaveShaperNode(ctx, { curve: bassCurve, oversample: "4x" });
      const dc = new BiquadFilterNode(ctx, { type: "highpass", frequency: 14, Q: -3.01 });
      const velOut = new GainNode(ctx, { gain: 0.215 * (0.28 + 0.72 * v) });
      pre.connect(lp1).connect(lp2).connect(postSat).connect(dc).connect(velOut).connect(output);

      const saw = new OscillatorNode(ctx, { type: "sawtooth", frequency: hz });
      const pulse = new OscillatorNode(ctx, { frequency: hz });
      pulse.setPeriodicWave(waves.pulse43);
      const sub = new OscillatorNode(ctx, { type: "sine", frequency: hz > 58 ? hz * 0.5 : hz });
      const glideTau = slide ? 0.042 : 0.011;
      for (const [osc, det, level] of [[saw, 0, 0.44], [pulse, 3.5, 0.36], [sub, 0, 0.42]]) {
        osc.detune.setValueAtTime((slide || 10) + det, time);
        osc.detune.setTargetAtTime(det, time, glideTau);
        play(osc, pre, time, level, 0.007, duration, 0.68, release);
      }
      noiseBurst(pre, time, 460, 0.9, 0.065 * touch, 0.002, 0.025);
    } else if (voice === "Sub") {
      // Warm sub: clean mono fundamental + subtle saturated body
      // highpassed AFTER saturation so the bass line translates on small speakers.
      // audiolib:synthesis/bass#R14, R16, R17
      partial(1, 0.132, 0.012, 14);
      partial(1, 0.032, 0.008, 5, "triangle");
      partial(2, 0.072 * v, 0.006, 4.6);
      partial(3, 0.044 * v, 0.003, 1.9);
      partial(4, 0.028 * v, 0.006, 0.56);
      partial(5, 0.017 * v, 0.004, 0.29);
      const bodyOsc = new OscillatorNode(ctx, { type: "sine", frequency: hz });
      bodyOsc.detune.setValueAtTime(slide || 11, time);
      bodyOsc.detune.setTargetAtTime(0, time, slide ? 0.024 : 0.009);
      const bodySat = new WaveShaperNode(ctx, { curve: bassCurve, oversample: "4x" });
      const bodyHp = new BiquadFilterNode(ctx, { type: "highpass", frequency: 95, Q: -3.01 });
      const bodyAmp = new GainNode(ctx, { gain: 0.040 * v });
      bodySat.connect(bodyHp).connect(bodyAmp).connect(output);
      play(bodyOsc, bodySat, time, 0.65, 0.01, Math.min(duration, 1.8), 0.2, release);
    } else if (voice === "Vibraphone") {
      // Real spinning motor-fan tremolo + aluminum resonator tube warmth + soft yarn mallet.
      const ring = event.echo ? 5.6 : 3.8;
      const motorBus = new GainNode(ctx, { gain: 0.88 });
      motorBus.connect(output);
      const motor = new OscillatorNode(ctx, { frequency: 3.55 });
      const motorDepth = new GainNode(ctx, { gain: 0.14 });
      motor.connect(motorDepth).connect(motorBus.gain);
      motor.start(time);
      motor.stop(time + duration + release + 0.08);
      sources.push(motor);
      const vibPart = (ratio, lvl, atk, dec) => {
        const frequency = hz * ratio;
        if (frequency >= 0.47 * ctx.sampleRate) return;
        const osc = new OscillatorNode(ctx, { frequency });
        const hold = Math.min(duration, dec);
        play(osc, motorBus, time, lvl * touch, atk, hold, 0.001 ** (hold / dec), release);
      };
      vibPart(1, 0.072, 0.013 - v * 0.008, ring);
      vibPart(1.004, 0.015, 0.012, ring * 0.79);
      vibPart(3.983, 0.032 * v ** 2, 0.003, 0.87);
      vibPart(9.18, 0.013 * v ** 2, 0.002, 0.18);
      noiseBurst(output, time, 1180, 1.1, 0.038 * touch, 0.002, 0.066);
    } else if (voice === "Hollow pluck") {
      // Upgraded undercut marimba bar (audiolib:synthesis/wood-mallet-percussion#R2, R9, R20).
      const buffer = marimbaNote(ctx, hz, duration + release + 0.05, touch, random);
      play(new AudioBufferSourceNode(ctx, { buffer }), output, time, 0.126 * touch, 0.002, duration, 0.62, release);
    } else if (voice === "Soft synth") {
      // Alias-free 4-op phase modulation voice.
      const buffer = pmBellNote(ctx, hz, duration + release + 0.05, touch, random());
      play(new AudioBufferSourceNode(ctx, { buffer }), output, time, 0.098 * touch, 0.004, duration, 0.44, release);
    } else if (voice === "Music box") {
      // Cantilever bar + pin click.
      const buffer = tineBoxNote(ctx, hz, duration + release + 0.1, touch, random);
      play(new AudioBufferSourceNode(ctx, { buffer }), output, time, 0.108 * touch, 0.0015, duration, 0.52, release);
    } else if (voice === "Sea glass") {
      // Stereo additive glass chime.
      const buffer = seaGlassNote(ctx, hz, duration + release + 0.15, touch, random);
      play(new AudioBufferSourceNode(ctx, { buffer }), output, time, 0.118 * touch, 0.003, duration, 0.56, release);
    } else if (voice === "Glass bowl") {
      // Modal singing bowl accent.
      const buffer = glassBowlNote(ctx, hz, duration + release + 0.35, touch, random);
      play(new AudioBufferSourceNode(ctx, { buffer }), output, time, 0.112 * touch, 0.005, duration, 0.65, release);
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

  // TR-808 six-square metallic cluster sharing one resonator (audiolib:synthesis/drums-hats-cymbals#R1).
  const metal = new BiquadFilterNode(ctx, { type: "bandpass", frequency: Math.min(7400, hzLimit), Q: 2.5 });
  const bright = new BiquadFilterNode(ctx, { type: "highpass", frequency: Math.min(4850, hzLimit), Q: -3.01 });
  const hatCeiling = new BiquadFilterNode(ctx, { type: "lowpass", frequency: Math.min(10800, hzLimit), Q: -3.01 });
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
    const pan = event.fill ? event.pan
      : voice === "Tambourine" ? -0.34
      : voice === "Foley" ? -0.44
      : voice === "Udu" ? 0.38
      : hat ? 0.34 : -0.11;
    const out = voice === "Kick" ? kickSat : new GainNode(ctx);
    if (out !== kickSat) out.connect(new StereoPannerNode(ctx, { pan })).connect(hat ? hats : drums);
    // Subtle micro-detune per hit prevents machine-gun repetition.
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
      // Four distinct kick personalities: Dusty (SP-1200), 808 (key-tuned sub boom),
      // Felt (warm acoustic jazz kick), and Cassette (snappy compressed boom-bap).
      // audiolib:synthesis/drums-kick-tom#R10, R13, R14, R21
      const style = event.style || "Dusty";
      const baseHz = style === "808"
        ? (event.tuneHz ? Math.max(40, Math.min(58, event.tuneHz)) : 47)
        : style === "Felt" ? 58 : style === "Cassette" ? 54 : 51;
      const clickHz = style === "Felt" ? 950 : style === "Cassette" ? 1850 : style === "808" ? 1100 : 1420;
      const clickGain = style === "808" ? 0.075 : style === "Felt" ? 0.095 : 0.125;
      noiseBurst(out, time, clickHz + hit * 720, 0.85, clickGain * hit ** 2, 0.001, style === "Cassette" ? 0.032 : 0.044);
      if (style === "808") {
        // Short 6 ms circuit-style attack octave jump + warm long resonant sub (R10, N13).
        mode(baseHz * 2.1, 0.095, 0.11, 1.45);
        mode(baseHz * 3.0, 0.042 * hit, 0.08, 1.15); // Phone-speaker 3*f0 warmth (R14).
      } else if (style === "Felt") {
        mode(118, 0.11, 0.18, 1.32);
        mode(215, 0.052, 0.11, 1.18);
      } else {
        mode(style === "Cassette" ? 116 : 109, 0.12, 0.16, 1.56);
        mode(182, 0.054, 0.10, 1.32);
        mode(312, 0.042 * hit, 0.09, 1.12); // Warm boom-bap shell knock.
      }
      // Preserve kick sidechain ducking on bass, harmonic backing, and room return.
      lowEnd.gain.setValueAtTime(1, time);
      lowEnd.gain.linearRampToValueAtTime(1 - 0.56 * hit, time + 0.008);
      lowEnd.gain.linearRampToValueAtTime(1, time + 0.146);
      duck.gain.setValueAtTime(1, time);
      duck.gain.linearRampToValueAtTime(1 - 0.21 * hit, time + 0.014);
      duck.gain.exponentialRampToValueAtTime(1, time + 0.21);
      // Gentle aux-reverb ducking lets tails bloom in pockets (audiolib:fx/fdn-reverb#R29).
      roomDuck.gain.setValueAtTime(1, time);
      roomDuck.gain.linearRampToValueAtTime(1 - 0.26 * hit, time + 0.008);
      roomDuck.gain.linearRampToValueAtTime(1, time + 0.16);
      const kick = new OscillatorNode(ctx);
      const startMul = style === "808" ? 2.4 : style === "Felt" ? 2.2 : 3.1;
      const startHz = Math.max(baseHz, baseHz * startMul ** (0.72 + 0.28 * hit)); // Never dips below f0 (R13).
      kick.frequency.setValueAtTime(startHz, time);
      kick.frequency.exponentialRampToValueAtTime(baseHz * 1.62 * pitch, time + (style === "808" ? 0.008 : 0.016));
      kick.frequency.exponentialRampToValueAtTime(baseHz * 1.12 * pitch, time + 0.068);
      kick.frequency.exponentialRampToValueAtTime(baseHz * pitch, time + (style === "808" ? 0.42 : 0.27));
      const ampLen = style === "808" ? 0.15 : style === "Cassette" ? 0.082 : 0.095;
      const ampRel = style === "808" ? 0.44 : style === "Felt" ? 0.24 : 0.27;
      const bodyPeak = style === "808" ? 0.25 : 0.31;
      return play(kick, out, time, bodyPeak * hit, 0.0019, ampLen, style === "808" ? 0.38 : 0.30, ampRel);
    }

    if (voice === "Shaker" || voice === "Tambourine") {
      // PhISEM stochastic bead/jingle collisions + airy top shimmer.
      const bank = voice === "Tambourine" ? tambHits : shakerHits;
      const sample = bank[Math.floor(random() * bank.length)];
      const src = new AudioBufferSourceNode(ctx, { buffer: sample, playbackRate: pitch });
      const peak = (voice === "Tambourine" ? 0.21 : 0.24) * hit;
      play(src, out, time, peak, voice === "Tambourine" ? 0.002 : 0.008, sample.duration * 0.92, 0.3, 0.03);
      return src;
    }

    if (voice === "Foley") {
      // Organic found-sound micro-percussion (cassette clunk, typewriter tap, flint spark).
      const sample = foleyHits[Math.floor(random() * foleyHits.length)];
      const src = new AudioBufferSourceNode(ctx, { buffer: sample, playbackRate: pitch * (0.94 + 0.12 * random()) });
      play(src, out, time, 0.44 * hit, 0.0012, sample.duration * 0.92, 0.25, 0.02);
      if (event.spring) out.connect(new GainNode(ctx, { gain: 0.32 })).connect(springBus);
      return src;
    }

    if (voice === "Udu") {
      // Hollow clay-pot Helmholtz cavity drum: pitch glides UPWARD as hand lifts off hole!
      const cav = new OscillatorNode(ctx);
      const loHz = (138 + 18 * random()) * pitch;
      const hiHz = loHz * (1.38 + 0.22 * hit);
      cav.frequency.setValueAtTime(loHz, time);
      cav.frequency.exponentialRampToValueAtTime(hiHz, time + 0.095);
      cav.frequency.exponentialRampToValueAtTime(hiHz * 0.96, time + 0.26);
      play(cav, out, time, 0.155 * hit, 0.004, 0.28, 0.15, 0.04);
      mode(485, 0.055, 0.075, 1.06);
      noiseBurst(out, time, 1650 * pitch, 1.4, 0.105 * hit, 0.001, 0.038);
      return cav;
    }

    if (hat) {
      // Stick tip + moving 808 metal bank with crisp airy top.
      const open = voice === "Open hat";
      const length = (open ? 0.48 : 0.114) * (0.85 + random() * 0.3);
      const strike = noiseBurst(out, time, 6800 * pitch, 1.24, 0.096 * hit, 0.0018, length);
      noiseBurst(out, time + 0.007, 9400 * pitch, 1.75, 0.052 * hit, 0.008, Math.min(1.22 * length, 0.51));
      if (openHat) {
        openHat.setValueAtTime(1, time);
        openHat.linearRampToValueAtTime(0, time + 0.008);
        openHat = null;
      }
      if (open) openHat = out.gain;
      const ring = new GainNode(ctx, { gain: 0 });
      hatCeiling.connect(ring).connect(out);
      envelope(ring.gain, time, 0.108 * hit, 0.0017, length);
      strike.onended = () => hatCeiling.disconnect(ring);
      // The plates never stop, so taking back a hit means unplugging its ring.
      sources.push({ stop() { strike.onended = null; hatCeiling.disconnect(ring); } });
    } else if (voice === "Conga") {
      mode(189, 0.125, 0.29, 1.23);
      mode(314, 0.062, 0.17, 1.13);
      noiseBurst(out, time, 1740, 1.2, hit * 0.14, 0.001, 0.068);
    } else if (voice === "Woodblock") {
      // Tuned free-free wood bar ratio 1 : 2.756 (audiolib:synthesis/wood-mallet-percussion#R1).
      mode(820, 0.108, 0.072, 1.04);
      mode(2260, 0.054, 0.038, 1.02);
      noiseBurst(out, time, 2900 * pitch, 1.8, 0.125 * hit, 0.001, 0.018);
    } else if (voice === "Clap") {
      // Classic 0 / 12 / 25 ms humanized multi-slap + diffuse room tail.
      // audiolib:synthesis/drums-snare-clap#R12, N12
      mode(201, 0.11, 0.16, 1.17);
      const hp = new BiquadFilterNode(ctx, { type: "highpass", frequency: 600, Q: -3.01 });
      hp.connect(out);
      for (const [idx, offset] of [0, 0.012, 0.025].entries()) {
        const j = idx ? (random() - 0.5) * 0.003 : 0;
        noiseBurst(hp, time + offset + j, 1380 * pitch, 1.50, (0.35 - idx * 0.03) * hit, 0.001, 0.046);
      }
      noiseBurst(hp, time + 0.025, 2580, 1.05, 0.20 * hit, 0.003, 0.30);
    } else if (voice === "Rim") {
      mode(436, 0.088, 0.089, 1.06);
      mode(723, 0.060, 0.066, 1.03);
      mode(1379, 0.044, 0.06, 1, 0.002);
      noiseBurst(out, time, 2450, 0.91, 0.24 * hit, 0.001, 0.092);
      noiseBurst(out, time + 0.006, 1370, 1.4, 0.098 * hit, 0.004, 0.209);
      if (event.dubThrow) out.connect(new GainNode(ctx, { gain: 0.55 })).connect(springBus);
    } else {
      // Two non-harmonic body modes (ratio 1.78) decaying faster than the wire tail,
      // with velocity-scaled wire brightness so ghost notes stay dark and intimate.
      // audiolib:synthesis/drums-snare-clap#R1-R4, R6, N1
      const brush = voice === "Brush";
      const velTone = 0.72 + 0.36 * hit; // Velocity brightens snare wires (R6).
      const snareBus = new BiquadFilterNode(ctx, { frequency: Math.min(6800 * velTone, hzLimit), Q: -3.01 });
      snareBus.connect(out);
      const bodyMode = (hz, gain, len, bend) => {
        const osc = new OscillatorNode(ctx);
        osc.frequency.setValueAtTime(hz * pitch * bend, time);
        osc.frequency.exponentialRampToValueAtTime(hz * pitch, time + Math.min(len / 2, 0.03));
        play(osc, snareBus, time, hit * gain, 0.0017, len);
      };
      const tune = event.snareTune || 1;
      bodyMode(185 * tune, brush ? 0.072 : 0.140, 0.145, 1.19);
      bodyMode(330 * tune, brush ? 0.038 : 0.074, 0.098, 1.10);
      for (const delay of [0.016, 0.039, 0.074]) {
        const gain = 0.115 * hit * Math.exp(-delay * 14);
        noiseBurst(snareBus, time + delay, (2550 + 1350 * random()) * velTone, 1.32, gain, 0.003, 0.118);
      }
      noiseBurst(snareBus, time, 1880 * pitch * velTone, 0.85, hit * (brush ? 0.16 : 0.34), brush ? 0.012 : 0.002, 0.25);
      noiseBurst(snareBus, time + 0.005, 4200 * pitch * velTone, 1.08, hit * 0.16, 0.006, brush ? 0.45 : 0.31);
      noiseBurst(snareBus, time + 0.019, 1020, 1.25, hit * 0.082, brush ? 0.035 : 0.003, 0.31);
      // Optional dub throw on marked backbeat snares -> feeds BOTH dub echo AND spring tank!
      if (event.echo || event.dubThrow) {
        snareBus.connect(new GainNode(ctx, { gain: 0.75 })).connect(dark);
        snareBus.connect(new GainNode(ctx, { gain: 0.58 })).connect(springBus);
      }
    }
  }

  let written = [];
  function schedule(bar, start) {
    let downbeat;
    sources = [];
    written = written.filter(item => item.start > ctx.currentTime);
    written.push({ start, sources });
    if (bar.automation) automate(bar.automation, start);
    if (bar.tapeSag) scheduleTapeSag(start, bar.tapeSag.depth ?? 0.034, bar.tapeSag.span ?? 0.34);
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
    for (const node of [tapeL, tapeR]) node.delayTime.cancelScheduledValues(time);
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
