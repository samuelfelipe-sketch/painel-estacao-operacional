# Negociação de Preços — rotina diária de atualização e publicação

Procedimento que a Rotina do Claude Code segue todo dia para atualizar a ferramenta de Negociação de Preços e publicá-la no site. Este arquivo é só o **procedimento**: as regras de negócio (alavancas, cálculos, o que pedir a cada bandeira) ficam no diário de negociação e no pedido do Samuel, fora deste repositório.

## Pré-requisitos (uma vez)

| O quê | Quem | Como |
|---|---|---|
| Chave dos dados como segredo do ambiente, variável `SAPATAO_DEK` | Samuel | É o valor de `sapatao-dek-v1` do localStorage de um aparelho autorizado (base64, 32 bytes). Vai no ambiente do Claude Code: menu do ambiente → Editar → Network secrets (ou variável de ambiente). Nunca em chat, e-mail ou arquivo. |
| Conector Microsoft 365 na sessão | Samuel | É o mesmo que lê o OneDrive do Fluxo de Caixa. |
| Fontes alcançáveis da nuvem | Samuel | NFs das 3 unidades, relatório do BI VPricing e diário de negociação em e-mail ou numa pasta do OneDrive (ver "Fontes"). |
| Playwright na sessão | Rotina | `mkdir -p /tmp/pw && cd /tmp/pw && npm i playwright@1.54` (o Chromium já está em `/opt/pw-browsers`). |

Sem `SAPATAO_DEK`, a rotina para na primeira etapa e avisa; não tenta nada.

## Fontes

Pasta de referência no OneDrive: `Financeiro/Compras/Painel de Negociação` no OneDrive do Samuel (caminho definido em 18/10/2026; substitui `Financeiro/Negociação de Preços/`). Lá chega todo dia o `DD-MM-AAAA_RelatorioDeCompraDeCombustiveis.csv` (compras por unidade/produto, acumulado dos últimos ~80 dias): ler o do dia (ou o mais recente) pelo conector (`file:///me/...` listando a pasta). Tudo que trata de preços e chega por e-mail de qualquer remetente `@valenciopricing.com.br` (ex.: `bruno@`, `infosys@`, e quem mais surgir) é fonte válida: resumo diário ("VPricing DIRETORIA | Petróleo & Combs - Resumo DD/Mês/AAAA"), alertas, relatórios e anexos. Buscar por remetente/domínio `valenciopricing.com.br` desde a data de referência da versão anterior.

| Fonte | Onde | Atualiza |
|---|---|---|
| NFs de compra de combustível das 3 unidades | e-mail ou pasta `NFs/` (XML/PDF), janela dos últimos 30 dias | compras do mês em curso, volumes de referência, custo de timing |
| Relatório do BI VPricing (Resumo Diário, Análise de Compras) | e-mail diário ou pasta `BI/` | margens por produto e por fornecedor, Brent, dólar |
| Diário de negociação | `negociacao/diario.enc.json` (CIFRADO no repositório, append-only): `node scripts/negociacao-diario.mjs abre --para /tmp/neg` → `/tmp/neg/diario.md` | alavancas: concedido, saldo, prazos, pedidos em aberto, avisos permanentes do cabeçalho |
| Checagem externa (subvenções, mistura, MPs) | busca na web, quando a política de rede permitir | notas de contexto, prioridade nº 1 |

Fonte indisponível no dia → o número da seção fica como está, marcado em poucas palavras ("leitura de DD/MM"). Nunca inventar número.

## Passos (todo dia, ~06:00 Brasília)

