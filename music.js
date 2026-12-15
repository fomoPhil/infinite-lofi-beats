"use strict";

// Each groove has a two-bar kick pattern, bass answers and an accent pattern.
// Positions are sixteenth notes. Leave a dependable backbeat under the changes.
const grooves = [
  { kicks: [[0, 6, 9], [0, 3, 10, 14]], bass: [[0, 6, 10], [0, 7, 10, 14]], hats: [0, 2, 4, 6, 7, 8, 10, 12, 14], swing: 0.056 },
  { kicks: [[0, 7, 10], [0, 5, 8, 11]], bass: [[0, 5, 10], [0, 8, 11]], hats: [0, 3, 4, 6, 8, 11, 12, 14, 15], swing: 0.025 },
  { kicks: [[0, 3, 8, 14], [0, 6, 9]], bass: [[0, 3, 9, 14], [0, 6, 10]], hats: [0, 2, 5, 6, 8, 10, 13, 14], swing: 0.072 },
  { kicks: [[0, 5, 10], [0, 7, 8, 13]], bass: [[0, 7, 10], [0, 5, 8, 13]], hats: [0, 2, 4, 7, 8, 10, 12, 15], swing: 0.04 },
];

// One pull writes one bar. Only the current song and its successor are kept.
function* compose(random = () => crypto.getRandomValues(new Uint32Array(1))[0] / 2 ** 32) {
  const pick = items => items[Math.floor(random() * items.length)];
  const change = (items, last) => pick(items.filter(item => item !== last));
  const scale = [0, 2, 4, 5, 7, 9, 11];
  const vamps = [[5, 3], [5, 1], [3, 0], [1, 4]];
  const turns = [[1, 4, 2, 5], [5, 3, 1, 4], [3, 2, 1, 0], [5, 2, 3, 1]];
  const rhythm = ["Muted guitar", "Nylon guitar", "Pulse synth"];
  const colors = ["Muted brass", "Bamboo flute", "Vibraphone", "Hollow pluck", "Soft synth"];
  // Each song has a two-bar call and an answering contour. The rhythm
  // belongs to the phrase so that a chord change needn't restart the tune.
  function motif() {
    const rhythm = pick([[3, 6, 10, 19, 22], [6, 9, 11, 17, 24], [2, 7, 15, 18, 23],
      [5, 8, 14, 21, 26], [7, 10, 16, 19, 25]]);
    const shape = pick([[0, 2, 1, -1, 0], [0, -1, -3, -2, -1], [0, 1, 3, 2, 1], [0, 2, 1, 0, -2]]);
    return { rhythm, shape };
  }

  // Keep the opening interval and its spacing. The answer enters one
  // sixteenth later, then turns back toward home with a new cadence.
  function respond({ rhythm, shape }) {
    const cadence = pick([[14, 19, 26], [13, 17, 22], [15, 21, 25]]);
    return {
      rhythm: [rhythm[0] + 1, rhythm[1] + 1, ...cadence],
      shape: [0, shape[1], shape[2], -Math.sign(shape[1]), 0],
    };
  }

  // Plan the changes across whole sections. Establish a two-chord vamp,
  // stretch the harmony in the break, then bring the original pair back.
  function progression(phrases, key, nextKey) {
    const pair = pick(vamps);
    const [a, b] = pair;
    const [c, d] = change(vamps, pair);
    const turn = pick(turns);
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
    const home = last ? change(rhythm, last.home) : "Muted guitar";
    const contrast = last ? change(rhythm, home) : "Pulse synth";
    const lead = last ? change(colors, last.lead) : pick(["Muted brass", "Bamboo flute"]);
    const groove = last ? change(grooves, last.groove) : pick([grooves[0], grooves[2]]);
    const call = motif();
    return {
      id: last ? last.id + 1 : 0,
      key: last ? (last.key + pick([5, 7])) % 12 : pick([0, 3, 5, 7, 8, 10]),
      home, contrast, lead, groove,
      alternate: change(grooves, groove),
      reply: change(colors, lead),
      keys: pick(["Felt piano", "Electric piano"]),
      bass: last ? change(["Upright", "Sub", "Finger bass"], last.bass) : "Sub",
      kit: last ? change(["Clap", "Rim", "Snare"], last.kit) : pick(["Clap", "Snare"]),
      call, response: respond(call),
      pocket: pick([0.014, 0.022, 0.032]),
      bassLine: pick([[0, 0, 7, 0], [0, 7, 0, 12], [0, 12, 7, 0], [0, 0, 12, 7]]),
      phrases: pick([6, 7, 8]),
    };
  }

  // Keep common tones in place. Choose the inversion with the least travel.
  const bassRoot = (key, degree) => 26 + (key + scale[degree] + 10) % 12;
  let previous = [52, 56, 60, 64];
  function chordSteps(degree, ninth) {
    // Use the eleventh over iii instead of rubbing a flat ninth against the root.
    if (degree === 4) return [2, 6, 8, 12];
    return [ninth ? (degree === 2 ? 10 : 8) : 0, 2, 4, 6];
  }

  function harmony(key, degree, ninth) {
    const chord = chordSteps(degree, ninth);
    const pitches = chord.map(offset => 49 + (key + scale[(degree + offset) % 7] + 11) % 12);
    pitches.sort((a, b) => a - b);
    let best = Infinity;
    let notes;
    while (pitches[3] <= 71) {
      const cost = pitches.reduce((sum, note, i) => sum + Math.abs(note - previous[i]), 0)
        + 0.45 * Math.abs(pitches[0] - 54);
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
  function melody(key, degrees, { rhythm, shape }, reverse) {
    const step = i => scale[(i + 14) % 7] + 12 * Math.floor(i / 7);
    const home = i => 58 + (key + step(i) + 2) % 12;
    const choices = [0, 2, 4, 6].map(interval => degrees[0] + interval);
    const root = pick(choices.filter(i => home(i) >= 61 && home(i) <= 66));
    const center = home(root);
    return rhythm.map((tick, i) => {
      const offset = reverse ? -shape[i] : shape[i];
      const note = center + step(root + offset) - step(root);
      const gap = (rhythm[i + 1] ?? 32) - tick;
      return { tick, note, length: Math.min(1.18, gap * (i === 1 ? 0.14 : 0.2)) };
    });
  }

  // Treat each eight bars as a mixer pass. One part recedes by bar four
  // and comes back by bar eight. Bass color and room depth take all eight.
  let desk = { chords: 0, hats: 0, bass: 0, echo: 1, room: 0.32, width: 1 };
  let focus;
  function mixPhrase(breakdown, returning, bridge, opensOut) {
    focus = breakdown ? "break" : returning ? "hats" : bridge ? "chords"
      : change(["chords", "hats", "echo"], focus);
    const entry = desk;
    const middle = {
      width: breakdown ? 0.22 : returning ? 1.19 : opensOut ? 0.45 : 1.1,
      chords: breakdown ? -36 : focus === "chords" ? -26 - random() * 5 : -5 - random() * 7,
      hats: breakdown ? -7 : focus === "hats" ? -5 - random() * 2 : -1.5,
      echo: focus === "echo" ? 1.9 : 0.6 + random() * 0.6,
    };
    desk = {
      width: bridge ? 0.62 : returning ? 1.24 : opensOut ? 1.16 : 0.54,
      chords: -5 + random() * 8,
      hats: -1 + random() * 2.5,
      bass: entry.bass >= 0 ? -1.5 - random() * 2 : 0.5 + random(),
      echo: 0.65 + random() * 0.6,
      room: breakdown || focus === "echo" ? 0.68 : 0.17 + random() * 0.22,
    };
    return bar => {
      const glide = (a, b, t) => a + (b - a) * (1 - Math.cos(Math.PI * t)) / 2;
      const arc = part => bar < 4
        ? glide(entry[part], middle[part], (bar + 1) / 4)
        : glide(middle[part], desk[part], (bar - 3) / 4);
      return {
        chords: arc("chords"), hats: arc("hats"), echo: arc("echo"), width: arc("width"),
        bass: glide(entry.bass, desk.bass, (bar + 1) / 8),
        room: glide(entry.room, desk.room, (bar + 1) / 8),
      };
    };
  }

  let lastFill;
  let current = song();
  while (true) {
    const next = song(current);
    const sections = progression(current.phrases, current.key, next.key);
    for (const [phrase, degrees] of sections.entries()) {
      const bridge = phrase === current.phrases;
      const breakdown = phrase === 3;
      const returning = phrase === current.phrases - 1;
      const answer = phrase % 2 === 1 && !bridge;
      const groove = phrase === 2 || phrase === 4 ? current.alternate : current.groove;
      const riff = pick([[2, 7, 10], [0, 6, 11], [3, 8, 14]]);
      const invert = phrase === 2 || phrase === 4;
      const call = melody(current.key, degrees, current.call, invert);
      const reply = melody(current.key, degrees.slice(4), current.response, invert);
      const pickups = pick([[1, 7], [2, 6], [3, 7]]);
      // Leave the blend and the first half of the breakdown to breathe.
      const fillBar = bridge ? -1 : breakdown ? 7 : phrase === 0 ? 3 : pick([3, 7, 7, -1]);
      // Sometimes the reply opens out. Other times the ensemble steps
      // away to expose the bass and the answering instrument.
      const opensOut = phrase === 0 || breakdown || (phrase > 1 && !answer);
      const automate = mixPhrase(breakdown, returning, bridge, opensOut);
      // Let one side of the dialogue trail into the gap. Leave the blend dry.
      const echoBar = bridge ? -1 : breakdown ? 5 : pick([1, 5]);
      const loosen = breakdown ? 0.013 : returning ? -0.011 : pick([-0.012, -0.008, 0.008, 0.012]);
      for (let bar = 0; bar < 8; bar++) {
        const mix = bridge ? (bar + 0.5) / 8 : 0;
        const active = mix < 0.5 ? current : next;
        const feel = mix < 0.5 ? groove : next.groove;
        const side = bar % 2;
        const degree = degrees[bar];
        const notes = harmony(current.key, degree, bar % 4 !== 3 || degree === degrees[bar - 1]);
        const bass = bassRoot(current.key, degree);
        const nextDegree = degrees[bar + 1] ?? sections[phrase + 1]?.[0] ?? degree;
        const following = bassRoot(current.key, nextDegree);
        const events = [];
        const turnaround = bar % 4 === 3;
        const pickupBar = pickups.includes(bar);
        const hasFill = bar === fillBar;
        const push = 0.006 * Math.sin(bar * Math.PI / 2);
        function add(voice, step, velocity, note, length, pan = 0, lag = 0, level = 1) {
          const grid = step / 4;
          // The band leans together for four bars, then pulls back. Keep
          // the kick's own touch and let the offbeats share the same swing.
          const lean = Math.sin(Math.PI * (bar + grid / 4) / 4);
          const swing = (feel.swing + loosen * lean) * (step % 4 === 2 ? 1 : step % 2 ? 0.48 : 0);
          const pocket = voice === "Kick" ? push : (voice === "Hat" ? -0.007 : lag) + 0.32 * loosen * lean;
          const time = Math.max(0, grid + swing + pocket + (random() - 0.5) * 0.009);
          const touch = (0.94 + random() * 0.06) * (voice === "Kick" ? 1 : 1 + 0.045 * lean);
          const event = { voice, time, level, velocity: Math.min(1, velocity * touch), note, length, pan };
          events.push(event);
          return event;
        }

        // The kick keeps its two-bar hook. Ghost strokes and open hats mark
        // the ends of phrases, while the backbeat sits about 20 ms late.
        const sparse = breakdown && bar < 4;
        const thin = !bridge && !returning && (bar < 4) === opensOut;
        const full = !bridge && !thin && (returning || bar % 4 < 3);
        const kicks = sparse ? [0, 10] : feel.kicks[side].slice();
        // Let the line breathe before a new section. Across a fill, move
        // only the last kick so the listener can still follow the pocket.
        if (!sparse && pickupBar) {
          if (bar === 7 && kicks.at(-2) >= 10) kicks.pop();
          else kicks[kicks.length - 1] = bar === 7 ? 10 : 13;
        }
        if (!sparse && bar === 3 && kicks.length > 2) kicks.pop();
        for (const step of kicks) add("Kick", step, step === 0 ? 1 : step > 12 ? 0.63 : 0.85);
        const kit = sparse ? "Brush" : phrase === 2 ? "Rim" : active.kit;
        for (const step of [4, 12]) add(kit, step, step === 4 ? 0.93 : 1, undefined, undefined, 0, active.pocket);
        if (!sparse && side && !hasFill) add("Snare", bar === 7 ? 15 : 11, 0.28);
        if (!sparse && pickupBar) add("Snare", 3, 0.21);
        const hats = mix >= 0.25 ? next.groove.hats : feel.hats;
        for (const step of hats) {
          if ((sparse && step % 4) || ((bar === 7 || hasFill) && step > 12)) continue;
          if (step % 4 && pickupBar && random() < 0.22) continue;
          const voice = step === 14 && bar % 4 === 3 ? "Open hat" : answer ? "Shaker" : "Hat";
          add(voice, step, step % 4 === 0 ? 0.84 : step % 2 ? 0.36 : 0.57);
        }
        if (!sparse && bar >= 4) {
          add("Conga", side ? 3 : 7, 0.52);
          if (side && !hasFill) add("Conga", 14, 0.35);
        }

        // Short syncopated notes leave holes for the kick. Walk into the
        // next root at a phrase ending instead of picking unrelated notes.
        const pattern = sparse ? [0, 10] : feel.bass[side].slice();
        if (!sparse && pickupBar && pattern.at(-1) < 13) pattern.push(14);
        if (!sparse && bar === 3) pattern.splice(1, pattern.length - 1, 6, 13);
        const bassVoice = mix < 0.625 ? current.bass : next.bass;
        pattern.forEach((step, i) => {
          const space = ((pattern[i + 1] ?? 16) - step) / 4;
          const pickup = turnaround && bar < 7 && i === pattern.length - 1;
          const interval = side && i === 1 ? 7 : active.bassLine[i % 4];
          const note = pickup ? following + (following <= bass ? 1 : -1) : bass + interval;
          const sustain = step === 0 ? 0.91 : pickup ? 0.83 : (step % 2 ? 0.52 : 0.76);
          add(bassVoice, step, i === 0 ? 1 : pickup ? 0.61 : 0.79, note, space * sustain, 0, 0.026);
        });

        // Change the playing technique along with the instrument. The
        // shortest chops leave entire beats to the rhythm section.
        const backing = bridge || returning ? current.home : breakdown ? "Nylon guitar"
          : phrase === 2 ? current.keys : answer ? current.contrast : current.home;
        function accompany(voice, level) {
          function chord(step, indexes, length, gain, spread) {
            indexes.forEach((i, j) => {
              const event = add(voice, step, gain, notes[i], length,
                (i - 1.5) * (thin ? 0.12 : 0.31), 0.022 + j * spread, level);
              if (voice.endsWith("guitar")) event.double = full && level > 0.6;
            });
          }
          if (voice === "Tape strings") {
            chord(0, side ? [1, 3] : [0, 2], 3.76, 0.84, 0.034);
          } else if (voice === "Pulse synth") {
            chord(side ? 3 : 1, thin ? [1, 3] : [0, 1, 3], side ? 0.62 : 1.13, 0.92, 0.009);
            if (!thin && !hasFill) chord(side ? 9 : 11, [2, 1], 0.51, 0.69, 0.015);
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
          // Reserve long bows for the opening lift and final return.
          if (returning || phrase === 0) accompany("Tape strings", returning ? 0.64 : 0.48);
          else if (!side) accompany(backing === "Muted guitar" ? "Nylon guitar" : "Muted guitar", 0.44);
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
            const attack = [0.68, 0.43, 0.58, 0.51, 0.62][i];
            const event = add(lead, tick % 16, attack, note, length, response ? 0.21 : -0.24, 0.012);
            if (i === 0 && !bridge) event.air = (trading ? 0.7 : 0.42) + random() * 0.3;
            if (i === line.length - 1 && bar === echoBar) event.echo = true;
          });
        } else if (!sparse && phraseBar === 2 && (response || returning)) {
          add(lead, 6, 0.47, notes[3], 0.55, -0.14);
          add(lead, 9, 0.41, notes[2], 0.94, -0.14);
        }
        if (hasFill) {
          // Answer on the opposite side from the lead. Use the current
          // voicing and lean into a note shared with the following chord.
          const choices = ["Nylon guitar", "Vibraphone", "Hollow pluck", "Soft synth", "Rim"];
          if (phrase > 0) choices.push("Electric piano");
          const voice = change(choices.filter(v => v !== kit && v !== lead && v !== backing), lastFill);
          lastFill = voice;
          const intervals = [0, ...chordSteps(nextDegree, true)];
          const shared = notes.slice(1).filter(n => intervals.some(offset =>
            (current.key + scale[(nextDegree + offset) % 7]) % 12 === n % 12));
          const land = pick(shared.length ? shared : notes.slice(1));
          const neighbor = notes[notes.indexOf(land) + (land === notes[3] ? -1 : 1)];
          const pan = response ? -0.32 : 0.32;
          function hit(step, velocity, note, length) {
            add(voice, step, velocity, note, length, pan, 0.012).fill = true;
          }
          if (voice === "Rim") {
            hit(10, 0.31);
            hit(13, 0.45);
            hit(15, 0.24);
          } else if (voice === "Nylon guitar") {
            hit(8, 0.46, notes[0], 0.43);
            hit(10, 0.38, neighbor, 0.45);
            hit(13, 0.56, land, 0.54);
          } else if (voice === "Vibraphone") {
            hit(9, 0.54, neighbor, 0.74);
            hit(14, 0.45, land, 0.34);
          } else {
            hit(11, 0.44, neighbor, 0.28);
            hit(13, 0.56, land, 0.55);
          }
        }
        yield { events, track: active.id, keys: mix < 0.5 ? backing : next.home, lead, bridge, notes,
          automation: automate(bar) };
      }
    }
    current = next;
  }
}
