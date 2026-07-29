import { Link2, Trash2 } from 'lucide-react'
import type { ProjectAssetManagerItem } from '../../assets/projectAssets'

export interface ProjectAssetManagerProps {
  assets: ProjectAssetManagerItem[]
  isLoading?: boolean
  onClose: () => void
  onRemoveUnusedAssets: () => void
  onRelinkMissingAsset?: (asset: ProjectAssetManagerItem) => void
}

const formatBytes = (bytes: number): string => {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 B'
  const units = ['B', 'KB', 'MB', 'GB']
  let value = bytes
  let unitIndex = 0
  while (value >= 1024 && unitIndex < units.length - 1) {
    value /= 1024
    unitIndex++
  }
  return `${value >= 10 || unitIndex === 0 ? value.toFixed(0) : value.toFixed(1)} ${units[unitIndex]}`
}

const formatDuration = (seconds: number): string => {
  if (!Number.isFinite(seconds) || seconds <= 0) return '-'
  const minutes = Math.floor(seconds / 60)
  const remainingSeconds = seconds - minutes * 60
  return `${minutes}:${remainingSeconds.toFixed(1).padStart(4, '0')}`
}

const formatSampleRate = (sampleRate: number): string =>
  Number.isFinite(sampleRate) && sampleRate > 0 ? `${(sampleRate / 1000).toFixed(1)} kHz` : '-'

const formatKind = (kind: ProjectAssetManagerItem['kind']): string => {
  if (kind === 'imported-audio') return 'Imported audio'
  if (kind === 'recording') return 'Recording'
  return 'Sample'
}

export const ProjectAssetManager = ({
  assets,
  isLoading = false,
  onClose,
  onRemoveUnusedAssets,
  onRelinkMissingAsset,
}: ProjectAssetManagerProps) => {
  const unusedCount = assets.filter((asset) => asset.status === 'unused').length
  const missingCount = assets.filter((asset) => asset.status === 'missing').length

  return (
    <div className="app-confirm-modal__backdrop" role="presentation">
      <section
        className="app-confirm-modal app-asset-manager-modal"
        role="dialog"
        aria-modal="true"
        aria-labelledby="asset-manager-title"
      >
        <div className="app-modal-title-row">
          <h2 id="asset-manager-title" className="app-confirm-modal__title">
            Project Asset Manager
          </h2>
        </div>

        <div className="asset-manager__summary" role="status" aria-live="polite" aria-atomic="true">
          <span>{assets.length} assets</span>
          <span>{unusedCount} unused</span>
          <span>{missingCount} missing</span>
        </div>

        <div className="asset-manager__table-wrap">
          <table className="asset-manager__table">
            <thead>
              <tr>
                <th>Name</th>
                <th>Type</th>
                <th>Status</th>
                <th>Size</th>
                <th>Duration</th>
                <th>Sample Rate</th>
                <th>Usage</th>
                <th>Track</th>
                <th>Actions</th>
              </tr>
            </thead>
            <tbody>
              {isLoading ? (
                <tr>
                  <td colSpan={9}>
                    <span role="status" aria-live="polite">
                      Loading assets...
                    </span>
                  </td>
                </tr>
              ) : assets.length === 0 ? (
                <tr>
                  <td colSpan={9}>
                    <span role="status">No project audio assets.</span>
                  </td>
                </tr>
              ) : (
                assets.map((asset) => (
                  <tr key={asset.id}>
                    <td>
                      <span className="asset-manager__name">{asset.name}</span>
                      <span className="asset-manager__id">{asset.id}</span>
                    </td>
                    <td>{formatKind(asset.kind)}</td>
                    <td>
                      <span
                        className={`asset-manager__status asset-manager__status--${asset.status}`}
                      >
                        {asset.status}
                      </span>
                    </td>
                    <td>{formatBytes(asset.size)}</td>
                    <td>{formatDuration(asset.duration)}</td>
                    <td>{formatSampleRate(asset.sampleRate)}</td>
                    <td>{asset.usageCount}</td>
                    <td>{asset.trackName ?? '-'}</td>
                    <td>
                      {asset.status === 'missing' && onRelinkMissingAsset ? (
                        <button
                          type="button"
                          className="asset-manager__row-btn"
                          onClick={() => onRelinkMissingAsset(asset)}
                        >
                          <Link2 size={13} strokeWidth={2.2} aria-hidden="true" />
                          Relink
                        </button>
                      ) : (
                        '-'
                      )}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>

        <div className="app-confirm-modal__actions">
          <button type="button" className="app-confirm-modal__btn" onClick={onClose}>
            Close
          </button>
          <button
            type="button"
            className="app-confirm-modal__btn app-confirm-modal__btn--danger"
            disabled={unusedCount === 0}
            onClick={onRemoveUnusedAssets}
          >
            <Trash2 size={14} strokeWidth={2.2} aria-hidden="true" />
            Remove Unused Assets
          </button>
        </div>
      </section>
    </div>
  )
}
