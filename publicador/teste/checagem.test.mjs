// A checagem do TikTok com prazo, e o vídeo grande (02/12/2026). Sem Chrome nem rede.
//   node --test publicador/teste/checagem.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';

import { CHECAGEM_PULADA, MARGEM_DO_PRAZO_MS, PAROU_CHECAGEM_DEMOROU, SEM_ESPERAR_A_CHECAGEM, chaveLigada, comRotulosDoDialogo, comSondaDasChaves, decisaoNoDialogo, desfechoDaChecagem, duracaoDaEspera, erroDaChecagem, esperaAChecagem, fimDoPrazo, marcarChaveDaChecagem, passoDaChave, sondarChaves, textoDaChave } from '../checagem.mjs';
import { OPCOES_DO_CDP, conectar } from '../comum.mjs';

const MIN = 60_000;

test('sem prazo (o kit rodando sozinho): cada espera da checagem dura os 14 min de sempre', () => {
  assert.equal(duracaoDaEspera({ agora: 0, fim: null }), 14 * MIN);
});

test('com prazo: a espera é cortada para sobrar a margem de descartar e responder antes do fim', () => {
  // Jobs 150 e 197 (01–02/12): a 2ª espera de 14 min começava aos ~15 min e o operário matava o kit aos 25.
  const fim = 25 * MIN;
  assert.equal(duracaoDaEspera({ agora: 2 * MIN, fim }), 14 * MIN);
  assert.equal(duracaoDaEspera({ agora: 16 * MIN, fim }), fim - MARGEM_DO_PRAZO_MS - 16 * MIN);
  assert.ok(duracaoDaEspera({ agora: fim - MARGEM_DO_PRAZO_MS, fim }) <= 0, 'sem tempo: nenhuma espera nova');
});

test('o prazo vem do operário por NAPER_FIM_EM (hora em ms); valor ausente ou estranho = sem prazo', () => {
  assert.equal(fimDoPrazo({ NAPER_FIM_EM: '1764700000000' }), 1764700000000);
  assert.equal(fimDoPrazo({}), null);
  assert.equal(fimDoPrazo({ NAPER_FIM_EM: 'amanhã' }), null);
  assert.equal(fimDoPrazo({ NAPER_FIM_EM: '0' }), null);
});

test('a checagem que nunca terminou, sem o clique final: falha CERTA (nada foi postado), nunca "conferir antes de repetir"', () => {
  assert.equal(desfechoDaChecagem({ concluido: true, clicou: true }), 'ok');
  assert.equal(desfechoDaChecagem({ concluido: false, clicou: false }), 'demorou');
  // Clicou e o TikTok não levou à lista: aí sim pode ter saído.
  assert.equal(desfechoDaChecagem({ concluido: false, clicou: true }), 'nao-confirmado');
  // O operário filtra pelo começo da frase (a rotina que avisa no Discord também) e pelo "nada foi postado".
  assert.match(PAROU_CHECAGEM_DEMOROU, /^a checagem do TikTok não terminou a tempo\b/);
  assert.match(PAROU_CHECAGEM_DEMOROU, /nada foi postado/);
});

test('vídeo acima de 50 MB: o kit diz ao Playwright que o Chrome está na mesma máquina (isLocal)', async () => {
  // Jobs 148 e 156 (01/12): "Cannot transfer files larger than 50Mb to a browser not co-located with the server".
  // Com isLocal o Chrome lê o arquivo do disco; sem ele o Playwright copia o vídeo para dentro do Chrome e recusa acima de 50 MB.
  assert.equal(OPCOES_DO_CDP.isLocal, true);
  let pedido = null;
  const chromium = { connectOverCDP: async (url, opcoes) => { pedido = { url, opcoes }; return { contexts: () => ['ctx'] }; } };
  const r = await conectar(9333, { chromium, estaRodando: async () => true });
  assert.equal(r.ctx, 'ctx');
  assert.equal(pedido.url, 'http://127.0.0.1:9333');
  assert.deepEqual(pedido.opcoes, OPCOES_DO_CDP);
});

