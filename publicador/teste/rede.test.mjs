// A leitura da rede no clique final (rede.mjs): o que vai ao resultado do kit, e que o valor do `data` nunca sai.
//   node --test publicador/teste/rede.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';

import { CODIGO_DO_TETO, ROTA_DO_POST, leituraDaRede } from '../rede.mjs';

test('o post aceito: o HTTP, o código, a mensagem e só as CHAVES do `data` — o valor (o id do item) não sai', () => {
  const l = leituraDaRede({ http: 200, json: { status_code: 0, status_msg: '', data: { item_id: '7581234567890123456', project_id: 'abc-123' } } });
  assert.deepEqual(l.campos, { redeHttp: 200, redeCodigo: 0, redeMsg: '', redeChaves: 'item_id,project_id' });
  assert.equal(l.teto, false);
  assert.equal(JSON.stringify(l.campos).includes('7581234567890123456'), false);
});

test('🔑 o teto de agendados continua detectado (status_code 3013021, número ou texto)', () => {
  assert.equal(CODIGO_DO_TETO, 3013021);
  const n = leituraDaRede({ http: 200, json: { status_code: 3013021, status_msg: 'Exceeding the scheduled post limit' } });
  assert.deepEqual([n.teto, n.campos.redeCodigo, n.campos.redeMsg], [true, 3013021, 'Exceeding the scheduled post limit']);
  assert.equal(leituraDaRede({ http: 200, json: { status_code: '3013021' } }).teto, true);
  assert.equal(leituraDaRede({ http: 200, json: { status_code: 0 } }).teto, false);
});

test('resposta sem JSON, ou estranha: só o HTTP; chaves esquisitas e listas ficam de fora; nunca lança', () => {
  assert.deepEqual(leituraDaRede({ http: 502, json: null }).campos, { redeHttp: 502 });
  assert.deepEqual(leituraDaRede({ http: 200, json: [1, 2] }).campos, { redeHttp: 200 });
  assert.deepEqual(leituraDaRede({ http: 200, json: { status_code: 'erro', data: [{ item_id: 1 }] } }).campos, { redeHttp: 200 });
  assert.equal(leituraDaRede({ http: 200, json: { data: { ok: 1, 'com espaço': 2, ['x'.repeat(41)]: 3 } } }).campos.redeChaves, 'ok');
  assert.equal(leituraDaRede({ http: 200, json: { status_msg: 'm'.repeat(300) } }).campos.redeMsg.length, 120);
  assert.deepEqual(leituraDaRede({}).campos, {});
});

test('a rota é a do POST do clique final', () => {
  assert.ok(ROTA_DO_POST.test('https://www.tiktok.com/tiktok/web/project/post/v1/?aid=1988'));
  assert.equal(ROTA_DO_POST.test('https://www.tiktok.com/api/post/item_list/'), false);
});
