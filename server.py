"""Local math trainer. Run with Python 3.10+ and open the printed URL."""
import argparse
from datetime import datetime
import json
import math
import mimetypes
import os
from pathlib import Path
import re
import shutil
import tempfile
import threading
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from urllib.parse import urlsplit
from zipfile import BadZipFile, ZipFile, ZIP_DEFLATED

ROOT = Path(__file__).resolve().parent
DEFAULT_BACKUP_DIR = Path.home() / '.local' / 'share' / 'math-trainer' / 'backups'
AUTO_NAME = re.compile(r'auto-(\d{8})-\d{6}-\d{6}\.zip')
RECENT_SAVES = 5
PRACTICE_DAYS = 30
ASSETS = {
    'rhythm.html', 'rhythm.css', 'rhythm.js', 'rhythm-ui.js', 'rhythm-audio.js',
    'music/tracks.js', 'music/classics.js', 'music/piano.mp3', 'music/CREDITS.txt', 'piano-scores.js',
    'falling.html', 'falling.js', 'falling-ui.js', 'falling.css',
    'index.html', 'math.html', 'game.js', 'math.js', 'practice.js', 'storage.js', 'fluency.js',
    'key-fluency.js', 'typing-storage.js', 'math.css', 'style.css', 'fonts/jetbrains-mono.woff2', 'fonts/LICENSE.txt',
}
DRILLS = ('mul11', 'mul12', 'add11', 'add12', 'add22', 'dot11', 'dot12')
DEFAULTS = {'enabled': ['mul11', 'mul12'], 'adaptive': True, 'targetMs': 3000}
STRATEGIES = ('random', 'review', 'weakness', 'explore', 'speed', 'assessment')


def check(condition):
    if not condition:
        raise ValueError('Invalid practice data')


def count(n):
    return type(n) is int and 0 <= n < 2**53


def settings(data):
    enabled = data['enabled']
    check(isinstance(enabled, list) and 0 < len(enabled) <= len(DRILLS))
    check(all(key in DRILLS for key in enabled) and len(set(enabled)) == len(enabled))
    check(type(data['adaptive']) is bool)
    target = data.get('targetMs', 3000)
    check(count(target) and 500 <= target <= 60000)
    return {'enabled': enabled, 'adaptive': data['adaptive'], 'targetMs': target}


def validate_task(task):
    drill = task['id']
    check(drill in DRILLS)
    for side, digits in zip(('left', 'right'), drill[-2:]):
        values = task[side]
        check(isinstance(values, list) and len(values) == (2 if drill.startswith('dot') else 1))
        low, high = (1, 9) if digits == '1' else (10, 99)
        check(all(type(n) is int and low <= n <= high for n in values))


def validate_snapshot(data):
    settings(data)
    check(isinstance(data['stats'], dict) and count(data['solved']))
    check(isinstance(data['reviews'], list) and len(data['reviews']) <= 50)
    for item in data['reviews']:
        validate_task(item)
        check(count(item['due']))
    solved = 0
    for drill, row in data['stats'].items():
        check(drill in DRILLS)
        check(all(count(row[key]) for key in ('attempts', 'misses', 'solved')))
        check(row['attempts'] - row['misses'] <= row['solved'] <= row['attempts'])
        check(type(row['time']) in (int, float) and math.isfinite(row['time']) and row['time'] >= 0)
        solved += row['solved']
    check(solved == data['solved'])
    if 'fluency' in data:
        model = data['fluency']
        check(model['version'] == 1 and count(model['turns']) and type(model['lastReview']) is int)
        check(count(model['lastReviewAt']))
        check(isinstance(model['tests'], list) and len(model['tests']) <= 100)
        check(all(count(n) or n == -1 for n in model['tests']))
        check(isinstance(model['weights'], dict) and len(model['weights']) <= 200)
        for key, weights in model['weights'].items():
            check(re.fullmatch(r'base|x[1-9]|t[1-9][1-9]|u[1-9][0-9]|carry[01]|distance[0-5]|digits[23]', key))
            check(isinstance(weights, list) and len(weights) == 3 and count(weights[0]))
            check(all(type(x) in (int, float) and math.isfinite(x) for x in weights))
        check(isinstance(model['facts'], dict) and len(model['facts']) <= 810)
        for key, fact in model['facts'].items():
            check(key.isdigit() and int(key) < 810)
            check(all(count(fact[k]) for k in ('n', 'hits', 'due', 'last')))
            check(fact['hits'] <= fact['n'] and 0 <= fact['accuracy'] <= 1)
            check(0 <= fact['ms'] <= 60000 and type(fact['hold']) is bool)
            check(type(fact['stage']) is int and -1 <= fact['stage'] < 6)


