// A variante "campos" do agendamento (26/11/2026), contra uma CÓPIA da estrutura que o TikTok Studio mostrou numa conta real:
// campos somente-leitura ("19:35", "2026-11-26"), seletor de hora de duas colunas sem nome acessível e calendário com
// "November / 2026" e duas setas. Roda num Chrome de verdade (o da máquina); sem Chrome, os testes são pulados.
//   node --test publicador/teste/agenda-campos.test.mjs
import { after, test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { chromium } from 'playwright-core';

import { agendarPorCampos, escolherDataPorTexto, temAData, valoresDosCampos } from '../agenda-campos.mjs';

const CHROME = [
  process.env.CHROME_PATH,
  'C:/Program Files/Google/Chrome/Application/chrome.exe',
  '/usr/bin/google-chrome',
  '/usr/bin/chromium',
].find((p) => p && fs.existsSync(p));

const MESES = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];

/** A página de mentira, com a mesma árvore e as mesmas classes da tela de verdade. */
function pagina({ fechaAoEscolherHora = false, listaQuebrada = false, vizinhos = false } = {}) {
  return `<!doctype html><html><body>
<div style="height:400px"></div>
<div id="secao"><div><span>When to post</span></div>
  <div class="schedule-radio-container"><label><input class="Radio__input" type="radio" name="q" value="post_now">Now</label>
  <label><input class="Radio__input" type="radio" name="q" value="schedule" checked>Schedule</label></div>
  <div class="TUXFormField TUXTextInput" style="position:relative"><div class="TUXInputBox"><div class="TUXTextInputCore"><input id="hora" class="TUXTextInputCore-input" readonly value="19:35"></div></div>
    <div id="tp" class="tiktok-timepicker-time-picker-container" style="display:none;z-index:10;position:absolute;left:0;bottom:36px;background:#fff">
      <div class="tiktok-timepicker-time-scroll-container" id="colH" style="height:120px;overflow:auto"></div>
      <div class="tiktok-timepicker-time-scroll-container" id="colM" style="height:120px;overflow:auto"></div></div></div>
  <div class="TUXFormField TUXTextInput" style="position:relative"><div class="TUXInputBox"><div class="TUXTextInputCore"><input id="data" class="TUXTextInputCore-input" readonly value="2026-11-26"></div></div>
    <div id="cal" class="calendar-wrapper" style="display:none;z-index:10;position:absolute;left:0;bottom:36px;background:#fff">
      <div class="month-header-wrapper"><span class="arrow" id="ant">&lt;</span><span class="title-wrapper"><span class="month-title" id="mes"></span><span>&nbsp;/&nbsp;</span><span class="year-title" id="ano"></span></span><span class="arrow" id="prox">&gt;</span></div>
      <div class="days-wrapper" id="dias"></div></div></div>
</div>
<div style="height:600px"></div><div id="quemVe">Who can see this post</div>
<script>
  const MESES = ${JSON.stringify(MESES)};
  const fecha = ${fechaAoEscolherHora}, quebrada = ${listaQuebrada}, vizinhos = ${vizinhos};
  const hora = document.getElementById('hora'), data = document.getElementById('data');
  const tp = document.getElementById('tp'), cal = document.getElementById('cal');
  const dois = (n) => String(n).padStart(2, '0');
  const item = (lado, txt, ao) => { const d = document.createElement('div'); d.className = 'tiktok-timepicker-option-item';
    const s = document.createElement('span'); s.className = 'tiktok-timepicker-option-text tiktok-timepicker-' + lado; s.textContent = txt; d.appendChild(s); d.onclick = ao; return d; };
  for (let h = 0; h < 24; h++) document.getElementById('colH').appendChild(item('left', dois(h), () => { hora.value = dois(h) + hora.value.slice(2); if (fecha) tp.style.display = 'none'; }));
  for (let m = 0; m < 60; m += 5) document.getElementById('colM').appendChild(item('right', dois(m), () => { hora.value = hora.value.slice(0, 3) + dois(m); }));
  hora.onclick = () => { if (!quebrada) tp.style.display = 'block'; };
  let mes = 10, ano = 2026; // novembro (0-based)
  function desenhar() {
    document.getElementById('mes').textContent = MESES[mes]; document.getElementById('ano').textContent = ano;
    const dias = document.getElementById('dias'); dias.innerHTML = '';
    const n = new Date(ano, mes + 1, 0).getDate();
    // A grade de verdade mostra também os dias vizinhos: os do mês anterior antes do 1, e os do seguinte depois do último. Clicar neles não muda a data.
    const vizinho = (d) => { const s = document.createElement('span'); s.className = 'day-span-container'; s.textContent = String(d); dias.appendChild(s); };
    const antes = new Date(ano, mes, 1).getDay(), doAnterior = new Date(ano, mes, 0).getDate();
    if (vizinhos) for (let d = doAnterior - antes + 1; d <= doAnterior; d++) vizinho(d);
    for (let d = 1; d <= n; d++) { const s = document.createElement('span'); s.className = 'day-span-container'; s.textContent = String(d);
      s.onclick = () => { data.value = ano + '-' + dois(mes + 1) + '-' + dois(d); cal.style.display = 'none'; }; dias.appendChild(s); }
    if (vizinhos) for (let d = 1; d <= 6 - new Date(ano, mes, n).getDay(); d++) vizinho(d);
  }
  document.getElementById('prox').onclick = () => { mes += 1; if (mes > 11) { mes = 0; ano += 1; } desenhar(); };
  document.getElementById('ant').onclick = () => { mes -= 1; if (mes < 0) { mes = 11; ano -= 1; } desenhar(); };
  data.onclick = () => { cal.style.display = 'block'; desenhar(); };
</script></body></html>`;
}

