'use client';

import { cn } from '@hanyym/ui';
import { Badge } from '@hanyym/ui';
import React from 'react';

const STATUS_VARIANT: Record<string, 'default' | 'success' | 'warning' | 'danger' | 'blue' | 'green' | 'purple'> = {
  'Pending Delivery': 'warning',
  'In Transit': 'warning',
  Active: 'blue',
  Overdue: 'danger',
  'Paid Off': 'success',
  'Written Off': 'danger',
  'Void on Delivery': 'default',
  'Returned Good': 'default',
  'Returned Damaged': 'danger',
  Defaulted: 'danger',
  Completed: 'success',
  Claimed: 'blue',
  Open: 'default',
  Cancelled: 'default',
  Locked: 'danger',
  'In Review': 'warning',
  Paid: 'success',
  Upcoming: 'default',
} as const;

/**
 * Badge status bahasa Inggris tanpa underscore.
 * Warna sesuai semantik status Hanym.
 */
export function OfficeBadge({ status, className }: { status: string; className?: string }) {
  const variant = STATUS_VARIANT[status] ?? 'default';
  return (
    <Badge
      variant={variant}
      className={cn('whitespace-nowrap text-[11px] font-semibold leading-none', className)}
    >
      {status}
    </Badge>
  );
}
