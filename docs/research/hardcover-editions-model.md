# Pesquisa: Como a Hardcover modela edições, obras duplicadas e busca por ISBN

- **Ticket:** [#37](https://github.com/gustavomrb/my-library/issues/37) (Mapa [#36](https://github.com/gustavomrb/my-library/issues/36))
- **Data da investigação:** 2026-12-23
- **Pergunta:** Quais campos e relacionamentos a API GraphQL da Hardcover expõe para `books`, `editions` e busca por ISBN que impactam nossa escolha de edições, o tratamento de obras duplicadas brasileiras e o desenho de consultas/performance?
- **Fontes primárias utilizadas:**
  - Documentação oficial da Hardcover no GitHub ([`hardcoverapp/hardcover-docs`](https://github.com/hardcoverapp/hardcover-docs)): [`Getting-Started.mdx`](https://github.com/hardcoverapp/hardcover-docs/blob/main/src/content/docs/api/Getting-Started.mdx), [`Books.mdx`](https://github.com/hardcoverapp/hardcover-docs/blob/main/src/content/docs/api/GraphQL/Schemas/Books.mdx), [`Editions.mdx`](https://github.com/hardcoverapp/hardcover-docs/blob/main/src/content/docs/api/GraphQL/Schemas/Editions.mdx), [`ReadingFormats.mdx`](https://github.com/hardcoverapp/hardcover-docs/blob/main/src/content/docs/api/GraphQL/Schemas/ReadingFormats.mdx) e [`Searching.mdx`](https://github.com/hardcoverapp/hardcover-docs/blob/main/src/content/docs/api/guides/Searching.mdx).
  - Introspecção GraphQL ao vivo e consultas somente-leitura na API oficial (`https://api.hardcover.app/v1/graphql`) realizadas em 2026-12-23.
  - Cliente atual do projeto: [`src/server/metadata/hardcover-client.ts`](../../src/server/metadata/hardcover-client.ts).

---

## Resumo executivo

1. **Campos de `editions` (Q1):** A entidade `editions` expõe campos úteis hoje não consultados pelo nosso cliente — principalmente **`reading_format_id` / `reading_format`** (padronizado: `1=Read`, `2=Listened`, `3=Both`, `4=Ebook`), **`edition_format`** (texto livre como `"Hardcover"`, `"Paperback"`, `"Kindle"`), **`edition_information`** (ex.: `"2º"`, `"New Edition"`, `"Unabridged Audiobook"`), **`subtitle`**, **`asin`**, **`audio_seconds`**, **`users_count`**, **`lists_count`**, **`score`** (score interno de relevância/completude da Hardcover) e flags de validação de ISBN (`isbn_13_valid`, `isbn_10_valid`, `isbns_match`, `no_isbn`). Por outro lado, **`rating` e `physical_format` existem no schema de `editions`, mas não são populados na prática** (`[]` na base); **`ratings_count`, `rating` e `reviews_count` existem efetivamente apenas no `book` pai**.
2. **Edições brasileiras como `books` separados (Q2):** A Hardcover possui um mecanismo oficial de deduplicação (`book_status_id = 4` `"Deduped"`, `state = "duplicate"`, `canonical_id` + objeto `canonical`), e ao deduplicar ela **re-parenta as edições** para o `book` canônico (registrando `edition.original_book_id`). **Porém**, na prática, edições brasileiras importadas/cadastradas como `book` separado **ainda não deduplicado** aparecem com `book_status_id = 1` (`"OK"`), `state = "normalized"` e `canonical_id = null` — **sem nenhum vínculo relacional** com a obra principal — e frequentemente **ranqueiam em 1º lugar** na busca em português porque o Typesense da Hardcover dá peso `5` a `title` contra peso `1` a `alternative_titles`. A detecção/agrupamento desses casos depende de heurística no nosso cliente (autor compatível + título de edição/alternativo + desproporção de `users_count`/`ratings_count`/`editions_count`).
3. **Busca por ISBN e limites da API (Q3):** `editions(where: isbn...)` **aceita hoje** trazer no mesmo query as demais `editions` do `book` pai (inclusive com `where`/`order_by`/`limit`) e o objeto `canonical` — testado com sucesso até profundidade 5 (`HTTP 200`). Contudo, a documentação oficial prevê no **Roadmap 2026 limite máximo de profundidade = 3**, o que quebraria `editions -> book -> editions -> publisher` (profundidade 4). Além disso, obras clássicas possuem centenas de edições (ex.: *The Little Prince* tem **656 edições**), e consultas atuais sem `limit` em `books.editions` inflacionam muito o payload; o rate limit do plano Free é **60 req/min**, **burst de 10**, **5.000 req/dia** (contado por campo top-level, não por seleções aninhadas), com timeout de **30s** (2s para `search`).

---

## 1. Campos de `editions` (Q1)

### 1.1 O que consultamos hoje vs. o que existe na API

Em [`src/server/metadata/hardcover-client.ts`](../../src/server/metadata/hardcover-client.ts), `HARDCOVER_EDITION_FIELDS` consulta apenas: `id`, `title`, `isbn_13`, `isbn_10`, `pages`, `release_date`, `cached_image`, `publisher { name }`, `country { code2 code3 name }` e `language { code2 code3 language }`.

A introspecção do tipo `editions` em `https://api.hardcover.app/v1/graphql` e [`Editions.mdx`](https://github.com/hardcoverapp/hardcover-docs/blob/main/src/content/docs/api/GraphQL/Schemas/Editions.mdx) revelam os seguintes campos adicionais relevantes para seleção e exibição de edições:

| Campo em `editions` | Tipo GraphQL | Populado na prática? | Utilidade para o seletor de edições |
| :--- | :--- | :---: | :--- |
| `reading_format_id` / `reading_format { id format }` | `Int!` / `reading_formats` | **Sim (sempre)** | **Alta.** Enum padronizado (`reading_formats`): `1 = Read` (físico), `2 = Listened` (audiolivro), `3 = Both`, `4 = Ebook`. Essencial para distinguir físico, e-book e audiolivro (evitando recomendar audiolivro/Kindle por engano ou permitindo badge de formato). |
| `edition_format` | `String` | **Sim (parcial)** | **Alta.** Subtipo em texto livre: `"Hardcover"`, `"Paperback"`, `"Kindle"`, `"Kindle Edition"`, `"ebook"`, `"Audible.com"`, `""` ou `null`. Útil como rótulo descritivo complementar a `reading_format`. |
| `edition_information` | `String` | **Sim (parcial)** | **Média.** Notas da edição (ex.: `"2º"`, `"New Edition"`, `"International English Edition"`, `"Ace Premium Edition"`, `"Unabridged Audiobook"`). Ajuda a diferenciar edições da mesma editora. |
| `subtitle` | `String` | **Sim (parcial)** | **Média.** Subtítulo específico da edição (útil em edições brasileiras com subtítulos próprios). |
| `users_count` | `Int!` | **Sim (sempre)** | **Alta.** Quantidade de usuários da Hardcover com **esta edição específica** na estante (ex.: `6984`, `1739`, `15`, `2`, `0`). Excelente sinal de popularidade/confiabilidade para desempatar edições. |
| `score` | `Int!` | **Sim (sempre)** | **Alta.** Score interno da Hardcover de completude/relevância da edição (observado entre `580` e `1840` nas amostras). |
| `lists_count` | `Int!` | **Sim** | **Baixa/Média.** Quantidade de listas contendo esta edição. |
| `asin` | `String` | **Sim (e-books/audio)** | **Baixa/Média.** Identificador Amazon (comum em edições Kindle/Audible sem ISBN). |
| `audio_seconds` | `Int` | **Sim (audiolivros)** | **Baixa.** Duração em segundos (útil para identificar audiolivros quando `pages` é nulo). |
| `isbn_13_valid`, `isbn_10_valid`, `isbns_match`, `no_isbn` | `Boolean` | **Sim** | **Média.** Permite penalizar ou filtrar ISBNs inválidos no score de recomendação. |
| `release_year` | `Int` | **Sim** | **Baixa.** Ano numérico já extraído (complementa `release_date`). |
| `state` | `String!` | **Sim** | **Média.** Estado do registro (`pending`, `linking`, `linked`, `normalized`, `awaiting_data`, `error`, `duplicate`). |
| `canonical_id` / `original_book_id` | `Int` | **Ocasional** | **Baixa/Média.** `canonical_id` aponta para edição canônica se a edição for duplicada; `original_book_id` guarda o `book_id` original antes de um merge de obra. |
| `source` | `String` | **Sim (parcial)** | **Baixa.** Origem do dado (`OpenLibrary`, `manual`, etc.). |
| `rating` | `numeric` | **Não (`[]`)** | **Não usar.** Existe no schema, mas consulta `editions(where: { rating: { _is_null: false } }, limit: 3)` retornou **0 registros** na base inteira. |
| `physical_format` | `String` | **Não (`[]`)** | **Não usar.** Existe no schema (e até aparece nos exemplos da doc), mas `editions(where: { physical_format: { _is_null: false } }, limit: 3)` retornou **0 registros** na base. O campo usado na prática é `edition_format`. |
| `physical_information` | `String` | **Raro / nulo** | **Não depender.** Nulo em todas as amostras inspecionadas. |
| `users_read_count` | `Int!` | **Sempre `0` nas amostras** | **Não depender.** Observado como `0` mesmo em edições com `users_count > 6000` (ex.: `Fourth Wing` ed. `30707731` tem `users_count: 6984`, `users_read_count: 0`). |

### 1.2 Onde vivem as avaliações (`rating` / `ratings_count`)?

**Apenas no `book` pai.**
- O tipo `editions` **não possui** `ratings_count`, `ratings_distribution` nem `reviews_count`. Seu campo `rating` é nulo na base.
- O tipo `books` concentra `rating` (`numeric`, 0–5), `ratings_count` (`Int!`), `ratings_distribution` (`jsonb!`), `reviews_count` (`Int!`), `users_count` (`Int!`) e `users_read_count` (`Int!`).
- **Implicação direta:** No seletor de edições dentro de uma mesma obra (`book`), todas as edições compartilham a mesma nota (`book.rating` e `book.ratings_count`). O que varia por edição é **`edition.users_count`** e **`edition.score`**, além de capa, editora, páginas, ano, ISBN, idioma e formato (`reading_format` + `edition_format`).

### 1.3 Relação de edições padrão no `book` pai

Além de `default_physical_edition_id` e `default_cover_edition_id` (que já consultamos), o tipo `books` também expõe:
- `default_ebook_edition_id` / `default_ebook_edition`
- `default_audio_edition_id` / `default_audio_edition`
- `first_edition_id` / `first_edition`
- `editions_count` (`Int!`)

---

## 2. Edições brasileiras cadastradas como `books` separados (Q2)

### 2.1 Como a Hardcover modela duplicatas oficiais

Segundo [`Books.mdx`](https://github.com/hardcoverapp/hardcover-docs/blob/main/src/content/docs/api/GraphQL/Schemas/Books.mdx) e consulta ao vivo em `book_statuses` e `books`:

- **`book_statuses`** (tabela de referência consultada ao vivo):
  - `1`: `"OK"`
  - `2`: `"To Review"`
  - `3`: `"Deleted"`
  - `4`: `"Deduped"`
- **`books.state`**: `pending`, `processing`, `normalized`, `processed`, `error`, `duplicate`.
- **`books.canonical_id` / `books.canonical`**: quando uma obra é deduplicada por bibliotecários/pipeline da Hardcover, o registro duplicado recebe `book_status_id = 4`, `state = "duplicate"` e `canonical_id` apontando para o `book` canônico.
- **Outros campos estruturais:** `compilation` (`Boolean!`, antologias/box sets), `is_partial_book` (`Boolean`), `parent_book_id` / `parent_book` (obra completa à qual uma entrada parcial pertence), `users_count`, `ratings_count`, `editions_count`.

**Comportamento verificado ao vivo durante a deduplicação:**
Na consulta a `books_by_pk(id: 1662407)` (`"Code version 2.0"`, `book_status_id: 4`, `state: "duplicate"`, `canonical_id: 16`):
- `dedupBook.editions` veio **vazio (`[]`)**, mesmo com `dedupBook.editions_count: 1`.
- Sua edição (`id: 31749434`) já havia sido **re-parentada** para o livro canônico `id: 16` (`book_id: 16`, `original_book_id: 1662407`).
- Portanto, quando a Hardcover **já deduplicou** uma obra, buscar a edição por ISBN retorna `edition.book` apontando diretamente para a obra canônica.

### 2.2 O problema real com edições brasileiras: duplicatas **não deduplicadas**

Ao testar buscas reais em português na API ao vivo (ex.: `"O Pequeno Príncipe"`, `"Quarta Asa"`, `"A Empregada"`, `"Duna Frank Herbert"`), observamos o caso clássico em `"O Pequeno Príncipe"`:

| Ordem na busca | `book.id` | `title` | `slug` | `book_status_id` | `state` | `canonical_id` | `users_count` | `ratings_count` | `rating` | `editions_count` | Autor |
| :---: | :---: | :--- | :--- | :---: | :--- | :---: | :---: | :---: | :---: | :---: | :--- |
| **#1** | `3196285` | `O Pequeno Príncipe` | `o-pequeno-principe-f7874665-...` | `1` (`OK`) | `normalized` | `null` | `0` | `0` | `null` | `1` | Antoine de Saint-Exupéry |
| **#2** | `115005` | `The Little Prince` | `the-little-prince` | `1` (`OK`) | `normalized` | `null` | `7164` | `3836` | `4.23` | `656` | Antoine de Saint-Exupéry |

**Por que isso acontece?**
1. Usuários ou importações cadastram uma edição brasileira (ex.: ISBN `9786584956247`, editora Dakasy) como um novo `book` independente. Enquanto não passa por curadoria manual na Hardcover, ela permanece com `book_status_id = 1` (`OK`), `state = "normalized"` e `canonical_id = null`.
2. **Por que a duplicata aparece em 1º lugar na busca?** Conforme [`Searching.mdx`](https://github.com/hardcoverapp/hardcover-docs/blob/main/src/content/docs/api/guides/Searching.mdx), o endpoint `search(query_type: "Book")` usa Typesense com defaults:
   - `fields`: `title,isbns,series_names,author_names,alternative_titles`
   - `weights`: `5,5,3,1,1`
   - `sort`: `_text_match:desc,users_count:desc`
   Como `title` tem **peso 5** e `alternative_titles` tem **peso 1**, a duplicata com `title = "O Pequeno Príncipe"` obtém `_text_match` maior que `"The Little Prince"` (que só casa via `alternative_titles`), vencendo a ordenação mesmo tendo `0` usuários e `0` avaliações contra `7.164` usuários e `3.836` avaliações.
3. **E as edições em português dentro da obra principal?** Em `id: 115005`, as edições PT existentes são majoritariamente de Portugal (`O Principezinho`, ISBN `978972...`) ou e-books/POD, enquanto a edição brasileira específica (`9786584956247`) está "presa" no `book` separado `3196285`.

### 2.3 É possível detectar ou relacionar essa duplicata com a obra principal?

- **Via chave estrangeira da Hardcover:** **Não**, quando `canonical_id` é `null` (caso das duplicatas ainda não curadas).
- **Via heurística na lista retornada pela busca:** **Sim, parcialmente**, quando ambos os `books` aparecem na mesma resposta de `search` (como ocorreu em `"O Pequeno Príncipe"`):
  - **Sinais fortes de obra secundária/duplicata:** `book_status_id !== 1` ou `canonical_id !== null` (duplicata oficial); ou, entre obras com `book_status_id === 1`: mesmo autor normalizado (`cached_contributors`), `editions_count <= 2`, `users_count <= 5`, `ratings_count === 0`, slug com sufixo UUID (`-[0-9a-f]{8}-...`), coexistindo nos resultados com outra obra do mesmo autor que possui alto `users_count` / `ratings_count` e cujo `alternative_titles` ou títulos de `editions` em `pt` coincidem com o título da entrada menor.
- **Atenção ao escopo do Mapa #36:** Como o Mapa #36 define explicitamente **não mesclar manualmente campos entre obras diferentes**, a detecção de duplicata não deve misturar capa/ficha de um `book` com nota de outro automaticamente sem transparência; em vez disso, os sinais (`users_count`, `ratings_count`, `editions_count`, `canonical_id`, `book_status_id`) permitem:
  1. Filtrar/redirecionar registros com `canonical_id != null` ou `book_status_id == 4`.
  2. Reordenar ou sinalizar visualmente na busca (ex.: exibir nota/número de avaliações e quantidade de edições, ou ajustar pesos/reordenação de busca) para que a leitora perceba claramente a diferença entre a obra principal (3.836 avaliações, 656 edições) e um cadastro isolado (0 avaliações, 1 edição).

---

## 3. Busca por ISBN (`editions(where: isbn...)`) e limites da API (Q3)

### 3.1 É possível trazer edições irmãs e `canonical` na mesma query?

**Sim, tecnicamente funciona hoje**, mas com uma ressalva importante de **profundidade futura (Roadmap 2026)** e **tamanho de payload**.

O relacionamento `books.editions` aceita argumentos Hasura completos: `where`, `order_by`, `limit`, `offset` e `distinct_on` (verificado por introspecção).

Testamos ao vivo 3 consultas a partir de `editions(where: { _or: [{ isbn_13: { _eq: $isbn } }, { isbn_10: { _eq: $isbn } }] }, limit: 5)` com o ISBN `9786584956247`:

| Consulta testada | Profundidade de relação | Resultado ao vivo (2026-12-23) | Compatível com futuro limite de profundidade 3? |
| :--- | :---: | :---: | :---: |
| `editions -> book -> editions { scalars }` + `book -> canonical { scalars }` | **3** | `HTTP 200` (OK) | **Sim** |
| `editions -> book -> editions -> publisher { name }` + `language { code2 }` | **4** | `HTTP 200` (OK) | **Não** (risco futuro) |
| `editions -> book -> canonical -> editions -> publisher { name }` | **5** | `HTTP 200` (OK) | **Não** (risco futuro) |

**Conclusão prática para o design da busca por ISBN:**
- **Hoje**, uma única query `editions(where: isbn...)` consegue retornar a edição encontrada, o `book` pai, as edições irmãs (`book.editions(limit: ..., order_by: ...)`) com `publisher`/`language`/`country`/`reading_format` e o `book.canonical`.
- **Para resiliência ao Roadmap 2026 (max depth = 3):** se quisermos garantir compatibilidade com profundidade ≤ 3 (ou se `book.canonical_id` vier preenchido e precisarmos das edições do `canonical`), basta um padrão em **2 passos leves**:
  1. `editions(where: isbn...)` traz a edição casada + `book { id canonical_id ... }` (profundidade 2).
  2. `editions(where: { book_id: { _eq: targetBookId } }, order_by: { users_count: desc }, limit: 30)` traz as edições irmãs com `publisher`, `language`, `country` e `reading_format` (profundidade 2!).
  - Custo: apenas **+1 request** (dentro de 60 req/min e 5.000 req/dia), imune ao limite de profundidade 3 e com controle total de paginação/ordenação.

### 3.2 Limites de rate-limit, complexidade, profundidade e payload

Dados confirmados diretamente em [`Getting-Started.mdx`](https://github.com/hardcoverapp/hardcover-docs/blob/main/src/content/docs/api/Getting-Started.mdx) e nos headers HTTP reais retornados pela API em 2026-12-23:

- **Rate limits (Plano Free — confirmado no header `RateLimit-Policy: "Free";q=60;w=60;burst=10, "daily";q=5000;w=86400`):**
  - **60 requisições/minuto** (reposição contínua).
  - **Burst de 10 requisições** consecutivas (15 no plano Supporter).
  - **5.000 requisições/dia** (50.000 no plano Supporter; reset à meia-noite UTC).
  - **Regra de contagem:** cada **campo top-level** da query GraphQL conta como 1 token (aliases contam separadamente; máximo de campos top-level por request = Burst Limit, senão retorna `HTTP 403 request_exceeds_capacity`). **Seleções aninhadas são gratuitas** para fins de cota.
  - **Headers modernos:** `RateLimit` e `RateLimit-Policy` (padrão IETF); headers legados `X-RateLimit-*` ainda são enviados, mas marcados para remoção futura.
- **Timeouts:**
  - Queries GraphQL gerais: **30 segundos** (`HTTP 408`).
  - Queries `search`: **2 segundos**.
  - *Observação empírica:* filtros `where` em colunas não indexadas da tabela global `editions` (ex.: `users_read_count > 0`) sofrem `Request timeout` mesmo com `limit: 2`. Filtrar sempre por chaves indexadas (`id`, `book_id`, `isbn_13`, `isbn_10`).
- **Operadores desabilitados:** `_like`, `_nlike`, `_ilike`, `_regex`, `_iregex`, `_nregex`, `_niregex`, `_similar`, `_nsimilar`.
- **Profundidade máxima:** atualmente **não bloqueada** em profundidade 4–5 (testado ao vivo), mas documentada oficialmente no **Roadmap 2026** como **máximo de profundidade 3**.
- **Risco atual de payload no nosso cliente (`hardcover-client.ts`):**
  - Hoje `HARDCOVER_BOOKS_BY_IDS_QUERY` busca até **20 livros** com `editions { ... }` **sem `limit` e sem `order_by`**.
  - Como livros populares têm centenas de edições (ex.: *The Little Prince* tem **656 edições**, *Fourth Wing* tem **97**, *The Housemaid* tem **80**), uma única busca textual pode trafegar milhares de objetos de edição desnecessários e aproximar a query do timeout.
  - **Recomendação:**
    - Na busca textual (`books(where: { id: { _in: $ids } })`), aplicar `editions(order_by: { users_count: desc }, limit: ...)` ou carregar a lista completa de edições **sob demanda** via `editions(where: { book_id: { _eq: $bookId } }, order_by: { users_count: desc }, limit: 50)` quando a leitora abrir o seletor de edições (além de trazer `editions_count` no card de resultado).
    - Também considerar usar `editions_count` e `books.editions(where: { language: { code2: { _eq: "pt" } } }, ...)` em paralelo/alias ou sob demanda para não perder edições brasileiras que têm `users_count` baixo em obras com 600+ edições (pois um `limit: 20` ordenado só por `users_count: desc` deixaria de fora edições PT-BR de obras globais!).

---

## Resumo de impactos para os próximos tickets do Mapa #36

1. **Score e apresentação de edições:** incorporar `reading_format_id` / `reading_format`, `edition_format`, `edition_information`, `users_count`, `score` e `isbn_13_valid` / `isbn_10_valid`. Exibir `rating` e `ratings_count` sempre como atributos da **obra (`book`)**, não da edição.
2. **Obras brasileiras duplicadas:** sempre filtrar `canonical_id != null` / `book_status_id != 1`, e definir na especificação de UX/busca como tratar duplicatas **não deduplicadas** (`book_status_id = 1`, `canonical_id = null`, `users_count = 0`, `editions_count = 1`) que vencem o `_text_match` do Typesense — por exemplo, combinando exibição clara de avaliações/edições nos resultados e/ou reordenação/agrupamento cuidadoso.
3. **Performance e contrato de API (carregamento sob demanda):** evitar puxar centenas de edições sem `limit` na busca textual; buscar edições sob demanda por `book_id` (respeitando profundidade ≤ 3, priorizando edições `pt` + top edições por `users_count`) mantém o uso de cota muito abaixo dos 60 req/min e 5.000 req/dia.
