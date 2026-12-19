# Especificação do MVP — Biblioteca Pessoal

Especificação consolidada e pronta para implementação do MVP do aplicativo pessoal de **Biblioteca**, desenhado sob medida para uso individual de uma leitora, em português (PT-BR), como Web App responsivo instalável (PWA).

- **Vocabulário canônico do domínio**: [`GLOSSARY.md`](../../GLOSSARY.md) — todo código, interface, esquema e documentação devem seguir exatamente os termos definidos lá.
- **Referências visuais (branches descartáveis de protótipo)**:
  - Direção visual (**Soft Modern** + anel circular): `prototype/direcao-visual-rosa` → `prototype/visual-direction/index.html`
  - Telas centrais (**Variante B — Abas & Ação Rápida** + selos *better posters* da Variante A): `prototype/telas-centrais-mvp` → `prototype/core-screens/index.html`
- **Pesquisas técnicas (branches descartáveis)**:
  - APIs de metadados PT-BR: `research/apis-metadados-livros-pt-br` → `docs/research/apis-metadados-livros-pt-br.md`
  - Motor de recomendações: `research/recomendacoes-pessoais-livros` → `docs/research/recomendacoes-pessoais-livros.md`

---

## 1. Visão geral, objetivos e escopo

### Objetivo do MVP
Entregar um PWA pessoal rápido, acolhedor e confiável para uma única leitora:
1. Catalogar **Livros** sem atrito (busca textual, leitor de código de barras pela câmera, cadastro manual e 1 toque a partir de **Recomendações**).
2. Acompanhar a leitura atual com atualização de **Progresso de leitura** e registro rápido de **Anotações** em segundos.
3. Consultar o **Acervo** e a **Lista de desejos** rapidamente (inclusive offline na livraria), organizando por **Prateleiras** e **Séries**.
4. Registrar **Avaliação**, **Favorito** e **Motivo de abandono** com privacidade total nos textos livres.
5. Descobrir obras novas na aba **Recomendações** com custo operacional zero ou mínimo.

### Fora de escopo no MVP
- Multi-usuário, cadastro público ou recursos sociais (seguidores, feed, clubes, compartilhamento público).
- Modo escuro (somente modo claro no MVP).
- Histórico separado de releituras.
- Gestão de empréstimos de **Livros** a terceiros.
- Metas e desafios anuais de leitura, badges ou gamificação.
- Importação em massa (Skoob, Goodreads ou planilhas).
- Fluxo de recuperação de senha via e-mail/SMTP na interface (redefinição emergencial via script CLI).
- Busca dentro do texto livre das **Anotações** e páginas dedicadas de **Autor** ou **Gênero**.
- Pedido de **Recomendações** por humor/clima, busca manual "parecido com um Livro" ou vitrine de **Recomendações** no **Início**.
- Reordenação manual (*drag-and-drop*) de **Livros** dentro de **Prateleiras**.

---

## 2. Modelo de domínio e regras de negócio

Consulte [`GLOSSARY.md`](../../GLOSSARY.md) para as definições canônicas de **Biblioteca**, **Acervo**, **Lista de desejos**, **Prateleira**, **Livro**, **Autor**, **Série**, **Gênero**, **Formato**, **Situação de posse**, **Estado de leitura**, **Progresso de leitura**, **Avaliação**, **Favorito**, **Motivo de abandono**, **Anotação** e **Recomendação**.

### 2.1 Livro e eixos independentes
- **Unicidade**: 1 registro de **Livro** por obra na **Biblioteca** (sem separação entre Obra e Exemplar/Edição).
- **Obrigatórios**: `título` e ao menos 1 **Autor**.
- **Opcionais**: **Formatos** (`Físico`, `E-book`, `Audiobook` — múltiplos simultâneos permitidos), **Gêneros** (lista base PT-BR + livres), **Série** (referência + posição de volume opcional/decimal, ex.: `0.5`, `1`, `1.5`), **Prateleiras** (`0..N`), `idioma`, `isbn`, `capa`, `total_paginas`, `editora`, `ano_publicacao`, `sinopse`, `media_externa` (pontuação + contagem oportunista do Google Books/Open Library).
- **Dois eixos estritamente independentes**:
  - **Situação de posse**: `no_acervo` (`No acervo`), `lista_de_desejos` (**Lista de desejos**), `nao_possuo` (`Não possuo`).
  - **Estado de leitura**: `nao_iniciado` (`Não iniciado`), `lendo` (`Lendo`), `pausado` (`Pausado`), `lido` (`Lido`), `abandonado` (`Abandonado`).
  - Alterar o **Estado de leitura** **nunca** altera automaticamente a **Situação de posse** (e vice-versa).

### 2.2 Progresso de leitura e datas
- **Datas**: `data_inicio` e `data_termino` opcionais, sempre editáveis/removíveis.
  - Transição para `Lendo`: sugere `data_inicio = hoje` (se vazia).
  - Transição para `Lido`: sugere `data_termino = hoje` (se vazia) e ajusta **Progresso de leitura** para `100%` (e `pagina_atual = total_paginas`, se conhecido).
