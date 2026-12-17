"""Windows compatibility wrapper for muse-cli's Chrome cookie export.

muse-cli 0.3.34 invokes the npm `agent-browser` shim by its bare name. Python's
Windows CreateProcess path does not apply PATHEXT in that call, so the `.cmd`
shim is not found. Resolve only that executable explicitly, then delegate the
entire export flow to muse-cli unchanged.
"""

from __future__ import annotations

import os
import shutil
import subprocess
import sys

_real_run = subprocess.run


def _resolve_agent_browser() -> str | None:
    resolved = shutil.which("agent-browser")
    if resolved:
        return resolved
    appdata = os.environ.get("APPDATA", "")
    if appdata:
        candidate = os.path.join(appdata, "npm", "agent-browser.cmd")
        if os.path.isfile(candidate):
            return candidate
    return None


def _run(argv, *args, **kwargs):
    if isinstance(argv, (list, tuple)) and argv and argv[0] == "agent-browser":
        resolved = _resolve_agent_browser()
        if resolved:
            argv = [resolved, *argv[1:]]
    return _real_run(argv, *args, **kwargs)


subprocess.run = _run

from muse_cli.cli import main  # noqa: E402  (patch must be installed first)

sys.argv = ["muse-cli", "auth", "export", "--browser", "agent-browser"]
main()
