// A leitura do post.json do TikTok (08/12/2026): o produto é opcional, com TRAVA. Os dois campos = o post de sempre; `semProduto: true` sem os
// dois = post SEM produto; e o resto é erro: nem o produto nem a trava, só um dos dois campos, a trava junto do produto, a trava que não é o booleano.
// A regra é uma função pura (`post.mjs`); e o `tiktok.mjs` roda de verdade contra uma porta fechada, sem Chrome nem Playwright: ele lê o post.json,
// passa (ou não) da leitura e para no Chrome que "não está aberto".
//   node --test publicador/teste/post.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import net from 'node:net';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

import { OS_DOIS_JUNTOS, SE_CONTRADIZEM, SEM_PRODUTO, SEM_PRODUTO_PEDE, SO_O_BOOLEANO, legendaBate, leituraDoPost } from '../post.mjs';

const TIKTOK = fileURLToPath(new URL('../tiktok.mjs', import.meta.url));

// Nada daqui é de uma conta de verdade: o caminho, a legenda e o id do produto são inventados.
const BASE = { arquivo: 'C:/videos/video.mp4', legenda: 'A calça que mais vendeu no meu perfil' };
const PRODUTO = { produtoId: '1234567890123456789', nomeProduto: 'Calça wide slim' };
// O erro de quem não mandou nem o produto nem a trava: a frase que o kit sempre deu, e a trava dita depois.
const FALTA_O_PRODUTO = `Falta "produtoId" no JSON do post. ${SEM_PRODUTO_PEDE}`;

test('🔑 com os dois campos do produto: o post de sempre, e todos os outros campos passam como vieram', () => {
  const json = { ...BASE, ...PRODUTO, marca: 'marca', hashtags: ['#moda', 'jeans'], capa: 'C:/videos/capa.jpg', quando: '2026-12-10 21:30', conteudoDeMarca: true, contaEsperada: '@usuario', seco: true, semChecagem: true };
  assert.deepEqual(leituraDoPost(json), { post: json, comProduto: true, avisos: [] });
  // O `semProduto` desligado (`false`, ou vazio) é o mesmo que não mandar: o post segue com o produto.
  for (const desligado of [false, null, 0, '']) assert.equal(leituraDoPost({ ...json, semProduto: desligado }).comProduto, true, JSON.stringify(desligado));
});

test('com produto: o `produtoId` vira texto e o `nomeProduto` é cortado em 30 caracteres, com o aviso de sempre nas etapas', () => {
  const l = leituraDoPost({ ...BASE, produtoId: 1234567890, nomeProduto: 'Calça wide slim de cintura alta com bolsos' });
  assert.equal(l.post.produtoId, '1234567890');
  assert.equal(l.post.nomeProduto, 'Calça wide slim de cintura alt');
  assert.equal(l.post.nomeProduto.length, 30);
  assert.deepEqual(l.avisos, ['nomeProduto cortado em 30 caracteres']);
  // 30 justos passam inteiros, sem aviso.
  const justo = leituraDoPost({ ...BASE, produtoId: '1', nomeProduto: 'n'.repeat(30) });
  assert.deepEqual([justo.post.nomeProduto, justo.avisos], ['n'.repeat(30), []]);
});

test('🔑 a trava: o post só é SEM produto com `semProduto: true`', () => {
  const json = { ...BASE, hashtags: ['#novidades'], quando: 'agora', semProduto: true };
  assert.deepEqual(leituraDoPost(json), { post: json, comProduto: false, avisos: [] });
  // Os campos do produto vazios, junto da trava, são o mesmo que ausentes: não há produto nenhum para contradizer.
  for (const vazios of [{ produtoId: null, nomeProduto: null }, { produtoId: '', nomeProduto: '' }]) {
    const l = leituraDoPost({ ...json, ...vazios });
    assert.deepEqual([l.erro, l.comProduto, l.avisos], [undefined, false, []], JSON.stringify(vazios));
  }
});

