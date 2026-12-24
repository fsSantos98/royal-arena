# AI_ENGINE_SPEC.md — Grandmaster Core & Chess Coach (Node.js v24)

Especificação técnica completa para uma engine de xadrez de nível competitivo (~2400+ Elo local) e um módulo pedagógico de análise e treinamento (**Chess Coach**), projetados para rodar em **Node.js v24 puro (zero dependências externas)**.

---

## 1. Arquitetura Geral & Orçamento de Performance (Node.js v24 / V8)

Para atingir alta profundidade tática em JavaScript/V8 sem Garbage Collection (GC) excessivo durante a busca:
- **Zero alocações por nó:** listas de lances pré-alocadas por `ply` (`Int32Array` de tamanho fixo, ex: `MAX_PLY * 256`), undo-stack em arrays tipados, sem criação de objetos `{ from, to }` dentro do loop de busca.
- **Lances codificados em inteiro 32-bit (SMI):**
  - Bits `0..5`: `from` (0..63)
  - Bits `6..11`: `to` (0..63)
  - Bits `12..14`: `piece` (1..6)
  - Bits `15..17`: `captured` (0..6)
  - Bits `18..20`: `promotion` (0..5)
  - Bits `21..23`: `flags` (en passant, roque, duplo avanço de peão)
- **Execução não-bloqueante:** a engine roda em `worker_threads` (ou `Worker` dedicado no backend) com protocolo simples de mensagens (`analyze`, `bestmove`, `stop`) e verificação periódica de tempo (`nodes & 2047 === 0`).

---

## 2. Representação de Tabuleiro & Hashing Zobrist

### 2.1 Tabuleiro Híbrido: Mailbox 64 (`Uint8Array`) + Listas de Peças / 0x88
- **Board principal:** `Uint8Array(64)` (ou `0x88` de 128 bytes para detecção O(1) de borda via `(sq & 0x88) === 0`).
  - No modelo Mailbox 64 + Bitboards `BigInt` auxiliares (ou `0x88` + `pieceList`), o V8 mantém `Uint8Array` em cache L1.
  - Recomenda-se **Mailbox 0x88 (`Uint8Array(128)`)** para geração de lances deslizantes sem tabelas de borda complexas, **ou** **Mailbox 64 (`Uint8Array(64)`) + Bitboards `BigInt` (64-bit)** para ataques de peões/cavalos/reis e máscaras de peões passados/colunas abertas em O(1).
- **Estado Incremental:**
  - `turn` (`0` = Brancas, `1` = Pretas)
  - `castling` (4 bits: `KQkq`)
  - `epSquare` (`-1` ou `0..63`)
  - `halfMoveClock` (regra dos 50 lances)
  - `mgScore`, `egScore`, `gamePhase` atualizados incrementalmente em `makeMove`/`unmakeMove` (ou recalculados rápido em O(32)).

### 2.2 Zobrist Hashing 64-bit (`BigInt`) & Transposition Table (TT)
Chaves Zobrist determinísticas (PRNG SplitMix64 com seed fixa) geradas na inicialização:
- `pieceKeys[12][64]` (`BigInt64Array` / `BigUint64Array`)
- `sideKey` (`BigInt`)
- `castlingKeys[16]` (`BigUint64Array`)
- `epKeys[8]` (`BigUint64Array` — apenas coluna `a..h` quando há captura en passant legal)

**Transposition Table (TT) sem objetos:**
- Tamanho potência de 2 (ex: `2^20` = 1.048.576 entradas ≈ 24 MB em TypedArrays paralelos ou `ArrayBuffer` único):
  - `ttKeys`: `BigUint64Array(SIZE)` (chave de 64 bits para evitar colisões)
  - `ttMoves`: `Int32Array(SIZE)` (melhor lance codificado em 32 bits)
  - `ttScores`: `Int16Array(SIZE)` (pontuação ajustada para distância de mate)
  - `ttDepths`: `Uint8Array(SIZE)` (profundidade restante)
  - `ttFlags`: `Uint8Array(SIZE)` (`EXACT = 1`, `LOWER_BOUND = 2`, `UPPER_BOUND = 3`, mais geração/idade `age`)