- **Normalização de Progresso de leitura**:
  - Aceita entrada por `pagina_atual` (quando `total_paginas > 0`) ou percentual direto (`0–100%`).
  - Ao informar `pagina_atual`: `progresso_percentual = clamp(round(pagina_atual / total_paginas * 100), 0, 100)`.
  - Ao informar `progresso_percentual` diretamente: se `total_paginas > 0`, recalcula `pagina_atual = round(progresso_percentual / 100 * total_paginas)`; caso contrário, `pagina_atual = null`.
  - Ao atingir `100%` em `Lendo`, exibe atalho direto para marcar como `Lido` (abrindo o painel de fechamento opcional).

### 2.3 Avaliação, Favorito, Motivo de abandono e transições
- **Avaliação (`0..1` por Livro)**:
  - Permitida em `Lendo`, `Pausado`, `Lido` e `Abandonado` (indisponível em `Não iniciado`).
  - Estrelas de `0,5` a `5,0` em passos de `0,5` (10 níveis, opcional e removível) e/ou texto livre de impressão geral (avaliação parcial permitida: só estrelas ou só texto).
- **Favorito (coração)**:
  - Opcional e independente de estrelas; permitido apenas em `Lendo`, `Pausado` e `Lido` (indisponível em `Não iniciado` e `Abandonado`).
- **Motivo de abandono (`0..1` por Livro em `Abandonado`)**:
  - Seleção única opcional entre 6 chips: `nao_me_prendeu` (`Não me prendeu`), `escrita_ou_ritmo` (`Escrita ou ritmo`), `nao_e_meu_estilo` (`Não é meu estilo`), `gatilho_ou_tema_pesado` (`Gatilho ou tema pesado`), `momento_errado` (`Momento errado`), `outro` (`Outro`) + texto curto opcional.
- **Regras de preservação nas transições de Estado de leitura**:
  - `Qualquer → Lido`: abre painel leve de fechamento opcional (pulável em 1 toque com *"Agora não"*), reunindo estrelas, **Favorito**, impressão geral e `data_termino`.
  - `Qualquer → Abandonado`: preserva **Progresso de leitura**, remove **Favorito** (se ativo) e abre painel acolhedor pulável em 1 toque com os 6 chips de **Motivo de abandono** + estrelas opcionais.
  - `Lido → Lendo` (releitura informal): preserva **Avaliação**, **Favorito** e **Anotações** intactos; zera **Progresso de leitura** para `0%` (`pagina_atual = 0`/`null`) e sugere atualizar `data_inicio`.
  - `Abandonado → Lendo` (segunda chance): preserva **Anotações** e o **Progresso de leitura** onde parou; limpa o **Motivo de abandono** ativo.
  - `Qualquer → Não iniciado`: se houver **Avaliação** ou **Favorito**, exige confirmação simples antes de limpar ambos e zerar o progresso.

### 2.4 Anotações
- Permitidas em qualquer **Estado de leitura** ou **Situação de posse** (`0..N` por **Livro**).
- Campos: texto livre, tipo (`pensamento` padrão ou `citacao`), referência opcional de página ou percentual (pré-preenchida a partir do **Progresso de leitura** atual quando o **Livro** está em `Lendo`, editável/removível) e data automática.
- Ordenadas da mais recente para a mais antiga; filtro `Todas · Pensamentos · Citações` exibido quando houver ambos os tipos. Edição e exclusão livres.

### 2.5 Prateleiras, Séries e exclusão
- **Prateleira**: apenas `nome` único (case/accent-insensitive); começa sem prateleiras pré-criadas. Excluir uma **Prateleira** pede confirmação deixando explícito que os **Livros** permanecem na **Biblioteca**.
- **Série**: criada automaticamente ao vincular um **Livro** a uma **Série** nova (manualmente ou por sugestão da IA).
  - Armazena também **volumes conhecidos fora da Biblioteca** (não aparecem em `Todos`, **Acervo** ou **Lista de desejos**; exibidos apenas na tela da **Série** com ação **"+ Lista de desejos"** / **"+ Adicionar"** e opção de dispensar referência incorreta).
  - **Renomear Série**: atualiza todos os **Livros** vinculados; se o novo nome coincidir com outra **Série** existente (insensível a maiúsculas/acentos), unifica ambas automaticamente.
  - **Série órfã**: quando o último **Livro** de uma **Série** é excluído da **Biblioteca** ou desvinculado dela, a **Série** (junto com seus volumes conhecidos) é excluída automaticamente.
- **Exclusão de Livro**: disponível no menu `...` do cabeçalho da Ficha do Livro com diálogo de confirmação explícito informando remoção de **Avaliação**, **Anotações** e vínculos com **Prateleiras**; o backend remove também o blob da capa personalizada no Vercel Blob (se houver) e aplica a limpeza de **Série** órfã.

### 2.6 Privacidade e sinais do motor de Recomendações
- **Privacidade estrita**: apenas sinais estruturados são enviados ao LLM (`título`, **Autores**, **Gêneros**, estrelas, **Favorito**, **Estado de leitura**, **Motivo de abandono**, `idioma`). Textos livres (**Anotações**, impressão geral da **Avaliação**), nomes de **Prateleiras** e **média externa** **nunca** são enviados ao LLM nem contam como sinal de gosto.
- **4 faixas de sinal**:
  - **Positivo máximo (âncora)**: **Favoritos** e **Livros** com `4,5★ – 5,0★`.
  - **Positivo**: `3,5★ – 4,0★` + `Lido` sem estrelas (sinal positivo leve).
  - **Neutro / morno**: `2,5★ – 3,0★` + `Abandonado` com `momento_errado`, `outro` ou sem motivo.
  - **Negativo**: `0,5★ – 2,0★` + `Abandonado` com `nao_me_prendeu`, `escrita_ou_ritmo`, `nao_e_meu_estilo` ou `gatilho_ou_tema_pesado` (os dois últimos com peso negativo mais forte).
