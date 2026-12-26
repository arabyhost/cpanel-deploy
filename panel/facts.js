/*
 * What is publicly known about a domain: its dates from the registry (RDAP), its records from the DNS. Everything is
 * asked from the reader's own browser, straight from the registry and from Google's public DNS. Nothing else is told.
 */
window.Facts = (function () {
  'use strict';

  const SERVER = {};
  Object.keys(REGISTRIES).forEach(function (server) {
    REGISTRIES[server].split(' ').forEach(function (ending) { SERVER[ending] = server; });
  });

  // mail boxes that say nothing about the company of the person who writes
  const PUBLIC = ('gmail.com googlemail.com yahoo.com yahoo.fr yahoo.co.uk ymail.com rocketmail.com outlook.com hotmail.com hotmail.fr '
    + 'hotmail.co.uk live.com live.fr msn.com icloud.com me.com mac.com aol.com proton.me protonmail.com pm.me gmx.com gmx.de gmx.net '
    + 'web.de mail.com mail.ru yandex.com yandex.ru orange.fr wanadoo.fr free.fr laposte.net sfr.fr zoho.com zohomail.com qq.com 163.com '
    + 'tutanota.com tuta.com fastmail.com maktoob.com').split(' ');

  const MAIL = [
    [/\.google\.com$|\.googlemail\.com$/, 'Google Workspace'], [/\.outlook\.com$|\.microsoft$/, 'Microsoft 365'],
    [/\.zoho\.(com|eu|in|sa)$|\.zohomail\./, 'Zoho Mail'], [/\.secureserver\.net$/, 'GoDaddy'], [/\.icloud\.com$/, 'iCloud'],
    [/\.protonmail\.ch$/, 'Proton Mail'], [/\.yandex\.(net|ru)$/, 'Yandex'], [/\.mimecast\.com$/, 'Mimecast'],
    [/\.pphosted\.com$/, 'Proofpoint'], [/\.titan\.email$/, 'Titan'], [/\.hostinger\.com$/, 'Hostinger'],
    [/\.registrar-servers\.com$|\.privateemail\.com$/, 'Namecheap'], [/\.ovh\.net$/, 'OVH'], [/\.ionos\.|\.kundenserver\.de$/, 'IONOS'],
    [/\.messagingengine\.com$/, 'Fastmail'], [/\.barracudanetworks\.com$/, 'Barracuda'], [/\.amazonaws\.com$/, 'Amazon SES']
  ];

  function clean(text) {
    let name = String(text || '').trim().toLowerCase().replace(/^[a-z]+:\/\//, '').replace(/^.*@/, '').split(/[\/?#:]/)[0].replace(/\.$/, '');
    if (!name) { return ''; }
    try { name = new URL('http://' + name).hostname; } catch { return ''; } // Arabic and other names become xn--…
    return /^([a-z0-9_]([a-z0-9_-]*[a-z0-9])?\.)+([a-z]{2,}|xn--[a-z0-9-]+)$/.test(name) ? name : '';
  }

  function json(address, tries) {
    const stop = new AbortController(), timer = setTimeout(function () { stop.abort(); }, 12000);
    return fetch(address, { headers: { Accept: 'application/rdap+json, application/json' }, signal: stop.signal, referrerPolicy: 'no-referrer' }).then(function (answer) {
      clearTimeout(timer);
      if (answer.status === 404) { return null; }
      if (!answer.ok) { throw new Error('HTTP ' + answer.status); }
      return answer.json();
    }).catch(function (error) {
      clearTimeout(timer);
      if (tries > 1) { return new Promise(function (go) { setTimeout(go, 900); }).then(function () { return json(address, tries - 1); }); }
      throw error;
    });
  }

  // example.com for shop.example.com: the longest part of the name that the registry knows
  function registration(name) {
    const labels = name.split('.'), server = SERVER[labels[labels.length - 1]];
    if (!server) { return Promise.resolve({ state: 'closed' }); }
    function ask(from) {
      if (labels.length - from < 2) { return Promise.resolve({ state: 'free' }); }
      const part = labels.slice(from).join('.');
      return json(server + 'domain/' + part, 2).then(function (found) {
        if (!found || found.errorCode) { return ask(from + 1); }
        return read(found, part);
      });
    }
    return ask(0).catch(function () { return { state: 'silent' }; });
  }

  function read(found, name) {
    const dates = {};
    (found.events || []).forEach(function (e) { if (!dates[e.eventAction]) { dates[e.eventAction] = e.eventDate; } });
    const registrar = (found.entities || []).filter(function (e) { return (e.roles || []).indexOf('registrar') >= 0; })[0];
    const card = registrar && registrar.vcardArray && registrar.vcardArray[1] || [];
    return {
      state: 'known',
      name: name,
      registrar: card.filter(function (l) { return l[0] === 'fn'; }).map(function (l) { return l[3]; })[0] || '',
      created: dates.registration || '',
      ends: dates.expiration || '',
      hold: (found.status || []).some(function (s) { return /hold/i.test(s); }),
      redemption: (found.status || []).some(function (s) { return /redemption|pending delete/i.test(s); }),
      servers: (found.nameservers || []).map(function (n) { return String(n.ldhName || '').toLowerCase().replace(/\.$/, ''); }).filter(Boolean)
    };
  }

  function dns(name, type) {
    return json('https://dns.google/resolve?name=' + encodeURIComponent(name) + '&type=' + type, 2).then(function (answer) {
      const number = { A: 1, NS: 2, MX: 15, TXT: 16 }[type];
      return {
        missing: answer.Status === 3,
        broken: answer.Status === 2,
        records: (answer.Answer || []).filter(function (r) { return r.type === number; }).map(function (r) { return r.data; })
      };
    });
  }

  function mail(records) {
    const hosts = records.map(function (r) { const p = r.split(' '); return { order: Number(p[0]), host: (p[1] || '').toLowerCase().replace(/\.$/, '') }; })
      .filter(function (m) { return m.host; }).sort(function (a, b) { return a.order - b.order; });
    if (!hosts.length) { return { hosts: [], service: '' }; }
    const known = MAIL.filter(function (m) { return m[0].test('.' + hosts[0].host); })[0];
    return { hosts: hosts.map(function (m) { return m.host; }), service: known ? known[1] : '' };
  }

  function text(record) { return record.replace(/^"|"$/g, '').replace(/"\s*"/g, ''); }

  function about(name) {
    return registration(name).then(function (domain) {
      const root = domain.name || name;
      return Promise.all([dns(root, 'A'), dns(root, 'MX'), dns(root, 'TXT'), dns('_dmarc.' + root, 'TXT'), dns(root, 'NS')]).then(function (d) {
        const spf = d[2].records.map(text).filter(function (r) { return /^v=spf1(\s|$)/i.test(r); });
        const dmarc = d[3].records.map(text).filter(function (r) { return /^v=DMARC1/i.test(r); })[0] || '';
        // a registry that does not know a name whose DNS is alive is a registry that did not answer the question
        if (domain.state === 'free' && d[4].records.length) { domain = { state: 'silent' }; }
        return {
          name: root,
          domain: domain,
          dns: { missing: d[0].missing, broken: d[0].broken || d[4].broken },
          site: d[0].records,
          mail: mail(d[1].records),
          spf: spf.length,
          dmarc: (/;\s*p\s*=\s*(none|quarantine|reject)/i.exec(dmarc) || [])[1] || '',
          servers: d[4].records.length ? d[4].records.map(function (s) { return s.replace(/\.$/, ''); }).sort() : domain.servers || []
        };
      });
    });
  }

  return { clean: clean, about: about, isPublicMail: function (name) { return PUBLIC.indexOf(name) >= 0; } };
})();
