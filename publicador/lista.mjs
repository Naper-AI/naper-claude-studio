// O ESTADO REAL NA LISTA DE POSTS (05/12/2026).
//
// Até aqui o `resultado` dizia "agendado" ou "postado" pela INTENÇÃO (havia horário pedido ou não). Na madrugada de 05/12, o "Post now" do "Continue to
// post?" levantou a dúvida de um agendado ter saído na hora, e só a leitura da lista do TikTok Studio respondeu. Agora o kit lê a linha do post na lista:
// agendado = data futura com o fuso "(GMT-3) Sao Paulo"; publicado = sem o fuso, com as views. O operário decide agendado × publicado pelo começo do
// `resultado` ("agendado"/"postado"), então ele passa a registrar o estado real sem mudar.
//   node --test publicador/teste/lista.test.mjs

/**
 * A linha do post na lista, NO NAVEGADOR (`page.evaluate(lerLinhaDoPost, trecho)`): o menor elemento com o trecho da legenda, e dele para cima a primeira
 * caixa que mostra uma data ou as views além da legenda. Devolve o texto dela SEM a legenda (até 200 caracteres), ou `null`. Sem nenhum nome de fora
 * (🪤 do #16: o Playwright manda só o texto da função). `doc` é para o DOM falso do teste.
 */
export function lerLinhaDoPost(trecho, doc) {
  const d = doc || document;
  const limpo = (s) => String(s || '').replace(/\s+/g, ' ').trim();
  const t = limpo(trecho);
  if (!t) return null;
  let el = null;
  let legenda = '';
  for (const n of [...d.querySelectorAll('body *')]) {
    const txt = limpo(n.textContent);
    if (txt.includes(t) && (!el || txt.length < legenda.length)) { el = n; legenda = txt; }
  }
  if (!el) return null;
  const sinal = /\b(Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)[a-z]*\.? \d{1,2}\b|\d{1,2} de [a-zç]+|views?\b|visualiza/i;
  let linha = el.parentElement;
  for (let i = 0; i < 8 && linha; i++) {
    const resto = limpo(limpo(linha.textContent).replace(legenda, ' '));
    if (sinal.test(resto)) return resto.slice(0, 200);
    linha = linha.parentElement;
  }
  return null;
}

/**
 * PROCURAR O POST ROLANDO A LISTA, NO NAVEGADOR (`page.evaluate(procurarRolando, { trecho })`).
 *
 * 🔴 **De onde isto veio** (05/12/2026, a conta 359): os jobs 385 e 386 ESTAVAM agendados no TikTok, no horário certo e sem duplicata, e o kit respondeu
 * "voltou para a lista mas ainda não vi o post nela" — o rascunho ficou 24 h bloqueado como incerto e a creator foi mandada conferir um post que estava lá.
 * Com ~50 agendados, a lista do Studio **carrega aos poucos** e mostra primeiro os mais DISTANTES: o post de hoje só aparece depois de rolar (4 rolagens na
 * lista real). A leitura do texto da página sem rolar não o achava, e a busca do Studio demora a indexar post novo — os dois caminhos falhavam juntos.
 *
 * Rola a janela e as caixas que rolam por dentro; para quando acha a LINHA do post, quando a lista não cresce em duas rodadas (o fim) ou no teto de rolagens.
 * Devolve `{ achou, linha, candidatas, rolagens, fim, motivo? }` e **nunca lança** — não achar é resposta, não erro: quem chama segue para a busca, como antes.
 * Sem nenhum nome de fora (🪤 do #16: o Playwright manda só o texto da função). `amb` é a janela falsa do teste; no navegador, a `window`.
 *
 * 🔴 **A régua da linha** (a revisão da c3 no Chrome real, 05/12/2026): na dúvida, NÃO dá `ok` — falso negativo custa uma espera; falso positivo é post
 * perdido em silêncio. Três cuidados que vieram de falhas medidas:
 *   · o texto que decide é o `innerText`, não o `textContent`: o Studio põe cada célula num `div` e o `textContent` as COLA ("…carrinhoDec 5"), o que
 *     escondia a data da linha e deixava um CONTÊINER de várias linhas passar por linha (casos 7 e 8 dela);
 *   · a comparação é por PALAVRA INTEIRA: "dec 1" não casa com "dec 15", nem "1 00 pm" com "11 00 pm" (casos 4 e 5);
 *   · a candidata com duas datas é contêiner, e a com ano explícito é de outro ano (caso 6) — nenhuma das duas conta.
 */
