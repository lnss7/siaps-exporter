# SIAPS Exporter

App Electron para Windows. Baixa relatórios do SIAPS com Playwright, limpa o CSV e envia para o Google Sheets. Código, comentários e textos da interface em português.

**Trabalho em andamento:** troca da aba do SIAPS usada pela automação. Se o usuário disser "bora" ou falar da visita, leia o roteiro `docs/VISITA-*.md` inteiro antes de agir. Ele existe só na máquina do Lucas, porque este repositório é público.

## Caminho de uma exportação

1. `src/renderer/App.tsx`: a pessoa escolhe referências e meses.
2. `src/main/main.ts`: recebe por IPC (`scrape:iniciar`), uma execução por vez.
3. `src/main/orquestrador.ts`: monta um job por referência e mês, e roda em sequência: baixar, processar, enviar.
4. `src/scraper/browser.ts`: abre o Chrome instalado, com perfil persistente.
5. `src/scraper/login.ts`: espera a pessoa logar e chegar à URL alvo (até 10 minutos).
6. `src/scraper/download.ts`: seleciona o mês, aplica o filtro e baixa o CSV.
7. `src/processor/cleanCsv.ts`: pula os metadados do topo e remove as colunas listadas em `config/refs.json`.
8. `src/sheets/`: uma pasta por setor, uma planilha por referência, uma aba por mês. Aba existente é sobrescrita.

`src/scraper/descobrirMeses.ts` é separado: lê no site os meses disponíveis quando a pessoa clica em "Atualizar lista".

`config/refs.json` tem 6 setores e 31 referências (o README diz 33, está errado).

## Comandos

| Comando | Uso |
|---|---|
| `npm run dev` | app completo em desenvolvimento |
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

## Problemas conhecidos no fluxo antigo

- `download.ts` assume que só existem 2025 e 2026 (`anoTab`) e que 2026 vem aberto (`anoAtivo`). Em 2027 pode baixar o mês errado.
- `esperarLoadingSumir` guarda na página o instante em que o loading sumiu. Se o loading ainda não apareceu depois de um clique, a espera pode terminar cedo demais e baixar o filtro anterior.
- Nada confere se o CSV baixado é do mês e do indicador pedidos.
