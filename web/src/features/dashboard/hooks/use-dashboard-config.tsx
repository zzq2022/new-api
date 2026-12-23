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
import {
  Hash,
  Layers,
  Download,
  Upload,
  Gauge,
  Flame,
  TrendingUp,
  Activity,
  Users,
  BarChart3,
  ArrowUpRight,
  type LucideIcon,
} from 'lucide-react'
import { useTranslation } from 'react-i18next'

import type { IconBadgeTone } from '@/components/ui/icon-badge'

export type StatValueFormat = 'integer' | 'decimal1' | 'decimal2'

interface StatCardConfig {
  key: string
  title: string
  description: string
  icon: LucideIcon
  iconTone: IconBadgeTone
  format: StatValueFormat
  getValue: (stat: Record<string, number>) => number
}

export function useModelStatCardsConfig(): StatCardConfig[] {
  const { t } = useTranslation()

  return [
    {
      key: 'count',
      title: t('Total Count'),
      description: t('Statistical count'),
      icon: Hash,
      iconTone: 'info',
      format: 'integer',
      getValue: (stat) => stat?.count ?? 0,
    },
    {
      key: 'tokens',
      title: t('Total Tokens'),
      description: t('Statistical tokens'),
      icon: Layers,
      iconTone: 'chart-4',
      format: 'integer',
      getValue: (stat) => stat?.tokens ?? 0,
    },
    {
      key: 'cacheRead',
      title: t('Cache Read'),
      description: t('Statistical tokens'),
      icon: Download,
      iconTone: 'chart-3',
      format: 'integer',
      getValue: (stat) => stat?.cacheRead ?? 0,
    },
    {
      key: 'cacheCreation',
      title: t('Cache Write'),
      description: t('Statistical tokens'),
      icon: Upload,
      iconTone: 'chart-5',
      format: 'integer',
      getValue: (stat) => stat?.cacheCreation ?? 0,
    },
    {
      key: 'dailyAvgTokensWan',
      title: t('Daily Avg Tokens (10K)'),
      description: t('Average daily tokens in 10K'),
      icon: BarChart3,
      iconTone: 'chart-2',
      format: 'decimal2',
      getValue: (stat) => stat?.dailyAvgTokensWan ?? 0,
    },
    {
      key: 'peakDayTokensWan',
      title: t('Peak Daily Tokens (10K)'),
      description: t('Highest single-day tokens in 10K'),
      icon: ArrowUpRight,
      iconTone: 'warning',
      format: 'decimal2',
      getValue: (stat) => stat?.peakDayTokensWan ?? 0,
    },
    {
      key: 'dailyAvgCount',
      title: t('Daily Avg Requests'),
      description: t('Average requests per day'),
      icon: Activity,
      iconTone: 'info',
      format: 'decimal1',
      getValue: (stat) => stat?.dailyAvgCount ?? 0,
    },
    {
      key: 'dailyActiveUsers',
      title: t('Daily Active Users'),
      description: t('Average active users per day'),
      icon: Users,
      iconTone: 'success',
      format: 'decimal1',
      getValue: (stat) => stat?.dailyActiveUsers ?? 0,
    },
    {
      key: 'peakConcurrency',
      title: t('Peak Concurrency'),
      description: t('Max concurrent requests'),
      icon: Gauge,
      iconTone: 'chart-1',
      format: 'integer',
      getValue: (stat) => stat?.peakConcurrency ?? 0,
    },
  ]
}

export function useSummaryCardsConfig(totals: {
  todayUsageDisplay: string
  usedDisplay: string
  requestCountDisplay: string
  currencyLabel: string
  currencyEnabled: boolean
}) {
  const { t } = useTranslation()

  return [
    {
      key: 'todayUsage',
      title: t('Last 24h usage'),
      value: totals.todayUsageDisplay,
      description: totals.currencyEnabled
        ? `${t('Consumed in the last 24 hours')} (${totals.currencyLabel})`
        : t('Consumed in the last 24 hours'),
      icon: Flame,
    },
    {
      key: 'usage',
      title: t('Historical Usage'),
      value: totals.usedDisplay,
      description: totals.currencyEnabled
        ? `${t('Total consumed')} (${totals.currencyLabel})`
        : t('Total consumed quota'),
      icon: TrendingUp,
    },
    {
      key: 'requests',
      title: t('Request Count'),
      value: totals.requestCountDisplay,
      description: t('Total requests made'),
      icon: Activity,
    },
  ]
}
