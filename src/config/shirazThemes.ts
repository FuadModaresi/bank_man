export type ShirazThemeId =
  | 'parseh'
  | 'narenjestan'
  | 'delgosha'
  | 'eram'
  | 'jahannama'
  | 'afifabad'
  | 'melli'
  | 'shapouri'
  | 'takht'
  | 'hafttanan'
  | 'golshan'
  | 'minoo';

export type ThemeColorMode = 'light' | 'dark';

export interface ShirazThemeTokens {
  readonly bg: string;
  readonly surface: string;
  readonly surfaceMuted: string;
  readonly border: string;
  readonly borderStrong: string;
  readonly text: string;
  readonly textMuted: string;
  readonly textSubtle: string;
  readonly primary: string;
  readonly primaryHover: string;
  readonly primaryText: string;
  readonly accent: string;
  readonly accentSoft: string;
  readonly positive: string;
  readonly positiveText: string;
  readonly positiveSoft: string;
  readonly negative: string;
  readonly negativeSoft: string;
  readonly warningText: string;
  readonly warningSoft: string;
  readonly warningBorder: string;
}

export interface ShirazThemeDefinition {
  readonly id: ShirazThemeId;
  readonly nameFa: string;
  readonly eraFa: string;
  readonly conceptFa: string;
  readonly swatches: readonly [string, string, string, string, string];
  readonly shiny?: boolean;
  readonly tokens: ShirazThemeTokens;
  readonly darkTokens: ShirazThemeTokens;
}

/**
 * Twelve architectural color themes anchored by Parseh (Persepolis) as the default
 * alongside eleven historic gardens of Shiraz — each with bespoke light (daylight)
 * and dark (twilight/lantern) palettes.
 */
