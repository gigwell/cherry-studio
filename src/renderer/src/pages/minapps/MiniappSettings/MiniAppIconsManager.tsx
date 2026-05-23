import { CloseOutlined, EditOutlined } from '@ant-design/icons'
import type { DraggableProvided, DroppableProvided, DropResult } from '@hello-pangea/dnd'
import { DragDropContext, Draggable, Droppable } from '@hello-pangea/dnd'
import { allMinApps, loadCustomMiniApp, updateAllMinApps } from '@renderer/config/minapps'
import { useMinapps } from '@renderer/hooks/useMinapps'
import { getMiniappsStatusLabel } from '@renderer/i18n/label'
import type { MinAppType } from '@renderer/types'
import { Button, Form, Input, Modal, Radio, Upload } from 'antd'
import type { UploadFile } from 'antd/es/upload/interface'
import type { FC } from 'react'
import { useCallback, useState } from 'react'
import { useTranslation } from 'react-i18next'
import styled from 'styled-components'

interface MiniAppManagerProps {
  visibleMiniApps: MinAppType[]
  disabledMiniApps: MinAppType[]
  setVisibleMiniApps: (programs: MinAppType[]) => void
  setDisabledMiniApps: (programs: MinAppType[]) => void
}

type ListType = 'visible' | 'disabled'

const MiniAppIconsManager: FC<MiniAppManagerProps> = ({
  visibleMiniApps,
  disabledMiniApps,
  setVisibleMiniApps,
  setDisabledMiniApps
}) => {
  const { t } = useTranslation()
  const { pinned, minapps, updateMinapps, updateDisabledMinapps, updatePinnedMinapps } = useMinapps()

  const [editingApp, setEditingApp] = useState<MinAppType | null>(null)
  const [editModalOpen, setEditModalOpen] = useState(false)
  const [editForm] = Form.useForm()
  const [editLogoType, setEditLogoType] = useState<'url' | 'file'>('url')
  const [editFileList, setEditFileList] = useState<UploadFile[]>([])

  const handleEditApp = useCallback(
    (app: MinAppType) => {
      setEditingApp(app)
      editForm.setFieldsValue({ id: app.id, name: app.name, url: app.url, logo: app.logo || '' })
      setEditLogoType(app.logo?.startsWith('data:') ? 'file' : 'url')
      setEditFileList([])
      setEditModalOpen(true)
    },
    [editForm]
  )

  const handleEditSave = useCallback(
    async (values: any) => {
      if (!editingApp) return
      try {
        const content = await window.api.file.read('custom-minapps.json')
        const customApps = JSON.parse(content)
        const index = customApps.findIndex((a: MinAppType) => a.id === editingApp.id)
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
            m.id === editingApp.id
              ? { ...m, name: values.name, url: values.url, logo: editForm.getFieldValue('logo') || m.logo }
              : m
          )
        )
        window.toast.success(t('settings.miniapps.custom.save_success'))
        setEditModalOpen(false)
        setEditingApp(null)
      } catch (error) {
        window.toast.error(t('settings.miniapps.custom.save_error'))
      }
    },
    [editingApp, editForm, minapps, t, updateMinapps]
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

  const handleListUpdate = useCallback(
    (newVisible: MinAppType[], newDisabled: MinAppType[]) => {
      setVisibleMiniApps(newVisible)
      setDisabledMiniApps(newDisabled)
      updateMinapps(newVisible)
      updateDisabledMinapps(newDisabled)
      const disabledIds = new Set(newDisabled.map((d) => d.id))
      updatePinnedMinapps(pinned.filter((p) => !disabledIds.has(p.id)))
    },
    [pinned, setDisabledMiniApps, setVisibleMiniApps, updateDisabledMinapps, updateMinapps, updatePinnedMinapps]
  )

  const onDragEnd = useCallback(
    (result: DropResult) => {
      if (!result.destination) return

      const { source, destination } = result

      if (source.droppableId === destination.droppableId) {
        // 在同一列表内重新排序
        const list = source.droppableId === 'visible' ? [...visibleMiniApps] : [...disabledMiniApps]
        const [removed] = list.splice(source.index, 1)
        list.splice(destination.index, 0, removed)

        if (source.droppableId === 'visible') {
          handleListUpdate(list, disabledMiniApps)
        } else {
          handleListUpdate(visibleMiniApps, list)
        }
        return
      }

      // 在不同列表间移动
      const sourceList = source.droppableId === 'visible' ? [...visibleMiniApps] : [...disabledMiniApps]
      const destList = destination.droppableId === 'visible' ? [...visibleMiniApps] : [...disabledMiniApps]

      const [removed] = sourceList.splice(source.index, 1)
      const targetList = destList.filter((app) => app.id !== removed.id)
      targetList.splice(destination.index, 0, removed)

      const newVisibleMiniApps = destination.droppableId === 'visible' ? targetList : sourceList
      const newDisabledMiniApps = destination.droppableId === 'disabled' ? targetList : sourceList

      handleListUpdate(newVisibleMiniApps, newDisabledMiniApps)
    },
    [visibleMiniApps, disabledMiniApps, handleListUpdate]
  )

  const onMoveMiniApp = useCallback(
    (program: MinAppType, fromList: ListType) => {
      const isMovingToVisible = fromList === 'disabled'
      const newVisible = isMovingToVisible
        ? [...visibleMiniApps, program]
        : visibleMiniApps.filter((p) => p.id !== program.id)
      const newDisabled = isMovingToVisible
        ? disabledMiniApps.filter((p) => p.id !== program.id)
        : [...disabledMiniApps, program]

      handleListUpdate(newVisible, newDisabled)
    },
    [visibleMiniApps, disabledMiniApps, handleListUpdate]
  )

  const renderProgramItem = (program: MinAppType, provided: DraggableProvided, listType: ListType) => {
    const appData = allMinApps.find((app) => app.id === program.id)
    const name = appData?.nameKey ? t(appData.nameKey) : appData?.name || program.name
    const logo = appData?.logo || ''
    const isCustom = program.type === 'Custom' || appData?.type === 'Custom'

    return (
      <ProgramItem ref={provided.innerRef} {...provided.draggableProps} {...provided.dragHandleProps}>
        <ProgramContent>
          <AppLogo src={logo} alt={name} />
          <span>{name}</span>
        </ProgramContent>
        <ProgramActions>
          {isCustom && (
            <EditButton onClick={() => handleEditApp(program)}>
              <EditOutlined />
            </EditButton>
          )}
          <CloseButton onClick={() => onMoveMiniApp(program, listType)}>
            <CloseOutlined />
          </CloseButton>
        </ProgramActions>
      </ProgramItem>
    )
  }

  return (
    <DragDropContext onDragEnd={onDragEnd}>
      <ProgramSection style={{ background: 'transparent' }}>
        {(['visible', 'disabled'] as const).map((listType) => (
          <ProgramColumn key={listType}>
            <h4>{getMiniappsStatusLabel(listType)}</h4>
            <Droppable droppableId={listType}>
              {(provided: DroppableProvided) => (
                <ProgramList ref={provided.innerRef} {...provided.droppableProps}>
                  {(listType === 'visible' ? visibleMiniApps : disabledMiniApps).map((program, index) => (
                    <Draggable key={program.id} draggableId={String(program.id)} index={index}>
                      {(provided: DraggableProvided) => renderProgramItem(program, provided, listType)}
                    </Draggable>
                  ))}
                  {disabledMiniApps.length === 0 && listType === 'disabled' && (
                    <EmptyPlaceholder>{t('settings.miniapps.empty')}</EmptyPlaceholder>
                  )}
                  {provided.placeholder}
                </ProgramList>
              )}
            </Droppable>
          </ProgramColumn>
        ))}
      </ProgramSection>
      <Modal
        title={t('settings.miniapps.custom.edit_title')}
        open={editModalOpen}
        onCancel={() => {
          setEditModalOpen(false)
          setEditingApp(null)
        }}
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
    </DragDropContext>
  )
}

