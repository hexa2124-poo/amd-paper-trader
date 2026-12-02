'use client';

import React from 'react';
import { TrendingDown, TrendingUp } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { PaperTrade } from '@/lib/paper/types';
import { formatCoinsInr, formatPrice } from '@/lib/utils/money';
import { formatIstTime } from '@/lib/utils/time';

export function PositionsTable({
  trades,
  onClose,
}: {
  trades: PaperTrade[];
  onClose: (trade: PaperTrade) => void;
}) {
  return (
    <Card>
      <CardHeader>
        <CardTitle>Open Positions ({trades.length})</CardTitle>
      </CardHeader>
      <CardContent>
        {trades.length === 0 ? (
          <p className="py-6 text-center text-xs text-muted-foreground">
            No open paper positions. Valid setups on the Dashboard or Replay will appear here.
          </p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="border-b text-muted-foreground">
                <tr>
                  <th className="py-2 pr-3">Instrument</th>
                  <th className="py-2 pr-3">Side</th>
                  <th className="py-2 pr-3">Qty</th>
                  <th className="py-2 pr-3">Entry</th>
                  <th className="py-2 pr-3">SL / TP2</th>
                  <th className="py-2 pr-3">Live P&L (₹)</th>
                  <th className="py-2">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y">
                {trades.map((t) => (
                  <tr key={t.id}>
                    <td className="py-2.5 pr-3">
                      <p className="font-semibold">{t.symbol}</p>
                      <p className="text-[10px] text-muted-foreground">
                        {formatIstTime(t.openedAt, true)}
                      </p>
                    </td>
                    <td className="py-2.5 pr-3">
                      <Badge variant={t.direction === 'LONG' ? 'success' : 'destructive'}>
                        {t.direction === 'LONG' ? (
                          <TrendingUp className="h-3 w-3" />
                        ) : (
                          <TrendingDown className="h-3 w-3" />
                        )}
                        {t.direction}
                      </Badge>
                    </td>
                    <td className="py-2.5 pr-3">{t.remainingQuantity}</td>
                    <td className="py-2.5 pr-3">{formatPrice(t.fillEntryPrice, 4)}</td>
                    <td className="py-2.5 pr-3">
                      <span className="text-rose-400">{formatPrice(t.stopLoss, 4)}</span>
                      {' / '}
                      <span className="text-emerald-400">{formatPrice(t.tp2, 4)}</span>
                    </td>
                    <td className="py-2.5 pr-3 font-bold">
                      <span className={t.totalPnlCoins >= 0 ? 'text-emerald-400' : 'text-rose-400'}>
                        {formatCoinsInr(t.totalPnlCoins, true)} ({t.rMultiple}R)
                      </span>
                    </td>
                    <td className="py-2.5">
                      <Button variant="outline" size="sm" onClick={() => onClose(t)}>
                        Close
                      </Button>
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

