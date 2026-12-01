#!/usr/bin/env python3
"""Create the dedicated MASTER account; defaults to a read-only preview."""
from master_setup import main
if __name__ == "__main__":
    raise SystemExit(main("create-user"))
