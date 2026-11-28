const app = document.querySelector("#app"),
  modal = document.querySelector("#modal");
let user = null,
  cases = [],
  sources = [],
  view = "dashboard",
  current = null,
  register = false;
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
  [cases, sources] = await Promise.all([
    api("/cases").then((r) => r.cases),
    api("/sources").then((r) => r.sources),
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
            `<div class="deadline ${String(c.deadline).slice(0, 10) < today() ? "overdue" : ""}"><div class="date-box"><b>${String(c.deadline).slice(8, 10)}</b>${new Date(String(c.deadline).slice(0, 10) + "T12:00:00").toLocaleDateString("pt-MZ", { month: "short" })}</div><div><button class="row-link" data-case="${c.id}">${esc(c.title)}</button><br><small>${esc(c.client)} · ${String(c.deadline).slice(0, 10) < today() ? "Prazo ultrapassado" : date(c.deadline)}</small></div></div>`,
        )
        .join("")
    : empty(
        "Agenda tranquila",
        "Os prazos definidos nos processos aparecem aqui.",
        "",
        "calendar",
      );
}
const upcoming = () =>
  cases
    .filter((c) => c.deadline && active(c))
    .sort((a, b) => String(a.deadline).localeCompare(String(b.deadline)));
function dashboard() {
  const soon = upcoming().filter((c) => {
    const days =
      (new Date(String(c.deadline).slice(0, 10) + "T12:00:00Z") -
        new Date(today() + "T12:00:00Z")) /
      86400000;
    return days >= 0 && days <= 7;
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
      ["Próximos 7 dias", soon.length, "Prazos a acompanhar", "clock"],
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
      )}</section><div class="dashboard-grid"><div><section class="card"><header class="card-head"><h2>Processos recentes</h2><button class="ghost" data-nav="cases">Ver todos</button></header>${rows(cases.slice(0, 5))}</section><section class="card"><header class="card-head"><h2>Prazos a acompanhar</h2><button class="ghost" data-nav="deadlines">Abrir agenda</button></header><div class="card-body">${deadlineRows(upcoming().slice(0, 3))}</div></section></div><aside class="dashboard-side"><section class="research-card"><div class="eyebrow">PESQUISA JURÍDICA</div><h2>Encontre o contexto<br>para o seu caso.</h2><p>Compare documentos e correspondência com legislação e decisões da sua biblioteca.</p><button data-nav="sources">Explorar biblioteca</button></section><section class="card section-gap"><header class="card-head"><h2>Fontes de referência</h2></header><div class="card-body">${officialLinks()}</div></section></aside></div>`
  );
}
function officialLinks() {
  return [
    ["J", "MozJuris", "Jurisprudência", "mozjuris.ts.gov.mz"],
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
      "Prazos registados manualmente. Confirme as datas nos documentos judiciais.",
    ) +
    `<section class="card"><header class="card-head"><h2>Prazos em aberto</h2><span class="badge">${upcoming().length} registados</span></header><div class="card-body">${deadlineRows(upcoming())}</div></section>`
  );
}
function library() {
  return (
    head(
      "Biblioteca jurídica",
      "Construa a base de referências para os seus processos.",
      `<button data-action="new-source">${icon("plus")} &nbsp; Importar fonte</button>`,
    ) +
    `<div class="notice">A comparação utiliza apenas as fontes que importar. Os portais podem bloquear consultas automáticas; nesse caso, abra o documento oficial e importe o texto com a respectiva ligação.</div><div class="dashboard-grid"><section class="card"><header class="card-head"><h2>Referências importadas</h2><span class="badge">${sources.length} fontes</span></header>${sources.length ? sources.map((s) => `<article class="source-item"><h3>${esc(s.title)}</h3><a class="source-url" href="${esc(s.url)}" target="_blank" rel="noopener noreferrer">${esc(s.url)}</a><p class="muted"><small>${esc(s.provenance)}</small></p><div class="actions"><small>Importado em ${date(s.created_at)}</small><button class="ghost" data-delete-source="${s.id}">Remover</button></div></article>`).join("") : empty("Uma biblioteca com origem identificada", "Importe uma decisão ou diploma de um dos três portais para começar a comparar.", `<button class="secondary" data-action="new-source">Importar primeira fonte</button>`, "book")}</section><section class="card"><header class="card-head"><h2>Portais oficiais</h2></header><div class="card-body">${officialLinks()}</div></section></div>`
  );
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
    `<div class="detail-grid"><div><section class="card"><header class="card-head"><h2>Dados do processo</h2>${badge(c.status)}</header><div class="card-body"><div class="meta-grid">${[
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
      )}</div>${c.notes ? `<h3 class="section-gap">Notas e contexto</h3><div class="notes">${esc(c.notes)}</div>` : ""}</div></section><section class="card"><header class="card-head"><h2>Documentos do processo</h2><span class="badge">${current.documents.length}</span></header><div class="card-body">${current.documents.length ? current.documents.map((d) => `<div class="document-row">${icon("file")}<div class="document-info"><strong>${esc(d.name)}</strong><small>${esc(d.extraction_status)} · ${date(d.created_at)}</small></div><div class="actions"><a href="/api/documents/${d.id}" title="Descarregar documento">Descarregar</a><button class="ghost" data-text="${d.id}">Texto</button><button class="ghost" data-delete-doc="${d.id}" aria-label="Eliminar ${esc(d.name)}">×</button></div></div>`).join("") : '<p class="muted">Ainda não há documentos neste processo.</p>'}<label class="upload">${icon("file")} &nbsp; Adicionar documento<input id="upload" type="file" accept=".pdf,.docx,.txt,.md,.eml"><small>PDF, Word, TXT, MD ou EML · Até 8 MB</small></label><small>PDF digitalizado pode precisar de transcrição manual. EML é lido como texto bruto.</small></div></section></div><section class="card"><header class="card-head"><h2>Correspondência com jurisprudência</h2>${icon("search")}</header><div class="card-body"><p class="muted">Cruze o contexto e os documentos deste processo com as ${sources.length} fontes da sua biblioteca.</p><form id="analysis-form"><label>Correspondência ou questão adicional<textarea name="text" rows="6" maxlength="100000" placeholder="Cole aqui uma carta, notificação ou questão que pretende comparar…"></textarea></label><div class="notice">Pesquisa por semelhança textual, com excertos e origem. Não produz pareceres nem prevê decisões judiciais.</div><button type="submit" class="full">${icon("search")} &nbsp; Encontrar correspondências</button></form></div></section></div><section class="card" id="analysis-results" hidden></section>`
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
function sourceDialog() {
  openDialog(
    "Importar fonte jurídica",
    `<label>Título da decisão ou diploma<input name="title" required maxlength="200" placeholder="Título e referência da fonte"></label><label>Ligação oficial<input name="url" type="url" required placeholder="https://mozjuris.ts.gov.mz/…"></label><label>Texto da fonte (opcional)<textarea name="content" maxlength="300000" rows="9" placeholder="Cole o texto se o portal não permitir a leitura automática."></textarea></label><small>Deixe o texto vazio para tentar ler a ligação. Texto colado fica identificado como fornecido pelo utilizador e requer conferência na fonte.</small>`,
    async (data) => {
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
          body: Object.fromEntries(new FormData(analysis)),
        });
        const el = document.querySelector("#analysis-results");
        el.hidden = false;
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
