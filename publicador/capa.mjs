// A capa do post no TikTok Studio (01/12/2026): ela NUNCA trava o post.
//
// O post 155 (01/12) parou três vezes no mesmo lugar: "Editar capa" abriu, o clique em "Enviar capa" não abriu a janela
// de arquivo, e o kit morreu esperando a `filechooser` (15 s). Vídeo, produto e legenda já estavam prontos. A capa é
// enfeite: sem ela o TikTok usa a dele (um quadro do vídeo). Então:
//   1. o campo de arquivo do diálogo, direto (sem depender da janela do sistema abrir);
//   2. sem campo, o botão "Enviar capa" + a janela de arquivo, como antes;
//   3. nada deu: fecha o diálogo da capa (Cancelar, ou Esc) e o post segue com a capa padrão.
// O motivo vai só para as etapas (texto fixo, sem a mensagem crua do Playwright: o operário lê o ERRO do kit para decidir
// se repete, e uma capa pulada não é erro).
//   node --test publicador/teste/capa.test.mjs

const esperaPadrao = (ms) => new Promise((r) => setTimeout(r, ms));

/** O diálogo aberto que é o da capa (tem "capa"/"cover" no texto), ou `null`. */
async function dialogoDaCapa(page) {
  const dlg = page.locator('[role=dialog]').last();
  if (!(await dlg.isVisible().catch(() => false))) return null;
  const texto = await dlg.innerText().catch(() => '');
  return /cover|capa/i.test(texto) ? dlg : null;
}

/**
 * Troca a capa pelo arquivo `arquivo`. Lança se não deu (quem chama decide: `capaSemTravar`).
 * `T`: os textos do kit (`editCover`, `uploadCover`, `save`). `esperar`: injetável nos testes.
 */
export async function trocarCapa(page, arquivo, T, { esperar = esperaPadrao, janelaMs = 15000 } = {}) {
  await page.getByText(T.editCover).first().click({ timeout: 20000 });
  await esperar(3500);
  const cap = page.locator('[role=dialog]').last();
  const campo = cap.locator('input[type=file]');
  if (await campo.count().catch(() => 0)) {
    await campo.first().setInputFiles(arquivo, { timeout: janelaMs });
  } else {
    const [fc] = await Promise.all([
      page.waitForEvent('filechooser', { timeout: janelaMs }),
      cap.getByText(T.uploadCover).first().click({ timeout: janelaMs }),
    ]);
    await fc.setFiles(arquivo);
  }
  await esperar(4500);
  await cap.getByRole('button', { name: T.save }).click({ timeout: 15000 });
  await esperar(2500);
}

/** Fecha o diálogo da capa, se ficou aberto: Cancelar (ou Esc), até 3 vezes. `true` = não sobrou diálogo da capa. */
export async function fecharDialogoDaCapa(page, T, { esperar = esperaPadrao } = {}) {
  for (let i = 0; i < 3; i++) {
    const dlg = await dialogoDaCapa(page);
    if (!dlg) return true;
    const cancelar = dlg.getByRole('button', { name: T.cancel });
    if (await cancelar.isVisible().catch(() => false)) await cancelar.click({ timeout: 5000 }).catch(() => {});
    else await page.keyboard.press('Escape').catch(() => {});
    await esperar(1200);
  }
  return !(await dialogoDaCapa(page));
}

/**
 * A capa sem travar o post: tenta `trocarCapa`; se falhar, fecha o diálogo e devolve `{ ok: false, motivo }` com um
 * motivo de texto fixo. Nunca lança.
 */
export async function capaSemTravar(page, arquivo, T, opcoes = {}) {
  try {
    await trocarCapa(page, arquivo, T, opcoes);
    return { ok: true };
  } catch (e) {
    const msg = String(e?.message || e);
    const motivo = /filechooser/i.test(msg) ? 'a janela de arquivo da capa não abriu'
      : /setInputFiles/i.test(msg) ? 'o campo de arquivo da capa não aceitou a imagem'
        : 'a tela da capa não respondeu';
    const fechou = await fecharDialogoDaCapa(page, T, opcoes).catch(() => false);
    return { ok: false, motivo, fechou };
  }
}
