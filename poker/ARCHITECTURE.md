# Arquitetura Técnica — Texas Hold'em No-Limit & Grandmaster GTO Trainer

Este documento define a arquitetura oficial, contratos de API, estruturas de dados, regras de motor de jogo, inteligência artificial GTO, módulo de treino e especificações de interface para execução local com **zero dependências externas**.

---

## 1. Stack Tecnológica e Princípios

- **Runtime Back-end:** Node.js `v24.19.0` com ES Modules nativos (`"type": "module"`).
- **Módulos Nativos Utilizados:** `node:http`, `node:fs/promises`, `node:path`, `node:crypto`, `node:sqlite` (`DatabaseSync`), `node:os`, `node:test`, `node:assert/strict`.
- **Zero Dependências Externas:** Sem `npm install`, sem bundlers, sem transpilers. O servidor inicia imediatamente com `node src/server.js` ou `npm.cmd start`.
- **Front-end:** HTML5 + CSS3 moderno (Grid/Flexbox, CSS 3D Transforms para *card flip*, `@keyframes` e `requestAnimationFrame` a 60fps) + Vanilla JavaScript (ES Modules no browser) + **Web Audio API** para síntese procedural de efeitos sonoros.
- **Persistência Local:** Banco **SQLite nativo** (`node:sqlite` — `DatabaseSync`) em `data/poker.db` (com modo WAL e escrita transacional), mantendo retrocompatibilidade de interface pública com `WalletStore` (`data/wallet.json` legado/opcional em testes isolados).

---

## 2. Estrutura de Diretórios

```text
poker game/
├── package.json
├── ARCHITECTURE.md
├── data/
│   ├── poker.db                 # Banco SQLite nativo (carteira, transações, mãos, HUD stats)
│   └── wallet.json              # Carteira JSON legada/compatibilidade de testes (opcional)
├── src/
│   ├── server.js                # Servidor HTTP nativo (API REST + SSE + arquivos estáticos)
│   ├── engine/
│   │   ├── cards.js             # Baralho, embaralhamento Fisher-Yates (crypto.randomInt), representações
│   │   ├── evaluator.js         # Avaliador de mãos (7 cartas -> melhor mão de 5 cartas + tie-breakers)
│   │   ├── pots.js              # Cálculo de Main Pot e múltiplos Side Pots + distribuição de ganhadores (incl. Run It Twice)
│   │   ├── rules.js             # Constantes de stakes, blinds, premiações e cenários de Spot Trainer
│   │   └── table.js             # Máquina de estados da mesa (Cash, Sit&Go/MTT, Treino GTO, Spot Trainer, LAN)
│   ├── ai/
│   │   ├── profiles.js          # Perfis de IA (Grandmaster GTO, TAG, LAG, Nit, Calling Station)
│   │   ├── equity.js            # Simulador Monte Carlo (equidade vs range/mãos aleatórias + outs)
│   │   ├── gtoEngine.js         # Motor de decisão GTO (ranges 13x13, textura de board, SPR, EV, sizing)
│   │   ├── ranges.js            # Matriz de Ranges Pré-Flop 13x13 por posição (UTG..BB)
│   │   └── coach.js             # Módulo de Treino GTO (análise em tempo real, pot odds, EV, feedback pós-ação)
│   └── server/
│       ├── db.js                # Inicialização e migrations do SQLite nativo (node:sqlite DatabaseSync)
│       ├── router.js            # Roteamento HTTP REST, SSE, parsing JSON, CORS local e tratamento de erros
│       ├── walletStore.js       # Interface unificada de carteira (SQLite poker.db + retrocompatibilidade JSON)
│       ├── handHistoryStore.js  # Persistência e consulta de histórico de mãos e HUD stats no SQLite
│       ├── roomManager.js       # Gerenciador de salas Multiplayer LAN e broadcast via SSE
│       └── sessionManager.js    # Gerencia a instância ativa da mesa (single-player local)
├── public/
│   ├── index.html               # Estrutura da aplicação (Lobby, Mesa 6-max/HU, HUD Coach, Modal Carteira)
│   ├── css/
│   │   ├── main.css             # Tema luxuoso, layout responsivo, lobby e modais
│   │   ├── table.css            # Mesa oval de feltro, assentos, botões de dealer, potes e controles
│   │   └── animations.css       # Flip 3D de cartas, deslize de fichas, dealing, brilho de vencedor
│   └── js/
│       ├── app.js               # Bootstrap, loop de estado, fila de animação e orquestração
│       ├── api.js               # Cliente HTTP para os endpoints /api/*
│       ├── audio.js             # Sintetizador Web Audio API (cartas, fichas, check, fold, all-in, vitória)
│       ├── tableRenderer.js     # Renderização da mesa, cartas, fichas, potes e animações 60fps
│       ├── controls.js          # Slider de aposta, atalhos (1/2 Pot, 3/4 Pot, Pot, All-In), ações
│       ├── coachHud.js          # Painel do Coach GTO (equidade, pot odds, recomendação, review pós-mão)
│       └── walletUi.js          # Interface de carteira, recarga fictícia, histórico e estatísticas
└── tests/
    ├── evaluator.test.js        # Testes unitários do avaliador de 7 cartas e desempates
    ├── pots.test.js             # Testes de side pots, all-in múltiplo e split pots
    ├── table.test.js            # Testes de fluxo completo de mão, blinds, rebuy e eliminação em torneio
    ├── gto.test.js              # Testes do simulador Monte Carlo, Coach GTO e decisões do Grandmaster
    └── wallet.test.js           # Testes de persistência, transações, cash-out e premiação
```

---

## 3. Persistência Local em SQLite Nativo (`data/poker.db`) e Retrocompatibilidade

A persistência principal utiliza o módulo nativo **`node:sqlite` (`DatabaseSync`)** em `data/poker.db` (`PRAGMA journal_mode = WAL; PRAGMA foreign_keys = ON;`).