// SEM A CHECAGEM (04/12/2026, T-45): a creator autoriza publicar sem esperar a checagem do TikTok (a do limite diário batido).
// O padrão é o de sempre — esperar: só o `semChecagem: true` (booleano) do post.json pula a espera; texto, número ou ausente, não.
test('o padrão é esperar a checagem: só semChecagem === true no post.json pula a espera', () => {
  assert.equal(esperaAChecagem({}), true);
  assert.equal(esperaAChecagem({ semChecagem: false }), true);
  assert.equal(esperaAChecagem({ semChecagem: 'true' }), true);
  assert.equal(esperaAChecagem({ semChecagem: 1 }), true);
  assert.equal(esperaAChecagem(null), true);
  assert.equal(esperaAChecagem({ semChecagem: true }), false);
  // O texto da etapa pulada não pode parecer "checagem em andamento" nem "limite diário" para o operário e o servidor.
  assert.doesNotMatch(CHECAGEM_PULADA, /Checking in progress|Verificação em andamento|Verificando|check limit|limite di[aá]rio|try again tomorrow/i);
});

// O DIÁLOGO "Continue to post?" SEM A CHECAGEM (04/12/2026): o rótulo do botão de confirmar nunca foi visto. Sem o botão, o kit VOLTA ao caminho de
// sempre (espera a checagem) — o pior caso é o de hoje, nunca o "não confirmado" em todo post. Depois de confirmar uma vez, nunca um segundo clique.
test('no diálogo: com a checagem, espera; sem ela, confirma uma vez; sem o botão, volta a esperar; depois de confirmar, nunca de novo', () => {
  assert.equal(decisaoNoDialogo({ semChecagem: false, temBotao: true, jaConfirmou: false }), 'esperar-checagem');
  assert.equal(decisaoNoDialogo({ semChecagem: true, temBotao: true, jaConfirmou: false }), 'confirmar');
  assert.equal(decisaoNoDialogo({ semChecagem: true, temBotao: false, jaConfirmou: false }), 'voltar-a-esperar');
  assert.equal(decisaoNoDialogo({ semChecagem: true, temBotao: true, jaConfirmou: true }), 'nao-clicar-de-novo');
  assert.equal(decisaoNoDialogo({ semChecagem: true, temBotao: false, jaConfirmou: true }), 'nao-clicar-de-novo');
});

test('os rótulos do diálogo vão no resultado (é por eles que se aprende o botão), curtos e sem repetir', () => {
  assert.equal(comRotulosDoDialogo('sem checagem: x', []), 'sem checagem: x');
  assert.equal(comRotulosDoDialogo('sem checagem: x', [' Cancel ', 'Post', 'Post', '']), 'sem checagem: x · diálogo: Cancel | Post');
  assert.ok(comRotulosDoDialogo('a', Array.from({ length: 20 }, (_, i) => `botão ${i}`)).length < 200);
});

// A SONDA DAS CHAVES (05/12/2026, só leitura): o estado das chaves da checagem, do "Disclose post content" e do "Content disclosure and ads settings",
// gravado no fim da `checagem` (o campo que o operário guarda), curto. É por ela que se aprende o seletor da chave para desmarcar.
test('a sonda das chaves: curta, com a área, o estado e o rótulo; área não achada aparece como "-"', () => {
  assert.equal(comSondaDasChaves('x', []), 'x');
  const s = comSondaDasChaves('x', [
    { area: 'checagem', achou: true, chaves: [{ estado: 'true', rotulo: 'Content check lite' }] },
    { area: 'divulgar', achou: true, chaves: [{ estado: 'false', rotulo: '' }] },
    { area: 'anuncios', achou: false },
  ]);
  assert.equal(s, 'x · chaves: checagem=true(Content check lite) divulgar=false anuncios=-');
  const longa = comSondaDasChaves('x', [{ area: 'checagem', achou: true, chaves: Array.from({ length: 9 }, () => ({ estado: 'true', rotulo: 'r'.repeat(80) })) }]);
  assert.ok(longa.length < 260);
});

