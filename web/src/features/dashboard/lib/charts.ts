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
import { dataScheme as vchartDefaultDataScheme } from '@visactor/vchart/esm/theme/color-scheme/builtin/default'

import { MAX_CHART_TREND_POINTS } from '@/features/dashboard/constants'
import type {
  GroupDailyUsageRow,
  GroupQuotaDataItem,
  GroupUsageSummaryRow,
  KeyAnalyticsMetric,
  KeyQuotaDataItem,
  KeyUsageSummaryRow,
  ModelUsageSummaryRow,
  ProcessedChartData,
  ProcessedGroupChartData,
  ProcessedKeyChartData,
  ProcessedUserChartData,
  QuotaDataItem,
} from '@/features/dashboard/types'
import { getCurrencyDisplay } from '@/lib/currency'
import {
  formatChartTime,
  formatDate,
  type TimeGranularity,
} from '@/lib/time'

type TFunction = (key: string) => string
type TooltipLineItem = {
  key: string
  value: string | number
  datum?: Record<string, unknown>
  hasShape?: boolean
  shapeType?: string
  shapeFill?: string
  shapeStroke?: string
  shapeSize?: number
}

export function getDashboardChartColors(domainLength: number): string[] {
  const scheme =
    vchartDefaultDataScheme.find(
      (item) => !item.maxDomainLength || domainLength <= item.maxDomainLength
    ) ?? vchartDefaultDataScheme.at(-1)

  return (scheme?.scheme ?? []).filter(
    (color): color is string => typeof color === 'string'
  )
}

function renderQuotaCompat(rawQuota: number, digits = 4): string {
  const { config, meta } = getCurrencyDisplay()
  if (meta.kind === 'tokens') return rawQuota.toLocaleString()
  const usd = rawQuota / config.quotaPerUnit
  const rate = 'exchangeRate' in meta ? meta.exchangeRate : 1
  const symbol = 'symbol' in meta ? meta.symbol : '$'
  const value = usd * rate
  const fixed = value.toFixed(digits)
  if (Number.parseFloat(fixed) === 0 && rawQuota > 0 && value > 0) {
    return symbol + Math.pow(10, -digits).toFixed(digits)
  }
  return symbol + fixed
}

/**
 * Process and aggregate chart data
 */
