import type {
  AccountSmsFormatProfile,
  ConfidenceLevel,
  CurrencyCode,
  IsoTimestamp,
  TransactionType,
} from '@bank-manager/types';
import { normalizeSmsBody } from './index';
import {
  detectTransactionType,
  extractLabeledAmount,
  extractLabeledBalanceIrr,
  extractLabeledReference,
  extractMaskedIdentifierHint,
} from './extractors';
import { extractTransactionTimestampIso } from './date-extractor';

const AMOUNT_LABELS = ['مبلغ', 'برداشت', 'واریز', 'خرید', 'پرداخت', 'AMOUNT', 'AMT'] as const;
const BALANCE_LABELS = ['مانده', 'موجودی', 'باقی‌مانده', 'باقیمانده', 'BAL', 'BALANCE'] as const;
const REFERENCE_LABELS = [
  'کد پیگیری',
  'شماره پیگیری',
  'پیگیری',
  'مرجع',
  'ارجاع',
  'REF',
  'TRACE',
] as const;

const DEFAULT_INCOME_KEYWORDS = ['واریز', 'بستانکار', 'دریافت', 'CREDIT', 'DEPOSIT'] as const;
const DEFAULT_EXPENSE_KEYWORDS = ['برداشت', 'خرید', 'بدهکار', 'پرداخت', 'DEBIT', 'PURCHASE'] as const;

export interface SampleSmsAnalysis {
  readonly redactedTemplate: string;
  readonly suggestedCurrency: CurrencyCode;
  readonly suggestedMaskedIdentifier?: string;
  readonly suggestedLast4?: string;
  readonly detectedType?: TransactionType;
  readonly detectedAmountLabel?: string;
  readonly detectedBalanceLabel?: string;
  readonly detectedReferenceLabel?: string;
  readonly hasAmount: boolean;
  readonly hasBalance: boolean;
  readonly hasReference: boolean;
  readonly hasTimestamp: boolean;
  readonly hasMaskedIdentifier: boolean;
  readonly detectedFields: readonly string[];
  readonly warnings: readonly string[];
  readonly confidence: ConfidenceLevel;
}

function findFirstMatchingLabel(
  bodyNormalized: string,
  labels: readonly string[],
): string | undefined {
  for (const label of labels) {
    const pattern = new RegExp(`${label}\\s*[:=]?\\s*[0-9A-Za-z]`, 'i');
    if (pattern.test(bodyNormalized)) {
      return label;
    }
  }
  return undefined;
}

function detectCurrencyHint(bodyNormalized: string, fallback: CurrencyCode = 'IRR'): CurrencyCode {
  if (/(تومان|IRT)/i.test(bodyNormalized)) return 'IRT';
  if (/(ریال|IRR)/i.test(bodyNormalized)) return 'IRR';
  return fallback;
}

function extractLast4FromHint(maskedHint: string | undefined): string | undefined {
  if (maskedHint === undefined) return undefined;
  const match = /(\d{4})$/.exec(maskedHint);
  return match?.[1];
}

function extractMaskedFromFullPan(bodyNormalized: string): string | undefined {
  const fullPan = /\b(\d{4})[\s-]?(\d{4})[\s-]?(\d{4})[\s-]?(\d{4})\b/.exec(bodyNormalized);
  if (fullPan?.[1] !== undefined && fullPan[4] !== undefined) {
    return `${fullPan[1]}-****-****-${fullPan[4]}`;
  }
  return undefined;
}

/**
 * Scrubs all personally identifiable and financial values from a sample SMS body,
 * retaining only structural labels, punctuation, and symbolic placeholders.
 *
 * Guarantees: zero 16-digit PANs, zero IBANs, zero actual amounts/balances,
 * zero reference numbers, and zero raw dates/times remain in the returned template.
 */
