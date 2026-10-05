/**
 * Motor local de recomendacao - usado quando AI_PROVIDER=none.
 *
 * Nao e um LLM: e um classificador por palavras-chave que mapeia a mensagem
 * do usuario para vetores de vibe, genero e energia, e depois rankeia o
 * catalogo. Serve para demonstracao offline e como degradacao graceful
 * quando a API de IA cai.
 */

const { catalog } = require('./data/catalog');

// Sinais de triagem: chave -> tags, faixa de energia e generos que o sinal puxa.
const VIBE = {
  leve:       { tags: ['leve', 'divertido', 'familia', 'otimismo'], energy: [-25, 5], genres: ['Comedia', 'Animacao'] },
  engraçado:  { tags: ['engancado', 'divertido'], energy: [-20, 10], genres: ['Comedia'] },
  rir:        { tags: ['engancado', 'divertido'], energy: [-20, 10], genres: ['Comedia'] },
  comedia:    { tags: ['engancado', 'divertido'], energy: [-20, 10], genres: ['Comedia'] },
  uplifting:   { tags: ['otimismo', 'emocionante', 'fofo'], energy: [-20, 10], genres: ['Animacao', 'Aventura'] },
  triste:      { tags: ['melancolico', 'sombrio', 'peso'], energy: [-15, 0], genres: ['Drama'] },
  chorar:      { tags: ['emocionante', 'melancolico', 'peso'], energy: [-10, 0], genres: ['Drama', 'Romance'] },
  romance:    { tags: ['romance', 'emocionante', 'fofo'], energy: [-15, 5], genres: ['Romance'] },
  amor:       { tags: ['romance', 'emocionante', 'fofo'], energy: [-15, 5], genres: ['Romance'] },
  tenso:      { tags: ['tensao', 'suspense', 'sombrio'], energy: [10, 30], genres: ['Thriller', 'Terror'] },
  terror:     { tags: ['tensao', 'sombrio'], energy: [10, 30], genres: ['Terror'] },
  assustador: { tags: ['tensao', 'sombrio'], energy: [10, 30], genres: ['Terror'] },
  epico:      { tags: ['epico', 'acao', 'intenso'], energy: [15, 35], genres: ['Acao', 'Aventura'] },
  acao:       { tags: ['acao', 'intenso', 'blockbuster'], energy: [15, 35], genres: ['Acao'] },
  cerebral:   { tags: ['cerebral', 'suspense'], energy: [0, 20], genres: ['Ficcao Cientifica', 'Thriller'] },
  inteligente:{ tags: ['cerebral'], energy: [0, 20], genres: ['Ficcao Cientifica'] },
  cult:       { tags: ['cult', 'classico'], energy: [0, 25], genres: ['Crime', 'Drama'] },
  classico:   { tags: ['classico'], energy: [0, 15], genres: ['Drama'] },
  bonito:     { tags: ['estetico', 'fofo'], energy: [0, 15], genres: ['Animacao'] },
  visual:     { tags: ['estetico'], energy: [0, 15], genres: ['Ficcao Cientifica'] },
  reflexivo:  { tags: ['reflexivo', 'cerebral'], energy: [-10, 10], genres: ['Drama'] },
  noturno:    { tags: ['noite', 'sombrio'], energy: [5, 25], genres: ['Thriller'] },
  lento:      { tags: ['melancolico', 'reflexivo', 'cerebral', 'estetico'], energy: [-20, 25], genres: ['Drama', 'Ficcao Cientifica'] },
  tranquilo:  { tags: ['leve', 'reflexivo'], energy: [-25, 20], genres: ['Drama', 'Animacao'] },
  calmado:    { tags: ['leve', 'reflexivo'], energy: [-25, 20], genres: ['Drama', 'Animacao'] },
  anxious:     { tags: ['tensao', 'suspense'], energy: [5, 30], genres: ['Thriller'] },
  ansioso:     { tags: ['tensao', 'suspense'], energy: [5, 30], genres: ['Thriller'] },
  cansado:     { tags: ['leve', 'otimismo'], energy: [-25, 5], genres: ['Comedia', 'Animacao'] },
  ansiao:      { tags: ['melancolico', 'cerebral'], energy: [-15, 20], genres: ['Drama'] },
  frustrado:   { tags: ['intenso', 'acao'], energy: [10, 30], genres: ['Acao', 'Thriller'] },
  frustrada:   { tags: ['intenso', 'acao'], energy: [10, 30], genres: ['Acao', 'Thriller'] },
  ansioso:     { tags: ['tensao', 'suspense'], energy: [5, 30], genres: ['Thriller'] },
  animacao:   { tags: ['animacao', 'familiar', 'fofo'], energy: [-15, 10], genres: ['Animacao'] },
  familiar:   { tags: ['familiar', 'fofo', 'leve'], energy: [-20, 10], genres: ['Animacao', 'Familia'] },
  aventura:   { tags: ['aventura', 'epico'], energy: [10, 30], genres: ['Aventura'] },
  grito:      { tags: ['tensao', 'sombrio'], energy: [10, 30], genres: ['Terror'] },
  curto:      { maxRuntime: 110 },
  maratona:   { minRuntime: 170 },
};

