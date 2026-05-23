import { loggerService } from '@logger'
import type { QuickPanelListItem, QuickPanelReservedSymbol } from '@renderer/components/QuickPanel'
import { useOcrProviders } from '@renderer/hooks/useOcrProvider'
import * as OcrService from '@renderer/services/ocr/OcrService'
import type { FileMetadata, ImageFileMetadata, KnowledgeBase, Model } from '@renderer/types'
import { FILE_TYPE, isImageFileMetadata } from '@renderer/types'
import React, { createContext, use, useCallback, useEffect, useMemo, useRef, useState } from 'react'

const logger = loggerService.withContext('InputbarToolsProvider')

type QuickPanelTriggerHandler = (payload?: unknown) => void

/**
 * Read-only state interface for Inputbar tools.
 * Components subscribing to this state will re-render on changes.
 */
export interface InputbarToolsState {
  /** Attached files */
  files: FileMetadata[]
  /** Models mentioned in the input */
  mentionedModels: Model[]
  /** Selected knowledge base items */
  selectedKnowledgeBases: KnowledgeBase[]
  /** Whether the inputbar is expanded */
  isExpanded: boolean
  /** Whether OCR is enabled for image attachments */
  ocrEnabled: boolean
  /** Scale percentage for image attachments (0 = disabled) */
  scalePercent: number

  /** Whether image files can be added (derived state) */
  couldAddImageFile: boolean
  /** Whether non-vision models can be mentioned (derived state) */
  couldMentionNotVisionModel: boolean
  /** Supported file extensions (derived state) */
  extensions: string[]
}

/**
 * Tools registry API for tool buttons.
 * Used to register menu items and triggers.
 */
export interface ToolsRegistryAPI {
  /**
   * Register a tool to the root menu (triggered by `/`).
   * @param toolKey - Unique tool identifier
   * @param entries - Menu items to register
   * @returns Cleanup function to unregister
   */
  registerRootMenu: (toolKey: string, entries: QuickPanelListItem[]) => () => void

  /**
   * Register a trigger handler function.
   * @param toolKey - Unique tool identifier
   * @param symbol - Trigger symbol (e.g., @, #, /)
   * @param handler - Handler function to execute on trigger
   * @returns Cleanup function to unregister
   */
  registerTrigger: (toolKey: string, symbol: QuickPanelReservedSymbol, handler: QuickPanelTriggerHandler) => () => void
}

/**
 * Triggers API for Inputbar component.
 * Used to trigger panels and retrieve menu items.
 */
export interface TriggersAPI {
  /**
   * Emit a trigger for the specified symbol.
   * @param symbol - Trigger symbol
   * @param payload - Data to pass to trigger handlers
   */
  emit: (symbol: QuickPanelReservedSymbol, payload?: unknown) => void

  /**
   * Get all root menu items (merged from all registered tools).
   * @returns Merged menu items list
   */
  getRootMenu: () => QuickPanelListItem[]
}

/**
 * Dispatch interface containing all action functions.
 * These functions have stable references and won't cause re-renders.
 */
export interface InputbarToolsDispatch {
  /** State setters */
  setFiles: React.Dispatch<React.SetStateAction<FileMetadata[]>>
  setMentionedModels: React.Dispatch<React.SetStateAction<Model[]>>
  setSelectedKnowledgeBases: React.Dispatch<React.SetStateAction<KnowledgeBase[]>>
  setIsExpanded: React.Dispatch<React.SetStateAction<boolean>>
  setOcrEnabled: React.Dispatch<React.SetStateAction<boolean>>
  setScalePercent: React.Dispatch<React.SetStateAction<number>>

  /** Parent component actions */
  resizeTextArea: () => void
  addNewTopic: () => void
  clearTopic: () => void
  onNewContext: () => void
  toggleExpanded: (nextState?: boolean) => void

  /** Text manipulation (avoids putting text state in Context) */
  onTextChange: (updater: string | ((prev: string) => string)) => void

  /** Tools registry API (for tool buttons) */
  toolsRegistry: ToolsRegistryAPI

  /** Triggers API (for Inputbar component) */
  triggers: TriggersAPI
}

const InputbarToolsStateContext = createContext<InputbarToolsState | undefined>(undefined)
const InputbarToolsDispatchContext = createContext<InputbarToolsDispatch | undefined>(undefined)

/**
 * Get Inputbar Tools state (read-only).
 * Components using this hook will re-render when state changes.
 */
export const useInputbarToolsState = (): InputbarToolsState => {
  const context = use(InputbarToolsStateContext)
  if (!context) {
    throw new Error('useInputbarToolsState must be used within InputbarToolsProvider')
  }
  return context
}

