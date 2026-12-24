# Royal Checkers Arena — Documento de Arquitetura

> **Versão:** 1.0.0  
> **Plataforma:** 3º Jogo Oficial do ecossistema **Royal Strategy Arena** (`royal-arena`)  
> **Runtime:** Node.js `>=24.0.0` (ES Modules nativos, **zero dependências externas**)  
> **Persistência:** `node:sqlite` (`DatabaseSync` em `santmenu.db` / `ROYAL_ARENA_DB` / `data/checkers.db`)  
> **Transporte:** HTTP/1.1 REST + Server-Sent Events (`text/event-stream`) compatível com `/api/*` e `/checkers/api/*`  
> **Front-end:** HTML5 + CSS3 + Vanilla JS (ES Modules), renderização 60fps (CSS 3D / SVG), Web Audio API  

---

## 1. Visão Geral & Stack Tecnológica

O **Royal Checkers Arena** é uma plataforma completa de Damas (variante **Brasileira 8×8** padrão e **Clássica 8×8**) projetada para execução local com **zero atrito** (`npm start` sem necessidade de `npm install`), integrando:

- Motor de regras puro e determinístico para Damas Brasileiras (lei da maioria, dama voadora, captura para trás, promoção apenas ao parar) e Damas Clássicas (Americanas/Inglesas);
- Motor de Inteligência Artificial escalonável (`800` a `2400` Elo) baseado em **PVS/Alpha-Beta + Iterative Deepening + Quiescence Search + Zobrist Transposition Table**;
- Módulo **Coach em tempo real** com setas táticas SVG, barra de avaliação, classificação de lances em português e explicações didáticas;
- Modos **Quick Match**, **Coach Mode**, **Boss Rush** (desafio progressivo contra os 5 níveis de IA), **Puzzle Trainer** (12+ golpes táticos curados), **Torneios** e **Multiplayer LAN** via SSE;
- Integração nativa ao gateway unificado `royal-arena/server.js` sob `/checkers/` e compatibilidade com banco compartilhado (`santmenu.db`).

| Camada | Tecnologia / API Nativa | Responsabilidade |
| :--- | :--- | :--- |
| **Runtime & HTTP** | `node:http`, `node:fs`, `node:os`, `node:crypto` | Servidor estático, API REST JSON e streams SSE com heartbeat |
| **Persistência** | `node:sqlite` (`DatabaseSync`, WAL, FK) | Perfil, Arena Coins, transações, histórico, puzzles e torneios |
| **Motor de Regras** | Pure JS (Mailbox 64 + Zobrist 64-bit) | Regras `BRAZILIAN` e `CLASSIC`, DFS de capturas, notação, `perft` |
| **IA & Coach** | PVS/Alpha-Beta, Quiescence, PST, TT | Engine 5 níveis, avaliação posicional, Coach PT-BR, Puzzles |
| **Front-end** | HTML5, CSS3 (Neon Cyber-Luxury), JS ESM | Tabuleiro 8×8 60fps, peças 3D/SVG, multi-captura, setas SVG, áudio |
| **Testes** | `node:test` + `node:assert/strict` | Testes unitários de regras, `perft`, IA, Coach, SQLite e E2E HTTP/SSE |

---

## 2. Arquitetura de Diretórios

```text
royal-arena/checkers/
├── package.json                        # Manifest ESM ("type": "module"), Node >=24, zero deps
├── ARCHITECTURE.md                     # Este documento de arquitetura e contratos
├── data/
│   └── checkers.db                     # Fallback local caso ROYAL_ARENA_DB / santmenu.db não existam
├── src/
│   ├── server.js                       # Entrypoint HTTP (createAppServer / startServer), static + /api/*
│   ├── engine/                         # Motor puro de regras (zero I/O, zero dependências de servidor)
│   │   ├── constants.js                # Cores, peças (w/W/b/B), máscaras de casas escuras, fileiras
│   │   ├── board.js                    # Estado CheckersState, conversões 0..63 <-> a8..h1, clone
│   │   ├── zobrist.js                  # Chaves Zobrist 64-bit (BigInt) por peça/casa/turno/variante
│   │   ├── movegen.js                  # Gerador DFS de capturas simples/cadeia, lei da maioria, dama voadora
│   │   ├── rules.js                    # Aplicação de lance, promoção, 20 lances de damas, repetição tripla
│   │   ├── notation.js                 # Notação algébrica ("c3-d4", "c3xe5xg7") e exportação PDN
│   │   └── perft.js                    # Perft & divide para validação matemática do movegen
│   ├── ai/                             # Inteligência Artificial, Coach & Puzzles
│   │   ├── eval.js                     # Avaliação posicional (material, centro, base, bordas, diagonal, mobilidade)
│   │   ├── search.js                   # Iterative Deepening, PVS/Alpha-Beta, Quiescence, TT, Killers, History
│   │   ├── personalities.js            # 5 perfis (BEGINNER_800 .. GRANDMASTER_2400) + botReaction PT-BR
│   │   ├── coach.js                    # Análise de posição/lance, setas SVG, classificação BRILLIANT..BLUNDER
│   │   └── puzzles.js                  # Catálogo com 12+ puzzles táticos (2x1, sacrifícios, finais) + validador
│   └── server/                         # Camada de aplicação, persistência e transporte
│       ├── db.js                       # Conexão node:sqlite, DDL arena_checkers_*, WAL & seed
│       ├── profileStore.js             # Perfil, Elo dinâmico, XP/nível, Arena Coins e transações
│       ├── gameManager.js              # Sessões QUICK_MATCH, COACH_MODE, BOSS_RUSH, relógios e SSE
│       ├── puzzleManager.js            # Fluxo PUZZLE_TRAINER, rating tático e progresso persistido
│       ├── tournamentManager.js        # Torneios locais (Copa Arena / Suíço), rodadas, desempate e prêmios
│       ├── roomManager.js              # Salas LAN multiplayer, códigos, revanche e SSE em tempo real
│       └── router.js                   # Roteador REST + SSE (/api/*), validação e tratamento de erros
├── public/                             # Front-end Gamer Mobile-first (Neon Cyber-Luxury)
│   ├── index.html                      # Shell responsivo (Header HUD, Arena Tabuleiro, Painéis laterais/tabs)
│   ├── css/
│   │   ├── tokens.css                  # Paleta Cyber-Luxury (#070a12, neon cyan, gold, magenta), fontes
│   │   ├── layout.css                  # Grid responsivo desktop (3 colunas) e mobile-first (stack + bottom bar)
│   │   ├── board.css                   # Tabuleiro 8×8, casas escuras/claras, peças 3D/SVG, coroa neon, caminhos
│   │   ├── hud.css                     # Eval bar, relógios, botReaction bubble, Boss Rush HUD, cards
│   │   └── modals.css                  # Novo jogo, torneios, puzzles, replay, lobby LAN, histórico
│   └── js/
│       ├── app.js                      # Estado global, orquestração de modos e binding de eventos
│       ├── api.js                      # Cliente Fetch relativo (./api/*) compatível com / e /checkers/
│       ├── sse.js                      # Cliente EventSource resiliente com reconexão exponencial
│       ├── boardView.js                # Renderização 60fps, seleção passo-a-passo multi-captura, setas SVG
│       ├── coachHud.js                 # Barra de avaliação, badges em português, dicas e análise pós-mão
│       ├── clock.js                    # Relógio digital 60fps via requestAnimationFrame + sincronização server
│       ├── sound.js                    # Web Audio API (move, capture, chain, king, hint, tick, victory)
│       ├── tournamentView.js           # UI de criação, tabela de classificação e rodadas de torneio
│       ├── puzzleView.js               # UI de Puzzles táticos com streak e dicas progressivas
│       └── lanLobby.js                 # UI de salas LAN, cópia de link/IP local e status de conexão
└── tests/
    ├── engine.brazilian.test.js        # Lei da maioria, dama voadora, captura p/ trás, promoção só ao parar, 20 lances
    ├── engine.classic.test.js          # Regras clássicas, captura frontal, dama 1 casa, promoção imediata
    ├── ai.search.test.js               # Busca tática (golpe 2x1, quiescence, profundidades e personalidades)
    ├── coach.puzzles.test.js           # Classificação de lances, setas e validação dos 12+ puzzles
    ├── db.tournament.test.js           # SQLite schema, perfil/coins, Boss Rush e torneios
    └── api.e2e.test.js                 # Testes integrados HTTP + SSE (solo, puzzles, torneios, LAN)
```

