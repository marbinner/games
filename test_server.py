import json
from pathlib import Path
import tempfile
import unittest
from unittest.mock import patch
from uuid import uuid4
from zipfile import ZipFile

from server import Progress, automatic_archives, prune_archives


def event(**changes):
    return {
        'id': str(uuid4()), 'problem_id': str(uuid4()), 'type': 'answer',
        'timestamp': '2026-12-21T12:34:00.000Z',
        'problem': {'id': 'mul12', 'left': [7], 'right': [48]},
        'answer': '336', 'correct': True, 'first_attempt': True, 'time_ms': 1800,
        'hint_used': False, 'adaptive': True, 'selection': 'random', 'schedule_review': False,
        **changes,
    }


class ProgressTest(unittest.TestCase):
    def setUp(self):
        folder = tempfile.TemporaryDirectory()
        self.addCleanup(folder.cleanup)
        self.path = Path(folder.name)
        self.store = Progress(self.path)

    def test_replay_and_retry(self):
        miss = event(answer='326', correct=False, time_ms=1200)
        correction = event(first_attempt=False, problem_id=miss['problem_id'], schedule_review=True)
        batch = {'events': [miss, correction], 'settings': {'enabled': ['mul12'], 'adaptive': True}}
        self.store.sync(batch)
        self.store.snapshot.unlink()
        replayed = Progress(self.path)
        replayed.sync(batch)
        self.assertEqual(len(replayed.history.read_text().splitlines()), 2)
        saved = json.loads(replayed.load())
        self.assertEqual(saved['enabled'], ['mul12'])
        self.assertEqual(saved['stats']['mul12'], {'attempts': 1, 'misses': 1, 'solved': 1, 'time': 1800})
        self.assertEqual(saved['reviews'], [{**miss['problem'], 'due': 4}])

    def test_import_and_backup(self):
        legacy = {'enabled': ['add22'], 'adaptive': False, 'stats': {
            'add22': {'attempts': 9, 'misses': 2, 'solved': 9, 'time': 29300.5}},
            'reviews': [], 'solved': 9}
        self.assertTrue(self.store.sync({'import': legacy}))
        self.assertFalse(self.store.sync({'import': legacy}))
        self.store.sync({'events': [event()]})
        dest = self.path / 'restored'
        with ZipFile(automatic_archives(self.path / 'backups')[0]) as backup:
            backup.extractall(dest)
        restored = json.loads(Progress(dest).load())
        self.assertEqual(restored, json.loads(self.store.load()))
        self.assertEqual(restored['solved'], 10)
        self.assertEqual(restored['stats']['add22'], legacy['stats']['add22'])

    def test_multiple_generations_and_independent_restore(self):
        folders = [self.path / 'backups', self.path / 'mirror']
        store = Progress(self.path, folders[1])
        for _ in range(7):
            store.sync({'events': [event()]})
        restarted = Progress(self.path, folders[1])
        self.assertEqual(restarted.backup_count, 2)
        for folder in folders:
            versions = automatic_archives(folder)
            self.assertEqual(len(versions), 5)
            for i, version in enumerate(versions):
                with tempfile.TemporaryDirectory() as dest, ZipFile(version) as archive:
                    self.assertIsNone(archive.testzip())
                    archive.extractall(dest)
                    restored = Progress(Path(dest))
                    self.assertEqual(restored.state['solved'], 7 - i)
        # A missing history must not replace our last good backup.
        restarted.history.unlink()
        with self.assertRaises(OSError):
            restarted.sync({'events': [event()]})
        self.assertEqual(versions, automatic_archives(folders[1]))

    def test_rotation_keeps_daily_and_manual_archives(self):
        for day in range(1, 32):
            for hour in range(6):
                (self.path / f'auto-202601{day:02d}-{hour:02d}0000-000000.zip').touch()
        manual = self.path / 'manual-keep.zip'
        manual.touch()
        prune_archives(self.path)
        kept = automatic_archives(self.path)
        self.assertEqual(len(kept), 34)  # Five today, one on 29 previous days.
        self.assertEqual(kept[-1].name, 'auto-20260102-050000-000000.zip')
        self.assertTrue(manual.exists())

    def test_unavailable_second_folder_and_recovery(self):
        mirror = self.path / 'mirror'
        mirror.touch()
        store = Progress(self.path, mirror)
        with patch('builtins.print'):
            store.sync({'events': [event()]})
        self.assertEqual(store.backup_count, 1)
        self.assertEqual(len(automatic_archives(self.path / 'backups')), 1)
        mirror.unlink()
        store.sync({'events': [event()]})
        self.assertEqual(store.backup_count, 2)
        latest = automatic_archives(mirror)[0]
        latest.write_bytes(b'bad zip')
        restored = Progress(self.path, mirror)
        self.assertEqual(restored.backup_count, 2)
        with ZipFile(automatic_archives(mirror)[0]) as backup:
            self.assertEqual(json.loads(backup.read('state.json'))['solved'], 2)

    def test_reveal_and_dot_product(self):
        task = {'id': 'dot12', 'left': [9, 9], 'right': [99, 99]}
        hint = event(problem=task, type='reveal', answer=None, correct=False, hint_used=True)
        answer = event(problem=task, problem_id=hint['problem_id'], answer='1782',
                       hint_used=True, first_attempt=False)
        self.store.sync({'events': [hint, answer]})
        self.assertEqual(self.store.state['stats']['dot12']['misses'], 1)
        self.assertEqual(self.store.state['solved'], 1)

    def test_invalid_batch_leaves_history_intact(self):
        for bad in [event(answer='337'), event(time_ms=-1), event(problem={**event()['problem'], 'right': [3]})]:
            with self.assertRaises(ValueError):
                self.store.sync({'events': [event(), bad]})
        self.assertEqual(self.store.history.read_bytes(), b'')

    def test_training_replay_uses_only_first_responses(self):
        reveal = event(type='reveal', answer=None, correct=False, hint_used=True,
                       selection='assessment', target_ms=4500)
        correction = event(problem_id=reveal['problem_id'], first_attempt=False, hint_used=True)
        batch = {'settings': {'enabled': ['mul12'], 'adaptive': True, 'targetMs': 4500},
                 'events': [reveal, correction, event(selection='weakness'),
                            event(selection='explore'), event(selection='speed')]}
        self.store.sync(batch)
        self.store.sync(batch)
        data = json.loads(Progress(self.path).load())
        self.assertEqual(data['targetMs'], 4500)
        self.assertEqual(len(data['observations']), 4)
        index, ms, _, solved, adaptive, strategy, goal = data['observations'][0]
        self.assertEqual((index, ms, solved, adaptive, strategy, goal),
                         (578, -1, 0, True, 'assessment', 4500))
        self.assertEqual(data['observations'][1][1], 1800)
        self.assertEqual(data['observations'][1][3], 1)

    def test_model_import_and_old_target_default(self):
        model = {'version': 1, 'turns': 1, 'lastReview': -4, 'lastReviewAt': 0,
                 'weights': {'base': [1, 0.1, 0.2]}, 'facts': {}, 'tests': [3200]}
        snapshot = {'enabled': ['mul12'], 'adaptive': True, 'stats': {}, 'reviews': [],
                    'solved': 0, 'targetMs': 4000, 'fluency': model}
        self.assertTrue(self.store.sync({'import': snapshot}))
        self.store.sync({'events': [event()]})
        restored = json.loads(Progress(self.path).load())
        self.assertEqual(restored['fluency'], model)
        self.assertEqual(restored['targetMs'], 4000)
        self.assertEqual(restored['observations'][0][-1], 3000)

    def test_incomplete_last_write(self):
        self.store.sync({'events': [event()]})
        with self.store.history.open('ab') as stream:
            stream.write(b'{"type":"an')
        restarted = Progress(self.path)
        self.assertEqual(restarted.state['solved'], 1)
        self.assertTrue((self.path / 'interrupted.jsonl').is_file())
        restarted.history.write_bytes(b'')
        with self.assertRaises(RuntimeError):
            Progress(self.path)
