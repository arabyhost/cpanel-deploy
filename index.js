'use strict';

const { coreServices, createBackendPlugin, readSchedulerServiceTaskScheduleDefinitionFromConfig } = require('@backstage/backend-plugin-api');
const { CATALOG_FILTER_EXISTS } = require('@backstage/catalog-client');
const { catalogServiceRef } = require('@backstage/plugin-catalog-node');
const { notificationService } = require('@backstage/plugin-notifications-node');
const { Registry } = require('./registry.js');
const { Store } = require('./store.js');
const { Watch } = require('./watch.js');

const EVERY_DAY = { frequency: { hours: 24 }, timeout: { hours: 2 }, initialDelay: { minutes: 1 } };

const domainExpiryPlugin = createBackendPlugin({
  pluginId: 'domain-expiry',
  register(env) {
    env.registerInit({
      deps: {
        auth: coreServices.auth,
        catalog: catalogServiceRef,
        config: coreServices.rootConfig,
        database: coreServices.database,
        logger: coreServices.logger,
        notifications: notificationService,
        scheduler: coreServices.scheduler,
      },
      async init({ auth, catalog, config, database, logger, notifications, scheduler }) {
        const annotation = config.getOptionalString('domainExpiry.annotation') ?? 'arabyhost.com/domain';
        const daysBefore = config.getOptional('domainExpiry.daysBefore') ?? [30, 14, 7, 1];
        if (!Array.isArray(daysBefore) || !daysBefore.length || !daysBefore.every(days => Number.isInteger(days) && days > 0)) {
          throw new Error('domainExpiry.daysBefore must be a list of whole numbers, such as [30, 14, 7, 1]');
        }
        const schedule = config.has('domainExpiry.schedule')
          ? readSchedulerServiceTaskScheduleDefinitionFromConfig(config.getConfig('domainExpiry.schedule'))
          : EVERY_DAY;

        const watch = new Watch({
          annotation,
          daysBefore,
          logger,
          notify: notifications,
          registry: new Registry({ listUrl: config.getOptionalString('domainExpiry.registryList') }),
          store: await Store.open(database),
          findEntities: async () => {
            const { items } = await catalog.getEntities(
              {
                filter: { [`metadata.annotations.${annotation}`]: CATALOG_FILTER_EXISTS },
                fields: ['kind', 'metadata.name', 'metadata.namespace', 'metadata.annotations'],
              },
              { credentials: await auth.getOwnServiceCredentials() },
            );
            return items;
          },
        });

        await scheduler.scheduleTask({ ...schedule, id: 'domain-expiry-watch', fn: signal => watch.run(signal) });
      },
    });
  },
});

module.exports = { default: domainExpiryPlugin, domainExpiryPlugin };
