'use strict';
// The stand-in of the API over https, under the real host name, only inside the test machine
const https = require('node:https');
const fs = require('node:fs');
const { create } = require('../test/standin.js');
const api = create();
https.createServer({ key: fs.readFileSync('key.pem'), cert: fs.readFileSync('cert.pem') }, (req, res) => {
  let raw = '';
  req.on('data', (d) => (raw += d));
  req.on('end', () => {
    const url = new URL(req.url, 'https://panel.arabyhost.com');
    const path = url.pathname.replace('/api/partner/v1', '');
    const { status, body } = api.answer({
      method: req.method, path, query: Object.fromEntries(url.searchParams), body: raw ? JSON.parse(raw) : {},
      key: (req.headers.authorization || '').replace('Bearer ', ''),
    });
    console.log(req.method, req.url, status, raw.slice(0, 300));
    res.writeHead(status, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify(body));
  });
}).listen(8443, '0.0.0.0', () => console.log('listening'));
