import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { useState } from 'react'
import { describe, expect, it } from 'vitest'
import { useModalAccessibilityManager } from './modalAccessibility'

const ModalHarness = () => {
  const [isOpen, setIsOpen] = useState(false)
  useModalAccessibilityManager()

  return (
    <div className="app">
      <button type="button" onClick={() => setIsOpen(true)}>
        Open modal
      </button>
      <button type="button">Background action</button>
      {isOpen ? (
        <div className="app-confirm-modal__backdrop" role="presentation">
          <section
            className="app-confirm-modal"
            role="dialog"
            aria-modal="true"
            aria-labelledby="test-modal-title"
          >
            <h2 id="test-modal-title">Confirm action</h2>
            <button type="button">First action</button>
            <button type="button" onClick={() => setIsOpen(false)}>
              Cancel
            </button>
          </section>
        </div>
      ) : null}
    </div>
  )
}

describe('useModalAccessibilityManager', () => {
  it('moves focus into modal dialogs and makes background siblings unavailable', async () => {
    render(<ModalHarness />)

    const trigger = screen.getByRole('button', { name: 'Open modal' })
    trigger.focus()
    fireEvent.click(trigger)

    await waitFor(() => expect(screen.getByRole('button', { name: 'First action' })).toHaveFocus())

    expect(trigger).toHaveAttribute('aria-hidden', 'true')
    expect(screen.getByRole('dialog', { name: 'Confirm action' })).toBeInTheDocument()
  })

  it('traps Tab focus and restores focus to the trigger when closed with Escape', async () => {
    render(<ModalHarness />)

    const trigger = screen.getByRole('button', { name: 'Open modal' })
    fireEvent.click(trigger)

    const firstButton = await screen.findByRole('button', { name: 'First action' })
    const cancelButton = screen.getByRole('button', { name: 'Cancel' })

    await waitFor(() => expect(firstButton).toHaveFocus())

    fireEvent.keyDown(document, { key: 'Tab', shiftKey: true })
    expect(cancelButton).toHaveFocus()

    fireEvent.keyDown(document, { key: 'Tab' })
    expect(firstButton).toHaveFocus()

    fireEvent.keyDown(document, { key: 'Escape' })

    await waitFor(() => expect(screen.queryByRole('dialog', { name: 'Confirm action' })).toBeNull())
    await waitFor(() => expect(trigger).toHaveFocus())
  })
})
