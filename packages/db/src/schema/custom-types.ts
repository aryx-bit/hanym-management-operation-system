import { fromDbNumeric, toDbNumeric, type Rupiah } from '@hanyym/domain';
import { customType } from 'drizzle-orm/pg-core';

export const rupiahNumeric = customType<{ data: Rupiah; driverData: string }>({
  dataType() {
    return 'numeric(15, 2)';
  },
  toDriver(value: Rupiah): string {
    return toDbNumeric(value);
  },
  fromDriver(value: string): Rupiah {
    return fromDbNumeric(value);
  },
});

export const citext = customType<{ data: string; driverData: string }>({
  dataType() {
    return 'citext';
  },
});
