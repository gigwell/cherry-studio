import type { PayloadAction } from '@reduxjs/toolkit'
import { createSlice } from '@reduxjs/toolkit'

interface ChatImageProcessingState {
  defaultOcrEnabled: boolean
  defaultScalePercent: number
  includeOriginalImage: boolean
}

const initialState: ChatImageProcessingState = {
  defaultOcrEnabled: false,
  defaultScalePercent: 50,
  includeOriginalImage: false
}

const chatImageProcessingSlice = createSlice({
  name: 'chatImageProcessing',
  initialState,
  reducers: {
    setDefaultOcrEnabled: (state, action: PayloadAction<boolean>) => {
      state.defaultOcrEnabled = action.payload
    },
    setDefaultScalePercent: (state, action: PayloadAction<number>) => {
      state.defaultScalePercent = action.payload
    },
    setIncludeOriginalImage: (state, action: PayloadAction<boolean>) => {
      state.includeOriginalImage = action.payload
    }
  }
})

export const { setDefaultOcrEnabled, setDefaultScalePercent, setIncludeOriginalImage } =
  chatImageProcessingSlice.actions
export default chatImageProcessingSlice.reducer
