# Royal Chess Arena — Documento de Arquitetura

> **Versão:** 1.0.0  
> **Runtime:** Node.js `>=24.0.0` (ES Modules nativos, zero dependências externas)  
> **Persistência:** `node:sqlite` (`DatabaseSync` em `data/chess.db`)  
> **Transporte:** HTTP/1.1 REST + Server-Sent Events (`text/event-stream`)  
> **Front-end:** HTML5 + CSS3 + Vanilla JS (ES Modules), Web Audio API e renderização 60fps  

---

## 1. Visão Geral & Stack Tecnológica

O **Royal Chess Arena** é uma plataforma local de xadrez FIDE completo, projetada para rodar com **zero atrito** (`npm start` sem `npm install`), combinando motor tático/posicional de alto nível, sistema de **Coach em tempo real**, treinador de aberturas e puzzles, torneios locais contra bots e partidas multiplayer na rede local (LAN).

| Camada | Tecnologia / Padrão | Responsabilidade |
| :--- | :--- | :--- |
| **Runtime & Servidor** | `node:http`, `node:fs`, `node:os`, `node:crypto` | Servidor HTTP estático + API REST + streams SSE com heartbeat |
| **Banco de Dados** | `node:sqlite` (`DatabaseSync`, WAL mode) | Persistência local de perfil, carteira, histórico de partidas e puzzles |
| **Motor de Regras** | Pure JS (Bitboards/0x88 ou Mailbox 64 + Zobrist Hashing) | Regras FIDE completas, geração de lances legais, FEN, SAN/PGN e `perft` |
| **Inteligência Artificial** | Negamax + Alpha-Beta + Quiescence + Transposition Table | Engine escalonável (`800` a `2400+` Elo), livro de aberturas, Coach e Puzzles |
| **Front-end** | HTML5, CSS3 (Grid/Variables/Animations), JS ESM | UI **Gamer Esports Arena**, tabuleiro SVG/DOM 60fps, setas táticas, replay e áudio |
| **Testes** | `node:test` + `node:assert/strict` | Testes unitários de Perft, regras FIDE, IA, Coach, Torneios e E2E HTTP/SSE |

---

## 2. Arquitetura de Diretórios

