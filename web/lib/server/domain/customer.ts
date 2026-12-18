import type { DomainEvent } from './events';
import { newGuid, type Guid } from './ids';
import { now, type Instant } from './instant';
import type { PhoneNumber } from './valueObjects';

export const CUSTOMER_PHONE_TYPES = ['PT', 'International'] as const;
export type CustomerPhoneType = (typeof CUSTOMER_PHONE_TYPES)[number];

export type CustomerProps = {
  customerId: Guid;
  name: string;
  phone: PhoneNumber;
  phoneType: CustomerPhoneType;
  createdAt: Instant;
};

export class Customer {
  private _domainEvents: DomainEvent[] = [];

  private constructor(private props: CustomerProps) {}

  static create(name: string, phone: PhoneNumber, phoneType: CustomerPhoneType): Customer {
    const customer = new Customer({ customerId: newGuid(), name, phone, phoneType, createdAt: now() });
    customer._domainEvents.push({
      type: 'CustomerCreated',
      customerId: customer.customerId,
      name,
      phone: phone.value,
    });
    return customer;
  }

  static restore(props: CustomerProps): Customer {
    return new Customer({ ...props });
  }

  get customerId(): Guid {
    return this.props.customerId;
  }
  get name(): string {
    return this.props.name;
  }
  get phone(): PhoneNumber {
    return this.props.phone;
  }
  get phoneType(): CustomerPhoneType {
    return this.props.phoneType;
  }
  get createdAt(): Instant {
    return this.props.createdAt;
  }
  get domainEvents(): readonly DomainEvent[] {
    return this._domainEvents;
  }

  updatePhone(newPhone: PhoneNumber, phoneType: CustomerPhoneType): void {
    this.props.phone = newPhone;
    this.props.phoneType = phoneType;
  }

  updateName(newName: string): void {
    this.props.name = newName;
  }

  clearDomainEvents(): void {
    this._domainEvents = [];
  }
}
