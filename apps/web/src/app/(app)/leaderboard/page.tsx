'use client';

import React, { useMemo, useState } from 'react';
import { useHanymStore } from '@/store/hanym-store';
import type { TopPairLeaderboardEntry } from '@/types/hanym';
import { fmtRp } from '@/lib/api-client';
import { Badge, Button, Card, CardContent } from '@hanyym/ui';
import { Maximize, Minimize, Users } from 'lucide-react';

const PODIUM_COLORS: Record<number, string> = {
  1: 'bg-amber-50/90 border-amber-300 text-amber-900',
  2: 'bg-paper/80 border-line-strong text-ink',
  3: 'bg-rose-50/80 border-rose-200 text-rose-900',
};

const PODIUM_ICONS: Record<number, string> = {
  1: '🥇',
  2: '🥈',
  3: '🥉',
};

function PairCard({
  entry,
  isPodium,
  rank,
  expanded,
}: {
  entry: TopPairLeaderboardEntry;
  isPodium?: boolean;
  rank?: number;
  expanded?: boolean;
}) {
  const podiumStyle = isPodium ? PODIUM_COLORS[rank ?? 0] ?? '' : 'bg-white border-line';
  return (
    <Card className={`border shadow-card ${podiumStyle}`}>
      <CardContent className="p-4 sm:p-5 space-y-3">
        <div className="flex flex-wrap items-start justify-between gap-2">
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-2">
              {isPodium && (
                <span className="text-lg leading-none" aria-hidden="true">
                  {PODIUM_ICONS[rank ?? 0]}
                </span>
              )}
              <span className="font-bold text-ink truncate">{entry.pairCode}</span>
              <Badge variant="blue" className="shrink-0">
                #{entry.rank}
              </Badge>
            </div>
            <div className="flex items-center gap-1.5 text-xs text-ink-muted mt-1 min-w-0">
              <Users className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
              <span className="truncate">
                {entry.boxerName} + {entry.demonstratorName}
              </span>
            </div>
          </div>
          <div className="text-left sm:text-right shrink-0">
            <div className="text-sm font-mono font-bold text-emerald-800 tabular">
              {fmtRp(entry.netValue)}
            </div>
            <div className="text-[11px] font-medium text-ink-muted">Value Bersih</div>
          </div>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-center border-t border-line/80 pt-3">
          <div className="rounded-lg bg-white/70 px-2 py-1.5">
            <div className="text-[11px] font-medium text-ink-muted">Unit Terjual</div>
            <div className="text-xs font-mono font-bold text-ink tabular">
              {entry.totalUnitsSold}
            </div>
          </div>
          <div className="rounded-lg bg-white/70 px-2 py-1.5">
            <div className="text-[11px] font-medium text-ink-muted">Aktif</div>
            <div className="text-xs font-mono font-bold text-emerald-800 tabular">
              {entry.activeOrderCount}
            </div>
          </div>
          <div className="rounded-lg bg-white/70 px-2 py-1.5">
            <div className="text-[11px] font-medium text-ink-muted">Lunas</div>
            <div className="text-xs font-mono font-bold text-emerald-800 tabular">
              {entry.paidOffOrderCount}
            </div>
          </div>
          <div className="rounded-lg bg-white/70 px-2 py-1.5">
            <div className="text-[11px] font-medium text-ink-muted">Koleksi</div>
            <div className="text-xs font-mono font-bold text-ink tabular">
              {entry.collectionRatePercent}%
            </div>
          </div>
        </div>

        {expanded && (
          <div className="space-y-2 border-t border-line/80 pt-3 text-xs">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-ink-muted">Value Kotor</span>
              <span className="font-mono font-semibold text-ink tabular">
                {fmtRp(entry.grossValue)}
              </span>
            </div>
            <div className="w-full h-2 rounded-full bg-paper-deep overflow-hidden">
              <div
                className="h-full bg-bottle-hijau rounded-full"
                style={{ width: `${Math.min(100, Math.max(0, entry.collectionRatePercent))}%` }}
              />
            </div>
          </div>
        )}

        <div className="text-xs text-ink-muted flex flex-wrap items-center justify-between gap-1">
          <span>{entry.warehouseName}</span>
          <span className="font-medium text-ink tabular">
            Insentif est./partner: {fmtRp(entry.estimatedPartnerIncentive)}
          </span>
        </div>
      </CardContent>
    </Card>
  );
}