export async function procurarRolando(p) {
  const janela = (p && p.amb) || (typeof window === 'undefined' ? null : window);
  const d = janela && janela.document;
  const limpo = (s) => String(s || '').replace(/\s+/g, ' ').trim();
  // A comparação é feita no texto NORMALIZADO (sem acento, sem pontuação, minúsculo): assim "Dec 5, 8:00 AM (GMT-3)" casa com
  // "dec 5" e com "8 00 am" sem depender de vírgula, ponto ou dois-pontos — e as duas pontas são normalizadas do mesmo jeito.
  const normal = (s) => String(s || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9]+/g, ' ').trim();
  const t = normal(p && p.trecho);
  if (!d || !t) return { achou: false, rolagens: 0, fim: true, motivo: d ? 'sem trecho' : 'sem janela' };
  const max = p && p.maxRolagens >= 0 ? p.maxRolagens : 25;
  const pausa = p && p.pausaMs >= 0 ? p.pausaMs : 1200;
  // O que a linha do post TEM de ter (cada grupo, pelo menos um) e o que não pode ter: ver `exigenciasDaLinha`.
  const grupos = (Array.isArray(p && p.exigir) ? p.exigir : []).map((g) => (Array.isArray(g) ? g : [g]).map(normal).filter(Boolean)).filter((g) => g.length > 0);
  const proibidos = (Array.isArray(p && p.proibir) ? p.proibir : []).map(normal).filter(Boolean);
  /** Uma data da lista ("Dec 5", "5 de dez"), já normalizada. Com `g`: contar quantas tem na candidata é o que separa uma LINHA de um CONTÊINER. */
  const RX_DATA = /(?:^| )(?:jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]* \d{1,2}(?= |$)|(?:^| )\d{1,2} de (?:jan|fev|mar|abr|mai|jun|jul|ago|set|out|nov|dez)/g;
  /**
   * O ano na coluna. O Studio escreve o ano quando a data é de OUTRO ano ("Dec 12, 2025", "Jan 3, 2027") — e o nosso horizonte é de 10 dias, então a partir
   * de ~22/12 o agendado de janeiro cai nesse caso (a revisão da c3, caso 15). Recusa o ano DIFERENTE do pedido; o do pedido passa.
   */
  const RX_ANO = /(?:^| )(20\d\d)(?= |$)/g;
  const anoPedido = Number(p && p.ano) || null;
  const temAnoDeOutro = (coluna) => (coluna.match(RX_ANO) || []).some((a) => Number(a.trim()) !== anoPedido);
  /** Comparação por PALAVRA INTEIRA: "dec 1" não casa com "dec 15", nem "1 00 pm" com "11 00 pm" (a revisão da c3, casos 4 e 5). */
  const temPalavra = (linha, x) => (' ' + linha + ' ').includes(' ' + x + ' ');
  const quantas = (linha, rx) => (linha.match(rx) || []).length;
  const quantasVezes = (linha, x) => (x ? linha.split(x).length - 1 : 0);
  /**
   * A LEGENDA FORA DA CONTA (a revisão da c3, casos 10 e 11): legenda com ano ("verão 2026") ou com data ("até 10 de dez") fazia a linha ser recusada, porque
   * a data e o ano eram contados no texto inteiro. Tira do texto o trecho e o quanto da legenda aparece dali (ela pode vir cortada pelo Studio) e conta no
   * RESTO — a data, a hora e o fuso que decidem são os da coluna, nunca palavras da legenda. É o mesmo cuidado do `lerLinhaDoPost`.
   */
  const legenda = normal(p && p.legenda) || t;
  const soAColuna = (linha) => {
    const i = linha.indexOf(t);
    if (i < 0) return linha;
    let n = t.length;
    while (n < legenda.length && linha.startsWith(legenda.slice(0, n + 1), i)) n += 1;
    return limpo(linha.slice(0, i) + ' ' + linha.slice(i + n));
  };
  /** A candidata é UMA LINHA com esta legenda (e não um contêiner de várias)? O trecho uma vez só e uma data só, na coluna. */
  const ehLinha = (linha) => quantasVezes(linha, t) === 1 && quantas(soAColuna(linha), RX_DATA) === 1;
  /**
   * E é a linha DO POST PEDIDO? Na dúvida, NÃO — falso negativo custa um `aConfirmar`; falso positivo é post perdido em silêncio.
   * Sem ano explícito na coluna (o nosso post está a menos de 10 dias) e cada exigência por palavra inteira, também na coluna: assim a duração da capa
   * ("10:00") não passa por horário, e nada da legenda entra na conta.
   */
  const aceita = (linha) => {
    if (!ehLinha(linha)) return false;
    const coluna = soAColuna(linha);
    return !temAnoDeOutro(coluna) && grupos.every((g) => g.some((x) => temPalavra(coluna, x))) && !proibidos.some((x) => temPalavra(coluna, x));
  };
  /** Todos os elementos, UMA vez por rodada: a mesma leitura serve para achar as linhas e as caixas que rolam. */
  const todos = () => (d.querySelectorAll ? [...d.querySelectorAll('body *')] : []);
  const PULAR = { SCRIPT: 1, STYLE: 1, NOSCRIPT: 1, TEMPLATE: 1, HEAD: 1, TITLE: 1 };
  /**
   * As candidatas, das menores para as maiores: quem TEM o trecho. A peneira é pelo `textContent` (barato); o texto que decide é o `innerText`, porque o
   * Studio põe cada célula num `div` e o `textContent` as COLA ("…carrinhoDec 5"), o que escondia a data da linha e fazia um CONTÊINER passar por linha
   * (a revisão da c3, casos 7 e 8). `innerText` também ignora o que não está na tela — menos `script`/`style`, que vêm pelo nome da etiqueta.
   */
  const candidatas = (nos) => {
    const comOTrecho = [];
    // 🪤 UMA por texto (a revisão da c3, caso 9): a legenda vem em vários `span`, e cada embrulho dela repete o MESMO texto. Sem isto, as 20 vagas
    // ficavam todas com embrulhos de uma legenda só e a linha do post, que é maior, nem era lida.
    const vistos = {};
    for (const n of nos) {
      if (!n || PULAR[n.tagName]) continue;
      const bruto = normal(n.textContent);
      if (!bruto.includes(t) || vistos[bruto]) continue;
      vistos[bruto] = 1;
      comOTrecho.push({ n, tam: bruto.length });
    }
    comOTrecho.sort((a, b) => a.tam - b.tam);
    return comOTrecho.slice(0, 20); // as menores bastam: a linha do post está entre elas, e `innerText` custa layout
  };
  /**
   * A linha que CONTA, ou `null`. `candidatas` conta as LINHAS com esta legenda (não os contêineres): é a medida de quantos posts dela começam igual —
   * em 30 dias, 4 contas tiveram dois jobs assim (a revisão da 39).
   */
  const aLinha = (nos) => {
    const cs = candidatas(nos);
    let escolhida = null;
    let linhas = 0;
    for (const c of cs) {
      const cru = limpo(c.n.innerText !== undefined && c.n.innerText !== null ? c.n.innerText : c.n.textContent);
      const norm = normal(cru);
      if (ehLinha(norm)) linhas += 1;
      if (!escolhida && aceita(norm)) escolhida = { cru, norm };
    }
    if (escolhida) return { ...escolhida, candidatas: linhas };
    return cs.length > 0 ? { cru: null, norm: null, candidatas: linhas } : null;
  };
  const texto = () => limpo(d.body && (d.body.innerText || d.body.textContent));
  // As caixas que rolam POR DENTRO (a lista do Studio às vezes é uma delas, e aí a janela não rola). Sem `getComputedStyle`: duas medidas que o DOM falso
  // do teste também tem. Recalculadas a cada rodada, porque a caixa pode nascer depois.
  const caixasQueRolam = (nos) => nos.filter((n) => n && n.scrollHeight > n.clientHeight + 200);
  const tamanho = (nos) => {
    let h = (d.documentElement && d.documentElement.scrollHeight) || 0;
    for (const n of caixasQueRolam(nos)) h += n.scrollHeight;
    return texto().length + '|' + h;
  };
  const dormir = (ms) => new Promise((pronto) => setTimeout(pronto, ms));
  /**
   * 🔴 ROLAR AOS POUCOS, E NUNCA SALTAR PARA O FIM (05/12/2026, os jobs 390 e 391 da conta 359).
   *
   * A lista do Studio é **virtualizada**: a caixa tem a altura de todas as linhas (~10.000 px numa conta com 50 agendados), mas só umas 10
   * ficam MONTADAS no DOM por vez — o resto é reciclado conforme a rolagem anda. O `datas` provou isso no primeiro dia em que foi ao banco:
   * 8 e 11 linhas depois de **25 rolagens**. Saltar para o fundo (`scrollTop = scrollHeight`) montava 25 vezes a MESMA janela de linhas, e o
   * post agendado para dali a 3 dias — que fica no MEIO da lista — nunca aparecia. Quem achava era a busca, nos dois casos.
   *
   * Agora o passo é um pouco MENOR que a altura visível, para a linha da borda nunca passar sem ser lida, e a conferência roda a cada passo.
   */
  const FATIA_DO_PASSO = 0.8;
  const passoDe = (altura) => Math.max(80, Math.floor((Number(altura) || 600) * FATIA_DO_PASSO));
  /** Um passo em cada alvo que rola (a janela e as caixas de dentro). `true` = algum deles ANDOU de verdade. */
  const rolarUmPasso = (nos) => {
    let andou = false;
    for (const n of caixasQueRolam(nos)) {
      const antes = Number(n.scrollTop) || 0;
      n.scrollTop = antes + passoDe(n.clientHeight);
      if ((Number(n.scrollTop) || 0) > antes) andou = true;
    }
    const alturaDaJanela = janela.innerHeight || (d.documentElement && d.documentElement.clientHeight) || 600;
    const antes = Number(janela.scrollY || janela.pageYOffset) || 0;
    if (janela.scrollBy) janela.scrollBy(0, passoDe(alturaDaJanela));
    else if (janela.scrollTo) janela.scrollTo(0, antes + passoDe(alturaDaJanela));
    if ((Number(janela.scrollY || janela.pageYOffset) || 0) > antes) andou = true;
    return andou;
  };
  /**
   * `datas` (o job 406): quantas datas o TEXTO da página mostra. É o que separa "a lista não carregou" de "o post não está nela" — no 406
   * foram 25 rolagens com `datas: 0`. É o MAIOR visto nas rodadas: numa lista virtualizada, a última leitura é só a janela do fundo.
   */
  let maisDatas = 0;
  const contarDatas = () => { maisDatas = Math.max(maisDatas, quantas(normal(texto()), RX_DATA)); return maisDatas; };
  /**
   * `candidatas` é o MAIOR dos passos, pelo mesmo motivo do `datas` (a revisão da c3): na lista virtualizada, a linha com a mesma legenda que a
   * régua VIU e RECUSOU costuma estar numa janela que já saiu do DOM — contada só no último passo, ela sairia 0, e é justo esse o sinal de
   * "a régua recusou o que viu".
   */
  let maisCandidatas = 0;
  const contarCandidatas = (achada) => { maisCandidatas = Math.max(maisCandidatas, (achada && achada.candidatas) || 0); return maisCandidatas; };
  const resposta = (achada, rolagens, fim, motivo) => ({
    achou: !!(achada && achada.cru), linha: (achada && achada.cru) || null, candidatas: contarCandidatas(achada),
    datas: contarDatas(), rolagens, fim, ...(motivo ? { motivo } : {}),
  });
  let rolagens = 0;
  let semMudar = 0;
  for (;;) {
    let nos = todos();
    contarDatas();
    const achada = aLinha(nos);
    contarCandidatas(achada);
    if (achada && achada.cru) return resposta(achada, rolagens, false);
    if (rolagens >= max) return resposta(achada, rolagens, false, 'teto de rolagens');
    const antes = tamanho(nos);
    const andou = rolarUmPasso(nos);
    rolagens += 1;
    await dormir(pausa);
    // O FIM da lista: nenhum alvo andou E o conteúdo não mudou, duas rodadas seguidas. Só "o texto não cresceu" não serve numa lista
    // virtualizada (as linhas são recicladas a cada passo, então o texto muda sempre) nem na que carrega aos poucos (a leva seguinte
    // pode demorar mais que a pausa).
    nos = todos();
    semMudar = !andou && tamanho(nos) === antes ? semMudar + 1 : 0;
    if (semMudar >= 2) return resposta(aLinha(nos), rolagens, true);
  }
}

