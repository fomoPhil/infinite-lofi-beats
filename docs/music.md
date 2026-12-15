# The music behind Infinite Lo-Fi Beats

## Rhythm, grooves, and structure

[Questlove demonstrates](https://www.redbullmusicacademy.com/lectures/questlove-new-york-2013/) how the kick can move against a steady snare and hi-hat. [Adam Scott Neal’s analysis of Glimlip and Yasper](https://doi.org/10.1017/S1355771822000188) shows how a repeated guitar idea changes character when parts drop out or take new roles.

The generator rotates through **eight groove families** (Boom-bap, Dilla, SP-1200, Slow Honey, Bossa Lo-Fi, Push Pocket, Euclidean Drift, and Midnight Sway). Each groove pairs a two-bar kick and bass pattern with per-role microtiming offsets, Linn/MPC-style swing, and four-tier hi-hat velocity contours. Euclidean Drift runs a 15-step Bjorklund hat cycle over a 16-step beat so emphasis shifts continuously across barlines.

Deterministic step conditions add subtle human phrasing without sounding random:
- **Conditional ghost kicks** on bar 2 couple to octave bass replies when they fire.
- **Ghost snare drags and ascending pickup ratchets** lead into phrase turnarounds while stepping aside during fill bars.
- **Tambourine layers** reinforce backbeats on full chorus returns, and **woodblock** steps in for syncopated Bossa Lo-Fi accents.
- **Half-time breakdowns** drop the snare to beat 3 during dreamy mid-song bridges.

Songs cycle through **four structural archetypes**:
- **Classic Arc:** intimate opening, doubled lift with sustained strings, contrast groove, two-bar hold breakdown, full return, and eight-bar transition.
- **Slow Bloom:** filtered opening with brush and shaker that opens into the main pocket, plus a half-time shimmer breakdown.
- **Dub Cut:** gritty boom-bap drums with selective dub snare throws into the tape echo, a high-passed dub breakdown, and percussion returns.
- **Late Night:** laid-back keys pocket, music-box and sea-glass replies, glass-bowl downbeat accents, and a brief rain-and-vinyl breath in the breakdown.

## What to listen for

The opening line returns four bars later on a second instrument. Listen for the spacing of its first two notes. The answer keeps that spacing, shifts the entrance by a sixteenth note, and takes a different route to the last note. Later sections turn the opening shape upside down.

In some fourth or eighth bars, the lead rests and another instrument plays a short fill (guitar, vibraphone, hollow marimba, 4-op FM synth, music box, sea glass, glass bowl, rim, woodblock, or electric piano). Hats and ghost notes leave room for the fill, and the eight-bar blend between songs stays clear of extra parts.

The mix moves with each eight-bar phrase. A filter softens the backing chords while the lead stays clear. Hats and bass have independent shelves, while drum room, shimmer wash, chorus depth, tape wear, echo decay, and a gentle transition highpass evolve smoothly. A short brush of filtered noise swells behind the first note, and a soft stereo rain-and-vinyl texture can breathe gently during quiet breakdowns before fading back to silence.

The kick bypasses those effects. Each hit briefly lowers the bass and backing levels, preserving the sidechain feel: bass recovers in about 146 milliseconds, backing in 210 milliseconds, and the room return dips subtly so tails bloom between hits.

## Space and density

Every four bars, listen for which players leave as well as which ones enter. Sparse passages strip back to tight, centered voicings; fuller phrases widen stereo spread, add doubled guitars, and introduce bowed strings or a swelling hybrid pad.

The stereo mix keeps kick and bass centered. Mid/side balance moves smoothly across sections while keeping the mono sum steady on small speakers.

## Synths, drums, and effects

- **Halcyon keys** combines custom band-limited analytic `PeriodicWave` timbres (odd-biased velvet saw, bell partials, and formant reed) with per-note thermal pitch drift, gentle 8-bit converter quantization grit, a keytracked velocity filter envelope, and stereo BBD chorus.
- **Tape keys** layers a sine body, detuned 2.008x tine partial, velocity-triggered 3.01x triangle bark, felt hammer noise, dual-rate tape wobble, and a 4.3 Hz suitcase stereo autopan.
- **Pulse synth** pairs a saw wave, a 27%-duty pulse wave, and a subtle sub-octave sine with slow analog pitch drift through a velocity-sensitive filter and **Juno-style quadrature triangle BBD chorus**.
- **Soft focus** blends velvet, saw, and vocal-formant choir waves into a slow-swelling pad reserved for lifts and returns.
- **Soft synth** uses a pre-rendered, alias-free **4-operator phase modulation** voice with two-sample averaged operator feedback and pitch-scaled index clamping.
- **Music box, Sea glass, Glass bowl, and Hollow pluck** use pre-rendered zero-crossing modal/additive engines: clamped-free cantilever bar modes (`1 : 6.267 : 17.55`) with pin-pluck noise; stretched three-band stereo additive rotors with `2.71x / 5.14x` struck-glass transients; Chaigne-damped singing-bowl doublets rotating across stereo; and undercut marimba modes (`1 : 4.0 : 9.8`) with velocity-scaled mallet hardness.
- **Analog bass and Sub** stay strictly mono. Analog bass stacks saw, 43%-duty pulse, and sub sine through a keytracked cascaded lowpass, 4x oversampled asymmetric saturation, a 14 Hz DC blocker, and post-saturation velocity scaling. Sub layers a clean fundamental with an asymmetric saturated harmonic body for small-speaker clarity.
- **Drums and percussion** combine a descending kick with a `6 * f0` shell resonance mode, two-mode snare body (`185 Hz` and `330 Hz`) under a 6 kHz dusty lowpass, three-slap humanized handclap (`0, 12, 25 ms`), exact SPICE-measured TR-808 six-square hi-hats (`205.3, 304.4, 369.6, 522.7, 540, 800 Hz`) under a 10 kHz ceiling with 8 ms open-hat choke, PhISEM stochastic shaker and tambourine collisions, woodblock, conga, and parallel 12-bit drum grit.
- **Tape, echo, and space** separate kick and bass from harmonic tape motion. Exact-inverse 1.4 kHz high-shelf pre/de-emphasis wraps 4x oversampled saturation so highs compress first while small signals stay flat; a 16 Hz Butterworth DC blocker preserves the 38 Hz tape head bump. Melodic accents and dub throws feed a four-stage cascaded ping-pong tape echo with unity-slope loop saturation (`tanh(1.2x)/1.2`) and independent wander LFOs. Room space uses an offline-computed 8-line Householder FDN impulse response (high-passed at 240 Hz, low-passed at 3.6 kHz, gently ducked on kicks) alongside a secondary octave-diffused shimmer wash for breakdowns. Vinyl crackle and 4-band stereo rain sit strictly post-reverb and post-delay.

## Chords and keys

In [Noam Fields-Meyer’s study of 150 lo-fi tracks](https://escholarship.org/content/qt9w27s169/qt9w27s169.pdf#page=166), 72 tracks alternated between two main chords or embellished that pattern. Common pairs included IV and I, vi and ii, and vi and IV.

Songs rotate across **four harmonic modes** (Major, Dorian, Lydian, and Aeolian) while keeping smooth voice-leading across every chord change and key transition. Shared tones remain in the same octave over 99% of the time, and no inner voice jumps more than a fourth. Voicings use sevenths, ninths, elevenths, and dominant extensions.

## Acoustic references

- Guitar strings lose high frequencies as they ring. Moving the pick and damping the string changes the attack, with body filters informed by [Jim Woodhouse’s guitar acoustics](https://euphonics.org/4-2-2-coupling-of-a-helmholtz-resonator-and-a-body-mode/).
- The felt piano pairs two slightly detuned strings with subtle deterministic per-key felt variation. The electric piano models a moving metal tine and offset magnetic pickup per note, inspired by [Florian Pfeifle’s electric piano research](https://www.dafx.de/paper-archive/details.php?id=W0D0fMDJBUxiacAi_398wg).
- The flute starts with breath and pulses mainly in the upper harmonics, following [N. H. Fletcher’s measurements](https://newt.phys.unsw.edu.au/music/people/publications/Fletcher1975.pdf). Brass brightens after the lip attack, and tape strings gently accumulate subtle per-key wear across a session.
