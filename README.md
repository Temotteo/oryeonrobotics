# Lex Advogados

Aplicação em português para gestão de processos e documentos de advogados em Moçambique. Backend Node.js 24, PostgreSQL e interface responsiva sem framework. Preparada para Render.

## Funcionalidades

Em **Processos → abrir processo → Acompanhamento**, adicione tarefas, prazos, audiências com hora e local, notas internas e tempo de trabalho em minutos. Pode editar, concluir e reabrir compromissos. Consulte o histórico e o total de horas na mesma ficha. Os registos de acompanhamento ficam fora dos pedidos à OpenAI e são eliminados com o processo.

A **Agenda** reúne os prazos principais dos processos activos e os compromissos adicionais em aberto, mesmo quando o processo foi arquivado. Filtre por tipo, urgência, dia actual ou atraso. O horário de referência é o de Maputo. O atraso é assinalado a partir do dia seguinte. As datas são introduzidas manualmente e os avisos aparecem dentro da aplicação.

- Conta por convite, login, logout e sessão de 24 horas. Palavras-passe com scrypt e salt aleatório; tokens guardados por hash, cookies HttpOnly e Secure em produção.
- Isolamento por utilizador em todos os processos, documentos e fontes. Não existe partilha de escritório nesta versão.
- Criar, editar, pesquisar, filtrar, arquivar e eliminar processos; clientes, referência, tribunal, área, notas e prazo manual.
- Agenda e painel com contagens reais, sem dados jurídicos fictícios de demonstração.
- Documentos PDF, DOCX, TXT, MD e EML até 8 MB, guardados em PostgreSQL (BYTEA). Downloads autenticados, extracção de texto em worker com limite de tempo e transcrição manual.
- Biblioteca pessoal de fontes: https://mozjuris.ts.gov.mz, https://ts.gov.mz (incluindo www.ts.gov.mz) e https://mozlex.ts.gov.mz. Importação por URL HTTPS (HTML, TXT ou PDF), texto colado ou ficheiro PDF/DOCX/TXT com ligação oficial.
- Comparação de documentos e correspondência com a biblioteca, com termos coincidentes, excertos e referências.
- Leitura assistida por OpenAI da página https://www.ts.gov.mz/acordaos-do-tribunal-supremo/ e de decisões seleccionadas, com ligações para os documentos encontrados.
- Análise de processos com IA opcional, excertos conferidos no texto enviado e indicação das fontes efectivamente incluídas.
- Extensão Chrome/Edge para importar lotes de PDFs após verificação humana no portal, com código temporário, resultados individuais, deduplicação e download dos originais.

## Importação assistida pelo navegador

Na **Biblioteca jurídica → Ligar extensão e importar em lote**, descarregue o ZIP, descomprima-o e instale a pasta em `chrome://extensions` ou `edge://extensions` através de **Modo de programador → Carregar expandida**. A extensão é distribuída com o projecto, sem publicação na loja. As instruções completas estão em [`extension/README.md`](extension/README.md).

1. Na Lex autenticada, gere e copie um código temporário de ligação.
2. Abra o portal oficial no navegador e conclua pessoalmente a verificação humana. Vá à página que contém ligações aos PDFs.
3. Clique no ícone da extensão: abre-se um separador de importação. Cole o código, confirme o domínio da sua Lex e permita o acesso a esse domínio.
4. Seleccione até 30 documentos e importe. Mantenha ambos os separadores abertos. A extensão procura até 100 ligações na página actual; não navega automaticamente pelas páginas seguintes.
5. Veja os resultados individuais e use **Actualizar biblioteca** na Lex. Os PDFs originais ficam disponíveis para download autenticado; o texto extraído passa a fazer parte das fontes para análise.

A extensão usa a sessão do portal no navegador, sem exportar cookies, palavras-passe ou tokens de sessão. O token da Lex não é injectado no portal e só permite importação e consulta do estado da ligação. Fica apenas na memória do separador da extensão, expira após 30 minutos e permite até 30 tentativas no servidor. **Terminar ligação** na Lex revoga-o. Gerar outro código substitui a ligação anterior. Pedidos de importação não utilizam a OpenAI.

Os pedidos aos portais são sequenciais, com intervalo de um segundo. Perante HTML de verificação, erros de acesso ou redireccionamento, o lote pára para intervenção humana; não tenta resolver o desafio. Só são lidos PDFs da mesma origem da página aberta. PDFs até 8 MB e 200 páginas, com texto extraível; sem OCR. O visualizador PDF interno do navegador não permite a injecção do leitor: use a página HTML com as ligações.

