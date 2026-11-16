"""Keep optional model experiments responsive by limiting their process tree."""

import os
import subprocess
import time


class ProcessTree:
    """Own all Windows descendants through a kill-on-close Job Object."""

    def __init__(self, process):
        self.process = process
        self.handle = None
        if os.name != "nt":
            return
        import ctypes
        from ctypes import wintypes

        class BasicLimits(ctypes.Structure):
            _fields_ = [
                ("process_time", ctypes.c_longlong),
                ("job_time", ctypes.c_longlong),
                ("flags", wintypes.DWORD),
                ("minimum_working_set", ctypes.c_size_t),
                ("maximum_working_set", ctypes.c_size_t),
                ("active_processes", wintypes.DWORD),
                ("affinity", ctypes.c_size_t),
                ("priority", wintypes.DWORD),
                ("scheduling", wintypes.DWORD),
            ]

        class ExtendedLimits(ctypes.Structure):
            _fields_ = [
                ("basic", BasicLimits),
                ("io_counters", ctypes.c_ulonglong * 6),
                ("process_memory", ctypes.c_size_t),
                ("job_memory", ctypes.c_size_t),
                ("peak_process_memory", ctypes.c_size_t),
                ("peak_job_memory", ctypes.c_size_t),
            ]

        self.kernel = ctypes.WinDLL("kernel32", use_last_error=True)
        self.kernel.CreateJobObjectW.argtypes = [ctypes.c_void_p, wintypes.LPCWSTR]
        self.kernel.CreateJobObjectW.restype = wintypes.HANDLE
        self.kernel.SetInformationJobObject.argtypes = [
            wintypes.HANDLE,
            ctypes.c_int,
            ctypes.c_void_p,
            wintypes.DWORD,
        ]
        self.kernel.AssignProcessToJobObject.argtypes = [wintypes.HANDLE, wintypes.HANDLE]
        self.kernel.TerminateJobObject.argtypes = [wintypes.HANDLE, wintypes.UINT]
        self.kernel.CloseHandle.argtypes = [wintypes.HANDLE]
        self.handle = self.kernel.CreateJobObjectW(None, None)
        if not self.handle:
            raise ctypes.WinError(ctypes.get_last_error())
        limits = ExtendedLimits()
        limits.basic.flags = 0x00002000  # JOB_OBJECT_LIMIT_KILL_ON_JOB_CLOSE
        if not self.kernel.SetInformationJobObject(
            self.handle, 9, ctypes.byref(limits), ctypes.sizeof(limits)
        ) or not self.kernel.AssignProcessToJobObject(self.handle, int(process._handle)):
            error = ctypes.WinError(ctypes.get_last_error())
            self.close()
            raise error

    def terminate(self):
        if os.name == "nt":
            if not self.kernel.TerminateJobObject(self.handle, 1):
                import ctypes

                raise ctypes.WinError(ctypes.get_last_error())
        else:
            import signal

            try:
                os.killpg(self.process.pid, signal.SIGKILL)
            except ProcessLookupError:
                pass

    def close(self):
        if os.name == "nt" and self.handle:
            self.kernel.CloseHandle(self.handle)
            self.handle = None


def available_memory_mb():
    """Read available physical memory without importing numerical libraries."""
    if os.name != "nt":
        return None
    import ctypes

    class MemoryStatus(ctypes.Structure):
        _fields_ = [
            ("length", ctypes.c_ulong),
            ("load", ctypes.c_ulong),
            *[
                (name, ctypes.c_ulonglong)
                for name in (
                    "total",
                    "available",
                    "page_total",
                    "page_available",
                    "virtual_total",
                    "virtual_available",
                    "extended",
                )
            ],
        ]

    status = MemoryStatus()
    status.length = ctypes.sizeof(status)
    if not ctypes.windll.kernel32.GlobalMemoryStatusEx(ctypes.byref(status)):
        raise ctypes.WinError()
    return status.available / (1024 * 1024)