```text
royal-chess-arena/
├── package.json
├── ARCHITECTURE.md
├── data/
│   └── chess.db                    # Banco SQLite criado automaticamente no boot
├── src/
│   ├── server.js                   # Entrypoint HTTP, static server, graceful shutdown
│   ├── engine/                     # Motor puro de regras FIDE (sem I/O)
│   │   ├── constants.js            # Peças, cores, máscaras, valores, direções
│   │   ├── board.js                # Representação de estado, Zobrist hash, clone/make/unmake
│   │   ├── movegen.js              # Geração pseudo-legal e validação de legalidade (xeque)
│   │   ├── rules.js                # Roque, en passant, promoção, 50 lances, repetição, insuficiência
│   │   ├── fen.js                  # Parser e serializer FEN completo
│   │   ├── pgn.js                  # Notação SAN, parser e exportador PGN com tags
│   │   └── perft.js                # Perft & divide para validação matemática do movegen
│   ├── ai/                         # Inteligência Artificial, Aberturas, Coach e Puzzles
│   │   ├── eval.js                 # Avaliação estática (PeSTO/PST, mobilidade, estrutura, segurança do rei)
│   │   ├── search.js               # Iterative Deepening, Alpha-Beta, TT, Quiescence, MVV-LVA, Killers
│   │   ├── personalities.js        # Perfis de força (BEGINNER_800 .. GRANDMASTER_2400)
│   │   ├── openings.js             # Livro ECO (Ruy Lopez, Siciliana, Francesa, Gambito da Dama, etc.)
│   │   ├── coach.js                # Análise de lances, classificação, ACPL, setas e explicações PT-BR
│   │   └── puzzles.js              # Catálogo curado de táticas e finais + validador de sequência
│   └── server/                     # Camada de aplicação, persistência e transporte
│       ├── db.js                   # Conexão node:sqlite, migrations/DDL, pragmas (WAL, FK)
│       ├── profileStore.js         # CRUD de perfil, cálculo de Elo, XP, nível e transações Coins
│       ├── gameManager.js          # Ciclo de vida de partidas solo/coach/abertura, relógio e SSE
│       ├── tournamentManager.js    # Copa Arena / Sistema Suíço (4 ou 6 rodadas), emparceiramento e prêmios
│       ├── roomManager.js          # Salas LAN multiplayer, códigos de sala, reconexão e SSE
│       └── router.js               # Roteador REST + SSE (/api/*) e validação de payloads
├── public/                         # Front-end Gamer Esports Arena
│   ├── index.html
│   ├── css/
│   │   ├── tokens.css              # Paleta dark esports, neon accents, tipografia, elevação
│   │   ├── layout.css              # Grid responsivo (Sidebar, Arena Central, Coach/Telemetry Panel)
│   │   ├── board.css               # Tabuleiro, coordenadas, highlights, animações 60fps, setas SVG
│   │   ├── hud.css                 # Barra de avaliação, relógios digitais, cards de perfil/Elo/Coins
│   │   └── modals.css              # Promoção de peão, fim de jogo, torneios, replay, lobby LAN
│   └── js/
│       ├── app.js                  # Bootstrap, estado global de UI e navegação entre modos
│       ├── api.js                  # Cliente Fetch tipado para todos os endpoints REST
│       ├── sse.js                  # Gerenciador EventSource com reconexão automática
│       ├── boardView.js            # Renderização do tabuleiro, drag-and-drop/click-to-move e setas SVG
│       ├── coachHud.js             # Eval bar animada, badges de lance, explicações e dicas
│       ├── clock.js                # Sincronização de relógio de alta precisão (requestAnimationFrame)
│       ├── sound.js                # Web Audio API (move, capture, check, castle, illegal, clock, victory)
│       ├── replay.js               # Navegador de lances (início, anterior, próximo, fim, PGN copy)
│       └── lanLobby.js             # Interface de criação/entrada em salas LAN + QR/IP local
└── tests/
    ├── engine.perft.test.js        # Validação Perft (Startpos, Kiwipete, Position 3/4/5)
    ├── engine.rules.test.js        # Roque, en passant, afogamento, repetição tripla, 50 lances
    ├── ai.search.test.js           # Mate em 1/2/3, táticas forçadas e limites de profundidade
    ├── coach.test.js               # Classificação de lances (Best -> Blunder), ACPL e Win%
    ├── tournament.test.js          # Emparelhamento Suíço, tiebreaks (Buchholz) e premiação
    └── api.e2e.test.js             # Testes de integração HTTP + SSE + SQLite em memória/temp
```

---

## 3. Fluxo de Dados & Arquitetura em Tempo Real

```mermaid
flowchart LR
    UI["Front-end (Esports Arena UI)"] -->|"REST (POST /api/game/move)"| Router["router.js"]
    Router -->|"Valida & Executa"| GM["gameManager.js / roomManager.js"]
    GM -->|"Regras FIDE & FEN"| Engine["src/engine/*"]
    GM -->|"Lance Bot / Coach Eval"| AI["src/ai/*"]
    GM -->|"Persistência"| DB["node:sqlite (data/chess.db)"]
    GM -->|"Push chessState"| SSE["SSE Stream (/api/game/stream)"]
    SSE -->|"Event: state / clock / coach / end"| UI
```

---

## 4. Persistência Local SQLite (`data/chess.db`)

O módulo `src/server/db.js` utiliza `DatabaseSync` de `node:sqlite` com `PRAGMA journal_mode = WAL;` e `PRAGMA foreign_keys = ON;`. Na inicialização, cria as tabelas abaixo caso não existam e semeia o registro inicial do jogador (`id = 1`).

### 4.1 Schema SQL

