import { createHash, randomBytes, randomUUID } from "node:crypto";
import { sourceUrl } from "./legal.mjs";
import { extractText } from "./extract.mjs";

export const IMPORT_LIMIT = 30;
const hash = (value) => createHash("sha256").update(value).digest("hex");
const fail = (status, message) => {
  throw Object.assign(new Error(message), { status });
};
export async function issueImportSession(db, userId) {
  const token = randomBytes(32).toString("hex");
  const expiresAt = new Date(Date.now() + 30 * 60 * 1000);
  await db.query(
    "DELETE FROM browser_import_sessions WHERE user_id=$1 OR expires_at<CURRENT_TIMESTAMP",
    [userId],
  );
  await db.query(
    "INSERT INTO browser_import_sessions(token,user_id,expires_at) VALUES($1,$2,$3) ON CONFLICT(user_id) DO UPDATE SET token=EXCLUDED.token,expires_at=EXCLUDED.expires_at,attempts=0",
    [hash(token), userId, expiresAt],
  );
  return { token, expiresAt, limit: IMPORT_LIMIT };
}
export function importToken(req) {
  const match = /^Bearer ([a-f0-9]{64})$/.exec(req.headers.authorization || "");
  if (!match)
    fail(401, "Código de ligação inválido. Gere um novo código na Lex.");
  return hash(match[1]);
}
export async function importStatus(db, tokenHash) {
  const row = (
    await db.query(
      "SELECT u.name,s.expires_at,s.attempts FROM browser_import_sessions s JOIN users u ON u.id=s.user_id WHERE s.token=$1 AND s.expires_at>CURRENT_TIMESTAMP",
      [tokenHash],
    )
  ).rows[0];
  if (!row)
    fail(401, "A ligação expirou ou foi revogada. Gere um novo código na Lex.");
  return {
    name: row.name,
    expiresAt: row.expires_at,
    remaining: Math.max(0, IMPORT_LIMIT - row.attempts),
  };
}
export async function reserveImport(db, tokenHash) {
  const row = (
    await db.query(
      "UPDATE browser_import_sessions SET attempts=attempts+1 WHERE token=$1 AND expires_at>CURRENT_TIMESTAMP AND attempts<$2 RETURNING user_id",
      [tokenHash, IMPORT_LIMIT],
    )
  ).rows[0];
  if (!row)
    fail(
      401,
      "A ligação expirou, foi revogada ou atingiu 30 tentativas. Gere um novo código na Lex.",
    );
  return row.user_id;
}
export async function saveBrowserPDF(
  db,
  userId,
  tokenHash,
  data,
  { extract = extractText } = {},
) {
  let url;
  try {
    url = sourceUrl(data.url);
  } catch {
    fail(400, "A origem deve pertencer a um dos portais oficiais autorizados.");
  }
  const parsedUrl = new URL(url);
  parsedUrl.hash = "";
  url = parsedUrl.href;
  if (
    typeof data.title !== "string" ||
    !data.title.trim() ||
    data.title.length > 200
  )
    fail(400, "Título inválido.");
  if (
    typeof data.data !== "string" ||
    data.data.length > 10_666_668 ||
    !/^[A-Za-z0-9+/]+={0,2}$/.test(data.data)
  )
    fail(400, "PDF inválido ou superior a 8 MB.");
  const bytes = Buffer.from(data.data, "base64");
  if (
    !bytes.length ||
    bytes.length > 8_000_000 ||
    bytes.toString("base64") !== data.data ||
    bytes.subarray(0, 5).toString() !== "%PDF-"
  )
    fail(400, "O ficheiro recebido não é um PDF válido até 8 MB.");
  const contentHash = hash(bytes);
  const existing = (
    await db.query(
      "SELECT id FROM sources WHERE user_id=$1 AND content_hash=$2",
      [userId, contentHash],
    )
  ).rows[0];
  if (existing) return { status: "duplicate", id: existing.id };
  let text;
  try {
    text = await extract("acordao.pdf", bytes);
  } catch {
    fail(
      422,
      "Não foi possível extrair texto do PDF. Importe uma transcrição manual.",
    );
  }
  if (text.trim().length < 100)
    fail(
      422,
      "O PDF não tem texto suficiente. Pode ser digitalizado; necessita de OCR ou transcrição.",
    );
  const id = randomUUID();
  const result = await db.query(
    `WITH imported AS (
    INSERT INTO sources(id,user_id,title,url,content,provenance,content_hash)
    SELECT $1,$2,$3,$4,$5,$6,$7
    WHERE EXISTS (SELECT 1 FROM browser_import_sessions WHERE token=$10 AND user_id=$2 AND expires_at>CURRENT_TIMESTAMP)
    ON CONFLICT(user_id,content_hash) DO NOTHING RETURNING id
  ) INSERT INTO source_files(source_id,name,content) SELECT id,$8,$9 FROM imported RETURNING source_id`,
    [
      id,
      userId,
      data.title.trim(),
      url,
      text,
      "PDF importado pelo navegador após acesso do utilizador; origem declarada, sem autenticação independente do servidor",
      contentHash,
      "acordao.pdf",
      bytes,
      tokenHash,
    ],
  );
  if (result.rows.length) return { status: "imported", id };
  await importStatus(db, tokenHash);
  const duplicate = (
    await db.query(
      "SELECT id FROM sources WHERE user_id=$1 AND content_hash=$2",
      [userId, contentHash],
    )
  ).rows[0];
  if (duplicate) return { status: "duplicate", id: duplicate.id };
  fail(409, "A importação não foi concluída. Tente novamente.");
}
