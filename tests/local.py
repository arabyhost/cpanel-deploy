"""Speaks to a Ghost that runs on this machine but believes it lives at its public address."""
import http.client, json, os

PUBLIC = os.environ.get('PUBLIC', 'https://arabyhost.com/demo/ghost-warraq')
HOST, _, ROOT = PUBLIC.removeprefix('https://').partition('/')
ROOT = '/' + ROOT
SITES = {'ar': (2368, ''), 'en': (2369, '/en')}


def call(lang, method, path, body=None, headers=None, attempts=1):
    """path is relative to the site; returns (status, headers, bytes)"""
    port, under = SITES[lang]
    c = http.client.HTTPConnection('127.0.0.1', port, timeout=90)
    h = {'Host': HOST, 'X-Forwarded-Proto': 'https', 'Origin': 'https://' + HOST, **(headers or {})}
    if isinstance(body, dict):
        body, h['Content-Type'] = json.dumps(body).encode(), 'application/json'
    c.request(method, ROOT + under + path, body, h)
    r = c.getresponse()
    return r.status, r.headers, r.read()