export const SHIRAZ_THEMES: readonly ShirazThemeDefinition[] = [
  {
    id: 'parseh',
    nameFa: 'پارسه',
    eraFa: 'دوره هخامنشی · پیش‌فرض',
    conceptFa: 'شکوه تخت‌جمشید با آبی لاجوردی پارسی، ارغوانی درباری و درخشش طلایی روی سنگ روشن یا شب لاجوردی.',
    swatches: ['#f6f5fa', '#1c39bb', '#5b2c83', '#d4af37', '#1b6d58'],
    shiny: true,
    tokens: {
      bg: '#f6f5fa',
      surface: '#ffffff',
      surfaceMuted: '#ece9f4',
      border: '#dcd6e8',
      borderStrong: '#bfb5d4',
      text: '#171936',
      textMuted: '#575575',
      textSubtle: '#757294',
      primary: '#1c39bb',
      primaryHover: '#162d96',
      primaryText: '#ffffff',
      accent: '#b88c1b',
      accentSoft: '#faf3df',
      positive: '#1b6d58',
      positiveText: '#135241',
      positiveSoft: '#e4f3ee',
      negative: '#9e2c44',
      negativeSoft: '#fcebf0',
      warningText: '#8a520c',
      warningSoft: '#fdf4e1',
      warningBorder: '#ecd192',
    },
    darkTokens: {
      bg: '#0c0f24',
      surface: '#141834',
      surfaceMuted: '#1d2247',
      border: '#2c315e',
      borderStrong: '#434982',
      text: '#f2f1fa',
      textMuted: '#b7b5d4',
      textSubtle: '#8e8cb2',
      primary: '#4f70ff',
      primaryHover: '#6380ff',
      primaryText: '#ffffff',
      accent: '#e8c152',
      accentSoft: '#2b2517',
      positive: '#34b592',
      positiveText: '#6de0c0',
      positiveSoft: '#122c28',
      negative: '#f06e89',
      negativeSoft: '#351826',
      warningText: '#f4c76b',
      warningSoft: '#2d2312',
      warningBorder: '#5f491f',
    },
  },
  {
    id: 'narenjestan',
    nameFa: 'نارنجستان قوام',
    eraFa: 'دوره قاجار',
    conceptFa: 'کاشی‌کاری هفت‌رنگ لاجوردی، آینه‌کاری و گرمای نارنج و بهارنارنج کنار آجر قاجاری.',
    swatches: ['#f9f6f0', '#e6dcd0', '#1e3a5f', '#c96f1b', '#1e6b52'],
    tokens: {
      bg: '#f9f6f0',
      surface: '#ffffff',
      surfaceMuted: '#f3ece1',
      border: '#e6dcd0',
      borderStrong: '#d2c2ae',
      text: '#16202e',
      textMuted: '#5b6472',
      textSubtle: '#7a828f',
      primary: '#1e3a5f',
      primaryHover: '#162c49',
      primaryText: '#ffffff',
      accent: '#c96f1b',
      accentSoft: '#fbeee0',
      positive: '#1e6b52',
      positiveText: '#16523f',
      positiveSoft: '#e4f2ec',
      negative: '#992d2d',
      negativeSoft: '#fceaea',
      warningText: '#8a4c0f',
      warningSoft: '#fdf1e3',
      warningBorder: '#ebd0ad',
    },
    darkTokens: {
      bg: '#0e141d',
      surface: '#161e2b',
      surfaceMuted: '#202a3b',
      border: '#2e3b50',
      borderStrong: '#435570',
      text: '#f3eee6',
      textMuted: '#b7bec9',
      textSubtle: '#8e97a6',
      primary: '#4b82c3',
      primaryHover: '#6094d1',
      primaryText: '#ffffff',
      accent: '#eb9744',
      accentSoft: '#2e2115',
      positive: '#3bb088',
      positiveText: '#72d9b6',
      positiveSoft: '#132a24',
      negative: '#ef7171',
      negativeSoft: '#33191c',
      warningText: '#f2ba74',
      warningSoft: '#2c2114',
      warningBorder: '#5d4423',
    },
  },
  {
    id: 'delgosha',
    nameFa: 'باغ دلگشا',
    eraFa: 'ساسانی تا قاجار',
    conceptFa: 'حوض‌های فیروزه‌ای، عمارت سفید گچ‌بری و طراوت نارنجستان‌های پرآب.',
    swatches: ['#f2f8f7', '#d4e6e4', '#0f5c5c', '#2b908f', '#1c6e4c'],
    tokens: {
      bg: '#f2f8f7',
      surface: '#ffffff',
      surfaceMuted: '#e4f1ef',
      border: '#d4e6e4',
      borderStrong: '#b4d2ce',
      text: '#122626',
      textMuted: '#4c6666',
      textSubtle: '#6c8686',
      primary: '#0f5c5c',
      primaryHover: '#0b4646',
      primaryText: '#ffffff',
      accent: '#237f7e',
      accentSoft: '#e0f2f1',
      positive: '#1c6e4c',
      positiveText: '#145339',
      positiveSoft: '#e2f2eb',
      negative: '#9a3038',
      negativeSoft: '#fbe9eb',
      warningText: '#87540f',
      warningSoft: '#fcf3e3',
      warningBorder: '#e8d0a2',
    },
    darkTokens: {
      bg: '#0b1717',
      surface: '#122222',
      surfaceMuted: '#1b3030',
      border: '#274343',
      borderStrong: '#3b6161',
      text: '#e9f4f3',
      textMuted: '#a6c4c2',
      textSubtle: '#7e9f9d',
      primary: '#2da5a3',
      primaryHover: '#3cb9b7',
      primaryText: '#081b1b',
      accent: '#59ccc9',
      accentSoft: '#132e2e',
      positive: '#3ab380',
      positiveText: '#72dca8',
      positiveSoft: '#122b23',
      negative: '#ef717a',
      negativeSoft: '#33191d',
      warningText: '#f0c16e',
      warningSoft: '#2b2314',
      warningBorder: '#5a4623',
    },
  },
  {
    id: 'eram',
    nameFa: 'باغ ارم',
    eraFa: 'سلجوقی تا قاجار',
    conceptFa: 'سروهای بلند سروناز، کاشی‌های گل سرخ در سنتوری عمارت و جوی‌های سرسبز.',
    swatches: ['#f5f7f3', '#dce4d6', '#1f452d', '#b0435b', '#23613b'],
    tokens: {
      bg: '#f5f7f3',
      surface: '#ffffff',
      surfaceMuted: '#e9efe4',
      border: '#dce4d6',
      borderStrong: '#c1ceb7',
      text: '#17261c',
      textMuted: '#536457',
      textSubtle: '#728476',
      primary: '#1f452d',
      primaryHover: '#163321',
      primaryText: '#ffffff',
      accent: '#b0435b',
      accentSoft: '#f9e9ed',
      positive: '#23613b',
      positiveText: '#194a2d',
      positiveSoft: '#e4f0e8',
      negative: '#962c38',
      negativeSoft: '#fbe9eb',
      warningText: '#85530e',
      warningSoft: '#fcf3e2',
      warningBorder: '#e8d0a2',
    },
    darkTokens: {
      bg: '#0d1610',
      surface: '#142219',
      surfaceMuted: '#1e3024',
      border: '#2d4434',
      borderStrong: '#42604b',
      text: '#edf3ec',
      textMuted: '#aebfaf',
      textSubtle: '#869a88',
      primary: '#3f8f5c',
      primaryHover: '#50a36e',
      primaryText: '#08180e',
      accent: '#e0728b',
      accentSoft: '#331922',
      positive: '#46ba73',
      positiveText: '#7ee0a3',
      positiveSoft: '#132b1c',
      negative: '#ef717d',
      negativeSoft: '#35181e',
      warningText: '#f0c06c',
      warningSoft: '#2c2214',
      warningBorder: '#5b4523',
    },
  },
  {
    id: 'jahannama',
    nameFa: 'باغ جهان‌نما',
    eraFa: 'دوره زندیه',
    conceptFa: 'کوشک هشت‌ضلعی آجری، گرمای سنگ‌های اخرایی زندیه و حوض‌های آرام فیروزه‌ای.',
    swatches: ['#f8f6f2', '#e5dfd4', '#2d4c63', '#b68132', '#2e6b4f'],
    tokens: {
      bg: '#f8f6f2',
      surface: '#ffffff',
      surfaceMuted: '#efebe3',
      border: '#e5dfd4',
      borderStrong: '#cfc5b4',
      text: '#1e2730',
      textMuted: '#5c636a',
      textSubtle: '#7b8289',
      primary: '#2d4c63',
      primaryHover: '#223a4c',
      primaryText: '#ffffff',
      accent: '#b68132',
      accentSoft: '#f7efe0',
      positive: '#2e6b4f',
      positiveText: '#22523c',
      positiveSoft: '#e5f1eb',
      negative: '#98322c',
      negativeSoft: '#fbeae9',
      warningText: '#85530e',
      warningSoft: '#fcf2e2',
      warningBorder: '#e8d0a2',
    },
    darkTokens: {
      bg: '#10151b',
      surface: '#171f27',
      surfaceMuted: '#222c37',
      border: '#313e4c',
      borderStrong: '#465768',
      text: '#f1eee8',
      textMuted: '#b7bdc4',
      textSubtle: '#8e96a0',
      primary: '#5587ad',
      primaryHover: '#6a9abf',
      primaryText: '#0a1620',
      accent: '#e0ab58',
      accentSoft: '#2c2316',
      positive: '#4ab082',
      positiveText: '#7cdab0',
      positiveSoft: '#142a22',
      negative: '#ef766e',
      negativeSoft: '#331b19',
      warningText: '#f0c16e',
      warningSoft: '#2c2214',
      warningBorder: '#5b4623',
    },
  },
  {
    id: 'afifabad',
    nameFa: 'باغ عفیف‌آباد',
    eraFa: 'دوره قاجار',
    conceptFa: 'کاخ سلطنتی با فرش‌های لاکی‌زرشکی، گچ‌بری‌های طلایی و ستون‌های مرمرین.',
    swatches: ['#f8f5f5', '#e5dada', '#5b1f2c', '#9d742c', '#1f6349'],
    tokens: {
      bg: '#f8f5f5',
      surface: '#ffffff',
      surfaceMuted: '#f1e9e9',
      border: '#e5dada',
      borderStrong: '#cfbebe',
      text: '#2a181c',
      textMuted: '#685559',
      textSubtle: '#877478',
      primary: '#5b1f2c',
      primaryHover: '#451621',
      primaryText: '#ffffff',
      accent: '#9d742c',
      accentSoft: '#f6efe2',
      positive: '#1f6349',
      positiveText: '#174c38',
      positiveSoft: '#e4f1ec',
      negative: '#991f2a',
      negativeSoft: '#fce8ea',
      warningText: '#85530e',
      warningSoft: '#fcf2e2',
      warningBorder: '#e8d0a2',
    },
    darkTokens: {
      bg: '#170d10',
      surface: '#221418',
      surfaceMuted: '#301d23',
      border: '#442b33',
      borderStrong: '#613f49',
      text: '#f5ecee',
      textMuted: '#c7b2b7',
      textSubtle: '#9e888d',
      primary: '#b94c64',
      primaryHover: '#cb5f77',
      primaryText: '#ffffff',
      accent: '#d9b160',
      accentSoft: '#2e2416',
      positive: '#3bb082',
      positiveText: '#72dbb0',
      positiveSoft: '#132a22',
      negative: '#f26d7a',
      negativeSoft: '#3a161c',
      warningText: '#f0c371',
      warningSoft: '#2c2214',
      warningBorder: '#5d4723',
    },
  },
  {
    id: 'melli',
    nameFa: 'باغ ملی',
    eraFa: 'پهلوی اول',
    conceptFa: 'معماری شهری با آجر قرمز شیراز، گذرگاه‌های سنگی منظم و سایه درختان کاج.',
    swatches: ['#f5f6f7', '#d8dde2', '#243442', '#8f4a32', '#1f6250'],
    tokens: {
      bg: '#f5f6f7',
      surface: '#ffffff',
      surfaceMuted: '#e9edf0',
      border: '#d8dde2',
      borderStrong: '#bdc6ce',
      text: '#16202a',
      textMuted: '#53606c',
      textSubtle: '#727f8b',
      primary: '#243442',
      primaryHover: '#192530',
      primaryText: '#ffffff',
      accent: '#8f4a32',
      accentSoft: '#f5eae5',
      positive: '#1f6250',
      positiveText: '#174b3d',
      positiveSoft: '#e4f1ed',
      negative: '#992d2d',
      negativeSoft: '#fceaea',
      warningText: '#85530e',
      warningSoft: '#fcf2e2',
      warningBorder: '#e8d0a2',
    },
    darkTokens: {
      bg: '#0f1419',
      surface: '#171f27',
      surfaceMuted: '#222d38',
      border: '#32404f',
      borderStrong: '#485b6e',
      text: '#edf1f4',
      textMuted: '#b1bcc6',
      textSubtle: '#8895a1',
      primary: '#5c84a8',
      primaryHover: '#7097b9',
      primaryText: '#0a141d',
      accent: '#d6896b',
      accentSoft: '#2e1f19',
      positive: '#3ab08e',
      positiveText: '#72dbbc',
      positiveSoft: '#132a24',
      negative: '#ef7171',
      negativeSoft: '#331919',
      warningText: '#f0c16e',
      warningSoft: '#2c2214',
      warningBorder: '#5b4623',
    },
  },
  {
    id: 'shapouri',
    nameFa: 'باغ شاپوری',
    eraFa: 'پهلوی اول',
    conceptFa: 'نمای کرم‌رنگ، سفال‌های تراکوتا، راه‌پله‌های سنگی منحنی و گردوی تیره نرده‌ها.',
    swatches: ['#f9f7f2', '#e8e1d3', '#4a3d33', '#b85c38', '#2d6452'],
    tokens: {
      bg: '#f9f7f2',
      surface: '#ffffff',
      surfaceMuted: '#f2ece2',
      border: '#e8e1d3',
      borderStrong: '#d2c7b1',
      text: '#27201b',
      textMuted: '#655a51',
      textSubtle: '#857a70',
      primary: '#4a3d33',
      primaryHover: '#372d25',
      primaryText: '#ffffff',
      accent: '#b85c38',
      accentSoft: '#f8ece6',
      positive: '#2d6452',
      positiveText: '#214c3e',
      positiveSoft: '#e5f1ec',
      negative: '#9a2f2f',
      negativeSoft: '#fceaea',
      warningText: '#85530e',
      warningSoft: '#fcf2e2',
      warningBorder: '#e8d0a2',
    },
    darkTokens: {
      bg: '#15110e',
      surface: '#201a15',
      surfaceMuted: '#2c241d',
      border: '#41352b',
      borderStrong: '#5b4b3d',
      text: '#f5efe8',
      textMuted: '#c5b8ac',
      textSubtle: '#9b8f83',
      primary: '#9e816b',
      primaryHover: '#b1947e',
      primaryText: '#17110d',
      accent: '#e28962',
      accentSoft: '#301f17',
      positive: '#46ad8b',
      positiveText: '#7adab8',
      positiveSoft: '#152a23',
      negative: '#ef7373',
      negativeSoft: '#341919',
      warningText: '#f0c16e',
      warningSoft: '#2c2214',
      warningBorder: '#5b4623',
    },
  },
  {
    id: 'takht',
    nameFa: 'باغ تخت',
    eraFa: 'دوره اتابکان و قاجار',
    conceptFa: 'صفّه‌های سنگی پلکانی بر دامنه کوه باباکوهی با طیف سنگی سربی و رنگ شفق.',
    swatches: ['#f4f4f6', '#dcdde3', '#2a2f45', '#6e5a7c', '#21614c'],
    tokens: {
      bg: '#f4f4f6',
      surface: '#ffffff',
      surfaceMuted: '#e9eaf0',
      border: '#dcdde3',
      borderStrong: '#c1c4cf',
      text: '#1a1d2b',
      textMuted: '#585d70',
      textSubtle: '#777c8f',
      primary: '#2a2f45',
      primaryHover: '#1f2334',
      primaryText: '#ffffff',
      accent: '#6e5a7c',
      accentSoft: '#f0ebf4',
      positive: '#21614c',
      positiveText: '#184a39',
      positiveSoft: '#e4f1ec',
      negative: '#982f3c',
      negativeSoft: '#fbe9ec',
      warningText: '#85530e',
      warningSoft: '#fcf2e2',
      warningBorder: '#e8d0a2',
    },
    darkTokens: {
      bg: '#10121b',
      surface: '#181b29',
      surfaceMuted: '#222639',
      border: '#323852',
      borderStrong: '#485073',
      text: '#eff0f6',
      textMuted: '#b4b8ca',
      textSubtle: '#8b90a6',
      primary: '#717bb0',
      primaryHover: '#848ec2',
      primaryText: '#0e111d',
      accent: '#b49bc4',
      accentSoft: '#292131',
      positive: '#3cb08a',
      positiveText: '#72dbb8',
      positiveSoft: '#132a23',
      negative: '#ef7182',
      negativeSoft: '#341920',
      warningText: '#f0c16e',
      warningSoft: '#2c2214',
      warningBorder: '#5b4623',
    },
  },
  {
    id: 'hafttanan',
    nameFa: 'باغ هفت‌تنان',
    eraFa: 'دوره زندیه',
    conceptFa: 'تک‌سنگ‌های مرمرین یک‌پارچه، تالار آرام ستون‌دار زندیه و رنگ یشم و خزه.',
    swatches: ['#f5f6f4', '#daddd7', '#2f3b36', '#5d725b', '#1e664b'],
    tokens: {
      bg: '#f5f6f4',
      surface: '#ffffff',
      surfaceMuted: '#e8ebe6',
      border: '#daddd7',
      borderStrong: '#bfc5bc',
      text: '#1c2420',
      textMuted: '#55615b',
      textSubtle: '#74807a',
      primary: '#2f3b36',
      primaryHover: '#222c28',
      primaryText: '#ffffff',
      accent: '#5d725b',
      accentSoft: '#e9efe8',
      positive: '#1e664b',
      positiveText: '#154d38',
      positiveSoft: '#e3f1ec',
      negative: '#963232',
      negativeSoft: '#fceaea',
      warningText: '#85530e',
      warningSoft: '#fcf2e2',
      warningBorder: '#e8d0a2',
    },
    darkTokens: {
      bg: '#0f1512',
      surface: '#17201c',
      surfaceMuted: '#222d27',
      border: '#324139',
      borderStrong: '#485d52',
      text: '#edf1ee',
      textMuted: '#b1bdb6',
      textSubtle: '#87958d',
      primary: '#668f7d',
      primaryHover: '#7aa290',
      primaryText: '#0d1612',
      accent: '#9bb598',
      accentSoft: '#202b1f',
      positive: '#3ab385',
      positiveText: '#72ddb4',
      positiveSoft: '#132a22',
      negative: '#ef7676',
      negativeSoft: '#331b1b',
      warningText: '#f0c16e',
      warningSoft: '#2c2214',
      warningBorder: '#5b4623',
    },
  },
  {
    id: 'golshan',
    nameFa: 'باغ گلشن',
    eraFa: 'دوره قاجار',
    conceptFa: 'گلزارهای رز و نسترن شیراز، دیوارهای کاهگلی گرم و جوی‌های کم‌عمق میان شمشاد.',
    swatches: ['#faf6f4', '#e7d9d3', '#6b2f3e', '#c26a4a', '#276749'],
    tokens: {
      bg: '#faf6f4',
      surface: '#ffffff',
      surfaceMuted: '#f3eae6',
      border: '#e7d9d3',
      borderStrong: '#d2bdb4',
      text: '#29191d',
      textMuted: '#68555a',
      textSubtle: '#887479',
      primary: '#6b2f3e',
      primaryHover: '#53232f',
      primaryText: '#ffffff',
      accent: '#c26a4a',
      accentSoft: '#faebe5',
      positive: '#276749',
      positiveText: '#1c4f37',
      positiveSoft: '#e4f1ea',
      negative: '#9a2c38',
      negativeSoft: '#fbe9eb',
      warningText: '#85530e',
      warningSoft: '#fcf2e2',
      warningBorder: '#e8d0a2',
    },
    darkTokens: {
      bg: '#180f12',
      surface: '#24161b',
      surfaceMuted: '#322026',
      border: '#472f37',
      borderStrong: '#64444f',
      text: '#f7efec',
      textMuted: '#cab6ba',
      textSubtle: '#a18c91',
      primary: '#c96880',
      primaryHover: '#d77b92',
      primaryText: '#1c0c10',
      accent: '#e49678',
      accentSoft: '#31201a',
      positive: '#44b580',
      positiveText: '#7adcb0',
      positiveSoft: '#142a21',
      negative: '#f2707e',
      negativeSoft: '#38171d',
      warningText: '#f0c16e',
      warningSoft: '#2c2214',
      warningBorder: '#5b4623',
    },
  },
  {
    id: 'minoo',
    nameFa: 'باغ مینو',
    eraFa: 'دوره قاجار',
    conceptFa: 'الهام از بهشت و چهارباغ با آینه آب شفاف، کاشی‌های لاجوردی آسمانی و طراوت مورد و یاس.',
    swatches: ['#f3f7fa', '#d4e2ed', '#1e4368', '#2f8a7f', '#1b6e56'],
    tokens: {
      bg: '#f3f7fa',
      surface: '#ffffff',
      surfaceMuted: '#e6eff6',
      border: '#d4e2ed',
      borderStrong: '#b5cbe0',
      text: '#132436',
      textMuted: '#4c6278',
      textSubtle: '#6c8298',
      primary: '#1e4368',
      primaryHover: '#163350',
      primaryText: '#ffffff',
      accent: '#2f8a7f',
      accentSoft: '#e2f2f0',
      positive: '#1b6e56',
      positiveText: '#135340',
      positiveSoft: '#e2f2ec',
      negative: '#992f3b',
      negativeSoft: '#fbe9eb',
      warningText: '#85530e',
      warningSoft: '#fcf2e2',
      warningBorder: '#e8d0a2',
    },
    darkTokens: {
      bg: '#0b1520',
      surface: '#122030',
      surfaceMuted: '#1b2e43',
      border: '#28405a',
      borderStrong: '#3c5c7f',
      text: '#eaf2f9',
      textMuted: '#a8bfd4',
      textSubtle: '#7e99b3',
      primary: '#4a8fd4',
      primaryHover: '#5fa0e0',
      primaryText: '#081523',
      accent: '#4ec2b4',
      accentSoft: '#132c2c',
      positive: '#3ab38f',
      positiveText: '#72dcbe',
      positiveSoft: '#122b25',
      negative: '#ef7180',
      negativeSoft: '#341920',
      warningText: '#f0c16e',
      warningSoft: '#2c2214',
      warningBorder: '#5b4623',
    },
  },
];

