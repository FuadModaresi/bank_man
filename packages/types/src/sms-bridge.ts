import type { EntityId, IsoTimestamp } from './entities';

export type SmsPermissionState =
  | 'GRANTED'
  | 'DENIED'
  | 'PERMANENTLY_DENIED'
  | 'RESTRICTED_SETTING_REQUIRED'
  | 'NOT_REQUESTED'
  | 'UNSUPPORTED';

export type SmsPlatform = 'ANDROID_NATIVE' | 'WEB_UNSUPPORTED' | 'IOS_UNSUPPORTED';

export interface SmsBridgeCapabilities {
  readonly platform: SmsPlatform;
  readonly supportsLiveSmsCollection: boolean;
  readonly supportsHistoricalInboxRead: boolean;
  readonly supportsBackgroundProcessing: boolean;
  readonly reasonCode?: 'UNSUPPORTED_PLATFORM' | 'NATIVE_PLUGIN_NOT_INSTALLED';
  readonly message: string;
}

export interface NativeSmsPermissionStatus {
  readonly receiveSms: SmsPermissionState;
  readonly readSms: SmsPermissionState;
  readonly requiresRestrictedSettingsUnlock: boolean;
}

export interface RawDeviceSmsEnvelope {
  readonly deviceMessageId: string;
  readonly sender: string;
  readonly body: string;
  readonly receivedAt: IsoTimestamp;
  readonly origin: 'LIVE_RECEIVER' | 'INBOX_IMPORT';
}

export interface ReadInboxOptions {
  readonly since?: IsoTimestamp;
  readonly limit?: number;
  readonly senderAllowList?: readonly string[];
}

export interface SmsBridgeResult<T> {
  readonly ok: boolean;
  readonly data?: T;
  readonly errorCode?:
    | 'UNSUPPORTED_PLATFORM'
    | 'PERMISSION_DENIED'
    | 'RESTRICTED_SETTING_REQUIRED'
    | 'NATIVE_ERROR'
    | 'NOT_IMPLEMENTED';
  readonly errorMessage?: string;
}

export interface SmsIngestionQueueStatus {
  readonly pendingCount: number;
  readonly failedCount: number;
  readonly lastRunAt?: IsoTimestamp;
  readonly workerState: 'IDLE' | 'RUNNING' | 'UNSUPPORTED';
}

/**
 * Platform-agnostic Native SMS Bridge contract.
 *
 * Web environments MUST use `WebUnsupportedSmsBridge`, which explicitly reports
 * SMS ingestion as unsupported and never fabricates SMS messages.
 *
 * Android native implementation (Phase 2) will bind via Capacitor plugin
 * `com.bankmanager.plugins.BankManagerPlugin` backed by Kotlin BroadcastReceiver,
 * SmsInboxReader, SmsIngestionService, and WorkManager.
 */
export interface NativeSmsBridge {
  getCapabilities(): Promise<SmsBridgeCapabilities>;
  getPermissionStatus(): Promise<SmsBridgeResult<NativeSmsPermissionStatus>>;
  requestSmsPermissions(): Promise<SmsBridgeResult<NativeSmsPermissionStatus>>;
  readHistoricalInbox(
    options: ReadInboxOptions,
  ): Promise<SmsBridgeResult<readonly RawDeviceSmsEnvelope[]>>;
  getQueueStatus(): Promise<SmsBridgeResult<SmsIngestionQueueStatus>>;
  triggerManualReprocess(messageId?: EntityId): Promise<SmsBridgeResult<{ readonly enqueued: number }>>;
}
