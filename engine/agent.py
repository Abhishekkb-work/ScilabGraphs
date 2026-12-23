"""Runs inside one session's container and owns that session's Scilab process.

Talks JSON lines on standard input and output. See docs/2026-12-22-plan.md for the protocol.
Nothing here is a security boundary: user code runs as the same user. The container is the boundary.
"""
import base64
import collections
import json
import math
import os
import pty
import re
import select
import shutil
import signal
import subprocess
import sys
import termios
import time
import zipfile

WORK = '/home/user/work'
RUN = '/run/sw'
HOME = WORK + '/.Scilab'  # Scilab's own settings folder, kept with the user's files
RUN_LIMIT = float(os.environ.get('SW_RUN_SECONDS', '300'))
OUT_LIMIT = 2_000_000
FILE_LIMIT = 20_000_000
STOP_GRACE = 5
IDLE_AFTER = 4  # seconds without work before the manager is told that this container can be paused
HALT = signal.SIGRTMIN + 5  # see halt.c
TOKEN = os.urandom(12).hex()
MARK = re.compile(rb'\x1b\]sw;' + TOKEN.encode() + rb';(\w+);([^\x07]*)\x07')
MARK_START = b'\x1b]sw;'
# Scilab adds the call stack of its last caught error to the next message, which would show this app's own helpers.
OWN_TRACE = re.compile(rb'(?:at line +\d+ of [^\n]*\n)*at line +\d+ of function +sw_call [^\n]*\n|at line +\d+ of function +\w+ +\( /opt/sw/[^\n]*\n')

# clc, clc(n) and tohome print these terminal codes.
WIPE = re.compile(rb'\x1b\[2J(?:\x1b\[0;0H)?|\x1b\[(\d+)A\x1b\[J(?:\x1b\[A)?')
# "clear all" is a habit from other tools. In Scilab it only clears a variable called "all".
CLEAR_ALL = re.compile(r'(?m)^((?:[^\'"/\n]*[;,])?[ \t]*clear)([ \t]+all)(?=[ \t]*(?:[;,]|//|\r?$))')


class Fail(Exception):
    pass


def finite(v):
    """JSON has no infinity or NaN, so they travel as text."""
    if isinstance(v, float) and not math.isfinite(v):
        return 'NaN' if v != v else ('Inf' if v > 0 else '-Inf')
    if isinstance(v, list):
        return [finite(x) for x in v]
    if isinstance(v, dict):
        return {k: finite(x) for k, x in v.items()}
    return v


def send(msg):
    data = (json.dumps(msg, separators=(',', ':')) + '\n').encode()
    while data:
        data = data[os.write(1, data):]


# ---------------------------------------------------------------- unfinished input

OPEN = {'if', 'for', 'while', 'select', 'switch', 'try', 'function', 'classdef', 'properties', 'methods', 'enumeration'}
CLOSE = {'end', 'endfunction'}


def unfinished(code):
    """True when code that failed to parse looks like it only needs more lines."""
    depth = 0
    brackets = 0
    i = 0
    n = len(code)
    word = re.compile(r'[A-Za-z_%#?$][\w#?$]*')
    prev = ''
    while i < n:
        c = code[i]
        if code.startswith('//', i):
            j = code.find('\n', i)
            i = n if j < 0 else j
            continue
        if code.startswith('/*', i):
            j = code.find('*/', i + 2)
            if j < 0:
                return True
            i = j + 2
            continue
        if c == '"' or (c == "'" and not re.match(r"[\w\])}'.$]", prev or ' ')):
            j = i + 1
            while j < n and code[j] != '\n':
                if code[j] in '"\'':
                    if j + 1 < n and code[j + 1] in '"\'':
                        j += 2
                        continue
                    break
                j += 1
            i = j + 1
            prev = '"'
            continue
        if c in '([{':
            brackets += 1
        elif c in ')]}':
            brackets -= 1
        elif c.isalpha() or c in '_%':
            m = word.match(code, i)
            if m:
                w = m.group()
                if brackets <= 0 and prev != '.':
                    if w in OPEN:
                        depth += 1
                    elif w in CLOSE:
                        depth -= 1
                i = m.end()
                prev = w[-1]
                continue
        if not c.isspace():
            prev = c
        elif c == ' ':
            prev = ' '
        i += 1
    last = re.sub(r'//.*', '', code.rstrip('\n').split('\n')[-1]).rstrip()
    return depth > 0 or brackets > 0 or last.endswith('..')


