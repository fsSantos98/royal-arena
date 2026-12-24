/**
 * Royal Checkers Arena — AI Bot Personalities (800 to 2400 Elo) & PT-BR Reactions
 */

export const PERSONALITIES = Object.freeze({
  BEGINNER_800: Object.freeze({
    id: 'BEGINNER_800',
    alias: 'BEGINNER_800',
    name: 'Lucas "Calouro"',
    elo: 800,
    maxDepth: 2,
    timeBudgetMs: 80,
    noiseCp: 110,
    topK: 4,
    blunderChance: 0.18,
    style: 'Intuitivo e impulsivo',
    description: 'Joga de forma descontraída, às vezes deixa diagonais abertas ou perde golpes de 2 lances.',
    reactions: {
      CONFIDENT: [
        'Opa, acho que esse lance ficou bem legal!',
        'Vou avançar por aqui e ver no que dá!',
        'Será que consigo coroar uma Dama logo?'
      ],
      SURPRISED: [
        'Eita! Não tinha visto essa captura!',
        'Opa, deixei essa diagonal aberta? Agora complica...',
        'Nossa, que golpe rápido!'
      ],
      PRESSURED: [
        'Hmm, estou ficando sem casas boas aqui...',
        'Calma que ainda tenho jogo! Vou tentar defender a base.',
        'Você está pressionando muito o centro!'
      ],
      VICTORIOUS: [
        'Uau, consegui virar ou capturar em cadeia! Que sorte!',
        'Essa foi minha melhor partida até agora!',
        'Acho que essa Dama vai decidir tudo!'
      ],
      RESPECTFUL: [
        'Bom jogo! Vamos ver o que o tabuleiro guarda.',
        'Belo lance! Estou aprendendo com você.',
        'Partida bem disputada!'
      ]
    }
  }),

  CLUB_1200: Object.freeze({
    id: 'CLUB_1200',
    alias: 'CASUAL_1200',
    name: 'Marina "Tática"',
    elo: 1200,
    maxDepth: 4,
    timeBudgetMs: 180,
    noiseCp: 45,
    topK: 2,
    blunderChance: 0.06,
    style: 'Tática e oportunista',
    description: 'Enxerga capturas em cadeia e armadilhas da lei da maioria, mas pode ceder o centro posicional.',
    reactions: {
      CONFIDENT: [
        'Cuidado com a lei da maioria — você pode acabar obrigado a capturar!',
        'Estou preparando uma combinação tática na diagonal.',
        'Minha estrutura está firme para contra-atacar.'
      ],
      SURPRISED: [
        'Boa leitura! Eu subestimei essa resposta.',
        'Você achou a defesa exata contra o meu golpe!',
        'Essa troca favoreceu suas pedras no centro.'
      ],
      PRESSURED: [
        'Preciso fechar minha ponte defensiva antes da sua coroação.',
        'Sua pressão na ala está forte, mas vou lutar pelo empate.',
        'Posição tensa! Qualquer deslize custa caro.'
      ],
      VICTORIOUS: [
        'Golpe tático encaixado! Agora a vantagem material pesa.',
        'Consegui abrir caminho rumo à última fileira!',
        'Obrigou a captura, abriu a diagonal — plano executado!'
      ],
      RESPECTFUL: [
        'Boa partida! Fique atento às capturas múltiplas.',
        'Jogada sólida. Vamos manter o ritmo!',
        'Excelente espírito esportivo no tabuleiro.'
      ]
    }
  }),

  ADVANCED_1600: Object.freeze({
    id: 'ADVANCED_1600',
    alias: 'CLUB_1600',
    name: 'Rafael "Clube"',
    elo: 1600,
    maxDepth: 6,
    timeBudgetMs: 350,
    noiseCp: 15,
    topK: 2,
    blunderChance: 0.015,
    style: 'Equilibrado e posicional',
    description: 'Domina conceitos clássicos de centro, base defensiva, Grande Diagonal e golpes 2 por 1.',
    reactions: {
      CONFIDENT: [
        'Sua base abriu espaço. Hora de pressionar pelo centro.',
        'Ocupar essas casas centrais me dá excelente mobilidade.',
        'Estou consolidando o controle da Grande Diagonal.'
      ],
      SURPRISED: [
        'Sacrifício criativo! Tive que recalcular toda a linha.',
        'Lance fino de mestre. Você protegeu o ponto crítico.',
        'Bela manobra para recuperar a iniciativa!'
      ],
      PRESSURED: [
        'Você conquistou o centro, preciso buscar contrajogo nas alas.',
        'Momento delicado — hora de calcular com precisão.',
        'Não posso perder a oposição nesse final.'
      ],
      VICTORIOUS: [
        'A vantagem posicional se transformou em ganho decisivo.',
        'Com a Dama ativa e o centro dominado, a vitória está próxima.',
        'Cálculo preciso até o fim!'
      ],
      RESPECTFUL: [
        'Bom jogo! Que vença a melhor visão tática.',
        'Lance muito bem fundamentado.',
        'Duelo estratégico de alto nível.'
      ]
    }
  }),

  MASTER_2000: Object.freeze({
    id: 'MASTER_2000',
    alias: 'MASTER_2000',
    name: 'Helena "Mestra"',
    elo: 2000,
    maxDepth: 8,
    timeBudgetMs: 650,
    noiseCp: 5,
    topK: 1,
    blunderChance: 0,
    style: 'Calculista e precisa',
    description: 'Cálculo tático profundo, punição cirúrgica de imprecisões e técnica avançada de finais.',
    reactions: {
      CONFIDENT: [
        'Excelente lance, mas essa Grande Diagonal ainda é minha.',
        'Sua estrutura deixou uma casa fraca explorável em poucos lances.',
        'A transição para o final favorece o meu par de pedras avançadas.'
      ],
      SURPRISED: [
        'Impressionante! Esse recurso tático manteve o equilíbrio.',
        'Você encontrou o único lance que evita o golpe.',
        'Nível de precisão digno de torneio magistral.'
      ],
      PRESSURED: [
        'Posição aguda. Cada tempo no final faz diferença.',
        'Você criou ameaças concretas; buscando o recurso mais exato.',
        'A defesa exige exatidão absoluta aqui.'
      ],
      VICTORIOUS: [
        'Golpe calculado com antecedência — não há defesa suficiente.',
        'A Dama Voadora fecha todas as rotas de escape.',
        'Técnica de final convertida sem margem para contrajogo.'
      ],
      RESPECTFUL: [
        'Partida instrutiva e muito bem jogada.',
        'Respeito sua preparação nessa abertura.',
        'Que tenhamos um grande embate estratégico.'
      ]
    }
  }),

  GRANDMASTER_2400: Object.freeze({
    id: 'GRANDMASTER_2400',
    alias: 'GRANDMASTER_2400',
    name: 'Vektor "Grão-Mestre"',
    elo: 2400,
    maxDepth: 11,
    timeBudgetMs: 1100,
    noiseCp: 0,
    topK: 1,
    blunderChance: 0,
    style: 'Força máxima implacável',
    description: 'Engine completa com PVS profundo, Quiescence ilimitada em cadeias e zero ruído.',
    reactions: {
      CONFIDENT: [
        'Sacrifício calculado. Em poucos lances a coroação é inevitável.',
        'Cada casa da diagonal principal trabalha em sincronia.',
        'Pressão máxima sobre sua base enfraquecida.'
      ],
      SURPRISED: [
        'Lance extraordinário. A avaliação permanece perfeitamente equilibrada.',
        'Você enxergou a combinação defensiva oculta na variante.',
        'Precisão impecável sob pressão.'
      ],
      PRESSURED: [
        'Posição complexa com variantes profundas de zugzwang.',
        'Calculando até o horizonte para neutralizar sua iniciativa.',
        'Bela tentativa tática — vamos testar os limites da posição.'
      ],
      VICTORIOUS: [
        'Combinação vencedora forçada pela lei da maioria.',
        'Vantagem decisiva consolidada até a última casa.',
        'Xeque-mate posicional das Damas: posição sem recursos.'
      ],
      RESPECTFUL: [
        'Honra enfrentar um oponente com visão tática afiada.',
        'Lance sólido. O tabuleiro exige respeito mútuo.',
        'Excelente duelo mental.'
      ]
    }
  })
});

