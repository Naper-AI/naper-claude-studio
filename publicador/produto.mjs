// O produto entra no post, ou o post não sai (28/12/2026).
//
// A última janela do "Add link" pede o nome do link (até 30 letras) e o "Add". O TikTok recusa alguns símbolos nesse nome: "+", "%", "|" e aspas. Recusado, a
// janela NÃO fecha e o produto não entra. O publicador clicava em "Add" e seguia: dizia "produto no carrinho", cada clique seguinte batia na janela aberta (o dia
// do calendário não mudava, e as opções levavam 100 s a mais) e o post saía SEM o produto, com o sinal de certo. Medido em 60 dias: 19 posts.
//
// Agora o nome vai sem esses símbolos, e o "Add" só vale quando a janela FECHA. Se não fechar, tenta mais uma vez, só com letras e números. Se ainda não fechar,
// quem chama descarta o rascunho e para: a venda não se perde em silêncio.

const esperaPadrao = (ms) => new Promise((r) => setTimeout(r, ms));

/** Quantas letras o TikTok aceita no nome do link. */
export const LETRAS_DO_NOME = 30;
/** O que já passou em posts de verdade: letras, números, espaço, hífen e & [ ] / ! : . , ' ( ). O resto vira espaço. */
const FORA_DO_NOME = /[^\p{L}\p{M}\p{N}\s&[\]/!:.,'’()-]/gu;
const FORA_DO_SIMPLES = /[^\p{L}\p{M}\p{N}\s]/gu;

function limpar(nome, fora) {
  const limpo = String(nome ?? '').normalize('NFC').replace(fora, ' ').replace(/\s+/g, ' ').trim();
  if (!/[\p{L}\p{N}]/u.test(limpo)) return 'Produto';
  if (limpo.length <= LETRAS_DO_NOME) return limpo;
  const corte = limpo.slice(0, LETRAS_DO_NOME);
  const ultimo = corte.lastIndexOf(' ');
  // No meio de uma palavra, volta ao fim da anterior, se sobrar um nome que se entenda.
  return (limpo[LETRAS_DO_NOME] !== ' ' && ultimo >= 10 ? corte.slice(0, ultimo) : corte).trim();
}

/** O nome do link sem os símbolos que o TikTok recusa, em até 30 letras. Pura. */
export const nomeDoLink = (nome) => limpar(nome, FORA_DO_NOME);
/** O mesmo, só com letras e números: a segunda e última tentativa. Pura. */
export const nomeSimples = (nome) => limpar(nome, FORA_DO_SIMPLES);

/**
 * Espera a janela do nome, preenche, clica em "Add" e espera a janela fechar. `{ ok: true, nome }` = o produto entrou, com esse nome.
 * `{ ok: false, motivo }` = a janela do nome não abriu, ou ficou aberta nas duas tentativas (aí `recusa` traz o texto dela, para o registro).
 *
 *  · A JANELA DO NOME É A QUE TEM O "ADD". Com o TikTok lento, a tela ainda é a da lista de produtos: sem "Add", e com o campo da BUSCA no lugar do nome. Nada é
 *    escrito antes de o "Add" aparecer (até `aberturas` × `passoMs`), e a falta dele nunca é lida como "fechou".
 *  · FECHOU só vale em duas leituras seguidas: uma leitura solta que não vê a janela (a tela se redesenhando) não prova que o produto entrou.
 */
export async function porOProduto(page, nome, T, { esperar = esperaPadrao, aberturas = 50, leituras = 20, passoMs = 300 } = {}) {
  const janela = () => page.locator('[role=dialog]').last();
  const aberta = async () => {
    const j = janela();
    return (await j.isVisible().catch(() => false)) && (await j.getByRole('button', { name: T.add }).isVisible().catch(() => false));
  };
  let abriu = await aberta();
  for (let i = 0; i < aberturas && !abriu; i++) { await esperar(passoMs); abriu = await aberta(); }
  if (!abriu) return { ok: false, motivo: 'a janela do nome do link não abriu' };
  let recusa = '';
  for (const tentativa of [nomeDoLink(nome), nomeSimples(nome)]) {
    await janela().locator('input, textarea').first().fill(tentativa); await esperar(400);
    await janela().getByRole('button', { name: T.add }).click({ timeout: 8000 }).catch(() => {});
    for (let i = 0, fechadas = 0; i < leituras; i++) {
      fechadas = (await aberta()) ? 0 : fechadas + 1;
      if (fechadas === 2) return { ok: true, nome: tentativa };
      await esperar(passoMs);
    }
    recusa = (await janela().innerText().catch(() => '')).replace(/\s+/g, ' ').trim().slice(0, 200);
  }
  return { ok: false, motivo: 'o TikTok não aceitou o nome do link', recusa };
}
