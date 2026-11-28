import { test } from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import vm from "node:vm";
import { readFile } from "node:fs/promises";
import JSZip from "jszip";
import { PGlite } from "@electric-sql/pglite";
import { schema } from "../lib/db.mjs";
import { createApp } from "../server.mjs";
import {
  issueImportSession,
  importStatus,
  reserveImport,
  saveBrowserPDF,
} from "../lib/browser-import.mjs";
import {
  PORTALS,
  parsePairing,
  scanPortal,
  readPortalPDF,
} from "../extension/portal.mjs";

const hash = (value) => createHash("sha256").update(value).digest("hex");
const text =
  "Acórdão fictício para teste de importação de documentos. Este documento não contém jurisprudência real e serve apenas para validar o funcionamento da biblioteca jurídica.";
const fakePdf = Buffer.from("%PDF-1.4\nfixture");
const fixture = {
  url: "https://www.ts.gov.mz/teste.pdf",
  title: "Acórdão fictício",
  data: fakePdf.toString("base64"),
};
test("ZIP da extensão contém a versão actual e permissões mínimas", async () => {
  const zip = await JSZip.loadAsync(
    await readFile(
      new URL("../public/lex-browser-import.zip", import.meta.url),
    ),
  );
  const manifest = JSON.parse(await zip.file("manifest.json").async("string"));
  assert.equal(manifest.manifest_version, 3);
  assert.deepEqual(manifest.permissions, ["activeTab", "scripting"]);
  assert.equal(manifest.host_permissions, undefined);
  assert.equal(manifest.externally_connectable, undefined);
  for (const name of [
    "manifest.json",
    "background.js",
    "portal.mjs",
    "importer.html",
    "importer.css",
    "importer.js",
    "README.md",
  ])
    assert.equal(
      await zip.file(name).async("string"),
      await readFile(new URL("../extension/" + name, import.meta.url), "utf8"),
    );
});
function adapter(engine) {
  return {
    query: (sql, params) =>
      params
        ? engine.query(sql, params)
        : sql.includes("CREATE TABLE")
          ? engine.exec(sql)
          : engine.query(sql),
  };
}

test("códigos limitados, expiração, revogação e deduplicação por utilizador", async (t) => {
  const engine = new PGlite(),
    db = adapter(engine);
  t.after(() => engine.close());
  await db.query(schema);
  for (const id of ["a", "b"])
    await db.query(
      "INSERT INTO users(id,name,email,password) VALUES($1,$1,$1,$1)",
      [id],
    );
  const session = await issueImportSession(db, "a"),
    token = hash(session.token);
  const row = (await db.query("SELECT token FROM browser_import_sessions"))
    .rows[0];
  assert.equal(row.token, token);
  assert.notEqual(row.token, session.token);
  assert.equal((await importStatus(db, token)).remaining, 30);
  assert.equal(await reserveImport(db, token), "a");
  const opts = { extract: async () => text };
  const results = await Promise.all([
    saveBrowserPDF(db, "a", token, fixture, opts),
    saveBrowserPDF(db, "a", token, fixture, opts),
  ]);
  assert.deepEqual(results.map((r) => r.status).sort(), [
    "duplicate",
    "imported",
  ]);
  assert.equal((await db.query("SELECT * FROM source_files")).rows.length, 1);
  const sessionB = await issueImportSession(db, "b");
  assert.equal(
    (await saveBrowserPDF(db, "b", hash(sessionB.token), fixture, opts)).status,
    "imported",
  );
  await assert.rejects(
    saveBrowserPDF(
      db,
      "a",
      token,
      { ...fixture, url: "https://evil.test/file.pdf" },
      opts,
    ),
    { status: 400 },
  );
  await assert.rejects(
    saveBrowserPDF(
      db,
      "a",
      token,
      {
        ...fixture,
        data: Buffer.from("<html>captcha</html>").toString("base64"),
      },
      opts,
    ),
    { status: 400 },
  );
  await assert.rejects(
    saveBrowserPDF(
      db,
      "a",
      token,
      { ...fixture, data: Buffer.from("%PDF-1.4\nscanned").toString("base64") },
      { extract: async () => "" },
    ),
    { status: 422 },
  );
  await db.query(
    "UPDATE browser_import_sessions SET attempts=29 WHERE token=$1",
    [token],
  );
  await reserveImport(db, token);
  await assert.rejects(reserveImport(db, token), { status: 401 });
  const renewed = await issueImportSession(db, "a");
  await assert.rejects(importStatus(db, token), { status: 401 });
  await db.query(
    "UPDATE browser_import_sessions SET expires_at=$1 WHERE user_id=$2",
    [new Date("2000-01-01"), "a"],
  );
  await assert.rejects(reserveImport(db, hash(renewed.token)), { status: 401 });
  const last = await issueImportSession(db, "a"),
    lastHash = hash(last.token);
  await assert.rejects(
    saveBrowserPDF(
      db,
      "a",
      lastHash,
      { ...fixture, data: Buffer.from("%PDF-1.4\nnew").toString("base64") },
      {
        extract: async () => {
          await db.query("DELETE FROM browser_import_sessions WHERE token=$1", [
            lastHash,
          ]);
          return text;
        },
      },
    ),
    { status: 401 },
  );
  assert.equal(
    (await db.query("SELECT * FROM sources WHERE user_id=$1", ["a"])).rows
      .length,
    1,
  );
});

