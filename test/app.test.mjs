import { test } from "node:test";
import assert from "node:assert/strict";
import { PGlite } from "@electric-sql/pglite";
import { createApp } from "../server.mjs";
import { sourceUrl, compare } from "../lib/legal.mjs";
import { extractText } from "../lib/extract.mjs";
import JSZip from "jszip";

test("fontes restritas e comparação fundamentada em excertos", () => {
  for (const url of [
    "http://ts.gov.mz",
    "https://ts.gov.mz.evil.test",
    "https://localhost",
    "https://ts.gov.mz:444",
    "https://user:password@ts.gov.mz",
  ])
    assert.throws(() => sourceUrl(url));
  assert.equal(
    sourceUrl("https://mozjuris.ts.gov.mz/decisao/123"),
    "https://mozjuris.ts.gov.mz/decisao/123",
  );
  const text = "Despedimento e indemnização por incumprimento contratual.";
  const results = compare("Pedido de indemnização por despedimento", [
    {
      id: "1",
      title: "Fonte de teste",
      url: "https://ts.gov.mz/teste",
      content: text,
    },
  ]);
  assert.equal(results.length, 1);
  assert.equal(results[0].excerpts[0], text);
  assert.equal(compare("furto qualificado", [{ content: text }]).length, 0);
});
test("extracção de texto e rejeição de Word inválido", async () => {
  assert.equal(
    await extractText("carta.txt", Buffer.from("Notificação do tribunal.")),
    "Notificação do tribunal.",
  );
  await assert.rejects(extractText("carta.docx", Buffer.from("invalid")));
});
test("extracção de PDF digital e DOCX válidos", async () => {
  const content = "BT /F1 12 Tf 50 750 Td (Indemnizacao contratual) Tj ET";
  const objects = [
    "<< /Type /Catalog /Pages 2 0 R >>",
    "<< /Type /Pages /Kids [3 0 R] /Count 1 >>",
    "<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Resources << /Font << /F1 4 0 R >> >> /Contents 5 0 R >>",
    "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>",
    `<< /Length ${content.length} >>\nstream\n${content}\nendstream`,
  ];
  let pdf = "%PDF-1.4\n";
  const offsets = [0];
  objects.forEach((value, index) => {
    offsets.push(Buffer.byteLength(pdf));
    pdf += `${index + 1} 0 obj\n${value}\nendobj\n`;
  });
  const xref = Buffer.byteLength(pdf);
  pdf += `xref\n0 6\n0000000000 65535 f \n${offsets
    .slice(1)
    .map((n) => String(n).padStart(10, "0") + " 00000 n ")
    .join(
      "\n",
    )}\ntrailer\n<< /Size 6 /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF`;
  assert.match(
    await extractText("teste.pdf", Buffer.from(pdf)),
    /Indemnizacao contratual/,
  );
  const zip = new JSZip();
  zip.file(
    "[Content_Types].xml",
    '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/></Types>',
  );
  zip.file(
    "_rels/.rels",
    '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/></Relationships>',
  );
  zip.file(
    "word/document.xml",
    '<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body><w:p><w:r><w:t>Notificação judicial de teste.</w:t></w:r></w:p></w:body></w:document>',
  );
  assert.match(
    await extractText(
      "teste.docx",
      await zip.generateAsync({ type: "nodebuffer" }),
    ),
    /Notificação judicial/,
  );
});
test("login, isolamento de contas, processos, documentos, fontes e logout", async (t) => {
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
  const server = await createApp(db, {
    production: false,
    registrationCode: "convite-de-teste",
  });
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  t.after(async () => {
    await new Promise((resolve) => server.close(resolve));
    await db.end();
  });
  const base = `http://127.0.0.1:${server.address().port}`;
  async function request(path, { method = "GET", data, cookie, origin } = {}) {
    const response = await fetch(base + path, {
      method,
      headers: {
        "Content-Type": "application/json",
        ...(cookie ? { Cookie: cookie } : {}),
        ...(origin ? { Origin: origin } : {}),
      },
      body: data ? JSON.stringify(data) : undefined,
    });
    return {
      status: response.status,
      cookie: response.headers.get("set-cookie"),
      data: response.headers.get("content-type")?.includes("json")
        ? await response.json()
        : await response.text(),
    };
  }
  assert.equal((await request("/api/cases")).status, 401);
  const account = {
    name: "Advogada A",
    email: "a@example.test",
    password: "palavra-passe-segura",
    code: "convite-de-teste",
  };
  assert.equal(
    (
      await request("/api/register", {
        method: "POST",
        data: { ...account, code: "errado" },
      })
    ).status,
    403,
  );
  const registration = await request("/api/register", {
    method: "POST",
    data: account,
  });
  assert.equal(registration.status, 200);
  assert.match(registration.cookie, /HttpOnly/);
  assert.match(registration.cookie, /SameSite=Strict/);
  const a = registration.cookie.split(";")[0];
  const second = await request("/api/register", {
    method: "POST",
    data: { ...account, name: "Advogado B", email: "b@example.test" },
  });
  const b = second.cookie.split(";")[0];
  const stored = (
    await db.query("SELECT password FROM users WHERE email=$1", [account.email])
  ).rows[0];
  assert.notEqual(stored.password, account.password);
  assert.equal(
    (
      await request("/api/login", {
        method: "POST",
        data: { email: account.email, password: "errada" },
      })
    ).status,
    401,
  );
  assert.equal(
    (await request("/api/login", { method: "POST", data: account })).status,
    200,
  );
  assert.equal(
    (
      await request("/api/cases", {
        method: "POST",
        cookie: a,
        origin: "https://attacker.test",
        data: {},
      })
    ).status,
    403,
  );
  const payload = {
    title: "Despedimento e indemnização",
    client: "Cliente A",
    area: "Laboral",
    status: "Activo",
    deadline: "2026-12-10",
    notes: "Contestação de despedimento com indemnização.",
  };
  const created = await request("/api/cases", {
    method: "POST",
    cookie: a,
    data: payload,
  });
  assert.equal(created.status, 201);
  const id = created.data.id;
  const activity = "/api/cases/" + id + "/activity";
  const hearing = {
    kind: "Audiência",
    title: "Depoimento",
    day: "2027-01-21",
    clock: "10:30",
    urgent: true,
  };
  const post = (data) => request(activity, { method: "POST", cookie: a, data });
  assert.equal((await post({ ...hearing, clock: "" })).status, 400);
  assert.equal((await post({ ...hearing, day: "2027-02-29" })).status, 400);
  assert.equal(
    (await post({ ...hearing, kind: "Horas", minutes: -5 })).status,
    400,
  );
  const event = await post(hearing);
  assert.equal(event.status, 201);
  const item = activity + "/" + event.data.id;
  for (const method of ["PATCH", "PUT", "DELETE"]) {
    assert.equal(
      (
        await request(item, {
          method,
          cookie: b,
          data: { ...hearing, done: true },
        })
      ).status,
      404,
    );
  }
  assert.equal(
    (
      await request(item, {
        method: "PUT",
        cookie: a,
        data: { ...hearing, clock: "11:15" },
      })
    ).status,
    200,
  );
  for (const kind of ["Tarefa", "Prazo", "Nota", "Horas"]) {
    assert.equal(
      (await post({ kind, title: "Interno", day: hearing.day, minutes: 80 }))
        .status,
      201,
    );
  }
  const pending = async () =>
    (await request("/api/cases", { cookie: a })).data.cases[0].pending;
  assert.equal((await pending()).length, 3);
  assert.equal(
    (await pending()).find((x) => x.kind === "Audiência").clock,
    "11:15",
  );
  for (const done of [true, false]) {
    assert.equal(
      (await request(item, { method: "PATCH", cookie: a, data: { done } }))
        .status,
      200,
    );
    assert.equal((await pending()).length, done ? 2 : 3);
  }
  const history = (await request("/api/cases/" + id, { cookie: a })).data
    .activities;
  assert.equal(history.length, 5);
  assert.equal(
    history.reduce((total, x) => total + x.minutes, 0),
    80,
  );
  assert.equal(history[0].day_iso, hearing.day);
  assert.equal(
    (await request(item, { method: "DELETE", cookie: a })).status,
    200,
  );
  assert.equal((await pending()).length, 2);
  assert.equal((await request("/api/cases/" + id, { cookie: b })).status, 404);
  assert.equal(
    (
      await request("/api/cases/" + id, {
        method: "PUT",
        cookie: b,
        data: payload,
      })
    ).status,
    404,
  );
  assert.equal(
    (await request("/api/cases/" + id, { method: "DELETE", cookie: b })).status,
    404,
  );
  assert.equal(
    (
      await request("/api/cases/" + id, {
        method: "PUT",
        cookie: a,
        data: { ...payload, deadline: "2026-02-31" },
      })
    ).status,
    400,
  );
  const file = Buffer.from(
    "A carta descreve despedimento e pede indemnização.",
  );
  const uploaded = await request(`/api/cases/${id}/documents`, {
    method: "POST",
    cookie: a,
    data: { name: "carta.txt", data: file.toString("base64") },
  });
  assert.equal(uploaded.status, 201);
  const docId = uploaded.data.id;
  assert.equal(
    (await request("/api/documents/" + docId, { cookie: b })).status,
    404,
  );
  assert.equal(
    (
      await request("/api/documents/" + docId, {
        method: "PUT",
        cookie: b,
        data: { text: "alteração" },
      })
    ).status,
    404,
  );
  assert.equal(
    (await request("/api/documents/" + docId, { cookie: a })).data,
    file.toString(),
  );
  assert.equal(
    (
      await request("/api/documents/" + docId, {
        method: "PUT",
        cookie: a,
        data: { text: "Indemnização por despedimento." },
      })
    ).status,
    200,
  );
  const source = await request("/api/sources", {
    method: "POST",
    cookie: a,
    data: {
      title: "Decisão de teste (ficcional)",
      url: "https://mozjuris.ts.gov.mz/teste",
      content: "Foi discutida indemnização por despedimento no acórdão.",
    },
  });
  assert.equal(source.status, 201);
  const savedPath = "/api/sources/" + source.data.id;
  assert.equal((await request(savedPath,{cookie:a})).data.content,
    "Foi discutida indemnização por despedimento no acórdão.");
  assert.equal((await request(savedPath,{cookie:b})).status,404);
  const saved = (await request("/api/sources",{cookie:a})).data.sources[0];
  assert.match(saved.preview,/indemnização/);
  assert.equal(saved.content,undefined);
  assert.equal(
    (await request("/api/sources", { cookie: b })).data.sources.length,
    0,
  );
  const analysis = await request(`/api/cases/${id}/analysis`, {
    method: "POST",
    cookie: a,
    data: { text: "" },
  });
  assert.equal(analysis.status, 200);
  assert.equal(analysis.data.results.length, 1);
  assert.match(analysis.data.results[0].provenance, /não verificado/);
  const listing = await request("/api/cases", { cookie: a });
  assert.equal(listing.status, 200);
  assert.equal(listing.data.cases[0].document_count, 1);
  assert.equal(
    (await request("/api/cases", { cookie: b })).data.cases.length,
    0,
  );
  assert.equal(
    (await request("/api/cases/" + id, { method: "DELETE", cookie: a })).status,
    200,
  );
  assert.equal(
    (await request("/api/documents/" + docId, { cookie: a })).status,
    404,
  );
  assert.equal(
    (await request("/api/logout", { method: "POST", cookie: a })).status,
    200,
  );
  assert.equal((await request("/api/me", { cookie: a })).status, 401);
});
