/**
 * DOWNLOAD — baixa CSVs da aba "Transferência de Arquivos" do SIAPS.
 *
 * Função principal: baixarIndicador(page, ref, meses, opts)
 * Assume que a página JÁ está logada (use login.ts antes).
 *
 * Fluxo da página (mapeado em 17/12/2026):
 *   1. Dropdown "Relatórios" (f-relatorio-select): escolhe o indicador pelo nome.
 *   2. Botão de competência (f-competencia-select): abre um painel com uma aba
 *      por ano e um checkbox por mês. Só um mês fica marcado por vez.
 *   3. "Baixar Monitoramento" → ".csv". O CSV é montado no navegador a partir
 *      da API; alguns indicadores (gestação) geram 2 arquivos.
 *
 * Quando a API do SIAPS estoura o limite de 30s, o site vai pra /error/404.
 * Nesse caso voltamos pra página e tentamos de novo (até TENTATIVAS vezes).
 *
 * Seletores semânticos: nomes de componentes Angular, texto e papel acessível.
 * Nunca IDs gerados (pn_id_*) nem classes com hash (ng-tns-*).
 */
import { Page, Locator, Download } from 'playwright';
import * as path from 'path';
import * as fs from 'fs';
import * as os from 'os';

export interface Ref {
  id: number;
  nome: string;
  url: string;
  /** Texto exato da opção no dropdown "Relatórios" do SIAPS. */
  relatorio?: string;
}

export interface Mes {
  label: string;  // ex: 'Jul-25'
  ano: number;    // ex: 2025
  indice: number; // 1-12 (mês do ano)
}

export interface OpcoesDownload {
  pastaDestino?: string;
  debug?: boolean;
}

export const URL_RELATORIOS = 'https://siaps.saude.gov.br/transferencia-arquivo';
const URL_HOME = 'https://siaps.saude.gov.br/';
const TENTATIVAS = 3;

/**
 * Erro lançado quando o SIAPS não deixa chegar na página de relatórios.
 * Sinal de que a sessão caiu (ou nunca esteve ativa).
 * O orquestrador captura esse erro pra reabrir a janela visível.
 */
export class SessaoSiapsExpirada extends Error {
  constructor(
    public urlAlvo: string,
    public urlAtual: string,
  ) {
    super(`Sessão SIAPS inválida. Esperava ${urlAlvo}, estou em ${urlAtual}`);
    this.name = 'SessaoSiapsExpirada';
  }
}

/** A API do SIAPS falhou (o site mostrou a página de erro). Vale tentar de novo. */
class ErroServidorSiaps extends Error {
  constructor(detalhe: string) {
    super(`O servidor do SIAPS falhou: ${detalhe}`);
    this.name = 'ErroServidorSiaps';
  }
}

// Em produção (asar) o __dirname é read-only, então o orquestrador sempre
// passa `pastaDestino` apontando pra `app.getPath('userData')/downloads`.
const DOWNLOAD_DIR_DEFAULT = (() => {
  const repoRoot = path.join(__dirname, '../..');
  if (fs.existsSync(repoRoot)) return path.join(repoRoot, 'downloads');
  return path.join(os.tmpdir(), 'siaps-exporter-downloads');
})();
const DEBUG_DIR = path.join(DOWNLOAD_DIR_DEFAULT, '_debug');

const NOMES_MES = ['Jan', 'Fev', 'Mar', 'Abr', 'Mai', 'Jun', 'Jul', 'Ago', 'Set', 'Out', 'Nov', 'Dez'];

/** Texto do mês no painel do SIAPS: "Nov/25". */
export function textoCompetencia(mes: Pick<Mes, 'ano' | 'indice'>): string {
  return `${NOMES_MES[mes.indice - 1]}/${String(mes.ano).slice(-2)}`;
}

const escaparRegex = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const textoExato = (s: string) => new RegExp(`^\\s*${escaparRegex(s)}\\s*$`, 'i');
const normalizar = (s: string) => s.replace(/\s+/g, ' ').trim().toLowerCase();

/** Bloco "Monitoramento" da página (há outro bloco, "Avaliação do Quadrimestre"). */
export function blocoMonitoramento(page: Page): Locator {
  return page
    .locator('relatorio-container')
    .filter({ has: page.getByRole('button', { name: 'Baixar Monitoramento' }) })
    .first();
}

