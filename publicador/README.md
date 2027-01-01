# Publicador do Naper Studio (para o Claude)

Posta sozinho no TikTok Shop COM o produto no carrinho (e Shorts no YouTube, beta). Desde 08/12/2026 também posta no TikTok SEM produto, a pedido (`"semProduto": true`), para o vídeo que não tem produto do TikTok Shop (os da própria marca). Usa um Chrome com perfil PRÓPRIO (`NaperStudio/chrome`, nunca o Chrome normal da criadora) controlado por Playwright via CDP, porque a API da Naper não anexa produto, o navegador do app não anexa arquivo e a extensão Claude in Chrome limita uploads a 10 MB.

## Quando usar
Quando a criadora pedir para postar/agendar um vídeo no TikTok Shop com produto (ou um Short no YouTube) e o arquivo estiver no computador.

Sem produto (08/12/2026): só para o vídeo que não tem produto do TikTok Shop, como os da própria marca, e só a pedido, com `"semProduto": true` no post.json. Vídeo de produto vai SEMPRE com `produtoId` e `nomeProduto`: sem os dois (e sem o `semProduto`) o kit barra como sempre, e nada é postado.

## Comandos (na raiz da pasta)
```
npm install                                   # uma vez (só playwright-core; usa o Chrome instalado)
node publicador/chrome.mjs [--login tiktok|youtube|instagram] [--porta 9333]
node publicador/conta.mjs                     # quais contas estão logadas nesse Chrome
node publicador/tiktok.mjs post.json          # monta, ajusta a chave da checagem, confirma, confere na lista
node publicador/youtube.mjs post.json         # BETA
```
Primeira vez: `chrome.mjs --login tiktok`, a criadora entra na conta nessa janela (QR code no app do TikTok). A sessão fica salva no perfil do Naper Studio. Saída sempre em JSON (código 0 = concluído).

## post.json (TikTok)
```json
{"arquivo": "C:/.../video.mp4", "legenda": "A calça que mais vendeu no meu perfil", "marca": "riachuelo",
 "hashtags": ["#riachuelo", "#calcajeans"], "produtoId": "1731352381277373661", "nomeProduto": "Calça wide slim Riachuelo",
 "capa": "C:/.../capa.jpg", "quando": "2026-11-20 15:10", "conteudoDeMarca": true, "contaEsperada": "@usuario", "seco": false}
```
- `quando`: `"agora"` ou `"AAAA-MM-DD HH:mm"` em horário de Brasília, com o minuto de 5 em 5 (o TikTok só agenda assim; fora do passo, o kit para antes de abrir o Chrome, com `parou` e código 6, e nunca arredonda). `capa` opcional (sem ela, um quadro do meio do vídeo via ffmpeg). `nomeProduto` até 30 caracteres. `conteudoDeMarca` só liga com `true`, o booleano (08/12/2026): texto ou número não marcam nada.
- **Produto opcional, com trava (08/12/2026):** com `produtoId` e `nomeProduto` (sempre juntos), o fluxo de sempre: o produto entra no carrinho antes da legenda. Com `"semProduto": true` e sem os dois, o post sai SEM produto: o kit pula o passo do produto inteiro (o "Add link" nem é aberto), segue com legenda, hashtags, capa, agendamento, checagem e conferência na lista, e a saída traz `produto: "sem produto"`. O resto é erro de uso (código 2), antes de abrir o Chrome: nem o produto nem o `semProduto`; só um dos dois campos do produto; o `semProduto` junto do produto (os dois pedidos se contradizem, e o kit não escolhe um); e o `semProduto` que não é o booleano (o texto `"true"` e o número `1` não valem). Exemplo sem produto: `{"arquivo": "C:/.../video.mp4", "legenda": "O que mudou no app esta semana", "hashtags": ["#novidades"], "semProduto": true, "quando": "agora", "contaEsperada": "@usuario"}`.
- **O produto entra, ou o post não sai (28/12/2026):** o TikTok recusa alguns símbolos no nome do link ("+", "%", "|", aspas) e deixa a janela aberta, sem o produto. O kit tira esses símbolos do `nomeProduto` e só segue quando a janela fecha; se não fechar em duas tentativas, descarta o rascunho e para, com `parou` e código 12.
- **A legenda é conferida antes de postar (08/12/2026):** a do editor tem de ser a pedida (texto, `@marca` e hashtags), palavra por palavra, sem contar espaços, quebras de linha nem maiúsculas (a lista do TikTok escreve a hashtag e a `@marca` do jeito dela). Se não for, o kit descarta o rascunho e para sem postar, com `parou` e código 11.
- **Aviso de conteúdo gerado por IA (23/12/2026):** `"conteudoIA": true` (o booleano) liga a chave "AI-generated content" / "Conteúdo gerado por IA" (em "Show more"), confirma um eventual diálogo e lê a chave de volta, também na conferência final. Se não achar, não ligar ou não ler, o kit descarta o rascunho e para sem postar, com `parou` e código 12. Sem o campo, nada muda. A saída traz `avisoIA`.
- `seco: true` faz tudo e para antes de Post/Schedule. Use para testar; confira a `foto` da saída.

