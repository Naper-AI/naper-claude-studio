// A LEITURA DO POST.JSON DO TIKTOK, E O PRODUTO OPCIONAL (08/12/2026).
//
// Até aqui o kit só postava COM o produto do TikTok Shop no carrinho: `produtoId` e `nomeProduto` eram obrigatórios, e o post.json sem eles parava
// com código 2. Os vídeos da própria marca não têm produto do TikTok Shop e passam a sair por este mesmo kit. Então os dois campos viram opcionais,
// e SEMPRE JUNTOS:
//   • os dois = o fluxo de sempre, sem nenhuma mudança (o `produtoId` vira texto e o `nomeProduto` é cortado em 30 caracteres, como antes);
//   • nenhum dos dois = post SEM produto: o `tiktok.mjs` pula o passo do produto inteiro (o "Add link" nem é aberto) e a saída diz `produto: "sem produto"`;
//   • só um = erro de uso. Meio produto é engano de quem montou o post.json, e postar sem o carrinho por causa dele perderia a venda em silêncio.
// Puro: não lê o disco (o vídeo e a capa são conferidos no `tiktok.mjs`) nem mexe no objeto que recebe.
//   node --test publicador/teste/post.test.mjs

/** O que fica em `produto`, na saída do kit, quando o post é sem produto. */
export const SEM_PRODUTO = 'sem produto';

/** A regra dos dois campos, dita a quem mandou só um. */
export const OS_DOIS_JUNTOS = '"produtoId" e "nomeProduto" vão sempre juntos: mande os dois para postar com o produto no carrinho, ou nenhum dos dois para postar sem produto.';

/**
 * O conteúdo do post.json, lido. Devolve `{ erro }` (erro de uso: o kit sai com código 2) ou `{ post, comProduto, avisos }`: `post` é uma CÓPIA com o
 * produto do jeito que o Studio pede, `comProduto` diz qual dos dois fluxos é, e os `avisos` vão para as etapas.
 * "Presente" é o mesmo de sempre, o valor não vazio: `""`, `null` e `0` contam como ausentes. O post.json que não é um objeto (`null`, um texto) é
 * um post em que falta tudo.
 */
export function leituraDoPost(json) {
  const post = json && typeof json === 'object' ? { ...json } : {};
  for (const k of ['arquivo', 'legenda']) if (!post[k]) return { erro: `Falta "${k}" no JSON do post.` };
  if (!post.produtoId && !post.nomeProduto) return { post, comProduto: false, avisos: [] };
  // A frase de sempre fica inteira no começo (quem já a reconhece continua reconhecendo); depois vem a regra, para quem errou saber o que mandar.
  for (const k of ['produtoId', 'nomeProduto']) if (!post[k]) return { erro: `Falta "${k}" no JSON do post. ${OS_DOIS_JUNTOS}` };
  const avisos = [];
  post.produtoId = String(post.produtoId);
  if (post.nomeProduto.length > 30) { post.nomeProduto = post.nomeProduto.slice(0, 30); avisos.push('nomeProduto cortado em 30 caracteres'); }
  return { post, comProduto: true, avisos };
}
