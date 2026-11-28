# Lex — Importação assistida (Chrome / Edge)

1. Descomprima o ZIP para uma pasta permanente.
2. Abra `chrome://extensions` (ou `edge://extensions`), active **Modo de programador**, escolha **Carregar expandida / Load unpacked** e seleccione esta pasta (a que contém `manifest.json`). Não está publicada na loja.
3. Na Lex autenticada, abra **Biblioteca jurídica → Importar pelo navegador** e gere um código. Copie-o.
4. Abra TS, MozJuris ou MozLex no mesmo perfil do navegador. Conclua pessoalmente a verificação humana. Vá à página que lista as ligações aos PDFs.
5. Clique no ícone desta extensão. Abre-se um separador de importação. Cole o código, clique **Ligar à Lex** e autorize apenas o endereço da sua Lex.
6. Seleccione até 30 PDFs e clique **Importar seleccionados**. Mantenha o separador de importação e o do portal abertos. A extensão procura até 100 ligações na página actual; não percorre páginas seguintes. Repita por página.
7. Veja o resultado individual. Na Lex, actualize a biblioteca: os textos e PDFs importados estão disponíveis. **Terminar ligação** na Lex revoga o código.

O código dura 30 minutos, permite até 30 tentativas no servidor e dá acesso apenas à importação e ao estado da ligação. Não permite ler processos/documentos ou administrar contas. Gerar novo código revoga o anterior. O código permanece apenas na memória do separador da extensão; não vai para cookies, armazenamento persistente ou URLs. Desligar limpa-o localmente; a revogação no servidor faz-se na Lex.

Permissões: `activeTab` permite ler o separador onde clicou no ícone; `scripting` executa o leitor nesse separador. O acesso à instalação Lex é solicitado separadamente para o domínio exacto. O padrão opcional HTTPS no manifesto permite instalações com domínio próprio, mas não concede automaticamente acesso a todos os sites. A extensão não lê/exporta cookies nem palavras-passe. O navegador usa a sessão do próprio portal para obter os PDFs. O token Lex nunca é injectado no portal. Não existe chamada à OpenAI durante a importação.

Limites: PDF até 8 MB; até 200 páginas para extracção; apenas PDFs com texto (sem OCR). Ligações devem estar na mesma origem do separador do portal. Redireccionamentos são recusados: abra manualmente a ligação, conclua a verificação se pedida e utilize a ligação final num separador do mesmo portal. Se o navegador/portal exigir nova verificação ou bloquear o download, o item apresenta erro. A extensão não resolve nem contorna verificações humanas. Não pode injectar código no visualizador PDF interno do Chrome; use a página HTML que contém as ligações.

Os PDFs são enviados de forma sequencial, com intervalo de 1 segundo. Fechar o separador interrompe o lote; um ficheiro já enviado pode terminar no servidor. Repetir o lote é seguro: ficheiros binariamente idênticos são identificados por SHA-256 por utilizador. A deduplicação cobre importações feitas por esta extensão; fontes antigas ou importadas manualmente sem hash não são comparadas. Ficheiros iguais com URLs diferentes preservam a primeira referência. PDFs com os mesmos textos mas bytes diferentes não são considerados iguais.

A origem é declarada pelo navegador, não autenticada de forma independente pelo servidor. Confirme o PDF e a referência antes de uso jurídico.
