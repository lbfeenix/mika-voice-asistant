"""Low-frequency native Windows GPU/CPU sampling without a helper process."""

import ctypes
from ctypes import wintypes
import os
from pathlib import Path
import re


class WindowsResources:
    def __init__(self, ignored):
        self.ignored = {name.lower() for name in ignored}
        self.query = None
        self.counter = None
        self.previous_cpu = None
        self.nvml = None
        self.initialized = False

    def _init(self):
        self.kernel = ctypes.WinDLL("kernel32", use_last_error=True)
        self.kernel.CreateToolhelp32Snapshot.argtypes = [wintypes.DWORD, wintypes.DWORD]
        self.kernel.CreateToolhelp32Snapshot.restype = wintypes.HANDLE
        self.kernel.CloseHandle.argtypes = [wintypes.HANDLE]
        self.pdh = ctypes.WinDLL("pdh")
        self.pdh.PdhOpenQueryW.argtypes = [
            wintypes.LPCWSTR,
            ctypes.c_size_t,
            ctypes.POINTER(ctypes.c_void_p),
        ]
        self.pdh.PdhAddEnglishCounterW.argtypes = [
            ctypes.c_void_p,
            wintypes.LPCWSTR,
            ctypes.c_size_t,
            ctypes.POINTER(ctypes.c_void_p),
        ]
        self.pdh.PdhCollectQueryData.argtypes = [ctypes.c_void_p]
        self.pdh.PdhCloseQuery.argtypes = [ctypes.c_void_p]
        self.pdh.PdhGetFormattedCounterArrayW.argtypes = [
            ctypes.c_void_p,
            wintypes.DWORD,
            ctypes.POINTER(wintypes.DWORD),
            ctypes.POINTER(wintypes.DWORD),
            ctypes.c_void_p,
        ]
        query = ctypes.c_void_p()
        if self.pdh.PdhOpenQueryW(None, 0, ctypes.byref(query)) != 0:
            raise OSError("Windows performance counters are unavailable.")
        self.query = query
        counter = ctypes.c_void_p()
        if (
            self.pdh.PdhAddEnglishCounterW(
                query, r"\GPU Engine(*)\Utilization Percentage", 0, ctypes.byref(counter)
            )
            == 0
        ):
            self.counter = counter
            self.pdh.PdhCollectQueryData(query)
        for path in (
            "nvml.dll",
            str(Path(os.environ.get("SystemRoot", r"C:\Windows")) / "System32/nvml.dll"),
        ):
            try:
                dll = ctypes.CDLL(path)
                if dll.nvmlInit_v2() == 0:
                    dll.nvmlDeviceGetHandleByIndex_v2.argtypes = [
                        ctypes.c_uint,
                        ctypes.POINTER(ctypes.c_void_p),
                    ]
                    dll.nvmlDeviceGetMemoryInfo.argtypes = [ctypes.c_void_p, ctypes.c_void_p]
                    self.nvml = dll
                    break
            except OSError:
                pass
        self.initialized = True

    def processes(self):
        class Entry(ctypes.Structure):
            _fields_ = [
                ("size", wintypes.DWORD),
                ("usage", wintypes.DWORD),
                ("pid", wintypes.DWORD),
                ("heap", ctypes.c_size_t),
                ("module", wintypes.DWORD),
                ("threads", wintypes.DWORD),
                ("parent", wintypes.DWORD),
                ("priority", wintypes.LONG),
                ("flags", wintypes.DWORD),
                ("name", wintypes.WCHAR * 260),
            ]

        handle = self.kernel.CreateToolhelp32Snapshot(2, 0)
        if handle == ctypes.c_void_p(-1).value:
            raise OSError("Could not read running applications.")
        self.kernel.Process32FirstW.argtypes = [wintypes.HANDLE, ctypes.POINTER(Entry)]
        self.kernel.Process32NextW.argtypes = [wintypes.HANDLE, ctypes.POINTER(Entry)]
        entry = Entry()
        entry.size = ctypes.sizeof(entry)
        processes, parents = {}, {}
        try:
            ok = self.kernel.Process32FirstW(handle, ctypes.byref(entry))
            while ok:
                processes[entry.pid] = entry.name
                parents[entry.pid] = entry.parent
                ok = self.kernel.Process32NextW(handle, ctypes.byref(entry))
        finally:
            self.kernel.CloseHandle(handle)
        owned = {os.getpid()}
        while True:
            children = {pid for pid, parent in parents.items() if parent in owned}
            if children <= owned:
                break
            owned.update(children)
        external = {
            pid: name
            for pid, name in processes.items()
            if pid not in owned and name.lower() not in self.ignored
        }
        return external

    def gpu(self, processes):
        if not self.counter or self.pdh.PdhCollectQueryData(self.query) != 0:
            return {}

        class Value(ctypes.Structure):
            _fields_ = [("status", wintypes.DWORD), ("value", ctypes.c_double)]

        class Item(ctypes.Structure):
            _fields_ = [("name", wintypes.LPWSTR), ("data", Value)]

        size, count = wintypes.DWORD(), wintypes.DWORD()
        self.pdh.PdhGetFormattedCounterArrayW(
            self.counter, 0x200, ctypes.byref(size), ctypes.byref(count), None
        )
        if not size.value or size.value > 16 * 1024 * 1024:
            return {}
        buffer = ctypes.create_string_buffer(size.value)
        if (
            self.pdh.PdhGetFormattedCounterArrayW(
                self.counter, 0x200, ctypes.byref(size), ctypes.byref(count), buffer
            )
            != 0
        ):
            return {}
        result = {}
        for item in ctypes.cast(buffer, ctypes.POINTER(Item))[: count.value]:
            match = re.search(r"pid_(\d+)_.*engtype_3D", item.name)
            if match and item.data.status in (0, 1):
                pid = int(match[1])
                if pid in processes:
                    result[pid] = min(100, result.get(pid, 0) + max(0, item.data.value))
        return result

    def free_memory(self):
        if self.nvml is None:
            return []

        class Memory(ctypes.Structure):
            _fields_ = [
                ("total", ctypes.c_ulonglong),
                ("free", ctypes.c_ulonglong),
                ("used", ctypes.c_ulonglong),
            ]

        count = ctypes.c_uint()
        if self.nvml.nvmlDeviceGetCount_v2(ctypes.byref(count)) != 0:
            return []
        result = []
        for index in range(count.value):
            handle, memory = ctypes.c_void_p(), Memory()
            if (
                self.nvml.nvmlDeviceGetHandleByIndex_v2(index, ctypes.byref(handle)) == 0
                and self.nvml.nvmlDeviceGetMemoryInfo(handle, ctypes.byref(memory)) == 0
            ):
                result.append(round(memory.free / 1048576))
        return result

    def __call__(self):
        if os.name != "nt":
            return {
                "error": "Automatic resource monitoring requires Windows. Use manual resource saving."
            }
        if not self.initialized:
            self._init()
        processes = self.processes()
        idle, kernel, user = ctypes.c_ulonglong(), ctypes.c_ulonglong(), ctypes.c_ulonglong()
        cpu = 0
        if self.kernel.GetSystemTimes(ctypes.byref(idle), ctypes.byref(kernel), ctypes.byref(user)):
            current = (idle.value, kernel.value + user.value)
            if self.previous_cpu:
                total = current[1] - self.previous_cpu[1]
                cpu = 100 * (1 - (current[0] - self.previous_cpu[0]) / total) if total else 0
            self.previous_cpu = current
        ui = ctypes.WinDLL("user32")
        ui.GetForegroundWindow.restype = wintypes.HWND
        ui.GetWindowThreadProcessId.argtypes = [wintypes.HWND, ctypes.POINTER(wintypes.DWORD)]
        pid = wintypes.DWORD()
        ui.GetWindowThreadProcessId(ui.GetForegroundWindow(), ctypes.byref(pid))
        return {
            "processes": processes,
            "gpu": self.gpu(processes),
            "cpu": round(cpu, 1),
            "externalForeground": pid.value in processes,
            "freeVramMiB": self.free_memory(),
            "error": ""
            if self.counter
            else "GPU counters are unavailable; CPU and configured games are still monitored.",
        }

    def close(self):
        if self.query:
            self.pdh.PdhCloseQuery(self.query)
            self.query = None
        if self.nvml:
            self.nvml.nvmlShutdown()
            self.nvml = None
