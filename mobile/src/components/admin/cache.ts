// Tiny in-memory hand-off between list and detail screens (the admin API has list endpoints only for some entities).
import type { AdminProduct, CustomerRow } from './types';

export const productCache = new Map<string, AdminProduct>();
export const customerCache = new Map<string, CustomerRow>();
