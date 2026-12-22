"""Render the original Rhythm Keys music and timing data.
Run with Python, NumPy, SciPy and ffmpeg (libmp3lame). No sample libraries.
"""
from functools import lru_cache
import json
from pathlib import Path
import subprocess
import sys

import numpy as np
from scipy import signal

RATE = 44100
OUT = Path(__file__).parent / 'recordings'
PI = np.pi
rng = np.random.default_rng(2702)

# Each chord is a bass root followed by the actual upper voices. Each pair
# in a melody gives a sixteenth-note offset and a MIDI note number.
songs = [
    dict(id='sun', title='Sun Chaser', genre='Festival house', bpm=128,
         chords=[[38, 57, 62, 66, 69], [33, 57, 61, 64, 71],
                 [35, 57, 62, 66, 71], [31, 55, 59, 62, 69]],
         sections='intro verse build drop drop break build peak peak',
         phrases=[
             [0,78, 3,76, 6,74, 10,69, 12,74, 14,76],
             [0,73, 3,76, 6,81, 10,78, 12,76],
             [0,78, 2,78, 4,81, 7,83, 10,81, 12,78, 14,74],
             [0,79, 3,78, 6,76, 8,74, 12,71, 14,73],
             [0,74, 4,78, 6,81, 9,86, 12,85, 14,81],
             [0,85, 3,83, 6,81, 10,76, 12,78, 14,81],
             [0,83, 3,81, 6,78, 8,76, 10,74, 14,71],
             [0,79, 3,78, 6,76, 10,74, 12,76, 14,73]]),
    dict(id='night', title='Night Circuit', genre='Electro', bpm=150,
         chords=[[30, 57, 61, 66], [30, 57, 61, 64], [38, 57, 62, 66], [37, 56, 61, 65]],
         sections='intro verse verse build drop drop break build peak peak',
         phrases=[
             [0,66, 2,73, 4,76, 7,73, 10,69, 12,71, 15,73],
             [0,76, 3,73, 6,69, 10,68, 12,66],
             [0,69, 3,74, 5,73, 8,69, 10,66, 12,69, 14,73],
             [0,68, 2,68, 4,73, 7,77, 10,76, 14,73],
             [0,78, 3,76, 6,73, 8,69, 11,73, 14,76],
             [0,78, 2,81, 4,80, 7,78, 10,76, 12,73],
             [0,74, 2,73, 5,69, 7,66, 10,69, 12,74, 14,78],
             [0,77, 3,73, 6,68, 10,73, 12,77, 14,80]]),
    dict(id='nova', title='Hypernova', genre='Drum & bass', bpm=172,
         chords=[[29, 57, 60, 65, 67], [31, 55, 59, 62, 69],
                 [33, 57, 60, 64, 71], [40, 55, 59, 62, 67]],
         sections='intro verse build drop drop verse break build drop peak peak',
         phrases=[
             [0,81, 4,84, 6,83, 10,81, 12,79, 14,77],
             [0,79, 3,83, 6,86, 10,84, 12,83],
             [0,81, 2,76, 4,81, 7,84, 10,83, 12,81, 14,76],
             [0,79, 4,76, 6,74, 10,71, 12,74, 14,76],
             [0,77, 3,79, 6,81, 8,84, 10,81, 13,77],
             [0,79, 2,81, 4,83, 7,86, 10,88, 12,86],
             [0,84, 4,83, 6,81, 10,76, 12,79, 14,81],
             [0,83, 3,79, 6,76, 10,79, 12,76, 14,74]])
]


def times(seconds):
    return np.arange(round(seconds * RATE)) / RATE


def filt(x, freq, kind='lowpass', poles=2):
    return signal.sosfilt(signal.butter(poles, freq, btype=kind, output='sos', fs=RATE), x, axis=0)


def noise(t, lo, hi=18000):
    x = filt(rng.normal(size=len(t)), (lo, hi), 'bandpass')
    return x / x.std()


def hz(midi):
    return 440 * 2 ** ((midi - 69) / 12)


