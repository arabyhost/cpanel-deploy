(function () {
  'use strict';

  const $ = function (id) { return document.getElementById(id); };
  const DAY = 86400000;
  let T = {}, shown = null, turn = 0;

  function t(key, values) {
    let text = T[key] || key;
    Object.keys(values || {}).forEach(function (n) { text = text.split('{' + n + '}').join(values[n]); });
    return text;
  }
  function apart(value) { return '\u2066' + value + '\u2069'; } // a name or a number inside an Arabic sentence
  function date(iso) {
    return new Intl.DateTimeFormat({ ar: 'ar-EG-u-nu-latn', fr: 'fr-FR', en: 'en-GB' }[Desk.locale], { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' }).format(new Date(iso));
  }
  function days(count) {
    const form = new Intl.PluralRules(Desk.locale).select(Math.abs(count));
    return t('days.' + form in T ? 'days.' + form : 'days.other', { n: apart(Math.abs(count)) });
  }

  function note(text, bad) {
    $('note').textContent = text; $('note').hidden = !text; $('note').className = 'note' + (bad ? ' bad' : '');
    Desk.fit();
  }

  function row(name, value, ltr) {
    const dt = document.createElement('dt'), dd = document.createElement('dd');
    dt.textContent = t(name);
    (Array.isArray(value) ? value : [value]).forEach(function (line) {
      const p = document.createElement('div'); p.textContent = line; if (ltr) { p.dir = 'ltr'; p.className = 'code'; } dd.appendChild(p);
    });
    $('list').appendChild(dt); $('list').appendChild(dd);
  }

  function draw(f) {
    const d = f.domain, warnings = [];
    let left = null;
    $('list').textContent = ''; $('warnings').textContent = '';
    $('ends').hidden = !(d.state === 'known' && d.ends);
    if (!$('ends').hidden) {
      left = Math.floor((Date.parse(d.ends) - Date.now()) / DAY);
      $('when').textContent = t(left < 0 ? 'ended' : 'ends', { date: date(d.ends) });
      $('left').textContent = t(left < 0 ? 'late' : 'left', { days: days(left) });
      $('ends').className = 'ends ' + (left < 0 ? 'bad' : left <= 30 ? 'soon' : 'fine');
      $('bar').style.width = Math.max(2, Math.min(100, left / 365 * 100)) + '%';
    }

    if (d.state === 'free') { warnings.push(['bad', t('warn.free', { name: apart(f.name) })]); }
    if (d.state === 'closed') { warnings.push(['', t('warn.closed', { ending: apart('.' + f.name.split('.').pop()) })]); }
    if (d.state === 'silent') { warnings.push(['', t('warn.silent')]); }
    if (d.redemption) { warnings.push(['bad', t('warn.redemption')]); }
    else if (d.hold) { warnings.push(['bad', t('warn.hold')]); }
    else if (left !== null && left < 0) { warnings.push(['bad', t('warn.ended')]); }
    else if (left !== null && left <= 30) { warnings.push(['bad', t('warn.soon')]); }
    if (d.state !== 'free') {
      if (f.dns.broken) { warnings.push(['bad', t('warn.dns')]); }
      else if (f.dns.missing) { warnings.push(['bad', t('warn.nodns')]); }
      else {
        if (!f.site.length) { warnings.push(['', t('warn.nosite')]); }
        if (!f.mail.hosts.length) { warnings.push(['bad', t('warn.nomail')]); }
        else {
          if (!f.spf) { warnings.push(['', t('warn.nospf')]); }
          if (f.spf > 1) { warnings.push(['bad', t('warn.twospf')]); }
          if (!f.dmarc) { warnings.push(['', t('warn.nodmarc')]); }
        }
      }
    }
    warnings.forEach(function (w) { const li = document.createElement('li'); li.textContent = w[1]; li.className = w[0]; $('warnings').appendChild(li); });

    if (d.registrar) { row('registrar', d.registrar); }
    if (d.created) { row('created', date(d.created)); }
    if (f.mail.hosts.length) { row('mail', f.mail.service ? [f.mail.service] : f.mail.hosts.slice(0, 2), !f.mail.service); }
    if (d.state !== 'free' && f.mail.hosts.length) { row('sender', t(f.spf ? 'spf.yes' : 'spf.no') + ' · ' + t('dmarc.' + (f.dmarc.toLowerCase() || 'no'))); }
    if (f.site.length) { row('site', f.site.slice(0, 2), true); }
    if (f.servers.length) { row('servers', f.servers.slice(0, 4), true); }
    $('facts').hidden = false; $('copy').textContent = t('copy');
    $('copy').hidden = d.state === 'free';
    Desk.fit();
  }

  // the facts as lines of text, for an internal note
  function words() {
    const lines = [shown.name];
    if (!$('ends').hidden) { lines.push($('when').textContent + ' ' + $('left').textContent); }
    Array.prototype.forEach.call($('warnings').children, function (li) { lines.push('- ' + li.textContent); });
    Array.prototype.forEach.call($('list').querySelectorAll('dt'), function (dt) {
      lines.push(dt.textContent + ': ' + Array.prototype.map.call(dt.nextElementSibling.children, function (p) { return p.textContent; }).join(', '));
    });
    return lines.join('\n').replace(/[\u2066\u2069]/g, '');
  }

  function copy() {
    const box = document.createElement('textarea');
    let done = false;
    box.value = words(); box.className = 'away'; document.body.appendChild(box); box.select();
    try { done = document.execCommand('copy'); } catch { done = false; }
    document.body.removeChild(box);
    $('copy').textContent = t(done ? 'copied' : 'notcopied');
  }

  function check(event) {
    if (event) { event.preventDefault(); }
    const name = Facts.clean($('domain').value), mine = ++turn;
    $('facts').hidden = true;
    if (!name) { note(t('error.name'), true); $('domain').focus(); return; }
    note(t('asking', { name: apart(name) }));
    Facts.about(name).then(function (facts) {
      if (mine !== turn) { return; }
      shown = facts; note(''); $('domain').value = facts.name; draw(facts);
    }, function () { if (mine === turn) { note(t('error.net'), true); } });
  }

  function begin(email) {
    const name = Facts.clean(email);
    turn++; // an answer about the last ticket's domain is no longer awaited
    $('facts').hidden = true; $('domain').value = '';
    if (!name) { note(t('start.empty')); return; }
    if (Facts.isPublicMail(name)) { note(t('start.public', { name: apart(name) })); return; }
    $('domain').value = name;
    check();
  }

  Desk.ready().then(function (start) {
    T = start.strings;
    document.documentElement.lang = Desk.locale;
    document.documentElement.dir = Desk.locale === 'ar' ? 'rtl' : 'ltr';
    Array.prototype.forEach.call(document.querySelectorAll('[data-t]'), function (e) { e.textContent = t(e.dataset.t); });
    $('form').addEventListener('submit', check);
    $('copy').addEventListener('click', copy);
    Desk.onTicket = begin; // for a desk that keeps the panel open from one ticket to the next
    begin(start.email);
  });
})();