- **Ajuste de Mate na TT:** antes de gravar `score`, se `|score| > MATE_THRESHOLD`, somar/subtrair `ply` para que o valor armazenado seja relativo ao nó atual e não à raiz.

---

## 3. Motor de Busca ("Grandmaster Core")

### 3.1 Iterative Deepening & Gestão de Tempo
- Loop `depth = 1 .. maxDepth`:
  - Verifica `Date.now() - startTime >= softLimitMs` antes de iniciar nova iteração (não interrompe no meio de uma iteração salvo `hardLimitMs`, garantindo que haja sempre um lance válido da última profundidade completa).
  - **Gestão Adaptativa de Tempo:**
    - `softLimitMs`: ~40–60% do tempo alocado para o lance (se o melhor lance permanecer estável por várias profundidades, pode encerrar mais cedo).
    - `hardLimitMs`: limite rígido verificado a cada 2048 nós (`(nodes & 2047) === 0`).

### 3.2 Aspiration Windows
- A partir de `depth >= 4`, em vez de buscar com `[-INF, +INF]`:
  - Inicia janela estreita `[prevScore - delta, prevScore + delta]` (ex: `delta = 25` cp).
  - Em caso de *fail-low* (`score <= alpha`) ou *fail-high* (`score >= beta`), dobra `delta` (`delta *= 2`) e rebusca o lado que falhou; se falhar novamente com margem ampla, abre para `[-INF, +INF]`.

### 3.3 Principal Variation Search (PVS / Negamax Alpha-Beta)
- O primeiro lance (PV/Hash move) é buscado com janela completa `(-beta, -alpha)`.
- Lances subsequentes são buscados primeiro com **Zero Window** `(-alpha - 1, -alpha)`.
- Se `score > alpha && score < beta` (e não foi reduzido ou falhou alto na redução), rebusca com janela completa `(-beta, -alpha)`.

### 3.4 Quiescence Search (QS)
- Chamada quando `depth <= 0` para eliminar o *efeito horizonte*:
  - Calcula `standPat = evaluate()`. Se `standPat >= beta`, retorna `beta` (fail-high). Se `standPat > alpha`, `alpha = standPat`.
  - **Delta Pruning:** se `standPat + PIECE_VALUE[captured] + 200 < alpha` (fora de finais de peões/promoções), poda a captura.
  - **Lances gerados na QS:**
    1. Todas as **capturas** (ordenadas por MVV-LVA; opcionalmente filtrar capturas claramente perdedoras com SEE < 0).
    2. **Promoções** (especialmente Dama e Cavalo).
    3. **Xeques** (limitado aos primeiros 1–2 plies de QS para evitar explosão combinatória, ou quando o rei adversário está exposto).

### 3.5 Técnicas Avançadas de Poda e Extensão
1. **Null Move Pruning (NMP):**
   - Condições: `!inCheck && !isPV && depth >= 3 && hasNonPawnMaterial(sideToMove)` (proteção contra *Zugzwang* em finais de peões).
   - Redução adaptativa: `R = depth >= 6 ? 3 : 2` (ou `R = 2 + Math.floor(depth / 6)`).
   - Faz o lance nulo (inverte `turn`, limpa `epSquare`, atualiza Zobrist), busca com janela `(-beta, -beta + 1)` a `depth - 1 - R`. Se `score >= beta`, retorna `beta`.