def drums(sid):
    t = times(.56)
    # Exponential pitch envelopes, from the beater transient down to the sub.
    phase = 2 * PI * (49*t + 2.9*(1-np.exp(-63*t)) + .84*(1-np.exp(-680*t)))
    kick = np.tanh(1.8 * np.sin(phase) * np.exp(-8*t) + .32*noise(t, 2200)*np.exp(-540*t))
    kick *= np.minimum(t*2600, 1) * np.exp(-12*t*t)
    tone = {'sun':184, 'night':159, 'nova':207}[sid]
    snap = np.sin(2*PI*(tone*t + 1.5*(1-np.exp(-165*t))))
    snare = np.tanh(1.45*snap*np.exp(-24*t) + .78*noise(t, 900, 13000)*np.exp(-18*t))
    clap = noise(t, 1050, 9400) * np.interp(t,
        [0, .002, .009, .011, .019, .021, .029, .031, .05, .105, .27, .56],
        [0, 1, .04, .89, .035, 1, .1, .78, .43, .21, .015, 0])
    metal = sum(np.sign(np.sin(t * 2*PI*k)) for k in [423, 635, 953, 1431, 2146, 3219])
    hat = .65*noise(t, 7400) + .33*filt(metal, 8000, 'highpass')
    return dict(kick=kick, snare=snare, clap=np.tanh(1.4*clap),
                closed=hat*np.exp(-56*t), open=hat*np.exp(-14*t),
                shaker=noise(t, 5900)*np.minimum(t*120, 1)*np.exp(-36*t),
                rim=(np.sin(2*PI*850*t)+.52*noise(t, 2100))*np.exp(-59*t))


def create_voice(kind, midi, seconds):
    attack, tail = {'pluck':(.002, .18), 'bass':(.003, .025), 'arp':(.002, .085),
                    'pad':(.035, .25), 'lead':(.005, .105), 'stab':(.003, .09)}[kind]
    t = times(seconds + tail)
    f = hz(midi)
    amp = np.minimum(t/attack, 1) * np.clip(1-(t-seconds)/tail, 0, 1)**2
    p = 2*PI*f*t
    if kind == 'bass':
        # Centered sub and a short, bright attack so the bass reads on small speakers.
        x = np.sin(p) + .31*np.sin(2*p) + .17*np.sin(3*p)
        buzz = signal.sawtooth(p+.3, width=.14) + .57*signal.sawtooth(2.004*p)
        grit = {'sun':.38, 'night':1.18, 'nova':.68}[sid]
        y = np.tanh(1.22*x + grit*filt(buzz, 1350)*(.28+.7*np.exp(-9*t)))
        return y*amp*(.84+.16*np.exp(-8*t))
    if kind in ('pluck', 'arp'):
        bright = 1.9 if kind == 'pluck' else 1.1
        y = np.sin(p + bright*np.sin(2*p)*np.exp(-24*t)) + .35*np.sin(2*p+.3)
        y += .24*np.sin(3.012*p)*np.exp(-8*t)
        return filt(y, 7400)*np.exp((-5 if kind == 'pluck' else -12)*t)*amp
    stereo = []
    for sign in (-1, 1):
        phase = p
        if kind == 'lead':
            phase = p + .12*np.sin(2*PI*5.4*t)*np.minimum(1,t*3) + .16*(1-np.exp(-132*t))
        spread = .004 if kind == 'lead' else .006
        # Offset phases, a stable center, and different detuning in each ear.
        saw = sum(signal.sawtooth(phase*(1+sign*spread*d)+q, width=.085)
                  for d,q in [(0,0), (-1.3,2.3), (.64,4.7), (1.76,1.6)]) * .46
        if kind == 'lead':
            body = .58*np.sin(phase) + .21*np.sin(phase*2)
            if sid == 'night':
                body = .58*np.tanh(2.2*np.sin(phase)) + .26*np.sin(phase*.5)
            if sid == 'nova':
                body += .24*np.sin(phase*.5)
            y = body - .89*filt(saw, 5200)
            y *= (.65+.35*np.exp(-11*t))
        elif kind == 'stab':
            y = (filt(saw, 3900)-.44*np.sin(phase))*np.exp(-5*t)
        else:
            y = filt(saw, 1650) - .36*np.sin(phase)
        stereo.append(y*amp)
    return np.column_stack(stereo)


