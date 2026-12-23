// O estado real na lista de posts (05/12/2026). Sem Chrome nem rede.
//   node --test publicador/teste/lista.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';

import { diaEMes, estadoNaLista, exigenciasDaLinha, horaDaLista, lerLinhaDoPost, medidaDaLista, procurarRolando, resultadoDaLista, somarRolagens } from '../lista.mjs';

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
 * Uma linha como o Studio a gera: cada célula num `div`, então o `textContent` sai COLADO ("…carrinhoDec 5") e só o
 * `innerText` separa as células. Foi isto que a revisão da c3 mostrou no Chrome de verdade (casos 7 e 8).
 */
const noDaLinha = (legenda, info) => ({
  tagName: 'DIV',
  textContent: `00:21${legenda}${info}Everyone00`,
  innerText: `00:21\n${legenda}\n${info}\nEveryone\n0\n0`,
});
/**
 * A lista do Studio com muitos agendados: os itens chegam `porPagina` a cada rolagem (é a carga preguiçosa) e os mais
 * distantes vêm primeiro — o post pedido é o ÚLTIMO. `scrollTo` é o que faz a página carregar a leva seguinte.
 * O `querySelectorAll` devolve o CONTÊINER com todas as linhas e um `<script>`, como numa página de verdade: a linha
 * escolhida tem de ser a do post, nunca o contêiner nem o script.
 */
function listaQueCarregaAosPoucos(itens, porPagina = 10) {
  let carregados = porPagina;
  const linhas = () => itens.slice(0, carregados).map(([legenda, info]) => noDaLinha(legenda, info));
  const janela = {
    rolagens: 0,
    document: {
      body: { get innerText() { return linhas().map((n) => n.innerText).join('\n'); } },
      documentElement: { get scrollHeight() { return carregados * 120; } },
      querySelectorAll: (sel) => {
        if (sel !== 'body *') throw new Error(`seletor não previsto: ${sel}`);
        const l = linhas();
        return [
          // O script da página (o `innerText` de um elemento escondido devolve o código): tem de ser pulado pelo nome da etiqueta.
          { tagName: 'SCRIPT', textContent: `var linhas = ${JSON.stringify(itens)}`, innerText: `var linhas = ${JSON.stringify(itens)}` },
          { tagName: 'DIV', textContent: l.map((n) => n.textContent).join(''), innerText: l.map((n) => n.innerText).join('\n') }, // o contêiner
          ...l,
        ];
      },
    },
    scrollTo() { janela.rolagens += 1; carregados = Math.min(itens.length, carregados + porPagina); },
  };
  return janela;
}

const DE_HOJE = 'Baby doll com renda bicolor para o verão';
const TRECHO = DE_HOJE.slice(0, 40);
const ALVO = { ano: 2026, mes: 12, dia: 5, hh: '18', mm: '00' };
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
  // A linha devolvida é a do POST (lida com separação, pelo `innerText`), não o contêiner com a lista toda — e o estado sai dela.
  assert.equal(r.linha, `00:21 ${DE_HOJE} ${AGENDADO_DO_ALVO} Everyone 0 0`);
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

// Os oito casos que a c3 rodou no Chrome de verdade (05/12/2026), aqui como teste rápido. Os 4, 5, 6, 7 e 8 reprovavam
// o `7b88edc`: os três primeiros por comparar substring sem fronteira, e os dois últimos porque o `textContent` cola as
// células — a linha do post não virava candidata e um CONTÊINER passava por linha.
test('🔴 c3/4: alvo 01/12 10:00 e só existe o MESMO post agendado em 15/12 10:00 → não pode achar ("dec 1" não é "dec 15")', async () => {
  const ag1 = exigenciasDaLinha({ agendar: true, alvo: { mes: 12, dia: 1, hh: '10', mm: '00' } });
  const janela = listaQueCarregaAosPoucos([[DE_HOJE, 'Dec 15, 10:00 AM (GMT-3) Sao Paulo 0 views']]);
  assert.equal((await procurarRolando({ trecho: TRECHO, ...ag1, pausaMs: 0, amb: janela })).achou, false);
});