---

## 3. Fluxo de Dados & Arquitetura em Tempo Real

```mermaid
flowchart LR
    UI["Front-end Neon Cyber-Luxury (public/)"] -->|"REST Fetch (./api/*)"| Gateway["royal-arena/server.js (/checkers/*) ou Standalone"]
    Gateway -->|"Dispatch (/api/*)"| Router["src/server/router.js"]
    Router --> GM["gameManager / puzzleManager / tournamentManager / roomManager"]
    GM -->|"Geração & Validação"| Engine["src/engine/* (BRAZILIAN | CLASSIC)"]
    GM -->|"Busca PVS & Análise"| AI["src/ai/* (Search + Eval + Coach)"]
    GM -->|"Leitura/Gravação"| DB["node:sqlite (santmenu.db / checkers.db)"]
    GM -->|"Push Eventos SSE"| SSE["GET /api/game/stream | /api/rooms/:code/stream"]
    SSE -->|"snapshot, state, bot_move, coach, clock, game_over"| UI
```

### Compatibilidade de Prefixos (`/api/*` vs `/checkers/api/*`)

O aplicativo opera de forma idêntica em dois cenários sem configuração manual:

1. **Modo Gateway (`royal-arena/server.js`):** o servidor unificado intercepta requisições que começam com `/checkers/`, remove o prefixo `/checkers` (`req.url = rawUrl.slice('/checkers'.length) || '/'`) e delega para `checkersServer.emit('request', req, res)`.
   - Uma chamada externa para `/checkers/api/profile` chega ao `router.js` como `/api/profile`.
   - No front-end (`public/js/api.js` e `sse.js`), todas as chamadas usam caminhos relativos (`./api/profile`, `./api/game/stream?gameId=...`), resolvendo automaticamente para `/checkers/api/...` quando servido em `/checkers/` e para `/api/...` no modo standalone (`node src/server.js`).
2. **Defesa adicional no Router:** `router.js` também normaliza qualquer prefixo `/checkers/api/` para `/api/` antes do matching de rotas, garantindo compatibilidade mesmo se o proxy reverso preservar o prefixo.

---

## 4. Motor de Regras, Estado e Notação (`src/engine/`)

### 4.1 Sistema de Coordenadas do Tabuleiro 8×8

- Array linear `board` de **64 posições** (`0..63`), em ordem row-major a partir do topo esquerdo:
  - Índice `0` = **`a8`** (`row = 0, col = 0`)
  - Índice `7` = **`h8`** (`row = 0, col = 7`)
  - Índice `56` = **`a1`** (`row = 7, col = 0`)
  - Índice `63` = **`h1`** (`row = 7, col = 7`)
- Fórmulas de conversão:
  - `row = Math.floor(sq / 8)`, `col = sq % 8`
  - `sq = row * 8 + col`
  - **Casas escuras jogáveis:** exatamente as 32 casas onde `(row + col) % 2 === 1`.
    - Ex.: `a8` (`0 + 0 = 0`) é **clara**; `b8` (`0 + 1 = 1`) é **escura** (`sq = 1`); `a1` (`7 + 0 = 7`) é **escura** (`sq = 56`); `c3` (`row = 5, col = 2`, `5 + 2 = 7`) é **escura** (`sq = 42`).
- Disposição inicial padrão (12 peças por lado nas casas escuras):
  - **Pretas (`b`):** fileiras 8, 7 e 6 (`row` `0, 1, 2`) — 12 pedras.
  - **Centro vazio:** fileiras 5 e 4 (`row` `3, 4`) — 8 casas escuras livres.
  - **Brancas (`w`):** fileiras 3, 2 e 1 (`row` `5, 6, 7`) — 12 pedras.
  - **Turno inicial:** sempre as **Brancas (`w`)** movem primeiro, avançando para cima (`row` decrescente até `row = 0`, fileira `8`). Pretas (`b`) avançam para baixo (`row` crescente até `row = 7`, fileira `1`).

### 4.2 Peças & Representação de Estado (`CheckersState`)

| Símbolo | Significado | Cor | Tipo |
| :--- | :--- | :--- | :--- |
| `'w'` | Pedra Branca (Clara) | `w` | Pedra |
| `'W'` | Dama Branca (Clara) | `w` | Dama |
| `'b'` | Pedra Preta (Escura) | `b` | Pedra |
| `'B'` | Dama Preta (Escura) | `b` | Dama |
| `null` | Casa vazia | — | — |

