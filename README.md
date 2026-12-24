# Royal Strategy Arena (Poker GTO + Chess Grandmaster)

Plataforma unificada de **Pôquer Texas Hold'em No-Limit** e **Xadrez** para treino avançado, campeonatos e multiplayer em rede local (LAN), desenvolvida em **Node.js v24 puro** (ES Modules, `node:sqlite` nativo, zero dependências externas) com interface **Esports Arena**.

## Como Rodar Localmente

```powershell
node server.js
```
*(ou `npm start`)*

Acesse no navegador:
- **Portal Hub Unificado:** `http://localhost:3000/`
- **Poker Esports Arena:** `http://localhost:3000/poker/`
- **Royal Chess Arena:** `http://localhost:3000/chess/`

## Jogos & Recursos

### 1. Poker Esports Arena (`/poker/`)
- Motor Texas Hold'em completo (avaliador 7-para-5, múltiplos side pots, odd chip, Heads-Up e 6-Max).
- IA **Grandmaster GTO** + perfis (`TAG`, `LAG`, `NIT`, `CALLING_STATION`) e **Coach GTO** em tempo real.
- Matriz de Ranges 13×13, HUD (`VPIP/PFR/AF`), Spot Trainer, Histórico & Replay, Gráfico de Bankroll, Rabbit Hunting, Run It Twice, Cash Games, Torneios Sit & Go / MTT e Multiplayer LAN via SSE.

### 2. Royal Chess Arena (`/chess/`)
- Motor FIDE completo validado por **Perft** (roque, en passant, promoção, repetição tripla, 50 lances, material insuficiente, FEN/SAN/PGN).
- Engine **Grandmaster (2400+)** com Tapered Eval (PeSTO), Zobrist Hashing, Transposition Table, Iterative Deepening, PVS, Quiescence Search, Null Move Pruning e LMR.
- **Chess Coach** com Win% (Lichess), classificação de lances (`BRILLIANT` a `BLUNDER`), setas SVG, Treino de Aberturas ECO, 20 Puzzles Táticos, Torneios Suíços e Multiplayer LAN via SSE.

## Testes Automatizados

```powershell
npm test
```
Executa todas as suítes de Pôquer e Xadrez com `node:test`.
