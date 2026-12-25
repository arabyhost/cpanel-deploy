'use strict';

const { domainToASCII, domainToUnicode } = require('node:url');

/** The names written in an annotation, as a registry knows them. What is not a name comes back in `wrong`. */
function domainsIn(written) {
  const names = new Set();
  const wrong = [];
  for (const part of String(written ?? '').split(/[\s,،;]+/).filter(Boolean)) {
    const name = cleanName(part);
    if (name) names.add(name);
    else wrong.push(part);
  }
  return { names: [...names], wrong };
}

function cleanName(written) {
  let host = written.trim().replace(/[\u200e\u200f\u202a-\u202e\u2066-\u2069]/g, '');
  host = host.replace(/^[a-z][a-z0-9+.-]*:\/\//i, '').replace(/[/?#].*$/, '').replace(/^.*@/, '').replace(/:\d+$/, '').replace(/\.$/, '');
  const name = domainToASCII(host).toLowerCase();
  if (name.length > 253 || /^[\d.]+$/.test(name)) return null;
  const labels = name.split('.');
  return labels.length > 1 && labels.every(label => /^(?!-)[a-z0-9_-]{1,63}(?<!-)$/.test(label)) ? name : null;
}

/** xn--… back in its own letters, for people. */
const readable = name => domainToUnicode(name) || name;

module.exports = { domainsIn, readable };
