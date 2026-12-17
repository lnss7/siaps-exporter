/**
 * DESCOBRIR MESES — abre o painel de competência da aba "Transferência de
 * Arquivos" e lê quais meses estão habilitados em cada ano. Fonte da verdade
 * pra UI.
 *
 * Assume que a página JÁ está logada (use login.ts antes).
 */
import { Page } from 'playwright';
import type { Mes } from '../shared/types';
import {
  blocoMonitoramento,
  clickRobusto,
  garantirPaginaRelatorios,
  painelCompetencia,
} from './download';

const NOMES_MES_ABREV = ['Jan', 'Fev', 'Mar', 'Abr', 'Mai', 'Jun', 'Jul', 'Ago', 'Set', 'Out', 'Nov', 'Dez'];

/**
 * Lê os meses habilitados no painel de competência.
 * `_refUrl` fica por compatibilidade: todas as refs usam a mesma página agora.
 */
export async function descobrirMeses(page: Page, _refUrl?: string): Promise<Mes[]> {
  console.log('[descobrir] Iniciando descoberta de meses...');
  await garantirPaginaRelatorios(page);

  const botao = blocoMonitoramento(page).locator('f-competencia-select button.select-competencia');
  await clickRobusto(page, botao, 'botão de competência');
  const painel = painelCompetencia(page);
  await painel.waitFor({ state: 'visible', timeout: 15_000 });

  const abas = painel.locator('a.accordion-header');
  const totalAbas = await abas.count();
  console.log(`[descobrir] ${totalAbas} aba(s) de ano`);

  const meses: Mes[] = [];
  for (let i = 0; i < totalAbas; i++) {
    const aba = abas.nth(i);
    const ano = Number((await aba.innerText()).match(/20\d{2}/)?.[0]);
    if (!ano) continue;
    await aba.click({ timeout: 10_000 }).catch(() => {});
    await page.waitForTimeout(500); // animação do accordion

    const tiles = await painel.locator('.accordion-container.active .check-tile').evaluateAll((els) =>
      els.map((el) => {
        const texto = (el.textContent ?? '').trim();
        const cb = el.querySelector('p-checkbox');
        const desabilitado =
          !!el.querySelector('.p-disabled, .p-checkbox-disabled, input[disabled]') ||
          cb?.getAttribute('aria-disabled') === 'true' ||
          cb?.classList.contains('p-disabled') === true ||
          (cb ? getComputedStyle(cb).pointerEvents === 'none' : false);
        return { texto, desabilitado };
      }),
    );

    for (const { texto, desabilitado } of tiles) {
      // "Nov/25" → índice 11. Confere se o ano do texto bate com a aba.
      const m = texto.match(/^([A-Za-zçÇ]{3})\/(\d{2})$/);
      if (!m) continue;
      const indice = NOMES_MES_ABREV.findIndex((n) => n.toLowerCase() === m[1].toLowerCase()) + 1;
      if (indice < 1 || 2000 + Number(m[2]) !== ano) continue;
      console.log(`  ${texto} → ${desabilitado ? 'DESABILITADO' : 'ok'}`);
      if (!desabilitado) {
        meses.push({ ano, indice, label: `${NOMES_MES_ABREV[indice - 1]}-${m[2]}` });
      }
    }
  }

  // Fecha sem aplicar
  await painel
    .getByRole('button', { name: 'Cancelar', exact: true })
    .click({ timeout: 5_000 })
    .catch(() => page.keyboard.press('Escape').catch(() => {}));

  const ordenados = meses.sort((a, b) => a.ano - b.ano || a.indice - b.indice);
  console.log(`[descobrir] ✅ ${ordenados.length} meses:`, ordenados.map((m) => m.label).join(', '));
  return ordenados;
}
