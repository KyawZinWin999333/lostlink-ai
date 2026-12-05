import { DatabaseSync } from "node:sqlite";
import { readFileSync } from "node:fs";
export function localDb(file) {
  const sql = new DatabaseSync(file);
  if (!sql.prepare("SELECT name FROM sqlite_master WHERE name='desks'").get())
    sql.exec(
      readFileSync(
        new URL("../drizzle/0000_desks.sql", import.meta.url),
        "utf8",
      ),
    );
  function prepare(q) {
    return {
      bind(...args) {
        const stmt = sql.prepare(q);
        return {
          first: () => stmt.get(...args),
          run: () => ({ meta: stmt.run(...args) }),
        };
      },
    };
  }
  return {
    prepare,
    batch(list) {
      sql.exec("BEGIN IMMEDIATE");
      try {
        const res = list.map((s) => s.run());
        sql.exec("COMMIT");
        return res;
      } catch (e) {
        sql.exec("ROLLBACK");
        throw e;
      }
    },
    close() {
      sql.close();
    },
  };
}