/**
 * A MEDIDA DA LISTA que fica no resultado do post (05/12/2026, o job 406 e a revisão da c3). Pura.
 *
 * `datas: 0` com rolagens é a lista que não carregou (o 406); `candidatas` > 0 sem achar é a régua da linha recusando o que viu.
 * 🪤 Duas armadilhas, as duas medidas em campo:
 *   · a página da BUSCA é filtrada, então o `datas` dela é pequeno por natureza — ela não pode sobrescrever a medida da lista;
 *   · entre as leituras da lista vale o MAIOR: a pergunta é "a lista chegou a renderizar alguma vez?", e uma rodada azarada não apaga
 *     o que outra viu.
 */
export function medidaDaLista(antes, achada, daBusca) {
  const atual = { candidatas: (antes && antes.candidatas) || 0, datas: (antes && antes.datas) || 0 };
  if (daBusca || !achada) return atual;
  return {
    candidatas: Math.max(atual.candidatas, achada.candidatas || 0),
    datas: Math.max(atual.datas, achada.datas || 0),
  };
}

/**
 * AS ROLAGENS SÃO AS DA LISTA (06/12/2026, a revisão da c3). Pura.
 *
 * 🪤 **O defeito que isto conserta:** a BUSCA também rola — 2 passos por consulta, até 2 consultas por rodada —, e a conta antiga somava
 * tudo no mesmo `rolagens`. Um post ACHADO PELA BUSCA, sem a lista ter sido rolada uma única vez, chegava ao banco com "4 rolagens": o
 * número dizia o contrário do que aconteceu, e é por ele que se lê se a LISTA carregou (`datas: 0` com rolagens = não carregou).
 *
 * Então só a leitura da lista soma. Quanto a busca rolou já sai no log de cada leitura, que é onde isso serve.
 */
