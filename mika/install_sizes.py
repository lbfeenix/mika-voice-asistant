"""Measure files, unique hard-linked data and allocated storage without following links."""

import ctypes
from functools import lru_cache
import os
from pathlib import Path
import stat


class FileStandardInfo(ctypes.Structure):
    _fields_ = [
        ("allocationSize", ctypes.c_longlong),
        ("endOfFile", ctypes.c_longlong),
        ("numberOfLinks", ctypes.c_ulong),
        ("deletePending", ctypes.c_ubyte),
        ("directory", ctypes.c_ubyte),
    ]


@lru_cache(maxsize=1)
def windows_allocation_api():
    from ctypes import wintypes

    kernel = ctypes.WinDLL("kernel32", use_last_error=True)
    kernel.CreateFileW.argtypes = [
        wintypes.LPCWSTR,
        wintypes.DWORD,
        wintypes.DWORD,
        wintypes.LPVOID,
        wintypes.DWORD,
        wintypes.DWORD,
        wintypes.HANDLE,
    ]
    kernel.CreateFileW.restype = wintypes.HANDLE
    kernel.GetFileInformationByHandleEx.argtypes = [
        wintypes.HANDLE,
        ctypes.c_int,
        wintypes.LPVOID,
        wintypes.DWORD,
    ]
    kernel.GetFileInformationByHandleEx.restype = wintypes.BOOL
    kernel.CloseHandle.argtypes = [wintypes.HANDLE]
    kernel.CloseHandle.restype = wintypes.BOOL
    return kernel


def allocated_size(path, info):
    if os.name != "nt":
        return getattr(info, "st_blocks", 0) * 512
    kernel = windows_allocation_api()
    handle = kernel.CreateFileW(str(path), 0, 7, None, 3, 0, None)
    if handle == ctypes.c_void_p(-1).value:
        raise ctypes.WinError(ctypes.get_last_error())
    try:
        standard = FileStandardInfo()
        if not kernel.GetFileInformationByHandleEx(
            handle, 1, ctypes.byref(standard), ctypes.sizeof(standard)
        ):
            raise ctypes.WinError(ctypes.get_last_error())
        return standard.allocationSize
    finally:
        kernel.CloseHandle(handle)


def tree_size(*paths, exclude=()):
    result = {"fileBytes": 0, "uniqueBytes": 0, "allocatedBytes": 0, "files": 0, "linksSkipped": 0}
    seen = set()
    pending = [Path(os.path.abspath(path)) for path in paths]
    while pending:
        path = pending.pop()
        if path in exclude:
            continue
        try:
            info = path.lstat()
        except FileNotFoundError:
            continue
        if stat.S_ISLNK(info.st_mode) or getattr(info, "st_file_attributes", 0) & 0x400:
            result["linksSkipped"] += 1
            continue
        if stat.S_ISDIR(info.st_mode):
            try:
                with os.scandir(path) as entries:
                    pending.extend(Path(entry.path) for entry in entries)
            except FileNotFoundError:
                pass
            continue
        if not stat.S_ISREG(info.st_mode):
            continue
        result["files"] += 1
        result["fileBytes"] += info.st_size
        identity = (info.st_dev, info.st_ino)
        if identity in seen:
            continue
        seen.add(identity)
        result["uniqueBytes"] += info.st_size
        result["allocatedBytes"] += allocated_size(path, info)
    return result
