import { IPriceLine, ISeriesApi, LineStyle } from 'lightweight-charts';
import { PaperTrade } from '@/lib/paper/types';
import { StrategyEvaluation } from '@/lib/strategy/types';

export function syncLevelLines(params: {
  series: ISeriesApi<'Candlestick'>;
  existingLines: IPriceLine[];
  evaluation: StrategyEvaluation | null;
  openTrade: PaperTrade | null;
}): IPriceLine[] {
  const { series, existingLines, evaluation, openTrade } = params;

  for (const line of existingLines) {
    try {
      series.removePriceLine(line);
    } catch {
      // ignore if series disposed
    }
  }

  const created: IPriceLine[] = [];
  if (!evaluation) return created;

  const { asiaRange, volumeProfile, levels } = evaluation;

  if (asiaRange) {
    created.push(
      series.createPriceLine({
        price: asiaRange.high,
        color: '#818cf8',
        lineWidth: 1,
        lineStyle: LineStyle.Dashed,
        axisLabelVisible: true,
        title: 'Asia H',
      }),
      series.createPriceLine({
        price: asiaRange.low,
        color: '#818cf8',
        lineWidth: 1,
        lineStyle: LineStyle.Dashed,
        axisLabelVisible: true,
        title: 'Asia L',
      })
    );
  }

  if (volumeProfile) {
    created.push(
      series.createPriceLine({
        price: volumeProfile.poc,
        color: '#f59e0b',
        lineWidth: 2,
        lineStyle: LineStyle.Solid,
        axisLabelVisible: true,
        title: 'POC',
      }),
      series.createPriceLine({
        price: volumeProfile.vah,
        color: '#64748b',
        lineWidth: 1,
        lineStyle: LineStyle.Dotted,
        axisLabelVisible: false,
        title: 'VAH',
      }),
      series.createPriceLine({
        price: volumeProfile.val,
        color: '#64748b',
        lineWidth: 1,
        lineStyle: LineStyle.Dotted,
        axisLabelVisible: false,
        title: 'VAL',
      })
    );
  }

  const activeEntry = openTrade?.fillEntryPrice ?? levels?.entry;
  const activeSl = openTrade?.stopLoss ?? levels?.stopLoss;
  const activeTp1 = openTrade?.tp1 ?? levels?.tp1;
  const activeTp2 = openTrade?.tp2 ?? levels?.tp2;

  if (activeEntry !== undefined && activeSl !== undefined && activeTp1 !== undefined && activeTp2 !== undefined) {
    created.push(
      series.createPriceLine({
        price: activeEntry,
        color: '#38bdf8',
        lineWidth: 2,
        lineStyle: LineStyle.Solid,
        axisLabelVisible: true,
        title: openTrade
          ? `Entry (${openTrade.totalPnlCoins >= 0 ? '+' : ''}₹${openTrade.totalPnlCoins.toFixed(0)})`
          : 'Entry',
      }),
      series.createPriceLine({
        price: activeSl,
        color: '#f43f5e',
        lineWidth: 2,
        lineStyle: LineStyle.Solid,
        axisLabelVisible: true,
        title: openTrade?.slMovedToBreakeven ? 'SL (BE)' : 'SL',
      }),
      series.createPriceLine({
        price: activeTp1,
        color: '#34d399',
        lineWidth: 1,
        lineStyle: LineStyle.Dashed,
        axisLabelVisible: true,
        title: 'TP1',
      }),
      series.createPriceLine({
        price: activeTp2,
        color: '#10b981',
        lineWidth: 2,
        lineStyle: LineStyle.Solid,
        axisLabelVisible: true,
        title: 'TP2',
      })
    );
  }

  return created;
}

