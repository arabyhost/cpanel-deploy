'use strict';

// The built package against the stand-in of the API, called the way n8n calls it.
const { ArabyHostDomainApi } = require('../dist/credentials/ArabyHostDomainApi.credentials.js');
const { create } = require('./standin.js');

const credential = new ArabyHostDomainApi();

function helpers(api, sent, drops) {
  return {
    returnJsonArray: (rows) => rows.map((json) => ({ json })),
    async httpRequestWithAuthentication(name, options) {
      const header = credential.authenticate.properties.headers.Authorization;
      const key = header.replace(/^=Bearer /, '').replace('{{$credentials.apiKey}}', 'ahdp_demo');
      sent.push({ name, ...options });
      if (options.baseURL !== credential.test.request.baseURL) throw new Error('another address');
      // the wire: what leaves is text, and undefined does not travel
      const wire = (v) => JSON.parse(JSON.stringify(v ?? {}));
      const res = api.answer({ method: options.method, path: options.url, query: wire(options.qs), body: wire(options.body), key });
      if (drops.length && drops.shift()) throw Object.assign(new Error('socket hang up'), { code: 'ECONNRESET' });
      return { statusCode: res.status, body: wire(res.body) };
    },
  };
}

/** What a node gets from n8n. `drops` says for each call whether its answer is lost on the way. */
function context(params, { api = create(), items = [{ json: {} }], continueOnFail = false, drops = [], execution = '7' } = {}) {
  const sent = [];
  const read = (name, i, fallback) => {
    const v = typeof params[name] === 'function' ? params[name](i) : params[name];
    if (v === undefined) {
      if (fallback !== undefined) return fallback;
      throw new Error('missing parameter ' + name);
    }
    return v;
  };
  return {
    api,
    sent,
    getInputData: () => items,
    getNode: () => ({ id: 'node-1', name: 'ArabyHost', type: 'n8n-nodes-arabyhost.arabyHost' }),
    getWorkflow: () => ({ id: 'wf-1' }),
    getExecutionId: () => execution,
    continueOnFail: () => continueOnFail,
    getNodeParameter: (name, i, fallback) => read(name, i, fallback),
    getCurrentNodeParameter: (name) => params[name],
    helpers: helpers(api, sent, drops),
  };
}

function pollContext(params, { api = create(), memory = {}, mode = 'trigger' } = {}) {
  const sent = [];
  return {
    api,
    sent,
    memory,
    getNode: () => ({ id: 'node-2', name: 'ArabyHost Trigger', type: 'n8n-nodes-arabyhost.arabyHostTrigger' }),
    getMode: () => mode,
    getWorkflowStaticData: () => memory,
    getNodeParameter: (name) => params[name],
    helpers: helpers(api, sent, []),
  };
}

module.exports = { context, pollContext, create };
