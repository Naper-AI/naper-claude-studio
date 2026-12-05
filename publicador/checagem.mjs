// A CHECAGEM DO TIKTOK COM PRAZO (02/12/2026).
//
// O kit espera a checagem do TikTok ("Content check lite") terminar antes de postar: até 3 esperas de 14 min. Medido nos
// posts de 29/11 a 02/12: ela leva de segundos a 23 min. Na máquina da Naper, o operário mata o kit quando estoura o prazo
// da rodada; nos jobs 150 e 197 isso aconteceu NO MEIO da 2ª espera — nada tinha sido clicado, mas o rascunho ficou aberto
// e o job, "pode ter saído". Com o prazo (NAPER_FIM_EM, posto pelo operário), a espera é cortada a tempo de descartar o
// rascunho e responder "nada foi postado". Sem o prazo (o kit rodando sozinho no computador), as esperas são as de sempre.
//   node --test publicador/teste/checagem.test.mjs

export const MINUTOS_POR_ESPERA = 14;
/** Folga antes do fim do prazo: descartar o rascunho, fechar a aba e responder. */
export const MARGEM_DO_PRAZO_MS = 60_000;

/** A frase da parada. O começo é fixo: o operário e a rotina que avisa no Discord a reconhecem por ele. */
export const PAROU_CHECAGEM_DEMOROU = 'a checagem do TikTok não terminou a tempo: o rascunho foi descartado e nada foi postado. Tente de novo mais tarde.';

/** O fim do prazo da rodada (hora em ms), de `NAPER_FIM_EM`; sem ele, ou com valor estranho, `null` (sem prazo). */
export function fimDoPrazo(env = process.env) {
  const v = Number(env?.NAPER_FIM_EM);
  return Number.isFinite(v) && v > 0 ? v : null;
}

/** Quanto a próxima espera da checagem pode durar (ms): 14 min, cortados pelo prazo menos a margem. `<= 0` = sem tempo. */
export function duracaoDaEspera({ agora, fim, minutos = MINUTOS_POR_ESPERA, margemMs = MARGEM_DO_PRAZO_MS }) {
  const cheia = minutos * 60_000;
  return fim == null ? cheia : Math.min(cheia, fim - margemMs - agora);
}

/**
 * SEM A CHECAGEM (04/12/2026): a creator pode autorizar publicar sem esperar a checagem do TikTok — a do limite diário batido
 * ("You've reached your check limit for today"). O padrão é o de sempre, esperar: só `semChecagem: true` (booleano) no post.json pula.
 */
export function esperaAChecagem(post) {
  return post?.semChecagem !== true;
}
/** O que fica em `checagem` quando ela foi pulada. Não pode parecer checagem em andamento nem limite diário para o operário e o servidor. */
export const CHECAGEM_PULADA = 'sem checagem: a creator autorizou publicar sem esperar a checagem do TikTok';

/**
 * O que fazer quando o TikTok pergunta "Continue to post?" (04/12/2026). O rótulo do botão de confirmar NUNCA foi visto: sem o botão, o kit VOLTA ao caminho
 * de sempre (espera a checagem e clica de novo) — o primeiro clique não valeu, então o pior caso é o comportamento de hoje, nunca o "não confirmado" em todo
 * post. Depois de confirmar uma vez, nunca um segundo clique (o post pode ter ido): o desfecho fica para a lista de posts.
 */
/**
 * O rótulo do botão do "Continue to post?" que confirma SEM mudar o que foi pedido (05/12/2026). Os primeiros posts reais mostraram o diálogo com
 * "Cancel | Post now" — num AGENDAMENTO, "Post now" pode publicar na hora e ignorar o horário. Então: agendando, só um botão que AGENDA confirma; postando
 * agora, o de publicar. Sem o certo, `null` — e o kit volta a esperar a checagem e clica no botão de sempre (Agendar/Publicar). Pura.
 */
export function botaoQueConfirma({ agendar, rotulos }) {
  const limpos = (rotulos || []).map((s) => String(s).replace(/\s+/g, ' ').trim());
  const certo = agendar ? /^(schedule|schedule anyway|continue to schedule|agendar|agendar mesmo assim)$/i : /^(post|post now|post anyway|continue|publicar|publicar agora|continuar|postar)$/i;
  return limpos.find((r) => certo.test(r)) ?? null;
}

export function decisaoNoDialogo({ semChecagem, temBotao, jaConfirmou }) {
  if (!semChecagem) return 'esperar-checagem';
  if (jaConfirmou) return 'nao-clicar-de-novo';
  return temBotao ? 'confirmar' : 'voltar-a-esperar';
}

