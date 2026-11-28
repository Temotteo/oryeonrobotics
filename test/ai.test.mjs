import { test } from "node:test";
import assert from "node:assert/strict";
import { PGlite } from "@electric-sql/pglite";
import { analyseWithAI } from "../lib/ai.mjs";
import { fetchOfficial, sourceUrl, TRIBUNAL_URL } from "../lib/legal.mjs";
import { createApp } from "../server.mjs";

const excerpt =
  "A indemnização depende da prova dos factos e do cumprimento dos requisitos legais.";
const source = {
  id: "fixture",
  title: "Fonte fictícia para testes",
  url: TRIBUNAL_URL,
  content:
    excerpt + " Este texto serve exclusivamente para testar a aplicação.",
  provenance: "Texto de teste",
};
const answer = {
  summary: "Análise de teste.",
  findings: [
    {
      sourceId: "F1",
      excerpt,
      analysis: "Exemplo de análise.",
      differences: "Conferir os factos.",
    },
  ],
  limitations: ["Dados fictícios."],
};
const completed = (data) =>
  new Response(
    JSON.stringify({
      status: "completed",
      output: [
        {
          type: "message",
          content: [{ type: "output_text", text: JSON.stringify(data) }],
        },
      ],
    }),
  );

test("lê a página www, extrai ligações oficiais e bloqueia redireccionamentos externos", async () => {
  assert.equal(sourceUrl(TRIBUNAL_URL), TRIBUNAL_URL);
  const calls = [];
  const page = await fetchOfficial(TRIBUNAL_URL, {
    fetchImpl: async (url) => {
      calls.push(url);
      return new Response(
        `<html><title>Índice do Tribunal</title><main><h1>Acórdãos</h1><p>${source.content}</p><a href="/decisoes/um.pdf">Acórdão de teste</a><a href="https://evil.test/acordao.pdf">Externo</a><script>conteúdo proibido</script></main></html>`,
        { headers: { "Content-Type": "text/html" } },
      );
    },
  });
  assert.deepEqual(calls, [TRIBUNAL_URL]);
  assert.equal(page.links.length, 1);
  assert.equal(page.links[0].url, "https://www.ts.gov.mz/decisoes/um.pdf");
  assert.equal(page.title, "Acórdãos");
  assert.ok(!page.text.includes("conteúdo proibido"));
  let count = 0;
  await assert.rejects(
    fetchOfficial(TRIBUNAL_URL, {
      fetchImpl: async () => {
        count++;
        return new Response(null, {
          status: 302,
          headers: { Location: "https://d6.rynguard.com/" },
        });
      },
    }),
    /fora das fontes autorizadas/,
  );
  assert.equal(count, 1);
  await assert.rejects(
    fetchOfficial(TRIBUNAL_URL, {
      fetchImpl: async () =>
        new Response("<h1>Access denied: Rynguard</h1>", {
          headers: { "Content-Type": "text/html" },
        }),
    }),
    /bloqueou/,
  );
});

test("API OpenAI recebe texto, store:false e esquema; referências inventadas são omitidas", async () => {
  let request;
  const result = await analyseWithAI("Pedido de análise", [source], {
    apiKey: "test-only-key",
    fetchImpl: async (url, options) => {
      assert.equal(url, "https://api.openai.com/v1/responses");
      request = JSON.parse(options.body);
      return completed({
        ...answer,
        findings: [
          ...answer.findings,
          { ...answer.findings[0], sourceId: "F99" },
          {
            ...answer.findings[0],
            excerpt: "Uma citação completamente inventada pelo modelo.",
          },
        ],
      });
    },
  });
  assert.equal(request.store, false);
  assert.equal(request.text.format.strict, true);
  assert.ok(request.input.includes(source.content));
  assert.ok(!request.input.includes("test-only-key"));
  assert.equal(result.findings.length, 1);
  assert.equal(result.findings[0].url, source.url);
  assert.ok(result.limitations.some((l) => l.includes("2 conclusões")));
});

test("falhas da IA são explícitas e não produzem análises falsas", async () => {
  await assert.rejects(analyseWithAI("x", [source], { apiKey: "" }), {
    status: 503,
  });
  await assert.rejects(analyseWithAI("x", [], { apiKey: "fake" }), {
    status: 422,
  });
  await assert.rejects(
    analyseWithAI("x".repeat(60001), [source], { apiKey: "fake" }),
    { status: 422 },
  );
  for (const [response, status] of [
    [new Response("{}", { status: 429 }), 429],
    [new Response("{}", { status: 401 }), 503],
    [new Response(JSON.stringify({ status: "incomplete", output: [] })), 502],
    [
      new Response(
        JSON.stringify({
          status: "completed",
          output: [{ content: [{ type: "refusal" }] }],
        }),
      ),
      422,
    ],
    [completed({ findings: [] }), 502],
  ])
    await assert.rejects(
      analyseWithAI("x", [source], {
        apiKey: "fake",
        fetchImpl: async () => response,
      }),
      { status },
    );
});