const AppLogo = styled.img`
  width: 16px;
  height: 16px;
  border-radius: 4px;
  object-fit: contain;
`

const ProgramSection = styled.div`
  display: flex;
  gap: 20px;
  padding: 10px;
  background: var(--color-background);
`

const ProgramColumn = styled.div`
  flex: 1;

  h4 {
    margin-bottom: 10px;
    color: var(--color-text);
    font-weight: normal;
  }
`

const ProgramList = styled.div`
  height: 365px;
  min-height: 365px;
  padding: 10px;
  background: var(--color-background-soft);
  border-radius: 8px;
  border: 1px solid var(--color-border);
  overflow-y: auto;

  scroll-behavior: smooth;

  &::-webkit-scrollbar {
    width: 6px;
  }

  &::-webkit-scrollbar-track {
    background: transparent;
  }

  &::-webkit-scrollbar-thumb {
    background: var(--color-border);
    border-radius: 3px;
  }

  &::-webkit-scrollbar-thumb:hover {
    background: var(--color-border-hover);
  }
`

const ProgramItem = styled.div`
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 8px 12px;
  margin-bottom: 8px;
  background: var(--color-background);
  border: 1px solid var(--color-border);
  border-radius: 4px;
  cursor: move;
`

const ProgramContent = styled.div`
  display: flex;
  align-items: center;
  gap: 10px;

  .iconfont {
    font-size: 16px;
    color: var(--color-text);
  }

  span {
    color: var(--color-text);
  }
`

const ProgramActions = styled.div`
  display: flex;
  align-items: center;
  gap: 8px;
  opacity: 0;
  transition: all 0.2s;

  ${ProgramItem}:hover & {
    opacity: 1;
  }
`

const EditButton = styled.div`
  cursor: pointer;
  color: var(--color-text-2);

  &:hover {
    color: var(--color-primary);
  }
`

const CloseButton = styled.div`
  cursor: pointer;
  color: var(--color-text-2);

  &:hover {
    color: var(--color-text);
  }
`

const EmptyPlaceholder = styled.div`
  display: flex;
  flex: 1;
  align-items: center;
  justify-content: center;
  color: var(--color-text-2);
  text-align: center;
  padding: 20px;
  font-size: 14px;
`

export default MiniAppIconsManager
