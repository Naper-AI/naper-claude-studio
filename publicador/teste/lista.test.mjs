// O estado real na lista de posts (05/12/2026). Sem Chrome nem rede.
//   node --test publicador/teste/lista.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';

import { estadoNaLista, lerLinhaDoPost, resultadoDaLista } from '../lista.mjs';

// As linhas como a 7b as leu na lista do Studio do p22, em 05/12/2026 (sem a legenda).
const AGENDADO = 'Dec 5, 8:00 AM (GMT-3) Sao Paulo 0 views';
const PUBLICADO = 'Dec 4, 2:00 PM 81 views';

test('o estado na linha: o fuso "(GMT-3)" = agendado (mesmo com "0 views"); sem o fuso e com views = publicado; o resto não é lido', () => {
  assert.equal(estadoNaLista(AGENDADO), 'agendado');
  assert.equal(estadoNaLista(PUBLICADO), 'publicado');
  assert.equal(estadoNaLista('Dec 5, 8:00 AM (GMT−03:00) 0 views'), 'agendado');
  assert.equal(estadoNaLista('5 de dez., 14:00 1,2 mil visualizações'), 'publicado');
  assert.equal(estadoNaLista('Dec 4, 2:00 PM 1.2K views'), 'publicado');
  assert.equal(estadoNaLista('Processing'), null);
  assert.equal(estadoNaLista(''), null);
  assert.equal(estadoNaLista(null), null);
});

test('o resultado começa pelo estado REAL quando lido: o operário decide agendado × publicado por "agendado"/"postado" no começo', () => {
  assert.match(resultadoDaLista({ agendar: true, estado: 'agendado' }), /^agendado: /);
  assert.match(resultadoDaLista({ agendar: false, estado: 'publicado' }), /^postado: /);
  // Um agendamento que saiu na hora vira "postado" (o registro deixa de ser só a intenção), com o aviso.
  assert.equal(resultadoDaLista({ agendar: true, estado: 'publicado' }), 'postado: apareceu na lista de posts já publicado, não agendado');
  assert.match(resultadoDaLista({ agendar: false, estado: 'agendado' }), /^agendado: .*não publicado na hora/);
  // Sem ler o estado, a intenção, como antes, e o aviso de que não leu.
  assert.equal(resultadoDaLista({ agendar: true, estado: null }), 'agendado: apareceu na lista de posts (o estado não foi lido na lista)');
  assert.equal(resultadoDaLista({ agendar: false, estado: null }), 'postado: apareceu na lista de posts (o estado não foi lido na lista)');
});

/** Uma lista falsa: cada linha é uma caixa com a legenda (e a duração do vídeo) numa célula e a data/views em outra. */
function listaFalsa(linhas) {
  const no = (texto, filhos = []) => {
    const n = { textContent: texto, parentElement: null, filhos };
    for (const f of filhos) f.parentElement = n;
    return n;
  };
  const caixas = linhas.map(([legenda, info]) => no(`${legenda} 00:15 ${info}`, [no(`${legenda} 00:15`, [no(legenda), no('00:15')]), no(info)]));
  const tabela = no(caixas.map((c) => c.textContent).join(' '), caixas);
  const corpo = no(tabela.textContent, [tabela]);
  const todos = []; const andar = (x) => { for (const f of x.filhos) { todos.push(f); andar(f); } }; andar(corpo);
  return { querySelectorAll: (sel) => { if (sel !== 'body *') throw new Error(`seletor não previsto: ${sel}`); return todos; } };
}

test('a linha do post (num DOM falso): a do próprio post, sem a legenda, nunca a da linha vizinha', () => {
  const doc = listaFalsa([
    ['Baby doll com renda bicolor #moda', AGENDADO],
    ['Mochila de viagem com compartimento para sapatos', PUBLICADO],
  ]);
  assert.equal(lerLinhaDoPost('Mochila de viagem com compartimento para', doc), `00:15 ${PUBLICADO}`);
  assert.equal(lerLinhaDoPost('Baby doll com renda bicolor', doc), `00:15 ${AGENDADO}`);
  assert.equal(estadoNaLista(lerLinhaDoPost('Baby doll com renda bicolor', doc)), 'agendado');
});

test('a linha do post: espaços e quebras de linha da legenda não atrapalham; post ausente = null', () => {
  const doc = listaFalsa([['Organizador de óculos\n  com 6 espaços', 'Dec 5, 10:00 AM (GMT-3) Sao Paulo 0 views']]);
  assert.equal(estadoNaLista(lerLinhaDoPost('Organizador de óculos com 6', doc)), 'agendado');
  assert.equal(lerLinhaDoPost('Outro post que não está na lista', doc), null);
  assert.equal(lerLinhaDoPost('', doc), null);
});

test('uma legenda que fala em "views" não se lê como publicada: a data e as views vêm de fora da legenda', () => {
  const doc = listaFalsa([['Bati 10 views hoje com esse look', 'Dec 6, 9:00 AM (GMT-3) Sao Paulo 0 views']]);
  assert.equal(estadoNaLista(lerLinhaDoPost('Bati 10 views hoje com esse look', doc)), 'agendado');
});

test('a leitura da linha sobrevive à serialização do page.evaluate (nenhum nome de fora)', () => {
  const refeita = new Function(`return (${lerLinhaDoPost.toString()})`)();
  assert.equal(estadoNaLista(refeita('Mochila de viagem', listaFalsa([['Mochila de viagem', PUBLICADO]]))), 'publicado');
});