const GENERO_KEYWORDS = {
  acao: 'Acao', aventura: 'Aventura', comedia: 'Comedia', crime: 'Crime',
  drama: 'Drama', fantasia: 'Fantasia', familia: 'Familia', guerra: 'Guerra',
  historia: 'Historia', romance: 'Romance', terror: 'Terror',
  thriller: 'Thriller', ficcao: 'Ficcao Cientifica', scifi: 'Ficcao Cientifica',
  'sci fi': 'Ficcao Cientifica', 'ficcao cientifica': 'Ficcao Cientifica',
  animacao: 'Animacao', suspense: 'Thriller',
};

const ACERVO_TERM = /(nunca|nao)|(?:nao\s+(?:vi|assisti|conheco))/i;
const JA_VIU_TERM = /(ja\s+(?:vi|assisti|conheco))/i;
const SAUDACAO = /^(oi|ola|opa|eai|bom dia|boa noite|hey|hi|hello)\b/i;
const AGRADECER = /(valeu|obrigado|obg|vlw|thanks|thank you|ate mais|ate logo|goodbye|tchau)\b/i;
const JA_SABE = /(vi|assisti)\s+(esse|aquele|ele|ela|ja)/i;

/** Remove acentos e normaliza para minusculas (comparacao insensivel a diacriticos). */
function norm(s) {
  return String(s || '')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '');
}

/**
 * Analisa a mensagem e devolve o perfil de triagem.
 */
