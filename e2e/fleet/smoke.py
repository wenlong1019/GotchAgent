"""Loopback-only GotchAgent acceptance test with a real tmux, Codex and a mock model."""
import json
import os
from concurrent.futures import ThreadPoolExecutor
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
import secrets
import signal
import socket
import subprocess
import sys
import tempfile
import threading
import time
import urllib.error
import urllib.request
import uuid

ROOT = Path(__file__).resolve().parents[2]
CLI = os.environ.get('GOTCHAGENT_CLI', str(ROOT / 'gotchagent'))


class Model(BaseHTTPRequestHandler):
    def log_message(self, *args):
        pass

    def do_POST(self):
        body = json.loads(self.rfile.read(int(self.headers['Content-Length'])))
        users = [x for x in body.get('input', []) if x.get('role') == 'user']
        marker = 'NATIVE' if 'FROM_NATIVE' in json.dumps(users[-1:]) else 'WEB'
        oid = str(uuid.uuid4())
        item = dict(type='message', role='assistant', id='msg_' + oid,
                    content=[dict(type='output_text', text='ACK_' + marker)])
        events = [dict(type='response.created', response=dict(id=oid)),
                  dict(type='response.output_item.added', output_index=0, item={**item, 'content': []}),
                  dict(type='response.content_part.added', output_index=0, content_index=0, item_id=item['id'], part=dict(type='output_text', text='')),
                  dict(type='response.output_text.delta', output_index=0, content_index=0, item_id=item['id'], delta='ACK_'),
                  dict(type='response.output_item.done', item=item),
                  dict(type='response.completed', response=dict(id=oid, usage=dict(input_tokens=1, output_tokens=1, total_tokens=2)))]
        self.send_response(200)
        self.send_header('Content-Type', 'text/event-stream')
        self.end_headers()
        for event in events:
            if event['type'] == 'response.output_item.done':
                time.sleep(1)
            self.wfile.write(('event: ' + event['type'] + '\ndata: ' + json.dumps(event) + '\n\n').encode())


def until(read, check, label, seconds=45):
    deadline = time.monotonic() + seconds
    last = None
    while time.monotonic() < deadline:
        try:
            last = read()
            if check(last):
                return last
        except (OSError, ValueError) as e:
            last = str(e)
        time.sleep(.3)
    raise AssertionError(f'{label}: {str(last)[:500]}')


