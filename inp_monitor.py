"""Run once every five minutes from an independent machine. No third-party calls."""
import json
from datetime import datetime, timezone
from pathlib import Path
import sys, time
from urllib.parse import urlsplit
from urllib.request import build_opener, HTTPRedirectHandler

class NoRedirect(HTTPRedirectHandler):
    def redirect_request(self,*args,**kwargs):
        return None

def probe(base):
    url = urlsplit(base)
    if (url.scheme!='https' or not url.hostname or url.username is not None
            or url.query or url.fragment or url.path not in ('','/')):
        raise ValueError('Nur HTTPS-Origin ohne Anmeldedaten angeben')
    start = time.monotonic()
    with build_opener(NoRedirect).open(base.rstrip('/')+'/health',timeout=10) as r:
        if r.status != 200 or r.read(32).strip()!=b'ok':
            raise ValueError('Unerwartete Antwort')
    return round(1000*(time.monotonic()-start))

def run(base,folder):
    state = folder/'status.json'
    old = json.loads(state.read_text()) if state.exists() else {}
    if old.get('origin') != base:
        old = {}
    ms = None
    try:
        ms = probe(base)
        result = 'slow' if ms>3000 else 'ok'
    except (OSError, ValueError, TimeoutError) as exc:
        result = type(exc).__name__
    n = 0 if result=='ok' else old.get('failures',0)+1
    event = 'ALARM' if n==2 else 'RECOVERED' if n==0 and old.get('failures',0)>=2 else 'CHECK'
    row = dict(time=datetime.now(timezone.utc).isoformat(),origin=base,result=result,
               latency_ms=ms,failures=n,event=event)
    data=json.dumps(row)
    temp=state.with_suffix('.tmp')
    temp.write_text(data)
    temp.replace(state)
    with (folder/'checks.jsonl').open('a',encoding='utf-8') as log:
        log.write(data+'\n')
    print(data)
    return 2 if n>=2 else 0

if __name__=='__main__':
    if len(sys.argv)!=3: sys.exit('python inp_monitor.py HTTPS-ORIGIN STATUSORDNER')
    base=sys.argv[1]
    u=urlsplit(base)
    if u.scheme!='https' or not u.hostname or u.username is not None or u.query or u.fragment or u.path not in ('','/'):
        sys.exit('Nur HTTPS-Origin ohne Anmeldedaten angeben')
    sys.exit(run(base,Path(sys.argv[2])))