export function somarRolagens(antes, rol, daBusca) {
  const atual = (antes && antes.rolagens) || 0;
  if (daBusca || !rol) return atual;
  return atual + (rol.rolagens || 0);
}

/**
 * O QUE A LINHA DO POST TEM DE TER PARA CONTAR (05/12/2026, revisão do kit #21). Pura.
 *
 * 🔴 Sem isto, a rolagem é PERIGOSA: um post VELHO com os mesmos 40 caracteres de legenda, lá embaixo na lista, seria achado — e, num
 * job de agendar, a linha dele (publicada) faria o resultado virar "postado: … já publicado, não agendado" com `ok: true`. O job
 * ficaria como feito sem o post existir: post perdido em silêncio, o pior desfecho possível.
 *
 * Num AGENDAMENTO, só vale a linha agendada do horário pedido: o dia e o mês, a hora (nos dois formatos que o Studio usa) e o fuso,
 * que é o que distingue um agendado de um publicado. Em "postar agora", vale a linha de HOJE. Achar só as que não servem = não achou:
 * o kit segue para a busca e, no fim, o servidor espera a conferência (T-135) — nunca dá `ok`.
 *
 * Os textos saem como o Studio escreve (`Dec 5, 8:00 AM (GMT-3) Sao Paulo`, `5 de dez., 18:00`); a comparação é normalizada, então
 * vírgula, ponto e dois-pontos não importam.
 */