test('🔴 c3/5: alvo 13:00 (1:00 PM) e só existe o MESMO post às 23:00 (11:00 PM) → não pode achar', async () => {
  const ag13 = exigenciasDaLinha({ agendar: true, alvo: { mes: 12, dia: 7, hh: '13', mm: '00' } });
  const janela = listaQueCarregaAosPoucos([[DE_HOJE, 'Dec 7, 11:00 PM (GMT-3) Sao Paulo 0 views']]);
  assert.equal((await procurarRolando({ trecho: TRECHO, ...ag13, pausaMs: 0, amb: janela })).achou, false);
});

test('🔴 c3/6: postar agora em 01/12 e só existe o MESMO post publicado em 12/12/2025 → não pode achar (o ano explícito recusa)', async () => {
  const agora1 = exigenciasDaLinha({ agendar: false, hoje: { mes: 12, dia: 1 } });
  const janela = listaQueCarregaAosPoucos([[DE_HOJE, 'Dec 12, 2025, 9:00 AM 3K views']]);
  assert.equal((await procurarRolando({ trecho: TRECHO, ...agora1, pausaMs: 0, amb: janela })).achou, false);
});

test('🔑 c3/7: postar agora, o post PUBLICADO de hoje entre agendados → acha a linha DELE (as células vêm coladas no textContent)', async () => {
  const agora5 = exigenciasDaLinha({ agendar: false, hoje: { mes: 12, dia: 5 } });
  const janela = listaQueCarregaAosPoucos([
    ...Array.from({ length: 8 }, (_, i) => [`Agendado nº ${i + 1} #moda`, 'Dec 6, 10:00 AM (GMT-3) Sao Paulo 0 views']),
    [DE_HOJE, 'Dec 5, 1:00 AM 7 views'],
    ['Outro de ontem', 'Dec 4, 2:00 PM 81 views'],
  ]);
  const r = await procurarRolando({ trecho: TRECHO, ...agora5, pausaMs: 0, amb: janela });
  assert.equal(r.achou, true);
  assert.match(r.linha, /Dec 5, 1:00 AM/);
  assert.equal(estadoNaLista(r.linha), 'publicado');
  assert.ok(r.linha.length < 200, `a linha devolvida tem de ser a do post, não um contêiner (tam=${r.linha.length})`);
});

