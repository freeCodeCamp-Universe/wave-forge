import { describe, expect, it } from 'vitest'
import {
  findProjectNameDuplicate,
  getDuplicateProjectNameCounts,
  getNextAvailableProjectName,
} from './projectNames'

const createProjectItem = (id: string, name: string, updatedAt: number) => ({
  id,
  name,
  updatedAt,
})

describe('project name helpers', () => {
  it('detects duplicate project names by trimmed exact name', () => {
    const duplicate = findProjectNameDuplicate(' My Song ', [
      createProjectItem('older', 'My Song', 1000),
      createProjectItem('newer', 'My Song', 2000),
      createProjectItem('other', 'my song', 3000),
    ])

    expect(duplicate).toEqual(createProjectItem('newer', 'My Song', 2000))
  })

  it('can ignore a project id when checking for duplicates', () => {
    expect(
      findProjectNameDuplicate(
        'My Song',
        [createProjectItem('current', 'My Song', 1000)],
        'current'
      )
    ).toBeNull()
  })

  it('generates the next available suffix', () => {
    expect(
      getNextAvailableProjectName('My Song', [
        createProjectItem('one', 'My Song', 1000),
        createProjectItem('two', 'My Song (2)', 2000),
        createProjectItem('four', 'My Song (4)', 3000),
      ])
    ).toBe('My Song (3)')
  })

  it('counts duplicate project names for browser display', () => {
    expect(
      getDuplicateProjectNameCounts([
        createProjectItem('one', 'My Song', 1000),
        createProjectItem('two', 'My Song', 2000),
        createProjectItem('three', 'Other Song', 3000),
      ]).get('My Song')
    ).toBe(2)
  })
})
