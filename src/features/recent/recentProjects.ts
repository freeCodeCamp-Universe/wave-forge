import type { Project, ProjectListItem } from '../storage/types'
import { normalizeProject, serializeProjectToJson } from '../storage/types'

export const RECENT_PROJECTS_STORAGE_KEY = 'waveforge-recent-projects'
export const RECENT_PROJECTS_LIMIT = 15

export type RecentProjectKind = 'browser' | 'imported'
export type ImportedRecentProjectSource = 'Project JSON' | 'Portable Bundle'

export interface BrowserRecentProject {
  id: string
  kind: 'browser'
  projectId: string
  name: string
  updatedAt: number
  lastOpenedAt: number
}

export interface ImportedRecentProject {
  id: string
  kind: 'imported'
  source: ImportedRecentProjectSource
  name: string
  updatedAt: number
  lastOpenedAt: number
  projectJson: string
  openProjectId: string | null
}

export type RecentProjectEntry = BrowserRecentProject | ImportedRecentProject

type RecentProjectStorage = Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>

const getStorage = (): RecentProjectStorage | null => {
  if (typeof window === 'undefined') return null
  const storage = window.localStorage as Partial<RecentProjectStorage>
  if (
    typeof storage.getItem !== 'function' ||
    typeof storage.setItem !== 'function' ||
    typeof storage.removeItem !== 'function'
  ) {
    return null
  }

  return storage as RecentProjectStorage
}

const isRecentProjectEntry = (value: unknown): value is RecentProjectEntry => {
  if (value === null || typeof value !== 'object') return false

  const item = value as Partial<RecentProjectEntry>
  if (typeof item.id !== 'string' || typeof item.name !== 'string') return false
  if (!Number.isFinite(item.updatedAt) || !Number.isFinite(item.lastOpenedAt)) return false

  if (item.kind === 'browser') {
    return typeof (item as BrowserRecentProject).projectId === 'string'
  }

  if (item.kind === 'imported') {
    return (
      typeof (item as ImportedRecentProject).projectJson === 'string' &&
      ((item as ImportedRecentProject).source === 'Project JSON' ||
        (item as ImportedRecentProject).source === 'Portable Bundle')
    )
  }

  return false
}

export const readRecentProjects = (
  storage: RecentProjectStorage | null = getStorage()
): RecentProjectEntry[] => {
  if (!storage) return []

  const raw = storage.getItem(RECENT_PROJECTS_STORAGE_KEY)
  if (!raw) return []

  try {
    const parsed: unknown = JSON.parse(raw)
    if (!Array.isArray(parsed)) return []

    return parsed.filter(isRecentProjectEntry).slice(0, RECENT_PROJECTS_LIMIT)
  } catch {
    storage.removeItem(RECENT_PROJECTS_STORAGE_KEY)
    return []
  }
}

export const writeRecentProjects = (
  entries: RecentProjectEntry[],
  storage: RecentProjectStorage | null = getStorage()
): RecentProjectEntry[] => {
  const nextEntries = entries
    .sort((first, second) => second.lastOpenedAt - first.lastOpenedAt)
    .slice(0, RECENT_PROJECTS_LIMIT)

  if (storage) {
    storage.setItem(RECENT_PROJECTS_STORAGE_KEY, JSON.stringify(nextEntries))
  }

  return nextEntries
}

export const addBrowserRecentProject = (
  entries: RecentProjectEntry[],
  project: Pick<Project | ProjectListItem, 'id' | 'name' | 'updatedAt'>,
  openedAt = Date.now()
): RecentProjectEntry[] => {
  const nextEntry: BrowserRecentProject = {
    id: `browser:${project.id}`,
    kind: 'browser',
    projectId: project.id,
    name: project.name.trim() || 'Untitled Project',
    updatedAt: project.updatedAt,
    lastOpenedAt: openedAt,
  }

  return [
    nextEntry,
    ...entries.filter(
      (entry) => !(entry.kind === 'browser' && entry.projectId === project.id)
    ),
  ].slice(0, RECENT_PROJECTS_LIMIT)
}

export const addImportedRecentProject = (
  entries: RecentProjectEntry[],
  project: Project,
  source: ImportedRecentProjectSource,
  openProjectId: string | null,
  openedAt = Date.now()
): RecentProjectEntry[] => {
  const normalizedProject = normalizeProject(project)
  const nextEntry: ImportedRecentProject = {
    id: `imported:${source}:${normalizedProject.id}`,
    kind: 'imported',
    source,
    name: normalizedProject.name.trim() || 'Untitled Project',
    updatedAt: normalizedProject.updatedAt,
    lastOpenedAt: openedAt,
    projectJson: serializeProjectToJson(normalizedProject),
    openProjectId,
  }

  return [
    nextEntry,
    ...entries.filter((entry) => entry.id !== nextEntry.id),
  ].slice(0, RECENT_PROJECTS_LIMIT)
}

export const pruneMissingBrowserRecentProjects = (
  entries: RecentProjectEntry[],
  projects: ProjectListItem[]
): RecentProjectEntry[] => {
  const projectsById = new Map(projects.map((project) => [project.id, project]))

  return entries
    .filter((entry) => entry.kind !== 'browser' || projectsById.has(entry.projectId))
    .map((entry) => {
      if (entry.kind !== 'browser') return entry

      const project = projectsById.get(entry.projectId)
      if (!project) return entry

      return {
        ...entry,
        name: project.name,
        updatedAt: project.updatedAt,
      }
    })
}

export const parseImportedRecentProject = (entry: ImportedRecentProject): Project | null => {
  try {
    return normalizeProject(JSON.parse(entry.projectJson))
  } catch {
    return null
  }
}
