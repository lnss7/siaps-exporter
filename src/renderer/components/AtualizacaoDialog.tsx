/**
 * Aviso de atualização. Aparece ao abrir o app quando há versão nova.
 * "Atualizar agora" baixa com barra de progresso; ao terminar, o app fecha,
 * instala e reabre sozinho (feito no main).
 */
import { useEffect, useState } from 'react';
import {
  Alert,
  Box,
  Button,
  Dialog,
  DialogContent,
  LinearProgress,
  Stack,
  Typography,
} from '@mui/material';
import SystemUpdateAltRoundedIcon from '@mui/icons-material/SystemUpdateAltRounded';
import { removerPrefixoIpc } from '../../shared/erros';
import type { EstadoAtualizacao } from '../../shared/types';

export function AtualizacaoDialog() {
  const [estado, setEstado] = useState<EstadoAtualizacao>({ fase: 'nenhuma' });
  const [adiada, setAdiada] = useState(false);
  const [erroLocal, setErroLocal] = useState<string | null>(null);

  useEffect(() => {
    window.api.obterEstadoAtualizacao().then(setEstado).catch(() => undefined);
    const off = window.api.onEstadoAtualizacao(setEstado);
    return () => {
      off();
    };
  }, []);

  if (estado.fase === 'nenhuma') return null;

  const ocupado = estado.fase === 'baixando' || estado.fase === 'instalando';
  const aberto = ocupado || !adiada;

  const atualizar = async () => {
    setErroLocal(null);
    try {
      await window.api.instalarAtualizacao();
    } catch (err) {
      setErroLocal(removerPrefixoIpc((err as Error).message));
    }
  };

  return (
    <Dialog
      open={aberto}
      maxWidth="xs"
      fullWidth
      onClose={ocupado ? undefined : () => setAdiada(true)}
    >
      <DialogContent sx={{ p: 4, textAlign: 'center' }}>
        <SystemUpdateAltRoundedIcon color="primary" sx={{ fontSize: 48, mb: 1 }} />
        <Typography variant="h6" fontWeight={700}>
          Nova atualização disponível
        </Typography>
        <Typography variant="body2" color="text.secondary" sx={{ mb: 3 }}>
          Versão {estado.versao}
        </Typography>

        {estado.fase === 'baixando' && (
          <Box sx={{ mb: 1 }}>
            <LinearProgress
              variant="determinate"
              value={estado.percentual}
              sx={{ height: 8, borderRadius: 4, mb: 1 }}
            />
            <Typography variant="body2" color="text.secondary">
              Baixando… {Math.round(estado.percentual)}%
            </Typography>
          </Box>
        )}

        {estado.fase === 'instalando' && (
          <Box sx={{ mb: 1 }}>
            <LinearProgress sx={{ height: 8, borderRadius: 4, mb: 1 }} />
            <Typography variant="body2" color="text.secondary">
              Instalando. O app vai fechar e abrir de novo sozinho.
            </Typography>
          </Box>
        )}

        {(estado.fase === 'erro' || erroLocal) && (
          <Alert severity="error" sx={{ mb: 2, textAlign: 'left' }}>
            {erroLocal ?? (estado.fase === 'erro' ? estado.mensagem : '')}
          </Alert>
        )}

        {!ocupado && (
          <Stack direction="row" spacing={1.5} justifyContent="center">
            <Button variant="text" onClick={() => setAdiada(true)}>
              Depois
            </Button>
            <Button variant="contained" onClick={atualizar}>
              {estado.fase === 'erro' ? 'Tentar de novo' : 'Atualizar agora'}
            </Button>
          </Stack>
        )}
      </DialogContent>
    </Dialog>
  );
}
