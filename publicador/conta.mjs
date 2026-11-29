// Diz quais contas estão logadas no Chrome do Naper Studio (TikTok e YouTube Studio). Só lê.
// Uso: node publicador/conta.mjs [--porta 9333]
// Sem como saber se o TikTok está logado (a sonda não respondeu e a página não foi para o login), a saída é
// `{ ok: false, erro }` — nunca um "logada: false" de palpite (29/11/2026). Quem lê fica com a última leitura boa.
// A "não logada" sai com `confirmada: true` (o TikTok mandou a página para o login): ver `leituraDoTikTok`.
import { args, porta as qualPorta, conectar, esperar, leituraDoTikTok, sessaoDoTikTok } from './comum.mjs';

const { flags } = args();
const { browser, ctx } = await conectar(qualPorta(flags)).catch((e) => { console.log(JSON.stringify({ ok: false, erro: e.message })); process.exit(1); });
let out = { ok: true };
const p = await ctx.newPage();
try {
  // A tela de postar, a mesma do post: sem ninguém logado, o TikTok a manda para a página de login.
  await p.goto('https://www.tiktok.com/tiktokstudio/upload?lang=en', { waitUntil: 'domcontentloaded' }).catch(() => {});
  await esperar(4000);
  const tiktok = leituraDoTikTok(await sessaoDoTikTok(p));
  if (!tiktok) {
    out = { ok: false, erro: 'não consegui conferir a conta do TikTok: a página não respondeu' };
  } else {
    out.tiktok = tiktok;
    await p.goto('https://studio.youtube.com/', { waitUntil: 'domcontentloaded' }).catch(() => {});
    await esperar(5000);
    const url = p.url();
    const logada = /studio\.youtube\.com/.test(url) && !/accounts\.google|signin|ServiceLogin/.test(url);
    out.youtube = { logada, ...(logada ? { canal: (await p.title().catch(() => '')).replace(/\s*-\s*YouTube Studio.*/i, '') || null } : {}) };
  }
} finally {
  await p.close().catch(() => {});
  await browser.close().catch(() => {});
}
console.log(JSON.stringify(out, null, 1));
if (!out.ok) process.exit(1);