# ---------------------------------------------------------------- files

def inside(path):
    full = os.path.realpath(os.path.join(WORK, path.lstrip('/')))
    if full != WORK and not full.startswith(WORK + '/'):
        raise Fail('That path is outside your files.')
    return full


def version(full):
    s = os.stat(full)
    return f'{s.st_mtime_ns}-{s.st_size}'


def fs_ls(q):
    out = []
    for base, dirs, files in os.walk(WORK):
        dirs[:] = sorted(d for d in dirs if d != 'lost+found' and not d.startswith('.'))
        rel = os.path.relpath(base, WORK)
        rel = '' if rel == '.' else rel + '/'
        out += [{'path': rel + d, 'dir': True} for d in dirs]
        for f in sorted(files):
            try:
                s = os.lstat(os.path.join(base, f))
                out.append({'path': rel + f, 'dir': False, 'size': s.st_size, 'time': int(s.st_mtime * 1000)})
            except OSError:
                pass
        if len(out) > 5000:
            break
    u = shutil.disk_usage(WORK)
    return {'files': out[:5000], 'used': u.used, 'total': u.used + u.free}


def fs_read(q):
    full = inside(q['path'])
    if not os.path.isfile(full):
        raise Fail('That file no longer exists.')
    if os.path.getsize(full) > FILE_LIMIT:
        raise Fail('This file is over 20 MB, which is too large to open here. Scilab code can still read it.')
    with open(full, 'rb') as f:
        data = f.read()
    ver = version(full)
    if not q.get('binary'):
        try:
            return {'text': data.decode('utf-8'), 'ver': ver}
        except UnicodeDecodeError:
            pass
    return {'base64': base64.b64encode(data).decode(), 'ver': ver}


def fs_write(q):
    full = inside(q['path'])
    data = base64.b64decode(q['base64']) if 'base64' in q else q['text'].encode()
    if len(data) > FILE_LIMIT:
        raise Fail('Files are limited to 20 MB each.')
    if q.get('base') and os.path.exists(full) and version(full) != q['base']:
        return {'conflict': True}
    if q.get('new') and os.path.exists(full):
        raise Fail('A file with that name already exists.')
    os.makedirs(os.path.dirname(full), exist_ok=True)
    tmp = full + '.saving'
    try:
        with open(tmp, 'wb') as f:
            f.write(data)
        os.replace(tmp, full)
    except OSError as e:
        if os.path.exists(tmp):
            os.unlink(tmp)
        raise Fail('Your storage is full. Delete some files, then save again.' if e.errno in (28, 122) else str(e))
    return {'ver': version(full)}


def fs_mkdir(q):
    os.makedirs(inside(q['path']), exist_ok=False)
    return {}


def fs_mv(q):
    src, dst = inside(q['path']), inside(q['to'])
    if os.path.exists(dst):
        raise Fail('Something with that name already exists.')
    os.rename(src, dst)
    return {}


def fs_rm(q):
    full = inside(q['path'])
    if full == WORK:
        raise Fail('The top folder cannot be deleted.')
    shutil.rmtree(full) if os.path.isdir(full) else os.unlink(full)
    return {}


def fs_zip(q):
    path = '/tmp/all-files.zip'
    total = 0
    with zipfile.ZipFile(path, 'w', zipfile.ZIP_DEFLATED) as z:
        for f in fs_ls({})['files']:
            full = inside(f['path'])
            if not f['dir'] and os.path.isfile(full):
                total += os.path.getsize(full)
                if total > 60_000_000:
                    raise Fail('Your files are over 60 MB together. Download the largest ones separately, then try again.')
                z.write(full, f['path'])
    with open(path, 'rb') as h:
        data = h.read()
    os.unlink(path)
    return {'base64': base64.b64encode(data).decode()}


FILES = {'zip': fs_zip, 'ls': fs_ls, 'read': fs_read, 'write': fs_write, 'mkdir': fs_mkdir, 'mv': fs_mv, 'rm': fs_rm}


# ---------------------------------------------------------------- engine

