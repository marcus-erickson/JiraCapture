"""Collect license texts for Mac dependencies absent from the Windows inventory."""
import json
from pathlib import Path
import subprocess

inventory = Path("THIRD_PARTY_NOTICES.md").read_text()
extra = {}
for arch in ("aarch64", "x86_64"):
    metadata = subprocess.check_output(["cargo", "metadata", "--locked", "--offline",
        "--format-version", "1", "--filter-platform", arch + "-apple-darwin"])
    for package in json.loads(metadata)["packages"]:
        name = package["name"]
        version = package["version"]
        key = f"{name} {version}"
        if not package["source"] or f"[{key}]" in inventory:
            continue
        root = Path(package["manifest_path"]).parent
        license_file = root / "LICENSE-MIT"
        if license_file.is_file():
            notice = license_file.read_text()
        elif name.startswith("objc2") or name in {"block2", "dispatch2"}:
            notice = ("The objc2 project contributors. MIT license.\n"
                      "https://github.com/madsmtm/objc2/blob/main/LICENSE.md\n\n"
                      + Path("LICENSE").read_text().split("\n\n", 2)[2])
        else:
            raise ValueError(f"Review license for {key}")
        if "MIT" not in package["license"]:
            raise ValueError(f"Review license for {key}")
        extra.setdefault(notice, set()).add(key)
with Path("target/mac-stage/Licenses/Mac dependencies.txt").open("w") as out:
    print("Additional dependencies for macOS. See also THIRD_PARTY_NOTICES.md.\n", file=out)
    for notice, packages in extra.items():
        print(", ".join(sorted(packages)), notice, "", sep="\n\n", file=out)
