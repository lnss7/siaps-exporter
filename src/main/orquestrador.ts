/**
 * ORQUESTRADOR — Fase 4.
 * Costura scraper + processor + sheets numa execução completa.
 *
 * Estratégia de janela (sem fechar/reabrir — preserva cookies):
 *   1. Abre Chrome VISÍVEL pra login inicial.
 *   2. Quando login confirmado, MINIMIZA a janela (via CDP) — segue trabalhando em background.
 *   3. Mid-execution: se um job lança SessaoSiapsExpirada, RESTAURA a janela,
 *      o usuário refaz o caminho até a URL certa, app detecta retorno e minimiza de novo.
 *
 * Para cada (ref × mês):
 *   1. Scraper baixa CSV (Playwright)
 *   2. Processor limpa
 *   3. Sheets sobe pro Drive
 */
import { app, BrowserWindow, Notification } from 'electron';
import * as path from 'path';
import * as fs from 'fs';
import { abrirBrowser, minimizarJanela, restaurarJanela, BrowserHandle } from '../scraper/browser';
import { garantirLogin } from '../scraper/login';
import { baixarIndicador, SessaoSiapsExpirada } from '../scraper/download';
import { limparCsv } from '../processor/cleanCsv';
import { obterClienteOAuth } from '../sheets/auth';
import { uploadResultado } from '../sheets/upload';
import type { ScrapeOptions, Job, ProgressEvent, DoneEvent } from '../shared/types';
import { mensagemAmigavel } from '../shared/erros';

const CONFIG_PATH = path.join(__dirname, '../../config/refs.json');

// Flag de cancelamento. Setada por solicitarCancelamento() (chamada do IPC
// quando o usuário clica em "Voltar" durante a execução).
let cancelamentoSolicitado = false;
let handleAtivo: BrowserHandle | null = null;

export function solicitarCancelamento(): void {
  cancelamentoSolicitado = true;
  console.log('[orq] 🛑 Cancelamento solicitado pela UI.');
  // Fecha o browser na hora pra abortar requests do SIAPS em voo — sem isso,
  // o cancel só "vence" depois da request atual estourar timeout (~120s).
  if (handleAtivo) {
    handleAtivo.context.close().catch(() => {});
    handleAtivo = null;
  }
}

interface RefComSetor {
  id: number;
  nome: string;
  url: string;
  relatorio?: string;
  setorChave: string;
  setorNome: string;
}

function carregarRefs(refIds: number[]): RefComSetor[] {
  const config = JSON.parse(fs.readFileSync(CONFIG_PATH, 'utf-8'));
  const lookup = new Map<number, RefComSetor>();
  for (const [chave, setor] of Object.entries(config.setores) as [string, any][]) {
    for (const ref of setor.referencias) {
      lookup.set(ref.id, {
        id: ref.id,
        nome: ref.nome,
        url: ref.url,
        relatorio: ref.relatorio,
        setorChave: chave,
        setorNome: setor.nome,
      });
    }
  }
  return refIds.map((id) => {
    const r = lookup.get(id);
    if (!r) throw new Error(`Referência ${id} não encontrada em config/refs.json`);
    return r;
  });
}

/**
 * Restaura a janela, pede pro usuário refazer o caminho até `urlAlvo`, e
 * minimiza de novo quando confirmar. Usado tanto no login inicial quanto
 * quando a sessão expira no meio da execução.
 */
async function pedirLoginEMinimizar(
  handle: BrowserHandle,
  urlAlvo: string,
  mainWindow: BrowserWindow,
  motivo: 'inicial' | 'sessao-expirada',
): Promise<void> {
  if (!mainWindow.isDestroyed()) {
    mainWindow.webContents.send('scrape:aguardando-login', { motivo });
  }

  console.log(`[orq] 🪟 Pedindo login do usuário (${motivo})...`);
  await restaurarJanela(handle);
  if (cancelamentoSolicitado) return;
  await garantirLogin(handle.page, urlAlvo);
  if (cancelamentoSolicitado) return;

  console.log('[orq] 👻 Login OK, minimizando janela...');
  await minimizarJanela(handle);

  if (!cancelamentoSolicitado && !mainWindow.isDestroyed()) {
    mainWindow.webContents.send('scrape:login-confirmado');
  }
}

