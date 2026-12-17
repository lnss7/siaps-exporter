import { createElement } from 'react';
import { SvgIcon, type SvgIconProps } from '@mui/material';
import HomeOutlinedIcon from '@mui/icons-material/HomeOutlined';
import GroupsOutlinedIcon from '@mui/icons-material/GroupsOutlined';
import SignpostOutlinedIcon from '@mui/icons-material/SignpostOutlined';
import ShieldOutlinedIcon from '@mui/icons-material/ShieldOutlined';
import WaterOutlinedIcon from '@mui/icons-material/WaterOutlined';
import type { ComponentType } from 'react';
import { PRETO } from './theme';

/** Dente em linha fina (o MUI não tem ícone de dente). */
function DenteIcon(props: SvgIconProps) {
  return createElement(
    SvgIcon,
    { ...props, viewBox: '0 0 24 24' },
    createElement('path', {
      d: 'M7.5 3.5C5.3 3.5 3.75 5.2 3.75 7.4c0 1.9.65 3.1 1.2 4.3.55 1.25.7 2.75.85 4.3.2 2 .55 4.5 1.9 4.5 1.4 0 1.65-2.3 2.1-4 .3-1 .85-1.55 2.2-1.55s1.9.55 2.2 1.55c.45 1.7.7 4 2.1 4 1.35 0 1.7-2.5 1.9-4.5.15-1.55.3-3.05.85-4.3.55-1.2 1.2-2.4 1.2-4.3 0-2.2-1.55-3.9-3.75-3.9-1.8 0-2.7.95-4.5.95S9.3 3.5 7.5 3.5Z',
      fill: 'none',
      stroke: 'currentColor',
      strokeWidth: 1.6,
      strokeLinejoin: 'round',
    }),
  );
}

export interface SetorMeta {
  cor: string;
  corClara: string;
  Icone: ComponentType<SvgIconProps>;
  descricao: string;
}

// Todos os setores usam o mesmo par de cores do design (preto + limão);
// o que diferencia cada um é o ícone.
const COR = PRETO;
const COR_CLARA = '#EEF270';

export const SETOR_META: Record<string, SetorMeta> = {
  esf_eap: {
    cor: COR,
    corClara: COR_CLARA,
    Icone: HomeOutlinedIcon,
    descricao: 'Equipe de Saúde da Família e Equipe de Atenção Primária',
  },
  esb: {
    cor: COR,
    corClara: COR_CLARA,
    Icone: DenteIcon,
    descricao: 'Equipe de Saúde Bucal',
  },
  emulti: {
    cor: COR,
    corClara: COR_CLARA,
    Icone: GroupsOutlinedIcon,
    descricao: 'Equipe Multiprofissional na Atenção Primária à Saúde',
  },
  ecr: {
    cor: COR,
    corClara: COR_CLARA,
    Icone: SignpostOutlinedIcon,
    descricao: 'Equipe de Consultório na Rua',
  },
  eapp: {
    cor: COR,
    corClara: COR_CLARA,
    Icone: ShieldOutlinedIcon,
    descricao: 'Equipe de Atenção Primária Prisional',
  },
  esfr: {
    cor: COR,
    corClara: COR_CLARA,
    Icone: WaterOutlinedIcon,
    descricao: 'Equipe de Saúde da Família Ribeirinha',
  },
};

export function metaSetor(chave: string): SetorMeta {
  return (
    SETOR_META[chave] ?? {
      cor: COR,
      corClara: COR_CLARA,
      Icone: HomeOutlinedIcon,
      descricao: '',
    }
  );
}
