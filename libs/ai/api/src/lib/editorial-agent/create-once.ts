const UNIQUE_VIOLATION = 'P2002';
const NOT_FOUND = 'P2025';

const codeOf = (error: unknown) =>
  (error as { code?: string } | null | undefined)?.code;

/** Another request changed the row, or took its place, in the meantime. */
export const lostTheRace = (error: unknown) =>
  [UNIQUE_VIOLATION, NOT_FOUND].includes(codeOf(error) ?? '');

/** Another request may have created it in the meantime. */
export async function createOnce<T>(
  create: () => Promise<T>,
  find: () => Promise<T | null>
): Promise<{ value: T; created: boolean }> {
  try {
    return { value: await create(), created: true };
  } catch (error) {
    const existing =
      codeOf(error) === UNIQUE_VIOLATION ? await find() : null;

    if (!existing) {
      throw error;
    }

    return { value: existing, created: false };
  }
}
