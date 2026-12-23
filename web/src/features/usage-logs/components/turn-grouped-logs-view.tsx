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
import type { Table as TanstackTable } from '@tanstack/react-table'
import { ChevronRight, Layers, MessageSquareText } from 'lucide-react'
import { type ReactNode, useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'

import { DataTablePagination } from '@/components/data-table'
import { Dialog } from '@/components/dialog'
import { EmptyState } from '@/components/empty-state'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Skeleton } from '@/components/ui/skeleton'
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table'
import { toIntlLocale } from '@/i18n/languages'
import dayjs from '@/lib/dayjs'
import { formatNumber, formatQuota } from '@/lib/format'
import { cn } from '@/lib/utils'

import type { UsageLog } from '../data/schema'
import { groupLogsIntoTurns, type LogTurnGroup } from '../lib/turn-grouping'
import { CommonLogsFilterBar } from './common-logs-filter-bar'
import { DetailsDialog } from './dialogs/details-dialog'
import { ModelBadge } from './model-badge'
import { useUsageLogsContext } from './usage-logs-provider'

const SKELETON_ROW_KEYS = [
  'turn-skeleton-1',
  'turn-skeleton-2',
  'turn-skeleton-3',
  'turn-skeleton-4',
  'turn-skeleton-5',
] as const

interface TurnGroupedLogsViewProps {
  table: TanstackTable<Record<string, unknown>>
  logs: UsageLog[]
  isLoading: boolean
  isFetching: boolean
  isAdmin: boolean
  isRoot: boolean
  compactPagination: boolean
}