/**
 * Get Inputbar Tools dispatch functions (stable references).
 * Components using this hook won't re-render when state changes.
 */
export const useInputbarToolsDispatch = (): InputbarToolsDispatch => {
  const context = use(InputbarToolsDispatchContext)
  if (!context) {
    throw new Error('useInputbarToolsDispatch must be used within InputbarToolsProvider')
  }
  return context
}

/**
 * Combined type containing both state and dispatch.
 * Used for type inference in tool buttons.
 */
export type InputbarToolsContextValue = InputbarToolsState & InputbarToolsDispatch

/**
 * Get both state and dispatch (convenience hook).
 * Components using this hook will re-render when state changes.
 */
export const useInputbarTools = (): InputbarToolsContextValue => {
  const state = useInputbarToolsState()
  const dispatch = useInputbarToolsDispatch()
  return { ...state, ...dispatch }
}

interface InputbarToolsProviderProps {
  children: React.ReactNode
  initialState?: Partial<{
    files: FileMetadata[]
    mentionedModels: Model[]
    selectedKnowledgeBases: KnowledgeBase[]
    isExpanded: boolean
    couldAddImageFile: boolean
    extensions: string[]
  }>
  actions: {
    resizeTextArea: () => void
    addNewTopic: () => void
    clearTopic: () => void
    onNewContext: () => void
    onTextChange: (updater: string | ((prev: string) => string)) => void
    toggleExpanded: (nextState?: boolean) => void
  }
}

