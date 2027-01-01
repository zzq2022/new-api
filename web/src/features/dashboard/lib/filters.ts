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
  DEFAULT_TIME_GRANULARITY,
  DEFAULT_TIME_RANGE_DAYS,
  EMPTY_DASHBOARD_FILTERS,
  TIME_GRANULARITY_STORAGE_KEY,
  TIME_RANGE_BY_GRANULARITY,
} from '@/features/dashboard/constants'
import type { DashboardFilters } from '@/features/dashboard/types'
import { getCalendarDateRange, type TimeGranularity } from '@/lib/time'

export function normalizeDashboardFilters(
  filters: DashboardFilters,
  fallbackDays = DEFAULT_TIME_RANGE_DAYS
): DashboardFilters {
  const username = filters.username?.trim() || undefined
  const group = filters.group?.trim() || undefined
  if (filters.selected_range !== null) {
    return {
      selected_range: filters.selected_range,
      time_granularity: filters.time_granularity,
      username,
      group,
    }
  }
  if (!filters.start_timestamp && !filters.end_timestamp) {
    return {
      selected_range: fallbackDays,
      time_granularity: filters.time_granularity,
      username,
      group,
    }
  }
  return {
    selected_range: null,
    start_timestamp: filters.start_timestamp,
    end_timestamp: filters.end_timestamp,
    time_granularity: filters.time_granularity,
    username,
    group,
  }
}

export function getSavedGranularity(
  override?: TimeGranularity
): TimeGranularity {
  if (override) return override
  return DEFAULT_TIME_GRANULARITY
}

export function saveGranularity(granularity: TimeGranularity): void {
  if (typeof window === 'undefined') return
  localStorage.setItem(TIME_GRANULARITY_STORAGE_KEY, granularity)
}

export function getDefaultDays(granularity?: TimeGranularity): number {
  if (!granularity) return DEFAULT_TIME_RANGE_DAYS
  return TIME_RANGE_BY_GRANULARITY[getSavedGranularity(granularity)]
}

export function buildDefaultDashboardFilters(): DashboardFilters {
  return {
    ...EMPTY_DASHBOARD_FILTERS,
    selected_range: DEFAULT_TIME_RANGE_DAYS,
    time_granularity: DEFAULT_TIME_GRANULARITY,
  }
}

export function resolveDashboardTimeRange(
  filters: DashboardFilters | undefined,
  fallbackDays = DEFAULT_TIME_RANGE_DAYS
): {
  start_timestamp: number
  end_timestamp: number
  invalidRange: boolean
} {
  const selectedRange = filters?.selected_range
  if (selectedRange !== undefined && selectedRange !== null) {
    const { start, end } = getCalendarDateRange(selectedRange)
    return {
      start_timestamp: Math.floor(start.getTime() / 1000),
      end_timestamp: Math.floor(end.getTime() / 1000),
      invalidRange: false,
    }
  }

  const fallback = getCalendarDateRange(fallbackDays)
  const start = filters?.start_timestamp ?? fallback.start
  const end = filters?.end_timestamp ?? fallback.end
  const startTs = Math.floor(start.getTime() / 1000)
  const endTs = Math.floor(end.getTime() / 1000)
  return {
    start_timestamp: startTs,
    end_timestamp: endTs,
    invalidRange: startTs > endTs,
  }
}

export function buildQueryParams(
  timeRange: { start_timestamp: number; end_timestamp: number },
  filters?: {
    time_granularity?: TimeGranularity
    username?: string
    group?: string
  }
): {
  start_timestamp: number
  end_timestamp: number
  default_time: string
  username?: string
  group?: string
} {
  return {
    ...timeRange,
    default_time: getSavedGranularity(filters?.time_granularity),
    ...(filters?.username && { username: filters.username }),
    ...(filters?.group?.trim() && { group: filters.group.trim() }),
  }
}
