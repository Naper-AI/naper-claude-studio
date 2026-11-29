// A leitura da conta do TikTok (29/11/2026): "não deu para saber" nunca vira "não logada". Página de mentira, sem
// Chrome nem rede: o `evaluate` devolve o que a sonda devolveria e o `url` diz onde a página está.
//   node --test publicador/teste/sessao.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';

import { RX_PAGINA_DE_LOGIN, leituraDoTikTok, sessaoDoTikTok } from '../comum.mjs';

const STUDIO = 'https://www.tiktok.com/tiktokstudio/upload?lang=en';
const LOGIN = 'https://www.tiktok.com/login?redirect_url=https%3A%2F%2Fwww.tiktok.com%2Ftiktokstudio%2Fupload';

/** `respostas`: o que cada tentativa da sonda devolve (um nome, `null`, ou um erro, que a sonda vira `null`). */
function pagina(respostas, { url = STUDIO } = {}) {
  const p = { chamadas: 0, url: () => (typeof url === 'function' ? url(p.chamadas) : url) };
  p.evaluate = async () => {
    const r = respostas[Math.min(p.chamadas++, respostas.length - 1)];
    if (r instanceof Error) throw r;
    return r;
  };
  return p;
}
const rapido = { esperaMs: 0 };

test('logada: o nome na 1ª tentativa', async () => {
  const p = pagina(['ana']);
  assert.deepEqual(await sessaoDoTikTok(p, rapido), { username: 'ana', deslogada: false });
  assert.equal(p.chamadas, 1);
});

test('🔑 a sonda que tropeça (lenta, 429, página de erro) não é logout: tenta de novo e acha o nome', async () => {
  const p = pagina([null, new Error('Execution context was destroyed'), 'ana']);
  assert.deepEqual(await sessaoDoTikTok(p, rapido), { username: 'ana', deslogada: false });
  assert.equal(p.chamadas, 3);
});

test('🔑 sem nome e a página NÃO foi para o login: NÃO DEU PARA SABER (nem logada, nem deslogada)', async () => {
  const p = pagina([null]);
  assert.deepEqual(await sessaoDoTikTok(p, rapido), { username: null, deslogada: false });
  assert.equal(p.chamadas, 3);
});

test('🔑 deslogada só quando o TikTok mandou a página para o login — e aí não insiste', async () => {
  const p = pagina([null], { url: LOGIN });
  assert.deepEqual(await sessaoDoTikTok(p, rapido), { username: null, deslogada: true });
  assert.equal(p.chamadas, 1);
  // O login que chega depois (a página ainda carregando na 1ª tentativa) também vale.
  const tarde = pagina([null], { url: (n) => (n >= 2 ? LOGIN : STUDIO) });
  assert.deepEqual(await sessaoDoTikTok(tarde, rapido), { username: null, deslogada: true });
});

test('o nome vale mesmo com a url estranha (a sonda é a prova de quem está logado)', async () => {
  assert.deepEqual(await sessaoDoTikTok(pagina(['ana'], { url: LOGIN }), rapido), { username: 'ana', deslogada: false });
});

test('a página de login é a do TikTok, e não qualquer "login" no caminho', () => {
  assert.equal(RX_PAGINA_DE_LOGIN.test(LOGIN), true);
  assert.equal(RX_PAGINA_DE_LOGIN.test('https://www.tiktok.com/login'), true);
  assert.equal(RX_PAGINA_DE_LOGIN.test(STUDIO), false);
  assert.equal(RX_PAGINA_DE_LOGIN.test('https://www.tiktok.com/tiktokstudio/upload?from=login'), false);
  assert.equal(RX_PAGINA_DE_LOGIN.test('https://www.tiktok.com/loginhelp'), false);
});

test('🔑 a leitura do conta.mjs: a "não logada" vai CONFIRMADA (a página de login); sem como saber, nada (vira ok: false)', () => {
  assert.deepEqual(leituraDoTikTok({ username: 'ana', deslogada: false }), { logada: true, usuario: '@ana' });
  assert.deepEqual(leituraDoTikTok({ username: null, deslogada: true }), { logada: false, confirmada: true });
  assert.equal(leituraDoTikTok({ username: null, deslogada: false }), null);
  assert.equal(leituraDoTikTok(null), null);
});
