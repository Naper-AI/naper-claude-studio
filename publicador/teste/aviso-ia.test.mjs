// O aviso de conteúdo gerado por IA (23/12/2026). Sem Chrome nem rede.
//   node --test publicador/teste/aviso-ia.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';

import { PAROU_AVISO_IA, ROTULO_IA, marcarChaveDoAvisoIA, paradaDoAvisoIA, passoDoAvisoIA, pedeAvisoIA } from '../aviso-ia.mjs';
import { leituraDoPost } from '../post.mjs';

test('o aviso só liga com true, o booleano; sem o campo, o texto "true" ou o número 1, nada muda', () => {
  assert.equal(pedeAvisoIA({ conteudoIA: true }), true);
  for (const v of [undefined, false, 'true', 1, null, 'sim']) assert.equal(pedeAvisoIA({ conteudoIA: v }), false, String(v));
  assert.equal(pedeAvisoIA(null), false);
});

test('o campo conteudoIA não muda a leitura do post.json (o resto é como sempre)', () => {
  const base = { arquivo: 'v.mp4', legenda: 'x', semProduto: true };
  const a = leituraDoPost(base); const b = leituraDoPost({ ...base, conteudoIA: true });
  assert.equal(a.erro, undefined); assert.equal(b.erro, undefined);
  assert.equal(b.comProduto, false);
});

test('o rótulo vale em inglês e em português', () => {
  assert.ok(ROTULO_IA.test('AI-generated content'));
  assert.ok(ROTULO_IA.test('Conteúdo gerado por IA'));
  assert.ok(!ROTULO_IA.test('Disclose post content'));
});

test('o passo: ligada já está; desligada clica; sem chave ou estado ilegível, não achou (e o kit para)', () => {
  assert.equal(passoDoAvisoIA({ achou: true, estado: 'true' }), 'ja-esta');
  assert.equal(passoDoAvisoIA({ achou: true, estado: 'false' }), 'clicar');
  assert.equal(passoDoAvisoIA({ achou: true, estado: '?' }), 'nao-achou');
  assert.equal(passoDoAvisoIA({ achou: false }), 'nao-achou');
});

test('a parada diz que nada foi postado e começa pela frase fixa', () => {
  const f = paradaDoAvisoIA('a chave não ficou ligada');
  assert.ok(f.startsWith(PAROU_AVISO_IA));
  assert.match(f, /Nada foi postado\.$/);
});

/** Um DOM falso que entende os seletores da `marcarChaveDoAvisoIA` e marca atributos, como o navegador. */
function dom({ ia = 'false', juntas = false, duas = false, legenda = null } = {}) {
  const no = (texto, filhos = [], attrs = {}) => {
    const n = { textContent: texto, childElementCount: filhos.length, parentElement: null, filhos, attrs };
    n.getAttribute = (k) => (k in n.attrs ? n.attrs[k] : null);
    n.setAttribute = (k, v) => { n.attrs[k] = String(v); };
    n.removeAttribute = (k) => { delete n.attrs[k]; };
    for (const f of filhos) f.parentElement = n;
    n.querySelectorAll = (sel) => buscar(n, sel);
    return n;
  };
  const buscar = (raiz, sel) => {
    const fora = []; const andar = (x) => { for (const f of x.filhos) { fora.push(f); andar(f); } }; andar(raiz);
    if (sel === 'body *') return fora;
    if (sel === '[data-naper-chave]') return fora.filter((x) => 'data-naper-chave' in x.attrs);
    if (sel === '[role=switch], input[type=checkbox]') return fora.filter((x) => x.attrs.role === 'switch' || x.attrs.type === 'checkbox');
    throw new Error(`seletor não previsto no DOM falso: ${sel}`);
  };
  const chaveIA = no('', [], { role: 'switch', 'aria-checked': ia });
  const chaveDivulgar = no('', [], { role: 'switch', 'aria-checked': 'true' });
  const areaIA = juntas ? no('AI-generated content', [no('AI-generated content')])
    : no('AI-generated content', [no('AI-generated content'), chaveIA, ...(duas ? [no('', [], { role: 'switch', 'aria-checked': 'false' })] : [])]);
  const areaDivulgar = no('Disclose post content', [no('Disclose post content'), chaveDivulgar]);
  const chaveDaLegenda = no('', [], { role: 'switch', 'aria-checked': 'true' });
  const editor = legenda ? [no(legenda, [no(legenda, [no(legenda)], { contenteditable: 'true' }), chaveDaLegenda])] : [];
  const corpo = no('', [...editor, no('AI-generated content Disclose post content', [areaIA, areaDivulgar])]);
  return { doc: { querySelectorAll: (sel) => buscar(corpo, sel) }, chaveIA, chaveDivulgar, chaveDaLegenda };
}

test('a chave roda de verdade (num DOM falso): marca a chave certa e lê o estado', () => {
  const { doc, chaveIA, chaveDivulgar } = dom({ ia: 'false' });
  assert.deepEqual(marcarChaveDoAvisoIA(doc), { achou: true, estado: 'false' });
  assert.equal(chaveIA.attrs['data-naper-chave'], 'ia');
  assert.equal('data-naper-chave' in chaveDivulgar.attrs, false, 'a chave do Disclose nunca é marcada');
  assert.deepEqual(marcarChaveDoAvisoIA(dom({ ia: 'true' }).doc), { achou: true, estado: 'true' });
});

test('nunca a chave vizinha: sem chave própria, ou com duas, é "ambígua"; sem o texto, "sem texto"', () => {
  for (const caso of [{ juntas: true }, { duas: true }]) {
    const { doc, chaveDivulgar } = dom(caso);
    assert.deepEqual(marcarChaveDoAvisoIA(doc), { achou: false, motivo: 'ambígua' }, JSON.stringify(caso));
    assert.equal('data-naper-chave' in chaveDivulgar.attrs, false);
  }
  assert.deepEqual(marcarChaveDoAvisoIA({ querySelectorAll: () => [] }), { achou: false, motivo: 'sem texto' });
});

test('🔑 a legenda que fala de conteúdo gerado por IA nunca é confundida com a chave (nem a frase solta, nem dentro de outra)', () => {
  for (const legenda of ['Esse vídeo tem conteúdo gerado por IA', 'Conteúdo gerado por IA']) {
    const { doc, chaveIA, chaveDaLegenda } = dom({ ia: 'false', legenda });
    assert.deepEqual(marcarChaveDoAvisoIA(doc), { achou: true, estado: 'false' }, legenda);
    assert.equal(chaveIA.attrs['data-naper-chave'], 'ia');
    assert.equal('data-naper-chave' in chaveDaLegenda.attrs, false);
  }
});

test('a função sobrevive à serialização do page.evaluate (nenhum nome de fora)', () => {
  const refeita = new Function(`return (${marcarChaveDoAvisoIA.toString()})`)();
  assert.equal(refeita(dom().doc).achou, true);
});
