#!/usr/bin/env python3
"""Unified entry: create MASTER, then configure private directories."""
from master_setup import main
if __name__ == "__main__":
    raise SystemExit(main("prepare"))
