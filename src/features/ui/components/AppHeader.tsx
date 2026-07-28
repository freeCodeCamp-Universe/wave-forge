import { useState, useRef, useEffect, useCallback, type ReactNode } from 'react'
import { FileJson, Package } from 'lucide-react'
import type { MixerBusTemplateId } from '../../mixer'
import type { MixerBusPreset } from '../../mixer/busPresets'
import { ThemeToggle } from '../../theme/ThemeToggle'

export interface AppHeaderRecentProject {
  id: string
  name: string
  detail: string
}

export interface AppHeaderProps {
  isExporting?: boolean
  projectName?: string
  isDirty?: boolean
  onAddTrack?: () => void
  onAddMidiTrack?: () => void
  onAddDrumTrack?: () => void
  onAddFolderTrack?: () => void
  onAddBusTrack?: (templateId?: MixerBusTemplateId) => void
  busPresets?: MixerBusPreset[]
  onAddBusPreset?: (presetId: string) => void
  onDuplicateTrack?: () => void
  onDeleteTrack?: () => void
  onFreezeTrack?: () => void
  onUnfreezeTrack?: () => void
  onBounceInPlace?: () => void
  onConvertSelectedTrackType?: () => void
  selectedTrackType?: 'audio' | 'midi' | 'folder' | null
  selectedTrackFrozen?: boolean
  onNewProject?: () => void
  onSaveProject?: () => void
  onSaveAsProject?: () => void
  onLoadProject?: () => void
  onImportAudio?: () => void
  onImportPortableProject?: () => void
  onOpenSavedProjects?: () => void
  recentProjects?: AppHeaderRecentProject[]
  onOpenRecentProject?: (recentProjectId: string) => void
  onRefreshRecentProjects?: () => void
  onExportProjectFile?: () => void
  onExportPortableProject?: () => void
  onExportWAV?: () => void
  onExportStems?: () => void
  onProjectNameChange?: (name: string) => void
  onShowProjectSettings?: () => void
  onShowTimeline?: () => void
  onShowPianoRoll?: () => void
  onShowDrumEditor?: () => void
  onShowMixer?: () => void
  onShowMarkerManager?: () => void
  onShowBusManager?: () => void
  onShowAssetManager?: () => void
  onTimelineZoomIn?: () => void
  onTimelineZoomOut?: () => void
  onTimelineFitToWindow?: () => void
  onShowQuickStartGuide?: () => void
  onShowShortcuts?: () => void
  onShowAbout?: () => void
  onUndo?: () => void
  onRedo?: () => void
  onCut?: () => void
  onCopy?: () => void
  onPaste?: () => void
  onSplitClip?: () => void
  onLoopFromSelection?: () => void
  onDuplicateSelection?: () => void
  onDeleteTime?: () => void
  onBounceSelection?: () => void
  onSelectAll?: () => void
  canUndo?: boolean
  canRedo?: boolean
  canCut?: boolean
  canCopy?: boolean
  canPaste?: boolean
  canSplitClip?: boolean
  canUseTimeSelection?: boolean
  canSelectAll?: boolean
}

interface DropdownItemProps {
  label: string
  icon?: ReactNode
  shortcut?: string
  onClick?: () => void
  disabled?: boolean
}

function DropdownItem({ label, icon, shortcut, onClick, disabled }: DropdownItemProps) {
  return (
    <button
      className={`app-header__dropdown-item${disabled ? ' app-header__dropdown-item--disabled' : ''}`}
      onClick={onClick}
      disabled={disabled}
    >
      <span className="app-header__dropdown-label">
        {icon && (
          <span className="app-header__dropdown-icon" aria-hidden="true">
            {icon}
          </span>
        )}
        <span>{label}</span>
      </span>
      {shortcut && <span className="app-header__dropdown-shortcut">{shortcut}</span>}
    </button>
  )
}

function DropdownSeparator() {
  return <div className="app-header__dropdown-separator" />
}

