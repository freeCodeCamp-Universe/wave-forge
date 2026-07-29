import { useEffect, useRef } from 'react'

const focusableSelector = [
  'button:not(:disabled)',
  'input:not(:disabled)',
  'select:not(:disabled)',
  'textarea:not(:disabled)',
  'a[href]',
  'area[href]',
  'summary',
  'iframe',
  'object',
  'embed',
  '[contenteditable="true"]',
  '[tabindex]:not([tabindex="-1"])',
].join(',')

const closeButtonLabels = new Set(['cancel', 'close', 'dismiss', 'no', 'not now'])

type InertRecord = {
  element: HTMLElement
  inert: boolean
  ariaHidden: string | null
}

const isElementVisible = (element: HTMLElement): boolean =>
  !element.hasAttribute('hidden') && element.getAttribute('aria-hidden') !== 'true'

export const getFocusableElements = (container: HTMLElement): HTMLElement[] =>
  Array.from(container.querySelectorAll<HTMLElement>(focusableSelector)).filter(
    (element) => element.tabIndex >= 0 && isElementVisible(element)
  )

const getOpenModalDialogs = (): HTMLElement[] =>
  Array.from(document.querySelectorAll<HTMLElement>('[role="dialog"][aria-modal="true"], dialog[open]'))
    .filter((dialog) => isElementVisible(dialog))

const getTopModalDialog = (): HTMLElement | null => {
  const dialogs = getOpenModalDialogs()
  return dialogs.length > 0 ? dialogs[dialogs.length - 1] : null
}

const getModalContainer = (dialog: HTMLElement): HTMLElement =>
  dialog.closest<HTMLElement>('.app-confirm-modal__backdrop') ?? dialog

const focusDialog = (dialog: HTMLElement) => {
  if (dialog.contains(document.activeElement)) return

  const firstFocusable = getFocusableElements(dialog)[0]
  ;(firstFocusable ?? dialog).focus()
}

const restoreBackground = (records: InertRecord[]) => {
  records.forEach(({ element, inert, ariaHidden }) => {
    element.inert = inert
    if (ariaHidden === null) {
      element.removeAttribute('aria-hidden')
    } else {
      element.setAttribute('aria-hidden', ariaHidden)
    }
  })
}

const makeBackgroundInert = (modalContainer: HTMLElement): InertRecord[] => {
  const parent = modalContainer.parentElement
  if (!parent) return []

  return Array.from(parent.children)
    .filter((child): child is HTMLElement => child instanceof HTMLElement && child !== modalContainer)
    .map((element) => {
      const record = {
        element,
        inert: element.inert,
        ariaHidden: element.getAttribute('aria-hidden'),
      }

      element.inert = true
      element.setAttribute('aria-hidden', 'true')

      return record
    })
}

const findEscapeCloseButton = (dialog: HTMLElement): HTMLButtonElement | null => {
  const buttons = getFocusableElements(dialog).filter(
    (element): element is HTMLButtonElement => element instanceof HTMLButtonElement
  )

  return (
    buttons.find((button) => {
      const accessibleLabel = button.getAttribute('aria-label') ?? button.textContent ?? ''
      return closeButtonLabels.has(accessibleLabel.trim().toLowerCase())
    }) ?? null
  )
}

export const useModalAccessibilityManager = () => {
  const activeDialogRef = useRef<HTMLElement | null>(null)
  const returnFocusRef = useRef<HTMLElement | null>(null)
  const lastFocusedOutsideDialogRef = useRef<HTMLElement | null>(null)
  const inertRecordsRef = useRef<InertRecord[]>([])

  useEffect(() => {
    const rememberOutsideElement = (target: EventTarget | null) => {
      if (!(target instanceof HTMLElement)) return
      if (activeDialogRef.current?.contains(target)) return

      lastFocusedOutsideDialogRef.current =
        target.closest<HTMLElement>(focusableSelector) ?? target
    }

    const handleFocusIn = (event: FocusEvent) => {
      rememberOutsideElement(event.target)
    }

    const handleClick = (event: MouseEvent) => {
      rememberOutsideElement(event.target)
    }

    const clearActiveDialog = () => {
      if (inertRecordsRef.current.length > 0) {
        restoreBackground(inertRecordsRef.current)
        inertRecordsRef.current = []
      }

      const returnFocusTarget = returnFocusRef.current
      activeDialogRef.current = null
      returnFocusRef.current = null

      if (returnFocusTarget?.isConnected) {
        returnFocusTarget.focus()
      }
    }

    const syncActiveDialog = () => {
      const nextDialog = getTopModalDialog()

      if (!nextDialog) {
        if (activeDialogRef.current) clearActiveDialog()
        return
      }

      if (nextDialog !== activeDialogRef.current) {
        if (inertRecordsRef.current.length > 0) restoreBackground(inertRecordsRef.current)

        const activeElement = document.activeElement
        returnFocusRef.current =
          lastFocusedOutsideDialogRef.current ??
          (activeElement instanceof HTMLElement && !nextDialog.contains(activeElement)
            ? activeElement
            : returnFocusRef.current)

        activeDialogRef.current = nextDialog
        inertRecordsRef.current = makeBackgroundInert(getModalContainer(nextDialog))

        window.requestAnimationFrame(() => focusDialog(nextDialog))
      }
    }

    const handleKeyDown = (event: KeyboardEvent) => {
      const dialog = activeDialogRef.current
      if (!dialog) return

      if (event.key === 'Tab') {
        const focusableElements = getFocusableElements(dialog)
        if (focusableElements.length === 0) {
          event.preventDefault()
          dialog.focus()
          return
        }

        const firstElement = focusableElements[0]
        const lastElement = focusableElements[focusableElements.length - 1]

        if (event.shiftKey && document.activeElement === firstElement) {
          event.preventDefault()
          lastElement.focus()
        } else if (!event.shiftKey && document.activeElement === lastElement) {
          event.preventDefault()
          firstElement.focus()
        }
      }

      if (event.key === 'Escape' && !event.defaultPrevented) {
        const closeButton = findEscapeCloseButton(dialog)
        if (!closeButton) return

        event.preventDefault()
        closeButton.click()
      }
    }

    syncActiveDialog()

    const observer = new MutationObserver(syncActiveDialog)
    observer.observe(document.body, {
      attributes: true,
      attributeFilter: ['aria-modal', 'hidden', 'open', 'role'],
      childList: true,
      subtree: true,
    })

    document.addEventListener('click', handleClick, true)
    document.addEventListener('focusin', handleFocusIn)
    document.addEventListener('keydown', handleKeyDown)

    return () => {
      observer.disconnect()
      document.removeEventListener('click', handleClick, true)
      document.removeEventListener('focusin', handleFocusIn)
      document.removeEventListener('keydown', handleKeyDown)
      if (inertRecordsRef.current.length > 0) restoreBackground(inertRecordsRef.current)
    }
  }, [])
}
