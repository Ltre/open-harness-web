"""Ubuntu 22.04+ MASTER preparation draft. No sudo/Broker delegation yet.
Python >=3.10, standard library only. Privileged execution is root-operator initiated;
these source files must NEVER be authorized as a writable NOPASSWD sudo helper.
"""
from __future__ import annotations
import argparse
import base64
import contextlib
import json
import os
from pathlib import Path
import platform
import re
import stat
import subprocess
import sys

# Running a preparation tool must not scatter bytecode into the checkout.
sys.dont_write_bytecode = True

CONFIG_PATH = Path(__file__).resolve().with_name("master-config.example.json")
STATE_ROOT = "/var/lib/OpenHarnessWeb/master-bootstrap"
STATE_FILE = "master.json"
USERADD = "/usr/sbin/useradd"
FIELDS = {"schemaVersion", "masterUser", "workspaceName", "sshPublicKeyFile",
          "managerUser", "webUser", "privilegedHelper", "sudoActions"}

class SetupError(Exception):
    pass

def validate_config(value):
    if not isinstance(value, dict) or set(value) != FIELDS:
        raise SetupError("Config must contain exactly the documented fields.")
    if type(value["schemaVersion"]) is not int or value["schemaVersion"] != 1:
        raise SetupError("Unsupported config schema.")
    user = value["masterUser"]
    if not isinstance(user, str) or not re.fullmatch(r"[a-z][a-z0-9_-]{2,30}", user):
        raise SetupError("masterUser must be a lowercase Linux username (3-31 characters).")
    if user in {"root", "daemon", "nobody", "sudo", "admin", "ubuntu", "manager", "www-data"}:
        raise SetupError("Use a new dedicated MASTER name, not a reserved/existing host identity.")
    workspace = value["workspaceName"]
    if not isinstance(workspace, str) or not re.fullmatch(r"[a-z0-9][a-z0-9._-]{0,63}", workspace):
        raise SetupError("workspaceName must be a single safe directory name.")
    key = value["sshPublicKeyFile"]
    if not isinstance(key, str) or (key and (not key.startswith("/") or "\n" in key or "\r" in key)):
        raise SetupError("sshPublicKeyFile must be empty or an absolute Linux public-key path.")
    if any(value[n] != "" for n in ["managerUser", "webUser", "privilegedHelper"]) or value["sudoActions"] != []:
        raise SetupError("Pending service/Broker/sudo fields must remain empty in this draft; no authority will be guessed.")
    return dict(value)

def load_config(path):
    try:
        if path.stat().st_size > 16384:
            raise SetupError("Config is too large.")
        return validate_config(json.loads(path.read_text(encoding="utf-8-sig")))
    except (OSError, ValueError) as exc:
        raise SetupError("Cannot read/parse config: " + str(exc)) from exc

def plan(config, action):
    user = config["masterUser"]
    home = "/home/" + user
    return {"action": action, "masterUser": user, "home": home,
            "workspace": home + "/" + config["workspaceName"],
            "privateDirectories": [
                home, home + "/" + config["workspaceName"],
                home + "/" + config["workspaceName"] + "/.local",
                home + "/deployment-packages", home + "/toolchains"],
            "directoryMode": "0700", "newSshFileMode": "0600",
            "accountPassword": "locked at creation; operator may run passwd separately",
            "sshPublicKeyProvided": bool(config["sshPublicKeyFile"]),
            "sudoGranted": False, "brokerInstalled": False,
            "pending": ["system installation/update delegation", "MANAGER/WEB identities and data boundaries",
                        "customerN creation/lifecycle delegation", "final service configuration"],
            "note": "This draft prepares an ordinary account only; system-level deployment/user management is not authorized yet."}

def useradd_command(config):
    user = config["masterUser"]
    return [USERADD, "--no-create-home", "--user-group", "--no-log-init",
            "--shell", "/bin/bash", "--home-dir", "/home/" + user,
            "--password", "!", user]