### 3.1. Compatibilidade de `WalletStore` (Preservação dos 24 Testes)
- A classe `WalletStore` mantém **exatamente a mesma assinatura pública** (`init()`, `getWallet()`, `topUp(amount)`, `debit(type, amount, description)`, `credit(type, amount, description)`, `recordHandStats(...)`, `recordTournamentResult(...)`).
- Quando instanciada com caminho terminado em `.json` (ex.: `tests/wallet.test.js` usando arquivos temporários), `WalletStore` continua operando no modo JSON atômico (`data/wallet.json`) sem quebrar nenhum teste existente; quando apontada para `.db` (padrão de produção `data/poker.db`), opera diretamente no SQLite.
- Caso exista `data/wallet.json` e `data/poker.db` esteja vazio na primeira execução, o sistema realiza migração automática única do saldo e transações.

### 3.2. Schema SQLite (`data/poker.db`)

```sql
CREATE TABLE IF NOT EXISTS wallet (
  id INTEGER PRIMARY KEY CHECK (id = 1),
  version INTEGER NOT NULL DEFAULT 1,
  balance REAL NOT NULL DEFAULT 1000.00,
  currency TEXT NOT NULL DEFAULT 'USD',
  total_deposited REAL NOT NULL DEFAULT 1000.00,
  total_wagered REAL NOT NULL DEFAULT 0.00,
  total_won REAL NOT NULL DEFAULT 0.00,
  net_profit REAL NOT NULL DEFAULT 0.00,
  hands_played INTEGER NOT NULL DEFAULT 0,
  tournaments_played INTEGER NOT NULL DEFAULT 0,
  tournaments_cashed INTEGER NOT NULL DEFAULT 0,
  updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS transactions (
  id TEXT PRIMARY KEY,
  timestamp TEXT NOT NULL,
  type TEXT NOT NULL,
  amount REAL NOT NULL,
  balance_after REAL NOT NULL,
  description TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS hands (
  id TEXT PRIMARY KEY,
  session_id TEXT NOT NULL,
  hand_number INTEGER NOT NULL,
  timestamp TEXT NOT NULL,
  mode TEXT NOT NULL,
  table_size TEXT NOT NULL,
  small_blind REAL NOT NULL,
  big_blind REAL NOT NULL,
  hero_position TEXT NOT NULL,
  hero_cards_json TEXT NOT NULL,
  board_json TEXT NOT NULL,
  second_board_json TEXT,
  total_pot REAL NOT NULL,
  hero_profit REAL NOT NULL,
  coach_worst_grade TEXT,
  players_json TEXT NOT NULL,
  actions_json TEXT NOT NULL,
  winners_json TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_hands_timestamp ON hands(timestamp DESC);
CREATE INDEX IF NOT EXISTS idx_hands_grade ON hands(coach_worst_grade);

CREATE TABLE IF NOT EXISTS hud_stats (
  player_key TEXT PRIMARY KEY,
  hands_played INTEGER NOT NULL DEFAULT 0,
  vpip_count INTEGER NOT NULL DEFAULT 0,
  pfr_count INTEGER NOT NULL DEFAULT 0,
  three_bet_opps INTEGER NOT NULL DEFAULT 0,
  three_bet_count INTEGER NOT NULL DEFAULT 0,
  cbet_opps INTEGER NOT NULL DEFAULT 0,
  cbet_count INTEGER NOT NULL DEFAULT 0,
  aggressive_actions INTEGER NOT NULL DEFAULT 0,
  passive_calls INTEGER NOT NULL DEFAULT 0,
  updated_at TEXT NOT NULL
);
```

### 3.3. Formato JSON de `Wallet` (compatível com `data/wallet.json`)

```json
{
  "version": 1,
  "balance": 1000.00,
  "currency": "USD",
  "stats": {
    "totalDeposited": 1000.00,
    "totalWagered": 0.00,
    "totalWon": 0.00,
    "netProfit": 0.00,
    "handsPlayed": 0,
    "tournamentsPlayed": 0,
    "tournamentsCashed": 0
  },
  "transactions": [
    {
      "id": "tx_1734883300000_a1b2",
      "timestamp": "2026-12-22T16:01:40.000Z",
      "type": "INITIAL_GRANT",
      "amount": 1000.00,
      "balanceAfter": 1000.00,
      "description": "Saldo inicial da carteira"
    }
  ]
}
```

### Tipos de Transação (`type`)
- `INITIAL_GRANT`: Crédito inicial automático.
- `TOP_UP`: Recarga gratuita fictícia solicitada pelo usuário (ex: +$500 ou +$1.000, sem bloqueio, apenas registrada no histórico).
- `CASH_BUY_IN`: Débito ao entrar em mesa de Cash Game.
- `CASH_REBUY`: Débito ao recarregar fichas na mesa de Cash Game.
- `CASH_CASHOUT`: Crédito ao sair da mesa de Cash Game com o stack restante.
- `TOURNAMENT_BUY_IN`: Débito de inscrição em Sit & Go / MTT.
- `TOURNAMENT_PRIZE`: Crédito de premiação ao finalizar torneio (1º, 2º ou 3º lugar).

---

## 4. Modos de Jogo e Configurações

### 4.1. Cash Game (`mode: "CASH"`)
- **Stakes disponíveis:**
  - `MICRO`: `$0.50 / $1.00` (Min Buy-in: `$20`, Max Buy-in: `$100`)
  - `LOW`: `$2.00 / $5.00` (Min Buy-in: `$100`, Max Buy-in: `$500`)
  - `HIGH`: `$10.00 / $25.00` (Min Buy-in: `$500`, Max Buy-in: `$2500`)
- **Mesas:** `HEADS_UP` (2 assentos) ou `6MAX` (6 assentos).
- **Rebuy / Top-Up:** Permitido entre mãos (quando o stack do jogador humano estiver abaixo do Max Buy-in da stake), debitando da carteira.
- **Cash-Out:** O jogador pode encerrar a sessão entre mãos (ou após dar fold) devolvendo 100% do seu stack atual para a carteira (`poker.db` / `wallet.json`).
- **Run It Twice (`runItTwice: boolean`):** Toggle opcional em Cash Game. Quando ativado e ocorre **all-in** antes do river (com ≥ 2 jogadores ativos e cartas comunitárias faltantes), o motor gera um segundo board (`secondBoard`) a partir das cartas restantes do baralho e divide cada pote (Main e Side Pots) em **50% para o Board 1** e **50% para o Board 2** (fichas ímpares seguem a regra TDA/WSOP no Board 1).
- **Rabbit Hunting:** Disponível após o jogador humano dar fold (em `CASH` ou `TRAINING`) via `POST /api/game/rabbit-hunt`, revelando visualmente as cartas comunitárias restantes que teriam saído sem alterar o resultado da mão.

