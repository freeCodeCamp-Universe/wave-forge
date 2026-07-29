import { useEffect, useRef, useState } from 'react'

export interface StartupProjectModalProps {
  onCreateProject: (name: string) => void | Promise<void>
  onOpenSavedProjects?: () => void
  onOpenProjectFile?: () => void
  title?: string
  createButtonLabel?: string
  isCreatingProject?: boolean
  createError?: string | null
  onClearCreateError?: () => void
}

const getFocusableElements = (container: HTMLElement): HTMLElement[] =>
  Array.from(
    container.querySelectorAll<HTMLElement>(
      'button:not(:disabled), input:not(:disabled), select:not(:disabled), textarea:not(:disabled), [href], [tabindex]:not([tabindex="-1"])'
    )
  ).filter((element) => !element.hasAttribute('aria-hidden'))

export function StartupProjectModal({
  onCreateProject,
  onOpenSavedProjects,
  onOpenProjectFile,
  title = 'Create project',
  createButtonLabel = 'Create Project',
  isCreatingProject = false,
  createError = null,
  onClearCreateError,
}: StartupProjectModalProps) {
  const [projectName, setProjectName] = useState('')
  const [error, setError] = useState<string | null>(null)
  const modalRef = useRef<HTMLDialogElement>(null)
  const inputRef = useRef<HTMLInputElement>(null)
  const projectNameDescriptionId = 'startup-project-name-description'
  const projectNameErrorId = 'startup-project-name-error'

  useEffect(() => {
    const modal = modalRef.current
    if (!modal) return

    if (typeof modal.showModal === 'function') {
      modal.showModal()
    } else {
      modal.setAttribute('open', '')
    }

    inputRef.current?.focus()

    return () => {
      if (modal.open && typeof modal.close === 'function') {
        modal.close()
      } else {
        modal.removeAttribute('open')
      }
    }
  }, [])

  const handleSubmit = async () => {
    if (isCreatingProject) return

    const nextProjectName = projectName.trim()
    if (!nextProjectName) {
      setError('Name is required.')
      inputRef.current?.focus()
      return
    }

    await onCreateProject(nextProjectName)
  }

  const displayedError = createError ?? error

  return (
    <dialog
      ref={modalRef}
      className="app-confirm-modal app-startup-modal"
      aria-modal="true"
      aria-labelledby="startup-project-modal-title"
      onCancel={(event) => {
        event.preventDefault()
      }}
      onKeyDown={(event) => {
        if (event.key !== 'Tab' || !modalRef.current) return

        const focusableElements = getFocusableElements(modalRef.current)
        if (focusableElements.length === 0) return

        const firstElement = focusableElements[0]
        const lastElement = focusableElements[focusableElements.length - 1]

        if (event.shiftKey && document.activeElement === firstElement) {
          event.preventDefault()
          lastElement.focus()
        } else if (!event.shiftKey && document.activeElement === lastElement) {
          event.preventDefault()
          firstElement.focus()
        }
      }}
    >
      <form
        className="app-startup-modal__form"
        onSubmit={(event) => {
          event.preventDefault()
          handleSubmit()
        }}
      >
        <h2 id="startup-project-modal-title" className="app-confirm-modal__title">
          {title}
        </h2>
        <label className="app-save-as-modal__field" htmlFor="startup-project-name">
          <span className="app-save-as-modal__label">Project name</span>
          <input
            id="startup-project-name"
            ref={inputRef}
            className="app-save-as-modal__input"
            value={projectName}
            onChange={(event) => {
              setProjectName(event.target.value)
              setError(null)
              onClearCreateError?.()
            }}
            autoComplete="off"
            required
            aria-invalid={displayedError ? 'true' : undefined}
            aria-describedby={
              displayedError
                ? `${projectNameDescriptionId} ${projectNameErrorId}`
                : projectNameDescriptionId
            }
          />
        </label>
        <p id={projectNameDescriptionId} className="app-save-as-modal__hint">
          Project name is required.
        </p>
        {displayedError && (
          <p id={projectNameErrorId} className="app-save-as-modal__error" role="alert">
            {displayedError}
          </p>
        )}
        <div className="app-startup-modal__actions">
          <button
            type="submit"
            className="app-confirm-modal__btn app-startup-modal__create-btn"
            disabled={isCreatingProject}
          >
            {isCreatingProject ? 'Creating...' : createButtonLabel}
          </button>
        </div>
        {(onOpenSavedProjects || onOpenProjectFile) && (
          <div className="app-startup-modal__open-options" aria-label="Open project options">
            {onOpenSavedProjects && (
              <button
                type="button"
                className="app-confirm-modal__btn"
                onClick={onOpenSavedProjects}
              >
                Open Saved Project
                <span className="app-confirm-modal__btn-detail">
                  Open a project saved in this browser.
                </span>
              </button>
            )}
            {onOpenProjectFile && (
              <button type="button" className="app-confirm-modal__btn" onClick={onOpenProjectFile}>
                Open From Computer
                <span className="app-confirm-modal__btn-detail">
                  Open a WaveForge project file from your device.
                </span>
              </button>
            )}
          </div>
        )}
      </form>
    </dialog>
  )
}
