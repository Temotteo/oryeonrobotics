const app = document.querySelector("#app"),
  modal = document.querySelector("#modal");
let user = null,
  cases = [],
  sources = [],
  view = "dashboard",
  current = null,
  register = false;
let aiConfig = {
  enabled: false,
  model: "",
  tribunalUrl: "https://www.ts.gov.mz/acordaos-do-tribunal-supremo/",
};
const icons = {
  grid: "M3 3h7v7H3z M14 3h7v7h-7z M3 14h7v7H3z M14 14h7v7h-7z",
  folder: "M3 7V5h7l2 3h9v12H3z",
  file: "M6 3h8l4 4v14H6z M14 3v5h4 M9 12h6 M9 16h6",
  book: "M3 4h7l2 2 2-2h7v16h-7l-2 2-2-2H3z M12 6v16",
  calendar: "M4 5h16v16H4z M8 3v4 M16 3v4 M4 10h16",
  search: "M15 15l6 6 M17 10a7 7 0 1 1-14 0 7 7 0 0 1 14 0",
  shield: "M12 3l8 3v6c0 5-8 9-8 9s-8-4-8-9V6z M8 12l3 3 5-6",
  plus: "M12 5v14 M5 12h14",
  logout: "M9 4H4v16h5 M9 12h12 M17 8l4 4-4 4",
  clock: "M12 8v5l3 2 M21 12a9 9 0 1 1-18 0 9 9 0 0 1 18 0",
  scale: "M12 3v17 M6 21h12 M4 7h16 M6 7l-4 8h8z M18 7l-4 8h8z",
};
const icon = (n) =>
  `<svg class="icon" viewBox="0 0 24 24" aria-hidden="true"><path d="${icons[n] || icons.file}"/></svg>`;
