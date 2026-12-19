import { registerPlugin } from '@capacitor/core';
import { WebUnsupportedSmsBridge } from '@bank-manager/core';
import type {
  EntityId,
  NativeSmsBridge,
  NativeSmsPermissionStatus,
  RawDeviceSmsEnvelope,
  ReadInboxOptions,
  SmsBridgeCapabilities,
  SmsBridgeResult,
  SmsIngestionQueueStatus,
} from '@bank-manager/types';

interface BankManagerSmsCapacitorPlugin {
  getCapabilities(): Promise<SmsBridgeCapabilities>;
  getPermissionStatus(): Promise<SmsBridgeResult<NativeSmsPermissionStatus>>;
  requestSmsPermissions(): Promise<SmsBridgeResult<NativeSmsPermissionStatus>>;
  readHistoricalInbox(
    options: ReadInboxOptions,
  ): Promise<SmsBridgeResult<readonly RawDeviceSmsEnvelope[]>>;
  getQueueStatus(): Promise<SmsBridgeResult<SmsIngestionQueueStatus>>;
  triggerManualReprocess(options: {
    readonly messageId?: EntityId;
  }): Promise<SmsBridgeResult<{ readonly enqueued: number }>>;
}

const nativePlugin = registerPlugin<BankManagerSmsCapacitorPlugin>('BankManagerSms');

function isCapacitorAndroidNativeRuntime(): boolean {
  if (typeof globalThis === 'undefined') return false;
  const maybeCap = (globalThis as { Capacitor?: { isNativePlatform?: () => boolean; getPlatform?: () => string } })
    .Capacitor;
  return Boolean(maybeCap?.isNativePlatform?.() && maybeCap?.getPlatform?.() === 'android');
}

/**
 * TypeScript adapter connecting `apps/mobile` UI to the native Kotlin `BankManagerPlugin`.
 *
 * Falls back transparently to `WebUnsupportedSmsBridge` outside native Android — never simulates SMS.
 */
export class CapacitorAndroidSmsBridge implements NativeSmsBridge {
  getCapabilities(): Promise<SmsBridgeCapabilities> {
    return nativePlugin.getCapabilities();
  }

  getPermissionStatus(): Promise<SmsBridgeResult<NativeSmsPermissionStatus>> {
    return nativePlugin.getPermissionStatus();
  }

  requestSmsPermissions(): Promise<SmsBridgeResult<NativeSmsPermissionStatus>> {
    return nativePlugin.requestSmsPermissions();
  }

  readHistoricalInbox(
    options: ReadInboxOptions,
  ): Promise<SmsBridgeResult<readonly RawDeviceSmsEnvelope[]>> {
    return nativePlugin.readHistoricalInbox(options);
  }

  getQueueStatus(): Promise<SmsBridgeResult<SmsIngestionQueueStatus>> {
    return nativePlugin.getQueueStatus();
  }

  triggerManualReprocess(
    messageId?: EntityId,
  ): Promise<SmsBridgeResult<{ readonly enqueued: number }>> {
    return nativePlugin.triggerManualReprocess(
      messageId !== undefined ? { messageId } : {},
    );
  }
}

export function createMobileSmsBridge(): NativeSmsBridge {
  if (isCapacitorAndroidNativeRuntime()) {
    return new CapacitorAndroidSmsBridge();
  }
  return new WebUnsupportedSmsBridge();
}
