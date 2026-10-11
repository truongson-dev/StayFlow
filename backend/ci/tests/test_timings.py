"""Timings control work placement, never the selected test inventory."""
import json
import os
from pathlib import Path
import sys
import tempfile
import unittest
from unittest.mock import patch

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from timings import bounded_count, collect, read_weights
from test import shards


class TimingTests(unittest.TestCase):
    def test_balance_unknown_tests_and_corrupt_history(self):
        with tempfile.TemporaryDirectory() as directory:
            path = Path(directory) / 'timings.json'
            path.write_text(json.dumps({'a': 90, 'b': 60, 'c': 30}))
            with patch.dict(os.environ, {'BE_TEST_TIMINGS': str(path)}):
                groups = shards(Path(directory), 2, ['a', 'b', 'c', 'new'])
                self.assertEqual(groups, [['a', 'new'], ['b', 'c']])
                path.write_text('broken json')
                self.assertEqual(sorted(x for g in shards(Path(directory), 2, ['a', 'b', 'new']) for x in g), ['a', 'b', 'new'])

    def test_collect_observed_xml_and_validate_limits(self):
        with tempfile.TemporaryDirectory() as directory:
            root = Path(directory)
            (root / 'TEST-example.xml').write_text('<testsuite name="example.Test" time="2.5"/>')
            path = root / 'cache/timings.json'
            collect(root, path)
            self.assertEqual(read_weights(path), {'example.Test': 2.5})
            path.write_text('{"bad": -1, "infinite": 1e999, "wrong": "hello"}')
            self.assertEqual(read_weights(path), {})
            self.assertEqual(bounded_count(None, 3), 3)
            for value in ['0', '17', 'bad']:
                with self.assertRaises(ValueError):
                    bounded_count(value, 3)