```sql
CREATE TABLE IF NOT EXISTS profile (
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
  avg_accuracy    REAL    NOT NULL DEFAULT 0.0,
  trophies_json   TEXT    NOT NULL DEFAULT '[]',
  updated_at      TEXT    NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS transactions (
  id          INTEGER PRIMARY KEY AUTOINCREMENT,
  type        TEXT    NOT NULL CHECK (type IN ('TOURNAMENT_ENTRY', 'TOURNAMENT_PRIZE', 'PUZZLE_BONUS', 'TRAINING_BONUS', 'MATCH_REWARD', 'TOPUP')),
  amount      INTEGER NOT NULL,
  balance_after INTEGER NOT NULL,
  description TEXT    NOT NULL,
  ref_id      TEXT,
  created_at  TEXT    NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS games (
  id              TEXT    PRIMARY KEY,
  mode            TEXT    NOT NULL CHECK (mode IN ('QUICK_MATCH', 'COACH_MODE', 'OPENING_TRAINER', 'TOURNAMENT', 'LAN')),
  player_color    TEXT    NOT NULL CHECK (player_color IN ('w', 'b')),
  opponent_name   TEXT    NOT NULL,
  opponent_elo    INTEGER NOT NULL,
  time_control    TEXT    NOT NULL,
  result          TEXT    NOT NULL CHECK (result IN ('1-0', '0-1', '1/2-1/2')),
  termination     TEXT    NOT NULL,
  elo_delta       INTEGER NOT NULL DEFAULT 0,
  accuracy_pct    REAL    NOT NULL DEFAULT 0.0,
  acpl            REAL    NOT NULL DEFAULT 0.0,
  pgn             TEXT    NOT NULL,
  final_fen       TEXT    NOT NULL,
  moves_json      TEXT    NOT NULL,
  created_at      TEXT    NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS puzzle_progress (
  puzzle_id       TEXT    PRIMARY KEY,
  theme           TEXT    NOT NULL,
  rating          INTEGER NOT NULL,
  status          TEXT    NOT NULL CHECK (status IN ('SOLVED', 'FAILED')),
  attempts        INTEGER NOT NULL DEFAULT 1,
  best_time_ms    INTEGER,
  solved_at       TEXT    NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS tournaments (
  id              TEXT    PRIMARY KEY,
  name            TEXT    NOT NULL,
  format          TEXT    NOT NULL CHECK (format IN ('SWISS_4', 'SWISS_6', 'ARENA_CUP')),
  entry_fee       INTEGER NOT NULL,
  prize_pool      INTEGER NOT NULL,
  status          TEXT    NOT NULL CHECK (status IN ('ACTIVE', 'COMPLETED', 'FORFEITED')),
  current_round   INTEGER NOT NULL DEFAULT 1,
  total_rounds    INTEGER NOT NULL,
  state_json      TEXT    NOT NULL,
  created_at      TEXT    NOT NULL DEFAULT (datetime('now')),
  completed_at    TEXT
);

CREATE INDEX IF NOT EXISTS idx_games_created_at ON games(created_at DESC);
CREATE INDEX IF NOT EXISTS idx_transactions_created_at ON transactions(created_at DESC);
```

### 4.2 Regras de Progressão & Economia
- **Elo Rating:** Fórmula FIDE padrão (`K = 32` para `< 2100`, `K = 24` para `2100-2399`, `K = 16` para `>= 2400`) aplicada em partidas ranqueadas contra bots e torneios.
- **XP & Nível Gamer:** `nextLevelXp(level) = 100 * level * 1.25`. Ganho de XP por partida concluída, vitória, precisão `>= 85%` e resolução de puzzles.
- **Arena Coins:** Saldo inicial `1000`. Usado para inscrição em Torneios (`100` a `500` Coins) e recompensado em premiações (`1º`, `2º`, `3º` lugar), bônus diário/recarga gratuita e resolução de puzzles sem dicas.

---

## 5. Motor de Regras & IA (`src/engine/` e `src/ai/`)

### 5.1 Regras FIDE & Validação (`src/engine/`)
- **Regras completas:** Roque (curto/longo, verificação de casas sob ataque e histórico de movimento), *En Passant* (com validação de descoberta horizontal de xeque), Promoção (`q`, `r`, `b`, `n`), Regra dos 50 lances (`halfmoveClock >= 100`), Repetição Tripla (via Zobrist Hash de 64 bits com `BigInt`), Material Insuficiente (`K vs K`, `K+N vs K`, `K+B vs K`, `K+B vs K+B` mesmo bispo) e Afogamento (*Stalemate*).
- **Perft:** `src/engine/perft.js` garante 100% de precisão na geração de lances contra valores canônicos (ex.: Posição inicial `depth 4 = 197.281` nós).

