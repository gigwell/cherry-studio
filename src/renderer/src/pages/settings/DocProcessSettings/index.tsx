import { useTheme } from '@renderer/context/ThemeProvider'
import type { FC } from 'react'

import { SettingContainer } from '..'
import ChatImageProcessingSettings from './ChatImageProcessingSettings'
import OcrSettings from './OcrSettings'
import PreprocessSettings from './PreprocessSettings'

const DocProcessSettings: FC = () => {
  const { theme: themeMode } = useTheme()

  return (
    <SettingContainer theme={themeMode}>
      <OcrSettings />
      <PreprocessSettings />
      <ChatImageProcessingSettings />
    </SettingContainer>
  )
}
export default DocProcessSettings
