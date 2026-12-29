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
import { getRouteApi, useNavigate } from '@tanstack/react-router'
import { Calendar, Eye, EyeOff } from 'lucide-react'
import { useState, useCallback, useMemo, lazy, Suspense } from 'react'
import { useTranslation } from 'react-i18next'

import { SectionPageLayout } from '@/components/layout'
import { FadeIn } from '@/components/page-transition'
import { Button } from '@/components/ui/button'
import { Skeleton } from '@/components/ui/skeleton'
import { Tabs, TabsList, TabsTrigger } from '@/components/ui/tabs'
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from '@/components/ui/tooltip'
import dayjs from '@/lib/dayjs'
import { ROLE } from '@/lib/roles'
import { cn } from '@/lib/utils'
import { useAuthStore } from '@/stores/auth-store'

import { ModelsFilter } from './components/models/models-filter-dialog'
import { OverviewDashboard } from './components/overview/overview-dashboard'
import { DEFAULT_TIME_GRANULARITY, TIME_RANGE_PRESETS } from './constants'
import {
  buildDefaultDashboardFilters,
  getDefaultDays,
  getSavedGranularity,
} from './lib'
import {
  type DashboardSectionId,
  DASHBOARD_DEFAULT_SECTION,
  DASHBOARD_HIDDEN_SECTIONS,
  DASHBOARD_SECTION_IDS,
} from './section-registry'
import type {
  DashboardFilters,
  GroupChartOptions,
  KeyChartOptions,
  QuotaDataItem,
  UserChartsFilters,
} from './types'

const route = getRouteApi('/_authenticated/dashboard/$section')

const PRIMARY_STAT_FALLBACK_KEYS = ['tokens', 'count'] as const
const SECONDARY_STAT_FALLBACK_KEYS = [
  'daily-avg-tokens',
  'peak-day-tokens',
  'daily-avg-count',
  'daily-active-users',
  'peak-concurrency',
] as const
const PERFORMANCE_METRIC_FALLBACK_KEYS = [
  'success-rate',
  'average-latency',
  'throughput',
] as const
const PERFORMANCE_MODEL_FALLBACK_KEYS = [
  'primary-model',
  'secondary-model',
] as const

const LazyLogStatCards = lazy(() =>
  import('./components/models/log-stat-cards').then((m) => ({
    default: m.LogStatCards,
  }))
)

const LazyModelCharts = lazy(() =>
  import('./components/models/model-charts').then((m) => ({
    default: m.ModelCharts,
  }))
)

const LazyConsumptionDistributionChart = lazy(() =>
  import('./components/models/consumption-distribution-chart').then((m) => ({
    default: m.ConsumptionDistributionChart,
  }))
)

const LazyPerformanceOverview = lazy(() =>
  import('./components/models/performance-overview').then((m) => ({
    default: m.PerformanceOverview,
  }))
)

const LazyUserCharts = lazy(() =>
  import('./components/users/user-charts').then((m) => ({
    default: m.UserCharts,
  }))
)

const LazyKeyCharts = lazy(() =>
  import('./components/keys/key-charts').then((m) => ({
    default: m.KeyCharts,
  }))
)

const LazyGroupCharts = lazy(() =>
  import('./components/groups/group-charts').then((m) => ({
    default: m.GroupCharts,
  }))
)

const LazyFlowCharts = lazy(() =>
  import('./components/flow/flow-charts').then((m) => ({
    default: m.FlowCharts,
  }))
)