export function processChartData(
  data: QuotaDataItem[],
  timeGranularity: TimeGranularity = 'day',
  t?: TFunction,
  chartCornerRadius?: number
): ProcessedChartData {
  const tt: TFunction = t ?? ((x) => x)
  const otherLabel = tt('Other')

  const formatInt = (value: number) =>
    Intl.NumberFormat(undefined, { maximumFractionDigits: 0 }).format(value)
  const formatTokenValue = (value: number) => formatInt(value)

  const MAX_TOOLTIP_MODELS = 15
  const isOtherTooltipKey = (key: string) =>
    key === 'Other' || key === otherLabel

  const makeTooltipDimensionUpdateContent = (options?: {
    collapseOverflow?: boolean
  }) => {
    const collapseOverflow = options?.collapseOverflow ?? true

    return (array: TooltipLineItem[]) => {
      const modelItems = array.filter((item) => !isOtherTooltipKey(item.key))
      const otherItems = array.filter((item) => isOtherTooltipKey(item.key))
      modelItems.sort((a, b) => (Number(b.value) || 0) - (Number(a.value) || 0))
      array = [...modelItems, ...otherItems]

      let sum = 0
      for (let i = 0; i < array.length; i++) {
        const v = Number(array[i].value) || 0
        if (
          array[i].datum &&
          (array[i].datum as Record<string, unknown>)?.TimeSum
        ) {
          sum =
            Number((array[i].datum as Record<string, unknown>)?.TimeSum) || sum
        }
        array[i].value = formatTokenValue(v)
      }

      if (collapseOverflow && array.length > MAX_TOOLTIP_MODELS) {
        const visible = modelItems.slice(0, MAX_TOOLTIP_MODELS)
        const otherSum = [
          ...modelItems.slice(MAX_TOOLTIP_MODELS),
          ...otherItems,
        ].reduce((sum, item) => {
          const raw = item.datum
            ? Number((item.datum as Record<string, unknown>)?.rawTokens) || 0
            : 0
          return sum + raw
        }, 0)
        array = [
          ...visible,
          {
            key: otherLabel,
            value: formatTokenValue(otherSum),
            hasShape: true,
            shapeType: 'square',
            shapeFill: otherTooltipColor,
            shapeStroke: otherTooltipColor,
            shapeSize: 8,
          },
        ]
      }

      array.unshift({
        key: tt('Total:'),
        value: formatTokenValue(sum),
      })
      return array
    }
  }

  if (!data || data.length === 0) {
    return {
      spec_pie: {
        type: 'pie',
        data: [{ id: 'id0', values: [] }],
        outerRadius: 0.8,
        innerRadius: 0.5,
        padAngle: 0.6,
        valueField: 'value',
        categoryField: 'type',
        title: {
          visible: true,
          text: tt('Call Count Distribution'),
          subtext: tt('No data available'),
        },
        legends: { visible: false },
        label: { visible: false },
        tooltip: {
          mark: {
            content: [],
          },
        },
      },
      spec_line: {
        type: 'bar',
        data: [{ id: 'barData', values: [] }],
        xField: 'Time',
        yField: 'Usage',
        seriesField: 'Model',
        stack: true,
        legends: { visible: true, selectMode: 'single' },
      },
      spec_area: {
        type: 'area',
        data: [{ id: 'areaData', values: [] }],
        xField: 'Time',
        yField: 'Usage',
        seriesField: 'Model',
        stack: true,
        legends: { visible: true, selectMode: 'single' },
      },
      spec_model_line: {
        type: 'area',
        data: [{ id: 'lineData', values: [] }],
        xField: 'Time',
        yField: 'Count',
        seriesField: 'Model',
        legends: { visible: true, selectMode: 'single' },
        title: {
          visible: true,
          text: tt('Call Count Trend'),
          subtext: tt('API requests per model over time'),
        },
      },
      spec_rank_bar: {
        type: 'bar',
        data: [{ id: 'rankData', values: [] }],
        xField: 'Model',
        yField: 'Count',
        seriesField: 'Model',
        legends: { visible: true, selectMode: 'single' },
        title: {
          visible: true,
          text: tt('Call Count Ranking'),
        },
      },
      totalTokensDisplay: formatInt(0),
      totalCountDisplay: formatInt(0),
    }
  }

  // Aggregate all metrics by time and model
  const timeModelMap = new Map<
    string,
    Map<string, { quota: number; count: number; tokens: number }>
  >()
  const modelTotalsMap = new Map<
    string,
    { quota: number; count: number; tokens: number }
  >()
  const timeTimestamps = new Map<string, number>()

  data.forEach((item) => {
    const timestamp = Number(item.created_at)
    const timeKey = formatChartTime(timestamp, timeGranularity)
    timeTimestamps.set(
      timeKey,
      Math.min(timeTimestamps.get(timeKey) ?? timestamp, timestamp)
    )
    const model = item.model_name || 'Unknown'
    const quota = Number(item.quota) || 0
    const count = Number(item.count) || 0
    const tokens = Number(item.token_used) || 0

    // Aggregate by time and model
    let modelMap = timeModelMap.get(timeKey)
    if (!modelMap) {
      modelMap = new Map()
      timeModelMap.set(timeKey, modelMap)
    }
    const existing = modelMap.get(model) || { quota: 0, count: 0, tokens: 0 }
    modelMap.set(model, {
      quota: existing.quota + quota,
      count: existing.count + count,
      tokens: existing.tokens + tokens,
    })

    // Calculate totals
    const totalExisting = modelTotalsMap.get(model) || {
      quota: 0,
      count: 0,
      tokens: 0,
    }
    modelTotalsMap.set(model, {
      quota: totalExisting.quota + quota,
      count: totalExisting.count + count,
      tokens: totalExisting.tokens + tokens,
    })
  })

  const allModels = [...modelTotalsMap.keys()]
  const sortedTimes = [...timeTimestamps]
    .sort((a, b) => a[1] - b[1])
    .map(([time]) => time)
  const sortedModels = [...allModels].sort()
  const modelColorDomain = [...new Set([...sortedModels, otherLabel])]
  const modelColorRange = getDashboardChartColors(modelColorDomain.length)
  const otherColor = modelColorRange[modelColorDomain.indexOf(otherLabel)]
  const otherTooltipColor =
    typeof otherColor === 'string' ? otherColor : '#FF8A00'
  const modelColor = {
    type: 'ordinal',
    domain: modelColorDomain,
    range: modelColorRange,
  }

  // Pad time points if too few (default 7 points)
  const MAX_TREND_POINTS = MAX_CHART_TREND_POINTS
  const fillTimePoints = (times: string[]) => {
    if (times.length >= MAX_TREND_POINTS) return times
    const lastTime = Math.max(
      ...data.map((item) => Number(item.created_at) || 0)
    )
    let intervalSec = 3600
    if (timeGranularity === 'week') {
      intervalSec = 604800
    } else if (timeGranularity === 'day') {
      intervalSec = 86400
    }
    const padded = Array.from({ length: MAX_TREND_POINTS }, (_, i) =>
      formatChartTime(
        lastTime - (MAX_TREND_POINTS - 1 - i) * intervalSec,
        timeGranularity
      )
    )
    return padded
  }
  const chartTimes = fillTimePoints(sortedTimes)

  const totalTimes = [...modelTotalsMap.values()].reduce(
    (sum, x) => sum + (Number(x.count) || 0),
    0
  )
  const totalTokensRaw = [...modelTotalsMap.values()].reduce(
    (sum, x) => sum + (Number(x.tokens) || 0),
    0
  )

  // Pie chart (model call count proportion)
  const pieValues = [...modelTotalsMap.entries()]
    .map(([model, stats]) => ({
      type: model,
      value: Number(stats.count) || 0,
    }))
    .sort((a, b) => b.value - a.value)

  // Stacked bar: model token distribution
  const lineValues: Array<{
    Time: string
    Model: string
    rawTokens: number
    Usage: number
    TimeSum: number
  }> = []

  chartTimes.forEach((time) => {
    let timeData = sortedModels.map((model) => {
      const stats = timeModelMap.get(time)?.get(model)
      const rawTokens = Number(stats?.tokens) || 0
      return {
        Time: time,
        Model: model,
        rawTokens,
        Usage: rawTokens,
        TimeSum: 0,
      }
    })

    const timeSum = timeData.reduce((sum, item) => sum + item.rawTokens, 0)
    timeData.sort((a, b) => b.rawTokens - a.rawTokens)
    timeData = timeData.map((item) => ({ ...item, TimeSum: timeSum }))
    lineValues.push(...timeData)
  })

  // Area chart: top models by tokens + "Other" bucket (too many series = unreadable)
  const MAX_AREA_MODELS = 15
  const rankedTokenModels = [...modelTotalsMap.entries()]
    .map(([model, stats]) => ({
      Model: model,
      Tokens: Number(stats.tokens) || 0,
    }))
    .sort((a, b) => b.Tokens - a.Tokens)
  const topAreaModels = new Set(
    rankedTokenModels.slice(0, MAX_AREA_MODELS).map((m) => m.Model)
  )

  const areaValues: typeof lineValues = []
  chartTimes.forEach((time) => {
    const buckets = new Map<string, number>()
    const modelMap = timeModelMap.get(time)
    let timeSum = 0
    sortedModels.forEach((model) => {
      const stats = modelMap?.get(model)
      const rawTokens = Number(stats?.tokens) || 0
      timeSum += rawTokens
      const key = topAreaModels.has(model) ? model : otherLabel
      buckets.set(key, (buckets.get(key) || 0) + rawTokens)
    })
    for (const [model, rawTokens] of buckets) {
      areaValues.push({
        Time: time,
        Model: model,
        rawTokens,
        Usage: rawTokens,
        TimeSum: timeSum,
      })
    }
  })

  // Line chart: model call trend (top models + "Other" bucket)
  const MAX_TREND_MODELS = 20
  const rankedTrendModels = [...modelTotalsMap.entries()]
    .map(([model, stats]) => ({
      Model: model,
      Count: Number(stats.count) || 0,
    }))
    .sort((a, b) => b.Count - a.Count)
  const topTrendModels = rankedTrendModels
    .slice(0, MAX_TREND_MODELS)
    .map((item) => item.Model)
  const otherTrendModels = rankedTrendModels
    .slice(MAX_TREND_MODELS)
    .map((item) => item.Model)

  const modelLineValues: Array<{
    Time: string
    Model: string
    Count: number
  }> = []
  chartTimes.forEach((time) => {
    const timeData = topTrendModels.map((model) => {
      const stats = timeModelMap.get(time)?.get(model)
      return {
        Time: time,
        Model: model,
        Count: Number(stats?.count) || 0,
      }
    })
    if (otherTrendModels.length > 0) {
      const otherCount = otherTrendModels.reduce((sum, model) => {
        const stats = timeModelMap.get(time)?.get(model)
        return sum + (Number(stats?.count) || 0)
      }, 0)
      timeData.push({
        Time: time,
        Model: otherLabel,
        Count: otherCount,
      })
    }
    modelLineValues.push(...timeData)
  })

  // Rank bar: model call count ranking (top 20 + "Other" bucket)
  const MAX_RANK_MODELS = 20
  const allRankValues = [...modelTotalsMap.entries()]
    .map(([model, stats]) => ({
      Model: model,
      Count: Number(stats.count) || 0,
    }))
    .sort((a, b) => b.Count - a.Count)

  let rankValues: typeof allRankValues
  if (allRankValues.length > MAX_RANK_MODELS) {
    const topModels = allRankValues.slice(0, MAX_RANK_MODELS)
    const otherCount = allRankValues
      .slice(MAX_RANK_MODELS)
      .reduce((sum, item) => sum + item.Count, 0)
    rankValues = [...topModels, { Model: otherLabel, Count: otherCount }]
  } else {
    rankValues = allRankValues
  }

  return {
    spec_pie: {
      type: 'pie',
      data: [{ id: 'id0', values: pieValues }],
      outerRadius: 0.8,
      innerRadius: 0.5,
      padAngle: 0.6,
      valueField: 'value',
      categoryField: 'type',
      pie: {
        style:
          chartCornerRadius == null ? {} : { cornerRadius: chartCornerRadius },
        state: {
          hover: { outerRadius: 0.85, stroke: '#000', lineWidth: 1 },
          selected: { outerRadius: 0.85, stroke: '#000', lineWidth: 1 },
        },
      },
      title: {
        visible: true,
        text: tt('Call Count Distribution'),
      },
      legends: { visible: true, orient: 'left' },
      label: { visible: true },
      color: modelColor,
      tooltip: {
        mark: {
          content: [
            {
              key: (datum: Record<string, unknown>) => datum?.type,
              value: (datum: Record<string, unknown>) =>
                formatInt(Number(datum?.value) || 0),
            },
          ],
        },
      },
      background: { fill: 'transparent' },
      animation: true,
    },
    spec_line: {
      type: 'bar',
      data: [{ id: 'barData', values: lineValues }],
      xField: 'Time',
      yField: 'Usage',
      seriesField: 'Model',
      stack: true,
      legends: { visible: true, selectMode: 'single' },
      color: modelColor,
      bar: {
        state: {
          hover: { stroke: '#000', lineWidth: 1 },
        },
      },
      tooltip: {
        mark: {
          content: [
            {
              key: (datum: Record<string, unknown>) => datum?.Model,
              value: (datum: Record<string, unknown>) =>
                formatTokenValue(Number(datum?.rawTokens) || 0),
            },
          ],
        },
        dimension: {
          content: [
            {
              key: (datum: Record<string, unknown>) => datum?.Model,
              value: (datum: Record<string, unknown>) =>
                Number(datum?.rawTokens) || 0,
            },
          ],
          updateContent: makeTooltipDimensionUpdateContent(),
        },
      },
      background: { fill: 'transparent' },
      animation: true,
    },
    spec_area: {
      type: 'area',
      data: [{ id: 'areaData', values: areaValues }],
      xField: 'Time',
      yField: 'Usage',
      seriesField: 'Model',
      stack: false,
      legends: { visible: true, selectMode: 'single' },
      color: modelColor,
      tooltip: {
        mark: {
          content: [
            {
              key: (datum: Record<string, unknown>) => datum?.Model,
              value: (datum: Record<string, unknown>) =>
                formatTokenValue(Number(datum?.rawTokens) || 0),
            },
          ],
        },
        dimension: {
          content: [
            {
              key: (datum: Record<string, unknown>) => datum?.Model,
              value: (datum: Record<string, unknown>) =>
                Number(datum?.rawTokens) || 0,
            },
          ],
          updateContent: makeTooltipDimensionUpdateContent({
            collapseOverflow: false,
          }),
        },
      },
      area: {
        style: {
          fillOpacity: 0.08,
          curveType: 'monotone',
        },
      },
      line: {
        style: {
          lineWidth: 2,
          curveType: 'monotone',
        },
      },
      point: { visible: false },
      background: { fill: 'transparent' },
      animation: true,
    },
    spec_model_line: {
      type: 'area',
      data: [{ id: 'lineData', values: modelLineValues }],
      xField: 'Time',
      yField: 'Count',
      seriesField: 'Model',
      stack: false,
      legends: { visible: true, selectMode: 'single' },
      color: modelColor,
      title: {
        visible: true,
        text: tt('Call Count Trend'),
        subtext: tt('API requests per model over time'),
      },
      axes: [
        { orient: 'bottom', type: 'band' },
        {
          orient: 'left',
          type: 'linear',
          title: {
            visible: true,
            text: tt('Requests'),
          },
          label: {
            formatMethod: (value: number) => formatInt(Number(value) || 0),
          },
        },
      ],
      tooltip: {
        mark: {
          content: [
            {
              key: (datum: Record<string, unknown>) => datum?.Model,
              value: (datum: Record<string, unknown>) =>
                formatInt(Number(datum?.Count) || 0),
            },
          ],
        },
        dimension: {
          content: [
            {
              key: (datum: Record<string, unknown>) => datum?.Model,
              value: (datum: Record<string, unknown>) =>
                Number(datum?.Count) || 0,
            },
          ],
          updateContent: (
            array: Array<{
              key: string
              value: string | number
            }>
          ) => {
            const modelItems = array.filter(
              (item) => !isOtherTooltipKey(item.key)
            )
            const otherItems = array.filter((item) =>
              isOtherTooltipKey(item.key)
            )
            modelItems.sort(
              (a, b) => (Number(b.value) || 0) - (Number(a.value) || 0)
            )
            array = [...modelItems, ...otherItems]

            let sum = 0
            for (let i = 0; i < array.length; i++) {
              const v = Number(array[i].value) || 0
              sum += v
              array[i].value = formatInt(v)
            }
            array.unshift({
              key: tt('Total:'),
              value: formatInt(sum),
            })
            return array
          },
        },
      },
      area: {
        style: {
          fillOpacity: 0.08,
          curveType: 'monotone',
        },
      },
      line: {
        style: {
          lineWidth: 2,
          curveType: 'monotone',
        },
      },
      point: { visible: false },
      background: { fill: 'transparent' },
      animation: true,
    },
    spec_rank_bar: {
      type: 'bar',
      data: [{ id: 'rankData', values: rankValues }],
      xField: 'Model',
      yField: 'Count',
      seriesField: 'Model',
      legends: { visible: true, selectMode: 'single' },
      color: modelColor,
      title: {
        visible: true,
        text: tt('Call Count Ranking'),
      },
      bar: {
        state: {
          hover: { stroke: '#000', lineWidth: 1 },
        },
      },
      tooltip: {
        mark: {
          content: [
            {
              key: (datum: Record<string, unknown>) => datum?.Model,
              value: (datum: Record<string, unknown>) =>
                formatInt(Number(datum?.Count) || 0),
            },
          ],
        },
      },
      background: { fill: 'transparent' },
      animation: true,
    },
    totalTokensDisplay: formatInt(totalTokensRaw),
    totalCountDisplay: formatInt(totalTimes),
  }
}

