import { ExternalLink, Handshake } from 'lucide-react';
import { EXTERNAL_SERVICES } from '../../config/externalServices';
import { useOnlineStatus } from '../../hooks/useOnlineStatus';

interface ExternalServicesNavProps {
  readonly onNavigate?: () => void;
}

export function ExternalServicesNav({ onNavigate }: ExternalServicesNavProps) {
  const isOnline = useOnlineStatus();

  return (
    <div className="mt-3 border-t bm-border pt-3">
      <p className="mb-1.5 px-3.5 text-[11px] font-medium bm-text-subtle">
        سایر سرویس‌ها
      </p>
      <div className="space-y-1">
        {EXTERNAL_SERVICES.map((service) => (
          <a
            key={service.id}
            href={service.href}
            target="_blank"
            rel="noopener noreferrer"
            onClick={onNavigate}
            aria-label={service.ariaLabel}
            className="flex min-h-11 w-full items-center gap-3 rounded-lg px-3.5 py-2.5 text-sm font-medium bm-nav-idle transition-colors duration-150 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--bm-primary)] lg:min-h-0"
          >
            <Handshake className="h-4 w-4 shrink-0" aria-hidden="true" />
            <span className="min-w-0 flex-1 text-right">
              <span className="flex items-center gap-1.5 whitespace-nowrap">
                <span>{service.label}</span>
                <span aria-hidden="true" className="text-xs opacity-45">
                  ·
                </span>
                <span className="truncate text-xs font-normal bm-text-muted">
                  {service.subtitle}
                </span>
              </span>
              {!isOnline && (
                <span className="mt-0.5 block text-[11px] font-normal bm-text-subtle">
                  نیاز به اینترنت
                </span>
              )}
            </span>
            <ExternalLink
              className="h-3.5 w-3.5 shrink-0 opacity-60"
              aria-hidden="true"
            />
          </a>
        ))}
      </div>
    </div>
  );
}
