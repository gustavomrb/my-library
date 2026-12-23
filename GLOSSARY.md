# Biblioteca Pessoal

Domínio de catalogação, acompanhamento de leitura, avaliação e descoberta de livros para uso individual de uma leitora.

## Linguagem

### Coleção e organização

**Biblioteca**:
O conjunto completo de **Livros** registrados no aplicativo pela leitora, abrangendo tanto o **Acervo** quanto a **Lista de desejos** e **Livros** lidos sem posse.
_Evitar_: Estante, catálogo, base

**Acervo**:
O subconjunto da **Biblioteca** composto pelos **Livros** que a leitora efetivamente possui (**Situação de posse** igual a No acervo).
_Evitar_: Estante física, inventário, coleção

**Lista de desejos**:
O subconjunto da **Biblioteca** composto pelos **Livros** cuja **Situação de posse** indica interesse futuro de aquisição sem que a leitora ainda os possua.
_Evitar_: Wishlist, quero ler, fila de compras

**Prateleira**:
Agrupamento livre criado pela leitora para organizar **Livros** segundo critérios pessoais; um **Livro** pode pertencer a várias **Prateleiras** ao mesmo tempo.
_Evitar_: Coleção, tag, etiqueta, pasta, lista

### Núcleo do livro

**Livro**:
O registro pessoal de uma **Obra** na **Biblioteca**, identificado minimamente por título e ao menos um **Autor**, preenchido manualmente ou a partir de uma **Edição**, podendo associar-se a **Formatos**, **Gêneros**, **Prateleiras** e a uma **Série**.
_Evitar_: Exemplar, item, registro

**Obra**:
A criação literária abstrata (independente de idioma, editora, capa ou ISBN), à qual pertencem a **Média externa** e as diferentes **Edições**.
_Evitar_: Título, livro-base, work

**Edição**:
Uma publicação específica de uma **Obra** — com capa, idioma, editora, ano, ISBN e número de páginas próprios — apresentada para preencher ou atualizar os dados de um **Livro**, sem existir como registro separado na **Biblioteca** nem se confundir com **Formato**.
_Evitar_: Versão, publicação, tiragem, exemplar

**Autor**:
Pessoa responsável pela autoria de um **Livro**; um **Livro** pode ter um ou mais **Autores**.
_Evitar_: Escritor, criador

**Série**:
Conjunto ordenado de **Livros** que compartilham narrativa ou universo contínuo, no qual cada **Livro** pode ocupar uma posição de volume (inclusive decimal) e a **Série** pode manter referência a volumes conhecidos ainda fora da **Biblioteca**.
_Evitar_: Saga, coleção, trilogia, franquia

**Gênero**:
Classificação temática de um **Livro** (como Romance, Fantasia ou Não-ficção), usada para descrever o conteúdo e apoiar descoberta e **Recomendações**.
_Evitar_: Categoria, assunto, tema

**Formato**:
O meio em que a leitora possui ou acessa um **Livro**: Físico, E-book ou Audiobook; é opcional e um **Livro** pode ter vários simultaneamente.
_Evitar_: Mídia, tipo de livro, suporte

### Posse, leitura e reflexão

**Situação de posse**:
O vínculo patrimonial da leitora com um **Livro**, independente do **Estado de leitura**: No acervo, **Lista de desejos** ou Não possuo.
_Evitar_: Status de compra, disponibilidade

**Estado de leitura**:
A etapa atual de leitura de um **Livro**: Não iniciado, Lendo, Pausado, Lido ou Abandonado.
_Evitar_: Status, fase

**Progresso de leitura**:
O avanço atual da leitora em um **Livro**, expresso por página atual (quando o total de páginas é conhecido) ou percentual direto (0–100%), sempre normalizável para percentual.
_Evitar_: Andamento, marcador

**Páginas lidas**:
O total acumulado de páginas lidas pela leitora em toda a **Biblioteca**, refletindo o estado atual de cada **Livro** com número de páginas conhecido: um **Livro** Lido conta todas as suas páginas, um **Livro** em Lendo, Pausado ou Abandonado conta até onde chegou o **Progresso de leitura**, e um **Livro** Não iniciado não conta. Por isso o total pode diminuir quando um **Livro** Lido volta a Lendo.
_Evitar_: Contador de páginas, páginas totais, total de páginas

**Avaliação**:
O julgamento opcional (0 ou 1 por **Livro**) atribuído pela leitora a partir do início da leitura (Lendo, Pausado, Lido ou Abandonado), composto por pontuação em estrelas (0,5 a 5,0 com meias estrelas) e/ou texto livre de impressão geral.
_Evitar_: Nota, review, classificação, resenha

**Média externa**:
Pontuação média agregada de leitores fora do aplicativo para a **Obra** correspondente a um **Livro** ou **Recomendação**, acompanhada da quantidade de votos e da fonte de origem; refere-se à **Obra** independentemente da **Edição** específica e não se confunde com a **Avaliação** pessoal.
_Evitar_: Nota externa, nota da API, avaliação externa, rating

**Favorito**:
Marcação afetiva opcional atribuída pela leitora a um **Livro** em Lendo, Pausado ou Lido, independente de pontuação em estrelas na **Avaliação**.
_Evitar_: Destaque, curtida, top

**Motivo de abandono**:
Razão opcional de seleção única (com texto curto livre) associada a um **Livro** em Abandonado, distinguindo rejeição de gosto de fatores temporários como Momento errado.
_Evitar_: Justificativa, causa de DNF

**Anotação**:
Registro livre de texto (do tipo Pensamento ou Citação, com referência opcional de **Progresso de leitura**) vinculado a um **Livro**, permitido em qualquer **Estado de leitura** ou **Situação de posse**.
_Evitar_: Comentário, resenha, diário

**Recomendação**:
Sugestão de leitura apresentada à leitora que existe fora da **Biblioteca** e só se torna um **Livro** se ela optar por salvá-la.
_Evitar_: Dica, indicação, sugestão