export default function LeaderboardPage() {
  const { getTopPairsLeaderboard, warehouses } = useHanymStore();

  const [selectedWarehouseFilter, setSelectedWarehouseFilter] = useState<string>('ALL');
  const [displayMode, setDisplayMode] = useState(false);

  const entries = useMemo(
    () =>
      getTopPairsLeaderboard({
        warehouseId: selectedWarehouseFilter === 'ALL' ? undefined : selectedWarehouseFilter,
      }),
    [getTopPairsLeaderboard, selectedWarehouseFilter],
  );

  const top3 = entries.slice(0, 3);
  const rest = entries.slice(3);

  return (
    <div className="min-h-[calc(100vh-72px)] space-y-5 fade-in">
      <div className="flex flex-col lg:flex-row lg:items-end lg:justify-between gap-3">
        <div className="min-w-0">
          <h1 className="text-heading">Top Pair Leaderboard</h1>
          <p className="mt-1 text-xs sm:text-sm text-ink-muted">
            Peringkat pasangan Boxer + Demonstrator berdasarkan Value Bersih &amp; unit terjual.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 w-full lg:w-auto">
          <div className="flex items-center gap-2 flex-1 min-w-[160px] sm:flex-none">
            <label className="text-label shrink-0" htmlFor="leaderboard-warehouse">
              Gudang
            </label>
            <select
              id="leaderboard-warehouse"
              value={selectedWarehouseFilter}
              onChange={(e) => {
                setSelectedWarehouseFilter(e.target.value);
              }}
              className="field min-h-[44px] flex-1 sm:w-auto text-xs font-semibold"
            >
              <option value="ALL">Semua Gudang</option>
              {warehouses.map((w) => (
                <option key={w.id} value={w.id}>
                  {w.code} · {w.city}
                </option>
              ))}
            </select>
          </div>
          <Button
            type="button"
            variant={displayMode ? 'primary' : 'secondary'}
            size="sm"
            aria-pressed={displayMode}
            onClick={() => setDisplayMode((prev) => !prev)}
            className="min-h-[44px] w-full sm:w-auto"
          >
            {displayMode ? (
              <>
                <Minimize className="h-4 w-4 shrink-0" aria-hidden="true" />
                <span>Tampilan Ringkas</span>
              </>
            ) : (
              <>
                <Maximize className="h-4 w-4 shrink-0" aria-hidden="true" />
                <span>Tampilan Penuh</span>
              </>
            )}
          </Button>
        </div>
      </div>

      {entries.length === 0 ? (
        <div className="rounded-2xl border border-line bg-paper/50 p-6 text-center">
          <p className="text-sm font-medium text-ink-muted">
            Belum ada data pasangan untuk peringkat.
          </p>
        </div>
      ) : (
        <>
          {/* Podium */}
          {top3.length > 0 && (
            <section aria-label="Podium peringkat teratas">
              <div
                className={
                  displayMode
                    ? 'grid grid-cols-1 lg:grid-cols-3 gap-4'
                    : 'grid grid-cols-1 md:grid-cols-3 gap-4'
                }
              >
                {top3.map((entry, i) => (
                  <PairCard
                    key={entry.pairId}
                    entry={entry}
                    isPodium
                    rank={i + 1}
                    expanded={displayMode}
                  />
                ))}
              </div>
            </section>
          )}

          {/* Daftar pasangan */}
          <section className="border-t border-line pt-4 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="font-display text-base font-semibold text-ink tracking-tight">
                Daftar Pasangan
              </h2>
              <span className="text-xs font-medium text-ink-muted">
                {entries.length} pasangan · diurutkan menurun Value Bersih
              </span>
            </div>
            {rest.length === 0 ? (
              <div className="rounded-2xl border border-line bg-paper/50 p-4 text-center">
                <p className="text-xs font-medium text-ink-muted">
                  Seluruh pasangan ({entries.length}) sudah ditampilkan pada podium di atas.
                </p>
              </div>
            ) : (
              <div className="space-y-3">
                {rest.map((entry) => (
                  <PairCard key={entry.pairId} entry={entry} expanded={displayMode} />
                ))}
              </div>
            )}
          </section>
        </>
      )}
    </div>
  );
}
