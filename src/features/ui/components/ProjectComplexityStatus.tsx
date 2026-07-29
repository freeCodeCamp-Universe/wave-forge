import type { ProjectComplexityReport } from '../../project/complexity'

export interface ProjectComplexityStatusProps {
  report: ProjectComplexityReport
}

export function ProjectComplexityStatus({ report }: ProjectComplexityStatusProps) {
  if (!report.message) return null

  return (
    <section
      className={`project-complexity project-complexity--${report.tier}`}
      aria-label="Project complexity"
      role="status"
      aria-atomic="true"
    >
      <div className="project-complexity__summary">
        <span className="project-complexity__tier">{report.label}</span>
        <span className="project-complexity__score">Score {report.score}</span>
      </div>
      <p className="project-complexity__message">{report.message}</p>
      <ul className="project-complexity__recommendations" aria-label="Recommendations">
        {report.recommendations.map((recommendation) => (
          <li key={recommendation}>{recommendation}</li>
        ))}
      </ul>
    </section>
  )
}
