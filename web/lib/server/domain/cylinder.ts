import { ArgumentError, InvalidOperationError, isNullOrWhiteSpace } from './errors';
import type { DomainEvent } from './events';
import { newGuid, type Guid } from './ids';
import { now, type Instant } from './instant';
import { LabelToken } from './valueObjects';

export const CYLINDER_STATES = ['Received', 'Ready', 'Delivered', 'Problem'] as const;
export type CylinderState = (typeof CYLINDER_STATES)[number];

export type CylinderProps = {
  cylinderId: Guid;
  sequentialNumber: number;
  labelToken: LabelToken | null;
  state: CylinderState;
  occurrenceNotes: string | null;
  createdAt: Instant;
};

export class Cylinder {
  private _domainEvents: DomainEvent[] = [];

  private constructor(private props: CylinderProps) {}

  static create(sequentialNumber: number, labelToken: LabelToken | null = null): Cylinder {
    const cylinder = new Cylinder({
      cylinderId: newGuid(),
      sequentialNumber,
      labelToken,
      state: 'Received',
      occurrenceNotes: null,
      createdAt: now(),
    });
    cylinder._domainEvents.push({
      type: 'CylinderReceived',
      cylinderId: cylinder.cylinderId,
      labelToken: labelToken?.value ?? null,
    });
    return cylinder;
  }

  static restore(props: CylinderProps): Cylinder {
    return new Cylinder({ ...props });
  }

  get cylinderId(): Guid {
    return this.props.cylinderId;
  }
  get sequentialNumber(): number {
    return this.props.sequentialNumber;
  }
  get labelToken(): LabelToken | null {
    return this.props.labelToken;
  }
  get state(): CylinderState {
    return this.props.state;
  }
  get occurrenceNotes(): string | null {
    return this.props.occurrenceNotes;
  }
  get createdAt(): Instant {
    return this.props.createdAt;
  }
  get domainEvents(): readonly DomainEvent[] {
    return this._domainEvents;
  }

  /** Persistence only: the repository numbers new cylinders (`MAX + 1`) when they are added. */
  assignSequentialNumber(sequentialNumber: number): void {
    this.props.sequentialNumber = sequentialNumber;
  }

  assignLabel(labelToken: LabelToken): void {
    if (this.props.labelToken != null && this.props.labelToken.value === labelToken.value) {
      return;
    }

    this.props.labelToken = labelToken;
    this._domainEvents.push({ type: 'LabelAssigned', cylinderId: this.cylinderId, labelToken: labelToken.value });
  }

  markAsReady(): void {
    if (this.props.state !== 'Received') {
      throw new InvalidOperationError(`Cannot mark cylinder as Ready. Current state: ${this.props.state}`);
    }

    this.props.state = 'Ready';
    this._domainEvents.push({ type: 'CylinderMarkedReady', cylinderId: this.cylinderId });
  }

  markAsDelivered(): void {
    if (this.props.state !== 'Ready' && this.props.state !== 'Problem') {
      throw new InvalidOperationError(`Cannot mark cylinder as Delivered. Current state: ${this.props.state}`);
    }

    this.props.state = 'Delivered';
    this._domainEvents.push({ type: 'CylinderDelivered', cylinderId: this.cylinderId });
  }

  reportProblem(notes: string): void {
    if (isNullOrWhiteSpace(notes)) {
      throw new ArgumentError('Problem notes cannot be empty', 'notes');
    }

    this.props.state = 'Problem';
    this.props.occurrenceNotes = notes;
  }

  receiveForRefill(): void {
    if (this.props.state === 'Ready') {
      throw new InvalidOperationError('Cannot receive cylinder for refill while it is marked as Ready');
    }

    this.props.state = 'Received';
    this.props.occurrenceNotes = null;
    this._domainEvents.push({
      type: 'CylinderReceived',
      cylinderId: this.cylinderId,
      labelToken: this.props.labelToken?.value ?? null,
    });
  }

  markAsReturnedAfterCancellation(): void {
    this.props.state = 'Delivered';
    this.props.occurrenceNotes = null;
  }

  revertToReceived(): void {
    this.props.state = 'Received';
    this.props.occurrenceNotes = null;
  }

  revertToReady(): void {
    this.props.state = 'Ready';
    this.props.occurrenceNotes = null;
  }

  revertToProblem(notes: string | null): void {
    this.props.state = 'Problem';
    this.props.occurrenceNotes = notes;
  }

  clearDomainEvents(): void {
    this._domainEvents = [];
  }
}
