// Publica (ou agenda) um post no TikTok pelo TikTok Studio: COM o produto do TikTok Shop no carrinho ou, desde 08/12/2026, SEM produto.
// Uso: node publicador/tiktok.mjs <post.json> [--porta 9333]
// post.json: {arquivo, legenda, marca, hashtags, produtoId?, nomeProduto?, semProduto?: true, capa?, quando?: "agora"|"AAAA-MM-DD HH:mm" (Brasília),
//             conteudoDeMarca?: true, conteudoIA?: true, contaEsperada?: "@usuario", seco?: true}
// O PRODUTO É OPCIONAL (08/12/2026): os vídeos da própria marca não têm produto do TikTok Shop e saem por este mesmo kit. Com `produtoId` e
// `nomeProduto` (sempre juntos) = o fluxo de sempre, sem nenhuma mudança. Com `semProduto: true` (o booleano) e sem os dois = post SEM produto: o
// passo do produto é pulado inteiro e a saída diz `produto: "sem produto"`. O resto é erro de uso, código 2: nem o produto nem o `semProduto` (a
// TRAVA: faltar o produto não basta, e quem o esqueceu continua barrado), só um dos dois campos, ou o `semProduto` junto do produto. A regra mora
// em `post.mjs` (pura, com teste).
// Saída: um JSON com o que foi feito. Código de saída 0 só se o post foi concluído (ou, em "seco", montado até o fim).
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { args, porta as qualPorta, conectar, esperar, motivoDoMinutoFora, sessaoDoTikTok } from './comum.mjs';
import { agendarPorCampos, dataIso, ehDataIso, ehHora, valoresDosCampos } from './agenda-campos.mjs';
import { capaSemTravar } from './capa.mjs';
import { CHECAGEM_PULADA, PAROU_CHECAGEM_DEMOROU, SEM_ESPERAR_A_CHECAGEM, chaveLigada, comRotulosDoDialogo, comSondaDasChaves, decisaoNoDialogo, desfechoDaChecagem, duracaoDaEspera, erroDaChecagem, esperaAChecagem, fimDoPrazo, marcarChaveDaChecagem, passoDaChave, sondarChaves, textoDaChave } from './checagem.mjs';
import { estadoNaLista, exigenciasDaLinha, lerLinhaDoPost, medidaDaLista, procurarRolando, resultadoDaLista, somarRolagens } from './lista.mjs';
import { marcarChaveDoAvisoIA, paradaDoAvisoIA, passoDoAvisoIA, pedeAvisoIA } from './aviso-ia.mjs';
import { SEM_PRODUTO, legendaBate, leituraDoPost } from './post.mjs';
import { ROTA_DO_POST, leituraDaRede } from './rede.mjs';

const { flags, resto } = args();
const prazo = fimDoPrazo(); // o fim da rodada, quando o operário da Naper o manda (NAPER_FIM_EM); sozinho, sem prazo
const r = { etapas: [] };
const log = (m) => { r.etapas.push(m); process.stderr.write('· ' + m + '\n'); };
const fim = (code, extra = {}) => { Object.assign(r, extra); console.log(JSON.stringify(r, null, 1)); process.exit(code); };
const escRx = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

if (!resto[0]) fim(2, { ok: false, erro: 'Uso: node publicador/tiktok.mjs <post.json>' });
let c;
try { c = JSON.parse(fs.readFileSync(resto[0], 'utf8')); } catch (e) { fim(2, { ok: false, erro: 'Não consegui ler o JSON do post: ' + e.message }); }
// O que falta e o produto opcional (os dois campos, ou o `semProduto: true`) saem da `leituraDoPost` (`post.mjs`); o disco segue conferido aqui, na ordem de sempre.
const leitura = leituraDoPost(c);
if (leitura.erro) fim(2, { ok: false, erro: leitura.erro });
const { comProduto } = leitura;
c = leitura.post;
// Sem produto, toda saída deste post diz isso com todas as letras, também a que para antes de postar. Com produto, nada muda na saída.
if (!comProduto) r.produto = SEM_PRODUTO;
if (!fs.existsSync(c.arquivo)) fim(2, { ok: false, erro: 'Vídeo não encontrado: ' + c.arquivo });
if (c.capa && !fs.existsSync(c.capa)) fim(2, { ok: false, erro: 'Capa não encontrada: ' + c.capa });
for (const aviso of leitura.avisos) log(aviso);
const hashtags = (Array.isArray(c.hashtags) ? c.hashtags : String(c.hashtags || '').split(/\s+/)).filter(Boolean).map((t) => (t.startsWith('#') ? t : '#' + t));
const agendar = !!c.quando && c.quando !== 'agora';
let alvo = null;
if (agendar) {
  const m = String(c.quando).match(/^(\d{4})-(\d{2})-(\d{2})[ T](\d{2}):(\d{2})$/);
  if (!m) fim(2, { ok: false, erro: '"quando" deve ser "agora" ou "AAAA-MM-DD HH:mm" (horário de Brasília).' });
  alvo = { ano: +m[1], mes: +m[2], dia: +m[3], hh: m[4], mm: m[5] };
  // O minuto fora do passo de 5 não existe na lista do TikTok: para AQUI, antes do Chrome e do envio do vídeo. Antes, a variante de
  // opções só parava no timeout de 30 s do `scrollIntoViewIfNeeded` ("Minutes 28"), com o erro técnico cru, e cada nova tentativa
  // subia o vídeo de novo. É `parou` (a parada com motivo), não `erro`: não há o que tentar de novo com o mesmo horário.
  const foraDoPasso = motivoDoMinutoFora(alvo.hh, alvo.mm);
  if (foraDoPasso) fim(6, { ok: false, parou: foraDoPasso });
}
r.video = path.basename(c.arquivo);

