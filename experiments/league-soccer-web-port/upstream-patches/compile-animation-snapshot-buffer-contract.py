#!/usr/bin/env python3
"""Compile and run the observer-buffer contract with the pinned humanoid TU flags."""
import json
from pathlib import Path
import shlex
import subprocess
import sys

if len(sys.argv) != 5:
    raise SystemExit(
        "usage: compile-animation-snapshot-buffer-contract.py "
        "<compile_commands.json> <test.cpp> <output> <observer-header-dir>"
    )

database = Path(sys.argv[1]).resolve()
test_source = Path(sys.argv[2]).resolve()
output = Path(sys.argv[3]).resolve()
observer_dir = Path(sys.argv[4]).resolve()

entries = json.loads(database.read_text(encoding="utf-8"))
entry = next(
    item for item in entries
    if Path(item["file"]).name == "humanoid.cpp"
    and "/player/humanoid/" in item["file"].replace("\\", "/")
)

arguments = entry.get("arguments") or shlex.split(entry["command"])
directory = Path(entry["directory"]).resolve()
source_file = Path(entry["file"])
if not source_file.is_absolute():
    source_file = (directory / source_file).resolve()

compiled = []
skip_next = False
for argument in arguments:
    if skip_next:
        skip_next = False
        continue
    if argument in ("-o", "-MF", "-MT"):
        skip_next = True
        continue
    if argument in ("-c", "-MD", "-MMD", "-MP"):
        continue
    if not argument.startswith("-"):
        candidate = Path(argument)
        if not candidate.is_absolute():
            candidate = (directory / candidate).resolve()
        if candidate == source_file:
            continue
    compiled.append(argument)

base_library = directory / "libblunted2.a"
math_library = directory / "libgf_mathlib.a"
for library in (base_library, math_library):
    if not library.is_file():
        raise SystemExit(f"required upstream library not found: {library}")

compiled.extend([
    # compile_commands.json comes from a Release build and defines NDEBUG.
    # Contract tests rely on assert(), so explicitly re-enable assertions.
    "-UNDEBUG",
    "-I", str(observer_dir),
    "-pthread",
    str(test_source),
    str(base_library),
    str(math_library),
    "-o", str(output),
])
subprocess.run(compiled, cwd=directory, check=True)
subprocess.run([str(output)], cwd=directory, check=True)
print("Animation snapshot observer contract passed")
