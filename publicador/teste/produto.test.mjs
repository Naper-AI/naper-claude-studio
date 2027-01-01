// O produto entra no post, ou o post não sai (28/12/2026). Página de mentira, sem Chrome nem rede.
//   node --test publicador/teste/produto.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';

import { nomeDoLink, nomeSimples, porOProduto } from '../produto.mjs';

const T = { add: /^\s*(\+?\s*Add|Adicionar)\s*$/i, cancel: /^\s*(Cancel|Cancelar)\s*$/i };

/**
 * A última janela do "Add link" de mentira: o campo do nome e os botões "Cancel" e "Add". `recusa(nome)` = o TikTok não aceita esse nome, e a janela
 * fica aberta com o aviso; `demora` = quantas leituras depois do clique ela leva a fechar; `naLista` = por quantas leituras a tela ainda é a da lista de
 * produtos (sem "Add", e com o campo da BUSCA no lugar do nome); `pisca` = uma leitura solta, logo depois do clique, que não vê a janela aberta.
 */
function studio({ recusa = () => false, demora = 0, naLista = 0, pisca = false } = {}) {
  const s = { aberta: true, nome: '', cliques: 0, faltam: null, naBusca: '', lista: naLista, piscou: false };
  const passa = () => { if (s.faltam !== null && s.faltam-- <= 0) { s.aberta = false; s.faltam = null; } return s.aberta; };
  const janela = {
    isVisible: async () => passa(),
    innerText: async () => `Add link\nProduct name\n${s.nome}\n${recusa(s.nome) ? 'Special characters are not supported' : ''}\nCancel\nAdd`,
    locator: (sel) => { assert.equal(sel, 'input, textarea'); return { first: () => ({ fill: async (t) => { if (s.lista > 0) s.naBusca = t; else s.nome = t; } }) }; },
    getByRole: (papel, { name }) => ({
      isVisible: async () => {
        if (name.test('Add') && s.lista > 0) { s.lista--; return false; }
        if (pisca && s.cliques === 1 && !s.piscou) { s.piscou = true; return false; }
        return s.aberta && (name.test('Add') || name.test('Cancel'));
      },
      click: async () => { assert.ok(name.test('Add'), 'só o Add é clicado'); if (s.lista > 0) throw new Error('Timeout: não há Add na lista'); s.cliques++; if (!recusa(s.nome)) s.faltam = demora; },
    }),
  };
  const page = { estado: s, locator: (sel) => { assert.equal(sel, '[role=dialog]'); return { last: () => janela }; } };
  return page;
}
const rapido = { esperar: async () => {} };

test('o nome do link perde os símbolos que o TikTok recusa e cabe em 30 letras', () => {
  assert.equal(nomeDoLink('Kit Conjunto Fitness Legging + Short + Top'), 'Kit Conjunto Fitness Legging');
  assert.equal(nomeDoLink('Kit Conjunto Fitness Legging +'), 'Kit Conjunto Fitness Legging');
  assert.equal(nomeDoLink('Bermuda Masculina 100% Algodão'), 'Bermuda Masculina 100 Algodão');
  assert.equal(nomeDoLink('ORIGINAL | Swaddle sem costuras'), 'ORIGINAL Swaddle sem costuras');
  assert.equal(nomeDoLink('Mala de Viagem 20" ou 24" ABS'), 'Mala de Viagem 20 ou 24 ABS');
  for (const nome of ['Kit Shampoo + Condicionador + Máscara', 'a'.repeat(80), 'Calça 100% Linho | Premium "Balão"']) assert.ok(nomeDoLink(nome).length <= 30, nome);
});

test('o nome que já passava não muda: acento, número, hífen, & [ ] / ! : . , \' ( )', () => {
  for (const nome of ['Calça Flare Fitness Canelada C', 'Creme & Loção 2,5 ml', 'Kit [Leve 3] Meias', "Body Carter's bebê", 'Leave-in Hidratante (120ml)', 'Promo: Tênis 38/39!']) assert.equal(nomeDoLink(nome), nome);
});