- **Exclusões**: nenhum **Livro** já na **Biblioteca** (qualquer posse/estado) nem títulos na lista silenciosa de descartados (`dismissed_recommendations`) podem ser recomendados.
- **Idioma**: prioriza edições em português por padrão; inclui outro idioma apenas se houver **Livros** `Lido` naquele idioma.
- **Início a frio**: exige no mínimo **3 Livros** com sinal (`Lido`, `Lendo`, **Favorito** ou avaliado) para gerar **Recomendações**. Faixas **"Porque você leu [Livro X]"** (até 2 faixas de 3–4 itens) aparecem a partir de 1 **Livro** `Lido` com sinal positivo, variando âncoras entre gerações.

---

## 3. Direção visual e sistema de design

Visual **Soft Modern** (somente modo claro, mobile-first, sem clichês de interface de IA como kickers em caixa alta espaçada ou ícones `✨`), combinado com o **anel circular de progresso**, a **Variante B (Abas & Ação Rápida)** e os **selos *better posters* da Variante A**.

### 3.1 Tokens de design (CSS / Tailwind)
```css
:root {
  /* Superfícies */
  --bg: #FAF4F6;
  --surface: #FFFFFF;
  --soft: #F3E5EA;
  --soft-hover: #ECD7DF;
  --border: rgba(130, 74, 92, 0.10);
  --border-strong: rgba(130, 74, 92, 0.18);

  /* Texto */
  --ink: #1D1619;
  --ink-2: #43343A;
  --muted: #76646B;
  --muted-soft: #99878E;

  /* Acento e semântica */
  --accent: #C04F6D;
  --accent-dark: #A03B56;
  --accent-tint: #FBECEF;
  --star: #C9822B;
  --star-bg: #FCF4E7;
  --acervo-fg: #2B6E54;
  --acervo-bg: #EBF5F0;
  --desejos-fg: #AE3F5D;
  --desejos-bg: #FBEBF0;
  --naopossuo-fg: #6A5A61;
  --naopossuo-bg: #EFE9EC;
  --danger: #B4374C;

  /* Tipografia */
  --display: 'Plus Jakarta Sans', -apple-system, sans-serif;
  --body: 'Inter', -apple-system, sans-serif;

  /* Elevação e raios */
  --shadow-card: 0 6px 24px rgba(96, 44, 64, 0.06), 0 1px 2px rgba(96, 44, 64, 0.04);
  --shadow-sm: 0 2px 8px rgba(96, 44, 64, 0.05);
  --shadow-cover: 0 8px 20px rgba(34, 20, 26, 0.13);
  --radius-cover: 11px;
}
```

### 3.2 Padrões visuais obrigatórios
- **Navegação**:
  - **Celular**: dock inferior flutuante em vidro fosco (`Início`, `Biblioteca`, `Recomendações`, expandindo o rótulo do item ativo) ao lado do botão circular global **`+`** em `--accent`.
  - **Desktop**: barra lateral branca limpa com os 3 destinos, botão `+ Adicionar Livro` e link discreto para **Configurações** no rodapé.
- **Capa tipográfica de fallback**: degradê blush suave (`#F3DCE4` → `#E7C1CE`), traço vertical/editorial de destaque em `--accent` e título + **Autor** limpos em `--display` / `--body` (nunca buracos cinzas).
- **Selos sobre a capa (*better posters* na grade)**:
  - Grade de capas: 3 colunas no celular, 4–6 no desktop; abaixo da capa apenas título e **Autor** discretos (sem chips de **Formato** ou **Gênero**).
  - Sobre a capa: pílulas translúcidas em vidro fosco claro no topo (coração de **Favorito** à esquerda; pontuação `★` da leitora à direita; quando sem **Avaliação** dela e fora de `Lendo`, selo secundário bem discreto de **média externa** visualmente distinto) e barra fina de **Progresso de leitura** na base quando `Lendo`.
- **Ícones semânticos**:
  - **Formatos**: ícones puros (livro para `Físico`, e-reader/tablet para `E-book`, fone de ouvido para `Audiobook`).
  - **Situação de posse**: ícone semântico distinto + rótulo curto visível na busca rápida do **Início** (zero ambiguidade na livraria) e versão compacta (ícone + tooltip no desktop) na **lista compacta** da **Biblioteca**.
- **Tom de voz**: calmo, acolhedor e discreto em PT-BR; caloroso nos marcos (concluir um **Livro**), silencioso no uso cotidiano.

---

## 4. Mapa de telas, rotas e fluxos