test('🔑 sem a trava e sem os dois campos: barrado como sempre, com a frase de sempre, e a trava dita depois', () => {
  // O pod que manda os campos vazios por defeito (ausentes, `null` ou vazios) continua barrado: faltar o produto não é pedir o post sem ele.
  for (const semOsDois of [{}, { produtoId: null, nomeProduto: null }, { produtoId: '', nomeProduto: '' }, { produtoId: 0 }]) {
    assert.deepEqual(leituraDoPost({ ...BASE, hashtags: ['#novidades'], quando: 'agora', ...semOsDois }), { erro: FALTA_O_PRODUTO }, JSON.stringify(semOsDois));
  }
  // A trava desligada é não pedir.
  for (const desligado of [false, null, 0, '']) assert.deepEqual(leituraDoPost({ ...BASE, semProduto: desligado }), { erro: FALTA_O_PRODUTO }, JSON.stringify(desligado));
  // A frase que o kit sempre deu para este caso, inteira e no começo; a trava vem depois, curta.
  assert.equal(FALTA_O_PRODUTO, 'Falta "produtoId" no JSON do post. Post sem produto pede "semProduto": true.');
});

test('🔑 a trava é o booleano: o texto "true" e o número 1 são recusados, sem produto e com produto', () => {
  for (const naoVale of ['true', 1, 'sim', 'false', {}, []]) {
    // Sem produto: não vira post sem produto.
    assert.deepEqual(leituraDoPost({ ...BASE, semProduto: naoVale }), { erro: SO_O_BOOLEANO }, JSON.stringify(naoVale));
    // Com produto: também não segue. O kit não adivinha se quiseram o post sem produto ou com ele.
    assert.deepEqual(leituraDoPost({ ...BASE, ...PRODUTO, semProduto: naoVale }), { erro: SO_O_BOOLEANO }, JSON.stringify(naoVale));
  }
  assert.match(SO_O_BOOLEANO, /^"semProduto" deve ser true, o booleano/);
});

test('🔑 a trava junto do produto é erro: os dois pedidos se contradizem, e o kit não escolhe um', () => {
  // Com os dois campos, só com o `produtoId`, só com o `nomeProduto`.
  for (const produto of [PRODUTO, { produtoId: PRODUTO.produtoId }, { nomeProduto: PRODUTO.nomeProduto }]) {
    assert.deepEqual(leituraDoPost({ ...BASE, ...produto, semProduto: true }), { erro: SE_CONTRADIZEM }, JSON.stringify(produto));
  }
  assert.match(SE_CONTRADIZEM, /"semProduto": true junto de "produtoId" ou "nomeProduto": os dois pedidos se contradizem/);
});

test('🔑 só um dos dois (sem a trava) é erro de uso: meio produto nunca vira post sem carrinho', () => {
  // Só o `produtoId`.
  assert.deepEqual(leituraDoPost({ ...BASE, produtoId: PRODUTO.produtoId }), { erro: `Falta "nomeProduto" no JSON do post. ${OS_DOIS_JUNTOS}` });
  // Só o `nomeProduto`.
  assert.deepEqual(leituraDoPost({ ...BASE, nomeProduto: PRODUTO.nomeProduto }), { erro: `Falta "produtoId" no JSON do post. ${OS_DOIS_JUNTOS}` });
  // O outro campo vazio é o mesmo que ausente.
  assert.match(leituraDoPost({ ...BASE, produtoId: '1', nomeProduto: '' }).erro, /^Falta "nomeProduto" no JSON do post\. /);
  assert.match(leituraDoPost({ ...BASE, produtoId: null, nomeProduto: 'produto' }).erro, /^Falta "produtoId" no JSON do post\. /);
  // A frase de sempre fica no começo; a regra vem depois, e diz as duas saídas: os dois, ou nenhum e a trava.
  assert.match(OS_DOIS_JUNTOS, /sempre juntos.*os dois.*nenhum dos dois e "semProduto": true/);
});