```ts
interface CheckersMove {
  from: number;          // Índice inicial (0..63)
  to: number;            // Índice final (0..63)
  path: number[];        // Sequência completa de casas visitadas: [sq0, sq1, ...] (sq0 === from, último === to)
  captures: number[];    // Índices das peças adversárias capturadas na ordem do salto
  promoted: boolean;     // true se uma pedra virou Dama ao término deste lance
  notation: string;      // Ex.: "c3-d4" (movimento simples) ou "c3xe5xg7" (captura simples/em cadeia)
}

interface CheckersState {
  variant: 'BRAZILIAN' | 'CLASSIC';
  board: ( 'w' | 'W' | 'b' | 'B' | null )[]; // Tamanho fixo 64
  turn: 'w' | 'b';
  moveNumber: number;                        // Número do lance completo (inicia em 1)
  ply: number;                               // Total de meios-lances executados
  queenMovesWithoutAction: number;           // Contador de meios-lances seguidos apenas com Damas, sem captura nem movimento de pedra
  zobristHash: string;                       // Hash 64-bit em hex (16 chars) para TT e repetição tripla
  positionCounts: Record<string, number>;    // Mapa zobristHash -> ocorrências na partida
  legalMoves: CheckersMove[];                // Todos os lances legais pré-calculados para o turno atual
  lastMove: CheckersMove | null;
  status: 'IN_PROGRESS' | 'FINISHED';
  winner: 'w' | 'b' | 'DRAW' | null;
  termination:
    | 'ELIMINATION'        // Adversário sem nenhuma peça
    | 'NO_LEGAL_MOVES'     // Adversário bloqueado (sem lances legais)
    | 'TWENTY_MOVE_RULE'   // 20 lances seguidos de damas (40 plies) sem captura ou lance de pedra
    | 'THREEFOLD_REPETITION' // Mesma posição (tabuleiro + turno) ocorreu 3 vezes
    | 'RESIGNATION'
    | 'TIMEOUT'
    | 'AGREEMENT'
    | null;
  counts: {
    wMen: number;
    wQueens: number;
    bMen: number;
    bQueens: number;
  };
  history: CheckersMove[];
}
```

### 4.3 Variantes Suportadas (`BRAZILIAN` vs `CLASSIC`)

| Regra | `BRAZILIAN` (Damas Brasileiras 8×8 — Padrão) | `CLASSIC` (Damas Americanas/Inglesas 8×8) |
| :--- | :--- | :--- |
| **Tabuleiro & Peças** | 8×8 (32 casas escuras), 12 peças por lado (`a1` escura) | 8×8 (32 casas escuras), 12 peças por lado (`a1` escura) |
| **Movimento da Pedra** | 1 casa na diagonal **apenas para frente** | 1 casa na diagonal **apenas para frente** |
| **Captura da Pedra** | 1 salto diagonal **para frente e para trás** | 1 salto diagonal **apenas para frente** |
| **Movimento da Dama** | **Dama Voadora:** qualquer nº de casas livres na diagonal (frente e trás) | **Dama Curta:** exatamente 1 casa na diagonal (frente e trás) |
| **Captura da Dama** | **Dama Voadora:** salta peça adversária a qualquer distância na diagonal e pode pousar em **qualquer casa vazia após a peça** na mesma linha | **Dama Curta:** salta peça adjacente para a casa vazia imediatamente posterior (frente e trás) |
| **Obrigatoriedade de Captura** | **Sim** (se existir captura, lances sem captura são ilegais) | **Sim** (se existir captura, lances sem captura são ilegais) |
| **Lei da Maioria** | **Sim:** apenas sequências que capturam o **número máximo global de peças** na posição são legais (empates de quantidade são todos permitidos; não há critério extra de qualidade Dama vs Pedra) | **Não:** o jogador pode escolher qualquer sequência de captura disponível, desde que complete toda a cadeia possível para o caminho escolhido |
| **Múltiplas Capturas (Cadeia)** | Obrigatório continuar saltando enquanto houver captura válida; proibido saltar a mesma peça adversária duas vezes na mesma jogada (peças capturadas permanecem no tabuleiro como obstáculos virtuais até o fim da cadeia e são removidas juntas ao final) | Obrigatório continuar saltando enquanto houver captura válida; proibido saltar a mesma peça duas vezes |
| **Promoção (Coroação)** | **Somente ao parar na última fileira.** Se uma pedra atinge a fileira de coroação durante uma cadeia de capturas e precisa continuar capturando para trás, ela permanece pedra e **não** é promovida | **Imediata ao atingir a última fileira.** Ao pousar na última fileira durante uma captura, a pedra promove para Dama e o turno **encerra imediatamente** |
| **Regra de Empate (Damas)** | **20 lances seguidos** (`queenMovesWithoutAction >= 40` plies) em que ambos os lados movem apenas damas sem captura nem movimento de pedra | `queenMovesWithoutAction >= 80` plies (40 lances sem progresso) |
| **Repetição Tripla** | **Sim** (3 ocorrências da mesma chave Zobrist) | **Sim** (3 ocorrências da mesma chave Zobrist) |

#### Detalhes de Implementação do `movegen.js` (Lei da Maioria + Dama Voadora)

1. Para cada peça do jogador da vez (`turn`), executa-se uma busca em profundidade (DFS) recursiva de capturas (`findCaptureChains`):
   - Mantém `capturedMask` (ou `Set` de índices já saltados na cadeia atual) para garantir que nenhuma peça seja saltada duas vezes.
   - **Pedra (`BRAZILIAN`):** testa as 4 direções diagonais `(dr, dc) ∈ {(-1,-1), (-1,1), (1,-1), (1,1)}`. Se a casa adjacente contém peça adversária ainda não capturada e a casa imediatamente seguinte está vazia, avança recursivamente.
   - **Dama (`BRAZILIAN`):** em cada uma das 4 diagonais, percorre casas livres até encontrar a primeira peça. Se for adversária (e não estiver em `capturedMask`), explora **cada casa vazia consecutiva** além dela antes da próxima peça/borda como ponto de pouso; se a partir daquela casa existir uma continuação de captura, todas as cadeias máximas a partir dali são ramificadas; se nenhuma casa de pouso permite nova captura, todas as casas vazias além da peça capturada encerram a cadeia como folhas válidas.
2. Após coletar todas as cadeias máximas locais de todas as peças:
   - Na variante `BRAZILIAN`: calcula `maxCap = max(move.captures.length)`. Se `maxCap > 0`, retorna **exclusivamente** os lances com `captures.length === maxCap`.
   - Na variante `CLASSIC`: se houver qualquer captura (`moves.some(m => m.captures.length > 0)`), retorna todas as cadeias de captura completas (folhas da DFS), ignorando lances simples.
3. Deduplicação: dois caminhos distintos de Dama Voadora que partem da mesma casa, capturam o mesmo conjunto ordenado de peças e param na mesma casa geram no máximo 1 entrada por `path` único.

### 4.4 Notação Algébrica

- **Movimento simples:** `<origem>-<destino>` → Ex.: `c3-d4`, `b8-a7`.
- **Captura simples ou em cadeia:** `<origem>x<pouso1>x<pouso2>...` → Ex.: `c3xe5`, `c3xe5xg7`.
- Todas as casas intermediárias visitadas no `path` são registradas em `notation` para que o Front-end destaque o trajeto completo e o Replay reconstrua a animação salto a salto.

---

## 5. Persistência Local SQLite (`santmenu.db` / `ROYAL_ARENA_DB`)

O módulo `src/server/db.js` utiliza `DatabaseSync` de `node:sqlite` com `PRAGMA journal_mode = WAL;`, `PRAGMA foreign_keys = ON;` e `PRAGMA busy_timeout = 5000;`.

### 5.1 Resolução do Arquivo SQLite

