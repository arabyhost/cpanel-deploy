'use strict';

const http = require('node:http');

/** A stand-in for IANA's list and for one registry. `domains` holds what it answers. */
async function fakeRegistry() {
  const domains = {};
  const asked = [];
  const server = http.createServer((req, res) => {
    const send = (status, answer) => {
      res.writeHead(status, { 'Content-Type': 'application/rdap+json' });
      res.end(JSON.stringify(answer));
    };
    if (req.url === '/dns.json') {
      return send(200, { services: [[['com', 'net', 'uk'], [`http://127.0.0.1:${server.address().port}/`]], [['org'], ['http://127.0.0.1:9/']]] });
    }
    const name = req.url.replace('/domain/', '');
    asked.push(name);
    const known = domains[name];
    if (!known) return send(404, { errorCode: 404 });
    if (known.status) return send(known.status, {});
    send(200, {
      objectClassName: 'domain',
      ldhName: name,
      status: known.state ?? ['active'],
      events: known.expires ? [{ eventAction: 'registration', eventDate: '2020-01-01T00:00:00Z' }, { eventAction: 'expiration', eventDate: known.expires }] : [],
      entities: [{ roles: ['registrar'], vcardArray: ['vcard', [['version', {}, 'text', '4.0'], ['fn', {}, 'text', 'Example Registrar']]] }],
    });
  });
  await new Promise(done => server.listen(0, '127.0.0.1', done));
  return { domains, asked, listUrl: `http://127.0.0.1:${server.address().port}/dns.json`, close: () => new Promise(done => server.close(done)) };
}

module.exports = { fakeRegistry };