def validate_identity(identity, config, groups):
    if identity.pw_uid < 1000 or identity.pw_gid == 0 or set(groups) != {identity.pw_gid}:
        raise SetupError("MASTER must have a normal UID and only its private primary group.")
    if identity.pw_dir != "/home/" + config["masterUser"] or identity.pw_shell != "/bin/bash":
        raise SetupError("Existing MASTER home/shell differs from the managed profile.")

def parse_public_key(raw):
    if len(raw) > 16384:
        raise SetupError("Public key is too large.")
    try:
        line = raw.decode("ascii").strip()
        if "\n" in line or "\r" in line or any(ord(c) < 32 for c in line):
            raise ValueError()
        fields = line.split()
        if len(fields) < 2 or fields[0] not in {
            "ssh-ed25519", "ssh-rsa", "ecdsa-sha2-nistp256", "ecdsa-sha2-nistp384", "ecdsa-sha2-nistp521"
        }:
            raise ValueError()
        blob = base64.b64decode(fields[1], validate=True)
        length = int.from_bytes(blob[:4], "big")
        if len(blob) < 5 or length <= 0 or 4 + length >= len(blob) or blob[4:4+length].decode("ascii") != fields[0]:
            raise ValueError()
        # SSH comments are optional; omit them from installed data to keep the canonical key stable.
        return fields[0] + " " + fields[1] + "\n"
    except (ValueError, UnicodeError) as exc:
        raise SetupError("Expected one plain OpenSSH public key, without options or private-key data.") from exc

def read_public_key(config):
    name = config["sshPublicKeyFile"]
    if not name:
        return None
    flags = os.O_RDONLY | getattr(os, "O_NOFOLLOW", 0) | getattr(os, "O_NONBLOCK", 0)
    try:
        fd = os.open(name, flags)
        try:
            info = os.fstat(fd)
            if not stat.S_ISREG(info.st_mode) or info.st_size > 16384:
                raise SetupError("Public-key source must be a small regular file.")
            return parse_public_key(os.read(fd, 16385))
        finally:
            os.close(fd)
    except OSError as exc:
        raise SetupError("Cannot read public-key source.") from exc

def require_environment():
    if sys.platform != "linux":
        raise SetupError("--apply requires Linux; previews work on other systems.")
    if os.geteuid() != 0:
        raise SetupError("--apply must be run by the existing root/sudo operator.")
    release = platform.freedesktop_os_release()
    version = release.get("VERSION_ID", "")
    if release.get("ID") != "ubuntu" or not re.fullmatch(r"\d+(?:\.\d+)?", version) or int(version.split(".")[0]) < 22:
        raise SetupError("This draft's apply target is Ubuntu 22.04 or later.")
    if not hasattr(os, "O_NOFOLLOW") or os.open not in os.supports_dir_fd or os.mkdir not in os.supports_dir_fd:
        raise SetupError("Required Linux directory-FD support is unavailable.")

def dir_flags():
    return os.O_RDONLY | os.O_DIRECTORY | os.O_NOFOLLOW

@contextlib.contextmanager
def trusted_root_directory(path):
    """Walk root-owned ancestors with directory FDs, never following a symlink."""
    fd = os.open("/", dir_flags())
    try:
        for part in Path(path).parts[1:]:
            if part in {".", "..", ""}:
                raise SetupError("Invalid internal root directory.")
            try:
                child = os.open(part, dir_flags(), dir_fd=fd)
            except FileNotFoundError:
                os.mkdir(part, 0o700, dir_fd=fd)
                child = os.open(part, dir_flags(), dir_fd=fd)
            info = os.fstat(child)
            if info.st_uid != 0 or stat.S_IMODE(info.st_mode) & 0o022:
                os.close(child)
                raise SetupError("Root preparation path is not exclusively administrator-controlled.")
            os.close(fd)
            fd = child
        yield fd
    finally:
        os.close(fd)

