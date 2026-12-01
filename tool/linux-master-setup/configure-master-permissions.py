#!/usr/bin/env python3
"""Prepare MASTER's private directories and optional SSH public key."""
from master_setup import main
if __name__ == "__main__":
    raise SystemExit(main("configure-permissions"))
