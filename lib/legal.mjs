export const SOURCES = ["mozjuris.ts.gov.mz", "ts.gov.mz", "mozlex.ts.gov.mz"];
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
    throw new Error("Utilize HTTPS num dos três portais oficiais indicados.");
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
export async function fetchOfficial(input) {
  let url = sourceUrl(input);
  const signal = AbortSignal.timeout(18000);
  for (let redirects = 0; redirects < 4; redirects++) {
    const response = await fetch(url, {
      redirect: "manual",
      signal,
      headers: {
        "User-Agent": "LexAdvogados/1.0 (legal research)",
        Accept: "text/html,text/plain",
      },
    });
    if ([301, 302, 303, 307, 308].includes(response.status)) {
      url = sourceUrl(new URL(response.headers.get("location"), url).href);
      continue;
    }
    if (!response.ok)
      throw new Error(
        "O portal recusou a consulta. Abra a fonte e importe o texto manualmente.",
      );
    const type = response.headers.get("content-type") || "";
    if (!/text\/(html|plain)/i.test(type))
      throw new Error(
        "Esta ligação não contém texto HTML. Copie o texto do documento para a importação manual.",
      );
    let raw = "",
      size = 0;
    const reader = response.body.getReader();
    const decoder = new TextDecoder();
    try {
      while (true) {
        const { value, done } = await reader.read();
        if (done) break;
        size += value.byteLength;
        if (size > 2_000_000)
          throw new Error(
            "Fonte demasiado extensa; importe um excerto manualmente.",
          );
        raw += decoder.decode(value, { stream: true });
      }
    } finally {
      await reader.cancel();
    }
    if (/anubis|access denied|captcha|checking your browser/i.test(raw))
      throw new Error(
        "O portal bloqueou a leitura automática. Importe o texto manualmente.",
      );
    const text = raw
      .replace(/<(script|style|nav|header|footer)\b[^>]*>[\s\S]*?<\/\1>/gi, " ")
      .replace(/<\/(p|div|section|h[1-6]|li)>/gi, "\n")
      .replace(/<[^>]*>/g, " ")
      .replace(/&nbsp;/g, " ")
      .replace(/&amp;/g, "&")
      .replace(/&lt;/g, "<")
      .replace(/&gt;/g, ">")
      .replace(/&#(\d+);/g, (_, n) =>
        Number(n) <= 0x10ffff ? String.fromCodePoint(Number(n)) : " ",
      )
      .replace(/[ \t]+/g, " ")
      .trim();
    if (text.length < 100)
      throw new Error(
        "Não foi encontrado texto suficiente. Importe o conteúdo manualmente.",
      );
    return { url, text: text.slice(0, 300000) };
  }
  throw new Error("Demasiados redireccionamentos no portal.");
}