test('o corte não deixa palavra pela metade quando sobra uma palavra inteira antes', () => {
  assert.equal(nomeDoLink('Secadora Alisadora Profissional Bivolt'), 'Secadora Alisadora');
  assert.equal(nomeDoLink('Superextraordinariamentegrandepalavra'), 'Superextraordinariamentegrandep'.slice(0, 30));
});

test('nome só de símbolo ou vazio vira "Produto": o campo nunca vai vazio', () => {
  for (const nome of ['+++', '🔥🔥', '   ', '', null, undefined]) { assert.equal(nomeDoLink(nome), 'Produto'); assert.equal(nomeSimples(nome), 'Produto'); }
});

test('🔑 a janela fechou: o produto entrou, com um clique só', async () => {
  const page = studio();
  const r = await porOProduto(page, 'Kit Legging + Short', T, rapido);
  assert.deepEqual(r, { ok: true, nome: 'Kit Legging Short' });
  assert.equal(page.estado.cliques, 1);
});

test('a janela que demora a fechar não leva um segundo clique', async () => {
  const page = studio({ demora: 6 });
  const r = await porOProduto(page, 'Kit Legging', T, rapido);
  assert.equal(r.ok, true);
  assert.equal(page.estado.cliques, 1);
});

test('🔑 o TikTok recusa um símbolo que passava: a 2ª vez vai só com letras e números', async () => {
  const page = studio({ recusa: (n) => /[&'-]/.test(n) });
  const r = await porOProduto(page, "Creme & Loção Leave-in", T, rapido);
  assert.deepEqual(r, { ok: true, nome: 'Creme Loção Leave in' });
  assert.equal(page.estado.cliques, 2);
});

test('🔑 a janela não fecha de jeito nenhum: NUNCA diz que entrou, e conta o que o TikTok mostrou', async () => {
  const page = studio({ recusa: () => true });
  const r = await porOProduto(page, 'Kit Legging & Top', T, rapido);
  assert.equal(r.ok, false);
  assert.equal(r.motivo, 'o TikTok não aceitou o nome do link');
  assert.match(r.recusa, /Special characters/);
  assert.equal(page.estado.cliques, 2);
});

test('sem símbolo nenhum e recusado: não repete o mesmo nome à toa, mas espera e clica mais uma vez', async () => {
  let vezes = 0;
  const page = studio({ recusa: () => ++vezes === 1 });
  const r = await porOProduto(page, 'Kit Legging', T, rapido);
  assert.equal(r.ok, true);
  assert.equal(page.estado.cliques, 2);
});

test('🔑 o TikTok lento, ainda na lista de produtos: espera a janela do nome, e nada é escrito na busca', async () => {
  const page = studio({ naLista: 12 });
  const r = await porOProduto(page, 'Kit Legging + Short', T, rapido);
  assert.deepEqual(r, { ok: true, nome: 'Kit Legging Short' });
  assert.equal(page.estado.naBusca, '');
  assert.equal(page.estado.cliques, 1);
});

test('🔑 a janela do nome nunca abre: sem "Add" na tela NÃO é "entrou"', async () => {
  const page = studio({ naLista: Infinity });
  const r = await porOProduto(page, 'Kit Legging', T, rapido);
  assert.deepEqual(r, { ok: false, motivo: 'a janela do nome do link não abriu' });
  assert.equal(page.estado.naBusca, '');
  assert.equal(page.estado.cliques, 0);
});

test('🔑 uma leitura solta que não vê a janela não é "fechou": só vale em duas seguidas', async () => {
  const page = studio({ recusa: () => true, pisca: true });
  const r = await porOProduto(page, 'Kit Legging & Top', T, rapido);
  assert.equal(r.ok, false);
  assert.equal(page.estado.piscou, true);
});