export function exigenciasDaLinha({ agendar, alvo, hoje }) {
  if (agendar && alvo) {
    const datas = diaEMes(alvo);
    const horas = horaDaLista(alvo.hh, alvo.mm);
    /*
     * 🪤 A data, a hora E O FUSO, na ordem em que a coluna os escreve ("Dec 5, 6:00 PM (GMT-3) Sao Paulo", "5 de dez., 18:00 (GMT-3)"):
     *  · data e hora soltas: a hora de 24 h casava com a DURAÇÃO da capa ("10:00") — a revisão da c3, item (c);
     *  · sem o fuso ancorando o fim da hora, a forma de 24 h casava por palavra inteira com o COMEÇO da de 12 h: um alvo às 10:00 era
     *    confirmado pelo post das 22:00 ("dec 7 10 00" dentro de "dec 7 10 00 pm"). Valia para 10:xx, 11:xx e 12:xx — o caso 12 dela, e um
     *    falso positivo, que é o lado que perde post. Com o fuso no fim, "dec 7 10 00 gmt" não casa com "dec 7 10 00 pm gmt".
     */
    const ano = Number(alvo.ano) || null;
    const juntas = [];
    for (const dia of datas) {
      for (const hora of horas) {
        juntas.push(`${dia} ${hora} (GMT`);
        // A data de OUTRO ano vem com o ano no meio ("Jan 3, 2027, 10:00 AM (GMT-3)"): a partir de ~22/12, com o horizonte de 10 dias,
        // é a forma de todo agendado de janeiro (a revisão da c3, caso 15).
        if (ano) juntas.push(`${dia}, ${ano} ${hora} (GMT`);
        // Na tela em português o ano vem com "de" no meio ("1 de jan de 2027, 12:00 (GMT-3)", visto em 23/12/2026 no @naper.ai).
        if (ano) juntas.push(`${dia} de ${ano} ${hora} (GMT`);
      }
    }
    return { exigir: juntas.length > 0 ? [juntas, ['(GMT']] : [], proibir: [], ...(ano ? { ano } : {}) };
  }
  if (!agendar && hoje) return { exigir: [diaEMes(hoje)], proibir: [], ...(Number(hoje.ano) ? { ano: Number(hoje.ano) } : {}) };
  return { exigir: [], proibir: [] }; // sem data: só o trecho, como antes (não deve acontecer)
}

