export const APP_NAME = 'Bank Manager';
export const DEFAULT_LOCALE = 'fa-IR' as const;
export const DEFAULT_DIRECTION = 'rtl' as const;
export const DEFAULT_CURRENCY = 'IRR' as const;
export const CURRENT_PHASE = 1 as const;
export const FINANCIAL_CLOUD_SYNC_ENABLED = false as const;

export const REPOSITORY_LAYERS = {
  apps: ['apps/web', 'apps/mobile'],
  packages: [
    'packages/types',
    'packages/validation',
    'packages/core',
    'packages/parser',
    'packages/database',
    'packages/backup',
    'packages/security',
    'packages/ui',
    'packages/config',
  ],
  docs: [
    'docs/ARCHITECTURE.md',
    'docs/DATA-MODEL.md',
    'docs/SECURITY.md',
    'docs/ENCRYPTION.md',
    'docs/BACKUP-RESTORE.md',
    'docs/SMS-INGESTION.md',
    'docs/ROADMAP.md',
  ],
  infrastructure: ['infrastructure/README.md'],
} as const;
