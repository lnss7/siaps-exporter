/**
 * TEST CLI — Fase 2: testar processor (limpeza de CSV) isoladamente.
 *
 * Uso:
 *   npm run test:processor -- <caminho-csv>
 *
 * Exemplo:
 *   npm run test:processor -- downloads/indicador-110-Fev-26.csv
 */
import * as fs from 'fs';
import * as path from 'path';
import { limparCsv } from './cleanCsv';

function main(): void {
  const csvArg = process.argv[2];
  if (!csvArg) {
    console.error('Uso: npm run test:processor -- <caminho-csv>');
    console.error('Exemplo: npm run test:processor -- downloads/indicador-110-Fev-26.csv');
    process.exit(1);
  }

  const csvAbs = path.isAbsolute(csvArg) ? csvArg : path.resolve(process.cwd(), csvArg);
  if (!fs.existsSync(csvAbs)) {
    console.error(`[test:processor] ❌ CSV não encontrado: ${csvAbs}`);
    process.exit(1);
  }

  console.log('[test:processor] 📄 CSV:', csvAbs);
  const resultado = limparCsv(csvAbs);

  console.log(`[test:processor] 📋 Colunas (${resultado.colunas.length}):`, resultado.colunas);
  console.log(`[test:processor] 📊 Total de linhas: ${resultado.linhas.length}`);
  console.log('[test:processor] 🔍 Primeiras 3 linhas:');
  console.log(JSON.stringify(resultado.linhas.slice(0, 3), null, 2));
}

try {
  main();
} catch (err) {
  const msg = err instanceof Error ? err.message : String(err);
  console.error('[test:processor] ❌ Erro:', msg);
  process.exit(1);
}
