import type { Customer, CustomerPhoneType } from '../../domain/customer';
import { ArgumentError } from '../../domain/errors';
import { PhoneNumber } from '../../domain/valueObjects';

export type CustomerDto = {
  customerId: string;
  name: string;
  phone: string;
  phoneType: CustomerPhoneType;
};

export function toCustomerDto(customer: Customer): CustomerDto {
  return {
    customerId: customer.customerId,
    name: customer.name,
    phone: customer.phone.value,
    phoneType: customer.phoneType,
  };
}

/** `CustomerPhoneTypeParser.TryParse`: "pt" or "international", any case. */
export function parseCustomerPhoneType(value: string | null | undefined): CustomerPhoneType | null {
  if (value != null && value.toLowerCase() === 'pt') {
    return 'PT';
  }
  if (value != null && value.toLowerCase() === 'international') {
    return 'International';
  }
  return null;
}

export function validatePhoneDigits(phone: PhoneNumber, phoneType: CustomerPhoneType): string | null {
  if (phoneType === 'PT' && phone.value.length !== 9) {
    return 'PT phone number must have exactly 9 digits';
  }
  if (phoneType === 'International' && phone.value.length > 14) {
    return 'International phone number must have at most 14 digits';
  }
  return null;
}

export function argumentMessage(error: unknown): string | null {
  return error instanceof ArgumentError ? error.message : null;
}