export function buildRedactedSmsTemplate(
  rawBody: string,
  hints?: {
    readonly amountLabel?: string;
    readonly balanceLabel?: string;
    readonly referenceLabel?: string;
  },
): string {
  let text = normalizeSmsBody(rawBody);

  // 1. Scrub full Iranian IBANs (IR + 24 digits)
  text = text.replace(/\bIR\s*\d{2}(?:[\s-]?\d){20,24}\b/gi, '<IBAN>');

  // 2. Scrub full 16-digit card numbers (PAN)
  text = text.replace(/\b\d{4}[\s-]?\d{4}[\s-]?\d{4}[\s-]?\d{4}\b/g, '<CARD_MASKED>');

  // 3. Scrub already-masked card forms like 6037-****-****-1234 or *1234
  text = text.replace(/\b\d{4}[*\-xX]{4,12}\d{4}\b/g, '<CARD_MASKED>');
  text = text.replace(/[*•]{2,6}\d{4}\b/g, '<CARD_MASKED>');

  // 4. Scrub labeled reference/tracking IDs
  const refLabels = hints?.referenceLabel ? [hints.referenceLabel, ...REFERENCE_LABELS] : REFERENCE_LABELS;
  for (const label of refLabels) {
    const pattern = new RegExp(`(${label}\\s*[:=#]?\\s*)[A-Za-z0-9\\-_]{3,64}`, 'gi');
    text = text.replace(pattern, '$1<REF>');
  }

  // 5. Scrub labeled balances before generic amounts
  const balLabels = hints?.balanceLabel ? [hints.balanceLabel, ...BALANCE_LABELS] : BALANCE_LABELS;
  for (const label of balLabels) {
    const pattern = new RegExp(
      `(${label}\\s*[:=]?\\s*)[+-]?[0-9][0-9,٬\\s\\u200c]*(?:\\.[0-9]+)?(\\s*(?:ریال|تومان|IRR|IRT))?`,
      'gi',
    );
    text = text.replace(pattern, '$1<BALANCE>$2');
  }

  // 6. Scrub labeled amounts
  const amtLabels = hints?.amountLabel ? [hints.amountLabel, ...AMOUNT_LABELS] : AMOUNT_LABELS;
  for (const label of amtLabels) {
    const pattern = new RegExp(
      `(${label}\\s*[:=]?\\s*)[+-]?[0-9][0-9,٬\\s\\u200c]*(?:\\.[0-9]+)?(\\s*(?:ریال|تومان|IRR|IRT))?`,
      'gi',
    );
    text = text.replace(pattern, '$1<AMOUNT>$2');
  }

  // 7. Scrub dates (Jalali/Gregorian YYYY/MM/DD or YY/MM/DD or YYYY-MM-DD)
  text = text.replace(/\b(?:\d{4}|\d{2})[/\-]\d{1,2}[/\-]\d{1,2}\b/g, '<DATE>');

  // 8. Scrub times (HH:MM or HH:MM:SS)
  text = text.replace(/\b\d{1,2}:\d{2}(?::\d{2})?\b/g, '<TIME>');

  // 9. Scrub any remaining card/account numbers or numeric sequences (2+ digits, incl. comma-separated)
  text = text.replace(/\b\d[\d,٬]*\d\b/g, '<NUM>');

  // 10. Cap length strictly
  return text.trim().slice(0, 950);
}

/**
 * Analyzes a pasted recent financial transaction SMS strictly in memory to:
 * 1) Suggest safe account setup autofills (currency, masked identifier hint)
 * 2) Produce a PII-free redacted SMS format template so raw SMS text can be discarded immediately.
 *
 * NEVER creates a Transaction or RawSmsMessage record.
 */
