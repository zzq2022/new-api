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
import { describe, expect, test, vi } from 'vitest'

import {
  buildDefaultDashboardFilters,
  normalizeDashboardFilters,
  resolveDashboardTimeRange,
} from '@/features/dashboard/lib/filters'
import { calculateDashboardStats } from '@/features/dashboard/lib/stats'
import type {
  GroupQuotaDataItem,
  KeyQuotaDataItem,
  QuotaDataItem,
} from '@/features/dashboard/types'
import { formatDate, type TimeGranularity } from '@/lib/time'

import {
  buildModelUsageSummaryRows,
  processChartData,
  processGroupChartData,
  processKeyChartData,
  processUserChartData,
  resolveApiKeyDisplayName,
} from '../charts'

const cases: Array<{
  granularity: TimeGranularity
  start: string
  interval: number
  labels: string[]
}> = [
    {
      granularity: 'hour',
      start: '2025-12-31T20:00:00',
      interval: 3600,
      labels: [
        '12-31 20:00',
        '12-31 21:00',
        '12-31 22:00',
        '12-31 23:00',
        '01-01 00:00',
        '01-01 01:00',
        '01-01 02:00',
        '01-01 03:00',
      ],
    },
    {
      granularity: 'day',
      start: '2025-12-27T12:00:00',
      interval: 86400,
      labels: [
        '12-27',
        '12-28',
        '12-29',
        '12-30',
        '12-31',
        '01-01',
        '01-02',
        '01-03',
      ],
    },
    {
      granularity: 'week',
      start: '2025-11-29T12:00:00',
      interval: 604800,
      labels: [
        '11-29 - 12-05',
        '12-06 - 12-12',
        '12-13 - 12-19',
        '12-20 - 12-26',
        '12-27 - 01-02',
        '01-03 - 01-09',
        '01-10 - 01-16',
        '01-17 - 01-23',
      ],
    },
  ]

function unorderedUsage(start: string, interval: number): QuotaDataItem[] {
  const first = new Date(start).getTime() / 1000
  const rows = Array.from({ length: 8 }, (_, i) => ({
    created_at: first + i * interval,
    model_name: 'model-a',
    username: 'alice',
    quota: (i + 1) * 500000,
    token_used: (i + 1) * 100,
    count: i + 1,
  }))
  // Same hour, or a second hourly record within the same day/week label.
  const duplicate = {
    ...rows[0],
    created_at: first + (interval === 3600 ? 0 : 3600),
    quota: 5000000,
    token_used: 1000,
    count: 10,
  }
  return [
    rows[7],
    rows[2],
    duplicate,
    rows[5],
    rows[0],
    rows[6],
    rows[1],
    rows[4],
    rows[3],
  ]
}

describe.each(cases)('dashboard $granularity chart chronology', (scenario) => {
  test('orders model buckets across New Year while aggregating repeated labels', () => {
    const data = unorderedUsage(scenario.start, scenario.interval)
    const original = structuredClone(data)
    const result = processChartData(data, scenario.granularity)

    for (const key of ['spec_line', 'spec_area', 'spec_model_line'] as const) {
      const values: Array<{ Time: string; rawTokens: number; Count: number }> =
        result[key].data[0].values
      expect(values.map((row) => row.Time)).toEqual(scenario.labels)
      expect(
        values.map((row) =>
          key === 'spec_model_line' ? row.Count : row.rawTokens / 100
        )
      ).toEqual([11, 2, 3, 4, 5, 6, 7, 8])
    }
    expect(data).toEqual(original)
  })

  test('orders user buckets across New Year while aggregating repeated labels', () => {
    const data = unorderedUsage(scenario.start, scenario.interval)
    const original = structuredClone(data)
    const result = processUserChartData(data, scenario.granularity)
    const values: Array<{ Time: string; rawQuota: number }> =
      result.spec_user_trend.data[0].values

    expect(values.map((row) => row.Time)).toEqual(scenario.labels)
    expect(values.map((row) => row.rawQuota / 500000)).toEqual([
      11, 2, 3, 4, 5, 6, 7, 8,
    ])
    expect(data).toEqual(original)
  })

  test('keeps the existing seven padded model buckets in chronological order', () => {
    const data = [unorderedUsage(scenario.start, scenario.interval)[0]]
    const result = processChartData(data, scenario.granularity)

    for (const key of ['spec_line', 'spec_area', 'spec_model_line'] as const) {
      const values: Array<{ Time: string; rawTokens: number; Count: number }> =
        result[key].data[0].values
      expect(values.map((row) => row.Time)).toEqual(scenario.labels.slice(1))
      expect(
        values.map((row) =>
          key === 'spec_model_line' ? row.Count : row.rawTokens / 100
        )
      ).toEqual([0, 0, 0, 0, 0, 0, 8])
    }
  })

  test('orders API key buckets across New Year while aggregating repeated labels', () => {
    const data: KeyQuotaDataItem[] = unorderedUsage(
      scenario.start,
      scenario.interval
    ).map((row) => ({
      token_id: 11,
      apikey_name: 'Primary Key',
      token_name: 'primary',
      created_at: row.created_at,
      count: row.count,
      token_used: (row.count ?? 0) * 100,
      quota: row.quota,
    }))
    const original = structuredClone(data)
    const result = processKeyChartData(data, scenario.granularity)
    const values: Array<{ Time: string; KeyName: string; Value: number }> =
      result.spec_key_trend.data[0].values

    expect(values.map((row) => row.Time)).toEqual(scenario.labels)
    expect(values.map((row) => row.Value)).toEqual([
      1100, 200, 300, 400, 500, 600, 700, 800,
    ])
    expect(data).toEqual(original)
  })
})