def limit_resources(logical_processors=1):
    """Apply limits before importing numerical libraries or starting children."""
    if type(logical_processors) is not int or logical_processors < 1:
        raise ValueError("The logical processor limit must be a positive integer.")
    for name in (
        "OMP_NUM_THREADS",
        "MKL_NUM_THREADS",
        "OPENBLAS_NUM_THREADS",
        "NUMEXPR_NUM_THREADS",
        "RAYON_NUM_THREADS",
        "UV_CONCURRENT_INSTALLS",
        "UV_CONCURRENT_BUILDS",
    ):
        os.environ[name] = str(logical_processors)
    os.environ["TOKENIZERS_PARALLELISM"] = "false"
    os.environ["UV_CONCURRENT_DOWNLOADS"] = "2"
    if os.name == "nt":
        import ctypes
        from ctypes import wintypes

        kernel = ctypes.WinDLL("kernel32", use_last_error=True)
        kernel.GetCurrentProcess.restype = wintypes.HANDLE
        kernel.GetProcessAffinityMask.argtypes = [
            wintypes.HANDLE,
            ctypes.POINTER(ctypes.c_size_t),
            ctypes.POINTER(ctypes.c_size_t),
        ]
        kernel.SetProcessAffinityMask.argtypes = [wintypes.HANDLE, ctypes.c_size_t]
        kernel.SetPriorityClass.argtypes = [wintypes.HANDLE, wintypes.DWORD]
        handle = kernel.GetCurrentProcess()
        process_mask, system_mask = ctypes.c_size_t(), ctypes.c_size_t()
        if not kernel.GetProcessAffinityMask(
            handle, ctypes.byref(process_mask), ctypes.byref(system_mask)
        ):
            raise ctypes.WinError(ctypes.get_last_error())
        # Select only allowed processors; Windows children inherit this affinity.
        remaining, mask = process_mask.value, 0
        for _ in range(min(logical_processors, remaining.bit_count())):
            bit = remaining & -remaining
            mask |= bit
            remaining &= ~bit
        if not kernel.SetProcessAffinityMask(handle, mask):
            raise ctypes.WinError(ctypes.get_last_error())
        if not kernel.SetPriorityClass(handle, 0x00004000):  # BELOW_NORMAL_PRIORITY_CLASS
            raise ctypes.WinError(ctypes.get_last_error())
    elif hasattr(os, "sched_getaffinity"):
        os.sched_setaffinity(0, set(sorted(os.sched_getaffinity(0))[:logical_processors]))
        os.nice(10)


def child_flags():
    """Preserve low priority and avoid extra console windows on Windows."""
    return 0x08004000 if os.name == "nt" else 0


def run_bounded(
    command, timeout, min_available_memory_mb=3072, cancel_event=None, on_poll=None, **kwargs
):
    """Stop the owned process tree when cancelled or timed out."""
    available = available_memory_mb()
    if available is not None and available < min_available_memory_mb:
        raise RuntimeError("Insufficient available RAM to start the experiment safely.")
    if os.name != "nt":
        kwargs.setdefault("start_new_session", True)
    with subprocess.Popen(command, creationflags=child_flags(), **kwargs) as process:
        tree = None
        try:
            tree = ProcessTree(process)
            started = time.monotonic()
            while process.poll() is None:
                if cancel_event is not None and cancel_event.is_set():
                    raise InterruptedError("Background preparation was cancelled.")
                if time.monotonic() - started > timeout:
                    raise subprocess.TimeoutExpired(command, timeout)
                available = available_memory_mb()
                if available is not None and available < min_available_memory_mb:
                    raise RuntimeError(
                        "Available RAM fell below the experiment safety reserve; stopped the process tree."
                    )
                if on_poll is not None:
                    on_poll()
                try:
                    process.wait(timeout=2)
                except subprocess.TimeoutExpired:
                    pass
        except BaseException:
            if tree is not None:
                tree.terminate()
            elif process.poll() is None:
                process.kill()
            raise
        finally:
            if tree is not None:
                tree.close()
        if process.returncode:
            raise subprocess.CalledProcessError(process.returncode, command)