export function TurnGroupedLogsView(props: TurnGroupedLogsViewProps) {
  const { t, i18n } = useTranslation()
  const { sensitiveVisible } = useUsageLogsContext()
  const locale = toIntlLocale(i18n.resolvedLanguage || i18n.language)
  const [selectedTurn, setSelectedTurn] = useState<LogTurnGroup | null>(null)
  const [inspectedStep, setInspectedStep] = useState<UsageLog | null>(null)

  const turns = useMemo(() => groupLogsIntoTurns(props.logs), [props.logs])

  let tableContent: ReactNode
  if (props.isLoading) {
    tableContent = (
      <div className='space-y-2 p-4'>
        {SKELETON_ROW_KEYS.map((key) => (
          <Skeleton key={key} className='h-11 w-full' />
        ))}
      </div>
    )
  } else if (turns.length === 0) {
    tableContent = (
      <EmptyState
        title={t('No Logs Found')}
        description={t(
          'No usage logs available. Logs will appear here once API calls are made.'
        )}
        className='min-h-56'
      />
    )
  } else {
    tableContent = (
      <Table className='text-[13px]'>
        <TableHeader>
          <TableRow>
            <TableHead className='w-44'>{t('Time')}</TableHead>
            <TableHead className='w-36'>{t('Token')}</TableHead>
            <TableHead className='w-44'>{t('Model')}</TableHead>
            <TableHead className='w-36 text-right'>{t('Tokens')}</TableHead>
            <TableHead className='w-24 text-right'>{t('Duration')}</TableHead>
            <TableHead>{t('Conversation')}</TableHead>
            <TableHead className='w-10' />
          </TableRow>
        </TableHeader>
        <TableBody>
          {turns.map((turn) => {
            const latest = turn.latestLog
            const tokenLabel = sensitiveVisible
              ? latest.token_name || '-'
              : '••••'
            const groupLabel = sensitiveVisible ? latest.group || '' : '••••'
            const promptPreview =
              turn.promptText.replaceAll(/\s+/g, ' ').trim() ||
              latest.content ||
              '—'
            const replyPreview = turn.finalCompletionText
              .replaceAll(/\s+/g, ' ')
              .trim()

            return (
              <TableRow
                key={turn.id}
                className='hover:bg-muted/40 cursor-pointer'
                onClick={() => setSelectedTurn(turn)}
              >
                <TableCell className='whitespace-nowrap'>
                  <div className='font-mono text-xs'>
                    {dayjs
                      .unix(turn.latestCreatedAt)
                      .format('YYYY-MM-DD HH:mm:ss')}
                  </div>
                  {turn.stepCount > 1 && (
                    <Badge
                      variant='secondary'
                      className='mt-1 gap-1 px-1.5 py-0 text-[11px] font-normal'
                    >
                      <Layers className='size-3' aria-hidden='true' />
                      {t('{{count}} API calls', {
                        count: turn.stepCount,
                      })}
                    </Badge>
                  )}
                </TableCell>
                <TableCell>
                  <div className='max-w-36 truncate font-medium'>
                    {tokenLabel}
                  </div>
                  {groupLabel && (
                    <div className='text-muted-foreground text-xs'>
                      {groupLabel}
                    </div>
                  )}
                </TableCell>
                <TableCell>
                  <div className='flex items-center gap-1'>
                    {turn.models[0] ? (
                      <ModelBadge modelName={turn.models[0]} />
                    ) : (
                      <span className='text-muted-foreground'>—</span>
                    )}
                    {turn.models.length > 1 && (
                      <Badge variant='outline' className='text-[11px]'>
                        +{turn.models.length - 1}
                      </Badge>
                    )}
                  </div>
                </TableCell>
                <TableCell className='text-right font-mono whitespace-nowrap'>
                  <div>
                    {formatNumber(turn.totalPromptTokens, locale)} /{' '}
                    {formatNumber(turn.totalCompletionTokens, locale)}
                  </div>
                  <div className='text-muted-foreground text-xs'>
                    {formatQuota(turn.totalQuota)}
                  </div>
                </TableCell>
                <TableCell className='text-right font-mono whitespace-nowrap'>
                  {turn.totalUseTime}s
                </TableCell>
                <TableCell className='max-w-md'>
                  <div className='truncate font-medium'>{promptPreview}</div>
                  {replyPreview && (
                    <div className='text-muted-foreground mt-0.5 truncate text-xs'>
                      {replyPreview}
                    </div>
                  )}
                </TableCell>
                <TableCell className='text-right'>
                  <ChevronRight
                    className='text-muted-foreground size-4'
                    aria-hidden='true'
                  />
                </TableCell>
              </TableRow>
            )
          })}
        </TableBody>
      </Table>
    )
  }

  return (
    <div className='flex h-full min-h-0 flex-col gap-3'>
      <CommonLogsFilterBar table={props.table} />

      <div className='flex min-h-0 flex-1 flex-col overflow-hidden rounded-lg border'>
        <div
          className={cn(
            'min-h-0 flex-1 overflow-auto transition-opacity',
            props.isFetching && !props.isLoading && 'opacity-70'
          )}
        >
          {tableContent}
        </div>

        <div className='flex flex-wrap items-center justify-between gap-2 border-t px-3 py-2 sm:px-4'>
          <span className='text-muted-foreground text-xs'>
            {t(
              'Consecutive API calls from the same token with identical user prompt within 2 minutes are grouped into one turn.'
            )}
          </span>
          <DataTablePagination
            table={props.table}
            compact={props.compactPagination}
          />
        </div>
      </div>

      <Dialog
        open={selectedTurn !== null}
        onOpenChange={(open) => {
          if (!open) setSelectedTurn(null)
        }}
        title={t('Conversation Turn Details')}
        description={
          selectedTurn
            ? `${dayjs.unix(selectedTurn.earliestCreatedAt).format('YYYY-MM-DD HH:mm:ss')} · ${t('{{count}} API calls', { count: selectedTurn.stepCount })}`
            : undefined
        }
        contentClassName='sm:max-w-3xl'
        contentHeight='min(75vh, 720px)'
      >
        {selectedTurn && (
          <div className='space-y-4 text-sm'>
            <div className='bg-muted/30 grid grid-cols-2 gap-3 rounded-lg border p-3 sm:grid-cols-4'>
              <div>
                <div className='text-muted-foreground text-xs'>
                  {t('API Calls')}
                </div>
                <div className='mt-0.5 font-mono font-semibold'>
                  {selectedTurn.stepCount}
                </div>
              </div>
              <div>
                <div className='text-muted-foreground text-xs'>
                  {t('Tokens')}
                </div>
                <div className='mt-0.5 font-mono font-semibold'>
                  {formatNumber(selectedTurn.totalPromptTokens, locale)} /{' '}
                  {formatNumber(selectedTurn.totalCompletionTokens, locale)}
                </div>
              </div>
              <div>
                <div className='text-muted-foreground text-xs'>
                  {t('Duration')}
                </div>
                <div className='mt-0.5 font-mono font-semibold'>
                  {selectedTurn.totalUseTime}s
                </div>
              </div>
              <div>
                <div className='text-muted-foreground text-xs'>
                  {t('Quota')}
                </div>
                <div className='mt-0.5 font-mono font-semibold'>
                  {formatQuota(selectedTurn.totalQuota)}
                </div>
              </div>
            </div>

            <div className='space-y-1.5'>
              <div className='flex items-center gap-1.5 text-xs font-semibold'>
                <MessageSquareText className='size-3.5' aria-hidden='true' />
                {t('User Prompt')}
              </div>
              <pre className='bg-muted/40 max-h-48 overflow-auto rounded-md border p-3 font-mono text-xs whitespace-pre-wrap break-words'>
                {selectedTurn.promptText || '—'}
              </pre>
            </div>

            {selectedTurn.finalCompletionText && (
              <div className='space-y-1.5'>
                <div className='text-xs font-semibold'>
                  {t('Final Assistant Reply')}
                </div>
                <pre className='bg-muted/40 max-h-56 overflow-auto rounded-md border p-3 font-mono text-xs whitespace-pre-wrap break-words'>
                  {selectedTurn.finalCompletionText}
                </pre>
              </div>
            )}

            <div className='space-y-2'>
              <div className='text-xs font-semibold'>
                {t('Underlying API Call Steps')} ({selectedTurn.steps.length})
              </div>
              <div className='divide-y rounded-md border'>
                {selectedTurn.steps.map((step, index) => (
                  <div
                    key={step.id}
                    className='flex flex-wrap items-center justify-between gap-2 px-3 py-2 text-xs'
                  >
                    <div className='flex flex-wrap items-center gap-2'>
                      <Badge variant='outline' className='font-mono'>
                        #{index + 1}
                      </Badge>
                      <span className='text-muted-foreground font-mono'>
                        {dayjs.unix(step.created_at).format('HH:mm:ss')}
                      </span>
                      <span className='font-medium'>{step.model_name}</span>
                      <span className='text-muted-foreground font-mono'>
                        {formatNumber(step.prompt_tokens, locale)} /{' '}
                        {formatNumber(step.completion_tokens, locale)} ·{' '}
                        {step.use_time}s
                      </span>
                    </div>
                    <Button
                      type='button'
                      variant='ghost'
                      size='sm'
                      className='h-7 px-2 text-xs'
                      onClick={() => setInspectedStep(step)}
                    >
                      {t('Inspect Call')}
                    </Button>
                  </div>
                ))}
              </div>
            </div>
          </div>
        )}
      </Dialog>

      {inspectedStep && (
        <DetailsDialog
          log={inspectedStep}
          isAdmin={props.isAdmin}
          isRoot={props.isRoot}
          open={inspectedStep !== null}
          onOpenChange={(open) => {
            if (!open) setInspectedStep(null)
          }}
        />
      )}
    </div>
  )
}