test("extensão valida emparelhamento e procura apenas PDFs da mesma origem", () => {
  const pairing =
    "LEX1." +
    btoa(
      JSON.stringify({ origin: "https://lex.example", token: "a".repeat(64) }),
    );
  assert.equal(parsePairing(pairing).origin, "https://lex.example");
  for (const origin of [
    "http://evil.test",
    "https://user:pass@lex.example",
    "https://lex.example/path",
  ])
    assert.throws(() =>
      parsePairing(
        "LEX1." + btoa(JSON.stringify({ origin, token: "a".repeat(64) })),
      ),
    );
  assert.throws(() => parsePairing("invalid"));
  const anchors = [
    ["https://www.ts.gov.mz/um.pdf", "Acórdão"],
    ["https://evil.test/dois.pdf", "PDF externo"],
    ["https://www.ts.gov.mz/um.pdf", "Duplicado"],
    ["https://www.ts.gov.mz/contacto", "Contactos"],
  ].map(([href, textContent]) => ({
    href,
    textContent,
    getAttribute: () => null,
  }));
  const result = vm.runInNewContext(`(${scanPortal.toString()})(allowed)`, {
    allowed: PORTALS,
    location: new URL("https://www.ts.gov.mz/acordaos/"),
    URL,
    document: {
      title: "Acórdãos",
      body: { innerText: "Jurisprudência" },
      querySelector: () => null,
      querySelectorAll: () => anchors,
    },
  });
  assert.equal(result.links.length, 1);
  assert.equal(result.links[0].url, "https://www.ts.gov.mz/um.pdf");
});

test("leitor usa sessão do portal, não segue redirects e pára perante desafio", async () => {
  let requested;
  const context = {
    allowed: PORTALS,
    target: fixture.url,
    location: new URL("https://www.ts.gov.mz/acordaos/"),
    URL,
    AbortSignal,
    Uint8Array,
    TextDecoder,
    btoa,
    fetch: async (url, options) => {
      requested = { url, options };
      return new Response(fakePdf, {
        headers: { "Content-Type": "application/pdf" },
      });
    },
  };
  const result = await vm.runInNewContext(
    `(${readPortalPDF.toString()})(target,allowed)`,
    context,
  );
  assert.equal(result.data, fixture.data);
  assert.equal(requested.options.credentials, "include");
  assert.equal(requested.options.redirect, "error");
  assert.equal(requested.options.headers, undefined);
  const challenge = await vm.runInNewContext(
    `(${readPortalPDF.toString()})(target,allowed)`,
    {
      ...context,
      fetch: async () =>
        new Response("<html>Challenge</html>", {
          headers: { "Content-Type": "text/html" },
        }),
    },
  );
  assert.equal(challenge.requiresHuman, true);
  assert.equal(challenge.data, undefined);
  const crossOrigin = await vm.runInNewContext(
    `(${readPortalPDF.toString()})(target,allowed)`,
    { ...context, target: "https://evil.test/a.pdf" },
  );
  assert.ok(crossOrigin.error);
});

