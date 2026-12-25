'use strict';

// The whole way: the catalog, a real database, the scheduler and Backstage's own notifications backend.
const assert = require('node:assert/strict');
const { after, before, test } = require('node:test');
const { schedulerServiceFactory } = require('@backstage/backend-defaults/scheduler');
const { coreServices, createBackendModule } = require('@backstage/backend-plugin-api');
const { mockServices, startTestBackend } = require('@backstage/backend-test-utils');
const { catalogServiceMock } = require('@backstage/plugin-catalog-node/testUtils');
const { notificationsProcessingExtensionPoint } = require('@backstage/plugin-notifications-node');
const { fakeRegistry } = require('./registry.js');

let registry;
let backend;
const heard = [];
const soon = new Date(Date.now() + 6.5 * 86_400_000).toISOString();

const entity = (kind, name, { annotations, relations = [] } = {}) => ({
  apiVersion: 'backstage.io/v1alpha1',
  kind,
  metadata: { name, namespace: 'default', annotations },
  spec: {},
  relations: relations.map(([type, targetRef]) => ({ type, targetRef })),
});

before(async () => {
  registry = await fakeRegistry();
  registry.domains['example.com'] = { expires: soon };
  registry.domains['example.net'] = { expires: '2099-01-01T00:00:00Z' };
  backend = await startTestBackend({
    features: [
      schedulerServiceFactory, // the real one: the test backend's own runs each task only once
      import('@backstage/plugin-notifications-backend'),
      import('../index.js'),
      createBackendModule({
        pluginId: 'notifications',
        moduleId: 'listener',
        register(reg) {
          reg.registerInit({
            deps: { notifications: notificationsProcessingExtensionPoint, logger: coreServices.logger },
            async init({ notifications }) {
              notifications.addProcessor({ getName: () => 'Listener', postProcess: async n => void heard.push(n) });
            },
          });
        },
      }),
      catalogServiceMock.factory({
        entities: [
          entity('User', 'sara'),
          entity('User', 'omar'),
          entity('Group', 'shop', { relations: [['hasMember', 'user:default/sara']] }),
          entity('Component', 'storefront', { annotations: { 'arabyhost.com/domain': 'www.example.com' }, relations: [['ownedBy', 'group:default/shop']] }),
          entity('Component', 'blog', { annotations: { 'arabyhost.com/domain': 'example.net' }, relations: [['ownedBy', 'user:default/omar']] }),
          entity('Component', 'tool', { relations: [['ownedBy', 'user:default/omar']] }),
        ],
      }),
      mockServices.rootConfig.factory({
        data: {
          app: { baseUrl: 'https://backstage.example.com' },
          backend: { baseUrl: 'http://localhost:0' },
          domainExpiry: { registryList: registry.listUrl, schedule: { frequency: { seconds: 3 }, timeout: { minutes: 1 } } },
        },
      }),
    ],
  });
});
after(async () => {
  await backend?.stop();
  await registry?.close();
});

test('the owner of the component is told, once, however often the registry is asked', async () => {
  const looks = () => registry.asked.filter(name => name === 'example.com').length;
  for (let i = 0; i < 400 && !(heard.length && looks() >= 2); i++) await new Promise(done => setTimeout(done, 100));
  assert.ok(looks() >= 2, 'the registry was asked at least twice');
  await new Promise(done => setTimeout(done, 1500));
  assert.deepEqual(
    heard.map(n => [n.user, n.origin, n.payload.title, n.payload.severity, n.payload.link]),
    [['user:default/sara', 'plugin:domain-expiry', 'example.com expires in 6 days', 'high', '/catalog/default/component/storefront']],
  );
});
