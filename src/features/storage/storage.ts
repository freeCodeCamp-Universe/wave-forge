import type {
  Project,
  ProjectId,
  ProjectListItem,
  AudioBufferRecord,
  AudioBufferId,
  PersistedProject,
  ProjectRecoverySnapshot,
} from './types'
import {
  DATABASE_NAME,
  DATABASE_VERSION,
  STORES,
  createProjectListItem,
  normalizeProject,
} from './types'

export class StorageError extends Error {
  cause?: unknown

  constructor(message: string, cause?: unknown) {
    super(message)
    this.name = 'StorageError'
    if (cause !== undefined) {
      this.cause = cause
    }
  }
}

export class StorageService {
  private db: IDBDatabase | null = null

  async initialize(): Promise<void> {
    return new Promise((resolve, reject) => {
      const request = indexedDB.open(DATABASE_NAME, DATABASE_VERSION)

      request.onerror = () => {
        reject(new StorageError('Failed to open database', request.error))
      }

      request.onsuccess = () => {
        this.db = request.result
        resolve()
      }

      request.onupgradeneeded = (event) => {
        const db = (event.target as IDBOpenDBRequest).result

        if (!db.objectStoreNames.contains(STORES.PROJECTS)) {
          db.createObjectStore(STORES.PROJECTS, { keyPath: 'id' })
        }

        if (!db.objectStoreNames.contains(STORES.AUDIO_BUFFERS)) {
          const audioStore = db.createObjectStore(STORES.AUDIO_BUFFERS, {
            keyPath: 'id',
          })
          audioStore.createIndex('projectId', 'projectId', { unique: false })
        }

        if (!db.objectStoreNames.contains(STORES.RECOVERY_SNAPSHOTS)) {
          const recoveryStore = db.createObjectStore(STORES.RECOVERY_SNAPSHOTS, {
            keyPath: 'id',
          })
          recoveryStore.createIndex('projectId', 'projectId', { unique: false })
          recoveryStore.createIndex('updatedAt', 'updatedAt', { unique: false })
        }
      }
    })
  }

  private ensureInitialized(): void {
    if (!this.db) {
      throw new StorageError('Database not initialized. Call initialize() first.')
    }
  }

  async saveProject(project: Project): Promise<void> {
    this.ensureInitialized()

    return new Promise((resolve, reject) => {
      const transaction = this.db!.transaction([STORES.PROJECTS], 'readwrite')
      const store = transaction.objectStore(STORES.PROJECTS)
      const updatedProject = normalizeProject({
        ...project,
        updatedAt: Date.now(),
      })
      const request = store.put(updatedProject)

      request.onerror = () => {
        reject(new StorageError('Failed to save project', request.error))
      }

      request.onsuccess = () => resolve()
    })
  }

  async loadProject(projectId: ProjectId): Promise<Project | null> {
    this.ensureInitialized()

    return new Promise((resolve, reject) => {
      const transaction = this.db!.transaction([STORES.PROJECTS], 'readonly')
      const store = transaction.objectStore(STORES.PROJECTS)
      const request = store.get(projectId)

      request.onerror = () => {
        reject(new StorageError('Failed to load project', request.error))
      }

      request.onsuccess = () => {
        const project = request.result as PersistedProject | undefined
        resolve(project ? normalizeProject(project) : null)
      }
    })
  }

  async deleteProject(projectId: ProjectId): Promise<void> {
    this.ensureInitialized()

    return new Promise((resolve, reject) => {
      const transaction = this.db!.transaction([STORES.PROJECTS, STORES.AUDIO_BUFFERS], 'readwrite')

      const projectStore = transaction.objectStore(STORES.PROJECTS)
      const projectRequest = projectStore.delete(projectId)

      projectRequest.onerror = () => {
        reject(new StorageError('Failed to delete project', projectRequest.error))
      }

      const audioStore = transaction.objectStore(STORES.AUDIO_BUFFERS)
      const audioIndex = audioStore.index('projectId')
      const audioRequest = audioIndex.getAllKeys(projectId)

      audioRequest.onsuccess = () => {
        const keys = audioRequest.result as IDBValidKey[]
        for (const key of keys) {
          audioStore.delete(key)
        }
      }

      audioRequest.onerror = () => {
        reject(new StorageError('Failed to delete audio buffers', audioRequest.error))
      }

      transaction.oncomplete = () => resolve()
      transaction.onerror = () => {
        reject(new StorageError('Failed to delete project', transaction.error))
      }
    })
  }

  async listProjects(): Promise<ProjectListItem[]> {
    this.ensureInitialized()

    return new Promise((resolve, reject) => {
      const transaction = this.db!.transaction([STORES.PROJECTS], 'readonly')
      const store = transaction.objectStore(STORES.PROJECTS)
      const request = store.getAll()

      request.onerror = () => {
        reject(new StorageError('Failed to list projects', request.error))
      }

      request.onsuccess = () => {
        const projects = request.result as PersistedProject[]
        const items = projects.map((project) => createProjectListItem(normalizeProject(project)))
        items.sort((a, b) => b.updatedAt - a.updatedAt)
        resolve(items)
      }
    })
  }

  async saveRecoverySnapshot(snapshot: ProjectRecoverySnapshot): Promise<void> {
    this.ensureInitialized()

    return new Promise((resolve, reject) => {
      const transaction = this.db!.transaction([STORES.RECOVERY_SNAPSHOTS], 'readwrite')
      const store = transaction.objectStore(STORES.RECOVERY_SNAPSHOTS)
      const request = store.put({
        ...snapshot,
        project: normalizeProject(snapshot.project),
      })

      request.onerror = () => {
        reject(new StorageError('Failed to save recovery snapshot', request.error))
      }

      request.onsuccess = () => resolve()
    })
  }

