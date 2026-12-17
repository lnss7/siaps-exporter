import { createInterface } from 'node:readline';
import { parseArgs } from 'node:util';
import { chromium, type LaunchOptions } from 'playwright';
import { abrirBrowser } from './browser';
import { criarPastaGravacao, iniciarGravacao } from './gravador';

async function abrirBrowserParaGravar() {
  // O Playwright normalmente encerra o processo ao receber SIGINT.
  // A CLI precisa salvar as pendências antes de fechar o mesmo perfil.
  const { _playwright: playwright } = chromium as typeof chromium & {
    _playwright: { _defaultLaunchOptions?: LaunchOptions };
  };
  const anteriores = playwright._defaultLaunchOptions;
  playwright._defaultLaunchOptions = { ...anteriores, handleSIGINT: false };
  try {
    return await abrirBrowser();
  } finally {
    playwright._defaultLaunchOptions = anteriores;
  }
}

async function executar() {
  const { values } = parseArgs({ options: {
    url: { type: 'string' },
    codigo: { type: 'boolean' },
    prints: { type: 'boolean' },
  } });
  const url = values.url ?? 'https://acesso-egestoraps.saude.gov.br/login';
  const { context, page } = await abrirBrowserParaGravar();
  const terminal = createInterface({ input: process.stdin, output: process.stdout });
  const linhas = terminal[Symbol.asyncIterator]();
  let navegadorFechado = false;
  let parar = false;
  const interromper = () => {
    parar = true;
    terminal.close();
  };
  const aoFechar = () => {
    navegadorFechado = true;
    interromper();
  };
  context.once('close', aoFechar);
  terminal.on('SIGINT', interromper);
  process.on('SIGINT', interromper);
  let gravacao: Awaited<ReturnType<typeof iniciarGravacao>> | undefined;
  try {
    console.log('FASE 1 — Faça login e vá até a página onde a gravação deve começar.');
    console.log('Quando estiver lá, pressione ENTER neste terminal.');
    void page.goto(url).catch((erro: Error) => {
      if (!parar) console.warn(`[gravador] Falha ao abrir a URL inicial. Você pode navegar pelo Chrome. (${erro.message.split('\n')[0]})`);
    });
    const primeira = await linhas.next();
    if (primeira.done || parar) return;

    gravacao = await iniciarGravacao(context, criarPastaGravacao(), 1500, {
      codigo: values.codigo, printPorClique: values.prints,
    });
    console.log('FASE 2 — Gravando. Digite um nome para iniciar um take, ENTER para salvar uma tela ou sair para encerrar.');
    console.log('Takes sugeridos:');
    console.log('1 caminho-ate-a-aba\n2 download-completo\n3 trocar-indicador\n4 trocar-mes\n5 trocar-ano\n6 trocar-tipo-de-equipe');
    while (!parar) {
      const linha = await linhas.next();
      if (linha.done || parar) break;
      const nome = linha.value.trim();
      if (nome.toLowerCase() === 'sair') break;
      if (nome) {
        void gravacao.iniciarTake(nome);
        console.log(`Take: ${nome}`);
      } else {
        void gravacao.forcarTela();
      }
    }
  } finally {
    terminal.close();
    try {
      if (gravacao) {
        await gravacao.finalizar();
        console.log(`Gravação salva em ${gravacao.pasta}`);
      }
    } finally {
      if (!navegadorFechado) await context.close();
      process.off('SIGINT', interromper);
    }
  }
}

void executar().catch((erro: unknown) => {
  console.error('[gravador] Falha ao executar a gravação:', (erro as Error).message ?? erro);
  process.exitCode = 1;
});