Seguindo o padrão unificado da plataforma `royal-arena`:
1. `process.env.ROYAL_ARENA_DB` (se definido)
2. `process.env.CHECKERS_DB_PATH` (se definido)
3. `c:/Projetos Node/SantMenu/data/santmenu.db` (se o diretório pai existir)
4. Fallback local: `<checkers_root>/data/checkers.db`

### 5.2 Schema SQL (Tabelas Dedicadas `arena_checkers_*`)

```sql
CREATE TABLE IF NOT EXISTS arena_checkers_profile (
  id              INTEGER PRIMARY KEY CHECK (id = 1),
  username        TEXT    NOT NULL DEFAULT 'Player',
  elo_rating      INTEGER NOT NULL DEFAULT 1200,
  tactical_rating INTEGER NOT NULL DEFAULT 1200,
  arena_coins     INTEGER NOT NULL DEFAULT 1000,
  xp              INTEGER NOT NULL DEFAULT 0,
  level           INTEGER NOT NULL DEFAULT 1,
  games_played    INTEGER NOT NULL DEFAULT 0,
  wins            INTEGER NOT NULL DEFAULT 0,
  losses          INTEGER NOT NULL DEFAULT 0,
  draws           INTEGER NOT NULL DEFAULT 0,
  puzzles_solved  INTEGER NOT NULL DEFAULT 0,
  boss_rush_best  INTEGER NOT NULL DEFAULT 0,
  avg_accuracy    REAL    NOT NULL DEFAULT 0.0,
  preferred_variant TEXT  NOT NULL DEFAULT 'BRAZILIAN' CHECK (preferred_variant IN ('BRAZILIAN', 'CLASSIC')),
  updated_at      TEXT    NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS arena_checkers_transactions (
  id            INTEGER PRIMARY KEY AUTOINCREMENT,
  type          TEXT    NOT NULL CHECK (type IN (
                  'TOURNAMENT_ENTRY', 'TOURNAMENT_PRIZE', 'PUZZLE_BONUS',
                  'BOSS_RUSH_REWARD', 'MATCH_REWARD', 'TOPUP'
                )),
  amount        INTEGER NOT NULL,
  balance_after INTEGER NOT NULL,
  description   TEXT    NOT NULL,
  ref_id        TEXT,
  created_at    TEXT    NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS arena_checkers_games (
  id              TEXT    PRIMARY KEY,
  mode            TEXT    NOT NULL CHECK (mode IN ('QUICK_MATCH', 'COACH_MODE', 'BOSS_RUSH', 'TOURNAMENT', 'LAN')),
  variant         TEXT    NOT NULL CHECK (variant IN ('BRAZILIAN', 'CLASSIC')),
  player_color    TEXT    NOT NULL CHECK (player_color IN ('w', 'b')),
  opponent_name   TEXT    NOT NULL,
  opponent_elo    INTEGER NOT NULL,
  time_control    TEXT    NOT NULL,
  result          TEXT    NOT NULL CHECK (result IN ('1-0', '0-1', '1/2-1/2')),
  termination     TEXT    NOT NULL,
  elo_delta       INTEGER NOT NULL DEFAULT 0,
  accuracy_pct    REAL    NOT NULL DEFAULT 0.0,
  avg_loss        REAL    NOT NULL DEFAULT 0.0,
  moves_json      TEXT    NOT NULL,
  final_state_json TEXT   NOT NULL,
  created_at      TEXT    NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS arena_checkers_puzzle_progress (
  puzzle_id       TEXT    PRIMARY KEY,
  theme           TEXT    NOT NULL,
  variant         TEXT    NOT NULL DEFAULT 'BRAZILIAN',
  rating          INTEGER NOT NULL,
  status          TEXT    NOT NULL CHECK (status IN ('SOLVED', 'FAILED')),
  attempts        INTEGER NOT NULL DEFAULT 1,
  best_time_ms    INTEGER,
  solved_at       TEXT    NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS arena_checkers_tournaments (
  id              TEXT    PRIMARY KEY,
  name            TEXT    NOT NULL,
  variant         TEXT    NOT NULL DEFAULT 'BRAZILIAN' CHECK (variant IN ('BRAZILIAN', 'CLASSIC')),
  format          TEXT    NOT NULL CHECK (format IN ('SWISS_4', 'ARENA_CUP')),
  entry_fee       INTEGER NOT NULL,
  prize_pool      INTEGER NOT NULL,
  status          TEXT    NOT NULL CHECK (status IN ('ACTIVE', 'COMPLETED', 'FORFEITED')),
  current_round   INTEGER NOT NULL DEFAULT 1,
  total_rounds    INTEGER NOT NULL,
  state_json      TEXT    NOT NULL,
  created_at      TEXT    NOT NULL DEFAULT (datetime('now')),
  completed_at    TEXT
);

CREATE INDEX IF NOT EXISTS idx_arena_checkers_games_created_at ON arena_checkers_games(created_at DESC);
CREATE INDEX IF NOT EXISTS idx_arena_checkers_tx_created_at ON arena_checkers_transactions(created_at DESC);
```

### 5.3 Economia, Elo e Progressão

- **Seed inicial:** Registro `id = 1` criado automaticamente no boot com `elo_rating = 1200`, `tactical_rating = 1200`, `arena_coins = 1000`, `xp = 0`, `level = 1`.
- **Cálculo de Elo:** K-factor `32` (`games_played < 30`) ou `20` (`games_played >= 30`), aplicado em `QUICK_MATCH`, `BOSS_RUSH` e `TOURNAMENT` (partidas `COACH_MODE` com dicas ativas concedem XP reduzido e não alteram Elo competitivo, evitando inflação).
- **Recompensas de Arena Coins:**
  - Vitória em partida: `+30` a `+120` Coins conforme Elo do bot; empate: `+15` Coins.
  - Puzzle resolvido pela primeira vez: `+25` Coins (`PUZZLE_BONUS`).
  - **Boss Rush:** multiplicador progressivo por boss derrotado (`+40`, `+75`, `+120`, `+200`, `+350` Coins ao fechar o Gauntlet 5/5).
  - Top-up manual via `POST /api/profile/topup` limitado a `100..10000` Coins por operação.

---

## 6. Inteligência Artificial, Coach & Puzzles (`src/ai/`)

### 6.1 Motor de Busca (`src/ai/search.js`)

O motor de Damas usa busca orientada a árvore de jogo determinística com:

1. **Zobrist Hashing (`src/ai/zobrist.js`):** chaves 64-bit (`BigInt`) pré-geradas via PRNG determinístico (`splitmix64`) combinando `[peça][casa]`, `turno` e `variante`.
2. **Transposition Table (`TT`):** tabela hash de tamanho fixo (ex.: `2^18` slots em arrays tipados ou buffer indexado por `hash & mask`) armazenando:
   - `key`, `depth`, `score`, `flag` (`EXACT`, `LOWERBOUND`, `UPPERBOUND`), `bestMoveSignature`.
   - Ajuste correto de scores de vitória/derrota por distância até o nó folha (`WIN_SCORE - ply`) para preferir vitórias mais rápidas e adiar derrotas.
