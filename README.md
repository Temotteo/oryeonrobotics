# Lex Advogados

Aplicação em português para gestão de processos e documentos de advogados em Moçambique. Backend Node.js 24, PostgreSQL e interface responsiva sem framework. Preparada para Render.

## Funcionalidades

- Conta por convite, login, logout e sessão de 24 horas. Palavras-passe com scrypt e salt aleatório; tokens guardados por hash, cookies HttpOnly e Secure em produção.
- Isolamento por utilizador em todos os processos, documentos e fontes. Não existe partilha de escritório nesta versão.
- Criar, editar, pesquisar, filtrar, arquivar e eliminar processos; clientes, referência, tribunal, área, notas e prazo manual.
- Agenda e painel com contagens reais, sem dados jurídicos fictícios de demonstração.
- Documentos PDF, DOCX, TXT, MD e EML até 8 MB, guardados em PostgreSQL (BYTEA). Downloads autenticados, extracção de texto em worker com limite de tempo e transcrição manual.
- Biblioteca pessoal de fontes: https://mozjuris.ts.gov.mz, https://ts.gov.mz e https://mozlex.ts.gov.mz. Importação por URL HTTPS ou texto colado com ligação oficial.
- Comparação de documentos e correspondência com a biblioteca, com termos coincidentes, excertos e referências.

## Limites da pesquisa jurídica

A análise é lexical e explicável, **não é um parecer jurídico nem uma integração de IA generativa**. Procura pelo menos dois termos em comum, ordena pelo número de coincidências e devolve até oito fontes. Não verifica a vigência da lei, o valor de precedente, a identidade dos factos ou a probabilidade de êxito. O corpus contém apenas fontes importadas pelo utilizador; não há pesquisa integral nem sincronização automática dos portais.

Os portais podem impor bloqueios anti-robô. A aplicação não contorna esses bloqueios: apresenta o erro e permite colar o texto. A proveniência distingue texto obtido da ligação oficial de texto fornecido pelo utilizador. Uma ligação oficial não autentica por si só o texto colado. Confira sempre o conteúdo e a data na fonte. Páginas de navegação podem ser importadas: prefira a ligação de uma decisão ou diploma específico. A importação automática de fontes aceita HTML/TXT; para fontes em PDF, transcreva o excerto ou extraia-o através dos documentos de um processo.

Não há OCR para PDFs digitalizados. EML é tratado como texto bruto (sem descodificação MIME de anexos). Documentos com falha de extracção continuam disponíveis para download e transcrição. A aplicação não envia documentos a fornecedores de IA. Só consulta os portais ao importar uma URL.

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