### 4.2. Torneios Sit & Go / MTT (`mode: "TOURNAMENT"`)
- **Formatos:**
  - `SNG_6MAX`: Sit & Go 6 jogadores (1 mesa). Premiação: 1º (65%), 2º (35%).
  - `MTT_18`: Torneio simulado 18 jogadores (estrutura com eliminação progressiva até mesa final de 6 jogadores). Premiação: 1º (50%), 2º (30%), 3º (20%).
- **Buy-ins disponíveis:** `$10`, `$50`, `$200`.
- **Stack inicial:** `1500` fichas (150 BB no Nível 1).
- **Estrutura de Blinds Crescentes (a cada `8` mãos ou `120` segundos, o que ocorrer primeiro):**
  1. `10 / 20` (Ante `0`)
  2. `15 / 30` (Ante `0`)
  3. `25 / 50` (Ante `5`)
  4. `50 / 100` (Ante `10`)
  5. `75 / 150` (Ante `15`)
  6. `100 / 200` (Ante `25`)
  7. `150 / 300` (Ante `30`)
  8. `250 / 500` (Ante `50`)
  9. `400 / 800` (Ante `100`)
  10. `600 / 1200` (Ante `150`)
- **Eliminação:** Jogador com `0` fichas ao final da mão é marcado como `ELIMINATED` e recebe sua colocação final. Quando restar 1 jogador (ou o humano for eliminado), o torneio finaliza e credita a premiação automaticamente na carteira.

### 4.3. Modo Treino / Duelo GTO (`mode: "TRAINING"`)
- Pode ser iniciado em `HEADS_UP` (Duelo direto contra **Grandmaster GTO**) ou `6MAX` (mesa mista ou só Grandmasters).
- Ficha virtual de treino (sem risco real na carteira, `100 BB` resetável a qualquer momento).
- **Coach GTO HUD** ativado por padrão (também pode ser ligado como opção educativa em Cash/Torneio se desejado, mas no modo Treino exibe análise completa em tempo real e revisão pós-decisão).
- Suporta **Rabbit Hunting** após fold do jogador humano.

### 4.4. Spot Trainer (`mode: "SPOT_TRAINER"`)
Modo focado em prática deliberada com **4 cenários pré-configurados** (`spotId`), iniciando a mão diretamente na situação tática específica (sem risco na carteira):
1. **`SHORT_STACK_15BB`**: Torneio/SNG com stack efetivo de `15 BB` no `BTN` ou `SB`, ideal para treinar *Push/Fold* e *3-bet Shove* Nash.
2. **`BB_VS_BTN_SRP`**: Single-Raised Pot (`BTN` abre `2.5 BB`, `BB` defende) já posicionado no **Flop** com board e SPR configurados.
3. **`CBET_WET_BOARD`**: Herói em posição (`CO`/`BTN`) como agressor pré-flop enfrentando Flop conectado/molhado (`9h 8h 6c` ou similar) para decisão de C-Bet vs Check-back.
4. **`FACING_3BET`**: Herói abriu do `CO`/`BTN`, recebeu **3-Bet** do `SB`/`BB` e precisa decidir entre *4-Bet*, *Call* ou *Fold*.

### 4.5. Multiplayer na Rede Local (LAN)
- Permite criar e ingressar em salas na mesma rede Wi-Fi/LAN sem dependências externas, usando **Server-Sent Events (SSE)** para sincronização em tempo real e **REST** para ações.
- Cada jogador conectado recebe apenas as suas próprias `holeCards` (cartas dos oponentes permanecem `["??", "??"]` até o `SHOWDOWN`).
- Suporta salas `CASH` ou `TRAINING` com 2 a 6 assentos humanos (vagas vazias podem ser preenchidas por IAs ou deixadas abertas).

---

## 5. Contratos da API HTTP REST

Servidor local padrão: `http://localhost:3000`.
Todas as respostas usam `Content-Type: application/json; charset=utf-8`.
Em caso de erro, retornar HTTP `400`, `404` ou `409` com payload:
```json
{
  "ok": false,
  "error": {
    "code": "INSUFFICIENT_FUNDS",
    "message": "Saldo insuficiente na carteira para este buy-in."
  }
}
```

### 5.1. Endpoints de Carteira (`/api/wallet`)

#### `GET /api/wallet`
Retorna o estado atual da carteira e as últimas 50 transações.
- **Response `200`:**
```json
{
  "ok": true,
  "wallet": {
    "balance": 1000.00,
    "currency": "USD",
    "stats": {
      "totalDeposited": 1000.00,
      "totalWagered": 0.00,
      "totalWon": 0.00,
      "netProfit": 0.00,
      "handsPlayed": 0,
      "tournamentsPlayed": 0,
      "tournamentsCashed": 0
    },
    "transactions": []
  }
}
```

#### `POST /api/wallet/topup`
Adiciona fundos fictícios gratuitos à carteira.
- **Request:**
```json
{
  "amount": 500
}
```
*(Valores aceitos: `100` a `10000`)*
- **Response `200`:** Mesmo formato de `GET /api/wallet`.

#### `GET /api/wallet/history`
Retorna série temporal de pontos para o **Gráfico de Bankroll** no modal de carteira/estatísticas.
- **Query params opcionais:** `limit` (padrão `100`, máx `500`).
- **Response `200`:**
```json
{
  "ok": true,
  "points": [
    {
      "index": 0,
      "timestamp": "2026-12-22T16:01:40.000Z",
      "type": "INITIAL_GRANT",
      "delta": 1000.00,
      "balance": 1000.00,
      "label": "Saldo inicial da carteira"
    }
  ]
}
```

---

### 5.2. Endpoints de Sessão e Mesa (`/api/game`)

#### `GET /api/game/state`
Retorna o estado atual da mesa ativa (`null` se estiver no lobby).
- **Response `200`:**
```json
{
  "ok": true,
  "gameState": { "...": "ver Seção 5.3" }
}
```