2. **Late Move Reductions (LMR):**
   - Aplicado após os primeiros lances terem sido testados (ex: `movesSearched >= 3 && depth >= 3`).
   - **Nunca reduzir:** lances em `inCheck`, lances que dão **xeque**, **capturas**, **promoções**, e **Killer Moves**.
   - Fórmula logarítmica (pré-computada em tabela `LMR_TABLE[64][64]`):
     `R = Math.floor(0.75 + Math.log(depth) * Math.log(movesSearched) / 2.25)` (mínimo `1`, limitado para não cair direto abaixo de `1`).
   - Busca com Zero Window a `depth - 1 - R`; se `score > alpha`, rebusca a `depth - 1` com Zero Window (e janela cheia se `> alpha && < beta` em PV).
3. **Check Extensions:**
   - Se o lado a jogar está em xeque (`inCheck`), estende `+1` ply (`depth += 1`, com limite de segurança para evitar loops infinitos em xeques perpétuos).
4. **Reverse Futility Pruning (Static Null Move) & Futility Pruning (Opcional/Recomendado):**
   - Em nós não-PV a `depth <= 3`, se `staticEval - 120 * depth >= beta`, retorna `staticEval`.

---

## 4. Ordenação de Lances (Move Ordering)

A eficiência do Alpha-Beta/PVS depende diretamente da ordem em que os lances são testados. Cada lance recebe um `score` inteiro de prioridade:

| Prioridade | Categoria | Pontuação Sugerida | Detalhes |
| :--- | :--- | :--- | :--- |
| **1º** | **Hash Move (TT)** | `10_000_000` | Lance armazenado na Transposition Table para a chave Zobrist atual. |
| **2º** | **Promoções** | `9_000_000 + promoVal` | Promoção a Dama (`+900`), Cavalo (`+320`), Torre, Bispo. |
| **3º** | **Capturas Boas (MVV-LVA)** | `8_000_000 + MVV_LVA[victim][attacker]` | Most Valuable Victim - Least Valuable Attacker (ex: Peão toma Dama > Dama toma Dama > Dama toma Peão). |
| **4º** | **Killer Moves (2 slots/ply)** | `7_000_000` (Slot 0) / `6_900_000` (Slot 1) | Lances quietos que causaram *beta-cutoff* no mesmo `ply`. |
| **5º** | **History Heuristic** | `0 .. 1_000_000` | `history[side][from][to] += depth * depth` em *cutoffs* quietos (normalizado/envelhecido se exceder limite). |

*Nota:* Em vez de `Array.prototype.sort()`, usar **Selection Sort incremental** (encontrar o maior `score` restante e trocar para a posição `i` no loop), pois na maioria dos nós um *beta-cutoff* ocorre nos primeiros 1–3 lances.

---

## 5. Avaliação Posicional — Tapered Eval (Estilo PeSTO + Termos Posicionais)

### 5.1 Valores Base e Fase de Jogo (PeSTO — Ronald Friederich)
Valores em centipawns para **Midgame (`mg`)** e **Endgame (`eg`)**:

```js
// Ordem: [Peão, Cavalo, Bispo, Torre, Dama, Rei]
const MG_VALUE = [82, 337, 365, 477, 1025, 0];
const EG_VALUE = [94, 281, 297, 512,  836, 0];

// Pesos de fase: Peão=0, Cavalo=1, Bispo=1, Torre=2, Dama=4, Rei=0 (Total inicial = 24)
const PHASE_WEIGHT = [0, 1, 1, 2, 4, 0];
```

**Interpolação Tapered:**
```js
const mgPhase = Math.min(gamePhase, 24);
const egPhase = 24 - mgPhase;
const finalEval = Math.trunc((mgScore * mgPhase + egScore * egPhase) / 24);
```

