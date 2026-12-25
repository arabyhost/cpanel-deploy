'use strict';

const TABLE = 'domain_expiry';

/** What the last look found, and what the owners were already told, so that nobody is told twice. */
class Store {
  static async open(database) {
    const db = await database.getClient();
    if (!database.migrations?.skip && !(await db.schema.hasTable(TABLE))) {
      try {
        await db.schema.createTable(TABLE, table => {
          table.string('name', 255).primary();
          table.string('domain', 255);
          table.string('expires', 40);
          table.string('registrar', 100);
          table.string('trouble', 20);
          table.string('note', 20);
          table.string('told', 80);
          table.string('told_trouble', 20);
          table.string('checked_at', 40);
        });
      } catch (error) {
        // Two copies of the backend may start at the same moment.
        if (!(await db.schema.hasTable(TABLE))) throw error;
      }
    }
    return new Store(db);
  }

  constructor(db) {
    this.db = db;
  }

  async all() {
    return new Map((await this.db(TABLE).select('*')).map(row => [row.name, row]));
  }

  async save(row) {
    await this.db(TABLE).insert(row).onConflict('name').merge();
  }

  async remove(name) {
    await this.db(TABLE).where({ name }).delete();
  }
}

module.exports = { Store };
