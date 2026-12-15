import { load } from "cheerio";
import { extractText } from "./extract.mjs";
export const SOURCES = [
  "juris.ts.gov.mz",
  "mozjuris.ts.gov.mz",
  "ts.gov.mz",
  "mozlex.ts.gov.mz",
  "www.ts.gov.mz",
];
export const TRIBUNAL_URL =
  "https://www.ts.gov.mz/acordaos-do-tribunal-supremo/";
export function sourceUrl(value) {
  let url;
  try {
    url = new URL(value);
  } catch {
    throw new Error("Introduza uma ligação oficial válida.");
  }
  if (
    url.protocol !== "https:" ||
    !SOURCES.includes(url.hostname) ||
    url.port ||
    url.username ||
    url.password
  ) {
    throw new Error("Utilize HTTPS num dos portais oficiais indicados.");
  }
  return url.href;
}
const stop = new Set(
  "para como pelo pela pelos pelas uma umas uns dos das que com sem por entre sobre este esta esse essa isto mais seu sua seus suas não nos nas aos das foi são ser tem quando onde muito caso processo documento tribunal direito".split(
    " ",
  ),
);
export function terms(text) {
  return [
    ...new Set(
      text
        .toLowerCase()
        .normalize("NFD")
        .replace(/[\u0300-\u036f]/g, "")
        .match(/[a-z]{4,}/g) || [],
    ),
  ]
    .filter((t) => !stop.has(t))
    .slice(0, 300);
}
export function compare(text, sources) {
  const query = terms(text);
  return sources
    .map((source) => {
      const words = new Set(terms(source.content));
      const matches = query.filter((t) => words.has(t));
      const paragraphs = source.content
        .split(/\n+|(?<=[.!?])\s+/)
        .filter(Boolean);
      const excerpts = paragraphs
        .map((value) => ({
          value,
          count: terms(value).filter((t) => query.includes(t)).length,
        }))
        .filter((p) => p.count)
        .sort((a, b) => b.count - a.count)
        .slice(0, 3)
        .map((p) => p.value.slice(0, 650));
      return {
        id: source.id,
        title: source.title,
        url: source.url,
        provenance: source.provenance,
        importedAt: source.created_at,
        matches,
        excerpts,
        score: matches.length,
      };
    })
    .filter((r) => r.score >= 2)
    .sort((a, b) => b.score - a.score)
    .slice(0, 8);
}
// Older JURIS imports can include the login form before the decision.
export function decisionText(url, text) {
  if (!url.startsWith("https://juris.ts.gov.mz/juris/")) return text;
  const start = text.search(/JURIS:MZ:[A-Z0-9._:-]+\s*Relator/i);
  if (start < 0) return text;
  return text.slice(start).split(/\n\s*Imprimir\s*(?:\n|$)/i)[0].trim();
}

export async function fetchOfficial(input, { fetchImpl = fetch } = {}) {
  let url = sourceUrl(input);
  const signal = AbortSignal.timeout(18000);
  for (let redirects = 0; redirects < 4; redirects++) {
    const target=new URL(url);
    if(target.pathname.startsWith("/browser-check/") || (target.hostname==="juris.ts.gov.mz" && target.pathname==="/"))
      throw new Error("Esta página é um formulário ou uma verificação de acesso. Seleccione a ligação directa de um acórdão.");
    const response = await fetchImpl(url, {
      redirect: "manual",
      signal,
      headers: {
        "User-Agent": "LexAdvogados/1.0 (legal research)",
        Accept: "text/html,text/plain,application/pdf",
      },
    });
    if ([301, 302, 303, 307, 308].includes(response.status)) {
      await response.body?.cancel();
      try {
        url = sourceUrl(new URL(response.headers.get("location"), url).href);
      } catch {
        throw new Error(
          "O portal redireccionou para fora das fontes autorizadas, possivelmente por protecção de acesso. Abra a fonte e importe o texto ou PDF manualmente.",
        );
      }
      continue;
    }
    if (!response.ok)
      throw new Error(
        "O portal recusou a consulta. Abra a fonte e importe o texto manualmente.",
      );
    const type = response.headers.get("content-type") || "";
    const isPdf = /application\/pdf/i.test(type);
    if (!isPdf && !/text\/(html|plain)/i.test(type))
      throw new Error(
        "Esta ligação não contém HTML, texto ou PDF. Importe o documento manualmente.",
      );
    let size = 0;
    const chunks = [];
    const reader = response.body.getReader();
    try {
      while (true) {
        const { value, done } = await reader.read();
        if (done) break;
        size += value.byteLength;
        if (size > (isPdf ? 8_000_000 : 2_000_000))
          throw new Error(
            "Fonte demasiado extensa; importe um excerto manualmente.",
          );
        chunks.push(Buffer.from(value));
      }
    } finally {
      await reader.cancel();
    }
    const bytes = Buffer.concat(chunks);
    if (isPdf) {
      const text = await extractText("acordao.pdf", bytes);
      if (text.length < 100)
        throw new Error(
          "O PDF não tem texto suficiente. Adicione uma transcrição; PDFs digitalizados necessitam de OCR.",
        );
      return { url, text, title: "Acórdão em PDF", kind: "pdf", links: [] };
    }
    const raw = bytes.toString("utf8");
    if (
      /anubis|access denied|captcha|checking your browser|rynguard/i.test(raw)
    )
      throw new Error(
        "O portal bloqueou a leitura automática. Importe o texto manualmente.",
      );
    const $ = load(raw);
    const title =
      $("h1").first().text().trim() ||
      $("title").text().trim() ||
      "Fonte oficial";
    $("script,style,nav,header,footer,noscript").remove();
    const root = $("main").length ? $("main").first() : $("body");
    const links = [],
      seen = new Set();
    root.find("a[href]").each((_, element) => {
      try {
        const href = sourceUrl(new URL($(element).attr("href"), url).href);
        if (seen.has(href) || href === url || links.length >= 60) return;
        const label = $(element).text().replace(/\s+/g, " ").trim();
        if (!/ac[oó]rd|jurisprud|\.pdf|download/i.test(label + " " + href))
          return;
        seen.add(href);
        links.push({
          url: href,
          title: (label || "Documento oficial").slice(0, 200),
        });
      } catch {
        /* Ligações fora dos portais oficiais não são seguidas. */
      }
    });
    root.find("br").replaceWith("\n");
    root.find("p,div,section,h1,h2,h3,h4,li,tr").append("\n");
    const text = decisionText(url, /text\/plain/i.test(type) ? raw : root.text())
      .replace(/[ \t]+/g, " ")
      .replace(/\n\s*\n/g, "\n")
      .trim();
    if (target.hostname==="juris.ts.gov.mz" && target.pathname.startsWith("/juris/") && /text\/html/i.test(type)) {
      const decision = text.split(/decisão\s+texto\s+integral\s*:?/i)[1]?.trim();
      if (!decision || decision.length < 100 || /^não disponível/i.test(decision))
        throw new Error("Não foi possível obter a decisão integral do JURIS. Importe o PDF ou cole o texto.");
    }
    if (text.length < 100)
      throw new Error(
        "Não foi encontrado texto suficiente. Importe o conteúdo manualmente.",
      );
    return {
      url,
      text: text.slice(0, 300000),
      title: title.slice(0, 200),
      kind: "page",
      links,
    };
  }
  throw new Error("Demasiados redireccionamentos no portal.");
}