test('nunca espera: o texto da etapa sem espera não parece checagem em andamento nem limite diário', () => {
  assert.doesNotMatch(SEM_ESPERAR_A_CHECAGEM, /Checking in progress|Verificação em andamento|Verificando|check limit|limite di[aá]rio|try again tomorrow/i);
});

/*
 * 🔴 05/12/2026, o kit #16: a sonda tinha `[checagem, …]` SEM aspas (o shell comeu as aspas na hora de escrever). Dentro do `page.evaluate` isso é um
 * ReferenceError no navegador, o `.catch` devolvia `[]`, e a sonda ficava muda — sem quebrar o post, então nada avisava. Agora a sonda é uma função pura
 * (`sondarChaves`), passada ao `page.evaluate`, e este teste a roda num DOM falso, também DEPOIS de serializá-la como o Playwright faz.
 */
function domFalso() {
  const no = (texto, filhos = [], attrs = {}) => {
    const n = { textContent: texto, childElementCount: filhos.length, parentElement: null, filhos, attrs, getAttribute: (k) => (k in attrs ? attrs[k] : null) };
    for (const f of filhos) f.parentElement = n;
    n.querySelectorAll = () => { const fora = []; const andar = (x) => { for (const f of x.filhos) { if (f.attrs.role === 'switch' || f.attrs.type === 'checkbox') fora.push(f); andar(f); } }; andar(n); return fora; };
    return n;
  };
  const chaveChecagem = no('', [], { role: 'switch', 'aria-checked': 'true', 'aria-label': 'Content check lite' });
  const chaveDivulgar = no('', [], { role: 'switch', 'aria-checked': 'false' });
  const checagem = no('', [no('', [no('', [no('Content check lite')]), chaveChecagem])]);
  const divulgar = no('', [no('', [no('', [no('Disclose post content')]), chaveDivulgar])]);
  const corpo = no('', [no('', [checagem, divulgar])]);
  const todos = []; const andar = (x) => { for (const f of x.filhos) { todos.push(f); andar(f); } }; andar(corpo);
  return { querySelectorAll: () => todos };
}

test('a sonda roda de verdade (num DOM falso): acha as áreas, lê o estado e o rótulo das chaves; área ausente = achou false', () => {
  const r = sondarChaves(domFalso());
  assert.deepEqual(r.map((a) => a.area), ['checagem', 'divulgar', 'anuncios']);
  assert.deepEqual(r[0], { area: 'checagem', achou: true, chaves: [{ estado: 'true', rotulo: 'Content check lite' }] });
  assert.equal(r[1].chaves[0].estado, 'false');
  assert.deepEqual(r[2], { area: 'anuncios', achou: false });
});

test('a sonda sobrevive à serialização do page.evaluate (só usa o próprio argumento: nenhum nome de fora)', () => {
  // O Playwright manda o `toString()` da função ao navegador: refazê-la do texto, sem o escopo do módulo, é o que pega um nome solto.
  const refeita = new Function(`return (${sondarChaves.toString()})`)();
  assert.equal(refeita(domFalso())[0].achou, true);
});

/*
 * DESMARCAR E REPETIR (05/12/2026): a chave da checagem fica como a creator escolheu; desligada se a checagem deu erro antes do clique. A chave errada
 * (a do "Disclose post content", que o kit LIGA para o conteúdo de marca) nunca pode ser a clicada.
 */
