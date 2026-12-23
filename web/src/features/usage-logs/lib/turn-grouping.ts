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
import { LOG_TYPE_ENUM } from '../constants'
import type { UsageLog } from '../data/schema'

/**
 * Maximum gap (in seconds) between adjacent API calls to be grouped
 * into the same logical conversation turn.
 */
export const TURN_GROUP_WINDOW_SECONDS = 120

export interface LogTurnGroup {
  id: number
  latestLog: UsageLog
  earliestCreatedAt: number
  latestCreatedAt: number
  stepCount: number
  /** Sub-calls sorted chronologically (oldest -> newest). */
  steps: UsageLog[]
  totalPromptTokens: number
  totalCompletionTokens: number
  totalQuota: number
  totalUseTime: number
  models: string[]
  promptText: string
  finalCompletionText: string
}

function normalizePromptKey(prompt: string | undefined): string {
  return (prompt ?? '').replaceAll(/\s+/g, ' ').trim()
}

function resolveTokenGroupKey(log: UsageLog): string {
  if (log.token_id && log.token_id > 0) return `id:${log.token_id}`
  return `name:${(log.token_name ?? '').trim()}|user:${log.user_id}`
}

function canMergeIntoTurn(
  existing: LogTurnGroup,
  candidate: UsageLog,
  candidatePromptKey: string
): boolean {
  if (candidate.type !== LOG_TYPE_ENUM.CONSUME || !candidatePromptKey) {
    return false
  }
  if (existing.latestLog.type !== LOG_TYPE_ENUM.CONSUME) {
    return false
  }
  if (normalizePromptKey(existing.promptText) !== candidatePromptKey) {
    return false
  }
  if (
    resolveTokenGroupKey(existing.latestLog) !== resolveTokenGroupKey(candidate)
  ) {
    return false
  }
  const gap = Math.abs(existing.earliestCreatedAt - candidate.created_at)
  return gap <= TURN_GROUP_WINDOW_SECONDS
}

/**
 * Groups consecutive API consume calls belonging to the same token and
 * sharing the same normalized user prompt within TURN_GROUP_WINDOW_SECONDS
 * into a single logical conversation turn.
 *
 * Expects logs ordered by created_at DESC (standard server page order).
 */
export function groupLogsIntoTurns(logs: UsageLog[]): LogTurnGroup[] {
  const groups: LogTurnGroup[] = []

  for (const log of logs) {
    const promptKey = normalizePromptKey(log.prompt_content)
    const matchingGroup =
      log.type === LOG_TYPE_ENUM.CONSUME && promptKey
        ? groups.find((group) => canMergeIntoTurn(group, log, promptKey))
        : undefined

    if (matchingGroup) {
      matchingGroup.steps.push(log)
      matchingGroup.stepCount += 1
      matchingGroup.earliestCreatedAt = Math.min(
        matchingGroup.earliestCreatedAt,
        log.created_at
      )
      if (log.created_at > matchingGroup.latestCreatedAt) {
        matchingGroup.latestCreatedAt = log.created_at
        matchingGroup.latestLog = log
      }
      matchingGroup.totalPromptTokens += log.prompt_tokens || 0
      matchingGroup.totalCompletionTokens += log.completion_tokens || 0
      matchingGroup.totalQuota += log.quota || 0
      matchingGroup.totalUseTime += log.use_time || 0
      if (log.model_name && !matchingGroup.models.includes(log.model_name)) {
        matchingGroup.models.push(log.model_name)
      }
      continue
    }

    groups.push({
      id: log.id,
      latestLog: log,
      earliestCreatedAt: log.created_at,
      latestCreatedAt: log.created_at,
      stepCount: 1,
      steps: [log],
      totalPromptTokens: log.prompt_tokens || 0,
      totalCompletionTokens: log.completion_tokens || 0,
      totalQuota: log.quota || 0,
      totalUseTime: log.use_time || 0,
      models: log.model_name ? [log.model_name] : [],
      promptText: (log.prompt_content ?? '').trim(),
      finalCompletionText: '',
    })
  }

  for (const group of groups) {
    group.steps.sort((a, b) => a.created_at - b.created_at || a.id - b.id)
    for (let i = group.steps.length - 1; i >= 0; i--) {
      const completion = (group.steps[i].completion_content ?? '').trim()
      if (completion) {
        group.finalCompletionText = completion
        break
      }
    }
  }

  return groups
}

