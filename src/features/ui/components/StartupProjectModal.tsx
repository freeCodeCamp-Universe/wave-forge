import { useEffect, useRef, useState } from 'react'

export interface StartupProjectModalProps {
  // eslint-disable-next-line no-unused-vars
  onCreateProject: (name: string) => void
  onOpenProjectFile?: () => void
}

const getFocusableElements = (container: HTMLElement): HTMLElement[] =>
  Array.from(
    container.querySelectorAll<HTMLElement>(
      'button:not(:disabled), input:not(:disabled), select:not(:disabled), textarea:not(:disabled), [href], [tabindex]:not([tabindex="-1"])'
    )
  ).filter((element) => !element.hasAttribute('aria-hidden'))

export function StartupProjectModal({
  onCreateProject,
  onOpenProjectFile,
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
        aria-labelledby="startup-project-title"
        aria-describedby="startup-project-description"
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
        <h2 id="startup-project-title" className="app-confirm-modal__title">
          Create a New Project
        </h2>
        <p id="startup-project-description" className="app-confirm-modal__copy">
          Name your project to get started.
        </p>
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
          <button
            type="submit"
            className="app-confirm-modal__btn app-startup-modal__create-btn"
          >
            Create Project
          </button>
          {onOpenProjectFile && (
            <button
              type="button"
              className="app-confirm-modal__btn"
              onClick={onOpenProjectFile}
            >
              Open Project File
            </button>
          )}
        </div>
      </form>
    </div>
  )
}
