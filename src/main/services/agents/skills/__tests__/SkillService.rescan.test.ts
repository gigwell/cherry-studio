import { beforeEach, describe, expect, it, vi } from 'vitest'

const mockReaddir = vi.fn()
const mockFindSkillMdPath = vi.fn()
const mockParseSkillMetadata = vi.fn()
const mockComputeContentHash = vi.fn()
const mockGetDataPath = vi.fn()
const mockRandomUUID = vi.fn()

// Repository mocks
const mockRepoList = vi.fn()
const mockRepoGetByFolderName = vi.fn()
const mockRepoGetById = vi.fn()
const mockRepoInsert = vi.fn()
const mockRepoUpdateMetadata = vi.fn()
const mockRepoDelete = vi.fn()

// AgentSkillRepository mock
const mockAgentSkillRepoGetByAgentId = vi.fn()
const mockAgentSkillRepoGetBySkillId = vi.fn()

// Installer mock
const mockInstallerUninstall = vi.fn()

vi.mock('node:fs', () => ({
  promises: {
    readdir: (...args: unknown[]) => mockReaddir(...args)
  }
}))

vi.mock('node:crypto', () => ({
  randomUUID: () => mockRandomUUID()
}))

vi.mock('@main/utils', () => ({
  getDataPath: (subPath: string) => mockGetDataPath(subPath)
}))

vi.mock('@main/utils/markdownParser', () => ({
  findSkillMdPath: (...args: unknown[]) => mockFindSkillMdPath(...args),
  parseSkillMetadata: (...args: unknown[]) => mockParseSkillMetadata(...args)
}))

vi.mock('../SkillInstaller', () => ({
  SkillInstaller: class {
    computeContentHash = (...args: unknown[]) => mockComputeContentHash(...args)
    uninstall = (...args: unknown[]) => mockInstallerUninstall(...args)
  }
}))

vi.mock('../SkillRepository', () => ({
  SkillRepository: {
    getInstance: () => ({
      list: mockRepoList,
      getByFolderName: mockRepoGetByFolderName,
      getById: mockRepoGetById,
      insert: mockRepoInsert,
      updateMetadata: mockRepoUpdateMetadata,
      delete: mockRepoDelete,
      getDatabase: vi.fn()
    })
  }
}))

vi.mock('../AgentSkillRepository', () => ({
  AgentSkillRepository: {
    getInstance: () => ({
      getByAgentId: mockAgentSkillRepoGetByAgentId,
      getBySkillId: mockAgentSkillRepoGetBySkillId
    })
  }
}))

vi.mock('@main/utils/file', () => ({
  directoryExists: vi.fn().mockResolvedValue(true)
}))

vi.mock('@main/utils/fileOperations', () => ({
  deleteDirectoryRecursive: vi.fn()
}))

vi.mock('electron', () => ({
  app: { getPath: vi.fn().mockReturnValue('/tmp'), getVersion: vi.fn().mockReturnValue('1.0.0') },
  net: {}
}))

vi.mock('drizzle-orm', () => ({
  eq: vi.fn()
}))

const { SkillService } = await import('../SkillService')

