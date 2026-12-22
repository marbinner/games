"""Rebuild the piano reductions from public-domain Mutopia MIDI editions.

Run python3 make_classics.py [local MIDI directory] with mido installed.
Only the resulting note data and attribution are used by the browser.
"""
from collections import defaultdict
from io import BytesIO
import json
from pathlib import Path
import sys
from urllib.request import urlopen

from mido import MidiFile

# Directory, Mutopia piece ID, title, composer, game BPM, beats per bar.
PIECES = {
    'turkish': ('MozartWA/KV331/KV331_3_RondoAllaTurca', 108, 'Turkish March', 'Mozart', 158, 4),
    'elise': ('BeethovenLv/WoO59/fur_Elise_WoO59', 931, 'Für Elise', 'Beethoven', 122, 3),
    'fifth': ('BeethovenLv/O67/Symphony5_1', 941, 'Symphony No. 5', 'Beethoven', 144, 2),
    'entertainer': ('JoplinS/entertainer', 263, 'The Entertainer', 'Joplin', 160, 4),
    'maple': ('JoplinS/maple', 23, 'Maple Leaf Rag', 'Joplin', 166, 4),
    'rondo': ('BeethovenLv/O13/pathetique-3', 296, 'Pathétique · Rondo', 'Beethoven', 154, 4),
    'waltz': ('ChopinFF/O64/chopin_valse_op64_no1', 483, 'Minute Waltz', 'Chopin', 166, 3),
    'nightmusic': ('MozartWA/KV525/eine-kleine-nachtmusik-mvt1', 900, 'Eine kleine Nachtmusik', 'Mozart', 136, 4),
    'prelude': ('BachJS/BWV846/wtk1-prelude1', 5, 'Prelude in C', 'Bach', 139, 4),
    'ode': ('BeethovenLv/ode', 528, 'Ode to Joy', 'Beethoven', 122, 4),
    'rain': ('ChopinFF/O28/Chop-28-15', 471, 'Raindrop Prelude', 'Chopin', 132, 4),
    'gymno': ('SatieE/gymnopedie_1', 37, 'Gymnopédie No. 1', 'Satie', 76, 3),
    'minor': ('ChopinFF/O28/Chop-28-20', 472, 'Prelude in C Minor', 'Chopin', 104, 4),
}

# Sections in quarter notes, end exclusive. Choose the register and the
# crescendo for each passage independently. Reprises build on the opening.
SECTIONS = {
    'turkish': [(0,48,-12,.62,.8), (48,80,-12,.87,.92), (112,128,0,.9,1)],
    'elise': [(0,11.75,0,.46,.58), (0,11,0,.61,.71), (12,33.25,0,.58,.89)],
    'fifth': [(.5,46,-12,.87,.74), (46,92.5,-12,.68,1), (.5,6.5,0,1,1)],
    'entertainer': [(0,39.5,0,.58,.78), (39.5,70.5,0,.79,.94)],
    'maple': [(0,32,0,.65,.74), (64,96,0,.75,.86), (16,32,0,.83,1)],
    'rondo': [(0,46,-12,.52,.7), (0,46,0,.71,.97)],
    'waltz': [(0,60,-12,.49,.73), (60,106,0,.76,1)],
    'nightmusic': [(0,36,-12,.65,.78), (0,68.5,0,.74,.97)],
    'prelude': [(0,44,0,.48,.61), (44,96,0,.61,.88), (96,137,0,.89,.63)],
    'ode': [(0,64,-12,.55,.74), (0,64,0,.76,1)],
    'rain': [(0,32,0,.51,.68), (32,76.5,0,.64,.75)],
    'gymno': [(0,36,0,.43,.59), (36,73,0,.6,.46)],
    'minor': [(0,49,0,.89,.51)],
}