// Um Chrome só para o arquivo inteiro, uma aba por teste: abrir um navegador em cada teste levava minutos numa máquina ocupada.
let navegador = null;
after(() => navegador?.close());
async function comAba(html, fn) {
  navegador ??= await chromium.launch({ executablePath: CHROME, headless: true });
  const page = await navegador.newPage();
  try { await page.setContent(html); return await fn(page); } finally { await page.close(); }
}
const comPagina = (opcoes, fn) => comAba(pagina(opcoes), (page) => fn(page, page.getByText('When to post').first().locator('xpath=ancestor::div[2]')));

const rapido = { esperar: (ms) => new Promise((r) => setTimeout(r, Math.min(ms, 50))) };

test('🔑 mesmo mês: data e hora ficam nos campos, e a conferência bate', { skip: !CHROME, timeout: 60000 }, async () => {
  await comPagina({}, async (page, secao) => {
    const r = await agendarPorCampos(page, secao, { ano: 2026, mes: 11, dia: 28, hh: '21', mm: '30' }, rapido);
    assert.deepEqual(r, { ok: true, agendamento: '2026-11-28 21:30', confere: true });
    assert.deepEqual((await valoresDosCampos(secao)).slice(2), ['21:30', '2026-11-28']);
  });
});

test('🔑 outro mês: anda pela seta da DIREITA até dezembro e escolhe o dia', { skip: !CHROME, timeout: 60000 }, async () => {
  await comPagina({}, async (page, secao) => {
    const r = await agendarPorCampos(page, secao, { ano: 2026, mes: 12, dia: 2, hh: '08', mm: '05' }, rapido);
    assert.deepEqual(r, { ok: true, agendamento: '2026-12-02 08:05', confere: true });
  });
});

test('🔑 a lista que FECHA ao escolher a hora é aberta de novo para o minuto', { skip: !CHROME, timeout: 60000 }, async () => {
  await comPagina({ fechaAoEscolherHora: true }, async (page, secao) => {
    const r = await agendarPorCampos(page, secao, { ano: 2026, mes: 11, dia: 27, hh: '00', mm: '45' }, rapido);
    assert.deepEqual(r, { ok: true, agendamento: '2026-11-27 00:45', confere: true });
  });
});

test('minuto fora do passo de 5: para ANTES de mexer, e diz que nada foi postado', { skip: !CHROME, timeout: 60000 }, async () => {
  await comPagina({}, async (page, secao) => {
    const r = await agendarPorCampos(page, secao, { ano: 2026, mes: 11, dia: 28, hh: '21', mm: '32' }, rapido);
    assert.equal(r.ok, false);
    assert.match(r.motivo, /5 em 5 minutos.*Nada foi postado/);
    assert.deepEqual((await valoresDosCampos(secao)).slice(2), ['19:35', '2026-11-26']);
  });
});

test('a lista de horas que não abre: para com o motivo legível (e a data já escolhida não vira post)', { skip: !CHROME, timeout: 60000 }, async () => {
  await comPagina({ listaQuebrada: true }, async (page, secao) => {
    const r = await agendarPorCampos(page, secao, { ano: 2026, mes: 11, dia: 28, hh: '21', mm: '30' }, rapido);
    assert.equal(r.ok, false);
    assert.match(r.motivo, /lista de horas do TikTok não abriu.*Nada foi postado/);
  });
});