export function analyzeSampleSms(rawBody: string): SampleSmsAnalysis {
  const normalized = normalizeSmsBody(rawBody);
  const warnings: string[] = [];
  const detectedFields: string[] = [];

  if (normalized.length < 8) {
    return {
      redactedTemplate: '',
      suggestedCurrency: 'IRR',
      hasAmount: false,
      hasBalance: false,
      hasReference: false,
      hasTimestamp: false,
      hasMaskedIdentifier: false,
      detectedFields: [],
      warnings: ['متن پیامک بسیار کوتاه است. نمونه کامل‌تر را وارد کنید یا فیلدها را دستی نگاشت کنید.'],
      confidence: 'LOW',
    };
  }

  const amountResult = extractLabeledAmount(normalized, AMOUNT_LABELS);
  const detectedAmountLabel =
    amountResult.value !== undefined
      ? findFirstMatchingLabel(normalized, AMOUNT_LABELS)
      : undefined;
  const hasAmount = amountResult.value !== undefined;
  if (hasAmount) {
    detectedFields.push('مبلغ تراکنش');
  } else {
    warnings.push('برچسب مبلغ (مثل «مبلغ» یا «برداشت») شناسایی نشد؛ می‌توانید آن را دستی مشخص کنید.');
  }

  const balanceResult = extractLabeledBalanceIrr(normalized, BALANCE_LABELS);
  const detectedBalanceLabel =
    balanceResult.balanceIrr !== undefined
      ? findFirstMatchingLabel(normalized, BALANCE_LABELS)
      : undefined;
  const hasBalance = balanceResult.balanceIrr !== undefined;
  if (hasBalance) {
    detectedFields.push('برچسب مانده');
  }

  const referenceNumber = extractLabeledReference(normalized, REFERENCE_LABELS);
  const detectedReferenceLabel =
    referenceNumber !== undefined
      ? findFirstMatchingLabel(normalized, REFERENCE_LABELS)
      : undefined;
  const hasReference = referenceNumber !== undefined;
  if (hasReference) {
    detectedFields.push('کد پیگیری');
  }

  const typeResult = detectTransactionType(normalized);
  if (typeResult.type !== undefined) {
    detectedFields.push('نوع تراکنش');
  } else {
    warnings.push('کلمه کلیدی نوع تراکنش (واریز/برداشت/خرید) تشخیص داده نشد.');
  }

  const suggestedCurrency = detectCurrencyHint(
    normalized,
    amountResult.value?.currency ?? 'IRR',
  );
  if (/(ریال|تومان|IRR|IRT)/i.test(normalized)) {
    detectedFields.push(suggestedCurrency === 'IRT' ? 'واحد تومان (IRT)' : 'واحد ریال (IRR)');
  } else {
    warnings.push('واحد پول در متن مشخص نبود؛ ریال (IRR) به‌عنوان پیش‌فرض در نظر گرفته شد.');
  }

  const maskedFromBody =
    extractMaskedFromFullPan(normalized) ?? extractMaskedIdentifierHint(normalized);
  const suggestedLast4 = extractLast4FromHint(maskedFromBody);
  const hasMaskedIdentifier = maskedFromBody !== undefined;
  if (hasMaskedIdentifier) {
    detectedFields.push('شناسه ماسک‌شده حساب/کارت');
  }

  const parsedTimestamp = extractTransactionTimestampIso(normalized);
  const hasTimestamp = parsedTimestamp !== undefined;
  if (hasTimestamp) {
    detectedFields.push('تاریخ و زمان');
  }

  let confidence: ConfidenceLevel = 'LOW';
  if (hasAmount && typeResult.type !== undefined && (hasBalance || hasReference || hasMaskedIdentifier)) {
    confidence = 'HIGH';
  } else if (hasAmount || typeResult.type !== undefined || hasBalance) {
    confidence = 'MEDIUM';
  }

  if (confidence === 'LOW' && warnings.length === 0) {
    warnings.push('قالب پیامک به‌طور کامل شناسایی نشد. می‌توانید برچسب‌ها را دستی وارد کنید یا ادامه دهید.');
  }

  const redactedTemplate = buildRedactedSmsTemplate(rawBody, {
    ...(detectedAmountLabel !== undefined ? { amountLabel: detectedAmountLabel } : {}),
    ...(detectedBalanceLabel !== undefined ? { balanceLabel: detectedBalanceLabel } : {}),
    ...(detectedReferenceLabel !== undefined ? { referenceLabel: detectedReferenceLabel } : {}),
  });

  return {
    redactedTemplate,
    suggestedCurrency,
    hasAmount,
    hasBalance,
    hasReference,
    hasTimestamp,
    hasMaskedIdentifier,
    detectedFields,
    warnings,
    confidence,
    ...(maskedFromBody !== undefined ? { suggestedMaskedIdentifier: maskedFromBody } : {}),
    ...(suggestedLast4 !== undefined ? { suggestedLast4 } : {}),
    ...(typeResult.type !== undefined ? { detectedType: typeResult.type } : {}),
    ...(detectedAmountLabel !== undefined ? { detectedAmountLabel } : {}),
    ...(detectedBalanceLabel !== undefined ? { detectedBalanceLabel } : {}),
    ...(detectedReferenceLabel !== undefined ? { detectedReferenceLabel } : {}),
  };
}

export function buildSmsFormatProfileFromAnalysis(params: {
  readonly analysis: SampleSmsAnalysis;
  readonly amountLabel?: string;
  readonly balanceLabel?: string;
  readonly referenceLabel?: string;
  readonly currencyHint: CurrencyCode;
  readonly incomeKeywords?: readonly string[];
  readonly expenseKeywords?: readonly string[];
  readonly isManuallyMapped: boolean;
  readonly updatedAt: IsoTimestamp;
}): AccountSmsFormatProfile {
  const cleanAmountLabel = params.amountLabel?.trim();
  const cleanBalanceLabel = params.balanceLabel?.trim();
  const cleanRefLabel = params.referenceLabel?.trim();
  const incomeKeywords =
    params.incomeKeywords && params.incomeKeywords.length > 0
      ? params.incomeKeywords
      : [...DEFAULT_INCOME_KEYWORDS];
  const expenseKeywords =
    params.expenseKeywords && params.expenseKeywords.length > 0
      ? params.expenseKeywords
      : [...DEFAULT_EXPENSE_KEYWORDS];

  return {
    redactedTemplate: params.analysis.redactedTemplate,
    currencyHint: params.currencyHint,
    incomeKeywords: incomeKeywords.slice(0, 12),
    expenseKeywords: expenseKeywords.slice(0, 12),
    hasTimestamp: params.analysis.hasTimestamp,
    hasMaskedIdentifier: params.analysis.hasMaskedIdentifier,
    confidence: params.isManuallyMapped ? 'MEDIUM' : params.analysis.confidence,
    isManuallyMapped: params.isManuallyMapped,
    updatedAt: params.updatedAt,
    ...(cleanAmountLabel && cleanAmountLabel.length > 0 ? { amountLabel: cleanAmountLabel } : {}),
    ...(cleanBalanceLabel && cleanBalanceLabel.length > 0
      ? { balanceLabel: cleanBalanceLabel }
      : {}),
    ...(cleanRefLabel && cleanRefLabel.length > 0 ? { referenceLabel: cleanRefLabel } : {}),
  };
}
