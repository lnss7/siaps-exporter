import { createTheme, alpha } from '@mui/material/styles';

// Paleta baseada no design "Doctor+ Medical Dashboard" (Figma):
//   #151515  preto (barra lateral, botões principais)
//   #2A2A2A  preto claro (cards escuros)
//   #EEF270  limão (destaque)
//   #D7DD38  limão escuro (hover)
//   #219653  verde (sucesso)
//   #F2F2F2 / #CDCDCD  cinzas claros
export const PRETO = '#151515';
export const PRETO_CLARO = '#2A2A2A';
export const LIMAO = '#EEF270';
export const LIMAO_ESCURO = '#D7DD38';
export const VERDE = '#219653';

/** Mancha limão desfocada no canto do card, como no design. */
export const fundoCard = `radial-gradient(circle at 100% 0%, ${alpha(LIMAO, 0.28)} 0%, transparent 38%), #ffffff`;

export const theme = createTheme({
  palette: {
    mode: 'light',
    primary: {
      main: PRETO,
      dark: '#000000',
      light: PRETO_CLARO,
      contrastText: LIMAO,
    },
    secondary: {
      main: LIMAO,
      light: '#F4F69E',
      dark: LIMAO_ESCURO,
      contrastText: PRETO,
    },
    background: {
      default: '#F5F5F5',
      paper: '#ffffff',
    },
    text: {
      primary: PRETO,
      secondary: '#545454',
    },
    success: { main: VERDE },
    error: { main: '#E5383B' },
    warning: { main: '#E09B2D' },
    info: { main: '#494949' },
    divider: alpha(PRETO, 0.08),
  },
  shape: {
    borderRadius: 12,
  },
  typography: {
    fontFamily: '"Poppins", -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif',
    h1: { fontWeight: 600, letterSpacing: '-0.02em' },
    h2: { fontWeight: 600, letterSpacing: '-0.02em' },
    h3: { fontWeight: 600, letterSpacing: '-0.02em' },
    h4: { fontWeight: 600, letterSpacing: '-0.01em' },
    h5: { fontWeight: 500 },
    h6: { fontWeight: 500 },
    button: { fontWeight: 500, textTransform: 'none', letterSpacing: '0' },
    body1: { lineHeight: 1.6 },
  },
  components: {
    MuiButton: {
      styleOverrides: {
        root: { borderRadius: 999, paddingInline: 22, paddingBlock: 10 },
        containedPrimary: {
          backgroundColor: PRETO,
          color: LIMAO,
          boxShadow: 'none',
          '&:hover': { backgroundColor: PRETO_CLARO, boxShadow: 'none' },
        },
        containedSecondary: {
          boxShadow: 'none',
          '&:hover': { backgroundColor: LIMAO_ESCURO, boxShadow: 'none' },
        },
        outlined: {
          borderColor: alpha(PRETO, 0.2),
          '&:hover': { borderColor: PRETO, backgroundColor: alpha(LIMAO, 0.25) },
        },
      },
    },
    MuiPaper: {
      styleOverrides: {
        root: { backgroundImage: 'none' },
      },
    },
    MuiCard: {
      styleOverrides: {
        root: {
          borderRadius: 28,
          border: 'none',
          background: fundoCard,
          boxShadow: `0 1px 2px ${alpha(PRETO, 0.04)}`,
        },
      },
    },
    MuiDialog: {
      styleOverrides: {
        paper: { borderRadius: 28 },
      },
    },
    MuiAccordion: {
      styleOverrides: {
        root: {
          borderRadius: 18,
          border: `1px solid ${alpha(PRETO, 0.08)}`,
          '&:before': { display: 'none' },
          '&.Mui-expanded': { margin: 0 },
          boxShadow: 'none',
          overflow: 'hidden',
        },
      },
    },
    MuiChip: {
      styleOverrides: {
        root: { fontWeight: 500 },
      },
    },
    MuiCheckbox: {
      styleOverrides: {
        root: { padding: 6 },
      },
    },
    MuiLinearProgress: {
      styleOverrides: {
        root: { backgroundColor: alpha(PRETO, 0.08) },
        bar: { backgroundColor: PRETO },
      },
    },
  },
});
