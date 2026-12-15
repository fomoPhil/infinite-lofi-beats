# Infinite Lo-Fi Beats

A browser player that writes and performs a continuous lo-fi mix at **74 BPM**. It synthesizes every instrument, drum hit, and room echo on your device. There are no recorded tracks, sample packs, or audio streams.

**[Play it in your browser](https://fomophil.github.io/infinite-lofi-beats/)**

![The player at sunset. A pixel-art cat looks over the city and bay. The Stop button, song and instrument names, Mix it up button, star button, speaker, and volume slider sit along the bottom.](docs/player.png)

## Play a mix

Open [the hosted player](https://fomophil.github.io/infinite-lofi-beats/) in a browser with Web Audio, or open `index.html` from a local copy of this folder. No installation, account, or build step is required.

1. Press **Play**. A fresh page starts at **35%** volume.
2. Press **Mix it up** when you want a different song now. The beat, key, and instruments change over the next four to eight bars, about 13 to 26 seconds. The button is grey and shows a progress bar until the new song has arrived, and it does the same when a song ends by itself.
3. Drag the slider, or focus it and use the arrow keys. The speaker button mutes and restores your last nonzero level. The mix keeps moving while muted.
4. Press **Stop** to end the session and reset the timer. Pressing Play again starts a new mix.

The timer counts the whole session. The song title changes during each transition. The two instrument names describe the current section. They can change while the same song is playing.

**For video work**, start your recording app before pressing Play and capture the browser's audio. Keep the tab open and the computer awake. The player has no recording, export, or replay feature. A title is a label, so you can't use it to recover a take. Generated patterns may recur, and the app can't guarantee a platform won't flag a similarity.

## How the mix evolves

The first song opens with muted guitar, sub bass, and a lead voice (muted brass, bamboo flute, midnight koto, or porch melodica). Around 13 seconds in, a second guitar part, bowed strings, and percussion widen the sound. Around 26 seconds in, contrast chords take over. Later the arrangement pulls back to a single nylon guitar over the rhythm section.

The cat breathes, twitches an ear, and curls its tail. Clouds drift, birds pass, plants sway, apartment lights switch on and off, and now and then a ferry crosses the bay. The background pauses in hidden tabs. Turn on reduced motion in your system settings for a still scene.

![Each block is one bar. The shortest arrangement has an 8-bar opening, 16 bars of groove, an 8-bar break, a 16-bar return, and an 8-bar blend.](docs/arrangement.svg)

Each square represents one bar. A song lasts 56, 64, or 72 bars, about three to four minutes. Longer songs extend the return. During the final eight bars the two arrangements share chords while the drums, bass, and backing instruments change over. **Mix it up** makes the same change in four to seven bars, so the new song still begins on a four-bar line.

[Read the music and sound design notes](docs/music.md) for chord choices, rhythm, instrument models, and research sources.

## Run locally

Keep the folder structure intact and open [index.html](index.html) from disk. To try the app over HTTP with Python 3, run this from the project folder.

```sh
python3 -m http.server 8000 --bind 127.0.0.1
```

Open [the local player](http://127.0.0.1:8000/). Press Control-C in the terminal to stop the server. A local copy works offline. When using the hosted site, the browser needs a connection to load the files.

## Host on GitHub Pages

The app is a static site. For [branch-based GitHub Pages hosting](https://docs.github.com/en/pages/getting-started-with-github-pages/configuring-a-publishing-source-for-your-github-pages-site), select the branch containing this README and `/(root)` as the source. The entry point is `index.html`. The empty `.nojekyll` file skips Jekyll processing.

Scripts, styles, and artwork use relative paths, so the app works under a project path such as `/infinite-lo-fi-beats/`. No custom domain, environment variables, API keys, or backend service are needed.

## Check a change

Open [tests/index.html](tests/index.html) from disk or visit [the local test page](http://127.0.0.1:8000/tests/) with the server running. Wait for **Passed** or a failure message. The tests render audio into memory without using the speakers.

The suite checks 10,000 bars of composition, 6,000 more with random **Mix it up** presses, rhythmic variation, instrument changes, string tuning and decay, bass routing, stereo width, mono compatibility, hi-hat damping, saturation, and transitions at 44.1 and 48 kHz.

## Source and artwork

- [music.js](music.js) composes bars, phrases, and transitions. [audio.js](audio.js) synthesizes voices and schedules them against the audio clock.
- [player.js](player.js) connects the controls, timer, and level meter to the mix. [style.css](style.css) lays out the player.
- [dusk.js](assets/dusk.js) draws the skyline, water, and cat on a canvas. The [infinity mark](assets/icon.svg) and [arrangement diagram](docs/arrangement.svg) are SVG drawings made for this project. The player image above is a capture of the app itself.

## License

Free to use, change, and share under the [MIT License](LICENSE).
