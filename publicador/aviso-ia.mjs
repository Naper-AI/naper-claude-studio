// O AVISO DE CONTEÚDO GERADO POR IA (23/12/2026).
//
// O post.json pode trazer `"conteudoIA": true` (o booleano): o kit liga a chave "AI-generated content" / "Conteúdo gerado por IA" do TikTok Studio (fica em
// "Show more"/"Mostrar mais"), confirma um eventual diálogo, LÊ A CHAVE DE VOLTA e, se não conseguiu ligar ou ler, PARA sem agendar nem postar (código 12,
// o rascunho é descartado). Sem o campo (ou com qualquer outro valor), nada muda: o kit nem procura a chave. As regras puras moram aqui, com teste; o
// clique e o diálogo ficam no `tiktok.mjs`.
//   node --test publicador/teste/aviso-ia.test.mjs

/** O rótulo da chave, em inglês e em português. */
export const ROTULO_IA = /AI-generated content|Conte[uú]do gerado por IA/i;

/** O aviso só liga com `true`, o booleano: o texto "true" e o número 1 não ligam nada (como o `conteudoDeMarca`). */
export function pedeAvisoIA(post) {
  return post?.conteudoIA === true;
}

/** O que fazer com a chave, pelo que o navegador achou: `'ja-esta'`, `'clicar'` ou `'nao-achou'` (sem chave, ambígua ou com estado ilegível). Pura. */
export function passoDoAvisoIA({ achou, estado }) {
  if (!achou) return 'nao-achou';
  if (estado === 'true') return 'ja-esta';
  if (estado === 'false') return 'clicar';
  return 'nao-achou';
}

/** A frase da parada. O começo é fixo (o operário reconhece por ele) e termina dizendo que nada foi postado. */
export const PAROU_AVISO_IA = 'não consegui ligar o aviso de conteúdo gerado por IA no TikTok';
export function paradaDoAvisoIA(motivo) {
  return `${PAROU_AVISO_IA} (${motivo}): o rascunho foi descartado. Nada foi postado.`;
}

/**
 * A chave do aviso, NO NAVEGADOR (`page.evaluate(marcarChaveDoAvisoIA)`): acha a caixa mais perto do texto "AI-generated content" com chave (até 6 níveis),
 * exige que seja a ÚNICA chave dela e que a caixa não contenha o "Disclose post content" nem o "Content check lite" (nunca a chave vizinha), marca-a com
 * `data-naper-chave="ia"` (para o Playwright clicar) e devolve o estado. Sem nenhum nome de fora (🪤 do #16: o Playwright manda só o texto da função).
 * `doc` é para o DOM falso do teste.
 */
export function marcarChaveDoAvisoIA(doc) {
  const d = doc || document;
  const seletor = '[role=switch], input[type=checkbox]';
  const outras = /Disclose post content|Divulgar conte[uú]do|Content check lite|Verifica[cç][aã]o de conte[uú]do|Content disclosure and ads settings/i;
  for (const n of [...d.querySelectorAll('[data-naper-chave]')]) n.removeAttribute('data-naper-chave');
  // O rótulo é o texto INTEIRO do elemento, e nunca o da legenda: ela vem antes das opções e pode falar de "conteúdo gerado por IA" (01/01/2027).
  const naLegenda = (n) => { for (let x = n; x; x = x.parentElement) { const e = x.getAttribute?.('contenteditable'); if (e !== null && e !== undefined && e !== 'false') return true; } return false; };
  const el = [...d.querySelectorAll('body *')].find((n) => n.childElementCount === 0 && /^\s*(AI-generated content|Conte[uú]do gerado por IA)\s*$/i.test(n.textContent || '') && !naLegenda(n));
  if (!el) return { achou: false, motivo: 'sem texto' };
  let caixa = el.parentElement;
  for (let i = 0; i < 6 && caixa && caixa.querySelectorAll(seletor).length === 0; i++) caixa = caixa.parentElement;
  if (!caixa || caixa.querySelectorAll(seletor).length === 0) return { achou: false, motivo: 'sem chave' };
  const chaves = [...caixa.querySelectorAll(seletor)];
  if (chaves.length !== 1 || outras.test(caixa.textContent || '')) return { achou: false, motivo: 'ambígua' };
  const s = chaves[0];
  s.setAttribute('data-naper-chave', 'ia');
  return { achou: true, estado: s.getAttribute('aria-checked') ?? (s.checked === true ? 'true' : s.checked === false ? 'false' : '?') };
}