#### `POST /api/game/start`
Inicia uma nova sessão de Cash Game, Torneio ou Treino GTO.
- **Request:**
```json
{
  "mode": "CASH",
  "tableSize": "6MAX",
  "stakeId": "LOW",
  "buyIn": 200,
  "tournamentType": "SNG_6MAX",
  "tournamentBuyIn": 50,
  "coachEnabled": true,
  "opponentProfile": "MIXED",
  "runItTwice": false,
  "spotId": "BB_VS_BTN_SRP"
}
```
*Notas:*
- `mode`: `"CASH" | "TOURNAMENT" | "TRAINING" | "SPOT_TRAINER"`
- `tableSize`: `"HEADS_UP" | "6MAX"`
- `opponentProfile`: `"GRANDMASTER_GTO" | "MIXED" | "TAG" | "LAG" | "NIT" | "CALLING_STATION"`
- `runItTwice`: opcional (`boolean`, padrão `false`, aplicável em `CASH`).
- `spotId`: obrigatório quando `mode === "SPOT_TRAINER"` (`"SHORT_STACK_15BB" | "BB_VS_BTN_SRP" | "CBET_WET_BOARD" | "FACING_3BET"`).
- **Response `200`:** `{ "ok": true, "gameState": { ... }, "wallet": { ... } }`

#### `POST /api/game/action`
Executa a ação do jogador humano quando for a sua vez.
- **Request:**
```json
{
  "action": "RAISE",
  "amount": 15.00
}
```
*Regras de `action` e `amount`:*
- `action`: `"FOLD" | "CHECK" | "CALL" | "BET" | "RAISE" | "ALL_IN"`
- `amount`: obrigatório para `"BET"` e `"RAISE"` representando o **valor total da aposta na street atual** (ex: se o blind é $2 e o jogador dá raise para $6, `amount` é `6`). Para `"CHECK"`, `"CALL"`, `"FOLD"`, `"ALL_IN"`, `amount` é ignorado.
- **Response `200`:** `{ "ok": true, "gameState": { ... }, "coachFeedback": { ... } }`

#### `POST /api/game/ai-step`
Avança exatamente **1 turno de IA** (ou avança para a próxima street/showdown se a rodada de apostas terminou).
*Por que este endpoint existe?* Para permitir que o front-end anime cada decisão das IAs sequencialmente (com delay visual de ~650ms, som de fichas/cartas e flip 3D do board) mantendo o back-end 100% determinístico, síncrono e facilmente testável sem race conditions.
- **Request:** `{}` (vazio)
- **Response `200`:** `{ "ok": true, "gameState": { ... } }`

#### `POST /api/game/next-hand`
Inicia a próxima mão após `SHOWDOWN` ou `HAND_COMPLETE` (rotaciona o botão de Dealer, atualiza nível de blind em torneio, elimina jogadores zerados).
- **Request:** `{}`
- **Response `200`:** `{ "ok": true, "gameState": { ... } }`

#### `POST /api/game/rebuy`
*(Apenas Cash Game)* Recarrega o stack do jogador humano entre mãos, debitando da carteira.
- **Request:**
```json
{
  "amount": 100
}
```
- **Response `200`:** `{ "ok": true, "gameState": { ... }, "wallet": { ... } }`

#### `POST /api/game/cashout`
Encerra a sessão atual. No Cash Game, devolve o stack atual do jogador humano para a carteira (`poker.db` / `wallet.json`). Em Torneio (se desistir antes do fim), Treino ou Spot Trainer, apenas encerra a sessão.
- **Request:** `{}`
- **Response `200`:** `{ "ok": true, "cashedOutAmount": 245.50, "wallet": { ... } }`

#### `POST /api/game/rabbit-hunt`
*(Disponível nos modos `TRAINING` e `CASH` após o jogador humano dar `FOLD`)*
Revela as cartas comunitárias restantes que teriam saído no deck atual sem alterar potes ou vencedores.
- **Request:** `{}`
- **Response `200`:**
```json
{
  "ok": true,
  "revealedCards": ["Tc", "2d"],
  "fullBoard": ["Ah", "Kd", "7s", "Tc", "2d"]
}
```

#### `POST /api/game/run-it-twice`
Alterna `runItTwice` (`true`/`false`) na sessão de Cash Game ativa (efeito imediato a partir do próximo all-in antes do river).
- **Request:** `{ "enabled": true }`
- **Response `200`:** `{ "ok": true, "runItTwice": true, "gameState": { ... } }`

---

### 5.3. Contrato Completo do Objeto `gameState`

O back-end **nunca** envia as cartas fechadas (`holeCards`) das IAs enquanto a mão estiver em andamento (envia `["??", "??"]`), revelando-as apenas no `SHOWDOWN` para jogadores que chegaram ao showdown.