  async listRecoverySnapshots(): Promise<ProjectRecoverySnapshot[]> {
    this.ensureInitialized()

    return new Promise((resolve, reject) => {
      const transaction = this.db!.transaction([STORES.RECOVERY_SNAPSHOTS], 'readonly')
      const store = transaction.objectStore(STORES.RECOVERY_SNAPSHOTS)
      const request = store.getAll()

      request.onerror = () => {
        reject(new StorageError('Failed to list recovery snapshots', request.error))
      }

      request.onsuccess = () => {
        const snapshots = (request.result as ProjectRecoverySnapshot[]).map((snapshot) => ({
          ...snapshot,
          project: normalizeProject(snapshot.project),
        }))
        snapshots.sort((a, b) => b.updatedAt - a.updatedAt)
        resolve(snapshots)
      }
    })
  }

  async deleteRecoverySnapshot(snapshotId: string): Promise<void> {
    this.ensureInitialized()

    return new Promise((resolve, reject) => {
      const transaction = this.db!.transaction([STORES.RECOVERY_SNAPSHOTS], 'readwrite')
      const store = transaction.objectStore(STORES.RECOVERY_SNAPSHOTS)
      const request = store.delete(snapshotId)

      request.onerror = () => {
        reject(new StorageError('Failed to delete recovery snapshot', request.error))
      }

      request.onsuccess = () => resolve()
    })
  }

  async cleanupRecoverySnapshots({
    maxAgeMs,
    maxSnapshots,
  }: {
    maxAgeMs: number
    maxSnapshots: number
  }): Promise<void> {
    this.ensureInitialized()

    const snapshots = await this.listRecoverySnapshots()
    const now = Date.now()
    const snapshotIdsToDelete = snapshots
      .filter((snapshot, index) => now - snapshot.updatedAt > maxAgeMs || index >= maxSnapshots)
      .map((snapshot) => snapshot.id)

    if (snapshotIdsToDelete.length === 0) return

    return new Promise((resolve, reject) => {
      const transaction = this.db!.transaction([STORES.RECOVERY_SNAPSHOTS], 'readwrite')
      const store = transaction.objectStore(STORES.RECOVERY_SNAPSHOTS)

      for (const snapshotId of snapshotIdsToDelete) {
        store.delete(snapshotId)
      }

      transaction.oncomplete = () => resolve()
      transaction.onerror = () => {
        reject(new StorageError('Failed to clean up recovery snapshots', transaction.error))
      }
    })
  }

  async saveAudioBuffer(buffer: AudioBufferRecord): Promise<void> {
    this.ensureInitialized()

    return new Promise((resolve, reject) => {
      const transaction = this.db!.transaction([STORES.AUDIO_BUFFERS], 'readwrite')
      const store = transaction.objectStore(STORES.AUDIO_BUFFERS)
      const request = store.put(buffer)

      request.onerror = () => {
        reject(new StorageError('Failed to save audio buffer', request.error))
      }

      request.onsuccess = () => resolve()
    })
  }

  async loadAudioBuffer(bufferId: AudioBufferId): Promise<AudioBufferRecord | null> {
    this.ensureInitialized()

    return new Promise((resolve, reject) => {
      const transaction = this.db!.transaction([STORES.AUDIO_BUFFERS], 'readonly')
      const store = transaction.objectStore(STORES.AUDIO_BUFFERS)
      const request = store.get(bufferId)

      request.onerror = () => {
        reject(new StorageError('Failed to load audio buffer', request.error))
      }

      request.onsuccess = () => {
        resolve(request.result ?? null)
      }
    })
  }

  async loadProjectAudioBuffers(projectId: ProjectId): Promise<AudioBufferRecord[]> {
    this.ensureInitialized()

    return new Promise((resolve, reject) => {
      const transaction = this.db!.transaction([STORES.AUDIO_BUFFERS], 'readonly')
      const store = transaction.objectStore(STORES.AUDIO_BUFFERS)
      const index = store.index('projectId')
      const request = index.getAll(projectId)

      request.onerror = () => {
        reject(new StorageError('Failed to load audio buffers', request.error))
      }

      request.onsuccess = () => {
        resolve(request.result ?? [])
      }
    })
  }

  async deleteAudioBuffer(bufferId: AudioBufferId): Promise<void> {
    this.ensureInitialized()

    return new Promise((resolve, reject) => {
      const transaction = this.db!.transaction([STORES.AUDIO_BUFFERS], 'readwrite')
      const store = transaction.objectStore(STORES.AUDIO_BUFFERS)
      const request = store.delete(bufferId)

      request.onerror = () => {
        reject(new StorageError('Failed to delete audio buffer', request.error))
      }

      request.onsuccess = () => resolve()
    })
  }

  async deleteAudioBuffers(bufferIds: AudioBufferId[]): Promise<void> {
    this.ensureInitialized()

    if (bufferIds.length === 0) return

    return new Promise((resolve, reject) => {
      const transaction = this.db!.transaction([STORES.AUDIO_BUFFERS], 'readwrite')
      const store = transaction.objectStore(STORES.AUDIO_BUFFERS)

      for (const bufferId of bufferIds) {
        store.delete(bufferId)
      }

      transaction.oncomplete = () => resolve()
      transaction.onerror = () => {
        reject(new StorageError('Failed to delete audio buffers', transaction.error))
      }
    })
  }

  close(): void {
    if (this.db) {
      this.db.close()
      this.db = null
    }
  }
}

export const storageService = new StorageService()