class Engine:
    def __init__(self):
        self.proc = None
        self.jobs = collections.deque()
        self.job = None
        self.n = 0
        self.level = 0
        self.ready = False
        self.version = ''

    def start(self):
        for fd in ('out', 'err'):
            if hasattr(self, fd):
                os.close(getattr(self, fd))
        self.out, out = self.tty()
        self.err, err = self.tty()
        env = dict(os.environ, DISPLAY=':9', SW_TOKEN=TOKEN, TERM='dumb', LD_PRELOAD='/opt/sw/halt.so', HOME='/home/user', SCIHOME=HOME)
        self.proc = subprocess.Popen(
            ['/opt/scilab/bin/scilab', '-nw', '-nb', '-scihome', HOME, '-f', '/opt/sw/start.sce'],
            stdin=subprocess.PIPE, stdout=out, stderr=err, cwd=WORK, env=env, start_new_session=True)
        os.close(out)
        os.close(err)
        os.set_blocking(self.proc.stdin.fileno(), False)
        self.wq = b''
        self.buf = b''
        self.errbuf = b''
        self.level = 0
        self.ready = False
        self.job = None
        self.told = False
        self.quiet = time.time()

    @staticmethod
    def tty():
        m, s = pty.openpty()
        a = termios.tcgetattr(s)
        a[1] &= ~termios.OPOST
        a[3] &= ~termios.ECHO
        termios.tcsetattr(s, termios.TCSANOW, a)
        return m, s

    def write(self, text):
        self.wq += text.encode()

    # -- jobs run one at a time, in order
    def add(self, job):
        self.jobs.append(job)
        self.next()

    def next(self):
        if self.job or not self.ready or not self.jobs:
            return
        self.told = False
        self.job = j = self.jobs.popleft()
        self.n += 1
        j['n'] = self.n
        j['t'] = time.time()
        if j['kind'] == 'call':
            with open(f'{RUN}/req-{self.n}.json', 'w') as f:
                json.dump(j['q'], f)
            self.write(f'sw_call("{j["op"]}",{self.n});\n')
        else:
            j['sent'] = 0
            j['cut'] = False
            j['error'] = False
            send({'ev': 'busy', 'id': j.get('id')})
            self.write(j['code'].rstrip('\n') + f'\nsw_state({self.n});\n')

    def call(self, op, q, done, fail):
        self.add({'kind': 'call', 'op': op, 'q': q, 'done': done, 'fail': fail})

    def run(self, code, rid=None, sim=False):
        self.add({'kind': 'exec', 'code': code, 'id': rid, 'sim': sim})

    # -- stopping
    def pid(self):
        r = subprocess.run(['pgrep', '-x', 'scilab-bin'], capture_output=True, text=True).stdout.split()
        return int(r[0]) if r else None

    def interrupt(self, keep, why='stopped'):
        j = self.job
        if not j or j['kind'] != 'exec':
            return
        j['stop'] = time.time()
        j['keep'] = keep
        j['why'] = why
        self.signal(HALT if j.get('sim') else signal.SIGINT)

    def signal(self, s):
        p = self.pid()
        if p:
            os.kill(p, s)

    def kill(self):
        try:
            os.killpg(self.proc.pid, signal.SIGKILL)
        except ProcessLookupError:
            pass
        self.proc.wait()

    def lost(self, reason):
        old, self.jobs = list(self.jobs), collections.deque()
        if self.job:
            old.insert(0, self.job)
        self.job = None
        self.ready = False
        for j in old:
            if j['kind'] == 'call':
                j['fail']('Scilab restarted.')
            else:
                send({'ev': 'done', 'id': j.get('id'), 'level': 0, 'error': True, 'why': reason})
        send({'ev': 'exit', 'reason': reason})

    def restart(self, reason):
        self.kill()
        self.lost(reason)
        self.start()

    # -- output
    def show(self, stream, data):
        j = self.job
        if not data or not self.ready or not j or j['kind'] != 'exec':
            return
        if stream == 'err':
            j['error'] = True
        if j['cut']:
            return
        j['sent'] += len(data)
        if j['sent'] > OUT_LIMIT:
            j['cut'] = True
            send({'ev': 'out', 'stream': 'note', 'text': '\nOutput is over 2 MB, so the rest of it is not shown. The code is still running.\n'})
            return
        at = 0
        for m in WIPE.finditer(data) if stream == 'out' else ():
            self.text(stream, data[at:m.start()])
            send({'ev': 'clear', 'lines': int(m.group(1)) - 1 if m.group(1) else 0})
            at = m.end()
        self.text(stream, data[at:])

    def text(self, stream, data):
        for a, b in self.job.get('names', ()):
            data = data.replace(a, b)
        if data:
            send({'ev': 'out', 'stream': stream, 'text': data.decode('utf-8', 'replace')})

    def flush_err(self):
        while select.select([self.err], [], [], 0)[0]:
            try:
                d = os.read(self.err, 65536)
            except OSError:
                break
            if not d:
                break
            self.show('err', OWN_TRACE.sub(b'', d))

    def feed(self, data):
        self.buf += data
        while True:
            m = MARK.search(self.buf)
            if not m:
                break
            self.show('out', self.buf[:m.start()])
            self.buf = self.buf[m.end():]
            self.flush_err()
            self.mark(m.group(1).decode(), m.group(2).decode('utf-8', 'replace'))
        # Keep back a marker that has only partly arrived.
        i = self.buf.rfind(b'\x1b')
        if i >= 0 and (MARK_START.startswith(self.buf[i:i + 5]) or self.buf[i:].startswith(MARK_START) or re.fullmatch(rb'\x1b\[[\d;]*', self.buf[i:])) and len(self.buf) - i < 65536:
            self.show('out', self.buf[:i])
            self.buf = self.buf[i:]
        else:
            self.show('out', self.buf)
            self.buf = b''

    def mark(self, kind, payload):
        j = self.job
        if kind == 'ready':
            self.version = payload
            self.ready = True
            send({'ev': 'ready', 'version': payload})
            self.next()
        elif kind == 'input' and j:
            j['waiting'] = True
            send({'ev': 'input', 'prompt': payload})
        elif kind == 'open' and j:
            send({'ev': 'open', 'what': payload})
        elif kind == 'call' and j and j['kind'] == 'call' and payload == str(j['n']):
            self.job = None
            f = f'{RUN}/res-{payload}.json'
            try:
                with open(f) as h:
                    r = json.load(h)
                if r['ok']:
                    v = r.get('r')
                    j['done'](finite(v[0] if v else None))
                else:
                    j['fail'](r['error'])
            except (OSError, ValueError, KeyError) as e:
                j['fail'](f'The engine returned an unreadable answer ({type(e).__name__}).')
            for g in (f, f'{RUN}/req-{payload}.json'):
                if os.path.exists(g):
                    os.unlink(g)
            self.next()
        elif kind == 'done' and j and j['kind'] == 'exec':
            n, level = payload.split(';')
            if int(n) != j['n']:
                return
            level = int(level)
            if j.get('stop') and level > 0 and not j['keep'] and not j.get('aborted'):
                j['aborted'] = True
                self.write(f'abort\nsw_state({j["n"]});\n')
                return
            self.level = level
            self.job = None
            send({'ev': 'done', 'id': j.get('id'), 'level': level, 'error': j['error'],
                  'why': j.get('why') if j.get('stop') else None, 'ms': int((time.time() - j['t']) * 1000)})
            self.next()

    def tick(self):
        j = self.job
        if self.proc.poll() is not None:
            self.lost('Scilab closed.' if self.proc.returncode == 0 else 'Scilab stopped unexpectedly.')
            self.start()
            return
        if not j:
            if self.ready and not self.told and not self.wq and time.time() - self.quiet > IDLE_AFTER:
                # The count lets the manager see that nothing it has sent is still on its way.
                self.told = True
                send({'ev': 'idle', 'seen': SEEN[0]})
            return
        self.quiet = now = time.time()
        if j.get('stop'):
            if j.get('sim'):
                # The simulator clears its flag as it starts, so an early Stop is repeated.
                self.signal(HALT if now - j['stop'] < STOP_GRACE - 2 else signal.SIGINT)
            if now - j['stop'] > 1 and not j.get('again'):
                # Code that reads the console directly (mscanf, read) can swallow the marker, so ask once more.
                j['again'] = True
                self.write(f'\nsw_state({j["n"]});\n')
            if now - j['stop'] > STOP_GRACE and not j.get('stuck'):
                j['stuck'] = True
                if j['why'] == 'limit':
                    self.restart('The code passed the time limit and did not stop, so Scilab was restarted.')
                else:
                    send({'ev': 'stuck'})
        elif not j.get('waiting') and now - j['t'] > RUN_LIMIT:
            if j['kind'] == 'call':
                self.restart('A request took too long, so Scilab was restarted.')
            else:
                self.interrupt(False, 'limit')

    def answer(self, text):
        j = self.job
        if not j or not j.get('waiting'):
            raise Fail('Scilab is not waiting for input.')
        j['waiting'] = False
        j['t'] = time.time()
        self.write(text.replace('\n', ' ') + f'\nsw_state({j["n"]});\n')