def validate_event(event):
    check(event['type'] in ('answer', 'reveal'))
    for key in ('id', 'problem_id'):
        check(re.fullmatch(r'[a-f0-9-]{36}', event[key]))
    datetime.fromisoformat(event['timestamp'].replace('Z', '+00:00'))
    check(count(event['time_ms']) and event['selection'] in STRATEGIES)
    target = event.get('target_ms', 3000)
    check(count(target) and 500 <= target <= 60000)
    for key in ('correct', 'first_attempt', 'hint_used', 'adaptive', 'schedule_review'):
        check(type(event[key]) is bool)
    task = event['problem']
    validate_task(task)
    left, right = task['left'], task['right']
    expected = (left[0] + right[0] if task['id'].startswith('add')
                else sum(a * b for a, b in zip(left, right)))
    if event['type'] == 'reveal':
        check(event['answer'] is None and event['hint_used'])
    else:
        check(re.fullmatch(r'[0-9]{1,4}', event['answer']))
    check(event['correct'] == (str(expected) == event['answer']))
    check(not event['schedule_review'] or (event['correct'] and event['adaptive']))


def apply_event(state, event):
    # Imported browser totals predate attempt logging. Keep them as a baseline.
    if event['type'] == 'import':
        state.update({key: event['snapshot'][key] for key in ('stats', 'solved', 'reviews')})
        if 'fluency' in event['snapshot']:
            state['fluency'] = event['snapshot']['fluency']
        return
    task = event['problem']
    row = state['stats'].setdefault(task['id'], {'attempts': 0, 'misses': 0, 'time': 0, 'solved': 0})
    if event['first_attempt']:
        row['attempts'] += 1
        row['misses'] += int(not event['correct'])
    if event['correct']:
        row['solved'] += 1
        row['time'] += event['time_ms']
        state['solved'] += 1
        state['reviews'] = [item for item in state['reviews']
                            if any(item[k] != task[k] for k in ('id', 'left', 'right'))]
        if event['schedule_review']:
            state['reviews'].append({**task, 'due': state['solved'] + 3})
            state['reviews'] = state['reviews'][-50:]


def atomic_write(path, write):
    with tempfile.NamedTemporaryFile(dir=path.parent, delete=False) as stream:
        temp = Path(stream.name)
        try:
            write(stream)
            stream.flush()
            os.fsync(stream.fileno())
            stream.close()
            os.replace(temp, path)
        finally:
            temp.unlink(missing_ok=True)


def write_json(path, value):
    atomic_write(path, lambda file: file.write((json.dumps(value, indent=2) + '\n').encode()))


def automatic_archives(folder):
    return sorted((p for p in folder.iterdir() if AUTO_NAME.fullmatch(p.name)), reverse=True)


def prune_archives(folder):
    # Keep the newest save on each practice day, plus several recent undos.
    # Original daily ZIPs and manually named backups are never rotated.
    days = set()
    for index, path in enumerate(automatic_archives(folder)):
        day = AUTO_NAME.fullmatch(path.name)[1]
        if day not in days and len(days) < PRACTICE_DAYS:
            days.add(day)
        elif index >= RECENT_SAVES:
            path.unlink()


def matches_latest(folder, sources):
    archives = automatic_archives(folder)
    if not archives:
        return False
    try:
        with ZipFile(archives[0]) as saved:
            return all(saved.read(p.name) == p.read_bytes() for p in sources)
    except (BadZipFile, KeyError, OSError):
        return False


