export const PORTALS = [
  "juris.ts.gov.mz",
  "ts.gov.mz",
  "www.ts.gov.mz",
  "mozjuris.ts.gov.mz",
  "mozlex.ts.gov.mz",
];

// Injected into the portal's ISOLATED world. Never receives a Lex token.
export function scanPortal(allowed) {
  if (location.protocol !== "https:" || !allowed.includes(location.hostname))
    throw new Error(
      "Abra um dos portais oficiais e clique novamente na extensão.",
    );
  const title = document.title || "";
  const heading =
    (document.querySelector("h1")?.textContent || "") +
    " " +
    (document.body?.innerText || "").slice(0, 1500);
  if (
    /oh noes|access denied|checking your browser|verify you are human|making sure you.*not a bot|verifique que.*humano|protected by anubis|rynguard/i.test(
      title + " " + heading,
    )
  )
    throw new Error(
      "Conclua a verificação humana no portal e volte a procurar documentos.",
    );
  const links = [],
    seen = new Set();
  for (const anchor of document.querySelectorAll("a[href]")) {
    try {
      const url = new URL(anchor.href, location.href);
      url.hash = "";
      if (
        url.origin !== location.origin ||
        url.username ||
        url.password ||
        seen.has(url.href)
      )
        continue;
      const name = (anchor.textContent || anchor.getAttribute("title") || "")
        .replace(/\s+/g, " ")
        .trim();
      if (
        !/\.pdf(?:$|[?#])/i.test(url.href) &&
        !/pdf|download|descarregar|baixar/i.test(
          name + " " + (anchor.getAttribute("download") || ""),
        )
      )
        continue;
      seen.add(url.href);
      links.push({
        url: url.href,
        title: (
          name ||
          decodeURIComponent(url.pathname.split("/").pop()) ||
          "Acórdão"
        ).slice(0, 200),
      });
      if (links.length === 100) break;
    } catch {
      /* Ignore malformed links. */
    }
  }
  return { url: location.href, title, links };
}

export async function readPortalPDF(target, allowed) {
  try {
    const url = new URL(target);
    if (
      location.protocol !== "https:" ||
      !allowed.includes(location.hostname) ||
      url.origin !== location.origin ||
      url.username ||
      url.password
    )
      throw Object.assign(
        new Error(
          "O separador mudou de portal. Reabra a página de origem e volte a procurar.",
        ),
        { requiresHuman: true },
      );
    // The browser supplies its own portal cookies. Redirects are not followed.
    const response = await fetch(url.href, {
      credentials: "include",
      redirect: "error",
      signal: AbortSignal.timeout(25000),
    });
    if (!response.ok)
      throw Object.assign(
        new Error(
          `O portal recusou o PDF (${response.status}). Abra-o e conclua a verificação, se solicitada.`,
        ),
        { requiresHuman: [401, 403, 429].includes(response.status) },
      );
    if (/text\/html/i.test(response.headers.get("content-type") || ""))
      throw Object.assign(
        new Error(
          "Foi recebida uma página HTML, não um PDF. Abra a ligação, conclua a verificação e use a ligação directa do PDF.",
        ),
        { requiresHuman: true },
      );
    if (Number(response.headers.get("content-length")) > 8_000_000) {
      await response.body.cancel();
      throw new Error("PDF superior a 8 MB.");
    }
    const reader = response.body.getReader(),
      chunks = [];
    let length = 0;
    try {
      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        length += value.length;
        if (length > 8_000_000) throw new Error("PDF superior a 8 MB.");
        chunks.push(value);
      }
    } finally {
      await reader.cancel();
    }
    const bytes = new Uint8Array(length);
    let offset = 0;
    for (const chunk of chunks) {
      bytes.set(chunk, offset);
      offset += chunk.length;
    }
    if (new TextDecoder().decode(bytes.slice(0, 5)) !== "%PDF-")
      throw Object.assign(
        new Error(
          "A resposta não é um PDF. Pode ser uma verificação de acesso. Abra a ligação no portal.",
        ),
        { requiresHuman: true },
      );
    let binary = "";
    for (let i = 0; i < bytes.length; i += 32768)
      binary += String.fromCharCode(...bytes.subarray(i, i + 32768));
    return { data: btoa(binary), url: url.href };
  } catch (error) {
    return {
      requiresHuman: Boolean(
        error.requiresHuman || error.message === "Failed to fetch",
      ),
      error:
        error.name === "TimeoutError"
          ? "O portal demorou demasiado. Tente este PDF novamente."
          : error.message === "Failed to fetch"
            ? "Não foi possível obter o PDF. Pode existir uma verificação, redireccionamento ou bloqueio do navegador. Abra a ligação e tente a URL final."
            : error.message,
    };
  }
}

export function parsePairing(value) {
  try {
    if (!value.startsWith("LEX1.")) throw Error();
    const data = JSON.parse(atob(value.slice(5)));
    const url = new URL(data.origin);
    if (
      (url.protocol !== "https:" &&
        !(
          url.protocol === "http:" &&
          ["localhost", "127.0.0.1"].includes(url.hostname)
        )) ||
      url.username ||
      url.password ||
      url.origin !== data.origin ||
      !/^[a-f0-9]{64}$/.test(data.token)
    )
      throw Error();
    return { origin: url.origin, token: data.token };
  } catch {
    throw new Error(
      "Código inválido. Copie o código completo gerado na Biblioteca jurídica da Lex.",
    );
  }
}
