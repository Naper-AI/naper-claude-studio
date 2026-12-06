// O minuto fora do passo de 5 (o TikTok Studio só agenda de 5 em 5 minutos): o kit para NA LEITURA do post.json, antes do Chrome e
// do envio do vídeo, com o motivo legível em `parou`. Nunca arredonda. Sem Chrome nem Playwright: o script roda contra uma porta fechada.
//   node --test publicador/teste/minuto-fora-do-passo.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import net from 'node:net';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

import { motivoDoMinutoFora } from '../comum.mjs';

const TIKTOK = fileURLToPath(new URL('../tiktok.mjs', import.meta.url));

test('o motivo: só o minuto fora do passo, com o horário pedido e o "nada foi postado"', () => {
  assert.equal(motivoDoMinutoFora('21', '28'), 'o TikTok só agenda de 5 em 5 minutos: o horário 21:28 está fora do passo. Nada foi postado.');
  assert.match(motivoDoMinutoFora('09', '01'), /09:01 está fora do passo/);
  for (const mm of ['00', '05', '30', '55']) assert.equal(motivoDoMinutoFora('09', mm), null, mm);
});

/** Uma porta onde ninguém escuta: o Chrome "não está aberto", e o kit diz isso logo, sem precisar do Playwright. */
async function portaFechada() {
  const s = net.createServer();
  await new Promise((ok) => s.listen(0, '127.0.0.1', ok));
  const { port } = s.address();
  await new Promise((ok) => s.close(ok));
  return port;
}

async function rodarOKit(quando) {
  const pasta = fs.mkdtempSync(path.join(os.tmpdir(), 'kit-passo-'));
  try {
    const arquivo = path.join(pasta, 'video.mp4');
    fs.writeFileSync(arquivo, '');
    const post = path.join(pasta, 'post.json');
    fs.writeFileSync(post, JSON.stringify({ arquivo, legenda: 'legenda de teste', produtoId: '1', nomeProduto: 'produto', quando }));
    const r = spawnSync(process.execPath, [TIKTOK, post, '--porta', String(await portaFechada())], { encoding: 'utf8', timeout: 30000 });
    return { status: r.status, saida: JSON.parse(r.stdout) };
  } finally {
    fs.rmSync(pasta, { recursive: true, force: true });
  }
}

test('🔑 "Minutes 28": para antes do Chrome, com `parou` legível (sem `erro`, que o operário repetiria)', async () => {
  const { status, saida } = await rodarOKit('2026-12-10 21:28');
  assert.equal(status, 6);
  assert.equal(saida.ok, false);
  assert.equal(saida.parou, 'o TikTok só agenda de 5 em 5 minutos: o horário 21:28 está fora do passo. Nada foi postado.');
  assert.equal(saida.erro, undefined);
});

test('o minuto no passo segue adiante: chega ao Chrome (aqui, fechado) como sempre', async () => {
  const { status, saida } = await rodarOKit('2026-12-10 21:30');
  assert.equal(status, 1);
  assert.equal(saida.parou, undefined);
  assert.match(saida.erro, /não está aberto na porta/);
});
