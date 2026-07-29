import { X } from 'lucide-react'
import type { CSSProperties, ReactNode } from 'react'

export type StatusMessageCategory = 'transient' | 'persistent' | 'contextual'
export type StatusMessageTone = 'info' | 'success' | 'error'

export interface StatusMessage {
  id: string
  category: StatusMessageCategory
  tone: StatusMessageTone
  content: ReactNode
  durationMs?: number | null
  dismissLabel?: string
  onDismiss?: () => void
}

interface StatusMessageStackProps {
  messages: StatusMessage[]
}

export const StatusMessageStack = ({ messages }: StatusMessageStackProps) => {
  if (messages.length === 0) return null

  return (
    <div className="status-stack" aria-label="Project status" aria-live="polite">
      {messages.map((message) => (
        <div
          key={message.id}
          className={`status-bar status-bar--${message.tone} status-bar--${message.category}`}
          role={message.tone === 'error' ? 'alert' : 'status'}
          aria-atomic="true"
          data-status-category={message.category}
          style={
            message.durationMs
              ? ({ '--status-duration-ms': `${message.durationMs}ms` } as CSSProperties)
              : undefined
          }
        >
          <span>{message.content}</span>
          {message.onDismiss && (
            <button
              type="button"
              className="status-bar__dismiss"
              onClick={message.onDismiss}
              title={message.dismissLabel ?? 'Dismiss'}
              aria-label={message.dismissLabel ?? 'Dismiss'}
            >
              <X size={14} strokeWidth={2.4} aria-hidden="true" />
            </button>
          )}
        </div>
      ))}
    </div>
  )
}
