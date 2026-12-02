import { IChartApi, ISeriesApi, Time } from 'lightweight-charts';
import { PaperTrade } from '@/lib/paper/types';
import { StrategyEvaluation } from '@/lib/strategy/types';

export function drawTradeZonesAndProfile(params: {
  ctx: CanvasRenderingContext2D;
  chart: IChartApi;
  series: ISeriesApi<'Candlestick'>;
  evaluation: StrategyEvaluation | null;
  openTrade: PaperTrade | null;
  width: number;
}): void {
  const { ctx, chart, series, evaluation, openTrade, width } = params;
  if (!evaluation) return;

  const ts = chart.timeScale();

  // 1. Draw Fixed Range Volume Profile horizontal bars inside Asia session
  if (evaluation.volumeProfile && evaluation.asiaRange) {
    const xStartRaw = ts.timeToCoordinate(
      Math.floor(evaluation.sessionBounds.asiaStartMs / 1000) as Time
    );
    const xEndRaw = ts.timeToCoordinate(
      Math.floor(evaluation.sessionBounds.asiaEndMs / 1000) as Time
    );
    const xStart = xStartRaw ?? 0;
    const xEnd = xEndRaw ?? Math.min(width, xStart + 140);
    const maxBarWidth = Math.max(24, Math.min(110, (xEnd - xStart) * 0.45));

    let maxBinVol = 0;
    for (const b of evaluation.volumeProfile.bins) {
      if (b.volume > maxBinVol) maxBinVol = b.volume;
    }

    if (maxBinVol > 0 && xEnd > 0 && xStart < width) {
      for (const b of evaluation.volumeProfile.bins) {
        if (b.volume <= 0) continue;
        const yTop = series.priceToCoordinate(b.high);
        const yBot = series.priceToCoordinate(b.low);
        if (yTop === null || yBot === null) continue;

        const barH = Math.max(1, Math.abs(yBot - yTop) - 0.5);
        const barW = (b.volume / maxBinVol) * maxBarWidth;
        const isPoc = Math.abs(b.mid - evaluation.volumeProfile.poc) < 1e-8;
        ctx.fillStyle = isPoc ? 'rgba(245, 158, 11, 0.55)' : 'rgba(129, 140, 248, 0.25)';
        ctx.fillRect(Math.max(0, xStart), Math.min(yTop, yBot), barW, barH);
      }
    }
  }

  // 2. Draw Risk (red) and Reward (green) boxes like the AMD video
  const entry = openTrade?.fillEntryPrice ?? evaluation.levels?.entry;
  const sl = openTrade?.stopLoss ?? evaluation.levels?.stopLoss;
  const tp2 = openTrade?.tp2 ?? evaluation.levels?.tp2;
  const startMs =
    openTrade?.openedAt ??
    evaluation.entrySignal?.entryTime ??
    evaluation.sessionBounds.nyEntryStartMs;
  const endMs = evaluation.sessionBounds.nyEndMs;

  if (entry === undefined || sl === undefined || tp2 === undefined) return;

  const yEntry = series.priceToCoordinate(entry);
  const ySl = series.priceToCoordinate(sl);
  const yTp = series.priceToCoordinate(tp2);
  if (yEntry === null || ySl === null || yTp === null) return;

  const xLeftRaw = ts.timeToCoordinate(Math.floor(startMs / 1000) as Time);
  const xRightRaw = ts.timeToCoordinate(Math.floor(endMs / 1000) as Time);
  const xLeft = Math.max(0, xLeftRaw ?? width * 0.55);
  const xRight = Math.min(width, Math.max(xLeft + 50, xRightRaw ?? width - 16));
  const boxW = xRight - xLeft;
  if (boxW <= 4) return;

  // Risk zone (red)
  ctx.fillStyle = 'rgba(244, 63, 94, 0.18)';
  ctx.fillRect(xLeft, Math.min(yEntry, ySl), boxW, Math.abs(ySl - yEntry));

  // Reward zone (green)
  ctx.fillStyle = 'rgba(16, 185, 129, 0.18)';
  ctx.fillRect(xLeft, Math.min(yEntry, yTp), boxW, Math.abs(yTp - yEntry));
}

