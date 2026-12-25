'use strict';

const { domainsIn, readable } = require('./domains.js');

const DAY = 86_400_000;

const TROUBLE = {
  delete: ['is about to be deleted', 'The registry lists it as pending delete. Ask the registrar today whether it can still be saved.'],
  redemption: ['was not renewed and is in its last weeks', 'The registry holds it for its former owner for about 30 days. The registrar can bring it back, usually for a fee.'],
  hold: ['is switched off by its registry or registrar', 'It is on hold, so its site and mail do not work. The registrar knows the reason: an unpaid renewal and an unconfirmed owner address are the usual ones.'],
};

const day = date => date.toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' });

class Watch {
  constructor({ findEntities, registry, store, notify, logger, annotation, daysBefore, now = () => Date.now() }) {
    Object.assign(this, { findEntities, registry, store, notify, logger, annotation, now });
    this.daysBefore = [...daysBefore].sort((a, b) => a - b);
  }

  async run(signal) {
    const users = this.domainsOf(await this.findEntities());
    const before = await this.store.all();
    for (const name of before.keys()) if (!users.has(name)) await this.store.remove(name);

    const told = new Map();
    for (const [name, entities] of users) {
      if (signal?.aborted) return;
      const last = before.get(name);
      const found = await this.registry.lookup(name);
      if (found.note === 'unreachable') {
        this.logger.warn(`The registry of ${name} did not answer. The last answer is of ${last?.checked_at ?? 'never'}`);
        continue;
      }
      await this.store.save(await this.judge(name, entities, found, last, told));
    }
    this.logger.info(`Looked at ${users.size} domain names`);
  }

  /** Every name in the catalog, with the entities that use it. */
  domainsOf(entities) {
    const users = new Map();
    for (const entity of entities) {
      const { names, wrong } = domainsIn(entity.metadata.annotations?.[this.annotation]);
      if (wrong.length) this.logger.warn(`${this.annotation} of ${refOf(entity)} holds what is not a domain name: ${wrong.join(' ')}`);
      for (const name of names) users.set(name, [...(users.get(name) ?? []), entity]);
    }
    return users;
  }

  async judge(name, entities, found, last, toldNow) {
    const row = {
      name,
      domain: found.domain,
      expires: found.expires?.toISOString() ?? null,
      registrar: found.registrar,
      trouble: found.trouble,
      note: found.note,
      told: last?.told ?? '',
      told_trouble: last?.told_trouble ?? '',
      checked_at: new Date(this.now()).toISOString(),
    };
    const domain = found.domain ?? last?.domain ?? name;
    const tell = async (title, description, severity) => {
      // Two names of one domain, such as www.example.com and example.com: the same people hear it once.
      const once = `${domain} ${title} ${entities.map(refOf).join()}`;
      if (!toldNow.has(once)) toldNow.set(once, this.tell(domain, entities, title, description, severity));
      return toldNow.get(once);
    };

    if (found.note === 'unknown' && last?.expires) {
      if (row.told === 'gone' || (await tell(`${readable(domain)} is not registered any more`, 'The registry does not know it, so anybody can register it. Its site and mail are gone.', 'critical'))) row.told = 'gone';
      // The date stays, so that it is still known that the domain was once here.
      return { ...row, domain, expires: last.expires };
    }
    if (found.note && found.note !== last?.note) {
      this.logger.info(
        { unknown: `${name} is not registered`, no_ending: `${name} has an ending that does not exist`, unpublished: `The registry of ${name} does not publish expiry dates, so it cannot be watched` }[found.note],
      );
    }

    if (found.trouble !== row.told_trouble) {
      const [what, advice] = TROUBLE[found.trouble] ?? [];
      if (!what || (await tell(`${readable(domain)} ${what}`, advice, 'critical'))) row.told_trouble = found.trouble;
    }

    if (found.expires) {
      const left = Math.floor((found.expires.getTime() - this.now()) / DAY);
      const step = left < 0 ? 'over' : this.daysBefore.find(days => left <= days);
      const key = step === undefined ? '' : `${row.expires.slice(0, 10)} ${step}`;
      if (key !== row.told) {
        const by = found.registrar ? ` at ${found.registrar}` : '';
        if (
          !key ||
          (await tell(
            left < 0 ? `${readable(domain)} has expired` : `${readable(domain)} expires ${left === 0 ? 'today' : left === 1 ? 'tomorrow' : `in ${left} days`}`,
            left < 0 ? `It ended on ${day(found.expires)}. Renew it${by} now: after some weeks anybody can register it.` : `The last day is ${day(found.expires)}. Renew it${by}, or its site and mail stop.`,
            left <= 1 ? 'critical' : left <= 7 ? 'high' : 'normal',
          ))
        )
          row.told = key;
      }
    }
    return row;
  }

  async tell(domain, entities, title, description, severity) {
    const { kind, metadata } = entities[0];
    try {
      await this.notify.send({
        // The notifications backend finds the owners of these entities by itself.
        recipients: { type: 'entity', entityRef: entities.map(refOf) },
        payload: {
          title,
          description,
          severity,
          topic: 'domain-expiry',
          scope: `domain-expiry:${domain}`,
          link: `/catalog/${metadata.namespace ?? 'default'}/${kind}/${metadata.name}`.toLowerCase(),
        },
      });
      return true;
    } catch (error) {
      this.logger.error(`Could not tell the owners of ${domain}, the next look tries again: ${error.message}`);
      return false;
    }
  }
}

const refOf = ({ kind, metadata }) => `${kind}:${metadata.namespace ?? 'default'}/${metadata.name}`.toLowerCase();

module.exports = { Watch };
