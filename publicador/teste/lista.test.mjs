// O estado real na lista de posts (05/12/2026). Sem Chrome nem rede.
//   node --test publicador/teste/lista.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';

import { estadoNaLista, lerLinhaDoPost, procurarRolando, resultadoDaLista } from '../lista.mjs';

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

// ── ROLAR A LISTA ATÉ ACHAR (05/12/2026, a conta 359) ────────────────────────────────────────────────────────────────
//
// 🔴 De onde isto veio: os jobs 385 e 386 da conta 359 ESTAVAM agendados no TikTok, no horário certo e sem duplicata — e o
// kit respondeu "voltou para a lista mas ainda não vi o post nela". Com ~50 agendados, a lista do Studio carrega aos poucos
// e mostra primeiro os mais DISTANTES: o post de hoje só aparece depois de rolar (a leitura da 78 precisou de 4 rolagens).

/**
 * A lista do Studio com muitos agendados: os itens chegam `porPagina` a cada rolagem (é a carga preguiçosa) e os mais
 * distantes vêm primeiro — o post de hoje é o ÚLTIMO. `scrollTo` é o que faz a página carregar a leva seguinte.
 */
function listaQueCarregaAosPoucos(legendas, porPagina = 10) {
  let carregados = porPagina;
  const alturaDoItem = 120;
  const janela = {
    rolagens: 0,
    document: {
      body: { get innerText() { return legendas.slice(0, carregados).join('\n'); } },
      documentElement: { get scrollHeight() { return carregados * alturaDoItem; } },
      querySelectorAll: () => [],
    },
    scrollTo() { janela.rolagens += 1; carregados = Math.min(legendas.length, carregados + porPagina); },
  };
  return janela;
}

const CINQUENTA = (ultimo) => [...Array.from({ length: 49 }, (_, i) => `Agendado distante nº ${i + 1} #moda`), ultimo];
const DE_HOJE = 'Baby doll com renda bicolor para o verão';

test('🔑 a lista que carrega aos poucos: ler o texto da página SEM rolar não acha o post de hoje (é o defeito dos jobs 385 e 386)', () => {
  const janela = listaQueCarregaAosPoucos(CINQUENTA(DE_HOJE));
  // Exatamente o que o kit fazia: uma leitura do texto, sem rolar.
  assert.equal(janela.document.body.innerText.includes(DE_HOJE.slice(0, 40)), false);
});

test('🔑 rolando, o post de hoje é achado — e o número de rolagens é relatado', async () => {
  const janela = listaQueCarregaAosPoucos(CINQUENTA(DE_HOJE));
  const r = await procurarRolando({ trecho: DE_HOJE.slice(0, 40), pausaMs: 0, amb: janela });
  assert.equal(r.achou, true);
  // 50 itens em levas de 10: a 1ª leva já está na tela, então 4 rolagens bastam (o que a 78 viu na lista real).
  assert.equal(r.rolagens, 4);
  assert.equal(janela.rolagens, 4);
});

test('o post que NÃO está na lista: rola até o fim e diz que chegou ao fim (nunca "achou" por desistência)', async () => {
  const janela = listaQueCarregaAosPoucos(CINQUENTA('Outro post, de outro dia'));
  const r = await procurarRolando({ trecho: DE_HOJE.slice(0, 40), pausaMs: 0, amb: janela });
  assert.equal(r.achou, false);
  assert.equal(r.fim, true);
  // Chegou ao fim das 5 levas e parou: nunca fica rolando para sempre.
  assert.ok(r.rolagens <= 7, `rolagens=${r.rolagens}`);
});

test('o post já visível não gasta rolagem nenhuma', async () => {
  const janela = listaQueCarregaAosPoucos([DE_HOJE, ...CINQUENTA('Outro')]);
  const r = await procurarRolando({ trecho: DE_HOJE.slice(0, 40), pausaMs: 0, amb: janela });
  assert.deepEqual([r.achou, r.rolagens, janela.rolagens], [true, 0, 0]);
});

test('a lista que rola POR DENTRO (uma caixa com barra própria, não a janela) também é rolada', async () => {
  const legendas = CINQUENTA(DE_HOJE);
  let carregados = 10;
  const caixa = {
    clientHeight: 800,
    get scrollHeight() { return carregados * 120; },
    set scrollTop(_v) { carregados = Math.min(legendas.length, carregados + 10); },
  };
  const janela = {
    document: {
      body: { get innerText() { return legendas.slice(0, carregados).join('\n'); } },
      documentElement: { scrollHeight: 800 }, // a página em si não rola
      querySelectorAll: () => [caixa],
    },
  }; // sem `scrollTo`: só a caixa rola
  const r = await procurarRolando({ trecho: DE_HOJE.slice(0, 40), pausaMs: 0, amb: janela });
  assert.deepEqual([r.achou, r.rolagens], [true, 4]);
});

test('o teto de rolagens segura uma lista infinita (sem travar o post)', async () => {
  let n = 0;
  const janela = {
    document: {
      body: { get innerText() { return `item ${n}`; } }, // sempre texto novo: nunca "achou", nunca "fim"
      documentElement: { get scrollHeight() { return n * 120; } },
      querySelectorAll: () => [],
    },
    scrollTo() { n += 1; },
  };
  const r = await procurarRolando({ trecho: 'post que não existe nesta lista', pausaMs: 0, maxRolagens: 6, amb: janela });
  assert.deepEqual([r.achou, r.rolagens, r.fim], [false, 6, false]);
});

test('o trecho vazio e a janela ausente não lançam (o kit segue para a busca)', async () => {
  assert.equal((await procurarRolando({ trecho: '', amb: listaQueCarregaAosPoucos(['x']) })).achou, false);
  assert.equal((await procurarRolando({ trecho: 'qualquer', amb: null })).achou, false);
  assert.equal((await procurarRolando(undefined)).achou, false);
});

test('a rolagem sobrevive à serialização do page.evaluate (nenhum nome de fora)', async () => {
  const refeita = new Function(`return (${procurarRolando.toString()})`)();
  const janela = listaQueCarregaAosPoucos(CINQUENTA(DE_HOJE));
  assert.equal((await refeita({ trecho: DE_HOJE.slice(0, 40), pausaMs: 0, amb: janela })).achou, true);
});
