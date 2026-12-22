"""Pack the two Salamander layers in music/CREDITS.txt into one stereo MP3.

Pass the unpacked velocity 7 and 13 audio directories, in order. Requires
NumPy and ffmpeg with libmp3lame. Slot layout is shared with rhythm-audio.js.
"""
from pathlib import Path
import subprocess
import sys

import numpy as np

RATE = 44100
SLOT = 3 * RATE
OUT = Path(__file__).parent / 'music' / 'piano.mp3'


def sample(path):
    data = subprocess.check_output([
        'ffmpeg', '-loglevel', 'error', '-i', str(path), '-t', '3.2',
        '-ar', str(RATE), '-ac', '2', '-f', 'f32le', '-'])
    wave = np.frombuffer(data, dtype='<f4').reshape(-1, 2)
    # Keep just enough preroll to avoid cutting off the hammer transient.
    peaks = np.abs(wave).max(axis=1)
    onset = np.argmax(peaks > .014 * peaks.max())
    start = max(0, onset - 80)
    slot = wave[start:start+SLOT].copy()
    # Match perceived levels within each layer while retaining attack dynamics.
    rms = np.sqrt(np.mean(slot[:RATE//3] ** 2))
    slot *= min(.86 / peaks.max(), .148 / rms)
    slot[:44] *= np.linspace(0, 1, 44)[:, None]
    slot[-RATE//3:] *= np.linspace(1, 0, RATE//3)[:, None]
    slot[-2205:] = 0
    return slot


if __name__ == '__main__':
    _, soft, loud = sys.argv
    samples = []
    for velocity, folder in [(7, soft), (13, loud)]:
        for pitch in range(24, 91, 3):
            name = ['C', 'D#', 'F#', 'A'][pitch % 12 // 3]
            samples.append(sample(Path(folder) / f'{name}{pitch//12-1}v{velocity}.mp3'))
    subprocess.run([
        'ffmpeg', '-loglevel', 'error', '-y', '-f', 'f32le', '-ar', str(RATE),
        '-ac', '2', '-i', '-', '-codec:a', 'libmp3lame', '-b:a', '192k',
        '-metadata', 'artist=Alexander Holm', '-metadata', 'title=Salamander Grand Piano V3 (excerpts)',
        '-metadata', 'copyright=CC BY 3.0 https://creativecommons.org/licenses/by/3.0/',
        str(OUT)], input=np.concatenate(samples).tobytes(), check=True)
