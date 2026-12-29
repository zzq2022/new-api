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
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { getDashboardSectionNavItems } from '@/features/dashboard/section-registry'
import { api } from '@/lib/api'
import { ROLE } from '@/lib/roles'
import { formatDate } from '@/lib/time'
import { useAuthStore } from '@/stores/auth-store'

import { KeyCharts } from '../key-charts'

const chart = vi.hoisted(() =>
  vi.fn(
    (_props: {
      spec: {
        data: { id: string; values: Record<string, unknown>[] }[]
        title?: { text?: string; subtext?: string }
      }
    }) => null
  )
)

vi.mock('@visactor/react-vchart', () => ({ VChart: chart }))
vi.mock('@visactor/vchart', () => ({
  ThemeManager: { setCurrentTheme: vi.fn() },
}))

let client: QueryClient

beforeEach(() => {
  chart.mockClear()
  client = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  })
})

afterEach(() => {
  client.clear()
  useAuthStore.setState(useAuthStore.getInitialState(), true)
  vi.restoreAllMocks()
})

type CapturedDownload = { filename: string; blob: Blob }

function captureDownloads() {
  const downloads: CapturedDownload[] = []
  let currentBlob: Blob | null = null
  vi.spyOn(URL, 'createObjectURL').mockImplementation((obj: Blob | MediaSource) => {
    currentBlob = obj as Blob
    return 'blob:test-download'
  })
  vi.spyOn(URL, 'revokeObjectURL').mockImplementation(() => {})
  vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function (
    this: HTMLAnchorElement
  ) {
    if (currentBlob) {
      downloads.push({ filename: this.download, blob: currentBlob })
    }
  })
  return downloads
}

function readBlobText(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.addEventListener('load', () => resolve(String(reader.result ?? '')))
    reader.addEventListener('error', () => reject(reader.error))
    reader.readAsText(blob)
  })
}

