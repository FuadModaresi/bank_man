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

/**
 * Explicit web platform implementation of NativeSmsBridge.
 *
 * Browsers cannot collect incoming banking SMS messages or read the Android SMS inbox.
 * This class deliberately returns UNSUPPORTED_PLATFORM without simulating SMS events.
 */
export class WebUnsupportedSmsBridge implements NativeSmsBridge {
  private readonly unsupportedMessage =
    'دریافت خودکار پیامک بانکی در مرورگر وب پشتیبانی نمی‌شود و تنها در نسخه بومی اندروید (فاز ۲) پیاده‌سازی خواهد شد.';

  async getCapabilities(): Promise<SmsBridgeCapabilities> {
    return {
      platform: 'WEB_UNSUPPORTED',
      supportsLiveSmsCollection: false,
      supportsHistoricalInboxRead: false,
      supportsBackgroundProcessing: false,
      reasonCode: 'UNSUPPORTED_PLATFORM',
      message: this.unsupportedMessage,
    };
  }

  async getPermissionStatus(): Promise<SmsBridgeResult<NativeSmsPermissionStatus>> {
    return {
      ok: true,
      data: {
        receiveSms: 'UNSUPPORTED',
        readSms: 'UNSUPPORTED',
        requiresRestrictedSettingsUnlock: false,
      },
    };
  }

  async requestSmsPermissions(): Promise<SmsBridgeResult<NativeSmsPermissionStatus>> {
    return {
      ok: false,
      errorCode: 'UNSUPPORTED_PLATFORM',
      errorMessage: this.unsupportedMessage,
    };
  }

  async readHistoricalInbox(
    _options: ReadInboxOptions,
  ): Promise<SmsBridgeResult<readonly RawDeviceSmsEnvelope[]>> {
    return {
      ok: false,
      errorCode: 'UNSUPPORTED_PLATFORM',
      errorMessage: this.unsupportedMessage,
    };
  }

  async getQueueStatus(): Promise<SmsBridgeResult<SmsIngestionQueueStatus>> {
    return {
      ok: true,
      data: {
        pendingCount: 0,
        failedCount: 0,
        workerState: 'UNSUPPORTED',
      },
    };
  }

  async triggerManualReprocess(
    _messageId?: EntityId,
  ): Promise<SmsBridgeResult<{ readonly enqueued: number }>> {
    return {
      ok: false,
      errorCode: 'UNSUPPORTED_PLATFORM',
      errorMessage: this.unsupportedMessage,
    };
  }
}