def smoke(home):
    hh, work = home / 'gotchagent', home / 'work'
    work.mkdir()
    (home / '.tmux.conf').write_text('set -g base-index 1\nsetw -g pane-base-index 1\n')
    model = ThreadingHTTPServer(('127.0.0.1', 0), Model)
    threading.Thread(target=model.serve_forever, daemon=True).start()
    with socket.socket() as s:
        s.bind(('127.0.0.1', 0))
        port = s.getsockname()[1]
    url = f'http://127.0.0.1:{port}'
    env = dict(PATH=os.environ['PATH'], HOME=str(home), GOTCHAGENT_HOME=str(hh), TERM='xterm-256color',
               LANG='C.UTF-8', GOTCHAGENT_API_URL=url, GOTCHAGENT_LISTEN_HOST='127.0.0.1', GOTCHAGENT_LISTEN_PORT=str(port),
               CLI_API_TOKEN=secrets.token_hex(24), TMUX_TMPDIR=str(home), DEBUG='1')
    def run(*args):
        return subprocess.check_output([CLI, *args], env=env, text=True, cwd=ROOT, stderr=subprocess.STDOUT).strip()
    run('init', 'workspace', str(work))
    profile = hh / 'profiles/default'
    (profile / 'config.toml').write_text(f'''model = "mock-model"
model_provider = "mock"
approval_policy = "never"
sandbox_mode = "read-only"
check_for_update_on_startup = false
[model_providers.mock]
name = "GotchAgent test"
base_url = "http://127.0.0.1:{model.server_port}/v1"
wire_api = "responses"
requires_openai_auth = false
supports_websockets = false
[projects."{work}"]
trust_level = "trusted"
''')
    processes = []
    jwt = ''
    def api(path, body=None):
        req = urllib.request.Request(url + '/api' + path, headers={'Content-Type': 'application/json', 'Authorization': 'Bearer ' + jwt},
                                     data=None if body is None else json.dumps(body).encode())
        try:
            with urllib.request.urlopen(req, timeout=120) as r:
                return json.load(r)
        except urllib.error.HTTPError as e:
            raise OSError(f'{path}: {e.code} {e.read().decode()}') from e
    def action(kind, **kw):
        return api('/fleet/workspace', dict(action=kind, **kw))
    def ready():
        return until(lambda: action('status'), lambda v: v['ready'], 'pane attachment')
    def key(k):
        run('tmux', 'send-keys', '-t', 'workspace:0.0', k)
    def pane():
        return run('tmux', 'capture-pane', '-p', '-t', 'workspace:0.0')
    managed = '--managed' in sys.argv
    try:
        if managed:
            assert 'Running GotchAgent' in run('start')
            assert 'Running GotchAgent' in run('start')
            assert 'Restarted GotchAgent' in run('restart')
            assert 'Runner online' in run('status')
            assert run('token') == env['CLI_API_TOKEN']
            print('managed service startup, restart, token and status passed', flush=True)
        for args in [('hub',), ('runner', 'start-sync', '--workspace-root', str(work))]:
            if not managed:
                log = (home / (args[0] + '.log')).open('w')
                processes.append(subprocess.Popen([CLI, *args], env=env, cwd=ROOT, stdout=log, stderr=log, start_new_session=True))
                log.close()
            if args[0] == 'hub':
                login = until(lambda: api('/auth', {'accessToken': env['CLI_API_TOKEN']}), lambda v: 'token' in v, 'hub ready')
                try:
                    with urllib.request.urlopen(url + '/api/fleet', timeout=10):
                        raise AssertionError('unauthenticated fleet access')
                except urllib.error.HTTPError as e:
                    assert e.code == 401
                jwt = login['token']
        until(lambda: api('/machines'), lambda v: v['machines'], 'runner ready')
        assert len(api('/fleet')['agents']) == 1
        run('tmux', 'new-session', '-d', '-s', 'workspace', 'sleep', '180')
        try:
            action('open')
            raise AssertionError('unexpected takeover')
        except OSError as e:
            assert '409' in str(e)
        assert 'sleep' in run('tmux', 'display-message', '-p', '-t', 'workspace', '#{pane_current_command}')
        run('tmux', 'kill-session', '-t', 'workspace')
        with ThreadPoolExecutor(2) as pool:
            first, second = pool.map(lambda _: action('open'), range(2))
        assert first['runtimeId'] == second['runtimeId']
        state = ready()
        print('open, concurrent reopen and native attachment passed', flush=True)
        identity = run('tmux', 'display-message', '-p', '-t', 'workspace:0.0', '#{pane_id}')
        record_path = hh / 'codex-runtimes' / (state['runtimeId'] + '.json')
        def engine_identity():
            record = json.loads(record_path.read_text())
            return record['serverPid'], record['serverMarker']
        engine = engine_identity()
        sid = state['sessionId']
        path = '/sessions/' + sid + '/messages'
        api(path, dict(text='FROM_WEB', localId=str(uuid.uuid4())))
        until(lambda: api('/sessions/' + sid), lambda v: 'ACK_' in (v['session'].get('agentState', {}).get('fleetDrafts') or {}).values(), 'streamed draft')
        until(pane, lambda v: 'ACK_WEB' in v, 'Web turn in native terminal')
        key('FROM_NATIVE')
        time.sleep(.2)
        key('Enter')
        until(lambda: api(path), lambda v: 'ACK_NATIVE' in json.dumps(v), 'native turn in Web history')
        assert action('open')['threadId'] == state['threadId']
        print('bidirectional turns passed', flush=True)
        action('new', runtimeId=state['runtimeId'], sessionId=sid, version=state['version'])
        new = ready()
        assert new['runtimeId'] == state['runtimeId'] and new['threadId'] != state['threadId']
        assert identity == run('tmux', 'display-message', '-p', '-t', 'workspace:0.0', '#{pane_id}')
        action('resume', runtimeId=new['runtimeId'], sessionId=new['sessionId'], version=new['version'], target=sid)
        assert ready()['threadId'] == state['threadId']
        key('/new')
        time.sleep(.3)
        key('Enter')
        native = until(lambda: action('status'), lambda v: v['ready'] and v['sessionId'] != sid, 'native /new')
        assert native['runtimeId'] == state['runtimeId']
        assert set(api('/fleet')['agents'][0]['history']) >= {sid, new['sessionId'], native['sessionId']}
        assert engine_identity() == engine
        print('Web /new, /resume and native /new passed', flush=True)
        if '--recovery' in sys.argv:
            records = hh / 'codex-runtimes'
            rec_path = records / (native['runtimeId'] + '.json')
            record = json.loads(rec_path.read_text())
            # This wrapper and its child belong to this isolated fixture.
            os.kill(record['pid'], signal.SIGTERM)
            until(lambda: json.loads(rec_path.read_text()), lambda r: not any(v['active'] for v in r['sessions'].values()), 'runtime stopped')
            until(lambda: api('/sessions/' + native['sessionId']), lambda r: not r['session']['active'], 'inactive in hub')
            until(lambda: Path('/proc', str(record['pid'])).exists(), lambda exists: not exists, 'wrapper exited')
            recovered = action('open')
            native = ready()
            assert native['runtimeId'] != state['runtimeId'] and native['threadId'] == record['sessions'][record['fleet']['current']]['threadId']
            assert recovered['sessionId'] == native['sessionId']
            assert identity == run('tmux', 'display-message', '-p', '-t', 'workspace:0.0', '#{pane_id}')
            print('cold recovery into the original pane and conversation passed', flush=True)
            run('init', 'manual', str(work))
            run('tmux', 'new-session', '-d', '-s', 'manual', '-c', str(work), 'env', 'CODEX_HOME=' + str(profile), CLI, 'codex')
            manual_pane = run('tmux', 'display-message', '-p', '-t', 'manual', '#{pane_id}')
            run('tmux', 'set-option', '-t', manual_pane, 'base-index', '0')
            run('tmux', 'set-window-option', '-t', manual_pane, 'pane-base-index', '0')
            run('tmux', 'move-window', '-s', manual_pane, '-t', 'manual:0')
            manual = until(lambda: api('/fleet/manual', {'action': 'open'}), lambda v: v.get('manual'), 'manual live GotchAgent session')
            assert manual['runtimeId'] != native['runtimeId']
            print('verified manual GotchAgent session reuse passed', flush=True)
        if '--browser' in sys.argv:
            subprocess.run(['node', str(Path(__file__).with_name('browser.mjs'))], check=True, text=True,
                           input=json.dumps(dict(url=url, token=env['CLI_API_TOKEN'], sessionId=native['sessionId'], workspace=str(work))))
    except BaseException:
        for file in (hh / 'logs').glob('*'):
            if file.is_file():
                print(file.name, file.read_text(errors='replace')[-1300:].replace(env['CLI_API_TOKEN'], '[token]'))
        try:
            print('tmux:', pane()[-1400:])
        except subprocess.CalledProcessError:
            pass
        raise
    finally:
        try:
            run('tmux', 'kill-server')
        except subprocess.CalledProcessError:
            pass
        for record in (hh / 'codex-runtimes').glob('*.json'):
            pid = json.loads(record.read_text())['pid']
            try:
                if str(hh).encode() in Path(f'/proc/{pid}/environ').read_bytes().split(b'GOTCHAGENT_HOME=')[-1].split(b'\0')[0]:
                    os.kill(pid, signal.SIGTERM)
                    for _ in range(100):
                        if not Path(f'/proc/{pid}').exists():
                            break
                        time.sleep(.1)
            except FileNotFoundError:
                pass
        for proc in reversed(processes):
            proc.terminate()
            try:
                proc.wait(10)
            except subprocess.TimeoutExpired:
                proc.kill()
                proc.wait()
        if managed:
            run('stop')
            assert run('status') == 'Stopped'
        model.shutdown()


if __name__ == '__main__':
    with tempfile.TemporaryDirectory(prefix='fleet-test-') as directory:
        smoke(Path(directory))
