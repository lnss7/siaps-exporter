/**
 * API falsa pra ver a interface no navegador comum (`npm run dev:web`),
 * sem Electron, sem SIAPS e sem Google. Só é carregada em desenvolvimento,
 * quando `window.api` não existe.
 *
 * Parâmetros na URL:
 *   ?atualizacao  → mostra o aviso de nova versão
 *   ?erro         → a exportação simulada termina com um job em erro
 */
import refs from '../../config/refs.json';
import { gerarMesesDisponiveis } from '../shared/meses';
import type { Api, CacheMeses, InfoUsuario, StatusDescoberta } from '../preload/preload';
import type {
  DeviceCodeEvent,
  DoneEvent,
  EstadoAtualizacao,
  Job,
  ProgressEvent,
  ScrapeOptions,
} from '../shared/types';

type Ouvinte<T> = (evt: T) => void;

function canal<T>() {
  const ouvintes = new Set<Ouvinte<T>>();
  return {
    emitir: (evt: T) => ouvintes.forEach((cb) => cb(evt)),
    ouvir: (cb: Ouvinte<T>) => {
      ouvintes.add(cb);
      return () => {
        ouvintes.delete(cb);
      };
    },
  };
}

const esperar = (ms: number) => new Promise((r) => setTimeout(r, ms));

export function criarApiFalsa(): Api {
  const params = new URLSearchParams(location.search);
  const progresso = canal<ProgressEvent>();
  const concluido = canal<DoneEvent>();
  const statusMeses = canal<StatusDescoberta>();
  const deviceCode = canal<DeviceCodeEvent>();
  const atualizacao = canal<EstadoAtualizacao>();

  let estadoAtualizacao: EstadoAtualizacao = params.has('atualizacao')
    ? { fase: 'disponivel', versao: '9.9.9' }
    : { fase: 'nenhuma' };
  let cancelado = false;

  const nomesRefs = new Map<number, { nome: string; setor: string }>();
  for (const setor of Object.values(refs.setores) as any[]) {
    for (const r of setor.referencias) nomesRefs.set(r.id, { nome: r.nome, setor: setor.nome });
  }

  const api = {
    listarRefs: async () => refs,
    abrirUrl: async (url: string) => {
      window.open(url, '_blank');
    },
    iniciarScrape: async (opts: ScrapeOptions) => {
      cancelado = false;
      const inicio = Date.now();
      const jobs: Job[] = opts.refIds.flatMap((id) =>
        opts.meses.map((m) => ({
          refId: id,
          refNome: nomesRefs.get(id)?.nome ?? `Ref ${id}`,
          setor: nomesRefs.get(id)?.setor ?? '',
          mesLabel: m.label,
          status: 'pendente' as const,
        })),
      );
      const emitir = (i: number) =>
        progresso.emitir({ jobs: jobs.map((j) => ({ ...j })), jobIndex: i, totalJobs: jobs.length });

      for (let i = 0; i < jobs.length; i++) {
        for (const status of ['baixando', 'processando', 'enviando'] as const) {
          if (cancelado) return;
          jobs[i].status = status;
          emitir(i);
          await esperar(700);
        }
        if (params.has('erro') && i === jobs.length - 1) {
          jobs[i].status = 'erro';
          jobs[i].erro = 'Erro simulado: o SIAPS demorou demais para responder.';
        } else {
          jobs[i].status = 'concluido';
          jobs[i].sheetUrl = 'https://docs.google.com/spreadsheets';
        }
        emitir(i);
      }
      concluido.emitir({ jobs, duracaoMs: Date.now() - inicio });
    },
    cancelarScrape: async () => {
      cancelado = true;
    },

    loginGoogle: async (): Promise<InfoUsuario> => {
      deviceCode.emitir({
        userCode: 'ABCD-EFGH',
        verificationUrl: 'https://www.google.com/device',
        expiraEm: Date.now() + 30 * 60_000,
      });
      await esperar(3000);
      return { email: 'teste@exemplo.com', nome: 'Usuária de Teste' };
    },
    deslogar: async () => undefined,

    obterMeses: async (): Promise<CacheMeses | null> => null,
    descobrirMeses: async (): Promise<CacheMeses> => {
      statusMeses.emitir({ fase: 'aguardando-login' });
      await esperar(1500);
      statusMeses.emitir({ fase: 'descobrindo' });
      await esperar(1500);
      statusMeses.emitir({ fase: 'concluido' });
      return { atualizadoEm: new Date().toISOString(), meses: Object.values(gerarMesesDisponiveis()) };
    },

    onStatusDescoberta: statusMeses.ouvir,
    onProgresso: progresso.ouvir,
    onConcluido: concluido.ouvir,

    obterEstadoAtualizacao: async () => estadoAtualizacao,
    instalarAtualizacao: async () => {
      if (estadoAtualizacao.fase !== 'disponivel' && estadoAtualizacao.fase !== 'erro') return;
      const versao = estadoAtualizacao.versao;
      for (let p = 0; p <= 100; p += 5) {
        estadoAtualizacao = { fase: 'baixando', versao, percentual: p };
        atualizacao.emitir(estadoAtualizacao);
        await esperar(120);
      }
      estadoAtualizacao = { fase: 'instalando', versao };
      atualizacao.emitir(estadoAtualizacao);
    },
    onEstadoAtualizacao: atualizacao.ouvir,

    onDeviceCode: deviceCode.ouvir,
  };

  return api as unknown as Api;
}
