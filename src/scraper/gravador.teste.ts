import assert from 'node:assert/strict';
import { once } from 'node:events';
import { mkdtemp, readFile, readdir, rm } from 'node:fs/promises';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { chromium } from 'playwright';
import { criarPastaGravacao, iniciarGravacao } from './gravador';

const senha = 'senha-de-teste-8f31';
const token = 'token-de-teste-cb19';
const csv = 'mes,total\n12,42\n';

const pagina = `<!doctype html>
<app-root><f-relatorio><p-panel>
  <button id="consultar">Consultar</button>
  <div class="p-blockui-document" style="display: none">Carregando</div>
  <iframe src="/quadro"></iframe>
  <label>Competência <select><option>Novembro</option><option>Dezembro</option></select></label>
  <a href="/proxima">Próxima</a>
</p-panel></f-relatorio></app-root>
<script>
  document.querySelector('#consultar').onclick = async () => {
    const overlay = document.querySelector('.p-blockui-document');
    overlay.style.display = 'block';
    const resposta = await fetch('/api?token=${token}&mes=12', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ${token}' },
      body: JSON.stringify({ pessoa: { cpf: '${token}' }, mes: 12 })
    });
    await resposta.json();
    setTimeout(() => { overlay.style.display = 'none'; }, 1200);
  };
</script>`;

async function listarArquivos(pasta: string): Promise<string[]> {
  const entradas = await readdir(pasta, { withFileTypes: true });
  return (await Promise.all(entradas.map(entrada => {
    const caminho = join(pasta, entrada.name);
    return entrada.isDirectory() ? listarArquivos(caminho) : [caminho];
  }))).flat();
}

async function lerEventos(pasta: string, nome: string) {
  const linhas = (await readFile(join(pasta, `${nome}.jsonl`), 'utf8')).trim();
  return linhas ? linhas.split('\n').map(linha => JSON.parse(linha)) : [];
}

