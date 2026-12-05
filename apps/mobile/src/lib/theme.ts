/** Charte ECLAT-PLUS — rose poudré / blanc / beige / doré + accents logo */
export const colors = {
  rose: '#e8b4b8',
  roseDeep: '#c97b84',
  beige: '#f3ebe3',
  cream: '#faf6f1',
  gold: '#b8943f',
  ink: '#2c2420',
  muted: '#6b5b54',
  white: '#ffffff',
  danger: '#8a2f2f',
  dangerBg: '#fde8e8',
  success: '#2f6b4f',
  successBg: '#e6f4ec',
  border: 'rgba(44,36,32,0.12)',
  goldBorder: 'rgba(184,148,63,0.28)',
  /** Couleurs tirées du logo circulaire ECLAT-PLUS */
  logoRed: '#E33D2D',
  logoRedSoft: '#FCE8E5',
  logoMint: '#EAF6F1',
  logoMintDeep: '#D5EDE3',
  logoBlack: '#111111',
  logoBlackSoft: '#F0EEEC',
} as const;

/** Zones livreur — différenciation visuelle alignée logo */
export const courierZones = {
  situation: {
    bg: colors.logoMint,
    border: colors.logoMintDeep,
    accent: colors.success,
    title: colors.ink,
  },
  pending: {
    bg: colors.logoRedSoft,
    border: 'rgba(227,61,45,0.28)',
    accent: colors.logoRed,
    title: colors.logoRed,
  },
  done: {
    bg: colors.logoBlackSoft,
    border: 'rgba(17,17,17,0.14)',
    accent: colors.logoBlack,
    title: colors.logoBlack,
  },
} as const;
