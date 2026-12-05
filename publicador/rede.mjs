// A LEITURA DA REDE NO CLIQUE FINAL (05/12/2026). A resposta do POST .../project/post/v1/ — o pedido em que o TikTok Studio agenda ou publica, e o
// mesmo em que o teto de agendados aparece (status_code 3013021) — é a confirmação na FONTE de que o post foi aceito, antes de qualquer leitura de tela.
// Daqui sai só o que serve para conferir: o status HTTP, o código e a mensagem do TikTok e as CHAVES do `data` (nunca os valores), até se saber qual delas
// é o id do item. Puro: sem página, sem rede.
//   node --test publicador/teste/rede.test.mjs

/** A rota do pedido do clique final. */
export const ROTA_DO_POST = /\/project\/post\/v1\//;
/** O código do TikTok para "a conta já tem o máximo de posts agendados". */
export const CODIGO_DO_TETO = 3013021;

/**
 * O que a resposta diz, em campos que o resultado do kit leva (`redeHttp`, `redeCodigo`, `redeMsg`, `redeChaves`), e se é a recusa pelo teto.
 * Resposta sem JSON (ou estranha) fica só com o status HTTP. Nunca lança.
 */
export function leituraDaRede({ http, json }) {
  const campos = {};
  if (Number.isInteger(http)) campos.redeHttp = http;
  if (json && typeof json === 'object' && !Array.isArray(json)) {
    const codigo = json.status_code;
    if (typeof codigo === 'number' && Number.isFinite(codigo)) campos.redeCodigo = codigo;
    else if (typeof codigo === 'string' && /^-?\d{1,12}$/.test(codigo)) campos.redeCodigo = Number(codigo);
    if (typeof json.status_msg === 'string') campos.redeMsg = json.status_msg.slice(0, 120);
    const d = json.data;
    // Só as chaves com cara de nome de campo, e no máximo 20: o valor (o id do item, entre outros) não sai daqui.
    if (d && typeof d === 'object' && !Array.isArray(d)) campos.redeChaves = Object.keys(d).filter((k) => /^[A-Za-z0-9_]{1,40}$/.test(k)).slice(0, 20).join(',');
  }
  return { campos, teto: campos.redeCodigo === CODIGO_DO_TETO };
}