async function testar() {
  const raiz = await mkdtemp(join(tmpdir(), 'siaps-gravador-'));
  const servidor = createServer((pedido, resposta) => {
    const rota = new URL(pedido.url ?? '/', 'http://127.0.0.1').pathname;
    if (rota === '/api') {
      pedido.resume();
      resposta.writeHead(200, { 'Content-Type': 'application/json', 'Set-Cookie': `sessao=${token}` });
      resposta.end(JSON.stringify({ resultado: { token }, itens: [42] }));
      return;
    }
    if (rota === '/csv') {
      resposta.writeHead(200, { 'Content-Type': 'text/csv', 'Content-Disposition': 'attachment; filename="relatorio.csv"' });
      resposta.end(csv);
      return;
    }
    const paginas: Record<string, string> = {
      '/login': '<input type="password" aria-label="Senha"><a href="/relatorio">Entrar</a>',
      '/relatorio': pagina,
      '/quadro': '<button id="no-quadro">Dentro do iframe</button>',
      '/proxima': '<button id="depois">Depois da navegação</button><input type="password" aria-label="Senha"><a href="/csv">Baixar CSV</a>',
    };
    resposta.writeHead(paginas[rota] ? 200 : 404, { 'Content-Type': 'text/html; charset=utf-8' });
    resposta.end(paginas[rota] ?? '');
  });

  let contexto: Awaited<ReturnType<typeof chromium.launchPersistentContext>> | undefined;
  try {
    servidor.listen(0, '127.0.0.1');
    await once(servidor, 'listening');
    const endereco = servidor.address();
    assert.ok(endereco && typeof endereco === 'object');
    const base = `http://127.0.0.1:${endereco.port}`;
    const raizGravacoes = join(raiz, 'gravacoes');
    contexto = await chromium.launchPersistentContext(join(raiz, 'perfil'), {
      channel: 'chrome', headless: true, acceptDownloads: true, timeout: 15000,
    });
    const aba = contexto.pages()[0] ?? await contexto.newPage();
    await aba.goto(base + '/login');
    await aba.getByLabel('Senha').pressSequentially(senha);
    await aba.getByRole('link', { name: 'Entrar' }).click();
    await aba.waitForURL('**/relatorio');
    assert.deepEqual(await readdir(raiz), ['perfil']);

    const pasta = criarPastaGravacao(raizGravacoes);
    const gravacao = await iniciarGravacao(contexto, pasta, 400, { codigo: true, printPorClique: true });
    assert.deepEqual(await lerEventos(pasta, 'cliques'), []);
    assert.deepEqual(await lerEventos(pasta, 'rede'), []);
    await gravacao.iniciarTake('consultar-e-baixar');
    await aba.getByRole('button', { name: 'Consultar' }).click();
    await aba.locator('.p-blockui-document').waitFor({ state: 'hidden' });
    await aba.getByLabel('Competência').selectOption({ label: 'Dezembro' });
    await aba.frameLocator('iframe').getByRole('button', { name: 'Dentro do iframe' }).click();
    await gravacao.forcarTela();
    await aba.getByRole('link', { name: 'Próxima' }).click();
    await aba.waitForURL('**/proxima');
    await aba.getByRole('button', { name: 'Depois da navegação' }).click();
    await aba.getByLabel('Senha').click();
    await aba.getByLabel('Senha').pressSequentially(senha);
    await aba.evaluate(valor => document.querySelector('input')!.setAttribute('value', valor), senha);
    const aguardandoDownload = aba.waitForEvent('download');
    await aba.getByRole('link', { name: 'Baixar CSV' }).click();
    await aguardandoDownload;

    const resumo = await gravacao.finalizar();
    assert.equal(await gravacao.finalizar(), resumo);
    const cliques = await lerEventos(pasta, 'cliques');
    const rede = await lerEventos(pasta, 'rede');
    const carregamentos = await lerEventos(pasta, 'carregamentos');
    const downloads = await lerEventos(pasta, 'downloads');
    assert.ok(cliques.some(evento => evento.elemento.id === 'consultar' &&
      evento.caminhoCss.includes('app-root > f-relatorio > p-panel') &&
      evento.ancestrais.some((ancestral: { tag: string }) => ancestral.tag === 'p-panel')));
    assert.ok(cliques.some(evento => evento.elemento.id === 'no-quadro' && evento.urlFrame.endsWith('/quadro')));
    assert.ok(cliques.some(evento => evento.elemento.id === 'depois' && evento.url.endsWith('/proxima')));
    assert.ok(cliques.some(evento => evento.tipo === 'change' && evento.elemento.selecionados?.includes('Dezembro')));
    assert.ok(cliques.every(evento => evento.elemento.name !== 'password' && evento.elemento.tag !== 'input'));
    assert.equal(rede.length, 1);
    assert.equal(new URL(rede[0].url).searchParams.get('token'), '[REMOVIDO]');
    assert.equal(JSON.parse(rede[0].corpoRequisicao).pessoa.cpf, '[REMOVIDO]');
    assert.equal(JSON.parse(rede[0].corpoResposta).resultado.token, '[REMOVIDO]');
    assert.ok(!JSON.stringify(rede).includes(token));
    assert.ok(carregamentos.some(evento => evento.visivel === false && evento.duracaoMs > 0));
    assert.equal(downloads.length, 1);
    assert.equal(downloads[0].nomeSugerido, 'relatorio.csv');
    assert.equal(await readFile(join(pasta, 'downloads', downloads[0].nome), 'utf8'), csv);

    const arquivos = await listarArquivos(pasta);
    assert.ok(arquivos.some(arquivo => /-iframe-1\.html$/.test(arquivo)));
    for (const tela of new Set(cliques.filter(evento => evento.tela).map(evento => evento.tela))) {
      await readFile(join(pasta, 'telas', `${tela}.html`));
      const png = await readFile(join(pasta, 'telas', `${tela}.png`));
      assert.equal(png.subarray(1, 4).toString(), 'PNG');
    }
    for (const arquivo of arquivos) {
      assert.equal((await readFile(arquivo)).includes(senha), false, arquivo);
    }
    assert.deepEqual(JSON.parse(await readFile(join(pasta, 'resumo.json'), 'utf8')), resumo);
    assert.deepEqual(resumo.takes.map(take => take.nome), ['inicio', 'consultar-e-baixar']);
    assert.deepEqual(resumo.contagens, {
      cliques: cliques.length, rede: rede.length, carregamentos: carregamentos.length,
      downloads: 1, telas: arquivos.filter(arquivo => arquivo.endsWith('.png')).length,
    });
    assert.ok(resumo.urls.includes(base + '/quadro'));
    assert.ok(resumo.urls.includes(base + '/proxima'));
    assert.ok(!resumo.urls.includes(base + '/login'));
    assert.ok(resumo.inicio <= resumo.fim);
    assert.ok(resumo.versoes.playwright);
    assert.ok(resumo.versoes.chrome);
    assert.deepEqual(resumo.downloads, [{ ...downloads[0], salvo: true }]);
    console.log('Gravador: teste offline passou.');
  } finally {
    try {
      await contexto?.close();
    } finally {
      servidor.close();
      servidor.closeAllConnections();
      await rm(raiz, { recursive: true, force: true });
    }
  }
}

void testar().catch(erro => {
  console.error(erro);
  process.exitCode = 1;
});