3. **Iterative Deepening + Aspiration Windows:**
   - Executa profundidades `1..maxDepth` dentro de `timeBudgetMs`.
   - A partir da profundidade 4, usa janela de aspiração (`[prevScore - 40, prevScore + 40]`), re-pesquisando em janela aberta se falhar `alpha`/`beta`.
4. **Principal Variation Search (PVS / Alpha-Beta):**
   - Primeiro lance (ordenado pela PV/TT) pesquisado com janela completa `(-beta, -alpha)`.
   - Demais lances pesquisados com null-window `(-alpha - 1, -alpha)` e re-pesquisados apenas se melhorarem `alpha`.
5. **Quiescence Search (`quiesce`):**
   - Em profundidade `0`, **não** avalia estaticamente se o lado da vez possui capturas obrigatórias (`legalMoves[0].captures.length > 0`), ou se acabou de sofrer uma troca tática; continua estendendo a busca por sequências de capturas forçadas (até limite seguro de `qDepth = 8`) para eliminar o **efeito horizonte** típico de golpes de Damas (2 por 1, 3 por 1).
6. **Ordenação de Lances (Move Ordering):**
   - 1º: `ttMove` (melhor lance da profundidade anterior / TT)
   - 2º: Capturas ordenadas por quantidade de peças capturadas (`captures.length`) e bônus se captura Dama adversária
   - 3º: Lances com promoção (`promoted === true`)
   - 4º: `Killer Moves` (2 slots por ply)
   - 5º: `History Heuristic` (`history[color][from][to]`) + bônus de avanço central.

### 6.2 Avaliação Posicional (`src/ai/eval.js`)

Escala expressa em **centipedras** (`100` = vantagem de 1 pedra).

| Componente | Peso / Critério (`BRAZILIAN` & `CLASSIC`) |
| :--- | :--- |
| **Material** | Pedra = `100`. Dama em `BRAZILIAN` (Voadora) = `340` (`~3.4x` pedra). Dama em `CLASSIC` = `165` (`~1.65x` pedra). |
| **Controle do Centro** | Bônus escalonado (+10 a +28) para pedras ocupando o quadrado central (`c3, e3, d4, f4, c5, e5, d6, f6`). |
| **Base / Ponte Defensiva** | Bônus (+18 a +26) por manter peças nas casas da última linha defensiva (`b1, d1, f1, h1` para Brancas; `a8, c8, e8, g8` para Pretas), bloqueando coroações fáceis do oponente. |
| **Peças nas Bordas** | Penalidade contextual (`-10` a `-16`) para pedras isoladas nas colunas `a` e `h` (mobilidade reduzida pela metade), atenuada se estiverem defendendo contra invasão. |
| **Grande Diagonal & Diagonais Chave** | Na variante `BRAZILIAN`, bônus para Damas e cadeias controlando a Grande Diagonal (`a1-h8`) e diagonais duplas (`a3-f8`, `c1-h6`). |
| **Avanço & Potencial de Promoção** | Bônus progressivo por fileira avançada quando o caminho à frente não está bloqueado por torre/ponte adversária. |
| **Mobilidade & Estrutura** | Diferencial no número de casas de destino seguras (`+4` por lance livre seguro) e penalidade por peças travadas/atrasadas sem apoio. |
| **Fator de Final (Endgame)** | Quando restam `<= 6` peças totais: bônus por Damas ativas, controle de oposição e distância de ataque de Dama vs pedras isoladas. |

### 6.3 Os 5 Níveis de Bots (`src/ai/personalities.js`)

| `botId` | Nome | Elo | Profundidade / Tempo | Estilo & Ruído | `botReaction` (Exemplos PT-BR) |
| :--- | :--- | :--- | :--- | :--- | :--- |
| `BEGINNER_800` | **Lucas "Calouro"** | `800` | `depth: 2`, `80ms` | Top-4 com ruído (`±110 cp`), ocasionalmente ignora táticas de 2 lances | *"Opa, deixei essa diagonal aberta? Vamos ver no que dá!"* |
| `CASUAL_1200` | **Marina "Tática"** | `1200` | `depth: 4`, `180ms` | Top-2 ocasional (`±45 cp`), busca capturas diretas | *"Cuidado com a lei da maioria — você vai ter que capturar!"* |
| `CLUB_1600` | **Rafael "Clube"** | `1600` | `depth: 6`, `350ms` | PVS completo com leve imprecisão (`±15 cp`), valoriza centro e base | *"Sua base abriu espaço. Hora de pressionar pelo centro."* |
| `MASTER_2000` | **Helena "Mestra"** | `2000` | `depth: 8`, `650ms` | Quase zero ruído (`±5 cp`), excelente cálculo de golpes e finais | *"Excelente lance! Mas essa grande diagonal ainda é minha."* |
| `GRANDMASTER_2400` | **Vektor "Grão-Mestre"** | `2400` | `depth: 10-12`, `1100ms` | Força máxima, TT + PVS + Quiescence profunda, zero ruído | *"Sacrifício calculado. Em três lances a coroação é inevitável."* |

O campo `botReaction` é retornado a cada resposta de lance da IA com `{ mood: 'CONFIDENT' | 'SURPRISED' | 'PRESSURED' | 'VICTORIOUS' | 'RESPECTFUL', text: string }` conforme variação do score (`deltaEval`) e eventos (coroação, captura múltipla, erro do jogador).

### 6.4 Coach em Tempo Real (`src/ai/coach.js`)

O Coach analisa a posição **antes** e **depois** de cada lance do jogador (em profundidade fixa rápida de referência, ex. `depth 7` ou `450ms`) e produz:

- **`evalBefore` / `evalAfter`** (em centipedras sob a perspectiva das Brancas) e **`winPct`** (`50 + 50 * (2 / (1 + exp(-0.004 * evalWhite)) - 1)`).
- **`cpLoss`** (perda em centipedras em relação ao melhor lance da engine).
- **Classificação em Português:**

| Código | Rótulo PT-BR | Critério | Cor Badge |
| :--- | :--- | :--- | :--- |
| `BRILLIANT` | **Brilhante** | Melhor lance envolvendo sacrifício de material (`captures` sofrida) com ganho tático/posicional claro | `#00f5d4` (Cyan Neon) |
| `GREAT` | **Ótimo** | Único lance vencedor que mantém vantagem decisiva (`gap >= 120 cp` sobre o 2º melhor) | `#38bdf8` (Sky Neon) |
| `BEST` | **Melhor Lance** | `cpLoss <= 10` (coincide ou empata com a 1ª linha da engine) | `#22c55e` (Emerald) |
| `GOOD` | **Bom** | `10 < cpLoss <= 45` | `#84cc16` (Lime) |
| `INACCURACY` | **Imprecisão** | `45 < cpLoss <= 110` | `#facc15` (Amber) |
| `MISTAKE` | **Erro** | `110 < cpLoss <= 240` | `#fb923c` (Orange) |
| `BLUNDER` | **Erro Grave** | `cpLoss > 240` (entregou golpe 2 por 1, perdeu peça limpa ou Dama) | `#ef4444` (Crimson Neon) |