test("leitura pública e análise de processo exigem sessão, proprietário e consentimento", async (t) => {
  const engine = new PGlite();
  const db = {
    query: (sql, params) =>
      params
        ? engine.query(sql, params)
        : sql.includes("CREATE TABLE")
          ? engine.exec(sql)
          : engine.query(sql),
  };
  let reads = 0,
    aiCalls = 0;
  const server = await createApp(db, {
    production: false,
    registrationCode: "test-code",
    readOfficial: async (url) => {
      reads++;
      if (url.endsWith("/blocked")) throw Error("blocked");
      return {
        url,
        title: source.title,
        text: source.content,
        kind: "page",
        links: [],
      };
    },
    ai: {
      apiKey: "test-key",
      fetchImpl: async () => {
        aiCalls++;
        return completed(answer);
      },
    },
  });
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  t.after(async () => {
    await new Promise((resolve) => server.close(resolve));
    await engine.close();
  });
  const root = `http://127.0.0.1:${server.address().port}`;
  async function call(path, { method = "GET", body, cookie } = {}) {
    const res = await fetch(root + path, {
      method,
      headers: {
        "Content-Type": "application/json",
        ...(cookie ? { Cookie: cookie } : {}),
      },
      body: body ? JSON.stringify(body) : undefined,
    });
    return {
      status: res.status,
      data: await res.json(),
      cookie: res.headers.get("set-cookie")?.split(";")[0],
    };
  }
  assert.equal(
    (await call("/api/tribunal/read", { method: "POST", body: {} })).status,
    401,
  );
  const credentials = {
    name: "Teste IA",
    email: "ai@example.test",
    password: "senha-local-teste",
    code: "test-code",
  };
  const { cookie } = await call("/api/register", {
    method: "POST",
    body: credentials,
  });
  const { cookie: other } = await call("/api/register", {
    method: "POST",
    body: { ...credentials, email: "other@example.test" },
  });
  const config = await call("/api/ai/config", { cookie });
  assert.equal(config.data.enabled, true);
  assert.ok(!JSON.stringify(config).includes("test-key"));
  const page = await call("/api/tribunal/read", {
    method: "POST",
    cookie,
    body: {},
  });
  assert.equal(page.status, 200);
  assert.equal(page.data.page.url, TRIBUNAL_URL);
  assert.equal(aiCalls, 1);
  assert.equal(
    (
      await call("/api/tribunal/read", {
        method: "POST",
        cookie,
        body: { url: "https://evil.test" },
      })
    ).status,
    400,
  );
  assert.equal(reads, 1);
  assert.equal(
    (
      await call("/api/tribunal/read", {
        method: "POST",
        cookie,
        body: { url: "https://www.ts.gov.mz/blocked" },
      })
    ).status,
    422,
  );
  assert.equal(aiCalls, 1);
  const saved = await call("/api/sources", {
    method: "POST",
    cookie,
    body: { title: source.title, url: source.url, content: source.content },
  });
  assert.equal(saved.status, 201);
  const created = await call("/api/cases", {
    method: "POST",
    cookie,
    body: {
      title: "Indemnização",
      client: "Teste",
      area: "Civil",
      status: "Activo",
    },
  });
  const path = `/api/cases/${created.data.id}/analysis`;
  assert.equal(
    (
      await call(path, {
        method: "POST",
        cookie: other,
        body: { mode: "ai", consent: true },
      })
    ).status,
    404,
  );
  assert.equal(
    (await call(path, { method: "POST", cookie, body: { mode: "ai" } })).status,
    400,
  );
  assert.equal(aiCalls, 1);
  const analysis = await call(path, {
    method: "POST",
    cookie,
    body: { mode: "ai", consent: true, text: "Examinar a indemnização." },
  });
  assert.equal(analysis.status, 200);
  assert.equal(analysis.data.analysis.findings.length, 1);
  assert.equal(aiCalls, 2);
  const uploaded = await call("/api/sources", {
    method: "POST",
    cookie,
    body: {
      title: "Fonte em ficheiro",
      url: source.url,
      fileName: "fonte.txt",
      fileData: Buffer.from(source.content).toString("base64"),
    },
  });
  assert.equal(uploaded.status, 201);
  const list = await call("/api/sources", { cookie });
  assert.ok(
    list.data.sources.some((s) => s.provenance.includes("Ficheiro fornecido")),
  );
});
