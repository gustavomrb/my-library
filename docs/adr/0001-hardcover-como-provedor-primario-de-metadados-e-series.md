# Hardcover como provedor primário de metadados, Média externa e Séries

Google Books e Open Library raramente retornam **Média externa** para edições em português, enquanto BrasilAPI/CBL não fornece médias e a detecção de **Série** via Gemini adicionava custo e latência de IA para um dado estruturado. Decidimos adotar a **Hardcover GraphQL API** (via `HARDCOVER_API_TOKEN`) como provedor primário de busca de metadados, **Média externa** (a nível de obra, com registro da fonte) e detecção/atualização de **Séries**, mantendo BrasilAPI, Google Books e Open Library apenas como fallback e removendo o Gemini da detecção de **Séries** (preservando a IA apenas para **Recomendações**).

## Opções consideradas

- **Scraping ou APIs não oficiais (Skoob, Goodreads, Amazon BR)**: rejeitadas por fragilidade, ausência de API oficial pública e risco de bloqueios/manutenção contínua em ambiente serverless.
- **Google Books + BrasilAPI como busca principal com Hardcover apenas para Média externa**: rejeitada porque a Hardcover já fornece capas de edições em português, ISBNs, **Média externa** por obra e estrutura de **Séries** em uma única consulta.
- **Manter Gemini como fallback para Séries**: rejeitada para simplificar a arquitetura e eliminar dependência de IA em **Séries**, confiando no cadastro/renomeação manual para obras ausentes na Hardcover.

## Consequências

- A **Média externa** passa a representar a recepção da obra (independente da edição) com uma única fonte registrada por **Livro** e sem filtro mínimo de votos.
- Sinopses em português são menos frequentes na Hardcover; na seleção de uma **Edição** (sob demanda via `POST /api/books/synopsis`, sem multiplicar chamadas por item listado) e na pós-validação de **Recomendações**, o sistema resolve a sinopse em português via BrasilAPI (para ISBN brasileiro) e Google Books (por ISBN e, como fallback, por título e autor com `langRestrict=pt`), mantendo a sinopse original da Hardcover quando nenhuma fonte oficial tem versão em português (sem tradução via Gemini).
  - *Nota de atualização (Spec #46):* a resolução de sinopse em português foi movida para fora de `GET /api/books/isbn/:isbn` e passou a ocorrer exclusivamente sob demanda via `POST /api/books/synopsis` após a leitora confirmar a **Edição** escolhida.
- Nomes de **Séries** e volumes conhecidos vindos da Hardcover podem chegar em inglês, ficando a cargo da leitora renomear manualmente quando desejar, e séries puramente brasileiras ausentes na Hardcover ficam para cadastro manual.
- Na ausência de `HARDCOVER_API_TOKEN`, erro ou rate-limit (`429`), o sistema degrada para os provedores alternativos exibindo um aviso discreto na interface.