def read_score(name, folder):
    if len(sys.argv) > 1:
        return MidiFile(Path(sys.argv[1]) / (name + '.mid'))
    path = 'https://www.mutopiaproject.org/ftp/' + folder + '/' + folder.split('/')[-1]
    with urlopen(path + '.rdf', timeout=20) as response:
        if b'<mp:licence>Public Domain</mp:licence>' not in response.read():
            raise ValueError('Check the edition of ' + name)
    with urlopen(path + '.mid', timeout=20) as response:
        return MidiFile(file=BytesIO(response.read()))


def arrange(name, folder, source, title, composer, bpm, beats):
    mid = read_score(name, folder)
    # Give fast sixteenth-note melodies a readable eighth-note pulse.
    scale = 8 if name in ('turkish','elise','entertainer','maple','prelude','rain','minor') else 4
    attacks = defaultdict(lambda: [[], []])
    for staff, part in enumerate(mid.tracks):
        time = 0
        for msg in part:
            time += msg.time
            if msg.type != 'note_on' or not msg.velocity:
                continue
            # Take the strings in Beethoven's Fifth, avoiding piccolo doublings.
            if name == 'fifth' and staff not in (8,9,10,11,12):
                continue
            lead = staff == 8 if name == 'fifth' else staff == 1
            tick = 2 * round(time * scale / (2 * mid.ticks_per_beat))
            attacks[tick][0 if lead else 1].append(msg.note)

    melody = []
    cursor = 0
    for start, end, shift, soft, loud in SECTIONS[name]:
        begin, stop = round(start*scale), round(end*scale)
        for tick, (high, low) in sorted(attacks.items()):
            if not begin <= tick < stop:
                continue
            local = tick - begin
            # Bach repeats each broken chord. Keep the second pass for the coda.
            if name == 'prelude':
                if tick < 128*scale and tick % 32 >= 16:
                    continue
                local -= (min(tick,128*scale)-begin)//32*16
            if not high and name in ('turkish','waltz','nightmusic','ode','minor'):
                continue
            if not high and name == 'rondo' and tick % 4 != 2:
                continue
            if name == 'fifth':
                high = high or low
            pitch = max(high+low) if name == 'prelude' else max(high or low)
            if name == 'maple' and high:
                pitch -= 12
            elif name == 'entertainer' and tick >= 64 and pitch-12 in high:
                pitch -= 12
            elif high or name == 'prelude':
                pitch += shift
            while pitch < 43:
                pitch += 12
            while pitch > 89:
                pitch -= 12

            bass = 0
            if name == 'prelude':
                if tick % 16 == 0:
                    bass = min(high+low)
            elif name == 'fifth':
                if tick % 4 == 0 or tick < 26:
                    bass = min(low or high)
            elif name in ('elise', 'rain'):
                if high and low:
                    bass = min(low)
            elif low and tick % 4 == 0:
                bass = min(low)
            if bass:
                while bass > 45:
                    bass -= 12
                if bass == pitch:
                    bass -= 12
            power = soft + (loud-soft)*(tick-begin)/(stop-begin)
            melody.append([cursor+local, pitch, bass, round(power, 2)])
        cursor += stop-begin
        if name == 'prelude':
            cursor -= (min(stop,128*scale)-begin)//32*16
    if name == 'fifth':
        melody.append([cursor+6, 60, 36, 1])
    return dict(id=name, title=title, composer=composer, bpm=bpm, beats=beats,
                pickup={'elise':4, 'fifth':6, 'turkish':8, 'rondo':6}.get(name,0),
                source=source, melody=melody)


if __name__ == '__main__':
    tracks = [arrange(name, *data) for name, data in PIECES.items()]
    data = ',\n'.join(json.dumps(track, ensure_ascii=False, separators=(',',':')) for track in tracks)
    output = Path(__file__).parent / 'music' / 'classics.js'
    output.write_text('// Piano reductions generated by make_classics.py from The Mutopia Project.\n'
                      'const Classics = [\n' + data + '\n];\n'
                      'if (typeof module !== "undefined") module.exports = Classics;\n')
