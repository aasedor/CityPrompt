"""Offline architecture harness. Uses the real isolated compiler and importer, never a provider key."""

import argparse
import asyncio
from pathlib import Path

from .pipeline import Brief, Design, Overrides, generate


class Recipe:
    usage = []

    def __init__(self, spec):
        self.spec = spec

    async def design(self, brief):
        return self.spec

    async def review(self, brief, design, folder):
        # Only the exported-asset checks ran. No AI or invented visual score.
        from types import SimpleNamespace

        return SimpleNamespace(
            score=0,
            acceptable=True,
            revision=None,
            model_dump=lambda **kw: {
                "status": "not_run",
                "reason": "Local fixture. Inspect all views manually.",
            },
        )


async def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("spec", type=Path)
    parser.add_argument("output", type=Path)
    parser.add_argument("--quality", choices=["quick", "standard", "premium"], default="standard")
    args = parser.parse_args()
    args.output.mkdir(parents=True, exist_ok=False)

    async def status(stage):
        if stage:
            print(stage, flush=True)

    brief = Brief(
        mode="description",
        description="Offline fixture",
        locks=Overrides(),
        quality=args.quality,
    )
    folder, _, _, record = await generate(
        brief,
        Recipe(Design.model_validate_json(args.spec.read_bytes())),
        args.output,
        status,
    )
    print(folder, record["total_seconds"])


if __name__ == "__main__":
    asyncio.run(main())