Os PDFs são identificados por SHA-256, por conta, com deduplicação atómica no PostgreSQL. Repetir um lote não duplica PDFs binariamente idênticos importados pela extensão; fontes antigas/manuais sem hash e PDFs com bytes diferentes não são comparados. Quando o mesmo ficheiro aparece noutra URL, mantém-se a primeira referência. Importações com extracção falhada não criam uma fonte. A origem declarada pelo navegador é registada, mas não é uma autenticação independente do documento pelo servidor.

Depois de editar a extensão, execute `npm run package:extension` e inclua `public/lex-browser-import.zip` no commit. Não é necessário novo serviço Render, chave OpenAI ou acesso externo ao PostgreSQL. O esquema adicional é criado no arranque sem alterar os dados existentes. Cada actualização da extensão requer descarregar o ZIP e recarregar a pasta instalada no navegador.

## Limites da pesquisa jurídica

Existem dois modos. A comparação textual é local: procura pelo menos dois termos em comum, ordena por coincidências e devolve até oito fontes. A análise com IA usa a Responses API da OpenAI com saída estruturada e fontes fornecidas pelo servidor. Nenhum modo garante a vigência da lei, o valor de precedente ou a probabilidade de êxito. A revisão por advogado continua necessária. O corpus de comparação contém apenas fontes importadas pelo utilizador; não há pesquisa integral nem sincronização automática dos portais.

Os portais podem impor bloqueios anti-robô. A aplicação não contorna esses bloqueios: apresenta o erro e permite importar um ficheiro ou colar o texto. A proveniência distingue conteúdo obtido da ligação oficial de conteúdo fornecido pelo utilizador. Uma ligação oficial não autentica por si só o texto ou ficheiro carregado. Confira sempre o conteúdo e a data na fonte. A página de acórdãos pode ser apenas um índice: a aplicação mostra até 60 ligações oficiais encontradas, mas só lê o documento escolhido pelo utilizador. Não afirma ter lido todos os acórdãos. Redireccionamentos para domínios externos (incluindo páginas de protecção) são recusados.

Não há OCR para PDFs digitalizados. EML é tratado como texto bruto (sem descodificação MIME de anexos). Documentos de processo com falha de extracção continuam disponíveis para download e transcrição. A leitura pública com IA envia somente o texto da fonte escolhida. A análise de processo com IA exige confirmação no formulário antes de enviar assunto, notas, correspondência, texto dos documentos e fontes seleccionadas à OpenAI. O nome do cliente não é acrescentado como campo separado, mas pode estar nos textos. A comparação textual não envia dados à OpenAI.

## Activar a OpenAI no Render