describe('API key analytics chart aggregation', () => {
  test('aggregates call counts, tokens, and quota by apikey_name with summary rows and metric sorting', () => {
    const rows: KeyQuotaDataItem[] = [
      {
        token_id: 1,
        apikey_name: 'Prod Gateway',
        token_name: 'prod-1',
        created_at: 1700000000,
        count: 6,
        token_used: 1200,
        quota: 100,
      },
      {
        token_id: 2,
        apikey_name: 'Prod Gateway',
        token_name: 'prod-2',
        created_at: 1700003600,
        count: 4,
        token_used: 800,
        quota: 50,
      },
      {
        token_id: 3,
        apikey_name: '',
        token_name: 'fallback-token',
        created_at: 1700000000,
        count: 7,
        token_used: 9500,
        quota: 80,
      },
      {
        token_id: 4,
        created_at: 1700000000,
        count: 2,
        token_used: 300,
        quota: 20,
      },
      {
        token_id: 0,
        created_at: 1700000000,
        count: 1,
        token_used: 100,
        quota: 10,
      },
    ]

    expect(
      resolveApiKeyDisplayName(rows[3], {
        deletedKeyLabel: (id) => `Deleted (${id})`,
        unknownLabel: 'Unknown',
      })
    ).toBe('Deleted (4)')
    expect(
      resolveApiKeyDisplayName(rows[4], {
        deletedKeyLabel: (id) => `Deleted (${id})`,
        unknownLabel: 'Unknown',
      })
    ).toBe('Unknown')

    const resolvers = {
      deletedKeyLabel: (id: number) => `Deleted (${id})`,
      unknownLabel: 'Unknown',
    }
    const byRequests = processKeyChartData(
      rows,
      'hour',
      undefined,
      2,
      resolvers,
      'requests'
    )

    expect(byRequests.spec_key_trend.title).toEqual({
      visible: true,
      text: 'User Key Call Count Trend',
      subtext: 'Total: 17',
    })
    expect(byRequests.spec_key_trend.data[0].values).toEqual([
      { Time: '11-14 22:00', KeyName: 'Prod Gateway', Value: 6 },
      { Time: '11-14 22:00', KeyName: 'fallback-token', Value: 7 },
      { Time: '11-14 23:00', KeyName: 'Prod Gateway', Value: 4 },
      { Time: '11-14 23:00', KeyName: 'fallback-token', Value: 0 },
    ])
    expect(byRequests.summaryRows).toHaveLength(4)
    expect(byRequests.summaryRows[0].date).toBe(formatDate(1700000000))
    expect(byRequests.totals).toEqual({
      count: 20,
      tokenUsed: 11900,
      quota: 260,
    })

    const byTokens = processKeyChartData(
      rows,
      'hour',
      undefined,
      2,
      resolvers,
      'tokens'
    )
    expect(byTokens.spec_key_trend.title).toEqual({
      visible: true,
      text: 'User Key Token Trend',
      subtext: 'Total: 11,500',
    })
    expect(byTokens.summaryRows[0].keyName).toBe('fallback-token')
  })

  test('groups summary rows per date and key sorted newest date first', () => {
    const dayTwoTs = 1700000000
    const dayOneTs = dayTwoTs - 86400
    const rows: KeyQuotaDataItem[] = [
      {
        token_id: 1,
        apikey_name: 'Alpha Key',
        token_name: 'alpha-1',
        created_at: dayOneTs,
        count: 5,
        token_used: 500,
        quota: 50,
      },
      {
        token_id: 2,
        apikey_name: 'Beta Key',
        token_name: 'beta-1',
        created_at: dayOneTs + 3600,
        count: 10,
        token_used: 1000,
        quota: 100,
      },
      {
        token_id: 1,
        apikey_name: 'Alpha Key',
        token_name: 'alpha-1',
        created_at: dayTwoTs,
        count: 2,
        token_used: 200,
        quota: 20,
      },
    ]

    const result = processKeyChartData(rows, 'day', undefined, 10, undefined, 'requests')

    expect(result.summaryRows).toEqual([
      {
        date: formatDate(dayTwoTs),
        keyName: 'Alpha Key',
        count: 2,
        tokenUsed: 200,
        quota: 20,
      },
      {
        date: formatDate(dayOneTs),
        keyName: 'Beta Key',
        count: 10,
        tokenUsed: 1000,
        quota: 100,
      },
      {
        date: formatDate(dayOneTs),
        keyName: 'Alpha Key',
        count: 5,
        tokenUsed: 500,
        quota: 50,
      },
    ])
    expect(result.totals).toEqual({ count: 17, tokenUsed: 1700, quota: 170 })
  })

  test('returns empty trend and summary rows when key data is empty', () => {
    const result = processKeyChartData([], 'day')
    expect(result.spec_key_trend.data[0].values).toEqual([])
    expect(result.summaryRows).toEqual([])
    expect(result.totals).toEqual({ count: 0, tokenUsed: 0, quota: 0 })
    expect(result.spec_key_trend.title.subtext).toBe('No data available')
  })
})