function analyze(message) {
  const text = norm(message);
  const vibes = [];
  const genres = [];
  let minRuntime = null;
  let maxRuntime = null;

  for (const [key, profile] of Object.entries(VIBE)) {
    // "curto"/"maratona" so contam quando ditos literalmente: "curto" e
    // substring comum demais e disparava falso positivo em quase toda frase.
    if (key === 'curto' || key === 'maratona') {
      const literal =
        key === 'curto'
          ? /\b(curto|curtinho|curtos|rapido|rapida|pouco tempo|tempo curto)\b/.test(text)
          : /\b(maratona|o dia inteiro|tenho o dia todo|sem pressa)\b/.test(text);
      if (!literal) continue;
      vibes.push(key);
      if (profile.maxRuntime) maxRuntime = profile.maxRuntime;
      if (profile.minRuntime) minRuntime = profile.minRuntime;
      continue;
    }
    if (!text.includes(norm(key))) continue;
    vibes.push(key);
    if (profile.maxRuntime) maxRuntime = profile.maxRuntime;
    if (profile.minRuntime) minRuntime = profile.minRuntime;
  }

  // Explicitos funcionam em qualquer posicao ("quero acao", "quero terror").
  // O restante so conta com fronteira de palavra, para "terror" nao casar
  // dentro de outras palavras e "acao" nao casar em "transacao".
  for (const [kw, genre] of Object.entries(GENERO_KEYWORDS)) {
    const needle = norm(kw);
    const has = needle.length <= 4
      ? new RegExp(`\\b${needle}\\b`).test(text)
      : text.includes(needle);
    if (has) genres.push(genre);
  }

  // Negacao: "nao quero terror", "sem romance", "evita acao".
  const negated = new Set();
  const negRe = /\b(?:nao|nunca|evita|evite|evitar|sem)\s+(?:quero\s+|queria\s+|gosto\s+de\s+|me\s+gusta\s+)?(?:de\s+)?([a-zçãéêóôúí]{3,20})/g;
  let neg;
  while ((neg = negRe.exec(text)) !== null) {
    const kw = neg[1];
    const genre = GENERO_KEYWORDS[norm(kw)];
    if (genre) negated.add(genre);
  }

  // "so tenho 90 minutos", "tenho 1h30", "cabe em 2 horas"
  const h2 = text.match(/(\d+)\s*h\s*(\d+)/);
  if (h2) maxRuntime = parseInt(h2[1], 10) * 60 + parseInt(h2[2], 10);
  const hm = text.match(/(\d+)\s*(min|minutos)\b/);
  const hh = text.match(/(\d+)\s*(hora|horas)\b/);
  if (hm) maxRuntime = parseInt(hm[1], 10);
  else if (hh) maxRuntime = parseInt(hh[1], 10) * 60;

  // Referencia a um filme concreto ("tipo Matrix"): puxa os generos dele.
  const mentioned = catalog.filter(
    (m) =>
      m.title.length > 4 &&
      (text.includes(norm(m.title)) ||
        (m.original_title !== m.title && text.includes(norm(m.original_title)))),
  );
  for (const m of mentioned) for (const g of m.genres) if (!genres.includes(g)) genres.push(g);
  for (const m of mentioned) for (const t of m.tags) vibes.push(t);

  // Um genero negado nunca pode ser o motivo da recomendacao.
  const wanted = genres.filter((g) => !negated.has(g));

  // E a vibe que puxava aquele genero tambem cai: sem isso, "nao quero terror"
  // ainda abriria com "esse clima e de susto de verdade".
  const keptVibes = vibes.filter((v) => {
    const p = VIBE[v];
    if (!p || !p.genres) return true;
    return !p.genres.some((g) => negated.has(g));
  });

  const vague =
    keptVibes.length === 0 &&
    wanted.length === 0 &&
    !text.match(/(filme|movie|indica|recomenda|assistir|ver|algo)/);

  return {
    vibes: keptVibes,
    genres: wanted,
    negated: [...negated],
    mentioned: mentioned.map((m) => m.id),
    minRuntime,
    maxRuntime,
    vague,
  };
}

/** Pontua um filme contra o perfil de triagem. */
function score(movie, profile) {
  let pts = 0;
  const reasons = [];

  for (const vibe of profile.vibes) {
    const v = VIBE[vibe];
    if (!v) continue;
    if (v.tags) {
      const hit = v.tags.filter((t) => movie.tags.includes(t));
      if (hit.length) {
        pts += 12 * hit.length;
        reasons.push(hit[0]);
      }
    }
    if (v.energy) {
      const [lo, hi] = v.energy;
      if (movie.energy >= lo && movie.energy <= hi) pts += 8;
    }
    if (v.genres) {
      const hit = v.genres.filter((g) => movie.genres.includes(g));
      if (hit.length) {
        pts += 6 * hit.length;
        reasons.push(hit[0]);
      }
    }
  }

  for (const g of profile.genres) {
    if (movie.genres.includes(g)) {
      pts += 10;
      reasons.push(g);
    }
  }

  if (profile.maxRuntime) {
    if (movie.runtime <= profile.maxRuntime) {
      pts += 9;
      reasons.push('cabe no tempo');
    } else if (movie.runtime > profile.maxRuntime + 25) {
      pts -= 25;
    }
  }

  if (profile.minRuntime) {
    if (movie.runtime >= profile.minRuntime) pts += 5;
    else pts -= 20;
  }

  // Base: nota alta sempre ajuda, com peso menor que os sinais explicitos.
  pts += movie.rating * 3;

  return { pts, reasons: [...new Set(reasons)] };
}

/** Perguntas criativas para mensagens vagas - nunca "qual genero voce prefere?". */
const PROBES = [
  'Me conta melhor: seu dia foi leve ou foi puxado?',
  'Voce quer rir, chorar ou simplesmente desligar a cabeca?',
  'Qual seu ultimo filme que voce amou? Eu parto dai.',
  'Voce quer algo que te segure na cadeira, ou algo que voce possa meio dormir assistindo?',
  'E assistindo sozinho, com alguem, ou com a familia toda?',
  'Me diz um filme que voce detestou. O que nele te incomodou? Assim eu ja sei o que fugir.',
];