const USER_COLORS = [
  '#5B8FF9',
  '#5AD8A6',
  '#F6BD16',
  '#E8684A',
  '#6DC8EC',
  '#9270CA',
  '#FF9D4D',
  '#269A99',
  '#FF99C3',
  '#5D7092',
]

export function processUserChartData(
  data: QuotaDataItem[],
  timeGranularity: TimeGranularity = 'day',
  t?: TFunction,
  limit = 10
): ProcessedUserChartData {
  const tt: TFunction = t ?? ((x) => x)
  const { config } = getCurrencyDisplay()
  const quotaPerUnit = config.quotaPerUnit

  const formatVal = (raw: number) => renderQuotaCompat(raw, 2)

  const emptyResult: ProcessedUserChartData = {
    spec_user_rank: {
      type: 'bar',
      data: [{ id: 'userRankData', values: [] }],
      xField: 'rawQuota',
      yField: 'User',
      seriesField: 'User',
      direction: 'horizontal',
      title: {
        visible: true,
        text: tt('User Consumption Ranking'),
        subtext: tt('No data available'),
      },
      legends: { visible: false },
      color: { type: 'ordinal', range: USER_COLORS },
      background: { fill: 'transparent' },
    },
    spec_user_trend: {
      type: 'area',
      data: [{ id: 'userTrendData', values: [] }],
      xField: 'Time',
      yField: 'rawQuota',
      seriesField: 'User',
      title: {
        visible: true,
        text: tt('User Consumption Trend'),
        subtext: tt('No data available'),
      },
      legends: { visible: true, selectMode: 'single' },
      color: { type: 'ordinal', range: USER_COLORS },
      point: { visible: false },
      background: { fill: 'transparent' },
    },
  }

  if (!data || data.length === 0) return emptyResult

  const userQuotaTotal = new Map<string, number>()
  data.forEach((item) => {
    const username = item.username || 'unknown'
    const prev = userQuotaTotal.get(username) || 0
    userQuotaTotal.set(username, prev + (Number(item.quota) || 0))
  })

  const sorted = [...userQuotaTotal.entries()].sort((a, b) => b[1] - a[1])
  const topUsers = sorted.slice(0, limit).map(([u]) => u)
  const topUserSet = new Set(topUsers)
  const totalQuota = sorted.slice(0, limit).reduce((s, [, q]) => s + q, 0)

  const rankValues = sorted.slice(0, limit).map(([username, quota]) => ({
    User: username,
    rawQuota: quota,
    Usage: Number((quota / quotaPerUnit).toFixed(4)),
  }))

  const userColorMap = topUsers.reduce<Record<string, string>>(
    (acc, user, i) => {
      acc[user] = USER_COLORS[i % USER_COLORS.length]
      return acc
    },
    {}
  )

  const timeUserMap = new Map<string, Map<string, number>>()
  const timeTimestamps = new Map<string, number>()

  data.forEach((item) => {
    const ts = Number(item.created_at)
    const timeKey = formatChartTime(ts, timeGranularity)
    timeTimestamps.set(timeKey, Math.min(timeTimestamps.get(timeKey) ?? ts, ts))
    const user = item.username || 'unknown'
    if (!topUserSet.has(user)) return
    let map = timeUserMap.get(timeKey)
    if (!map) {
      map = new Map()
      timeUserMap.set(timeKey, map)
    }
    map.set(user, (map.get(user) || 0) + (Number(item.quota) || 0))
  })

  const sortedTimePoints = [...timeTimestamps]
    .sort((a, b) => a[1] - b[1])
    .map(([time]) => time)
  const trendValues: Array<{
    Time: string
    User: string
    rawQuota: number
    Usage: number
  }> = []

  sortedTimePoints.forEach((time) => {
    topUsers.forEach((user) => {
      const q = timeUserMap.get(time)?.get(user) || 0
      trendValues.push({
        Time: time,
        User: user,
        rawQuota: q,
        Usage: Number((q / quotaPerUnit).toFixed(4)),
      })
    })
  })

  return {
    spec_user_rank: {
      type: 'bar',
      data: [{ id: 'userRankData', values: rankValues }],
      xField: 'rawQuota',
      yField: 'User',
      seriesField: 'User',
      direction: 'horizontal',
      title: {
        visible: true,
        text: tt('User Consumption Ranking'),
        subtext: `${tt('Total:')} ${formatVal(totalQuota)}`,
      },
      legends: { visible: false },
      bar: {
        state: { hover: { stroke: '#000', lineWidth: 1 } },
      },
      label: {
        visible: true,
        position: 'outside',
        formatMethod: (value: number) => formatVal(value),
        style: { fontSize: 11 },
      },
      axes: [
        { orient: 'left', type: 'band' },
        { orient: 'bottom', type: 'linear', visible: false },
      ],
      tooltip: {
        mark: {
          content: [
            {
              key: (datum: Record<string, unknown>) => datum?.User,
              value: (datum: Record<string, unknown>) =>
                formatVal(Number(datum?.rawQuota) || 0),
            },
          ],
          updateContent: (
            array: Array<{
              key: string
              value: string | number
              datum?: Record<string, unknown>
            }>
          ) => {
            for (let i = 0; i < array.length; i++) {
              const rawQuota = array[i].datum?.rawQuota
              const value =
                rawQuota === undefined ? array[i].value : Number(rawQuota)
              array[i].value = formatVal(Number(value) || 0)
            }
            return array
          },
        },
      },
      color: { specified: userColorMap },
      background: { fill: 'transparent' },
      animation: true,
    },
    spec_user_trend: {
      type: 'area',
      data: [{ id: 'userTrendData', values: trendValues }],
      xField: 'Time',
      yField: 'rawQuota',
      seriesField: 'User',
      stack: false,
      title: {
        visible: true,
        text: tt('User Consumption Trend'),
        subtext: `${tt('Total:')} ${formatVal(totalQuota)}`,
      },
      legends: { visible: true, selectMode: 'single' },
      axes: [
        { orient: 'bottom', type: 'band' },
        {
          orient: 'left',
          type: 'linear',
          label: {
            formatMethod: (value: number) => formatVal(value),
          },
        },
      ],
      tooltip: {
        mark: {
          content: [
            {
              key: (datum: Record<string, unknown>) => datum?.User,
              value: (datum: Record<string, unknown>) =>
                formatVal(Number(datum?.rawQuota) || 0),
            },
          ],
        },
        dimension: {
          content: [
            {
              key: (datum: Record<string, unknown>) => datum?.User,
              value: (datum: Record<string, unknown>) =>
                Number(datum?.rawQuota) || 0,
            },
          ],
          updateContent: (
            array: Array<{
              key: string
              value: string | number
            }>
          ) => {
            array.sort(
              (a, b) => (Number(b.value) || 0) - (Number(a.value) || 0)
            )
            let sum = 0
            for (let i = 0; i < array.length; i++) {
              const v = Number(array[i].value) || 0
              sum += v
              array[i].value = formatVal(v)
            }
            array.unshift({
              key: tt('Total:'),
              value: formatVal(sum),
            })
            return array
          },
        },
      },
      area: {
        style: {
          fillOpacity: 0.15,
          curveType: 'monotone',
        },
      },
      line: {
        style: {
          lineWidth: 2,
          curveType: 'monotone',
        },
      },
      point: { visible: false },
      color: { specified: userColorMap },
      background: { fill: 'transparent' },
      animation: true,
    },
  }
}