describe('shared dashboard time range filters', () => {
  test('resolves Today, Last 7 Days, and Last 30 Days as strict inclusive calendar days', () => {
    const filters = buildDefaultDashboardFilters()
    expect(filters).toEqual({
      selected_range: 30,
      start_timestamp: undefined,
      end_timestamp: undefined,
      time_granularity: 'day',
      username: '',
    })

    vi.useFakeTimers()
    try {
      vi.setSystemTime(new Date(2027, 0, 1, 7, 53, 0))

      const today = resolveDashboardTimeRange({
        ...filters,
        selected_range: 1,
      })
      expect(today).toEqual({
        start_timestamp: Math.floor(
          new Date(2027, 0, 1, 0, 0, 0, 0).getTime() / 1000
        ),
        end_timestamp: Math.floor(
          new Date(2027, 0, 1, 23, 59, 59, 999).getTime() / 1000
        ),
        invalidRange: false,
      })

      const last7 = resolveDashboardTimeRange({
        ...filters,
        selected_range: 7,
      })
      expect(last7).toEqual({
        start_timestamp: Math.floor(
          new Date(2026, 11, 26, 0, 0, 0, 0).getTime() / 1000
        ),
        end_timestamp: Math.floor(
          new Date(2027, 0, 1, 23, 59, 59, 999).getTime() / 1000
        ),
        invalidRange: false,
      })

      const last30 = resolveDashboardTimeRange(filters)
      expect(last30).toEqual({
        start_timestamp: Math.floor(
          new Date(2026, 11, 3, 0, 0, 0, 0).getTime() / 1000
        ),
        end_timestamp: Math.floor(
          new Date(2027, 0, 1, 23, 59, 59, 999).getTime() / 1000
        ),
        invalidRange: false,
      })

      // Advances automatically on the next calendar day without freezing timestamps
      vi.setSystemTime(new Date(2027, 0, 2, 8, 0, 0))
      const nextDay = resolveDashboardTimeRange(filters)
      expect(nextDay.end_timestamp - last30.end_timestamp).toBe(86400)
    } finally {
      vi.useRealTimers()
    }
  })

  test('normalizes custom range without stripping null selected_range and flags reversed bounds', () => {
    const start = new Date('2026-12-04T10:00:00Z')
    const end = new Date('2026-12-03T10:00:00Z')
    const normalized = normalizeDashboardFilters({
      selected_range: null,
      start_timestamp: start,
      end_timestamp: end,
      time_granularity: 'hour',
      username: '  zzq02 ',
    })
    expect(normalized).toEqual({
      selected_range: null,
      start_timestamp: start,
      end_timestamp: end,
      time_granularity: 'hour',
      username: 'zzq02',
    })
    expect(resolveDashboardTimeRange(normalized).invalidRange).toBe(true)
  })
})

