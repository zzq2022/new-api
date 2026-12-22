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
import { useQuery } from '@tanstack/react-query'
import {
  type ColumnDef,
  getCoreRowModel,
  getPaginationRowModel,
  type PaginationState,
  useReactTable,
} from '@tanstack/react-table'
import { VChart } from '@visactor/react-vchart'
import {
  Activity,
  CircleAlert,
  Download,
  Hash,
  KeyRound,
  Loader2,
  WalletCards,
} from 'lucide-react'
import { type ReactNode, useCallback, useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'

import { DataTablePagination } from '@/components/data-table'
import { EmptyState } from '@/components/empty-state'
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert'
import { Button } from '@/components/ui/button'
import { IconBadge } from '@/components/ui/icon-badge'
import { Skeleton } from '@/components/ui/skeleton'
import {
  Table,
  TableBody,
  TableCell,
  TableFooter,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table'
import { Tabs, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { getQuotaDatesByKeys } from '@/features/dashboard/api'
import {
  processKeyChartData,
  resolveDashboardTimeRange,
} from '@/features/dashboard/lib'
import type {
  DashboardFilters,
  KeyAnalyticsMetric,
  KeyChartOptions,
} from '@/features/dashboard/types'
import { toIntlLocale } from '@/i18n/languages'
import { downloadCsv, toCsvLine } from '@/lib/csv'
import dayjs from '@/lib/dayjs'
import { formatNumber, formatQuota } from '@/lib/format'
import { ROLE } from '@/lib/roles'
import { requireServerSuccess } from '@/lib/server-error-message'
import { useChartTheme } from '@/lib/use-chart-theme'
import { VCHART_OPTION } from '@/lib/vchart'
import { useAuthStore } from '@/stores/auth-store'

const KEY_METRIC_OPTIONS = [
  { value: 'requests', labelKey: 'By requests', icon: Activity },
  { value: 'tokens', labelKey: 'By tokens', icon: Hash },
  { value: 'quota', labelKey: 'By quota', icon: WalletCards },
] as const

const KEY_TREND_TITLE_KEYS: Record<KeyAnalyticsMetric, string> = {
  requests: 'User Key Call Count Trend',
  tokens: 'User Key Token Trend',
  quota: 'User Key Quota Trend',
}

const TOP_KEY_LIMIT_OPTIONS = [5, 10, 20, 50]
const DEFAULT_SUMMARY_PAGE_SIZE = 10

interface KeyChartsProps {
  filters: DashboardFilters
  options: KeyChartOptions
  onOptionsChange: (options: KeyChartOptions) => void
}

export function KeyCharts(props: KeyChartsProps) {
  const { t, i18n } = useTranslation()
  const { resolvedTheme, themeReady } = useChartTheme()
  const userRole = useAuthStore((state) => state.auth.user?.role)
  const isAdmin = Boolean(userRole && userRole >= ROLE.ADMIN)
  const locale = toIntlLocale(i18n.resolvedLanguage || i18n.language)

  const timeGranularity = props.filters.time_granularity
  const username = props.filters.username?.trim() || undefined
  const topKeyLimit = props.options.topKeyLimit
  const metric = props.options.metric
  const onOptionsChange = props.onOptionsChange

  const { timeRange, invalidRange } = useMemo(() => {
    const resolved = resolveDashboardTimeRange(props.filters)
    return {
      timeRange: {
        start_timestamp: resolved.start_timestamp,
        end_timestamp: resolved.end_timestamp,
      },
      invalidRange: resolved.invalidRange,
    }
  }, [props.filters])

  const handleTopKeyLimitChange = useCallback(
    (limit: number) => {
      onOptionsChange({ ...props.options, topKeyLimit: limit })
    },
    [onOptionsChange, props.options]
  )

  const handleMetricChange = useCallback(
    (nextMetric: KeyAnalyticsMetric) => {
      onOptionsChange({ ...props.options, metric: nextMetric })
    },
    [onOptionsChange, props.options]
  )

  const {
    data: keyData,
    isLoading,
    isError,
    error,
  } = useQuery({
    queryKey: ['dashboard', 'key-quota', timeRange, isAdmin, username ?? ''],
    queryFn: async () =>
      requireServerSuccess(
        await getQuotaDatesByKeys(
          {
            ...timeRange,
            ...(isAdmin && username ? { username } : {}),
          },
          isAdmin
        )
      ),
    select: (res) => (res.success ? res.data : []),
    enabled: !invalidRange,
    staleTime: 60_000,
  })

  const hasError = invalidRange || isError
  let errorMessage = t('Please try again later.')
  if (invalidRange) {
    errorMessage = t('End time must be after start time')
  } else if (error instanceof Error && error.message) {
    errorMessage = error.message
  }

  const chartData = useMemo(
    () =>
      processKeyChartData(
        isLoading || hasError ? [] : (keyData ?? []),
        timeGranularity,
        t,
        topKeyLimit,
        {
          deletedKeyLabel: (tokenId) => t('Deleted ({{id}})', { id: tokenId }),
          unknownLabel: t('Unknown'),
        },
        metric
      ),
    [keyData, isLoading, hasError, timeGranularity, t, topKeyLimit, metric]
  )

  const [summaryPagination, setSummaryPagination] = useState<PaginationState>({
    pageIndex: 0,
    pageSize: DEFAULT_SUMMARY_PAGE_SIZE,
  })
  const totalSummaryPages = Math.max(
    1,
    Math.ceil(chartData.summaryRows.length / summaryPagination.pageSize)
  )
  const effectivePagination = useMemo<PaginationState>(
    () => ({
      pageIndex: Math.min(summaryPagination.pageIndex, totalSummaryPages - 1),
      pageSize: summaryPagination.pageSize,
    }),
    [summaryPagination.pageIndex, summaryPagination.pageSize, totalSummaryPages]
  )
  type SummaryRow = (typeof chartData.summaryRows)[number]
  const summaryColumns = useMemo<ColumnDef<SummaryRow>[]>(() => [], [])
  const summaryTable = useReactTable({
    data: chartData.summaryRows,
    columns: summaryColumns,
    state: { pagination: effectivePagination },
    onPaginationChange: setSummaryPagination,
    getCoreRowModel: getCoreRowModel(),
    getPaginationRowModel: getPaginationRowModel(),
    autoResetPageIndex: false,
  })
  const paginatedSummaryRows = summaryTable.getRowModel().rows

  const handleExportCsv = useCallback(() => {
    if (chartData.summaryRows.length === 0) return
    const lines = [
      toCsvLine([
        t('Date'),
        t('API Key Name'),
        t('Requests'),
        t('Tokens'),
        t('Quota'),
      ]),
      ...chartData.summaryRows.map((row) =>
        toCsvLine([
          row.date,
          row.keyName,
          String(row.count),
          String(row.tokenUsed),
          formatQuota(row.quota),
        ])
      ),
    ]
    const filename = `api-key-usage-${dayjs.unix(timeRange.start_timestamp).format('YYYYMMDD')}-${dayjs.unix(timeRange.end_timestamp).format('YYYYMMDD')}.csv`
    downloadCsv(filename, lines)
  }, [chartData.summaryRows, t, timeRange])

  let trendContent: ReactNode = null
  if (isLoading) {
    trendContent = <Skeleton className='h-full w-full' />
  } else if (hasError) {
    trendContent = (
      <div className='flex h-full items-center justify-center p-4'>
        <Alert variant='destructive' className='max-w-md'>
          <CircleAlert />
          <AlertTitle>{t('Failed to load')}</AlertTitle>
          <AlertDescription>{errorMessage}</AlertDescription>
        </Alert>
      </div>
    )
  } else if (themeReady && chartData.spec_key_trend) {
    trendContent = (
      <VChart
        key={`key-trend-${metric}-${topKeyLimit}-${resolvedTheme}`}
        spec={{
          ...chartData.spec_key_trend,
          theme: resolvedTheme === 'dark' ? 'dark' : 'light',
          background: 'transparent',
        }}
        option={VCHART_OPTION}
      />
    )
  }

  let summaryContent: ReactNode = (
    <>
      <Table>
        <TableHeader>
          <TableRow>
            <TableHead>{t('Date')}</TableHead>
            <TableHead>{t('API Key Name')}</TableHead>
            <TableHead className='text-right'>{t('Requests')}</TableHead>
            <TableHead className='text-right'>{t('Tokens')}</TableHead>
            <TableHead className='text-right'>{t('Quota')}</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {paginatedSummaryRows.map((tableRow) => {
            const row = tableRow.original
            return (
              <TableRow key={`${row.date}-${row.keyName}`}>
                <TableCell className='font-mono whitespace-nowrap'>
                  {row.date}
                </TableCell>
                <TableCell className='font-medium'>{row.keyName}</TableCell>
                <TableCell className='text-right font-mono'>
                  {formatNumber(row.count, locale)}
                </TableCell>
                <TableCell className='text-right font-mono'>
                  {formatNumber(row.tokenUsed, locale)}
                </TableCell>
                <TableCell className='text-right font-mono'>
                  {formatQuota(row.quota)}
                </TableCell>
              </TableRow>
            )
          })}
        </TableBody>
        <TableFooter>
          <TableRow>
            <TableCell colSpan={2}>{t('Total:')}</TableCell>
            <TableCell className='text-right font-mono'>
              {formatNumber(chartData.totals.count, locale)}
            </TableCell>
            <TableCell className='text-right font-mono'>
              {formatNumber(chartData.totals.tokenUsed, locale)}
            </TableCell>
            <TableCell className='text-right font-mono'>
              {formatQuota(chartData.totals.quota)}
            </TableCell>
          </TableRow>
        </TableFooter>
      </Table>
      <div className='border-t px-3 py-2 sm:px-5 sm:py-3'>
        <DataTablePagination table={summaryTable} />
      </div>
    </>
  )

  if (isLoading) {
    summaryContent = (
      <div className='space-y-2 p-4'>
        <Skeleton className='h-8 w-full' />
        <Skeleton className='h-8 w-full' />
        <Skeleton className='h-8 w-full' />
      </div>
    )
  } else if (hasError) {
    summaryContent = (
      <div className='p-4'>
        <Alert variant='destructive' className='max-w-md'>
          <CircleAlert />
          <AlertTitle>{t('Failed to load')}</AlertTitle>
          <AlertDescription>{errorMessage}</AlertDescription>
        </Alert>
      </div>
    )
  } else if (chartData.summaryRows.length === 0) {
    summaryContent = (
      <EmptyState title={t('No data available')} className='min-h-48' />
    )
  }

  return (
    <div className='grid gap-3 sm:gap-4'>
      <div className='overflow-hidden rounded-lg border'>
        <div className='flex w-full flex-col gap-2 border-b px-3 py-2 sm:px-5 sm:py-3 lg:flex-row lg:items-center lg:justify-between'>
          <div className='flex items-center gap-2'>
            <IconBadge tone='chart-4' size='sm'>
              <KeyRound />
            </IconBadge>
            <div className='text-sm font-semibold'>
              {t(KEY_TREND_TITLE_KEYS[metric])}
            </div>
            {isLoading && (
              <Loader2 className='text-muted-foreground size-4 animate-spin' />
            )}
          </div>

          <div className='flex flex-wrap items-center gap-1.5 sm:gap-2'>
            <Tabs
              value={metric}
              onValueChange={(value) =>
                handleMetricChange(value as KeyAnalyticsMetric)
              }
              className='shrink-0'
            >
              <TabsList>
                {KEY_METRIC_OPTIONS.map((option) => {
                  const Icon = option.icon
                  return (
                    <TabsTrigger
                      key={option.value}
                      value={option.value}
                      className='gap-1.5 px-2.5 text-xs'
                    >
                      <Icon className='size-3.5' aria-hidden='true' />
                      {t(option.labelKey)}
                    </TabsTrigger>
                  )
                })}
              </TabsList>
            </Tabs>

            <Tabs
              value={String(topKeyLimit)}
              onValueChange={(value) => handleTopKeyLimitChange(Number(value))}
              className='shrink-0'
            >
              <TabsList>
                <span className='text-muted-foreground px-2 text-xs font-medium whitespace-nowrap'>
                  {t('Top Keys')}
                </span>
                {TOP_KEY_LIMIT_OPTIONS.map((limit) => (
                  <TabsTrigger
                    key={limit}
                    value={String(limit)}
                    className='px-2.5 text-xs'
                  >
                    {t('Top {{count}}', { count: limit })}
                  </TabsTrigger>
                ))}
              </TabsList>
            </Tabs>
          </div>
        </div>

        <div className='h-[300px] p-1.5 sm:h-96 sm:p-2'>{trendContent}</div>
      </div>

      <div className='overflow-hidden rounded-lg border'>
        <div className='flex w-full items-center justify-between gap-2 border-b px-3 py-2 sm:px-5 sm:py-3'>
          <div className='flex items-center gap-2'>
            <IconBadge tone='chart-4' size='sm'>
              <KeyRound />
            </IconBadge>
            <div className='text-sm font-semibold'>
              {t('User Key Usage Summary')}
            </div>
          </div>

          <Button
            type='button'
            variant='outline'
            size='sm'
            disabled={isLoading || chartData.summaryRows.length === 0}
            onClick={handleExportCsv}
          >
            <Download className='mr-1.5 size-3.5' aria-hidden='true' />
            {t('Export')}
          </Button>
        </div>

        {summaryContent}
      </div>
    </div>
  )
}
