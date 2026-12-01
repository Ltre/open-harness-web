"""MASTER setup draft tests: portable validation/preview and fail-closed behavior.
These tests do not claim Linux useradd, ownership, SSH or sudo integration passed.
"""
import base64
import copy
import importlib.util
import json
from pathlib import Path
import subprocess
import stat
import sys
import tempfile
from types import SimpleNamespace
import unittest
from unittest.mock import patch

ROOT = Path(__file__).resolve().parents[2]
TOOL = ROOT / "tool/linux-master-setup"
sys.path.insert(0, str(TOOL))
import master_setup as setup

def config():
    return json.loads((TOOL / "master-config.example.json").read_text("utf-8"))

def sample_key():
    def string(raw):
        return len(raw).to_bytes(4, "big") + raw
    blob = string(b"ssh-ed25519") + string(bytes(range(32)))
    return "ssh-ed25519 " + base64.b64encode(blob).decode("ascii")

class MasterSetupTests(unittest.TestCase):
    def test_default_config_and_exact_directory_scope(self):
        value=setup.validate_config(config())
        result=setup.plan(value,"prepare")
        self.assertEqual(result["home"],"/home/ohw-master")
        self.assertEqual(result["workspace"],"/home/ohw-master/open-harness-web")
        self.assertTrue(all(p.startswith("/home/ohw-master") for p in result["privateDirectories"]))
        self.assertFalse(result["sudoGranted"])
        self.assertFalse(result["brokerInstalled"])

    def test_reserved_and_injected_names_rejected(self):
        for name in ["root","ubuntu","-bad","../../etc","name;id","NAME","a b","aa"]:
            with self.subTest(name=name):
                value=config();value["masterUser"]=name
                with self.assertRaises(setup.SetupError):setup.validate_config(value)

    def test_unknown_config_cannot_add_hidden_privileges(self):
        value=config();value["sudo"]="ALL"
        with self.assertRaises(setup.SetupError):setup.validate_config(value)

    def test_incomplete_or_unsupported_config_rejected(self):
        for field,value in [("schemaVersion",2),("schemaVersion",True),("sudoActions",None)]:
            with self.subTest(field=field):
                cfg=config();cfg[field]=value
                with self.assertRaises(setup.SetupError):setup.validate_config(cfg)
        cfg=config();del cfg["masterUser"]
        with self.assertRaises(setup.SetupError):setup.validate_config(cfg)

    def test_workspace_traversal_rejected(self):
        for name in ["../elsewhere","/etc",".","..","a/b","x\\y"]:
            with self.subTest(name=name):
                value=config();value["workspaceName"]=name
                with self.assertRaises(setup.SetupError):setup.validate_config(value)

    def test_undecided_authority_never_silently_applied(self):
        for name,value in [("managerUser","manager"),("webUser","web"),("privilegedHelper","/bin/bash"),("sudoActions",["ALL"])]:
            with self.subTest(name=name):
                cfg=config();cfg[name]=value
                with self.assertRaises(setup.SetupError):setup.validate_config(cfg)

    def test_public_key_path_must_be_linux_absolute(self):
        for path in ["relative.pub","C:\\key.pub","/root/key.pub\n/etc/shadow"]:
            cfg=config();cfg["sshPublicKeyFile"]=path
            with self.assertRaises(setup.SetupError):setup.validate_config(cfg)

    def test_public_key_canonicalizes_without_installing_comments(self):
        key=sample_key()
        self.assertEqual(setup.parse_public_key((key+" user@host\n").encode()),key+"\n")

    def test_key_options_private_keys_and_multiline_rejected(self):
        key=sample_key()
        for text in ['command="sh" '+key,key+"\n"+key,"-----BEGIN OPENSSH PRIVATE KEY-----","ssh-ed25519 !","ssh-rsa "+key.split()[1]]:
            with self.subTest(kind=text[:20]):
                with self.assertRaises(setup.SetupError):setup.parse_public_key(text.encode())

    def test_nonregular_key_source_is_nonblocking_and_rejected_before_read(self):
        cfg=config();cfg["sshPublicKeyFile"]="/root/public-key"
        with patch.object(setup.os,"O_NONBLOCK",2048,create=True),patch.object(setup.os,"open",return_value=42) as opened,patch.object(setup.os,"fstat",return_value=SimpleNamespace(st_mode=stat.S_IFIFO,st_size=0)),patch.object(setup.os,"read",side_effect=AssertionError("read FIFO")),patch.object(setup.os,"close"):
            with self.assertRaises(setup.SetupError):setup.read_public_key(cfg)
            self.assertTrue(opened.call_args.args[1]&2048)

    def test_privileged_or_mismatched_existing_identity_rejected(self):
        good=SimpleNamespace(pw_uid=1200,pw_gid=1200,pw_dir="/home/ohw-master",pw_shell="/bin/bash")
        setup.validate_identity(good,config(),[1200])
        for attr,value,groups in [("pw_uid",0,[1200]),("pw_gid",0,[0]),("pw_dir","/root",[1200]),("pw_shell","/bin/sh",[1200]),("pw_uid",1200,[1200,27])]:
            bad=copy.copy(good);setattr(bad,attr,value)
            with self.assertRaises(setup.SetupError):setup.validate_identity(bad,config(),groups)

    def test_useradd_argv_has_no_extra_groups_or_command_string(self):
        args=setup.useradd_command(config())
        self.assertEqual(args[0],"/usr/sbin/useradd")
        self.assertEqual(args[-1],"ohw-master")
        self.assertNotIn("--groups",args)
        self.assertEqual(args[args.index("--password")+1],"!")
        self.assertIn("--no-create-home",args)

    def test_all_entrypoints_default_preview_from_unrelated_cwd(self):
        with tempfile.TemporaryDirectory() as cwd:
            before=set(Path(cwd).iterdir())
            for name in ["prepare-master.py","create-master-user.py","configure-master-permissions.py"]:
                result=subprocess.run([sys.executable,str(TOOL/name)],cwd=cwd,text=True,capture_output=True)
                self.assertEqual(result.returncode,0,result.stderr)
                value=json.loads(result.stdout)
                self.assertEqual(value["mode"],"dry-run")
                self.assertEqual(value["workspace"],"/home/ohw-master/open-harness-web")
            self.assertEqual(set(Path(cwd).iterdir()),before)

    def test_preview_never_calls_privileged_mutations(self):
        with patch.object(setup,"create_account",side_effect=AssertionError("mutation")),patch.object(setup,"configure_permissions",side_effect=AssertionError("mutation")),patch("builtins.print"):
            self.assertEqual(setup.main("prepare",["--dry-run"]),0)

    def test_apply_fails_before_mutation_on_non_linux(self):
        with patch.object(setup.sys,"platform","win32"),patch.object(setup,"create_account",side_effect=AssertionError("mutation")),patch("builtins.print"):
            self.assertEqual(setup.main("prepare",["--apply"]),1)

    def test_invalid_optional_key_stops_before_account_creation(self):
        with patch.object(setup,"require_environment"),patch.object(setup,"read_public_key",side_effect=setup.SetupError("bad key")),patch.object(setup,"create_account",side_effect=AssertionError("mutation")),patch("builtins.print"):
            self.assertEqual(setup.main("prepare",["--apply"]),1)

if __name__=="__main__":
    unittest.main(verbosity=2)