# ---------------------------------------------------------------- requests

E = Engine()
SEEN = [0]


def quote(s):
    return '"' + s.replace('"', '""').replace("'", "''") + '"'


def syntax_message(text):
    """The check wraps code in one extra line, so line numbers are moved back by one."""
    return re.sub(r'(\d+)\.(\d+)(?:->(\d+)\.(\d+))?', lambda m: f'line {max(1, int(m.group(1)) - 1)}, column {m.group(2)}:', text, count=1) \
        if re.search(r'\d+\.\d+.*error', text) else text


def clear_all(code):
    """Makes "clear all" clear everything. The text keeps its length, so error positions stay right."""
    if re.search(r'\ball\s*=', code):
        return code
    while True:
        new = CLEAR_ALL.sub(lambda m: m.group(1) + ' ' * len(m.group(2)), code)
        if new == code:
            return code
        code = new


def refuse(rid, message):
    """Reports a syntax error in the same way as a run that failed. Nothing has been executed."""
    send({'ev': 'busy', 'id': rid})
    send({'ev': 'out', 'stream': 'err', 'text': message.rstrip() + '\n'})
    send({'ev': 'done', 'id': rid, 'level': E.level, 'error': True, 'why': None, 'ms': 0})


def do_exec(q, ok, fail):
    path = f'{RUN}/in.sce'
    code = clear_all(q['code'])
    with open(path, 'w') as f:
        f.write(code + '\n')

    def checked(r):
        if r['complete']:
            code_ = f'exec("{path}",0);' if len(code) > 30000 else code
            E.jobs.appendleft({'kind': 'exec', 'code': code_, 'id': q['id']})
            ok({})
        elif unfinished(code):
            ok({'more': True})
        else:
            ok({})
            refuse(q['id'], syntax_message(r['message']))
    E.call('check', {'path': path}, checked, fail)