const MESES_DA_LISTA = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const MESES_PT = ['jan', 'fev', 'mar', 'abr', 'mai', 'jun', 'jul', 'ago', 'set', 'out', 'nov', 'dez'];
/** O dia e o mês como a lista os escreve, em inglês e em português, com e sem o zero à frente. Pura. */
export function diaEMes({ mes, dia }) {
  const m = Number(mes);
  const d = Number(dia);
  if (!(m >= 1 && m <= 12) || !(d >= 1 && d <= 31)) return [];
  const dd = String(d).padStart(2, '0');
  return [`${MESES_DA_LISTA[m - 1]} ${d}`, `${MESES_DA_LISTA[m - 1]} ${dd}`, `${d} de ${MESES_PT[m - 1]}`, `${dd} de ${MESES_PT[m - 1]}`];
}
/** A hora como a lista a escreve: 12 horas com AM/PM (o inglês) e 24 horas (o português). `hh`/`mm` são strings de dois dígitos. Pura. */
export function horaDaLista(hh, mm) {
  const h = Number(hh);
  const m = String(mm).padStart(2, '0');
  if (!(h >= 0 && h <= 23) || !/^[0-5][0-9]$/.test(m)) return [];
  const doze = h % 12 === 0 ? 12 : h % 12;
  return [`${doze}:${m} ${h < 12 ? 'AM' : 'PM'}`, `${String(h).padStart(2, '0')}:${m}`];
}

/**
 * O estado que a linha mostra: `'agendado'` (o fuso, como "(GMT-3) Sao Paulo"), `'publicado'` (sem o fuso) ou `null` (não deu para ler). Pura.
 * 🪤 05/12/2026, a revisão da c3 no Chrome real: a lista mostra o número de views SEM a palavra "views" (ela está no cabeçalho da coluna), e aí a linha
 * publicada saía `null`. Uma DATA sem o fuso já é publicado — o agendado do Studio sempre traz o fuso, que é o que os dois têm de diferente.
 */
export function estadoNaLista(linha) {
  const t = String(linha || '');
  if (!t) return null;
  if (/\(GMT\s*[+\-−]?\s*\d/i.test(t)) return 'agendado';
  if (/\d[\d.,]*\s*(K|M|mil|mi)?\s*(views?\b|visualiza)/i.test(t)) return 'publicado';
  return /\b(Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)[a-z]*\.? \d{1,2}\b|\d{1,2} de [a-zç]+/i.test(t) ? 'publicado' : null;
}

/**
 * O `resultado` de um post que apareceu na lista. Começa por "agendado" ou "postado" pelo estado REAL quando lido; sem ele, pela intenção, como antes, e
 * diz que não leu. Um agendamento que saiu na hora vira "postado", com o aviso. Pura.
 */
export function resultadoDaLista({ agendar, estado }) {
  if (estado === 'agendado') return agendar ? 'agendado: apareceu na lista de posts como agendado' : 'agendado: apareceu na lista de posts como agendado, não publicado na hora';
  if (estado === 'publicado') return agendar ? 'postado: apareceu na lista de posts já publicado, não agendado' : 'postado: apareceu na lista de posts já publicado';
  return agendar ? 'agendado: apareceu na lista de posts (o estado não foi lido na lista)' : 'postado: apareceu na lista de posts (o estado não foi lido na lista)';
}
