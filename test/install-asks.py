# What install.sh asks at the end, in real terminals: python3 test/install-asks.py <install.sh> <program>. Called by install.sh here.
# It has to end by itself in every one of them.
import json, os, pty, select, shutil, signal, subprocess, sys, tempfile, time

installer, program = map(os.path.abspath, sys.argv[1:3])
base = tempfile.mkdtemp()
stub = base + "/stub"
os.mkdir(stub)
shutil.copy(program, stub + "/shikigami")
subprocess.check_call(["tar", "czf", stub + "/f.tar.gz", "-C", stub, "shikigami"])
with open(stub + "/gh", "w") as f:
    f.write('#!/bin/sh\nwhile [ "$1" != "-p" ]; do shift; done\ncp "%s/f.tar.gz" "$2"\nshasum -a 256 "$2" > "$2.sha256"\n' % stub)
os.chmod(stub + "/gh", 0o755)
PROMPT = b"Skipped after 30 seconds"
# As a terminal left it that had only shown the first explanation: nobody said yes.
TOLD = {"on": True, "asked": 1, "seen": 1}
FIRST = b"May we count these things?"


def run(name, asked, state, typed=None, env={}, command='cat "%s" | sh' % installer, terminal=True, before=None):
    home = base + "/" + name
    kept = home + "/.shikigami/stats.json"
    os.makedirs(home + "/.shikigami")
    if before:
        with open(kept, "w") as f:
            json.dump(before, f)
    env = {"HOME": home, "PATH": stub + ":/usr/bin:/bin:/usr/sbin:/sbin", "TERM": "xterm", "SHELL": "/bin/sh", "SHIKIGAMI_LANG": "en",
           "SHIKIGAMI_INSTALL_APP": "0", "SHIKIGAMI_INSTALL_DIR": home + "/bin", "SHIKIGAMI_NO_UPDATE_CHECK": "1", "SHIKIGAMI_APP_DIR": base + "/apps", **env}
    out, code, end = b"", None, time.time() + 120
    if terminal:
        pid, fd = pty.fork()
        if pid == 0:
            os.chdir(home)
            os.execve("/bin/sh", ["sh", "-c", command], env)
        while time.time() < end:
            if not select.select([fd], [], [], 0.3)[0]:
                continue
            try:
                more = os.read(fd, 65536)
            except OSError:
                more = b""
            if not more:
                break
            out += more
            if typed is not None and PROMPT in out:
                os.write(fd, typed)
                typed = None
        else:
            os.killpg(pid, signal.SIGKILL)
            code = "it did not end"
        code = code or os.waitpid(pid, 0)[1]
    else:
        p = subprocess.run(["sh", "-c", command], env=env, cwd=home, stdin=subprocess.DEVNULL, stdout=subprocess.PIPE, stderr=subprocess.STDOUT, start_new_session=True, timeout=120)
        out, code = p.stdout, p.returncode
    said = None
    if os.path.exists(kept):
        with open(kept) as f:
            said = json.load(f)
        said = (said["on"], said.get("asked"))
    if (code, PROMPT in out, FIRST in out, said) != (0, asked, asked, state):
        sys.exit("%s: exit %s, asked %s, now %s\n%s" % (name, code, PROMPT in out, said, out.decode(errors="replace")))


try:
    run("yes", True, (True, 2), b"y\n")
    run("return", True, (False, None), b"\n")
    run("silent", True, None)
    run("end-of-input", True, None, b"\x04")
    run("told-yes", True, (True, 2), b"y\n", before=TOLD)
    run("told-no", True, (False, None), b"\n", before=TOLD)
    run("told-end-of-input", True, None, b"\x04", before=TOLD)
    run("said-no", False, (False, None), before={"on": False})
    run("session", False, None, env={"CLAUDECODE": "1"})
    run("ci", False, None, env={"CI": "1"})
    run("blocked", False, (False, None), env={"DO_NOT_TRACK": "1"})
    run("no-terminal", False, None, terminal=False)
    run("background", False, None, command='set -m; cat "%s" | sh & wait $!' % installer)
finally:
    shutil.rmtree(base)