/** Painel de competência aberto (o p-overlaypanel que tem as abas de ano). */
export function painelCompetencia(page: Page): Locator {
  return page.locator('.p-overlaypanel').filter({ has: page.locator('accordion') }).first();
}

/**
 * Baixa todos os meses pedidos de uma referência.
 * Retorna os caminhos dos CSVs salvos: normalmente 1 por mês, 2 nos indicadores
 * de gestação ("total" e "com desfecho", nessa ordem).
 */
export async function baixarIndicador(
  page: Page,
  ref: Ref,
  meses: Mes[],
  opts: OpcoesDownload = {},
): Promise<string[]> {
  const pastaDestino = opts.pastaDestino ?? DOWNLOAD_DIR_DEFAULT;
  garantirDiretorio(pastaDestino);
  if (!ref.relatorio) throw new Error(`Referência ${ref.id} sem "relatorio" em config/refs.json`);

  const arquivosBaixados: string[] = [];
  for (const mes of meses) {
    for (let tentativa = 1; ; tentativa++) {
      try {
        await garantirPaginaRelatorios(page);
        console.log(`[scraper] 📅 ${ref.id}/${ref.nome} — ${mes.label} (tentativa ${tentativa})`);
        await selecionarRelatorio(page, ref.relatorio);
        await selecionarMes(page, mes);
        const arquivos = await baixarCSVs(page, ref, mes, pastaDestino);
        arquivos.forEach((a) => console.log(`[scraper] ✅ Salvo: ${a}`));
        arquivosBaixados.push(...arquivos);
        break;
      } catch (err) {
        if (err instanceof SessaoSiapsExpirada) throw err;
        if (opts.debug) await tirarScreenshotDebug(page, ref, mes.label);
        const servidor = err instanceof ErroServidorSiaps;
        if (servidor && tentativa < TENTATIVAS) {
          console.warn(`[scraper] ⚠️  ${(err as Error).message} Tentando de novo em 5s...`);
          await page.waitForTimeout(5_000);
          continue;
        }
        throw new Error(`Falha ao baixar ${ref.nome} ${mes.label}: ${(err as Error).message}`);
      }
    }
  }
  return arquivosBaixados;
}

/**
 * Garante que estamos na página de relatórios, com os filtros carregados.
 * Tenta o endereço direto; se cair em outro lugar, vai pela página inicial
 * e clica no card "Transferência de Arquivos".
 */
export async function garantirPaginaRelatorios(page: Page): Promise<void> {
  const naPagina = () => page.url().startsWith(URL_RELATORIOS);

  if (!naPagina()) {
    console.log(`[scraper] Navegando pra ${URL_RELATORIOS}`);
    await page.goto(URL_RELATORIOS, { waitUntil: 'domcontentloaded', timeout: 60_000 }).catch(() => {});
    await page.waitForTimeout(2_000); // SPA faz redirects internos
  }

  if (!naPagina()) {
    console.log('[scraper] Endereço direto não abriu, indo pela página inicial...');
    await page.goto(URL_HOME, { waitUntil: 'domcontentloaded', timeout: 60_000 }).catch(() => {});
    await page.waitForTimeout(2_000);
    await abrirCardRelatorios(page).catch(() => {
      /* cai no throw abaixo */
    });
  }

  if (!naPagina()) throw new SessaoSiapsExpirada(URL_RELATORIOS, page.url());

  // Os filtros dependem de /api/public/filtros/componentes, que leva até ~20s.
  await esperar(page, blocoMonitoramento(page).locator('f-relatorio-select p-dropdown'), 'filtro de relatórios', 90_000);
  await esperar(page, blocoMonitoramento(page).locator('f-competencia-select button'), 'botão de competência', 30_000);
  await esperarLoadingSumir(page);
}

/** Na página inicial do SIAPS: fecha o aviso e clica no card "Transferência de Arquivos". */
export async function abrirCardRelatorios(page: Page): Promise<void> {
  await fecharAvisoSeAberto(page);
  const card = page
    .locator('app-card')
    .filter({ hasText: 'Transferência de Arquivos' })
    .getByRole('button', { name: 'Acessar Relatórios' });
  await card.waitFor({ state: 'visible', timeout: 60_000 });
  await clickRobusto(page, card, 'card Transferência de Arquivos');
  await page.waitForURL(`${URL_RELATORIOS}**`, { timeout: 60_000 });
}