### 5.2 Piece-Square Tables (PSTs MG/EG estilo PeSTO)
As tabelas de 64 casas devem ser indexadas da perspectiva das Brancas (ex: `rank 8` no índice `0..7` até `rank 1` no índice `56..63`), espelhando para as Pretas com `sq ^ 56`.
- **Peões:** MG premia avanço central (`d4/e4/d5/e5`) e escudo do roque (`f2/g2/h2`); EG premia fortemente o avanço rumo à 7ª/8ª fileira.
- **Cavalos:** MG e EG premiam centralização (`c3..f6`) e penalizam severamente bordas/cantos (`a1/h1/a8/h8`).
- **Bispos:** MG premia diagonais longas e fianqueto (`b2/g2`); EG valoriza centralização.
- **Torres:** MG premia colunas centrais/roque; EG premia 7ª fileira e atividade.
- **Dama:** MG penaliza desenvolvimento prematuro muito avançado; EG premia centralização.
- **Rei:** MG premia segurança nos cantos do roque (`g1/h1/b1/c1`) e penaliza centro aberto; EG inverte completamente, premiando o rei centralizado e ativo (`d4/e4/d5/e5`).

### 5.3 Termos Posicionais Complementares (Refinamento Estratégico & Didático)
Para jogar no mais alto nível e alimentar o módulo **Chess Coach** com conceitos claros:
1. **Par de Bispos:** `+30 MG / +45 EG` quando o lado possui ambos os bispos (casas claras e escuras).
2. **Torres em Colunas Abertas / Semi-abertas:**
   - Coluna totalmente aberta (sem peões): `+22 MG / +18 EG`.
   - Coluna semi-aberta (sem peão amigo, com peão inimigo): `+12 MG / +10 EG`.
3. **Torre na 7ª Fileira (2ª para Pretas):** `+25 MG / +35 EG` (especialmente se houver peões inimigos na 7ª ou rei preso na 8ª).
4. **Estrutura de Peões:**
   - **Peão Passado:** bônus progressivo por fileira avançada (ex: `[0, 10, 18, 30, 50, 80, 120, 0]` em EG, metade em MG), amplificado se protegido ou com caminho livre.
   - **Peão Isolado:** `-12 MG / -15 EG` (sem peões amigos nas colunas adjacentes).
   - **Peão Dobrado:** `-10 MG / -18 EG` por peão extra na mesma coluna.
5. **Mobilidade:** contagem rápida de casas pseudo-legais seguras para Cavalos, Bispos, Torres e Damas (evitando casas atacadas por peões inimigos), multiplicada por peso pequeno (`2–4` cp por casa).
6. **Segurança do Rei (Midgame):**
   - **Escudo de Peões (Pawn Shield):** bônus para peões amigos imediatamente à frente do rei (`+12` na 2ª fileira, `+6` na 3ª) e penalidade por colunas abertas adjacentes ao rei (`-20 MG`).
   - **Zona de Ataque ao Rei:** contagem de peças inimigas (Dama, Torre, Bispo, Cavalo) atacando o anel 3x3 ao redor do rei; penalidade não-linear quando `attackers >= 2`.

---

## 6. Livro de Aberturas ECO & Níveis de Força (Elo 800 a 2400+)

### 6.1 Livro de Aberturas de Grandes Mestres (Formato Compacto em Memória)
Armazenado como mapa `ZobristHash (ou FEN normalizado) -> Array<{ moveUci, weight, eco, namePt }>`:
- Resposta instantânea (`< 1 ms`) nos primeiros 6–12 lances teóricos, com seleção ponderada (`weight`) para variedade natural sem perder solidez.
- **Repertório Mínimo Obrigatório (Códigos ECO):**
  - **C60–C99 — Abertura Espanhola (Ruy Lopez):** `1.e4 e5 2.Nf3 Nc6 3.Bb5` (Defesa Morphy `3...a6`, Berlim `3...Nf6`).
  - **C50–C59 — Abertura Italiana:** `1.e4 e5 2.Nf3 Nc6 3.Bc4` (Giuoco Piano `3...Bc5`, Dois Cavalos `3...Nf6`).
  - **B20–B99 — Defesa Siciliana:** `1.e4 c5` (Najdorf `5...a6`, Clássica `5...Nc6`, Dragão `5...g6`).
  - **D06–D69 — Gambito da Dama:** `1.d4 d5 2.c4` (Recusado `2...e6`, Eslava `2...c6`, Aceito `2...dxc4`).
  - **C00–C19 — Defesa Francesa:** `1.e4 e6 2.d4 d5` (Clássica, Winawer `3...Bb4`, Tarrasch `3.Nd2`).
  - **B10–B19 — Defesa Caro-Kann:** `1.e4 c6 2.d4 d5` (Clássica `3...Bf5`, Avanço `3.e5`).
  - **D02 / A45 — Sistema Londres:** `1.d4 d5 2.Bf4` (e contra `1...Nf6 2.Bf4`).
  - **E60–E99 — Defesa Índia do Rei:** `1.d4 Nf6 2.c4 g6 3.Nc3 Bg7 4.e4 d6`.