describe('calculateDashboardStats', () => {
  test('computes daily avg tokens (10K), peak daily tokens (10K), and daily avg requests', () => {
    const day1 = Math.floor(new Date('2026-12-10T02:00:00Z').getTime() / 1000)
    const day2 = Math.floor(new Date('2026-12-11T04:00:00Z').getTime() / 1000)
    const rows: QuotaDataItem[] = [
      { created_at: day1, count: 10, token_used: 15_000, quota: 100 },
      { created_at: day1 + 3600, count: 5, token_used: 25_000, quota: 200 },
      { created_at: day2, count: 9, token_used: 20_000, quota: 150 },
    ]

    // 2-day window: total tokens = 60,000 (6.0 * 10K) -> daily avg = 3.0; peak day = 40,000 (4.0 * 10K); daily avg count = 12
    const stats = calculateDashboardStats(rows, 2 * 24 * 60 * 60)
    expect(stats.totalCount).toBe(24)
    expect(stats.totalTokens).toBe(60_000)
    expect(stats.dailyAvgTokensWan).toBe(3)
    expect(stats.peakDayTokensWan).toBe(4)
    expect(stats.dailyAvgCount).toBe(12)
  })
})

describe('group analytics and model usage summary', () => {
  test('aggregates group summary, shares, daily rows, and ungrouped fallback', () => {
    const day1 = Math.floor(new Date('2026-12-10T02:00:00Z').getTime() / 1000)
    const day2 = Math.floor(new Date('2026-12-11T04:00:00Z').getTime() / 1000)
    const rows: GroupQuotaDataItem[] = [
      { use_group: 'vip', created_at: day1, count: 4, token_used: 4000 },
      { use_group: 'vip', created_at: day2, count: 2, token_used: 2000 },
      { use_group: '', created_at: day2, count: 4, token_used: 4000 },
    ]

    const result = processGroupChartData(rows, 'day', undefined, 10, 'Ungrouped', 'tokens')
    expect(result.totals).toEqual({ count: 10, tokenUsed: 10000 })
    expect(result.summaryRows).toEqual([
      {
        groupName: 'vip',
        count: 6,
        tokenUsed: 6000,
        tokenShare: 60,
        countShare: 60,
        avgTokensPerRequest: 1000,
      },
      {
        groupName: 'Ungrouped',
        count: 4,
        tokenUsed: 4000,
        tokenShare: 40,
        countShare: 40,
        avgTokensPerRequest: 1000,
      },
    ])
    expect(result.dailyRows).toHaveLength(3)
    expect(result.spec_group_proportion.data[0].values).toHaveLength(2)
  })

  test('builds sorted model usage summary rows with token share and avg tokens', () => {
    const rows: QuotaDataItem[] = [
      { created_at: 3600, model_name: 'ds_32b', count: 2, token_used: 1000 },
      {
        created_at: 7200,
        model_name: 'deepseek_v4_flash',
        count: 3,
        token_used: 3000,
      },
    ]

    const summary = buildModelUsageSummaryRows(rows)
    expect(summary).toEqual([
      {
        modelName: 'deepseek_v4_flash',
        count: 3,
        tokenUsed: 3000,
        tokenShare: 75,
        avgTokensPerRequest: 1000,
      },
      {
        modelName: 'ds_32b',
        count: 2,
        tokenUsed: 1000,
        tokenShare: 25,
        avgTokensPerRequest: 500,
      },
    ])
  })
})
