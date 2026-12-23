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
import { describe, expect, test } from 'vitest'

import { LOG_TYPE_ENUM } from '../../constants'
import type { UsageLog } from '../../data/schema'
import {
  groupLogsIntoTurns,
  TURN_GROUP_WINDOW_SECONDS,
} from '../turn-grouping'

function makeLog(overrides: Partial<UsageLog>): UsageLog {
  return {
    id: 1,
    user_id: 1,
    created_at: 1_700_000_000,
    type: LOG_TYPE_ENUM.CONSUME,
    content: '',
    username: 'admin',
    token_name: 'zzq02',
    model_name: 'MiniMax-M3',
    quota: 100,
    prompt_tokens: 1000,
    completion_tokens: 50,
    use_time: 2,
    is_stream: true,
    channel: 17,
    channel_name: 'MiniMax',
    token_id: 10,
    group: 'default',
    ip: '',
    other: '',
    prompt_content: '',
    completion_content: '',
    ...overrides,
  }
}

describe('groupLogsIntoTurns', () => {
  test('merges multi-step agent calls with same token and prompt within window', () => {
    const base = 1_700_000_100
    const logs: UsageLog[] = [
      // Latest step (has final assistant reply)
      makeLog({
        id: 3,
        created_at: base,
        prompt_content: '改成第二版本',
        completion_content: '已为您改写为第二版本。',
        prompt_tokens: 22_458,
        completion_tokens: 33,
        quota: 100,
        use_time: 1,
      }),
      // Middle tool call step
      makeLog({
        id: 2,
        created_at: base - 1,
        prompt_content: '改成第二版本',
        completion_content: '',
        prompt_tokens: 22_369,
        completion_tokens: 30,
        quota: 100,
        use_time: 1,
      }),
      // First step
      makeLog({
        id: 1,
        created_at: base - 2,
        prompt_content: '改成第二版本',
        completion_content: '正在读取文件...',
        prompt_tokens: 22_281,
        completion_tokens: 124,
        quota: 100,
        use_time: 2,
      }),
    ]

    const turns = groupLogsIntoTurns(logs)
    expect(turns).toHaveLength(1)
    expect(turns[0].stepCount).toBe(3)
    expect(turns[0].steps.map((step) => step.id)).toEqual([1, 2, 3])
    expect(turns[0].totalPromptTokens).toBe(22_458 + 22_369 + 22_281)
    expect(turns[0].totalCompletionTokens).toBe(33 + 30 + 124)
    expect(turns[0].totalQuota).toBe(300)
    expect(turns[0].totalUseTime).toBe(4)
    expect(turns[0].finalCompletionText).toBe('已为您改写为第二版本。')
  })

  test('does not merge across different tokens, time gaps, or empty prompts', () => {
    const base = 1_700_001_000
    const logs: UsageLog[] = [
      makeLog({
        id: 10,
        created_at: base,
        token_id: 10,
        prompt_content: '你好',
      }),
      // Different token
      makeLog({
        id: 9,
        created_at: base - 5,
        token_id: 11,
        prompt_content: '你好',
      }),
      // Same token, outside window
      makeLog({
        id: 8,
        created_at: base - TURN_GROUP_WINDOW_SECONDS - 10,
        token_id: 10,
        prompt_content: '你好',
      }),
      // Empty prompt (never merged)
      makeLog({
        id: 7,
        created_at: base - 1,
        token_id: 10,
        prompt_content: '',
      }),
      makeLog({
        id: 6,
        created_at: base - 2,
        token_id: 10,
        prompt_content: '',
      }),
    ]

    const turns = groupLogsIntoTurns(logs)
    expect(turns).toHaveLength(5)
  })
})

