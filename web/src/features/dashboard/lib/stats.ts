/*
Copyright (C) 2023-2026 QuantumNous

This program is free software: you can redistribute it and/or modify
it under the terms of the GNU Affero General Public License as
published by the Free Software Foundation, either version 3 of the
License, or (at your option) any later version.

This program is distributed in the hope that it will be useful,
but WITHOUT ANY WARRANTY; without even the implied warranty of
MERCHANTABILITY or FITNESS FOR A PARTICULAR PURPOSE. See the
GNU Affero General Public License for more details.

You should have received a copy of the GNU Affero General Public License
along with this program. If not, see <https://www.gnu.org/licenses/>.

For commercial licensing, please contact support@quantumnous.com
*/
import type { QuotaDataItem } from '@/features/dashboard/types'
import dayjs from '@/lib/dayjs'

const TOKENS_PER_TEN_THOUSAND = 10_000
const SECONDS_PER_DAY = 24 * 60 * 60

/**
 * Safe division: handles NaN and Infinity cases
 */
export function safeDivide(
  value: number,
  divisor: number,
  precision: number = 3
): number {
  const result = value / divisor
  if (isNaN(result) || !isFinite(result)) return 0
  const factor = Math.pow(10, precision)
  return Math.round(result * factor) / factor
}

/**
 * Calculate aggregated statistics from quota data
 */
export function calculateDashboardStats(
  data: QuotaDataItem[],
  rangeSeconds?: number
) {
  const dailyTokens = new Map<string, number>()

  const totals = data.reduce(
    (acc, item) => {
      const cacheRead = item.cache_read_tokens ?? 0
      const cacheCreation = item.cache_creation_tokens ?? 0
      const tokenUsed = Number(item.token_used) || 0
      if (item.created_at > 0 && tokenUsed > 0) {
        const dayKey = dayjs.unix(item.created_at).format('YYYY-MM-DD')
        dailyTokens.set(dayKey, (dailyTokens.get(dayKey) ?? 0) + tokenUsed)
      }
      return {
        totalQuota: acc.totalQuota + (Number(item.quota) || 0),
        totalCount: acc.totalCount + (Number(item.count) || 0),
        totalTokens: acc.totalTokens + tokenUsed,
        totalCacheReadTokens:
          acc.totalCacheReadTokens +
          (Number.isFinite(cacheRead) ? Math.max(0, cacheRead) : 0),
        totalCacheCreationTokens:
          acc.totalCacheCreationTokens +
          (Number.isFinite(cacheCreation) ? Math.max(0, cacheCreation) : 0),
      }
    },
    {
      totalQuota: 0,
      totalCount: 0,
      totalTokens: 0,
      totalCacheReadTokens: 0,
      totalCacheCreationTokens: 0,
    }
  )

  const days =
    rangeSeconds != null
      ? Math.max(1, Math.ceil(Math.max(0, rangeSeconds) / SECONDS_PER_DAY))
      : 1

  let peakDayTokens = 0
  for (const tokens of dailyTokens.values()) {
    if (tokens > peakDayTokens) {
      peakDayTokens = tokens
    }
  }

  return {
    ...totals,
    dailyAvgTokensWan: safeDivide(
      totals.totalTokens / TOKENS_PER_TEN_THOUSAND,
      days,
      2
    ),
    peakDayTokensWan: safeDivide(peakDayTokens, TOKENS_PER_TEN_THOUSAND, 2),
    dailyAvgCount: safeDivide(totals.totalCount, days, 1),
  }
}
