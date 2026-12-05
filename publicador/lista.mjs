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
 * Rola a janela e as caixas que rolam por dentro; para quando acha o trecho, quando a lista não cresce em duas rodadas (o fim) ou no teto de rolagens.
 * Devolve `{ achou, rolagens, fim, motivo? }` e **nunca lança** — não achar é resposta, não erro: quem chama segue para a busca, como antes. Sem nenhum nome
 * de fora (🪤 do #16: o Playwright manda só o texto da função). `amb` é a janela falsa do teste; no navegador, a `window`.
 */
export async function procurarRolando(p) {
  const janela = (p && p.amb) || (typeof window === 'undefined' ? null : window);
  const d = janela && janela.document;
  const limpo = (s) => String(s || '').replace(/\s+/g, ' ').trim();
  const t = limpo(p && p.trecho);
  if (!d || !t) return { achou: false, rolagens: 0, fim: true, motivo: d ? 'sem trecho' : 'sem janela' };
  const max = p && p.maxRolagens > 0 ? p.maxRolagens : 25;
  const pausa = p && p.pausaMs >= 0 ? p.pausaMs : 1200;
  const texto = () => limpo(d.body && (d.body.innerText || d.body.textContent));
  // As caixas que rolam POR DENTRO (a lista do Studio às vezes é uma delas, e aí a janela não rola). Sem `getComputedStyle`: duas medidas que o DOM falso
  // do teste também tem. Recalculadas a cada rodada, porque a caixa pode nascer depois.
  const caixasQueRolam = () => {
    const saida = [];
    const nos = d.querySelectorAll ? d.querySelectorAll('div') : [];
    for (const n of nos) if (n && n.scrollHeight > n.clientHeight + 200) saida.push(n);
    return saida;
  };
  const tamanho = () => {
    let h = (d.documentElement && d.documentElement.scrollHeight) || 0;
    for (const n of caixasQueRolam()) h += n.scrollHeight;
    return texto().length + '|' + h;
  };
  const dormir = (ms) => new Promise((pronto) => setTimeout(pronto, ms));
  let rolagens = 0;
  let semCrescer = 0;
  for (;;) {
    if (texto().includes(t)) return { achou: true, rolagens, fim: false };
    if (rolagens >= max) return { achou: false, rolagens, fim: false, motivo: 'teto de rolagens' };
    const antes = tamanho();
    if (janela.scrollTo) janela.scrollTo(0, (d.documentElement && d.documentElement.scrollHeight) || 1e7);
    for (const n of caixasQueRolam()) n.scrollTop = n.scrollHeight;
    rolagens += 1;
    await dormir(pausa);
    // A leva seguinte pode demorar mais que a pausa: só DUAS rodadas sem crescer nada é o fim da lista.
    semCrescer = tamanho() === antes ? semCrescer + 1 : 0;
    if (semCrescer >= 2) return { achou: texto().includes(t), rolagens, fim: true };
  }
}

/** O estado que a linha mostra: `'agendado'` (o fuso, como "(GMT-3) Sao Paulo"), `'publicado'` (sem o fuso, com as views) ou `null` (não deu para ler). Pura. */
export function estadoNaLista(linha) {
  const t = String(linha || '');
  if (!t) return null;
  if (/\(GMT\s*[+\-−]?\s*\d/i.test(t)) return 'agendado';
  if (/\d[\d.,]*\s*(K|M|mil|mi)?\s*(views?\b|visualiza)/i.test(t)) return 'publicado';
  return null;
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
