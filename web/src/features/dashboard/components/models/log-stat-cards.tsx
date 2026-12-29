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
import { CircleHelp } from 'lucide-react'
import { useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'

import { IconBadge } from '@/components/ui/icon-badge'
import { Skeleton } from '@/components/ui/skeleton'
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from '@/components/ui/tooltip'
import {
  getDashboardSummaryMetrics,
  getUserQuotaDates,
} from '@/features/dashboard/api'
import {
  type StatValueFormat,
  useModelStatCardsConfig,
} from '@/features/dashboard/hooks/use-dashboard-config'
import {
  buildQueryParams,
  calculateDashboardStats,
  resolveDashboardTimeRange,
} from '@/features/dashboard/lib'
import type {
  DashboardSummaryMetrics,
  QuotaDataItem,
  DashboardFilters,
} from '@/features/dashboard/types'
import { toIntlLocale } from '@/i18n/languages'
import { formatCompactNumber, formatNumber } from '@/lib/format'
import { cn } from '@/lib/utils'
import { useAuthStore } from '@/stores/auth-store'

interface LogStatCardsProps {
  filters?: DashboardFilters
  onDataUpdate?: (data: QuotaDataItem[], loading: boolean) => void
}

const MAX_INLINE_STAT_CHARS = 7

function formatStatNumber(
  value: number,
  locale: Intl.LocalesArgument,
  format: StatValueFormat
) {
  if (format === 'decimal1' || format === 'decimal2') {
    const digits = format === 'decimal2' ? 2 : 1
    const formatted = new Intl.NumberFormat(locale, {
      minimumFractionDigits: 0,
      maximumFractionDigits: digits,
    }).format(value)
    return {
      displayValue: formatted,
      fullValue: formatted,
    }
  }
  const fullValue = formatNumber(value, locale)
  const displayValue =
    fullValue.length > MAX_INLINE_STAT_CHARS
      ? formatCompactNumber(value, locale)
      : fullValue

  return {
    displayValue,
    fullValue,
  }
}

export function LogStatCards(props: LogStatCardsProps) {
  const { t, i18n } = useTranslation()
  const statCardsConfig = useModelStatCardsConfig()
  const user = useAuthStore((state) => state.auth.user)
  const isAdmin = !!(user?.role && user.role >= 10)
  const [stats, setStats] = useState<ReturnType<
    typeof calculateDashboardStats
  > | null>(null)
  const [summaryMetrics, setSummaryMetrics] =
    useState<DashboardSummaryMetrics | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState(false)

  const { filters, onDataUpdate } = props

  useEffect(() => {
    const abortController = new AbortController()
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setLoading(true)

    setError(false)
    onDataUpdate?.([], true)

    const { start_timestamp, end_timestamp, invalidRange } =
      resolveDashboardTimeRange(filters)
    if (invalidRange) {
      setStats(null)
      setSummaryMetrics(null)
      setError(true)
      setLoading(false)
      onDataUpdate?.([], false)
      return () => {
        abortController.abort()
      }
    }

    const timeRange = { start_timestamp, end_timestamp }
    const rangeSeconds = Math.max(0, end_timestamp - start_timestamp)
    const queryParams = buildQueryParams(timeRange, filters)
    const metricsParams = {
      start_timestamp,
      end_timestamp,
      ...(filters?.username?.trim()
        ? { username: filters.username.trim() }
        : {}),
      ...(filters?.group?.trim() ? { group: filters.group.trim() } : {}),
    }

    void Promise.all([
      getUserQuotaDates(queryParams, isAdmin),
      getDashboardSummaryMetrics(metricsParams, isAdmin).catch(() => null),
    ])
      .then(([quotaRes, metricsRes]) => {
        if (abortController.signal.aborted) return
        const data = quotaRes?.data || []
        setStats(calculateDashboardStats(data, rangeSeconds))
        setSummaryMetrics(metricsRes?.success ? (metricsRes.data ?? null) : null)
        onDataUpdate?.(data, false)
      })
      .catch(() => {
        if (abortController.signal.aborted) return
        setStats(null)
        setSummaryMetrics(null)
        setError(true)
        onDataUpdate?.([], false)
      })
      .finally(() => {
        if (!abortController.signal.aborted) {
          setLoading(false)
        }
      })

    return () => {
      abortController.abort()
    }
  }, [filters, isAdmin, onDataUpdate])

  const adaptedStats = {
    count: stats?.totalCount ?? 0,
    tokens: stats?.totalTokens ?? 0,
    dailyAvgTokensWan: stats?.dailyAvgTokensWan ?? 0,
    peakDayTokensWan: stats?.peakDayTokensWan ?? 0,
    dailyAvgCount: stats?.dailyAvgCount ?? 0,
    dailyActiveUsers: summaryMetrics?.daily_active_users ?? 0,
    peakConcurrency: summaryMetrics?.peak_concurrency ?? 0,
  }

  const locale = toIntlLocale(i18n.resolvedLanguage || i18n.language)
  const items = statCardsConfig.map((config) => {
    const rawValue = config.getValue(adaptedStats)
    const formatted = formatStatNumber(rawValue, locale, config.format)

    return {
      key: config.key,
      group: config.group,
      title: config.title,
      value: formatted.displayValue,
      fullValue: formatted.fullValue,
      desc: config.description,
      tooltip: config.tooltip,
      icon: config.icon,
      iconTone: config.iconTone,
    }
  })

  const primaryItems = items.filter((item) => item.group === 'primary')
  const secondaryItems = items.filter((item) => item.group === 'secondary')

  const renderCard = (
    it: (typeof items)[number],
    idx: number,
    listLength: number,
    isSecondary: boolean
  ) => {
    const Icon = it.icon
    let valueContent
    if (loading) {
      valueContent = (
        <div className='mt-1.5 flex flex-col gap-1 sm:mt-2'>
          <Skeleton className={isSecondary ? 'h-5 w-16 sm:h-6 sm:w-20' : 'h-6 w-16 sm:h-7 sm:w-20'} />
          {!isSecondary && (
            <Skeleton className='hidden h-3.5 w-24 md:block' />
          )}
        </div>
      )
    } else if (error) {
      valueContent = (
        <>
          <div
            className={cn(
              'text-muted-foreground mt-1.5 font-mono leading-tight font-bold tracking-tight tabular-nums sm:mt-2',
              isSecondary ? 'text-base sm:text-xl' : 'text-lg sm:text-2xl'
            )}
          >
            --
          </div>
          {!isSecondary && (
            <div className='text-muted-foreground/40 mt-1 hidden truncate text-xs md:block'>
              {it.desc}
            </div>
          )}
        </>
      )
    } else {
      valueContent = (
        <>
          <div
            className={cn(
              'text-foreground mt-1.5 max-w-full truncate font-mono leading-tight font-bold tracking-tight tabular-nums sm:mt-2',
              isSecondary ? 'text-base sm:text-xl' : 'text-lg sm:text-2xl'
            )}
            title={it.fullValue}
          >
            {it.value}
          </div>
          {!isSecondary && (
            <div className='text-muted-foreground/60 mt-1 hidden truncate text-xs md:block'>
              {it.desc}
            </div>
          )}
        </>
      )
    }

    return (
      <Tooltip key={it.key}>
        <TooltipTrigger
          render={
            <div
              role='group'
              tabIndex={0}
              aria-label={it.title}
              aria-busy={loading}
              className={cn(
                'hover:bg-muted/40 min-w-0 cursor-default transition-colors',
                isSecondary
                  ? 'px-3 py-2.5 sm:px-4 sm:py-3'
                  : 'px-3 py-3 sm:px-4 sm:py-4',
                idx === listLength - 1 &&
                  listLength % 2 !== 0 &&
                  'col-span-2 lg:col-span-1'
              )}
            />
          }
        >
          <div className='flex min-w-0 items-center gap-1.5 sm:gap-2'>
            <IconBadge
              tone={it.iconTone}
              size='stat'
              className={cn(
                'shrink-0 rounded-md',
                isSecondary
                  ? 'size-5 [&>svg]:size-3'
                  : 'size-5 sm:size-7 [&>svg]:size-3 sm:[&>svg]:size-3.5'
              )}
            >
              <Icon />
            </IconBadge>
            <div
              className='text-muted-foreground truncate text-xs leading-4 font-medium'
              title={it.title}
            >
              {it.title}
            </div>
            <CircleHelp
              className='text-muted-foreground/45 ml-auto hidden size-3.5 shrink-0 sm:block'
              aria-hidden='true'
            />
          </div>

          {valueContent}
        </TooltipTrigger>
        <TooltipContent
          side='top'
          className='max-w-xs text-xs leading-relaxed'
        >
          {it.tooltip}
        </TooltipContent>
      </Tooltip>
    )
  }

  return (
    <div className='overflow-hidden rounded-lg border'>
      <div className='divide-border/60 grid min-w-0 grid-cols-2 divide-x'>
        {primaryItems.map((it, idx) =>
          renderCard(it, idx, primaryItems.length, false)
        )}
      </div>
      <div className='bg-muted/20 divide-border/60 grid min-w-0 grid-cols-2 divide-x divide-y border-t lg:grid-cols-5 lg:divide-y-0'>
        {secondaryItems.map((it, idx) =>
          renderCard(it, idx, secondaryItems.length, true)
        )}
      </div>
      <p className='text-muted-foreground border-t px-3 py-2 text-xs sm:px-4'>
        {t(
          'Defaults to the last 30 days (customizable in Filter). Daily averages are calculated over the selected period; peak concurrency is derived from consume log durations.'
        )}
      </p>
    </div>
  )
}
