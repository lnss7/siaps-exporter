# SIAPS Exporter

App Electron para Windows. Baixa relatórios do SIAPS com Playwright, limpa o CSV e envia para o Google Sheets. Código, comentários e textos da interface em português.

**Trabalho em andamento:** troca da aba do SIAPS usada pela automação. Se o usuário disser "bora" ou falar da visita, leia o roteiro `docs/VISITA-*.md` inteiro antes de agir. Ele existe só na máquina do Lucas, porque este repositório é público.

## Caminho de uma exportação

1. `src/renderer/App.tsx`: a pessoa escolhe referências e meses.
2. `src/main/main.ts`: recebe por IPC (`scrape:iniciar`), uma execução por vez.
3. `src/main/orquestrador.ts`: monta um job por referência e mês, e roda em sequência: baixar, processar, enviar.
4. `src/scraper/browser.ts`: abre o Chrome instalado, com perfil persistente.
5. `src/scraper/login.ts`: espera a pessoa logar e chegar à URL alvo (até 10 minutos).
6. `src/scraper/download.ts`: escolhe o indicador e o mês na aba de relatórios e baixa o CSV.
7. `src/processor/cleanCsv.ts`: tira o cabeçalho e o rodapé do SIAPS e limpa os valores.
8. `src/sheets/`: uma pasta por setor, uma planilha por referência, uma aba por mês. Aba existente é sobrescrita.

`src/scraper/descobrirMeses.ts` é separado: lê no site os meses disponíveis quando a pessoa clica em "Atualizar lista".

`config/refs.json` tem 6 setores e 31 referências (o README diz 33, está errado).

## Comandos

| Comando | Uso |
|---|---|
| `npm run dev` | app completo em desenvolvimento |
| `npm run dev:web` | só a interface no navegador, com dados falsos (`src/renderer/mockApi.ts`); `?atualizacao` e `?erro` na URL simulam esses estados. No Mac, o `npm run dev` não abre porque o macOS bloqueia o Electron 31 |
| `npm run type-check` | checagem de tipos |
| `npm run build` | build sem instalador |
| `npm run gravar` | grava um fluxo do SIAPS (precisa do login) |
| `npm run test:gravador` | testa o gravador sem internet |
| `npm run test:scraper -- 110 Fev-26 --debug` | baixa uma referência (precisa do login) |
| `npm run test:processor -- arquivo.csv` | testa só a limpeza |

## Regras

- O SIAPS é Angular com PrimeNG. Use nomes de componentes (`app-*`, `f-*`), texto ou papel acessível nos seletores. Nunca `pn_id_*` nem `ng-tns-*`, que mudam a cada build do site.
- O overlay `p-blockui` cobre a tela durante o carregamento. Clique sempre por `clickRobusto`.
- `gravacoes/`, `downloads/`, `.chrome-profile/` e credenciais nunca vão para o Git. O repositório publica releases no GitHub.
- A senha do SIAPS não é guardada. O login é sempre feito pela própria pessoa.
- **Enviar uma tag `v*.*.*` publica uma versão e atualiza o app da usuária automaticamente.** Só com autorização explícita do Lucas.

## Aba do SIAPS usada (desde a 0.1.6)

- Página única: `https://siaps.saude.gov.br/transferencia-arquivo` (card "Transferência de Arquivos", botão "Acessar Relatórios"), bloco "Monitoramento".
- Cada referência de `config/refs.json` tem `relatorio`: o texto exato da opção no dropdown "Relatórios".
- Mês: painel de competência com uma aba por ano; só um mês marcado por vez. Clicar num mês já marcado desmarca.
- "Baixar Monitoramento" e depois ".csv": o arquivo é montado no navegador. Indicadores de gestação geram 2 arquivos ("total" e "com desfecho"), que viram 2 abas.
- A API do SIAPS corta consultas em 30s e o site vai para `/error/404`. `download.ts` tenta de novo até 3 vezes.
- Cada CSV é conferido pelo cabeçalho ("Competência selecionada", "Indicador selecionado").
- A planilha guarda a tabela inteira, sem remover colunas nem equipes (pedido da usuária). Sai só o cabeçalho e o rodapé do SIAPS.
- Em eSB, eCR e eAPP o cabeçalho tem uma coluna a mais que os dados; `cleanCsv.ts` encaixa os valores pela direita.
