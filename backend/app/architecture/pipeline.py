"""One common compiler for offline recipes and provider designs. Never load a user .blend."""

import asyncio
import hashlib
import json
import os
import tempfile
import time
import uuid
from pathlib import Path
from typing import Literal

from pydantic import Field

from .spec import Design, Overrides, Quality, Strict, constrain

VIEWS = (
    "front",
    "rear",
    "left",
    "right",
    "corner",
    "back",
    "street",
    "aerial",
    "entry",
    "detail",
)
ASSETS = (
    "building.glb",
    "district.glb",
    "editable.blend",
    "report.json",
    "design.json",
    "recipe.json",
    "review.json",
) + tuple(f"{name}.png" for name in VIEWS)
TARGETS = {
    "house": (30000, 3),
    "rowhouse": (80000, 5),
    "shop": (80000, 5),
    "apartment": (120000, 8),
    "tower": (150000, 10),
    "landmark": (300000, 22),
}
MODES = {"quick": (0, 120), "standard": (1, 380), "premium": (3, 780)}


class Cancelled(Exception):
    pass


class BudgetExceeded(Exception):
    pass


class Review(Strict):
    score: int = Field(ge=0, le=100)
    acceptable: bool
    issues: list[str] = Field(max_length=16)
    rationale: str = Field(max_length=800)
    revision: Design | None


class Brief(Strict):
    mode: Literal["photograph", "description", "drawings", "modify"]
    description: str = Field(max_length=3000)
    quality: Quality
    locks: Overrides
    fidelity: Literal["close", "inspired"] = "close"
    performance: Literal["balanced", "district"] = "balanced"
    research: bool = False
    catalogue: str = Field(default="", max_length=640)
    previous_id: str | None = Field(default=None, max_length=40)


def validate_output(folder: Path, design: Design):
    from PIL import Image

    from app.services.glb_import import inspect_glb

    for name in ASSETS:
        if name in ("review.json", "recipe.json"):
            continue
        path = folder / name
        if path.is_symlink() or not path.is_file() or not 0 < path.stat().st_size <= 64_000_000:
            raise ValueError("Incomplete Blender export")
        if name.endswith(".png"):
            with Image.open(path, formats=["PNG"]) as image:
                if image.width != image.height or not 384 <= image.width <= 880:
                    raise ValueError("Bad view size")
                image.verify()
    report = json.loads((folder / "report.json").read_text())
    if set(report["cameras"]) != set(VIEWS):
        raise ValueError("Missing camera")
    d = design.dimensions
    for item in (report, report["lod"]):
        w, depth_extent, h = item["bounds_m"]
        if not (
            d.width - 0.004 <= w <= d.width + 1
            and d.depth - 0.004 <= depth_extent <= d.depth + 6.5
            and d.height - 0.004 <= h <= d.height + 4.01
        ):
            raise ValueError("Unexpected envelope extents")
        if d.chimney_top and h < d.chimney_top - 0.004:
            raise ValueError("Missing chimney")
    for filename, stats in (("building.glb", report), ("district.glb", report["lod"])):
        payload = (folder / filename).read_bytes()
        measured = inspect_glb(payload, "metres")
        if measured["source_sha256"] != stats["hash"] or measured["triangles"] != stats["triangles"]:
            raise ValueError("GLB and reimport disagree")
        if abs(stats["ground"]) > 0.004 or abs(measured["height_meters"] - stats["bounds_m"][2]) > 0.004:
            raise ValueError("Model contact or height failed")
        if any(
            abs(x - y) > 0.004
            for x, y in zip(
                sorted(stats["bounds_m"][:2]),
                (measured["width_m"], measured["depth_m"]),
            )
        ):
            raise ValueError("Model plan bounds failed")
    limit, mb = TARGETS[design.family]
    report["target"] = {
        "triangles": limit,
        "bytes": mb * 1000000,
        "within": report["triangles"] <= limit and report["bytes"] < mb * 1000000,
    }
    return report


