/**
 * ERROS — traduz mensagens técnicas (Playwright, googleapis, rede) em texto
 * que o usuário consegue entender, sem stack trace ou nomes de selectors.
 *
 * Usado no orquestrador antes de gravar `job.erro` (que vai pra UI) e em
 * qualquer outro lugar onde mostramos erro pra o humano.
 */

/**
 * Remove o prefixo adicionado pelo Electron em erros de `ipcRenderer.invoke`,
 * ex.: "Error invoking remote method 'scrape:iniciar': Error: ...".
 */
export function removerPrefixoIpc(msg: string): string {
  return msg.replace(/^Error invoking remote method ['"][^'"]+['"]:\s*(?:Error:\s*)*/i, '');
}

export function mensagemAmigavel(err: unknown): string {
  const raw = removerPrefixoIpc(err instanceof Error ? err.message : String(err));
  const lower = raw.toLowerCase();

  // --- Rede / conectividade ---
  if (
    lower.includes('enotfound') ||
    lower.includes('econnrefused') ||
    lower.includes('econnreset') ||
    lower.includes('etimedout') ||
    lower.includes('network') ||
    lower.includes('dns')
  ) {
    return 'Sem conexão com a internet. Verifique sua rede e tente de novo.';
  }

  // --- Google Drive / Sheets ---
  if (lower.includes('quota') || lower.includes('rate limit') || lower.includes('429')) {
    return 'Google atingiu o limite de uso por agora. Aguarde alguns minutos e tente de novo.';
  }
  if (lower.includes('invalid_grant') || lower.includes('token has been expired')) {
    return 'Sua conexão com o Google expirou. Saia e entre de novo pra renovar o acesso.';
  }
  if (lower.includes('insufficient') && lower.includes('scope')) {
    return 'Faltam permissões no Google. Saia, entre de novo e aceite todas as permissões pedidas.';
  }
  if (lower.includes('storagequotaexceeded') || lower.includes('storage quota')) {
    return 'Seu Google Drive está cheio. Libere espaço e tente de novo.';
  }
  if (lower.includes('forbidden') || lower.includes('403')) {
    return 'O Google bloqueou o acesso. Verifique se sua conta tem permissão pra criar planilhas.';
  }

  // --- SIAPS ---
  if (raw.includes('SessaoSiapsExpirada') || lower.includes('sessão siaps')) {
    return 'A sessão no SIAPS expirou. O app vai pedir login de novo.';
  }
  if (lower.includes('siaps') && lower.includes('travado')) {
    return 'O SIAPS está muito lento ou fora do ar. Tente de novo em alguns minutos.';
  }
  const loginTimeout = raw.match(/login n[aã]o detectado em ([\d.,]+)\s*minutos?/i);
  if (loginTimeout || lower.includes('login não detectado') || lower.includes('login nao detectado')) {
    const tempo = loginTimeout ? ` (${loginTimeout[1]} min)` : '';
    return `O tempo para fazer login no SIAPS esgotou${tempo}. Tente de novo e conclua o login na janela do Chrome.`;
  }

  // --- Playwright (clicks / timeouts) ---
  if (lower.includes('has been closed')) {
    return 'A janela do Chrome foi fechada antes de terminar. Tente de novo e deixe ela aberta até o fim.';
  }
  if (lower.includes('timeout') && lower.includes('click')) {
    return 'O SIAPS travou ao tentar carregar essa página. Tente de novo em alguns minutos.';
  }
  if (lower.includes('elemento não encontrado') || lower.includes('locator')) {
    return 'A página do SIAPS mudou ou não carregou direito. Tente de novo, ou avise o desenvolvedor se persistir.';
  }
  if (lower.includes('timeout')) {
    return 'A operação demorou demais. Tente de novo em alguns minutos.';
  }

  // --- Arquivo / CSV ---
  if (lower.includes('enoent') || lower.includes('no such file')) {
    return 'Um arquivo necessário não foi encontrado. Reinicie o app e tente de novo.';
  }
  if (lower.includes('eperm') || lower.includes('eacces')) {
    return 'Sem permissão pra acessar um arquivo. Verifique se o app não está sendo bloqueado por antivírus.';
  }
  if (lower.includes('enotdir') || lower.includes('not a directory')) {
    return 'Problema com a pasta de downloads. Reinicie o app; se persistir, verifique se o antivírus está bloqueando.';
  }
  if (lower.includes('eisdir') || lower.includes('illegal operation on a directory')) {
    return 'Conflito com uma pasta local. Reinicie o app e tente de novo.';
  }
  if (lower.includes('ebusy') || lower.includes('resource busy')) {
    return 'Um arquivo está em uso por outro programa. Feche planilhas abertas e tente de novo.';
  }

  // --- Fallback ---
  // Mantém a mensagem original se for curta o suficiente pra UI;
  // caso contrário, encurta com sufixo genérico.
  if (raw.length < 140) return raw;
  return `Algo deu errado durante a operação. Tente de novo, e se persistir avise o desenvolvedor. (${raw.slice(0, 80)}...)`;
}
