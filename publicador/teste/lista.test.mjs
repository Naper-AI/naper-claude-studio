// O estado real na lista de posts (05/12/2026). Sem Chrome nem rede.
//   node --test publicador/teste/lista.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';

import { diaEMes, estadoNaLista, exigenciasDaLinha, horaDaLista, lerLinhaDoPost, procurarRolando, resultadoDaLista } from '../lista.mjs';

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
 * Cada item é uma caixa `"<legenda> 00:15 <data e views>"`, e há um ancestral com todas (o `querySelectorAll` as devolve
 * juntas, como numa página de verdade): a linha escolhida tem de ser a MÍNIMA, nunca o ancestral.
 */
function listaQueCarregaAosPoucos(itens, porPagina = 10) {
  let carregados = porPagina;
  const linhas = () => itens.slice(0, carregados).map(([legenda, info]) => ({ textContent: `${legenda} 00:15 ${info}` }));
  const janela = {
    rolagens: 0,
    document: {
      body: { get innerText() { return linhas().map((n) => n.textContent).join('\n'); } },
      documentElement: { get scrollHeight() { return carregados * 120; } },
      querySelectorAll: (sel) => {
        if (sel !== 'body *') throw new Error(`seletor não previsto: ${sel}`);
        const l = linhas();
        return [{ textContent: l.map((n) => n.textContent).join(' ') }, ...l]; // o ancestral primeiro, como no DOM
      },
    },
    scrollTo() { janela.rolagens += 1; carregados = Math.min(itens.length, carregados + porPagina); },
  };
  return janela;
}

const DE_HOJE = 'Baby doll com renda bicolor para o verão';
const TRECHO = DE_HOJE.slice(0, 40);
const ALVO = { mes: 12, dia: 5, hh: '18', mm: '00' };
const AGENDADO_DO_ALVO = 'Dec 5, 6:00 PM (GMT-3) Sao Paulo 0 views';
const EXIGENCIAS = exigenciasDaLinha({ agendar: true, alvo: ALVO });
/** 49 agendados distantes e, no fim, o post pedido. */
const CINQUENTA = (ultimo) => [
  ...Array.from({ length: 49 }, (_, i) => [`Agendado distante nº ${i + 1} #moda`, `Dec ${9 + (i % 2)}, 9:00 AM (GMT-3) Sao Paulo 0 views`]),
  ultimo,
];

test('🔑 a lista que carrega aos poucos: ler o texto da página SEM rolar não acha o post de hoje (é o defeito dos jobs 385 e 386)', () => {
  const janela = listaQueCarregaAosPoucos(CINQUENTA([DE_HOJE, AGENDADO_DO_ALVO]));
  // Exatamente o que o kit fazia: uma leitura do texto, sem rolar.
  assert.equal(janela.document.body.innerText.includes(TRECHO), false);
});

test('🔑 rolando, o post pedido é achado — com a linha dele, o estado certo e o número de rolagens', async () => {
  const janela = listaQueCarregaAosPoucos(CINQUENTA([DE_HOJE, AGENDADO_DO_ALVO]));
  const r = await procurarRolando({ trecho: TRECHO, ...EXIGENCIAS, pausaMs: 0, amb: janela });
  assert.equal(r.achou, true);
  // 50 itens em levas de 10: a 1ª leva já está na tela, então 4 rolagens bastam (o que a leitura da lista real mostrou).
  assert.deepEqual([r.rolagens, janela.rolagens], [4, 4]);
  // A linha devolvida é a MÍNIMA (a do post), não o ancestral com a lista toda — e o estado sai dela.
  assert.equal(r.linha, `${DE_HOJE} 00:15 ${AGENDADO_DO_ALVO}`);
  assert.equal(estadoNaLista(r.linha), 'agendado');
});

