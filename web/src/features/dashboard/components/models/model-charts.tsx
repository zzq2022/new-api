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
  type ColumnDef,
  getCoreRowModel,
  getPaginationRowModel,
  type PaginationState,
  useReactTable,
} from '@tanstack/react-table'
import { VChart } from '@visactor/react-vchart'
import { Download, PieChart as PieChartIcon } from 'lucide-react'
import {
  type ReactNode,
  useCallback,
  useEffect,
  useMemo,
  useState,
} from 'react'
import { useTranslation } from 'react-i18next'

import { DataTablePagination } from '@/components/data-table'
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
import { useThemeCustomization } from '@/context/theme-customization-provider'
import {
  DEFAULT_TIME_GRANULARITY,
  MODEL_ANALYTICS_CHART_OPTIONS,
} from '@/features/dashboard/constants'
import {
  buildModelUsageSummaryRows,
  processChartData,
} from '@/features/dashboard/lib'
import type {
  ModelAnalyticsChartTab,
  QuotaDataItem,
} from '@/features/dashboard/types'
import { toIntlLocale } from '@/i18n/languages'
import { downloadCsv, toCsvLine } from '@/lib/csv'
import dayjs from '@/lib/dayjs'
import { formatNumber } from '@/lib/format'
import { useThemeRadiusPx } from '@/lib/theme-radius'
import type { TimeGranularity } from '@/lib/time'
import { useChartTheme } from '@/lib/use-chart-theme'
import { VCHART_OPTION } from '@/lib/vchart'

const DEFAULT_MODEL_TABLE_PAGE_SIZE = 10

type ChartSpecKey = 'spec_model_line' | 'spec_pie' | 'spec_rank_bar'

const CHART_SPEC_KEYS: Record<ModelAnalyticsChartTab, ChartSpecKey> = {
  trend: 'spec_model_line',
  proportion: 'spec_pie',
  top: 'spec_rank_bar',
}

interface ModelChartsProps {
  data: QuotaDataItem[]
  loading?: boolean
  timeGranularity?: TimeGranularity
  defaultChartTab?: ModelAnalyticsChartTab
}