function realPdf() {
  const stream = `BT /F1 12 Tf 50 750 Td (${text.normalize("NFD").replace(/[\u0300-\u036f]/g, "")}) Tj ET`;
  const objects = [
    "<< /Type /Catalog /Pages 2 0 R >>",
    "<< /Type /Pages /Kids [3 0 R] /Count 1 >>",
    "<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Resources << /Font << /F1 4 0 R >> >> /Contents 5 0 R >>",
    "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>",
    `<< /Length ${stream.length} >>\nstream\n${stream}\nendstream`,
  ];
  let data = "%PDF-1.4\n";
  const offsets = [];
  objects.forEach((obj, i) => {
    offsets.push(Buffer.byteLength(data));
    data += `${i + 1} 0 obj\n${obj}\nendobj\n`;
  });
  const offset = Buffer.byteLength(data);
  data += `xref\n0 6\n0000000000 65535 f \n${offsets.map((n) => String(n).padStart(10, "0") + " 00000 n ").join("\n")}\ntrailer\n<< /Size 6 /Root 1 0 R >>\nstartxref\n${offset}\n%%EOF`;
  return Buffer.from(data);
}
test("API da extensão: escopo, CORS, PDF original, conta privada e revogação", async (t) => {
  const engine = new PGlite(),
    db = adapter(engine);
  const server = await createApp(db, {
    production: false,
    registrationCode: "test",
  });
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  t.after(async () => {
    await new Promise((resolve) => server.close(resolve));
    await engine.close();
  });
  const base = `http://127.0.0.1:${server.address().port}`,
    extensionOrigin = "chrome-extension://" + "a".repeat(32);
  async function request(
    path,
    { method = "GET", body, cookie, token, origin } = {},
  ) {
    const response = await fetch(base + path, {
      method,
      headers: {
        "Content-Type": "application/json",
        ...(cookie ? { Cookie: cookie } : {}),
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
        ...(origin ? { Origin: origin } : {}),
      },
      body: body ? JSON.stringify(body) : undefined,
    });
    return {
      status: response.status,
      headers: response.headers,
      cookie: response.headers.get("set-cookie")?.split(";")[0],
      data: response.headers.get("content-type")?.includes("json")
        ? await response.json()
        : Buffer.from(await response.arrayBuffer()),
    };
  }
  assert.equal(
    (await request("/api/browser-import/session", { method: "POST" })).status,
    401,
  );
  const account = {
    name: "Teste",
    email: "batch@example.test",
    password: "long-test-password",
    code: "test",
  };
  const a = (await request("/api/register", { method: "POST", body: account }))
    .cookie;
  const b = (
    await request("/api/register", {
      method: "POST",
      body: { ...account, email: "other@example.test" },
    })
  ).cookie;
  const pairing = await request("/api/browser-import/session", {
    method: "POST",
    cookie: a,
  });
  const token = pairing.data.token;
  const preflight = await request("/api/browser-import/upload", {
    method: "OPTIONS",
    origin: extensionOrigin,
  });
  assert.equal(preflight.status, 200);
  assert.equal(
    preflight.headers.get("access-control-allow-origin"),
    extensionOrigin,
  );
  assert.equal(preflight.headers.get("access-control-allow-credentials"), null);
  assert.equal(
    (
      await request("/api/browser-import/upload", {
        method: "POST",
        origin: "https://evil.test",
        token,
        body: fixture,
      })
    ).status,
    403,
  );
  assert.equal((await request("/api/cases", { token })).status, 401);
  const pdf = realPdf();
  const uploaded = await request("/api/browser-import/upload", {
    method: "POST",
    origin: extensionOrigin,
    token,
    body: { ...fixture, data: pdf.toString("base64") },
  });
  assert.equal(uploaded.status, 200);
  assert.equal(uploaded.data.status, "imported");
  const id = uploaded.data.id;
  assert.deepEqual(
    (await request(`/api/sources/${id}/file`, { cookie: a })).data,
    pdf,
  );
  assert.equal(
    (await request(`/api/sources/${id}/file`, { cookie: b })).status,
    404,
  );
  assert.equal(
    (await request("/api/sources", { cookie: a })).data.sources[0].has_file,
    true,
  );
  assert.equal(
    (await request("/api/sources", { cookie: b })).data.sources.length,
    0,
  );
  assert.equal(
    (
      await request("/api/browser-import/upload", {
        method: "POST",
        token,
        body: { ...fixture, data: pdf.toString("base64") },
      })
    ).data.status,
    "duplicate",
  );
  await request("/api/browser-import/session", { method: "DELETE", cookie: a });
  assert.equal(
    (await request("/api/browser-import/status", { token })).status,
    401,
  );
  assert.equal(
    (
      await request("/api/browser-import/upload", {
        method: "POST",
        token,
        body: fixture,
      })
    ).status,
    401,
  );
});