/** Fecha o modal de aviso que a página inicial às vezes abre (botão "Fechar"). */
async function fecharAvisoSeAberto(page: Page): Promise<void> {
  const fechar = page.locator('app-br-modal').getByRole('button', { name: 'Fechar' });
  try {
    await fechar.waitFor({ state: 'visible', timeout: 5_000 });
    await fechar.click({ timeout: 5_000 });
  } catch {
    /* modal não apareceu */
  }
}

function verificarPaginaDeErro(page: Page): void {
  if (page.url().includes('/error')) {
    throw new ErroServidorSiaps('o site mostrou "Algo deu errado".');
  }
}

async function selecionarRelatorio(page: Page, relatorio: string): Promise<void> {
  const dropdown = blocoMonitoramento(page).locator('f-relatorio-select p-dropdown');
  const rotulo = dropdown.locator('.p-dropdown-label');
  if (normalizar(await rotulo.innerText()) === normalizar(relatorio)) return;

  await clickRobusto(page, rotulo, 'dropdown de relatórios');
  const opcao = page.getByRole('option', { name: relatorio, exact: true });
  await opcao.waitFor({ state: 'visible', timeout: 15_000 });
  await clickRobusto(page, opcao, `opção "${relatorio}"`);
  await esperarLoadingSumir(page);

  const escolhido = await rotulo.innerText();
  if (normalizar(escolhido) !== normalizar(relatorio)) {
    throw new Error(`Relatório na tela ficou "${escolhido.trim()}", esperava "${relatorio}"`);
  }
}

async function selecionarMes(page: Page, mes: Mes): Promise<void> {
  const alvo = textoCompetencia(mes);
  const botao = blocoMonitoramento(page).locator('f-competencia-select button.select-competencia');
  if (normalizar(await botao.innerText()) === normalizar(alvo)) return;

  await clickRobusto(page, botao, 'botão de competência');
  const painel = painelCompetencia(page);
  await painel.waitFor({ state: 'visible', timeout: 15_000 });

  // Aba do ano: só clica se o mês alvo não está visível na aba ativa.
  const tileAtivo = () =>
    painel.locator('.accordion-container.active .check-tile').filter({ hasText: textoExato(alvo) });
  if ((await tileAtivo().count()) === 0) {
    const aba = painel.locator('a.accordion-header').filter({ hasText: textoExato(String(mes.ano)) });
    await clickRobusto(page, aba, `aba do ano ${mes.ano}`);
    await page.waitForTimeout(400); // animação do accordion
  }
  const tile = tileAtivo();
  await tile.waitFor({ state: 'visible', timeout: 10_000 });

  // Clicar num mês já marcado desmarca. Só clica se ainda não está marcado.
  const marcado = await tile.locator('.p-checkbox-box').getAttribute('data-p-highlight');
  if (marcado !== 'true') {
    await clickRobusto(page, tile.locator('.p-checkbox-box'), `checkbox do mês ${alvo}`);
  }
  await clickRobusto(page, painel.getByRole('button', { name: 'OK', exact: true }), 'botão OK da competência');
  await painel.waitFor({ state: 'hidden', timeout: 10_000 }).catch(() => {});
  await esperarLoadingSumir(page);

  const escolhido = await botao.innerText();
  if (normalizar(escolhido) !== normalizar(alvo)) {
    throw new Error(`Competência na tela ficou "${escolhido.trim()}", esperava "${alvo}"`);
  }
}

/**
 * Clica em "Baixar Monitoramento" → ".csv" e espera o(s) download(s).
 * A API pode levar até 30s (limite do servidor); depois disso o site vai pra
 * página de erro, que vira ErroServidorSiaps.
 */
