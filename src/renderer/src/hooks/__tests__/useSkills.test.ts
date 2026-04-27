import type { InstalledSkill } from '@renderer/types'
import { act, renderHook, waitFor } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { useInstalledSkills } from '../useSkills'

const mockList = vi.fn()
const mockToggle = vi.fn()
const mockUninstall = vi.fn()
const mockRescan = vi.fn()

function createSkill(overrides: Partial<InstalledSkill> = {}): InstalledSkill {
  return {
    id: 'skill-1',
    name: 'Skill One',
    description: 'First skill',
    folderName: 'skill-one',
    source: 'builtin',
    sourceUrl: null,
    namespace: null,
    author: null,
    tags: [],
    contentHash: 'hash-1',
    isEnabled: false,
    createdAt: 1,
    updatedAt: 1,
    ...overrides
  }
}

describe('useInstalledSkills', () => {
  beforeEach(() => {
    mockList.mockResolvedValue({
      success: true,
      data: [
        createSkill(),
        createSkill({ id: 'skill-2', name: 'Skill Two', folderName: 'skill-two', contentHash: 'hash-2' })
      ]
    })
    mockToggle.mockImplementation(async ({ skillId, isEnabled }) => ({
      success: true,
      data: createSkill({ id: skillId, isEnabled, updatedAt: 2 })
    }))
    mockUninstall.mockResolvedValue({ success: true, data: null })
    mockRescan.mockResolvedValue({ success: true, data: { skills: [], changeCount: 0 } })

    ;(window as any).api = {
      skill: {
        list: mockList,
        toggle: mockToggle,
        uninstall: mockUninstall,
        rescan: mockRescan
      }
    }
  })

  afterEach(() => {
    delete (window as any).api
    vi.clearAllMocks()
  })

  it('updates the toggled skill in place without reloading the list', async () => {
    const { result } = renderHook(() => useInstalledSkills('agent-1'))

    await waitFor(() => {
      expect(result.current.skills).toHaveLength(2)
    })

    let toggleSuccess = false
    await act(async () => {
      toggleSuccess = await result.current.toggle('skill-1', true)
    })

    expect(toggleSuccess).toBe(true)
    expect(mockToggle).toHaveBeenCalledWith({ skillId: 'skill-1', agentId: 'agent-1', isEnabled: true })
    expect(mockList).toHaveBeenCalledTimes(1)
    expect(result.current.skills.find((skill) => skill.id === 'skill-1')).toEqual(
      createSkill({ id: 'skill-1', isEnabled: true, updatedAt: 2 })
    )
  })

  it('rescan updates skills state and returns change count', async () => {
    const rescannedSkills = [
      createSkill(),
      createSkill({ id: 'skill-2', name: 'Skill Two', folderName: 'skill-two', contentHash: 'hash-2' }),
      createSkill({ id: 'skill-3', name: 'New Skill', folderName: 'new-skill', contentHash: 'hash-3' })
    ]
    mockRescan.mockResolvedValue({
      success: true,
      data: { skills: rescannedSkills, changeCount: 1 }
    })

    const { result } = renderHook(() => useInstalledSkills('agent-1'))

    await waitFor(() => {
      expect(result.current.skills).toHaveLength(2)
    })

    let changeCount = 0
    await act(async () => {
      changeCount = await result.current.rescan()
    })

    expect(changeCount).toBe(1)
    expect(mockRescan).toHaveBeenCalledWith('agent-1')
    expect(result.current.skills).toHaveLength(3)
    expect(result.current.skills.find((s) => s.id === 'skill-3')).toEqual(
      createSkill({ id: 'skill-3', name: 'New Skill', folderName: 'new-skill', contentHash: 'hash-3' })
    )
  })

  it('rescan sets rescanning flag during operation', async () => {
    let resolveRescan: (value: any) => void
    const rescanPromise = new Promise((resolve) => {
      resolveRescan = resolve
    })
    mockRescan.mockReturnValue(rescanPromise)

    const { result } = renderHook(() => useInstalledSkills())

    await waitFor(() => {
      expect(result.current.rescanning).toBe(false)
    })

    let rescanResult: Promise<number>
    await act(async () => {
      rescanResult = result.current.rescan()
    })

    // Should be rescanning while the IPC call is in-flight
    expect(result.current.rescanning).toBe(true)

    await act(async () => {
      resolveRescan!({ success: true, data: { skills: [], changeCount: 0 } })
      await rescanResult!
    })

    expect(result.current.rescanning).toBe(false)
  })
})
