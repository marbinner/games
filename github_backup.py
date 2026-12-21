"""Opt-in encrypted snapshots for a separate GitHub branch."""
import argparse
import json
import os
from pathlib import Path
import re
import secrets
import subprocess
import tempfile
import threading
import time
from zipfile import ZipFile

ROOT = Path(__file__).resolve().parent
CONFIG = ROOT / '.git' / 'math-backup.json'
KEY = Path.home() / '.config' / 'math-trainer' / 'recovery-key.txt'
BRANCH = 'progress-backups'
FILENAME = 'math-progress.zip.gpg'
INTERVAL = 30 * 60


def git(*args, data=None):
    result = subprocess.run(
        ['git', *args], cwd=ROOT, input=data, stdout=subprocess.PIPE, check=True, timeout=60,
        env={**os.environ, 'GIT_TERMINAL_PROMPT': '0',
             'GIT_SSH_COMMAND': 'ssh -oBatchMode=yes -oStrictHostKeyChecking=yes -oConnectTimeout=10'})
    return result.stdout.decode().strip()


def encrypt(source):
    # Never pass the recovery secret in an argument or environment variable.
    secret = KEY.read_bytes()
    if len(secret.strip()) < 32 or KEY.stat().st_mode & 0o077:
        raise RuntimeError('Check recovery key and file permissions (0600).')
    with ZipFile(source) as archive:
        if set(archive.namelist()) != {'history.jsonl', 'state.json', 'settings.json'} or archive.testzip():
            raise RuntimeError('Invalid backup ZIP.')
    with tempfile.TemporaryDirectory() as tmp:
        ciphertext = Path(tmp) / FILENAME
        command = ['gpg', '--no-options', '--homedir', tmp, '--batch', '--no-tty',
                   '--pinentry-mode', 'loopback', '--no-symkey-cache', '--passphrase-fd', '0']
        subprocess.run([*command, '--cipher-algo', 'AES256', '--compress-algo', 'none',
                        '--output', ciphertext, '--symmetric', source],
                       input=secret, check=True, timeout=60)
        check = subprocess.run([*command, '--decrypt', ciphertext], input=secret,
                               check=True, stdout=subprocess.PIPE, timeout=60)
        if check.stdout != source.read_bytes():
            raise RuntimeError('Encrypted backup failed verification.')
        return ciphertext.read_bytes()


def configure():
    if CONFIG.exists():
        raise RuntimeError('Backups already enabled. Run without --enable to back up now.')
    remote = git('remote', 'get-url', '--push', 'origin')
    if not re.fullmatch(r'git@github\.com:[\w.-]+/[\w.-]+', remote):
        raise RuntimeError('Expected a GitHub SSH remote named origin.')
    if git('ls-remote', remote, 'refs/heads/' + BRANCH):
        raise RuntimeError('This repository already has backups. Preserve the existing recovery key.')
    KEY.parent.mkdir(parents=True, exist_ok=True, mode=0o700)
    with open(KEY, 'x', opener=lambda path, flags: os.open(path, flags, 0o600)) as key:
        key.write(secrets.token_urlsafe(32) + '\n')
        key.flush()
        os.fsync(key.fileno())
    CONFIG.write_text(json.dumps({'remote': remote}))
    print(f'Save {KEY} separately. You need it to recover the encrypted ZIP.')


def upload():
    config = json.loads(CONFIG.read_text())
    source = max((ROOT / 'data' / 'backups').glob('auto-*.zip'), default=None)
    if source is None or config.get('last') == source.name:
        return
    remote = git('remote', 'get-url', '--push', 'origin')
    if remote != config['remote']:
        raise RuntimeError('origin changed. Remote backup paused.')
    encrypted = encrypt(source)
    # Build a single-file tree without touching the checkout or staging area.
    blob = git('hash-object', '-w', '--stdin', data=encrypted)
    tree = git('mktree', data=f'100644 blob {blob}\t{FILENAME}\n'.encode())
    ref = 'refs/heads/' + BRANCH
    parent = []
    if git('ls-remote', remote, ref):
        git('fetch', '--no-tags', '--no-write-fetch-head', remote,
            f'{ref}:refs/remotes/origin/{BRANCH}')
        parent = ['-p', git('rev-parse', f'refs/remotes/origin/{BRANCH}')]
    commit = git('commit-tree', tree, *parent, '-m', 'Back up encrypted math progress')
    git('push', remote, f'{commit}:{ref}')
    git('update-ref', f'refs/remotes/origin/{BRANCH}', commit)
    config.update(last=source.name, commit=commit)
    temp = CONFIG.with_suffix('.tmp')
    temp.write_text(json.dumps(config))
    temp.replace(CONFIG)
    print(f'Encrypted backup uploaded to {BRANCH} at {commit[:10]}', flush=True)


def start_worker():
    if not CONFIG.is_file():
        return

    def worker():
        while True:
            try:
                upload()
            except Exception as error:
                print(f'GitHub backup failed. Retrying in 5 minutes. {error}', flush=True)
                time.sleep(300)
            else:
                time.sleep(INTERVAL)

    threading.Thread(target=worker, name='github-backup', daemon=True).start()


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--enable', action='store_true', help='Configure GitHub and create a local recovery key')
    if parser.parse_args().enable:
        configure()
    upload()
