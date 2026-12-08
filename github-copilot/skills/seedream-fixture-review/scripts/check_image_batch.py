"""Check local, single-frame image fixtures against a renderer's batch contract."""

import argparse
import json
from pathlib import Path

from PIL import Image


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("files", nargs="+", type=Path)
    parser.add_argument("--count", required=True, type=int)
    parser.add_argument("--width", required=True, type=int)
    parser.add_argument("--height", required=True, type=int)
    args = parser.parse_args()
    if min(args.count, args.width, args.height) < 1:
        parser.error("count and dimensions must be positive")
    if len({path.resolve() for path in args.files}) != len(args.files):
        parser.error("each fixture must be supplied only once")
    if len(args.files) != args.count:
        parser.exit(1, f"expected {args.count} images, got {len(args.files)}\n")
    results = []
    for path in args.files:
        try:
            with Image.open(path) as image:
                image.verify()
            with Image.open(path) as image:
                image.load()
                frames = getattr(image, "n_frames", 1)
                if frames != 1 or image.size != (args.width, args.height):
                    parser.exit(
                        1,
                        f"{path}: expected a single {args.width}x{args.height} image, got {image.width}x{image.height} with {frames} frame(s)\n",
                    )
                results.append(
                    {
                        "file": str(path),
                        "format": image.format,
                        "width": image.width,
                        "height": image.height,
                    }
                )
        except (OSError, ValueError, SyntaxError) as error:
            parser.exit(1, f"{path}: cannot verify or decode image: {error}\n")
    print(json.dumps(results))


if __name__ == "__main__":
    main()