export const DEFAULT_THEME_ID: ShirazThemeId = 'parseh';
export const DEFAULT_COLOR_MODE: ThemeColorMode = 'light';
export const THEME_STORAGE_KEY = 'bm_ui_theme_id';
export const COLOR_MODE_STORAGE_KEY = 'bm_ui_color_mode';

export function getShirazTheme(id: ShirazThemeId): ShirazThemeDefinition {
  return SHIRAZ_THEMES.find((t) => t.id === id) ?? SHIRAZ_THEMES[0]!;
}

export function getThemeTokens(id: ShirazThemeId, mode: ThemeColorMode): ShirazThemeTokens {
  const theme = getShirazTheme(id);
  return mode === 'dark' ? theme.darkTokens : theme.tokens;
}

export function loadSavedThemeId(): ShirazThemeId {
  try {
    const raw = window.localStorage.getItem(THEME_STORAGE_KEY);
    if (raw !== null && SHIRAZ_THEMES.some((t) => t.id === raw)) {
      return raw as ShirazThemeId;
    }
  } catch {
    // Ignore storage unavailability (private browsing / restricted context).
  }
  return DEFAULT_THEME_ID;
}

export function saveThemeId(id: ShirazThemeId): void {
  try {
    window.localStorage.setItem(THEME_STORAGE_KEY, id);
  } catch {
    // UI preference persistence is best-effort only.
  }
}

