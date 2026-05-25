import { useEffect } from 'react'

export interface ContextMenuItem {
  id: string
  label: string
  shortcut?: string
  disabled?: boolean
  danger?: boolean
  separatorBefore?: boolean
  onSelect?: () => void
  children?: ContextMenuItem[]
}

export interface ContextMenuProps {
  items: ContextMenuItem[]
  x: number
  y: number
  onClose: () => void
  ariaLabel?: string
}

const ContextMenuItems = ({
  items,
  onClose,
}: {
  items: ContextMenuItem[]
  onClose: () => void
}) => (
  <>
    {items.map((item) => (
      <li
        className={`context-menu__item${item.separatorBefore ? ' context-menu__item--separated' : ''}`}
        key={item.id}
      >
        <button
          type="button"
          className={`context-menu__button${item.danger ? ' context-menu__button--danger' : ''}`}
          disabled={item.disabled}
          onClick={() => {
            if (item.disabled) return
            if (item.children && item.children.length > 0) return
            item.onSelect?.()
            onClose()
          }}
        >
          <span>{item.label}</span>
          {item.shortcut ? <kbd>{item.shortcut}</kbd> : null}
          {item.children && item.children.length > 0 ? (
            <span className="context-menu__submenu-indicator" aria-hidden="true">
              ›
            </span>
          ) : null}
        </button>
        {item.children && item.children.length > 0 ? (
          <ul className="context-menu context-menu__submenu" role="menu">
            <ContextMenuItems items={item.children} onClose={onClose} />
          </ul>
        ) : null}
      </li>
    ))}
  </>
)

export const ContextMenu = ({
  items,
  x,
  y,
  onClose,
  ariaLabel = 'Context menu',
}: ContextMenuProps) => {
  useEffect(() => {
    const close = () => onClose()
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        onClose()
      }
    }

    window.addEventListener('click', close)
    window.addEventListener('resize', close)
    window.addEventListener('scroll', close, true)
    window.addEventListener('keydown', handleKeyDown)

    return () => {
      window.removeEventListener('click', close)
      window.removeEventListener('resize', close)
      window.removeEventListener('scroll', close, true)
      window.removeEventListener('keydown', handleKeyDown)
    }
  }, [onClose])

  if (items.length === 0) return null

  return (
    <ul
      className="context-menu context-menu--root"
      role="menu"
      aria-label={ariaLabel}
      style={{ left: x, top: y }}
      onClick={(event) => event.stopPropagation()}
      onContextMenu={(event) => event.preventDefault()}
    >
      <ContextMenuItems items={items} onClose={onClose} />
    </ul>
  )
}
