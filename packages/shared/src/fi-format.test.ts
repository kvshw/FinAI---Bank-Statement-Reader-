import { describe, it, expect } from 'vitest';
import { normalizeAmountFi, dateFromDdmm, parsePeriod } from './fi-format';

describe('normalizeAmountFi', () => {
  it('should parse simple amount', () => {
    expect(normalizeAmountFi('20,00')).toBe(20.0);
    expect(normalizeAmountFi('123,45')).toBe(123.45);
  });

  it('should parse amount with spaces', () => {
    expect(normalizeAmountFi('1 234,56')).toBe(1234.56);
    expect(normalizeAmountFi('10 000,00')).toBe(10000.0);
  });

  it('should parse amount with NBSP', () => {
    expect(normalizeAmountFi('1\u00A0234,56')).toBe(1234.56);
  });

  it('should handle positive sign', () => {
    expect(normalizeAmountFi('20,00+')).toBe(20.0);
    expect(normalizeAmountFi('1 234,56+')).toBe(1234.56);
  });

  it('should handle negative sign', () => {
    expect(normalizeAmountFi('20,00-')).toBe(-20.0);
    expect(normalizeAmountFi('1 234,56-')).toBe(-1234.56);
  });

  it('should throw on invalid format', () => {
    expect(() => normalizeAmountFi('invalid')).toThrow();
    expect(() => normalizeAmountFi('')).toThrow();
  });
});

describe('dateFromDdmm', () => {
  it('should convert compact date to ISO', () => {
    expect(dateFromDdmm('0306', 2023)).toBe('2023-06-03');
    expect(dateFromDdmm('1501', 2023)).toBe('2023-01-15');
    expect(dateFromDdmm('3112', 2023)).toBe('2023-12-31');
  });

  it('should throw on invalid format', () => {
    expect(() => dateFromDdmm('306', 2023)).toThrow();
    expect(() => dateFromDdmm('03060', 2023)).toThrow();
  });

  it('should throw on invalid date values', () => {
    expect(() => dateFromDdmm('3201', 2023)).toThrow(); // day > 31
    expect(() => dateFromDdmm('0013', 2023)).toThrow(); // month > 12
  });
});

describe('parsePeriod', () => {
  it('should parse period string', () => {
    const result = parsePeriod('1.6.2023 - 30.6.2023');
    expect(result).toEqual({
      start: '2023-06-01',
      end: '2023-06-30',
    });
  });

  it('should parse period with single digit days', () => {
    const result = parsePeriod('5.1.2023 - 15.1.2023');
    expect(result).toEqual({
      start: '2023-01-05',
      end: '2023-01-15',
    });
  });

  it('should handle extra whitespace', () => {
    const result = parsePeriod('1.6.2023   -   30.6.2023');
    expect(result).toEqual({
      start: '2023-06-01',
      end: '2023-06-30',
    });
  });

  it('should return null for invalid format', () => {
    expect(parsePeriod('invalid')).toBeNull();
    expect(parsePeriod('1.6.2023')).toBeNull();
  });
});