1. **Estado de ontem.** `node scripts/negociacao-publica.mjs abre --para /tmp/neg` → `/tmp/neg/negociacao-anterior.html` (a versão no ar, decifrada). É a base da edição; fora do repositório.
2. **Fontes novas.** Ler pelo conector só o que mudou desde a referência da versão anterior (a data em `.topbar .ref`).
3. **Atualizar** `/tmp/neg/negociacao-novo.html` a partir do anterior: compras, margens, prioridade nº 1, alavancas, roteiro de mesa, referência do dia. Manter estrutura, seções, ids e identidade, e **seguir "Formato da página" abaixo: trocar o número velho pelo novo, nunca empilhar.** As regras de cálculo são as do pedido do Samuel (impacto = R$/L do saldo × volume de referência; mês ×3 = trimestre; ×12 = ano; conservador = mínimos; timing = comparação com o menor preço da mesma bandeira nos 5 dias anteriores).
4. **Validar.** `node scripts/negociacao-valida.mjs --html /tmp/neg/negociacao-novo.html --pw /tmp/pw/node_modules/playwright`. Reprovado → **não publica**; corrige se for erro de edição, senão avisa o Samuel com a lista de itens e encerra com a versão anterior no ar.
5. **Publicar.** `node scripts/negociacao-publica.mjs publica --html /tmp/neg/negociacao-novo.html` grava `negociacao/dados.enc.json` cifrado.
6. **Commit na branch principal.** `git pull --rebase origin main` → `git add negociacao/dados.enc.json` → commit `chore: publica a ferramenta de Negociação de Preços (automático)` → `git push origin HEAD:main`. Se o push for recusado, abrir um PR com o mesmo título e mesclá-lo (squash). O site mostra a versão nova em 1 a 2 minutos.
7. **Avisar** o Samuel em uma mensagem curta: referência publicada, o que mudou (sem valores sigilosos fora do site), fontes que faltaram. Sem mudança nenhuma nas fontes → não publica e avisa em uma linha.

## Formato da página (decisão do Samuel de 03/11/2026)

A ferramenta é a **cola de mesa** para argumentar com a Raízen e a Ipiranga: só o que se usa na conversa. Tudo o mais (histórico de leituras, retroativos, linhas conferidas, memória de cálculo, divergências entre fontes) vai para o diário — na semanal — e para o histórico do git; nunca para a página.

- **01 · Resumo e roteiro** (`#resumo`): 3 KPIs (em jogo por mês no alvo, prioridade nº 1 com a data, "se executar até o fim do mês"), o **roteiro de mesa** em duas colunas — "Com a Raízen" e "Com a Ipiranga", até 4 itens cada, uma frase por item: o pedido em R$/L + o argumento com número e data — e uma faixa de contexto (Brent, dólar, subvenções, prazos regulatórios) com até 5 pílulas curtas.
- **02 · Alavancas** (`#mapa`, `#al-a`, `#al-b`, `#al-d`, `#al-nao`, `#al-e`, `#al-f`): por alavanca, caixas abrir/alvo/mínimo (ou já concedido), **até 3 argumentos de uma linha** e o impacto mês/trimestre/ano. Argumento bom = número comparável e datado (margem do BI, preço da outra bandeira na mesma data, variação de preço da NF, volume).
- **03 / 04** (`#impacto`, `#consolidado`): gráfico e tabela com movimento em poucas palavras.
- **05 · Compras** (`#compras2026`): 3 cartões, gráfico, tabela por mês e por produto, uma linha de fonte. Sem parágrafos de conferência.
- **06 · Margens** (`#margens`): margem por produto nas últimas leituras do BI, uma coluna "Para a mesa".
- **Unidades pelo código** (19/12/2026): Un3 (ex-SF), Un4 (ex-Posto Sapatão), Un5 (ex-Safyr), Un6 e Un7. Nunca SF, PS, AS, "Sapatão" (fora o logo "Estação Sapatão") ou Safyr — a validação barra.
- A leitura nova **substitui** a anterior. Proibido "leitura anterior", "revisão anterior" ou cadeia de leituras na página. Data da fonte entre parênteses basta ("BI 27/10", "NFs 29–31/10").
- A validação barra: texto visível acima de 8.000 caracteres, qualquer bloco acima de 140 caracteres e a expressão "leitura/revisão anterior" (limites apertados em 16/11/2026, na revisão de texto de todos os painéis; eram 9.000 e 220).
- **Uma linha = o pedido + UM argumento** (o mais forte, com número e data). Nada de sequência de preços dia a dia ("5,13 → 5,22 → 5,26": fica só o primeiro e o último), de valor entre parênteses que repete o que já está dito, nem de nota de conferência ("reconferido em", "período não informado") — isso é do diário.
- Comparação de preço (entre bandeiras ou entre unidades) só com o mesmo produto **na mesma data**; se um lado não comprou no dia, só vale o preço dele quando as NFs mostram que não mudou no intervalo (e a página diz isso, ex.: "sem mudança de 26/10 a 03/11"). Senão, não compare — diferença entre dias é reajuste, não diferença de condição. Sempre com a data na frase. Produtos equivalentes entre bandeiras: Comum × Comum, V-Power × Ipimax (aditivadas, sempre pelo prêmio sobre a Comum), S10 × S10, S500 × S500; **réguas** (decisões do Samuel): S10 aditivado Raízen até R$ 0,04/L acima do S10 Ipiranga, e, nas aditivadas, o **prêmio** (aditivada − comum da mesma bandeira, mesma unidade e mesmo dia) com **teto por bandeira** — decisão de 07/11/2026: Raízen V-Power − Comum até R$ 0,1733 (R$ 0,17) e Ipiranga Ipimax − Comum até R$ 0,1282 (R$ 0,13), os níveis medidos de 21/10 a 04/11. A diferença entre as duas bandeiras é aceita (parte dela volta em ações comerciais e descontos com a Raízen); o que não pode é o prêmio de qualquer bandeira subir. Prêmio acima do teto = argumento com aquela bandeira, com a data. Aditivada nunca se compara pelo preço absoluto. A cada leitura com compra das duas bandeiras no mesmo dia, a rotina mostra a diferença e se está dentro ou fora; fora da régua com a Raízen acima = argumento com a Raízen; Ipiranga acima da Raízen = argumento com a Ipiranga.