async function baixarCSVs(page: Page, ref: Ref, mes: Mes, pastaDestino: string): Promise<string[]> {
  const downloads: Download[] = [];
  const aoBaixar = (d: Download) => downloads.push(d);
  page.on('download', aoBaixar);
  try {
    await clickRobusto(
      page,
      blocoMonitoramento(page).getByRole('button', { name: 'Baixar Monitoramento' }),
      'botão Baixar Monitoramento',
    );
    const csv = page.locator('.p-overlaypanel .button-row').filter({ hasText: textoExato('.csv') });
    await csv.waitFor({ state: 'visible', timeout: 10_000 });
    await clickRobusto(page, csv, 'opção .csv');

    const limite = Date.now() + 120_000;
    while (downloads.length === 0) {
      verificarPaginaDeErro(page);
      if (Date.now() > limite) throw new ErroServidorSiaps('nenhum arquivo chegou em 2 minutos.');
      await page.waitForTimeout(250);
    }
    // Indicadores de gestação geram um 2º arquivo logo em seguida.
    await page.waitForTimeout(3_000);
  } finally {
    page.off('download', aoBaixar);
  }

  // "total" antes de "com desfecho"
  const ordenados = [...downloads].sort(
    (a, b) => Number(/desfecho/i.test(a.suggestedFilename())) - Number(/desfecho/i.test(b.suggestedFilename())),
  );

  garantirDiretorio(pastaDestino);
  const caminhos: string[] = [];
  for (const [i, download] of ordenados.entries()) {
    const sugerido = download.suggestedFilename();
    const sufixo = i === 0 ? '' : /desfecho/i.test(sugerido) ? '-com-desfecho' : `-parte-${i + 1}`;
    const filePath = path.join(pastaDestino, `indicador-${ref.id}-${sanitizarNome(mes.label)}${sufixo}.csv`);
    try {
      await download.saveAs(filePath);
    } catch (err) {
      const e = err as NodeJS.ErrnoException & { syscall?: string };
      throw new Error(
        `Falha ao salvar CSV em "${filePath}" (code=${e.code ?? '?'}, syscall=${e.syscall ?? '?'}, path=${e.path ?? '?'}): ${e.message}`,
      );
    }
    conferirArquivo(filePath, ref, mes);
    caminhos.push(filePath);
  }
  return caminhos;
}

/**
 * Confere no cabeçalho do CSV se ele é do indicador e do mês pedidos.
 * O SIAPS escreve "Competência selecionada: NOV/25" e "Indicador selecionado: ...".
 */
function conferirArquivo(filePath: string, ref: Ref, mes: Mes): void {
  const topo = fs.readFileSync(filePath, 'utf-8').slice(0, 4_000);
  const competencia = topo.match(/Compet[êe]ncia selecionada:\s*([^\r\n;]+)/i)?.[1];
  const indicador = topo.match(/Indicador selecionado:\s*([^\r\n;]+)/i)?.[1];
  const alvo = textoCompetencia(mes);
  if (!competencia || normalizar(competencia) !== normalizar(alvo)) {
    throw new Error(`O arquivo baixado é de "${competencia ?? '?'}", esperava ${alvo}`);
  }
  if (!indicador || normalizar(indicador) !== normalizar(ref.relatorio ?? '')) {
    throw new Error(`O arquivo baixado é do indicador "${indicador ?? '?'}", esperava "${ref.relatorio}"`);
  }
}

/**
 * Click robusto pra elementos que podem ser cobertos pelo p-blockui do SIAPS.
 *
 * Filosofia: SIAPS tem dias muito lentos. Preferimos esperar a errar.
 *
 * Estratégia em 3 níveis:
 *   1. Espera blockUI sumir (estável) e tenta click normal — 60s pra completar
 *   2. Se falhar, espera mais demoradamente (4s estável) e tenta de novo (60s)
 *   3. Último recurso: dispara click via JS no próprio elemento. Pra p-checkbox
 *      do PrimeNG (handler num child), também tenta `.p-checkbox-box` e `input`.
 */
export async function clickRobusto(
  page: Page,
  alvo: string | Locator,
  descricao: string,
): Promise<void> {
  const locator = typeof alvo === 'string' ? page.locator(alvo) : alvo;
  verificarPaginaDeErro(page);
  await esperarLoadingSumir(page);

  try {
    await locator.click({ timeout: 60_000 });
    return;
  } catch {
    verificarPaginaDeErro(page);
    console.warn(`[scraper] ⚠️  click em "${descricao}" bloqueado, tentando de novo...`);
  }

  try {
    await esperarLoadingSumir(page, 180_000, 4_000);
    await locator.click({ timeout: 60_000 });
    return;
  } catch {
    verificarPaginaDeErro(page);
    console.warn(`[scraper] ⚠️  click em "${descricao}" ainda bloqueado, fallback JS...`);
  }

  try {
    await locator.evaluate((el: HTMLElement) => {
      const inner =
        el.querySelector<HTMLElement>('.p-checkbox-box') ??
        el.querySelector<HTMLElement>('input') ??
        null;
      el.click();
      if (inner) inner.click();
    });
  } catch (err3) {
    throw new Error(
      `Não consegui clicar em "${descricao}" (3 tentativas, incluindo fallback JS): ${(err3 as Error).message}`,
    );
  }
}