- **Setas no Tabuleiro (`arrows`):**
  - `[{ from, to, color: '#22c55e', kind: 'BEST', label: 'Melhor' }, { from, to, color: '#ef4444', kind: 'THREAT', label: 'Ameaça' }]`.
- **Explicação Contextual PT-BR (`explanation`):**
  - Gera diagnósticos específicos de Damas: perda por lei da maioria, abandono da ponte defensiva permitindo coroação, queda em golpe de 2 por 1 / 3 por 1, domínio da grande diagonal ou oportunidade de sacrifício para promoção.

### 6.5 Catálogo de Puzzles Táticos (`src/ai/puzzles.js`)

Mínimo de **12 puzzles curados e validados pelo motor** (expansível facilmente), cobrindo temas clássicos das Damas Brasileiras (e compatíveis com o validador de sequência multi-lance):

1. **Golpe 2 por 1 (Basilar):** sacrifício de uma pedra para forçar captura dupla (`1050` rating).
2. **Golpe da Ponte (Abertura):** exploração da saída prematura da casa `f2`/`d8` (`1150` rating).
3. **Golpe do Coice / Recuo (Captura para Trás):** usando captura reversa brasileira para abrir caminho até a coroação (`1250` rating).
4. **Lei da Maioria Armadilha:** forçar o oponente a capturar a cadeia maior e entregar 3 peças (`1350` rating).
5. **Sacrifício de Passagem à Coroação:** entrega de duas pedras para criar Dama Voadora imparável (`1400` rating).
6. **Golpe Turco (Cadeia de Dama Voadora):** Dama varre diagonal em L capturando 3 peças (`1500` rating).
7. **Golpe Suíço:** combinação clássica de 3 lances com coroação e captura em retorno (`1600` rating).
8. **Controle da Grande Diagonal:** lance profilático que trava duas peças adversárias (`1650` rating).
9. **Oposição em Final de Pedras:** ganho de tempo forçando o adversário ao zugzwang/bloqueio (`1700` rating).
10. **Final: 3 Damas vs 1 Dama (Trângulo de Petroff / Cercamento):** técnica de bloqueio na grande diagonal (`1800` rating).
11. **Sacrifício Duplo com Dama Voadora:** entrega tática que força captura pela lei da maioria direto na linha de tiro (`1900` rating).
12. **Golpe de Mestre (4 por 1):** combinação de 4 lances explorando base enfraquecida (`2050` rating).

---

## 7. Modos de Jogo & Contratos HTTP/SSE (`/api/*`)

Todas as respostas JSON seguem o envelope padrão:
- **Sucesso:** `{ "ok": true, "data": { ... } }`
- **Erro:** `{ "ok": false, "error": { "code": "ERROR_CODE", "message": "Mensagem clara em PT-BR" } }`

### 7.1 Perfil & Economia

#### `GET /api/profile`
Retorna o perfil consolidado do jogador e últimas transações.
- **Response `200`:**
```json
{
  "ok": true,
  "data": {
    "profile": {
      "id": 1,
      "username": "Player",
      "eloRating": 1245,
      "tacticalRating": 1310,
      "arenaCoins": 1250,
      "xp": 480,
      "level": 3,
      "gamesPlayed": 14,
      "wins": 9,
      "losses": 3,
      "draws": 2,
      "puzzlesSolved": 8,
      "bossRushBest": 4,
      "avgAccuracy": 84.6,
      "preferredVariant": "BRAZILIAN"
    },
    "recentTransactions": [
      { "id": 12, "type": "BOSS_RUSH_REWARD", "amount": 120, "balanceAfter": 1250, "description": "Boss Rush — Derrotou Rafael (Clube)", "createdAt": "..." }
    ]
  }
}
```

#### `POST /api/profile/topup`
Credita Arena Coins na carteira local do jogador.
- **Request:** `{ "amount": 500 }` (inteiro entre `100` e `10000`)
- **Response `200`:** `{ "ok": true, "data": { "arenaCoins": 1750, "transaction": { ... } } }`

---

### 7.2 Partidas Solo, Coach & Boss Rush

#### `POST /api/game/start`
Inicia uma nova sessão de jogo ou treino.
- **Request:**
```json
{
  "mode": "QUICK_MATCH",
  "variant": "BRAZILIAN",
  "botId": "CLUB_1600",
  "color": "w",
  "timeControl": "10+5"
}
```
  - `mode`: `'QUICK_MATCH' | 'COACH_MODE' | 'BOSS_RUSH' | 'PUZZLE_TRAINER'`
  - `variant`: `'BRAZILIAN' | 'CLASSIC'` (default `'BRAZILIAN'`)
  - `botId`: `'BEGINNER_800' | 'CASUAL_1200' | 'CLUB_1600' | 'MASTER_2000' | 'GRANDMASTER_2400'` (em `BOSS_RUSH`, inicia automaticamente no stage `1` = `BEGINNER_800` se `bossStage` não for continuado)
  - `color`: `'w' | 'b' | 'random'`
  - `timeControl`: `'3+2' | '5+3' | '10+5' | '15+10' | 'UNLIMITED'`
- **Nota sobre `PUZZLE_TRAINER`:** Se chamado com `mode: "PUZZLE_TRAINER"`, redireciona/inicializa uma sessão com `puzzleId` opcional (ou próximo puzzle disponível), retornando `{ sessionType: 'PUZZLE', puzzle: { ... } }` alinhado com `GET /api/puzzles/next`.
- **Note sobre `BOSS_RUSH`:** Retorna também `bossRush: { stage: 1, totalStages: 5, lives: 2, maxLives: 2, accumulatedCoins: 0, ladder: [...] }`. Ao vencer um estágio, o servidor habilita avanço imediato para o próximo Boss ou encerra o run em caso de derrota sem vidas.
- **Response `201`:**
```json
{
  "ok": true,
  "data": {
    "gameId": "chk_9f2a...",
    "mode": "COACH_MODE",
    "variant": "BRAZILIAN",
    "playerColor": "w",
    "bot": { "id": "CLUB_1600", "name": "Rafael \"Clube\"", "elo": 1600 },
    "clocks": { "wMs": 600000, "bMs": 600000, "incMs": 5000, "active": "w" },
    "state": { "...CheckersState..." },
    "coach": { "enabled": true, "evalCp": 0, "winPct": 50.0, "arrows": [] },
    "botReaction": { "mood": "RESPECTFUL", "text": "Bom jogo! Que vença a melhor visão tática." }
  }
}
```