## O que a rotina nunca faz

- Não grava o HTML decifrado dentro do repositório (só em `/tmp`). Nenhum número da ferramenta vai para commit, log, PR ou mensagem.
- Não "ajusta" número para fechar soma: diferença vira nota na própria seção e aviso ao Samuel.
- Não muda os pontos de encaixe do shell (`.topbar .ref`, `#menuNav`, `#menuBackdrop`, ids das seções) nem traz bibliotecas externas.
- Não publica sem a validação aprovada. Não apaga a versão anterior: ela continua no histórico do git, cifrada.
- Não toca em nenhum outro arquivo do site.

## Revisão semanal (terça, ~06:25 Brasília)

Mesma esteira da rotina diária (abrir a versão no ar → editar em `/tmp/neg` → validar → cifrar → commit na main), com escopo maior. Roda DEPOIS da rotina diária de terça: a base da edição é a versão que a diária acabou de publicar.

O que a semanal faz a mais:

1. **Reconciliação das compras (seção 05, "compras do ano")** — é a razão de ser da semanal. Listar a pasta `Financeiro/Compras/Painel de Negociação` e ler pelo conector os CSVs necessários para cobrir o mês em curso **e o mês anterior desde o dia 1º** (cada CSV cobre uma janela de ~30 dias; se o dia de hoje for ≤ 10, ler também os CSVs dos dias 01 a 07 do mês e o último do mês anterior). Gravar cada CSV, sem alterar, em `/tmp/neg/compras-DD-MM-AAAA.csv` e rodar:

   ```
   node scripts/negociacao-compras.mjs --csv /tmp/neg/compras-A.csv --csv /tmp/neg/compras-B.csv --saida /tmp/neg/compras.json
   ```

   O script deduplica linhas repetidas entre arquivos, exclui ARLA e GNV, agrupa por mês × bandeira (3 e 4 = Raízen, 5 = Ipiranga; 6 = bandeira branca desde 08/12/2026 — a F6 não entra na cola de mesa Raízen × Ipiranga, mas as somas da seção 05 continuam fechando porque o grupo "Bandeira branca" fica fora delas por não ter seção; se o CSV do Argo passar a trazer a unidade 6, conferir que a seção 05 segue somando só Raízen + Ipiranga e dizer isso no diário) × produto (VP e GA = aditivada) × unidade, calcula preço médio = gasto ÷ volume e confere que meses somam o ano e produtos somam o total; reprovado, não grava. A seção 05 recebe os números do `compras.json`: soma dos meses = total do ano, soma dos produtos = total do ano, em volume e em gasto. Mês cuja cobertura (`cobertura` no JSON) não chega ao dia 1º fica marcado "parcial (desde DD/MM)"; meses anteriores à janela disponível mantêm o número guardado (a linha de fonte da seção diz quais). Divergência entre o que a diária publicou e o CSV: prevalece o CSV, e a diferença vai **na entrada do diário** (a página só mostra o número reconciliado).