/** Aberturas por vibe detectada, na voz do Cinepipo. */
const INTROS = {
  leve: 'Voce falou que quer algo leve, entao fui nessa linha.',
  engraçado: 'Para essa vontade de rir, esses resolvem.',
  rir: 'Para essa vontade de rir, esses resolvem.',
  comedia: 'Para essa vontade de rir, esses resolvem.',
  uplifting: 'Para levantar o spirito sem virar uma DR, olha esses.',
  triste: 'Voce ta precisando de um abraço, ne? Olha so.',
  chorar: 'Se a ideia e chorar um pouco, meus candidatos sao estes.',
  romance: 'Para um romance, vai nesses titulos.',
  amor: 'Para um romance, vai nesses titulos.',
  tenso: 'Querendo adrenalina, olha o que separei.',
  terror: 'Se o clima e susto de verdade, esses te vao deixar acordado a noite toda.',
  assustador: 'Se o clima e susto de verdade, esses te vao deixar acordado a noite toda.',
  epico: 'Para uma coisa epica, olha estes titulos.',
  acao: 'Se o que voce quer e acao, aqui vai.',
  cerebral: 'Pra dar aquele stimulate cerebral sem perder a tona, esses funcionam.',
  inteligente: 'Pra dar aquele stimulate cerebral sem perder a tona, esses funcionam.',
  cult: 'Se voce curte cinema cult, esses sao a sua cara.',
  classico: 'Se voce curte os classicos, separei os intocaveis.',
  bonito: 'Se o que voce quer e bonito de olhar, olha so.',
  visual: 'Se o que voce quer e bonito de olhar, olha so.',
  reflexivo: 'Pra algo mais reflexivo, te indico esses.',
  noite: 'Pra ver de noite, com o volume alto, esses funcionam.',
  animacao: 'Se voce quer algo animado, esses tem algumas opcoes boas.',
  familiar: 'Pra ver com a familia toda, olha esses.',
  aventura: 'Se a vontade e aventura, vai nesses.',
  grito: 'Se voce quer algo que te faça gritar, esses servem.',
  curto: 'Como o tempo ta curto, escolhi o que cabe na sua janela.',
  maratona: 'Voce tem o dia inteiro? Entao vai de maratona.',
};

/**
 * Gera a resposta. Retorna sempre { message, recommendations: [{movieId, why}] }.
 * @param {string} message mensagem do usuario
 * @param {Array<{role:'user'|'bot', content:string}>} history
 */
