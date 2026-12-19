export interface ExternalServiceLink {
  readonly id: string;
  readonly label: string;
  readonly subtitle: string;
  readonly href: string;
  readonly ariaLabel: string;
}

export const EXTERNAL_SERVICES: readonly ExternalServiceLink[] = [
  {
    id: 'ham-afza',
    label: 'هم‌افزا',
    subtitle: 'صندوق قرعه‌کشی',
    href: 'https://ham-afza.vercel.app/',
    ariaLabel: 'هم‌افزا — صندوق قرعه‌کشی (باز شدن در تب جدید)',
  },
];
