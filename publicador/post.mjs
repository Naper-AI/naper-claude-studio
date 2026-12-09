// A LEITURA DO POST.JSON DO TIKTOK, E O POST SEM PRODUTO (08/12/2026).
//
// Até aqui o kit só postava COM o produto do TikTok Shop no carrinho: `produtoId` e `nomeProduto` eram obrigatórios, e o post.json sem eles parava
// com código 2. Os vídeos da própria marca não têm produto do TikTok Shop e passam a sair por este mesmo kit. São dois posts, e o resto é erro:
//   • `produtoId` e `nomeProduto`, os dois = o fluxo de sempre, sem nenhuma mudança (o `produtoId` vira texto e o `nomeProduto` é cortado em 30
//     caracteres, como antes);
//   • `semProduto: true`, sem nenhum dos dois = post SEM produto: o `tiktok.mjs` pula o passo do produto inteiro (o "Add link" nem é aberto) e a
//     saída diz `produto: "sem produto"`;
//   • qualquer outra combinação = erro de uso (código 2), antes do Chrome.
// A TRAVA: faltar o produto NÃO basta para postar sem ele. O pod de uma criadora que mandar os dois campos vazios por defeito continua barrado, com
// a frase de sempre, em vez de postar sem o carrinho (a venda se perderia em silêncio). Quem quer o post sem produto DIZ isso, com
// `semProduto: true`, o booleano: o texto "true" e o número 1 são recusados. E a trava junto do produto também é erro: são dois pedidos que se
// contradizem, e o kit não escolhe um deles.
// Puro: não lê o disco (o vídeo e a capa são conferidos no `tiktok.mjs`) nem mexe no objeto que recebe.
//   node --test publicador/teste/post.test.mjs

/** O que fica em `produto`, na saída do kit, quando o post é sem produto. */
export const SEM_PRODUTO = 'sem produto';

/** A trava, dita a quem não mandou nem o produto nem ela (depois da frase de sempre). */
export const SEM_PRODUTO_PEDE = 'Post sem produto pede "semProduto": true.';

/** A regra dos dois campos, dita a quem mandou só um (depois da frase de sempre). */
export const OS_DOIS_JUNTOS = '"produtoId" e "nomeProduto" vão sempre juntos: mande os dois para postar com o produto no carrinho, ou nenhum dos dois e "semProduto": true para postar sem produto.';

/** A trava que veio junto do produto. */
export const SE_CONTRADIZEM = '"semProduto": true junto de "produtoId" ou "nomeProduto": os dois pedidos se contradizem. Tire o produto para postar sem ele, ou tire o "semProduto" para postar com o produto no carrinho.';

/**
 * A legenda do editor bate com a pedida? Palavra por palavra, sem contar espaços, quebras de linha nem MAIÚSCULAS (08/12/2026, revisão da
 * Tecnologia no #29): a hashtag e a @marca são escolhidas na lista do TikTok, que busca sem diferenciar maiúsculas e escreve do jeito dela. Por
 * isso "#CalcaJeans" pedida e "#calcajeans" da lista são a mesma. A legenda embaralhada (uma hashtag dentro da outra, o fim que sumiu) e a letra
 * trocada (acento incluído) continuam barradas. Pura.
 */
export function legendaBate(noEditor, pedida) {
  const soPalavras = (s) => String(s ?? '').replace(/\s+/g, ' ').trim().toLowerCase();
  return soPalavras(noEditor) === soPalavras(pedida);
}

/** A trava que veio ligada, mas não como o booleano. */
export const SO_O_BOOLEANO = '"semProduto" deve ser true, o booleano (sem aspas): o texto "true" e o número 1 não valem.';

/**
 * O conteúdo do post.json, lido. Devolve `{ erro }` (erro de uso: o kit sai com código 2) ou `{ post, comProduto, avisos }`: `post` é uma CÓPIA com o
 * produto do jeito que o Studio pede, `comProduto` diz qual dos dois fluxos é, e os `avisos` vão para as etapas.
 * "Presente" é o mesmo de sempre, o valor não vazio: `""`, `null` e `0` contam como ausentes (também no `semProduto`: `false` é não pedir). O
 * post.json que não é um objeto (`null`, um texto) é um post em que falta tudo.
 */
export function leituraDoPost(json) {
  const post = json && typeof json === 'object' ? { ...json } : {};
  for (const k of ['arquivo', 'legenda']) if (!post[k]) return { erro: `Falta "${k}" no JSON do post.` };
  const algumDoProduto = !!(post.produtoId || post.nomeProduto);
  // A trava só existe como `true`. Outro valor ligado é recusado, com ou sem produto: o kit não adivinha o que quiseram dizer.
  if (post.semProduto && post.semProduto !== true) return { erro: SO_O_BOOLEANO };
  if (post.semProduto === true) return algumDoProduto ? { erro: SE_CONTRADIZEM } : { post, comProduto: false, avisos: [] };
  // Sem a trava, o post é COM produto e pede os dois campos. A frase de sempre fica inteira no começo (quem já a reconhece continua reconhecendo);
  // depois vem a regra, para quem errou saber o que mandar: a trava, a quem não mandou nenhum dos dois, ou os dois juntos, a quem mandou só um.
  const regra = algumDoProduto ? OS_DOIS_JUNTOS : SEM_PRODUTO_PEDE;
  for (const k of ['produtoId', 'nomeProduto']) if (!post[k]) return { erro: `Falta "${k}" no JSON do post. ${regra}` };
  const avisos = [];
  post.produtoId = String(post.produtoId);
  if (post.nomeProduto.length > 30) { post.nomeProduto = post.nomeProduto.slice(0, 30); avisos.push('nomeProduto cortado em 30 caracteres'); }
  return { post, comProduto: true, avisos };
}
