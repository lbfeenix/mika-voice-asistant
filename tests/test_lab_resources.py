"""Check optional lab safeguards without loading any speech models."""

import os
import json
from pathlib import Path
import subprocess
import sys
import tempfile
import threading
import time
import unittest
from unittest.mock import MagicMock, patch

from scripts import lab_resources


class LabResourceTests(unittest.TestCase):
    @unittest.skipUnless(os.name == "nt", "Windows affinity and priority")
    def test_half_cpu_budget_is_inherited_without_expanding_affinity(self):
        code = '''
import ctypes, json, os, subprocess, sys
from scripts.downloaded_vocal_reaction_lab import processor_budget
from scripts.lab_resources import limit_resources, child_flags
available, budget = processor_budget()
limit_resources(budget)
probe = """
import ctypes, json, os
kernel = ctypes.WinDLL('kernel32', use_last_error=True)
kernel.GetCurrentProcess.restype = ctypes.c_void_p
kernel.GetProcessAffinityMask.argtypes = [ctypes.c_void_p, ctypes.POINTER(ctypes.c_size_t), ctypes.POINTER(ctypes.c_size_t)]
kernel.GetPriorityClass.argtypes = [ctypes.c_void_p]
mask, system = ctypes.c_size_t(), ctypes.c_size_t()
assert kernel.GetProcessAffinityMask(kernel.GetCurrentProcess(), ctypes.byref(mask), ctypes.byref(system))
print(json.dumps([mask.value.bit_count(), kernel.GetPriorityClass(kernel.GetCurrentProcess()), os.environ['OMP_NUM_THREADS']]))
"""
child = subprocess.run([sys.executable, '-c', probe], capture_output=True, text=True,
                       creationflags=child_flags(), check=True)
count, priority, threads = json.loads(child.stdout)
assert count == budget and count <= available // 2
assert priority == 0x4000 and int(threads) == budget
'''
        result = subprocess.run(
            [sys.executable, "-c", code],
            cwd=Path(__file__).resolve().parents[1],
            capture_output=True,
            text=True,
            timeout=15,
        )
        self.assertEqual(result.returncode, 0, result.stderr)

    @unittest.skipUnless(os.name == "nt", "Windows process tree cleanup")
    def test_real_cancellation_stops_a_child_and_grandchild(self):
        import ctypes

        root = Path(__file__).resolve().parents[1] / "test-output"
        root.mkdir(exist_ok=True)
        with tempfile.TemporaryDirectory(dir=root) as temporary:
            path = Path(temporary) / "pids.json"
            cancelled = threading.Event()
            code = """
import json, os, pathlib, subprocess, sys, time
child = subprocess.Popen([sys.executable, '-c', 'import time; time.sleep(15)'], creationflags=0x08004000)
pathlib.Path(sys.argv[1]).write_text(json.dumps([os.getpid(), child.pid]))
time.sleep(15)
"""

            def stop_when_started():
                deadline = time.monotonic() + 5
                while not path.exists() and time.monotonic() < deadline:
                    time.sleep(0.01)
                cancelled.set()

            watcher = threading.Thread(target=stop_when_started)
            watcher.start()
            started = time.monotonic()
            with self.assertRaises(InterruptedError):
                lab_resources.run_bounded(
                    [sys.executable, "-c", code, str(path)],
                    timeout=10,
                    cancel_event=cancelled,
                    stdout=subprocess.DEVNULL,
                    stderr=subprocess.DEVNULL,
                )
            self.assertLess(
                time.monotonic() - started,
                6,
                "Cancellation must not wait for the worker to finish naturally",
            )
            watcher.join(timeout=5)
            kernel = ctypes.WinDLL("kernel32", use_last_error=True)
            kernel.OpenProcess.argtypes = [ctypes.c_ulong, ctypes.c_int, ctypes.c_ulong]
            kernel.OpenProcess.restype = ctypes.c_void_p
            kernel.GetExitCodeProcess.argtypes = [ctypes.c_void_p, ctypes.POINTER(ctypes.c_ulong)]
            kernel.CloseHandle.argtypes = [ctypes.c_void_p]
            for pid in json.loads(path.read_text()):
                handle = kernel.OpenProcess(0x1000, False, pid)
                if handle:
                    try:
                        code = ctypes.c_ulong()
                        self.assertTrue(kernel.GetExitCodeProcess(handle, ctypes.byref(code)))
                        self.assertNotEqual(
                            code.value, 259, "Cancelled descendants must not remain active"
                        )
                    finally:
                        kernel.CloseHandle(handle)

    @unittest.skipUnless(os.name == "nt", "Windows process tree cleanup")
    def test_cancellation_stops_owned_tree(self):
        process = MagicMock(pid=12345)
        process.poll.return_value = None
        process.__enter__.return_value = process
        cancelled = MagicMock()
        cancelled.is_set.return_value = True
        with (
            patch.object(lab_resources, "available_memory_mb", return_value=9000),
            patch.object(lab_resources.subprocess, "Popen", return_value=process),
            patch.object(lab_resources, "ProcessTree") as tree,
        ):
            with self.assertRaises(InterruptedError):
                lab_resources.run_bounded(["unused"], timeout=10, cancel_event=cancelled)
            tree.assert_called_once_with(process)
            tree.return_value.terminate.assert_called_once()
            tree.return_value.close.assert_called_once()

    def test_low_memory_prevents_start(self):
        with (
            patch.object(lab_resources, "available_memory_mb", return_value=100),
            patch.object(lab_resources.subprocess, "Popen") as start,
        ):
            with self.assertRaisesRegex(RuntimeError, "Insufficient"):
                lab_resources.run_bounded(["unused"], timeout=1)
            start.assert_not_called()

    @unittest.skipUnless(os.name == "nt", "Windows process tree cleanup")
    def test_memory_drop_stops_owned_tree(self):
        process = MagicMock(pid=12345)
        process.poll.return_value = None
        process.__enter__.return_value = process
        with (
            patch.object(lab_resources, "available_memory_mb", side_effect=[9000, 100]),
            patch.object(lab_resources.subprocess, "Popen", return_value=process),
            patch.object(lab_resources, "ProcessTree") as tree,
        ):
            with self.assertRaisesRegex(RuntimeError, "reserve"):
                lab_resources.run_bounded(["unused"], timeout=10)
            tree.assert_called_once_with(process)
            tree.return_value.terminate.assert_called_once()
            tree.return_value.close.assert_called_once()

    @unittest.skipUnless(os.name == "nt", "Windows process tree cleanup")
    def test_timeout_stops_owned_tree(self):
        process = MagicMock(pid=12345)
        process.poll.return_value = None
        process.__enter__.return_value = process
        with (
            patch.object(lab_resources, "available_memory_mb", return_value=9000),
            patch.object(lab_resources.subprocess, "Popen", return_value=process),
            patch.object(lab_resources.time, "monotonic", side_effect=[0, 20]),
            patch.object(lab_resources, "ProcessTree") as tree,
        ):
            with self.assertRaises(subprocess.TimeoutExpired):
                lab_resources.run_bounded(["unused"], timeout=10)
            tree.assert_called_once_with(process)
            tree.return_value.terminate.assert_called_once()
            tree.return_value.close.assert_called_once()

    @unittest.skipUnless(os.name == "nt", "Windows affinity and priority")
    def test_real_child_inherits_affinity(self):
        code = '''
import ctypes
import subprocess
import sys
from scripts.lab_resources import limit_resources, child_flags
limit_resources()
probe = """
import ctypes
import os
kernel = ctypes.WinDLL('kernel32', use_last_error=True)
kernel.GetCurrentProcess.restype = ctypes.c_void_p
kernel.GetProcessAffinityMask.argtypes = [ctypes.c_void_p, ctypes.POINTER(ctypes.c_size_t), ctypes.POINTER(ctypes.c_size_t)]
kernel.GetPriorityClass.argtypes = [ctypes.c_void_p]
mask, system = ctypes.c_size_t(), ctypes.c_size_t()
assert kernel.GetProcessAffinityMask(kernel.GetCurrentProcess(), ctypes.byref(mask), ctypes.byref(system))
assert mask.value.bit_count() == 1
assert kernel.GetPriorityClass(kernel.GetCurrentProcess()) == 0x4000
assert os.environ['OMP_NUM_THREADS'] == '1'
print('inherited')
"""
result = subprocess.run([sys.executable, '-c', probe], capture_output=True, text=True,
                        creationflags=child_flags(), check=True)
assert result.stdout.strip() == 'inherited'
'''
        result = subprocess.run(
            [sys.executable, "-c", code],
            cwd=Path(__file__).resolve().parents[1],
            capture_output=True,
            text=True,
            timeout=15,
        )
        self.assertEqual(result.returncode, 0, result.stderr)


if __name__ == "__main__":
    unittest.main()