class Progress:
    def __init__(self, directory, backup_dir=None):
        self.lock = threading.Lock()
        self.directory = directory
        directory.mkdir(parents=True, exist_ok=True, mode=0o700)
        self.backup_dirs = [directory / 'backups']
        if backup_dir is not None:
            if backup_dir.resolve() == self.backup_dirs[0].resolve():
                raise ValueError('Choose a second backup folder outside data/backups.')
            self.backup_dirs.append(backup_dir)
        self.backup_count = 0
        self.history = directory / 'history.jsonl'
        self.snapshot = directory / 'state.json'
        self.preferences = directory / 'settings.json'
        self.config = settings(json.loads(self.preferences.read_text())) if self.preferences.exists() else DEFAULTS
        self.persisted_config = None
        self.state = {'version': 1, 'stats': {}, 'reviews': [], 'solved': 0}
        self.ids = set()
        self.observations = []
        # Replay on startup. A crash after logging but before updating the snapshot
        # must neither lose the attempt nor count it twice when the browser retries.
        if self.history.exists():
            self.replay()
        if self.snapshot.exists():
            try:
                previous = json.loads(self.snapshot.read_text())
            except json.JSONDecodeError:
                previous = {}
            if previous.get('events', 0) > len(self.ids) or previous.get('solved', 0) > self.state['solved']:
                raise RuntimeError('History is incomplete. Restore data/ from backup before continuing.')
        self.history.touch(exist_ok=True)
        self.history_size = self.history.stat().st_size
        self.flush()
        self.backup(startup=True)

    def replay(self):
        with self.history.open('rb+') as stream:
            while True:
                offset = stream.tell()
                line = stream.readline()
                if not line:
                    break
                if not line.endswith(b'\n'):
                    # A newline is the commit marker. Preserve any interrupted write.
                    shutil.copyfile(self.history, self.directory / 'interrupted.jsonl')
                    stream.truncate(offset)
                    break
                event = json.loads(line)
                if event['type'] == 'import':
                    check(not self.ids)
                    validate_snapshot(event['snapshot'])
                    self.config = settings(event['snapshot']) if not self.preferences.exists() else self.config
                else:
                    validate_event(event)
                self.remember(event)

    def remember(self, event):
        if event['id'] not in self.ids:
            # Compact first responses let the browser replay the same model
            # after a restart. The full evidence stays in history.jsonl.
            task = event.get('problem', {})
            if task.get('id') == 'mul12' and event['first_attempt']:
                index = (task['left'][0] - 1) * 90 + task['right'][0] - 10
                when = datetime.fromisoformat(event['timestamp'].replace('Z', '+00:00'))
                self.observations.append([
                    index, event['time_ms'] if event['correct'] and not event['hint_used'] else -1,
                    round(when.timestamp() * 1000), self.state['solved'], event['adaptive'],
                    event['selection'], event.get('target_ms', 3000),
                ])
            apply_event(self.state, event)
            self.ids.add(event['id'])

    def flush(self):
        self.state['events'] = len(self.ids)
        write_json(self.snapshot, self.state)
        if self.config != self.persisted_config:
            write_json(self.preferences, self.config)
            self.persisted_config = self.config

    def backup(self, startup=False):
        if not self.ids:
            return
        name = datetime.now().strftime('auto-%Y%m%d-%H%M%S-%f.zip')
        sources = (self.snapshot, self.preferences, self.history)
        successes = 0
        # Publish only verified ZIPs. A disconnected second drive must not
        # prevent saving new answers or rotating the working destination.
        with tempfile.SpooledTemporaryFile(max_size=8 * 1024 * 1024) as packed:
            ready = False

            def copy_verified(file):
                packed.seek(0)
                shutil.copyfileobj(packed, file)
                with ZipFile(file) as archive:
                    if archive.namelist() != [p.name for p in sources] or archive.testzip() is not None:
                        raise BadZipFile('Backup verification failed')

            for folder in self.backup_dirs:
                try:
                    folder.mkdir(parents=True, exist_ok=True, mode=0o700)
                    if startup and matches_latest(folder, sources):
                        successes += 1
                        continue
                    if not ready:
                        packed.seek(0)
                        packed.truncate()
                        with ZipFile(packed, 'w', ZIP_DEFLATED, compresslevel=1) as archive:
                            for source in sources:
                                archive.write(source, source.name)
                        ready = True
                    atomic_write(folder / name, copy_verified)
                    successes += 1
                    prune_archives(folder)
                except (OSError, BadZipFile) as error:
                    print(f'Backup error in {folder}: {error}', flush=True)
        self.backup_count = successes

    def load(self):
        with self.lock:
            return json.dumps({**self.state, **self.config, 'observations': self.observations}).encode()

    def sync(self, request):
        events = request.get('events', [])
        check(isinstance(events, list) and len(events) <= 100)
        for event in events:
            validate_event(event)
        config = settings(request['settings']) if 'settings' in request else None
        if 'import' in request:
            snapshot = request['import']
            validate_snapshot(snapshot)
            check(not events and config is None)
            events = [{'id': 'browser-import', 'type': 'import', 'snapshot': snapshot}]
            config = settings(snapshot)
        with self.lock:
            if 'import' in request and self.ids:
                return False
            changed = config is not None and self.config != config
            # Never rotate good backups out for a truncated or deleted log.
            with self.history.open('rb+', buffering=0) as stream:
                if stream.seek(0, os.SEEK_END) != self.history_size:
                    raise OSError('History changed outside the trainer. Check backups before continuing.')
                for event in events:
                    if event['id'] in self.ids:
                        continue
                    line = (json.dumps(event, separators=(',', ':'), allow_nan=False) + '\n').encode()
                    offset = stream.tell()
                    if stream.write(line) != len(line):
                        stream.truncate(offset)
                        raise OSError('Incomplete history write')
                    self.history_size += len(line)
                    changed = True
                    self.remember(event)
                os.fsync(stream.fileno())
            if config is not None:
                self.config = config
            self.flush()
            if changed or self.backup_count < len(self.backup_dirs):
                self.backup(startup=not changed)
            return True