describe('KeyCharts', () => {
  it('fetches self key stats, renders detail table with tokens, switches metric, and exports CSV', async () => {
    useAuthStore
      .getState()
      .auth.setUser({ id: 1, username: 'alice', role: ROLE.USER })
    const getSpy = vi.spyOn(api, 'get').mockResolvedValue({
      data: {
        success: true,
        data: [
          {
            token_id: 10,
            apikey_name: 'Research Key',
            token_name: 'res-1',
            created_at: 1700000000,
            count: 8,
            token_used: 12345,
            quota: 500000,
          },
          {
            token_id: 11,
            apikey_name: '',
            token_name: 'cli-token',
            created_at: 1700000000,
            count: 3,
            token_used: 456,
            quota: 100000,
          },
        ],
      },
    })

    const downloads = captureDownloads()
    const onOptionsChange = vi.fn()
    render(
      <QueryClientProvider client={client}>
        <KeyCharts
          filters={{
            time_granularity: 'day',
            selected_range: 7,
          }}
          options={{
            topKeyLimit: 10,
            metric: 'requests',
          }}
          onOptionsChange={onOptionsChange}
        />
      </QueryClientProvider>
    )

    expect(
      await screen.findByText('User Key Call Count Trend')
    ).toBeVisible()
    expect(screen.getByText('User Key Usage Summary')).toBeVisible()
    expect(screen.queryByRole('tab', { name: '7 Days' })).toBeNull()
    expect(screen.queryByRole('button', { name: 'Date Range' })).toBeNull()

    const expectedDate = formatDate(1700000000)
    const table = await screen.findByRole('table')
    expect(within(table).getByText('Date')).toBeVisible()
    expect(within(table).getAllByText(expectedDate)).toHaveLength(2)
    expect(within(table).getByText('Research Key')).toBeVisible()
    expect(within(table).getByText('12,345')).toBeVisible()
    expect(within(table).getByText('cli-token')).toBeVisible()
    expect(within(table).getByText('456')).toBeVisible()
    expect(within(table).getByText('12,801')).toBeVisible()

    expect(getSpy).toHaveBeenCalledWith(
      '/api/data/keys/self',
      expect.objectContaining({
        params: expect.objectContaining({
          start_timestamp: expect.any(Number),
          end_timestamp: expect.any(Number),
        }),
      })
    )

    await waitFor(() => {
      expect(chart).toHaveBeenCalledTimes(1)
    })

    const trendSpec = chart.mock.calls[0][0].spec
    expect(trendSpec.title?.text).toBe('User Key Call Count Trend')
    expect(trendSpec.data[0].values).toEqual([
      { Time: '11-14', KeyName: 'Research Key', Value: 8 },
      { Time: '11-14', KeyName: 'cli-token', Value: 3 },
    ])

    await userEvent.click(screen.getByRole('button', { name: 'Export' }))
    expect(downloads).toHaveLength(1)
    expect(downloads[0].filename).toMatch(/^api-key-usage-\d{8}-\d{8}\.csv$/)
    expect(downloads[0].blob.type).toBe('text/csv;charset=utf-8')
    const csv = await readBlobText(downloads[0].blob)
    expect(csv).toContain('"Date","API Key Name","Tokens","Requests"')
    expect(csv).not.toContain('"Quota"')
    expect(csv).toContain(`"${expectedDate}","Research Key","12345","8"`)
    expect(csv).toContain(`"${expectedDate}","cli-token","456","3"`)

    expect(screen.queryByRole('tab', { name: 'By quota' })).toBeNull()
    expect(within(table).queryByText('Quota')).toBeNull()

    await userEvent.click(screen.getByRole('tab', { name: 'By tokens' }))
    expect(onOptionsChange).toHaveBeenCalledWith({
      topKeyLimit: 10,
      metric: 'tokens',
    })

    await userEvent.click(screen.getByRole('tab', { name: 'Top 5' }))
    expect(onOptionsChange).toHaveBeenCalledWith({
      topKeyLimit: 5,
      metric: 'requests',
    })
  })

  it('uses custom start/end timestamps from shared filters and renders query errors', async () => {
    useAuthStore
      .getState()
      .auth.setUser({ id: 2, username: 'alice', role: ROLE.USER })
    const startTime = new Date('2026-01-02T00:00:00Z')
    const endTime = new Date('2026-01-05T23:59:59Z')
    const getSpy = vi.spyOn(api, 'get').mockResolvedValue({
      data: {
        success: false,
        message: 'The time range cannot exceed 7 days',
      },
    })

    render(
      <QueryClientProvider client={client}>
        <KeyCharts
          filters={{
            time_granularity: 'day',
            selected_range: null,
            start_timestamp: startTime,
            end_timestamp: endTime,
          }}
          options={{
            topKeyLimit: 10,
            metric: 'requests',
          }}
          onOptionsChange={vi.fn()}
        />
      </QueryClientProvider>
    )

    await waitFor(() => {
      expect(getSpy).toHaveBeenCalledWith('/api/data/keys/self', {
        params: {
          start_timestamp: Math.floor(startTime.getTime() / 1000),
          end_timestamp: Math.floor(endTime.getTime() / 1000),
        },
      })
    })

    expect(
      await screen.findAllByText('The time range cannot exceed 7 days')
    ).toHaveLength(2)
  })

  it('fetches global or username-filtered key stats for admins and exposes keys section for all roles', async () => {
    useAuthStore
      .getState()
      .auth.setUser({ id: 1, username: 'admin', role: ROLE.ADMIN })
    const getSpy = vi.spyOn(api, 'get').mockResolvedValue({
      data: { success: true, data: [] },
    })

    render(
      <QueryClientProvider client={client}>
        <KeyCharts
          filters={{
            time_granularity: 'hour',
            selected_range: 1,
            username: 'zzq02',
          }}
          options={{
            topKeyLimit: 10,
            metric: 'tokens',
          }}
          onOptionsChange={vi.fn()}
        />
      </QueryClientProvider>
    )

    await waitFor(() => {
      expect(getSpy).toHaveBeenCalledWith('/api/data/keys', {
        params: {
          start_timestamp: expect.any(Number),
          end_timestamp: expect.any(Number),
          username: 'zzq02',
        },
      })
    })

    expect(screen.getByRole('button', { name: 'Export' })).toBeDisabled()

    const identityT = ((key: string) => key) as unknown as Parameters<
      typeof getDashboardSectionNavItems
    >[0]
    const userSectionItems = getDashboardSectionNavItems(identityT, {
      isAdmin: false,
    })
    const adminSectionItems = getDashboardSectionNavItems(identityT, {
      isAdmin: true,
    })

    for (const items of [userSectionItems, adminSectionItems]) {
      expect(items).toEqual([
        { title: 'Model Call Analytics', url: '/dashboard/models' },
        { title: 'User Call Analytics', url: '/dashboard/keys' },
        { title: 'Group Call Analytics', url: '/dashboard/groups' },
      ])
    }
  })

  it('paginates summary rows at 10 per page while keeping full totals and full CSV export', async () => {
    useAuthStore
      .getState()
      .auth.setUser({ id: 1, username: 'alice', role: ROLE.USER })
    const rows = Array.from({ length: 12 }, (_, index) => {
      const rank = index + 1
      return {
        token_id: 100 + rank,
        apikey_name: `Key-${String(rank).padStart(2, '0')}`,
        token_name: `k-${rank}`,
        created_at: 1700000000,
        count: 100 - rank,
        token_used: 1000,
        quota: 50000,
      }
    })
    vi.spyOn(api, 'get').mockResolvedValue({
      data: { success: true, data: rows },
    })

    const downloads = captureDownloads()
    render(
      <QueryClientProvider client={client}>
        <KeyCharts
          filters={{
            time_granularity: 'day',
            selected_range: 7,
          }}
          options={{
            topKeyLimit: 10,
            metric: 'requests',
          }}
          onOptionsChange={vi.fn()}
        />
      </QueryClientProvider>
    )

    const table = await screen.findByRole('table')
    // Page 1 shows first 10 rows (Key-01 .. Key-10), not Key-11 / Key-12
    expect(within(table).getByText('Key-01')).toBeVisible()
    expect(within(table).getByText('Key-10')).toBeVisible()
    expect(within(table).queryByText('Key-11')).toBeNull()
    expect(within(table).queryByText('Key-12')).toBeNull()
    // Footer total reflects all 12 rows (12 * 1000 = 12,000 tokens)
    expect(within(table).getByText('12,000')).toBeVisible()

    // Navigate to page 2
    await userEvent.click(screen.getByRole('button', { name: 'Go to next page' }))
    expect(within(table).getByText('Key-11')).toBeVisible()
    expect(within(table).getByText('Key-12')).toBeVisible()
    expect(within(table).queryByText('Key-01')).toBeNull()

    // CSV export still contains all 12 rows
    await userEvent.click(screen.getByRole('button', { name: 'Export' }))
    expect(downloads).toHaveLength(1)
    const csv = await readBlobText(downloads[0].blob)
    expect(csv).toContain('"Key-01"')
    expect(csv).toContain('"Key-12"')
  })
})
