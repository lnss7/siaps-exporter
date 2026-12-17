import { appendFileSync, mkdirSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import type { BrowserContext, Download, Page, Response } from 'playwright';

const sensivel = /token|senha|password|secret|cpf|authorization/i;
const oculto = '[REMOVIDO]';
const limite = 200 * 1024;
const seletorSenha = 'input[type="password" i]';

function redigirParametros(parametros: URLSearchParams): boolean {
  let alterado = false;
  for (const chave of new Set(parametros.keys())) {
    if (!sensivel.test(chave)) continue;
    parametros.set(chave, oculto);
    alterado = true;
  }
  return alterado;
}

export function redigirUrl(endereco: string): string {
  try {
    const url = new URL(endereco);
    const alterouParametros = redigirParametros(url.searchParams);
    const tinhaCredenciais = Boolean(url.username || url.password);
    url.username = '';
    url.password = '';
    return alterouParametros || tinhaCredenciais ? url.href : endereco;
  } catch {
    return endereco;
  }
}

function redigirCorpo(texto: string, tipo = ''): string | null {
  try {
    const json: unknown = JSON.parse(texto);
    return JSON.stringify(json, (chave, valor) => sensivel.test(chave) ? oculto : valor);
  } catch {
    if (/json|multipart/i.test(tipo)) return null;
    if (/x-www-form-urlencoded/i.test(tipo)) {
      const parametros = new URLSearchParams(texto);
      redigirParametros(parametros);
      return parametros.toString();
    }
    return texto;
  }
}

function limitarCorpo(texto: string | null) {
  const bytes = texto === null ? null : Buffer.from(texto);
  if (!bytes || bytes.length <= limite) return { corpoResposta: texto, truncado: false };
  // Evita cortar no meio de um caractere UTF-8.
  let fim = limite;
  while ((bytes[fim] & 0xc0) === 0x80) fim--;
  return { corpoResposta: bytes.subarray(0, fim).toString(), truncado: true };
}

type EventoPagina =
  | { tipo: 'click' | 'change'; elemento: object; ancestrais: object[]; caminhoCss: string }
  | { tipo: 'carregamento'; visivel: boolean; duracaoMs: number | null };

const nomeBinding = '__siapsRegistrarEvento';
const nomeInstalacao = '__siapsGravadorInstalado';

// Executada dentro de cada documento, inclusive nos iframes de outra origem.
function instalarCaptura({ binding, instalacao, senha }: { binding: string; instalacao: string; senha: string }) {
  const globais = window as unknown as Record<string, unknown>;
  if (globais[instalacao]) return;
  globais[instalacao] = true;
  // Métodos evitam referências ao auxiliar de nomes do tsx no código serializado.
  const { enviar, caminho, descrever, observar } = {
    enviar(evento: EventoPagina) {
      const registrar = globais[binding] as (evento: EventoPagina) => Promise<void>;
      void registrar(evento).catch(() => {});
    },
    caminho(elemento: Element) {
      const partes: string[] = [];
      for (let atual: Element | null = elemento; atual; atual = atual.parentElement) {
        const tag = CSS.escape(atual.localName);
        if (atual === document.body) {
          partes.unshift(tag);
          break;
        }
        const irmaos = atual.parentElement
          ? Array.from(atual.parentElement.children).filter(irmao => irmao.localName === atual!.localName)
          : [];
        partes.unshift(irmaos.length > 1 ? `${tag}:nth-of-type(${irmaos.indexOf(atual) + 1})` : tag);
      }
      return partes.join(' > ');
    },
    descrever(elemento: Element) {
      return {
        tag: elemento.localName,
        id: elemento.getAttribute('id'),
        classes: Array.from(elemento.classList),
        role: elemento.getAttribute('role'),
        name: elemento.getAttribute('name'),
        formcontrolname: elemento.getAttribute('formcontrolname'),
        atributos: Object.fromEntries(Array.from(elemento.attributes)
          .filter(({ name }) => /^(aria|data)-/.test(name))
          .map(({ name, value }) => [name, /token|senha|password|secret|cpf|authorization/i.test(name) ? '[REMOVIDO]' : value])),
        texto: elemento.matches('input, textarea, [contenteditable]') ? ''
          : (elemento.textContent ?? '').trim().replace(/\s+/g, ' ').slice(0, 200),
        caminhoCss: caminho(elemento),
        selecionados: elemento instanceof HTMLSelectElement
          ? Array.from(elemento.selectedOptions, opcao => opcao.label.trim().slice(0, 200)) : undefined,
        marcado: elemento instanceof HTMLInputElement && ['checkbox', 'radio'].includes(elemento.type)
          ? elemento.checked : undefined,
      };
    },
    observar() {
      const visivel = Array.from(document.querySelectorAll(
        '.p-blockui-document, [aria-busy="true"][data-pc-name="blockui"]',
      )).some(elemento => {
        const estilo = getComputedStyle(elemento);
        return elemento.getClientRects().length > 0 && estilo.visibility === 'visible' && estilo.opacity !== '0';
      });
      if (visivel === (desde !== null)) return;
      const agora = performance.now();
      enviar({ tipo: 'carregamento', visivel, duracaoMs: desde === null ? null : Math.round(agora - desde) });
      desde = visivel ? agora : null;
    },
  };
  for (const tipo of ['click', 'change'] as const) {
    document.addEventListener(tipo, evento => {
      const alvo = evento.composedPath()[0];
      if (!(alvo instanceof Element) || alvo.closest(senha) ||
          (alvo.closest('label') as HTMLLabelElement | null)?.control?.matches(senha)) return;
      const ancestrais: object[] = [];
      for (let pai = alvo.parentElement; pai && ancestrais.length < 5; pai = pai.parentElement) {
        ancestrais.push(descrever(pai));
      }
      enviar({ tipo, elemento: descrever(alvo), ancestrais, caminhoCss: caminho(alvo) });
    }, true);
  }

  let desde: number | null = null;
  // Só um timer leve: observar cada mutação do DOM deixava o SIAPS (Angular) lento.
  window.setInterval(observar, 500);
  observar();
}

export function criarPastaGravacao(raiz = 'gravacoes'): string {
  const agora = new Date();
  const dois = (n: number) => String(n).padStart(2, '0');
  const base = `${agora.getFullYear()}-${dois(agora.getMonth() + 1)}-${dois(agora.getDate())}_` +
    `${dois(agora.getHours())}-${dois(agora.getMinutes())}-${dois(agora.getSeconds())}`;
  mkdirSync(raiz, { recursive: true });
  for (let tentativa = 1; ; tentativa++) {
    const pasta = resolve(raiz, tentativa === 1 ? base : `${base}_${tentativa}`);
    try {
      mkdirSync(pasta);
      return pasta;
    } catch (erro) {
      if ((erro as NodeJS.ErrnoException).code !== 'EEXIST') throw erro;
    }
  }
}

type AcaoCodegen = { action: { name: string; url?: string }; frame: { pageAlias: string } };
type EventoCodegen = (pagina: Page, dados: AcaoCodegen, codigo: string) => void;
type ContextoCodegen = BrowserContext & {
  _enableRecorder(opcoes: {
    language: 'javascript'; mode: 'recording'; recorderMode: 'api';
    outputFile: string; handleSIGINT: false;
  }, eventos: { actionAdded: EventoCodegen; actionUpdated: EventoCodegen }): Promise<void>;
  _disableRecorder(): Promise<void>;
};

export interface OpcoesGravacao {
  /** Gera codigo.ts com o gravador do Playwright. Pesa no navegador: desligado por padrão. */
  codigo?: boolean;
  /** Print a cada clique. Pesa no navegador: por padrão só no ENTER e no início de cada trecho. */
  printPorClique?: boolean;
}

export async function iniciarGravacao(
  contexto: BrowserContext,
  diretorio: string,
  atrasoTelaMs = 1500,
  { codigo: gerarCodigo = false, printPorClique = false }: OpcoesGravacao = {},
) {
  const pasta = resolve(diretorio);
  const telas = join(pasta, 'telas');
  const pastaDownloads = join(pasta, 'downloads');
  const arquivoCodigo = join(pasta, 'codigo.ts');
  mkdirSync(telas, { recursive: true });
  mkdirSync(pastaDownloads, { recursive: true });
  const contagens = { cliques: 0, rede: 0, carregamentos: 0, downloads: 0, telas: 0 };
  for (const nome of ['cliques', 'rede', 'carregamentos', 'downloads']) {
    writeFileSync(join(pasta, `${nome}.jsonl`), '');
  }
  const inicio = new Date().toISOString();
  const takes = [{ nome: 'inicio', inicio }];
  let take = takes[0].nome;
  let ativa = true;
  let ultimaPagina: Page | undefined;
  const ultimosCliques = new WeakMap<Page, number>();
  const pendencias = new Set<Promise<void>>();
  const urls = new Set<string>();
  const downloads: object[] = [];
  let numeroTela = 0;
  let filaTelas = Promise.resolve();
  const telasPendentes = new Map<Page, { id: string; timer: NodeJS.Timeout }>();
  const avisar = (operacao: string, erro?: unknown) => {
    // Só a primeira linha: o Playwright anexa logs longos nas seguintes.
    const motivo = erro ? ` (${redigirUrl(String((erro as Error).message ?? erro).split('\n')[0])})` : '';
    console.warn(`[gravador] Falha ao ${operacao}.${motivo}`);
  };
  const acompanhar = (tarefa: Promise<void>, operacao: string) => {
    const pendencia = tarefa.catch(erro => avisar(operacao, erro));
    pendencias.add(pendencia);
    void pendencia.then(() => pendencias.delete(pendencia));
  };
  const registrar = (arquivo: 'cliques' | 'rede' | 'carregamentos' | 'downloads', dados: object) => {
    appendFileSync(join(pasta, `${arquivo}.jsonl`), JSON.stringify(dados) + '\n');
    contagens[arquivo]++;
  };
  const visitar = (url: string) => {
    const limpa = redigirUrl(url);
    urls.add(limpa);
    return limpa;
  };
  const proximaTela = () => String(++numeroTela).padStart(3, '0');
  const enfileirarTela = (pagina: Page, id: string, comPrint = printPorClique) => {
    filaTelas = filaTelas.then(async () => {
      const salvarHtml = async (quadro: ReturnType<Page['mainFrame']>, nome: string) => {
        const html = await quadro.content();
        // O valor digitado costuma existir só na propriedade DOM. Remova também
        // atributos gravados por frameworks em campos de senha.
        const limpo = html.replace(/<input\b(?:[^>"']|"[^"]*"|'[^']*')*>/gi, tag =>
          /\btype\s*=\s*(?:"password"|'password'|password(?=[\s/>]))/i.test(tag)
            ? '<input type="password">' : tag);
        writeFileSync(join(telas, `${nome}.html`), limpo);
      };
      const principal = pagina.mainFrame();
      await salvarHtml(principal, id).catch(erro => avisar(`salvar HTML da tela ${id}`, erro));
      const quadros = pagina.frames().filter(quadro => quadro !== principal);
      for (const [indice, quadro] of quadros.entries()) {
        await salvarHtml(quadro, `${id}-iframe-${indice + 1}`)
          .catch(erro => avisar(`salvar iframe da tela ${id}`, erro));
      }
      if (comPrint) {
        await pagina.screenshot({
          path: join(telas, `${id}.png`), timeout: 5000,
          style: `${seletorSenha} { visibility: hidden !important; }`,
        });
      }
      contagens.telas++;
    }).catch(erro => avisar(`salvar tela ${id}`, erro));
    return filaTelas;
  };
  function dispararTela(pagina: Page) {
    const pendente = telasPendentes.get(pagina);
    if (!pendente) return;
    clearTimeout(pendente.timer);
    telasPendentes.delete(pagina);
    return enfileirarTela(pagina, pendente.id);
  }
  function agendarTela(pagina: Page) {
    const anterior = telasPendentes.get(pagina);
    if (anterior) clearTimeout(anterior.timer);
    const id = anterior?.id ?? proximaTela();
    telasPendentes.set(pagina, { id, timer: setTimeout(() => dispararTela(pagina), atrasoTelaMs) });
    return id;
  }

  const aoResponder = (resposta: Response) => {
    const pedido = resposta.request();
    if (!ativa || !['xhr', 'fetch'].includes(pedido.resourceType())) return;
    const momento = { timestamp: new Date().toISOString(), take };
    const envio = pedido.postData();
    const corpoRequisicao = envio === null ? null : redigirCorpo(envio, pedido.headers()['content-type']);
    acompanhar((async () => {
      const tipo = resposta.headers()['content-type'] ?? '';
      const disposicao = resposta.headers()['content-disposition'] ?? null;
      const texto = /^(text\/)|json|xml|javascript|x-www-form-urlencoded/i.test(tipo);
      let corpo: string | null = null;
      if (texto) {
        let temporizador: NodeJS.Timeout | undefined;
        try {
          const prazo = new Promise<never>((_, rejeitar) => {
            temporizador = setTimeout(() => rejeitar(new Error('Tempo de leitura excedido')), 15000);
          });
          corpo = redigirCorpo(await Promise.race([resposta.text(), prazo]), tipo);
        } catch (erro) {
          avisar('ler corpo da resposta', erro);
        } finally {
          clearTimeout(temporizador);
        }
      }
      const tempo = pedido.timing();
      registrar('rede', {
        ...momento, metodo: pedido.method(), url: redigirUrl(resposta.url()), status: resposta.status(),
        duracaoMs: tempo.responseEnd >= 0 ? tempo.responseEnd
          : tempo.responseStart >= 0 ? tempo.responseStart : null,
        corpoRequisicao,
        contentType: tipo || null, contentDisposition: disposicao, ...limitarCorpo(corpo),
      });
    })(), 'registrar resposta');
  };
  const observarPagina = (pagina: Page) => {
    ultimaPagina = pagina;
    visitar(pagina.url());
    pagina.on('framenavigated', quadro => {
      if (ativa) visitar(quadro.url());
    });
    pagina.on('download', (download: Download) => {
      if (!ativa) return;
      const agora = Date.now();
      const clique = ultimosCliques.get(pagina);
      const nomeSugerido = download.suggestedFilename();
      const seguro = nomeSugerido.replace(/[^a-z0-9._-]/gi, '_').slice(-150).replace(/[. ]+$/, '');
      const nome = `${String(downloads.length + 1).padStart(3, '0')}-${seguro || 'arquivo'}`;
      const dados = {
        timestamp: new Date(agora).toISOString(), take, nomeSugerido, nome,
        url: redigirUrl(download.url()), desdeCliqueMs: clique === undefined ? null : agora - clique,
      };
      const registro = { ...dados, salvo: false };
      downloads.push(registro);
      registrar('downloads', dados);
      acompanhar(download.saveAs(join(pastaDownloads, nome)).then(() => {
        registro.salvo = true;
      }), `salvar download ${nome}`);
    });
  };
  contexto.on('response', aoResponder);
  contexto.on('page', observarPagina);
  for (const pagina of contexto.pages()) {
    observarPagina(pagina);
    for (const quadro of pagina.frames()) visitar(quadro.url());
  }

  await contexto.exposeBinding(nomeBinding, ({ page, frame }, evento: EventoPagina) => {
    if (!ativa) return;
    ultimaPagina = page;
    const agora = Date.now();
    const dados = {
      timestamp: new Date(agora).toISOString(), take,
      url: visitar(page.url()), urlFrame: visitar(frame.url()), ...evento,
    };
    if (evento.tipo === 'carregamento') {
      registrar('carregamentos', dados);
      return;
    }
    if (evento.tipo === 'click') ultimosCliques.set(page, agora);
    const tela = evento.tipo === 'click' ? agendarTela(page) : telasPendentes.get(page)?.id;
    registrar('cliques', { ...dados, tela: tela ?? null });
  });
  const parametros = { binding: nomeBinding, instalacao: nomeInstalacao, senha: seletorSenha };
  await contexto.addInitScript(instalarCaptura, parametros);
  await Promise.all(contexto.pages().flatMap(pagina => pagina.frames().map(quadro =>
    quadro.evaluate(instalarCaptura, parametros).catch(erro => avisar('instalar captura no documento', erro)),
  )));

  let versaoChrome = contexto.browser()?.version() ?? null;
  const paginaInicial = contexto.pages()[0];
  if (paginaInicial && !versaoChrome) {
    try {
      const sessao = await contexto.newCDPSession(paginaInicial);
      try {
        versaoChrome = (await sessao.send('Browser.getVersion')).product;
      } finally {
        await sessao.detach();
      }
    } catch (erro) {
      avisar('consultar versão do Chrome', erro);
    }
  }

  const codegen = contexto as ContextoCodegen;
  const codigoInicial = "// Ações geradas pelo Playwright. Complete os campos de texto manualmente.\n" +
    "import type { BrowserContext } from 'playwright';\n\n" +
    "export async function executar(context: BrowserContext) {\n";
  writeFileSync(arquivoCodigo, codigoInicial + '}\n');
  let codigoAtivo = false;
  const aliases = new Set<string>();
  const trechosCodigo: { introducao: string; acao: string }[] = [];
  function escreverAcao(pagina: Page, { action, frame }: AcaoCodegen, codigo: string, atualizar = false) {
    if (!ativa || !codigo) return;
    // O modo API entrega a ação em memória antes de persistir o texto gerado.
    if (['fill', 'assertValue', 'assertSnapshot'].includes(action.name)) return;
    const alias = frame.pageAlias;
    let introducao = '';
    if (!aliases.has(alias) && action.name !== 'openPage') {
      introducao += `  const ${alias} = await context.newPage();\n`;
      if (!action.url) introducao += `  await ${alias}.goto(${JSON.stringify(redigirUrl(pagina.url()))});\n`;
    }
    aliases.add(alias);
    if (action.url && redigirUrl(action.url) !== action.url) {
      codigo = codigo.replace(/^\s*await \w+\.goto\(.*\);$/m,
        () => `  await ${alias}.goto(${JSON.stringify(redigirUrl(action.url!))});`);
    }
    // Mantém o arquivo válido após cada ação, inclusive antes de finalizar.
    const ultimo = trechosCodigo[trechosCodigo.length - 1];
    if (atualizar && ultimo) ultimo.acao = codigo;
    else trechosCodigo.push({ introducao, acao: codigo });
    try {
      const acoes = trechosCodigo.map(trecho => trecho.introducao + trecho.acao + '\n').join('');
      writeFileSync(arquivoCodigo, codigoInicial + acoes + '}\n');
    } catch (erro) {
      avisar('salvar código gerado', erro);
    }
  }
  if (gerarCodigo) try {
    await codegen._enableRecorder({
      language: 'javascript', mode: 'recording', recorderMode: 'api',
      outputFile: arquivoCodigo, handleSIGINT: false,
    }, {
      actionAdded: escreverAcao,
      actionUpdated: (pagina, acao, codigo) => escreverAcao(pagina, acao, codigo, true),
    });
    codigoAtivo = true;
  } catch (erro) {
    avisar('ativar geração de código do Playwright', erro);
  }

  let encerramento: Promise<ResumoGravacao> | undefined;
  function finalizar() {
    return encerramento ??= (async () => {
      ativa = false;
      contexto.off('page', observarPagina);
      contexto.off('response', aoResponder);
      contexto.off('close', aoFechar);
      for (const pagina of telasPendentes.keys()) dispararTela(pagina);
      const fim = new Date().toISOString();
      if (codigoAtivo) await codegen._disableRecorder().catch(() => {});
      await Promise.all([filaTelas, ...pendencias]);
      const resumo = {
        inicio, fim, takes, contagens, downloads, urls: [...urls],
        versoes: {
          node: process.version,
          playwright: (require('playwright/package.json') as { version: string }).version,
          chrome: versaoChrome,
        },
      };
      writeFileSync(join(pasta, 'resumo.json'), JSON.stringify(resumo, null, 2) + '\n');
      return resumo;
    })();
  }
  function aoFechar() {
    void finalizar().catch(erro => avisar('escrever resumo', erro));
  }
  contexto.once('close', aoFechar);

  return {
    pasta,
    iniciarTake(nome: string) {
      if (!ativa) return;
      take = nome;
      takes.push({ nome, inicio: new Date().toISOString() });
      return this.forcarTela();
    },
    forcarTela() {
      if (!ativa) return;
      const pagina = ultimaPagina && !ultimaPagina.isClosed()
        ? ultimaPagina : contexto.pages().at(-1);
      if (!pagina) return;
      dispararTela(pagina);
      return enfileirarTela(pagina, proximaTela(), true);
    },
    finalizar,
  };
}

interface ResumoGravacao {
  inicio: string;
  fim: string;
  takes: { nome: string; inicio: string }[];
  contagens: Record<string, number>;
  downloads: object[];
  urls: string[];
  versoes: { node: string; playwright: string; chrome: string | null };
}