def do_run(q, ok, fail):
    full = inside(q['path'])
    if not os.path.isfile(full):
        raise Fail('That file no longer exists.')

    def checked(r):
        ok({})
        if r['complete']:
            use, names = full, ()
            with open(full, encoding='utf-8', errors='surrogateescape') as f:
                text = f.read()
            if clear_all(text) != text and not re.search(r'get_absolute_file_path|get_file_path|mfilename', text):
                use = f'{RUN}/run/{os.path.basename(full)}'
                os.makedirs(f'{RUN}/run', exist_ok=True)
                with open(use, 'w', encoding='utf-8', errors='surrogateescape') as f:
                    f.write(clear_all(text))
                names = ((use.encode(), full.encode()),)
            E.jobs.appendleft({'kind': 'exec', 'code': f'exec({quote(use)},0);', 'id': q['id'], 'names': names})
        else:
            refuse(q['id'], syntax_message(r['message']))
    E.call('check', {'path': full}, checked, fail)


def do_image(q, ok, fail, op='figimg'):
    def done(r):
        p = r['path']
        with open(p, 'rb') as f:
            data = f.read()
        os.unlink(p)
        ok({'base64': base64.b64encode(data).decode()})
    E.call(op, q, done, fail)


def do_xsim(q, ok, fail):
    p = f'{RUN}/xsim.json'
    with open(p, 'w') as f:
        json.dump(q['diagram'], f)
    # Runs at the top level so that "To workspace" blocks create the user's variables.
    E.run(f'sw__d = sw_xbuild("{p}"); xcos_simulate(sw__d, 4); clear sw__d;', q['id'], sim=True)
    ok({})


def do_xsave(q, ok, fail):
    p = f'{RUN}/xsave.json'
    full = inside(q['path'])
    if not re.search(r'\.(zcos|ssp|xcos)$', full):
        raise Fail('Diagrams are saved as .zcos, .xcos or .ssp.')
    if q.get('base') and os.path.exists(full) and version(full) != q['base']:
        ok({'conflict': True})
        return
    with open(p, 'w') as f:
        json.dump(q['diagram'], f)
    E.call('xsave', {'json': p, 'path': full}, lambda r: ok({'ver': version(full)}), fail)


