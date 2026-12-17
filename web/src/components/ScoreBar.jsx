export default function ScoreBar({ score, label }) {
  return (
    <div
      className="score-bar"
      role="progressbar"
      aria-valuenow={score}
      aria-valuemin={0}
      aria-valuemax={100}
      aria-label={label}
    >
      <div className="score-bar-fill" style={{ width: `${score}%` }} />
    </div>
  );
}