// OS DIAS QUE SE REPETEM NA GRADE (26/12/2026). Dezembro de 2026 abre com o 29 e o 30 de novembro. O kit clicava no primeiro "29", que é o de novembro: a data não
// mudava, a conferência recusava, e nenhum agendamento para 29 ou 30 de dezembro saía (11 tentativas, nenhuma certa), com todos os outros dias certos.
const REPETIDOS = [
  { ano: 2026, mes: 12, dia: 29 }, { ano: 2026, mes: 12, dia: 30 }, // abrem a grade como dias de novembro
  { ano: 2026, mes: 12, dia: 1 }, { ano: 2026, mes: 12, dia: 2 }, // fecham a grade como dias de janeiro
  { ano: 2027, mes: 1, dia: 27 }, { ano: 2027, mes: 1, dia: 31 }, { ano: 2027, mes: 1, dia: 2 }, // janeiro abre com 27 a 31 de dezembro
  { ano: 2026, mes: 12, dia: 15 }, { ano: 2026, mes: 12, dia: 22 }, { ano: 2026, mes: 12, dia: 31 }, // os que não se repetem seguem iguais
  { ano: 2027, mes: 3, dia: 28 }, { ano: 2027, mes: 5, dia: 25 }, // março abre com o 28 de fevereiro; maio, com 25 a 30 de abril
];
const doisDigitos = (n) => String(n).padStart(2, '0');

for (const alvo of REPETIDOS) {
  test(`🔑 campos: o dia ${alvo.dia}/${alvo.mes}/${alvo.ano} é o do mês pedido, e não o do mês vizinho`, { skip: !CHROME, timeout: 60000 }, async () => {
    await comPagina({ vizinhos: true }, async (page, secao) => {
      const r = await agendarPorCampos(page, secao, { ...alvo, hh: '12', mm: '00' }, rapido);
      assert.deepEqual(r, { ok: true, agendamento: `${alvo.ano}-${doisDigitos(alvo.mes)}-${doisDigitos(alvo.dia)} 12:00`, confere: true });
    });
  });
}

/** A tela ANTIGA: a data como texto ("Dec 26, 2026"), que abre um calendário com o cabeçalho, a seta e os dias (cada um com um miolo, como no TikTok). */
const CURTOS = MESES.map((m) => m.slice(0, 3));
const paginaDeTexto = () => `<!doctype html><html><body><div>When to post</div>
<div id="data" class="TUXText">Dec 26, 2026</div>
<div id="cal" class="calendar-wrapper" style="display:none"><div class="month-header-wrapper"><span id="titulo"></span><span class="arrow arrow-right" id="prox">&gt;</span></div><div class="days-wrapper" id="dias"></div></div>
<script>
  const MESES = ${JSON.stringify(MESES)}, CURTOS = ${JSON.stringify(CURTOS)}; let mes = 11, ano = 2026;
  const data = document.getElementById('data'), cal = document.getElementById('cal'), dias = document.getElementById('dias');
  const celula = (d, ao) => { const s = document.createElement('span'); s.className = 'day-span-container'; const i = document.createElement('span'); i.className = ao ? 'day valid' : 'day'; i.textContent = String(d); s.appendChild(i); if (ao) s.onclick = ao; dias.appendChild(s); };
  function desenhar() { document.getElementById('titulo').textContent = MESES[mes] + ' ' + ano; dias.innerHTML = '';
    const n = new Date(ano, mes + 1, 0).getDate(), antes = new Date(ano, mes, 1).getDay(), doAnterior = new Date(ano, mes, 0).getDate();
    for (let d = doAnterior - antes + 1; d <= doAnterior; d++) celula(d);
    for (let d = 1; d <= n; d++) celula(d, () => { data.textContent = CURTOS[mes] + ' ' + d + ', ' + ano; cal.style.display = 'none'; });
    for (let d = 1; d <= 6 - new Date(ano, mes, n).getDay(); d++) celula(d); }
  document.getElementById('prox').onclick = () => { mes += 1; if (mes > 11) { mes = 0; ano += 1; } desenhar(); };
  data.onclick = () => { cal.style.display = 'block'; desenhar(); };
</script></body></html>`;

