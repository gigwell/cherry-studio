import { ActionIconButton } from '@renderer/components/Buttons'
import { Tooltip } from 'antd'
import { Scan } from 'lucide-react'
import type { FC, ReactElement } from 'react'
import { useTranslation } from 'react-i18next'

interface Props {
  active: boolean
  onClick: () => void
}

const OcrButton: FC<Props> = ({ active, onClick }): ReactElement => {
  const { t } = useTranslation()

  return (
    <Tooltip placement="top" title={t('chat.input.tools.ocr')} mouseLeaveDelay={0} arrow>
      <ActionIconButton onClick={onClick} active={active} aria-label={t('chat.input.tools.ocr')} aria-pressed={active}>
        <Scan size={18} />
      </ActionIconButton>
    </Tooltip>
  )
}

export default OcrButton
