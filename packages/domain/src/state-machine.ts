import { ConflictError, ValidationError } from './errors.js';

export type SlotStatus = 'OPEN' | 'CLAIMED' | 'COMPLETED' | 'CANCELLED';
export type SpStatus =
  | 'PENDING_SP'
  | 'READY_DISPATCH'
  | 'ACTIVE'
  | 'PAID_OFF'
  | 'PARTIAL_MINREF'
  | 'CN_CANCELLED'
  | 'GAJADI'
  | 'WRITTEN_OFF';
export type ClosingStatus = 'OPEN' | 'REVIEW' | 'LOCKED';
export type PayrollStatus = 'DRAFT' | 'LOCKED' | 'DEFISIT';
export type KasbonStatus = 'DRAFT' | 'APPROVED' | 'POSTED' | 'REJECTED';

export type TransitionMap<S extends string> = Record<S, readonly S[]>;

export const DEMO_SLOT_TRANSITIONS: TransitionMap<SlotStatus> = {
  OPEN: ['CLAIMED', 'CANCELLED'],
  CLAIMED: ['OPEN', 'COMPLETED', 'CANCELLED'],
  COMPLETED: [],
  CANCELLED: [],
};

export const SP_TRANSITIONS: TransitionMap<SpStatus> = {
  PENDING_SP: ['READY_DISPATCH', 'GAJADI'],
  READY_DISPATCH: ['ACTIVE', 'GAJADI'],
  ACTIVE: ['PAID_OFF', 'PARTIAL_MINREF', 'CN_CANCELLED', 'WRITTEN_OFF'],
  PARTIAL_MINREF: ['PAID_OFF', 'CN_CANCELLED'],
  PAID_OFF: [],
  CN_CANCELLED: [],
  GAJADI: [],
  WRITTEN_OFF: [],
};

export const CLOSING_TRANSITIONS: TransitionMap<ClosingStatus> = {
  OPEN: ['REVIEW'],
  REVIEW: ['OPEN', 'LOCKED'],
  LOCKED: [],
};

export const PAYROLL_TRANSITIONS: TransitionMap<PayrollStatus> = {
  DRAFT: ['LOCKED', 'DEFISIT'],
  LOCKED: ['DEFISIT'],
  DEFISIT: [],
};

export const KASBON_TRANSITIONS: TransitionMap<KasbonStatus> = {
  DRAFT: ['APPROVED', 'REJECTED'],
  APPROVED: ['POSTED'],
  POSTED: [],
  REJECTED: [],
};

export function assertTransition<S extends string>(
  map: TransitionMap<S>,
  from: S,
  to: S,
): void {
  const allowed = map[from];
  if (!allowed) {
    throw new ConflictError('INVALID_TRANSITION', `Status asal tidak dikenal: ${from}`, { from, to });
  }
  if (allowed.length === 0) {
    throw new ConflictError('TERMINAL_STATE', `Status terminal ${from} tidak dapat diubah ke ${to}`, { from, to });
  }
  if (!allowed.includes(to)) {
    if (from === 'OPEN' && to === 'LOCKED') {
      throw new ConflictError('REVIEW_REQUIRED', 'Periode closing harus melalui REVIEW sebelum LOCKED', { from, to });
    }
    throw new ConflictError('INVALID_TRANSITION', `Transisi ${from} -> ${to} tidak diizinkan`, { from, to });
  }
}

const CANCEL_WINDOW_MS = 2 * 60 * 60 * 1000;

export function canCancelSlotClaim(now: Date, demoStartTime: Date): boolean {
  return now.getTime() <= demoStartTime.getTime() - CANCEL_WINDOW_MS;
}

export function assertDemonstratorCancelWindow(now: Date, demoStartTime: Date): void {
  if (!canCancelSlotClaim(now, demoStartTime)) {
    throw new ValidationError(
      'CANCEL_WINDOW_CLOSED',
      'Pembatalan klaim oleh Demonstrator maksimal 2 jam sebelum jadwal demo dimulai',
    );
  }
}
