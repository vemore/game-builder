export function Spinner({ label }: { label?: string }) {
  return (
    <div className="spinner" role="status" aria-live="polite">
      <span className="spinner__dots" aria-hidden="true">
        <i />
        <i />
        <i />
      </span>
      {label && <span className="spinner__label">{label}</span>}
    </div>
  );
}