const MESES = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const MESES_PT = ['jan', 'fev', 'mar', 'abr', 'mai', 'jun', 'jul', 'ago', 'set', 'out', 'nov', 'dez'];
const MESES_LONGO_PT = ['janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho', 'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro'];
const MESES_LONGO = ['january', 'february', 'march', 'april', 'may', 'june', 'july', 'august', 'september', 'october', 'november', 'december'];
const rx = (...ts) => new RegExp('^\\s*(' + ts.join('|') + ')\\s*$', 'i');
// Textos do TikTok Studio em inglês (?lang=en); alternativas em português quando conhecidas.
const T = {
  uploaded: /Uploaded|Enviado|Carregado/i,
  addLink: /Add link|Adicionar link/i,
  add: rx('\\+?\\s*Add', 'Adicionar'), next: rx('Next', 'Avançar', 'Próximo'), cancel: rx('Cancel', 'Cancelar'),
  select: rx('Select', 'Selecionar'), products: rx('Products', 'Produtos'),
  discard: rx('Discard', 'Descartar'), save: rx('Save', 'Salvar'), post: rx('Post', 'Publicar'), schedule: rx('Schedule', 'Agendar', 'Programar'),
  editCover: /Edit cover|Editar capa/i, uploadCover: /Upload cover|Enviar capa|Carregar capa/i,
  showMore: rx('Show more', 'Mostrar mais', 'Exibir mais'), disclose: /Disclose post content|Divulgar conte[uú]do/i, branded: /Branded content|Conte[uú]do de marca/i,
  checking: /Checking in progress|Verificação em andamento|Verificando/i, checkLite: /Content check lite|Verifica[cç][aã]o de conte[uú]do/i,
  limiteChecagem: /reached your check limit|limite de verifica/i,
  // O botão que confirma o "Continue to post?" (o kit nunca espera a checagem: confirma e segue).
  continuar: rx('Post', 'Post now', 'Post anyway', 'Continue', 'Publicar', 'Publicar agora', 'Continuar', 'Postar'),
  quemVe: /Who can see this post|Quem pode ver/i, quando: /When to post|Quando postar|Quando publicar/i,
};

let browser; let ctx; let page;
async function limpar() { try { if (page && !flags.manter) await page.close(); } catch { /* ok */ } try { await browser?.close(); } catch { /* ok */ } }
async function parar(code, extra) { await limpar(); fim(code, extra); }

async function fecharAvisos(p) {
  for (const nome of ['Turn on', 'Got it', 'Allow', 'Ativar', 'Entendi', 'Permitir']) {
    const b = p.getByRole('button', { name: new RegExp('^' + nome + '$', 'i') }).last();
    if (await b.isVisible().catch(() => false)) { await b.click().catch(() => {}); await esperar(1200); }
  }
}
async function descartar(p) {
  const d = p.getByRole('button', { name: T.discard }).first();
  if (await d.isVisible().catch(() => false)) {
    await d.click(); await esperar(1200);
    const cf = p.getByRole('button', { name: T.discard }).last();
    if (await cf.isVisible().catch(() => false)) await cf.click().catch(() => {});
  }
}
async function foto(nome) {
  const dir = path.join(os.tmpdir(), 'naper-studio'); fs.mkdirSync(dir, { recursive: true });
  const f = path.join(dir, nome); await page.screenshot({ path: f, fullPage: true }).catch(() => {}); return f;
}
function gerarCapa() {
  const dur = spawnSync('ffprobe', ['-v', 'error', '-show_entries', 'format=duration', '-of', 'csv=p=0', c.arquivo], { encoding: 'utf8' });
  const d = parseFloat((dur.stdout || '').trim());
  if (!(d > 0)) return null;
  const out = path.join(os.tmpdir(), 'naper-studio', 'capa-' + Date.now() + '.jpg'); fs.mkdirSync(path.dirname(out), { recursive: true });
  const f = spawnSync('ffmpeg', ['-y', '-v', 'error', '-ss', String(d / 2), '-i', c.arquivo, '-frames:v', '1', '-q:v', '2', out], { encoding: 'utf8' });
  return f.status === 0 && fs.existsSync(out) ? out : null;
}

try { ({ browser, ctx } = await conectar(qualPorta(flags))); } catch (e) { fim(1, { ok: false, erro: e.message }); }