export async function executarExportacao(
  opts: ScrapeOptions,
  mainWindow: BrowserWindow,
): Promise<void> {
  const inicio = Date.now();
  cancelamentoSolicitado = false; // reset a cada nova execução

  const refs = carregarRefs(opts.refIds);
  const meses = opts.meses;

  // Lista de jobs (ref × mês)
  const jobs: Job[] = [];
  for (const ref of refs) {
    for (const mes of meses) {
      jobs.push({
        refId: ref.id,
        refNome: ref.nome,
        setor: ref.setorNome,
        mesLabel: mes.label,
        status: 'pendente',
      });
    }
  }

  const enviarProgresso = (jobIndex: number) => {
    if (mainWindow.isDestroyed()) return;
    const evt: ProgressEvent = {
      jobs: jobs.map((j) => ({ ...j })),
      jobIndex,
      totalJobs: jobs.length,
    };
    mainWindow.webContents.send('scrape:progresso', evt);
  };

  console.log(`[orq] 🚀 ${jobs.length} job(s): ${refs.length} ref(s) × ${meses.length} mês(es)`);

  // 1. Abre Chrome uma única vez
  let handle: BrowserHandle;
  try {
    handle = await abrirBrowser();
  } catch (err) {
    if (cancelamentoSolicitado) {
      console.log('[orq] 🛑 Execução cancelada durante a abertura do navegador.');
      return;
    }
    throw err;
  }
  handleAtivo = handle;

  try {
    // Se o usuário cancelou enquanto abrirBrowser() ainda estava abrindo
    // (quando handleAtivo ainda era null), fecha o Chrome no finally e sai quieto.
    if (cancelamentoSolicitado) {
      console.log('[orq] 🛑 Execução cancelada logo após abrir o navegador.');
      return;
    }

    // 2. Login inicial no SIAPS + OAuth Google (falhas aqui rejeitam o IPC,
    //    exceto quando houve cancelamento solicitado pela UI)
    let oauth: Awaited<ReturnType<typeof obterClienteOAuth>>;
    try {
      await pedirLoginEMinimizar(handle, refs[0].url, mainWindow, 'inicial');
      if (cancelamentoSolicitado) {
        console.log('[orq] 🛑 Execução cancelada durante o login inicial.');
        return;
      }

      console.log('[orq] 🔑 Autenticando no Google...');
      oauth = await obterClienteOAuth();
      if (cancelamentoSolicitado) {
        console.log('[orq] 🛑 Execução cancelada durante a autenticação Google.');
        return;
      }
    } catch (err) {
      if (cancelamentoSolicitado) {
        console.log('[orq] 🛑 Execução cancelada antes do início dos downloads.');
        return;
      }
      throw err;
    }

    // 3. Loop pelos jobs com retry em caso de sessão expirada
    let abortarRestantes = false;
    for (let i = 0; i < jobs.length; i++) {
      if (cancelamentoSolicitado || abortarRestantes) break;
      // Se a usuária fechou a janela mid-batch, não faz sentido continuar
      // executando (o UI já sumiu, não há pra onde mandar progresso).
      if (mainWindow.isDestroyed()) {
        console.log('[orq] 🛑 Janela principal destruída — abortando execução.');
        break;
      }

      const job = jobs[i];
      const ref = refs.find((r) => r.id === job.refId)!;
      const mes = meses.find((m) => m.label === job.mesLabel)!;

      let jaTentouRelogin = false;

      // Rastreia qual fase estava rodando quando o erro caiu, pra prefixar
      // a mensagem final. Sem isso o log só diz "ENOTDIR" e a gente não sabe
      // se foi no baixar, processar ou enviar.
      let faseAtual: 'baixar' | 'processar' | 'enviar' = 'baixar';

      while (true) {
        if (cancelamentoSolicitado) break;
        try {
          // === FASE 1: baixar ===
          faseAtual = 'baixar';
          job.status = 'baixando';
          enviarProgresso(i);
          const pastaDestino = path.join(app.getPath('userData'), 'downloads');
          console.log(`[orq] 📥 job ${i + 1}/${jobs.length}: ${ref.nome} / ${mes.label} — baixando (pasta=${pastaDestino})`);
          const arquivos = await baixarIndicador(handle.page, ref, [mes], {
            pastaDestino,
            debug: true,
          });
          if (arquivos.length === 0) throw new Error('Scraper não retornou caminho do CSV');

          // Indicadores de gestação vêm em 2 arquivos ("total" e "com desfecho"):
          // cada um vira uma aba ("Out-26" e "Out-26 com desfecho").
          let resultado: Awaited<ReturnType<typeof uploadResultado>> | undefined;
          for (const csvPath of arquivos) {
            const nomeAba = /-com-desfecho\.csv$/.test(csvPath)
              ? `${mes.label} com desfecho`
              : /-parte-(\d+)\.csv$/.test(csvPath)
                ? `${mes.label} parte ${csvPath.match(/-parte-(\d+)\.csv$/)![1]}`
                : mes.label;

            // === FASE 2: processar ===
            faseAtual = 'processar';
            job.status = 'processando';
            enviarProgresso(i);
            console.log(`[orq] 🧹 processando ${csvPath}`);
            const limpo = limparCsv(csvPath);

            // === FASE 3: enviar ===
            faseAtual = 'enviar';
            job.status = 'enviando';
            enviarProgresso(i);
            console.log(`[orq] ☁️  enviando pro Drive (aba "${nomeAba}")`);
            const enviado = await uploadResultado(oauth, {
              setorNome: ref.setorNome,
              refNome: ref.nome,
              mesLabel: nomeAba,
              dados: { colunas: limpo.colunas, linhas: limpo.linhas },
            });
            resultado ??= enviado;

            // Upload OK — apaga o CSV local. Os dados já estão no Drive.
            try {
              if (fs.existsSync(csvPath)) fs.unlinkSync(csvPath);
            } catch (err) {
              console.warn(`[orq] ⚠️  Falha ao apagar ${csvPath}:`, (err as Error).message);
            }
          }
          if (!resultado) throw new Error('Nenhum arquivo enviado');

          job.status = 'concluido';
          job.sheetUrl = resultado.url;
          enviarProgresso(i);
          console.log(`[orq] ✅ ${ref.nome} / ${mes.label} → ${resultado.url}`);
          break; // sai do while, próximo job
        } catch (err) {
          if (cancelamentoSolicitado) break;
          if (err instanceof SessaoSiapsExpirada && !jaTentouRelogin) {
            console.warn(`[orq] ⚠️  Sessão expirou em ${ref.nome}/${mes.label}. Pedindo login.`);
            jaTentouRelogin = true;
            try {
              await pedirLoginEMinimizar(handle, ref.url, mainWindow, 'sessao-expirada');
            } catch (reloginErr) {
              if (cancelamentoSolicitado) break;
              const msgRelogin =
                reloginErr instanceof Error ? reloginErr.message : String(reloginErr);
              console.error(
                `[orq] ❌ Falha ao refazer login em ${ref.nome} / ${mes.label}:`,
                msgRelogin,
              );
              job.status = 'erro';
              job.erro = mensagemAmigavel(reloginErr);
              for (let k = i + 1; k < jobs.length; k++) {
                if (jobs[k].status === 'pendente') {
                  jobs[k].status = 'erro';
                  jobs[k].erro = 'Não executado porque o login no SIAPS não foi refeito.';
                }
              }
              enviarProgresso(i);
              abortarRestantes = true;
              break;
            }
            if (cancelamentoSolicitado) break;
            continue; // tenta o mesmo job de novo
          }

          // Falha definitiva — marca como erro, prefixa a mensagem com a fase
          // que estava rodando, loga todos os campos do ErrnoException pra
          // diagnóstico (o log fica no arquivo do userData).
          job.status = 'erro';
          const e = err as NodeJS.ErrnoException & { syscall?: string };
          const msgOriginal = e.message || String(err);
          // Anexa fase à mensagem original ANTES de traduzir — assim o usuário
          // vê "no download: ..." ou "ao salvar planilha: ..."
          const prefixoFase =
            faseAtual === 'baixar'
              ? 'no download'
              : faseAtual === 'processar'
                ? 'ao processar o arquivo'
                : 'ao salvar planilha';
          const erroComFase = new Error(`${prefixoFase}: ${msgOriginal}`);
          (erroComFase as any).code = e.code;
          job.erro = mensagemAmigavel(erroComFase);
          enviarProgresso(i);
          console.error(
            `[orq] ❌ ${ref.nome} / ${mes.label} [fase=${faseAtual}]:`,
            msgOriginal,
            `| code=${e.code ?? '?'} | syscall=${e.syscall ?? '?'} | path=${e.path ?? '?'} | errno=${e.errno ?? '?'}`,
          );
          if (e.stack) console.error(`[orq]    stack:`, e.stack.split('\n').slice(0, 6).join('\n'));
          break;
        }
      }
    }
  } finally {
    if (handleAtivo === handle) {
      handleAtivo = null;
    }
    await handle.context.close().catch(() => {});
  }

  // 4. Done — pula evento se foi cancelado (UI já voltou pro setup sozinha)
  if (cancelamentoSolicitado) {
    console.log(`[orq] 🛑 Execução cancelada após ${((Date.now() - inicio) / 1000).toFixed(1)}s.`);
    return;
  }

  const done: DoneEvent = {
    jobs: jobs.map((j) => ({ ...j })),
    duracaoMs: Date.now() - inicio,
  };
  if (!mainWindow.isDestroyed()) {
    mainWindow.webContents.send('scrape:concluido', done);
  }

  const sucesso = jobs.filter((j) => j.status === 'concluido').length;
  const erros = jobs.filter((j) => j.status === 'erro').length;
  console.log(
    `[orq] 🏁 ${((Date.now() - inicio) / 1000).toFixed(1)}s — ${sucesso} ok, ${erros} erro(s)`,
  );

  // Notificação nativa do sistema — execuções longas, ding/toast avisa que
  // o trabalho terminou.
  if (Notification.isSupported()) {
    const titulo =
      erros === 0
        ? '✅ Exportação concluída!'
        : sucesso === 0
          ? '❌ Exportação falhou'
          : `⚠️ Concluído com ${erros} erro(s)`;

    const corpo =
      erros === 0
        ? `${sucesso} planilha(s) criada(s) no Google Sheets.`
        : `${sucesso} de ${jobs.length} planilha(s) com sucesso. Abra o app pra ver detalhes.`;

    try {
      const notif = new Notification({ title: titulo, body: corpo, silent: false });
      notif.on('click', () => {
        if (!mainWindow.isDestroyed()) {
          if (mainWindow.isMinimized()) mainWindow.restore();
          mainWindow.focus();
        }
      });
      notif.show();
    } catch (err) {
      console.warn('[orq] Falha ao mostrar notificação:', (err as Error).message);
    }
  }
}
