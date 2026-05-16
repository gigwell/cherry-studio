import { ActionIconButton } from '@renderer/components/Buttons'
import { Dropdown, Tooltip } from 'antd'
import { Scaling } from 'lucide-react'
import type { FC, ReactElement } from 'react'
import { useTranslation } from 'react-i18next'

const SCALE_OPTIONS = [100, 90, 80, 70, 60, 50, 40, 30, 20, 10]

interface Props {
  percent: number
  onSelect: (percent: number) => void
}

const ScaleButton: FC<Props> = ({ percent, onSelect }): ReactElement => {
  const { t } = useTranslation()
  const isActive = percent > 0

  const menuItems = SCALE_OPTIONS.map((p) => ({
    key: String(p),
    label: `${p}%`,
    onClick: () => onSelect(percent === p ? 0 : p) // Toggle: same value = disable
  }))

  return (
    <Dropdown menu={{ items: menuItems }} trigger={['click']} placement="topRight">
      <Tooltip
        placement="top"
        title={isActive ? `${t('chat.input.tools.scale')} ${percent}%` : t('chat.input.tools.scale')}
        mouseLeaveDelay={0}
        arrow>
        <ActionIconButton
          onClick={() => {}}
          active={isActive}
          aria-label={t('chat.input.tools.scale')}
          aria-pressed={isActive}>
          <Scaling size={18} />
        </ActionIconButton>
      </Tooltip>
    </Dropdown>
  )
}

export default ScaleButton
