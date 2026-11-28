import { PORTALS, scanPortal, readPortalPDF, parsePairing } from "./portal.mjs";
const $ = (id) => document.getElementById(id);
const tabId = Number(new URL(location.href).searchParams.get("tab"));
let connection = null,
  permission = null,
  documents = [],
  portalOrigin = null,
  running = false,
  stopping = false;
const message = (text) => {
  $("message").textContent = text;
};
const checked = () =>
  [...document.querySelectorAll("[data-item]:checked")].map(
    (el) => documents[Number(el.dataset.item)],
  );
async function api(path, body) {
  const response = await fetch(connection.origin + path, {
    method: body ? "POST" : "GET",
    credentials: "omit",
    redirect: "error",
    headers: {
      Authorization: `Bearer ${connection.token}`,
      "Content-Type": "application/json",
    },
    body: body ? JSON.stringify(body) : undefined,
    signal: AbortSignal.timeout(45000),
  });
  let result;
  try {
    result = await response.json();
  } catch {
    throw new Error(
      "A Lex não respondeu com dados válidos. Confirme o endereço e o deploy.",
    );
  }
  if (!response.ok)
    throw Object.assign(new Error(result.error || "A Lex recusou o pedido."), {
      status: response.status,
    });
  return result;
}
function renderDocuments() {
  $("documents").replaceChildren();
  if (!documents.length) {
    $("documents").textContent =
      "Nenhum PDF encontrado. Abra uma página com ligações aos acórdãos ou adicione uma ligação directa.";
    return;
  }
  documents.forEach((item, index) => {
    const row = document.createElement("div");
    row.className = "document";
    const box = document.createElement("input");
    box.type = "checkbox";
    box.id = `pdf-${index}`;
    box.dataset.item = index;
    const label = document.createElement("label");
    label.htmlFor = box.id;
    label.textContent = item.title;
    const link = document.createElement("a");
    link.href = item.url;
    link.target = "_blank";
    link.rel = "noopener noreferrer";
    link.textContent = item.url;
    label.append(link);
    row.append(box, label);
    $("documents").append(row);
  });
}
async function scan() {
  if (running) return;
  message("");
  try {
    const [response] = await chrome.scripting.executeScript({
      target: { tabId },
      func: scanPortal,
      args: [PORTALS],
    });
    if (!response?.result)
      throw new Error(
        "Não foi possível ler a página. Volte ao portal e clique no ícone da extensão.",
      );
    const page = response.result;
    portalOrigin = new URL(page.url).origin;
    documents = page.links;
    $("portal").textContent = `Origem: ${page.title} — ${page.url}`;
    renderDocuments();
  } catch (error) {
    message(error.message);
  }
}
$("connect-form").onsubmit = async (event) => {
  event.preventDefault();
  if (running) return;
  message("");
  try {
    const next = parsePairing($("pairing").value.trim());
    const pattern = next.origin + "/*";
    // Requested only for the exact Lex host, through an explicit user gesture.
    if (!(await chrome.permissions.request({ origins: [pattern] })))
      throw new Error(
        "É necessário permitir a ligação a esta instalação da Lex.",
      );
    connection = next;
    permission = pattern;
    const status = await api("/api/browser-import/status");
    $("connection").textContent =
      `Ligado a ${status.name} em ${connection.origin}. ${status.remaining} tentativas disponíveis; expira às ${new Date(status.expiresAt).toLocaleTimeString("pt-PT")}.`;
    $("pairing").value = "";
    $("start").disabled = false;
    $("disconnect").disabled = false;
  } catch (error) {
    connection = null;
    $("start").disabled = true;
    $("connection").textContent =
      "Não ligado. Confirme o código e o endereço da Lex.";
    message(error.message);
  }
};
$("disconnect").onclick = async () => {
  if (running) return;
  connection = null;
  $("pairing").value = "";
  $("connection").textContent =
    "Desligado. Para revogar o código no servidor, use Terminar ligação na Lex.";
  $("start").disabled = true;
  $("disconnect").disabled = true;
  if (permission) {
    await chrome.permissions.remove({ origins: [permission] });
    permission = null;
  }
};
$("scan").onclick = scan;
$("select-all").onclick = () => {
  if (!running)
    document
      .querySelectorAll("[data-item]")
      .forEach((el, i) => (el.checked = i < 30));
};
$("clear").onclick = () => {
  if (!running)
    document
      .querySelectorAll("[data-item]")
      .forEach((el) => (el.checked = false));
};
$("manual-form").onsubmit = (event) => {
  event.preventDefault();
  if (running) return;
  try {
    const url = new URL($("manual-url").value);
    url.hash = "";
    if (url.origin !== portalOrigin || url.username || url.password)
      throw Error();
    if (!documents.some((d) => d.url === url.href))
      documents.push({
        url: url.href,
        title: decodeURIComponent(
          url.pathname.split("/").pop() || "Acórdão",
        ).slice(0, 200),
      });
    renderDocuments();
    $("manual-url").value = "";
    message("");
  } catch {
    message("Use uma ligação directa do mesmo portal da página detectada.");
  }
};
$("stop").onclick = () => {
  stopping = true;
  $("stop").disabled = true;
};
$("start").onclick = async () => {
  if (running || !connection) return;
  const selected = checked();
  if (!selected.length || selected.length > 30) {
    message("Seleccione entre 1 e 30 PDFs.");
    return;
  }
  running = true;
  stopping = false;
  message("");
  $("results").replaceChildren();
  const controls = [...document.querySelectorAll("button,input")];
  controls.forEach((el) => (el.disabled = true));
  $("stop").disabled = false;
  let imported = 0,
    duplicates = 0,
    failed = 0,
    processed = 0;
  try {
    const status = await api("/api/browser-import/status");
    if (selected.length > status.remaining)
      throw new Error(
        `Este código permite mais ${status.remaining} tentativas. Reduza a selecção ou gere outro código na Lex.`,
      );
    for (const item of selected) {
      if (stopping) break;
      $("progress").textContent =
        `A importar ${processed + 1} de ${selected.length}: ${item.title}`;
      const row = document.createElement("li");
      $("results").append(row);
      try {
        const [response] = await chrome.scripting.executeScript({
          target: { tabId },
          func: readPortalPDF,
          args: [item.url, PORTALS],
        });
        const file = response?.result;
        if (!file || file.error)
          throw Object.assign(
            new Error(file?.error || "O portal não devolveu o documento."),
            { requiresHuman: file?.requiresHuman },
          );
        const result = await api("/api/browser-import/upload", {
          url: file.url,
          title: item.title,
          data: file.data,
        });
        if (result.status === "duplicate") {
          duplicates++;
          row.textContent = `Já existia: ${item.title}`;
        } else {
          imported++;
          row.textContent = `Importado: ${item.title}`;
        }
        row.className = "success";
      } catch (error) {
        failed++;
        row.className = "error";
        row.textContent = `Não importado: ${item.title} — ${error.message}`;
        if (error.status === 401 || error.requiresHuman) {
          stopping = true;
          message(
            "Lote interrompido. Resolva o acesso indicado e volte a importar a selecção; os PDFs já importados serão reconhecidos como duplicados.",
          );
        }
      }
      processed++;
      // One PDF at a time, with a pause between portal requests.
      if (!stopping && processed < selected.length)
        await new Promise((resolve) => setTimeout(resolve, 1000));
    }
  } catch (error) {
    message(error.message);
  } finally {
    running = false;
    controls.forEach((el) => (el.disabled = false));
    $("stop").disabled = true;
    $("start").disabled = !connection;
    $("disconnect").disabled = !connection;
    $("progress").textContent =
      `${imported} importados · ${duplicates} duplicados · ${failed} com erro · ${selected.length - processed} não processados. Actualize a biblioteca na Lex para ver os resultados.`;
  }
};
window.addEventListener("beforeunload", (event) => {
  if (running) {
    event.preventDefault();
    event.returnValue = "";
  }
});
if (Number.isInteger(tabId) && tabId > 0) scan();
else
  message("Abra a extensão através do ícone no separador do portal oficial.");
