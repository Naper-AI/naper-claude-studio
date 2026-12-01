// A capa nunca trava o post (01/12/2026, post 155). Página de mentira, sem Chrome nem rede.
//   node --test publicador/teste/capa.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';

import { capaSemTravar } from '../capa.mjs';

const T = {
  editCover: /Edit cover|Editar capa/i, uploadCover: /Upload cover|Enviar capa|Carregar capa/i,
  save: /^\s*(Save|Salvar)\s*$/i, cancel: /^\s*(Cancel|Cancelar)\s*$/i,
};
const rapido = { esperar: async () => {}, janelaMs: 50 };
const timeout = (o) => Object.assign(new Error(`${o}: Timeout 50ms exceeded`), { name: 'TimeoutError' });

/**
 * O TikTok Studio de mentira. `campo`: o diálogo tem `input[type=file]`; `janelaAbre`: o botão "Enviar capa" abre a
 * janela de arquivo; `editarFalha`: o "Editar capa" não acha nada; `cancelarFecha`: o Cancelar fecha o diálogo.
 */
function studio({ campo = false, janelaAbre = true, editarFalha = false, cancelarFecha = true } = {}) {
  const s = { aberto: false, arquivo: null, salvou: false, cancelou: 0, esc: 0 };
  let janela = null;
  const dialogo = {
    isVisible: async () => s.aberto,
    innerText: async () => (s.aberto ? 'Edit cover\nUpload cover\nCancel\nSave' : ''),
    locator: (sel) => {
      assert.equal(sel, 'input[type=file]');
      return {
        count: async () => (s.aberto && campo ? 1 : 0),
        first: () => ({ setInputFiles: async (f) => { s.arquivo = f; } }),
      };
    },
    getByText: (rx) => ({ first: () => ({ click: async () => {
      assert.ok(rx.test('Upload cover'));
      if (janelaAbre && janela) janela.resolve({ setFiles: async (f) => { s.arquivo = f; } });
    } }) }),
    getByRole: (papel, { name }) => ({
      isVisible: async () => s.aberto,
      click: async () => {
        if (name.test('Save')) { s.salvou = true; s.aberto = false; }
        else if (name.test('Cancel')) { s.cancelou++; if (cancelarFecha) s.aberto = false; }
      },
    }),
  };
  const page = {
    estado: s,
    getByText: (rx) => ({ first: () => ({ click: async () => {
      assert.ok(rx.test('Edit cover'));
      if (editarFalha) throw timeout('locator.click');
      s.aberto = true;
    } }) }),
    locator: (sel) => { assert.equal(sel, '[role=dialog]'); return { last: () => dialogo }; },
    waitForEvent: (ev, { timeout: ms }) => {
      assert.equal(ev, 'filechooser');
      return new Promise((resolve, reject) => {
        janela = { resolve };
        setTimeout(() => reject(timeout('page.waitForEvent: waiting for event "filechooser"')), ms);
      });
    },
    keyboard: { press: async (k) => { if (k === 'Escape') { s.esc++; s.aberto = false; } } },
  };
  return page;
}

test('o campo de arquivo do diálogo: capa trocada sem depender da janela', async () => {
  const p = studio({ campo: true, janelaAbre: false });
  assert.deepEqual(await capaSemTravar(p, '/x/capa.jpg', T, rapido), { ok: true });
  assert.equal(p.estado.arquivo, '/x/capa.jpg');
  assert.equal(p.estado.salvou, true);
});

test('sem campo: o botão e a janela de arquivo, como antes', async () => {
  const p = studio({ campo: false, janelaAbre: true });
  assert.deepEqual(await capaSemTravar(p, '/x/capa.jpg', T, rapido), { ok: true });
  assert.equal(p.estado.arquivo, '/x/capa.jpg');
  assert.equal(p.estado.salvou, true);
});

test('o post 155: a janela não abre → fecha o diálogo e segue com a capa padrão (não lança)', async () => {
  const p = studio({ campo: false, janelaAbre: false });
  const rc = await capaSemTravar(p, '/x/capa.jpg', T, rapido);
  assert.equal(rc.ok, false);
  assert.equal(rc.motivo, 'a janela de arquivo da capa não abriu');
  assert.equal(rc.fechou, true);
  assert.equal(p.estado.cancelou, 1);
  assert.equal(p.estado.aberto, false);
  assert.equal(p.estado.salvou, false);
  assert.doesNotMatch(rc.motivo, /filechooser|setInputFiles|fileChooser/i, 'o operário não pode ler a capa pulada como erro do passo do arquivo');
});

test('o "Editar capa" não acha nada: não sobra diálogo, segue', async () => {
  const p = studio({ editarFalha: true });
  const rc = await capaSemTravar(p, '/x/capa.jpg', T, rapido);
  assert.deepEqual(rc, { ok: false, motivo: 'a tela da capa não respondeu', fechou: true });
  assert.equal(p.estado.cancelou, 0);
});

test('o Cancelar não fecha: tenta 3 vezes e diz que não fechou', async () => {
  const p = studio({ campo: false, janelaAbre: false, cancelarFecha: false });
  const rc = await capaSemTravar(p, '/x/capa.jpg', T, rapido);
  assert.equal(rc.ok, false);
  assert.equal(rc.fechou, false);
  assert.equal(p.estado.cancelou, 3);
});
