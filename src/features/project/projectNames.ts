import type { ProjectListItem } from '../storage'

export type ProjectNameLookupItem = Pick<ProjectListItem, 'id' | 'name' | 'updatedAt'>

export const findProjectNameDuplicate = <TProject extends ProjectNameLookupItem>(
  name: string,
  projects: TProject[],
  ignoredProjectId?: string | null
): TProject | null => {
  const targetName = name.trim()
  if (!targetName) return null

  return (
    projects
      .filter((project) => project.id !== ignoredProjectId && project.name.trim() === targetName)
      .sort((a, b) => b.updatedAt - a.updatedAt)[0] ?? null
  )
}

export const getNextAvailableProjectName = (
  name: string,
  projects: ProjectNameLookupItem[]
): string => {
  const baseName = name.trim() || 'Untitled Project'
  const existingNames = new Set(projects.map((project) => project.name.trim()))

  if (!existingNames.has(baseName)) return baseName

  let suffix = 2
  while (existingNames.has(`${baseName} (${suffix})`)) {
    suffix += 1
  }

  return `${baseName} (${suffix})`
}

export const getDuplicateProjectNameCounts = (
  projects: ProjectNameLookupItem[]
): Map<string, number> => {
  const counts = new Map<string, number>()

  for (const project of projects) {
    const name = project.name.trim()
    counts.set(name, (counts.get(name) ?? 0) + 1)
  }

  return counts
}