@contextlib.contextmanager
def state_lock():
    import fcntl
    with trusted_root_directory(STATE_ROOT) as fd:
        lock = os.open(".lock", os.O_RDWR | os.O_CREAT | os.O_NOFOLLOW, 0o600, dir_fd=fd)
        try:
            info = os.fstat(lock)
            if not stat.S_ISREG(info.st_mode) or info.st_uid != 0 or info.st_nlink != 1 or stat.S_IMODE(info.st_mode) & 0o077:
                raise SetupError("Unsafe preparation lock file.")
            fcntl.flock(lock, fcntl.LOCK_EX)
            yield fd
        finally:
            os.close(lock)

def read_state(fd):
    try:
        file = os.open(STATE_FILE, os.O_RDONLY | os.O_NOFOLLOW, dir_fd=fd)
    except FileNotFoundError:
        return None
    try:
        info = os.fstat(file)
        if not stat.S_ISREG(info.st_mode) or info.st_uid != 0 or info.st_nlink != 1 or stat.S_IMODE(info.st_mode) & 0o077 or info.st_size > 16384:
            raise SetupError("Unsafe preparation state file.")
        return json.loads(os.read(file, 16385).decode("utf-8"))
    finally:
        os.close(file)

def save_state(fd, value):
    file = os.open(STATE_FILE, os.O_WRONLY | os.O_CREAT | os.O_EXCL | os.O_NOFOLLOW, 0o600, dir_fd=fd)
    try:
        with os.fdopen(file, "w", encoding="utf-8", closefd=False) as stream:
            json.dump(value, stream)
            stream.write("\n")
            stream.flush()
            os.fsync(file)
    finally:
        os.close(file)

def existing_identity(config, state):
    import pwd
    try:
        identity = pwd.getpwnam(config["masterUser"])
    except KeyError:
        if state is not None:
            raise SetupError("Managed account is missing; ask the host operator to inspect the recorded UID before recovery.")
        return None
    if state != {"schemaVersion": 1, "user": config["masterUser"], "uid": identity.pw_uid, "gid": identity.pw_gid}:
        raise SetupError("Refusing to adopt/modify an existing unmanaged Linux account.")
    validate_identity(identity, config, os.getgrouplist(identity.pw_name, identity.pw_gid))
    return identity

@contextlib.contextmanager
def private_child(parent, name, identity, allow_root_new=True):
    """Create/open a direct child; operate on its FD, without recursive chmod/chown."""
    created = False
    try:
        child = os.open(name, dir_flags(), dir_fd=parent)
    except FileNotFoundError:
        os.mkdir(name, 0o700, dir_fd=parent)
        child = os.open(name, dir_flags(), dir_fd=parent)
        created = True
    try:
        info = os.fstat(child)
        if info.st_uid != identity.pw_uid and not (created and allow_root_new and info.st_uid == 0):
            raise SetupError("Refusing a directory owned by a different identity.")
        if created:
            os.fchown(child, identity.pw_uid, identity.pw_gid)
        os.fchmod(child, 0o700)
        yield child
    finally:
        os.close(child)

def create_account(config):
    import pwd
    import grp
    with state_lock() as fd:
        identity = existing_identity(config, read_state(fd))
        if identity is not None:
            return identity
        try:
            grp.getgrnam(config["masterUser"])
        except KeyError:
            pass
        else:
            raise SetupError("A same-name group already exists; refusing to reuse it.")
        with trusted_root_directory("/home") as homes:
            try:
                os.stat(config["masterUser"], dir_fd=homes, follow_symlinks=False)
            except FileNotFoundError:
                pass
            else:
                raise SetupError("Home path already exists; refusing to change its ownership.")
        if not Path(USERADD).is_file():
            raise SetupError("Ubuntu useradd is unavailable.")
        # No shell, user-supplied UID/GID, supplementary groups, password or command string.
        subprocess.run(useradd_command(config), check=True, stdin=subprocess.DEVNULL,
                       stdout=subprocess.PIPE, stderr=subprocess.PIPE,
                       env={"PATH": "/usr/sbin:/usr/bin:/sbin:/bin", "LC_ALL": "C.UTF-8"})
        identity = pwd.getpwnam(config["masterUser"])
        validate_identity(identity, config, os.getgrouplist(identity.pw_name, identity.pw_gid))
        save_state(fd, {"schemaVersion": 1, "user": config["masterUser"], "uid": identity.pw_uid, "gid": identity.pw_gid})
        return identity