for (const alvo of REPETIDOS.filter((a) => a.mes !== 12 || a.dia > 26)) {
  test(`🔑 texto: o dia ${alvo.dia}/${alvo.mes}/${alvo.ano} é o do mês pedido, e não o do mês vizinho`, { skip: !CHROME, timeout: 60000 }, async () => {
    await comAba(paginaDeTexto(), async (page) => {
      await escolherDataPorTexto(page, alvo, rapido);
      assert.equal(await page.locator('#data').innerText(), `${CURTOS[alvo.mes - 1]} ${alvo.dia}, ${alvo.ano}`);
    });
  });
}

/** A tela em PORTUGUÊS (conta do @naper.ai, 23/12/2026): "26 de dez de 2026", o calendário "Dezembro 2026", as setas em `.DatePicker__nav` e os dias em `.DatePicker__day`. */
const LONGOS_PT = ['Janeiro', 'Fevereiro', 'Março', 'Abril', 'Maio', 'Junho', 'Julho', 'Agosto', 'Setembro', 'Outubro', 'Novembro', 'Dezembro'];
const CURTOS_PT = LONGOS_PT.map((m) => m.slice(0, 3).toLowerCase());
const paginaEmPortugues = () => `<!doctype html><html><body><div>Quando publicar</div>
<div id="data" class="TUXText">26 de dez de 2026</div>
<div id="cal" role="dialog" style="display:none"><button class="DatePicker__nav" aria-label="Mês anterior" id="ant">&lt;</button><span id="titulo"></span><button class="DatePicker__nav" aria-label="Próximo mês" id="prox">&gt;</button><div id="dias"></div></div>
<script>
  const LONGOS = ${JSON.stringify(LONGOS_PT)}, CURTOS = ${JSON.stringify(CURTOS_PT)}; let mes = 11, ano = 2026;
  const data = document.getElementById('data'), cal = document.getElementById('cal'), dias = document.getElementById('dias');
  const celula = (d, ao) => { const b = document.createElement('button'); b.className = 'DatePicker__day'; b.textContent = String(d); if (ao) b.onclick = ao; dias.appendChild(b); };
  function desenhar() { document.getElementById('titulo').textContent = LONGOS[mes] + ' ' + ano; dias.innerHTML = '';
    const n = new Date(ano, mes + 1, 0).getDate(), antes = new Date(ano, mes, 1).getDay(), doAnterior = new Date(ano, mes, 0).getDate();
    for (let d = doAnterior - antes + 1; d <= doAnterior; d++) celula(d);
    for (let d = 1; d <= n; d++) celula(d, () => { data.textContent = d + ' de ' + CURTOS[mes] + ' de ' + ano; cal.style.display = 'none'; });
    for (let d = 1; d <= 6 - new Date(ano, mes, n).getDay(); d++) celula(d); }
  document.getElementById('prox').onclick = () => { mes += 1; if (mes > 11) { mes = 0; ano += 1; } desenhar(); };
  document.getElementById('ant').onclick = () => { mes -= 1; if (mes < 0) { mes = 11; ano -= 1; } desenhar(); };
  data.onclick = () => { cal.style.display = 'block'; desenhar(); };
</script></body></html>`;

for (const alvo of [{ ano: 2026, mes: 12, dia: 29 }, { ano: 2027, mes: 1, dia: 1 }, { ano: 2027, mes: 3, dia: 28 }]) {
  test(`🔑 texto em português: o dia ${alvo.dia}/${alvo.mes}/${alvo.ano} é o do mês pedido`, { skip: !CHROME, timeout: 60000 }, async () => {
    await comAba(paginaEmPortugues(), async (page) => {
      await escolherDataPorTexto(page, alvo, rapido);
      assert.equal(await page.locator('#data').innerText(), `${alvo.dia} de ${CURTOS_PT[alvo.mes - 1]} de ${alvo.ano}`);
    });
  });
}

test('🔑 a conferência da data: o dia 1 não passa pelo 11, 21 ou 31, em nenhuma das duas línguas', () => {
  for (const outro of ['11', '21', '31']) {
    assert.equal(temAData(`${outro} de dez de 2026 12:00`, '1 de dez de 2026'), false, outro);
    assert.equal(temAData(`Dec ${outro}, 2026 12:00`, 'Dec 1, 2026'), false, outro);
  }
  assert.equal(temAData('12:00 1 de dez de 2026', '1 de dez de 2026'), true);
  assert.equal(temAData('Dec 1, 2026 | 12:00', 'Dec 1, 2026'), true);
  assert.equal(temAData('', '1 de dez de 2026'), false);
  assert.equal(temAData('1 de dez de 2026', ''), false);
});
