// Apenas para pré-visualização local; não usado no arranque de produção.
import { PGlite } from "@electric-sql/pglite";
import { createApp } from "../server.mjs";
const engine = new PGlite();
const db = {
  query: (sql, params) =>
    params
      ? engine.query(sql, params)
      : sql.includes("CREATE TABLE")
        ? engine.exec(sql)
        : engine.query(sql),
  end: () => engine.close(),
};
const server = await createApp(db, { production: false, registrationCode: "" });
server.listen(3000, "127.0.0.1", () =>
  console.log(
    "Pré-visualização temporária: http://localhost:3000 (dados em memória)",
  ),
);
process.on("SIGINT", () =>
  server.close(() => engine.close().then(() => process.exit(0))),
);
