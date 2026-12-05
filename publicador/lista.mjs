// O ESTADO REAL NA LISTA DE POSTS (05/12/2026).
//
// Até aqui o `resultado` dizia "agendado" ou "postado" pela INTENÇÃO (havia horário pedido ou não). Na madrugada de 05/12, o "Post now" do "Continue to
// post?" levantou a dúvida de um agendado ter saído na hora, e só a leitura da lista do TikTok Studio respondeu. Agora o kit lê a linha do post na lista:
// agendado = data futura com o fuso "(GMT-3) Sao Paulo"; publicado = sem o fuso, com as views. O operário decide agendado × publicado pelo começo do
// `resultado` ("agendado"/"postado"), então ele passa a registrar o estado real sem mudar.
//   node --test publicador/teste/lista.test.mjs

/**
 * A linha do post na lista, NO NAVEGADOR (`page.evaluate(lerLinhaDoPost, trecho)`): o menor elemento com o trecho da legenda, e dele para cima a primeira
 * caixa que mostra uma data ou as views além da legenda. Devolve o texto dela SEM a legenda (até 200 caracteres), ou `null`. Sem nenhum nome de fora
 * (🪤 do #16: o Playwright manda só o texto da função). `doc` é para o DOM falso do teste.
 */
export function lerLinhaDoPost(trecho, doc) {
  const d = doc || document;
  const limpo = (s) => String(s || '').replace(/\s+/g, ' ').trim();
  const t = limpo(trecho);
  if (!t) return null;
  let el = null;
  let legenda = '';
  for (const n of [...d.querySelectorAll('body *')]) {
    const txt = limpo(n.textContent);
    if (txt.includes(t) && (!el || txt.length < legenda.length)) { el = n; legenda = txt; }
  }
  if (!el) return null;
  const sinal = /\b(Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)[a-z]*\.? \d{1,2}\b|\d{1,2} de [a-zç]+|views?\b|visualiza/i;
  let linha = el.parentElement;
  for (let i = 0; i < 8 && linha; i++) {
    const resto = limpo(limpo(linha.textContent).replace(legenda, ' '));
    if (sinal.test(resto)) return resto.slice(0, 200);
    linha = linha.parentElement;
  }
  return null;
}

/** O estado que a linha mostra: `'agendado'` (o fuso, como "(GMT-3) Sao Paulo"), `'publicado'` (sem o fuso, com as views) ou `null` (não deu para ler). Pura. */
export function estadoNaLista(linha) {
  const t = String(linha || '');
  if (!t) return null;
  if (/\(GMT\s*[+\-−]?\s*\d/i.test(t)) return 'agendado';
  if (/\d[\d.,]*\s*(K|M|mil|mi)?\s*(views?\b|visualiza)/i.test(t)) return 'publicado';
  return null;
}

/**
 * O `resultado` de um post que apareceu na lista. Começa por "agendado" ou "postado" pelo estado REAL quando lido; sem ele, pela intenção, como antes, e
 * diz que não leu. Um agendamento que saiu na hora vira "postado", com o aviso. Pura.
 */
export function resultadoDaLista({ agendar, estado }) {
  if (estado === 'agendado') return agendar ? 'agendado: apareceu na lista de posts como agendado' : 'agendado: apareceu na lista de posts como agendado, não publicado na hora';
  if (estado === 'publicado') return agendar ? 'postado: apareceu na lista de posts já publicado, não agendado' : 'postado: apareceu na lista de posts já publicado';
  return agendar ? 'agendado: apareceu na lista de posts (o estado não foi lido na lista)' : 'postado: apareceu na lista de posts (o estado não foi lido na lista)';
}
