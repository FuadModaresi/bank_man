import { describe, expect, it } from 'vitest';
import { redactSensitiveText } from '../src/redaction';

describe('security redaction', () => {
  it('masks 16-digit card numbers while preserving first 4 and last 4 digits', () => {
    const sample = 'synthetic-log card=6037-9971-0000-1234';
    expect(redactSensitiveText(sample)).toBe('synthetic-log card=6037-****-****-1234');
  });
});
