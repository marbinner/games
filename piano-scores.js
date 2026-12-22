// Each entry is one playable strike [sixteenth tick, melody pitch, bass pitch,
// intensity]. A bass pitch on a strike adds weight to that key, never a new
// event. The short patterns below use eighth notes, with 0 for a held note.
const PianoScores = (() => {
  const originals = typeof module !== 'undefined' ? require('./music/tracks') : Tracks;

  function score(id, title, composer, bpm) {
    const melody = [];
    let tick = 0;
    function phrase(pitches, bass, shift, intensity) {
      pitches.forEach((pitch,i) => {
        if (pitch) melody.push([tick, pitch + shift, i % 4 ? 0 : bass[i/4] || 0, intensity]);
        tick += 2;
      });
    }
    return { id, title, composer, bpm, melody, phrase };
  }

  function bella() {
    const song = score('bella', 'Bella Ciao', 'Italian folk', 134);
    song.pickup = 6;
    // Move from A minor to B minor for the final verse.
    for (const [shift, power] of [[-12,.48], [0,.74], [2,1]]) {
      song.phrase([64,69,71], [], shift, power);
      song.phrase([
        72,69,0,0, 0,64,69,71, 72,69,0,0, 0,64,69,71,
        72, 0,71,69, 72, 0,71,69, 76, 0,76, 0, 76,76,74,76,
        77,77, 0, 0, 0,77,76,74, 76,72, 0, 0, 0,72,71,69,
        71, 0,76, 0, 71, 0,72, 0, 69, 0, 0, 0, 0,
      ], [33,0,33,0,33,36,33,33,38,0,33,0,35,28,33].map(p => p && p+Math.max(0,shift)), shift, power);
    }
    return song;
  }

  function mountain() {
    const song = score('king', 'In the Hall of the Mountain King', 'Grieg', 112);
    const march = [
      59,61,62,64, 66,62,66,0, 65,61,65,0, 64,60,64,0,
      59,61,62,64, 66,62,66,71, 69,66,62,66, 69,0,0,0,
    ];
    const answer = [
      54,56,58,59, 61,58,61,0, 62,58,62,0, 61,58,61,0,
      54,56,58,59, 61,58,61,0, 62,58,62,0, 61,0,0,0,
    ];
    // The march climbs out of the low register and gathers speed every four bars.
    song.tempos = [];
    for (const [i,bpm] of [112,122,132,142,152,162,174,186].entries()) {
      song.tempos.push([64*i,bpm]);
      const power = .34 + i*.09;
      const shift = i === 0 ? -12 : i >= 5 ? 12 : 0;
      if (i === 2 || i === 5) {
        song.phrase(answer, [30,37,35,30,30,37,35,30], shift, power);
      } else {
        const ending = i % 2 ? [71,66,62,66,71,0,0,0] : march.slice(-8);
        song.phrase([...march.slice(0,-8), ...ending], [35,42,35,42,35,42,i%2 ? 35 : 38,30], shift, power);
      }
    }
    song.phrase([71,0,0,0, 59,0,0,0, 71], [35,30,35], 0, 1);
    return song;
  }

  function sailor() {
    const song = score('sailor', 'Drunken Sailor', 'Sea shanty', 146);
    const verse = [
      69, 0,69,69, 69,0,69,69, 69, 0,62, 0, 65,0,69,0,
      67, 0,67,67, 67,0,67,67, 67, 0,60, 0, 64,0,67,0,
      69, 0,69,69, 69,0,69,69, 69, 0,71, 0, 72,0,74,0,
      72, 0,69, 0, 67,0,64,0, 62, 0, 0, 0, 0,0, 0,0,
    ];
    for (const [i,power] of [.53,.74,.82,1].entries()) {
      const tune = verse.slice();
      if (i % 2) {
        for (const pos of [0,16,32]) {
          const p = tune[pos];
          tune.splice(pos,8, p,0,0,0, p,0,p+2,0);
        }
      }
      if (i < 3) tune.splice(60,4, 62,0,64,65);
      song.phrase(tune,[38,33,38,33,36,31,36,31,38,33,38,31,36,31,38,38], i === 0 ? -12 : 0, power);
    }
    return song;
  }

  // Preserve the three original hooks and their syncopation, transposed
  // down an octave for piano. The roots follow their four-bar progressions.
  const roots = { sun:[38,33,35,31], night:[30,30,38,37], nova:[29,31,33,40] };
  function original(song) {
    const melody = song.melody.map(([tick,pitch]) => [
      tick, pitch-12, tick%8 ? 0 : roots[song.id][Math.floor(tick/16)%4],
      .52 + .48*tick/(song.bars*16),
    ]);
    return { ...song, melody, composer:'Original' };
  }
  return [bella(),mountain(),sailor(),...originals.map(original)];
})();
if (typeof module !== 'undefined') module.exports = PianoScores;
