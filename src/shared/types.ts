/**
 * Tipos compartilhados entre main e renderer.
 * NÃO importar nada de electron, fs, ou playwright aqui — esse arquivo
 * é incluído no bundle do renderer também.
 */

export interface Ref {
  id: number;
  nome: string;
  url: string;
  /** Texto exato da opção no dropdown "Relatórios" do SIAPS. */
  relatorio?: string;
}

export interface Setor {
  chave: string;
  nome: string;
  base_url: string;
  referencias: Ref[];
}

export interface Mes {
  label: string;
  ano: number;
  indice: number;
}

export type StatusJob = 'pendente' | 'baixando' | 'processando' | 'enviando' | 'concluido' | 'erro';

export interface Job {
  refId: number;
  refNome: string;
  setor: string;
  mesLabel: string;
  status: StatusJob;
  sheetUrl?: string;
  erro?: string;
}

export interface ProgressEvent {
  jobs: Job[];
  jobIndex: number;
  totalJobs: number;
}

export interface ScrapeOptions {
  refIds: number[];
  meses: Mes[];
}

export interface DoneEvent {
  jobs: Job[];
  duracaoMs: number;
}

/**
 * Emitido quando o Device Flow do Google entrega o código pra usuária digitar
 * em google.com/device. A UI mostra esse código + URL e fica em "aguardando".
 */
/** Estado da atualização do app, enviado do main pra tela. */
export type EstadoAtualizacao =
  | { fase: 'nenhuma' }
  | { fase: 'disponivel'; versao: string }
  | { fase: 'baixando'; versao: string; percentual: number }
  | { fase: 'instalando'; versao: string }
  | { fase: 'erro'; versao: string; mensagem: string };

export interface DeviceCodeEvent {
  userCode: string;
  verificationUrl: string;
  expiraEm: number; // timestamp absoluto em ms
}
