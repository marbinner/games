# Practice

Play [mental math](https://marbinner.github.io/games/math.html) or
[typing practice](https://marbinner.github.io/games/) in your browser.
Press **Esc** to switch trainers, choose exercises or see your stats.

## Rhythm Keys

Open [Rhythm Keys](https://marbinner.github.io/games/rhythm.html) from typing
practice or the falling games. Press **/** or click the magnifying glass to
browse 30 songs. Search by title or composer and press **Enter** to pick
the first result. Accents are optional. Use **←** and **→** to cycle through
songs. Switching during a round starts the new song with the same difficulty
and keys.
Choose **Start track**, press **Enter** or use a song’s play button. After the
visual count-in, **press when the tile’s bottom edge meets the white line**.
The outline in the next lane lights up as the tile fits inside it. On a
touchscreen, tap the matching column in the guide.

The ten lanes follow a US QWERTY keyboard. The first holds **Q A Z**, the
second holds **W S X**, and so on. Blue means the Q row, mint the A row,
pink the Z row and gold the number row. The guide lights up the next key.
**A–Z** is the default. Choose **D F J K** to use four home keys or **My keys**
for your typing practice selection. In **My keys**, match the displayed case
and symbols. Shifted characters share a position with their base key.
Punctuation beyond the ten columns uses the nearest outer lane. Space appears
as a purple ␣ in the fifth lane.

Every playable key sounds immediately, even during the count-in or if you
earn zero points. Outside the scoring window you hear the nearest note in
time assigned to that key or tapped column. Skipped notes stay silent.
Try the keys on the selection screen to hear the instrument. **Esc** pauses
the round and opens settings for volume, bass and room reverb.
Some hits add lower notes at the same instant as the melody.
Set **Bass & octaves** to zero to play just the melody.

The ideal strike earns **100 points**. Points fall evenly with distance
from the line, down to 50 halfway to either edge of the timing window and
zero outside it. The meter below the keys shows how early or late you were
in milliseconds. Accuracy is your average points per attempt, including
misses and extra presses. The results show both the average size of your
timing errors and whether you tend to play early or late.

Easy slows the tune and allows 195 ms on either side of the line. Normal
allows 155 ms. Expert speeds it up and allows 125 ms. *In the Hall of the
Mountain King* also accelerates every four bars. Timing scores are saved
separately by song, difficulty and key set in this browser. Earlier rhythm
scores and typing practice history stay intact.

Try *Korobeiniki*, *Drowsy Maggie* or *Hava Nagila* for accelerating rounds.
*Moonlight Sonata* and *Gymnopédie No. 1* offer a slower pace. The classical
tracks are short arrangements of selected passages. The library combines
the arrangements in `piano-scores.js`, the original melodies in
`music/tracks.js` and piano reductions in `music/classics.js`. To regenerate
the reductions, run `python3 make_classics.py` with the Python package
`mido` installed. It downloads public-domain editions from
[The Mutopia Project](https://www.mutopiaproject.org/).
[Music credits](music/CREDITS.txt) link to individual editions.

The game loads one stereo sample bank over HTTP, so use
the hosted site or local server. The samples come from Alexander Holm’s
[Salamander Grand Piano V3](https://github.com/sfzinstruments/SalamanderGrandPiano)
under [CC BY 3.0](https://creativecommons.org/licenses/by/3.0/).
[Sample credits](music/CREDITS.txt) list the source packages and changes.
To rebuild the bank, run `python3 make_piano.py path/to/velocity7/audio
path/to/velocity13/audio` with NumPy and ffmpeg with libmp3lame installed.
The original mixes are archived in `recordings/` outside the published site.
`python3 make_music.py` regenerates those mixes and `music/tracks.js` and
also requires SciPy.

## Falling games

Open [Falling keys](https://marbinner.github.io/games/falling.html) or
[Falling math](https://marbinner.github.io/games/falling.html?mode=math)
from the corresponding practice menu. Type any visible key or answer to
start. A wrong entry resets the streak, but you can try again before the
tile lands. Each landing costs one of three lives. The game speeds up as
you score. At the end, review the three misses and press Enter to play again.

Press **Esc** to pause or change the pace. Typing uses your selected practice
keys by default (␣ means space). In math, select any combination of the
nine multiplication, addition and subtraction exercises. Each selected
exercise appears once per shuffle. The default is 2–9 times 10–99.
Multiplication skips 1 and subtraction answers are never negative.
Type the digits directly, using Backspace to edit. No visible answer can
be the beginning of another, so a complete answer always clears its tile.

Math starts faster for single-digit exercises and gives more time to mixes
with two-digit by two-digit multiplication. Each correct answer increases
the speed by 1/30 of the starting speed, with no cap. The tiles vary in
color and tilt independently of the operation. The system reduced-motion
setting turns off the tilt.

The falling games shuffle prompts independently of adaptive practice.
Only their settings and best scores per mix and pace are saved in this
browser. Rounds leave the practice models, reviews and stats unchanged.

## Adaptive typing

Under **Esc → Characters**, choose any subset of printable ASCII, turn
adaptive practice on or off, and set a typing goal. New profiles start at
40 WPM with adaptive practice enabled for lowercase letters, digits and
symbols. Existing character choices, adaptive settings and first-try
counts carry over in the same browser.

The trainer weighs recent misses and slow keys more heavily while sampling
less-practiced keys and running occasional uniform random checks. It plans
around the eight upcoming characters so the preview stays in order. A miss
or an unusually slow correct key starts spaced reviews after 10, 30 and
90 intervening keys, then 1, 3 and 7 days. A fast correct review advances
one step, a slow review needs a second pass, and a miss restarts the
schedule. The key can appear in ordinary practice between reviews.

**Esc → Stats** shows a map of the selected keys. Select a key to see
recent accuracy, time and the next review. Red means recent accuracy
below 80%. With at least two timed successes, amber means slower than the
goal and green means on pace. Grey keys need more practice. The table
lists lifetime attempts and recent timing for all practiced characters.
Only the first response counts. Timing uses gaps between keystrokes,
excluding corrections, starts, time away and pauses longer than five seconds.
The live WPM includes time spent correcting mistakes.

Typing saves in your browser after each first attempt. Two browser backups
rotate every 100 attempts. **Esc → Stats** lets you restore one, export a
JSON file or import it on another device. The export includes settings,
per-key counts, timing, reviews and the last 100 random checks. Importing
replaces the current profile after confirmation and backs up existing progress.
Clearing site data removes both the save and browser backups. Keep an
export elsewhere for recovery. Typing progress stays in the browser even
when using the local server.

## Adaptive 1 × 2 multiplication

Under **Esc → Exercises**, enable adaptive practice and choose the
1 × 2 multiplication card. Clear the other cards for a focused session.
The fluency goal defaults to 3 seconds and is adjustable in that menu.
Both multiplication drills skip 1 as a factor, including in saved reviews.

The trainer learns from the first response to each problem. A wrong answer
or a reveal counts as a miss, and correcting it doesn't add another data
point. Predictions for all 720 pairs combine recent results on the exact
pair with two online models for accuracy and log response time. They share
information across the multiplier, tens and units products, carrying,
distance to a multiple of ten and answer length. Older results receive less
weight. Early estimates are tentative.

When enough reviews and speed drills are available, the intended mix is
35% weak spots, 25% reviews, 20% exploration, 10% speed drills and 10%
random checks. Unused slots go to exploration. Checks are drawn without
using difficulty estimates. Neither a check nor the question that follows it
appears in the preview. Stats reports the last 100 checks separately.

Misses and unusually slow correct answers start reviews. A slow answer
enters the queue when it takes longer than both your goal and 1.5 times
the shared model's predicted time. Reviews become eligible after 3, 10
and 30 intervening problems, then 1, 3 and 7 days. A fast success advances
one step, a slow success needs another pass, and a miss resets the schedule.
Actual appearances depend on which exercises are enabled and what else is due.

**Esc → Stats** shows the 8 × 90 map. Select a square with the pointer,
touch or arrow keys to inspect the pair. Green requires at least two
first-try successes, recent accuracy of at least 80% and a recent pace
within the goal. Amber means slow, red means accuracy below 80%, and grey
means more evidence is needed.

The hosted games save on the current device in the current browser.
To transfer your math progress, choose **Esc → Stats → Export progress**
and import the JSON on the other device. Practice on the hosted site
doesn't automatically sync to the local server or GitHub.

## Run locally

Run `python3 server.py` from this folder with Python 3.10 or later. Open
[math practice](http://127.0.0.1:8765/math.html) or
[typing practice](http://127.0.0.1:8765/index.html). Stop the server with Ctrl+C.
The server listens only on this computer and uses the Python standard library.

Press **Esc** for exercises and stats. In math practice, correct answers advance
automatically. Backspace edits, Enter checks a short answer and Space reveals
the solution. A reveal counts as a miss.

## Move an existing math save

If you previously opened `math.html` directly, refresh that page in the same
browser profile, then use **Esc → Stats → Export progress**. On the local
server, use **Esc → Stats → Import browser save** before answering any
problems. The importer only accepts an empty history to avoid double counting.
Existing browser saves at the exact same server address migrate automatically.

An export contains settings, totals, scheduled reviews and the learned
model. The local game rebuilds its model from any imported starting point
and the first responses in its history. Older browser totals without
individual answers cannot seed the model. The original file page still
uses browser storage only. Typing practice also keeps its own browser save.

## Math saves and recovery

The server saves to `data/` by default. You can choose a different location
with `python3 server.py --data-dir /path/to/folder`. Use one server per folder.

- `history.jsonl` contains one JSON object per checked answer or reveal,
  including corrections. An optional first import record preserves old totals.
  Entries for the same problem share a problem ID. Time is cumulative active
  milliseconds for that problem. It excludes time in settings and away from
  the window. The selection field identifies the strategy used for that problem.
- `state.json` is the current snapshot of totals and reviews, rebuilt from
  history on startup. Keep the history for future analysis.
- `settings.json` stores the selected drills and adaptive practice preference.

If the server stops during practice, leave the page open and restart the
server. Unconfirmed writes are queued in the browser and retried with unique
IDs. Check **Esc → Stats** for save status before clearing browser data.

### Automatic backups

Once practice history exists, the server makes a verified ZIP of all three
files after every save that changes progress or settings. The default launch
writes to both `data/backups/` and `~/.local/share/math-trainer/backups/`.
**Esc → Stats** shows the backup status. A failed backup triggers a warning
and the server tries again on the next save.

Each folder keeps the five newest saves plus the last save on each of the
30 most recent practice days. Only files named `auto-YYYYMMDD-HHMMSS-ffffff.zip`
rotate. Earlier daily ZIPs and manual snapshots are preserved.

Both default folders may share the same physical disk. For protection against
drive failure, put the second copy on a separate mounted drive by running
`python3 server.py --backup-dir /path/on/drive/math-backups`. A custom
`--data-dir` uses only its own `backups/` unless you also set `--backup-dir`.

### Restore a backup

1. Stop the server. Keep the original data folder intact.
2. Choose a ZIP from either folder and extract it into a new, empty directory.
   The directory should contain `history.jsonl`, `settings.json` and `state.json`.
3. Start with `python3 server.py --data-dir /path/to/restored --backup-dir /path/to/second-backups`.
   Check **Esc → Stats** before continuing practice.

Run `python3 -m unittest -v` for the storage tests and
`node --test test_*.js` for the practice, falling and rhythm tests.
Tests use temporary data.

## Optional encrypted GitHub backups

The local server can back up the latest math ZIP to a dedicated
`progress-backups` branch using Git over SSH and GnuPG. In a clone with
your own GitHub SSH origin, run `python3 github_backup.py --enable` once.
Save a copy of `~/.config/math-trainer/recovery-key.txt` in a password
manager or on a separate device. Losing this key prevents recovery from
the encrypted copy. Never commit it.

Restart the server. It checks for a new local ZIP at startup and every
30 minutes while running with the default data folder. For an immediate
backup, run `python3 github_backup.py`. The encrypted file and Git commit
times are public in a public repository. The recovery key stays local.
Remove `.git/math-backup.json` to stop automatic uploads after restarting
the server. Keep the key for existing backups.

To recover from GitHub, download `math-progress.zip.gpg` from the
`progress-backups` branch. Earlier versions are in that file's Git history.
On a computer with GnuPG, run the following command in the download
folder, then enter the recovery key at the prompt.

```sh
gpg --output recovered.zip --decrypt math-progress.zip.gpg
```

Follow the ZIP restore steps above. The ZIP contains the full history,
settings and scheduled reviews from the local server.

## Publish the web games

After committing changes on `main`, run `./publish.sh` to update the
existing `gh-pages` branch with only the static games and font assets.