export const PERSONALITY_ALIASES = Object.freeze({
  BEGINNER_800: 'BEGINNER_800',
  CLUB_1200: 'CLUB_1200',
  CASUAL_1200: 'CLUB_1200',
  ADVANCED_1600: 'ADVANCED_1600',
  CLUB_1600: 'ADVANCED_1600',
  MASTER_2000: 'MASTER_2000',
  GRANDMASTER_2400: 'GRANDMASTER_2400'
});

export const PERSONALITY_LIST = Object.freeze([
  PERSONALITIES.BEGINNER_800,
  PERSONALITIES.CLUB_1200,
  PERSONALITIES.ADVANCED_1600,
  PERSONALITIES.MASTER_2000,
  PERSONALITIES.GRANDMASTER_2400
]);

export function getPersonality(botId = 'ADVANCED_1600') {
  if (botId && typeof botId === 'object' && botId.id) {
    const key = PERSONALITY_ALIASES[botId.id] || botId.id;
    return PERSONALITIES[key] || { ...PERSONALITIES.ADVANCED_1600, ...botId };
  }
  const canonical = PERSONALITY_ALIASES[botId] || 'ADVANCED_1600';
  return PERSONALITIES[canonical];
}

function pickDeterministicOrRandom(arr, seed = 0) {
  if (!arr || arr.length === 0) return '';
  const idx = Math.abs(Math.floor(seed)) % arr.length;
  return arr[idx];
}

