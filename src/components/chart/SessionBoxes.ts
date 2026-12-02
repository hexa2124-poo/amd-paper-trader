import { IChartApi, Time } from 'lightweight-charts';
import { SessionBounds } from '@/lib/strategy/types';

export function drawSessionBoxes(params: {
  ctx: CanvasRenderingContext2D;
  chart: IChartApi;
  bounds: SessionBounds | null;
  height: number;
  width: number;
  isDark: boolean;
}): void {
  const { ctx, chart, bounds, height, width, isDark } = params;
  if (!bounds) return;

  const ts = chart.timeScale();

  const segments: Array<{
    startSec: number;
    endSec: number;
    fill: string;
    label: string;
    labelColor: string;
  }> = [
    {
      startSec: Math.floor(bounds.asiaStartMs / 1000),
      endSec: Math.floor(bounds.asiaEndMs / 1000),
      fill: isDark ? 'rgba(99, 102, 241, 0.08)' : 'rgba(99, 102, 241, 0.10)',
      label: 'ASIA (A)',
      labelColor: isDark ? 'rgba(165, 180, 252, 0.75)' : 'rgba(67, 56, 202, 0.85)',
    },
    {
      startSec: Math.floor(bounds.londonStartMs / 1000),
      endSec: Math.floor(bounds.londonEndMs / 1000),
      fill: isDark ? 'rgba(245, 158, 11, 0.07)' : 'rgba(245, 158, 11, 0.09)',
      label: 'LONDON (M)',
      labelColor: isDark ? 'rgba(252, 211, 77, 0.75)' : 'rgba(180, 83, 9, 0.85)',
    },
    {
      startSec: Math.floor(bounds.nyStartMs / 1000),
      endSec: Math.floor(bounds.nyEndMs / 1000),
      fill: isDark ? 'rgba(16, 185, 129, 0.07)' : 'rgba(16, 185, 129, 0.09)',
      label: 'NY (D)',
      labelColor: isDark ? 'rgba(110, 231, 183, 0.75)' : 'rgba(4, 120, 87, 0.85)',
    },
  ];

  for (const seg of segments) {
    const x1Raw = ts.timeToCoordinate(seg.startSec as Time);
    const x2Raw = ts.timeToCoordinate(seg.endSec as Time);
    if (x1Raw === null && x2Raw === null) continue;

    const x1 = x1Raw ?? 0;
    const x2 = x2Raw ?? width;
    const boxLeft = Math.max(0, Math.min(x1, x2));
    const boxRight = Math.min(width, Math.max(x1, x2));
    const boxWidth = boxRight - boxLeft;
    if (boxWidth <= 2) continue;

    ctx.fillStyle = seg.fill;
    ctx.fillRect(boxLeft, 0, boxWidth, height);

    ctx.fillStyle = seg.labelColor;
    ctx.font = '600 10px ui-sans-serif, system-ui, sans-serif';
    ctx.fillText(seg.label, boxLeft + 6, 16);
  }
}