```json
{
  "sessionId": "sess_1734883300",
  "mode": "CASH",
  "tableSize": "6MAX",
  "coachEnabled": true,
  "runItTwice": false,
  "spotId": null,
  "handNumber": 12,
  "phase": "FLOP",
  "smallBlind": 2,
  "bigBlind": 5,
  "ante": 0,
  "tournament": null,
  "dealerSeat": 2,
  "sbSeat": 3,
  "bbSeat": 4,
  "activeSeat": 0,
  "pots": [
    {
      "amount": 45.00,
      "eligibleSeats": [0, 1, 3]
    }
  ],
  "totalPot": 45.00,
  "currentBet": 10.00,
  "minRaiseTo": 20.00,
  "communityCards": ["Ah", "Kd", "7s"],
  "secondBoard": null,
  "rabbitHunt": {
    "available": false,
    "revealedCards": []
  },
  "players": [
    {
      "seat": 0,
      "id": "human",
      "name": "Você",
      "isHuman": true,
      "profile": "HUMAN",
      "position": "UTG",
      "stack": 190.00,
      "currentBet": 10.00,
      "totalCommitted": 10.00,
      "holeCards": ["As", "Qc"],
      "status": "ACTIVE",
      "lastAction": "CALL",
      "lastActionAmount": 10.00,
      "isAllIn": false,
      "isWinner": false,
      "handRankName": null,
      "hudStats": {
        "handsPlayed": 12,
        "vpip": 25.0,
        "pfr": 16.7,
        "threeBet": 8.3,
        "cbet": 66.7,
        "af": 2.4
      }
    },
    {
      "seat": 1,
      "id": "ai_1",
      "name": "Grandmaster GTO",
      "isHuman": false,
      "profile": "GRANDMASTER_GTO",
      "position": "MP",
      "stack": 485.00,
      "currentBet": 10.00,
      "totalCommitted": 10.00,
      "holeCards": ["??", "??"],
      "status": "ACTIVE",
      "lastAction": "RAISE",
      "lastActionAmount": 10.00,
      "isAllIn": false,
      "isWinner": false,
      "handRankName": null,
      "hudStats": {
        "handsPlayed": 12,
        "vpip": 24.0,
        "pfr": 20.0,
        "threeBet": 10.5,
        "cbet": 72.0,
        "af": 3.1
      }
    }
  ],
  "validActions": {
    "canFold": true,
    "canCheck": false,
    "canCall": true,
    "callAmount": 0,
    "canBet": false,
    "canRaise": true,
    "minRaiseTo": 20.00,
    "maxRaiseTo": 200.00,
    "presets": {
      "halfPot": 22.50,
      "threeQuarterPot": 33.75,
      "pot": 45.00,
      "allIn": 200.00
    }
  },
  "coachAnalysis": {
    "equityPct": 64.2,
    "potOddsPct": 18.2,
    "evCall": 28.90,
    "spr": 4.2,
    "recommendedAction": "RAISE",
    "recommendedSize": 28.00,
    "reasoning": "Top pair com top kicker em board seco. Você tem 64.2% de equidade e vantagem de range."
  },
  "lastCoachFeedback": {
    "grade": "OPTIMAL",
    "playerAction": "CALL",
    "recommendedAction": "CALL",
    "evDelta": 0.0,
    "summary": "Boa defesa no Big Blind com pot odds favoráveis (3.5:1)."
  },
  "winners": [],
  "pendingAiTurn": false,
  "pendingStreetAdvance": false,
  "lastEvent": {
    "type": "PLAYER_ACTION",
    "seat": 1,
    "action": "RAISE",
    "amount": 10.00
  }
}
```

#### Valores possíveis de `phase`:
- `"WAITING"` (aguardando início)
- `"PREFLOP"`
- `"FLOP"`
- `"TURN"`
- `"RIVER"`
- `"SHOWDOWN"` (cartas reveladas e vencedores pagos)
- `"HAND_COMPLETE"` (todos deram fold para um vencedor sem showdown)
- `"TOURNAMENT_OVER"` (torneio finalizado com tabela de premiação)

#### Objeto `tournament` (quando `mode === "TOURNAMENT"`):
```json
{
  "type": "MTT_18",
  "buyIn": 50,
  "prizePool": 900,
  "payouts": [450, 270, 180],
  "level": 3,
  "handsInLevel": 4,
  "handsPerLevel": 8,
  "secondsRemainingInLevel": 75,
  "blindTimerSeconds": 75,
  "playersRemaining": 4,
  "totalEntrants": 18,
  "avgStack": 6750,
  "isBubble": true,
  "isFinalTable": true,
  "leaderboard": [
    { "id": "ai_2", "name": "Grandmaster GTO", "stack": 11200, "isHuman": false },
    { "id": "human", "name": "Você", "stack": 6400, "isHuman": true }
  ],
  "humanFinishPosition": null,
  "humanPrizeWon": 0
}
```
*Nota:* `secondsRemainingInLevel` é mantido por retrocompatibilidade; `blindTimerSeconds` expõe o mesmo contador para o painel MTT.

---

### 5.4. Endpoints de Coach GTO, Ranges e Histórico de Mãos

#### `GET /api/coach/ranges?position=BTN`
Retorna a matriz 13×13 de ranges pré-flop GTO para a posição solicitada (`UTG`, `MP`, `CO`, `BTN`, `SB`, `BB`).
- **Eixos:** Linhas e colunas ordenadas de `A` até `2` (`["A","K","Q","J","T","9","8","7","6","5","4","3","2"]`). Diagonal = pares (`AA`..`22`); triângulo superior = suited (`AKs`); triângulo inferior = offsuit (`AKo`).
- **Response `200`:**
```json
{
  "ok": true,
  "position": "BTN",
  "ranks": ["A", "K", "Q", "J", "T", "9", "8", "7", "6", "5", "4", "3", "2"],
  "matrix": [
    [
      {
        "hand": "AA",
        "primaryAction": "RAISE",
        "frequencies": { "RAISE": 1.0, "THREE_BET": 1.0, "CALL": 0.0, "FOLD": 0.0 }
      }
    ]
  ]
}
```

#### `GET /api/hands?grade=ALL|MISTAKE|BLUNDER`
Lista as mãos salvas no SQLite (`hands`), filtráveis pela pior nota do Coach (`coachWorstGrade`).
- **Query params:** `grade` (`ALL` padrão, `OPTIMAL`, `ACCEPTABLE`, `MISTAKE`, `BLUNDER`), `limit` (padrão `50`).
- **Response `200`:**
```json
{
  "ok": true,
  "hands": [
    {
      "id": "hand_1734883500_12",
      "sessionId": "sess_1734883300",
      "handNumber": 12,
      "timestamp": "2026-12-22T16:05:00.000Z",
      "mode": "TRAINING",
      "stakes": "2/5",
      "heroPosition": "BTN",
      "heroCards": ["As", "Qc"],
      "board": ["Ah", "Kd", "7s", "2c", "9h"],
      "totalPot": 120.00,
      "heroProfit": 55.00,
      "coachWorstGrade": "ACCEPTABLE"
    }
  ]
}
```

