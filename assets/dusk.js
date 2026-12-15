"use strict";

// Paint at a low resolution so the skyline can be recomposed for any window.
function paintDusk(still = false) {
  const canvas = document.querySelector("#dusk");
  let ctx = canvas.getContext("2d");
  const aspect = canvas.clientWidth / canvas.clientHeight;
  const h = canvas.height = Math.round(Math.max(360, 240 / aspect));
  const w = canvas.width = Math.round(h * aspect);
  const unit = Math.min(h / 360, w / 480);
  const horizon = Math.round(h * 0.65);
  const ledge = Math.round(h * 0.81);
  const sun = Math.round(w * 0.53);
  const ySun = Math.round(h * 0.495);
  const radius = Math.round(Math.min(w * 0.082, h * 0.071));
  let seed = 7587;
  function random() {
    seed = (Math.imul(1664525, seed) + 1013904223) >>> 0;
    return seed / 4294967296;
  }
  const range = (lo, hi) => Math.floor(lo + random() * (hi - lo + 1));
  const choose = list => list[range(0, list.length - 1)];

  function box(x, y, width, height, color) {
    ctx.fillStyle = color;
    ctx.fillRect(Math.round(x), Math.round(y), Math.round(width), Math.round(height));
  }
  function line(x, y, x2, y2, color, size = 1) {
    const steps = Math.max(1, Math.ceil(Math.max(Math.abs(x2 - x), Math.abs(y2 - y))));
    for (let i = 0; i <= steps; i++) box(x + (x2 - x) * i / steps, y + (y2 - y) * i / steps, size, size, color);
  }
  function oval(x, y, rx, ry, color) {
    for (let i = -ry; i <= ry; i++) {
      const half = Math.round(rx * Math.sqrt(1 - (i / ry) ** 2));
      box(x - half, y + i, half * 2 + 1, 1, color);
    }
  }
  function gradient(y, height, colors) {
    const fill = ctx.createLinearGradient(0, y, 0, y + height);
    colors.forEach(([stop, color]) => fill.addColorStop(stop, color));
    box(0, y, w, height, fill);
  }
  function glow(x, y, size, color) {
    const fill = ctx.createRadialGradient(x, y, 0, x, y, size);
    fill.addColorStop(0, color);
    fill.addColorStop(1, color.slice(0, 7) + "00");
    box(x - size, y - size, size * 2, size * 2, fill);
  }

  // Keep the original direct paint for reduced motion, including alpha rounding.
  function layer(width = w, height = h) {
    const image = document.createElement("canvas");
    image.width = width;
    image.height = height;
    return image;
  }
  function take() {
    if (still) return;
    const image = layer();
    image.getContext("2d").drawImage(canvas, 0, 0);
    ctx.clearRect(0, 0, w, h);
    return image;
  }

  gradient(0, horizon, [
    [0, "#27234e"], [0.23, "#584b8c"], [0.46, "#a16fa7"],
    [0.64, "#ee8c9b"], [0.8, "#ffb17a"], [1, "#ffe49a"],
  ]);
  const stars = [];
  for (let i = 0; i < w * 0.26; i++) {
    const x = range(0, w);
    const y = range(0, Math.floor(h * 0.38));
    box(x, y, 1, 1, choose(["#ffe7c743", "#ffd1d875", "#ffe7daaa"]));
    if (random() < 0.06) {
      box(x - 1, y, 3, 1, "#ffe2c590");
      box(x, y - 1, 1, 3, "#ffe2c590");
      box(x, y, 1, 1, "#fff4dd");
    } else if (y < h * 0.08 || (x > w * 0.34 && x < w * 0.65 && y < h * 0.28)) {
      // Only twinkle in open sky, clear of the clouds and wires.
      stars.push({ x, y, phase: i, speed: 0.45 + (i % 13) * 0.06 });
    }
  }
  glow(sun, ySun, radius * 5, "#ffa45bcc");
  glow(sun, ySun, radius * 2.2, "#ffcb68");
  glow(sun, ySun, radius * 1.28, "#ffed94");
  oval(sun, ySun, radius, radius, "#fff8cb");

  const sky = take();
  const clouds = [];
  const margin = Math.ceil(w * 0.05);

  // Overlapping, stepped cloud banks lit from below.
  function cloud(x, y, length, height, colors) {
    const scene = ctx;
    if (!still) {
      const top = y - height * 2;
      const image = layer(w + 2 * margin, height * 3 + 6);
      clouds.push({ image, top });
      ctx = image.getContext("2d");
      ctx.translate(margin, -top);
    }
    const shape = [];
    for (let i = 0; i < 27; i++) {
      const pos = random();
      const rise = Math.sin(pos * Math.PI) * (0.13 + random() * 0.87);
      const size = height * rise;
      shape.push([Math.floor(x + pos * length), y - Math.floor(size * 0.3),
        Math.ceil(size * 0.91 + 1), Math.ceil(size * 0.72)]);
    }
    for (let layer = 0; layer < colors.length; layer++) {
      for (const [cx, cy, rx, ry] of shape) {
        const offset = Math.ceil(layer * 0.065 * height);
        const shade = Math.round(offset * (1 + Math.sin(cx) * 0.4));
        oval(cx + shade, cy - shade, rx, ry, colors[layer]);
      }
    }
    for (let i = 0; i < length / 3; i++) {
      const px = x + range(-8, Math.floor(length));
      box(px, y + range(-1, Math.ceil(height * 0.4 + 3)), range(1, 13), 1, choose(colors));
    }
    ctx = scene;
  }
  const high = ["#fc939d", "#b5709d", "#895d96", "#644d8b"];
  const low = ["#ffc27f", "#f69489", "#ca7191", "#ae678f"];
  cloud(-0.19 * w, Math.round(0.37 * h), w * 0.47, Math.ceil(57 * unit), high);
  cloud(w * 0.69, Math.round(0.29 * h), w * 0.55, Math.ceil(61 * unit), high);
  cloud(w * 0.19, Math.round(0.337 * h), w * 0.16, Math.ceil(10 * unit), high);
  cloud(-0.05 * w, Math.round(0.5 * h), w * 0.43, Math.ceil(22 * unit), low);
  cloud(w * 0.62, Math.round(0.48 * h), w * 0.5, Math.ceil(32 * unit), low);
  for (let i = 0; i < 75; i++) {
    const x = range(0, w);
    const y = range(Math.round(h * 0.37), horizon - 3);
    if (Math.abs(x - sun) > radius * 1.7 || y > ySun + radius * 0.3) {
      box(x, y, range(3, 36), 1, choose(["#ffd6897a", "#ffb27d92", "#ff97866b"]));
    }
  }

  for (let i = 0; i < 8; i++) {
    box(sun + range(-radius * 2, radius), ySun + range(Math.floor(radius * 0.5), radius),
      range(5, radius + 2), 1, "#ffce827d");
  }

  // Two ridges meeting the far shore.
  for (let layer = 0; layer < 2; layer++) {
    let roughness = 0;
    for (let x = 0; x < w; x++) {
      roughness = roughness * 0.94 + random() - 0.5;
      const ridge = Math.abs(x - sun) / w * 66 * unit + 4 * Math.sin(x / 21 + layer * 10)
        + 2.4 * Math.sin(x / 8) + Math.sin(x / 3) + roughness;
      const y = Math.round(horizon - (16 - layer * 7) - ridge);
      box(x, y, 1, horizon - y, layer ? "#986186" : "#d07a89");
    }
  }

  gradient(horizon, ledge - horizon, [[0, "#f18e89"], [0.33, "#aa6486"], [1, "#382f60"]]);
  for (let y = horizon; y < ledge; y++) {
    const depth = (y - horizon) / (ledge - horizon);
    const reflection = radius * (0.9 + depth * 2);
    for (let i = 0; i < w / 10; i++) {
      const x = range(0, w);
      const light = Math.abs(x - sun) < random() * reflection;
      box(x, y, range(1, 7), 1, light ? choose(["#ffde8b", "#ffb476", "#ff9c73"])
        : choose(["#ffb68a45", "#5644796b", "#48356653"]));
    }
  }

  const shore = take();
  const windows = [];
  function antenna(x, y, size, color) {
    box(x, y - size, 1, size, color);
    box(x - 3, y - size + 2, 7, 1, color);
    box(x - 2, y - size + 4, 5, 1, color);
  }
  function skyline(layer, left, right, base, palette) {
    const [wall, shadow, edge, window] = palette;
    for (let x = left; x < right;) {
      const width = range(4 + 4 * layer, 10 + 12 * layer);
      const distance = Math.abs(x - sun) / w;
      const height = range(5, 16 + 9 * layer)
        + Math.round((layer === 2 ? 2 * (ledge - horizon) : 29 * layer) * distance * distance * 2);
      const y = base - height;
      const face = range(1, Math.ceil(width * 0.47));
      const west = x < sun;
      box(x, y, width, height, wall);
      box(west ? x : x + width - face, y, face, height, shadow);
      box(west ? x + width - 1 : x, y, 1, height, edge);
      box(x, y, width, 1, edge);
      if (random() < 0.6) box(x + 2, y - 2, Math.ceil(width / 3), 2, wall);
      if (random() < 0.33) antenna(x + 3, y, range(4, 9), shadow);
      for (let py = y + 3; py < base; py += layer + 2) {
        for (let px = x + 2; px < x + width - 1; px += layer + 2) {
          if (random() < 0.68) box(px, py, layer || 1, 1, random() < 0.28 ? window : shadow);
        }
      }
      x += width + range(-2, 1);
    }
  }
  skyline(0, -1, w, horizon, ["#82537b", "#734d72", "#f9a37e", "#ffd785"]);
  function highRise(px, height, width) {
    const x = Math.round(w * px);
    const y = horizon - Math.round(height * unit);
    box(x, y, width, horizon - y, "#634674");
    box(x + 1, y - 3, width - 3, 3, "#573f6a");
    box(x + 2, y - 5, 1, 3, "#573f6a");
    box(x + 2, y - 5, 1, 1, "#ff9a78");
    box(x, y, width * 0.23, horizon - y, "#503963");
    box(x + width, y, 1, horizon - y, "#d68180");
    for (let j = y + 2; j < horizon; j += 3) {
      box(x + 1, j, width - 2, 1, "#815078");
      for (let i = 1; i < width; i += 3) {
        const lit = random() < 0.32;
        if (lit) box(x + i, j, 1, 1, "#ffb579");
        if (!still && (i * 7 + j + x) % 11 === 0) {
          windows.push({ x: x + i, y: j, lit, period: 67 + (x + j * 7) % 61 });
        }
      }
    }
  }
  highRise(0.126, 54, 13);
  highRise(0.173, 64, 11);
  highRise(0.21, 46, 8);
  highRise(0.757, 48, 12);
  highRise(0.798, 59, 9);
  const middle = ["#544474", "#473960", "#b47183", "#ffb677"];
  skyline(1, -4, w * 0.37, horizon + 7, middle);
  skyline(1, w * 0.67, w, horizon + 6, middle);
  for (let i = 0; i < w / 12; i++) {
    const x = range(1, w);
    const y = (x < w * 0.37 || x > w * 0.67) ? horizon + 6 : horizon;
    glow(x, y, 3, "#ff946794");
    box(x, y, 1, 1, "#ffde8e");
    for (let j = 2; j < 12; j += 2) box(x + range(-1, 1), y + j, 1, 1, "#ffb97694");
  }
  const city = take();
  const near = ["#322d57", "#242345", "#75507a", "#ffbe70"];
  skyline(2, -5, w * 0.26, ledge, near);
  skyline(2, w * 0.72, w, ledge, near);

  // Steel broadcast tower with a lit observation deck.
  function tower(x, base, height) {
    const top = base - height;
    const steel = "#503859";
    const width = Math.round(height * 0.13);
    for (let i = 0; i < height; i++) {
      const span = Math.round(width * (i / height) ** 3);
      const y = top + i;
      box(x - span, y, 1, 1, steel);
      box(x + span, y, 1, 1, steel);
      if (i % 6 === 0) box(x - span, y, span * 2, 1, steel);
      if (i % 6 === 3) line(x - span, y, x + span, y + 5, steel);
    }
    box(x - 1, top + 10, 3, height * 0.34, steel);
    for (const y of [top + Math.round(height * 0.34), top + Math.round(height * 0.56)]) {
      const half = y - top > height * 0.5 ? 5 : 3;
      box(x - half, y, half * 2 + 1, 4, steel);
      box(x - half, y + 1, half * 2, 1, "#ffc576");
    }
    glow(x, top, 4, "#ff695e");
    box(x, top, 1, 1, "#fff1c0");
  }
  const towerX = Math.round(w * 0.314);
  const towerHeight = Math.round(79 * unit);
  tower(towerX, horizon + 6, towerHeight);

  const ink = "#171833";
  const shade = "#28213e";
  const rim = "#bd6579";
  const pole = Math.round(w * 0.883);
  const top = Math.round(h * 0.235);
  function wire(x1, y1, x2, y2, sag) {
    let previous = y1;
    for (let x = x1 + 1; x <= x2; x++) {
      const t = (x - x1) / (x2 - x1);
      const y = Math.round(y1 + (y2 - y1) * t + 4 * t * (1 - t) * sag);
      line(x - 1, previous, x, y, ink);
      previous = y;
    }
  }
  const anchor = Math.round(w * 0.72);
  const smaller = horizon - 20;
  box(anchor, smaller, 2, ledge - smaller, shade);
  box(anchor - 4, smaller + 2, 10, 1, shade);
  box(anchor - 4, smaller + 9, 10, 1, shade);
  for (const offset of [0, 6, 19]) {
    wire(pole - 9, top + offset + 2, w, h * 0.11 + offset, 8);
    wire(anchor, smaller + offset * 0.45, pole - 9, top + offset + 2, 23);
  }
  box(pole - 2, top, 5, ledge - top, ink);
  box(pole - 2, top, 1, ledge - top, "#905377");
  for (const offset of [3, 21]) {
    box(pole - 13, top + offset, 27, 2, ink);
    for (const x of [-10, -6, 6, 10]) box(pole + x, top + offset - 3, 2, 3, ink);
    line(pole - 9, top + offset, pole, top + offset + 8, ink);
    line(pole + 9, top + offset, pole, top + offset + 8, ink);
  }
  box(pole + 3, top + 30, 6, 15, ink);
  box(pole - 7, top + 33, 5, 11, shade);
  const foreground = take();
  // A few distant birds, staggered in depth.
  const flock = [[0.423, 0.394, 3], [0.45, 0.37, 2], [0.466, 0.401, 2], [0.4, 0.414, 1]];
  if (still) {
    for (const [x, y, size] of flock) {
      line(w * x - size, h * y, w * x, h * y + 1, "#513050");
      line(w * x, h * y + 1, w * x + size, h * y - 1, "#513050");
    }
  }

  // Roof parapet and a cat facing the water.
  box(0, ledge, w, h - ledge, "#121329");
  box(0, ledge, w, 6, "#302541");
  box(0, ledge, w, 1, rim);
  box(0, ledge + 7, w, 2, "#0d1023");
  for (let i = 0; i < w / 7; i++) box(range(0, w), ledge + range(1, 5), range(1, 9), 1, "#54304e");
  const cat = Math.round(w * 0.69);
  const fur = "#101126";
  const base = ledge + 2;
  const roof = take();
  // The bend travels out from the middle, then the tip hooks back.
  const tails = [
    [0, 0, 0, 0, 0, 0],
    [0, 1, 1, 1, 0, 0],
    [0, 1, 2, 2, 2, 1],
    [0, 1, 2, 3, 4, 4],
    [0, 1, 2, 4, 5, 6],
    [0, 1, 2, 4, 6, 8],
    [0, 1, 2, 4, 7, 10],
    [0, 0, 2, 4, 7, 11],
    [0, 0, 1, 3, 7, 12],
    [0, 0, 1, 3, 7, 13],
  ];
  function drawCat(pose, breath, ear) {
    const tail = tails[pose];
    for (let i = 0; i < 37; i++) {
      const y = base - 4 + Math.round(Math.sin(i / 6) * 2 + i * 0.09);
      const t = Math.max(0, i - 11) / 5;
      const j = Math.min(4, Math.floor(t));
      const lift = tail[j] + (tail[j + 1] - tail[j]) * (t - j);
      const curl = Math.max(0, pose - 5) * Math.max(0, t - 4) ** 2;
      oval(cat + 7 + i - curl, y - lift, 3, 2, fur);
    }
    oval(cat, base - 11, 12, 12, fur);
    oval(cat - 3, base - 18, 9 + breath, 14, fur);
    oval(cat - 6, base - 30, 10, 9, fur);
    for (let i = 0; i < 10; i++) {
      box(cat - 15, base - 44 + i, i + 1, 1, fur);
      const tilt = Math.round(ear * (1 - i / 9));
      box(cat + 2 - i + tilt, base - 44 + i + tilt, i + 1, 1, fur);
    }
    box(cat - 13, base - 16, 3, 16, fur);
    box(cat - 15, base - 2, 6, 2, fur);
    box(cat - 15, base - 44, 1, 9, "#ed9273");
    line(cat - 16, base - 33, cat - 16, base - 28, rim);
    line(cat - 16, base - 28, cat - 12, base - 23, rim);
    line(cat - 13, base - 21, cat - 14, base - 5, rim);
    line(cat - 13, base - 30, cat - 20, base - 31, fur);
    line(cat - 13, base - 28, cat - 19, base - 27, fur);
  }
  if (still) drawCat(0, 0, 0);

  // Backlit leaves framing the near corners.
  const plants = [];
  for (const side of [0, w]) {
    const start = seed;
    const scene = ctx;
    const width = Math.ceil(w / 8) + 30;
    const left = side ? w - width : 0;
    const poses = [];
    plants.push({ poses, left });
    for (let bend = still ? 0 : -2; bend <= (still ? 0 : 2); bend++) {
      seed = start;
      if (!still) {
        const image = layer(width, 100);
        poses.push(image);
        ctx = image.getContext("2d");
        ctx.translate(-left, 70 - ledge);
      }
      for (let i = 0; i < 28; i++) {
        const x = side + range(-16, 16);
        const dx = range(-1, Math.round(w * 0.125)) * (side ? -1 : 1);
        const height = range(13, 66);
        const color = choose([ink, shade, fur]);
        for (let j = 0; j < height; j++) {
          const t = j / height;
          const px = x + dx * t + Math.round(bend * t * t * height / 66);
          const py = ledge + 4 - j + Math.pow(t, 3) * Math.abs(dx) * 0.46;
          box(px, py, 2, 2, color);
          if (j % 7 === 0) {
            const direction = random() < 0.5 ? 1 : -1;
            for (let k = 0; k < 9; k++) {
              const width = k > 1 && k < 7 ? 3 : 1;
              box(px + k * direction, py - k * 0.74, 1, width, color);
            }
          }
        }
      }
    }
    ctx = scene;
  }

  if (still) return;

  // Only switch windows that survived the overlapping buildings.
  const pixels = city.getContext("2d").getImageData(0, 0, w, h).data;
  const lights = windows.filter(({ x, y, lit }) => {
    const i = (y * w + x) * 4;
    return pixels[i] === (lit ? 255 : 129) && pixels[i + 1] === (lit ? 181 : 80);
  });
  const twilight = ctx.createLinearGradient(0, 0, 0, ySun);
  twilight.addColorStop(0, "#100d40");
  twilight.addColorStop(0.55, "#572274");
  twilight.addColorStop(1, "#57227400");

  const glints = [];
  for (let y = horizon + 2; y < ledge; y++) {
    const depth = (y - horizon) / (ledge - horizon);
    const spread = radius * (0.65 + depth * 1.7);
    const x = range(sun - spread, sun + spread);
    // Leave room for the drift on either side of the reflection.
    if (x < w * 0.37 + 6 || x > cat - 28) continue;
    glints.push({ x, y, width: range(2, 6), drift: 2 + depth * 4,
      phase: random(), period: 3 + random() * 4 });
  }

  function birds(seconds) {
    const distance = (seconds * 5 + w * 0.5) % (w * 1.4 + 270);
    for (let i = 0; i < flock.length; i++) {
      const [px, py, size] = flock[i];
      const x = Math.round(w * (px - 0.5) + distance + 3 * Math.sin(seconds * 0.38 + i));
      if (x < -4 || x > w + 4) continue;
      const y = Math.round(h * py + 3 * Math.sin(seconds * 0.56 + i) - 7 * Math.sin(seconds * 0.09));
      const beat = (seconds + i * 0.71) % (3.7 + i * 0.42);
      const wing = beat < 1.6 ? Math.round(Math.cos(beat * Math.PI * 2.5) * size * 0.65) : 1;
      line(x - size, y - wing, x, y, "#513050");
      line(x, y, x + size, y - wing - 1, "#513050");
    }
  }

  function ferry(seconds) {
    const x = Math.floor(((seconds + 8) % (w / 3 + 143)) * 3);
    if (x > w + 19) return;
    const y = horizon + Math.round((ledge - horizon) * 0.32);
    box(x - 19, y, 25, 1, "#ffb97694");
    box(x - 10, y - 2, 15, 2, "#503963");
    box(x - 11, y - 2, 18, 1, "#503963");
    box(x - 7, y - 5, 9, 3, "#634674");
    box(x - 5, y - 7, 1, 2, "#503963");
    box(x - 6, y - 4, 3, 1, "#ffb579");
    box(x - 2, y - 4, 2, 1, "#ffde8b");
    box(x - 5, y + 2, 7, 1, "#5644796b");
    box(x - 3 + Math.sin(seconds * 2), y + 4, 3, 1, "#ffb97694");
  }

  return function draw(seconds) {
    if (seconds === undefined) return paintDusk(true);
    ctx.drawImage(sky, 0, 0);
    ctx.globalAlpha = 0.12 * (1 - Math.cos(seconds * 0.031));
    box(0, 0, w, ySun, twilight);
    for (const star of stars) {
      ctx.globalAlpha = 0.7 * ((1 + Math.sin(star.phase + seconds * star.speed)) / 2) ** 3;
      box(star.x, star.y, 1, 1, "#fff4dd");
    }

    ctx.globalAlpha = 1;
    for (let i = 0; i < clouds.length; i++) {
      const drift = 0.72 * Math.sin(seconds * (0.022 + i * 0.007))
        + 0.28 * Math.sin(seconds * 0.071 + i * 2);
      ctx.drawImage(clouds[i].image, Math.round(margin * drift) - margin, clouds[i].top);
    }
    birds(seconds);
    ctx.drawImage(shore, 0, 0);
    for (let y = horizon; y < ledge; y++) {
      const shift = Math.round(1.4 * Math.sin(y * 3.7 + seconds * 0.57) + Math.sin(y + seconds * 0.83));
      if (shift) ctx.drawImage(shore, 3, y, w - 6, 1, 3 + shift, y, w - 6, 1);
    }
    ctx.drawImage(city, 0, 0);
    for (const light of lights) {
      const t = (seconds + light.x * 17 + light.y * 29) % light.period;
      ctx.globalAlpha = Math.max(0, Math.min(1, t - 1, light.period * 0.38 - t));
      box(light.x, light.y, 1, 1, light.lit ? "#815078" : "#ffb579");
    }

    const beaconY = horizon + 6 - towerHeight;
    ctx.globalAlpha = 0.8 * ((1 - Math.cos(seconds * 1.1)) / 2) ** 4;
    glow(towerX, beaconY, 5, "#ff695e");
    ctx.globalAlpha = 1;
    box(towerX, beaconY, 1, 1, "#fff1c0");

    for (const glint of glints) {
      const phase = (glint.phase + seconds / glint.period) % 1;
      const light = Math.sin(Math.PI * phase) ** 2;
      ctx.globalAlpha = 0.72 * light;
      const x = glint.x + (phase * 2 - 1) * glint.drift;
      box(x, glint.y, 1 + glint.width * light, 1, "#fff1af");
    }
    ctx.globalAlpha = 1;
    ferry(seconds);
    ctx.drawImage(foreground, 0, 0);
    ctx.drawImage(roof, 0, 0);
    const flick = (seconds + 16) % 19;
    const tip = (seconds + 34) % 47;
    const pose = Math.floor(Math.max(0, Math.min(9, flick * 5, (5.4 - flick) * 3.8),
      Math.min(4, tip * 4, (2.8 - tip) * 3)));
    const twitch = Math.min((seconds + 5) % 13, (seconds + 15) % 31);
    const ear = twitch < 0.25 ? 2 : twitch < 0.5 ? 1 : 0;
    drawCat(pose, Math.sin(seconds * 1.32 + Math.sin(seconds * 0.43)) > 0.45 ? 1 : 0, ear);
    for (const plant of plants) {
      const t = seconds + (plant.left ? 1.6 : 0);
      const bend = Math.round(Math.sin(t * 0.82) * (1 + Math.sin(t * 0.33) * 0.85));
      ctx.drawImage(plant.poses[2 + bend], plant.left, ledge - 70);
    }
  };
}

function watchDusk() {
  const reduced = matchMedia("(prefers-reduced-motion: reduce)");
  let draw, timer;
  let seconds = 0;
  function update() {
    clearInterval(timer);
    if (document.hidden) return;
    if (reduced.matches) return paintDusk(true);
    draw ??= paintDusk();
    draw(seconds);
    timer = setInterval(() => {
      seconds += 0.125;
      draw(seconds);
    }, 125);
  }
  window.addEventListener("resize", () => {
    draw = null;
    update();
  });
  document.addEventListener("visibilitychange", update);
  reduced.addEventListener("change", update);
  update();
}

watchDusk();