export interface KeyChartLabelResolvers {
  deletedKeyLabel?: (tokenId: number) => string
  unknownLabel?: string
}

export function resolveApiKeyDisplayName(
  item: KeyQuotaDataItem,
  labels?: KeyChartLabelResolvers
): string {
  const apikeyName = item.apikey_name?.trim()
  if (apikeyName) return apikeyName
  const tokenName = item.token_name?.trim()
  if (tokenName) return tokenName
  if (item.token_id > 0) {
    return labels?.deletedKeyLabel?.(item.token_id) ?? `Deleted (${item.token_id})`
  }
  return labels?.unknownLabel ?? 'Unknown'
}

const KEY_METRIC_META: Record<
  KeyAnalyticsMetric,
  {
    trendTitleKey: string
    getItemValue: (item: KeyQuotaDataItem) => number
    getRowValue: (row: KeyUsageSummaryRow) => number
  }
> = {
  tokens: {
    trendTitleKey: 'User Key Token Trend',
    getItemValue: (item) => Number(item.token_used) || 0,
    getRowValue: (row) => row.tokenUsed,
  },
  requests: {
    trendTitleKey: 'User Key Call Count Trend',
    getItemValue: (item) => Number(item.count) || 0,
    getRowValue: (row) => row.count,
  },
}