test('a chave fica ligada só para quem quer a checagem e não viu erro antes do clique', () => {
  assert.equal(chaveLigada({ esperaChecagem: true, erro: null }), true);
  assert.equal(chaveLigada({ esperaChecagem: false, erro: null }), false, 'semChecagem: desligada');
  assert.equal(chaveLigada({ esperaChecagem: true, erro: 'limite' }), false, 'quem ligou, com o limite diário: desligada na mesma rodada');
  assert.equal(chaveLigada({ esperaChecagem: true, erro: 'falhou' }), false);
});

test('o erro da checagem antes do clique: o limite diário na página, ou "Something went wrong" no painel; o resultado da checagem não é erro', () => {
  assert.equal(erroDaChecagem({ corpo: "You've reached your check limit for today. Try again tomorrow.", painel: '' }), 'limite');
  assert.equal(erroDaChecagem({ corpo: '', painel: 'Content check lite Something went wrong Retry' }), 'falhou');
  assert.equal(erroDaChecagem({ corpo: 'Content check lite No issues found.', painel: 'Content check lite No issues found.' }), null);
  assert.equal(erroDaChecagem({ corpo: '', painel: 'Content check lite Checking in progress' }), null);
});

test('o passo da chave: clicar só quando o estado lido é o contrário do pedido; estado ilegível ou sem chave = não mexer', () => {
  assert.equal(passoDaChave({ achou: true, estado: 'true', ligada: false }), 'clicar');
  assert.equal(passoDaChave({ achou: true, estado: 'false', ligada: true }), 'clicar');
  assert.equal(passoDaChave({ achou: true, estado: 'false', ligada: false }), 'ja-esta');
  assert.equal(passoDaChave({ achou: true, estado: '?', ligada: false }), 'nao-achou');
  assert.equal(passoDaChave({ achou: true, estado: 'mixed', ligada: false }), 'nao-achou');
  assert.equal(passoDaChave({ achou: false, motivo: 'ambígua', ligada: false }), 'nao-achou');
});

test('o texto da chave: curto, com o erro que a desligou e os rótulos de um diálogo que apareceu', () => {
  assert.equal(textoDaChave({ ligada: false, passo: 'mudou' }), ' · chave: desligada');
  assert.equal(textoDaChave({ ligada: true, passo: 'ja-esta' }), ' · chave: já ligada');
  assert.equal(textoDaChave({ ligada: false, passo: 'mudou', erro: 'limite' }), ' · chave: desligada (erro da checagem: limite diário)');
  assert.equal(textoDaChave({ ligada: false, passo: 'nao-achou', motivo: 'ambígua' }), ' · chave: não achada (ambígua)');
  assert.equal(textoDaChave({ ligada: false, passo: 'nao-mudou', rotulos: ['Cancel', ' Turn  off ', 'Cancel'] }), ' · chave: não mudou (diálogo: Cancel | Turn off)');
  // O começo da `checagem` não muda: o operário e o servidor o reconhecem.
  assert.ok(`${CHECAGEM_PULADA}${textoDaChave({ ligada: false, passo: 'mudou' })}`.startsWith('sem checagem:'));
  assert.doesNotMatch(textoDaChave({ ligada: false, passo: 'mudou', erro: 'limite' }), /check limit|Try again tomorrow|Checking in progress/i);
});