#### `GET /api/hands/:id`
Retorna os detalhes completos passo a passo de uma mão salva para **Replay Visual** na mesa.
- **Response `200`:**
```json
{
  "ok": true,
  "hand": {
    "id": "hand_1734883500_12",
    "sessionId": "sess_1734883300",
    "handNumber": 12,
    "timestamp": "2026-12-22T16:05:00.000Z",
    "mode": "TRAINING",
    "tableSize": "6MAX",
    "smallBlind": 2,
    "bigBlind": 5,
    "heroPosition": "BTN",
    "heroCards": ["As", "Qc"],
    "board": ["Ah", "Kd", "7s", "2c", "9h"],
    "secondBoard": null,
    "totalPot": 120.00,
    "heroProfit": 55.00,
    "coachWorstGrade": "ACCEPTABLE",
    "players": [],
    "actions": [
      {
        "step": 1,
        "street": "PREFLOP",
        "seat": 0,
        "playerName": "Você",
        "action": "RAISE",
        "amount": 12.5,
        "potAfter": 19.5,
        "coachFeedback": { "grade": "OPTIMAL", "evDelta": 0.0, "summary": "..." }
      }
    ],
    "winners": []
  }
}
```

---

### 5.5. Endpoints Multiplayer LAN (SSE + REST)

#### `GET /api/network-info`
Retorna o IP local IPv4 da máquina (`node:os` `networkInterfaces()`) e a URL compartilhável na rede Wi-Fi/LAN.
- **Response `200`:**
```json
{
  "ok": true,
  "port": 3000,
  "localIps": ["192.168.1.42"],
  "primaryUrl": "http://192.168.1.42:3000"
}
```

#### `GET /api/rooms`
Lista todas as salas LAN ativas.
- **Response `200`:**
```json
{
  "ok": true,
  "rooms": [
    {
      "id": "room_abc123",
      "code": "PKR-492",
      "name": "Mesa dos Amigos",
      "mode": "CASH",
      "tableSize": "6MAX",
      "stakes": "2/5",
      "playerCount": 3,
      "maxPlayers": 6,
      "status": "IN_PROGRESS"
    }
  ]
}
```

#### `POST /api/rooms`
Cria uma nova sala LAN e retorna `roomId`, `code` e `playerId` do host.
- **Request:**
```json
{
  "name": "Mesa dos Amigos",
  "hostName": "Lucas",
  "mode": "CASH",
  "tableSize": "6MAX",
  "stakeId": "LOW",
  "buyIn": 200,
  "fillWithAi": true
}
```
- **Response `200`:** `{ "ok": true, "room": { ... }, "playerId": "p_host_1", "gameState": { ... } }`

#### `POST /api/rooms/:id/join`
Entra em uma sala existente pelo `id` ou `code`.
- **Request:** `{ "playerName": "Maria", "buyIn": 200 }`
- **Response `200`:** `{ "ok": true, "room": { ... }, "playerId": "p_2", "gameState": { ... } }`

#### `GET /api/rooms/:id/events?playerId=p_2`
Canal **Server-Sent Events (`text/event-stream`)** em tempo real. Envia apenas a visão sanitizada do `gameState` para o `playerId` conectado (cartas fechadas ocultas para os demais).
- **Eventos SSE emitidos:**
  - `event: state` -> `data: { "gameState": { ... } }`
  - `event: room_update` -> `data: { "room": { ... } }`
  - `event: ping` -> `data: { "ts": 1734883500000 }` (heartbeat a cada 15s)

#### `POST /api/rooms/:id/action`
Envia a ação do jogador conectado na sala LAN.
- **Request:** `{ "playerId": "p_2", "action": "CALL", "amount": 0 }`
- **Response `200`:** `{ "ok": true, "gameState": { ... } }`

#### `POST /api/rooms/:id/next-hand`
Avança para a próxima mão na sala LAN após `SHOWDOWN` ou `HAND_COMPLETE`.
- **Request:** `{ "playerId": "p_host_1" }`
- **Response `200`:** `{ "ok": true, "gameState": { ... } }`

#### `POST /api/rooms/:id/leave`
Remove o jogador da sala LAN (liberando o assento e fechando o stream SSE).
- **Request:** `{ "playerId": "p_2" }`
- **Response `200`:** `{ "ok": true }`

---

## 6. Motor de Poker (`src/engine/`)

### 6.1. Representação de Cartas (`cards.js`)
- String de 2 caracteres: `<Rank><Suit>`
  - Ranks: `"2"`, `"3"`, `"4"`, `"5"`, `"6"`, `"7"`, `"8"`, `"9"`, `"T"`, `"J"`, `"Q"`, `"K"`, `"A"`
  - Naipes: `"s"` (espadas ♠), `"h"` (copas ♥), `"d"` (ouros ♦), `"c"` (paus ♣)
- Embaralhamento criptograficamente seguro via `crypto.randomInt(0, i + 1)` (Fisher-Yates).

### 6.2. Avaliador de Mãos (`evaluator.js`)
Avalia qualquer conjunto de 5 a 7 cartas, encontrando a melhor combinação de 5 cartas (21 combinações para 7 cartas) e retornando um objeto comparável:
```js
{
  category: 8, // 0=High Card, 1=One Pair, 2=Two Pair, 3=Three of a Kind, 4=Straight, 5=Flush, 6=Full House, 7=Four of a Kind, 8=Straight Flush, 9=Royal Flush
  score: 800000014, // Inteiro único comparável diretamente (a.score - b.score)
  name: "Straight Flush",
  bestFive: ["As", "Ks", "Qs", "Js", "Ts"]
}
```
- **Regra de Straight com Ás baixo (Wheel):** `A-2-3-4-5` deve ser reconhecido com rank máximo `5` (perde para `2-3-4-5-6`).
- **Desempate:** Codificado em base 15 no inteiro `score`: `category * 15^5 + r1*15^4 + r2*15^3 + r3*15^2 + r4*15 + r5`.

### 6.3. Side Pots e Distribuição (`pots.js`)
- Suporte completo a múltiplos **all-ins** simultâneos com stacks diferentes.
- Algoritmo por níveis de `totalCommitted`:
  1. Ordena os valores únicos positivos de `totalCommitted` dos jogadores que ainda não deram fold (ou de todos que contribuíram).
  2. Para cada fatia `(nivelAtual - nivelAnterior)`, soma as contribuições de todos os jogadores (incluindo os que deram fold até aquele teto) para formar o pote da fatia.
  3. Associa `eligibleSeats` apenas aos jogadores **não-foldados** que atingiram `nivelAtual`.
  4. Fatias consecutivas com os mesmos `eligibleSeats` são consolidadas.
  5. Na distribuição, para cada pote, avalia os `eligibleSeats`, divide igualmente entre empatados, e **fichas ímpares (odd chips)** vão para o primeiro vencedor à esquerda do botão de Dealer (regra oficial TDA/WSOP).