def install_public_key(home_fd, identity, key):
    with private_child(home_fd, ".ssh", identity) as ssh:
        try:
            file = os.open("authorized_keys", os.O_WRONLY | os.O_CREAT | os.O_EXCL | os.O_NOFOLLOW, 0o600, dir_fd=ssh)
        except FileExistsError:
            file = os.open("authorized_keys", os.O_RDONLY | os.O_NOFOLLOW | os.O_NONBLOCK, dir_fd=ssh)
            try:
                info = os.fstat(file)
                if not stat.S_ISREG(info.st_mode) or info.st_uid != identity.pw_uid or info.st_nlink != 1 or stat.S_IMODE(info.st_mode) & 0o077 or info.st_size > 65536:
                    raise SetupError("Unsafe existing authorized_keys; refusing to modify it.")
                existing = os.read(file, 65537).decode("ascii")
                if key.strip() not in existing.splitlines():
                    raise SetupError("Existing authorized_keys differs; manage it explicitly, not by overwriting.")
            finally:
                os.close(file)
        else:
            try:
                with os.fdopen(file, "w", encoding="ascii", closefd=False) as stream:
                    stream.write(key)
                    stream.flush()
                    os.fsync(file)
                os.fchown(file, identity.pw_uid, identity.pw_gid)
                os.fchmod(file, 0o600)
            finally:
                os.close(file)

def configure_permissions(config, key):
    with state_lock() as fd:
        identity = existing_identity(config, read_state(fd))
        if identity is None:
            raise SetupError("Create the managed MASTER first.")
        with trusted_root_directory("/home") as homes:
            with private_child(homes, config["masterUser"], identity) as home:
                with private_child(home, config["workspaceName"], identity) as workspace:
                    with private_child(workspace, ".local", identity):
                        pass
                for name in ["deployment-packages", "toolchains"]:
                    with private_child(home, name, identity):
                        pass
                if key:
                    install_public_key(home, identity, key)

def main(action="prepare", argv=None):
    parser = argparse.ArgumentParser(description="MASTER preparation draft; no sudo/Broker authority is installed.")
    parser.add_argument("--config", type=Path, default=CONFIG_PATH, help="default config is beside the script, independent of cwd")
    mode = parser.add_mutually_exclusive_group()
    mode.add_argument("--dry-run", action="store_true", help="read-only plan (also the default)")
    mode.add_argument("--apply", action="store_true", help="apply as the existing root/sudo operator on Ubuntu")
    args = parser.parse_args(argv)
    try:
        config = load_config(args.config)
        result = plan(config, action)
        if not args.apply:
            print(json.dumps({"mode": "dry-run", **result}, ensure_ascii=False, indent=2))
            return 0
        require_environment()
        # Validate optional key before any account or filesystem mutation.
        key = read_public_key(config)
        os.umask(0o077)
        if action in {"create-user", "prepare"}:
            create_account(config)
        if action in {"configure-permissions", "prepare"}:
            configure_permissions(config, key)
        configured = action in {"configure-permissions", "prepare"}
        print(json.dumps({"mode": "applied", **result,
                          "accountCreatedOrVerified": action in {"create-user", "prepare"},
                          "directoriesPrepared": configured,
                          "sshPublicKeyInstalledOrVerified": configured and bool(key)}, ensure_ascii=False, indent=2))
        if not (configured and key):
            print("Login not configured by this tool. The host operator must set a password or install a public key before handing over MASTER.")
        print("System-level delegation is PENDING. MASTER is not yet authorized to install services or create other Linux users.")
        return 0
    except (SetupError, OSError, ValueError, subprocess.CalledProcessError) as exc:
        # Do not dump subprocess streams, public keys or credentials.
        detail = str(exc) if isinstance(exc, SetupError) else type(exc).__name__
        print("MASTER preparation stopped: " + detail, file=sys.stderr)
        print("No automatic deletion/rollback. If apply had begun, inspect the account/state before rerunning.", file=sys.stderr)
        return 1