/**
 * Computes reactive PT-BR message for the bot after a move or position update.
 * Returns { mood: 'CONFIDENT'|'SURPRISED'|'PRESSURED'|'VICTORIOUS'|'RESPECTFUL', text: string }.
 */
export function computeBotReaction({
  botId = 'ADVANCED_1600',
  stateAfter = null,
  analysis = null,
  playerMove = null,
  botMove = null,
  deltaEval = 0
} = {}) {
  const personality = getPersonality(botId);
  const botScore = typeof deltaEval === 'number' ? deltaEval : 0;
  const seed =
    ((botMove?.from ?? 0) * 31 +
      (botMove?.to ?? 0) * 17 +
      (playerMove?.from ?? 0) * 13 +
      Math.abs(Math.round(botScore))) || 0;

  let mood = 'RESPECTFUL';

  const cls = analysis?.classification;
  const capCount = botMove?.captures?.length ?? 0;
  const playerCapCount = playerMove?.captures?.length ?? 0;

  if (botScore >= 180 || (botMove?.promoted && botScore >= 50) || capCount >= 2) {
    mood = 'VICTORIOUS';
  } else if (cls === 'BRILLIANT' || cls === 'GREAT' || playerCapCount >= 2) {
    mood = 'SURPRISED';
  } else if (cls === 'BLUNDER' || cls === 'MISTAKE' || botScore >= 65) {
    mood = 'CONFIDENT';
  } else if (botScore <= -110) {
    mood = 'PRESSURED';
  } else if (Math.abs(botScore) < 40) {
    mood = 'RESPECTFUL';
  } else if (botScore > 0) {
    mood = 'CONFIDENT';
  } else {
    mood = 'PRESSURED';
  }

  // Contextual overrides for special Checkers moments
  if (botMove?.promoted && mood === 'VICTORIOUS') {
    return {
      mood,
      text: `Coroação confirmada em ${botMove.notation.split(/[-x]/).pop()}! Agora a Dama domina o tabuleiro.`
    };
  }
  if (capCount >= 2 && mood === 'VICTORIOUS') {
    return {
      mood,
      text: `Captura múltipla (${capCount} peças) em ${botMove.notation}! Golpe tático executado.`
    };
  }
  if (cls === 'BLUNDER' && playerMove) {
    return {
      mood: 'CONFIDENT',
      text: `Opa! ${playerMove.notation} deixou uma brecha tática importante.`
    };
  }
  if (cls === 'BRILLIANT' && playerMove) {
    return {
      mood: 'SURPRISED',
      text: `Jogada brilhante (${playerMove.notation})! Sacrifício calculado com perfeição.`
    };
  }

  const pool = personality.reactions[mood] || personality.reactions.RESPECTFUL;
  return {
    mood,
    text: pickDeterministicOrRandom(pool, seed)
  };
}
