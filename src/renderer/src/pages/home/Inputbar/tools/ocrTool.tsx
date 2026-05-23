import OcrButton from '@renderer/pages/home/Inputbar/tools/components/OcrButton'
import { defineTool, registerTool, TopicType } from '@renderer/pages/home/Inputbar/types'

const ocrTool = defineTool({
  key: 'ocr',
  label: (t) => t('chat.input.tools.ocr'),
  visibleInScopes: [TopicType.Chat, TopicType.Session],
  dependencies: {
    state: ['ocrEnabled'] as const,
    actions: ['setOcrEnabled'] as const
  },
  render: ({ state, actions }) => (
    <OcrButton active={state.ocrEnabled} onClick={() => actions.setOcrEnabled(!state.ocrEnabled)} />
  )
})

registerTool(ocrTool)

export default ocrTool