function recommend(message, history = []) {
  const turns = history.filter((h) => h && h.role === 'user').length;

  // Encerramento: nao forcamos recomendacao.
  if (AGRADECER.test(norm(message).trim()) && turns > 0) {
    return {
      message: 'Imagina! Bom filme e boa companhia, nessa ordem. Se quiser outra vibe depois, e so chamar.',
      recommendations: [],
    };
  }

  // Primeira troca: apresentacao, nao formulario.
  if (SAUDACAO.test(norm(message).trim()) && turns <= 1) {
    return {
      message:
        'Ola! Sou o Cinepipo, seu curador de filmes. Me conta: como foi seu dia, ' +
        'o que voce ta precisando agora? Pode ser uma vibe, um sentimento, ate o tempo que voce tem.',
      recommendations: [],
    };
  }

  const profile = analyze(message);
  const text = norm(message);

  // Recusa explicita: respeita, mas oferece a segunda melhor opcao.
  const mentionsTitle =
    profile.mentioned.length > 0 ||
    catalog.some((m) => m.title.length > 4 && text.includes(norm(m.title)));
  const refused =
    ACERVO_TERM.test(text) || JA_VIU_TERM.test(text) || JA_SABE.test(text);

  // Negacao pura ("nao quero terror") nao e pedido de genero: precisa de um
  // sinal positivo antes de recomendar, senao ficamos so perguntando.
  const onlyNegative =
    profile.vibes.length === 0 &&
    profile.genres.length === 0 &&
    profile.negated.length > 0;

  if (profile.vague || onlyNegative) {
    const ask = onlyNegative
      ? 'Fechado, terror fica de fora. Agora me diz o que voce quer de verdade: rir, chorar, adrenalina, ou só desligar a cabeça?'
      : PROBES[Math.min(turns, PROBES.length - 1)];
    return { message: ask, recommendations: [] };
  }

  // O filme serve de DNA, nao de resposta: "algo tipo Matrix" nunca devolve Matrix.
  const ranked = catalog
    .filter((m) => !profile.negated.some((g) => m.genres.includes(g)))
    .filter((m) => (profile.maxRuntime ? m.runtime <= profile.maxRuntime : true))
    .filter((m) => (profile.minRuntime ? m.runtime >= profile.minRuntime : true))
    .filter((m) => !profile.mentioned.includes(m.id))
    .map((m) => ({ movie: m, ...score(m, profile) }))
    .filter((r) => r.pts > 0)
    .sort((a, b) => b.pts - a.pts);

  if (!ranked.length) {
    const limitation = profile.negated.length
      ? `Nao achei nada no acervo que combine e ainda fugja de ${profile.negated.join(' e ')}.`
      : profile.maxRuntime
        ? `Nao tenho nada que caiba em ${profile.maxRuntime} minutos com essa vibe.`
        : 'Nao tenho nada no acervo que combine com essa descricao.';
    return {
      message: `${limitation} Me conta mais um pouco? Se afrouxar um filtro, devo achar caminho.`,
      recommendations: [],
    };
  }

  // 2 a 4 filmes. Se o tempo apertado deixa menos de 2, alarga a janela
  // progressivamente: e melhor 2 filmes 20% longos do que um so.
  let picks = ranked.slice(0, 4);
  let windowUsed = profile.maxRuntime;
  if (picks.length < 2 && profile.maxRuntime) {
    for (const extra of [20, 40, 60]) {
      const wider = catalog
        .filter((m) => !profile.negated.some((g) => m.genres.includes(g)))
        .filter((m) => m.runtime <= profile.maxRuntime + extra)
        .filter((m) => !profile.mentioned.includes(m.id))
        .map((m) => ({ movie: m, ...score(m, profile) }))
        .filter((r) => r.pts > 0)
        .sort((a, b) => b.pts - a.pts);
      if (wider.length >= 2) {
        windowUsed = profile.maxRuntime + extra;
        picks = wider.slice(0, 4);
        break;
      }
    }
  }

  // "nao quero terror" nao e pedido de terror: sem vibe positiva, a abertura
  // nao pode vender o genero que o usuario acabou de excluir.
  const hasPositiveVibe = profile.vibes.length > 0;
  const intro = hasPositiveVibe
    ? profile.vibes.map((v) => INTROS[v]).find(Boolean) || null
    : null;

  const fallback =
    profile.mentioned.length
      ? `Voce citou ${catalog.find((m) => m.id === profile.mentioned[0]).title}, entao fui pelo DNA dele.`
      : profile.maxRuntime
        ? `Como voce tem uns ${windowUsed} minutos, escolhi o que cabe nessa janela.`
        : 'Separei alguns que combinam com o que voce descreveu.';

  const negativeFirst = profile.negated.length && !intro;
  // Sempre entre 2 e 4: se sobrou um so, completa com os melhores do acervo
  // que nao violam nenhuma restricao.
  if (picks.length < 2) {
    const taken = new Set(picks.map((p) => p.movie.id));
    for (const m of catalog) {
      if (picks.length >= 2) break;
      if (taken.has(m.id)) continue;
      if (profile.negated.some((g) => m.genres.includes(g))) continue;
      if (mentionsTitle && text.includes(norm(m.title)) && m.title.length > 4) continue;
      taken.add(m.id);
      picks.push({
        movie: m,
        reasons: [m.genres[0].toLowerCase() || 'no acervo'],
      });
    }
  }
  picks = picks.slice(0, 4);

  const lead = negativeFirst
    ? `${fallback} Ficando de fora ${profile.negated.join(' e ')}, como voce pediu.`
    : refused
      ? `${intro || fallback} Vou pular os que voce ja conhece.`
      : intro || fallback;

  const recommendations = picks.map(({ movie, reasons }) => ({
    movieId: movie.id,
    why: `Porque ${reasons.slice(0, 2).join(' e ')} - ${movie.runtime} min de ${movie.director}.`,
  }));

  return { message: lead, recommendations };
}

module.exports = { analyze, score, recommend, VIBE, PROBES };
