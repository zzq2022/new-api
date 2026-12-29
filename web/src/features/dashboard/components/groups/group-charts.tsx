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
  Layers,
  Loader2,
  PieChart as PieChartIcon,
  TrendingUp,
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
import { getQuotaDatesByGroups } from '@/features/dashboard/api'
import {
  processGroupChartData,
  resolveDashboardTimeRange,
} from '@/features/dashboard/lib'
import type {
  DashboardFilters,
  GroupAnalyticsChartView,
  GroupChartOptions,
  GroupTableMode,
  KeyAnalyticsMetric,
} from '@/features/dashboard/types'
import { toIntlLocale } from '@/i18n/languages'
import { downloadCsv, toCsvLine } from '@/lib/csv'
import dayjs from '@/lib/dayjs'
import { formatNumber } from '@/lib/format'
import { ROLE } from '@/lib/roles'
import { requireServerSuccess } from '@/lib/server-error-message'
import { useChartTheme } from '@/lib/use-chart-theme'
import { VCHART_OPTION } from '@/lib/vchart'
import { useAuthStore } from '@/stores/auth-store'

const GROUP_METRIC_OPTIONS = [
  { value: 'tokens', labelKey: 'By tokens', icon: Hash },
  { value: 'requests', labelKey: 'By requests', icon: Activity },
] as const

const GROUP_CHART_VIEW_OPTIONS = [
  { value: 'trend', labelKey: 'Trend', icon: TrendingUp },
  { value: 'proportion', labelKey: 'Proportion', icon: PieChartIcon },
] as const

const GROUP_TABLE_MODE_OPTIONS = [
  { value: 'summary', labelKey: 'Group Summary' },
  { value: 'daily', labelKey: 'Daily Details' },
] as const

const TOP_GROUP_LIMIT_OPTIONS = [5, 10, 20, 0] as const
const DEFAULT_PAGE_SIZE = 10

interface GroupChartsProps {
  filters: DashboardFilters
  options: GroupChartOptions
  onOptionsChange: (options: GroupChartOptions) => void
}

function formatPercent(value: number): string {
  return `${value.toFixed(1)}%`
}

