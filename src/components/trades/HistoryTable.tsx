'use client';

import React from 'react';
import { Download } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { PaperTrade } from '@/lib/paper/types';
import { formatCoinsInr, formatPrice } from '@/lib/utils/money';
import { formatIstTime } from '@/lib/utils/time';

export function exportTradesCsv(trades: PaperTrade[]): string {
  const header = [
    'id',
    'symbol',
    'utcDateKey',
    'direction',
    'openedAt',
    'closedAt',
    'entry',
    'closePrice',
    'quantity',
    'riskCoins',
    'pnlCoins',
    'rMultiple',
    'closeReason',
    'usdInrAtOpen',
    'usdInrAtClose',
  ].join(',');

  const rows = trades.map((t) =>
    [
      t.id,
      t.symbol,
      t.utcDateKey,
      t.direction,
      new Date(t.openedAt).toISOString(),
      t.closedAt ? new Date(t.closedAt).toISOString() : '',
      t.fillEntryPrice,
      t.closePrice ?? '',
      t.quantity,
      t.riskCoins,
      t.totalPnlCoins,
      t.rMultiple,
      t.closeReason ?? '',
      t.usdInrAtOpen,
      t.usdInrAtClose ?? '',
    ].join(',')
  );

  return [header, ...rows].join('\n');
}

export function HistoryTable({ trades }: { trades: PaperTrade[] }) {
  const handleDownloadCsv = () => {
    const csv = exportTradesCsv(trades);
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `amd-paper-trades-${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <Card>
      <CardHeader className="flex flex-row items-center justify-between space-y-0">
        <CardTitle>Trade History ({trades.length})</CardTitle>
        <Button
          variant="outline"
          size="sm"
          disabled={trades.length === 0}
          onClick={handleDownloadCsv}
        >
          <Download className="h-3.5 w-3.5" />
          <span>Export CSV</span>
        </Button>
      </CardHeader>
      <CardContent>
        {trades.length === 0 ? (
          <p className="py-6 text-center text-xs text-muted-foreground">
            No closed trades yet.
          </p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="border-b text-muted-foreground">
                <tr>
                  <th className="py-2 pr-3">Instrument</th>
                  <th className="py-2 pr-3">Dir</th>
                  <th className="py-2 pr-3">Entry → Exit</th>
                  <th className="py-2 pr-3">FX (USD/INR)</th>
                  <th className="py-2 pr-3">Outcome</th>
                  <th className="py-2">Net P&L (₹)</th>
                </tr>
              </thead>
              <tbody className="divide-y">
                {trades.map((t) => (
                  <tr key={t.id}>
                    <td className="py-2.5 pr-3">
                      <p className="font-semibold">{t.symbol}</p>
                      <p className="text-[10px] text-muted-foreground">
                        {t.closedAt ? formatIstTime(t.closedAt, true) : t.utcDateKey}
                      </p>
                    </td>
                    <td className="py-2.5 pr-3">
                      <Badge variant={t.direction === 'LONG' ? 'success' : 'destructive'}>
                        {t.direction}
                      </Badge>
                    </td>
                    <td className="py-2.5 pr-3">
                      {formatPrice(t.fillEntryPrice, 4)} →{' '}
                      {t.closePrice !== null ? formatPrice(t.closePrice, 4) : '—'}
                    </td>
                    <td className="py-2.5 pr-3 text-muted-foreground">
                      ₹{(t.usdInrAtClose ?? t.usdInrAtOpen).toFixed(2)}
                    </td>
                    <td className="py-2.5 pr-3">
                      <Badge variant={t.totalPnlCoins >= 0 ? 'success' : 'destructive'}>
                        {t.closeReason ?? 'CLOSED'}
                      </Badge>
                    </td>
                    <td className="py-2.5 font-bold">
                      <span className={t.totalPnlCoins >= 0 ? 'text-emerald-400' : 'text-rose-400'}>
                        {formatCoinsInr(t.totalPnlCoins, true)} ({t.rMultiple}R)
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </CardContent>
    </Card>
  );
}