### 5.2 IA Grandmaster (`src/ai/search.js` & `personalities.js`)
- **Algoritmo de Busca:** Negamax com Poda Alpha-Beta, *Iterative Deepening* com controle de tempo, *Transposition Table* (Zobrist), *Quiescence Search* (capturas e promoções), ordenação *MVV-LVA*, *Killer Moves* e *History Heuristic*.
- **Níveis de Personalidade:**

| ID | Nome | Elo Alvo | Profundidade / Tempo | Comportamento |
| :--- | :--- | :---: | :--- | :--- |
| `BEGINNER_800` | Novato da Taverna | `800` | `depth 1-2` / `80ms` | Ruído alto na avaliação (`±180cp`), aceita erros táticos ocasionais |
| `CLUB_1200` | Jogador de Clube | `1200` | `depth 3` / `180ms` | Ruído moderado (`±75cp`), usa livro básico de aberturas |
| `ADVANCED_1600` | Mestre Local | `1600` | `depth 4-5` / `350ms` | Ruído baixo (`±25cp`), calcula táticas de 2-3 lances |
| `MASTER_2000` | Mestre FIDE | `2000` | `depth 6+Q` / `700ms` | Livro estendido, avaliação posicional completa, quase sem ruído |
| `GRANDMASTER_2400` | Grande Mestre | `2400` | `depth 8+Q` / `1500ms` | Busca máxima com TT, Quiescence profunda e seleção ótima |

### 5.3 Coach em Tempo Real (`src/ai/coach.js`)
A cada lance do jogador (no `COACH_MODE` ou via análise pós-lance), o Coach compara o lance jogado (`playedMove`) com o melhor lance da engine (`bestMove`, calculado em `depth 6`):
- **Cálculo de Win%:** `winPct(cp) = 50 + 50 * (2 / (1 + exp(-0.00368208 * cp)) - 1)`
- **Perda de Expectativa (`winLoss = bestWinPct - playedWinPct`):**
  - `BRILLIANT` (`!!`): Sacrifício tático que mantém vantagem ou único lance vencedor com ganho posicional/tático.
  - `BEST` (`★`): `playedMove === bestMove` ou `winLoss <= 0.5%`.
  - `EXCELLENT`: `winLoss <= 2.5%`.
  - `GOOD`: `winLoss <= 5.5%`.
  - `INACCURACY` (`?!`): `winLoss <= 10%`.
  - `MISTAKE` (`?`): `winLoss <= 20%`.
  - `BLUNDER` (`??`): `winLoss > 20%` (ou entrega de mate forçado).
- **ACPL & Precisão:** `accuracyPct` calculada por fórmula Lichess/Chess.com-like sobre `winLoss` médio, e `acpl` (*Average Centipawn Loss*).
- **Feedback Visual:** Retorna setas (`from -> to`, cor verde para melhor lance, âmbar/vermelha para erro/ameaça) e explicação textual em Português (ex.: *"Você deixou escapar um garfo de cavalo em c7"* ou *"Excelente lance desenvolvendo peça e controlando o centro"*).

---

## 6. Modos de Jogo

1. **`QUICK_MATCH` & `COACH_MODE`**: Duelo contra qualquer bot (`BEGINNER_800` a `GRANDMASTER_2400`), escolha de cor (`w`, `b`, `random`) e controle de tempo:
   - `BULLET_1_0` (`60s + 0s`)
   - `BLITZ_3_2` (`180s + 2s`)
   - `RAPID_10_0` (`600s + 0s`)
   - `UNLIMITED` (Sem relógio)
   - No `COACH_MODE`, o HUD exibe barra de avaliação em tempo real, classificação do lance, setas no tabuleiro e botão de Dica (`Hint`).