export function processKeyChartData(
  data: KeyQuotaDataItem[],
  timeGranularity: TimeGranularity = 'day',
  t?: TFunction,
  limit = 10,
  labels?: KeyChartLabelResolvers,
  metric: KeyAnalyticsMetric = 'tokens'
): ProcessedKeyChartData {
  const tt: TFunction = t ?? ((x) => x)
  const meta = KEY_METRIC_META[metric]
  const formatInt = (value: number) =>
    Intl.NumberFormat(undefined, { maximumFractionDigits: 0 }).format(value)
  const formatMetricValue = (value: number) => formatInt(value)

  const emptyResult: ProcessedKeyChartData = {
    spec_key_trend: {
      type: 'area',
      data: [{ id: 'keyTrendData', values: [] }],
      xField: 'Time',
      yField: 'Value',
      seriesField: 'KeyName',
      title: {
        visible: true,
        text: tt(meta.trendTitleKey),
        subtext: tt('No data available'),
      },
      legends: { visible: true, selectMode: 'single' },
      color: { type: 'ordinal', range: USER_COLORS },
      point: { visible: false },
      background: { fill: 'transparent' },
    },
    summaryRows: [],
    totals: {
      count: 0,
      tokenUsed: 0,
      quota: 0,
    },
  }

  if (!data || data.length === 0) return emptyResult

  const keyTotalMap = new Map<string, Omit<KeyUsageSummaryRow, 'date'>>()
  const dailySummaryMap = new Map<string, KeyUsageSummaryRow>()
  const totals = {
    count: 0,
    tokenUsed: 0,
    quota: 0,
  }

  data.forEach((item) => {
    const keyName = resolveApiKeyDisplayName(item, labels)
    const date = formatDate(Number(item.created_at) || 0)
    const count = Number(item.count) || 0
    const tokenUsed = Number(item.token_used) || 0
    const quota = Number(item.quota) || 0
    totals.count += count
    totals.tokenUsed += tokenUsed
    totals.quota += quota

    const keyTotal = keyTotalMap.get(keyName)
    if (keyTotal) {
      keyTotal.count += count
      keyTotal.tokenUsed += tokenUsed
      keyTotal.quota += quota
    } else {
      keyTotalMap.set(keyName, {
        keyName,
        count,
        tokenUsed,
        quota,
      })
    }

    const dailyKey = `${date}\u0000${keyName}`
    const dailyRow = dailySummaryMap.get(dailyKey)
    if (dailyRow) {
      dailyRow.count += count
      dailyRow.tokenUsed += tokenUsed
      dailyRow.quota += quota
    } else {
      dailySummaryMap.set(dailyKey, {
        date,
        keyName,
        count,
        tokenUsed,
        quota,
      })
    }
  })

  const getTotalsMetricValue = (row: Omit<KeyUsageSummaryRow, 'date'>) =>
    meta.getRowValue({ ...row, date: '' })

  const topRows = [...keyTotalMap.values()]
    .sort((a, b) => {
      const diff = getTotalsMetricValue(b) - getTotalsMetricValue(a)
      if (diff !== 0) return diff
      if (b.count !== a.count) return b.count - a.count
      if (b.tokenUsed !== a.tokenUsed) return b.tokenUsed - a.tokenUsed
      return a.keyName.localeCompare(b.keyName)
    })
    .slice(0, limit)

  const summaryRows = [...dailySummaryMap.values()].sort((a, b) => {
    const dateDiff = b.date.localeCompare(a.date)
    if (dateDiff !== 0) return dateDiff
    const diff = meta.getRowValue(b) - meta.getRowValue(a)
    if (diff !== 0) return diff
    if (b.count !== a.count) return b.count - a.count
    if (b.tokenUsed !== a.tokenUsed) return b.tokenUsed - a.tokenUsed
    return a.keyName.localeCompare(b.keyName)
  })

  const topKeys = topRows.map((row) => row.keyName)
  const topKeySet = new Set(topKeys)
  const totalTopMetricValue = topRows.reduce(
    (sum, row) => sum + getTotalsMetricValue(row),
    0
  )

  const keyColorMap = topKeys.reduce<Record<string, string>>(
    (acc, keyName, index) => {
      acc[keyName] = USER_COLORS[index % USER_COLORS.length]
      return acc
    },
    {}
  )

  const timeKeyMap = new Map<string, Map<string, number>>()
  const timeTimestamps = new Map<string, number>()

  data.forEach((item) => {
    const ts = Number(item.created_at)
    const timeKey = formatChartTime(ts, timeGranularity)
    timeTimestamps.set(timeKey, Math.min(timeTimestamps.get(timeKey) ?? ts, ts))
    const keyName = resolveApiKeyDisplayName(item, labels)
    if (!topKeySet.has(keyName)) return
    let map = timeKeyMap.get(timeKey)
    if (!map) {
      map = new Map()
      timeKeyMap.set(timeKey, map)
    }
    map.set(keyName, (map.get(keyName) || 0) + meta.getItemValue(item))
  })

  const sortedTimePoints = [...timeTimestamps]
    .sort((a, b) => a[1] - b[1])
    .map(([time]) => time)
  const trendValues: Array<{
    Time: string
    KeyName: string
    Value: number
  }> = []

  sortedTimePoints.forEach((time) => {
    topKeys.forEach((keyName) => {
      trendValues.push({
        Time: time,
        KeyName: keyName,
        Value: timeKeyMap.get(time)?.get(keyName) || 0,
      })
    })
  })

  return {
    spec_key_trend: {
      type: 'area',
      data: [{ id: 'keyTrendData', values: trendValues }],
      xField: 'Time',
      yField: 'Value',
      seriesField: 'KeyName',
      stack: false,
      title: {
        visible: true,
        text: tt(meta.trendTitleKey),
        subtext: `${tt('Total:')} ${formatMetricValue(totalTopMetricValue)}`,
      },
      legends: { visible: true, selectMode: 'single' },
      axes: [
        { orient: 'bottom', type: 'band' },
        {
          orient: 'left',
          type: 'linear',
          label: {
            formatMethod: (value: number) =>
              formatMetricValue(Number(value) || 0),
          },
        },
      ],
      tooltip: {
        mark: {
          content: [
            {
              key: (datum: Record<string, unknown>) => datum?.KeyName,
              value: (datum: Record<string, unknown>) =>
                formatMetricValue(Number(datum?.Value) || 0),
            },
          ],
        },
        dimension: {
          content: [
            {
              key: (datum: Record<string, unknown>) => datum?.KeyName,
              value: (datum: Record<string, unknown>) =>
                Number(datum?.Value) || 0,
            },
          ],
          updateContent: (
            array: Array<{
              key: string
              value: string | number
            }>
          ) => {
            array.sort(
              (a, b) => (Number(b.value) || 0) - (Number(a.value) || 0)
            )
            let sum = 0
            for (let i = 0; i < array.length; i++) {
              const v = Number(array[i].value) || 0
              sum += v
              array[i].value = formatMetricValue(v)
            }
            array.unshift({
              key: tt('Total:'),
              value: formatMetricValue(sum),
            })
            return array
          },
        },
      },
      area: {
        style: {
          fillOpacity: 0.15,
          curveType: 'monotone',
        },
      },
      line: {
        style: {
          lineWidth: 2,
          curveType: 'monotone',
        },
      },
      point: { visible: false },
      color: { specified: keyColorMap },
      background: { fill: 'transparent' },
      animation: true,
    },
    summaryRows,
    totals,
  }
}

