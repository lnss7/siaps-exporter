/**
 * Barra lateral preta (estilo do design Doctor+): logo, etapas da exportação
 * e, embaixo, a conta Google com o botão de sair.
 * As etapas só mostram onde a pessoa está; não são clicáveis.
 */
import { Box, ButtonBase, Stack, Typography, alpha } from '@mui/material';
import logo from '../assets/logo.svg';
import LogoutRoundedIcon from '@mui/icons-material/LogoutRounded';
import CheckRoundedIcon from '@mui/icons-material/CheckRounded';
import type { SvgIconComponent } from '@mui/icons-material';
import { LIMAO, PRETO } from '../theme';

const CINZA = '#CDCDCD';

export function BarraLateral({
  passos,
  passoAtivo,
  nome,
  email,
  onSair,
}: {
  passos: { label: string; Icone: SvgIconComponent }[];
  passoAtivo: number;
  nome: string;
  email: string;
  onSair: () => void;
}) {
  return (
    <Box
      component="nav"
      sx={{
        width: 248,
        flexShrink: 0,
        bgcolor: PRETO,
        color: '#fff',
        borderRadius: '30px',
        display: 'flex',
        flexDirection: 'column',
        py: 5,
        position: 'relative',
        overflow: 'hidden',
      }}
    >
      {/* Logo */}
      <Stack direction="row" alignItems="center" spacing={1.5} sx={{ px: 4 }}>
        <Box
          component="img"
          src={logo}
          alt=""
          sx={{ width: 40, height: 40, flexShrink: 0, borderRadius: '10px', outline: `1px solid ${alpha('#fff', 0.12)}` }}
        />
        <Box sx={{ minWidth: 0 }}>
          <Typography sx={{ fontWeight: 600, fontSize: 17, lineHeight: 1.15 }}>
            SIAPS Exporter
          </Typography>
          <Typography sx={{ fontSize: 11, color: CINZA }}>Indicadores · Sheets</Typography>
        </Box>
      </Stack>

      {/* Etapas */}
      <Stack spacing={3} sx={{ mt: 9 }}>
        {passos.map(({ label, Icone }, idx) => {
          const ativo = idx === passoAtivo;
          const feito = idx < passoAtivo;
          const cor = ativo ? LIMAO : feito ? '#fff' : alpha('#fff', 0.4);
          return (
            <Stack
              key={label}
              direction="row"
              alignItems="center"
              spacing={2.5}
              sx={{ position: 'relative', px: 4, py: 1 }}
            >
              {ativo && (
                <>
                  <Box
                    sx={{
                      position: 'absolute',
                      left: 0,
                      top: '50%',
                      transform: 'translateY(-50%)',
                      width: 6,
                      height: 36,
                      borderRadius: '0 8px 8px 0',
                      bgcolor: LIMAO,
                    }}
                  />
                  <Box
                    sx={{
                      position: 'absolute',
                      left: 16,
                      top: '50%',
                      transform: 'translateY(-50%)',
                      width: 6,
                      height: 6,
                      borderRadius: '50%',
                      bgcolor: LIMAO,
                    }}
                  />
                </>
              )}
              <Icone sx={{ fontSize: 24, color: cor }} />
              <Typography sx={{ fontSize: 18, color: cor, flexGrow: 1 }}>{label}</Typography>
              {feito && <CheckRoundedIcon sx={{ fontSize: 18, color: LIMAO }} />}
            </Stack>
          );
        })}
      </Stack>

      <Box sx={{ flexGrow: 1 }} />

      {/* Conta */}
      <Stack spacing={2.5} sx={{ px: 3 }}>
        <Stack direction="row" alignItems="center" spacing={1.5} sx={{ px: 1 }}>
          <Box
            sx={{
              width: 40,
              height: 40,
              borderRadius: '50%',
              display: 'grid',
              placeItems: 'center',
              bgcolor: alpha(LIMAO, 0.18),
              color: LIMAO,
              fontWeight: 600,
              flexShrink: 0,
            }}
          >
            {(nome || email).charAt(0).toUpperCase()}
          </Box>
          <Box sx={{ minWidth: 0 }}>
            <Typography noWrap sx={{ fontSize: 14, fontWeight: 500 }}>
              {nome}
            </Typography>
            <Typography noWrap sx={{ fontSize: 11, color: CINZA }}>
              {email}
            </Typography>
          </Box>
        </Stack>
        <ButtonBase
          onClick={onSair}
          sx={{
            justifyContent: 'flex-start',
            gap: 2.5,
            px: 2,
            py: 1.25,
            borderRadius: '12px',
            color: '#fff',
            fontSize: 16,
            fontFamily: 'inherit',
            '&:hover': { color: LIMAO, bgcolor: alpha('#fff', 0.05) },
          }}
        >
          <LogoutRoundedIcon sx={{ fontSize: 22 }} />
          Sair
        </ButtonBase>
      </Stack>
    </Box>
  );
}
