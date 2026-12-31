// Shared by the pages that fly a spacecraft: where things sit in the 3D scene,
// how a flight is paced, and the sound of the radio signal.
(() => {
  // Earth lies near the Sun's direction, as it always does from Jupiter.
  const EARTH = [-0.7578, 0, 0.6525], SIDE = [0.6525, 0, 0.7578];

  // From flyby coordinates (km, spin axis z) to the scene (planet radii, spin axis y).
  const place = ([x, y, z]) => EARTH.map((e, i) => (x * e + y * SIDE[i] + (i === 1 ? z : 0)) / Flyby.R);
  const line = (path) => path.filter((_, i) => i % 4 === 0).map(place);

  // Position and velocity at a fractional index along a path.
  function at(path, index) {
    const i = Math.min(path.length - 2, Math.floor(index)), t = index - i;
    return path[i].map((v, k) => v + (path[i + 1][k] - v) * t);
  }

  // Turns even progress from 0 to 1 into progress that lingers near closest approach.
  function pace(share) {
    const u = 2 * share - 1;
    return (Math.sign(u) * Math.abs(u) ** 1.7 + 1) / 2;
  }

  // A tone that follows the speed away from Earth in km/s. The real shift is about
  // one part in ten thousand, far too small to hear, so this one is exaggerated.
  function createVoice() {
    const audio = new AudioContext(), pitch = audio.createOscillator(), level = audio.createGain();
    level.gain.value = 0;
    pitch.connect(level).connect(audio.destination);
    pitch.start();
    return {
      sing(away) {
        audio.resume();
        pitch.frequency.setTargetAtTime(330 * 2 ** (-away / 40), audio.currentTime, 0.03);
        level.gain.setTargetAtTime(0.06, audio.currentTime, 0.08);
      },
      hush() { level.gain.setTargetAtTime(0, audio.currentTime, 0.12); },
    };
  }

  globalThis.Flight = { EARTH, place, line, at, pace, createVoice };
})();
