// Each entry is one playable strike [sixteenth tick, melody pitch, bass pitch,
// intensity]. A bass pitch on a strike adds weight to that key, never a new
// event. The short patterns below use eighth notes, with 0 for a held note.
const PianoScores = (() => {
  const originals = typeof module !== 'undefined' ? require('./music/tracks') : Tracks;

  const classics = typeof module !== 'undefined' ? require('./music/classics') : Classics;

  function score(id, title, composer, bpm, beats = 4) {
    const melody = [];
    let tick = 0;
    function phrase(pitches, bass, shift, intensity, stride = 4) {
      pitches.forEach((pitch,i) => {
        if (pitch) melody.push([tick, pitch + shift, i % stride ? 0 : bass[i/stride] || 0, intensity]);
        tick += 2;
      });
    }
    return { id, title, composer, bpm, beats, melody, phrase };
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

  function bells() {
    const s = score('bells', 'Carol of the Bells', 'Leontovych', 142, 3);
    const chime = [71,0,70,71,67,0];
    const rise = [
      79,0,78,76,0,0, 79,0,78,76,0,0, 81,0,79,78,0,0, 81,0,79,78,0,0,
      83,0,82,83,79,0, 83,0,82,83,79,0, 83,81,79,78,76,0, 75,0,71,0,0,0,
    ];
    for (const [shift, power] of [[-12,.54],[0,.89]]) {
      for (const bass of [40,38,36,35,33,31,30,35]) s.phrase(chime,[bass],shift,power);
      s.phrase(rise,[40,36,33,38,31,36,33,35],shift,power+.1,6);
      for (const bass of [40,38,36,35]) s.phrase([64,66,67,69,71,72],[bass],shift,power+.08);
      s.phrase([74,76,74,72,71,69, 67,0,66,64,0,0],[38,40],shift,power+.1,6);
    }
    s.phrase([...chime,...chime,64],[40,35,28],0,1,6);
    return s;
  }

  function wellerman() {
    const s = score('wellerman', 'Wellerman', 'Sea shanty', 130);
    const verse = [
      60,0,60,60, 60,62,0,0, 63,0,63,0, 63,0,63,63,
      65,0,62,62, 62,65,0,65, 67,67,63,0, 63,0,0,63,
      60,0,62,0, 63,0,0,65, 67,0,67,0, 67,0,0,0,
      67,0,65,0, 63,63,62,0, 60,0,0,0, 0,0,0,0,
    ];
    const hook = [
      72,0,0,0, 72,0,68,0, 70,67,0,67, 67,0,0,67,
      68,0,65,0, 65,67,68,0, 72,0,67,0, 67,0,0,0,
      72,0,0,0, 72,0,68,68, 70,67,0,67, 67,0,0,67,
      67,0,67,0, 67,0,67,0, 67,0,0,0, 60,0,0,0,
    ];
    for (const [shift,power] of [[0,.57],[12,.85]]) {
      s.phrase(verse,[36,39,41,36,36,39,31,36],shift,power,8);
      s.phrase(hook,[32,39,41,36,32,39,31,36],shift,power+.14,8);
    }
    return s;
  }

  function korobeiniki() {
    const s = score('korobeiniki','Korobeiniki','Russian folk',125);
    const theme = [
      76,0,71,72, 74,0,72,71, 69,0,69,72, 76,0,74,72,
      71,0,0,72, 74,0,76,0, 72,0,69,0, 69,0,0,0,
      0,74,0,77, 81,0,79,77, 76,0,0,72, 76,0,74,72,
      71,0,71,72, 74,0,76,0, 72,0,69,0, 69,0,0,0,
    ];
    s.tempos = [[0,125],[128,145],[256,157],[384,178]];
    const roots = [28,35,33,40,28,35,33,33,38,38,33,40,28,35,33,33];
    s.phrase(theme,roots,-12,.55);
    s.phrase(theme,roots,0,.74);
    for (const end of [68,69]) {
      s.phrase([76,0,0,0, 72,0,0,0, 74,0,0,0, 71,0,0,0,
                72,0,0,0, 69,0,0,0, end,0,0,0, 71,0,0,0],
               [33,36,31,35,33,33,28,28],0,.68);
    }
    s.phrase(theme,roots,0,1);
    return s;
  }

  function toccata() {
    const s = score('toccata','Toccata in D Minor','Bach',126);
    s.phrase([81,79,81,0, 0,0,0,79, 77,76,74,73, 74,0,0,0,
              69,67,69,0, 0,64,65,61, 62,0,0,0, 0,0,0,0,
              57,55,57,0, 0,55,53,52, 50,49,50,0, 0,0,0,0],
             [33,0,0,38,33,0,38,0,33,0,38],0,.91);
    s.phrase([50,0,57,61, 64,67,70,73, 76,0,0,0, 74,0,0,0],[26,26,26,38],0,.97);
    for (const shift of [0,12]) {
      for (const [a,b,c] of [[62,64,61],[65,67,64],[69,70,67]]) {
        s.phrase([a,b,c,a, b,c,a,b, c,a,b,a],[38,33,38],shift,.75+shift/60);
      }
    }
    for (const [a,b,c] of [[79,82,76],[77,81,74],[76,79,72],[74,77,70],
                           [72,76,69],[70,74,67],[69,72,65],[67,70,64]]) {
      s.phrase([a,b,c,a,b,c],[38],0,.8);
    }
    s.phrase([65,69,74,69, 76,69,77,69, 74,69,76,69, 77,69,79,69,
              81,69,77,69, 79,69,76,69, 77,69,74,69, 76,69,73,69,
              74,0,0,0, 69,0,65,0, 62,0,0,0, 50],
             [38,0,33,0,38,0,33,0,38,33,38,26],0,1);
    return s;
  }

  function cancan() {
    const s = score('cancan','Can-Can','Offenbach',148);
    const run = [
      60,0,60,62, 64,65,67,69, 65,0,69,0, 65,0,69,0,
      65,0,69,71, 72,74,76,77, 74,0,77,0, 74,0,77,0,
      74,0,74,76, 77,76,74,72, 71,0,67,0, 71,0,67,0,
      67,0,67,69, 71,72,74,76, 72,0,76,0, 72,0,76,0,
    ];
    const kick = [
      79,0,76,0, 72,0,67,0, 69,71,72,74, 76,77,79,0,
      81,0,77,0, 74,0,69,0, 71,72,74,76, 77,79,81,0,
      83,0,79,0, 76,0,72,0, 74,76,77,79, 81,83,84,0,
      84,83,81,79, 77,76,74,72, 67,0,71,0, 72,0,0,0,
    ];
    s.tempos = [[0,148],[128,156],[256,166],[384,180]];
    for (const [shift,power] of [[0,.61],[12,.88]]) {
      s.phrase(run,[36,29,29,38,31,31,31,36],shift,power,8);
      s.phrase(kick,[36,36,38,38,31,36,31,36],shift-12,power+.12,8);
    }
    return s;
  }

  function jig() {
    const s = score('jig','The Irish Washerwoman','Irish jig',144,3);
    const a = [
      71,67,67,62,67,67, 71,67,71,74,72,71, 72,69,69,62,69,69, 72,69,72,76,74,72,
      71,67,67,62,67,67, 71,67,71,74,72,71, 72,71,72,69,74,72, 71,67,67,67,0,69,
    ];
    const b = [
      83,79,79,74,79,79, 83,79,83,83,81,79, 81,78,78,74,78,78, 78,74,78,81,79,78,
      76,79,79,74,79,79, 72,79,79,71,79,79, 72,71,72,69,74,72, 71,67,67,67,0,0,
    ];
    const roots = [31,38,31,31,38,33,38,38,31,38,31,31,33,38,31,31];
    for (const [shift,power] of [[-12,.59],[0,.9]]) {
      s.phrase(a,roots,shift,power,3);
      s.phrase(b,[...roots.slice(0,8),36,31,33,31,33,38,31,31],shift,power+.09,3);
    }
    return s;
  }

  function reel() {
    const s = score('reel','Drowsy Maggie','Irish reel',150);
    s.tempos = [[0,150],[128,159],[256,169],[384,181]];
    const loop = [64,0,71,64, 74,64,71,64, 64,0,71,64, 69,66,62,66,
                  64,0,71,64, 74,64,71,64, 71,69,71,73, 74,69,66,62];
    const answer = [74,0,78,74, 73,0,76,73, 74,76,78,79, 81,78,79,76,
                    74,0,78,74, 73,0,76,73, 71,69,71,73, 74,69,66,69];
    for (const [i,power] of [.54,.7,.8,.96].entries()) {
      const shift = i < 2 ? -12 : 0;
      s.phrase(loop,[40,35,40,38,40,35,40,38],shift,power);
      s.phrase(answer,[38,33,38,33,38,33,40,38],shift,power+.04);
    }
    s.phrase([64],[28],0,1);
    return s;
  }

  function greensleeves() {
    const s = score('greensleeves','Greensleeves','English folk',112,3);
    s.pickup = 2;
    const opening = [
      72,0,0,74,0,76, 77,0,76,74,0,71, 67,0,0,69,0,71, 72,0,69,69,0,68,
      69,0,0,71,0,72, 74,0,71,68,0,64, 69,0,0,0,0,69,
    ];
    const refrain = [
      79,0,0,0,0,79, 79,0,77,76,0,74, 72,0,0,69,0,71, 72,0,69,69,0,68,
      69,0,0,71,0,72, 74,0,71,68,0,64, 69,0,0,0,0,69,
    ];
    s.phrase([57],[],0,.5);
    for (const [shift,power] of [[-12,.51],[0,.76]]) {
      s.phrase(opening,[33,29,31,33,29,28,33],shift,power,6);
      s.phrase(refrain,[36,31,33,33,29,28,33],shift,power+.13,6);
    }
    s.phrase([72,0,71,68,0,64, 69],[28,33],0,.7,6);
    return s;
  }

  function hava() {
    const s = score('hava','Hava Nagila','Traditional',122);
    const refrain = [
      64,0,0,64, 68,65,64,68, 68,0,0,68, 71,69,68,71,
      71,0,0,71, 74,72,71,69, 68,0,65,0, 64,0,0,0,
    ];
    const dance = [
      69,0,69,0, 69,0,69,0, 69,69,69,69, 71,72,74,0,
      72,0,72,0, 72,72,72,72, 74,76,77,0, 76,0,74,0,
      72,0,71,0, 72,0,71,0, 69,0,68,0, 69,0,68,0,
      65,0,64,0, 65,0,64,0, 68,69,71,72, 71,69,68,65,
    ];
    s.tempos = [[0,122],[128,138],[256,156],[384,174]];
    for (const [shift,power] of [[-12,.59],[0,.87]]) {
      for (let i=0;i<2;i++) s.phrase(refrain,[28,35,28,35,31,38,29,28],shift,power);
      s.phrase(dance,[33,33,33,33,36,36,38,31,33,28,33,28,29,28,28,35],shift,power+.1);
    }
    s.phrase([64],[28],0,1);
    return s;
  }

  function canon() {
    const s = score('canon','Canon in D','Pachelbel',128);
    const roots = [38,33,35,30,31,38,31,33];
    const chords = [[62,66,69],[57,61,64],[59,62,66],[54,57,61],
                    [55,59,62],[50,54,57],[55,59,62],[57,61,64]];
    const descant = [78,76,74,73,71,69,71,73];
    for (const [i,root] of roots.entries()) {
      const [a,b,c] = chords[i];
      s.phrase([descant[i],0,0,0,a,b,c,b],[root],0,.51);
    }
    for (const [i,root] of roots.entries()) {
      const [a,b,c] = chords[i];
      s.phrase([a,c,b,c,a+12,c,b,c],[root],0,.69);
    }
    s.phrase([
      74,73,74,62, 61,69,64,66, 62,74,73,71, 73,78,81,83,
      79,78,76,79, 78,76,74,73, 71,69,67,66, 64,67,66,64,
      62,64,66,67, 69,64,69,67, 66,71,69,67, 69,67,66,64,
      62,59,71,73, 74,73,71,69, 67,66,64,71, 69,71,69,67,
    ],[...roots,...roots],0,.91);
    s.phrase([78,0,76,0, 74,0,73,0, 71,0,69,0, 71,0,73,0, 74],[...roots,38],0,.99,2);
    return s;
  }

  function moonlight() {
    const s = score('moonlight','Moonlight Sonata','Beethoven',108,3);
    // Rolling triplets carry the bass and the upper voice in the same hand.
    const changes = [
      [37,56,61,64], [35,56,61,64], [33,57,61,64], [30,57,62,66],
      [32,56,60,66], [32,56,61,64], [32,56,60,63], [37,56,61,64],
      [35,56,61,64], [33,57,61,64], [30,57,62,66], [32,56,60,63],
      [37,56,61,64], [35,55,59,64], [33,57,61,64], [32,56,60,63],
    ];
    for (const [i,[root,a,b,c]] of changes.entries()) {
      const top = [68,68,69,69,68,68,68,68,68,69,73,72,73,71,69,68][i];
      const power = .4 + Math.min(i,12)*.037;
      s.phrase([a,b,c,a,b,c, i<4 ? a : top,b,c,a,b,c],[root,root],0,power,6);
    }
    s.phrase([61,64,68,73,68,64,61],[37,25],0,.55,6);
    return s;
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
  const c = Object.fromEntries(classics.map(song => [song.id,song]));
  return [
    bella(), mountain(), sailor(), bells(), c.turkish, wellerman(), c.elise,
    korobeiniki(), toccata(), c.fifth, cancan(), moonlight(), c.entertainer,
    jig(), c.rondo, canon(), c.maple, hava(), c.waltz, greensleeves(),
    c.nightmusic, reel(), c.prelude, c.ode, c.rain, c.gymno, c.minor,
    ...originals.map(original),
  ];
})();
if (typeof module !== 'undefined') module.exports = PianoScores;