export function ModelCharts(props: ModelChartsProps) {
  const { t, i18n } = useTranslation()
  const { resolvedTheme, themeReady } = useChartTheme()
  const { customization } = useThemeCustomization()
  const locale = toIntlLocale(i18n.resolvedLanguage || i18n.language)
  const chartRadius = useThemeRadiusPx(
    '--radius-md',
    `${customization.preset}:${customization.radius}`
  )
  const [activeTab, setActiveTab] = useState<ModelAnalyticsChartTab>(
    props.defaultChartTab ?? 'trend'
  )
  const timeGranularity = props.timeGranularity ?? DEFAULT_TIME_GRANULARITY

  useEffect(() => {
    if (props.defaultChartTab) setActiveTab(props.defaultChartTab)
  }, [props.defaultChartTab])

  const modelSummaryRows = useMemo(
    () => buildModelUsageSummaryRows(props.loading ? [] : props.data),
    [props.data, props.loading]
  )
  const modelTotals = useMemo(
    () =>
      modelSummaryRows.reduce(
        (acc, row) => ({
          tokenUsed: acc.tokenUsed + row.tokenUsed,
          count: acc.count + row.count,
        }),
        { tokenUsed: 0, count: 0 }
      ),
    [modelSummaryRows]
  )
  const [pagination, setPagination] = useState<PaginationState>({
    pageIndex: 0,
    pageSize: DEFAULT_MODEL_TABLE_PAGE_SIZE,
  })
  const totalPages = Math.max(
    1,
    Math.ceil(modelSummaryRows.length / pagination.pageSize)
  )
  const effectivePagination = useMemo<PaginationState>(
    () => ({
      pageIndex: Math.min(pagination.pageIndex, totalPages - 1),
      pageSize: pagination.pageSize,
    }),
    [pagination.pageIndex, pagination.pageSize, totalPages]
  )
  const summaryColumns = useMemo<
    ColumnDef<(typeof modelSummaryRows)[number]>[]
  >(() => [], [])
  const summaryTable = useReactTable({
    data: modelSummaryRows,
    columns: summaryColumns,
    state: { pagination: effectivePagination },
    onPaginationChange: setPagination,
    getCoreRowModel: getCoreRowModel(),
    getPaginationRowModel: getPaginationRowModel(),
    autoResetPageIndex: false,
  })

  const handleExportCsv = useCallback(() => {
    if (modelSummaryRows.length === 0) return
    const lines = [
      toCsvLine([
        t('Model'),
        t('Tokens'),
        t('Token Share'),
        t('Requests'),
        t('Avg Tokens / Request'),
      ]),
      ...modelSummaryRows.map((row) =>
        toCsvLine([
          row.modelName,
          String(row.tokenUsed),
          `${row.tokenShare.toFixed(1)}%`,
          String(row.count),
          String(row.avgTokensPerRequest),
        ])
      ),
    ]
    downloadCsv(`model-usage-summary-${dayjs().format('YYYYMMDD')}.csv`, lines)
  }, [modelSummaryRows, t])

  const chartData = useMemo(
    () =>
      processChartData(
        props.loading ? [] : props.data,
        timeGranularity,
        t,
        chartRadius
      ),
    [props.data, props.loading, timeGranularity, t, chartRadius]
  )

  const spec = chartData[CHART_SPEC_KEYS[activeTab]]
  const specType = typeof spec?.type === 'string' ? spec.type : activeTab
  const chartKey = [
    activeTab,
    specType,
    props.loading ? 'loading' : 'ready',
    props.data.length,
    resolvedTheme,
    customization.preset,
  ].join('-')

  const totalAvgTokens =
    modelTotals.count > 0
      ? Math.round(modelTotals.tokenUsed / modelTotals.count)
      : 0

  let modelSummaryContent: ReactNode = null
  if (props.loading) {
    modelSummaryContent = (
      <div className='space-y-2 p-4'>
        <Skeleton className='h-8 w-full' />
        <Skeleton className='h-8 w-full' />
      </div>
    )
  } else if (modelSummaryRows.length === 0) {
    modelSummaryContent = (
      <div className='text-muted-foreground py-8 text-center text-sm'>
        {t('No data available')}
      </div>
    )
  } else {
    modelSummaryContent = (
      <>
        <div className='overflow-x-auto'>
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>{t('Model')}</TableHead>
                <TableHead className='text-right'>{t('Tokens')}</TableHead>
                <TableHead className='text-right'>{t('Token Share')}</TableHead>
                <TableHead className='text-right'>{t('Requests')}</TableHead>
                <TableHead className='text-right'>
                  {t('Avg Tokens / Request')}
                </TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {summaryTable.getRowModel().rows.map((row) => {
                const item = row.original
                return (
                  <TableRow key={item.modelName}>
                    <TableCell className='font-medium'>
                      {item.modelName}
                    </TableCell>
                    <TableCell className='text-right tabular-nums'>
                      {formatNumber(item.tokenUsed, locale)}
                    </TableCell>
                    <TableCell className='text-right tabular-nums'>
                      {`${item.tokenShare.toFixed(1)}%`}
                    </TableCell>
                    <TableCell className='text-right tabular-nums'>
                      {formatNumber(item.count, locale)}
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
                  {formatNumber(modelTotals.tokenUsed, locale)}
                </TableCell>
                <TableCell className='text-right font-semibold tabular-nums'>
                  100.0%
                </TableCell>
                <TableCell className='text-right font-semibold tabular-nums'>
                  {formatNumber(modelTotals.count, locale)}
                </TableCell>
                <TableCell className='text-right font-semibold tabular-nums'>
                  {formatNumber(totalAvgTokens, locale)}
                </TableCell>
              </TableRow>
            </TableFooter>
          </Table>
        </div>
        {modelSummaryRows.length > DEFAULT_MODEL_TABLE_PAGE_SIZE && (
          <div className='border-t px-4 py-2'>
            <DataTablePagination table={summaryTable} />
          </div>
        )}
      </>
    )
  }

  return (
    <div className='space-y-3 sm:space-y-4'>
      <div className='overflow-hidden rounded-lg border'>
        <div className='flex w-full flex-col gap-1.5 border-b px-3 py-2 sm:gap-3 sm:px-5 sm:py-3 lg:flex-row lg:items-center lg:justify-between'>
          <div className='flex items-center gap-2'>
            <IconBadge tone='chart-4' size='sm'>
              <PieChartIcon />
            </IconBadge>
            <div className='text-sm font-semibold'>
              {t('Model Call Analytics')}
            </div>
            <span className='text-muted-foreground text-xs'>
              {t('Total:')} {chartData.totalCountDisplay}
            </span>
          </div>

          <div className='bg-muted/60 inline-flex h-7 w-full overflow-x-auto rounded-lg border p-0.5 sm:h-8 sm:w-auto'>
            {MODEL_ANALYTICS_CHART_OPTIONS.map((tab) => (
              <button
                key={tab.value}
                type='button'
                onClick={() => setActiveTab(tab.value)}
                className={`shrink-0 rounded-md px-3 text-xs font-medium transition-colors ${
                  activeTab === tab.value
                    ? 'bg-background text-foreground shadow-sm'
                    : 'text-muted-foreground hover:text-foreground'
                }`}
              >
                {t(tab.labelKey)}
              </button>
            ))}
          </div>
        </div>

        <div className='h-[300px] p-1.5 sm:h-96 sm:p-2'>
          {themeReady && spec && (
            <VChart
              key={chartKey}
              spec={{
                ...spec,
                theme: resolvedTheme === 'dark' ? 'dark' : 'light',
                background: 'transparent',
              }}
              option={VCHART_OPTION}
            />
          )}
        </div>
      </div>

      <div className='bg-card overflow-hidden rounded-lg border'>
        <div className='flex flex-wrap items-center justify-between gap-2 border-b px-4 py-3 sm:px-5'>
          <div className='flex items-center gap-2'>
            <h3 className='text-sm font-semibold sm:text-base'>
              {t('Model Usage Summary')}
            </h3>
            <span className='text-muted-foreground text-xs'>
              {t('{{count}} records', { count: modelSummaryRows.length })}
            </span>
          </div>
          <Button
            variant='outline'
            size='sm'
            onClick={handleExportCsv}
            disabled={modelSummaryRows.length === 0}
            className='h-8 gap-1.5 text-xs'
          >
            <Download className='size-3.5' aria-hidden='true' />
            {t('Export CSV')}
          </Button>
        </div>
        {modelSummaryContent}
      </div>
    </div>
  )
}
