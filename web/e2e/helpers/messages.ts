import pt from '../../messages/pt-PT.json';

export const t = pt;

export function formatMessage(
  template: string,
  params: Record<string, string | number>,
): string {
  return Object.entries(params).reduce(
    (text, [key, value]) => text.replace(new RegExp(`\\{${key}\\}`, 'g'), String(value)),
    template,
  );
}

export function cylinderLabel(sequentialNumber: number): string {
  return `#${String(sequentialNumber).padStart(4, '0')}`;
}