import { useTheme } from '@renderer/context/ThemeProvider'
import { useOcrProviders } from '@renderer/hooks/useOcrProvider'
import { useAppDispatch, useAppSelector } from '@renderer/store'
import {
  setDefaultOcrEnabled,
  setDefaultScalePercent,
  setIncludeOriginalImage
} from '@renderer/store/chatImageProcessing'
import { Select, Switch } from 'antd'
import type { FC } from 'react'
import { useTranslation } from 'react-i18next'

import { SettingDivider, SettingGroup, SettingRow, SettingRowTitle, SettingTitle } from '..'

const SCALE_OPTIONS = [
  { value: 10, label: '10%' },
  { value: 20, label: '20%' },
  { value: 30, label: '30%' },
  { value: 40, label: '40%' },
  { value: 50, label: '50%' },
  { value: 60, label: '60%' },
  { value: 70, label: '70%' },
  { value: 80, label: '80%' },
  { value: 90, label: '90%' }
]

const ChatImageProcessingSettings: FC = () => {
  const { t } = useTranslation()
  const { theme: themeMode } = useTheme()
  const dispatch = useAppDispatch()
  const { defaultOcrEnabled, defaultScalePercent, includeOriginalImage } = useAppSelector(
    (state) => state.chatImageProcessing
  )
  const { imageProvider } = useOcrProviders()

  return (
    <SettingGroup theme={themeMode}>
      <SettingTitle>{t('settings.chat_image_processing.title')}</SettingTitle>
      <SettingDivider />

      <SettingRow>
        <SettingRowTitle style={{ whiteSpace: 'nowrap' }}>
          {t('settings.chat_image_processing.default_ocr')}
        </SettingRowTitle>
        <Switch checked={defaultOcrEnabled} onChange={(checked) => dispatch(setDefaultOcrEnabled(checked))} />
      </SettingRow>

      <SettingRow>
        <SettingRowTitle style={{ whiteSpace: 'nowrap' }}>
          {t('settings.chat_image_processing.include_original')}
        </SettingRowTitle>
        <Switch checked={includeOriginalImage} onChange={(checked) => dispatch(setIncludeOriginalImage(checked))} />
      </SettingRow>

      <SettingRow>
        <SettingRowTitle style={{ whiteSpace: 'nowrap' }}>
          {t('settings.chat_image_processing.default_scale')}
        </SettingRowTitle>
        <Select
          value={defaultScalePercent}
          onChange={(value) => dispatch(setDefaultScalePercent(value))}
          options={SCALE_OPTIONS}
          style={{ width: 120 }}
        />
      </SettingRow>

      <SettingRow>
        <SettingRowTitle style={{ whiteSpace: 'nowrap' }}>
          {t('settings.chat_image_processing.ocr_provider')}
        </SettingRowTitle>
        <span style={{ color: 'var(--color-text-2)', fontSize: 13 }}>{imageProvider.name}</span>
      </SettingRow>
    </SettingGroup>
  )
}

export default ChatImageProcessingSettings