test('sem `arquivo` ou sem `legenda`: o erro de sempre, com ou sem produto, e antes dos erros do produto e da trava', () => {
  for (const produto of [PRODUTO, {}, { produtoId: '1' }, { semProduto: true }, { semProduto: 'true' }, { ...PRODUTO, semProduto: true }]) {
    assert.deepEqual(leituraDoPost({ legenda: 'legenda', ...produto }), { erro: 'Falta "arquivo" no JSON do post.' }, JSON.stringify(produto));
    assert.deepEqual(leituraDoPost({ arquivo: 'video.mp4', ...produto }), { erro: 'Falta "legenda" no JSON do post.' }, JSON.stringify(produto));
    assert.deepEqual(leituraDoPost({ arquivo: 'video.mp4', legenda: '', ...produto }), { erro: 'Falta "legenda" no JSON do post.' });
  }
  // Faltando os dois, o `arquivo` é dito primeiro, como sempre.
  assert.deepEqual(leituraDoPost({ ...PRODUTO }), { erro: 'Falta "arquivo" no JSON do post.' });
  // O post.json que não é um objeto: falta tudo (e nada lança).
  for (const estranho of [null, undefined, 'texto', 42, []]) assert.deepEqual(leituraDoPost(estranho), { erro: 'Falta "arquivo" no JSON do post.' });
});

test('pura: o objeto recebido não é mexido (o texto e o corte ficam na cópia)', () => {
  const json = Object.freeze({ ...BASE, produtoId: 7, nomeProduto: 'n'.repeat(40) });
  const l = leituraDoPost(json);
  assert.deepEqual([json.produtoId, json.nomeProduto.length], [7, 40]);
  assert.deepEqual([l.post.produtoId, l.post.nomeProduto.length], ['7', 30]);
  // O post sem produto também volta numa cópia.
  const semProduto = Object.freeze({ ...BASE, semProduto: true });
  assert.notEqual(leituraDoPost(semProduto).post, semProduto);
});

/** Uma porta onde ninguém escuta: o Chrome "não está aberto", e o kit diz isso logo, sem precisar do Playwright. */
async function portaFechada() {
  const s = net.createServer();
  await new Promise((ok) => s.listen(0, '127.0.0.1', ok));
  const { port } = s.address();
  await new Promise((ok) => s.close(ok));
  return port;
}

/**
 * O `tiktok.mjs` de verdade, com este post.json. O vídeo existe (vazio) e a porta é SEMPRE a fechada: o kit não chega a Chrome nenhum, muito
 * menos ao TikTok. O `seco` é só o cinto junto do suspensório.
 */
async function rodarOKit(campos) {
  const pasta = fs.mkdtempSync(path.join(os.tmpdir(), 'kit-post-'));
  try {
    const arquivo = path.join(pasta, 'video.mp4');
    fs.writeFileSync(arquivo, '');
    const post = path.join(pasta, 'post.json');
    fs.writeFileSync(post, JSON.stringify({ arquivo, legenda: 'legenda de teste', seco: true, ...campos }));
    const r = spawnSync(process.execPath, [TIKTOK, post, '--porta', String(await portaFechada())], { encoding: 'utf8', timeout: 30000 });
    return { status: r.status, saida: JSON.parse(r.stdout) };
  } finally {
    fs.rmSync(pasta, { recursive: true, force: true });
  }
}

test('🔑 o kit, SEM produto (com a trava): passa da leitura, chega ao Chrome (aqui, fechado) e a saída diz "sem produto" com todas as letras', async () => {
  const { status, saida } = await rodarOKit({ semProduto: true });
  assert.equal(status, 1);
  assert.match(saida.erro, /não está aberto na porta/);
  assert.equal(saida.produto, 'sem produto');
  assert.equal(SEM_PRODUTO, 'sem produto');
  // Também na parada antes do Chrome (o minuto fora do passo): a saída continua dizendo que o post é sem produto.
  const fora = await rodarOKit({ semProduto: true, quando: '2026-12-10 21:28' });
  assert.deepEqual([fora.status, fora.saida.produto], [6, 'sem produto']);
  assert.match(fora.saida.parou, /21:28 está fora do passo/);
});