## post.json (YouTube, beta)
`{"arquivo", "titulo", "descricao"?, "quando"?, "seco"?}`. Marca "Não é conteúdo para crianças", adiciona #Shorts, Pública ou agendada. Validado só até o modo seco: confirme no YouTube Studio (Conteúdo › Shorts) antes de dar como feito.

## Regras
1. Sempre passe `contaEsperada`. Se a conta logada não bate, o script para sem postar; não troque de conta sem a criadora pedir.
2. Com produto, ele precisa estar Active e com estoque; senão o script para sem postar (avise a criadora e proponha outro produto). A trava (08/12/2026): post sem produto só sai com `"semProduto": true` no post.json; faltar o produto não basta, e o kit barra com código 2, como sempre. No post sem produto esta regra não se aplica: nada é buscado nem conferido no Studio, e a saída diz `produto: "sem produto"`.
3. O script NUNCA espera a checagem do TikTok terminar (regra final do Santiago, 05/12/2026): clica em Publicar/Agendar, confirma o "Continue to post?" e a checagem segue do lado do TikTok. A checagem é opcional e a creator a liga nas configurações; a máquina da Naper manda `semChecagem: true` para quem NÃO ligou.
   - **A chave da checagem** (desmarcar e repetir, 05/12/2026): fica como a creator escolheu, desligada com `semChecagem` e ligada sem ele. Quem ligou, mas viu a checagem dar erro antes do clique (o limite diário, ou "Something went wrong" no painel), vai com a chave desligada na mesma rodada. O script só mexe na chave se ela for a única na caixa do "Content check lite" e longe do "Disclose post content"; senão, não toca nela, e o post segue como estava. Um diálogo ao mexer na chave nunca é confirmado: Cancel, e os rótulos vão na `checagem` (`chave: …`).
   - **A trava:** se o diálogo não tiver o botão que o script conhece, ele VOLTA a esperar a checagem (até 3 × 14 min, ou `NAPER_FIM_EM`; o primeiro clique não valeu, não duplica) e grava na `checagem` os rótulos dos botões vistos. Depois de confirmar uma vez, nunca um segundo clique. Se a checagem não terminar nessa espera, o rascunho é descartado e a saída diz "a checagem do TikTok não terminou a tempo… nada foi postado".
   - **A sonda (só leitura):** a `checagem` termina com o estado e o rótulo das chaves da checagem, do "Disclose post content" e do "Content disclosure and ads settings" (`chaves: …`).
   - **O "Post now" do "Continue to post?" respeita o agendamento** (conferido em 05/12/2026 na lista do Studio): num agendamento, o diálogo também mostra "Cancel | Post now", e o post confirmado por ele fica agendado no horário pedido; não sai na hora.
4. Só considere postado quando `ok: true` e `naLista: true` (o post apareceu na lista de https://www.tiktok.com/tiktokstudio/content). Se der erro ou `parou`, confira essa lista antes de repetir, para não duplicar. O `resultado` começa por "agendado" ou "postado" pelo estado REAL lido na linha do post (`estadoNaLista`): agendado = data futura com o fuso "(GMT-3)"; publicado = sem o fuso, com as views. Sem ler, fica a intenção, e o `resultado` diz que o estado não foi lido.
5. Antes do primeiro post real numa conta, rode uma vez com `seco: true` e confira você mesmo a `foto` da saída (conta, produto, legenda, capa, horário). Estando certo, siga sem perguntar de novo: a autorização dela já vale para o lote.
6. Autorização de anúncios não existe na web: liga-se no app, no post, depois que sair.
