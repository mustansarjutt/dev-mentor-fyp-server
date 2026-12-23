export const trim = ({ value }: { value: unknown }) =>
  typeof value === 'string' ? value.trim() : value;

export const trimToUpperCase = ({ value }: { value: unknown }) =>
  typeof value === 'string' ? value.trim().toUpperCase() : value;

export const trimToLowerCase = ({ value }: { value: unknown }) =>
  typeof value === 'string' ? value.trim().toLowerCase() : value;

export const collapseWhitespaceToLowerCase = ({ value }: { value: unknown }) =>
  typeof value === 'string'
    ? value.trim().replace(/\s+/g, ' ').toLowerCase()
    : value;

export const trimToUndefined = ({ value }: { value: unknown }) =>
  typeof value === 'string' ? value.trim() || undefined : value;

export const trimToNull = ({ value }: { value: unknown }) =>
  typeof value === 'string' ? value.trim() || null : value;

export const blankToUndefined = ({ value }: { value: unknown }) =>
  typeof value === 'string' && !value.trim() ? undefined : value;

const trimEach = (values: unknown[]) =>
  values.map((v) => (typeof v === 'string' ? v.trim() : v));

export const toTrimmedArray = ({ value }: { value: unknown }) => {
  if (typeof value === 'string') {
    try {
      const parsed: unknown = JSON.parse(value);
      return Array.isArray(parsed) ? trimEach(parsed) : parsed;
    } catch {
      return value;
    }
  }

  return Array.isArray(value) ? trimEach(value) : value;
};

export const toBoolean = ({
  obj,
  key,
}: {
  obj: Record<string, unknown>;
  key: string;
}) => {
  const value = obj[key];
  if (value === 'true') return true;
  if (value === 'false') return false;
  return value;
};

export const isProvided = (_dto: object, value: unknown) => value !== undefined;
