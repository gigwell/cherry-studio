import ScaleButton from '@renderer/pages/home/Inputbar/tools/components/ScaleButton'
import { defineTool, registerTool, TopicType } from '@renderer/pages/home/Inputbar/types'

const scaleTool = defineTool({
  key: 'scale',
  label: (t) => t('chat.input.tools.scale'),
  visibleInScopes: [TopicType.Chat, TopicType.Session],
  dependencies: {
    state: ['scalePercent'] as const,
    actions: ['setScalePercent'] as const
  },
  render: ({ state, actions }) => (
    <ScaleButton percent={state.scalePercent} onSelect={(p) => actions.setScalePercent(p)} />
  )
})

registerTool(scaleTool)

export default scaleTool