async def sandbox(recipe: dict, folder: Path, notify):
    """Run only on an isolated supervisor host, never inside the application API."""
    if os.getenv("ASTRA_WORKER_BLENDER") == "1":
        from .host import build

        return await build(recipe, folder, notify)
    name = "cp-architecture-" + uuid.uuid4().hex
    folder.mkdir(mode=0o700)
    with tempfile.TemporaryDirectory(dir=folder.parent) as temp:
        source = Path(temp) / "design.json"
        source.write_text(json.dumps(recipe), encoding="utf8")
        # The input folder contains just this non-secret recipe. No parent or secrets mounted.
        Path(temp).chmod(0o755)
        source.chmod(0o444)
        folder.chmod(0o777)
        command = [
            "docker",
            "run",
            "--pull=never",
            "--rm",
            "--name",
            name,
            "--network",
            "none",
            "--user",
            "65532:65532",
            "--read-only",
            "--cap-drop",
            "ALL",
            "--security-opt",
            "no-new-privileges",
            "--cpus",
            "3",
            "--memory",
            "3g",
            "--memory-swap",
            "3g",
            "--pids-limit",
            "128",
            "--ulimit",
            "fsize=64000000",
            "--tmpfs",
            "/tmp:rw,nosuid,nodev,size=512m",
            "-v",
            str(Path(temp).resolve()) + ":/in:ro",
            "-v",
            str(folder.resolve()) + ":/out:rw",
            os.getenv("ASTRA_BLENDER_IMAGE", "cityprompt-blender:pilot"),
        ]
        proc = await asyncio.create_subprocess_exec(
            *command, stdout=asyncio.subprocess.PIPE, stderr=asyncio.subprocess.STDOUT
        )

        async def consume():
            async for line in proc.stdout:
                if line.strip() in (
                    b"ARCH materials",
                    b"ARCH rendering",
                    b"ARCH geometry",
                ):
                    await notify(line.decode().strip().split()[-1])
            if await proc.wait():
                raise RuntimeError("Blender failed")

        reader = asyncio.create_task(consume())
        try:
            async with asyncio.timeout(min(900, max(30, int(os.getenv("ASTRA_BLENDER_TIMEOUT", "300"))))):
                while not reader.done():
                    await asyncio.wait([reader], timeout=1)
                    if not reader.done():
                        await notify(None)
                    if sum(p.lstat().st_size for p in folder.iterdir()) > 160_000_000:
                        raise RuntimeError("Output limit")
                await reader
        finally:
            if proc.returncode is None:
                reader.cancel()
                cleanup = await asyncio.create_subprocess_exec(
                    "docker",
                    "rm",
                    "-f",
                    name,
                    stdout=asyncio.subprocess.DEVNULL,
                    stderr=asyncio.subprocess.DEVNULL,
                )
                await asyncio.wait_for(cleanup.wait(), 20)
                if proc.returncode is None:
                    proc.kill()
                await proc.wait()
            folder.chmod(0o700)
        (folder / "design.json").write_bytes(source.read_bytes())


async def generate(brief: Brief, provider, root: Path, notify, build=sandbox):
    """No retry on unknown usage. A valid, visually accepted iteration always wins over a failed correction."""
    start = time.monotonic()
    await notify("analysing")
    draft = await provider.design(brief)
    await notify("dimensions")
    design = constrain(draft, brief.locks)
    await notify("designing")
    cycles = min(MODES[brief.quality][0], max(0, int(os.getenv("ASTRA_MAX_CORRECTIONS", "3"))))
    best = None
    attempts = []
    seen = set()
    for index in range(cycles + 1):
        compiled = design.compile(brief.quality)
        key = hashlib.sha256(
            design.model_dump_json(exclude={"name", "evidence", "style", "construction"}).encode()
        ).hexdigest()
        if key in seen:
            break
        seen.add(key)
        folder = root / f"pass-{index}"
        if index:
            await notify("correcting")
        try:
            await build(compiled, folder, notify)
            report = await asyncio.to_thread(validate_output, folder, design)
            await notify("reviewing")
            review = await provider.review(brief, design, folder)
        except (BudgetExceeded, ValueError, TimeoutError, RuntimeError, OSError) as exc:
            # Never turn an uncertain provider request into a completed charge.
            if best is None or getattr(provider, "pending", False):
                raise
            attempts.append({"pass": index, "stopped": type(exc).__name__})
            break
        attempts.append(
            {
                "pass": index,
                "sha256": report["hash"],
                "build_s": report["build_seconds"],
                "render_s": report["render_seconds"],
                "target": report["target"],
                "visual": review.model_dump(exclude={"revision"}),
            }
        )
        if review.acceptable and (best is None or review.score > best[0]):
            best = (review.score, index, folder, design, report)
        if not review.revision or review.score >= 95 and review.acceptable or index == cycles:
            break
        try:
            design = constrain(review.revision, brief.locks)
        except ValueError:
            if best:
                break
            raise
    if not best:
        raise ValueError("No visually accepted candidate")
    await notify("optimizing")
    score, index, folder, design, report = best
    record = {
        "selected": index,
        "score": score if provider.usage else None,
        "attempts": attempts,
        "total_seconds": time.monotonic() - start,
        "estimated_api_usd": sum(item["units"] for item in provider.usage) / 10_000_000,
        "correction_cycles": len(attempts) - 1,
        "front_clearance_m": round(report["bounds_m"][1] - design.dimensions.depth, 3),
        "access_note": (
            "Raised entrance uses exterior steps. Step-free entry is not demonstrated."
            if design.dimensions.entry
            else "Check the approach against site grades."
        ),
        "usage": provider.usage,
        "requested": brief.locks.model_dump(exclude_none=True),
        "version": 1,
    }
    (folder / "review.json").write_text(json.dumps(record, indent=2), encoding="utf8")
    (folder / "recipe.json").write_text(design.model_dump_json(indent=2), encoding="utf8")
    return folder, design, report, record