2. **`OPENING_TRAINER`**: Treino guiado de aberturas clássicas (Italiana, Ruy Lopez, Siciliana Najdorf/Dragão, Defesa Francesa, Gambito da Dama, Índia do Rei). O jogador executa a linha principal; se sair da teoria, o sistema alerta imediatamente, mostra o lance teórico esperado e permite continuar jogando ou resetar a linha.
3. **`PUZZLE_TRAINER`**: Desafios táticos categorizados por tema (`MATE_IN_1`, `MATE_IN_2`, `FORK`, `PIN`, `SKEWER`, `ENDGAME`). Valida lance a lance contra a linha solução, atualiza `tactical_rating`, `puzzles_solved` e concede bônus em Arena Coins.
4. **`TOURNAMENT`**:
   - **Copa Arena / Suíço 4 Rodadas** (8 participantes: jogador + 7 bots) ou **Suíço 6 Rodadas** (12 participantes: jogador + 11 bots).
   - Inscrição em Arena Coins, emparceiramento Suíço por pontuação, desempate por Buchholz, tabela de classificação em tempo real, premiação (`1º: 50%`, `2º: 30%`, `3º: 20%` do *prize pool*) e troféu salvo no perfil.
5. **`LAN`**: Salas Multiplayer na rede local usando código de 6 caracteres (`ABC123`). O servidor expõe o IPv4 local via `/api/network-info` para outro dispositivo na mesma rede Wi-Fi/LAN conectar e jogar em tempo real via SSE.

---

## 7. Contratos da API REST & SSE

Todas as respostas JSON seguem `{ ok: true, data: ... }` em sucesso ou `{ ok: false, error: { code, message } }` em erro (`400`, `404`, `409`, `500`).

### 7.1 Perfil & Economia (`/api/profile`)
| Método | Endpoint | Request Body | Response `data` |
| :--- | :--- | :--- | :--- |
| `GET` | `/api/profile` | — | `{ profile, recentTransactions }` |
| `PATCH` | `/api/profile` | `{ username }` | `{ profile }` |
| `POST` | `/api/profile/topup` | `{ amount?: 500 }` | `{ profile, transaction }` (recarga gratuita quando saldo `< 200`) |

### 7.2 Partida & Coach (`/api/game/*`)
| Método | Endpoint | Request Body | Response `data` / Stream |
| :--- | :--- | :--- | :--- |
| `POST` | `/api/game/start` | `{ mode: 'QUICK_MATCH'\|'COACH_MODE', botId, color: 'w'\|'b'\|'random', timeControl, coachEnabled?: boolean, tournamentId?: string }` | `{ gameId, state: chessState }` |
| `GET` | `/api/game/state` | Query `?gameId=...` (opcional, assume ativa) | `{ state: chessState }` |
| `GET` | `/api/game/stream` | Query `?gameId=...` | **SSE:** eventos `state`, `clock`, `coach`, `gameover`, `ping` |
| `POST` | `/api/game/move` | `{ gameId, from, to, promotion?: 'q'\|'r'\|'b'\|'n' }` | `{ state: chessState, botMoveScheduled: boolean }` |
| `POST` | `/api/game/resign` | `{ gameId }` | `{ state: chessState }` |
| `POST` | `/api/game/draw` | `{ gameId, action: 'OFFER'\|'CLAIM' }` | `{ accepted: boolean, reason, state: chessState }` |
| `POST` | `/api/game/hint` | `{ gameId }` | `{ bestMove: { from, to, san }, evalCp, arrows, explanation }` |
| `POST` | `/api/game/coach/toggle` | `{ gameId, enabled: boolean }` | `{ coachEnabled: boolean, state: chessState }` |

### 7.3 Treinador de Aberturas (`/api/openings`)
| Método | Endpoint | Request Body | Response `data` |
| :--- | :--- | :--- | :--- |
| `GET` | `/api/openings` | — | `{ openings: [{ id, eco, name, color, difficulty, description, movesCount }] }` |
| `POST` | `/api/openings/start` | `{ openingId, color?: 'w'\|'b' }` | `{ sessionId, opening, state: chessState }` |
| `POST` | `/api/openings/move` | `{ sessionId, from, to, promotion? }` | `{ inTheory: boolean, completed: boolean, expectedMove?, feedback, state: chessState }` |