export function loadSavedColorMode(): ThemeColorMode {
  try {
    const raw = window.localStorage.getItem(COLOR_MODE_STORAGE_KEY);
    if (raw === 'light' || raw === 'dark') {
      return raw;
    }
  } catch {
    // Ignore storage unavailability.
  }
  return DEFAULT_COLOR_MODE;
}

export function saveColorMode(mode: ThemeColorMode): void {
  try {
    window.localStorage.setItem(COLOR_MODE_STORAGE_KEY, mode);
  } catch {
    // UI preference persistence is best-effort only.
  }
}

export function applyThemeToDocument(id: ShirazThemeId, mode: ThemeColorMode = 'light'): void {
  const theme = getShirazTheme(id);
  const tokens = mode === 'dark' ? theme.darkTokens : theme.tokens;
  const root = document.documentElement;
  root.dataset['theme'] = theme.id;
  root.dataset['mode'] = mode;
  root.style.colorScheme = mode;
  root.style.setProperty('--bm-bg', tokens.bg);
  root.style.setProperty('--bm-surface', tokens.surface);
  root.style.setProperty('--bm-surface-muted', tokens.surfaceMuted);
  root.style.setProperty('--bm-border', tokens.border);
  root.style.setProperty('--bm-border-strong', tokens.borderStrong);
  root.style.setProperty('--bm-text', tokens.text);
  root.style.setProperty('--bm-text-muted', tokens.textMuted);
  root.style.setProperty('--bm-text-subtle', tokens.textSubtle);
  root.style.setProperty('--bm-primary', tokens.primary);
  root.style.setProperty('--bm-primary-hover', tokens.primaryHover);
  root.style.setProperty('--bm-primary-text', tokens.primaryText);
  root.style.setProperty('--bm-accent', tokens.accent);
  root.style.setProperty('--bm-accent-soft', tokens.accentSoft);
  root.style.setProperty('--bm-positive', tokens.positive);
  root.style.setProperty('--bm-positive-text', tokens.positiveText);
  root.style.setProperty('--bm-positive-soft', tokens.positiveSoft);
  root.style.setProperty('--bm-negative', tokens.negative);
  root.style.setProperty('--bm-negative-soft', tokens.negativeSoft);
  root.style.setProperty('--bm-warning-text', tokens.warningText);
  root.style.setProperty('--bm-warning-soft', tokens.warningSoft);
  root.style.setProperty('--bm-warning-border', tokens.warningBorder);

  const metaTheme = document.querySelector('meta[name="theme-color"]');
  if (metaTheme !== null) {
    metaTheme.setAttribute('content', mode === 'dark' ? tokens.surface : tokens.primary);
  }
}
