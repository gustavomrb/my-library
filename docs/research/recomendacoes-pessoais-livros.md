# Pesquisa: abordagens e custos para recomendações pessoais de livros

> **Ticket:** [#4](https://github.com/gustavomrb/my-library/issues/4) (Mapa [#1](https://github.com/gustavomrb/my-library/issues/1))
> **Escopo:** Avaliar abordagens viáveis para gerar recomendações personalizadas de livros para uma leitora individual em um PWA pessoal, com custo zero ou mínimo, considerando qualidade para literatura em português, latência, limites de uso, privacidade e mitigação de alucinações.

---

## Resumo executivo

Para uma biblioteca pessoal de **1 usuária**, a abordagem com melhor relação custo-benefício é uma **arquitetura híbrida em três camadas**:

1. **Motor principal de descoberta (LLM compacto + Structured Outputs):** Enviar um resumo compactado do histórico de leitura (títulos, autores, notas 1–5 e tags/anotações curtas) para um LLM econômico pedindo JSON estruturado.
   - **Melhor equilíbrio qualidade em PT-BR + privacidade + custo mínimo:** **Gemini 2.5 Flash-Lite (Paid Tier)** ou **OpenAI `gpt-5-nano` / `gpt-4.1-nano`**, com custo estimado de **~US$ 0,015 a US$ 0,08/mês** (~R$ 0,10 a R$ 0,50/mês) para 30 sessões/mês e garantia contratual de **não treinamento** nos dados.
   - **Opção estritamente US$ 0,00:** **Groq Free Tier** (sem cartão, 1.000 req/dia, latência sub-segundo e sem treinamento/retenção padrão mesmo no plano gratuito) ou **Gemini 2.5 Flash-Lite Free Tier** (excelente em português, porém sob os *Unpaid Services Terms* do Google, que permitem uso dos prompts para treinamento e revisão humana).
2. **Validação anti-alucinação e enriquecimento (APIs de catálogo gratuitas):** **Nunca** confiar em ISBNs ou metadados gerados pelo LLM. Cada título+autor retornado deve ser validado via **Google Books API** (melhor cobertura em português/BR) com **Open Library API** como fallback, descartando ou sinalizando obras não encontradas e puxando capa, ISBN real e sinopse do catálogo.
3. **Fallback offline e reordenação da estante "Quero Ler" (heurísticas locais):** Pontuação local por afinidade de autores, gêneros, tags e avaliações (custo $0, latência < 5 ms, 100% offline) para sugerir "o que ler agora" dentre livros já salvos pela leitora, sem depender de rede ou cota de API.

APIs dedicadas de recomendação de livros (como TasteDive ou `volumes.associated` do Google Books) mostram-se **insuficientes como motor principal** para literatura em português (base anglo-cêntrica ou retornos vazios para títulos brasileiros), e a API pública do Goodreads foi descontinuada.

---

## 1. Abordagem via LLMs (APIs gratuitas ou de baixíssimo custo)

### 1.1 Comparativo de provedores, preços, limites e privacidade

| Provedor / Modelo | Custo por 1M tokens (Input / Output) | Free Tier e Limites | Latência típica | Privacidade / Treinamento de modelos |
| :--- | :--- | :--- | :--- | :--- |
| **Google Gemini 2.5 Flash-Lite** | US$ 0,10 / US$ 0,40 (Paid Tier) | **Sim** (AI Studio). Limites dinâmicos por projeto (referência histórica ~15 RPM / ~1.000 RPD) | Baixa (~1–2s) | **Free Tier:** Google pode usar prompts/respostas para treinar modelos e revisão humana. **Paid Tier:** **não** treina nos dados. |
| **Google Gemini 2.5 Flash** | US$ 0,30 / US$ 2,50 (Paid Tier) | **Sim** (AI Studio). Limites dinâmicos por projeto (referência histórica ~1.500 RPD, sujeito a ajustes) | Baixa–Média (~2–4s) | Idem acima (distinção estrita entre *Unpaid Services* e *Paid Services*). |
| **Groq API** (`gpt-oss-20b`, `gpt-oss-120b`, série Qwen) | US$ 0,17–0,33 / US$ 0,36–0,71 (Developer Plan) | **Sim** (sem cartão). Ex.: 30 RPM, 1.000 RPD, 8.000 TPM, 200.000 TPD por modelo | **Muito baixa** (< 1s) | **Não treina** em dados de clientes (contratual via Services Agreement) e **não retém** dados de inferência por padrão, inclusive no Free Tier (logs temporários de até 30 dias apenas para falhas/abuso). |
| **OpenRouter** (`:free` / `openrouter/free`) | US$ 0,00 (modelos `:free`); pagos sem markup sobre provedor | **Sim.** 20 RPM; **50 RPD** (conta sem créditos) ou **1.000 RPD** (com ≥ US$ 10 em créditos comprados). Erros contam na cota. | Variável (depende do provedor upstream; suscetível a `429`) | OpenRouter não treina modelos, mas pode amostrar prompts para categorização/relatórios; políticas finais variam conforme o provedor terceirizado que atende o modelo `:free`. |
| **OpenAI** (`gpt-5-nano` / `gpt-4.1-nano` / `gpt-4o-mini`) | `gpt-5-nano`: US$ 0,05 / US$ 0,40<br>`gpt-4.1-nano`: US$ 0,10 / US$ 0,40<br>`gpt-4o-mini`: US$ 0,15 / US$ 0,60 | **Não** (apenas pré-pago/pay-as-you-go). Prompt caching reduz input em 50–90%. | Baixa (~1–3s) | **Não treina** em dados da API por padrão. Retenção padrão de até 30 dias para monitoramento de abuso. |
| **Anthropic** (`Claude Haiku`) | Haiku 5.5 (≤100k): US$ 0,10 / US$ 0,50<br>Haiku 4.5: US$ 1,00 / US$ 5,00 | **Não** (pay-as-you-go; tiers por histórico de gasto). Prompt caching reduz leitura em até 90%. | Baixa (~1–3s) | **Não treina** em dados comerciais/API. |

**Fontes primárias:**
- Google Gemini API: [Pricing](https://ai.google.dev/gemini-api/docs/pricing), [Rate Limits](https://ai.google.dev/gemini-api/docs/rate-limits) e [Gemini API Additional Terms of Service](https://ai.google.dev/gemini-api/terms).
- Groq: [Rate Limits](https://console.groq.com/docs/rate-limits), [Pricing](https://groq.com/pricing) e [Data Controls / Privacy](https://console.groq.com/docs/your-data).
- OpenRouter: [Limits & Free Models](https://openrouter.ai/docs/api-reference/limits) e [Privacy & Logging](https://openrouter.ai/docs/guides/privacy/logging).
- OpenAI: [API Pricing](https://openai.com/api/pricing/) e [Enterprise / API Data Privacy](https://openai.com/enterprise-privacy/).
- Anthropic: [Claude Pricing](https://docs.anthropic.com/en/docs/about-claude/pricing), [Rate Limits](https://docs.anthropic.com/en/api/rate-limits) e [Privacy Center](https://privacy.anthropic.com/).

### 1.2 Estimativa real de custo para 1 leitora individual

Considere um cenário de uso intenso para uma pessoa só: **30 pedidos de recomendação por mês** (1 por dia), enviando um histórico compacto de ~80 livros (~2.000 tokens de entrada) e recebendo 8 recomendações estruturadas com justificativas em português (~800 tokens de saída):

- **Volume mensal:** `60.000 tokens de entrada` + `24.000 tokens de saída`.
- **Gemini 2.5 Flash-Lite (Paid Tier):** `(0,06 × $0,10) + (0,024 × $0,40)` = **US$ 0,0156/mês** (~R$ 0,09/mês).
- **OpenAI `gpt-5-nano`:** `(0,06 × $0,05) + (0,024 × $0,40)` = **US$ 0,0126/mês** (~R$ 0,07/mês).
- **OpenAI `gpt-4.1-nano`:** `(0,06 × $0,10) + (0,024 × $0,40)` = **US$ 0,0156/mês** (~R$ 0,09/mês).
- **Gemini 2.5 Flash (Paid Tier):** `(0,06 × $0,30) + (0,024 × $2,50)` = **US$ 0,078/mês** (~R$ 0,45/mês).
- **Groq Free Tier / Gemini Free Tier / OpenRouter `:free`:** **US$ 0,00/mês**.

**Conclusão sobre custo:** Para uma única usuária, o custo em modelos compactos pagos é praticamente nulo (centavos por ano), o que elimina a necessidade de abrir mão de privacidade caso a leitora prefira que suas anotações pessoais de leitura não sejam usadas para treinamento.

### 1.3 Qualidade para literatura em português

LLMs modernos superam amplamente APIs tradicionais de recomendação para o público lusófono porque:
- Compreendem nuances em português brasileiro e europeu, pedidos por humor/atmosfera (*"romance contemporâneo brasileiro com ritmo contemplativo"*, *"algo parecido com Torto Arado, mas mais curto"*), e justificam a escolha conectando com livros específicos que a leitora avaliou bem.
- Têm conhecimento amplo tanto de literatura estrangeira traduzida no Brasil quanto de autores nacionais (clássicos e contemporâneos), embora títulos independentes muito recentes (pós-corte de treinamento) continuem fora da memória paramétrica do modelo.

### 1.4 Estratégia de prompt com histórico e avaliações

Para maximizar relevância com poucos tokens:
1. **Perfil compacto da leitora:** Não enviar resenhas longas inteiras; serializar em formato tabular compacto (`Título | Autor | Nota 1-5 | Status | Tags/Nota curta`), priorizando os **favoritos (4–5★)**, os **rejeitados/abandonados (1–2★, sinal negativo explícito)** e as **leituras mais recentes**.
2. **Lista de exclusão explícita:** Incluir os títulos já presentes na biblioteca (lidos, lendo, abandonados, quero ler) para evitar sugestões repetidas — e ainda assim filtrar duplicatas por normalização de texto no cliente.
3. **Structured Outputs (JSON Schema):** Forçar saída em JSON estrito (suportado nativamente no Gemini API inclusive no Free Tier, na OpenAI API e na Groq) com campos como:
   ```json
   {
     "recommendations": [
       {
         "title": "string",
         "author": "string",
         "language_hint": "pt",
         "reason": "string (1-2 frases ligando ao histórico da leitora)",
         "search_query": "string (título + autor para busca em catálogo)"
       }
     ]
   }
   ```
4. **Over-generation (margem de descarte):** Pedir **10 recomendações** para exibir **5 ou 6**, absorvendo eventuais descartes na etapa de validação de catálogo ou filtros de duplicidade.

### 1.5 Risco de alucinação (títulos e ISBNs) e mitigação

LLMs preveem tokens por probabilidade estatística e não consultam um banco relacional de livros. Em recomendações bibliográficas, ocorrem dois erros clássicos:
- **"Franken-books" (alucinação extrínseca):** Combinação de um autor real com um título inventado (ou tradução literal inventada de um título estrangeiro que nunca saiu em português com aquele nome).
- **ISBNs fabricados:** Números que parecem ISBN-13 (`978-...`), mas falham no dígito verificador (módulo 10/11) ou pertencem a outro livro completamente diferente.

**Mitigação recomendada (custo US$ 0,00):**
- **Nunca pedir ISBN ao LLM.** Pedir apenas `title`, `author` e `reason`.
- **Pós-validação programática contra API de catálogo:** Para cada item do JSON retornado, consultar a Google Books API (`intitle:{title}+inauthor:{author}`) e, em caso de falha, a Open Library API.
  - Se encontrado com correspondência confiável de título e autor: enriquecer com capa, ISBN real, editora, páginas e sinopse oficiais.
  - Se não encontrado: descartar silenciosamente (aproveitando o *over-generation* de 10→6) ou exibir com selo explícito de *"não verificado no catálogo"*.
- **Alternativa com busca na web (opcional):** O **Grounding with Google Search** no Gemini API reduz alucinações e traz lançamentos pós-corte, mas **exige billing ativado** (retorna `429` em projetos puramente gratuitos em modelos recentes). Com billing ativo, o Paid Tier inclui **5.000 requisições gratuitas de grounding/mês** (excedente a US$ 14/1.000), mais do que suficiente para 1 usuária ([Gemini Grounding Docs](https://ai.google.dev/gemini-api/docs/google-search)).

### 1.6 Segurança de credenciais em um PWA

Em um PWA (código executando no navegador), **chaves de API de LLM não devem ser embutidas no bundle frontend**. Opções viáveis a custo zero:
- **Proxy serverless leve** (ex.: Cloudflare Workers Free Tier ou Vercel Functions Free Tier) autenticando a usuária única e encaminhando a chamada ao LLM + validação no catálogo.
- **BYOK (Bring Your Own Key):** Se o app for estritamente local/estático, a usuária informa sua própria chave salva apenas no `localStorage`/IndexedDB do dispositivo (com o cuidado de configurar limites de gasto/quota no painel do provedor).

---

## 2. APIs dedicadas de recomendação e catálogo de livros

| API | Modelo de recomendação | Custo e Limites | Cobertura / Qualidade em Português | Veredito |
| :--- | :--- | :--- | :--- | :--- |
| **Goodreads API** | Era referência de recomendações/estantes sociais | **Descontinuada** (sem novas chaves desde 08/12/2020; chaves inativas desativadas) | N/A | **Inviável** ([Goodreads Help](https://help.goodreads.com/s/article/Does-Goodreads-support-the-use-of-APIs)). |
| **TasteDive API** (integrada à Qloo) | Similaridade por seeds (`GET /api/similar?q=book:...&type=book`) | Gratuito até **300 req/hora** com API key ([TasteDive API](https://tastedive.com/read/api)) | **Fraca.** Base fortemente anglo-cêntrica; títulos em português e autores brasileiros frequentemente não são reconhecidos ou retornam sugestões genéricas em inglês. | **Não recomendada** como motor principal para PT-BR. |
| **Google Books API** | `volumes.associated.list` (`/volumes/{id}/associated`) e estante `Books For You` (ID 8) | Gratuito com API key (cotas diárias/minuto no Google Cloud Console; `maxResults` até 40) ([Google Books Docs](https://developers.google.com/books/docs/v1/using)) | **Excelente para catálogo/validação** (ótimo acervo de edições BR), mas **fraca para recomendação**: `volumes.associated.list` é pouco documentado e retorna listas vazias para muitos títulos de nicho/PT-BR; `Books For You` exige OAuth 2.0 e histórico no Google Play Books. | **Excelente como validador/catálogo**, fraca como recomendador. |
| **Open Library API** | Sem motor de recomendação nativo; descoberta indireta via **Subjects API** (`/subjects/{assunto}.json`) e Search API (`/search.json` com `language=por`) | Gratuito. **1 req/s** sem identificação ou **3 req/s** com header `User-Agent` descritivo + e-mail ([Open Library API](https://openlibrary.org/developers/api), [Subjects API](https://openlibrary.org/dev/docs/api/subjects)) | **Regular.** Assuntos seguem majoritariamente o padrão em inglês (*Library of Congress Subject Headings*), embora existam tags como `brasil`/`portugal` e filtro `por`. Cobertura de lançamentos brasileiros contemporâneos é irregular. | **Útil como catálogo secundário/fallback**, insuficiente para personalização. |
| **Hardcover GraphQL API** | Metadados ricos (gêneros, *moods*, listas comunitárias, notas) via GraphQL | Gratuito até **60 req/min** (burst 10) e **5.000 req/dia**; máx. 1 search / 5 query groups por request; token pessoal expira anualmente ([Hardcover Docs](https://docs.hardcover.app/api/getting-started/)) | **Limitada em PT-BR.** Base comunitária moderna e bem estruturada, mas majoritariamente em inglês. | Útil apenas como enriquecimento complementar para obras internacionais. |

---

## 3. Heurísticas locais e filtragem baseada em conteúdo (offline / custo zero)

### 3.1 Heurísticas leves por metadados (regras + TF-IDF)

Utilizando apenas os dados armazenados localmente no PWA (IndexedDB):
- **Perfil de afinidade:** Calcular pesos a partir das avaliações da leitora (ex.: 5★ = `+2`, 4★ = `+1`, 3★ = `0`, 1–2★ ou abandonado = `-1,5`) agrupados por **autor**, **gênero/categoria**, **tags pessoais** e **faixa de páginas**.
- **Casos de uso onde brilha:**
  1. **Reordenar a lista "Quero Ler" (TBR):** Responder instantaneamente *"qual livro que já salvei tem mais a ver com o que tenho gostado?"*.
  2. **Busca por outros livros de autores favoritos:** Consultar na Google Books API / Open Library API obras do mesmo autor ainda não presentes na estante.
  3. **Fallback 100% offline:** Funciona sem internet, sem chave de API e em < 5 ms.
- **Limitação estrutural:** Não gera descoberta real fora de um conjunto candidato pré-existente (não conhece livros que não estejam no catálogo local ou previamente buscados).

### 3.2 Embeddings semânticos locais no navegador (Transformers.js + ONNX/WebGPU)

Com [`@huggingface/transformers`](https://huggingface.co/docs/transformers.js/index) (Transformers.js) rodando em Web Worker com aceleração **WebGPU** (e fallback automático para **WASM**):
- Modelos multilíngues compactos como `Xenova/multilingual-e5-small` (~130 MB quantizado) entendem português e ficam cacheados localmente via Cache API/IndexedDB após o primeiro download.
- Permite **busca semântica e filtragem por humor/tema em texto livre** sobre as sinopses e notas da própria biblioteca/TBR (similaridade de cosseno 100% local, privada e sem custo).
- **Trade-offs para o MVP:** Download inicial pesado (~130 MB) e uso relevante de RAM/VRAM em celulares de entrada, além de continuar limitado ao catálogo local. **Recomendação:** deixar como evolução futura (pós-MVP), priorizando heurísticas leves + LLM no MVP.

---

## 4. Comparativo consolidado das abordagens

| Critério | LLM compacto + Validação de Catálogo | APIs dedicadas (TasteDive / Google Books associated / Open Library) | Heurísticas locais (metadados / TF-IDF) | Embeddings locais (Transformers.js) |
| :--- | :--- | :--- | :--- | :--- |
| **Custo mensal (1 usuária)** | US$ 0,00 (Free Tier) a ~US$ 0,02/mês (Paid) | US$ 0,00 | US$ 0,00 | US$ 0,00 |
| **Qualidade para PT-BR** | **Alta** (entende literatura BR/PT e nuances) | **Baixa a Regular** (anglo-cêntricas) | **Média** (depende dos metadados salvos) | **Média-Alta** (apenas sobre sinopses locais) |
| **Descoberta de novos livros** | **Excelente** (justificativa personalizada) | **Fraca** em PT-BR | **Nenhuma** sem API externa | **Nenhuma** sem catálogo externo |
| **Latência** | 1–4s (Groq < 1s) + ~0,5–1s validação | 0,5–2s | **< 5 ms** | ~50–300 ms (após download de ~130 MB) |
| **Funciona offline?** | Não (mas cacheia última lista gerada) | Não | **Sim** | **Sim** (após cache inicial) |
| **Risco de alucinação** | Médio-Alto sem validação; **Baixo** com pós-validação | Baixo | Nenhum | Nenhum |
| **Privacidade** | Alta em Paid Tiers e Groq Free; **baixa** no Gemini Free Tier | Média (envia títulos) | **Máxima (100% local)** | **Máxima (100% local)** |

---

## 5. Recomendação prática para o MVP

Para um PWA pessoal de 1 usuária, a arquitetura recomendada é:

1. **Descoberta principal (sob demanda, com cache local):**
   - **Provedor padrão sugerido:** **Gemini 2.5 Flash-Lite (Paid Tier)** ou **OpenAI `gpt-5-nano`/`gpt-4.1-nano`** (~US$ 0,02/mês, sem treinamento nos dados da leitora, excelente português).
   - **Alternativa estritamente gratuita com privacidade preservada:** **Groq Free Tier** (sem treinamento/retenção padrão, 1.000 req/dia, latência < 1s). Se optar por **Gemini Free Tier**, deixar explícito na configuração que o Google pode usar os prompts para melhoria de modelos.
   - **Abstração simples de provedor:** Usar interface compatível com JSON Schema para trocar facilmente entre Gemini, OpenAI ou Groq sem reescrever o fluxo.
2. **Pipeline anti-alucinação obrigatório (custo $0):**
   - Pedir 10 recomendações em JSON estruturado (`title`, `author`, `reason`) sem ISBN.
   - Validar cada sugestão em paralelo contra a **Google Books API** (fallback: **Open Library API**), filtrando obras já presentes na biblioteca e exibindo as 5–6 primeiras validadas com capa, sinopse e ISBN reais.
3. **Camada local/offline ($0):**
   - Implementar heurística leve de pontuação sobre a lista **"Quero Ler"** (afinidade por autores, gêneros e tags bem avaliados) para funcionar offline e como fallback imediato caso a chamada de LLM falhe ou atinja cota.
4. **Economia de chamadas e latência percebida:**
   - Persistir as recomendações geradas no armazenamento local (IndexedDB) e só regenerar quando a usuária pedir explicitamente (*"Gerar novas recomendações"*) ou após acumular novas avaliações.

---

## Referências (fontes primárias)

1. Google AI for Developers — *Gemini API Pricing*: https://ai.google.dev/gemini-api/docs/pricing
2. Google AI for Developers — *Gemini API Rate Limits*: https://ai.google.dev/gemini-api/docs/rate-limits
3. Google AI for Developers — *Gemini API Additional Terms of Service (Paid vs. Unpaid Services)*: https://ai.google.dev/gemini-api/terms
4. Google AI for Developers — *Structured Outputs* e *Grounding with Google Search*: https://ai.google.dev/gemini-api/docs/structured-output e https://ai.google.dev/gemini-api/docs/google-search
5. OpenAI — *API Pricing* e *Enterprise / API Data Privacy*: https://openai.com/api/pricing/ e https://openai.com/enterprise-privacy/
6. Anthropic — *Claude API Pricing*, *Rate Limits* e *Privacy Center*: https://docs.anthropic.com/en/docs/about-claude/pricing, https://docs.anthropic.com/en/api/rate-limits e https://privacy.anthropic.com/
7. Groq — *Rate Limits*, *Pricing* e *Your Data / Data Controls*: https://console.groq.com/docs/rate-limits, https://groq.com/pricing e https://console.groq.com/docs/your-data
8. OpenRouter — *Rate Limits & Free Models* e *Privacy & Logging*: https://openrouter.ai/docs/api-reference/limits e https://openrouter.ai/docs/guides/privacy/logging
9. Google Books API — *Using the API* e *Volumes Reference*: https://developers.google.com/books/docs/v1/using e https://developers.google.com/books/docs/v1/reference/volumes
10. Open Library — *Developer Center / API Guidelines* e *Subjects API*: https://openlibrary.org/developers/api e https://openlibrary.org/dev/docs/api/subjects
11. TasteDive — *API Documentation*: https://tastedive.com/read/api
12. Hardcover — *GraphQL API Documentation*: https://docs.hardcover.app/api/getting-started/
13. Goodreads Help — *Does Goodreads support the use of APIs?*: https://help.goodreads.com/s/article/Does-Goodreads-support-the-use-of-APIs
14. Hugging Face — *Transformers.js Documentation*: https://huggingface.co/docs/transformers.js/index