function LogStatCardsFallback() {
  return (
    <div className='overflow-hidden rounded-lg border'>
      <div className='divide-border/60 grid min-w-0 grid-cols-2 divide-x'>
        {PRIMARY_STAT_FALLBACK_KEYS.map((key) => (
          <div key={key} className='min-w-0 px-3 py-3 sm:px-4 sm:py-4'>
            <div className='flex items-center gap-1.5 sm:gap-2'>
              <Skeleton className='size-5 rounded-md sm:size-7' />
              <Skeleton className='h-4 w-20' />
            </div>
            <Skeleton className='mt-2 h-6 w-16 sm:h-7 sm:w-20' />
            <Skeleton className='mt-1 hidden h-3.5 w-24 md:block' />
          </div>
        ))}
      </div>
      <div className='bg-muted/20 divide-border/60 grid min-w-0 grid-cols-2 divide-x divide-y border-t lg:grid-cols-5 lg:divide-y-0'>
        {SECONDARY_STAT_FALLBACK_KEYS.map((key, index) => (
          <div
            key={key}
            className={cn(
              'min-w-0 px-3 py-2.5 sm:px-4 sm:py-3',
              index === SECONDARY_STAT_FALLBACK_KEYS.length - 1 &&
                'col-span-2 lg:col-span-1'
            )}
          >
            <div className='flex items-center gap-1.5 sm:gap-2'>
              <Skeleton className='size-5 rounded-md' />
              <Skeleton className='h-4 w-16' />
            </div>
            <Skeleton className='mt-2 h-5 w-16 sm:h-6 sm:w-20' />
          </div>
        ))}
      </div>
      <div className='border-t px-3 py-2'>
        <Skeleton className='h-4 w-full max-w-md' />
      </div>
    </div>
  )
}

function ModelChartsFallback() {
  return (
    <div className='overflow-hidden rounded-lg border'>
      <div className='flex items-center justify-between border-b px-4 py-3 sm:px-5'>
        <Skeleton className='h-5 w-32' />
        <Skeleton className='h-8 w-72' />
      </div>
      <div className='h-96 p-2'>
        <Skeleton className='h-full w-full' />
      </div>
    </div>
  )
}

function PerformanceOverviewFallback() {
  return (
    <div className='overflow-hidden rounded-lg border'>
      <div className='flex flex-wrap items-center gap-x-6 gap-y-2 px-4 py-3 sm:px-5'>
        <div className='flex items-center gap-2'>
          <Skeleton className='h-4 w-24' />
        </div>
        {PERFORMANCE_METRIC_FALLBACK_KEYS.map((key) => (
          <div key={key} className='flex items-center gap-1.5'>
            <Skeleton className='h-3 w-14' />
            <Skeleton className='h-4 w-16' />
          </div>
        ))}
        <div className='ml-auto flex items-center gap-2'>
          {PERFORMANCE_MODEL_FALLBACK_KEYS.map((key) => (
            <Skeleton key={key} className='h-5 w-28 rounded-full' />
          ))}
        </div>
      </div>
    </div>
  )
}

const SECTION_META: Record<DashboardSectionId, { titleKey: string }> = {
  overview: {
    titleKey: 'Overview',
  },
  models: {
    titleKey: 'Model Call Analytics',
  },
  flow: {
    titleKey: 'Flow',
  },
  keys: {
    titleKey: 'User Call Analytics',
  },
  groups: {
    titleKey: 'Group Call Analytics',
  },
  users: {
    titleKey: 'User Analytics',
  },
}