test('🔴 c3/8: o agendado novo AUSENTE, o velho com a mesma legenda e OUTRO post no mesmo dia e hora → não pode achar', async () => {
  const janela = listaQueCarregaAosPoucos([
    ['Outro produto, outra legenda #moda', 'Dec 5, 6:00 PM (GMT-3) Sao Paulo 0 views'], // o dia e a hora do alvo, legenda diferente
    ...Array.from({ length: 4 }, (_, i) => [`Agendado nº ${i + 1} #moda`, 'Dec 9, 10:00 AM (GMT-3) Sao Paulo 0 views']),
    [DE_HOJE, 'Nov 20, 3:28 PM 1.2K views'], // o velho, com a mesma legenda
  ]);
  const r = await procurarRolando({ trecho: TRECHO, ...EXIGENCIAS, pausaMs: 0, amb: janela });
  assert.equal(r.achou, false);
  assert.equal(r.linha, null);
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

test('as exigências em si: a data E a hora juntas (nos dois idiomas), o fuso só no agendamento', () => {
  assert.deepEqual(diaEMes({ mes: 12, dia: 5 }), ['Dec 5', 'Dec 05', '5 de dez', '05 de dez']);
  assert.deepEqual(horaDaLista('18', '00'), ['6:00 PM', '18:00']);
  assert.deepEqual(horaDaLista('00', '30'), ['12:30 AM', '00:30']);
  assert.deepEqual(horaDaLista('12', '05'), ['12:05 PM', '12:05']);
  assert.deepEqual(diaEMes({ mes: 13, dia: 5 }), []);
  assert.deepEqual(horaDaLista('24', '00'), []);
  // A data, a hora e o FUSO vão juntos: a duração da capa não passa por horário, e a hora de 24 h não casa com o começo da de 12 h.
  assert.ok(EXIGENCIAS.exigir[0].includes('Dec 5 6:00 PM (GMT'), JSON.stringify(EXIGENCIAS.exigir[0]));
  assert.ok(EXIGENCIAS.exigir[0].includes('5 de dez 18:00 (GMT'), JSON.stringify(EXIGENCIAS.exigir[0]));
  // 4 formas de data × 2 de hora, cada uma com e sem o ano no meio (a data de outro ano traz o ano), e em português com "de" antes do ano.
  assert.equal(EXIGENCIAS.exigir[0].length, 24);
  assert.ok(EXIGENCIAS.exigir[0].includes('5 de dez de 2026 18:00 (GMT'), JSON.stringify(EXIGENCIAS.exigir[0]));
  assert.ok(EXIGENCIAS.exigir[0].includes('Dec 5, 2026 6:00 PM (GMT'), JSON.stringify(EXIGENCIAS.exigir[0]));
  assert.equal(EXIGENCIAS.ano, 2026);
  assert.deepEqual(EXIGENCIAS.exigir[1], ['(GMT']);
  assert.deepEqual(exigenciasDaLinha({ agendar: false, hoje: { mes: 1, dia: 9 } }).exigir, [['Jan 9', 'Jan 09', '9 de jan', '09 de jan']]);
  // Sem data nenhuma (não deve acontecer): volta a valer só o trecho, como antes.
  assert.deepEqual(exigenciasDaLinha({ agendar: true }), { exigir: [], proibir: [] });
  assert.deepEqual(exigenciasDaLinha({ agendar: true, alvo: { mes: 13, dia: 5, hh: '10', mm: '00' } }), { exigir: [], proibir: [] });
});

// Os casos 9, 10 e 11 da segunda rodada da c3: falsos negativos conservadores (o post virava "a conferir" em vez de ser achado).
test('🔑 c3/9: a legenda em vários `span` não enche as vagas das candidatas (uma por texto)', async () => {
  const itens = CINQUENTA([DE_HOJE, AGENDADO_DO_ALVO]);
  let carregados = 10;
  const linhas = () => itens.slice(0, carregados).map(([legenda, info]) => noDaLinha(legenda, info));
  const janela = {
    document: {
      body: { get innerText() { return linhas().map((n) => n.innerText).join('\n'); } },
      documentElement: { get scrollHeight() { return carregados * 120; } },
      querySelectorAll: () => {
        const l = linhas();
        // Cada linha vem com 6 embrulhos que repetem SÓ a legenda (os `span` do React) — todos menores que a linha.
        return l.flatMap((n) => [
          ...Array.from({ length: 6 }, () => ({ tagName: 'SPAN', textContent: n.textContent.slice(5, 60), innerText: n.innerText.split('\n')[1] })),
          n,
        ]);
      },
    },
    scrollTo() { carregados = Math.min(itens.length, carregados + 10); },
  };
  const r = await procurarRolando({ trecho: TRECHO, legenda: DE_HOJE, ...EXIGENCIAS, pausaMs: 0, amb: janela });
  assert.equal(r.achou, true);
  assert.match(r.linha, /Dec 5, 6:00 PM/);
});

test('🔑 c3/10 e 11: legenda com ano ("verão 2026") ou com data ("até 10 de dez") não derruba a linha', async () => {
  for (const legenda of ['Baby doll com renda bicolor do verão 2026 em promoção', 'Baby doll com renda bicolor, só até 10 de dez, corre!']) {
    const janela = listaQueCarregaAosPoucos([[legenda, AGENDADO_DO_ALVO]]);
    const r = await procurarRolando({ trecho: legenda.slice(0, 40), legenda, ...EXIGENCIAS, pausaMs: 0, amb: janela });
    assert.equal(r.achou, true, legenda);
    assert.equal(estadoNaLista(r.linha), 'agendado');
  }
});

test('🔑 c3/c: a duração da capa ("10:00") não passa por horário do post', async () => {
  const ag10 = exigenciasDaLinha({ agendar: true, alvo: { mes: 12, dia: 5, hh: '10', mm: '00' } });
  // A capa dura 10:00 e o post está agendado para as 21:00 do dia pedido: a data existe, a hora não — não pode achar.
  const janela = listaQueCarregaAosPoucos([[DE_HOJE, 'Dec 5, 9:00 PM (GMT-3) Sao Paulo 0 views']]);
  janela.document.querySelectorAll = () => [{ tagName: 'DIV', textContent: `10:00${DE_HOJE}Dec 5, 9:00 PM (GMT-3) Sao Paulo`, innerText: `10:00\n${DE_HOJE}\nDec 5, 9:00 PM (GMT-3) Sao Paulo` }];
  assert.equal((await procurarRolando({ trecho: TRECHO, legenda: DE_HOJE, ...ag10, pausaMs: 0, amb: janela })).achou, false);
});

test('🔴 c3/12: alvo às 10:00 (AM) e só existe o MESMO post às 22:00 (10:00 PM) → NÃO pode achar', async () => {
  // O furo: a forma de 24 h ("10 00") casava, por palavra inteira, com o começo da de 12 h ("10 00 pm"). Valia para 10:xx, 11:xx e 12:xx —
  // e era um falso POSITIVO: o post das 22:00 confirmava o das 10:00, e o das 10:00 se perdia em silêncio.
  const ag10 = exigenciasDaLinha({ agendar: true, alvo: { mes: 12, dia: 7, hh: '10', mm: '00' } });
  const das22 = listaQueCarregaAosPoucos([[DE_HOJE, 'Dec 7, 10:00 PM (GMT-3) Sao Paulo 0 views']]);
  assert.equal((await procurarRolando({ trecho: TRECHO, legenda: DE_HOJE, ...ag10, pausaMs: 0, amb: das22 })).achou, false);
  // E o das 10:00 (AM), esse sim, é achado.
  const das10 = listaQueCarregaAosPoucos([[DE_HOJE, 'Dec 7, 10:00 AM (GMT-3) Sao Paulo 0 views']]);
  assert.equal((await procurarRolando({ trecho: TRECHO, legenda: DE_HOJE, ...ag10, pausaMs: 0, amb: das10 })).achou, true);
  // A lista em 24 h (português) também: o alvo das 10:00 não casa com as 22:00.
  const pt22 = listaQueCarregaAosPoucos([[DE_HOJE, '7 de dez., 22:00 (GMT-3) São Paulo 0 visualizações']]);
  assert.equal((await procurarRolando({ trecho: TRECHO, legenda: DE_HOJE, ...ag10, pausaMs: 0, amb: pt22 })).achou, false);
  const pt10 = listaQueCarregaAosPoucos([[DE_HOJE, '7 de dez., 10:00 (GMT-3) São Paulo 0 visualizações']]);
  assert.equal((await procurarRolando({ trecho: TRECHO, legenda: DE_HOJE, ...ag10, pausaMs: 0, amb: pt10 })).achou, true);
});

test('🔴 c3/12b: alvo 11:30 AM e só existe às 11:30 PM → não acha; e o meio-dia não casa com "12:00 AM"', async () => {
  const ag1130 = exigenciasDaLinha({ agendar: true, alvo: { mes: 12, dia: 7, hh: '11', mm: '30' } });
  const pm = listaQueCarregaAosPoucos([[DE_HOJE, 'Dec 7, 11:30 PM (GMT-3) Sao Paulo 0 views']]);
  assert.equal((await procurarRolando({ trecho: TRECHO, legenda: DE_HOJE, ...ag1130, pausaMs: 0, amb: pm })).achou, false);
  const ag12 = exigenciasDaLinha({ agendar: true, alvo: { mes: 12, dia: 7, hh: '12', mm: '00' } });
  const meiaNoite = listaQueCarregaAosPoucos([[DE_HOJE, 'Dec 7, 12:00 AM (GMT-3) Sao Paulo 0 views']]);
  assert.equal((await procurarRolando({ trecho: TRECHO, legenda: DE_HOJE, ...ag12, pausaMs: 0, amb: meiaNoite })).achou, false);
  const meioDia = listaQueCarregaAosPoucos([[DE_HOJE, 'Dec 7, 12:00 PM (GMT-3) Sao Paulo 0 views']]);
  assert.equal((await procurarRolando({ trecho: TRECHO, legenda: DE_HOJE, ...ag12, pausaMs: 0, amb: meioDia })).achou, true);
});

test('🔑 c3/15: o agendado de janeiro de 2027 (a lista escreve o ano) é achado — e o de outro ano, não', async () => {
  // Com o horizonte de 10 dias do TikTok, a partir de ~22/12 todo agendado de janeiro cai na forma com ano.
  const ag2027 = exigenciasDaLinha({ agendar: true, alvo: { ano: 2027, mes: 1, dia: 3, hh: '10', mm: '00' } });
  const comAno = listaQueCarregaAosPoucos([[DE_HOJE, 'Jan 3, 2027, 10:00 AM (GMT-3) Sao Paulo 0 views']]);
  assert.equal((await procurarRolando({ trecho: TRECHO, legenda: DE_HOJE, ...ag2027, pausaMs: 0, amb: comAno })).achou, true);
  // E se o Studio NÃO escrever o ano nas datas futuras, a forma sem ano continua valendo.
  const semAno = listaQueCarregaAosPoucos([[DE_HOJE, 'Jan 3, 10:00 AM (GMT-3) Sao Paulo 0 views']]);
  assert.equal((await procurarRolando({ trecho: TRECHO, legenda: DE_HOJE, ...ag2027, pausaMs: 0, amb: semAno })).achou, true);
  // O ano ERRADO segue recusado: o mesmo dia e hora, em 2028.
  const outroAno = listaQueCarregaAosPoucos([[DE_HOJE, 'Jan 3, 2028, 10:00 AM (GMT-3) Sao Paulo 0 views']]);
  assert.equal((await procurarRolando({ trecho: TRECHO, legenda: DE_HOJE, ...ag2027, pausaMs: 0, amb: outroAno })).achou, false);
  // E em português.
  const pt = listaQueCarregaAosPoucos([[DE_HOJE, '3 de jan., 2027, 10:00 (GMT-3) São Paulo 0 visualizações']]);
  assert.equal((await procurarRolando({ trecho: TRECHO, legenda: DE_HOJE, ...ag2027, pausaMs: 0, amb: pt })).achou, true);
});

/**
 * A LISTA VIRTUALIZADA do TikTok Studio (05/12/2026, os jobs 390 e 391 da conta 359). A caixa tem a altura de todas as linhas
 * (~10.000 px), mas só umas 10 ficam MONTADAS no DOM por vez, pela posição da rolagem — o resto é reciclado. Foi o que o
 * `datas` provou: 8 e 11 depois de 25 rolagens, numa conta com ~50 agendados.
 * O `scrollTop` é limitado como num navegador de verdade (nunca passa de `scrollHeight - clientHeight`).
 */
function listaVirtualizada(itens, { visiveis = 10, alturaItem = 120 } = {}) {
  const altura = visiveis * 59; // ~590 px visíveis, o que a c3 mediu na tela do pod
  let posicao = 0;
  const montadas = () => {
    const primeiro = Math.floor(posicao / alturaItem);
    return itens.slice(primeiro, primeiro + visiveis).map(([legenda, info]) => noDaLinha(legenda, info));
  };
  const caixa = {
    tagName: 'DIV',
    clientHeight: altura,
    textContent: '',
    get scrollHeight() { return itens.length * alturaItem; },
    get scrollTop() { return posicao; },
    set scrollTop(v) { posicao = Math.max(0, Math.min(Number(v) || 0, itens.length * alturaItem - altura)); },
  };
  return {
    passos: () => Math.round(posicao / altura),
    /** A caixa chegou ao fundo (o navegador limita o `scrollTop` a `scrollHeight - clientHeight`). */
    noFundo: () => posicao >= itens.length * alturaItem - altura,
    document: {
      body: { get innerText() { return montadas().map((n) => n.innerText).join('\n'); } },
      documentElement: { scrollHeight: 800 }, // a página em si não rola: só a caixa
      querySelectorAll: () => [caixa, ...montadas()],
    },
  };
}

/** 50 agendados; o post pedido está no MEIO (o 25º), que é onde o agendado de 08–09/12 cai. */
const CINQUENTA_COM_O_ALVO_NO_MEIO = () => {
  const itens = Array.from({ length: 50 }, (_, i) => [`Agendado distante nº ${i + 1} #moda`, `Dec ${8 + (i % 2)}, 9:00 AM (GMT-3) Sao Paulo 0 views`]);
  itens[25] = [DE_HOJE, AGENDADO_DO_ALVO];
  return itens;
};

test('🔴 c3/390: a lista VIRTUALIZADA com o alvo no MEIO — saltar para o fim nunca o monta; rolando aos poucos, acha', async () => {
  const janela = listaVirtualizada(CINQUENTA_COM_O_ALVO_NO_MEIO());
  const r = await procurarRolando({ trecho: TRECHO, legenda: DE_HOJE, ...EXIGENCIAS, pausaMs: 0, amb: janela });
  assert.equal(r.achou, true, `não achou: rolagens=${r.rolagens} datas=${r.datas}`);
  assert.match(r.linha, /Dec 5, 6:00 PM/);
  // O passo é menor que a altura visível, então a janela de linhas ANDA: a rolagem não pode ter pulado o meio.
  assert.ok(r.rolagens >= 3 && r.rolagens <= 25, `rolagens=${r.rolagens}`);
});

test('🔑 na lista virtualizada, `datas` mostra a janela montada (não zero) e o post ausente chega ao FIM', async () => {
  // Sem o alvo: tem de rolar a lista inteira e dizer que chegou ao fim — com o salto ao fim, "o texto não cresceu" parava antes.
  const semOAlvo = Array.from({ length: 50 }, (_, i) => [`Agendado distante nº ${i + 1} #moda`, 'Dec 9, 9:00 AM (GMT-3) Sao Paulo 0 views']);
  const janela = listaVirtualizada(semOAlvo);
  const r = await procurarRolando({ trecho: TRECHO, legenda: DE_HOJE, ...EXIGENCIAS, pausaMs: 0, maxRolagens: 40, amb: janela });
  assert.deepEqual([r.achou, r.fim], [false, true]);
  assert.ok(r.datas >= 8, `datas=${r.datas} (a janela montada tem ~10 linhas)`);
  // Chegou ao FUNDO da caixa (6.000 px de altura, 590 visíveis, passos de ~470 px): a lista inteira passou pelo DOM.
  assert.equal(janela.noFundo(), true, `parou em ${janela.passos()} passos, sem chegar ao fundo`);
});

test('🔑 c3/V4: na lista virtualizada, `candidatas` conta a linha que a régua VIU e RECUSOU, mesmo que a janela dela já tenha saído', async () => {
  // Sem este ajuste (a revisão da c3), a conta era só da última janela montada: o sinal "a régua recusou o que viu" sumia.
  const itens = Array.from({ length: 50 }, (_, i) => [`Agendado distante nº ${i + 1} #moda`, `Dec ${8 + (i % 2)}, 9:00 AM (GMT-3) Sao Paulo 0 views`]);
  itens[12] = [DE_HOJE, 'Nov 20, 3:28 PM 1.2K views']; // o post VELHO com a mesma legenda, no meio
  const janela = listaVirtualizada(itens);
  const r = await procurarRolando({ trecho: TRECHO, legenda: DE_HOJE, ...EXIGENCIAS, pausaMs: 0, maxRolagens: 40, amb: janela });
  assert.equal(r.achou, false);
  assert.equal(r.candidatas, 1, 'a linha do velho foi vista e recusada: tem de aparecer na conta');
  assert.equal(r.fim, true);
});

test('🔑 c3/406: a lista que não renderizou nada devolve `datas: 0` (é o que separa "não carregou" de "o post não está lá")', async () => {
  // O job 406 da conta 359: 25 rolagens, 0 candidatas, e o texto da página sem uma data — a lista do Studio não trouxe
  // linha nenhuma. A busca do operário achou o post 90 s depois. Sem este número, descobrir isso exigia entrar na máquina.
  const vazia = {
    document: {
      body: { innerText: 'TikTok Studio · Posts\nAll posts\nDate\nViews\nComments' },
      documentElement: { scrollHeight: 800 },
      querySelectorAll: () => [{ tagName: 'DIV', textContent: 'All posts Date Views', innerText: 'All posts\nDate\nViews' }],
    },
    scrollTo() {},
  };
  const r = await procurarRolando({ trecho: TRECHO, legenda: DE_HOJE, ...EXIGENCIAS, pausaMs: 0, maxRolagens: 3, amb: vazia });
  assert.deepEqual([r.achou, r.candidatas, r.datas], [false, 0, 0]);

  // Com a lista carregada e o post lá, a medida conta o que viu.
  const cheia = listaQueCarregaAosPoucos(CINQUENTA([DE_HOJE, AGENDADO_DO_ALVO]));
  const ok = await procurarRolando({ trecho: TRECHO, legenda: DE_HOJE, ...EXIGENCIAS, pausaMs: 0, amb: cheia });
  assert.equal(ok.achou, true);
  assert.equal(ok.candidatas, 1);
  assert.ok(ok.datas >= 50, `datas=${ok.datas}`);
});

test('🔑 a medida que fica no resultado é a da LISTA: a página filtrada da busca não apaga o `datas: 0` do 406', () => {
  // Sem isto (a revisão da c3), a última chamada era a da BUSCA e o sinal "a lista não trouxe linha nenhuma" sumia.
  const daLista = medidaDaLista({}, { candidatas: 0, datas: 0 }, false);
  assert.deepEqual(daLista, { candidatas: 0, datas: 0 });
  assert.deepEqual(medidaDaLista(daLista, { candidatas: 1, datas: 3 }, true), { candidatas: 0, datas: 0 });
  // Entre leituras da LISTA vale o maior: a pergunta é se ela chegou a renderizar alguma vez.
  assert.deepEqual(medidaDaLista(daLista, { candidatas: 2, datas: 50 }, false), { candidatas: 2, datas: 50 });
  assert.deepEqual(medidaDaLista({ candidatas: 2, datas: 50 }, { candidatas: 0, datas: 0 }, false), { candidatas: 2, datas: 50 });
  // Sem resposta do navegador, o que já havia fica.
  assert.deepEqual(medidaDaLista({ candidatas: 1, datas: 9 }, null, false), { candidatas: 1, datas: 9 });
});

test('🔑 as `rolagens` são as da LISTA: a busca rola 2 por consulta e não entra na conta', () => {
  // 🪤 O defeito (06/12/2026): somando tudo, um post ACHADO PELA BUSCA chegava ao banco com "4 rolagens" sem a lista ter
  // sido rolada nenhuma vez — e é por esse número que se lê se a lista carregou (`datas: 0` com rolagens = não carregou).
  const semRolar = somarRolagens({}, { rolagens: 0, achou: false }, false);
  assert.equal(semRolar, 0);
  // As duas consultas da busca, achando ou não: a conta não mexe.
  let r = semRolar;
  for (const q of [1, 2]) r = somarRolagens({ rolagens: r }, { rolagens: 2, achou: q === 2 }, true);
  assert.equal(r, 0);
  // A rolagem da LISTA soma, e as leituras da lista se acumulam (a 1ª curta + a rolada, nas 3 rodadas).
  assert.equal(somarRolagens({ rolagens: 0 }, { rolagens: 25 }, false), 25);
  assert.equal(somarRolagens({ rolagens: 25 }, { rolagens: 7 }, false), 32);
  // Sem resposta do navegador, o que já havia fica.
  assert.equal(somarRolagens({ rolagens: 4 }, null, false), 4);
  assert.equal(somarRolagens(null, null, false), 0);
});

test('o estado da linha publicada sai sem a palavra "views" (a lista põe o número e o cabeçalho diz a coluna)', () => {
  assert.equal(estadoNaLista('Dec 4, 2:00 PM 81'), 'publicado');
  assert.equal(estadoNaLista('4 de dez., 14:00 81'), 'publicado');
  assert.equal(estadoNaLista('Dec 5, 8:00 AM (GMT-3) Sao Paulo 0'), 'agendado');
  assert.equal(estadoNaLista('Processing'), null);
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
