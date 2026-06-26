import { useEffect, useRef, useState } from 'react'

export interface StartupProjectModalProps {
  onCreateProject: (name: string) => void
  onOpenSavedProjects?: () => void
  onOpenProjectFile?: () => void
  title?: string
  createButtonLabel?: string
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
}: StartupProjectModalProps) {
  const [projectName, setProjectName] = useState('')
  const [error, setError] = useState<string | null>(null)
  const modalRef = useRef<HTMLFormElement>(null)
  const inputRef = useRef<HTMLInputElement>(null)

  useEffect(() => {
    inputRef.current?.focus()
  }, [])

  const handleSubmit = () => {
    const nextProjectName = projectName.trim()
    if (!nextProjectName) {
      setError('Name is required.')
      inputRef.current?.focus()
      return
    }

    onCreateProject(nextProjectName)
  }

  return (
    <div className="app-confirm-modal__backdrop" role="presentation">
      <form
        ref={modalRef}
        className="app-confirm-modal app-startup-modal"
        role="dialog"
        aria-modal="true"
        aria-labelledby="startup-project-modal-title"
        onSubmit={(event) => {
          event.preventDefault()
          handleSubmit()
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
        <h2 id="startup-project-modal-title" className="app-confirm-modal__title">
          {title}
        </h2>
        <label className="app-save-as-modal__field">
          <span className="app-save-as-modal__label">Project name</span>
          <input
            ref={inputRef}
            className="app-save-as-modal__input"
            value={projectName}
            onChange={(event) => {
              setProjectName(event.target.value)
              setError(null)
            }}
            autoComplete="off"
            required
            aria-invalid={error ? 'true' : undefined}
            aria-describedby={error ? 'startup-project-name-error' : undefined}
          />
        </label>
        {error && (
          <p id="startup-project-name-error" className="app-save-as-modal__error" role="alert">
            {error}
          </p>
        )}
        <div className="app-startup-modal__actions">
          <button type="submit" className="app-confirm-modal__btn app-startup-modal__create-btn">
            {createButtonLabel}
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
    </div>
  )
}