const esc = (v) =>
  String(v ?? "").replace(
    /[&<>"']/g,
    (c) =>
      ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[
        c
      ],
  );
const date = (v) =>
  v
    ? new Date(String(v).slice(0, 10) + "T12:00:00").toLocaleDateString(
        "pt-MZ",
        { day: "2-digit", month: "short", year: "numeric" },
      )
    : "Sem prazo";
const today = () =>
  new Intl.DateTimeFormat("en-CA", {
    timeZone: "Africa/Maputo",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(new Date());
const active = (c) => !["Arquivado", "Concluído"].includes(c.status);
const badge = (s) =>
  `<span class="badge ${s === "Aguarda decisão" ? "amber" : ["Arquivado", "Concluído"].includes(s) ? "gray" : ""}">${esc(s)}</span>`;
function toast(message) {
  const el = document.querySelector("#toast");
  el.textContent = message;
  el.classList.add("visible");
  clearTimeout(toast.timer);
  toast.timer = setTimeout(() => el.classList.remove("visible"), 4500);
}
async function api(path, options = {}) {
  const response = await fetch("/api" + path, {
    ...options,
    headers: { "Content-Type": "application/json", ...options.headers },
    body: options.body ? JSON.stringify(options.body) : undefined,
  });
  const data = await response.json();
  if (!response.ok) {
    if (response.status === 401 && user) {
      user = null;
      auth();
    }
    throw new Error(data.error || "Não foi possível concluir o pedido.");
  }
  return data;
}
const brand = () =>
  `<div class="brand"><div class="brand-mark">L</div><div><strong>lex</strong><span>advogados</span></div></div>`;
function auth() {
  app.innerHTML = `<main class="auth"><section class="auth-art">${brand()}<div class="auth-pitch"><div class="eyebrow">O seu escritório, organizado.</div><h1>Mais clareza.<br>Mais tempo para<br><em>defender.</em></h1><p>Processos, documentos e pesquisa jurídica de Moçambique, num único lugar.</p><div class="auth-feature">${icon("folder")} Cada processo com o seu contexto</div><div class="auth-feature">${icon("book")} Jurisprudência com fontes identificadas</div><div class="auth-feature">${icon("shield")} Acesso reservado aos seus documentos</div></div><div class="auth-footer">LEX ADVOGADOS &nbsp; · &nbsp; MOÇAMBIQUE &nbsp; · &nbsp; PORTUGAL</div></section><section class="auth-form"><div class="auth-form-inner"><div class="eyebrow">ESPAÇO DO ADVOGADO</div><h2>${register ? "Crie a sua conta" : "Bem-vindo de volta"}</h2><p>${register ? "Organize a sua prática jurídica com a Lex." : "Entre para acompanhar os seus processos."}</p><form id="auth-form"><div class="error" role="alert"></div>${register ? '<label>Nome completo<input name="name" autocomplete="name" required maxlength="100"></label>' : ""}<label>Email profissional<input name="email" type="email" autocomplete="username" placeholder="nome@escritorio.co.mz" required maxlength="254"></label><label>Palavra-passe<input name="password" type="password" autocomplete="${register ? "new-password" : "current-password"}" placeholder="${register ? "Pelo menos 12 caracteres" : "A sua palavra-passe"}" minlength="${register ? 12 : 1}" maxlength="128" required></label>${register ? '<label>Código de convite<input name="code" autocomplete="off" placeholder="Fornecido pelo administrador"><small>Obrigatório na versão publicada.</small></label>' : ""}<button type="submit">${register ? "Criar conta" : "Entrar na Lex"}</button></form><div class="auth-toggle">${register ? "Já tem conta?" : "Primeiro acesso?"} <button id="toggle-auth">${register ? "Iniciar sessão" : "Criar conta"}</button></div><p class="auth-note">${icon("shield")} Os seus processos ficam associados exclusivamente à sua conta.</p></div></section></main>`;
  document.querySelector("#toggle-auth").onclick = () => {
    register = !register;
    auth();
  };
  document.querySelector("#auth-form").onsubmit = async (e) => {
    e.preventDefault();
    const form = e.target,
      button = form.querySelector("button");
    button.disabled = true;
    form.querySelector(".error").textContent = "";
    try {
      const result = await api(register ? "/register" : "/login", {
        method: "POST",
        body: Object.fromEntries(new FormData(form)),
      });
      user = result.user;
      view = "dashboard";
      await load();
    } catch (error) {
      form.querySelector(".error").textContent = error.message;
    } finally {
      button.disabled = false;
    }
  };
}
async function load() {
  [cases, sources, aiConfig] = await Promise.all([
    api("/cases").then((r) => r.cases),
    api("/sources").then((r) => r.sources),
    api("/ai/config"),
  ]);
  shell();
}
function shell() {
  const names = {
    dashboard: "Visão geral",
    cases: "Processos",
    sources: "Biblioteca jurídica",
    deadlines: "Agenda",
    detail: "Processo",
  };
  app.innerHTML = `<div class="app-shell"><aside class="sidebar">${brand()}<div class="caption">O SEU ESCRITÓRIO</div><nav class="nav" aria-label="Menu principal">${[
    ["dashboard", "grid", "Visão geral"],
    ["cases", "folder", "Processos"],
    ["deadlines", "calendar", "Agenda"],
    ["sources", "book", "Biblioteca jurídica"],
  ]
    .map(
      ([id, i, label]) =>
        `<button data-nav="${id}" class="${view === id || (id === "cases" && view === "detail") ? "active" : ""}">${icon(i)}${label}</button>`,
    )
    .join(
      "",
    )}</nav><div class="sidebar-foot"><div class="jurisdiction">${icon("scale")} &nbsp; Direito moçambicano<br>Fontes oficiais. Contexto local.</div><div class="profile"><div class="avatar">${esc(
    user.name
      .split(" ")
      .map((n) => n[0])
      .slice(0, 2)
      .join("")
      .toUpperCase(),
  )}</div><div class="who">${esc(user.name)}<br><small>Área pessoal</small></div><button class="ghost" data-action="logout" title="Terminar sessão" aria-label="Terminar sessão">${icon("logout")}</button></div></div></aside><div class="main"><header class="topbar"><span>Escritório &nbsp; / &nbsp; <strong>${names[view]}</strong></span><span>Moçambique &nbsp; · &nbsp; ${date(today())}</span></header><main class="content" id="content"></main></div></div>`;
  document.querySelector("#content").innerHTML =
    view === "dashboard"
      ? dashboard()
      : view === "cases"
        ? caseList()
        : view === "sources"
          ? library()
          : view === "deadlines"
            ? agenda()
            : detail();
  if (view === "sources")
    document
      .querySelector("#content")
      .insertAdjacentHTML("afterbegin", researchPanel());
  bind();
}
const head = (title, description, button = "") =>
  `<div class="page-head"><div><div class="eyebrow">LEX ADVOGADOS</div><h1>${title}</h1><p>${description}</p></div>${button}</div>`;
const newButton = () =>
  `<button data-action="new-case">${icon("plus")} &nbsp; Novo processo</button>`;
function empty(title, text, button = "", i = "folder") {
  return `<div class="empty">${icon(i)}<h3>${title}</h3><p>${text}</p>${button}</div>`;
}
function rows(items) {
  return items.length
    ? `<div class="table-wrap"><table><thead><tr><th>Processo / cliente</th><th>Área</th><th>Estado</th><th>Prazo</th></tr></thead><tbody>${items.map((c) => `<tr><td><button class="row-link" data-case="${c.id}">${esc(c.title)}</button><br><small>${esc(c.client)}${c.reference ? " · " + esc(c.reference) : ""}</small></td><td>${esc(c.area)}</td><td>${badge(c.status)}</td><td>${date(c.deadline)}</td></tr>`).join("")}</tbody></table></div>`
    : empty(
        "O próximo processo começa aqui",
        "Crie um processo para reunir documentos, acompanhar prazos e pesquisar jurisprudência.",
        newButton(),
      );
}
function deadlineRows(items) {
  return items.length
    ? items
        .map(
          (c) =>
            `<div class="deadline ${String(c.deadline).slice(0, 10) < today() ? "overdue" : ""}"><div class="date-box"><b>${String(c.deadline).slice(8, 10)}</b>${new Date(String(c.deadline).slice(0, 10) + "T12:00:00").toLocaleDateString("pt-MZ", { month: "short" })}</div><div><button class="row-link" data-case="${c.id}">${esc(c.title)}</button><br><small>${c.kind} ${c.clock} ${c.urgent ? "· Urgente" : ""} · ${esc(c.client)} · ${String(c.deadline).slice(0, 10) < today() ? "Em atraso" : date(c.deadline)}</small></div></div>`,
        )
        .join("")
    : empty(
        "Agenda tranquila",
        "Os prazos definidos nos processos aparecem aqui.",
        "",
        "calendar",
      );
}
function upcoming() {
  return cases
    .flatMap((c) => [
      ...(c.deadline && active(c) ? [{ ...c, kind: "Prazo", clock: "" }] : []),
      ...(c.pending || []).map((a) => ({
        id: c.id,
        title: a.title,
        client: c.title + " · " + c.client + " · " + c.status,
        deadline: a.day,
        clock: a.clock,
        kind: a.kind,
        urgent: a.urgent,
      })),
    ])
    .sort(
      (a, b) =>
        a.deadline.slice(0, 10).localeCompare(b.deadline.slice(0, 10)) ||
        Number(!!b.urgent) - Number(!!a.urgent) ||
        a.clock.localeCompare(b.clock),
    );
}
function activityPanel() {
  const entries = current.activities;
  const planned = (a) => !["Nota", "Horas"].includes(a.kind);
  const pending = entries
    .filter((a) => planned(a) && !a.done)
    .sort(
      (a, b) =>
        a.day_iso.localeCompare(b.day_iso) || a.clock.localeCompare(b.clock),
    );
  const history = entries.filter((a) => !planned(a) || a.done);
  const minutes = entries.reduce((sum, a) => sum + a.minutes, 0);
  function row(a) {
    const late = planned(a) && !a.done && a.day_iso < today();
    return `<article class="work-row"><div><div class="work-meta"><span class="badge ${a.done ? "gray" : a.urgent ? "amber" : ""}">${a.kind}${a.done ? " · Concluído" : ""}</span>
    <small>${date(a.day_iso)} ${a.clock} ${a.minutes ? a.minutes + " min" : ""}</small>
    ${late ? '<strong class="late">Em atraso</strong>' : ""}${a.urgent && !a.done ? '<strong class="late">Urgente</strong>' : ""}</div>
    <h3>${esc(a.title)}</h3>${a.details ? `<div class="notes">${esc(a.details)}</div>` : ""}</div>
    <div class="actions">${planned(a) ? `<button class="secondary" data-work="toggle" data-id="${a.id}">${a.done ? "Reabrir" : "Concluir"}</button>` : ""}
    <button class="ghost" data-work="edit" data-id="${a.id}">Editar</button><button class="ghost" data-work="delete" data-id="${a.id}">Eliminar</button></div></article>`;
  }
  return `<section class="card" id="work"><header class="card-head"><h2>Acompanhamento</h2><span class="badge">${pending.length} em aberto · ${Math.floor(minutes / 60)} h ${minutes % 60} min registados</span></header>
  <div class="card-body"><div class="actions">${["Tarefa", "Prazo", "Audiência", "Nota", "Horas"].map((kind, i) => `<button class="${i ? "secondary" : ""}" data-new-work="${kind}">+ ${kind}</button>`).join("")}</div>
  ${pending.map(row).join("") || '<p class="muted section-gap">Sem tarefas ou compromissos adicionais em aberto.</p>'}
  <details class="section-gap" id="history"><summary>Histórico, notas e horas (${history.length})</summary>${history.map(row).join("") || "<p>Ainda não há registos.</p>"}</details></div></section>`;
}
async function reloadWork(id, showHistory) {
  const [detailData, list] = await Promise.all([
    api("/cases/" + id),
    api("/cases"),
  ]);
  if (view !== "detail" || current.case.id !== id) return;
  cases = list.cases;
  current = detailData;
  document.querySelector("#work").outerHTML = activityPanel();
  document.querySelector("#history").open = showHistory;
  bindWork();
}
function editWork(kind, item = {}) {
  const id = current.case.id;
  const planned = !["Nota", "Horas"].includes(kind);
  openDialog(
    (item.id ? "Editar · " : "Adicionar · ") + kind,
    `<label>${kind === "Horas" ? "Trabalho realizado" : "Assunto"}<input name="title" maxlength="200" required value="${esc(item.title)}"></label>
  <div class="form-row"><label>Data<input name="day" type="date" required value="${item.day_iso || today()}"></label>
  ${kind === "Horas" ? `<label>Duração em minutos<input name="minutes" type="number" min="1" max="1440" required value="${item.minutes || 30}"></label>` : `<label>Hora de Maputo ${kind === "Audiência" ? "" : "(opcional)"}<input name="clock" type="time" ${kind === "Audiência" ? "required" : ""} value="${item.clock || ""}"></label>`}</div>
  <label>${kind === "Audiência" ? "Local, sala e preparação" : "Descrição"}<textarea name="details" maxlength="5000">${esc(item.details)}</textarea></label>
  ${planned ? `<label class="consent"><input type="checkbox" name="urgent" ${item.urgent ? "checked" : ""}> Urgente</label>` : ""}<small>Registo interno. Este conteúdo fica fora da análise com IA.</small>`,
    async (data) => {
      await api("/cases/" + id + "/activity" + (item.id ? "/" + item.id : ""), {
        method: item.id ? "PUT" : "POST",
        body: {
          ...data,
          kind,
          minutes: Number(data.minutes || 0),
          urgent: data.urgent === "on",
        },
      });
      await reloadWork(id, !planned || item.done);
      toast("Registo guardado.");
    },
  );
}
function bindWork() {
  const panel = document.querySelector("#work");
  if (!panel) return;
  panel.onclick = async (event) => {
    const button = event.target.closest("button");
    if (!button) return;
    if (button.dataset.newWork) return editWork(button.dataset.newWork);
    const item = current.activities.find((a) => a.id === button.dataset.id);
    if (!item) return;
    const action = button.dataset.work,
      id = current.case.id;
    if (action === "edit") return editWork(item.kind, item);
    if (
      action === "delete" &&
      !confirm("Eliminar este registo de forma permanente?")
    )
      return;
    button.disabled = true;
    try {
      await api(
        "/cases/" + id + "/activity/" + item.id,
        action === "delete"
          ? { method: "DELETE" }
          : { method: "PATCH", body: { done: !item.done } },
      );
      await reloadWork(
        id,
        document.querySelector("#history")?.open ||
          (action === "toggle" && !item.done),
      );
      toast(
        action === "delete"
          ? "Registo eliminado."
          : item.done
            ? "Compromisso reaberto."
            : "Compromisso concluído.",
      );
    } catch (error) {
      toast(error.message);
    } finally {
      button.disabled = false;
    }
  };
}
function dashboard() {
  const soon = upcoming().filter((c) => {
    const days =
      (new Date(String(c.deadline).slice(0, 10) + "T12:00:00Z") -
        new Date(today() + "T12:00:00Z")) /
      86400000;
    return days >= 0 && days < 7;
  });
  return (
    head(
      `O seu escritório, em dia.`,
      `Olá, ${esc(user.name.split(" ")[0])}. Aqui está o panorama da sua actividade.`,
      newButton(),
    ) +
    `<section class="stats" aria-label="Resumo">${[
      [
        "Processos activos",
        cases.filter(active).length,
        "Casos em acompanhamento",
        "folder",
      ],
      [
        "Documentos",
        cases.reduce((n, c) => n + Number(c.document_count), 0),
        "Organizados por processo",
        "file",
      ],
      ["Próximos 7 dias", soon.length, "Compromissos e prazos", "clock"],
      [
        "Fontes na biblioteca",
        sources.length,
        "Disponíveis para comparação",
        "book",
      ],
    ]
      .map(
        ([label, n, note, i]) =>
          `<div class="stat"><div class="stat-top">${label}${icon(i)}</div><b>${n}</b><small>${note}</small></div>`,
      )
      .join(
        "",
      )}</section><div class="dashboard-grid"><div><section class="card"><header class="card-head"><h2>Processos recentes</h2><button class="ghost" data-nav="cases">Ver todos</button></header>${rows(cases.slice(0, 5))}</section><section class="card"><header class="card-head"><h2>Compromissos e prazos</h2><button class="ghost" data-nav="deadlines">Abrir agenda</button></header><div class="card-body">${deadlineRows(upcoming().slice(0, 3))}</div></section></div><aside class="dashboard-side"><section class="research-card"><div class="eyebrow">PESQUISA JURÍDICA</div><h2>Encontre o contexto<br>para o seu caso.</h2><p>Compare documentos e correspondência com legislação e decisões da sua biblioteca.</p><button data-nav="sources">Explorar biblioteca</button></section><section class="card section-gap"><header class="card-head"><h2>Fontes de referência</h2></header><div class="card-body">${officialLinks()}</div></section></aside></div>`
  );
}
function officialLinks() {
  return [
    ["J", "JURIS", "Jurisprudência moçambicana", "juris.ts.gov.mz"], ["J", "MozJuris", "Jurisprudência", "mozjuris.ts.gov.mz"],
    ["T", "Tribunal Supremo", "Portal institucional", "ts.gov.mz"],
    ["L", "MozLex", "Legislação", "mozlex.ts.gov.mz"],
  ]
    .map(
      ([letter, name, desc, host]) =>
        `<a class="source-link" href="https://${host}" target="_blank" rel="noopener noreferrer"><span class="source-letter">${letter}</span><span class="source-info">${name}<small>${desc}</small></span>${icon("book")}</a>`,
    )
    .join("");
}
function caseList() {
  return (
    head(
      "Os seus processos",
      "Todos os assuntos, documentos e prazos num único lugar.",
      newButton(),
    ) +
    `<div class="toolbar"><input id="case-search" aria-label="Pesquisar processos" placeholder="Pesquisar assunto, cliente ou referência…"><select id="case-status" aria-label="Filtrar por estado"><option value="">Todos os estados</option>${["Activo", "Em audiência", "Aguarda decisão", "Concluído", "Arquivado"].map((s) => `<option>${s}</option>`).join("")}</select></div><section class="card" id="case-table">${rows(cases)}</section>`
  );
}
function agenda() {
  return (
    head(
      "Agenda de processos",
      "Horário de Maputo. Abra o processo para gerir os compromissos e confirmar os prazos.",
    ) +
    `<div class="toolbar"><select id="work-filter" aria-label="Filtrar agenda"><option value="">Todos os compromissos</option><option>Em atraso</option><option>Hoje</option><option>Urgentes</option><option>Tarefa</option><option>Prazo</option><option>Audiência</option></select></div><section class="card"><header class="card-head"><h2>Compromissos em aberto</h2><span class="badge" id="work-count">${upcoming().length}</span></header><div class="card-body" id="work-list">${deadlineRows(upcoming())}</div></section>`
  );
}
function library() {
  return (
    head(
      "Biblioteca jurídica",
      "Construa a base de referências para os seus processos.",
      `<button data-action="new-source">${icon("plus")} &nbsp; Importar fonte</button>`,
    ) +
    `<section class="card"><div class="card-body"><h2>Importar pelo navegador</h2><p>Faça a verificação humana no portal e seleccione vários acórdãos. A extensão envia os PDFs para a sua biblioteca, mantendo os cookies no navegador.</p><div class="actions"><button data-action="browser-import">Ligar extensão e importar em lote</button><button class="secondary" data-action="refresh-library">Actualizar biblioteca</button></div></div></section><div class="notice">A comparação utiliza apenas as fontes que importar. Os portais podem bloquear consultas automáticas; nesse caso, abra o documento oficial e importe o texto com a respectiva ligação.</div><div class="dashboard-grid"><section class="card"><header class="card-head"><h2>Fontes importadas</h2><span class="badge">${sources.length} fontes</span></header>${sources.length ? sources.map((s) => `<article class="source-item"><h3>${esc(s.title)}</h3>
      <p class="source-preview">${esc(s.preview)}</p>
      <button data-read-source="${s.id}" aria-expanded="false">Ler conteúdo</button>
      <div class="notes source-text" hidden aria-live="polite"></div>
      <p class="muted"><small>${esc(s.provenance)}</small></p><div class="actions"><small>Importado em ${date(s.created_at)}</small>${s.has_file ? `<a href="/api/sources/${s.id}/file">Descarregar PDF original</a>` : ""}<button class="ghost" data-delete-source="${s.id}">Remover</button></div></article>`).join("") : empty("Uma biblioteca com origem identificada", "Importe uma decisão ou diploma de um dos portais para começar a comparar.", `<button class="secondary" data-action="new-source">Importar primeira fonte</button>`, "book")}</section><section class="card"><header class="card-head"><h2>Portais oficiais</h2></header><div class="card-body">${officialLinks()}</div></section></div>`
  );
}
function browserImportDialog() {
  modal.innerHTML = `<header><h2>Importação assistida pelo navegador</h2><button class="ghost" id="close-import" aria-label="Fechar">×</button></header><div class="card-body"><ol><li><a href="/lex-browser-import.zip" download>Descarregar extensão para Chrome / Edge</a>. Descomprima o ZIP.</li><li>Abra <strong>chrome://extensions</strong> ou <strong>edge://extensions</strong>, active o modo de programador e escolha <strong>Carregar expandida</strong>. Seleccione a pasta descomprimida.</li><li>Gere o código abaixo. Abra o portal, faça a verificação humana e clique no ícone da extensão.</li><li>Cole o código na extensão, seleccione os PDFs e importe. Depois, actualize a biblioteca na Lex.</li></ol><p>O código permite apenas importar para a conta <strong>${esc(user.name)}</strong>: 30 minutos, até 30 tentativas. Gerar outro código revoga o anterior.</p><div class="actions"><button id="issue-import">Gerar código temporário</button><button id="revoke-import" class="secondary">Terminar ligação</button></div><label class="section-gap">Código para colar na extensão<input id="import-code" readonly autocomplete="off" placeholder="Gere um código para ligar a extensão"></label><button id="copy-import" class="secondary" disabled>Copiar código</button><p id="import-status" role="status"></p><p class="muted">Mantenha os dois separadores da extensão e do portal abertos durante o lote. PDFs até 8 MB; documentos digitalizados podem precisar de transcrição. Os originais são guardados e duplicados são ignorados.</p></div>`;
  modal.querySelector("#close-import").onclick = () => modal.close();
  const field = modal.querySelector("#import-code"),
    status = modal.querySelector("#import-status"),
    copy = modal.querySelector("#copy-import");
  modal.querySelector("#issue-import").onclick = async (event) => {
    const button = event.target;
    button.disabled = true;
    try {
      const result = await api("/browser-import/session", { method: "POST" });
      field.value =
        "LEX1." +
        btoa(JSON.stringify({ origin: location.origin, token: result.token }));
      copy.disabled = false;
      status.textContent = `Válido até ${new Date(result.expiresAt).toLocaleTimeString("pt-PT")}. Não partilhe o código.`;
    } catch (error) {
      status.textContent = error.message;
    } finally {
      button.disabled = false;
    }
  };
  modal.querySelector("#revoke-import").onclick = async () => {
    try {
      await api("/browser-import/session", { method: "DELETE" });
      field.value = "";
      copy.disabled = true;
      status.textContent =
        "Ligação revogada. A extensão já não pode enviar novos documentos.";
    } catch (error) {
      status.textContent = error.message;
    }
  };
  copy.onclick = async () => {
    try {
      await navigator.clipboard.writeText(field.value);
      status.textContent = "Código copiado. Cole-o na extensão.";
    } catch {
      field.focus();
      field.select();
      status.textContent = "Seleccione e copie o código manualmente.";
    }
  };
  modal.addEventListener(
    "close",
    () => {
      field.value = "";
    },
    { once: true },
  );
  modal.showModal();
}
function researchPanel(){
  return `<section class="card"><header class="card-head"><h2>Pesquisar acórdãos de Moçambique</h2><a href="https://juris.ts.gov.mz/" target="_blank" rel="noopener noreferrer">Abrir JURIS</a></header>
  <div class="card-body"><form id="research"><label>Assunto ou referência pública<input name="query" required maxlength="200" placeholder="Ex. despedimento ou recurso"></label>
  <p class="muted">A Lex pesquisa no JURIS os termos indicados e até duas variantes relacionadas. Evite dados confidenciais.</p>
  <label class="consent"><input name="exact" type="checkbox"> Pesquisar apenas os termos introduzidos</label>
  ${aiConfig.enabled?'<label class="consent"><input name="fallback" type="checkbox" checked> Se o JURIS falhar ou não encontrar resultados, pesquisar também na Internet com a OpenAI (pode ter custos).</label>':''}
  <button>Pesquisar no JURIS</button></form><div id="research-results" aria-live="polite"></div><div id="tribunal-result" aria-live="polite" hidden></div></div></section>`;
}
async function searchWeb(event){
  event.preventDefault();
  const form=event.currentTarget,button=form.querySelector('button'),out=form.nextElementSibling;
  const query=form.elements.query.value.trim(),fallback=!!form.elements.fallback?.checked;
  const searchId=Symbol();
  form.searchId=searchId;
  let groups=[],pending=[],warnings=[],active=query;
  function updateGroups(){
    if(form.searchId!==searchId)return;
    const tabs=out.querySelector('[data-groups]');
    if(!tabs)return;
    tabs.innerHTML=`${groups.length>1?`<div class="actions">${groups.map((g,i)=>`<button class="secondary" data-term="${i}" ${g.term===active?'disabled':''}>${esc(g.term)} (${esc(g.total)})</button>`).join('')}</div>`:''}
      ${pending.length?`<p class="muted">Ainda a pesquisar por ${esc(pending.join(', '))}…</p>`:''}
      ${warnings.map(w=>`<p class="muted">${esc(w)}</p>`).join('')}`;
    tabs.querySelectorAll('[data-term]').forEach(b=>b.onclick=()=>showPage(1,groups[b.dataset.term].term));
  }
  async function finishTerm(term){
    try{
      const data=await api('/tribunal/search',{method:'POST',body:{query:term,page:1,exact:true,fallback:false}});
      if(data.links.length)groups.push(data);
      else if(data.notice)warnings.push(data.notice);
    }catch(error){warnings.push(error.message);}
    finally{
      pending=pending.filter(t=>t!==term);
      updateGroups();
    }
  }
  async function showPage(page,term){
    if(button.disabled)return;
    const panel=document.querySelector('#tribunal-result');
    panel.hidden=true;
    panel.replaceChildren();
    button.disabled=true;
    out.textContent='A consultar o JURIS… A pesquisa pode demorar alguns segundos.';
    try{
      const cached=page===1 && groups.find(g=>g.term===term);
      const result=cached || await api('/tribunal/search',{method:'POST',body:{
        query:term||query,page,fallback:!term && fallback,exact:!!term || form.elements.exact.checked
      }});
      const {links,source='JURIS',total,notice}=result;
      active=result.term||term||query;
      if(!term && source==='JURIS' && links.length){
        groups=result.groups||[result];
        pending=result.pending||[];
        pending.forEach(finishTerm);
      }
      out.innerHTML=`<h3 class="section-gap">${esc(source)} · ${esc(active)} ${total?'· '+total+(total===1?' resultado':' resultados'):''}</h3>
      <div data-groups></div>
      ${active!==query?`<p>Pesquisa aproximada de «${esc(query)}».</p>`:''}
      ${notice?`<p>${esc(notice)}</p>`:''}
      ${aiConfig.enabled && links.length?'<small>«Ler com IA» envia o texto da fonte à OpenAI e pode gerar custos.</small>':''}
      ${links.map((link,index)=>`<article class="source-item"><h3><a href="${esc(link.url)}" target="_blank" rel="noopener noreferrer">${esc(link.title)}</a></h3><p class="source-url">${esc(link.description||link.url)}</p>${link.summary?`<p>${esc(link.summary)}</p>`:''}<div class="actions">${aiConfig.enabled?`<button class="secondary" data-preview="${index}">Ler com IA</button>`:''}<button data-import="${index}">Importar conteúdo</button></div></article>`).join('')}
      <div class="actions">${page>1?'<button class="secondary" data-dir="-1">Anterior</button>':''}${total>page*5?'<button class="secondary" data-dir="1">Seguinte</button>':''}</div>
      ${links.length?'':'<p>Experimente outros termos ou consulte o portal directamente.</p>'}`;
      updateGroups();
      out.querySelectorAll('[data-dir]').forEach(b=>b.onclick=()=>showPage(page+Number(b.dataset.dir),active));
      out.querySelectorAll('[data-import]').forEach(b=>b.onclick=()=>sourceDialog(links[b.dataset.import]));
      out.querySelectorAll('[data-preview]').forEach(b=>b.onclick=()=>readTribunal(links[b.dataset.preview].url));
    }catch(error){out.textContent=error.message;}finally{button.disabled=false;}
  }
  await showPage(1);
}
function renderAI(result) {
  return `<header class="card-head"><h2>Análise assistida por IA</h2><span class="badge">${esc(result.model)}</span></header><div class="card-body"><h3>Contexto e alcance</h3><p class="notes">${esc(result.summary)}</p><small>${result.sourceCount} fontes enviadas · ${date(result.checkedAt)}</small></div>${result.findings.map((f) => `<article class="analysis-result"><h3><a href="${esc(f.url)}" target="_blank" rel="noopener noreferrer">${esc(f.sourceId)} · ${esc(f.title)}</a></h3><small>${esc(f.provenance)}</small><blockquote>${esc(f.excerpt)}</blockquote><p class="notes">${esc(f.analysis)}</p><h3>Diferenças e pontos a confirmar</h3><p class="notes">${esc(f.differences)}</p></article>`).join("")}${!result.findings.length ? '<div class="card-body"><p>Não há conclusões com excertos confirmados para apresentar.</p></div>' : ""}<div class="card-body"><h3>Limitações da leitura</h3><ul>${result.limitations.map((l) => `<li>${esc(l)}</li>`).join("")}</ul><details><summary>Fontes efectivamente enviadas</summary><ul>${result.sourceScope.map((s) => `<li><a href="${esc(s.url)}" target="_blank" rel="noopener noreferrer">${esc(s.id)} · ${esc(s.title)}</a>${s.truncated ? " (texto parcial)" : ""}</li>`).join("")}</ul></details></div>`;
}
async function readTribunal(url) {
  const panel = document.querySelector("#tribunal-result");
  const target = document.createElement("div");
  const close = document.createElement("button");
  close.className = "secondary";
  close.textContent = "Fechar leitura";
  close.onclick = () => { panel.hidden = true; panel.replaceChildren(); };
  panel.replaceChildren(close,target);
  panel.hidden = false;
  panel.scrollIntoView({block:"start"});
  target.innerHTML =
    '<div class="card-body">A obter o documento oficial e a preparar a análise…</div>';
  try {
    const result = await api("/tribunal/read", {
      method: "POST",
      body: { url },
    });
    target.innerHTML =
      renderAI(result.analysis) +
      `<div class="card-body"><button id="import-read-source" class="secondary">Importar esta fonte na biblioteca</button><h3 class="section-gap">Ligações encontradas na página</h3><p class="muted">Estes documentos ainda não foram lidos. Seleccione uma ligação para a consultar.</p>${result.page.links.length ? result.page.links.map((link, index) => `<div class="source-link"><span class="source-info"><a href="${esc(link.url)}" target="_blank" rel="noopener noreferrer">${esc(link.title)}</a></span><button class="secondary" data-read-link="${index}">Ler com IA</button></div>`).join("") : "<p>Não foram encontradas outras ligações a acórdãos nesta fonte.</p>"}</div>`;
    target.querySelector("#import-read-source").onclick = () =>
      sourceDialog(result.page);
    target.querySelectorAll("[data-read-link]").forEach(
      (b) =>
        (b.onclick = () => {
          const link = result.page.links[Number(b.dataset.readLink)];
          readTribunal(link.url);
        }),
    );
  } catch (error) {
    target.innerHTML = `<div class="card-body"><p class="error" role="alert">${esc(error.message)}</p><p>Abra a fonte no portal ou importe um PDF/transcrição na biblioteca para analisar o conteúdo disponível.</p><button id="manual-source" class="secondary">Importar manualmente</button></div>`;
    target.querySelector("#manual-source").onclick = () =>
      sourceDialog({ url });
    const retry=document.createElement("button");
    retry.textContent="Pesquisar nos repositórios";
    retry.onclick=()=>document.querySelector("#research input").focus();
    target.firstElementChild.append(retry);
  }
}
async function fileBase64(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result.split(",")[1]);
    reader.onerror = () =>
      reject(new Error("Não foi possível ler o ficheiro."));
    reader.readAsDataURL(file);
  });
}
function detail() {
  const c = current.case;
  return (
    `<button class="ghost back" data-nav="cases">Voltar aos processos</button>` +
    head(
      esc(c.title),
      `${esc(c.reference || "Sem referência")} · ${esc(c.client)}`,
      `<div class="actions"><button class="secondary" data-action="edit-case">Editar processo</button><button class="danger" data-action="delete-case">Eliminar</button></div>`,
    ) +
    `${activityPanel()}<div class="detail-grid"><div><section class="card"><header class="card-head"><h2>Dados do processo</h2>${badge(c.status)}</header><div class="card-body"><div class="meta-grid">${[
      ["Cliente", c.client],
      ["Área jurídica", c.area],
      ["Tribunal", c.court || "Não indicado"],
      ["Próximo prazo", date(c.deadline)],
    ]
      .map(
        ([label, value]) => `<div><small>${label}</small>${esc(value)}</div>`,
      )
      .join(
        "",
      )}</div>${c.notes ? `<h3 class="section-gap">Notas e contexto</h3><div class="notes">${esc(c.notes)}</div>` : ""}</div></section><section class="card"><header class="card-head"><h2>Documentos do processo</h2><span class="badge">${current.documents.length}</span></header><div class="card-body">${current.documents.length ? current.documents.map((d) => `<div class="document-row">${icon("file")}<div class="document-info"><strong>${esc(d.name)}</strong><small>${esc(d.extraction_status)} · ${date(d.created_at)}</small></div><div class="actions"><a href="/api/documents/${d.id}" title="Descarregar documento">Descarregar</a><button class="ghost" data-text="${d.id}">Texto</button><button class="ghost" data-delete-doc="${d.id}" aria-label="Eliminar ${esc(d.name)}">×</button></div></div>`).join("") : '<p class="muted">Ainda não há documentos neste processo.</p>'}<label class="upload">${icon("file")} &nbsp; Adicionar documento<input id="upload" type="file" accept=".pdf,.docx,.txt,.md,.eml"><small>PDF, Word, TXT, MD ou EML · Até 8 MB</small></label><small>PDF digitalizado pode precisar de transcrição manual. EML é lido como texto bruto.</small></div></section></div><section class="card"><header class="card-head"><h2>Correspondência com jurisprudência</h2>${icon("search")}</header><div class="card-body"><p class="muted">Cruze o contexto e os documentos deste processo com as ${sources.length} fontes da sua biblioteca.</p><form id="analysis-form"><label>Correspondência ou questão adicional<textarea name="text" rows="6" maxlength="100000" placeholder="Cole aqui uma carta, notificação ou questão que pretende comparar…"></textarea></label><label>Tipo de análise<select name="mode"><option value="lexical">Correspondência textual (local)</option><option value="ai" ${aiConfig.enabled ? "" : "disabled"}>Análise com OpenAI ${aiConfig.enabled ? "" : "— por configurar"}</option></select></label><label class="consent"><input type="checkbox" name="consent"> Ao usar IA, autorizo enviar à OpenAI o assunto, notas, correspondência, texto dos documentos deste processo e fontes seleccionadas.</label><div class="notice">A análise com IA exige revisão do advogado e pode ter custos de API. Até 8 fontes por análise. A pesquisa textual é feita localmente.</div><button type="submit" class="full">${icon("search")} &nbsp; Encontrar correspondências</button></form></div></section></div><section class="card" id="analysis-results" hidden></section>`
  );
}
function openDialog(title, html, submit) {
  modal.innerHTML = `<header><h2>${title}</h2><button class="ghost" data-close aria-label="Fechar">×</button></header><form><div class="error" role="alert"></div>${html}<footer><button type="button" class="secondary" data-close>Cancelar</button><button type="submit">Guardar</button></footer></form>`;
  modal
    .querySelectorAll("[data-close]")
    .forEach((b) => (b.onclick = () => modal.close()));
  modal.querySelector("form").onsubmit = async (e) => {
    e.preventDefault();
    const btn = e.target.querySelector("[type=submit]");
    btn.disabled = true;
    try {
      await submit(Object.fromEntries(new FormData(e.target)));
      modal.close();
    } catch (error) {
      e.target.querySelector(".error").textContent = error.message;
    } finally {
      btn.disabled = false;
    }
  };
  modal.showModal();
}
function caseDialog(c = {}) {
  openDialog(
    c.id ? "Editar processo" : "Novo processo",
    `<label>Assunto<input name="title" required maxlength="200" value="${esc(c.title)}" placeholder="Ex.: Acção de responsabilidade civil"></label><div class="form-row"><label>Cliente<input name="client" required maxlength="200" value="${esc(c.client)}"></label><label>Referência / número<input name="reference" maxlength="100" value="${esc(c.reference)}"></label></div><div class="form-row"><label>Área jurídica<select name="area">${["Civil", "Criminal", "Laboral", "Comercial", "Família", "Administrativo", "Outro"].map((a) => `<option ${c.area === a ? "selected" : ""}>${a}</option>`).join("")}</select></label><label>Estado<select name="status">${["Activo", "Em audiência", "Aguarda decisão", "Concluído", "Arquivado"].map((s) => `<option ${c.status === s ? "selected" : ""}>${s}</option>`).join("")}</select></label></div><div class="form-row"><label>Tribunal<input name="court" maxlength="200" value="${esc(c.court)}"></label><label>Próximo prazo<input type="date" name="deadline" value="${esc(c.deadline?.slice(0, 10))}"></label></div><label>Notas e contexto<textarea name="notes" maxlength="20000" rows="4">${esc(c.notes)}</textarea></label>`,
    async (data) => {
      const result = await api(c.id ? `/cases/${c.id}` : "/cases", {
        method: c.id ? "PUT" : "POST",
        body: data,
      });
      await load();
      await openCase(result.id);
      toast("Processo guardado.");
    },
  );
}
function sourceDialog(source = {}) {
  openDialog(
    "Importar fonte jurídica",
    `<label>Título da decisão ou diploma<input name="title" required maxlength="200" placeholder="Título e referência da fonte" value="${esc(source.title)}"></label><label>Ligação oficial<input name="url" type="url" required value="${esc(source.url)}" placeholder="https://www.ts.gov.mz/…"></label><label>Texto da fonte (opcional)<textarea name="content" maxlength="300000" rows="9" placeholder="Cole o texto se o portal não permitir a leitura automática."></textarea></label><label>Ou importar ficheiro oficial<input id="source-file" type="file" accept=".pdf,.docx,.txt"><small>Até 8 MB. O ficheiro tem prioridade sobre o texto colado.</small></label><small>Sem texto ou ficheiro, tenta ler a ligação HTML ou PDF. Conteúdo fornecido por si fica identificado como não verificado automaticamente.</small>`,
    async (data) => {
      const file = modal.querySelector("#source-file").files[0];
      if (file) {
        if (file.size > 8_000_000)
          throw new Error("O limite por ficheiro é 8 MB.");
        data.fileName = file.name;
        data.fileData = await fileBase64(file);
      }
      await api("/sources", { method: "POST", body: data });
      await load();
      toast("Fonte adicionada à biblioteca.");
    },
  );
}
async function openCase(id) {
  current = await api(`/cases/${id}`);
  view = "detail";
  shell();
  window.scrollTo(0, 0);
}
function bind() {
  const research=document.querySelector('#research');
  if(research)research.onsubmit=searchWeb;
  bindWork();
  const filterAgenda = document.querySelector("#work-filter");
  if (filterAgenda)
    filterAgenda.onchange = () => {
      const value = filterAgenda.value;
      const rows = upcoming().filter(
        (c) =>
          !value ||
          value === c.kind ||
          (value === "Em atraso" && c.deadline.slice(0, 10) < today()) ||
          (value === "Hoje" && c.deadline.slice(0, 10) === today()) ||
          (value === "Urgentes" && c.urgent),
      );
      document.querySelector("#work-count").textContent = rows.length;
      const list = document.querySelector("#work-list");
      list.innerHTML = rows.length
        ? deadlineRows(rows)
        : "<p>Sem compromissos para este filtro.</p>";
      list
        .querySelectorAll("[data-case]")
        .forEach(
          (b) =>
            (b.onclick = () =>
              openCase(b.dataset.case).catch((e) => toast(e.message))),
        );
    };
  app.querySelectorAll("[data-nav]").forEach(
    (b) =>
      (b.onclick = () => {
        view = b.dataset.nav;
        shell();
      }),
  );
  app
    .querySelectorAll("[data-case]")
    .forEach(
      (b) =>
        (b.onclick = () =>
          openCase(b.dataset.case).catch((e) => toast(e.message))),
    );
  app.querySelectorAll("[data-action]").forEach(
    (b) =>
      (b.onclick = async () => {
        try {
          const action = b.dataset.action;
          if (action === "new-case") caseDialog();
          if (action === "edit-case") caseDialog(current.case);
          if (action === "new-source") sourceDialog();
          if (action === "browser-import") browserImportDialog();
          if (action === "refresh-library") await load();
          if (action === "logout") {
            await api("/logout", { method: "POST" });
            user = null;
            auth();
          }
          if (
            action === "delete-case" &&
            confirm(
              "Eliminar este processo e todos os seus documentos? Esta acção é permanente.",
            )
          ) {
            await api(`/cases/${current.case.id}`, { method: "DELETE" });
            view = "cases";
            await load();
            toast("Processo eliminado.");
          }
        } catch (e) {
          toast(e.message);
        }
      }),
  );
  app.querySelectorAll("[data-read-source]").forEach(button => {
    const body = button.nextElementSibling;
    const preview = button.previousElementSibling;
    button.onclick = async () => {
      if (body.hidden && !body.textContent) {
        button.disabled = true;
        button.textContent = "A abrir…";
        try {
          const {content} = await api(`/sources/${button.dataset.readSource}`);
          body.textContent = content;
        } catch (error) {
          toast(error.message);
          button.textContent = "Ler conteúdo";
          return;
        } finally {
          button.disabled = false;
        }
      }
      body.hidden = !body.hidden;
      preview.hidden = !body.hidden;
      button.setAttribute("aria-expanded", String(!body.hidden));
      button.textContent = body.hidden ? "Ler conteúdo" : "Fechar leitura";
    };
  });
  app.querySelectorAll("[data-delete-source]").forEach(
    (b) =>
      (b.onclick = async () => {
        if (!confirm("Remover esta fonte da biblioteca?")) return;
        try {
          await api(`/sources/${b.dataset.deleteSource}`, { method: "DELETE" });
          await load();
        } catch (e) {
          toast(e.message);
        }
      }),
  );
  app.querySelectorAll("[data-delete-doc]").forEach(
    (b) =>
      (b.onclick = async () => {
        if (!confirm("Eliminar este documento permanentemente?")) return;
        try {
          await api(`/documents/${b.dataset.deleteDoc}`, { method: "DELETE" });
          await refreshCase();
        } catch (e) {
          toast(e.message);
        }
      }),
  );
  app.querySelectorAll("[data-text]").forEach(
    (b) =>
      (b.onclick = () => {
        const d = current.documents.find((d) => d.id === b.dataset.text);
        openDialog(
          "Texto do documento",
          `<p class="muted">Confirme a extracção ou adicione uma transcrição. Alterações serão identificadas como transcrição manual.</p><label>Texto<textarea name="text" rows="14" maxlength="300000" required>${esc(d.extracted_text)}</textarea></label>`,
          async (data) => {
            await api(`/documents/${d.id}`, { method: "PUT", body: data });
            await refreshCase();
            toast("Texto guardado.");
          },
        );
      }),
  );
  const search = document.querySelector("#case-search"),
    filter = document.querySelector("#case-status");
  const filterCases = () => {
    const q = search.value.toLowerCase();
    const filtered = cases.filter(
      (c) =>
        `${c.title} ${c.client} ${c.reference}`.toLowerCase().includes(q) &&
        (!filter.value || c.status === filter.value),
    );
    document.querySelector("#case-table").innerHTML = filtered.length
      ? rows(filtered)
      : empty(
          "Nenhum processo encontrado",
          "Experimente outro termo ou estado.",
        );
    app
      .querySelectorAll("[data-case]")
      .forEach(
        (b) =>
          (b.onclick = () =>
            openCase(b.dataset.case).catch((e) => toast(e.message))),
      );
  };
  if (search) {
    search.oninput = filterCases;
    filter.onchange = filterCases;
  }
  const upload = document.querySelector("#upload");
  if (upload)
    upload.onchange = async () => {
      const file = upload.files[0];
      if (!file) return;
      if (file.size > 8_000_000) {
        toast("O limite por ficheiro é 8 MB.");
        upload.value = "";
        return;
      }
      upload.disabled = true;
      try {
        const data = await new Promise((resolve, reject) => {
          const reader = new FileReader();
          reader.onload = () => resolve(reader.result.split(",")[1]);
          reader.onerror = reject;
          reader.readAsDataURL(file);
        });
        toast("A guardar e extrair texto…");
        const result = await api(`/cases/${current.case.id}/documents`, {
          method: "POST",
          body: { name: file.name, data },
        });
        await refreshCase();
        toast(`Documento guardado: ${result.extractionStatus}.`);
      } catch (e) {
        toast(e.message);
      } finally {
        upload.disabled = false;
        upload.value = "";
      }
    };
  const analysis = document.querySelector("#analysis-form");
  if (analysis)
    analysis.onsubmit = async (e) => {
      e.preventDefault();
      const btn = analysis.querySelector("button");
      btn.disabled = true;
      try {
        const result = await api(`/cases/${current.case.id}/analysis`, {
          method: "POST",
          body: {
            ...Object.fromEntries(new FormData(analysis)),
            consent: analysis.elements.consent.checked,
          },
        });
        const el = document.querySelector("#analysis-results");
        el.hidden = false;
        if (result.analysis) {
          el.innerHTML =
            renderAI(result.analysis) +
            `<div class="card-body"><small>${result.documentCount} documentos do processo</small>${result.unreadDocuments.length ? `<div class="notice">Documentos sem texto: ${result.unreadDocuments.map(esc).join(", ")}</div>` : ""}</div>`;
          el.scrollIntoView({ behavior: "smooth", block: "start" });
          return;
        }
        el.innerHTML = `<header class="card-head"><h2>Resultados da comparação</h2><span class="badge">${result.results.length} correspondências</span></header><div class="card-body"><p class="muted">${esc(result.method)}</p><small>${result.sourceCount} fontes consultadas · ${result.documentCount} documentos do processo</small>${result.unreadDocuments.length ? `<div class="notice section-gap">Documentos sem texto: ${result.unreadDocuments.map(esc).join(", ")}. Adicione transcrições para os incluir.</div>` : ""}</div>${result.results.length ? result.results.map((r) => `<article class="analysis-result"><h3><a href="${esc(r.url)}" target="_blank" rel="noopener noreferrer">${esc(r.title)}</a></h3><small>${esc(r.provenance)} · ${date(r.importedAt)}</small><div class="chips">${r.matches.map((t) => `<span class="chip">${esc(t)}</span>`).join("")}</div>${r.excerpts.map((t) => `<blockquote>${esc(t)}</blockquote>`).join("")}</article>`).join("") : empty(result.sourceCount ? "Sem correspondências suficientes" : "A biblioteca ainda está vazia", result.sourceCount ? "Não foram encontrados dois ou mais termos relevantes em comum. Isto não significa que não exista jurisprudência aplicável." : "Importe decisões ou legislação na Biblioteca jurídica e repita a pesquisa.", "", "book")}`;
        el.scrollIntoView({ behavior: "smooth", block: "start" });
      } catch (error) {
        toast(error.message);
      } finally {
        btn.disabled = false;
      }
    };
}
async function refreshCase() {
  const id = current.case.id;
  [cases, sources] = await Promise.all([
    api("/cases").then((r) => r.cases),
    api("/sources").then((r) => r.sources),
  ]);
  await openCase(id);
}
try {
  user = (await api("/me")).user;
  await load();
} catch {
  user = null;
  auth();
}