/**
 * NUNCA ESPERA (05/12/2026, regra final do Santiago): o postador nunca espera a checagem terminar, com ou sem a configuração da creator — clica em
 * Publicar/Agendar e a checagem segue do lado do TikTok. A espera só volta pela trava do diálogo (`decisaoNoDialogo`). O texto que fica em `checagem`.
 */
export const SEM_ESPERAR_A_CHECAGEM = 'sem esperar a checagem: ela segue do lado do TikTok';

/**
 * A SONDA DAS CHAVES (05/12/2026, só leitura, nenhum clique): o estado e o rótulo das chaves na área da checagem, do "Disclose post content" e do
 * "Content disclosure and ads settings", curtos, no fim da `checagem`. É por ela que os posts reais ensinam o seletor da chave a desmarcar.
 */
export function comSondaDasChaves(checagem, areas) {
  if (!areas || areas.length === 0) return checagem;
  const partes = areas.map((a) => {
    if (!a.achou) return `${a.area}=-`;
    const chaves = (a.chaves || []).slice(0, 3).map((k) => `${String(k.estado).slice(0, 6)}${k.rotulo ? `(${String(k.rotulo).replace(/\s+/g, ' ').trim().slice(0, 24)})` : ''}`);
    return `${a.area}=${chaves.length > 0 ? chaves.join('/') : 'sem-chave'}`;
  });
  return `${checagem} · chaves: ${partes.join(' ')}`.slice(0, 400);
}

/**
 * A SONDA, a função que roda NO NAVEGADOR (`page.evaluate(sondarChaves)`): lê, sem clicar, o estado e o rótulo das chaves perto do "Content check lite", do
 * "Disclose post content" e do "Content disclosure and ads settings". 🪤 O Playwright manda só o TEXTO da função ao navegador: ela não pode usar nenhum
 * nome de fora dela (no #16, `[checagem, …]` sem aspas virou ReferenceError, e a sonda ficou muda). `doc` existe para o teste dar um DOM falso.
 */
export function sondarChaves(doc) {
  const d = doc || document;
  const areas = [
    ['checagem', /Content check lite|Verifica[cç][aã]o de conte[uú]do/i],
    ['divulgar', /Disclose post content|Divulgar conte[uú]do/i],
    ['anuncios', /Content disclosure and ads settings|configura[cç][oõ]es de an[uú]ncio/i],
  ];
  return areas.map(([area, rx]) => {
    const el = [...d.querySelectorAll('body *')].find((n) => n.childElementCount === 0 && rx.test(n.textContent || ''));
    if (!el) return { area, achou: false };
    // O ancestral MAIS PERTO que tem uma chave (até 6 níveis): subir um número fixo de níveis chegava à caixa comum e misturava as chaves das áreas vizinhas.
    const seletor = '[role=switch], input[type=checkbox]';
    let caixa = el.parentElement;
    for (let i = 0; i < 6 && caixa && caixa.querySelectorAll(seletor).length === 0; i++) caixa = caixa.parentElement;
    if (!caixa) return { area, achou: true, chaves: [] };
    const chaves = [...caixa.querySelectorAll(seletor)].slice(0, 3).map((s) => ({
      estado: s.getAttribute('aria-checked') ?? (s.checked === true ? 'true' : s.checked === false ? 'false' : '?'),
      rotulo: s.getAttribute('aria-label') || '',
    }));
    return { area, achou: true, chaves };
  });
}

/** Os rótulos dos botões do diálogo, curtos e sem repetir, no fim da `checagem` (o campo que o operário guarda): é por eles que se aprende o botão. */
export function comRotulosDoDialogo(checagem, rotulos) {
  const limpos = [...new Set((rotulos || []).map((s) => String(s).replace(/\s+/g, ' ').trim()).filter(Boolean))].slice(0, 6).map((s) => s.slice(0, 24));
  return limpos.length > 0 ? `${checagem} · diálogo: ${limpos.join(' | ')}` : checagem;
}

/**
 * Como acabou a etapa da checagem:
 *  - `ok`: clicou e o TikTok levou à lista de posts;
 *  - `demorou`: a checagem nunca terminou e o clique final NÃO saiu — nada foi postado (falha certa);
 *  - `nao-confirmado`: clicou e o TikTok não levou à lista — pode ter saído (conferir antes de repetir).
 */
export function desfechoDaChecagem({ concluido, clicou }) {
  if (concluido) return 'ok';
  return clicou ? 'nao-confirmado' : 'demorou';
}
