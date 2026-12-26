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
import { Download, Loader2 } from 'lucide-react'
import { useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { toast } from 'sonner'

import { Dialog } from '@/components/dialog'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import { Switch } from '@/components/ui/switch'
import { getApiKeys } from '@/features/keys/api'
import { handleServerError } from '@/lib/handle-server-error'
import { requireServerSuccess } from '@/lib/server-error-message'

import { exportChannelsExcel, getGroups } from '../../api'

const GROUP_ALL_VALUE = 'all'
const TOKEN_PLACEHOLDER_VALUE = '0'

interface ExportChannelsDialogProps {
  open: boolean
  onOpenChange: (open: boolean) => void
}

export function ExportChannelsDialog(props: ExportChannelsDialogProps) {
  const { t } = useTranslation()
  const [group, setGroup] = useState<string>(GROUP_ALL_VALUE)
  const [enabledOnly, setEnabledOnly] = useState<boolean>(true)
  const [tokenId, setTokenId] = useState<string>(TOKEN_PLACEHOLDER_VALUE)
  const [gatewayUrl, setGatewayUrl] = useState<string>(() =>
    typeof window !== 'undefined' ? window.location.origin : ''
  )
  const [exporting, setExporting] = useState(false)

  const { data: groupsData } = useQuery({
    queryKey: ['groups'],
    queryFn: async () => requireServerSuccess(await getGroups()),
    enabled: props.open,
  })

  const { data: tokensData } = useQuery({
    queryKey: ['channel-export-tokens'],
    queryFn: async () => getApiKeys({ p: 1, size: 100 }),
    enabled: props.open,
  })

  const groupItems = useMemo(() => {
    const rawGroups = groupsData?.data ?? []
    const unique = [...new Set(rawGroups.filter(Boolean))]
    return [
      { value: GROUP_ALL_VALUE, label: t('All Groups') },
      ...unique.map((name) => ({ value: name, label: name })),
    ]
  }, [groupsData, t])

  const tokenItems = useMemo(() => {
    const items = tokensData?.success ? (tokensData.data?.items ?? []) : []
    return [
      {
        value: TOKEN_PLACEHOLDER_VALUE,
        label: t('Use placeholder (sk-<YOUR_API_KEY>)'),
      },
      ...items.map((tok) => {
        const displayName = tok.apikey_name || tok.name
        const groupSuffix = tok.group ? ` (${tok.group})` : ''
        return {
          value: String(tok.id),
          label: `${displayName}${groupSuffix}`,
        }
      }),
    ]
  }, [tokensData, t])

  const handleExport = async () => {
    setExporting(true)
    try {
      await exportChannelsExcel({
        group,
        enabledOnly,
        gatewayUrl,
        tokenId:
          tokenId !== TOKEN_PLACEHOLDER_VALUE ? Number(tokenId) : undefined,
      })
      toast.success(t('Excel exported successfully'))
      props.onOpenChange(false)
    } catch (error) {
      handleServerError(error, t('Failed to export Excel'))
    } finally {
      setExporting(false)
    }
  }

  return (
    <Dialog
      open={props.open}
      onOpenChange={props.onOpenChange}
      title={t('Export Model Ledger Excel')}
      description={t(
        'Export a single worksheet containing the model deployment ledger and test scripts (gateway & direct curl).'
      )}
      contentClassName='sm:max-w-lg'
      contentHeight='auto'
      bodyClassName='grid gap-4'
      footer={
        <>
          <Button
            type='button'
            variant='outline'
            onClick={() => props.onOpenChange(false)}
            disabled={exporting}
          >
            {t('Cancel')}
          </Button>
          <Button type='button' onClick={handleExport} disabled={exporting}>
            {exporting ? (
              <Loader2 className='mr-2 size-4 animate-spin' aria-hidden='true' />
            ) : (
              <Download className='mr-2 size-4' aria-hidden='true' />
            )}
            {t('Export Excel')}
          </Button>
        </>
      }
    >
      <div className='grid gap-1.5'>
        <Label htmlFor='export-channels-group'>{t('Group')}</Label>
        <Select
          items={groupItems}
          value={group}
          onValueChange={(value) => setGroup(value ?? GROUP_ALL_VALUE)}
        >
          <SelectTrigger id='export-channels-group'>
            <SelectValue placeholder={t('All Groups')} />
          </SelectTrigger>
          <SelectContent alignItemWithTrigger={false}>
            <SelectGroup>
              {groupItems.map((item) => (
                <SelectItem key={item.value} value={item.value}>
                  {item.label}
                </SelectItem>
              ))}
            </SelectGroup>
          </SelectContent>
        </Select>
      </div>

      <div className='grid gap-1.5'>
        <Label htmlFor='export-channels-gateway'>{t('Gateway Address')}</Label>
        <Input
          id='export-channels-gateway'
          value={gatewayUrl}
          onChange={(e) => setGatewayUrl(e.target.value)}
          placeholder='http://192.168.0.228:5175'
        />
      </div>

      <div className='grid gap-1.5'>
        <Label htmlFor='export-channels-token'>
          {t('API Key for Test Scripts')}
        </Label>
        <Select
          items={tokenItems}
          value={tokenId}
          onValueChange={(value) => setTokenId(value ?? TOKEN_PLACEHOLDER_VALUE)}
        >
          <SelectTrigger id='export-channels-token'>
            <SelectValue placeholder={t('Use placeholder (sk-<YOUR_API_KEY>)')} />
          </SelectTrigger>
          <SelectContent alignItemWithTrigger={false}>
            <SelectGroup>
              {tokenItems.map((item) => (
                <SelectItem key={item.value} value={item.value}>
                  {item.label}
                </SelectItem>
              ))}
            </SelectGroup>
          </SelectContent>
        </Select>
      </div>

      <div className='flex items-center justify-between rounded-md border px-3 py-2.5'>
        <div className='space-y-0.5'>
          <Label
            htmlFor='export-channels-enabled-only'
            className='cursor-pointer text-sm font-medium'
          >
            {t('Enabled channels only')}
          </Label>
          <p className='text-muted-foreground text-xs'>
            {t('Exclude disabled channels from the exported workbook.')}
          </p>
        </div>
        <Switch
          id='export-channels-enabled-only'
          checked={enabledOnly}
          onCheckedChange={setEnabledOnly}
        />
      </div>
    </Dialog>
  )
}

