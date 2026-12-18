import type { Cylinder, CylinderState } from '../../domain/cylinder';
import type { Guid } from '../../domain/ids';

export type CylinderDto = {
  cylinderId: Guid;
  sequentialNumber: number;
  labelToken: string | null;
  state: CylinderState;
};

export function toCylinderDto(cylinder: Cylinder): CylinderDto {
  return {
    cylinderId: cylinder.cylinderId,
    sequentialNumber: cylinder.sequentialNumber,
    labelToken: cylinder.labelToken?.value ?? null,
    state: cylinder.state,
  };
}
