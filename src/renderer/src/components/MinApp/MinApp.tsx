import { EditOutlined } from '@ant-design/icons'
import { loggerService } from '@logger'
import MinAppIcon from '@renderer/components/Icons/MinAppIcon'
import IndicatorLight from '@renderer/components/IndicatorLight'
import MarqueeText from '@renderer/components/MarqueeText'
import { allMinApps, loadCustomMiniApp, ORIGIN_DEFAULT_MIN_APPS, updateAllMinApps } from '@renderer/config/minapps'
import { useMinappPopup } from '@renderer/hooks/useMinappPopup'
import { useMinapps } from '@renderer/hooks/useMinapps'
import { useRuntime } from '@renderer/hooks/useRuntime'
import { useNavbarPosition } from '@renderer/hooks/useSettings'
import { setOpenedKeepAliveMinapps } from '@renderer/store/runtime'
import type { MinAppType } from '@renderer/types'
import type { MenuProps } from 'antd'
import { Button, Dropdown, Form, Input, Modal, Radio, Upload } from 'antd'
import type { UploadFile } from 'antd/es/upload/interface'
import type { FC } from 'react'
import { useCallback, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { useDispatch } from 'react-redux'
import { useNavigate } from 'react-router-dom'
import styled from 'styled-components'

interface Props {
  app: MinAppType
  onClick?: () => void
  size?: number
  isLast?: boolean
}

const logger = loggerService.withContext('App')

const MinApp: FC<Props> = ({ app, onClick, size = 60, isLast }) => {
  const { openMinappKeepAlive } = useMinappPopup()
  const { t } = useTranslation()
  const { minapps, pinned, disabled, updateMinapps, updateDisabledMinapps, updatePinnedMinapps } = useMinapps()
  const { openedKeepAliveMinapps, currentMinappId, minappShow } = useRuntime()
  const dispatch = useDispatch()
  const navigate = useNavigate()
  const isPinned = pinned.some((p) => p.id === app.id)
  const isVisible = minapps.some((m) => m.id === app.id)
  // Pinned apps should always be visible regardless of region/locale filtering
  const shouldShow = isVisible || isPinned
  const isActive = minappShow && currentMinappId === app.id
  const isOpened = openedKeepAliveMinapps.some((item) => item.id === app.id)
  const { isTopNavbar } = useNavbarPosition()

  // Calculate display name
  const displayName = isLast ? t('settings.miniapps.custom.title') : app.nameKey ? t(app.nameKey) : app.name

  const [editModalOpen, setEditModalOpen] = useState(false)
  const [editForm] = Form.useForm()
  const [editLogoType, setEditLogoType] = useState<'url' | 'file'>('url')
  const [editFileList, setEditFileList] = useState<UploadFile[]>([])

  const handleEditApp = useCallback(() => {
    editForm.setFieldsValue({ name: app.name, url: app.url, logo: app.logo || '' })
    setEditLogoType(app.logo?.startsWith('data:') ? 'file' : 'url')
    setEditFileList([])
    setEditModalOpen(true)
  }, [app, editForm])

  const handleEditSave = useCallback(
    async (values: any) => {
      try {
        const content = await window.api.file.read('custom-minapps.json')
        const customApps = JSON.parse(content)
        const index = customApps.findIndex((a: MinAppType) => a.id === app.id)
        if (index === -1) {
          window.toast.error('App not found in custom apps')
          return
        }
        customApps[index] = {
          ...customApps[index],
          name: values.name,
          url: values.url,
          logo: editForm.getFieldValue('logo') || ''
        }
        await window.api.file.writeWithId('custom-minapps.json', JSON.stringify(customApps, null, 2))
        const reloadedApps = [...allMinApps.filter((a) => a.type !== 'Custom'), ...(await loadCustomMiniApp())]
        updateAllMinApps(reloadedApps)
        updateMinapps(
          minapps.map((m) =>
            m.id === app.id
              ? { ...m, name: values.name, url: values.url, logo: editForm.getFieldValue('logo') || m.logo }
              : m
          )
        )
        window.toast.success(t('settings.miniapps.custom.save_success'))
        setEditModalOpen(false)
      } catch (error) {
        window.toast.error(t('settings.miniapps.custom.save_error'))
      }
    },
    [app, editForm, minapps, t, updateMinapps]
  )

  const handleEditLogoTypeChange = useCallback(
    (e: any) => {
      setEditLogoType(e.target.value)
      editForm.setFieldValue('logo', '')
      setEditFileList([])
    },
    [editForm]
  )

  const handleEditFileChange = useCallback(
    async (info: any) => {
      const file = info.fileList[info.fileList.length - 1]?.originFileObj
      setEditFileList(info.fileList.slice(-1))
      if (file) {
        const reader = new FileReader()
        reader.onload = (event) => {
          const base64Data = event.target?.result
          if (typeof base64Data === 'string') {
            editForm.setFieldValue('logo', base64Data)
          }
        }
        reader.readAsDataURL(file)
      }
    },
    [editForm]
  )

  const handleClick = () => {
    if (isTopNavbar) {
      // 顶部导航栏：导航到小程序页面
      navigate(`/apps/${app.id}`)
    } else {
      // 侧边导航栏：保持原有弹窗行为
      openMinappKeepAlive(app)
    }
    onClick?.()
  }

  const menuItems: MenuProps['items'] = [
    {
      key: 'togglePin',
      label: isPinned
        ? isTopNavbar
          ? t('minapp.remove_from_launchpad')
          : t('minapp.remove_from_sidebar')
        : isTopNavbar
          ? t('minapp.add_to_launchpad')
          : t('minapp.add_to_sidebar'),
      onClick: () => {
        const newPinned = isPinned ? pinned.filter((item) => item.id !== app.id) : [...pinned, app]
        updatePinnedMinapps(newPinned)
      }
    },
    {
      key: 'hide',
      label: t('minapp.sidebar.hide.title'),
      onClick: () => {
        const newMinapps = minapps.filter((item) => item.id !== app.id)
        updateMinapps(newMinapps)
        const newDisabled = [...(disabled || []), app]
        updateDisabledMinapps(newDisabled)
        updatePinnedMinapps(pinned.filter((item) => item.id !== app.id))
        // 更新 openedKeepAliveMinapps
        const newOpenedKeepAliveMinapps = openedKeepAliveMinapps.filter((item) => item.id !== app.id)
        dispatch(setOpenedKeepAliveMinapps(newOpenedKeepAliveMinapps))
      }
    },
    ...(app.type === 'Custom'
      ? [
          {
            key: 'editCustom',
            label: t('settings.miniapps.custom.edit_title'),
            icon: <EditOutlined />,
            onClick: () => handleEditApp()
          },
          {
            key: 'removeCustom',
            label: t('minapp.sidebar.remove_custom.title'),
            danger: true,
            onClick: async () => {
              try {
                const content = await window.api.file.read('custom-minapps.json')
                const customApps = JSON.parse(content)
                const updatedApps = customApps.filter((customApp: MinAppType) => customApp.id !== app.id)
                await window.api.file.writeWithId('custom-minapps.json', JSON.stringify(updatedApps, null, 2))
                window.toast.success(t('settings.miniapps.custom.remove_success'))
                const reloadedApps = [...ORIGIN_DEFAULT_MIN_APPS, ...(await loadCustomMiniApp())]
                updateAllMinApps(reloadedApps)
                updateMinapps(minapps.filter((item) => item.id !== app.id))
                updatePinnedMinapps(pinned.filter((item) => item.id !== app.id))
                updateDisabledMinapps(disabled.filter((item) => item.id !== app.id))
              } catch (error) {
                window.toast.error(t('settings.miniapps.custom.remove_error'))
                logger.error('Failed to remove custom mini app:', error as Error)
              }
            }
          }
        ]
      : [])
  ]

  if (!shouldShow) {
    return null
  }

  return (
    <>
      <Dropdown menu={{ items: menuItems }} trigger={['contextMenu']}>
        <Container onClick={handleClick}>
          <IconContainer>
            <MinAppIcon size={size} app={app} />
            {isOpened && (
              <StyledIndicator>
                <IndicatorLight color="#22c55e" size={6} animation={!isActive} />
              </StyledIndicator>
            )}
          </IconContainer>
          <AppTitle>
            <MarqueeText>{displayName}</MarqueeText>
          </AppTitle>
        </Container>
      </Dropdown>
      {app.type === 'Custom' && (
        <Modal
          title={t('settings.miniapps.custom.edit_title')}
          open={editModalOpen}
          onCancel={() => setEditModalOpen(false)}
          maskClosable={false}
          footer={null}
          transitionName="animation-move-down"
          centered>
          <Form form={editForm} onFinish={handleEditSave} layout="vertical">
            <Form.Item
              name="name"
              label={t('settings.miniapps.custom.name')}
              rules={[{ required: true, message: t('settings.miniapps.custom.name_error') }]}>
              <Input placeholder={t('settings.miniapps.custom.name_placeholder')} />
            </Form.Item>
            <Form.Item
              name="url"
              label={t('settings.miniapps.custom.url')}
              rules={[{ required: true, message: t('settings.miniapps.custom.url_error') }]}>
              <Input placeholder={t('settings.miniapps.custom.url_placeholder')} />
            </Form.Item>
            <Form.Item label={t('settings.miniapps.custom.logo')}>
              <Radio.Group value={editLogoType} onChange={handleEditLogoTypeChange}>
                <Radio value="url">{t('settings.miniapps.custom.logo_url')}</Radio>
                <Radio value="file">{t('settings.miniapps.custom.logo_file')}</Radio>
              </Radio.Group>
            </Form.Item>
            {editLogoType === 'url' ? (
              <Form.Item name="logo" label={t('settings.miniapps.custom.logo_url_label')}>
                <Input placeholder={t('settings.miniapps.custom.logo_url_placeholder')} />
              </Form.Item>
            ) : (
              <Form.Item label={t('settings.miniapps.custom.logo_upload_label')}>
                <Upload
                  accept="image/*"
                  maxCount={1}
                  fileList={editFileList}
                  onChange={handleEditFileChange}
                  beforeUpload={() => false}>
                  <Button>{t('settings.miniapps.custom.logo_upload_button')}</Button>
                </Upload>
              </Form.Item>
            )}
            <Form.Item>
              <Button type="primary" htmlType="submit">
                {t('settings.miniapps.custom.save')}
              </Button>
            </Form.Item>
          </Form>
        </Modal>
      )}
    </>
  )
}

const Container = styled.div`
  display: flex;
  flex-direction: column;
  justify-content: center;
  align-items: center;
  cursor: pointer;
  overflow: hidden;
  min-height: 85px;
`

const IconContainer = styled.div`
  position: relative;
  display: flex;
  justify-content: center;
  align-items: center;
`

const StyledIndicator = styled.div`
  position: absolute;
  bottom: -2px;
  right: -2px;
  padding: 2px;
  background: var(--color-background);
  border-radius: 50%;
`

const AppTitle = styled.div`
  font-size: 12px;
  margin-top: 5px;
  color: var(--color-text-soft);
  text-align: center;
  user-select: none;
  width: 100%;
  max-width: 80px;
`

export default MinApp
