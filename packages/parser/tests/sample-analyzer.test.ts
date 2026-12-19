import { describe, expect, it } from 'vitest';
import {
  analyzeSampleSms,
  buildRedactedSmsTemplate,
  buildSmsFormatProfileFromAnalysis,
} from '../src/normalization/sample-analyzer';

describe('Sample SMS analyzer & redactor', () => {
  it('extracts auto-fill suggestions and scrubs all sensitive numbers/PANs from template', () => {
    const raw =
      'برداشت مبلغ ۵۰۰,۰۰۰ تومان از کارت 6037-9918-1234-5678، مانده: ۱۲,۴۰۰,۰۰۰ تومان، کد پیگیری: 84732199، 1405/09/28 14:22';

    const analysis = analyzeSampleSms(raw);

    expect(analysis.confidence).toBe('HIGH');
    expect(analysis.suggestedCurrency).toBe('IRT');
    expect(analysis.detectedType).toBe('EXPENSE');
    expect(analysis.suggestedMaskedIdentifier).toBe('6037-****-****-5678');
    expect(analysis.suggestedLast4).toBe('5678');
    expect(analysis.detectedAmountLabel).toBe('مبلغ');
    expect(analysis.detectedBalanceLabel).toBe('مانده');
    expect(analysis.detectedReferenceLabel).toBe('کد پیگیری');
    expect(analysis.hasTimestamp).toBe(true);

    // Strictly verify ZERO raw sensitive values survive redaction
    expect(analysis.redactedTemplate).not.toContain('6037');
    expect(analysis.redactedTemplate).not.toContain('9918');
    expect(analysis.redactedTemplate).not.toContain('5678');
    expect(analysis.redactedTemplate).not.toContain('500,000');
    expect(analysis.redactedTemplate).not.toContain('12,400,000');
    expect(analysis.redactedTemplate).not.toContain('84732199');
    expect(analysis.redactedTemplate).not.toContain('1405/09/28');
    expect(analysis.redactedTemplate).not.toContain('14:22');
    expect(analysis.redactedTemplate).toContain('<CARD_MASKED>');
    expect(analysis.redactedTemplate).toContain('<AMOUNT>');
    expect(analysis.redactedTemplate).toContain('<BALANCE>');
    expect(analysis.redactedTemplate).toContain('<REF>');
    expect(analysis.redactedTemplate).toContain('<DATE>');
    expect(analysis.redactedTemplate).toContain('<TIME>');

    const profile = buildSmsFormatProfileFromAnalysis({
      analysis,
      amountLabel: analysis.detectedAmountLabel,
      balanceLabel: analysis.detectedBalanceLabel,
      referenceLabel: analysis.detectedReferenceLabel,
      currencyHint: analysis.suggestedCurrency,
      isManuallyMapped: false,
      updatedAt: '2026-12-19T12:00:00.000Z',
    });

    expect(profile.currencyHint).toBe('IRT');
    expect(profile.confidence).toBe('HIGH');
    expect(profile.redactedTemplate).toBe(analysis.redactedTemplate);
  });

  it('warns gracefully with LOW confidence on unrecognized text so user can continue or map manually', () => {
    const analysis = analyzeSampleSms('سلام پیام آزمایشی بدون الگو بانکی');
    expect(analysis.confidence).toBe('LOW');
    expect(analysis.hasAmount).toBe(false);
    expect(analysis.warnings.length).toBeGreaterThan(0);
    expect(analysis.redactedTemplate.length).toBeGreaterThan(0);
  });

  it('scrubs full Iranian IBANs safely', () => {
    const redacted = buildRedactedSmsTemplate('واریز به IR120170000000123456789012 مبلغ 100000 ریال');
    expect(redacted).not.toContain('123456789012');
    expect(redacted).toContain('<IBAN>');
    expect(redacted).toContain('<AMOUNT>');
  });
});
