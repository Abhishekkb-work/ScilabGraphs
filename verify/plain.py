"""Runs examples in an ordinary Scilab process with none of this app's code loaded, as the reference to compare with.
Reads JSON lines {i, code} and writes JSON lines {i, out, err, how}."""
import json
import os
import pty
import re
import select
import signal
import subprocess
import sys
import termios
import time

LIMIT = float(sys.argv[1])


class Plain:
    def tty(self):
        m, s = pty.openpty()
        a = termios.tcgetattr(s)
        a[1] &= ~termios.OPOST
        a[3] &= ~termios.ECHO
        termios.tcsetattr(s, termios.TCSANOW, a)
        return m, s

    def start(self):
        self.o, o = self.tty()
        self.e, e = self.tty()
        self.p = subprocess.Popen(['/opt/scilab/bin/scilab', '-nw', '-nb'], stdin=subprocess.PIPE, stdout=o, stderr=e,
                                  env=dict(os.environ, DISPLAY=':9', TERM='dumb'), cwd='/tmp/w', start_new_session=True)
        os.close(o)
        os.close(e)
        self.run('lines(0, 100); loadXcosLibs(); clear ans;', 90)

    def stop(self):
        try:
            os.killpg(self.p.pid, signal.SIGKILL)
        except ProcessLookupError:
            pass
        self.p.wait()
        os.close(self.o)
        os.close(self.e)

    def run(self, code, limit):
        mark = os.urandom(6).hex()
        data = (code.rstrip('\n') + f'\nmprintf("<%s>","{mark}");\n').encode()
        end = time.time() + limit
        out = {self.o: b'', self.e: b''}
        fd = self.p.stdin.fileno()
        os.set_blocking(fd, False)
        while time.time() < end:
            r, w, _ = select.select([self.o, self.e], [fd] if data else [], [], 0.2)
            if w:
                try:
                    data = data[os.write(fd, data[:4096]):]
                except (BlockingIOError, BrokenPipeError):
                    pass
            for f in r:
                try:
                    out[f] += os.read(f, 65536)
                except OSError:
                    pass
            if len(out[self.o]) > 3_000_000:
                return out, 'big'
            if f'<{mark}>'.encode() in out[self.o]:
                while select.select([self.e], [], [], 0.01)[0]:
                    try:
                        out[self.e] += os.read(self.e, 65536)
                    except OSError:
                        break
                out[self.o] = out[self.o].replace(f'<{mark}>'.encode(), b'')
                return out, 'done'
            if self.p.poll() is not None and not r:
                return out, 'exit' if self.p.returncode == 0 else 'crash'
        return out, 'timeout'


os.makedirs('/tmp/w', exist_ok=True)
subprocess.Popen(['Xvfb', ':9', '-screen', '0', '1280x1024x24', '-nolisten', 'tcp'], stderr=subprocess.DEVNULL)
time.sleep(1)
s = Plain()
s.start()
for line in sys.stdin:
    q = json.loads(line)
    out, how = s.run(q['code'], LIMIT)
    print(json.dumps({'i': q['i'], 'out': out[s.o].decode('utf-8', 'replace'), 'err': out[s.e].decode('utf-8', 'replace'), 'how': how}), flush=True)
    if how != 'done' or s.run(q['after'], 20)[1] != 'done':
        s.stop()
        subprocess.run('rm -rf /tmp/w/* /tmp/SCI_TMP*', shell=True)
        s.start()