/** Um DOM falso que entende os três seletores da `marcarChaveDaChecagem` e marca/desmarca atributos, como o navegador. */
function domDaChave({ checagem, divulgar, juntas = false, duasNaChecagem = false }) {
  const no = (texto, filhos = [], attrs = {}) => {
    const n = { textContent: texto, childElementCount: filhos.length, parentElement: null, filhos, attrs };
    n.getAttribute = (k) => (k in n.attrs ? n.attrs[k] : null);
    n.setAttribute = (k, v) => { n.attrs[k] = String(v); };
    n.removeAttribute = (k) => { delete n.attrs[k]; };
    for (const f of filhos) f.parentElement = n;
    n.querySelectorAll = (sel) => buscar(n, sel);
    return n;
  };
  const ehChave = (x) => x.attrs.role === 'switch' || x.attrs.type === 'checkbox';
  const buscar = (raiz, sel) => {
    const fora = []; const andar = (x) => { for (const f of x.filhos) { fora.push(f); andar(f); } }; andar(raiz);
    if (sel === 'body *') return fora;
    if (sel === '[data-naper-chave]') return fora.filter((x) => 'data-naper-chave' in x.attrs);
    if (sel === '[role=switch], input[type=checkbox]') return fora.filter(ehChave);
    throw new Error(`seletor não previsto no DOM falso: ${sel}`);
  };
  const chaveChecagem = no('', [], { role: 'switch', 'aria-checked': checagem });
  const chaveDivulgar = no('', [], { role: 'switch', 'aria-checked': divulgar });
  const textoChecagem = no('Content check lite');
  const textoDivulgar = no('Disclose post content');
  // `juntas`: o texto da checagem SEM chave própria por perto, e a primeira caixa com chave é a comum, a do "Disclose" — nunca clicar nela.
  const areaChecagem = juntas ? no('Content check lite', [textoChecagem]) : no('Content check lite', [no('Content check lite', [textoChecagem]), chaveChecagem, ...(duasNaChecagem ? [no('', [], { role: 'switch', 'aria-checked': 'false' })] : [])]);
  const areaDivulgar = no('Disclose post content', [no('Disclose post content', [textoDivulgar]), chaveDivulgar]);
  const comum = no('Content check lite Disclose post content', [areaChecagem, areaDivulgar]);
  const corpo = no('', [comum]);
  return { doc: { querySelectorAll: (sel) => buscar(corpo, sel) }, chaveChecagem, chaveDivulgar };
}

test('a chave da checagem roda de verdade (num DOM falso): marca a chave certa e lê o estado', () => {
  const { doc, chaveChecagem, chaveDivulgar } = domDaChave({ checagem: 'true', divulgar: 'true' });
  assert.deepEqual(marcarChaveDaChecagem(doc), { achou: true, estado: 'true' });
  assert.equal(chaveChecagem.attrs['data-naper-chave'], 'checagem');
  assert.equal('data-naper-chave' in chaveDivulgar.attrs, false, 'a chave do Disclose nunca é marcada');
});

test('a chave da checagem nunca é a do "Disclose": sem chave própria por perto, ou com duas, é "ambígua" e nada é marcado', () => {
  for (const caso of [{ juntas: true }, { duasNaChecagem: true }]) {
    const { doc, chaveDivulgar } = domDaChave({ checagem: 'true', divulgar: 'true', ...caso });
    assert.deepEqual(marcarChaveDaChecagem(doc), { achou: false, motivo: 'ambígua' }, JSON.stringify(caso));
    assert.equal('data-naper-chave' in chaveDivulgar.attrs, false);
  }
});

test('a chave da checagem: a marca velha sai antes de marcar de novo; sem o texto, "sem texto"', () => {
  const { doc, chaveDivulgar } = domDaChave({ checagem: 'false', divulgar: 'true' });
  chaveDivulgar.attrs['data-naper-chave'] = 'checagem'; // sobra de uma leitura anterior
  assert.deepEqual(marcarChaveDaChecagem(doc), { achou: true, estado: 'false' });
  assert.equal('data-naper-chave' in chaveDivulgar.attrs, false);
  assert.deepEqual(marcarChaveDaChecagem({ querySelectorAll: () => [] }), { achou: false, motivo: 'sem texto' });
});

test('a chave da checagem sobrevive à serialização do page.evaluate (nenhum nome de fora)', () => {
  const refeita = new Function(`return (${marcarChaveDaChecagem.toString()})`)();
  assert.equal(refeita(domDaChave({ checagem: 'true', divulgar: 'false' }).doc).achou, true);
});
