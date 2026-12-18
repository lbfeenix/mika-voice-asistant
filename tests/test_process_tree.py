"""Verify crash cleanup with real Windows processes without loading GPU models."""

import ctypes
import json
import os
from pathlib import Path
import subprocess
import sys
import unittest
from unittest.mock import patch

from mika.process_tree import close_owned_process_tree, start_owned_process


ROOT = Path(__file__).resolve().parents[1]
WORKER = """
import json, os, subprocess, sys, time
child = subprocess.Popen([sys.executable, '-c', 'import time; time.sleep(60)'],
                         creationflags=0x08000000)
print(json.dumps([os.getpid(), child.pid]), flush=True)
for line in sys.stdin:
    if line.strip() == 'exit':
        break
    time.sleep(60)
"""


@unittest.skipUnless(os.name == "nt", "Windows job ownership")
class ProcessTreeTests(unittest.TestCase):
    def setUp(self):
        from ctypes import wintypes

        self.kernel = ctypes.WinDLL("kernel32", use_last_error=True)
        self.kernel.OpenProcess.argtypes = [wintypes.DWORD, wintypes.BOOL, wintypes.DWORD]
        self.kernel.OpenProcess.restype = wintypes.HANDLE
        self.kernel.WaitForSingleObject.argtypes = [wintypes.HANDLE, wintypes.DWORD]
        self.kernel.CloseHandle.argtypes = [wintypes.HANDLE]

    def track(self, pid):
        handle = self.kernel.OpenProcess(0x00100000, False, pid)  # SYNCHRONIZE
        self.assertTrue(handle, f"Process {pid} must be running before cleanup")
        self.addCleanup(self.kernel.CloseHandle, handle)
        return handle

    def dispose(self, process):
        close_owned_process_tree(process)
        if process.poll() is None:
            process.kill()
        process.wait(timeout=10)
        for stream in (process.stdin, process.stdout, process.stderr):
            if stream is not None:
                stream.close()

    def test_forced_owner_exit_stops_worker_and_grandchild(self):
        owner_code = """
import sys
from mika.process_tree import start_owned_process
process = start_owned_process([sys.executable, '-u', '-c', sys.argv[1]],
    stdin=-1, stdout=-1, creationflags=0x08000000)
print(process.stdout.readline().decode().strip(), flush=True)
sys.stdin.readline()
"""
        owner = subprocess.Popen(
            [sys.executable, "-u", "-c", owner_code, WORKER],
            cwd=ROOT,
            stdin=subprocess.PIPE,
            stdout=subprocess.PIPE,
            stderr=subprocess.PIPE,
            creationflags=subprocess.CREATE_NO_WINDOW,
        )
        self.addCleanup(self.dispose, owner)
        unrelated = subprocess.Popen(
            [sys.executable, "-c", "import time; time.sleep(60)"],
            creationflags=subprocess.CREATE_NO_WINDOW,
        )
        self.addCleanup(self.dispose, unrelated)
        handles = [self.track(pid) for pid in json.loads(owner.stdout.readline())]
        owner.kill()  # No finally blocks, EOF handling or atexit callbacks in the owner.
        owner.wait(timeout=10)
        for handle in handles:
            self.assertEqual(self.kernel.WaitForSingleObject(handle, 5000), 0)
        self.assertIsNone(unrelated.poll(), "Other applications must remain running")

    def test_close_removes_descendants_after_initial_worker_exits(self):
        process = start_owned_process(
            [sys.executable, "-u", "-c", WORKER],
            stdin=subprocess.PIPE,
            stdout=subprocess.PIPE,
            creationflags=subprocess.CREATE_NO_WINDOW,
        )
        self.addCleanup(self.dispose, process)
        worker_pid, child_pid = json.loads(process.stdout.readline())
        child = self.track(child_pid)
        process.stdin.write(b"exit\n")
        process.stdin.flush()
        process.wait(timeout=10)
        self.assertEqual(self.kernel.WaitForSingleObject(child, 0), 258)
        self.assertTrue(close_owned_process_tree(process))
        self.assertEqual(self.kernel.WaitForSingleObject(child, 5000), 0)
        self.assertTrue(close_owned_process_tree(process))

    def test_protection_failure_kills_suspended_worker(self):
        original_popen = subprocess.Popen
        captured = []

        def spawn(*args, **kwargs):
            process = original_popen(*args, **kwargs)
            captured.append(process)
            self.addCleanup(self.dispose, process)
            return process

        with (
            patch("mika.process_tree.subprocess.Popen", side_effect=spawn),
            patch("mika.process_tree.ProcessTree", side_effect=OSError("Job assignment failed")),
        ):
            with self.assertRaisesRegex(OSError, "Job assignment failed"):
                start_owned_process(
                    [sys.executable, "-c", "raise RuntimeError('Worker must never run')"],
                    stdout=subprocess.PIPE,
                    creationflags=subprocess.CREATE_NO_WINDOW,
                )
        self.assertIsNotNone(captured[0].poll())
        self.assertTrue(captured[0].stdout.closed)


if __name__ == "__main__":
    unittest.main()
