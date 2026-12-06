// Peças comuns do publicador: porta, perfil, conexão ao Chrome do Naper Studio (CDP) e argumentos.
import os from 'node:os';
import path from 'node:path';
import fs from 'node:fs';

export const PORTA_PADRAO = 9333;

export function args(argv = process.argv.slice(2)) {
  const flags = {}; const resto = [];
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a.startsWith('--')) {
      const k = a.slice(2);
      const prox = argv[i + 1];
      if (prox !== undefined && !prox.startsWith('--')) { flags[k] = prox; i++; } else flags[k] = true;
    } else resto.push(a);
  }
  return { flags, resto };
}

export function porta(flags = {}) {
  return Number(flags.porta || process.env.NAPER_STUDIO_PORTA || PORTA_PADRAO);
}

export function pastaPerfil(flags = {}) {
  if (flags.perfil && flags.perfil !== true) return path.resolve(flags.perfil);
  if (process.platform === 'win32') return path.join(process.env.LOCALAPPDATA || path.join(os.homedir(), 'AppData', 'Local'), 'NaperStudio', 'chrome');
  if (process.platform === 'darwin') return path.join(os.homedir(), 'Library', 'Application Support', 'NaperStudio', 'chrome');
  return path.join(os.homedir(), '.config', 'NaperStudio', 'chrome');
}

export function acharChrome() {
  const cands = [];
  if (process.platform === 'win32') {
    for (const base of [process.env.PROGRAMFILES, process.env['PROGRAMFILES(X86)'], process.env.LOCALAPPDATA]) {
      if (base) cands.push(path.join(base, 'Google', 'Chrome', 'Application', 'chrome.exe'));
    }
  } else if (process.platform === 'darwin') {
    cands.push('/Applications/Google Chrome.app/Contents/MacOS/Google Chrome');
    cands.push(path.join(os.homedir(), 'Applications/Google Chrome.app/Contents/MacOS/Google Chrome'));
  } else {
    cands.push('/usr/bin/google-chrome', '/usr/bin/google-chrome-stable', '/usr/bin/chromium');
  }
  return cands.find((c) => fs.existsSync(c)) || null;
}

export async function estaRodando(p) {
  try {
    const r = await fetch(`http://127.0.0.1:${p}/json/version`, { signal: AbortSignal.timeout(2500) });
    return r.ok;
  } catch { return false; }
}

/**
 * `isLocal` (02/12/2026, jobs 148 e 156): o Chrome é desta máquina (127.0.0.1), então o Playwright entrega ao Chrome o
 * CAMINHO do vídeo e o Chrome o lê do disco. Sem isso, o Playwright copia o vídeo para dentro do Chrome e recusa acima de
 * 50 MB ("Cannot transfer files larger than 50Mb to a browser not co-located with the server").
 */
export const OPCOES_DO_CDP = { timeout: 30000, isLocal: true };

/** `deps` só nos testes (o Chromium e a sonda da porta de mentira). */
export async function conectar(p, deps = {}) {
  if (!(await (deps.estaRodando || estaRodando)(p))) {
    throw new Error(`O Chrome do Naper Studio não está aberto na porta ${p}. Rode antes: node publicador/chrome.mjs`);
  }
  const { chromium } = deps.chromium ? { chromium: deps.chromium } : await import('playwright-core');
  const browser = await chromium.connectOverCDP(`http://127.0.0.1:${p}`, OPCOES_DO_CDP);
  const ctx = browser.contexts()[0] || (await browser.newContext());
  return { browser, ctx };
}

export const esperar = (ms) => new Promise((r) => setTimeout(r, ms));

// O TikTok Studio só agenda de 5 em 5 minutos, nas DUAS variantes da tela "When to post" (a de campos e a de opções
// "Hours 21"/"Minutes 30"). Com um minuto fora do passo, a opção simplesmente não existe na lista.
// O kit NUNCA arredonda: arredondar sozinho postaria noutra hora sem ninguém saber. Quem pede o post é que acerta o horário.
export const PASSO_DO_MINUTO = 5;

/** O motivo legível quando o minuto pedido não existe na lista do TikTok, ou `null` quando o horário serve. */
export const motivoDoMinutoFora = (hh, mm) =>
  Number(mm) % PASSO_DO_MINUTO !== 0
    ? `o TikTok só agenda de 5 em 5 minutos: o horário ${hh}:${mm} está fora do passo. Nada foi postado.`
    : null;

/** A página do TikTok foi mandada para o login: o único sinal de "ninguém logado" que não depende da sonda responder. */
export const RX_PAGINA_DE_LOGIN = /tiktok\.com\/login\b/i;

/**
 * QUEM ESTÁ LOGADO NO TIKTOK, E SE DÁ PARA SABER (29/11/2026). Devolve `{ username, deslogada }`:
 *  - `username`: quem a sonda (`/passport/web/account/info/`) disse que está logado;
 *  - `deslogada: true`: o TikTok mandou a página para o login — ninguém logado, com certeza;
 *  - nenhum dos dois: NÃO DEU PARA SABER. Quem chama não pode tratar isso como "não logada".
 *
 * Antes era um fetch só, e todo tropeço virava "não logada": a sonda lenta no boot da máquina (com vários Chromes
 * subindo juntos), o 429, a página de erro em HTML. Em produção, perfis logados saíam "não logados", e a criadora era
 * mandada permitir de novo o que já estava permitido. Agora são até 3 tentativas, com `esperaMs` entre elas, e a
 * página de login encerra na hora.
 */
export async function sessaoDoTikTok(page, { tentativas = 3, esperaMs = 1500 } = {}) {
  for (let t = 1; t <= tentativas; t++) {
    const username = await page.evaluate(async () => {
      try {
        const j = await (await fetch('/passport/web/account/info/', { credentials: 'include' })).json();
        return j?.data?.username || null;
      } catch { return null; }
    }).catch(() => null);
    if (username) return { username, deslogada: false };
    if (RX_PAGINA_DE_LOGIN.test(page.url())) return { username: null, deslogada: true };
    if (t < tentativas) await esperar(esperaMs);
  }
  return { username: null, deslogada: false };
}

/** O nome de quem está logado, ou `null` (que NÃO quer dizer "não logada": ver `sessaoDoTikTok`). */
export async function usernameTikTok(page) {
  return (await sessaoDoTikTok(page)).username;
}

/**
 * A sessão do TikTok como o `conta.mjs` a conta (29/11/2026). A "não logada" vai com `confirmada: true`: o TikTok mandou
 * a página para o login, então quem lê pode agir sobre ela (avisar a criadora que precisa permitir de novo). `null` =
 * não deu para saber, e a saída do `conta.mjs` vira `{ ok: false }`. Pura.
 */
export function leituraDoTikTok(sessao) {
  if (sessao?.username) return { logada: true, usuario: '@' + sessao.username };
  if (sessao?.deslogada === true) return { logada: false, confirmada: true };
  return null;
}
