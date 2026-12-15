# The music behind Infinite Lo-Fi Beats

## Rhythm, grooves, and structure

[Questlove demonstrates](https://www.redbullmusicacademy.com/lectures/questlove-new-york-2013/) how the kick can move against a steady snare and hi-hat. [Adam Scott Neal’s analysis of Glimlip and Yasper](https://doi.org/10.1017/S1355771822000188) shows how a repeated guitar idea changes character when parts drop out or take new roles.

The generator rotates through **eight groove families** (Boom-bap, Dilla, SP-1200, Slow Honey, Bossa Lo-Fi, Push Pocket, Euclidean Drift, and Midnight Sway). Each groove pairs a two-bar kick and bass pattern with per-role microtiming offsets, Linn/MPC-style swing, and four-tier hi-hat velocity contours. Euclidean Drift runs a 15-step Bjorklund hat cycle over a 16-step beat so emphasis shifts continuously across barlines.

Deterministic step conditions add subtle human phrasing without sounding random:
- **Conditional ghost kicks** on bar 2 couple to octave bass replies when they fire.
- **Ghost snare drags and ascending pickup ratchets** lead into phrase turnarounds while stepping aside during fill bars.
- **Tambourine layers** reinforce backbeats on full chorus returns, and **woodblock** steps in for syncopated Bossa Lo-Fi accents.
- **Half-time breakdowns** drop the snare to beat 3 during dreamy mid-song bridges.

Songs cycle through **four structural archetypes** and **five crate/tape personalities** (Warm Vinyl, SP-1200 Crate, Worn Cassette, Midnight Dub, and Living Room), which shift kick feel, snare tuning, spring reverb send, tape wear, parallel 12-bit grit, and subtle vinyl surface warmth:
- **Classic Arc:** intimate opening, doubled lift with sustained strings, contrast groove, two-bar hold breakdown, full return, and eight-bar transition.
- **Slow Bloom:** filtered opening with brush and shaker that opens into the main pocket, plus a half-time shimmer breakdown.
- **Dub Cut:** gritty boom-bap drums with selective dub snare throws into the tape echo, a high-passed dub breakdown, and percussion returns.
- **Late Night:** laid-back keys pocket, music-box and sea-glass replies, glass-bowl downbeat accents, and a brief rain-and-vinyl breath in the breakdown.

## What to listen for

The opening line returns four bars later on a second instrument. Listen for the spacing of its first two notes. The answer keeps that spacing, shifts the entrance by a sixteenth note, and takes a different route to the last note. Later sections turn the opening shape upside down.

In some fourth or eighth bars, the lead rests and another instrument plays a short fill (guitar, rubber guitar, vibraphone, hollow marimba, 4-op FM synth, music box, sea glass, glass bowl, midnight koto, thumb kalimba, raindrop harp, porch melodica, rim, woodblock, clay udu, found-sound foley, or electric piano). Hats and ghost notes leave room for the fill, and the eight-bar blend between songs stays clear of extra parts.

At selected phrase boundaries, a quiet backward-enveloped **magnetic print-through swell** blooms into the next bar's downbeat, and occasional Dub Cut or Worn Cassette turnarounds dip the harmonic tape capstan briefly before locking back onto beat 1.

The mix moves with each eight-bar phrase. A filter softens the backing chords while the lead stays clear. Hats and bass have independent shelves, while drum room, shimmer wash, chorus depth, tape wear, echo decay, and a gentle transition highpass evolve smoothly. A short brush of filtered noise swells behind the first note, and a soft stereo rain-and-vinyl texture can breathe gently during quiet breakdowns before fading back to silence.

The kick bypasses those effects. Each hit briefly lowers the bass and backing levels, preserving the sidechain feel: bass recovers in about 146 milliseconds, backing in 210 milliseconds, and the room return dips subtly so tails bloom between hits.

## Space and density

Every four bars, listen for which players leave as well as which ones enter. Sparse passages strip back to tight, centered voicings; fuller phrases widen stereo spread, add doubled guitars, and introduce bowed strings or a swelling hybrid pad.

The stereo mix keeps kick and bass centered. Mid/side balance moves smoothly across sections while keeping the mono sum steady on small speakers.

## Synths, drums, and effects

- **Rubber guitar** models a foam-damped rubber-bridge acoustic guitar with heavy high-frequency bridge loss, commuted hollow-body resonance (104 Hz air and 218 Hz top-plate modes), and energy-driven tension pitch drop on firmer plucks.
- **Ghost choir** synthesizes a dusty 3-singer stereo vocal pad by driving three parallel morphing vocal-tract formant resonators (`oo -> oh -> ah`) from a band-limited glottal wavetable with delayed human vibrato and breath aspiration.
- **Memory grain** scatters overlapping stereo micro-grains across root, fifth, and octave intervals using backward-leaning asymmetric windows for a haunted reverse-tape chord halo.
- **Porch melodica** builds a free-reed air voice from a velocity-sculpted reed wavetable with breath-pressure pitch sag (reeds bend slightly flat under harder air pressure), dual reed-chamber formants, air leak, and subtle key clack, routed into the spring tank.
- **Midnight koto** couples a silk-string waveguide with bamboo plectrum scrape noise, paulownia body resonance, and expressive post-pluck *oshide* bridge-press pitch bends on held landing notes.
- **Thumb kalimba** pairs tuned steel tine modes and hollow gourd resonance with alternating left/right thumb panning and an amplitude-gated metallic buzz-ring rattle on firmer plucks.
- **Raindrop harp** fuses an upward-chirping Minnaert water-bubble onset and micro-splash satellites into a stereo stone-cistern harmonic resonance.
- **Halcyon keys** combines custom band-limited analytic `PeriodicWave` timbres (odd-biased velvet saw, bell partials, and formant reed) with per-note thermal pitch drift, gentle 8-bit converter quantization grit, a keytracked velocity filter envelope, and stereo BBD chorus.
- **Tape keys** models an asymmetric reed electric piano (warm bark on hard strikes, pure bell on soft touch) through a gain-normalized speaker resonator, dual-rate tape wobble, felt hammer thump, and 4.2 Hz suitcase stereo autopan.
- **Bamboo flute and Muted brass** use pre-rendered breath and lip models: an odd-cubic jet-saturated shakuhachi with DC blocker, onset chiff, and micro-scoop; and a dual-wavetable Harmon-mute jazz trumpet feeding 580 Hz, 1.68 kHz, and 3.05 kHz nasal metallic mute formants.
- **Vibraphone** adds spinning 3.55 Hz motor-fan tremolo over bending bar partials and yarn mallet noise.
- **Pulse synth and Soft focus** pair saw, pulse, velvet, and vocal-formant waves with slow analog pitch drift through velocity filters and **Juno-style quadrature triangle BBD chorus**.
- **Soft synth** uses a pre-rendered, alias-free **4-operator phase modulation** voice with two-sample averaged operator feedback and pitch-scaled index clamping.
- **Music box, Sea glass, Glass bowl, and Hollow pluck** use pre-rendered zero-crossing modal/additive engines: clamped-free cantilever bar modes (`1 : 6.267 : 17.55`) with pin-pluck noise; stretched three-band stereo additive rotors with `2.71x / 5.14x` struck-glass transients; Chaigne-damped singing-bowl doublets rotating across stereo; and undercut marimba modes (`1 : 4.0 : 9.8`) with velocity-scaled mallet hardness.
- **Analog bass and Sub** stay strictly mono. Analog bass stacks saw, 43%-duty pulse, and sub sine through a keytracked cascaded lowpass, 4x oversampled asymmetric saturation, a 14 Hz DC blocker, and post-saturation velocity scaling. Sub layers a clean fundamental with an asymmetric saturated harmonic body for small-speaker clarity.
- **Drums and found-sound percussion** rotate across four mono kick personalities (**Dusty**, key-tuned **808**, acoustic **Felt**, and **Cassette**), velocity-brightened two-mode snares (`185 Hz` and `330 Hz`), three-slap humanized handclaps, TR-808 six-square hi-hats with 8 ms open-hat choke, PhISEM shaker and tambourine, woodblock, conga, upward-bending clay-pot **Udu**, and organic **Foley** hits (cassette deck clunks, typewriter taps, flint sparks).
- **Tape, spring, echo, and master glue** separate kick and bass from stereo split-azimuth tape motion (with occasional capstan pitch sags). Exact-inverse 1.5 kHz high-shelf pre/de-emphasis wraps 4x oversampled asymmetric tape saturation; the master bus adds a 16 Hz DC blocker, 38 Hz head bump, gentle clarity EQ, unity-compensated soft-knee bus glue compression, and a 4x oversampled ceiling clipper. Spaces combine an 8-line Householder FDN room, a **dispersive stretched-allpass spring reverb tank**, an octave-and-fifth shimmer wash, and a four-stage cascaded ping-pong tape echo. Refined Kellett pink-noise vinyl crackle and 4-band stereo rain with Minnaert water-drop bubbles sit strictly post-reverb and post-delay.

## Chords and keys

In [Noam Fields-Meyer’s study of 150 lo-fi tracks](https://escholarship.org/content/qt9w27s169/qt9w27s169.pdf#page=166), 72 tracks alternated between two main chords or embellished that pattern. Common pairs included IV and I, vi and ii, and vi and IV.

Songs rotate across **four harmonic modes** (Major, Dorian, Lydian, and Aeolian) while keeping smooth voice-leading across every chord change and key transition. Shared tones remain in the same octave over 99% of the time, and no inner voice jumps more than a fourth. Voicings use sevenths, ninths, elevenths, and dominant extensions.

## Acoustic references

- Guitar strings lose high frequencies as they ring. Moving the pick and damping the string changes the attack, with body filters informed by [Jim Woodhouse’s guitar acoustics](https://euphonics.org/4-2-2-coupling-of-a-helmholtz-resonator-and-a-body-mode/).
- The felt piano pairs two slightly detuned strings with subtle deterministic per-key felt variation. The electric piano models a moving metal tine and offset magnetic pickup per note, inspired by [Florian Pfeifle’s electric piano research](https://www.dafx.de/paper-archive/details.php?id=W0D0fMDJBUxiacAi_398wg).
- The flute starts with breath and pulses mainly in the upper harmonics, following [N. H. Fletcher’s measurements](https://newt.phys.unsw.edu.au/music/people/publications/Fletcher1975.pdf). Brass brightens after the lip attack, and tape strings gently accumulate subtle per-key wear across a session.