test('🔴 um post VELHO com os mesmos 40 caracteres de legenda NÃO conta: sem o agendado novo, não dá ok', async () => {
  // O risco que a rolagem criou: o mesmo produto, postado semanas antes, 120 itens abaixo.
  const velho = [DE_HOJE + ' (o de novembro)', 'Nov 18, 7:00 PM 2.1K views'];
  const semONovo = listaQueCarregaAosPoucos(CINQUENTA(velho));
  const r1 = await procurarRolando({ trecho: TRECHO, ...EXIGENCIAS, pausaMs: 0, amb: semONovo });
  assert.equal(r1.achou, false);
  assert.equal(r1.linha, null);
  assert.equal(r1.candidatas, 1); // achou a linha do velho, e ela não serve
  assert.equal(r1.fim, true);
  // Com o novo na lista, é o NOVO que vale (e o velho não atrapalha).
  const comONovo = listaQueCarregaAosPoucos([...CINQUENTA(velho), [DE_HOJE, AGENDADO_DO_ALVO]]);
  const r2 = await procurarRolando({ trecho: TRECHO, ...EXIGENCIAS, pausaMs: 0, amb: comONovo });
  assert.deepEqual([r2.achou, estadoNaLista(r2.linha)], [true, 'agendado']);
});

test('🔴 o agendado em OUTRO horário não conta (nem o publicado no horário pedido, sem o fuso)', async () => {
  const outraHora = listaQueCarregaAosPoucos([[DE_HOJE, 'Dec 5, 9:00 PM (GMT-3) Sao Paulo 0 views']]);
  assert.equal((await procurarRolando({ trecho: TRECHO, ...EXIGENCIAS, pausaMs: 0, amb: outraHora })).achou, false);
  const outroDia = listaQueCarregaAosPoucos([[DE_HOJE, 'Dec 6, 6:00 PM (GMT-3) Sao Paulo 0 views']]);
  assert.equal((await procurarRolando({ trecho: TRECHO, ...EXIGENCIAS, pausaMs: 0, amb: outroDia })).achou, false);
  const publicado = listaQueCarregaAosPoucos([[DE_HOJE, 'Dec 5, 6:00 PM 12 views']]);
  assert.equal((await procurarRolando({ trecho: TRECHO, ...EXIGENCIAS, pausaMs: 0, amb: publicado })).achou, false);
});

test('a lista em português, e o zero à frente, contam igual (a comparação é normalizada)', async () => {
  for (const info of ['5 de dez., 18:00 (GMT-3) São Paulo 0 visualizações', 'Dec 05, 6:00 PM (GMT-3) Sao Paulo 0 views']) {
    const janela = listaQueCarregaAosPoucos([[DE_HOJE, info]]);
    assert.equal((await procurarRolando({ trecho: TRECHO, ...EXIGENCIAS, pausaMs: 0, amb: janela })).achou, true, info);
  }
});

test('em "postar agora", vale a linha de HOJE — a do mês passado, não', async () => {
  const hoje = exigenciasDaLinha({ agendar: false, hoje: { mes: 12, dia: 5 } });
  const doDia = listaQueCarregaAosPoucos([[DE_HOJE, 'Dec 5, 2:00 PM 3 views']]);
  assert.equal((await procurarRolando({ trecho: TRECHO, ...hoje, pausaMs: 0, amb: doDia })).achou, true);
  const velho = listaQueCarregaAosPoucos([[DE_HOJE, 'Nov 18, 7:00 PM 2.1K views']]);
  assert.equal((await procurarRolando({ trecho: TRECHO, ...hoje, pausaMs: 0, amb: velho })).achou, false);
});

test('as exigências em si: dia e mês nos dois idiomas, hora em 12 e 24 horas, e o fuso só no agendamento', () => {
  assert.deepEqual(diaEMes({ mes: 12, dia: 5 }), ['Dec 5', 'Dec 05', '5 de dez', '05 de dez']);
  assert.deepEqual(horaDaLista('18', '00'), ['6:00 PM', '18:00']);
  assert.deepEqual(horaDaLista('00', '30'), ['12:30 AM', '00:30']);
  assert.deepEqual(horaDaLista('12', '05'), ['12:05 PM', '12:05']);
  assert.deepEqual(diaEMes({ mes: 13, dia: 5 }), []);
  assert.deepEqual(horaDaLista('24', '00'), []);
  assert.deepEqual(EXIGENCIAS.exigir[2], ['(GMT']);
  assert.deepEqual(exigenciasDaLinha({ agendar: false, hoje: { mes: 1, dia: 9 } }).exigir, [['Jan 9', 'Jan 09', '9 de jan', '09 de jan']]);
  // Sem data nenhuma (não deve acontecer): volta a valer só o trecho, como antes.
  assert.deepEqual(exigenciasDaLinha({ agendar: true }), { exigir: [], proibir: [] });
});

