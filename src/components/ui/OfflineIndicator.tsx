import { WifiOff } from 'lucide-react';
import { useOnlineStatus } from '../../hooks/useOnlineStatus';

export function OfflineIndicator() {
  const isOnline = useOnlineStatus();

  if (isOnline) return null;

  return (
    <div
      role="status"
      className="fixed bottom-20 right-4 z-50 flex items-center gap-2 rounded-lg border bm-warning-banner px-3.5 py-2 text-xs font-medium shadow-md lg:bottom-5 lg:right-5"
    >
      <WifiOff className="h-3.5 w-3.5 shrink-0" />
      <span>حالت آفلاین — داده‌های محلی در دسترس است</span>
    </div>
  );
}