export function AppHeader({
  isExporting,
  projectName = 'Untitled Project',
  isDirty = false,
  onAddTrack,
  onAddMidiTrack,
  onAddDrumTrack,
  onAddFolderTrack,
  onAddBusTrack,
  busPresets = [],
  onAddBusPreset,
  onDuplicateTrack,
  onDeleteTrack,
  onFreezeTrack,
  onUnfreezeTrack,
  onBounceInPlace,
  onConvertSelectedTrackType,
  selectedTrackType = null,
  selectedTrackFrozen = false,
  onNewProject,
  onSaveProject,
  onSaveAsProject,
  onLoadProject,
  onImportAudio,
  onImportPortableProject,
  onOpenSavedProjects,
  recentProjects = [],
  onOpenRecentProject,
  onRefreshRecentProjects,
  onExportProjectFile,
  onExportPortableProject,
  onExportWAV,
  onExportStems,
  onProjectNameChange,
  onShowProjectSettings,
  onShowTimeline,
  onShowPianoRoll,
  onShowDrumEditor,
  onShowMixer,
  onShowMarkerManager,
  onShowBusManager,
  onShowAssetManager,
  onTimelineZoomIn,
  onTimelineZoomOut,
  onTimelineFitToWindow,
  onShowQuickStartGuide,
  onShowShortcuts,
  onShowAbout,
  onUndo,
  onRedo,
  onCut,
  onCopy,
  onPaste,
  onSplitClip,
  onLoopFromSelection,
  onDuplicateSelection,
  onDeleteTime,
  onBounceSelection,
  onSelectAll,
  canUndo = false,
  canRedo = false,
  canCut = false,
  canCopy = false,
  canPaste = false,
  canSplitClip = false,
  canUseTimeSelection = false,
  canSelectAll = false,
}: AppHeaderProps) {
  const [openMenu, setOpenMenu] = useState<string | null>(null)
  const [isOpenRecentExpanded, setIsOpenRecentExpanded] = useState(false)
  const [isAddBusExpanded, setIsAddBusExpanded] = useState(false)
  const [isRenaming, setIsRenaming] = useState(false)
  const [draftProjectName, setDraftProjectName] = useState(projectName)
  const navRef = useRef<HTMLElement>(null)
  const renameInputRef = useRef<HTMLInputElement>(null)

  const closeMenu = useCallback(() => {
    setOpenMenu(null)
    setIsOpenRecentExpanded(false)
    setIsAddBusExpanded(false)
  }, [])

  const beginRename = useCallback(() => {
    setDraftProjectName(projectName)
    setIsRenaming(true)
  }, [projectName])

  const commitRename = useCallback(() => {
    const nextName = draftProjectName.trim() || 'Untitled Project'
    setIsRenaming(false)
    setDraftProjectName(nextName)
    onProjectNameChange?.(nextName)
  }, [draftProjectName, onProjectNameChange])

  const cancelRename = useCallback(() => {
    setDraftProjectName(projectName)
    setIsRenaming(false)
  }, [projectName])

  const toggleMenu = useCallback((menu: string) => {
    setOpenMenu((prev) => {
      const next = prev === menu ? null : menu
      if (next !== 'file') {
        setIsOpenRecentExpanded(false)
      }
      if (next !== 'track') {
        setIsAddBusExpanded(false)
      }
      return next
    })
  }, [])

  const openMenuInMenuMode = useCallback((menu: string) => {
    setOpenMenu((prev) => {
      // Hover switching only applies after a menu is already open; fully hover-open menus are avoided for accessibility and touch reliability.
      if (prev === null || prev === menu) return prev
      if (menu !== 'file') {
        setIsOpenRecentExpanded(false)
      }
      if (menu !== 'track') {
        setIsAddBusExpanded(false)
      }
      return menu
    })
  }, [])

  useEffect(() => {
    const handleClick = (e: MouseEvent) => {
      if (navRef.current && !navRef.current.contains(e.target as Node)) {
        closeMenu()
      }
    }
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') closeMenu()
    }
    document.addEventListener('mousedown', handleClick)
    document.addEventListener('keydown', handleKey)
    return () => {
      document.removeEventListener('mousedown', handleClick)
      document.removeEventListener('keydown', handleKey)
    }
  }, [closeMenu])

  useEffect(() => {
    if (openMenu === null) return

    const handlePointerMove = (event: PointerEvent) => {
      const menuTriggers = navRef.current?.querySelectorAll<HTMLButtonElement>(
        '.app-header__menu-trigger'
      )

      menuTriggers?.forEach((trigger) => {
        const rect = trigger.getBoundingClientRect()
        const isPointerOverTrigger =
          event.clientX >= rect.left &&
          event.clientX <= rect.right &&
          event.clientY >= rect.top &&
          event.clientY <= rect.bottom

        if (isPointerOverTrigger && trigger.dataset.menu) {
          openMenuInMenuMode(trigger.dataset.menu)
        }
      })
    }

    document.addEventListener('pointermove', handlePointerMove)
    return () => {
      document.removeEventListener('pointermove', handlePointerMove)
    }
  }, [openMenu, openMenuInMenuMode])

  useEffect(() => {
    if (!isRenaming) {
      setDraftProjectName(projectName)
    }
  }, [isRenaming, projectName])

  useEffect(() => {
    if (!isRenaming) return

    renameInputRef.current?.focus()
    renameInputRef.current?.select()
  }, [isRenaming])

  const handleItem = useCallback(
    (action?: () => void) => {
      action?.()
      closeMenu()
    },
    [closeMenu]
  )

  return (
    <header className="app-header">
      <div className="app-header__left">
        <div className="app-header__logo">
          <span className="app-header__logo-mark">&gt;</span>
          WaveForge
        </div>

        <nav
          className="app-header__nav"
          ref={navRef}
          onMouseOver={(event) => {
            const menuTrigger = (event.target as Element).closest<HTMLButtonElement>(
              '.app-header__menu-trigger'
            )
            const menu = menuTrigger?.dataset.menu
            if (menu) {
              openMenuInMenuMode(menu)
            }
          }}
        >
          {/* File menu */}
          <div className="app-header__menu" onMouseEnter={() => openMenuInMenuMode('file')}>
            <button
              type="button"
              data-menu="file"
              className={`app-header__menu-trigger${openMenu === 'file' ? ' app-header__menu-trigger--open' : ''}`}
              aria-haspopup="menu"
              aria-expanded={openMenu === 'file'}
              onClick={() => toggleMenu('file')}
            >
              File
            </button>
            {openMenu === 'file' && (
              <div className="app-header__dropdown" role="menu">
                <DropdownItem
                  label="New Project"
                  shortcut="⌘N"
                  onClick={() => handleItem(onNewProject)}
                />
                <DropdownItem
                  label="Open Project…"
                  shortcut="⌘O"
                  onClick={() => handleItem(onLoadProject)}
                />
                <DropdownItem
                  label="Open Recent"
                  onClick={() => {
                    onRefreshRecentProjects?.()
                    setIsOpenRecentExpanded((current) => !current)
                  }}
                  disabled={recentProjects.length === 0}
                />
                {isOpenRecentExpanded &&
                  recentProjects.map((project) => (
                    <DropdownItem
                      key={project.id}
                      label={project.name}
                      shortcut={project.detail}
                      onClick={() => handleItem(() => onOpenRecentProject?.(project.id))}
                    />
                  ))}
                <DropdownItem label="Import Audio…" onClick={() => handleItem(onImportAudio)} />
                <DropdownItem
                  label="Import Portable Project…"
                  onClick={() => handleItem(onImportPortableProject)}
                />
                <DropdownItem label="Projects" onClick={() => handleItem(onOpenSavedProjects)} />
                <DropdownItem label="Rename Project…" onClick={() => handleItem(beginRename)} />
                <DropdownItem
                  label="Project Settings…"
                  onClick={() => handleItem(onShowProjectSettings)}
                />
                <DropdownItem
                  label="Project Assets"
                  onClick={() => handleItem(onShowAssetManager)}
                />
                <DropdownSeparator />
                <DropdownItem
                  label="Save"
                  shortcut="⌘S"
                  onClick={() => handleItem(onSaveProject)}
                />
                <DropdownItem
                  label="Save As…"
                  shortcut="⌘⇧S"
                  onClick={() => handleItem(onSaveAsProject)}
                />
                <DropdownItem
                  label="Export Project JSON"
                  icon={<FileJson size={14} strokeWidth={2} />}
                  onClick={() => handleItem(onExportProjectFile)}
                />
                <DropdownItem
                  label="Export Portable Project Bundle"
                  icon={<Package size={14} strokeWidth={2} />}
                  onClick={() => handleItem(onExportPortableProject)}
                />
                <DropdownSeparator />
                <DropdownItem
                  label={isExporting ? 'Exporting…' : 'Export WAV'}
                  onClick={() => handleItem(onExportWAV)}
                  disabled={isExporting}
                />
                <DropdownItem
                  label={isExporting ? 'Exporting…' : 'Export Stems'}
                  onClick={() => handleItem(onExportStems)}
                  disabled={isExporting}
                />
              </div>
            )}
          </div>

          {/* Edit menu */}
          <div className="app-header__menu" onMouseEnter={() => openMenuInMenuMode('edit')}>
            <button
              type="button"
              data-menu="edit"
              className={`app-header__menu-trigger${openMenu === 'edit' ? ' app-header__menu-trigger--open' : ''}`}
              aria-haspopup="menu"
              aria-expanded={openMenu === 'edit'}
              onClick={() => toggleMenu('edit')}
            >
              Edit
            </button>
            {openMenu === 'edit' && (
              <div className="app-header__dropdown" role="menu">
                <DropdownItem
                  label="Undo"
                  shortcut="⌘Z"
                  onClick={() => handleItem(onUndo)}
                  disabled={!canUndo}
                />
                <DropdownItem
                  label="Redo"
                  shortcut="⌘⇧Z"
                  onClick={() => handleItem(onRedo)}
                  disabled={!canRedo}
                />
                <DropdownSeparator />
                <DropdownItem
                  label="Cut"
                  shortcut="⌘X"
                  onClick={() => handleItem(onCut)}
                  disabled={!canCut}
                />
                <DropdownItem
                  label="Copy"
                  shortcut="⌘C"
                  onClick={() => handleItem(onCopy)}
                  disabled={!canCopy}
                />
                <DropdownItem
                  label="Paste"
                  shortcut="⌘V"
                  onClick={() => handleItem(onPaste)}
                  disabled={!canPaste}
                />
                <DropdownItem
                  label="Split Clip"
                  shortcut="⌘E"
                  onClick={() => handleItem(onSplitClip)}
                  disabled={!canSplitClip}
                />
                <DropdownSeparator />
                <DropdownItem
                  label="Loop From Selection"
                  onClick={() => handleItem(onLoopFromSelection)}
                  disabled={!canUseTimeSelection}
                />
                <DropdownItem
                  label="Duplicate Selection"
                  onClick={() => handleItem(onDuplicateSelection)}
                  disabled={!canUseTimeSelection}
                />
                <DropdownItem
                  label="Delete Time"
                  onClick={() => handleItem(onDeleteTime)}
                  disabled={!canUseTimeSelection}
                />
                <DropdownItem
                  label="Bounce Selection"
                  onClick={() => handleItem(onBounceSelection)}
                  disabled={!canUseTimeSelection || isExporting}
                />
                <DropdownSeparator />
                <DropdownItem
                  label="Select All"
                  shortcut="⌘A"
                  onClick={() => handleItem(onSelectAll)}
                  disabled={!canSelectAll}
                />
              </div>
            )}
          </div>

          {/* View menu */}
          <div className="app-header__menu" onMouseEnter={() => openMenuInMenuMode('view')}>
            <button
              type="button"
              data-menu="view"
              className={`app-header__menu-trigger${openMenu === 'view' ? ' app-header__menu-trigger--open' : ''}`}
              aria-haspopup="menu"
              aria-expanded={openMenu === 'view'}
              onClick={() => toggleMenu('view')}
            >
              View
            </button>
            {openMenu === 'view' && (
              <div className="app-header__dropdown" role="menu">
                <DropdownItem label="Timeline" onClick={() => handleItem(onShowTimeline)} />
                <DropdownItem label="Piano Roll" onClick={() => handleItem(onShowPianoRoll)} />
                <DropdownItem label="Drum Editor" onClick={() => handleItem(onShowDrumEditor)} />
                <DropdownItem label="Mixer" onClick={() => handleItem(onShowMixer)} />
                <DropdownItem
                  label="Markers"
                  shortcut="⌘⇧M"
                  onClick={() => handleItem(onShowMarkerManager)}
                />
                <DropdownItem label="Bus Manager" onClick={() => handleItem(onShowBusManager)} />
                <DropdownItem
                  label="Project Assets"
                  onClick={() => handleItem(onShowAssetManager)}
                />
                <DropdownSeparator />
                <DropdownItem
                  label="Zoom In"
                  shortcut="⌘="
                  onClick={() => handleItem(onTimelineZoomIn)}
                />
                <DropdownItem
                  label="Zoom Out"
                  shortcut="⌘-"
                  onClick={() => handleItem(onTimelineZoomOut)}
                />
                <DropdownItem
                  label="Fit to Window"
                  shortcut="⌘0"
                  onClick={() => handleItem(onTimelineFitToWindow)}
                />
              </div>
            )}
          </div>

          {/* Track menu */}
          <div className="app-header__menu" onMouseEnter={() => openMenuInMenuMode('track')}>
            <button
              type="button"
              data-menu="track"
              className={`app-header__menu-trigger${openMenu === 'track' ? ' app-header__menu-trigger--open' : ''}`}
              aria-haspopup="menu"
              aria-expanded={openMenu === 'track'}
              onClick={() => toggleMenu('track')}
            >
              Track
            </button>
            {openMenu === 'track' && (
              <div className="app-header__dropdown" role="menu">
                <DropdownItem label="Add Audio Track" onClick={() => handleItem(onAddTrack)} />
                <DropdownItem label="Add MIDI Track" onClick={() => handleItem(onAddMidiTrack)} />
                <DropdownItem label="Add Drum Track" onClick={() => handleItem(onAddDrumTrack)} />
                <DropdownItem
                  label="Add Folder Track"
                  onClick={() => handleItem(onAddFolderTrack)}
                />
                <DropdownItem
                  label="Add Bus Track"
                  shortcut="›"
                  onClick={() => setIsAddBusExpanded((current) => !current)}
                  disabled={!onAddBusTrack}
                />
                {isAddBusExpanded && (
                  <div className="app-header__dropdown-submenu" role="menu">
                    <DropdownItem
                      label="Empty Bus"
                      onClick={() => handleItem(() => onAddBusTrack?.('empty'))}
                    />
                    <DropdownItem
                      label="Reverb Bus"
                      onClick={() => handleItem(() => onAddBusTrack?.('reverb'))}
                    />
                    <DropdownItem
                      label="Delay Bus"
                      onClick={() => handleItem(() => onAddBusTrack?.('delay'))}
                    />
                    <DropdownItem
                      label="Drum Bus"
                      onClick={() => handleItem(() => onAddBusTrack?.('drum'))}
                    />
                    <DropdownItem
                      label="Parallel Compression Bus"
                      onClick={() => handleItem(() => onAddBusTrack?.('parallel-compression'))}
                    />
                    <DropdownItem
                      label="Vocal Bus"
                      onClick={() => handleItem(() => onAddBusTrack?.('vocal'))}
                    />
                    {busPresets.length > 0 && <DropdownSeparator />}
                    {busPresets.map((preset) => (
                      <DropdownItem
                        key={preset.id}
                        label={preset.name}
                        onClick={() => handleItem(() => onAddBusPreset?.(preset.id))}
                        disabled={!onAddBusPreset}
                      />
                    ))}
                  </div>
                )}
                <DropdownSeparator />
                <DropdownItem
                  label={
                    selectedTrackType === 'midi'
                      ? 'Convert to Audio Track'
                      : 'Convert to MIDI Track'
                  }
                  onClick={() => handleItem(onConvertSelectedTrackType)}
                  disabled={!onConvertSelectedTrackType}
                />
                <DropdownItem
                  label="Duplicate Track"
                  onClick={() => handleItem(onDuplicateTrack)}
                  disabled={!onDuplicateTrack}
                />
                <DropdownSeparator />
                <DropdownItem
                  label="Freeze Track"
                  onClick={() => handleItem(onFreezeTrack)}
                  disabled={!onFreezeTrack || selectedTrackFrozen}
                />
                <DropdownItem
                  label="Unfreeze Track"
                  onClick={() => handleItem(onUnfreezeTrack)}
                  disabled={!onUnfreezeTrack || !selectedTrackFrozen}
                />
                <DropdownItem
                  label="Bounce In Place"
                  onClick={() => handleItem(onBounceInPlace)}
                  disabled={!onBounceInPlace}
                />
                <DropdownSeparator />
                <DropdownItem
                  label="Delete Track"
                  onClick={() => handleItem(onDeleteTrack)}
                  disabled={!onDeleteTrack}
                />
              </div>
            )}
          </div>

          {/* Help menu */}
          <div className="app-header__menu" onMouseEnter={() => openMenuInMenuMode('help')}>
            <button
              type="button"
              data-menu="help"
              className={`app-header__menu-trigger${openMenu === 'help' ? ' app-header__menu-trigger--open' : ''}`}
              aria-haspopup="menu"
              aria-expanded={openMenu === 'help'}
              onClick={() => toggleMenu('help')}
            >
              Help
            </button>
            {openMenu === 'help' && (
              <div className="app-header__dropdown" role="menu">
                <DropdownItem
                  label="Quick Start Guide"
                  onClick={() => handleItem(onShowQuickStartGuide)}
                />
                <DropdownItem
                  label="Keyboard Shortcuts"
                  shortcut="?"
                  onClick={() => handleItem(onShowShortcuts)}
                />
                <DropdownSeparator />
                <DropdownItem label="About WaveForge" onClick={() => handleItem(onShowAbout)} />
              </div>
            )}
          </div>
        </nav>
      </div>

      <div className="app-header__center">
        {isRenaming ? (
          <input
            ref={renameInputRef}
            className="app-header__project-name-input"
            value={draftProjectName}
            aria-label="Project name"
            onChange={(event) => setDraftProjectName(event.target.value)}
            onBlur={commitRename}
            onKeyDown={(event) => {
              if (event.key === 'Enter') {
                event.preventDefault()
                commitRename()
              }

              if (event.key === 'Escape') {
                event.preventDefault()
                cancelRename()
              }
            }}
          />
        ) : (
          <button
            type="button"
            className="app-header__project-name"
            aria-label="Rename project"
            title="Rename project"
            onDoubleClick={beginRename}
            onKeyDown={(event) => {
              if (event.key === 'Enter' || event.key === ' ') {
                event.preventDefault()
                beginRename()
              }
            }}
          >
            <span>
              {projectName}
              {isDirty ? ' *' : ''}
            </span>
            <span className="app-header__project-name-edit" aria-hidden="true">
              Edit
            </span>
          </button>
        )}
      </div>
      <div className="app-header__right">
        <ThemeToggle />
      </div>
    </header>
  )
}