#### `GET /api/game/state?gameId=...`
Retorna o snapshot completo da partida ativa (usado na inicialização ou recuperação após refresh).

#### `GET /api/game/stream?gameId=...`
Stream **Server-Sent Events (`text/event-stream`)** com heartbeat a cada 15s (`: ping\n\n`).
- **Eventos emitidos:**
  - `event: snapshot` — estado completo imediato ao conectar;
  - `event: state` — atualização após lance do jogador;
  - `event: bot_move` — lance da IA + `botReaction` + atualização de relógio;
  - `event: coach` — análise assíncrona do último lance (`classification`, `cpLoss`, `arrows`, `explanation`, `evalCp`, `winPct`);
  - `event: clock` — sincronização periódica dos relógios `{ wMs, bMs, active }`;
  - `event: game_over` — resultado final, `termination`, `eloDelta`, `coinsReward`, `xpReward`, `summary` (e próximo passo do `bossRush` se aplicável).

#### `POST /api/game/move`
Executa um lance do jogador.
- **Request:**
```json
{
  "gameId": "chk_9f2a...",
  "from": 42,
  "to": 28,
  "path": [42, 33, 28]
}
```
  - `path` é opcional quando há um único lance legal ligando `from -> to`; obrigatório (ou desambiguado pelo servidor) quando existem múltiplos caminhos de captura entre as mesmas casas inicial e final.
- **Validações:**
  - Verifica se a partida está `IN_PROGRESS` e é o turno do jogador;
  - Verifica correspondência exata com `state.legalMoves` (incluindo obrigatoriedade de captura e lei da maioria — retornando erro `400` com `{ code: "ILLEGAL_MOVE_MAJORITY", message: "Você deve realizar a captura de maior número de peças." }` quando aplicável).
- **Response `200`:** retorna `moveApplied`, novo `state`, análise `coach` (se `COACH_MODE` ou análise solicitada) e agenda/retorna a resposta do Bot + `botReaction`.

#### `POST /api/game/hint`
Solicita dica do Coach para a posição atual.
- **Request:** `{ "gameId": "chk_9f2a..." }`
- **Response `200`:**
```json
{
  "ok": true,
  "data": {
    "bestMove": { "from": 42, "to": 35, "path": [42, 35], "captures": [], "promoted": false, "notation": "c3-d4" },
    "evalCp": 45,
    "winPct": 54.5,
    "arrows": [{ "from": 42, "to": 35, "color": "#22c55e", "kind": "BEST", "label": "Melhor" }],
    "explanation": "Avançar c3-d4 disputa o controle do centro e preserva sua base defensiva."
  }
}
```

#### `POST /api/game/resign`
Abandona a partida atual, persiste no SQLite (`arena_checkers_games`), atualiza Elo/XP e emite `game_over` no SSE.
- **Request:** `{ "gameId": "chk_9f2a..." }`
- **Response `200`:** `{ "ok": true, "data": { "result": "0-1", "termination": "RESIGNATION", "eloDelta": -12, "state": { ... } } }`

---

### 7.3 Puzzles Táticos

#### `GET /api/puzzles/next?theme=&variant=BRAZILIAN`
Retorna o próximo puzzle não resolvido (ou adequado ao `tacticalRating` do perfil).
- **Response `200`:**
```json
{
  "ok": true,
  "data": {
    "puzzle": {
      "id": "puz_2x1_01",
      "title": "Golpe 2 por 1 Clássico",
      "theme": "TWO_FOR_ONE",
      "variant": "BRAZILIAN",
      "rating": 1100,
      "playerColor": "w",
      "totalSteps": 2,
      "hint": "Sacrifique uma pedra para forçar a captura obrigatória pela diagonal.",
      "state": { "...CheckersState..." }
    },
    "stats": { "solved": 4, "total": 12, "tacticalRating": 1240 }
  }
}
```

#### `POST /api/puzzles/:id/attempt`
Submete um lance do usuário no puzzle ativo (suporta validação passo-a-passo de sequências multi-lance).
- **Request:** `{ "stepIndex": 0, "from": 42, "to": 35, "path": [42, 35] }`
- **Response `200`:**
  - Se correto e puzzle continua: `{ "correct": true, "solved": false, "opponentReply": { "...CheckersMove..." }, "nextState": { ... }, "nextStepIndex": 1 }`
  - Se correto e puzzle completo: `{ "correct": true, "solved": true, "explanation": "...", "coinsEarned": 25, "tacticalRatingDelta": 14, "nextState": { ... } }`
  - Se incorreto: `{ "correct": false, "solved": false, "message": "Esse lance não força o golpe tático. Tente novamente!", "tacticalRatingDelta": -8 }`

---

### 7.4 Torneios Locais

#### `GET /api/tournaments`
Lista torneios ativos e finalizados em `arena_checkers_tournaments`.

#### `POST /api/tournaments/create`
Cria um torneio contra bots da Arena (`SWISS_4` — 4 rodadas com 6 participantes, ou `ARENA_CUP` — mata-mata 8 participantes em 3 rodadas).
- **Request:** `{ "name": "Copa Brasil Cyber", "variant": "BRAZILIAN", "format": "SWISS_4", "entryFee": 100, "timeControl": "5+3" }`
- **Validação:** debita `entryFee` de `arena_checkers_profile.arena_coins` e grava em `arena_checkers_transactions`.
- **Response `201`:** retorna objeto completo do torneio (`participants`, `standings`, `currentRound`, `pairings`).

#### `POST /api/tournaments/:id/next-round`
Avança a rodada atual:
- Inicia/vincula a partida do jogador na rodada via `gameManager` (retornando `playerGameId` para redirecionar ao tabuleiro) e simula os confrontos bot × bot usando probabilidades baseadas em Elo;
- Ao concluir a última rodada, calcula desempate (Buchholz / saldo de vitórias), distribui `prizePool` (50% 1º, 30% 2º, 20% 3º) e grava em `arena_checkers_transactions`.

#### `POST /api/tournaments/:id/forfeit`
Desiste do torneio ativo (`status = 'FORFEITED'`), sem reembolso da taxa de inscrição.

---

### 7.5 Histórico & Replay

#### `GET /api/games?limit=20&offset=0&variant=`
Lista partidas finalizadas em `arena_checkers_games`.

#### `GET /api/games/:id`
Retorna dados completos de uma partida salva (incluindo `moves_json`, `final_state_json`, acurácia e metadados) para reprodução no **Replay Viewer** do Front-end.

---

### 7.6 Multiplayer LAN & Salas

#### `GET /api/network-info`
Lista IPs IPv4 da máquina na rede local e URLs de acesso rápido (ex.: `http://192.168.1.42:3000/checkers/`).

#### `GET /api/rooms`
Lista salas abertas (`WAITING`) e ativas (`PLAYING`) em memória.

