#!/usr/bin/env python3
"""Decode a QR code from a screenshot.

Requires:
  uv pip install zxing-cpp pillow

Usage:
  python decode-qr.py qr.png
  python decode-qr.py qr.png --expect 'https://example.com/?join=ABCD'

Exit codes:
  0 decoded (and matches --expect, if given)
  1 not decoded
  2 decoded but does not match --expect
"""

from __future__ import annotations

import argparse
import sys
from pathlib import Path

try:
    from PIL import Image
    import zxingcpp
except ImportError as exc:  # pragma: no cover - dependency guard
    print(
        "Missing dependency. Install with:\n"
        "  uv pip install zxing-cpp pillow",
        file=sys.stderr,
    )
    raise SystemExit(1) from exc


def decode_image(path: Path) -> tuple[str, int]:
    image = Image.open(path).convert("L")
    result = zxingcpp.read_barcode(image)
    if result:
        return result.text, image.width
    # Small screenshots / tight modules sometimes need nearest-neighbour upscale.
    for factor in (2, 4, 6):
        upscaled = image.resize(
            (image.width * factor, image.height * factor),
            Image.Resampling.NEAREST,
        )
        result = zxingcpp.read_barcode(upscaled)
        if result:
            return result.text, image.width
    return "", image.width


def main() -> int:
    parser = argparse.ArgumentParser(description="Decode a QR code from an image.")
    parser.add_argument("image", type=Path, help="PNG/JPEG screenshot containing a QR")
    parser.add_argument("--expect", default=None, help="Expected decoded text (exact match)")
    args = parser.parse_args()

    if not args.image.is_file():
        print(f"Not found: {args.image}", file=sys.stderr)
        return 1

    text, width = decode_image(args.image)
    if not text:
        print(f"FAIL: no QR decoded ({args.image}, width={width}px)", file=sys.stderr)
        return 1

    print(text)
    if args.expect is not None and text != args.expect:
        print(f"MISMATCH: expected {args.expect!r}, got {text!r}", file=sys.stderr)
        return 2
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