### 6.2 Calibração dos 5 Níveis de Força

| Nível | Elo Alvo | `maxDepth` | `maxTimeMs` | Livro ECO | Ruído / MultiPV | Comportamento |
| :--- | :--- | :---: | :---: | :---: | :--- | :--- |
| `BEGINNER_800` | ~800 | `2` | `150` | Apenas 2 lances | Ruído alto (`±180 cp`), chance de escolher 2º/3º melhor lance (MultiPV=4) | Simula erros humanos típicos de iniciante (deixa táticas de 2+ lances passar, mas não entrega peças gratuitamente o tempo todo). |
| `CLUB_1200` | ~1200 | `4` | `350` | Até 4 lances | Ruído médio (`±80 cp`), MultiPV=3 (30% chance de lance subótimo leve) | Joga desenvolvimento básico e captura peças penduradas em 1–2 lances, mas erra combinações longas. |
| `ADVANCED_1600` | ~1600 | `6` | `800` | Até 6 lances | Ruído baixo (`±25 cp`), MultiPV=2 (15% chance) | Sólido taticamente, entende estrutura de peões e segurança do rei. |
| `MASTER_2000` | ~2000 | `10` | `2000` | Completo | Ruído mínimo (`±5 cp`) ou `0` | Busca profunda com PVS/LMR/NMP completos; joga como Mestre FIDE/Nacional. |
| `GRANDMASTER_2400` | ~2400+ | `20` (limitado por tempo) | `4000–6000` | Completo | **Zero ruído (`0 cp`)**, força máxima | Toda a potência de PVS + Aspiration + TT + NMP + LMR + Tapered Eval. |

---

## 7. Módulo Chess Coach & Aprendizado

O **Chess Coach** transforma a avaliação numérica da engine em feedback visual e didático em português.

### 7.1 Conversão Centipawns → Win% (Padrão Lichess)
Sempre normalizada do ponto de vista de quem jogou o lance (`cp` positivo = vantagem para o jogador; valores de mate mapeados para `±10000` ou Win% = `100%` / `0%`):

```js
function cpToWinPercent(cp) {
  const clamped = Math.max(-10000, Math.min(10000, cp));
  return 50 + 50 * (2 / (1 + Math.exp(-0.00368208 * clamped)) - 1);
}
```

Calcula-se `winLoss = winBefore - winAfter` (onde `winBefore` é a chance de vitória com o melhor lance da engine na posição anterior, e `winAfter` é a chance de vitória após o lance efetivamente jogado).

### 7.2 Classificação de Lances por Perda de Win%

