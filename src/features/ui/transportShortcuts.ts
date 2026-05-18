export const isEditableTransportShortcutTarget = (target: EventTarget | null): boolean => {
  if (!(target instanceof HTMLElement)) return false

  const tagName = target.tagName.toLowerCase()

  return (
    tagName === 'input' ||
    tagName === 'textarea' ||
    tagName === 'select' ||
    target.isContentEditable === true ||
    target.contentEditable === 'true' ||
    target.getAttribute('contenteditable') === 'true'
  )
}