test('o post que NÃO está na lista: rola até o fim e diz que chegou ao fim (nunca "achou" por desistência)', async () => {
  const janela = listaQueCarregaAosPoucos(CINQUENTA(['Outro post, de outro dia', AGENDADO_DO_ALVO]));
  const r = await procurarRolando({ trecho: TRECHO, ...EXIGENCIAS, pausaMs: 0, amb: janela });
  assert.deepEqual([r.achou, r.fim, r.candidatas], [false, true, 0]);
  // Chegou ao fim das 5 levas e parou: nunca fica rolando para sempre.
  assert.ok(r.rolagens <= 7, `rolagens=${r.rolagens}`);
});

test('o post já visível não gasta rolagem nenhuma', async () => {
  const janela = listaQueCarregaAosPoucos([[DE_HOJE, AGENDADO_DO_ALVO], ...CINQUENTA(['Outro', AGENDADO_DO_ALVO])]);
  const r = await procurarRolando({ trecho: TRECHO, ...EXIGENCIAS, pausaMs: 0, amb: janela });
  assert.deepEqual([r.achou, r.rolagens, janela.rolagens], [true, 0, 0]);
});

test('a lista que rola POR DENTRO (uma caixa com barra própria, não a janela) também é rolada', async () => {
  const itens = CINQUENTA([DE_HOJE, AGENDADO_DO_ALVO]);
  let carregados = 10;
  const linhas = () => itens.slice(0, carregados).map(([legenda, info]) => ({ textContent: `${legenda} 00:15 ${info}` }));
  const caixa = {
    clientHeight: 800,
    get scrollHeight() { return carregados * 120; },
    set scrollTop(_v) { carregados = Math.min(itens.length, carregados + 10); },
  };
  const janela = {
    document: {
      body: { get innerText() { return linhas().map((n) => n.textContent).join('\n'); } },
      documentElement: { scrollHeight: 800 }, // a página em si não rola
      querySelectorAll: () => [caixa, ...linhas()],
    },
  }; // sem `scrollTo`: só a caixa rola
  const r = await procurarRolando({ trecho: TRECHO, ...EXIGENCIAS, pausaMs: 0, amb: janela });
  assert.deepEqual([r.achou, r.rolagens], [true, 4]);
});

test('o teto de rolagens segura uma lista infinita (sem travar o post)', async () => {
  let n = 0;
  const janela = {
    document: {
      body: { get innerText() { return `item ${n}`; } },
      documentElement: { get scrollHeight() { return n * 120; } },
      querySelectorAll: () => [{ textContent: `item ${n} Dec 9, 9:00 AM (GMT-3) Sao Paulo` }], // cresce sempre: nunca "fim"
    },
    scrollTo() { n += 1; },
  };
  const r = await procurarRolando({ trecho: TRECHO, ...EXIGENCIAS, pausaMs: 0, maxRolagens: 6, amb: janela });
  assert.deepEqual([r.achou, r.rolagens, r.fim], [false, 6, false]);
});

test('o trecho vazio e a janela ausente não lançam (o kit segue para a busca)', async () => {
  assert.equal((await procurarRolando({ trecho: '', amb: listaQueCarregaAosPoucos([['x', AGENDADO_DO_ALVO]]) })).achou, false);
  assert.equal((await procurarRolando({ trecho: 'qualquer', amb: null })).achou, false);
  assert.equal((await procurarRolando(undefined)).achou, false);
});

test('a rolagem sobrevive à serialização do page.evaluate (nenhum nome de fora)', async () => {
  const refeita = new Function(`return (${procurarRolando.toString()})`)();
  const janela = listaQueCarregaAosPoucos(CINQUENTA([DE_HOJE, AGENDADO_DO_ALVO]));
  assert.equal((await refeita({ trecho: TRECHO, ...EXIGENCIAS, pausaMs: 0, amb: janela })).achou, true);
});
