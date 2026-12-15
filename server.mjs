import http from "node:http";
import { readFile } from "node:fs/promises";
import {
  randomBytes,
  randomUUID,
  scrypt,
  timingSafeEqual,
  createHash,
} from "node:crypto";
import { promisify } from "node:util";
import { pathToFileURL } from "node:url";
import { createPool, schema } from "./lib/db.mjs";
import {
  sourceUrl,
  decisionText,
  fetchOfficial,
  compare,
  TRIBUNAL_URL,
} from "./lib/legal.mjs";
import { extractText } from "./lib/extract.mjs";
import { analyseWithAI, aiConfiguration } from "./lib/ai.mjs";
import { research, searchTerms } from "./lib/research.mjs";
import {
  issueImportSession,
  importToken,
  importStatus,
  reserveImport,
  saveBrowserPDF,
} from "./lib/browser-import.mjs";

const derive = promisify(scrypt);
const digest = (value) => createHash("sha256").update(value).digest("hex");
const statuses = [
  "Activo",
  "Em audiência",
  "Aguarda decisão",
  "Concluído",
  "Arquivado",
];
const areas = [
  "Civil",
  "Criminal",
  "Laboral",
  "Comercial",
  "Família",
  "Administrativo",
  "Outro",
];
const fail = (status, message) => {
  throw Object.assign(new Error(message), { status });
};
function field(value, name, max = 200, required = true) {
  if (
    typeof value !== "string" ||
    value.length > max ||
    (required && !value.trim())
  )
    fail(400, `Verifique o campo ${name}.`);
  return value.trim();
}
async function body(req) {
  if (!req.headers["content-type"]?.startsWith("application/json"))
    fail(415, "Envie JSON.");
  const chunks = [];
  let size = 0;
  for await (const chunk of req) {
    size += chunk.length;
    if (size > 12_000_000) fail(413, "O pedido excede o limite de 12 MB.");
    chunks.push(chunk);
  }
  try {
    const result = JSON.parse(Buffer.concat(chunks).toString());
    if (!result || Array.isArray(result) || typeof result !== "object")
      throw Error();
    return result;
  } catch {
    fail(400, "Pedido inválido.");
  }
}
export async function createApp(db, options = {}) {
  await db.query(schema);
  const production =
    options.production ?? process.env.NODE_ENV === "production";
  const registrationCode =
    options.registrationCode ?? process.env.REGISTRATION_CODE;
  if (production && !registrationCode)
    throw new Error("REGISTRATION_CODE é obrigatório em produção.");
  const limits = new Map();
  const importing = new Set();
  const aiConfig = options.ai ?? {};
  const readOfficial = options.readOfficial ?? fetchOfficial;
  const aiRequests = new Map(),
    aiPending = new Set();
  async function useAI(userId, action) {
    if (!aiConfiguration(aiConfig).apiKey)
      fail(
        503,
        "A IA ainda não está configurada. Adicione OPENAI_API_KEY no Environment do serviço Render.",
      );
    const now = Date.now();
    for (const [key, value] of aiRequests)
      if (value.until < now) aiRequests.delete(key);
    const limit = aiRequests.get(userId) || { count: 0, until: now + 60000 };
    if (aiPending.has(userId) || limit.count >= 6)
      fail(
        429,
        "Aguarde a análise actual ou tente novamente dentro de um minuto.",
      );
    limit.count++;
    aiRequests.set(userId, limit);
    aiPending.add(userId);
    try {
      return await action();
    } finally {
      aiPending.delete(userId);
    }
  }
  const server = http.createServer(async (req, res) => {
    res.setHeader("X-Content-Type-Options", "nosniff");
    res.setHeader("X-Frame-Options", "DENY");
    res.setHeader("Referrer-Policy", "no-referrer");
    res.setHeader(
      "Content-Security-Policy",
      "default-src 'self'; script-src 'self'; style-src 'self'; img-src 'self' data:; connect-src 'self'; frame-ancestors 'none'; base-uri 'none'; form-action 'self'",
    );
    if (production)
      res.setHeader("Strict-Transport-Security", "max-age=31536000");
    const send = (status, data) => {
      res.writeHead(status, {
        "Content-Type": "application/json; charset=utf-8",
        "Cache-Control": "no-store",
      });
      res.end(JSON.stringify(data));
    };
    const cookie = (value, age) =>
      res.setHeader(
        "Set-Cookie",
        `lex_session=${value}; Path=/; HttpOnly; SameSite=Strict; Max-Age=${age}${production ? "; Secure" : ""}`,
      );
    try {
      const url = new URL(req.url, "http://localhost");
      const path = url.pathname;
      const method = req.method;
      if (path === "/health" && method === "GET") {
        await db.query("SELECT 1");
        return send(200, { status: "ok" });
      }
      if (!path.startsWith("/api/")) {
        if (method !== "GET") fail(405, "Método não permitido.");
        const assets = {
          "/": ["index.html", "text/html"],
          "/app.js": ["app.js", "text/javascript"],
          "/styles.css": ["styles.css", "text/css"],
          "/lex-browser-import.zip": [
            "lex-browser-import.zip",
            "application/zip",
          ],
        };
        const asset = assets[path];
        if (!asset) fail(404, "Página não encontrada.");
        res.writeHead(200, {
          "Content-Type": `${asset[1]}; charset=utf-8`,
          "Cache-Control": "no-cache",
        });
        return res.end(
          await readFile(new URL(`./public/${asset[0]}`, import.meta.url)),
        );
      }
      // Only these two scoped endpoints accept extension origins. No cookies/CORS credentials.
      if (
        ["/api/browser-import/status", "/api/browser-import/upload"].includes(
          path,
        )
      ) {
        const origin = req.headers.origin;
        if (origin && !/^chrome-extension:\/\/[a-p]{32}$/.test(origin))
          fail(403, "Origem de extensão não autorizada.");
        if (origin) {
          res.setHeader("Access-Control-Allow-Origin", origin);
          res.setHeader("Vary", "Origin");
        }
        if (method === "OPTIONS") {
          res.setHeader("Access-Control-Allow-Methods", "GET, POST, OPTIONS");
          res.setHeader(
            "Access-Control-Allow-Headers",
            "Authorization, Content-Type",
          );
          return send(200, { ok: true });
        }
        const tokenHash = importToken(req);
        if (path.endsWith("/status") && method === "GET")
          return send(200, await importStatus(db, tokenHash));
        if (path.endsWith("/upload") && method === "POST") {
          const userId = await reserveImport(db, tokenHash);
          if (importing.has(userId))
            fail(429, "Já há um PDF a ser importado para esta conta. Aguarde.");
          importing.add(userId);
          try {
            return send(
              200,
              await saveBrowserPDF(db, userId, tokenHash, await body(req)),
            );
          } finally {
            importing.delete(userId);
          }
        }
        fail(405, "Método não permitido.");
      }
      if (!["GET", "HEAD"].includes(method)) {
        const origin = req.headers.origin;
        const expected =
          process.env.APP_ORIGIN ||
          `${production ? "https" : "http"}://${req.headers.host}`;
        if (
          (origin && origin !== expected) ||
          req.headers["sec-fetch-site"] === "cross-site"
        )
          fail(403, "Origem do pedido não autorizada.");
      }
      if (path === "/api/register" || path === "/api/login") {
        if (method !== "POST") fail(405, "Método não permitido.");
        const b = await body(req);
        const email = field(b.email, "email", 254).toLowerCase();
        if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email))
          fail(400, "Email inválido.");
        const password = field(b.password, "palavra-passe", 128);
        const now = Date.now();
        for (const [key, value] of limits)
          if (value.until < now) limits.delete(key);
        for (const key of [
          `email:${email}`,
          `ip:${req.socket.remoteAddress}`,
        ]) {
          const count = limits.get(key) || { count: 0, until: now + 900000 };
          count.count++;
          limits.set(key, count);
          if (count.count > (key.startsWith("email:") ? 12 : 150))
            fail(429, "Demasiadas tentativas. Tente novamente em 15 minutos.");
        }
        let user;
        if (path === "/api/register") {
          if (
            registrationCode &&
            (typeof b.code !== "string" ||
              digest(b.code) !== digest(registrationCode))
          )
            fail(403, "Código de convite inválido.");
          if (password.length < 12)
            fail(400, "Use uma palavra-passe com pelo menos 12 caracteres.");
          const name = field(b.name, "nome", 100);
          const salt = randomBytes(16).toString("hex");
          const hash = (await derive(password, salt, 64)).toString("hex");
          user = { id: randomUUID(), name, email };
          try {
            await db.query(
              "INSERT INTO users(id,name,email,password) VALUES($1,$2,$3,$4)",
              [user.id, name, email, `${salt}:${hash}`],
            );
          } catch (error) {
            if (error.code === "23505")
              fail(409, "Não foi possível criar a conta com estes dados.");
            throw error;
          }
        } else {
          user = (await db.query("SELECT * FROM users WHERE email=$1", [email]))
            .rows[0];
          const [salt, hash] = (
            user?.password || `${"0".repeat(32)}:${"0".repeat(128)}`
          ).split(":");
          const key = await derive(password, salt, 64);
          if (!timingSafeEqual(key, Buffer.from(hash, "hex")) || !user)
            fail(401, "Email ou palavra-passe incorrectos.");
        }
        const token = randomBytes(32).toString("hex");
        await db.query(
          "DELETE FROM sessions WHERE expires_at < CURRENT_TIMESTAMP",
        );
        await db.query(
          "INSERT INTO sessions(token,user_id,expires_at) VALUES($1,$2,$3)",
          [digest(token), user.id, new Date(Date.now() + 86400000)],
        );
        cookie(token, 86400);
        return send(200, {
          user: { id: user.id, name: user.name, email: user.email },
        });
      }
      const token = req.headers.cookie
        ?.split(";")
        .map((p) => p.trim())
        .find((p) => p.startsWith("lex_session="))
        ?.slice(12);
      const user =
        token &&
        (
          await db.query(
            "SELECT u.id,u.name,u.email FROM users u JOIN sessions s ON u.id=s.user_id WHERE s.token=$1 AND s.expires_at>CURRENT_TIMESTAMP",
            [digest(token)],
          )
        ).rows[0];
      if (!user) fail(401, "Inicie sessão para continuar.");
      if (path === "/api/me" && method === "GET") return send(200, { user });
      if (path === "/api/browser-import/session") {
        if (method === "POST")
          return send(201, await issueImportSession(db, user.id));
        if (method === "DELETE") {
          await db.query(
            "DELETE FROM browser_import_sessions WHERE user_id=$1",
            [user.id],
          );
          return send(200, { ok: true });
        }
        fail(405, "Método não permitido.");
      }
      if (path === "/api/ai/config" && method === "GET") {
        const config = aiConfiguration(aiConfig);
        return send(200, {
          enabled: Boolean(config.apiKey),
          model: config.model,
          tribunalUrl: TRIBUNAL_URL,
        });
      }
      if(path==="/api/tribunal/search" && method==="POST"){
        const b=await body(req);
        const query=field(b.query,"assunto ou referência",200);
        const page=b.page??1;
        if(!Number.isInteger(page)||page<1||page>10000)fail(400,"Página inválida.");
        const {groups,notice,pending}=await searchTerms(query,page,b.exact===true,options.jurisFetch);
        if(groups.length)return send(200,{...groups[0],groups:groups.length>1?groups:undefined,pending,notice,page,source:"JURIS"});
        if(page===1 && b.fallback===true && aiConfiguration(aiConfig).apiKey){
          const web=await useAI(user.id,()=>research(query,aiConfig));
          return send(200,{...web,notice,source:"Pesquisa web",page:1});
        }
        return send(200,{links:[],notice,page,source:"JURIS"});
      }
      if (path === "/api/tribunal/read" && method === "POST") {
        const b = await body(req);
        let target;
        try {
          target = sourceUrl(b.url || TRIBUNAL_URL);
        } catch (error) {
          fail(400, error.message);
        }
        const result = await useAI(user.id, async () => {
          let page;
          try {
            page = await readOfficial(target);
          } catch {
            fail(
              422,
              "Não foi possível ler a fonte oficial. O portal pode estar indisponível ou protegido. Abra a ligação e importe o PDF ou texto manualmente. Nenhum conteúdo foi enviado à IA.",
            );
          }
          const analysis = await analyseWithAI(
            "Descreve o conteúdo efectivamente lido nesta página ou documento do Tribunal Supremo. Identifica se é um índice. Não analises o conteúdo de ligações que não foram abertas.",
            [
              {
                title: page.title,
                url: page.url,
                content: page.text,
                provenance: "Texto obtido da ligação oficial nesta consulta",
              },
            ],
            aiConfig,
          );
          return {
            analysis,
            page: {
              title: page.title,
              url: page.url,
              kind: page.kind,
              links: page.links,
            },
          };
        });
        return send(200, result);
      }
      if (path === "/api/logout" && method === "POST") {
        await db.query("DELETE FROM sessions WHERE token=$1", [digest(token)]);
        cookie("", 0);
        return send(200, { ok: true });
      }
      if (path === "/api/cases" && method === "GET")
        return send(200, {
          cases: (
            await db.query(
              "SELECT c.*, (SELECT COUNT(*)::integer FROM documents d WHERE d.case_id=c.id) AS document_count, COALESCE((SELECT json_agg(a) FROM case_activity a WHERE a.case_id=c.id AND NOT done AND kind IN ('Tarefa','Prazo','Audiência')), '[]') AS pending FROM cases c WHERE user_id=$1 ORDER BY created_at DESC",
              [user.id],
            )
          ).rows,
        });
      const caseRoute = path.match(
        /^\/api\/cases\/([a-f0-9-]+)(?:\/(documents|analysis|activity))?(?:\/([a-f0-9-]+))?$/,
      );
      let current;
      if (caseRoute) {
        if (caseRoute[3] && caseRoute[2] !== "activity")
          fail(404, "Recurso não encontrado.");
        current = (
          await db.query("SELECT * FROM cases WHERE id=$1 AND user_id=$2", [
            caseRoute[1],
            user.id,
          ])
        ).rows[0];
        if (!current) fail(404, "Processo não encontrado.");
      }
      if (caseRoute?.[2] === "activity") {
        const id = caseRoute[3];
        if (id && method === "DELETE") {
          const removed = await db.query(
            "DELETE FROM case_activity WHERE id=$1 AND case_id=$2 RETURNING id",
            [id, current.id],
          );
          if (!removed.rows.length) fail(404, "Registo não encontrado.");
          return send(200, { ok: true });
        }
        if (id && method === "PATCH") {
          const { done } = await body(req);
          if (typeof done !== "boolean") fail(400, "Estado inválido.");
          const updated = await db.query(
            "UPDATE case_activity SET done=$3 WHERE id=$1 AND case_id=$2 AND kind IN ('Tarefa','Prazo','Audiência') RETURNING id",
            [id, current.id, done],
          );
          if (!updated.rows.length) fail(404, "Compromisso não encontrado.");
          return send(200, { ok: true });
        }
        if (method !== (id ? "PUT" : "POST"))
          fail(405, "Método não permitido.");
        const b = await body(req);
        const { kind, day, clock = "" } = b;
        if (!["Tarefa", "Prazo", "Audiência", "Nota", "Horas"].includes(kind))
          fail(400, "Tipo inválido.");
        if (
          typeof day !== "string" ||
          !/^[1-9]\d{3}-\d\d-\d\d$/.test(day) ||
          !Number.isFinite(Date.parse(day)) ||
          new Date(day).toISOString().slice(0, 10) !== day
        )
          fail(400, "Verifique a data.");
        if (
          typeof clock !== "string" ||
          (clock && !/^([01]\d|2[0-3]):[0-5]\d$/.test(clock)) ||
          (kind === "Audiência" && !clock)
        )
          fail(400, "Indique uma hora válida.");
        const minutes = kind === "Horas" ? b.minutes : 0;
        if (
          kind === "Horas" &&
          (!Number.isInteger(minutes) || minutes < 1 || minutes > 1440)
        )
          fail(400, "Indique entre 1 e 1440 minutos.");
        const values = [
          id || randomUUID(),
          current.id,
          kind,
          field(b.title, "assunto"),
          field(b.details ?? "", "descrição", 5000, false),
          day,
          clock,
          !["Horas", "Nota"].includes(kind) && b.urgent === true,
          minutes,
        ];
        const saved = await db.query(
          id
            ? "UPDATE case_activity SET title=$4,details=$5,day=$6,clock=$7,urgent=$8,minutes=$9 WHERE id=$1 AND case_id=$2 AND kind=$3 RETURNING id"
            : "INSERT INTO case_activity(id,case_id,kind,title,details,day,clock,urgent,minutes) VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9) RETURNING id",
          values,
        );
        if (!saved.rows.length) fail(404, "Registo não encontrado.");
        return send(id ? 200 : 201, saved.rows[0]);
      }
      if (
        (path === "/api/cases" && method === "POST") ||
        (caseRoute && !caseRoute[2] && method === "PUT")
      ) {
        const b = await body(req);
        const id = current?.id || randomUUID();
        const title = field(b.title, "assunto"),
          client = field(b.client, "cliente"),
          reference = field(b.reference ?? "", "referência", 100, false),
          court = field(b.court ?? "", "tribunal", 200, false),
          notes = field(b.notes ?? "", "notas", 20000, false);
        if (!areas.includes(b.area) || !statuses.includes(b.status))
          fail(400, "Área ou estado inválidos.");
        const deadline = b.deadline || null;
        if (
          deadline &&
          (!/^\d{4}-\d{2}-\d{2}$/.test(deadline) ||
            !Number.isFinite(Date.parse(deadline)) ||
            new Date(deadline).toISOString().slice(0, 10) !== deadline)
        )
          fail(400, "Data inválida.");
        const values = [
          id,
          user.id,
          title,
          client,
          reference,
          b.area,
          b.status,
          court,
          deadline,
          notes,
        ];
        if (current)
          await db.query(
            "UPDATE cases SET title=$3,client=$4,reference=$5,area=$6,status=$7,court=$8,deadline=$9,notes=$10 WHERE id=$1 AND user_id=$2",
            values,
          );
        else
          await db.query(
            "INSERT INTO cases(id,user_id,title,client,reference,area,status,court,deadline,notes) VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10)",
            values,
          );
        return send(current ? 200 : 201, { id });
      }
      if (caseRoute && !caseRoute[2] && method === "GET")
        return send(200, {
          case: current,
          activities: (
            await db.query(
              "SELECT a.*,to_char(day,'YYYY-MM-DD') AS day_iso FROM case_activity a WHERE case_id=$1 ORDER BY day DESC,clock DESC,created_at DESC",
              [current.id],
            )
          ).rows,
          documents: (
            await db.query(
              "SELECT id,name,extracted_text,extraction_status,created_at FROM documents WHERE case_id=$1 ORDER BY created_at DESC",
              [current.id],
            )
          ).rows,
        });
      if (caseRoute && !caseRoute[2] && method === "DELETE") {
        await db.query("DELETE FROM cases WHERE id=$1 AND user_id=$2", [
          current.id,
          user.id,
        ]);
        return send(200, { ok: true });
      }
      if (caseRoute?.[2] === "documents" && method === "POST") {
        const b = await body(req);
        const name = field(b.name, "nome do ficheiro", 200);
        if (!/\.(pdf|docx|txt|md|eml)$/i.test(name))
          fail(400, "Formatos permitidos: PDF, DOCX, TXT, MD e EML.");
        if (
          typeof b.data !== "string" ||
          !/^[A-Za-z0-9+/]*={0,2}$/.test(b.data)
        )
          fail(400, "Ficheiro inválido.");
        const content = Buffer.from(b.data, "base64");
        if (!content.length || content.length > 8_000_000)
          fail(400, "O ficheiro deve ter entre 1 byte e 8 MB.");
        let extracted = "",
          extractionStatus = "extraído";
        try {
          extracted = await extractText(name, content);
          if (!extracted)
            extractionStatus = "sem texto: adicione uma transcrição";
        } catch {
          extractionStatus = "extracção indisponível: adicione uma transcrição";
        }
        const id = randomUUID();
        await db.query(
          "INSERT INTO documents(id,case_id,name,content,extracted_text,extraction_status) VALUES($1,$2,$3,$4,$5,$6)",
          [id, current.id, name, content, extracted, extractionStatus],
        );
        return send(201, { id, extractionStatus });
      }
      const docRoute = path.match(/^\/api\/documents\/([a-f0-9-]+)$/);
      if (docRoute) {
        const doc = (
          await db.query(
            "SELECT d.* FROM documents d JOIN cases c ON c.id=d.case_id WHERE d.id=$1 AND c.user_id=$2",
            [docRoute[1], user.id],
          )
        ).rows[0];
        if (!doc) fail(404, "Documento não encontrado.");
        if (method === "GET") {
          res.writeHead(200, {
            "Content-Type": "application/octet-stream",
            "Content-Disposition": `attachment; filename*=UTF-8''${encodeURIComponent(doc.name)}`,
            "Cache-Control": "no-store",
          });
          return res.end(doc.content);
        }
        if (method === "PUT") {
          const b = await body(req);
          await db.query(
            "UPDATE documents SET extracted_text=$1,extraction_status=$2 WHERE id=$3",
            [
              field(b.text, "transcrição", 300000),
              "transcrição manual",
              doc.id,
            ],
          );
          return send(200, { ok: true });
        }
        if (method === "DELETE") {
          await db.query("DELETE FROM documents WHERE id=$1", [doc.id]);
          return send(200, { ok: true });
        }
      }
      if (path === "/api/sources" && method === "GET")
        return send(200, {
          sources: (
            await db.query(
              "SELECT s.id,s.title,s.url,s.provenance,s.created_at,left(s.content,3000) AS excerpt, EXISTS(SELECT 1 FROM source_files f WHERE f.source_id=s.id) AS has_file FROM sources s WHERE s.user_id=$1 ORDER BY s.created_at DESC",
              [user.id],
            )
          ).rows.map(({excerpt,...source}) => {
            const text = decisionText(source.url,excerpt);
            const summary = text.split(/sumário\s*\n/i).at(-1).split(/decisão texto parcial/i)[0].trim() || text;
            return {...source,preview:summary.slice(0,240)+(summary.length>240?"…":"")};
          }),
        });
      if (path === "/api/sources" && method === "POST") {
        const b = await body(req);
        const title = field(b.title, "título");
        let url;
        try {
          url = sourceUrl(b.url);
        } catch (e) {
          fail(400, e.message);
        }
        let content, provenance;
        if (b.fileData) {
          if (
            typeof b.fileData !== "string" ||
            !/^[A-Za-z0-9+/]*={0,2}$/.test(b.fileData) ||
            typeof b.fileName !== "string" ||
            !/\.(pdf|docx|txt)$/i.test(b.fileName)
          )
            fail(400, "Seleccione um PDF, DOCX ou TXT válido.");
          const bytes = Buffer.from(b.fileData, "base64");
          if (!bytes.length || bytes.length > 8_000_000)
            fail(400, "O limite por ficheiro é 8 MB.");
          try {
            content = await extractText(b.fileName, bytes);
          } catch {
            fail(
              422,
              "Não foi possível extrair texto. Cole uma transcrição da fonte.",
            );
          }
          if (content.length < 100)
            fail(
              422,
              "O ficheiro não tem texto suficiente. Cole uma transcrição da fonte.",
            );
          provenance =
            "Ficheiro fornecido pelo utilizador; origem e autenticidade não verificadas automaticamente";
        } else if (b.content?.trim()) {
          content = field(b.content, "texto da fonte", 300000);
          provenance =
            "Texto fornecido pelo utilizador; não verificado automaticamente";
        } else {
          try {
            const result = await readOfficial(url);
            url = result.url;
            content = result.text;
            provenance = "Texto recolhido da ligação oficial";
          } catch (e) {
            fail(
              422,
              e.name === "TimeoutError"
                ? "O portal não respondeu. Pode importar o texto manualmente."
                : e.message,
            );
          }
        }
        const id = randomUUID();
        await db.query(
          "INSERT INTO sources(id,user_id,title,url,content,provenance) VALUES($1,$2,$3,$4,$5,$6)",
          [id, user.id, title, url, content, provenance],
        );
        return send(201, { id });
      }
      const sourceFile = path.match(/^\/api\/sources\/([a-f0-9-]+)\/file$/);
      if (sourceFile && method === "GET") {
        const file = (
          await db.query(
            "SELECT f.content FROM source_files f JOIN sources s ON s.id=f.source_id WHERE s.id=$1 AND s.user_id=$2",
            [sourceFile[1], user.id],
          )
        ).rows[0];
        if (!file) fail(404, "Ficheiro não encontrado.");
        res.writeHead(200, {
          "Content-Type": "application/pdf",
          "Content-Disposition": 'attachment; filename="acordao.pdf"',
          "Cache-Control": "no-store",
        });
        return res.end(file.content);
      }
      const sourceRoute = path.match(/^\/api\/sources\/([a-f0-9-]+)$/);
      if (sourceRoute && method === "GET") {
        const {rows:[source]} = await db.query(
          "SELECT url,content,provenance FROM sources WHERE id=$1 AND user_id=$2",
          [sourceRoute[1],user.id],
        );
        if (!source) fail(404,"Fonte não encontrada.");
        const content = source.provenance === "Texto recolhido da ligação oficial"
          ? decisionText(source.url,source.content) : source.content;
        return send(200,{content});
      }
      if (sourceRoute && method === "DELETE") {
        await db.query("DELETE FROM sources WHERE id=$1 AND user_id=$2", [
          sourceRoute[1],
          user.id,
        ]);
        return send(200, { ok: true });
      }
      if (caseRoute?.[2] === "analysis" && method === "POST") {
        const b = await body(req);
        const extra = field(b.text ?? "", "correspondência", 100000, false);
        const docs = (
          await db.query(
            "SELECT name,extracted_text,extraction_status FROM documents WHERE case_id=$1",
            [current.id],
          )
        ).rows;
        const text = [
          current.title,
          current.notes,
          extra,
          ...docs.map((d) => d.extracted_text),
        ].join("\n");
        const sources = (
          await db.query(
            "SELECT * FROM sources WHERE user_id=$1 ORDER BY created_at DESC",
            [user.id],
          )
        ).rows;
        if (b.mode === "ai") {
          if (b.consent !== true)
            fail(
              400,
              "Confirme o envio do contexto e dos textos dos documentos à OpenAI.",
            );
          const ranked = compare(text, sources);
          const scores = new Map(ranked.map((r) => [r.id, r.score]));
          const candidates = [...sources].sort(
            (a, b) => (scores.get(b.id) || 0) - (scores.get(a.id) || 0),
          );
          const analysis = await useAI(user.id, () =>
            analyseWithAI(text, candidates, aiConfig),
          );
          return send(200, {
            analysis,
            documentCount: docs.length,
            unreadDocuments: docs
              .filter((d) => !d.extracted_text)
              .map((d) => d.name),
          });
        }
        return send(200, {
          results: compare(text, sources),
          sourceCount: sources.length,
          documentCount: docs.length,
          unreadDocuments: docs
            .filter((d) => !d.extracted_text)
            .map((d) => d.name),
          method:
            "Correspondência de termos entre o processo, os documentos e as fontes importadas. Não avalia o mérito jurídico, a vigência ou a probabilidade de êxito. Valide os excertos no documento oficial.",
        });
      }
      fail(404, "Recurso não encontrado.");
    } catch (error) {
      if (!error.status)
        console.error("Request failed:", error.code || error.name);
      if (!res.headersSent)
        send(
          error.status || 500,
          error.status
            ? { error: error.message }
            : { error: "Não foi possível concluir o pedido. Tente novamente." },
        );
      else res.end();
    }
  });
  server.requestTimeout = 30000;
  return server;
}
if (
  process.argv[1] &&
  import.meta.url === pathToFileURL(process.argv[1]).href
) {
  const db = createPool();
  const server = await createApp(db);
  server.listen(Number(process.env.PORT) || 3000, "0.0.0.0", () =>
    console.log(`Lex Advogados: http://localhost:${process.env.PORT || 3000}`),
  );
  const shutdown = () =>
    server.close(() => db.end().then(() => process.exit(0)));
  process.on("SIGTERM", shutdown);
  process.on("SIGINT", shutdown);
}