### 6.4. Regras de Posição e Blinds (`table.js`)
- **Heads-Up (2 jogadores):** O Dealer (`BTN`) é o **Small Blind** e age **primeiro** no Pré-Flop; no Pós-Flop, o **Big Blind** age primeiro.
- **3 a 6 jogadores:** À esquerda do Dealer estão `SB`, `BB`, `UTG`, `MP`, `CO`. Pré-Flop começa em `UTG`; Pós-Flop começa no primeiro jogador ativo à esquerda do Dealer.
- **Min-Raise:** O aumento mínimo é sempre o maior entre `bigBlind` e o tamanho do último raise/bet da street atual. Se um jogador der All-In com valor menor que um raise completo (incomplete raise), ele não reabre a ação de raise para quem já agiu na street.

---

## 7. Inteligência Artificial GTO & Coach de Treino (`src/ai/`)

### 7.1. Simulador Monte Carlo (`equity.js`)
- Calcula equidade estimada da mão contra 1 ou mais oponentes simulando `N` runouts aleatórios do baralho restante:
  - Em tempo real (HUD/IA): `400` a `800` iterações (~3–8ms em Node v24), garantindo resposta instantânea.
  - Pré-flop com tabelas pré-computadas de força de mão (169 mãos iniciais canônicas) para resposta < 1ms antes de rodar Monte Carlo pós-flop.
- Calcula **Pot Odds** (`callAmount / (totalPot + callAmount)`) e **SPR** (`effectiveStack / totalPot`).

### 7.2. Perfis de IA (`profiles.js` e `gtoEngine.js`)
Cada perfil ajusta frequências de VPIP, PFR, 3-Bet, C-Bet, Blefe e Fold-to-Bet:

1. **`GRANDMASTER_GTO` (O Melhor Jogador da Mesa):**
   - **Pré-Flop:** Usa ranges polarizados/lineares dependentes de posição (`UTG`, `MP`, `CO`, `BTN`, `SB`, `BB`) e profundidade de stack (BBs). Aplica 3-bet/4-bet balanceados (mãos premium + suited wheel aces/broadways como blefes) e estratégia de *push/fold* (Nash equilibrium aproximado) quando stack < 12 BB em torneios.
   - **Pós-Flop:**
     - Avalia **textura do board** (seco, molhado/conectado, pareado, monotônico) e **vantagem de range**.
     - Calcula equidade Monte Carlo + força relativa da mão (nuts, top pair, draws com outs, air).
     - Aplica **MDF (Minimum Defense Frequency)** para evitar ser explorado por blefes: `MDF = Pot / (Pot + Bet)`.
     - Usa **sizings GTO contextualizados** (`33%` pot em boards secos com vantagem de range, `66%-75%` em boards dinâmicos/turn, `100%+` polarizado no river com nuts ou bloqueadores de nuts como blefe).
     - **Mixed Strategy (Frequências Mistas):** Usa `crypto.randomInt` contra pesos calculados para não ser 100% previsível (ex: check-raise 25% com combo draws, bet 75%).
2. **`TAG` (Tight-Aggressive):** Sólido, seletivo pré-flop, agressivo pós-flop com mãos fortes.
3. **`LAG` (Loose-Aggressive):** Range amplo, alta frequência de 3-bet e double-barrel blefe.
4. **`NIT` (Ultra-Tight):** Joga apenas top ~12% das mãos, raramente blefa.
5. **`CALLING_STATION`:** Paga com frequência excessiva com pares fracos e draws, raramente dá raise por blefe.

### 7.3. Módulo Coach GTO (`coach.js`) & Matriz de Ranges (`ranges.js`)
Ativo quando `coachEnabled: true` (obrigatório em `TRAINING` e `SPOT_TRAINER`):
- **Antes da decisão (`coachAnalysis`):**
  - Exibe Equidade %, Pot Odds %, EV estimado do Call (`(Equity * (Pot + Call)) - ((1 - Equity) * Call)`), SPR e a **Ação Recomendada GTO** com justificativa tática em português.
- **Após a decisão (`lastCoachFeedback`):**
  - Compara a ação escolhida pelo usuário com a recomendação GTO e atribui uma nota:
    - `OPTIMAL` (decisão alinhada ao GTO / EV máximo)
    - `ACCEPTABLE` (decisão marginalmente subótima, perda pequena de EV)
    - `MISTAKE` (erro claro de EV ou pot odds, ex: pagar fora de odds ou dar fold com equidade superior ao necessário)
    - `BLUNDER` (erro grave, ex: foldar mão muito forte ou all-in com equidade mínima sem fold equity)
- **Matriz de Ranges 13×13 (`ranges.js`):**
  - Mapeia todas as 169 mãos canônicas para cada posição (`UTG`, `MP`, `CO`, `BTN`, `SB`, `BB`) com frequências explícitas de `RAISE`, `THREE_BET`, `CALL` e `FOLD`.
- **Estatísticas de HUD (`hud_stats`):**
  - Calcula em tempo real por jogador na mesa (`players[].hudStats`) e persiste acumulado no SQLite:
    - `vpip` (% mãos em que colocou fichas voluntariamente pré-flop)
    - `pfr` (% mãos em que deu raise pré-flop)
    - `threeBet` (% de 3-bet quando enfrentou open-raise)
    - `cbet` (% de continuation bet no flop como agressor pré-flop)
    - `af` (Aggression Factor = `(Bets + Raises) / Calls`)

---

## 8. Especificação de Front-end "Poker Esports Arena" e Áudio (`public/`)

### 8.1. Visual Gamer ("Poker Esports Arena") e Animações (60fps)
- **Estética Neon Cyber-Luxury / Esports Arena:**
  - Paleta escura profunda (`#070913` / `#0d1124`) com acentos em **Ciano Neon (`#00f0ff`)**, **Roxo Elétrico (`#8b5cf6`)** e **Dourado Campeão (`#fbbf24`)**, bordas RGB sutis com `box-shadow` controlado e tipografia geométrica de alto contraste.