export function Dashboard() {
  const { t } = useTranslation()
  const navigate = useNavigate()
  const params = route.useParams()
  const userRole = useAuthStore((state) => state.auth.user?.role)
  const activeSection = (params.section ??
    DASHBOARD_DEFAULT_SECTION) as DashboardSectionId

  const [modelData, setModelData] = useState<QuotaDataItem[]>([])
  const [dataLoading, setDataLoading] = useState(false)
  const [dashboardFilters, setDashboardFilters] = useState<DashboardFilters>(
    () => buildDefaultDashboardFilters()
  )
  const [userChartsFilters, setUserChartsFilters] = useState<UserChartsFilters>(
    () => {
      const granularity = getSavedGranularity()
      return {
        timeGranularity: granularity,
        selectedRange: getDefaultDays(granularity),
        topUserLimit: 10,
      }
    }
  )
  const [keyChartOptions, setKeyChartOptions] = useState<KeyChartOptions>({
    topKeyLimit: 10,
    metric: 'tokens',
  })
  const [groupChartOptions, setGroupChartOptions] = useState<GroupChartOptions>(
    {
      topGroupLimit: 10,
      metric: 'tokens',
      chartView: 'trend',
      tableMode: 'summary',
    }
  )
  const [flowSensitiveVisible, setFlowSensitiveVisible] = useState(true)

  const handleFilterChange = useCallback((filters: DashboardFilters) => {
    setDashboardFilters(filters)
  }, [])

  const handleQuickRangeSelect = useCallback((days: number) => {
    setDashboardFilters((prev) => ({
      ...prev,
      selected_range: days,
      start_timestamp: undefined,
      end_timestamp: undefined,
      time_granularity: days <= 1 ? 'hour' : 'day',
    }))
  }, [])

  const handleResetFilters = useCallback(() => {
    setDashboardFilters(buildDefaultDashboardFilters())
  }, [])

  const handleDataUpdate = useCallback(
    (data: QuotaDataItem[], loading: boolean) => {
      setModelData(data)
      setDataLoading(loading)
    },
    []
  )

  const meta = SECTION_META[activeSection] ?? SECTION_META.overview
  const isAdmin = Boolean(userRole && userRole >= ROLE.ADMIN)
  const visibleSections = useMemo(
    () =>
      DASHBOARD_SECTION_IDS.filter(
        (section) =>
          section !== 'overview' &&
          !DASHBOARD_HIDDEN_SECTIONS.has(section) &&
          (section !== 'users' || isAdmin)
      ),
    [isAdmin]
  )
  const handleSectionChange = useCallback(
    (section: string) => {
      void navigate({
        to: '/dashboard/$section',
        params: { section: section as DashboardSectionId },
      })
    },
    [navigate]
  )
  const showSectionTabs =
    activeSection !== 'overview' && visibleSections.length > 1
  const activeRangeSummary = useMemo(() => {
    if (dashboardFilters.selected_range !== null) {
      const preset = TIME_RANGE_PRESETS.find(
        (item) => item.days === dashboardFilters.selected_range
      )
      return preset ? t(preset.label) : ''
    }
    const startText = dashboardFilters.start_timestamp
      ? dayjs(dashboardFilters.start_timestamp).format('YYYY-MM-DD HH:mm')
      : '-'
    const endText = dashboardFilters.end_timestamp
      ? dayjs(dashboardFilters.end_timestamp).format('YYYY-MM-DD HH:mm')
      : '-'
    return `${startText} ~ ${endText}`
  }, [dashboardFilters, t])

  const modelActions =
    activeSection === 'models' ||
    activeSection === 'keys' ||
    activeSection === 'groups' ? (
      <>
        <div className='bg-muted/60 inline-flex h-8 items-center rounded-md border p-0.5'>
          {TIME_RANGE_PRESETS.map((preset) => (
            <button
              key={preset.days}
              type='button'
              onClick={() => handleQuickRangeSelect(preset.days)}
              className={cn(
                'h-7 rounded-sm px-2.5 text-xs font-medium transition-colors',
                dashboardFilters.selected_range === preset.days
                  ? 'bg-background text-foreground shadow-sm'
                  : 'text-muted-foreground hover:text-foreground'
              )}
            >
              {t(preset.label)}
            </button>
          ))}
        </div>
        {(dashboardFilters.selected_range === null ||
          Boolean(dashboardFilters.group?.trim()) ||
          (isAdmin && Boolean(dashboardFilters.username?.trim()))) && (
          <span className='text-muted-foreground bg-muted/60 inline-flex h-8 items-center gap-1.5 rounded-md border px-2.5 text-xs'>
            <Calendar className='size-3.5' aria-hidden='true' />
            <span>{activeRangeSummary}</span>
            {activeSection !== 'groups' && dashboardFilters.group?.trim() && (
              <span>
                · {t('Group')}: {dashboardFilters.group.trim()}
              </span>
            )}
            {isAdmin && dashboardFilters.username?.trim() && (
              <span>· {dashboardFilters.username.trim()}</span>
            )}
          </span>
        )}
        <ModelsFilter
          currentFilters={dashboardFilters}
          onFilterChange={handleFilterChange}
          onReset={handleResetFilters}
          titleKey={activeSection === 'models' ? undefined : 'Filters'}
          showGroupFilter={
            activeSection === 'models' || activeSection === 'keys'
          }
        />
      </>
    ) : null
  const flowActions =
    activeSection === 'flow' ? (
      <>
        <Tooltip>
          <TooltipTrigger
            render={
              <Button
                variant='ghost'
                size='icon'
                onClick={() => setFlowSensitiveVisible((prev) => !prev)}
                aria-label={
                  flowSensitiveVisible
                    ? t('Hide sensitive data')
                    : t('Show sensitive data')
                }
                className='text-muted-foreground hover:text-foreground size-8'
              />
            }
          >
            {flowSensitiveVisible ? <Eye /> : <EyeOff />}
          </TooltipTrigger>
          <TooltipContent>
            {flowSensitiveVisible
              ? t('Hide sensitive data')
              : t('Show sensitive data')}
          </TooltipContent>
        </Tooltip>
        <ModelsFilter
          currentFilters={dashboardFilters}
          onFilterChange={handleFilterChange}
          onReset={handleResetFilters}
          titleKey='Flow Filters'
          descriptionKey='Filter the traffic flow view by time range and user.'
        />
      </>
    ) : null
  const sectionActions = modelActions ?? flowActions

  if (activeSection === 'overview') {
    return <OverviewDashboard />
  }

  return (
    <SectionPageLayout>
      <SectionPageLayout.Title>{t(meta.titleKey)}</SectionPageLayout.Title>
      <SectionPageLayout.Content>
        <div className='space-y-3 sm:space-y-4'>
          <div className='flex flex-wrap items-center justify-between gap-1.5 sm:gap-2'>
            {showSectionTabs ? (
              <Tabs value={activeSection} onValueChange={handleSectionChange}>
                <TabsList className='max-w-full flex-wrap justify-start group-data-horizontal/tabs:h-auto'>
                  {visibleSections.map((section) => (
                    <TabsTrigger key={section} value={section}>
                      {t(SECTION_META[section].titleKey)}
                    </TabsTrigger>
                  ))}
                </TabsList>
              </Tabs>
            ) : (
              <div />
            )}
            {sectionActions != null && (
              <div className='flex shrink-0 flex-wrap items-center gap-1.5 sm:gap-2'>
                {sectionActions}
              </div>
            )}
          </div>
          {activeSection === 'models' && (
            <>
              <FadeIn>
                <Suspense fallback={<LogStatCardsFallback />}>
                  <LazyLogStatCards
                    filters={dashboardFilters}
                    onDataUpdate={handleDataUpdate}
                  />
                </Suspense>
              </FadeIn>
              {isAdmin && (
                <FadeIn delay={0.05}>
                  <Suspense fallback={<PerformanceOverviewFallback />}>
                    <LazyPerformanceOverview />
                  </Suspense>
                </FadeIn>
              )}
              <FadeIn delay={0.1}>
                <Suspense fallback={<ModelChartsFallback />}>
                  <LazyConsumptionDistributionChart
                    data={modelData}
                    loading={dataLoading}
                    defaultChartType='bar'
                    timeGranularity={
                      dashboardFilters.time_granularity ||
                      DEFAULT_TIME_GRANULARITY
                    }
                  />
                </Suspense>
              </FadeIn>
              <FadeIn delay={0.15}>
                <Suspense fallback={<ModelChartsFallback />}>
                  <LazyModelCharts
                    data={modelData}
                    loading={dataLoading}
                    defaultChartTab='trend'
                    timeGranularity={
                      dashboardFilters.time_granularity ||
                      DEFAULT_TIME_GRANULARITY
                    }
                  />
                </Suspense>
              </FadeIn>
            </>
          )}
          {activeSection === 'keys' && (
            <FadeIn>
              <Suspense fallback={<ModelChartsFallback />}>
                <LazyKeyCharts
                  filters={dashboardFilters}
                  options={keyChartOptions}
                  onOptionsChange={setKeyChartOptions}
                />
              </Suspense>
            </FadeIn>
          )}
          {activeSection === 'groups' && (
            <FadeIn>
              <Suspense fallback={<ModelChartsFallback />}>
                <LazyGroupCharts
                  filters={dashboardFilters}
                  options={groupChartOptions}
                  onOptionsChange={setGroupChartOptions}
                />
              </Suspense>
            </FadeIn>
          )}
          {activeSection === 'users' && (
            <FadeIn>
              <Suspense fallback={<ModelChartsFallback />}>
                <LazyUserCharts
                  filters={userChartsFilters}
                  onFiltersChange={setUserChartsFilters}
                />
              </Suspense>
            </FadeIn>
          )}
          {activeSection === 'flow' && (
            <FadeIn>
              <Suspense fallback={<ModelChartsFallback />}>
                <LazyFlowCharts
                  filters={dashboardFilters}
                  sensitiveVisible={flowSensitiveVisible}
                />
              </Suspense>
            </FadeIn>
          )}
        </div>
      </SectionPageLayout.Content>
    </SectionPageLayout>
  )
}