2. **VPricing dos últimos 7 dias** (e-mail, qualquer remetente `@valenciopricing.com.br`): Resumo Diário (Brent, dólar), Boletim mensal e "Análise de Compras" (margem por produto e por fornecedor) → seções 06 e contexto. O relatório de Paridade de Importação só entra se bater com o Resumo Diário do mesmo dia.
3. **Diário de negociação** (`node scripts/negociacao-diario.mjs abre --para /tmp/neg` → `/tmp/neg/diario.md`): ler TODOS os avisos do cabeçalho (regras permanentes) e as entradas dos últimos 7 dias. Concessões obtidas, pedidos em aberto, prazos, saldos. Concessão que não está no diário não existe.
4. **Checagem externa** (busca na web em fontes primárias: Planalto/DOU, gov.br, ANP): subvenções PIS/COFINS, mistura, MP do diesel, prazos regulatórios — só o que mudou, com a data da checagem.
5. **Recalcular as alavancas** com a decisão de 07/10/2026: impacto de cada alavanca = SÓ o saldo ainda não concedido = (alvo − já concedido) × volume de referência do último mês fechado (do `compras.json`); ×3 trimestre; ×12 ano. Conservador = (mínimo − já concedido, piso zero); timing entra com 20% do teto medido. "Já concedido" aparece na caixa, fora da soma. Não propor troca de produto aditivado por comum (veto permanente). Painel prospectivo: nada de cobrança retroativa como destaque.
6. **Conferência completa** com `scripts/negociacao-valida.mjs` (inclui as somas da seção 05) e, além dela: "se executar até o fim do mês" = alvo mensal × dias restantes ÷ dias do mês; toda data ≤ hoje, exceto prazos futuros.
7. **Entrada no diário**: escrever `/tmp/neg/entrada.md` com UMA entrada `## DD/MM/AAAA (ter) — semanal: …` (o que foi reconciliado, valor antigo → novo e por quê, o que mudou nas alavancas, o que não foi lido) e rodar `node scripts/negociacao-diario.mjs anexa --entrada /tmp/neg/entrada.md`. O script só aceita acréscimo de exatamente uma entrada e recusa qualquer mudança no cabeçalho ou no histórico.
8. **Commit** de `negociacao/dados.enc.json` e `negociacao/diario.enc.json` juntos, com a mensagem `chore: publica a ferramenta de Negociação de Preços (revisão semanal, automático)`.
9. **Resumo ao Samuel**, em lista, uma linha por item, sem valores sigilosos: (1) o que mudou de força nas alavancas; (2) prioridade nº 1 e prazo; (3) se o cenário-alvo e o conservador subiram ou caíram em relação à semana anterior; (4) pendências com as bandeiras; (5) o que não conseguiu ler e o que ficou marcado como leitura anterior.

## Chave dos dados trocada

Se um script parar dizendo que a `SAPATAO_DEK` do ambiente é **ANTIGA**, o admin trocou a chave pelas Configurações. Não publique nada e não tente contornar: avise o Samuel em uma linha para colar a chave nova no segredo `SAPATAO_DEK` do ambiente da rotina.
