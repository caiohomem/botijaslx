import { ArgumentError, digitsOnly, isNullOrWhiteSpace } from './errors';

export class PhoneNumber {
  private constructor(public readonly value: string) {}

  static create(phone: string): PhoneNumber {
    if (isNullOrWhiteSpace(phone)) {
      throw new ArgumentError('Phone number cannot be empty', 'phone');
    }

    const normalized = digitsOnly(phone);
    if (normalized.length < 9) {
      throw new ArgumentError('Phone number is too short', 'phone');
    }

    return new PhoneNumber(normalized);
  }

  /** Rebuilds a stored value without validation, as EF Core does when loading. */
  static fromStorage(value: string): PhoneNumber {
    return new PhoneNumber(digitsOnly(value));
  }

  equals(other: PhoneNumber | null | undefined): boolean {
    return other != null && other.value === this.value;
  }

  toString(): string {
    return this.value;
  }
}

export class LabelToken {
  private constructor(public readonly value: string) {}

  static create(token: string): LabelToken {
    if (isNullOrWhiteSpace(token)) {
      throw new ArgumentError('Label token cannot be empty', 'token');
    }

    return new LabelToken(token.trim().toUpperCase());
  }

  static fromStorage(value: string): LabelToken {
    return new LabelToken(value);
  }

  equals(other: LabelToken | null | undefined): boolean {
    return other != null && other.value === this.value;
  }

  toString(): string {
    return this.value;
  }
}
