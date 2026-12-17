import { describe, expect, it } from 'vitest';
import { AppSettings } from './appSettings';
import { Cylinder } from './cylinder';
import { roundHalfEven } from './decimal';
import { compareGuids } from './ids';
import { jsonDate, now, parseInstant, toDate } from './instant';
import { LabelToken, PhoneNumber } from './valueObjects';

describe('Instant', () => {
  it('parses ISO and Postgres text into one fixed-width UTC format', () => {
    expect(parseInstant('2026-08-04T10:00:00Z')).toBe('2026-08-04T10:00:00.000000Z');
    expect(parseInstant('2026-08-04 10:00:00.123456+00')).toBe('2026-08-04T10:00:00.123456Z');
    expect(parseInstant('2026-08-04T11:00:00.1234567+01:00')).toBe('2026-08-04T10:00:00.123456Z');
    expect(toDate(parseInstant('2026-08-04T10:00:00.123999Z')).toISOString()).toBe('2026-08-04T10:00:00.123Z');
  });

  it('formats dates the way System.Text.Json writes a DateTime', () => {
    expect(jsonDate(parseInstant('2026-01-01T00:00:00Z'))).toBe('2026-01-01T00:00:00Z');
    expect(jsonDate(parseInstant('2026-01-01T00:00:00.100000Z'))).toBe('2026-01-01T00:00:00.1Z');
    expect(jsonDate(parseInstant('2026-01-01T00:00:00.123450Z'))).toBe('2026-01-01T00:00:00.12345Z');
    expect(jsonDate(parseInstant('2026-01-01T00:00:00.123456Z'))).toBe('2026-01-01T00:00:00.123456Z');
  });

  it('never issues the same instant twice', () => {
    const issued = Array.from({ length: 1000 }, () => now());
    expect(new Set(issued).size).toBe(issued.length);
    expect([...issued].sort()).toEqual(issued);
  });
});

describe('roundHalfEven', () => {
  it('rounds midpoints to even like decimal Math.Round', () => {
    expect(roundHalfEven(2.345, 2)).toBe(2.34);
    expect(roundHalfEven(2.355, 2)).toBe(2.36);
    expect(roundHalfEven(0.5, 0)).toBe(0);
    expect(roundHalfEven(1.5, 0)).toBe(2);
    expect(roundHalfEven(2.3449, 2)).toBe(2.34);
  });
});

describe('compareGuids', () => {
  it('orders like Guid.CompareTo', () => {
    expect(compareGuids('00000000-0000-0000-0000-000000000001', 'FFFFFFFF-0000-0000-0000-000000000000')).toBeLessThan(0);
    expect(compareGuids('abc00000-0000-0000-0000-000000000000', 'ABC00000-0000-0000-0000-000000000000')).toBe(0);
  });
});

describe('value objects', () => {
  it('normalises phone numbers to digits and validates them', () => {
    expect(PhoneNumber.create('+351 914 229 090').value).toBe('351914229090');
    expect(() => PhoneNumber.create(' ')).toThrow("Phone number cannot be empty (Parameter 'phone')");
    expect(() => PhoneNumber.create('12 34')).toThrow("Phone number is too short (Parameter 'phone')");
  });

  it('trims and uppercases label tokens', () => {
    expect(LabelToken.create('  abc-1 ').value).toBe('ABC-1');
    expect(() => LabelToken.create('')).toThrow("Label token cannot be empty (Parameter 'token')");
  });
});

describe('Cylinder', () => {
  it('keeps the .NET transition rules', () => {
    const cylinder = Cylinder.create(1);
    expect(() => cylinder.markAsDelivered()).toThrow('Cannot mark cylinder as Delivered. Current state: Received');
    cylinder.markAsReady();
    expect(() => cylinder.receiveForRefill()).toThrow('Cannot receive cylinder for refill while it is marked as Ready');
    cylinder.reportProblem('fuga');
    expect(cylinder.state).toBe('Problem');
    expect(cylinder.occurrenceNotes).toBe('fuga');
  });
});

describe('AppSettings', () => {
  it('derives the finance figures from the defaults', () => {
    const settings = AppSettings.createDefault();
    expect(settings.fillsPerSourceCylinder).toBe(40);
    expect(settings.gasCostPerFillEur).toBe(2.25);
  });

  it('clamps business finance input', () => {
    const settings = AppSettings.createDefault();
    settings.updateBusinessFinance(0, 1_000_000, 0, 50_000);
    expect(settings.snapshot).toMatchObject({
      refillPriceEur: 0.01,
      sourceCylinderCostEur: 99999,
      sourceCylinderGasKg: 0.1,
      consumerCylinderGasG: 10000,
    });
  });
});