def render(song):
    global sid, rng
    sid = song['id']
    rng = np.random.default_rng(2702)
    drumsounds = drums(sid)
    voice = lru_cache(maxsize=220)(create_voice)
    beat = 60/song['bpm']
    step = beat/4
    sections = song['sections'].split()
    bars = len(sections)*4
    duration = bars*4*beat + 2.5
    n = round(duration*RATE)
    rhythm, bass, chords, melody, fx = [np.zeros((n, 2), np.float32) for _ in range(5)]
    duck = np.ones(n, np.float32)
    chart = []
    def add(bus, tick, x, level, pan=0):
        i = round(tick*step*RATE)
        length = min(n-i, len(x))
        if length <= 0:
            return
        a = x[:length]
        bus[i:i+length] += (a[:,None] if x.ndim == 1 else a) * (level*np.sqrt([1-pan, 1+pan]))
    def play(bus, pos, kind, note, length, volume, pan=0):
        add(bus, pos, voice(kind, note, round(length*step, 5)), volume, pan)
    def drum(name, pos, level, pan=0):
        add(rhythm, pos, drumsounds[name], level, pan)
        if name == 'kick':
            t = times(.85*beat)
            i = round(pos*step*RATE)
            curve = .26 + .74*(1-np.exp(-np.maximum(t-.025, 0)*10/beat))**2
            duck[i:i+len(t)] = np.minimum(duck[i:i+len(t)], curve)
    for bar in range(bars):
        sec = sections[bar//4]
        p = bar*16
        j = bar%4
        big = sec in ('drop','peak')
        build = sec == 'build'
        rest = sec == 'break'
        intro = sec == 'intro'
        dnb = sid == 'nova'
        dark = sid == 'night'
        root, *voicing = song['chords'][j]
        if bar%4 == 0:
            t = times(2.3)
            add(fx, p, noise(t, 4800)*np.exp(-2.8*t), .114 if big else .062, -.24)
            add(fx, p, noise(t, 4400)*np.exp(-2.5*t), .104 if big else .051, .24)
        kicks = [0, 10] if dnb else [0,4,8,12]
        if dnb and (j == 1 or (big and j%2)):
            kicks = [0,6,10]
        if dnb and j == 3:
            kicks = [0,7,10,14]
        if rest:
            kicks = [0] if j%2 == 0 else []
        if build and j == 3:
            kicks = [0,4]
        for k in kicks:
            drum('kick', p+k, .87 if k%2 == 0 else .73)
        if not rest:
            for k in [4,12]:
                if not (build and j == 3 and k==12):
                    drum('snare', p+k, .69 if dnb else .44)
                    clap = .09 if dnb else .21 if dark else .31
                    drum('clap', p+k+.067, clap, -.24)
                    drum('clap', p+k+.12, clap*.58, .54)
            if j%2 and not build:
                drum('snare', p+15, .18, -.18)
                if dnb:
                    drum('snare', p+7, .19, .2)
            for k in range(0, 16, 2):
                if build and j == 3 and k>=12:
                    continue
                off = k%4 != 0
                drum('open' if off and not dnb else 'closed', p+k, .145 if off else .09, .22 if off else -.15)
                if big or dnb:
                    drum('shaker', p+k+1.04, .06 if k%4==0 else .095, -.45)
            if big:
                for k in [3,11,14]:
                    drum('rim', p+k, .105, .48)
        if build or (rest and j>1):
            for k in range(0,16,[4,4,2,1][j]):
                if j != 3 or k < 13:
                    drum('snare', p+k, .15+.32*(j*16+k)/64, .18*(-1)**k)
            if j == 2:
                t = times(7.5*beat)
                riser = noise(t, 3400) + .34*np.sin(2*PI*185*t*2**(t/t[-1]))
                add(fx, p, riser*(t/t[-1])**3, .18)
        if rest:
            pattern = [(0,0,13)]
        elif dnb:
            pattern = [(0,0,5.7), (6,12,1.6), (8,0,1.6), (10,0,3.7), (14,7,1.5)]
        elif dark:
            pattern = [(k, 12 if k in (3,6,11,14) else 0, .88) for k in range(16) if k not in (4,12)]
        else:
            pattern = [(0,0,1.7), (2,0,1.85), (5,12,.8), (6,0,1.8), (8,0,1.85), (10,0,1.75), (13,12,.84), (14,0,1.7)]
        for k, shift, length in pattern:
            if build and j==3 and k>=8:
                continue
            play(bass, p+k, 'bass', root+shift, length, (.46 if shift==0 else .36)*(.53 if rest else 1))
        for note in voicing:
            play(chords, p, 'pad', note, 11 if build and j==3 else 15.6, .081 if big else .107)
        if big or (not rest and not build):
            for k in ([0,6,10,14] if not dark else [2,6,10,14]):
                for note in voicing:
                    play(chords, p+k, 'stab', note, 1.72, .175 if big else .115)
        if sec != 'drop':
            arp = [0,2,1,2,0,1,-1,2]
            for k in range(0,16,1 if dark or build else 2):
                if build and j==3 and k>=12:
                    break
                note = voicing[arp[k%8 if dark or build else k//2]] + (12 if k%8>=4 else 0)
                play(chords, p+k, 'arp', note, .8, .101 if not big else .075, .55*(-1)**(k//2))
        phrase = song['phrases'][bar%8]
        notes = list(zip(phrase[::2], phrase[1::2]))
        if intro or rest:
            notes = notes[::2]
        if build and j == 3:
            notes = [(0,voicing[0]+12), (4,voicing[1]+12), (8,voicing[2]+12), (10,voicing[2]+12)]
        for i,(k, note) in enumerate(notes):
            length = (notes[i+1][0] if i+1<len(notes) else 16)-k
            chart.append([p+k,note])
            if big:
                play(melody, p+k, 'lead', note, length*.86, .335 if sec=='peak' else .315)
                play(melody, p+k, 'pluck', note-12, length*.63, .22)
                if sec == 'peak':
                    play(melody, p+k, 'lead', note-12, length*.86, .162)
            else:
                play(melody, p+k, 'pluck', note, length*.76, .39)
                if not intro and not rest:
                    play(melody, p+k, 'lead', note-12, length*.64, .18)
    # Resolve on the first chord with a ringing tail.
    p = bars*16
    root,*voicing = song['chords'][0]
    drum('kick', p, .8)
    play(bass,p,'bass',root,4,.36)
    for note in voicing:
        play(chords,p,'pad',note,8,.1)
        play(chords,p,'stab',note,3,.15)
    chart.append([p, song['phrases'][0][1]])
    play(melody,p,'pluck',chart[-1][1],6,.44)
    # Rhythmic stereo returns, a diffuse high-passed plate, and kick ducking.
    send = filt(melody+.35*chords, [430, 6000], 'bandpass')
    for i in range(1, 5):
        delay = round(i*3*step*RATE)
        fx[delay:, i%2] += send[:-delay, 1-i%2]*(.42**i)
    t = times(1.55)
    for channel in (0,1):
        ir = rng.normal(size=len(t))*np.exp(-4.6*t)*np.clip((t-.016)/.03, 0, 1)
        ir /= np.linalg.norm(ir)
        dry = send[:,channel]+.14*filt(rhythm[:,channel], (1200,6500), 'bandpass')
        fx[:,channel] += .235*signal.fftconvolve(dry,ir)[:n]
    mix = rhythm + bass*duck[:,None] + (chords+fx)*(.27+.73*duck[:,None]) + melody*(.67+.33*duck[:,None])
    mix = filt(mix, 30, 'highpass')
    # Soft saturation plus linked peak limiting. Preserve stereo placement.
    mix = np.tanh(mix*1.22)
    mix *= .231 / np.sqrt(np.mean(mix**2))
    from scipy.ndimage import maximum_filter1d
    peaks = maximum_filter1d(np.max(abs(mix),axis=1), size=1323)
    gain = signal.fftconvolve(np.maximum(1, peaks/.85),np.ones(661)/661,mode='same')
    mix /= np.maximum(1,gain[:,None])
    mix[-RATE:] *= np.linspace(1,0,RATE)[:,None]
    subprocess.run(['ffmpeg','-loglevel','error','-y','-f','f32le','-ar',str(RATE),'-ac','2','-i','-',
                    '-codec:a','libmp3lame','-b:a','224k','-metadata','title='+song['title'],
                    str(OUT/(sid+'.mp3'))],input=mix.astype('<f4').tobytes(),check=True)
    print(sid, round(duration,1), 'seconds', len(chart), 'melody notes',flush=True)
    voice.cache_clear()
    return {k:song[k] for k in ['id','title','genre','bpm']} | dict(bars=bars,
        preview=sections.index('drop')*16, melody=chart)


if __name__ == '__main__':
    OUT.mkdir(exist_ok=True)
    tracks = [render(song) for song in songs if len(sys.argv)==1 or song['id'] in sys.argv]
    if len(tracks)==len(songs):
        data=',\n'.join(json.dumps(t, separators=(',',':')) for t in tracks)
        (OUT.parent/'music'/'tracks.js').write_text('// Generated by make_music.py. Melody entries are sixteenth notes and MIDI pitches.\n'
            'const Tracks = [\n'+data+'\n];\nif (typeof module !== "undefined") module.exports = Tracks;\n')