### 7.4 Puzzles Táticos (`/api/puzzles/*`)
| Método | Endpoint | Request Body | Response `data` |
| :--- | :--- | :--- | :--- |
| `GET` | `/api/puzzles/next` | Query `?theme=ALL\|MATE_IN_1\|...&ratingRange=...` | `{ puzzle: { id, theme, rating, title, fen, sideToMove, totalMoves } }` |
| `GET` | `/api/puzzles/stats` | — | `{ tacticalRating, puzzlesSolved, byTheme: Record<string, number> }` |
| `POST` | `/api/puzzles/:id/attempt` | `{ from, to, promotion?, moveIndex, elapsedMs }` | `{ correct: boolean, solved: boolean, failed: boolean, autoReply?, ratingDelta?, coinsEarned?, explanation }` |
| `POST` | `/api/puzzles/:id/hint` | `{ moveIndex }` | `{ square: string, hintText: string }` |

### 7.5 Torneios (`/api/tournaments/*`)
| Método | Endpoint | Request Body | Response `data` |
| :--- | :--- | :--- | :--- |
| `GET` | `/api/tournaments` | — | `{ active: TournamentSummary \| null, history: TournamentSummary[] }` |
| `POST` | `/api/tournaments/create` | `{ name, format: 'SWISS_4'\|'SWISS_6'\|'ARENA_CUP', entryFee: number, timeControl }` | `{ tournament, profile }` |
| `GET` | `/api/tournaments/:id` | — | `{ tournament: { id, name, format, status, currentRound, totalRounds, standings, pairings, prizePool } }` |
| `POST` | `/api/tournaments/:id/next-round` | — | `{ tournament, playerMatchGameId?: string }` |
| `POST` | `/api/tournaments/:id/forfeit` | — | `{ tournament }` |

### 7.6 Histórico & Replay (`/api/games`)
| Método | Endpoint | Request Body | Response `data` |
| :--- | :--- | :--- | :--- |
| `GET` | `/api/games` | Query `?limit=20&offset=0&mode=ALL` | `{ games: GameSummary[], total: number }` |
| `GET` | `/api/games/:id` | — | `{ game: GameDetailWithMovesJson }` |
| `GET` | `/api/games/:id/pgn` | — | `text/plain` (download `.pgn`) |

### 7.7 Multiplayer LAN & Rede (`/api/rooms/*`, `/api/network-info`)
| Método | Endpoint | Request Body | Response `data` / Stream |
| :--- | :--- | :--- | :--- |
| `GET` | `/api/network-info` | — | `{ port, urls: string[], primaryIp: string }` |
| `GET` | `/api/rooms` | — | `{ rooms: RoomSummary[] }` |
| `POST` | `/api/rooms` | `{ hostName, color: 'w'\|'b'\|'random', timeControl }` | `{ roomCode, playerToken, playerColor, state: chessState }` |
| `POST` | `/api/rooms/:code/join` | `{ guestName }` | `{ roomCode, playerToken, playerColor, state: chessState }` |
| `GET` | `/api/rooms/:code/stream` | Query `?token=...` | **SSE:** eventos `room_state`, `move`, `gameover`, `rematch`, `ping` |
| `POST` | `/api/rooms/:code/move` | `{ token, from, to, promotion? }` | `{ state: chessState }` |
| `POST` | `/api/rooms/:code/resign` | `{ token }` | `{ state: chessState }` |
| `POST` | `/api/rooms/:code/rematch` | `{ token }` | `{ accepted: boolean, state: chessState }` |
| `POST` | `/api/rooms/:code/leave` | `{ token }` | `{ closed: boolean }` |

---

## 8. Schema Completo de `chessState`

Objeto canônico trafegado em todas as respostas de jogo e eventos SSE:

```ts
interface ChessState {
  gameId: string;
  mode: 'QUICK_MATCH' | 'COACH_MODE' | 'OPENING_TRAINER' | 'TOURNAMENT' | 'LAN';
  status: 'WAITING' | 'ACTIVE' | 'CHECKMATE' | 'STALEMATE' | 'DRAW_REPETITION' | 'DRAW_FIFTY_MOVES' | 'DRAW_INSUFFICIENT' | 'DRAW_AGREED' | 'RESIGNED' | 'TIMEOUT';
  fen: string;                  // FEN atual completo
  turn: 'w' | 'b';              // De quem é a vez
  playerColor: 'w' | 'b';       // Orientação do jogador local
  ply: number;                  // Meio-lance atual (0 = início)
  moveNumber: number;           // Número do lance (1, 2, 3...)
  inCheck: boolean;
  checkedKingSquare: string | null; // Ex: "e1" ou null

  players: {
    w: { name: string; elo: number; isBot: boolean; connected: boolean };
    b: { name: string; elo: number; isBot: boolean; connected: boolean };
  };

  clock: {
    enabled: boolean;
    timeControl: string;        // Ex: "BLITZ_3_2"
    incrementMs: number;
    wMs: number;
    bMs: number;
    lastTickAt: number;         // Epoch ms para interpolação suave no cliente
  };

  lastMove: {
    from: string;               // Ex: "e2"
    to: string;                 // Ex: "e4"
    san: string;                // Ex: "e4"
    piece: string;              // 'p'|'n'|'b'|'r'|'q'|'k'
    captured?: string;
    promotion?: string;
    flags: string;              // Ex: "normal"|"capture"|"castle_k"|"castle_q"|"en_passant"|"promotion"
  } | null;

  legalMoves: Record<string, Array<{
    to: string;
    promotion?: ('q' | 'r' | 'b' | 'n')[];
    flags: string;
  }>>;                          // Mapa origem -> destinos legais (evita dessincronia na UI)

  captured: {
    byWhite: string[];          // Peças pretas capturadas
    byBlack: string[];          // Peças brancas capturadas
    materialDiff: number;       // + para brancas, - para pretas
  };

  history: Array<{
    ply: number;
    san: string;
    uci: string;
    fen: string;
    evalCp?: number;
    classification?: 'BRILLIANT' | 'BEST' | 'EXCELLENT' | 'GOOD' | 'INACCURACY' | 'MISTAKE' | 'BLUNDER';
  }>;

  coach: {
    enabled: boolean;
    evalCp: number;             // Centipawns da perspectiva das brancas (ex: +145, ou +/- 99999 para mate)
    mateIn: number | null;      // Ex: 2 para mate em 2 das brancas, -2 para pretas
    winPctWhite: number;        // 0..100
    lastMoveFeedback: {
      classification: 'BRILLIANT' | 'BEST' | 'EXCELLENT' | 'GOOD' | 'INACCURACY' | 'MISTAKE' | 'BLUNDER';
      winLoss: number;
      bestMove: { from: string; to: string; san: string };
      explanation: string;
      arrows: Array<{ from: string; to: string; color: 'green' | 'amber' | 'red' | 'cyan' }>;
    } | null;
    playerAccuracyPct: number;
    playerAcpl: number;
  };

  result: {
    winner: 'w' | 'b' | 'draw' | null;
    score: '1-0' | '0-1' | '1/2-1/2' | null;
    reason: string | null;
    eloDelta: number;
    xpEarned: number;
    coinsEarned: number;
  } | null;
}
```

---

## 9. Diretrizes de Front-end (Gamer Esports Arena) & QA

### 9.1 UX / UI & Performance (60fps)
- **Estética:** Tema escuro profundo (`#0b0f19`), superfícies em *glassmorphism* sutil, acentos ciano elétrico / dourado real para vitórias e badges de precisão.
- **Tabuleiro:** Drag-and-drop fluido + Click-to-Move + atalhos de teclado (`←` / `→` no replay, `F` para inverter tabuleiro, `H` para dica). Peças em SVG vetorial nítido, camada `<svg>` sobreposta para setas do Coach e círculos de casas legais.
- **Áudio:** Sintetizador via `AudioContext` (sem arquivos `.mp3` externos) gerando timbres distintos para movimento de madeira, captura, xeque, roque, erro, tic-tac de relógio (`< 10s`) e fanfarra de vitória.

### 9.2 Critérios de Aceite (QA)
1. **Perft 100% exato** em posições padrão (Startpos depths 1–4, Kiwipete depths 1–3, posições de en passant e promoção).
2. **Zero vazamento de estado** em LAN: `legalMoves` só é enviado ou aceito para a cor do jogador da vez; reconexão via SSE restaura o tabuleiro e relógio sem perda.
3. **Resiliência:** `npm test` executa toda a suíte via `node --test tests/*.test.js` sem dependências externas e com banco SQLite temporário isolado.
