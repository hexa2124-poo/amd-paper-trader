import { Candle, VolumeProfile, VolumeProfileBin } from './types';

/**
 * Fixed Range Volume Profile across [rangeLow, rangeHigh].
 * Distributes each candle's volume proportionally across the price bins it spans.
 * If all candles report 0 volume (common in spot Forex feeds), uses candle range as an activity proxy.
 */
export function computeVolumeProfile(
  candles: Candle[],
  binsCount = 50,
  valueAreaPct = 0.7
): VolumeProfile | null {
  if (candles.length === 0) return null;

  let rangeLow = Infinity;
  let rangeHigh = -Infinity;
  let rawTotalVol = 0;

  for (const c of candles) {
    if (c.low < rangeLow) rangeLow = c.low;
    if (c.high > rangeHigh) rangeHigh = c.high;
    rawTotalVol += Math.max(0, c.volume);
  }

  if (!Number.isFinite(rangeLow) || !Number.isFinite(rangeHigh) || rangeHigh <= rangeLow) {
    const mid = Number.isFinite(rangeLow) ? rangeLow : candles[0]!.close;
    return {
      poc: mid,
      vah: mid,
      val: mid,
      totalVolume: rawTotalVol,
      usedRangeProxy: rawTotalVol === 0,
      bins: [
        {
          index: 0,
          low: mid,
          high: mid,
          mid,
          volume: rawTotalVol || candles.length,
        },
      ],
    };
  }

  const safeBins = Math.max(5, Math.floor(binsCount));
  const binSize = (rangeHigh - rangeLow) / safeBins;
  const usedRangeProxy = rawTotalVol <= 0;

  const bins: VolumeProfileBin[] = Array.from({ length: safeBins }, (_, index) => {
    const low = rangeLow + index * binSize;
    const high = index === safeBins - 1 ? rangeHigh : rangeLow + (index + 1) * binSize;
    return {
      index,
      low,
      high,
      mid: (low + high) / 2,
      volume: 0,
    };
  });

  let totalVolume = 0;
  for (const c of candles) {
    const candleVol = usedRangeProxy ? Math.max(c.high - c.low, binSize * 0.1) : Math.max(0, c.volume);
    if (candleVol <= 0) continue;

    const startIdx = Math.max(
      0,
      Math.min(safeBins - 1, Math.floor((c.low - rangeLow) / binSize))
    );
    const endIdx = Math.max(
      startIdx,
      Math.min(safeBins - 1, Math.floor((c.high - rangeLow) / binSize))
    );

    const spanCount = endIdx - startIdx + 1;
    const perBinVol = candleVol / spanCount;
    for (let idx = startIdx; idx <= endIdx; idx++) {
      bins[idx]!.volume += perBinVol;
    }
    totalVolume += candleVol;
  }

  if (totalVolume <= 0) {
    const mid = (rangeLow + rangeHigh) / 2;
    return {
      poc: mid,
      vah: rangeHigh,
      val: rangeLow,
      totalVolume: 0,
      usedRangeProxy,
      bins,
    };
  }

  let pocIndex = 0;
  let maxVol = -1;
  for (let i = 0; i < bins.length; i++) {
    if (bins[i]!.volume > maxVol) {
      maxVol = bins[i]!.volume;
      pocIndex = i;
    }
  }

  const targetVol = totalVolume * Math.min(0.95, Math.max(0.1, valueAreaPct));
  let cumVol = bins[pocIndex]!.volume;
  let lowIdx = pocIndex;
  let highIdx = pocIndex;

  while (cumVol < targetVol && (lowIdx > 0 || highIdx < bins.length - 1)) {
    const belowVol = lowIdx > 0 ? bins[lowIdx - 1]!.volume : -1;
    const aboveVol = highIdx < bins.length - 1 ? bins[highIdx + 1]!.volume : -1;

    if (aboveVol >= belowVol && highIdx < bins.length - 1) {
      highIdx += 1;
      cumVol += bins[highIdx]!.volume;
    } else if (lowIdx > 0) {
      lowIdx -= 1;
      cumVol += bins[lowIdx]!.volume;
    } else {
      break;
    }
  }

  return {
    poc: bins[pocIndex]!.mid,
    vah: bins[highIdx]!.high,
    val: bins[lowIdx]!.low,
    totalVolume,
    usedRangeProxy,
    bins,
  };
}