| Classificação | Símbolo | Critério (`winLoss` e contexto) | Cor UI Sugerida |
| :--- | :---: | :--- | :--- |
| `BRILLIANT` | `!!` | `winLoss <= 0` **e** sacrifício de material (`materialAfter < materialBefore`) que mantém ou melhora a vantagem decisiva, sendo difícil de encontrar (melhor lance único ou quase único). | Ciano (`#1baca6`) |
| `GREAT` | `!` | `winLoss <= 0.5` **e** o melhor lance tem uma vantagem clara sobre a 2ª melhor opção (`secondBestWin - bestWin >= 8%`), virando ou salvando a partida. | Azul (`#5c8bb0`) |
| `BEST` | `★` | O lance jogado é idêntico ao #1 da engine (`move === bestMove`) ou `winLoss <= 0.2%`. | Verde (`#81b64c`) |
| `EXCELLENT` | `✓` | `0.2% < winLoss <= 2.0%` | Verde Claro (`#96bc4b`) |
| `GOOD` | `•` | `2.0% < winLoss <= 5.0%` | Cinza/Verde (`#95af8a`) |
| `INACCURACY` | `?!` | `5.0% < winLoss <= 10.0%` | Amarelo (`#f0c15c`) |
| `MISTAKE` | `?` | `10.0% < winLoss <= 15.0%` | Laranja (`#e6912c`) |
| `BLUNDER` | `??` | `winLoss > 15.0%` (ou permite mate forçado que não existia) | Vermelho (`#ca3431`) |

### 7.3 Setas Visuais (`bestMoveArrow` e `threatArrow`)
Após a análise do lance do usuário (ou sob demanda no botão "Dica"):
- **`bestMoveArrow`:** `{ from, to, color: 'green' }` — indica o melhor lance que deveria ter sido jogado (exibido quando `winLoss > 5%` ou no modo Dica).
- **`threatArrow`:** `{ from, to, color: 'red' }` — obtida rodando uma busca rápida (ou checando o melhor lance da resposta adversária após o lance do usuário / após um lance nulo) para mostrar **o que o adversário ameaça fazer**.

### 7.4 Motor de Explicações Pedagógicas em Português
O gerador de explicações compara os componentes da avaliação e a PV (Principal Variation) antes e depois do lance para produzir frases claras e acionáveis:
1. **Peça Pendurada / Tática:**
   - Se a PV do adversário captura uma peça sem compensação (SEE < 0): *"Atenção: esse lance deixa seu(sua) [Peça] em [casa] desprotegido(a) (ou permite um garfo/cravada)."*
   - Se deixou escapar um ganho tático: *"Você deixou escapar uma tática! Jogando [BestMove], você ganharia material ou atacaria o rei."*
2. **Controle do Centro:**
   - Avaliação dos quadrados centrais (`d4, e4, d5, e5` e centro estendido): *"Excelente controle do centro com [Move], restringindo as peças adversárias."* / *"Evite ceder o centro sem necessidade; considere disputar as casas centrais com peões ou peças."*
3. **Desenvolvimento & Abertura:**
   - Nos primeiros 10 lances, se mover a mesma peça várias vezes ou atrasar cavalos/bispos: *"Na abertura, priorize desenvolver seus cavalos e bispos antes de mover a mesma peça duas vezes ou sair cedo com a Dama."*
4. **Segurança do Rei & Roque:**
   - Se o rei permanece no centro com colunas abertas ou perde o escudo de peões: *"Cuidado com a segurança do seu Rei! Considere fazer o roque em breve para protegê-lo."* / *"Avançar os peões na frente do seu Rei roqueado enfraqueceu a defesa."*
5. **Estrutura de Peões & Finais:**
   - Criação de peão passado, isolado ou dobrado: *"Esse lance cria um peão passado poderoso em [casa]!"* / *"Atenção: essa troca deixou seus peões dobrados/isolados."*

### 7.5 Modos de Treinamento Integrados
- **Treinador de Aberturas:** o usuário escolhe uma linha ECO (ex: *Siciliana Najdorf* ou *Italiana*); o Coach valida cada lance contra o livro, mostra o nome da variante em tempo real e corrige desvios imediatos.
- **Puzzles Táticos:** posições temáticas (Garfo, Cravada, Espeto, Ataque Descoberto, Mate em 2/3) validadas pela própria engine (`GRANDMASTER_2400` em profundidade fixa), garantindo que a solução única tenha vantagem clara (`>= +200 cp` ou mate) e explicando o motivo tático ao acertar ou errar.