/**
 * Espera o overlay de loading do PrimeNG (p-blockui) sair de forma ESTÁVEL:
 * ausente por `estabilidadeMs` seguidos. Zera a marcação a cada chamada pra
 * não aproveitar um "sumiu" antigo de antes do último clique.
 */
export async function esperarLoadingSumir(
  page: Page,
  timeoutMs = 300_000,
  estabilidadeMs = 1_000,
): Promise<void> {
  await page.evaluate(() => {
    (window as any).__siapsLoadingAusenteDesde = 0;
  }).catch(() => {});
  try {
    await page.waitForFunction(
      ({ estabilidadeMs }) => {
        const w = window as any;
        const el = document.querySelector(
          '.p-blockui-document, [aria-busy="true"][data-pc-name="blockui"]',
        );
        const visivel = !!el && (el as HTMLElement).offsetParent !== null;
        if (visivel) {
          w.__siapsLoadingAusenteDesde = 0;
          return false;
        }
        if (!w.__siapsLoadingAusenteDesde) {
          w.__siapsLoadingAusenteDesde = Date.now();
          return false;
        }
        return Date.now() - w.__siapsLoadingAusenteDesde >= estabilidadeMs;
      },
      { estabilidadeMs },
      { timeout: timeoutMs, polling: 200 },
    );
  } catch {
    throw new Error(
      `Overlay de loading não sumiu (estável por ${estabilidadeMs}ms) em ${timeoutMs / 1000}s — SIAPS pode estar travado`,
    );
  }
}

/**
 * Substitui chars inválidos em nomes de arquivo do Windows por `_`.
 */
function sanitizarNome(nome: string): string {
  // eslint-disable-next-line no-control-regex
  return nome.replace(/[<>:"/\\|?*\x00-\x1f]/g, '_').replace(/^[.\s]+|[.\s]+$/g, '');
}

/**
 * Garante que `dir` é um DIRETÓRIO utilizável (recria se virou arquivo).
 * Fix pra ENOTDIR quando algo deixou um arquivo no lugar da pasta.
 */
function garantirDiretorio(dir: string): void {
  try {
    const st = fs.statSync(dir, { throwIfNoEntry: false });
    if (!st) {
      fs.mkdirSync(dir, { recursive: true });
      return;
    }
    if (st.isDirectory()) return;
    console.warn(`[scraper] ⚠️  "${dir}" existia como arquivo, apagando e recriando como pasta`);
    fs.unlinkSync(dir);
    fs.mkdirSync(dir, { recursive: true });
  } catch (err) {
    const e = err as NodeJS.ErrnoException;
    throw new Error(
      `Não consegui preparar a pasta de downloads "${dir}" (code=${e.code ?? '?'}): ${e.message}`,
    );
  }
}

/** Espera um elemento ficar visível, com mensagem de erro humana. */
async function esperar(page: Page, alvo: Locator, descricao: string, timeoutMs: number): Promise<void> {
  const limite = Date.now() + timeoutMs;
  for (;;) {
    verificarPaginaDeErro(page);
    try {
      await alvo.waitFor({ state: 'visible', timeout: 2_000 });
      return;
    } catch {
      if (Date.now() > limite) {
        throw new Error(`Elemento não encontrado: ${descricao} (timeout ${timeoutMs / 1000}s)`);
      }
    }
  }
}

async function tirarScreenshotDebug(page: Page, ref: Ref, label: string): Promise<void> {
  try {
    garantirDiretorio(DEBUG_DIR);
  } catch {
    return;
  }
  const arquivo = path.join(DEBUG_DIR, `erro-${ref.id}-${sanitizarNome(label)}-${Date.now()}.png`);
  try {
    await page.screenshot({ path: arquivo, fullPage: true });
    console.error(`[scraper] 📸 Screenshot do erro salvo em: ${arquivo}`);
  } catch (e) {
    console.error('[scraper] ⚠️  Não consegui tirar screenshot:', (e as Error).message);
  }
}
