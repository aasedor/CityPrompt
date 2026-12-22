"""One low-priority Blender subprocess in an isolated root on the existing Linux worker."""

import asyncio
import json
import os
import shutil
import signal
import subprocess
import tempfile
from pathlib import Path

ROOT = Path("/opt/cityprompt-blender")
MiB = 1024**2


def command(name):
    return [
        "/usr/sbin/chroot",
        "--userspec=65532:65532",
        "--groups=65532",
        str(ROOT),
        "/usr/bin/python3",
        "-I",
        "-B",
        "/opt/architecture/guard.py",
        name,
    ]


def environment(name):
    home = "/jobs/" + name + "/out" if name != "check" else "/tmp"
    return {
        "PATH": "/usr/bin:/bin",
        "HOME": home,
        "TMPDIR": home,
        "LANG": "C.UTF-8",
        "OMP_NUM_THREADS": "1",
        "OPENBLAS_NUM_THREADS": "1",
        "BLENDER_DENOISE": "0",
    }


def headroom():
    """Exclude reclaimable file cache. Also handle runtimes without cgroup v2 counters."""
    group = Path("/sys/fs/cgroup")
    if not (group / "memory.current").is_file():
        return 0
    limit = (group / "memory.max").read_text().strip()
    if limit == "max":
        return 0
    stats = dict(line.split() for line in (group / "memory.stat").read_text().splitlines())
    return int(limit) - int((group / "memory.current").read_text()) + int(stats.get("inactive_file", 0))


def check():
    if headroom() < 880 * MiB or shutil.disk_usage(ROOT).free < 512 * MiB:
        raise RuntimeError("Insufficient worker capacity")
    subprocess.run(
        command("check"),
        env=environment("check"),
        stdin=subprocess.DEVNULL,
        stdout=subprocess.DEVNULL,
        stderr=subprocess.DEVNULL,
        check=True,
        timeout=4,
    )


async def build(recipe, folder, notify):
    folder.mkdir(mode=0o700)
    with tempfile.TemporaryDirectory(dir=ROOT / "jobs") as directory:
        work = Path(directory)
        work.chmod(0o711)
        source = work / "design.json"
        source.write_text(json.dumps(recipe), encoding="utf8")
        source.chmod(0o444)
        out = work / "out"
        out.mkdir(mode=0o700)
        os.chown(out, 65532, 65532)
        proc = await asyncio.create_subprocess_exec(
            *command(work.name),
            env=environment(work.name),
            start_new_session=True,
            stdin=subprocess.DEVNULL,
            stdout=asyncio.subprocess.PIPE,
            stderr=asyncio.subprocess.STDOUT,
        )

        async def read():
            async for line in proc.stdout:
                if line.strip() in (b"ARCH geometry", b"ARCH materials", b"ARCH rendering"):
                    await notify(line.decode().strip().split()[-1])
            if await proc.wait():
                raise RuntimeError("Blender failed")

        reader = asyncio.create_task(read())
        try:
            async with asyncio.timeout(300):
                while not reader.done():
                    await asyncio.wait([reader], timeout=0.5)
                    if reader.done():
                        break
                    try:
                        resident = int(Path(f"/proc/{proc.pid}/statm").read_text().split()[1]) * os.sysconf(
                            "SC_PAGE_SIZE"
                        )
                    except (FileNotFoundError, ProcessLookupError):
                        continue
                    if resident > 720 * MiB or headroom() < 320 * MiB:
                        raise RuntimeError("Worker memory limit")
                    if sum(p.lstat().st_size for p in out.iterdir()) > 160_000_000:
                        raise RuntimeError("Output limit")
                    await notify(None)
                await reader
        finally:
            if proc.returncode is None:
                try:
                    os.killpg(proc.pid, signal.SIGKILL)
                except ProcessLookupError:
                    pass
                await proc.wait()
            reader.cancel()
            await asyncio.gather(reader, return_exceptions=True)
        for file in out.iterdir():
            if file.is_file() and not file.is_symlink() and file.suffix in (".png", ".glb", ".blend", ".json"):
                shutil.copyfile(file, folder / file.name)
        shutil.copyfile(source, folder / "design.json")