#### `POST /api/rooms`
Cria uma sala LAN com código curto de 6 caracteres (ex.: `DAM-7K`).
- **Request:** `{ "hostName": "Rafael", "variant": "BRAZILIAN", "timeControl": "10+5", "hostColor": "w" }`
- **Response `201`:** `{ "room": { "code": "DAM-7K", "variant": "BRAZILIAN", "status": "WAITING", ... }, "playerToken": "..." }`

#### `POST /api/rooms/:code/join`
Entra em uma sala existente como convidado.
- **Request:** `{ "guestName": "Convidado" }`
- **Response `200`:** `{ "room": { ... }, "assignedColor": "b", "playerToken": "..." }` (e inicia os relógios emitindo `room_update` via SSE).

#### `GET /api/rooms/:code/stream?token=...`
Stream SSE da sala LAN. Emite `snapshot`, `room_update`, `move`, `clock`, `rematch_requested`, `game_over` e `player_left`.

#### `POST /api/rooms/:code/move`
Executa lance na sala LAN validado pelo `playerToken` e pelas regras da variante da sala.
- **Request:** `{ "playerToken": "...", "from": 42, "to": 35, "path": [42, 35] }`

#### `POST /api/rooms/:code/rematch`
Solicita ou aceita revanche; quando ambos concordam (ou após confirmação do host), inverte cores e reinicia o `CheckersState`.
- **Request:** `{ "playerToken": "..." }`

#### `POST /api/rooms/:code/leave`
Sai da sala; se a partida estiver em curso, encerra por abandono do jogador que saiu e notifica o adversário via SSE.
- **Request:** `{ "playerToken": "..." }`

---

## 8. Arquitetura Front-end Gamer & Mobile-First (`public/`)

### 8.1 Direção Visual: Neon Cyber-Luxury

Alinhado ao portal `royal-arena`, com foco em legibilidade extrema em qualquer tela:
- **Paleta:** fundo Obsidian Deep (`#070a12`), painéis Glassmorphism (`rgba(15, 23, 42, 0.78)` + `backdrop-filter: blur(12px)`), bordas sutis cyan/dourado (`#00f5d4` / `#f5c451`), casas claras grafite suave (`#1e293b`) e casas escuras jogáveis com textura sutil (`#0d1322`).
- **Peças 3D/SVG Brilhantes:**
  - Peças **Brancas (Claras):** disco 3D perlado/platina com anel interno luminoso e brilho especular.
  - Peças **Pretas (Escuras):** disco 3D obsidiana/rubi-violeta com anel metálico e contorno de alto contraste.
  - **Damas (`W` / `B`):** coroa vetorial SVG com halo neon dourado/cyan pulsante e anel duplo elevado.
- **Layout Responsivo:**
  - **Desktop (`>= 1024px`):** Grid de 3 colunas — *Barra Lateral de Modos & Perfil* | *Arena Central (Eval Bar + Relógio Topo + Tabuleiro 8×8 + Relógio Base + Bot Bubble)* | *Painel Direito (Coach / Histórico de Lances / Puzzles / Torneio)*.
  - **Mobile (`< 1024px`):** Tabuleiro ocupa até `96vw` (aspect-ratio `1:1`), relógios compactos acima/abaixo, Eval Bar horizontal fina e navegação por abas inferiores touch-friendly (`>= 44px` hit target).

### 8.2 Interação de Multi-Captura & Feedback 60fps

1. Ao selecionar uma peça com lances legais:
   - Todas as casas de destino possíveis acendem com anéis neon (`legal-target`).
   - Em **capturas em cadeia**, o usuário pode:
     - **Clicar diretamente no destino final** (se houver apenas um caminho até aquela casa — executa a animação salto a salto automaticamente pelo `path`); ou
     - **Clicar passo-a-passo** nas casas intermediárias destacadas quando desejar escolher manualmente entre ramificações (ex.: Dama Voadora com múltiplas casas de pouso ou dois caminhos diferentes com o mesmo destino final).
   - Se o jogador tentar clicar em uma peça sem captura máxima quando a **Lei da Maioria** estiver ativa, as peças com a captura obrigatória pulsam em âmbar neon e um toast discreto informa: *"Lei da maioria: captura máxima obrigatória"*.
2. **Camada SVG de Setas do Coach:** `<svg viewBox="0 0 800 800">` sobreposto ao tabuleiro (`pointer-events: none`), renderizando setas com marcadores de ponta e opacidade suave para `BEST` (verde neon) e `THREAT` (vermelho neon).
3. **Bot Reaction Bubble:** balão animado acima do tabuleiro próximo ao card do bot, exibindo expressões reativas em português durante momentos críticos.
4. **Web Audio API (`public/js/sound.js`):** sintetizador zero-asset usando osciladores + filtros passa-baixa/ruído filtrado para:
   - `move`: clique seco de madeira/resina;
   - `capture`: impacto duplo grave + estalo;
   - `chainCapture`: sequência rítmica ascendente por salto;
   - `king`: acorde brilhante sintético de coroação;
   - `illegal`: pulso curto grave;
   - `victory` / `defeat`: fanfarra curta ou acorde descendente;
   - `tick`: alerta sutil nos últimos 10 segundos do relógio.

---

## 9. Estratégia de QA & Testes Automatizados (`tests/`)

Execução via `npm test` (`node --test tests/*.test.js`), utilizando `node:test`, `node:assert/strict` e bancos SQLite em `:memory:` ou temporários para isolamento total:

| Suite | Escopo Coberto |
| :--- | :--- |
| `engine.brazilian.test.js` | Posição inicial (32 casas escuras, 12v12), captura obrigatória, **lei da maioria** (descarte de capturas menores), captura para trás por pedras, **Dama Voadora** (múltiplas casas de pouso), não-promoção ao passar pela última fileira em cadeia, empate por **20 lances de damas** e **repetição tripla**, `perft` profundidades 1–5 |
| `engine.classic.test.js` | Pedra captura somente para frente, Dama anda/captura 1 casa, ausência de lei da maioria, promoção imediata interrompendo cadeia na última fileira |
| `ai.search.test.js` | Detecção de golpe 2 por 1 dentro de `Quiescence`, respeito ao `timeBudgetMs`, diferenciação estatística de força entre `BEGINNER_800` e `GRANDMASTER_2400`, consistência do Zobrist hash |
| `coach.puzzles.test.js` | Classificação `BRILLIANT..BLUNDER`, cálculo de `winPct` e `cpLoss`, resolução integral dos **12+ puzzles** do catálogo sem falhas de notação |
| `db.tournament.test.js` | Criação das 5 tabelas `arena_checkers_*`, transações atômicas de `arena_coins`, cálculo de Elo, progressão do **Boss Rush** e ciclo completo de torneio `SWISS_4` |
| `api.e2e.test.js` | Ciclo completo HTTP + SSE (`createAppServer({ dbPath: ':memory:' })`): rotas `/api/*` e `/checkers/api/*`, partida `QUICK_MATCH`/`COACH_MODE`, `PUZZLE_TRAINER`, torneio e sala LAN com 2 clientes |
