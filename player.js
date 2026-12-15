"use strict";

const play = document.querySelector("#play");
const mute = document.querySelector("#mute");
const volume = document.querySelector("#volume");
const level = document.querySelector("#level");
const elapsed = document.querySelector("#elapsed");
const meter = document.querySelector("#meter").getContext("2d");
const error = document.querySelector("#error");
const reducedMotion = matchMedia("(prefers-reduced-motion: reduce)");
let mix;
let previousVolume = volume.value;
let frame;
let lastTrack;
let lastPart;

function label(button, text, active) {
  button.title = text;
  button.setAttribute("aria-label", text);
  button.classList.toggle("active", active);
}

function showSong(song) {
  const part = song.keys + "  ·  " + song.lead;
  if (part !== lastPart) document.querySelector("#instruments").textContent = part;
  lastPart = part;
  if (lastTrack === song.track) return;
  const choose = list => list[Math.floor(Math.random() * list.length)];
  const color = choose(["Amber", "Velvet", "Quiet", "Violet", "Golden", "Rose", "Summer", "Paper", "Faded", "Soft"]);
  const scene = choose(["Skyline", "Sunday", "Lanterns", "Terrace", "Waves", "Skies", "Letters", "Clouds", "Windows", "Harbor"]);
  document.querySelector("#name").textContent = color + " " + scene;
  lastTrack = song.track;
}

function prepare() {
  const music = compose();
  const first = music.next().value;
  lastTrack = null;
  showSong(first);
  return (function* () {
    yield first;
    yield* music;
  })();
}

let upcoming = prepare();

function display(ctx) {
  const bins = new Uint8Array(mix.meter.frequencyBinCount);
  const started = ctx.currentTime;
  function update() {
    const seconds = Math.floor(ctx.currentTime - started);
    const time = [Math.floor(seconds / 3600), Math.floor(seconds / 60) % 60, seconds % 60]
      .map(n => String(n).padStart(2, "0")).join(":");
    if (elapsed.textContent !== time) elapsed.textContent = time;
    showSong(mix.current());
    if (!reducedMotion.matches) {
      mix.meter.getByteFrequencyData(bins);
      meter.clearRect(0, 0, 120, 50);
      meter.fillStyle = "#ffcf8b";
      for (let i = 0; i < 12; i++) {
        const height = Math.max(4, bins[Math.round(1.48 ** i)] * 0.18);
        meter.fillRect(10 * i, 25 - height / 2, 6, height);
      }
    }
    frame = requestAnimationFrame(update);
  }
  update();
}

function stopPlayback() {
  mix.stop();
  mix = null;
  cancelAnimationFrame(frame);
  meter.clearRect(0, 0, 120, 50);
  elapsed.textContent = "00:00:00";
  label(play, "Play", false);
  upcoming = prepare();
}

play.addEventListener("click", async () => {
  if (mix) return stopPlayback();
  let ctx;
  play.disabled = true;
  error.textContent = "";
  try {
    // Start the audio context inside the user gesture.
    ctx = new AudioContext();
    await ctx.resume();
    mix = startMix(ctx, volume.valueAsNumber / 100, upcoming);
    label(play, "Stop", true);
    display(ctx);
  } catch (cause) {
    console.error(cause);
    if (ctx) await ctx.close();
    mix = null;
    label(play, "Play", false);
    error.textContent = "Audio couldn't start. Allow audio in this browser and try Play again.";
  } finally {
    play.disabled = false;
  }
});

function setVolume() {
  const muted = volume.valueAsNumber === 0;
  if (!muted) previousVolume = volume.value;
  level.value = volume.value + "%";
  volume.style.setProperty("--level", level.value);
  volume.setAttribute("aria-valuetext", level.value);
  label(mute, muted ? "Unmute" : "Mute", muted);
  mix?.setVolume(volume.valueAsNumber / 100);
}
volume.addEventListener("input", setVolume);
mute.addEventListener("click", () => {
  volume.value = volume.valueAsNumber ? "0" : previousVolume;
  setVolume();
});
setVolume();
window.addEventListener("pagehide", () => { if (mix) stopPlayback(); });
