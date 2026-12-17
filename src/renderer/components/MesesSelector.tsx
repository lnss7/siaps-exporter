/**
 * Seletor de competências no estilo do calendário do design Doctor+:
 * um ano por vez (setas para trocar) e os 12 meses em grade.
 * Meses que não estão na lista do SIAPS aparecem apagados.
 */
import { useEffect, useMemo, useState } from 'react';
import { Box, Button, ButtonBase, IconButton, Stack, Typography, alpha } from '@mui/material';
import ChevronLeftRoundedIcon from '@mui/icons-material/ChevronLeftRounded';
import ChevronRightRoundedIcon from '@mui/icons-material/ChevronRightRounded';
import type { Mes } from '../../shared/types';
import { PRETO, PRETO_CLARO } from '../theme';

interface Props {
  meses: Mes[];
  selecionados: string[];
  onChange: (s: string[]) => void;
}

const NOMES = ['Jan', 'Fev', 'Mar', 'Abr', 'Mai', 'Jun', 'Jul', 'Ago', 'Set', 'Out', 'Nov', 'Dez'];

const rotulo = (nome: string, ano: number) => `${nome}-${String(ano).slice(-2)}`;

export function MesesSelector({ meses, selecionados, onChange }: Props) {
  const sel = new Set(selecionados);
  const disponiveis = useMemo(() => new Set(meses.map((m) => m.label)), [meses]);
  const anos = useMemo(() => [...new Set(meses.map((m) => m.ano))].sort((a, b) => a - b), [meses]);

  const [ano, setAno] = useState<number | null>(null);
  // Começa no ano mais recente; se a lista mudar e o ano sumir, volta pro mais recente.
  useEffect(() => {
    if (anos.length && (ano === null || !anos.includes(ano))) setAno(anos[anos.length - 1]);
  }, [anos, ano]);

  const toggle = (label: string) => {
    const next = new Set(sel);
    if (next.has(label)) next.delete(label);
    else next.add(label);
    onChange([...next]);
  };

  const todosLabels = meses.map((m) => m.label);
  const todosMarcados = todosLabels.length > 0 && todosLabels.every((l) => sel.has(l));

  const idxAno = ano === null ? -1 : anos.indexOf(ano);
  const marcadosNoAno =
    ano === null ? 0 : NOMES.filter((n) => sel.has(rotulo(n, ano))).length;
  const marcadosEmOutro = (alvo: number | undefined) =>
    alvo !== undefined && NOMES.some((n) => sel.has(rotulo(n, alvo)));

  const SetaAno = ({ direcao }: { direcao: -1 | 1 }) => {
    const alvo = anos[idxAno + direcao];
    return (
      <IconButton
        size="small"
        disabled={alvo === undefined}
        onClick={() => alvo !== undefined && setAno(alvo)}
        aria-label={direcao < 0 ? 'Ano anterior' : 'Próximo ano'}
        sx={{
          width: 28,
          height: 28,
          bgcolor: PRETO_CLARO,
          color: '#fff',
          position: 'relative',
          '&:hover': { bgcolor: PRETO },
          '&.Mui-disabled': { bgcolor: alpha(PRETO, 0.08), color: alpha(PRETO, 0.3) },
        }}
      >
        {direcao < 0 ? (
          <ChevronLeftRoundedIcon sx={{ fontSize: 18 }} />
        ) : (
          <ChevronRightRoundedIcon sx={{ fontSize: 18 }} />
        )}
        {/* Pontinho: tem mês marcado no ano para onde a seta leva */}
        {marcadosEmOutro(alvo) && (
          <Box
            sx={{
              position: 'absolute',
              top: -2,
              right: -2,
              width: 8,
              height: 8,
              borderRadius: '50%',
              bgcolor: 'secondary.main',
              border: '1.5px solid #fff',
            }}
          />
        )}
      </IconButton>
    );
  };

  return (
    <Stack spacing={2}>
      <Stack direction="row" justifyContent="space-between" alignItems="center">
        <Typography variant="body2" color="text.secondary">
          Selecione as competências que quer baixar
        </Typography>
        <Button
          size="small"
          variant="text"
          onClick={() => onChange(todosMarcados ? [] : todosLabels)}
          disabled={todosLabels.length === 0}
        >
          {todosMarcados ? 'Limpar tudo' : 'Marcar todos'}
        </Button>
      </Stack>

      {meses.length === 0 || ano === null ? (
        <Typography variant="body2" color="text.secondary" sx={{ py: 2, textAlign: 'center' }}>
          Nenhum mês disponível ainda. Clique em "Atualizar lista" pra buscar no SIAPS.
        </Typography>
      ) : (
        <Box
          sx={{
            bgcolor: '#fff',
            borderRadius: '18px',
            border: `1px solid ${alpha(PRETO, 0.06)}`,
            px: 2.5,
            pt: 2,
            pb: 2.5,
          }}
        >
          <Stack direction="row" alignItems="center" justifyContent="center" spacing={2.5}>
            <SetaAno direcao={-1} />
            <Box sx={{ textAlign: 'center', minWidth: 96 }}>
              <Typography sx={{ fontWeight: 600, fontSize: 16, lineHeight: 1.2 }}>{ano}</Typography>
              <Typography sx={{ fontSize: 11, color: 'text.secondary' }}>
                {marcadosNoAno === 0
                  ? 'nenhum marcado'
                  : `${marcadosNoAno} marcado${marcadosNoAno === 1 ? '' : 's'}`}
              </Typography>
            </Box>
            <SetaAno direcao={1} />
          </Stack>

          <Box sx={{ height: '1px', bgcolor: alpha(PRETO, 0.08), my: 2 }} />

          <Box
            sx={{
              display: 'grid',
              gridTemplateColumns: 'repeat(6, 1fr)',
              rowGap: 1.5,
              columnGap: 1,
            }}
          >
            {NOMES.map((nome) => {
              const label = rotulo(nome, ano);
              const existe = disponiveis.has(label);
              const ativo = sel.has(label);
              return (
                <ButtonBase
                  key={label}
                  disabled={!existe}
                  onClick={() => toggle(label)}
                  aria-pressed={ativo}
                  sx={{
                    height: 40,
                    borderRadius: '999px',
                    fontFamily: 'inherit',
                    fontSize: 14,
                    fontWeight: ativo ? 600 : 400,
                    color: existe ? PRETO : alpha(PRETO, 0.25),
                    bgcolor: ativo ? alpha(PRETO, 0.08) : 'transparent',
                    boxShadow: ativo ? `inset 0 0 0 1px ${alpha(PRETO, 0.18)}` : 'none',
                    transition: 'background-color 0.15s, box-shadow 0.15s',
                    '&:hover': {
                      bgcolor: ativo ? alpha(PRETO, 0.11) : alpha(PRETO, 0.04),
                    },
                  }}
                >
                  {nome}
                </ButtonBase>
              );
            })}
          </Box>
        </Box>
      )}
    </Stack>
  );
}
