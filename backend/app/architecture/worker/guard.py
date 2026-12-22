"""Linux entry point for the worker's private Blender root. Only trusted image code runs here."""

import ctypes
import errno
import os
import resource
import signal
import socket
import sys
from pathlib import Path


def restrict():
    if os.geteuid() != 65532 or os.getegid() != 65532 or set(os.getgroups()) - {65532}:
        raise RuntimeError("Unexpected Blender identity")
    libc = ctypes.CDLL(None, use_errno=True)
    # PR_SET_NO_NEW_PRIVS, PR_SET_PDEATHSIG. The supervisor also terminates the process group.
    if libc.prctl(38, 1, 0, 0, 0) or libc.prctl(1, signal.SIGKILL, 0, 0, 0):
        raise RuntimeError("Cannot constrain Blender")
    os.nice(12)
    os.umask(0o077)
    for limit, value in (
        (resource.RLIMIT_CORE, 0),
        (resource.RLIMIT_CPU, 270),
        (resource.RLIMIT_FSIZE, 64_000_000),
        (resource.RLIMIT_NOFILE, 256),
        (resource.RLIMIT_NPROC, 96),
        (resource.RLIMIT_AS, 3 * 1024**3),
    ):
        resource.setrlimit(limit, (value, value))
    lib = ctypes.CDLL("libseccomp.so.2")
    lib.seccomp_init.restype = ctypes.c_void_p
    lib.seccomp_init.argtypes = [ctypes.c_uint32]
    lib.seccomp_rule_add.argtypes = [
        ctypes.c_void_p,
        ctypes.c_uint32,
        ctypes.c_int,
        ctypes.c_uint,
    ]
    lib.seccomp_load.argtypes = [ctypes.c_void_p]
    lib.seccomp_release.argtypes = [ctypes.c_void_p]
    ctx = lib.seccomp_init(0x7FFF0000)  # SCMP_ACT_ALLOW
    if not ctx:
        raise RuntimeError("Cannot create Blender filter")
    try:
        for name in (
            b"socket",
            b"socketpair",
            b"connect",
            b"bind",
            b"listen",
            b"accept",
            b"accept4",
            b"io_uring_setup",
            b"ptrace",
            b"process_vm_readv",
            b"process_vm_writev",
            b"mount",
            b"unshare",
            b"setns",
            b"bpf",
            b"keyctl",
            b"open_by_handle_at",
        ):
            number = lib.seccomp_syscall_resolve_name(name)
            if number < 0 or lib.seccomp_rule_add(ctx, 0x00050000 | errno.EPERM, number, 0):
                raise RuntimeError("Cannot constrain Blender syscall")
        if lib.seccomp_load(ctx):
            raise RuntimeError("Cannot apply Blender filter")
    finally:
        lib.seccomp_release(ctx)
    try:
        socket.socket()
    except PermissionError:
        return
    raise RuntimeError("Network isolation unavailable")


if __name__ == "__main__":
    restrict()
    if Path("/app").exists() or Path("/proc/self").exists() or not Path("/usr/bin/blender").is_file():
        raise RuntimeError("Invalid Blender root")
    if sys.argv[1] == "check":
        os.execv("/usr/bin/blender", ["blender", "--version"])
    folder = Path("/jobs") / sys.argv[1]
    os.chdir(folder / "out")
    os.execv(
        "/usr/bin/blender",
        [
            "blender",
            "-b",
            "--factory-startup",
            "--disable-autoexec",
            "-t",
            "1",
            "--python-exit-code",
            "1",
            "--python",
            "/opt/architecture/build.py",
            "--",
            str(folder / "design.json"),
            str(folder / "out"),
        ],
    )
