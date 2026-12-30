// ************************************************************
// project: 🌊 Deepsea
// repo: https://github.com/hoangitk/deepsea
// License: MIT
// ************************************************************

// The databases that run in the browser. Each of them loads only if the page uses it.

/** The key is the value of "db" in the address of the page. */
const databases = {
  sqlite: { name: "SQLite", open: openSqlite },
  pglite: { name: "Postgres", open: openPglite },
};

/** The keys and the names, for the buttons of the page. */
export const databaseNames = Object.entries(databases).map(([key, { name }]) => ({ key, name }));

export function findDatabase(key) {
  const database = Object.hasOwn(databases, key) ? databases[key] : undefined;
  if (!database) throw new Error(`'${key}' is not a database of this page. Use ${Object.keys(databases).join(" or ")}.`);
  return database;
}

// "execute" runs a script. "run" runs one query, and returns its rows as objects.

async function openSqlite() {
  const { default: init } = await import("./sqlite/index.mjs");
  const sqlite = await init();
  const db = new sqlite.oo1.DB(":memory:");
  return {
    execute: async (sql) => void db.exec(sql),
    run: async (sql, values) => db.exec({ sql, bind: values.length > 0 ? values : undefined, rowMode: "object", returnValue: "resultRows" }),
  };
}

async function openPglite() {
  const { PGlite } = await import("./pglite/index.js");
  const db = await PGlite.create();
  return {
    execute: async (sql) => void await db.exec(sql),
    run: async (sql, values) => (await db.query(sql, values)).rows,
  };
}