export function GroupCharts(props: GroupChartsProps) {
  const { t, i18n } = useTranslation()
  const { resolvedTheme, themeReady } = useChartTheme()
  const userRole = useAuthStore((state) => state.auth.user?.role)
  const isAdmin = Boolean(userRole && userRole >= ROLE.ADMIN)
  const locale = toIntlLocale(i18n.resolvedLanguage || i18n.language)

  const timeGranularity = props.filters.time_granularity
  const username = props.filters.username?.trim() || undefined
  const topGroupLimit = props.options.topGroupLimit
  const metric = props.options.metric
  const chartView = props.options.chartView
  const tableMode = props.options.tableMode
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

  const handleMetricChange = useCallback(
    (nextMetric: KeyAnalyticsMetric) => {
      onOptionsChange({ ...props.options, metric: nextMetric })
    },
    [onOptionsChange, props.options]
  )

  const handleChartViewChange = useCallback(
    (nextView: GroupAnalyticsChartView) => {
      onOptionsChange({ ...props.options, chartView: nextView })
    },
    [onOptionsChange, props.options]
  )

  const handleTableModeChange = useCallback(
    (nextMode: GroupTableMode) => {
      onOptionsChange({ ...props.options, tableMode: nextMode })
    },
    [onOptionsChange, props.options]
  )

  const handleTopGroupLimitChange = useCallback(
    (limit: number) => {
      onOptionsChange({ ...props.options, topGroupLimit: limit })
    },
    [onOptionsChange, props.options]
  )

  const {
    data: groupData,
    isLoading,
    isError,
    error,
  } = useQuery({
    queryKey: ['dashboard', 'group-quota', timeRange, isAdmin, username ?? ''],
    queryFn: async () =>
      requireServerSuccess(
        await getQuotaDatesByGroups(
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
      processGroupChartData(
        isLoading || hasError ? [] : (groupData ?? []),
        timeGranularity,
        t,
        topGroupLimit,
        t('Ungrouped'),
        metric
      ),
    [groupData, isLoading, hasError, timeGranularity, t, topGroupLimit, metric]
  )

  const [pagination, setPagination] = useState<PaginationState>({
    pageIndex: 0,
    pageSize: DEFAULT_PAGE_SIZE,
  })

  const activeRows =
    tableMode === 'summary' ? chartData.summaryRows : chartData.dailyRows
  const totalPages = Math.max(
    1,
    Math.ceil(activeRows.length / pagination.pageSize)
  )
  const effectivePagination = useMemo<PaginationState>(
    () => ({
      pageIndex: Math.min(pagination.pageIndex, totalPages - 1),
      pageSize: pagination.pageSize,
    }),
    [pagination.pageIndex, pagination.pageSize, totalPages]
  )

  const summaryColumns = useMemo<
    ColumnDef<(typeof chartData.summaryRows)[number]>[]
  >(() => [], [])
  const summaryTable = useReactTable({
    data: chartData.summaryRows,
    columns: summaryColumns,
    state: { pagination: effectivePagination },
    onPaginationChange: setPagination,
    getCoreRowModel: getCoreRowModel(),
    getPaginationRowModel: getPaginationRowModel(),
    autoResetPageIndex: false,
  })

  const dailyColumns = useMemo<
    ColumnDef<(typeof chartData.dailyRows)[number]>[]
  >(() => [], [])
  const dailyTable = useReactTable({
    data: chartData.dailyRows,
    columns: dailyColumns,
    state: { pagination: effectivePagination },
    onPaginationChange: setPagination,
    getCoreRowModel: getCoreRowModel(),
    getPaginationRowModel: getPaginationRowModel(),
    autoResetPageIndex: false,
  })

  const handleExportCsv = useCallback(() => {
    if (activeRows.length === 0) return
    const dateRangeSuffix = `${dayjs.unix(timeRange.start_timestamp).format('YYYYMMDD')}-${dayjs.unix(timeRange.end_timestamp).format('YYYYMMDD')}`
    if (tableMode === 'summary') {
      const lines = [
        toCsvLine([
          t('Group'),
          t('Tokens'),
          t('Token Share'),
          t('Requests'),
          t('Request Share'),
          t('Avg Tokens / Request'),
        ]),
        ...chartData.summaryRows.map((row) =>
          toCsvLine([
            row.groupName,
            String(row.tokenUsed),
            formatPercent(row.tokenShare),
            String(row.count),
            formatPercent(row.countShare),
            String(row.avgTokensPerRequest),
          ])
        ),
      ]
      downloadCsv(`group-usage-summary-${dateRangeSuffix}.csv`, lines)
      return
    }
    const lines = [
      toCsvLine([t('Date'), t('Group'), t('Tokens'), t('Requests')]),
      ...chartData.dailyRows.map((row) =>
        toCsvLine([
          row.date,
          row.groupName,
          String(row.tokenUsed),
          String(row.count),
        ])
      ),
    ]
    downloadCsv(`group-usage-daily-${dateRangeSuffix}.csv`, lines)
  }, [
    activeRows.length,
    chartData.dailyRows,
    chartData.summaryRows,
    t,
    tableMode,
    timeRange,
  ])

  const activeSpec =
    chartView === 'trend'
      ? chartData.spec_group_trend
      : chartData.spec_group_proportion

  let chartContent: ReactNode = null
  if (isLoading) {
    chartContent = <Skeleton className='h-full w-full' />
  } else if (hasError) {
    chartContent = (
      <div className='flex h-full items-center justify-center p-4'>
        <Alert variant='destructive' className='max-w-md'>
          <CircleAlert />
          <AlertTitle>{t('Failed to load group usage data')}</AlertTitle>
          <AlertDescription>{errorMessage}</AlertDescription>
        </Alert>
      </div>
    )
  } else if (chartData.summaryRows.length === 0) {
    chartContent = (
      <EmptyState
        icon={Layers}
        title={t('No data available')}
        description={t('No group usage records found in the selected range.')}
        className='h-full'
      />
    )
  } else if (!themeReady) {
    chartContent = <Skeleton className='h-full w-full' />
  } else {
    chartContent = (
      <VChart
        key={`group-${chartView}-${metric}-${topGroupLimit}-${resolvedTheme}-${timeGranularity}`}
        spec={activeSpec}
        option={VCHART_OPTION}
        style={{ height: '100%', width: '100%' }}
      />
    )
  }

  const totalAvgTokens =
    chartData.totals.count > 0
      ? Math.round(chartData.totals.tokenUsed / chartData.totals.count)
      : 0

  let tableContent: ReactNode = null
  if (isLoading) {
    tableContent = (
      <div className='space-y-2 p-4'>
        <Skeleton className='h-8 w-full' />
        <Skeleton className='h-8 w-full' />
        <Skeleton className='h-8 w-full' />
      </div>
    )
  } else if (activeRows.length === 0) {
    tableContent = (
      <EmptyState
        icon={Layers}
        title={t('No data available')}
        description={t('No group usage records found in the selected range.')}
        className='py-10'
      />
    )
  } else if (tableMode === 'summary') {
    tableContent = (
      <>
        <div className='overflow-x-auto'>
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>{t('Group')}</TableHead>
                <TableHead className='text-right'>{t('Tokens')}</TableHead>
                <TableHead className='text-right'>{t('Token Share')}</TableHead>
                <TableHead className='text-right'>{t('Requests')}</TableHead>
                <TableHead className='text-right'>
                  {t('Request Share')}
                </TableHead>
                <TableHead className='text-right'>
                  {t('Avg Tokens / Request')}
                </TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {summaryTable.getRowModel().rows.map((row) => {
                const item = row.original
                return (
                  <TableRow key={item.groupName}>
                    <TableCell className='font-medium'>
                      {item.groupName}
                    </TableCell>
                    <TableCell className='text-right tabular-nums'>
                      {formatNumber(item.tokenUsed, locale)}
                    </TableCell>
                    <TableCell className='text-right tabular-nums'>
                      {formatPercent(item.tokenShare)}
                    </TableCell>
                    <TableCell className='text-right tabular-nums'>
                      {formatNumber(item.count, locale)}
                    </TableCell>
                    <TableCell className='text-right tabular-nums'>
                      {formatPercent(item.countShare)}
                    </TableCell>
                    <TableCell className='text-right tabular-nums'>
                      {formatNumber(item.avgTokensPerRequest, locale)}
                    </TableCell>
                  </TableRow>
                )
              })}
            </TableBody>
            <TableFooter>
              <TableRow>
                <TableCell className='font-semibold'>{t('Total')}</TableCell>
                <TableCell className='text-right font-semibold tabular-nums'>
                  {formatNumber(chartData.totals.tokenUsed, locale)}
                </TableCell>
                <TableCell className='text-right font-semibold tabular-nums'>
                  100.0%
                </TableCell>
                <TableCell className='text-right font-semibold tabular-nums'>
                  {formatNumber(chartData.totals.count, locale)}
                </TableCell>
                <TableCell className='text-right font-semibold tabular-nums'>
                  100.0%
                </TableCell>
                <TableCell className='text-right font-semibold tabular-nums'>
                  {formatNumber(totalAvgTokens, locale)}
                </TableCell>
              </TableRow>
            </TableFooter>
          </Table>
        </div>
        {chartData.summaryRows.length > DEFAULT_PAGE_SIZE && (
          <div className='border-t px-4 py-2'>
            <DataTablePagination table={summaryTable} />
          </div>
        )}
      </>
    )
  } else {
    tableContent = (
      <>
        <div className='overflow-x-auto'>
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>{t('Date')}</TableHead>
                <TableHead>{t('Group')}</TableHead>
                <TableHead className='text-right'>{t('Tokens')}</TableHead>
                <TableHead className='text-right'>{t('Requests')}</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {dailyTable.getRowModel().rows.map((row) => {
                const item = row.original
                return (
                  <TableRow key={`${item.date}-${item.groupName}`}>
                    <TableCell className='tabular-nums'>{item.date}</TableCell>
                    <TableCell className='font-medium'>
                      {item.groupName}
                    </TableCell>
                    <TableCell className='text-right tabular-nums'>
                      {formatNumber(item.tokenUsed, locale)}
                    </TableCell>
                    <TableCell className='text-right tabular-nums'>
                      {formatNumber(item.count, locale)}
                    </TableCell>
                  </TableRow>
                )
              })}
            </TableBody>
            <TableFooter>
              <TableRow>
                <TableCell colSpan={2} className='font-semibold'>
                  {t('Total')}
                </TableCell>
                <TableCell className='text-right font-semibold tabular-nums'>
                  {formatNumber(chartData.totals.tokenUsed, locale)}
                </TableCell>
                <TableCell className='text-right font-semibold tabular-nums'>
                  {formatNumber(chartData.totals.count, locale)}
                </TableCell>
              </TableRow>
            </TableFooter>
          </Table>
        </div>
        {chartData.dailyRows.length > DEFAULT_PAGE_SIZE && (
          <div className='border-t px-4 py-2'>
            <DataTablePagination table={dailyTable} />
          </div>
        )}
      </>
    )
  }

  return (
    <div className='space-y-3 sm:space-y-4'>
      <div className='bg-card overflow-hidden rounded-lg border'>
        <div className='flex flex-wrap items-center justify-between gap-2 border-b px-4 py-3 sm:px-5'>
          <div className='flex items-center gap-2'>
            <IconBadge tone='info' size='sm'>
              <Layers className='size-4' aria-hidden='true' />
            </IconBadge>
            <h3 className='text-sm font-semibold sm:text-base'>
              {t('Group Call Analytics')}
            </h3>
            {isLoading && (
              <Loader2 className='text-muted-foreground size-4 animate-spin' />
            )}
          </div>
          <div className='flex flex-wrap items-center gap-2'>
            <Tabs
              value={metric}
              onValueChange={(value) =>
                handleMetricChange(value as KeyAnalyticsMetric)
              }
            >
              <TabsList className='h-8'>
                {GROUP_METRIC_OPTIONS.map((item) => {
                  const Icon = item.icon
                  return (
                    <TabsTrigger
                      key={item.value}
                      value={item.value}
                      className='h-7 gap-1 px-2 text-xs'
                    >
                      <Icon className='size-3.5' aria-hidden='true' />
                      {t(item.labelKey)}
                    </TabsTrigger>
                  )
                })}
              </TabsList>
            </Tabs>
            <Tabs
              value={chartView}
              onValueChange={(value) =>
                handleChartViewChange(value as GroupAnalyticsChartView)
              }
            >
              <TabsList className='h-8'>
                {GROUP_CHART_VIEW_OPTIONS.map((item) => {
                  const Icon = item.icon
                  return (
                    <TabsTrigger
                      key={item.value}
                      value={item.value}
                      className='h-7 gap-1 px-2 text-xs'
                    >
                      <Icon className='size-3.5' aria-hidden='true' />
                      {t(item.labelKey)}
                    </TabsTrigger>
                  )
                })}
              </TabsList>
            </Tabs>
            <Tabs
              value={String(topGroupLimit)}
              onValueChange={(value) => handleTopGroupLimitChange(Number(value))}
            >
              <TabsList className='h-8'>
                {TOP_GROUP_LIMIT_OPTIONS.map((limit) => (
                  <TabsTrigger
                    key={limit}
                    value={String(limit)}
                    className='h-7 px-2 text-xs'
                  >
                    {limit === 0 ? t('All') : `Top ${limit}`}
                  </TabsTrigger>
                ))}
              </TabsList>
            </Tabs>
          </div>
        </div>
        <div className='h-80 p-2 sm:h-96 sm:p-4'>{chartContent}</div>
      </div>

      <div className='bg-card overflow-hidden rounded-lg border'>
        <div className='flex flex-wrap items-center justify-between gap-2 border-b px-4 py-3 sm:px-5'>
          <div className='flex items-center gap-2'>
            <h3 className='text-sm font-semibold sm:text-base'>
              {t('Group Usage Details')}
            </h3>
            <span className='text-muted-foreground text-xs'>
              {t('{{count}} records', { count: activeRows.length })}
            </span>
          </div>
          <div className='flex flex-wrap items-center gap-2'>
            <Tabs
              value={tableMode}
              onValueChange={(value) => {
                setPagination((prev) => ({ ...prev, pageIndex: 0 }))
                handleTableModeChange(value as GroupTableMode)
              }}
            >
              <TabsList className='h-8'>
                {GROUP_TABLE_MODE_OPTIONS.map((item) => (
                  <TabsTrigger
                    key={item.value}
                    value={item.value}
                    className='h-7 px-2.5 text-xs'
                  >
                    {t(item.labelKey)}
                  </TabsTrigger>
                ))}
              </TabsList>
            </Tabs>
            <Button
              variant='outline'
              size='sm'
              onClick={handleExportCsv}
              disabled={activeRows.length === 0}
              className='h-8 gap-1.5 text-xs'
            >
              <Download className='size-3.5' aria-hidden='true' />
              {t('Export CSV')}
            </Button>
          </div>
        </div>
        {tableContent}
      </div>
    </div>
  )
}