test('🔑 o kit, COM produto: como sempre — chega ao Chrome, com o aviso do corte, e a saída não ganha o campo `produto`', async () => {
  const { status, saida } = await rodarOKit({ produtoId: 1234567890, nomeProduto: 'n'.repeat(40) });
  assert.equal(status, 1);
  assert.match(saida.erro, /não está aberto na porta/);
  assert.deepEqual(saida.etapas, ['nomeProduto cortado em 30 caracteres']);
  assert.equal('produto' in saida, false);
});

test('🔑 o kit, sem o produto e sem a trava: erro de uso (código 2) antes do Chrome, e nada diz "sem produto"', async () => {
  for (const campos of [{}, { produtoId: '', nomeProduto: '' }, { semProduto: false }]) {
    const { status, saida } = await rodarOKit(campos);
    assert.deepEqual([status, saida], [2, { etapas: [], ok: false, erro: FALTA_O_PRODUTO }], JSON.stringify(campos));
  }
});

test('o kit, com a trava malfeita, a trava junto do produto, meio produto ou sem o que é obrigatório: erro de uso (código 2), antes do Chrome', async () => {
  // O texto "true" e o número 1 não são a trava.
  for (const naoVale of ['true', 1]) {
    const { status, saida } = await rodarOKit({ semProduto: naoVale });
    assert.deepEqual([status, saida], [2, { etapas: [], ok: false, erro: SO_O_BOOLEANO }], JSON.stringify(naoVale));
  }
  const osDoisPedidos = await rodarOKit({ ...PRODUTO, semProduto: true });
  assert.deepEqual([osDoisPedidos.status, osDoisPedidos.saida], [2, { etapas: [], ok: false, erro: SE_CONTRADIZEM }]);
  const soId = await rodarOKit({ produtoId: '1' });
  assert.deepEqual([soId.status, soId.saida.ok, soId.saida.erro], [2, false, `Falta "nomeProduto" no JSON do post. ${OS_DOIS_JUNTOS}`]);
  const soNome = await rodarOKit({ nomeProduto: 'produto' });
  assert.deepEqual([soNome.status, soNome.saida.ok, soNome.saida.erro], [2, false, `Falta "produtoId" no JSON do post. ${OS_DOIS_JUNTOS}`]);
  const semLegenda = await rodarOKit({ legenda: '', ...PRODUTO });
  assert.deepEqual([semLegenda.status, semLegenda.saida.erro], [2, 'Falta "legenda" no JSON do post.']);
});

// A conferência da legenda (08/12/2026, revisão da Tecnologia no #29): a hashtag e a @marca vêm da lista do TikTok, que escreve do jeito dela.
test('🔑 a legenda: a caixa da lista do TikTok não barra (#CalcaJeans pedida e #calcajeans no editor; @Marca e @marca)', () => {
  const pedida = 'A calça que mais vendeu @Marca #CalcaJeans #moda';
  assert.equal(legendaBate('A calça que mais vendeu @marca #calcajeans #moda', pedida), true);
  assert.equal(legendaBate('a calça QUE mais vendeu\n\n@MARCA   #CALCAJEANS #Moda ', pedida), true);
});

test('a legenda embaralhada, a que perdeu o fim e a letra trocada continuam barradas', () => {
  const pedida = 'A calça que mais vendeu #calcajeans #moda';
  // A hashtag seguinte entrou no meio da anterior (o clique no texto do editor, ensaio de 08/12/2026).
  assert.equal(legendaBate('A calça que mais vendeu #calc#modaajeans', pedida), false);
  assert.equal(legendaBate('A calça que mais vendeu #calcajeans', pedida), false);
  assert.equal(legendaBate('A calca que mais vendeu #calcajeans #moda', pedida), false);
  assert.equal(legendaBate('', pedida), false);
  assert.equal(legendaBate(undefined, ''), true);
});
