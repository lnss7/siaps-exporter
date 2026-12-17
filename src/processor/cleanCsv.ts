/**
 * PROCESSOR — FASE 2
 *
 * Lê um CSV baixado do SIAPS e remove as colunas configuradas em refs.json.
 *
 * Uso como biblioteca:
 *   import { limparCsv } from './cleanCsv';
 *   const linhas = await limparCsv('./downloads/ref110.csv');
 */
import { parse } from 'csv-parse/sync';
import { stringify } from 'csv-stringify/sync';
import * as fs from 'fs';
import * as path from 'path';

const CONFIG = JSON.parse(
  fs.readFileSync(path.join(__dirname, '../../config/refs.json'), 'utf-8')
);

const COLUNAS_REMOVER: string[] = CONFIG.processamento.colunas_para_remover;

export interface ResultadoLimpeza {
  colunas: string[];
  linhas: Record<string, string>[];
  csv: string;
}

/**
 * Remove colunas indesejadas de um CSV.
 * Comparação é case-insensitive e ignora espaços extras.
 */
export function limparCsv(caminhoArquivo: string): ResultadoLimpeza {
  let conteudo = fs.readFileSync(caminhoArquivo, 'utf-8');

  // 1. Remove BOM UTF-8 se houver
  if (conteudo.charCodeAt(0) === 0xfeff) {
    conteudo = conteudo.slice(1);
  }

  // 2. SIAPS antepõe ~17 linhas de metadados (Ministério, filtros, etc.) antes do CSV real.
  //    Procura a primeira linha que parece ser cabeçalho de tabela: muitos `;` ou `,`
  //    e começa com "CNES" (campo padrão SIAPS).
  const linhas = conteudo.split(/\r?\n/);
  let inicioCsv = linhas.findIndex(
    (l) => /^CNES[;,]/i.test(l.trim()) || (l.match(/;/g)?.length ?? 0) >= 4,
  );
  if (inicioCsv === -1) inicioCsv = 0; // CSV bruto sem metadados — usa do começo
  const conteudoCsv = linhas.slice(inicioCsv).join('\n');

  // 3. Detecta separador no cabeçalho real
  const linhaHeader = linhas[inicioCsv] ?? '';
  const semicolons = (linhaHeader.match(/;/g) ?? []).length;
  const commas = (linhaHeader.match(/,/g) ?? []).length;
  const delimitador = semicolons > commas ? ';' : ',';

  // Linhas como arrays: o cabeçalho do SIAPS nem sempre tem o mesmo número
  // de colunas que os dados (ver alinharLinha).
  const registros = parse(conteudoCsv, {
    delimiter: delimitador,
    skip_empty_lines: true,
    trim: true,
    relax_quotes: true,
    relax_column_count: true,
  }) as string[][];
  const cabecalho = (registros.shift() ?? []).map((c) => c.trim());
  if (cabecalho.length < 2) {
    throw new Error('CSV vazio ou sem cabeçalho');
  }

  // Normaliza nomes pra comparar
  const normalizar = (s: string) => s.trim().toUpperCase().replace(/\s+/g, ' ');
  const alvos = new Set(COLUNAS_REMOVER.map(normalizar));

  // A Visão Geral repete "Classificação" depois de cada indicador:
  // vira "Classificação C1", "Classificação C2"... pra não perder nenhuma.
  const colunasOriginais = nomesUnicos(cabecalho);
  const indicesMantidos = colunasOriginais
    .map((c, idx) => ({ c, idx }))
    .filter(({ c }) => !alvos.has(normalizar(c)));
  const colunasMantidas = indicesMantidos.map(({ c }) => c);

  const idxCnes = cabecalho.findIndex((c) => normalizar(c) === 'CNES');
  const idxFimIdentificacao = cabecalho.findIndex((c) => normalizar(c) === 'SIGLA DA EQUIPE');

  // O SIAPS põe um TAB no fim de cada valor ("OUT/26\t") e um rodapé
  // ("Legenda", "Fonte") depois dos dados. Só ficam linhas com CNES.
  const linhasLimpas = registros
    .map((linha) => alinharLinha(linha.map((v) => (v ?? '').trim()), cabecalho.length, idxFimIdentificacao))
    .filter((linha) => idxCnes < 0 || /\d/.test(linha[idxCnes] ?? ''))
    .map((linha) => {
      const nova: Record<string, string> = {};
      for (const { c, idx } of indicesMantidos) nova[c] = linha[idx] ?? '';
      return nova;
    });

  const csvLimpo = stringify(linhasLimpas, {
    header: true,
    columns: colunasMantidas,
  });

  console.log(
    `[processor] ${colunasOriginais.length - colunasMantidas.length} coluna(s) removida(s). ` +
    `Restaram ${colunasMantidas.length} colunas e ${linhasLimpas.length} linhas.`
  );

  return {
    colunas: colunasMantidas,
    linhas: linhasLimpas,
    csv: csvLimpo,
  };
}

/**
 * Em alguns indicadores (eSB, eCR, eAPP) o cabeçalho tem uma coluna a mais
 * que os dados. As colunas de identificação (até "SIGLA DA EQUIPE") vêm da
 * esquerda; os valores do indicador são encaixados a partir do fim, e a
 * coluna que faltou fica vazia.
 */
function alinharLinha(linha: string[], total: number, idxFimIdentificacao: number): string[] {
  if (linha.length >= total || idxFimIdentificacao < 0 || linha.length <= idxFimIdentificacao + 1) {
    return linha;
  }
  const alinhada = new Array<string>(total).fill('');
  for (let k = 0; k <= idxFimIdentificacao; k++) alinhada[k] = linha[k];
  const valores = linha.slice(idxFimIdentificacao + 1);
  valores.forEach((v, k) => {
    alinhada[total - valores.length + k] = v;
  });
  return alinhada;
}

/** Repetições viram "Nome Código", com o código da coluna anterior ("C1 - ..." → "C1"). */
function nomesUnicos(cabecalho: string[]): string[] {
  const usados = new Set<string>();
  return cabecalho.map((nome, idx) => {
    let unico = nome;
    if (usados.has(unico)) {
      const codigo = (cabecalho[idx - 1] ?? '').split(' - ')[0].trim();
      unico = codigo ? `${nome} ${codigo}` : nome;
      for (let n = 2; usados.has(unico); n++) unico = `${nome} ${n}`;
    }
    usados.add(unico);
    return unico;
  });
}

// Nota: o bloco `if (require.main === module)` que existia aqui foi removido
// porque o Vite bundla esse arquivo dentro do main.js do Electron, fazendo o
// check ficar sempre true e sequestrar a execução do app. O CLI de teste vive
// em `src/processor/test.ts` (rodado via `npm run test:processor`).