### 4.1 Rotas do Frontend (SPA)
| Rota | Tela | Descrição resumida |
| :--- | :--- | :--- |
| `/login` | Acesso privado | E-mail + senha (sem link de cadastro ou "esqueci a senha"). |
| `/` | **Início** | Saudação com nome da leitora + ícone discreto de configurações (mobile); busca rápida inline ("na livraria"); destaque/carrossel de `Lendo` com anel circular + ações **Atualizar progresso** e **Anotar**; atalhos para **Acervo**, **Lista de desejos** e **Prateleiras**; faixa horizontal de adicionados recentemente. |
| `/biblioteca` | **Biblioteca** | 5 recortes no topo (`Todos`, **Acervo**, **Lista de desejos**, **Prateleiras**, **Séries**), busca instantânea (título/**Autor**/**Série**/ISBN, sem acento/case), botão rápido **Favoritos**, 7 filtros combinados (`OU` intra / `E` inter — *bottom sheet* no celular, barra limpa no desktop), 5 ordenações explícitas e alternador **Grade / Lista compacta**. Preserva estado e rolagem ao abrir e voltar de uma ficha. |
| `/biblioteca/prateleiras/:id` | **Prateleira** | Cabeçalho com nome + contagem + menu `...` (Renomear / Excluir), botão **"Gerenciar livros"** (modal/sheet com busca + checkboxes em lote), busca rápida, 5 ordenações e alternador Grade/Lista. |
| `/biblioteca/series/:id` | **Série** | Resumo de posse/leitura no topo, menu `...` (Renomear série / Atualizar volumes da série), lista ordenada por volume (sem número ao final) distinguindo **Livros** da **Biblioteca** dos volumes conhecidos fora dela (com **"+ Lista de desejos"**, **"+ Adicionar"** e dispensar referência). |
| `/livros/:id` | **Ficha do Livro** | **Variante B**: cabeçalho horizontal compacto (capa + título + **Autor** + link de **Série** + pílulas de posse/estado + coração **Favorito** + menu `...` com *Trocar capa*, *Identificar série*, *Buscar dados nas bases* e *Excluir livro*), faixa de ações rápidas (**Progresso**, **Avaliar**, **Anotar**) e 3 abas: `Resumo & Avaliação`, `Anotações (N)` e `Detalhes`. |
| `/adicionar` | **Adicionar Livro (`+`)** | Tela única com busca (PT-BR padrão + alternador "Todos os idiomas"), botão de câmera (scanner EAN-13) e link **"Cadastrar manualmente"**. Resultados exibem selo se já estiverem na **Biblioteca**. Escolher resultado ou escanear leva à **confirmação enxuta** (posse contextual, `Não iniciado`, **Formatos**, sugestão de **Série** em segundo plano com selo *"Sugerido"*, bloco expansível *"Mais detalhes"*, ação *"Trocar capa"* e botão secundário **"Salvar e escanear próximo"** quando veio da câmera). |
| `/recomendacoes` | **Recomendações** | Bloco **"Para você"** (5–6 itens) + até 2 faixas **"Porque você leu [Livro X]"** (3–4 itens cada) + botão **"Gerar novas recomendações"** (com aviso discreto após novas leituras/avaliações). Cada cartão exibe capa (ou tipográfica), título, **Autor**, **média externa** discreta (quando disponível), justificativa em PT-BR, sinopse expansível e 3 ações: **"Quero ler"** (1 toque → **Lista de desejos**, atualizando cartão para estado salvo), **"Já li"** (abre confirmação enxuta `Lido` + `Não possuo` com **Avaliação**/**Favorito**) e **"Não tenho interesse"** (remove cartão e grava na exclusão silenciosa). |
| `/configuracoes` | **Configurações** | 4 blocos enxutos: (1) **Nome da leitora** editável (saudação do **Início**), (2) **Alterar senha**, (3) **Exportar Biblioteca (JSON)** e (4) **Sair da conta**. |

### 4.2 Estados vazios e filtros da Biblioteca
- **Primeiro uso (Biblioteca vazia)**: boas-vindas curtas no **Início** com CTA principal para adicionar o primeiro **Livro** (sem tour longo).
- **Entre leituras (0 Livros em `Lendo`)**: convite leve (*"Qual será o próximo Livro?"*) com atalhos para `Não iniciado` no **Acervo**, **Lista de desejos** e **Recomendações**.
- **Busca sem resultado na Biblioteca**: mensagem calma + **"Limpar filtros"** + atalho *"Buscar em toda a Biblioteca"* (se em recorte específico) + *"Adicionar '[termo]' à Biblioteca"* (abrindo `/adicionar` pré-preenchido).
- **7 dimensões de filtro**: **Situação de posse** *(apenas em `Todos`)*, **Estado de leitura**, **Gênero**, **Formato**, **Prateleira**, **Favoritos** *(atalho de 1 toque)* e **Avaliação** (`Com avaliação`, `Sem avaliação`, `4★ ou mais`).
- **5 ordenações explícitas**: `Adicionados recentemente` *(padrão)*, `Lidos recentemente` (`data_termino` desc), `Melhor avaliados` (estrelas da leitora desc), `Título (A–Z)` e `Autor (A–Z)` (pelo primeiro **Autor**).

### 4.3 Lista base de Gêneros (PT-BR)
Lista pré-selecionável em 1 toque (a leitora pode adicionar **Gêneros** personalizados livremente), agrupada em **Ficção** e **Não-ficção**; o backend associa os gêneros vindos do Hardcover (`cached_tags.Genre`, ordenados por `count`) e dos provedores de fallback (BrasilAPI, Google Books e Open Library) para esta base:
- **Ficção (16)**: `Romance`, `Fantasia`, `Ficção científica`, `Aventura`, `Suspense e Mistério`, `Terror`, `Ficção histórica`, `Ficção literária`, `Clássico`, `Humor`, `Jovem adulto (YA)`, `Infanto Juvenil`, `LGBTQ+`, `Contos e Crônicas`, `Poesia`, `Quadrinhos e Mangás`.
- **Não-ficção (13)**: `Não-ficção`, `Biografia e Memórias`, `História`, `True Crime`, `Ciência`, `Filosofia`, `Política e Sociedade`, `Psicologia`, `Autoajuda`, `Negócios e Finanças`, `Tecnologia`, `Religião e Espiritualidade`, `Artes e Cultura`.

---

## 5. Arquitetura, stack e contratos da API

### 5.1 Stack (monorepo único na Vercel Hobby)
- **Frontend PWA**: React + Vite + TypeScript + Tailwind CSS + `vite-plugin-pwa` (Workbox).
- **API**: Hono (rotas `/api/*` com validação Zod) em Vercel Serverless Function (Fluid Compute, até 300s).
- **Banco de dados**: Neon Postgres Serverless (Free, 1 GB) + Drizzle ORM (`@neondatabase/serverless`).
- **Armazenamento de capas personalizadas**: Vercel Blob (Hobby Free, 1 GB / 10 GB transferência/mês). Compressão no navegador via Canvas (WebP/JPEG, largura máx. `600px`, alvo `50–80 KB`) antes do upload.
- **Autenticação**: Better Auth (`emailAndPassword`) no mesmo banco Neon, sem tela pública de cadastro, travado no servidor via `databaseHooks.user.create.before` validando `ALLOWED_EMAIL`. Cookie `HttpOnly` de longa duração (90 dias com renovação deslizante). Todas as rotas `/api/*` (exceto `/api/auth/*`) exigem sessão válida.
- **Leitor de código de barras**: `barcode-detector` (`zxing-wasm`) em Web Worker, restrito ao formato `ean_13`, câmera traseira (`facingMode: 'environment'`) com foco contínuo.
- **Provedor de IA**: **Gemini 2.5 Flash-Lite (Free Tier)** atrás de interface plugável `LlmProvider` (permitindo troca para Gemini Paid, Groq Free ou OpenAI via env sem alterar fluxos).

### 5.2 Variáveis de ambiente e scripts CLI
| Variável | Onde vive | Uso |
| :--- | :--- | :--- |
| `DATABASE_URL` | Servidor (Vercel) | Conexão Neon Postgres |
| `BETTER_AUTH_SECRET` | Servidor (Vercel) | Assinatura de sessões |
| `BETTER_AUTH_URL` | Servidor (Vercel) | URL canônica do app |
| `ALLOWED_EMAIL` | Servidor (Vercel) | Único e-mail autorizado a criar/manter conta |
| `GOOGLE_BOOKS_API_KEY` | Servidor (Vercel) | Busca de metadados, capas e pós-validação |
| `GEMINI_API_KEY` | Servidor (Vercel) | Recomendações e detecção de Séries |
| `BLOB_READ_WRITE_TOKEN` | Servidor (Vercel) | Upload e remoção de capas personalizadas no Vercel Blob |
| `VITE_APP_NAME` | Build Frontend | Nome exibido no manifesto PWA (ex.: *"Biblioteca da [Nome]"*) |
| `VITE_APP_SHORT_NAME` | Build Frontend | Nome curto do ícone na tela inicial do celular |

**Scripts CLI (executados localmente contra o Neon)**:
- `pnpm cli:seed-user` — cria a conta única da leitora respeitando `ALLOWED_EMAIL` (idempotente).
- `pnpm cli:reset-password` — redefine a senha da conta única sem necessidade de SMTP.

### 5.3 Rotas da API (Hono)
Todas as rotas abaixo (exceto `/api/auth/*`) passam pelo middleware de sessão do Better Auth.

| Grupo | Endpoint | Descrição |
| :--- | :--- | :--- |
| **Auth** | `ALL /api/auth/*` | Handler nativo do Better Auth (login, logout, sessão, troca de senha). |
| **Conta** | `PATCH /api/account/profile` | Atualiza `user.name` (nome da leitora usado na saudação). |
| **Sincronização** | `GET /api/bootstrap` | Payload completo da **Biblioteca** (`books`, `notes`, `shelves`, `bookShelves`, `series`, `seriesKnownVolumes`, `recommendationsCache`, `dismissedRecommendations`, `profile`) para reidratação inicial do IndexedDB. |
| **Livros** | `POST /api/books` · `PATCH /api/books/:id` · `DELETE /api/books/:id` | CRUD de **Livro** (inclui **Avaliação**, **Favorito**, **Progresso de leitura**, **Motivo de abandono**, vínculo de **Série** e **Prateleiras**). `DELETE` limpa blob próprio e **Série** órfã. Aceita UUID gerado no cliente para suportar *outbox* offline idempotente. |
| **Anotações** | `POST /api/books/:bookId/notes` · `PATCH /api/notes/:id` · `DELETE /api/notes/:id` | CRUD de **Anotação** (UUID gerado no cliente). |
| **Prateleiras** | `POST /api/shelves` · `PATCH /api/shelves/:id` · `DELETE /api/shelves/:id` · `PUT /api/shelves/:id/books` | CRUD de **Prateleira** e gestão em lote de **Livros**. |
| **Séries** | `PATCH /api/series/:id` · `POST /api/series/detect` · `POST /api/series/:id/refresh` · `DELETE /api/series/:id/known-volumes/:volId` | Renomear/unificar **Série**, detectar **Série** em segundo plano via Gemini (recebe apenas título, **Autores** e idioma), atualizar volumes conhecidos (validados oportunisticamente) e dispensar volume incorreto. |
| **Catalogação externa** | `GET /api/books/search?q=&lang=pt\|all` · `GET /api/books/isbn/:isbn` · `GET /api/books/covers?q=` | Cascata **Google Books** → **BrasilAPI (`?providers=cbl`, para ISBNs `97885`/`97865`)** → **Open Library**, com normalização de **Gêneros** em PT-BR e captura oportunista de **média externa**. |
| **Capas** | `POST /api/covers/upload` · `DELETE /api/covers/:bookId` | Recebe imagem já comprimida (`multipart/form-data`, máx. 300 KB), salva no Vercel Blob, atualiza `books.coverUrl` / `books.coverSource = 'upload'` e remove o blob anterior se existir. |
| **Recomendações** | `POST /api/recommendations/generate` · `POST /api/recommendations/dismiss` · `PATCH /api/recommendations/items/:id` | Gera nova leva em 1 chamada JSON estruturada ao Gemini (~18–20 candidatos), pós-valida `título + Autor` contra Google Books / Open Library, enriquece capa/sinopse/média externa e salva em `recommendations_cache`; descarta obra em `dismissed_recommendations`; marca cartão salvo após "Quero ler" / "Já li". |
| **Exportação** | `GET /api/export` | Retorna JSON versionado (`schemaVersion: 1`) contendo toda a **Biblioteca** (`books`, `notes`, `shelves`, `bookShelves`, `series`, `seriesKnownVolumes`, `dismissedRecommendations`). |

---

## 6. Modelo de dados (Neon Postgres + Drizzle)

Além das tabelas gerenciadas pelo Better Auth (`user`, `session`, `account`, `verification`), o domínio usa **8 tabelas enxutas**. Todos os IDs de domínio são `uuid` (geráveis no cliente para suporte offline idempotente) e possuem `updated_at` para resolução *last-write-wins*.

### 6.1 Tabelas principais
- **`series`**:
  - `id` (uuid PK), `name` (text NOT NULL), `normalized_name` (text UNIQUE NOT NULL — minúsculas sem acento, para deduplicação/fusão), `created_at`, `updated_at`.
- **`series_known_volumes`**:
  - `id` (uuid PK), `series_id` (uuid FK → `series.id` ON DELETE CASCADE), `title` (text NOT NULL), `authors` (text[] NOT NULL), `volume_number` (numeric(6,2) nullable), `isbn` (text nullable), `cover_url` (text nullable), `external_rating` (numeric(3,2) nullable), `external_ratings_count` (integer nullable), `dismissed` (boolean NOT NULL DEFAULT false), `created_at`, `updated_at`.
- **`books`**:
  - Identificação: `id` (uuid PK), `title` (text NOT NULL), `authors` (text[] NOT NULL — `>= 1`), `isbn` (text nullable, índice não-único para detecção rápida de duplicatas), `language` (text nullable, ex.: `'pt'`, `'en'`), `publisher` (text nullable), `published_year` (smallint nullable), `total_pages` (integer nullable), `synopsis` (text nullable).
  - Classificação e Série: `formats` (text[] NOT NULL DEFAULT `'{}'` — valores: `'fisico'`, `'ebook'`, `'audiobook'`), `genres` (text[] NOT NULL DEFAULT `'{}'`), `series_id` (uuid FK → `series.id` ON DELETE SET NULL nullable), `series_volume` (numeric(6,2) nullable).
  - Capa e média externa: `cover_url` (text nullable), `cover_source` (text NOT NULL DEFAULT `'typographic'` — `'external' | 'upload' | 'typographic'`), `external_rating` (numeric(3,2) nullable), `external_ratings_count` (integer nullable).
  - Posse e leitura: `ownership_status` (text NOT NULL — `'no_acervo' | 'lista_de_desejos' | 'nao_possuo'`), `reading_status` (text NOT NULL DEFAULT `'nao_iniciado'` — `'nao_iniciado' | 'lendo' | 'pausado' | 'lido' | 'abandonado'`), `current_page` (integer nullable), `progress_percent` (smallint NOT NULL DEFAULT `0`, check `0..100`), `started_at` (date nullable), `finished_at` (date nullable).
  - Avaliação, Favorito e Abandono (`0..1`): `rating_half_stars` (smallint nullable, check `1..10` representando `0,5..5,0`), `impression_text` (text nullable), `is_favorite` (boolean NOT NULL DEFAULT false), `abandonment_reason` (text nullable — um dos 6 códigos canônicos), `abandonment_note` (text nullable).
  - Auditoria: `created_at` (timestamptz NOT NULL), `updated_at` (timestamptz NOT NULL).
- **`notes`** (**Anotações**):
  - `id` (uuid PK), `book_id` (uuid FK → `books.id` ON DELETE CASCADE NOT NULL), `type` (text NOT NULL DEFAULT `'pensamento'` — `'pensamento' | 'citacao'`), `content` (text NOT NULL), `progress_ref_page` (integer nullable), `progress_ref_percent` (smallint nullable), `created_at`, `updated_at`.
- **`shelves`** (**Prateleiras**):
  - `id` (uuid PK), `name` (text NOT NULL), `normalized_name` (text UNIQUE NOT NULL), `created_at`, `updated_at`.
- **`book_shelves`** (M:N **Livro** ↔ **Prateleira**):
  - `book_id` (uuid FK → `books.id` ON DELETE CASCADE), `shelf_id` (uuid FK → `shelves.id` ON DELETE CASCADE), `added_at` (timestamptz NOT NULL), PK composta `(book_id, shelf_id)`.
- **`recommendations_cache`**:
  - `id` (uuid PK — singleton ou última leva ativa), `generated_at` (timestamptz NOT NULL), `payload` (jsonb NOT NULL — estrutura `{ forYou: RecommendationItem[], becauseYouRead: { anchorBookId, anchorTitle, items: RecommendationItem[] }[] }`, onde cada item guarda `id`, `title`, `authors`, `reasonPtBr`, `synopsis`, `isbn`, `coverUrl`, `externalRating`, `externalRatingsCount`, `status: 'active' | 'saved_wishlist' | 'saved_read'`, `savedBookId?`), `library_snapshot_count` (integer NOT NULL — para exibir o aviso discreto de atualização após novos livros concluídos/avaliados).
- **`dismissed_recommendations`**:
  - `id` (uuid PK), `normalized_key` (text UNIQUE NOT NULL — título + primeiro autor normalizados), `title` (text NOT NULL), `authors` (text[] NOT NULL), `isbn` (text nullable), `dismissed_at` (timestamptz NOT NULL).

---

## 7. Estratégia offline-first e PWA

- **Espelho local (IndexedDB)**: na abertura do app, exibe imediatamente os dados em cache do IndexedDB e dispara reidratação silenciosa via `GET /api/bootstrap` quando online.
- **Fila de escrita (*outbox* uniforme)**:
  - Toda mutação local da **Biblioteca** (criar/editar/excluir **Livro**, **Progresso de leitura**, **Avaliação**, **Favorito**, **Anotação**, **Prateleira** e vínculos) aplica **atualização otimista imediata** no IndexedDB e enfileira a operação no *outbox* com `clientUpdatedAt`.
  - Ao reconectar (ou imediatamente quando online), o *outbox* drena em ordem FIFO contra o Hono com política simples *last-write-wins* (`updated_at`) e UUIDs gerados no cliente (garantindo idempotência).
- **Recursos estritamente online** (exibem aviso claro e calmo quando sem conexão): busca externa de **Livros**, consulta de ISBN do scanner (oferece *"Cadastrar manualmente"* já com o ISBN e `Físico` pré-preenchidos), busca/upload de capa (mantém capa tipográfica no offline), geração de **Recomendações** (mantém a última leva em cache visível), detecção/atualização de **Série** via IA e exportação JSON do servidor.
- **Cache de capas e assets (Workbox / `vite-plugin-pwa`)**:
  - App shell em `Precache`.
  - Capas externas (`books.googleusercontent.com`, `covers.openlibrary.org`) e blobs (`*.public.blob.vercel-storage.com`) em estratégia `CacheFirst` com expiração (ex.: 90 dias, até 500 entradas) para folhear a **Biblioteca** offline sem gastar transferência do Vercel Blob.

---

## 8. Critérios de aceite do MVP

1. **Acesso privado**: somente o e-mail configurado em `ALLOWED_EMAIL` consegue autenticar; não existe rota/tela pública de cadastro; qualquer chamada a `/api/*` sem cookie válido retorna `401`.
2. **Entrada completa de Livros**:
   - Busca por título/**Autor**/ISBN consulta Google Books → BrasilAPI (`?providers=cbl`) → Open Library no servidor, respeita alternador PT-BR/Todos idiomas e sinaliza **Livros** já presentes na **Biblioteca**.
   - Scanner de câmera lê EAN-13 no iOS Safari PWA e Android Chrome, pré-seleciona `No acervo` + `Físico` e oferece **"Salvar e escanear próximo"**.
   - Cadastro manual funciona inclusive offline exigindo apenas título e 1 **Autor**; **"Trocar capa"** suporta grade externa, upload comprimido no Vercel Blob (apagando blob antigo) e capa tipográfica.
3. **Leitura, Avaliação e Anotações**:
   - **Início** exibe `Lendo` com anel circular e permite atualizar **Progresso de leitura** e criar **Anotação** sem abrir a ficha; busca rápida inline destaca **Situação de posse** (ícone + rótulo) e **Formatos** (ícones).
   - Todas as transições de **Estado de leitura** respeitam as regras de preservação (`Lido` abre fechamento pulável; `Abandonado` abre 6 chips preservando progresso; `Lido → Lendo` zera progresso mantendo **Avaliação**/**Favorito**/**Anotações**; volta para `Não iniciado` pede confirmação se houver **Avaliação**/**Favorito**).
   - **Avaliação** (`0,5–5,0` e/ou impressão geral) e **Favorito** são independentes; textos livres nunca são enviados a APIs externas.
4. **Biblioteca, Prateleiras e Séries**:
   - 5 recortes, busca instantânea sem acento/case, 7 filtros (`OU` intra / `E` inter), 5 ordenações, grade com selos *better posters* e lista compacta; contexto e rolagem preservados ao voltar da ficha.
   - **Prateleiras** criáveis/renomeáveis/excluíveis com gestão em lote (**"Gerenciar livros"**).
   - **Séries** detectadas em segundo plano via Gemini (sem bloquear cadastro), exibindo **Livros** da **Biblioteca** junto a volumes faltantes (com `+ Lista de desejos`), suportando renomeação/unificação e remoção automática de **Série** órfã.
5. **Recomendações**:
   - Respeita mínimo de 3 **Livros** com sinal; gera **"Para você"** (5–6) + até 2 faixas **"Porque você leu [Livro X]"** (3–4) em 1 chamada estruturada + pós-validação; exibe **média externa** quando disponível; ações **"Quero ler"**, **"Já li"** e **"Não tenho interesse"** funcionam sem repetir obras já na **Biblioteca** ou descartadas.
6. **Offline, Configurações e Backup**:
   - Abrir o PWA sem internet exibe toda a **Biblioteca** e a última leva de **Recomendações**, permite criar/editar/excluir **Livros**, **Progresso de leitura**, **Avaliação**, **Anotações** e **Prateleiras** no *outbox* e sincroniza ao reconectar.
   - `/configuracoes` permite editar nome da leitora, alterar senha, baixar **Exportar Biblioteca (JSON)** completo e sair da conta.

---

## 9. Plano de entrega (5 marcos verticais)

Cada marco é deployável de ponta a ponta na Vercel e validável diretamente no celular da leitora:

1. **Marco 1 — Fundação, Autenticação e App Shell**
   - Setup do monorepo (Vite + React + TypeScript + Tailwind + `vite-plugin-pwa` + Hono/Vercel + Drizzle/Neon).
   - Better Auth com `emailAndPassword`, trava `ALLOWED_EMAIL`, sessão 90 dias, scripts `cli:seed-user` e `cli:reset-password`.
   - Tokens visuais **Soft Modern**, navegação responsiva (dock móvel + `+` / barra lateral desktop), `/login` e `/configuracoes` (nome da leitora, troca de senha, sair).
2. **Marco 2 — Cadastro Manual, Biblioteca e Ficha do Livro**
   - Esquema Drizzle (`books`, `notes`, `shelves`, `book_shelves`) e rotas CRUD.
   - **Início** (carrossel `Lendo` com anel circular, ações rápidas de progresso e **Anotação**, busca rápida inline, adicionados recentemente, estados vazios).
   - **Biblioteca** (recortes `Todos`, **Acervo**, **Lista de desejos**, **Prateleiras**; busca instantânea; 7 filtros; 5 ordenações; grade com selos *better posters* + lista compacta; preservação de contexto).
   - **Ficha do Livro** (Variante B com abas), **Avaliação**, **Favorito**, **Anotações**, painéis de fechamento/`Abandonado`, exclusão de **Livro** e gestão de **Prateleiras** (incluindo *"Gerenciar livros"*).
3. **Marco 3 — Catalogação Inteligente, Scanner e Capas**
   - Rotas Hono de busca (`Google Books` → `BrasilAPI ?providers=cbl` → `Open Library`), normalização de **Gêneros** em PT-BR e captura oportunista de **média externa**.
   - Tela `+` com alternador de idioma, selo de duplicata, confirmação enxuta e enriquecimento posterior (*"Buscar dados nas bases"*).
   - Scanner `barcode-detector` (`zxing-wasm`, `ean_13` em Web Worker) com *"Salvar e escanear próximo"*.
   - **"Trocar capa"** (grade externa, compressão Canvas + upload/limpeza no Vercel Blob, capa tipográfica de fallback).
4. **Marco 4 — Séries e Motor de Recomendações**
   - Tabelas `series`, `series_known_volumes`, `recommendations_cache` e `dismissed_recommendations`, mais interface `LlmProvider` com implementação **Gemini 2.5 Flash-Lite**.
   - Detecção de **Série** em segundo plano no cadastro (*"Sugerido"*) + botão *"Identificar série"*, recorte **Séries** e tela da **Série** (volumes faltantes, renomear/unificar, limpeza de órfãs).
   - Aba **Recomendações** completa (*"Para você"* + *"Porque você leu..."*, pós-validação, média externa, ações *"Quero ler"*, *"Já li"* e *"Não tenho interesse"*, tratamento de início a frio e falhas/cota).
5. **Marco 5 — Offline-First, Exportação e Polimento PWA**
   - Reidratação `/api/bootstrap` → IndexedDB + *outbox* uniforme *last-write-wins* com indicador discreto de sincronização/offline.
   - Workbox `CacheFirst` para capas externas/Blob, manifesto PWA configurável (`VITE_APP_NAME` / `VITE_APP_SHORT_NAME`) e ícones instaláveis.
   - Botão **"Exportar Biblioteca (JSON)"** (`/api/export`), revisão final de estados vazios, acessibilidade básica e validação em iOS Safari PWA + Android Chrome.