export const InputbarToolsProvider: React.FC<InputbarToolsProviderProps> = ({ children, initialState, actions }) => {
  // Core state
  const [files, setFilesRaw] = useState<FileMetadata[]>(initialState?.files || [])
  const [mentionedModels, setMentionedModels] = useState<Model[]>(initialState?.mentionedModels || [])
  const [selectedKnowledgeBases, setSelectedKnowledgeBases] = useState<KnowledgeBase[]>(
    initialState?.selectedKnowledgeBases || []
  )
  const [isExpanded, setIsExpanded] = useState(initialState?.isExpanded || false)

  // Image processing state (OCR and Scale are mutually exclusive)
  const [ocrEnabled, setOcrEnabledRaw] = useState(false)
  const [scalePercent, setScalePercentRaw] = useState(0)

  // OCR provider for auto-OCR-on-attach
  const { imageProvider } = useOcrProviders()
  // Track includeOriginalImage from Redux — read via store.subscribe to avoid re-render
  const includeOriginalImageRef = useRef(false)
  useEffect(() => {
    const unsubscribe = window.store.subscribe(() => {
      includeOriginalImageRef.current = window.store.getState().chatImageProcessing?.includeOriginalImage ?? false
    })
    // Initialize
    includeOriginalImageRef.current = window.store.getState().chatImageProcessing?.includeOriginalImage ?? false
    return unsubscribe
  }, [])

  // Mutual exclusivity wrappers: OCR ON → disable scale; Scale ON → disable OCR
  const setOcrEnabled = useCallback((value: boolean | ((prev: boolean) => boolean)) => {
    setOcrEnabledRaw((prev) => {
      const next = typeof value === 'function' ? value(prev) : value
      if (next) setScalePercentRaw(0) // OCR ON → disable scale
      return next
    })
  }, [])

  const setScalePercent = useCallback((value: number | ((prev: number) => number)) => {
    setScalePercentRaw((prev) => {
      const next = typeof value === 'function' ? value(prev) : value
      if (next > 0) setOcrEnabledRaw(false) // Scale ON → disable OCR
      return next
    })
  }, [])

  // Refs for values read inside setFiles callback to avoid stale closures
  const ocrEnabledRef = useRef(ocrEnabled)
  useEffect(() => {
    ocrEnabledRef.current = ocrEnabled
  }, [ocrEnabled])
  const imageProviderRef = useRef(imageProvider)
  useEffect(() => {
    imageProviderRef.current = imageProvider
  }, [imageProvider])

  // Wrapped setFiles: when OCR is enabled, auto-OCR newly attached images and
  // replace them with text file attachments (attachment pill, not textarea).
  const prevFileIdsRef = useRef<Set<string>>(new Set())
  const setFiles = useCallback((valueOrUpdater: FileMetadata[] | ((prev: FileMetadata[]) => FileMetadata[])) => {
    setFilesRaw((prev) => {
      const next = typeof valueOrUpdater === 'function' ? valueOrUpdater(prev) : valueOrUpdater

      // Only trigger auto-OCR if OCR is enabled
      if (!ocrEnabledRef.current) {
        prevFileIdsRef.current = new Set(next.map((f) => f.id))
        return next
      }

      // Find newly added image files (present in next but not in prev)
      const prevIds = prevFileIdsRef.current
      const newImages: ImageFileMetadata[] = []
      for (const f of next) {
        if (!prevIds.has(f.id) && isImageFileMetadata(f)) {
          newImages.push(f)
        }
      }
      prevFileIdsRef.current = new Set(next.map((f) => f.id))

      if (newImages.length === 0) {
        return next
      }

      // Fire-and-forget: OCR each new image, then replace with text attachment
      // The image shows as a pill briefly, then gets swapped for a text pill once OCR completes.
      const includeOriginal = includeOriginalImageRef.current

      // Resolve a working OCR provider: prefer the user's selected provider,
      // fall back to "system" if it's not registered on the main process.
      const resolveProvider = async () => {
        const preferred = imageProviderRef.current
        try {
          const registered = await window.api.ocr.listProviders()
          if (preferred && registered.includes(preferred.id)) return preferred
          // Fallback: use the first registered image-capable provider
          const state = window.store.getState()
          const providers = state.ocr?.providers || []
          const fallback = providers.find((p) => p.capabilities?.image && registered.includes(p.id))
          if (fallback) return fallback
          // Last resort: system provider
          if (registered.includes('system')) {
            return { id: 'system', name: 'System OCR', capabilities: { image: true } }
          }
          return null
        } catch {
          return null
        }
      }

      for (const imageFile of newImages) {
        const imageId = imageFile.id

        resolveProvider()
          .then(async (provider) => {
            if (!provider) {
              logger.warn('Auto-OCR: no registered OCR provider available')
              window.toast.warning('chat.input.tools.ocr.error')
              return null
            }
            return OcrService.ocr(imageFile, provider)
          })
          .then(async (result) => {
            if (!result) return // provider was null
            const text = result.text
            if (!text.trim()) {
              logger.debug('OCR returned empty text, keeping image', undefined, { imageId })
              return
            }

            // Write OCR text as a .txt file to app storage
            const txtId = `ocr_${imageId}.txt`
            await window.api.file.writeWithId(txtId, text)

            const txtFile: FileMetadata = {
              id: txtId,
              origin_name: `ocr_${imageFile.origin_name || 'image'}.txt`,
              name: txtId,
              path: '', // written via writeWithId, path resolved by storageDir
              created_at: new Date().toISOString(),
              size: new TextEncoder().encode(text).length,
              ext: '.txt',
              type: FILE_TYPE.TEXT,
              count: 1
            }

            // Atomically replace the image with the text file
            setFilesRaw((current) => {
              const filtered = includeOriginal ? current : current.filter((f) => f.id !== imageId)
              // Avoid duplicates
              if (filtered.some((f) => f.id === txtId)) return filtered
              return [...filtered, txtFile]
            })

            logger.info('Auto-OCR: replaced image with text attachment', undefined, {
              imageId,
              textSize: text.length
            })
          })
          .catch((err) => {
            logger.warn('Auto-OCR failed, keeping image attachment', err as Error, { imageId })
            window.toast.warning('chat.input.tools.ocr.error')
          })
      }

      // If not including original, remove images immediately (OCR will still run on the persisted file)
      if (!includeOriginal) {
        const newImageIds = new Set(newImages.map((f) => f.id))
        return next.filter((f) => !newImageIds.has(f.id))
      }

      return next
    })
  }, [])

  // Derived state (internal management)
  const [couldAddImageFile, setCouldAddImageFile] = useState(initialState?.couldAddImageFile || false)
  const [extensions, setExtensions] = useState<string[]>(initialState?.extensions || [])

  const couldMentionNotVisionModel = !files.some((file) => file.type === FILE_TYPE.IMAGE)

  // Quick Panel Registry (stored in refs to avoid re-renders)
  const rootMenuRegistryRef = useRef(new Map<string, QuickPanelListItem[]>())
  const triggerRegistryRef = useRef(new Map<QuickPanelReservedSymbol, Map<string, QuickPanelTriggerHandler>>())

  // Quick Panel API (stable references)
  const getQuickPanelRootMenu = useCallback(() => {
    const allEntries: QuickPanelListItem[] = []
    rootMenuRegistryRef.current.forEach((entries) => {
      allEntries.push(...entries)
    })
    return allEntries
  }, [])

  const registerRootMenu = useCallback((toolKey: string, entries: QuickPanelListItem[]) => {
    rootMenuRegistryRef.current.set(toolKey, entries)
    return () => {
      rootMenuRegistryRef.current.delete(toolKey)
    }
  }, [])

  const registerTrigger = useCallback(
    (toolKey: string, symbol: QuickPanelReservedSymbol, handler: QuickPanelTriggerHandler) => {
      if (!triggerRegistryRef.current.has(symbol)) {
        triggerRegistryRef.current.set(symbol, new Map())
      }

      const handlers = triggerRegistryRef.current.get(symbol)!
      handlers.set(toolKey, handler)

      return () => {
        const currentHandlers = triggerRegistryRef.current.get(symbol)
        if (!currentHandlers) return

        currentHandlers.delete(toolKey)
        if (currentHandlers.size === 0) {
          triggerRegistryRef.current.delete(symbol)
        }
      }
    },
    []
  )

  const emitTrigger = useCallback((symbol: QuickPanelReservedSymbol, payload?: unknown) => {
    const handlers = triggerRegistryRef.current.get(symbol)
    handlers?.forEach((handler) => {
      handler?.(payload)
    })
  }, [])

  // Stabilize parent actions (prevent dispatch context updates from parent action reference changes)
  const actionsRef = useRef(actions)
  useEffect(() => {
    actionsRef.current = actions
  }, [actions])

  const stableActions = useMemo(
    () => ({
      resizeTextArea: () => actionsRef.current.resizeTextArea(),
      addNewTopic: () => actionsRef.current.addNewTopic(),
      clearTopic: () => actionsRef.current.clearTopic(),
      onNewContext: () => actionsRef.current.onNewContext(),
      onTextChange: (updater: string | ((prev: string) => string)) => actionsRef.current.onTextChange(updater),
      toggleExpanded: (nextState?: boolean) => actionsRef.current.toggleExpanded(nextState)
    }),
    []
  )

  // State Context Value (updates when state changes)
  const stateValue = useMemo<InputbarToolsState>(
    () => ({
      files,
      mentionedModels,
      selectedKnowledgeBases,
      isExpanded,
      ocrEnabled,
      scalePercent,
      couldAddImageFile,
      couldMentionNotVisionModel,
      extensions
    }),
    [
      files,
      mentionedModels,
      selectedKnowledgeBases,
      isExpanded,
      ocrEnabled,
      scalePercent,
      couldAddImageFile,
      couldMentionNotVisionModel,
      extensions
    ]
  )

  // Tools Registry API (stable references for tool buttons)
  const toolsRegistryAPI = useMemo<ToolsRegistryAPI>(
    () => ({
      registerRootMenu,
      registerTrigger
    }),
    [registerRootMenu, registerTrigger]
  )

  // Triggers API (stable references for Inputbar component)
  const triggersAPI = useMemo<TriggersAPI>(
    () => ({
      emit: emitTrigger,
      getRootMenu: getQuickPanelRootMenu
    }),
    [emitTrigger, getQuickPanelRootMenu]
  )

  // Dispatch Context Value (stable references)
  const dispatchValue = useMemo<InputbarToolsDispatch>(
    () => ({
      // State setters (React guarantees stable references)
      setFiles,
      setMentionedModels,
      setSelectedKnowledgeBases,
      setIsExpanded,
      setOcrEnabled,
      setScalePercent,

      // Stable actions
      ...stableActions,

      // API objects
      toolsRegistry: toolsRegistryAPI,
      triggers: triggersAPI
    }),
    [stableActions, toolsRegistryAPI, triggersAPI, setOcrEnabled, setScalePercent]
  )

  // Internal Dispatch (contains setCouldAddImageFile and setExtensions)
  // These setters are exposed to Inputbar but not to tool buttons
  // Using a separate internal context to avoid polluting the main dispatch context
  const internalDispatchValue = useMemo(
    () => ({
      setCouldAddImageFile,
      setExtensions
    }),
    []
  )

  return (
    <InputbarToolsStateContext value={stateValue}>
      <InputbarToolsDispatchContext value={dispatchValue}>
        <InputbarToolsInternalDispatchContext value={internalDispatchValue}>
          {children}
        </InputbarToolsInternalDispatchContext>
      </InputbarToolsDispatchContext>
    </InputbarToolsStateContext>
  )
}

/**
 * Internal dispatch interface for Inputbar component only.
 * Used to set derived state (couldAddImageFile, extensions).
 */
interface InputbarToolsInternalDispatch {
  setCouldAddImageFile: React.Dispatch<React.SetStateAction<boolean>>
  setExtensions: React.Dispatch<React.SetStateAction<string[]>>
}

const InputbarToolsInternalDispatchContext = createContext<InputbarToolsInternalDispatch | undefined>(undefined)

/**
 * Internal hook for Inputbar component only.
 * Used to set derived state (couldAddImageFile, extensions).
 */
export const useInputbarToolsInternalDispatch = (): InputbarToolsInternalDispatch => {
  const context = use(InputbarToolsInternalDispatchContext)
  if (!context) {
    throw new Error('useInputbarToolsInternalDispatch must be used within InputbarToolsProvider')
  }
  return context
}
