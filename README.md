# Practice

Play [mental math](https://marbinner.github.io/games/math.html) or
[typing practice](https://marbinner.github.io/games/) in your browser.
Press **Esc** to switch trainers, choose exercises or see your stats.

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

An export contains settings, totals and scheduled reviews. Earlier versions
didn't record individual answers. The original file page still uses browser
storage only. Typing practice also keeps its own browser save.

## Math saves and recovery

The server saves to `data/` by default. You can choose a different location
with `python3 server.py --data-dir /path/to/folder`. Use one server per folder.

- `history.jsonl` contains one JSON object per checked answer or reveal,
  including corrections. An optional first import record preserves old totals.
  Entries for the same problem share a problem ID. Time is cumulative active
  milliseconds for that problem. It excludes time in settings and away from
  the window. The selection field identifies random draws and reviews.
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

Run `python3 -m unittest -v` for the storage tests. Tests use temporary folders.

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