describe('SkillService.rescan', () => {
  let service: any

  const SKILLS_ROOT = '/data/Skills'

  beforeEach(() => {
    vi.clearAllMocks()
    mockGetDataPath.mockReturnValue(SKILLS_ROOT)
    mockRandomUUID.mockReturnValue('test-uuid')

    // Default: existing skills list is empty
    mockRepoList.mockResolvedValue([])
    mockAgentSkillRepoGetByAgentId.mockResolvedValue([])
    mockAgentSkillRepoGetBySkillId.mockResolvedValue([])
    mockInstallerUninstall.mockResolvedValue(undefined)
    mockRepoDelete.mockResolvedValue(true)
  })

  // Reset singleton between tests
  beforeEach(() => {
    // Access private static instance and reset
    const svc = SkillService as any
    svc.instance = null
    service = SkillService.getInstance()
  })

  it('should register a new skill directory with SKILL.md', async () => {
    mockReaddir.mockResolvedValue([{ name: 'my-skill', isDirectory: () => true }])
    mockFindSkillMdPath.mockResolvedValue('/data/Skills/my-skill/SKILL.md')
    mockComputeContentHash.mockResolvedValue('hash-new')
    mockParseSkillMetadata.mockResolvedValue({
      name: 'My Skill',
      description: 'A test skill',
      author: 'Test Author',
      tags: ['test'],
      filename: 'my-skill'
    })
    mockRepoInsert.mockResolvedValue({ id: 'test-uuid', name: 'My Skill' })

    const result = await service.rescan()

    expect(result.changeCount).toBe(1)
    expect(mockRepoInsert).toHaveBeenCalledWith(
      expect.objectContaining({
        name: 'My Skill',
        folder_name: 'my-skill',
        source: 'local',
        content_hash: 'hash-new'
      })
    )
  })

  it('should update metadata for an existing skill with changed content hash', async () => {
    const existingSkill = {
      id: 'existing-id',
      name: 'My Skill',
      description: 'Old description',
      folderName: 'my-skill',
      source: 'marketplace',
      sourceUrl: 'https://example.com',
      namespace: null,
      author: 'Old Author',
      tags: [],
      contentHash: 'old-hash',
      isEnabled: false,
      createdAt: 1,
      updatedAt: 1
    }
    mockRepoList.mockResolvedValue([existingSkill])
    mockReaddir.mockResolvedValue([{ name: 'my-skill', isDirectory: () => true }])
    mockFindSkillMdPath.mockResolvedValue('/data/Skills/my-skill/SKILL.md')
    mockComputeContentHash.mockResolvedValue('new-hash')
    mockParseSkillMetadata.mockResolvedValue({
      name: 'Updated Skill',
      description: 'New description',
      author: 'New Author',
      tags: ['updated'],
      filename: 'my-skill'
    })

    const result = await service.rescan()

    expect(result.changeCount).toBe(1)
    expect(mockRepoUpdateMetadata).toHaveBeenCalledWith('existing-id', {
      name: 'Updated Skill',
      description: 'New description',
      author: 'New Author',
      tags: JSON.stringify(['updated']),
      content_hash: 'new-hash'
    })
  })

  it('should skip an existing skill with unchanged content hash', async () => {
    const existingSkill = {
      id: 'existing-id',
      name: 'My Skill',
      description: 'Same',
      folderName: 'my-skill',
      source: 'local',
      sourceUrl: null,
      namespace: null,
      author: null,
      tags: [],
      contentHash: 'same-hash',
      isEnabled: false,
      createdAt: 1,
      updatedAt: 1
    }
    mockRepoList.mockResolvedValue([existingSkill])
    mockReaddir.mockResolvedValue([{ name: 'my-skill', isDirectory: () => true }])
    mockFindSkillMdPath.mockResolvedValue('/data/Skills/my-skill/SKILL.md')
    mockComputeContentHash.mockResolvedValue('same-hash')

    const result = await service.rescan()

    expect(result.changeCount).toBe(0)
    expect(mockRepoInsert).not.toHaveBeenCalled()
    expect(mockRepoUpdateMetadata).not.toHaveBeenCalled()
  })

  it('should skip directories without SKILL.md', async () => {
    mockReaddir.mockResolvedValue([
      { name: 'not-a-skill', isDirectory: () => true },
      { name: 'also-not-skill', isDirectory: () => true }
    ])
    mockFindSkillMdPath.mockResolvedValue(null)

    const result = await service.rescan()

    expect(result.changeCount).toBe(0)
    expect(mockRepoInsert).not.toHaveBeenCalled()
  })

  it('should skip non-directory entries', async () => {
    mockReaddir.mockResolvedValue([
      { name: 'some-file.txt', isDirectory: () => false },
      { name: 'README.md', isDirectory: () => false }
    ])

    const result = await service.rescan()

    expect(result.changeCount).toBe(0)
    expect(mockFindSkillMdPath).not.toHaveBeenCalled()
  })

  it('should return zero changes when skills directory does not exist', async () => {
    mockReaddir.mockRejectedValue(Object.assign(new Error('ENOENT'), { code: 'ENOENT' }))
    mockRepoList.mockResolvedValue([])

    const result = await service.rescan()

    expect(result.changeCount).toBe(0)
    expect(result.skills).toEqual([])
  })

  it('should remove orphaned DB skills whose directories are missing on disk', async () => {
    const orphanedSkill = {
      id: 'orphaned-id',
      name: 'Orphaned Skill',
      description: 'Gone from disk',
      folderName: 'orphaned-skill',
      source: 'local',
      sourceUrl: null,
      namespace: null,
      author: null,
      tags: [],
      contentHash: 'orphan-hash',
      isEnabled: false,
      createdAt: 1,
      updatedAt: 1
    }
    mockRepoList.mockResolvedValue([orphanedSkill])
    mockRepoGetById.mockResolvedValue(orphanedSkill)
    mockAgentSkillRepoGetBySkillId.mockResolvedValue([])
    mockInstallerUninstall.mockResolvedValue(undefined)
    mockRepoDelete.mockResolvedValue(true)
    mockReaddir.mockResolvedValue([])

    const result = await service.rescan()

    expect(result.changeCount).toBe(1)
    expect(mockRepoGetById).toHaveBeenCalledWith('orphaned-id')
    expect(mockRepoDelete).toHaveBeenCalledWith('orphaned-id')
  })

  it('should count both inserts and updates', async () => {
    const existingSkill = {
      id: 'existing-id',
      name: 'Existing',
      description: 'Old',
      folderName: 'existing-skill',
      source: 'local',
      sourceUrl: null,
      namespace: null,
      author: null,
      tags: [],
      contentHash: 'old-hash',
      isEnabled: false,
      createdAt: 1,
      updatedAt: 1
    }
    mockRepoList.mockResolvedValue([existingSkill])
    mockReaddir.mockResolvedValue([
      { name: 'existing-skill', isDirectory: () => true },
      { name: 'new-skill', isDirectory: () => true }
    ])
    mockFindSkillMdPath.mockResolvedValue('/data/Skills/SKILL.md')
    mockComputeContentHash
      .mockResolvedValueOnce('new-hash') // existing-skill (changed)
      .mockResolvedValueOnce('brand-new-hash') // new-skill
    mockParseSkillMetadata
      .mockResolvedValueOnce({
        name: 'Updated',
        description: 'New',
        author: null,
        tags: null,
        filename: 'existing-skill'
      })
      .mockResolvedValueOnce({
        name: 'New Skill',
        description: 'Brand new',
        author: null,
        tags: null,
        filename: 'new-skill'
      })
    mockRepoUpdateMetadata.mockResolvedValue(undefined)
    mockRepoInsert.mockResolvedValue({ id: 'test-uuid', name: 'New Skill' })

    const result = await service.rescan()

    expect(result.changeCount).toBe(2)
  })
})
