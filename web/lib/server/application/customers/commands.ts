import { Customer, type CustomerPhoneType } from '../../domain/customer';
import { sameGuid, type Guid } from '../../domain/ids';
import type { CustomerRepository, RefillOrderRepository } from '../../domain/repositories';
import { PhoneNumber } from '../../domain/valueObjects';
import { failure, success, type Result } from '../result';
import {
  argumentMessage,
  parseCustomerPhoneType,
  toCustomerDto,
  validatePhoneDigits,
  type CustomerDto,
} from './customerDto';

export async function createCustomer(
  command: { name: string; phone: string; phoneType: string },
  customers: CustomerRepository,
): Promise<Result<CustomerDto>> {
  try {
    const phoneType = parseCustomerPhoneType(command.phoneType);
    if (phoneType == null) {
      return failure('Invalid phone type');
    }

    const phone = PhoneNumber.create(command.phone);
    const digitsError = validatePhoneDigits(phone, phoneType);
    if (digitsError) {
      return failure(digitsError);
    }

    if ((await customers.findByPhone(phone)) != null) {
      return failure('Customer with this phone already exists');
    }

    const customer = Customer.create(command.name, phone, phoneType);
    await customers.add(customer);
    await customers.saveChanges();
    return success(toCustomerDto(customer));
  } catch (error) {
    const message = argumentMessage(error);
    if (message) {
      return failure(message);
    }
    throw error;
  }
}

export async function updateCustomerName(
  command: { customerId: Guid; newName: string },
  customers: CustomerRepository,
): Promise<Result<CustomerDto>> {
  try {
    if (command.newName.trim() === '') {
      return failure('Customer name cannot be empty');
    }

    const customer = await customers.findById(command.customerId);
    if (customer == null) {
      return failure('Cliente não encontrado');
    }

    customer.updateName(command.newName.trim());
    await customers.update(customer);
    await customers.saveChanges();
    return success(toCustomerDto(customer));
  } catch (error) {
    const message = argumentMessage(error);
    if (message) {
      return failure(message);
    }
    throw error;
  }
}

export async function updateCustomerPhone(
  command: { customerId: Guid; phone: string; phoneType: string },
  customers: CustomerRepository,
): Promise<Result<CustomerDto>> {
  try {
    const phoneType: CustomerPhoneType | null = parseCustomerPhoneType(command.phoneType);
    if (phoneType == null) {
      return failure('Invalid phone type');
    }

    const customer = await customers.findById(command.customerId);
    if (customer == null) {
      return failure('Cliente não encontrado');
    }

    const phone = PhoneNumber.create(command.phone);
    const digitsError = validatePhoneDigits(phone, phoneType);
    if (digitsError) {
      return failure(digitsError);
    }

    const existing = await customers.findByPhone(phone);
    if (existing != null && !sameGuid(existing.customerId, command.customerId)) {
      return failure('Customer with this phone already exists');
    }

    customer.updatePhone(phone, phoneType);
    await customers.update(customer);
    await customers.saveChanges();
    return success(toCustomerDto(customer));
  } catch (error) {
    const message = argumentMessage(error);
    if (message) {
      return failure(message);
    }
    throw error;
  }
}

/** Refuses when the customer has any order; a customer without orders has no cylinders. */
export async function deleteCustomer(
  customerId: Guid,
  deps: { customers: CustomerRepository; orders: RefillOrderRepository },
): Promise<Result> {
  const customer = await deps.customers.findById(customerId);
  if (customer == null) {
    return failure('Cliente não encontrado');
  }

  const orders = await deps.orders.findAllByCustomer(customerId);
  if (orders.length > 0) {
    return failure('Não é possível eliminar clientes com histórico de pedidos');
  }

  await deps.customers.delete(customer);
  await deps.customers.saveChanges();
  return success();
}

export async function searchCustomers(query: string | null, customers: CustomerRepository): Promise<CustomerDto[]> {
  const found = await customers.search(query);
  return found.map(toCustomerDto);
}
