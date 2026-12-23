"""Run with Python 3 after fetching this package's Git LFS files."""
import hashlib
import json
from pathlib import Path
import struct

ROOT = Path(__file__).resolve().parent


def check(condition, message):
    if not condition:
        raise ValueError(message)


def validate_glb(data, name):
    magic, version, size, json_size, kind = struct.unpack_from("<4sIII4s", data)
    check((magic, version, size, kind) == (b"glTF", 2, len(data), b"JSON"), name)
    doc = json.loads(data[20:20 + json_size])
    check(doc.get("scenes") and doc.get("meshes"), name)
    check(len(doc["buffers"]) == 1 and "uri" not in doc["buffers"][0], name)
    for image in doc.get("images", []):
        check("bufferView" in image and "uri" not in image, name)
    offset = 20 + json_size
    n, tag = struct.unpack_from("<I4s", data, offset)
    check(tag == b"BIN\0" and offset + 8 + n == len(data), name)
    check(0 <= n - doc["buffers"][0]["byteLength"] <= 3, name)


def main():
    items = json.loads((ROOT / "manifest.json").read_text(encoding="utf-8"))["models"]
    check(len(items) == len({r["id"] for r in items}) == 11, "Expected 11 distinct IDs")
    seen = set()
    for item in items:
        dims = item["dimensions_m"]
        check(len(dims) == 3 and all(0 < d < 4 for d in dims), item["id"])
        for key, suffix in (("model", ".glb"), ("thumbnail", ".png")):
            asset = item[key]
            path = ROOT / asset["file"]
            check(path.parent == ROOT / "assets" and path.suffix == suffix, path)
            check(path not in seen, path)
            seen.add(path)
            data = path.read_bytes()
            check(not data.startswith(b"version https://git-lfs"), f"Fetch Git LFS content for {path}")
            check(len(data) == asset["bytes"], path)
            check(hashlib.sha256(data).hexdigest() == asset["sha256"], path)
            if key == "model":
                validate_glb(data, path.name)
            else:
                check(data.startswith(b"\x89PNG\r\n\x1a\n"), path)
                check(struct.unpack_from(">II", data, 16) == (448, 300), path)
    check(seen == set((ROOT / "assets").iterdir()), "Asset inventory differs from manifest")
    print("Verified 11 embedded GLBs and 11 thumbnails.")


if __name__ == "__main__":
    main()
