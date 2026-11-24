"""GPU reports must retain every native journey and reject interrupted execution."""
import importlib.util
import json
from pathlib import Path
import subprocess
import tempfile
import unittest

spec = importlib.util.spec_from_file_location('android_gpu', Path(__file__).resolve().parents[3] / 'infrastructure/ci/runner/android-gpu.py')
gpu = importlib.util.module_from_spec(spec)
spec.loader.exec_module(gpu)


class AndroidGpuTest(unittest.TestCase):
    def device_info(self, running=True):
        return {'Config': {'Image': gpu.IMAGE, 'Labels': {gpu.DEVICE_LABEL: 'persistent-v1'},
                           'Cmd': ['androidboot.redroid_gpu_node=/dev/dri/renderD129']},
                'State': {'Running': running}}

    def test_reuses_owned_running_container_without_recreating_it(self):
        calls = []
        def run(args, **kwargs):
            calls.append(args)
            return json.dumps([self.device_info()]) if args[1] == 'inspect' else '127.0.0.1:33555'
        self.assertEqual(gpu.persistent_device(run, '/dev/dri/renderD129'), ('127.0.0.1:33555', True))
        self.assertEqual([c[1] for c in calls], ['inspect', 'port'])

    def test_first_lease_creates_labelled_persistent_device_and_later_starts_stopped_one(self):
        calls = []
        def run(args, **kwargs):
            calls.append(args)
            if args[1] == 'inspect':
                if len(calls) == 1:
                    raise subprocess.CalledProcessError(1, args)
                return json.dumps([self.device_info(False)])
            return '127.0.0.1:33555'
        self.assertEqual(gpu.persistent_device(run, '/dev/dri/renderD129'), ('127.0.0.1:33555', False))
        create = next(c for c in calls if c[1] == 'run')
        self.assertIn('unless-stopped', create)
        self.assertIn('io.stayflow.lifecycle=keep-running-do-not-cleanup', create)
        self.assertIn(['docker', 'start', gpu.DEVICE_NAME], calls)
        self.assertFalse(any(c[1] in ('rm', 'stop', 'kill') for c in calls))

    def test_foreign_or_changed_container_is_never_adopted(self):
        for change in ('image', 'label', 'gpu'):
            info = self.device_info(False)
            if change == 'image': info['Config']['Image'] = 'unrelated'
            if change == 'label': info['Config']['Labels'] = {}
            if change == 'gpu': info['Config']['Cmd'] = []
            calls = []
            def run(args, **kwargs):
                calls.append(args)
                return json.dumps([info])
            with self.subTest(change=change), self.assertRaises(ValueError):
                gpu.persistent_device(run, '/dev/dri/renderD129')
            self.assertEqual(len(calls), 1)

    def test_non_loopback_or_ambiguous_device_ports_are_rejected(self):
        for endpoint in ('0.0.0.0:5555', '127.0.0.1:0', '127.0.0.1:70000', '127.0.0.1:5555\n[::]:5555'):
            def run(args, **kwargs):
                return json.dumps([self.device_info()]) if args[1] == 'inspect' else endpoint
            with self.subTest(endpoint=endpoint), self.assertRaises(ValueError):
                gpu.persistent_device(run, '/dev/dri/renderD129')

    def test_app_reset_only_uninstalls_the_exact_ci_package(self):
        for packages, uninstalls in [('package:com.diid.stayflow', 1), ('package:com.diid.stayflow.other', 0), ('', 0)]:
            calls = []
            def run(args, **kwargs):
                calls.append(args)
                return packages
            gpu.clear_app(run, '127.0.0.1:33555')
            self.assertEqual(len(calls), 1 + uninstalls)
            if uninstalls: self.assertEqual(calls[-1][-2:], ['uninstall', gpu.APP_ID])

    def test_maestro_wrapper_bypasses_enumeration_and_preserves_flow_arguments(self):
        with tempfile.TemporaryDirectory() as directory:
            root = Path(directory)
            maestro = root / 'fake maestro'
            maestro.write_text('#!/usr/bin/env python3\nimport json,sys\nprint(json.dumps(sys.argv[1:]))\n')
            maestro.chmod(0o700)
            wrapper = root / 'wrapper'
            gpu.maestro_wrapper(wrapper, maestro, '127.0.0.1:33555')
            output = subprocess.check_output([str(wrapper), '--device', '127.0.0.1:33555', 'test', 'flow.yaml'], text=True)
            self.assertEqual(json.loads(output), ['--host', '127.0.0.1', '--port', '33555',
                                                 '--device', '127.0.0.1:33555', 'test', 'flow.yaml'])

    def test_animation_readback_rejects_enabled_or_invalid_settings(self):
        for value, expected in [('0', True), ('0.0', True), ('1', False), ('null', False)]:
            def run(args, **kwargs):
                return value if kwargs.get('capture') else ''
            with self.subTest(value=value):
                if expected:
                    self.assertEqual(len(gpu.disable_animations(run, '127.0.0.1:5555')), 3)
                else:
                    with self.assertRaises(ValueError):
                        gpu.disable_animations(run, '127.0.0.1:5555')

    def test_missing_failed_duplicate_and_interrupted_flows_are_rejected(self):
        with tempfile.TemporaryDirectory() as directory:
            root = Path(directory)
            (root / 'vi').mkdir()
            matrix = {'results': [{'locale': 'vi', 'status': 0}], 'interrupted': False, 'passed': True}
            (root / 'matrix.json').write_text(json.dumps(matrix))
            flows = ['01-session', '02-task', '05-notifications', '06-complete-task', '07-complete-task-without-evidence', '04-settings']
            good = [{'flow': flow, 'status': 0} for flow in flows]
            for results, interrupted, expected in [
                (good, False, True), (good[:-1], False, False),
                (good + good[:1], False, False), (good, True, False),
                ([{'flow': flow, 'status': 1 if index == 2 else 0} for index, flow in enumerate(flows)], False, False),
            ]:
                with self.subTest(results=results, interrupted=interrupted):
                    (root / 'vi/summary.json').write_text(json.dumps({'results': results, 'interrupted': interrupted}))
                    self.assertEqual(gpu.valid_matrix(root), expected)


if __name__ == '__main__':
    unittest.main()