try {
  page = await ctx.newPage();
  await page.setViewportSize({ width: 1440, height: 1000 }).catch(() => {});

  // 0) Conta: confere antes de tudo.
  await page.goto('https://www.tiktok.com/tiktokstudio/upload?lang=en', { waitUntil: 'domcontentloaded' });
  await esperar(6000);
  const sessao = await sessaoDoTikTok(page);
  const quem = sessao.username;
  r.conta = quem ? '@' + quem : null;
  // NÃO DEU PARA SABER ≠ SEM LOGIN (29/11/2026): o "sem login" é só quando o TikTok mandou a página para o login. A
  // sonda que não respondeu tem o seu motivo — ele não começa com "sem login", então ninguém é mandada permitir de novo.
  if (!quem && !sessao.deslogada) await parar(3, { ok: false, parou: 'não consegui conferir a conta do TikTok: a página não respondeu depois de 3 tentativas. Nada foi postado.' });
  if (!quem) await parar(3, { ok: false, parou: 'sem login: o TikTok não está logado neste Chrome. Rode "node publicador/chrome.mjs --login tiktok", entre na conta e tente de novo. Nada foi postado.' });
  if (c.contaEsperada && c.contaEsperada.replace(/^@/, '').toLowerCase() !== quem.toLowerCase()) {
    await parar(3, { ok: false, parou: `conta errada: logada @${quem}, esperada ${c.contaEsperada}. Nada foi postado.` });
  }
  // As marcas "etapa: …" (27/11/2026): o operário põe a hora em cada linha do stderr, e o tempo entre duas marcas é a
  // duração da etapa — é assim que se mede onde vão os minutos de um post. Só registram: nada muda no que o post faz.
  log('etapa: conta conferida');
  log('conta @' + quem);

  // 1) Upload. A página às vezes carrega pela metade (em branco): recarrega e tenta de novo, até 3 vezes.
  for (let t = 1; ; t++) {
    try {
      // Rascunho não salvo de uma tentativa anterior ("A video you were editing wasn't saved"): o upload trava até descartar.
      if (await page.getByText(/wasn.t saved|não foi salvo/i).first().isVisible().catch(() => false)) { await descartar(page); await esperar(2500); log('rascunho anterior descartado'); }
      await page.locator('input[type=file]').first().waitFor({ state: 'attached', timeout: 45000 });
      // 240 s (21/11/2026): numa máquina de 2 processadores o envio de um vídeo de ~30 MB passou de 45 s e falhou 5 vezes seguidas;
      // com folga passou em 3 a 5 min no total. 3 tentativas × 240 s ainda cabem no prazo do operário (25 min).
      await page.locator('input[type=file]').first().setInputFiles(c.arquivo, { timeout: 240000 });
      break;
    } catch (e) {
      if (t >= 3) throw e;
      log('a página de upload não respondeu; recarregando (tentativa ' + (t + 1) + ' de 3)');
      await page.goto('https://www.tiktok.com/tiktokstudio/upload?lang=en', { waitUntil: 'domcontentloaded' }).catch(() => {}); await esperar(8000);
    }
  }
  let subiu = false;
  for (let i = 0; i < 150; i++) { await esperar(2000); if (T.uploaded.test(await page.locator('body').innerText().catch(() => ''))) { subiu = true; break; } }
  if (!subiu) await parar(4, { ok: false, parou: 'o upload do vídeo não terminou em 5 minutos. Nada foi postado.' });
  await esperar(2500); await fecharAvisos(page); log('vídeo enviado');

  // 2) Produto primeiro: precisa estar Active e com estoque.
  // SEM PRODUTO (08/12/2026): o post.json com `semProduto: true` (e sem `produtoId` e `nomeProduto`) pula este passo INTEIRO — o "Add link" nem é
  // aberto e nada é buscado — e segue da legenda em diante, igual. É o caso dos vídeos da própria marca, que não têm produto do TikTok Shop.
  if (comProduto) {
    await page.getByText(T.addLink).first().scrollIntoViewIfNeeded().catch(() => {});
    await page.locator('button').filter({ hasText: T.add }).first().click();
    await esperar(2000);
    // O tipo do link: em umas contas a janela vem com "Select" (abre a lista e escolhe "Products"); em outras já vem com
    // "Products" escolhido (23/11/2026: a conta da Ana — "Add link · Link type · Products · Cancel · Next" — e o clique no
    // "Select" que não existia derrubava todo post). Já escolhido, segue direto para o "Next".
    const janelaDoLink = page.locator('[role=dialog]').last();
    const jaEmProdutos = await janelaDoLink.getByText(T.products).first().isVisible().catch(() => false);
    const comSelect = await janelaDoLink.getByText(T.select).first().isVisible().catch(() => false);
    if (comSelect || !jaEmProdutos) {
      await janelaDoLink.getByText(T.select).click();
      await esperar(900);
      await page.getByText(T.products).last().click();
      await esperar(700);
    } else {
      log('tipo do link já em "Products"');
    }
    await page.locator('[role=dialog]').last().getByRole('button', { name: T.next }).click();
    await esperar(4000);
    const dlg = page.locator('[role=dialog]').last();
    const busca = dlg.locator('input[type=text], input:not([type])').first();
    await busca.fill(c.produtoId); await busca.press('Enter').catch(() => {});
    // ESPERA A LINHA, NÃO O RELÓGIO (26/11/2026, refeito sobre a main em 03/12): era `esperar(3500)` fixo, e a busca do
    // Studio que demorasse mais saía como "produto indisponível", com o vídeo já enviado. Agora até 15 s pela linha, e um
    // respiro para as colunas (status, estoque) desenharem.
    const linha = dlg.locator('tr, [class*=row]').filter({ hasText: c.produtoId }).first();
    if (await linha.waitFor({ state: 'visible', timeout: 15000 }).then(() => true, () => false)) await esperar(800);
    const textoLinha = (await linha.innerText().catch(() => '')).replace(/\s+/g, ' ').trim();
    r.produtoNoSeletor = textoLinha || 'NÃO ENCONTRADO';
    // TRÊS CAUSAS, TRÊS MOTIVOS: "não achei", "inativo" e "sem estoque" saíam com a MESMA frase, e em 26/11 foram 9 das 24
    // falhas de 48 h com o produto em estoque nos nossos retratos. Os três começam por "produto indisponível:" (o servidor
    // classifica por esse começo) e não citam a linha: o texto dela fica em `produtoNoSeletor`, e o motivo vai ao Discord.
    // E o estoque NÃO LIDO não barra mais: o número vem de um regex preso ao formato da linha (`R$ <preço> <estoque>`);
    // lido e zero = sem estoque; não lido = segue, porque a linha diz "Active", o sinal de disponibilidade do TikTok.
    const pararPeloProduto = async (causa) => {
      await dlg.getByRole('button', { name: T.cancel }).click().catch(() => {}); await esperar(1000);
      await descartar(page);
      await parar(5, { ok: false, parou: `produto indisponível: ${causa}: nada foi postado` });
    };
    if (!textoLinha) await pararPeloProduto('não achei o produto na busca do Studio (a linha dele não veio em 15 s)');
    // Sem letra antes: o `/Active|Ativo/i` de antes casava com "Inactive" e "Inativo" (e o inativo passava por ativo).
    if (!/(?<![a-z])(active|ativo)/i.test(textoLinha)) await pararPeloProduto('o produto não está ativo no Studio');
    const lido = (textoLinha.match(/R\$ [\d.,]+\s+(\d[\d.]*)\s/) || [])[1];
    if (lido !== undefined && Number(lido.replace(/\./g, '')) === 0) await pararPeloProduto('o produto está sem estoque no Studio');
    if (lido === undefined) log('estoque não lido na linha do produto; sigo porque ela diz Active');
    const marca = linha.locator('input[type=radio], input[type=checkbox], [role=radio], [role=checkbox], label').first();
    if (await marca.count()) await marca.click({ force: true }); else await linha.click();
    await esperar(700);
    await dlg.getByRole('button', { name: T.next }).click(); await esperar(2500);
    const d2 = page.locator('[role=dialog]').last();
    await d2.locator('input, textarea').first().fill(c.nomeProduto); await esperar(400);
    await d2.getByRole('button', { name: T.add }).click(); await esperar(2500);
    r.produtoNoPost = (await page.getByText(T.addLink).first().locator('xpath=ancestor::div[2]').innerText().catch(() => '')).replace(/\s+/g, ' ').replace(/Add link Add|Adicionar link Adicionar/i, '').trim() || c.nomeProduto;
    log('produto no carrinho: ' + r.produtoNoPost);
  } else {
    log('sem produto: o passo do produto foi pulado (o post.json pede semProduto: true)');
  }

  // 3) Legenda: texto + @marca (da lista) + hashtags (da lista), para virarem entidades de verdade.
  const ed = page.locator('.public-DraftEditor-content').first();
  await ed.scrollIntoViewIfNeeded();
  await ed.click(); await page.keyboard.press('Control+A'); await page.keyboard.press('Backspace'); await esperar(400);
  // Quebra de linha do Windows (CRLF) vira LF antes de digitar: o \r também é digitado como Enter, e cada linha em branco sairia
  // dobrada (lote do @naper.ai de 08/12/2026, legenda montada no Windows).
  await page.keyboard.type(c.legenda.replace(/\r\n?/g, '\n') + ' ', { delay: 25 });
  const marcaNome = (c.marca || '').replace(/^@/, '');
  if (marcaNome) {
    await page.keyboard.type('@' + marcaNome, { delay: 140 });
    const item = page.getByText(new RegExp('^' + escRx(marcaNome) + ' · ', 'i')).first();
    let achou = false;
    for (let i = 0; i < 16 && !achou; i++) { await esperar(500); achou = await item.isVisible().catch(() => false); }
    if (achou) await item.click();
    r.mencao = achou ? '@' + marcaNome + ' (escolhida na lista)' : 'NÃO ACHEI @' + marcaNome + ' na lista';
    await esperar(800);
  }
  r.hashtags = [];
  for (const t of hashtags) {
    await page.keyboard.type(' ' + t, { delay: 110 });
    const sug = page.locator('div, span').filter({ hasText: new RegExp('^#?' + escRx(t.replace('#', '')) + '$', 'i') });
    // A sugestão é a da LISTA, nunca o próprio texto da hashtag dentro do editor (08/12/2026, ensaio do @naper.ai): o "#awin" recém-digitado
    // casa com a mesma busca, e o clique nele pôs o cursor no meio da palavra; as hashtags seguintes entraram ali dentro e o fim da
    // legenda sumiu. A lista pode demorar: tenta por até 6 s.
    let ok = false;
    for (let tent = 0; tent < 6 && !ok; tent++) {
      await esperar(tent === 0 ? 2500 : 700);
      for (let i = (await sug.count()) - 1; i >= 0; i--) {
        const s = sug.nth(i);
        if (!(await s.isVisible().catch(() => false))) continue;
        if (await s.evaluate((el) => !!el.closest('[contenteditable="true"], .public-DraftEditor-content')).catch(() => true)) continue;
        const box = await s.boundingBox();
        if (box && box.y > 380) { await s.click(); ok = true; break; }
      }
    }
    if (!ok) await page.keyboard.press('Escape').catch(() => {});
    r.hashtags.push({ tag: t, escolhidaNaLista: ok });
    await esperar(600);
  }
  r.descricao = (await ed.innerText()).trim();
  r.entidades = ((await ed.innerHTML()).match(/class="mention"/g) || []).length;
  r.entidadesEsperadas = (marcaNome ? 1 : 0) + hashtags.length;
  if (r.entidades < r.entidadesEsperadas) log(`ATENÇÃO: só ${r.entidades} de ${r.entidadesEsperadas} menções/hashtags viraram entidades`);
  // A legenda que ficou no editor tem de ser a pedida, palavra por palavra (sem contar espaços, quebras de linha nem maiúsculas: `legendaBate`,
  // em `post.mjs`). Se não for, nada é postado: uma legenda embaralhada no ar é pior que post nenhum. O vídeo já subiu, então o rascunho é
  // DESCARTADO antes de parar (como no produto indisponível): sem isso sobrava na conta um rascunho com o vídeo, e a repetição enviava outro.
  // Código próprio, o 11 (o 6 é a parada do agendamento); o servidor e o operário classificam pela frase do `parou`, que começa sempre igual.
  const pedida = [c.legenda, marcaNome ? '@' + marcaNome : '', ...hashtags].filter(Boolean).join(' ').replace(/\s+/g, ' ').trim();
  r.legendaConfere = legendaBate(r.descricao, pedida);
  if (!r.legendaConfere) {
    r.foto = await foto('legenda-diferente.png');
    await page.keyboard.press('Escape').catch(() => {}); await esperar(500);
    await descartar(page);
    await parar(11, { ok: false, parou: 'a legenda no editor do TikTok não bate com a pedida (ver "descricao"): o rascunho foi descartado. Nada foi postado.', legendaPedida: pedida });
  }
  log('etapa: legenda escrita');

  // 4) Capa: a da criadora, ou um quadro do meio do vídeo (ffmpeg).
  let capa = c.capa; let capaGerada = false;
  if (!capa) { capa = gerarCapa(); capaGerada = !!capa; if (!capa) log('sem capa: ffmpeg indisponível, ficou a capa padrão do TikTok'); }
  if (capa) {
    // Nunca trava o post (01/12/2026, post 155): sem capa, fica a padrão do TikTok (`capa.mjs`).
    const rc = await capaSemTravar(page, capa, T);
    if (rc.ok) r.capa = path.basename(capa) + (capaGerada ? ' (quadro do meio do vídeo)' : '');
    else { r.capaPadrao = rc.motivo; log(`capa padrão do TikTok: ${rc.motivo}` + (rc.fechou ? '' : ' (o diálogo da capa não fechou)')); }
  }
  log('etapa: capa');

  // 5) Conteúdo de marca. Só com `true`, o booleano (08/12/2026), que é o que o README sempre mostrou e o que o operário da Naper manda: antes,
  // qualquer valor ligado marcava as duas chaves, até o texto "false".
  const mais = page.getByText(T.showMore).first();
  if (await mais.isVisible().catch(() => false)) { await mais.click(); await esperar(1200); }
  if (c.conteudoDeMarca === true) {
    const sw = page.getByText(T.disclose).first().locator('xpath=ancestor::div[1]').locator('[role=switch], input[type=checkbox]').first();
    if (await sw.count()) await sw.click({ force: true });
    else await page.getByText(T.disclose).first().locator('xpath=following::*[@role="switch" or self::input][1]').click({ force: true });
    await esperar(1200);
    const bc = page.getByText(T.branded).first();
    await bc.locator('xpath=preceding::input[@type="checkbox"][1]').click({ force: true }); await esperar(1200);
    r.conteudoDeMarca = await bc.locator('xpath=ancestor::*[.//input[@type="checkbox"]][1]//input[@type="checkbox"]').first().isChecked().catch(() => null);
  }
  // 5b) Aviso de conteúdo gerado por IA (23/12/2026). Só com `conteudoIA: true`, o booleano; sem ele nada disto roda. Liga a chave, confirma um eventual
  // diálogo e LÊ A CHAVE DE VOLTA: se não achou, não ligou ou não deu para ler, o rascunho é descartado e nada é postado (código 12).
  const lerAvisoIA = async () => passoDoAvisoIA(await page.evaluate(marcarChaveDoAvisoIA).catch(() => ({ achou: false })));
  const pararSemAvisoIA = async (motivo) => {
    r.avisoIA = 'não ligado: ' + motivo; r.foto = await foto('aviso-ia.png');
    await page.keyboard.press('Escape').catch(() => {}); await esperar(500);
    await descartar(page);
    await parar(12, { ok: false, parou: paradaDoAvisoIA(motivo) });
  };
  if (pedeAvisoIA(c)) {
    const mais2 = page.getByText(T.showMore).first();
    if (await mais2.isVisible().catch(() => false)) { await mais2.click(); await esperar(1200); }
    let passo = await lerAvisoIA();
    if (passo === 'nao-achou') await pararSemAvisoIA('a chave não foi encontrada ou não deu para ler o estado');
    if (passo === 'clicar') {
      await page.locator('[data-naper-chave="ia"]').first().scrollIntoViewIfNeeded().catch(() => {});
      await page.locator('[data-naper-chave="ia"]').first().click({ force: true }).catch(() => {}); await esperar(1500);
      // Um diálogo ao ligar: confirma pelo botão que liga/entende; os rótulos vistos ficam na saída.
      const dialogo = page.locator('[role=dialog]').last();
      if (await dialogo.isVisible().catch(() => false)) {
        const rotulos = await dialogo.getByRole('button').allInnerTexts().catch(() => []);
        r.avisoIADialogo = (await dialogo.innerText().catch(() => '')).replace(/\s+/g, ' ').trim().slice(0, 160) + ' [' + rotulos.map((s) => s.replace(/\s+/g, ' ').trim()).filter(Boolean).join(' | ') + ']';
        const ok = dialogo.getByRole('button', { name: rx('Turn on', 'Confirm', 'OK', 'Got it', 'Agree', 'Ativar', 'Confirmar', 'Entendi', 'Concordar', 'Ligar') }).first();
        if (await ok.isVisible().catch(() => false)) { await ok.click().catch(() => {}); await esperar(1500); }
      }
      passo = await lerAvisoIA();
    }
    if (passo !== 'ja-esta') await pararSemAvisoIA('a chave não ficou ligada depois do clique');
    r.avisoIA = 'ligado (lido de volta)';
    log('aviso de conteúdo gerado por IA ligado e lido de volta');
  }
  log('etapa: opções');

  // 6) Quando.
  if (agendar) {
    await page.getByText(T.schedule).first().click(); await esperar(1800); await fecharAvisos(page);
    const alvoTxt = `${MESES[alvo.mes - 1]} ${alvo.dia}, ${alvo.ano}`;
    // A tela em português (23/12/2026, conta do @naper.ai): "23 de dez de 2026", calendário "Dezembro 2026" e dias em `.DatePicker__day`.
    const alvoTxtPt = `${alvo.dia} de ${MESES_PT[alvo.mes - 1]} de ${alvo.ano}`;
    // naper-remendo-campos (26/11/2026): a variante NOVA do TikTok Studio usa CAMPOS de formulário ("2026-11-26", "19:35") e um
    // seletor de hora de duas colunas sem nome acessível (ver agenda-campos.mjs). A antiga (texto "Nov 26, 2026" e opções "Hours 21")
    // segue no else, como era. Quem decide é a própria tela: há campo HH:MM na seção "When to post"?
    const secaoQuando = page.getByText(rx('When to post', 'Quando postar', 'Quando publicar')).first().locator('xpath=ancestor::div[2]');
    if ((await valoresDosCampos(secaoQuando)).some(ehHora)) {
      const a = await agendarPorCampos(page, secaoQuando, alvo, { esperar });
      if (!a.ok) { r.foto = await foto('agendamento-campos.png'); await parar(6, { ok: false, parou: a.motivo }); }
      await page.getByText(T.quemVe).first().click().catch(() => {}); await esperar(700);
      // O que ficou nos campos DEPOIS de fechar o seletor é o que vale (o texto da seção não traz o valor dos campos).
      const valores = await valoresDosCampos(secaoQuando);
      const dataNoCampo = valores.find(ehDataIso) ?? '';
      const horaNoCampo = valores.find(ehHora) ?? '';
      r.agendamento = `${dataNoCampo} ${horaNoCampo}`.trim();
      r.agendamentoConfere = dataNoCampo === dataIso(alvo) && horaNoCampo === `${alvo.hh}:${alvo.mm}`;
    } else {
      const campoData = page.getByText(/^([A-Z][a-z]{2} \d{1,2}, \d{4}|\d{1,2} de [a-zç]{3,4}\.? de \d{4})$/i).first();
      if (await campoData.count()) {
        const atual = (await campoData.innerText()).trim();
        if (atual !== alvoTxt && atual !== alvoTxtPt) {
          await campoData.click(); await esperar(1000);
          for (let i = 0; i < 14; i++) {
            const cab = (await page.locator('[class*=calendar], [role=dialog], [role=grid]').allInnerTexts().catch(() => [])).join(' ').toLowerCase();
            if ((cab.includes(MESES_LONGO[alvo.mes - 1]) || cab.includes(MESES_LONGO_PT[alvo.mes - 1])) && cab.includes(String(alvo.ano))) break;
            const prox = (await page.locator('.DatePicker__nav[aria-label*=ext], .DatePicker__nav[aria-label*=róx]').count()) ? page.locator('.DatePicker__nav[aria-label*=ext], .DatePicker__nav[aria-label*=róx]').last() : page.locator('[class*=arrow-right], [class*=next], [aria-label*=ext]').last();
            if (!(await prox.count())) break;
            await prox.click().catch(() => {}); await esperar(500);
          }
          const dias = page.locator('[class*=calendar] [class*=day], [role=gridcell], .DatePicker__day').filter({ hasText: new RegExp('^' + alvo.dia + '$') });
          // Na grade os dias do mês vizinho aparecem nas pontas (29 e 30 do mês anterior no começo, 1 e 2 do seguinte no fim).
          await (alvo.dia >= 20 ? dias.last() : dias.first()).click().catch(() => {});
          await esperar(900);
        }
      }
      /* naper-remendo-hora */ const campoHora = page.getByText(/^\d{2}:\d{2}$/).first();
      /* naper-remendo-hora */ const controleHora = campoHora.locator('xpath=ancestor-or-self::*[self::button or @role="combobox" or @role="button" or contains(@class,"elect")][1]');
      /* naper-remendo-hora */ const listaAbriu = async () => (await page.getByRole('option', { name: 'Hours ' + alvo.hh }).count()) > 0;
      /* naper-remendo-hora */ await ((await controleHora.count()) ? controleHora.first() : campoHora).click().catch(() => {}); await esperar(1300);
      /* naper-remendo-hora */ if (!(await listaAbriu())) { await campoHora.click().catch(() => {}); await esperar(1300); }
      /* naper-remendo-hora */ if (!(await listaAbriu())) { await campoHora.locator('xpath=following::*[name()="svg" or contains(@class,"arrow") or contains(@class,"icon")][1]').click().catch(() => {}); await esperar(1300); }
      /* naper-remendo-hora */ if (!(await listaAbriu())) {
      /* naper-remendo-hora */   r.foto = await foto('lista-de-horas-nao-abriu.png');
      /* naper-remendo-hora */   await parar(6, { ok: false, parou: 'a lista de horas do TikTok não abriu (o campo do horário mudou nesta conta). Nada foi postado.' });
      /* naper-remendo-hora */ }
      const h = page.getByRole('option', { name: 'Hours ' + alvo.hh }); await h.scrollIntoViewIfNeeded(); await h.click(); await esperar(600);
      const m = page.getByRole('option', { name: 'Minutes ' + alvo.mm }); await m.scrollIntoViewIfNeeded(); await m.click(); await esperar(900);
      await page.getByText(T.quemVe).first().click().catch(() => {}); await esperar(700);
      r.agendamento = (await page.getByText(T.quando).first().locator('xpath=ancestor::div[3]').innerText().catch(() => '')).replace(/\s+/g, ' ').replace(/When to post Now Schedule /i, '').trim();
      r.agendamentoConfere = (r.agendamento.includes(alvoTxt) || r.agendamento.includes(alvoTxtPt)) && r.agendamento.includes(`${alvo.hh}:${alvo.mm}`);
    }
    if (!r.agendamentoConfere) { r.foto = await foto('agendamento-errado.png'); await parar(6, { ok: false, parou: `o agendamento no TikTok ("${r.agendamento}") não bate com o pedido (${c.quando}). Nada foi postado.` }); }
  } else r.agendamento = 'agora';
  r.quemVe = await page.getByText(T.quemVe).first().locator('xpath=following::*[1]').innerText().catch(() => '?');
  const botao = page.locator('button').filter({ hasText: agendar ? T.schedule : T.post }).first();
  r.botao = await botao.innerText().catch(() => '?');
  // A chave de IA lida DE NOVO na conferência final, já com o agendamento montado: nada de postar com ela caída.
  if (pedeAvisoIA(c) && (await lerAvisoIA()) !== 'ja-esta') await pararSemAvisoIA('a chave se desligou antes do clique final');
  r.foto = await foto('conferencia.png');
  log('etapa: horário e conferência');

  if (c.seco) await parar(0, { ok: true, seco: true, resultado: 'modo seco: tudo montado; parei antes de clicar em "' + r.botao + '". O rascunho foi fechado sem postar.' });

  // SONDA (05/12/2026, só leitura, NENHUM clique): o estado e o rótulo das chaves na área da checagem, do "Disclose post content" e do "Content
  // disclosure and ads settings". Vai no fim da `checagem`: é pelos posts reais que se aprende o seletor da chave a desmarcar.
  // A função mora em `checagem.mjs` (testada num DOM falso e serializada como o Playwright faz): o #16 a tinha aqui, com os nomes das áreas sem aspas.
  const sondaDasChaves = await page.evaluate(sondarChaves).catch(() => []);

  // 7) Publicar SEM esperar a checagem (regra final do Santiago, 05/12/2026): ela segue do lado do TikTok. A espera só volta pela trava do diálogo.
  const esperarChecagem = async (ms) => {
    const limite = Date.now() + ms; let st = '';
    const cancel = page.locator('[role=dialog]').last().getByRole('button', { name: T.cancel });
    if (await cancel.isVisible().catch(() => false)) { await cancel.click(); await esperar(1000); }
    while (Date.now() < limite) {
      st = (await page.getByText(T.checkLite).first().locator('xpath=ancestor::div[2]').innerText().catch(() => '')).replace(/\s+/g, ' ');
      if (T.limiteChecagem.test(await page.locator('body').innerText().catch(() => ''))) return 'LIMITE: ' + st.slice(0, 200);
      /* naper-remendo-retry */ if (/Something went wrong|Algo deu errado/i.test(st)) { log('a checagem do TikTok falhou ("Something went wrong"): clicando em Retry'); await page.getByText(/^\s*(Retry|Tentar novamente)\s*$/i).first().click().catch(() => {}); await esperar(10000); continue; }
      if (!T.checking.test(st)) break;
      await esperar(15000);
    }
    return st.slice(0, 200) || '(sem painel de checagem)';
  };
  // DESMARCAR E REPETIR (05/12/2026): a chave da checagem fica como a creator escolheu, e desligada se a checagem deu erro antes do clique
  // (`checagem.mjs`). Um diálogo ao mexer na chave NUNCA é confirmado às cegas: Cancel deixa a chave como estava (o caminho que já posta) e os rótulos
  // vão na `checagem`, como os do "Continue to post?" ensinaram o "Post now".
  const ajustarChaveDaChecagem = async () => {
    const painel = (await page.getByText(T.checkLite).first().locator('xpath=ancestor::div[2]').innerText().catch(() => '')).replace(/\s+/g, ' ');
    const erro = erroDaChecagem({ corpo: await page.locator('body').innerText().catch(() => ''), painel });
    const ligada = chaveLigada({ esperaChecagem: !verificacaoDesligada, erro });
    const antes = await page.evaluate(marcarChaveDaChecagem).catch(() => ({ achou: false, motivo: 'erro na leitura' }));
    const passo = passoDaChave({ ...antes, ligada });
    if (passo !== 'clicar') return textoDaChave({ ligada, passo, motivo: antes.motivo, erro });
    await page.locator('[data-naper-chave="checagem"]').first().click({ force: true }).catch(() => {});
    await esperar(1500);
    let rotulos = [];
    const dialogo = page.locator('[role=dialog]').last();
    if (await dialogo.isVisible().catch(() => false)) {
      rotulos = await dialogo.getByRole('button').allInnerTexts().catch(() => []);
      await dialogo.getByRole('button', { name: T.cancel }).first().click().catch(() => {}); await esperar(1000);
    }
    const depois = await page.evaluate(marcarChaveDaChecagem).catch(() => ({ achou: false }));
    const mudou = passoDaChave({ ...depois, ligada }) === 'ja-esta';
    log(`a chave da checagem do TikTok ${mudou ? (ligada ? 'foi ligada' : 'foi desligada') : 'não mudou'}`);
    return textoDaChave({ ligada, passo: mudou ? 'mudou' : 'nao-mudou', erro, rotulos });
  };
  let chaveDaChecagem = '';
  let concluido = false;
  let clicou = false; // o clique final em Publicar/Agendar saiu (depois dele, o post pode ter ido)
  // NUNCA ESPERA (05/12/2026): com ou sem a configuração da creator, o kit clica e confirma o "Continue to post?". Se o diálogo não tiver o botão que o
  // kit conhece, ele VOLTA a esperar a checagem (`decisaoNoDialogo`) até o fim deste post. O `semChecagem` do post.json diz que a creator NÃO ligou a
  // verificação: a chave da checagem vai desligada (`ajustarChaveDaChecagem`).
  let semEsperar = true;
  const verificacaoDesligada = !esperaAChecagem(c);
  let jaConfirmou = false;
  let rotulosDoDialogo = [];
  for (let tentativa = 1; tentativa <= 3 && !concluido; tentativa++) {
    // Com prazo (a máquina da Naper), a espera é cortada a tempo de descartar e responder (`checagem.mjs`).
    const ms = duracaoDaEspera({ agora: Date.now(), fim: prazo });
    if (ms <= 0) break;
    if (semEsperar) {
      await fecharAvisos(page); r.checagem = verificacaoDesligada ? CHECAGEM_PULADA : SEM_ESPERAR_A_CHECAGEM; log('sem esperar a checagem do TikTok: ela segue do lado do TikTok');
      // Depois do `fecharAvisos` (ele aperta "Turn on" nos avisos), uma vez só: o `semEsperar` não volta a valer nesta rodada.
      if (!chaveDaChecagem) chaveDaChecagem = await ajustarChaveDaChecagem();
    }
    else r.checagem = await esperarChecagem(ms);
    log('etapa: checagem do TikTok terminou');
    // O TikTok limita as checagens de conteúdo por dia ("You've reached your check limit for today"): sem a checagem, não posta.
    if (r.checagem.startsWith('LIMITE')) {
      await descartar(page); await esperar(1500);
      await parar(8, { ok: false, parou: 'limite diário de checagens do TikTok atingido ("Try again tomorrow"): o rascunho foi descartado e nada foi postado. Tente de novo mais tarde.' });
    }
    if (T.checking.test(r.checagem)) continue;
    const __tetoAgendados = { v: false };
    // A resposta do POST do clique final (rede.mjs): a leitura da rede vai ao resultado, e o teto de agendados é o status_code 3013021 dela.
    page.on('response', async (resp) => {
      try {
        if (!ROTA_DO_POST.test(resp.url())) return;
        const l = leituraDaRede({ http: resp.status(), json: await resp.json().catch(() => null) });
        Object.assign(r, l.campos);
        if (l.teto) __tetoAgendados.v = true;
      } catch {}
    });
    clicou = true;
    await botao.click();
    for (let i = 0; i < 20; i++) {
      await esperar(1500);
      if (__tetoAgendados.v || /only schedule up to|Exceeding the scheduled/i.test(await page.evaluate(() => document.body.innerText).catch(() => ''))) {
        log('o TikTok recusou o agendamento: limite de posts agendados (50) atingido; descartando o rascunho');
        await descartar(page); await esperar(1500);
        await parar(9, { ok: false, parou: 'limite de posts agendados do TikTok atingido ("You can only schedule up to 30 posts"): o rascunho foi descartado e nada foi agendado.' });
      }
      if (/tiktokstudio\/content/.test(page.url())) { concluido = true; break; }
      const dtxt = await page.locator('[role=dialog]').last().innerText().catch(() => '');
      if (/Continue to post|Continuar/i.test(dtxt)) {
        const dialogo = page.locator('[role=dialog]').last();
        if (semEsperar && rotulosDoDialogo.length === 0) rotulosDoDialogo = await dialogo.getByRole('button').allInnerTexts().catch(() => []);
        const confirmar = dialogo.getByRole('button', { name: T.continuar }).last();
        const decisao = decisaoNoDialogo({ semChecagem: semEsperar, temBotao: await confirmar.isVisible().catch(() => false), jaConfirmou });
        if (decisao === 'confirmar') {
          log('o TikTok perguntou "Continue to post?": confirmando (a creator autorizou sem a checagem)');
          jaConfirmou = true;
          await confirmar.click().catch(() => {});
          continue;
        }
        if (decisao === 'nao-clicar-de-novo') continue; // o desfecho fica para a lista de posts (ou "não confirmado")
        if (decisao === 'voltar-a-esperar') {
          // O primeiro clique não valeu (o TikTok perguntou): voltar ao caminho de sempre não duplica o post.
          log('o TikTok perguntou "Continue to post?" sem o botão que eu conheço: voltando a esperar a checagem');
          semEsperar = false;
          break;
        }
        log('o TikTok perguntou "Continue to post?": o clique não valeu; esperando a checagem'); break;
      }
    }
    // Sem a checagem (e sem ter voltado a esperá-la), um clique só: sem a lista de posts, o desfecho é "não confirmado" (conferir antes), nunca um segundo.
    if (semEsperar && !concluido) break;
  }
  r.checagem = comSondaDasChaves(comRotulosDoDialogo(r.checagem + chaveDaChecagem, rotulosDoDialogo), sondaDasChaves);
  const desfecho = desfechoDaChecagem({ concluido, clicou });
  // A checagem nunca terminou e o clique final não saiu: nada foi postado. Descarta o rascunho (não fica aberto na aba).
  if (desfecho === 'demorou') {
    log('a checagem do TikTok não terminou a tempo: descartando o rascunho');
    const f = await foto('checagem-demorou.png');
    await descartar(page); await esperar(1500);
    await parar(10, { ok: false, parou: PAROU_CHECAGEM_DEMOROU, foto: f });
  }
  if (desfecho === 'nao-confirmado') await parar(7, { ok: false, parou: 'não consegui confirmar: o TikTok não levou à lista de posts depois do clique. Confira em https://www.tiktok.com/tiktokstudio/content antes de tentar de novo (não duplique o post).', foto: await foto('nao-confirmado.png') });
  log('etapa: tela de posts');

  // 8) Só vale como postado quando aparece na lista.
  await esperar(7000);
  const trecho = c.legenda.slice(0, 40);
  /*
   * 🔴 A LINHA QUE CONTA, E ROLAR ATÉ ELA (05/12/2026, a conta 359). Os jobs 385 e 386 estavam agendados no TikTok, no horário certo,
   * e o kit respondeu "voltou para a lista mas ainda não vi o post nela": com ~50 agendados a lista carrega aos poucos e começa pelos
   * mais DISTANTES, então o post de hoje não estava no texto da página na primeira leitura (4 rolagens para aparecer, na lista real).
   * A busca do Studio, que era o plano B, demora a indexar post novo — os dois caminhos falhavam juntos, o rascunho ficava 24 h
   * bloqueado como incerto e a creator era mandada conferir um post que estava lá.
   *
   * Rolar, porém, alcança posts VELHOS: num agendamento, a linha publicada de um post antigo com a mesma legenda faria o resultado
   * virar "postado … já publicado" com `ok: true` — o job feito sem o post existir. Por isso a conferência exige a LINHA do post
   * pedido (`exigenciasDaLinha`): o dia, a hora e o fuso do agendamento, ou a data de hoje em "postar agora". Linha que não serve =
   * não achou: segue para a busca e, no fim, o servidor espera a conferência da T-135 — nunca dá `ok`.
   */
  const emBrasilia = new Date(Date.now() - 3 * 3_600_000);
  const exigencias = exigenciasDaLinha({ agendar, alvo, hoje: { mes: emBrasilia.getUTCMonth() + 1, dia: emBrasilia.getUTCDate(), ano: emBrasilia.getUTCFullYear() } });
  const conferirNaLista = async (onde, maxRolagens = 25, daBusca = false) => {
    if (r.naLista) return true;
    // A legenda inteira vai junto: é o que o `soAColuna` tira do texto antes de contar data e ano (legenda com "verão 2026" ou "até 10 de dez" não decide nada).
    const rol = await page.evaluate(procurarRolando, { trecho, legenda: c.legenda, ...exigencias, maxRolagens, pausaMs: 1200 }).catch(() => null);
    /*
     * A medida vai no resultado mesmo quando NÃO acha (o job 406 da conta 359): `datas: 0` é a lista que não carregou;
     * `candidatas` > 0 sem achar é a régua da linha recusando o que viu. O operário e o servidor repassam os três.
     *
     * 🪤 Só a da LISTA, e o MAIOR que ela já mostrou (a revisão da c3): a página da BUSCA é filtrada, então o `datas`
     * dela é pequeno por natureza e apagaria justamente o sinal do 406 ("a lista não trouxe linha nenhuma"). O maior
     * entre as leituras da lista responde o que interessa — ela chegou a renderizar alguma vez?
     *
     * 🪤 O `rolagens` segue a MESMA regra desde 06/12/2026 (`somarRolagens`): a busca também rola, e somar as rolagens
     * dela fazia um post achado pela busca chegar com "4 rolagens" sem a lista ter sido rolada nenhuma vez.
     */
    r.rolagens = somarRolagens(r, rol, daBusca);
    Object.assign(r, medidaDaLista(r, rol, daBusca));
    if (rol && rol.achou) { r.naLista = true; r.linhaNaLista = rol.linha; r.conferido = `${onde}, ${r.rolagens} rolagens`; }
    const comoFoi = !rol ? 'não deu para procurar'
      : rol.achou ? 'achei o post'
      : rol.candidatas > 0 ? `achei ${rol.candidatas} com a mesma legenda, nenhuma é a deste post`
      : rol.fim ? 'cheguei ao fim sem achar' : `não achei (${rol.motivo || 'ainda carregando'})`;
    log(`conferência na lista (${onde}): ${rol ? rol.rolagens : 0} rolagens, ${comoFoi}`);
    return !!(rol && rol.achou);
  };
  /*
   * A ORDEM É A DO MENOR TEMPO DE POD (05/12/2026, os jobs 390, 391, 406 e 407 da conta 359): a leitura curta, a BUSCA e só então a rolagem.
   * O que o campo mostrou: nos quatro casos quem achou foi a busca, e no 390 e no 391 as 25 rolagens (~2 min de pod) não acharam nada, porque a
   * lista é virtualizada e o salto ao fundo pulava o meio. Rolar continua sendo o caminho do agendado que está no meio da lista — mas depois.
   * A régua da linha é a mesma nos três caminhos: só a linha DESTE post conta, então mudar a ordem não cria falso positivo.
   */
  const palavras = c.legenda.replace(/[^\p{L}\p{N}\s]/gu, ' ').split(/\s+/).filter((w) => w.length > 2);
  const buscas = [palavras.slice(0, 4).join(' '), palavras.slice(3, 7).join(' ')].filter(Boolean); // a busca às vezes falha com acento
  for (let rodada = 1; rodada <= 3 && !r.naLista; rodada++) {
    if (rodada > 1) {
      await esperar(45000); await page.goto('https://www.tiktok.com/tiktokstudio/content?lang=en', { waitUntil: 'domcontentloaded' }).catch(() => {}); await esperar(7000);
    }
    // 1. A lista como está, sem rolar: o post de "postar agora" costuma estar no topo, e isso custa uma leitura.
    if (await conferirNaLista(`lista, rodada ${rodada}`, 0)) break;
    // 2. A busca do Studio.
    const busca = page.getByPlaceholder(/Search for post description|Pesquisar/i).first();
    const temBusca = await busca.isVisible().catch(() => false);
    if (temBusca) {
      const limpar = async () => { await busca.click(); await page.keyboard.press('Control+A'); await page.keyboard.press('Backspace'); };
      for (const q of buscas) {
        if (r.naLista) break;
        await limpar();
        await busca.type(q, { delay: 20 }); await page.keyboard.press('Enter'); await esperar(5000);
        // `daBusca`: a página filtrada não sobrescreve a medida da LISTA (ver `medidaDaLista`).
        await conferirNaLista(`busca "${q}" (rodada ${rodada})`, 2, true);
      }
      if (r.naLista) break;
      // 🪤 Limpar a busca ANTES de rolar: a lista filtrada não é a lista, e rolar nela não acha nada.
      await limpar(); await page.keyboard.press('Enter'); await esperar(4000);
    }
    // 3. A rolagem em passos: o caminho do agendado que está no MEIO da lista.
    if (await conferirNaLista(`rolando, rodada ${rodada}`, 25)) break;
  }
  log(r.naLista ? 'etapa: conferido na lista' : 'etapa: não apareceu na lista');
  // O estado REAL na lista (`lista.mjs`): agendado = data futura com "(GMT-3)"; publicado = sem o fuso, com as views. Sem ler, fica a intenção, como antes.
  if (r.naLista) {
    if (!r.linhaNaLista) r.linhaNaLista = await page.evaluate(lerLinhaDoPost, trecho).catch(() => null);
    r.estadoNaLista = estadoNaLista(r.linhaNaLista);
    log(`estado na lista: ${r.estadoNaLista ?? 'não lido'}`);
  }
  r.ondeConferir = 'https://www.tiktok.com/tiktokstudio/content';
  r.foto = await foto('lista-posts.png');
  await parar(r.naLista ? 0 : 8, { ok: r.naLista, resultado: r.naLista ? resultadoDaLista({ agendar, estado: r.estadoNaLista }) : 'voltou para a lista mas ainda não vi o post nela; confira em ' + r.ondeConferir });
} catch (e) {
  let f = null; try { f = await foto('erro.png'); } catch { /* ok */ }
  await parar(1, { ok: false, erro: String(e.message).split('\n')[0], foto: f, dica: 'Nada foi confirmado. Confira a aba do TikTok Studio antes de repetir.' });
}
