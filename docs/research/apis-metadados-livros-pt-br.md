# Pesquisa: APIs de metadados de livros com cobertura em português/BR

- **Ticket:** [#3](https://github.com/gustavomrb/my-library/issues/3) (Mapa [#1](https://github.com/gustavomrb/my-library/issues/1))
- **Data da investigação:** 2026-12-11
- **Pergunta:** Quais APIs ou bases públicas de metadados de livros oferecem melhor cobertura para livros publicados no Brasil/em português (título, autor, capa, ISBN, sinopse, páginas, gênero), quais são seus limites gratuitos, termos de uso e viabilidade para uso em um PWA pessoal?

---

## Resumo executivo e recomendação prática

Nenhuma API gratuita isolada entrega 100% de cobertura, capas e metadados completos em português/BR. A estratégia mais viável para um **PWA pessoal** (inclusive 100% client-side, com CORS confirmado em todas as camadas) é uma **arquitetura em cascata com mesclagem (enriquecimento) de campos**:

1. **Busca por título/autor (pesquisa textual):**
   - **Primária:** **Google Books API** (com API Key própria do Google Cloud Console restrita por *HTTP Referrer*, filtrando/priorizando `langRestrict=pt`).
   - **Fallback:** **Open Library Search API** (`openlibrary.org/search.json`), gratuita e sem chave.
2. **Busca por ISBN (scanner de código de barras ou digitação):**
   - **Primária (ISBNs brasileiros `978-85` / `978-65`):** **Google Books API** + **BrasilAPI (`/api/isbn/v1/{isbn}?providers=cbl`)** em paralelo (ou BrasilAPI como fallback quando o Google Books não encontrar o ISBN).
     - *Por que combinar?* A **CBL** (via BrasilAPI) tem a cobertura mais abrangente de registros brasileiros porque é a Agência Brasileira do ISBN, mas **nunca retorna URL de capa** (`cover_url: null`) e às vezes omite páginas/autores em registros mais antigos. O **Google Books** traz capas, sinopses e categorias quando o livro está indexado.
   - **Fallback final (metadados e capas):** **Open Library Books API** (`/api/books` + `/isbn/{isbn}.json`) e **Open Library Covers API** (`covers.openlibrary.org/b/isbn/{isbn}-L.jpg`), seguidos por **edição/preenchimento manual** pelo usuário.
3. **Armazenamento local (cache no PWA):**
   - Persistir os metadados buscados no banco local do PWA (ex.: IndexedDB) ao salvar o livro na biblioteca, evitando consultas repetidas às APIs (respeitando limites de cota do Google Books e da Open Library Covers API).

> **Descartadas para o MVP:** **Mercado Editorial** (API v1.2 pública foi descontinuada em 31/12/2025 com `HTTP 410 Gone`; migrou para **Bookinfo Metadados v1.5**, B2B com cadastro corporativo aprovado), **ISBNdb** (paga, sem tier gratuito permanente), **Hardcover** (token não deve ser exposto em browser/client-side e proíbe cache longo >1h sem permissão escrita), **Goodreads** (descontinuada em 2020) e **Skoob** (sem API pública oficial).

---

## Comparativo geral das APIs avaliadas

| API / Base | Cobertura PT-BR | Busca por ISBN | Busca por Título/Autor | Capa | Sinopse | Páginas | Gênero / Categorias | Autenticação | Custo / Limite gratuito | CORS (PWA client-side) | Viabilidade no MVP |
| :--- | :---: | :---: | :---: | :---: | :---: | :---: | :---: | :--- | :--- | :---: | :---: |
| **Google Books API** | **Alta** | Sim | Sim | Sim (`http://` → trocar p/ `https://`) | Sim | Sim | Sim (`categories`) | API Key (Google Cloud) | Gratuito (~1.000 req/dia padrão; ajustável no Console) | **Sim** (reflete `Origin`) | **Recomendada (Primária)** |
| **BrasilAPI (`/api/isbn/v1`)** | **Muito alta** (via `cbl`) | Sim | **Não** | **Não** na CBL (`null`); Sim na OL | Sim (parcial) | Sim (parcial) | Sim (`subjects` / palavras-chave) | Nenhuma | Gratuito (open source / comunitário) | **Sim** (`*`) | **Recomendada (Complemento / Fallback ISBN BR)** |
| **Open Library API** | **Moderada** | Sim | Sim | Sim (Covers API) | Parcial (muito em EN) | Sim | Sim (`subjects`, muito em EN) | Nenhuma | Gratuito; Covers por ISBN: **100 req / 5 min / IP** | **Sim** (`*` / reflete `Origin`) | **Recomendada (Fallback)** |
| **CBL (direto)** | **Muito alta** | Apenas web | Apenas web | Não | Sim (parcial) | Sim (parcial) | Sim | Sem API pública oficial | N/A (apenas consulta web) | N/A | **Usar apenas via BrasilAPI** |
| **Bookinfo Metadados (ex-Mercado Editorial)** | **Muito alta** | Sim (v1.5) | Sim (v1.5) | Sim | Sim | Sim | Sim (BISAC) | Conta corporativa aprovada + API Key | B2B (sujeito a aprovação/termos) | Não verificado (B2B) | **Inviável para PWA pessoal simples** |
| **Hardcover API (GraphQL)** | **Baixa/Moderada** (foco EN) | Sim | Sim | Sim | Sim | Sim | Sim | Personal Access Token (Bearer) | 5.000 req/dia, 60 req/min (beta) | Requer segredo server-side | **Inviável client-side / cache restrito** |
| **ISBNdb** | **Moderada** | Sim | Sim | Sim | Sim | Sim | Sim | API Key | **Pago** (trial 7 dias; ~US$ 14,99/mês+) | N/A | **Descartada (paga)** |
| **Goodreads** | — | — | — | — | — | — | — | Descontinuada | Descontinuada (dez/2020) | N/A | **Descartada** |
| **Skoob** | Alta (site) | — | — | — | — | — | — | **Sem API pública oficial** | N/A | N/A | **Descartada** |

---

## Análise detalhada por fonte

### 1. Google Books API (v1)

- **Documentação oficial:** [Google Books APIs — Using the API](https://developers.google.com/books/docs/v1/using), [Volumes Reference](https://developers.google.com/books/docs/v1/reference/volumes) e [Terms of Service](https://developers.google.com/books/terms).
- **Endpoints principais:**
  - Busca por texto/ISBN: `GET https://www.googleapis.com/books/v1/volumes?q=isbn:{isbn}&key={API_KEY}` ou `?q=intitle:{titulo}+inauthor:{autor}&langRestrict=pt&key={API_KEY}`.
  - Detalhe de volume: `GET https://www.googleapis.com/books/v1/volumes/{volumeId}?key={API_KEY}`.
- **Campos retornados (`volumeInfo`):**
  - `title`, `subtitle`, `authors` (array), `publisher`, `publishedDate`, `description` (sinopse, pode conter HTML), `industryIdentifiers` (ISBN-10 e ISBN-13), `pageCount`, `categories` (gêneros/assuntos), `language`, `imageLinks` (`smallThumbnail`, `thumbnail`, `small`, `medium`, `large`, `extraLarge`).
  - **Atenção para PWA:** As URLs em `imageLinks` frequentemente vêm com protocolo `http://`. Em um PWA servido via HTTPS, é necessário converter `http://` para `https://` para evitar bloqueio de *mixed content*.
- **Cobertura em português/BR:** Uma das melhores entre APIs públicas abertas. Indexa grandes e médias editoras brasileiras, traduções e livros técnicos, com sinopses e capas em português na maioria dos casos. Pode faltar edições muito recentes ou de editoras independentes/pequenas.
- **Autenticação e limites gratuitos:**
  - Chamadas **sem API Key** compartilham uma cota anônima por IP e sofrem bloqueio imediato (`HTTP 429 Too Many Requests` — reproduzido empiricamente em testes diretos).
  - Com uma **API Key** gerada no Google Cloud Console (gratuita), a documentação orienta gerenciar limites na aba *Quotas* do console (projetos padrão iniciam com cota gratuita típica de ~1.000 requisições/dia, suficiente para um PWA pessoal, com possibilidade de solicitar aumento).
  - **Segurança no PWA:** O Google Cloud Console permite restringir a API Key por **HTTP Referrer** (domínio do PWA) e restringi-la exclusivamente à *Books API*, viabilizando o uso direto no frontend sem backend dedicado.
- **CORS:** Verificado empiricamente — envia `Access-Control-Allow-Origin: <origin>` refletindo o cabeçalho `Origin` do cliente.
- **Termos de uso relevantes:**
  - Proíbe cobrar taxa dos usuários pelo uso do aplicativo sem acordo escrito prévio com o Google — compatível com um PWA pessoal e gratuito.
  - Exige respeitar pedidos de remoção de conteúdo por direitos autorais e proíbe criar múltiplos projetos/contas para burlar cotas.

---

### 2. BrasilAPI (`/api/isbn/v1/{isbn}`) e CBL (Câmara Brasileira do Livro)

- **Fontes primárias:**
  - Documentação: [BrasilAPI Docs — ISBN v1](https://brasilapi.com.br/docs#tag/ISBN).
  - Código-fonte dos provedores inspecionado diretamente em [`BrasilAPI/BrasilAPI`](https://github.com/BrasilAPI/BrasilAPI):
    - [`pages/api/isbn/v1/[isbn].js`](https://github.com/BrasilAPI/BrasilAPI/blob/main/pages/api/isbn/v1/%5Bisbn%5D.js)
    - [`services/isbn/cbl.js`](https://github.com/BrasilAPI/BrasilAPI/blob/main/services/isbn/cbl.js)
    - [`services/isbn/mercadoEditorial.js`](https://github.com/BrasilAPI/BrasilAPI/blob/main/services/isbn/mercadoEditorial.js)
    - [`services/isbn/googleBooks.js`](https://github.com/BrasilAPI/BrasilAPI/blob/main/services/isbn/googleBooks.js)
    - [`services/isbn/openLibrary.js`](https://github.com/BrasilAPI/BrasilAPI/blob/main/services/isbn/openLibrary.js)
  - Portal da CBL: [CBL Serviços — Consulta de ISBN](https://www.cblservicos.org.br/isbn/pesquisa/).
- **Como funciona por baixo dos panos:**
  - Endpoint: `GET https://brasilapi.com.br/api/isbn/v1/{isbn}?providers=cbl,open-library,...`
  - Aceita ISBN-10 ou ISBN-13 (com ou sem hífens) e **apenas busca por ISBN** (não possui busca por título/autor).
  - Executa os provedores em paralelo via `Promise.any`, retornando o **primeiro provedor que responder com sucesso**.
  - **Descoberta crítica sobre os 4 provedores internos (verificado no código-fonte e em testes ao vivo em 2026-12-11):**
    1. **`cbl` (Ativo e rápido):** Consulta o índice Azure Search público usado pelo portal da CBL (`isbn-search-br.search.windows.net`). Possui **cobertura altíssima para livros brasileiros** (prefixos `978-85` e `978-65`), pois a CBL é a Agência Brasileira do ISBN. Retorna `title`, `subtitle`, `authors`, `publisher`, `synopsis`, `dimensions`, `year`, `format` (`PHYSICAL`/`DIGITAL`), `page_count`, `subjects` (assunto + palavras-chave em português) e `location`. **Limitações:** `cover_url` é **sempre `null`** (a base da CBL não armazena capas), e alguns registros mais antigos ou incompletos podem vir com `page_count: 0`, `authors: []` ou `synopsis: null`.
    2. **`open-library` (Ativo):** Consulta `openlibrary.org/api/books` + `/isbn/{isbn}.json`. Retorna `cover_url` quando disponível, mas tem menor cobertura para edições brasileiras.
    3. **`mercado-editorial` (Quebrado / Descontinuado):** O código da BrasilAPI ainda aponta para `https://api.mercadoeditorial.org/api/v1.2/book`, que retorna **`HTTP 410 Gone`** desde o *sunset* em 31/12/2025. A BrasilAPI captura o erro e o converte silenciosamente em `NotFoundError` (`404`).
    4. **`google-books` (Degradado):** O código da BrasilAPI chama `googleapis.com/books/v1/volumes` **sem API Key**, o que frequentemente recebe `HTTP 429 Too Many Requests` da cota anônima compartilhada e é convertido silenciosamente em `404`.
- **Autenticação, limites e CORS:**
  - **Autenticação:** Nenhuma.
  - **CORS:** Verificado empiricamente — retorna `Access-Control-Allow-Origin: *`.
  - **Risco operacional:** Como a CBL **não oferece uma API pública oficial documentada** (apenas a busca web em `cblservicos.org.br`), o provedor `cbl` da BrasilAPI depende da chave/índice de busca do portal web da CBL. É ótimo como complemento gratuito para ISBNs brasileiros, mas não deve ser a única fonte do aplicativo.

---

### 3. Open Library API (Internet Archive)

- **Fontes primárias:**
  - [Open Library Developer Center / APIs](https://openlibrary.org/developers/api)
  - [Books API](https://openlibrary.org/dev/docs/api/books)
  - [Search API](https://openlibrary.org/dev/docs/api/search)
  - [Covers API](https://openlibrary.org/dev/docs/api/covers)
- **Endpoints principais:**
  - Busca textual: `GET https://openlibrary.org/search.json?q={termo}&limit=10` (suporta `isbn=...`, `title=...`, `author=...`).
  - Metadados por ISBN: `GET https://openlibrary.org/api/books?bibkeys=ISBN:{isbn}&format=json&jscmd=data` e `GET https://openlibrary.org/isbn/{isbn}.json`.
  - Capas por ISBN ou Cover ID: `https://covers.openlibrary.org/b/isbn/{isbn}-L.jpg` ou `https://covers.openlibrary.org/b/id/{cover_i}-L.jpg` (tamanhos `S`, `M`, `L`).
- **Cobertura em português/BR:** Moderada. Em testes empíricos, encontrou clássicos, best-sellers brasileiros e livros técnicos traduzidos (*Torto Arado*, *Entendendo Algoritmos*, *Grande Sertão: Veredas*, *1984*, *Akira Vol. 1*, *Introdução ao Pentest*), muitas vezes com capa disponível. Contudo, falha com mais frequência em lançamentos brasileiros recentes (prefixo `978-65`) e editoras menores, e campos como `subjects` e `description` frequentemente estão ausentes ou em inglês.
- **Autenticação, limites e termos de uso:**
  - **Autenticação:** Nenhuma (gratuita e de bem público).
  - **Limites:**
    - Para a **Covers API**, consultas por identificadores indiretos como ISBN são limitadas a **100 requisições por IP a cada 5 minutos** (`HTTP 403 Forbidden` se excedido). Consultas por `cover_id` (retornado pelo `search.json`) têm menor restrição.
    - A documentação exige **cache local** de respostas, proíbe *scraping* em massa e pede um cabeçalho `User-Agent` identificando o aplicativo com e-mail de contato para clientes frequentes (em navegadores, `fetch` não permite sobrescrever `User-Agent`, o que é aceitável para baixo volume pessoal, desde que haja cache local).
- **CORS:** Verificado empiricamente — `openlibrary.org/search.json` e `openlibrary.org/api/books` retornam `Access-Control-Allow-Origin: *`; `covers.openlibrary.org` reflete `Access-Control-Allow-Origin: <origin>`.

---

### 4. Mercado Editorial / Bookinfo Metadados

- **Fontes primárias:**
  - Resposta HTTP direta do endpoint legado `https://api.mercadoeditorial.org/api/v1.2/book?isbn=9788545702870` (verificada em 2026-12-11):
    - Status: `HTTP/2 410 Gone`
    - Cabeçalhos: `deprecation: true`, `sunset: Wed, 31 Dec 2025 23:59:59 GMT`, `link: <https://bookinfometadados.com.br/documentacao/v1.5>; rel="alternate"`
    - Corpo: `{"error":"gone","message":"Este endpoint foi descontinuado. Consulte nossa documentação: https://bookinfometadados.com.br/documentacao/v1.5","new_base":"https://bookinfometadados.com.br/api"}`
  - Portal oficial: [Bookinfo Metadados](https://bookinfometadados.com.br/) / [Bookinfo](https://bookinfo.com.br/).
- **Situação atual:** A antiga plataforma MercadoEditorial.org foi adquirida pela **Bookinfo** e consolidada na **Bookinfo Metadados** (API v1.5). Embora possua uma das bases comerciais mais ricas do mercado editorial brasileiro (incluindo capas, sinopses, preços e categorias BISAC), o acesso à API v1.5 agora exige **conta cadastrada (perfil corporativo/institucional: editora, livraria, biblioteca, integrador) sujeita a aprovação administrativa** e geração de API Key no painel.
- **Conclusão:** Inviável como dependência aberta para um PWA pessoal sem parceria/conta institucional.

---

### 5. Outras alternativas avaliadas

- **ISBNdb ([isbndb.com](https://isbndb.com/)):**
  - Não oferece plano gratuito permanente — apenas *trial* de 7 dias ao assinar um plano pago (planos a partir de ~US$ 14,99/mês, com limite de 1 req/s no plano básico). Descartada pelo custo recorrente desnecessário para uma biblioteca pessoal.
- **Hardcover API ([docs.hardcover.app](https://docs.hardcover.app/)):**
  - API GraphQL (`https://api.hardcover.app/v1/graphql`) em beta, gratuita até 5.000 requisições/dia (60 req/min).
  - **Restrições impeditivas para o MVP:** (1) exige *Personal Access Token* que a própria documentação proíbe expor em código client-side/browser (exigiria backend proxy); (2) termos de uso restringem cache de dados além de curtos intervalos (~1 hora) sem permissão escrita; (3) cobertura concentrada em títulos em inglês.
- **Goodreads API:**
  - Oficialmente descontinuada em **8 de dezembro de 2020** — a Amazon/Goodreads parou de emitir novas chaves de desenvolvedor e desativou chaves inativas; a antiga página `goodreads.com/api` hoje redireciona para a página inicial.
- **Skoob:**
  - Apesar de possuir a maior base comunitária de livros em português no Brasil, o Skoob **não oferece API pública oficial**. Soluções existentes na comunidade dependem de *web scraping* não oficial, que é frágil (quebra a cada mudança de frontend) e fora dos termos de uso.

---

## Recomendação de arquitetura para o MVP (PWA pessoal)

Para atender aos fluxos de catalogação (ticket [#6](https://github.com/gustavomrb/my-library/issues/6)) sem exigir backend complexo:

1. **Cadastro por ISBN (câmera/código de barras ou digitação):**
   - Disparar em paralelo:
     - `Google Books API` (`?q=isbn:{isbn}&key=...`)
     - `BrasilAPI` (`https://brasilapi.com.br/api/isbn/v1/{isbn}?providers=cbl`) — especialmente útil para prefixos `978-85` e `978-65`.
   - **Mesclar os resultados** priorizando:
     - Título, autores, editora, páginas, sinopse e assuntos: preferir Google Books quando completo em português, preenchendo lacunas com os dados da CBL (ou usar CBL como base quando o Google Books não encontrar o ISBN).
     - Capa: usar `imageLinks` do Google Books (convertido para `https://`). Se ausente (ex.: livro só encontrado na CBL), tentar fallback em `Open Library` (`/api/books?bibkeys=ISBN:{isbn}&format=json&jscmd=data` ou `covers.openlibrary.org/b/isbn/{isbn}-L.jpg`).
2. **Cadastro por busca textual (título / autor):**
   - Consultar `Google Books API` (`?q={query}&langRestrict=pt&maxResults=10&key=...`, com opção de buscar sem `langRestrict` para livros em outros idiomas).
   - Se a cota do Google Books falhar (`429`/`403`) ou não retornar resultados satisfatórios, fazer fallback para `Open Library Search API` (`https://openlibrary.org/search.json?q={query}&limit=10`).
3. **Fallback humano e resiliência offline:**
   - Sempre permitir que o usuário edite qualquer campo pré-preenchido (ou cadastre manualmente do zero, inclusive enviando/colando uma imagem de capa local), já que mesmo combinando Google Books + CBL + Open Library haverá edições sem capa ou sem número de páginas.
   - Armazenar os metadados (e opcionalmente cache da capa) localmente no PWA ao confirmar o cadastro, evitando refazer chamadas externas ao navegar pela biblioteca.