export function buildModelUsageSummaryRows(
  data: QuotaDataItem[]
): ModelUsageSummaryRow[] {
  const modelTotals = new Map<string, { count: number; tokenUsed: number }>()
  let totalTokens = 0

  data.forEach((item) => {
    const modelName = item.model_name?.trim() || 'Unknown'
    const count = Number(item.count) || 0
    const tokenUsed = Number(item.token_used) || 0
    totalTokens += tokenUsed

    const existing = modelTotals.get(modelName)
    if (existing) {
      existing.count += count
      existing.tokenUsed += tokenUsed
    } else {
      modelTotals.set(modelName, { count, tokenUsed })
    }
  })

  return [...modelTotals.entries()]
    .map(([modelName, stats]) => ({
      modelName,
      count: stats.count,
      tokenUsed: stats.tokenUsed,
      tokenShare: totalTokens > 0 ? (stats.tokenUsed / totalTokens) * 100 : 0,
      avgTokensPerRequest:
        stats.count > 0 ? Math.round(stats.tokenUsed / stats.count) : 0,
    }))
    .sort((a, b) => {
      if (b.tokenUsed !== a.tokenUsed) return b.tokenUsed - a.tokenUsed
      if (b.count !== a.count) return b.count - a.count
      return a.modelName.localeCompare(b.modelName)
    })
}