A pesquisa de acórdãos consulta directamente o formulário público do [JURIS](https://juris.ts.gov.mz/) em páginas de cinco decisões, sem exigir chave OpenAI. Se o portal não responder ou não devolver resultados, a opção de pesquisa web com a OpenAI permite complementar a consulta inicial e pode gerar custos. O JURIS recebe o texto digitado e, quando possível, até duas variantes por pesquisa (por exemplo, «despedimento», «despedido» e «despedir»). A Lex mostra os resultados disponíveis enquanto aguarda pelos restantes e reutiliza as respostas públicas durante cinco minutos. Os resultados ficam separados por termo. Seleccione **Pesquisar apenas os termos introduzidos** para desactivar as variantes. Consulte a [advertência do JURIS](https://juris.ts.gov.mz/advertencia) sobre atribuição e restrições ao uso comercial. A pesquisa depende do formulário público, que pode mudar sem aviso. Pode definir `OPENAI_SEARCH_MODEL` no serviço para escolher um modelo compatível com a ferramenta web_search. As referências encontradas são candidatas a consulta. O texto só entra na biblioteca após importação. Se o portal bloquear a leitura, abra a ligação e importe o PDF ou a transcrição.

1. Crie uma chave no projecto pretendido da OpenAI: https://platform.openai.com/api-keys.
2. Em **Render → lex-advogados → Environment**, adicione `OPENAI_API_KEY` como variável secreta e guarde com novo deploy. Nunca coloque a chave no GitHub ou no navegador.
3. `OPENAI_MODEL` usa `gpt-4.1-mini` por defeito e pode ser alterado para outro modelo com Responses API e Structured Outputs. Configure limites de despesa no projecto OpenAI; as chamadas podem gerar custos.
4. Na **Biblioteca jurídica**, pesquise no JURIS e escolha **Importar conteúdo** junto ao resultado. Depois de guardar a fonte, pode consultar o texto na biblioteca e utilizá-lo na análise de processos.
5. Num processo, escolha **Análise com OpenAI** e confirme o envio dos textos. Sem a chave, a opção aparece indisponível; a aplicação e a comparação local continuam a funcionar.

O servidor obtém o HTML/PDF antes de chamar a API: a IA recebe texto efectivo, não apenas uma URL. Se o portal bloquear o acesso, não se faz a chamada à OpenAI. Importe manualmente o PDF ou texto na biblioteca e analise-o através do processo. Os pedidos usam `store:false`, mas isso não é uma garantia de retenção zero por parte do fornecedor; aplique as definições e políticas do projecto OpenAI adequadas aos documentos tratados.

Cada chamada inclui até 8 fontes, dando prioridade às correspondências lexicais e depois às fontes mais recentes. São enviados no máximo os primeiros 12 000 caracteres de cada fonte; o resultado assinala textos parciais e fontes omitidas. Contextos de processo com mais de 60 000 caracteres são recusados explicitamente. Os excertos devolvidos são conferidos com o texto enviado; conclusões com fonte desconhecida ou excerto não encontrado são omitidas e sinalizadas. Essa conferência valida a presença do excerto, não a correcção da interpretação. Há um pedido simultâneo e até 6 tentativas por minuto por utilizador, por instância, e timeout de 60 segundos para a OpenAI.

Referências de implementação: [Responses / quickstart](https://developers.openai.com/api/docs/quickstart), [Structured Outputs](https://developers.openai.com/api/docs/guides/structured-outputs).

## Executar localmente

Requisitos: Node.js 24 com npm e PostgreSQL 17 (ou Docker Compose).

```sh
npm ci
docker compose up -d
```

Copie `.env.example` para `.env` e ajuste a ligação. Depois:

```sh
node --env-file=.env server.mjs
```

Abra http://localhost:3000 e crie uma conta usando o código configurado. As credenciais de `compose.yaml` destinam-se apenas ao desenvolvimento local. Não há contas predefinidas. Se optar por um PostgreSQL próprio, crie uma base vazia; o esquema inicial é criado no arranque. `PGSSL=true` activa TLS com validação de certificado para fornecedores que o exijam. Nunca desactive a validação de certificados.

## Publicar no Render

1. Envie o código para o repositório https://github.com/Temotteo/oryeonrobotics.
2. No Render, escolha **New → Blueprint** e ligue esse repositório, seleccionando a branch com esta aplicação.
3. Reveja os recursos de `render.yaml`: serviço Node e PostgreSQL 17 em Frankfurt. Os planos configurados são pagos; confirme os custos no Render antes de criar os recursos.
4. O Render injecta `DATABASE_URL` pela rede interna e gera `REGISTRATION_CODE`. Consulte este código na secção Environment do serviço e partilhe-o apenas com os advogados autorizados, fora do repositório.
5. Após o deploy, abra a URL HTTPS do serviço e registe a primeira conta. O endpoint `/health` só responde positivamente se a base responder.
6. Para um domínio próprio, configure `APP_ORIGIN` com a origem HTTPS exacta, sem barra final. Se ausente, é usado o domínio do pedido. O PostgreSQL bloqueia conexões externas por defeito através de `ipAllowList: []`.

O serviço guarda todos os dados no PostgreSQL: não depende do disco efémero do Render. Backups devem incluir a base inteira, incluindo os ficheiros BYTEA. Configure retenção e restauração no fornecedor antes de usar documentos reais. Ficheiros em BYTEA simplificam esta primeira versão; para grande volume, migre os binários para armazenamento privado de objectos.

## Validação e operação

```sh
npm test
```

Os testes cobrem autenticação, isolamento entre duas contas, bloqueio de pedidos entre origens, CRUD, downloads, transcrição, comparação, eliminação em cascata, logout e validação das fontes. Usam PGlite (motor PostgreSQL embutido em WebAssembly); não substituem uma validação de conectividade e TLS com o PostgreSQL do ambiente de destino.

Para pré-visualizar sem instalar PostgreSQL, execute `node scripts/preview.mjs`. Este modo usa PGlite em memória, perde todos os dados ao parar e permite registo sem convite. Use apenas dados fictícios. O arranque de produção (`npm start`) exige PostgreSQL via `DATABASE_URL`.

Existe limitação de tentativas de autenticação por email e endereço da conexão em memória. Por trás de proxy, o limite por endereço pode ser partilhado. Para múltiplas instâncias ou operação de maior escala, use um limitador distribuído e configure proxies de confiança. Esta versão não inclui recuperação de palavra-passe por email, MFA, auditoria completa de acessos ou permissões por equipa. Convites são partilhados e podem ser rodados alterando `REGISTRATION_CODE`; isso não elimina contas existentes.

## Estrutura

- `server.mjs`: servidor HTTP, autenticação e API.
- `lib/db.mjs`: ligação e esquema PostgreSQL.
- `lib/legal.mjs`: fontes autorizadas e comparação textual.
- `lib/extract.mjs`: extracção de documentos em worker isolado.
- `public/`: interface de login, painel, processos, documentos, agenda e biblioteca.
- `render.yaml`: Blueprint do Render.
- `test/`: testes automatizados.
