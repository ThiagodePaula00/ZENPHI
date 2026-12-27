/**
 * TypeORM 1.x returns `[rows, affected]` for UPDATE/DELETE ... RETURNING on
 * Postgres, while INSERT ... RETURNING returns the rows array directly.
 * Normalizes both shapes to the returned rows.
 */
export function returningRows<T>(result: T[] | [T[], number]): T[] {
  return Array.isArray(result[0]) ? (result[0] as T[]) : (result as T[]);
}