def do_xexport(q, ok, fail):
    p = f'{RUN}/xexport.json'
    with open(p, 'w') as f:
        json.dump(q['diagram'], f)
    do_image({'json': p}, ok, fail, 'xexport')


def do_xopen(q, ok, fail):
    full = inside(q['path'])
    keep = f'{RUN}/base-{os.urandom(6).hex()}{os.path.splitext(full)[1]}'
    shutil.copyfile(full, keep)
    ver = version(full)
    E.call('xopen', {'path': keep}, lambda r: ok(dict(r, ver=ver)), fail)


def do_xset(q, ok, fail):
    p = f'{RUN}/xset.json'
    with open(p, 'w') as f:
        json.dump({'block': q['block'], 'context': q.get('context', '')}, f)
    E.call('xset', {'json': p}, ok, fail)


def do_xparams(q, ok, fail):
    p = f'{RUN}/xparams.json'
    with open(p, 'w') as f:
        json.dump({'block': q['block'], 'context': q.get('context', '')}, f)
    E.call('xparams', {'json': p}, ok, fail)


CALLS = {'exec': do_exec, 'run': do_run, 'figimg': do_image, 'xsim': do_xsim, 'xsave': do_xsave, 'xopen': do_xopen,
         'xexport': do_xexport, 'xset': do_xset, 'xparams': do_xparams}
PLAIN = {'vars', 'figs', 'fig', 'warm', 'complete', 'toolboxes', 'settings'}


def handle(q):
    rid = q.get('id')
    SEEN[0] += 1
    E.told = False
    E.quiet = time.time()

    def ok(r):
        send({**(r if isinstance(r, dict) else {'value': r}), 'id': rid, 'ok': True})

    def fail(e):
        send({'id': rid, 'ok': False, 'error': e})

    try:
        op = q['op']
        if op in FILES:
            ok(FILES[op](q))
        elif op in CALLS:
            CALLS[op](q, ok, fail)
        elif op in PLAIN:
            E.call(op, q, ok, fail)
        elif op == 'var':
            if not re.fullmatch(r'[A-Za-z_%#?$!][\w#?$!]*((\.[A-Za-z]\w*)|(\(\d+\))|(\{\d+\}))*', q['name']):
                raise Fail('That is not a variable name.')
            E.call('var', q, ok, fail)
        elif op == 'interrupt':
            E.interrupt(bool(q.get('keep')))
            ok({})
        elif op == 'answer':
            E.answer(q['text'])
            ok({})
        elif op == 'restart':
            E.restart('Scilab was restarted.')
            ok({})
        elif op == 'hello':
            ok({'ready': E.ready, 'version': E.version, 'busy': bool(E.job and E.job['kind'] == 'exec'), 'level': E.level})
        else:
            raise Fail('Unknown request.')
    except Fail as e:
        fail(str(e))
    except (OSError, KeyError, ValueError, TypeError) as e:
        fail(e.strerror if isinstance(e, OSError) and e.strerror else f'Bad request ({type(e).__name__}).')


def main():
    os.makedirs(HOME, exist_ok=True)
    os.makedirs(WORK, exist_ok=True)
    subprocess.Popen(['Xvfb', ':9', '-screen', '0', '1280x1024x24', '-nolisten', 'tcp'],
                     stdin=subprocess.DEVNULL, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
    E.start()
    send({'ev': 'agent'})
    inbuf = b''
    while True:
        w = [E.proc.stdin.fileno()] if E.wq else []
        rd, wr, _ = select.select([0, E.out, E.err], w, [], 0.25)
        if wr:
            try:
                E.wq = E.wq[os.write(E.proc.stdin.fileno(), E.wq[:65536]):]
            except (BlockingIOError, BrokenPipeError):
                pass
        if E.out in rd:
            try:
                E.feed(os.read(E.out, 65536))
            except OSError:
                pass
        elif E.err in rd:
            E.flush_err()
        if 0 in rd:
            d = os.read(0, 1 << 20)
            if not d:
                E.kill()
                return
            inbuf += d
            while b'\n' in inbuf:
                line, inbuf = inbuf.split(b'\n', 1)
                if line.strip():
                    try:
                        handle(json.loads(line))
                    except ValueError:
                        send({'ev': 'bad'})
        E.tick()


if __name__ == '__main__':
    main()