class Handler(BaseHTTPRequestHandler):
    def reply(self, status, body=b'', mime='application/json'):
        self.send_response(status)
        self.send_header('Content-Type', mime)
        self.send_header('Content-Length', str(len(body)))
        self.send_header('Cache-Control', 'no-store')
        self.send_header('X-Content-Type-Options', 'nosniff')
        if self.path == '/api/progress' and status in (200, 204):
            store = self.server.progress
            if store.ids:
                self.send_header('X-Backup-Status', f'{store.backup_count}/{len(store.backup_dirs)}')
        self.end_headers()
        self.wfile.write(body)

    def local(self):
        port = self.server.server_port
        return self.headers.get('Host') in (f'localhost:{port}', f'127.0.0.1:{port}')

    def do_GET(self):
        if not self.local():
            return self.reply(403)
        path = urlsplit(self.path).path
        if path == '/api/progress':
            return self.reply(200, self.server.progress.load())
        asset = 'math.html' if path == '/' else path[1:]
        if asset not in ASSETS:
            return self.reply(404)
        mime = mimetypes.guess_type(asset)[0] or 'application/octet-stream'
        self.reply(200, (ROOT / asset).read_bytes(), mime)

    def do_POST(self):
        if not self.local() or self.headers.get('Origin') != 'http://' + self.headers['Host']:
            return self.reply(403)
        if self.path != '/api/progress':
            return self.reply(404)
        if self.headers.get_content_type() != 'application/json':
            return self.reply(415)
        try:
            length = int(self.headers.get('Content-Length', '0'))
            if not 0 < length <= 256 * 1024:
                return self.reply(413)
            data = json.loads(self.rfile.read(length))
            if not isinstance(data, dict):
                return self.reply(400)
            accepted = self.server.progress.sync(data)
        except (KeyError, ValueError, TypeError, AttributeError, OverflowError, RecursionError):
            return self.reply(400)
        except OSError as error:
            print('Save error:', error)
            return self.reply(503)
        self.reply(204 if accepted else 409)


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--port', type=int, default=8765)
    parser.add_argument('--data-dir', type=Path, default=ROOT / 'data')
    parser.add_argument('--backup-dir', type=Path, help='Additional folder for automatic ZIPs')
    args = parser.parse_args()
    if args.backup_dir is None and args.data_dir.resolve() == (ROOT / 'data').resolve():
        args.backup_dir = DEFAULT_BACKUP_DIR
    with ThreadingHTTPServer(('127.0.0.1', args.port), Handler) as server:
        server.progress = Progress(args.data_dir, args.backup_dir)
        print(f'Math trainer at http://127.0.0.1:{server.server_port}/math.html', flush=True)
        print(f'Progress in {args.data_dir.resolve()}', flush=True)
        for folder in server.progress.backup_dirs:
            print(f'Backups in {folder.resolve()}', flush=True)
        if args.data_dir.resolve() == (ROOT / 'data').resolve():
            from github_backup import start_worker
            start_worker()
        try:
            server.serve_forever()
        except KeyboardInterrupt:
            pass
