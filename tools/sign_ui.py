#!/usr/bin/env python3
"""Prepare a signed offline NutritionCoach interface; never publishes it."""
import argparse
import base64
import hashlib
import json
from pathlib import Path
import subprocess

parser = argparse.ArgumentParser()
parser.add_argument("html", type=Path)
parser.add_argument("version", type=int)
parser.add_argument("output", type=Path)
parser.add_argument("--key", type=Path, required=True, help="Private release key outside the checkout")
parser.add_argument("--passfile", type=Path, required=True, help="Private key password file outside the checkout")
args = parser.parse_args()
data = args.html.read_bytes()
if not (0 < args.version <= 2_147_483_647 and len(data) <= 512 * 1024
        and data.startswith(b"<!doctype html>") and b"<!-- nutrition-boot -->" in data):
    parser.error("invalid interface or version")
checksum = hashlib.sha256(data).hexdigest()
message = f"nutritioncoach-ui-v2\n{args.version}\n{checksum}\n".encode("ascii")
signature = subprocess.run(["openssl", "dgst", "-sha256", "-sign", str(args.key),
                            "-passin", f"file:{args.passfile}"], input=message, check=True, capture_output=True).stdout
args.output.mkdir(parents=True, exist_ok=True)
(args.output / f"ui-{args.version}.html").write_bytes(data)
manifest = {"protocol": 2, "version": args.version, "sha256": checksum,
            "signature": base64.b64encode(signature).decode("ascii")}
(args.output / "channel.json").write_text(json.dumps(manifest, indent=2) + "\n", encoding="utf-8")