export function processGroupChartData(
  data: GroupQuotaDataItem[],
  timeGranularity: TimeGranularity,
  t: TFunction | undefined,
  topGroupLimit: number,
  ungroupedLabel: string,
  metric: KeyAnalyticsMetric = 'tokens'
): ProcessedGroupChartData {
  const tt: TFunction = t ?? ((k) => k)
  const formatMetricValue = (value: number) =>
    Intl.NumberFormat(undefined, { maximumFractionDigits: 0 }).format(value)
  const isTokens = metric === 'tokens'
  const getItemValue = (item: GroupQuotaDataItem) =>
    isTokens ? Number(item.token_used) || 0 : Number(item.count) || 0
  const trendTitleKey = isTokens
    ? 'Group Token Trend'
    : 'Group Call Count Trend'
  const proportionTitleKey = isTokens
    ? 'Group Token Distribution'
    : 'Group Call Distribution'

  const groupTotalMap = new Map<string, { count: number; tokenUsed: number }>()
  const dailyMap = new Map<string, GroupDailyUsageRow>()
  const totals = { count: 0, tokenUsed: 0 }

  data.forEach((item) => {
    const groupName = item.use_group?.trim() || ungroupedLabel
    const count = Number(item.count) || 0
    const tokenUsed = Number(item.token_used) || 0
    const date = formatDate(Number(item.created_at))

    totals.count += count
    totals.tokenUsed += tokenUsed

    const groupTotal = groupTotalMap.get(groupName)
    if (groupTotal) {
      groupTotal.count += count
      groupTotal.tokenUsed += tokenUsed
    } else {
      groupTotalMap.set(groupName, { count, tokenUsed })
    }

    const dailyKey = `${date}\u0000${groupName}`
    const dailyRow = dailyMap.get(dailyKey)
    if (dailyRow) {
      dailyRow.count += count
      dailyRow.tokenUsed += tokenUsed
    } else {
      dailyMap.set(dailyKey, { date, groupName, count, tokenUsed })
    }
  })

  const getRowMetric = (row: { count: number; tokenUsed: number }) =>
    isTokens ? row.tokenUsed : row.count

  const summaryRows: GroupUsageSummaryRow[] = [...groupTotalMap.entries()]
    .map(([groupName, stats]) => ({
      groupName,
      count: stats.count,
      tokenUsed: stats.tokenUsed,
      tokenShare:
        totals.tokenUsed > 0 ? (stats.tokenUsed / totals.tokenUsed) * 100 : 0,
      countShare: totals.count > 0 ? (stats.count / totals.count) * 100 : 0,
      avgTokensPerRequest:
        stats.count > 0 ? Math.round(stats.tokenUsed / stats.count) : 0,
    }))
    .sort((a, b) => {
      const diff = getRowMetric(b) - getRowMetric(a)
      if (diff !== 0) return diff
      if (b.tokenUsed !== a.tokenUsed) return b.tokenUsed - a.tokenUsed
      if (b.count !== a.count) return b.count - a.count
      return a.groupName.localeCompare(b.groupName)
    })

  const dailyRows = [...dailyMap.values()].sort((a, b) => {
    const dateDiff = b.date.localeCompare(a.date)
    if (dateDiff !== 0) return dateDiff
    const diff = getRowMetric(b) - getRowMetric(a)
    if (diff !== 0) return diff
    return a.groupName.localeCompare(b.groupName)
  })

  const effectiveLimit =
    topGroupLimit > 0 ? Math.min(topGroupLimit, summaryRows.length) : summaryRows.length
  const topRows = summaryRows.slice(0, effectiveLimit)
  const topGroups = topRows.map((row) => row.groupName)
  const topGroupSet = new Set(topGroups)
  const totalTopMetricValue = topRows.reduce(
    (sum, row) => sum + getRowMetric(row),
    0
  )

  const groupColorMap = topGroups.reduce<Record<string, string>>(
    (acc, groupName, index) => {
      acc[groupName] = USER_COLORS[index % USER_COLORS.length]
      return acc
    },
    {}
  )

  const timeGroupMap = new Map<string, Map<string, number>>()
  const timeTimestamps = new Map<string, number>()

  data.forEach((item) => {
    const ts = Number(item.created_at)
    const timeKey = formatChartTime(ts, timeGranularity)
    timeTimestamps.set(timeKey, Math.min(timeTimestamps.get(timeKey) ?? ts, ts))
    const groupName = item.use_group?.trim() || ungroupedLabel
    if (!topGroupSet.has(groupName)) return
    let map = timeGroupMap.get(timeKey)
    if (!map) {
      map = new Map()
      timeGroupMap.set(timeKey, map)
    }
    map.set(groupName, (map.get(groupName) || 0) + getItemValue(item))
  })

  const sortedTimePoints = [...timeTimestamps]
    .sort((a, b) => a[1] - b[1])
    .map(([time]) => time)

  const trendValues: Array<{ Time: string; GroupName: string; Value: number }> =
    []
  sortedTimePoints.forEach((time) => {
    topGroups.forEach((groupName) => {
      trendValues.push({
        Time: time,
        GroupName: groupName,
        Value: timeGroupMap.get(time)?.get(groupName) || 0,
      })
    })
  })

  const pieValues = topRows.map((row) => ({
    type: row.groupName,
    value: getRowMetric(row),
  }))

  return {
    spec_group_trend: {
      type: 'area',
      data: [{ id: 'groupTrendData', values: trendValues }],
      xField: 'Time',
      yField: 'Value',
      seriesField: 'GroupName',
      stack: false,
      title: {
        visible: true,
        text: tt(trendTitleKey),
        subtext: `${tt('Total:')} ${formatMetricValue(totalTopMetricValue)}`,
      },
      legends: { visible: true, selectMode: 'single' },
      axes: [
        { orient: 'bottom', type: 'band' },
        {
          orient: 'left',
          type: 'linear',
          label: {
            formatMethod: (value: number) =>
              formatMetricValue(Number(value) || 0),
          },
        },
      ],
      tooltip: {
        mark: {
          content: [
            {
              key: (datum: Record<string, unknown>) => datum?.GroupName,
              value: (datum: Record<string, unknown>) =>
                formatMetricValue(Number(datum?.Value) || 0),
            },
          ],
        },
        dimension: {
          content: [
            {
              key: (datum: Record<string, unknown>) => datum?.GroupName,
              value: (datum: Record<string, unknown>) =>
                Number(datum?.Value) || 0,
            },
          ],
          updateContent: (
            array: Array<{ key: string; value: string | number }>
          ) => {
            array.sort(
              (a, b) => (Number(b.value) || 0) - (Number(a.value) || 0)
            )
            let sum = 0
            for (let i = 0; i < array.length; i++) {
              const v = Number(array[i].value) || 0
              sum += v
              array[i].value = formatMetricValue(v)
            }
            array.unshift({
              key: tt('Total:'),
              value: formatMetricValue(sum),
            })
            return array
          },
        },
      },
      area: {
        style: {
          fillOpacity: 0.15,
          curveType: 'monotone',
        },
      },
      line: {
        style: {
          lineWidth: 2,
          curveType: 'monotone',
        },
      },
      point: { visible: false },
      color: { specified: groupColorMap },
      background: { fill: 'transparent' },
      animation: true,
    },
    spec_group_proportion: {
      type: 'pie',
      data: [{ id: 'groupProportionData', values: pieValues }],
      outerRadius: 0.8,
      innerRadius: 0.5,
      padAngle: 0.6,
      valueField: 'value',
      categoryField: 'type',
      pie: {
        style: { cornerRadius: 6 },
      },
      title: {
        visible: true,
        text: tt(proportionTitleKey),
        subtext: `${tt('Total:')} ${formatMetricValue(totalTopMetricValue)}`,
      },
      legends: { visible: true, orient: 'left' },
      label: { visible: true },
      tooltip: {
        mark: {
          content: [
            {
              key: (datum: Record<string, unknown>) => datum?.type,
              value: (datum: Record<string, unknown>) =>
                formatMetricValue(Number(datum?.value) || 0),
            },
          ],
        },
      },
      color: { specified: groupColorMap },
      background: { fill: 'transparent' },
      animation: true,
    },
    summaryRows,
    dailyRows,
    totals,
  }
}
