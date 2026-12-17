import React from 'react';
import { cn } from './utils.js';

export function Card({
  className,
  children,
}: {
  className?: string;
  children: React.ReactNode;
}) {
  return (
    <div
      className={cn(
        'rounded-2xl border border-line bg-white shadow-sm transition-shadow duration-200 hover:shadow-md',
        className,
      )}
    >
      {children}
    </div>
  );
}

export function CardHeader({
  className,
  children,
}: {
  className?: string;
  children: React.ReactNode;
}) {
  return (
    <div className={cn('border-b border-line/80 px-4 py-3.5 sm:px-5 sm:py-4', className)}>
      {children}
    </div>
  );
}

export function CardTitle({
  className,
  children,
}: {
  className?: string;
  children: React.ReactNode;
}) {
  return (
    <h3 className={cn('font-display text-base font-semibold tracking-tight text-ink', className)}>
      {children}
    </h3>
  );
}

export function CardContent({
  className,
  children,
}: {
  className?: string;
  children: React.ReactNode;
}) {
  return <div className={cn('p-4 sm:p-5', className)}>{children}</div>;
}

type BadgeVariant = 'default' | 'success' | 'warning' | 'danger' | 'purple' | 'blue' | 'green';

const BADGE_STYLES: Record<BadgeVariant, string> = {
  default: 'bg-paper-deep text-ink-soft border-line-strong/80',
  success: 'bg-emerald-50 text-emerald-800 border-emerald-200',
  warning: 'bg-amber-50 text-amber-900 border-amber-200',
  danger: 'bg-rose-50 text-rose-800 border-rose-200',
  purple: 'bg-purple-50 text-purple-800 border-purple-200',
  blue: 'bg-sky-50 text-sky-800 border-sky-200',
  green: 'bg-teal-50 text-teal-800 border-teal-200',
};

export function Badge({
  variant = 'default',
  className,
  children,
}: {
  variant?: BadgeVariant;
  className?: string;
  children: React.ReactNode;
}) {
  return (
    <span
      className={cn(
        'inline-flex items-center rounded-lg border px-2 py-0.5 text-[11px] font-semibold leading-4',
        BADGE_STYLES[variant],
        className,
      )}
    >
      {children}
    </span>
  );
}

type ButtonVariant = 'primary' | 'secondary' | 'outline' | 'danger' | 'ghost';

const BUTTON_STYLES: Record<ButtonVariant, string> = {
  primary:
    'bg-ink text-white border-ink hover:bg-ink-soft hover:border-ink-soft focus-visible:ring-bottle-hijau/40 disabled:bg-ink-muted disabled:border-ink-muted disabled:text-paper',
  secondary:
    'border-line-strong bg-white text-ink hover:border-ink-muted hover:bg-paper focus-visible:ring-bottle-hijau/30',
  outline:
    'border-line-strong bg-transparent text-ink hover:border-ink-muted hover:bg-paper focus-visible:ring-bottle-hijau/30',
  danger: 'bg-rose-600 text-white border-rose-600 hover:bg-rose-700 focus-visible:ring-rose-600/30',
  ghost: 'border-transparent text-ink-muted hover:bg-paper-deep hover:text-ink focus-visible:ring-bottle-hijau/30',
};

export function Button({
  variant = 'primary',
  size = 'md',
  leftIcon,
  className,
  children,
  ...props
}: React.ButtonHTMLAttributes<HTMLButtonElement> & {
  variant?: ButtonVariant;
  size?: 'sm' | 'md';
  leftIcon?: React.ReactNode;
}) {
  return (
    <button
      {...props}
      className={cn(
        'inline-flex items-center justify-center gap-2 rounded-xl border font-semibold transition-all duration-150 focus-visible:ring-2 focus-visible:outline-none focus-visible:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-60 shadow-sm hover:shadow active:scale-[0.98]',
        size === 'sm' ? 'min-h-[38px] px-3 py-1.5 text-xs' : 'min-h-[44px] px-4 py-2.5 text-sm',
        BUTTON_STYLES[variant],
        className,
      )}
    >
      {leftIcon}
      {children}
    </button>
  );
}