- **Mesa Oval de Feltro & Seletores Personalizáveis:**
  - Seletor de **Cor do Feltro** (Cyber Emerald, Midnight Neon, Crimson Arena, Royal Violet) e **Baralho de 2 ou 4 Cores** (Espadas preto, Copas vermelho, Ouros azul `#2563eb`, Paus verde `#16a34a`).
  - Placa central com logo, blinds atuais, indicador de *Run It Twice* e exibição dupla de boards quando ativo.
- **HUD Estilo RPG / Esports nos Assentos:**
  - **Barra de HP / Stack** proporcional ao stack inicial/efetivo com transição suave de cor (verde -> âmbar -> vermelho crítico).
  - **Avatares Gamer** estilizados por perfil (ex.: Cyber Knight para Grandmaster, Shark, Nit, etc.) e badge de posição (`BTN`, `SB`, `BB`, etc.).
  - **Mini-HUD colapsável/tooltip** exibindo `VPIP / PFR / 3B / AF` em tempo real.
  - **Alternância `$` ↔ `BB`:** Botão global na barra superior que converte instantaneamente todos os stacks, apostas, potes e presets entre valores monetários (`$45.00`) e Big Blinds (`9.0 BB`).
- **Cartas com Flip 3D e Animações de Combo/Vitória:**
  - Uso de `perspective: 1000px`, `transform-style: preserve-3d` e `backface-visibility: hidden` para virar cartas do Flop (em sequência rápida de 120ms entre si), Turn, River e Showdown.
  - Efeitos de **Combo / Vitória** no showdown (glow neon pulsante no vencedor, banner animado com nome da mão vencedora e delta de fichas).
- **Fichas Animadas e Fila de Animação (`app.js`):**
  1. Usuário age via `POST /api/game/action` (ou `/api/rooms/:id/action` em LAN).
  2. Enquanto `gameState.pendingAiTurn === true` ou `gameState.pendingStreetAdvance === true`, o front-end agenda `POST /api/game/ai-step` a cada `650ms` (ajustável para velocidade Normal/Rápida).
  3. Cada evento dispara o som correspondente e a animação CSS antes do próximo passo.
- **Telas e Modais Adicionais:**
  - **Gráfico de Bankroll** em `<canvas>` / SVG dentro do modal de Carteira consumindo `GET /api/wallet/history`.
  - **Modal Matriz 13×13 GTO** com seletor de posição (`UTG`..`BB`) e legenda de cores (`RAISE`, `THREE_BET`, `CALL`, `FOLD`).
  - **Histórico & Replay de Mãos** com filtro por nota (`ALL`, `MISTAKE`, `BLUNDER`) e controles Play/Pause/Step para reproduzir cada street na mesa.
  - **Painel MTT Completo** exibindo `playersRemaining`, `avgStack`, badges `BUBBLE` / `FINAL TABLE`, `leaderboard` e `blindTimerSeconds`.
  - **Lobby LAN** exibindo IP local (`GET /api/network-info`), criação/entrada de salas e conexão SSE em tempo real.

### 8.2. Controles de Aposta (`controls.js`)
- Botões principais: **Fold**, **Check / Call ($X)**, **Bet / Raise para $Y**.
- Slider contínuo de `minRaiseTo` até `maxRaiseTo` (All-In) com incremento inteligente de `0.5 * SB` ou `1 BB`.
- Atalhos rápidos acima do slider: **`1/2 Pot`**, **`3/4 Pot`**, **`Pot`**, **`All-In`**.

### 8.3. Síntese de Áudio via Web Audio API (`audio.js`)
Sem arquivos `.mp3`/`.wav` externos — tudo sintetizado em tempo real (com botão de Mute/Volume no topo):
- **Deal Card:** Ruído branco filtrado (bandpass curto ~45ms) simulando deslize de carta no feltro.
- **Card Flip:** Burst rápido com pitch ascendente suave.
- **Chip Clink:** 2 a 3 osciladores senoidais/triangulares curtos de alta frequência (`2200Hz–3800Hz`) com decay exponencial rápido.
- **Check:** Dois taps graves curtos (`160Hz`) simulando batida na mesa.
- **Fold:** Filtro passa-baixa descendente suave.
- **All-In:** Sub-bass impact (`90Hz -> 40Hz`) + clique de fichas.
- **Win / Showdown:** Acorde arpejado suave (`C5 - E5 - G5 - B5`).

---

## 9. Plano de Qualidade e Testes (`tests/`)

Todos os testes rodam via `npm.cmd test` (`node --test tests/*.test.js`):
1. `evaluator.test.js`: Testa todas as 10 categorias de mãos, wheel straight (`A-2-3-4-5`), desempates de kickers e 7 cartas.
2. `pots.test.js`: Testa pote único, 1 all-in + side pot, 3 all-ins com stacks diferentes, empate e regra de odd chip.
3. `table.test.js`: Testa fluxo completo pré-flop -> showdown, regra de Heads-Up (BTN=SB), min-raise, incomplete raise, rebuy/cashout e escalonamento de blinds + eliminação em torneio.
4. `gto.test.js`: Testa consistência do simulador Monte Carlo (ex: AA vs KK ~80%), respostas válidas do `Grandmaster GTO` e feedback do `Coach`.
5. `wallet.test.js`: Testa criação automática, recarga, débito/crédito, prevenção de saldo negativo e persistência atômica (mantendo compatibilidade integral dos 24 testes existentes).
6. Novos testes recomendados para as extensões:
   - `sqliteStore.test.js`: Testa `data/poker.db` (`wallet`, `transactions`, `hands`, `hud_stats`) e `GET /api/wallet/history`.
   - `advancedGameplay.test.js`: Testa `Run It Twice` (divisão 50/50 entre dois boards), `Rabbit Hunting`, `Spot Trainer` (4 cenários) e `MTT` (`isBubble`, `isFinalTable`, `leaderboard`).
   - `rangesAndReplay.test.js`: Testa matriz 13×13 (`GET /api/coach/ranges`) e consulta/replay (`GET /api/hands`, `GET /api/hands/:id`).
   - `lanRooms.test.js`: Testa criação/entrada/ação/saída de salas LAN e isolamento de `holeCards` no stream SSE.
