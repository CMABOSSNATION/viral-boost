/** Star rating: display (with the number of reviews) or a tap-to-choose input. */
export function Stars({ value, count, size = 16 }: { value: number | null; count?: number; size?: number }) {
  if (!value) return <span className="text-xs text-slate-500">No reviews yet</span>;
  return (
    <span className="inline-flex items-center gap-1 text-sm" aria-label={`Rated ${value} out of 5${count !== undefined ? ` from ${count} reviews` : ''}`}>
      <svg width={size} height={size} viewBox="0 0 24 24" aria-hidden="true" className="text-amber-500"><path fill="currentColor" d="m12 2.5 2.9 6 6.6.9-4.8 4.6 1.2 6.5L12 17.4 6.1 20.5l1.2-6.5L2.5 9.4l6.6-.9z" /></svg>
      <b className="tabular-nums">{value.toFixed(1)}</b>{count !== undefined && <span className="text-slate-500">({count})</span>}
    </span>
  );
}

export function StarInput({ value, onChange }: { value: number; onChange: (n: number) => void }) {
  return (
    <div role="radiogroup" aria-label="Your rating" className="flex gap-1">
      {[1, 2, 3, 4, 5].map((n) => (
        <button key={n} type="button" role="radio" aria-checked={value === n} aria-label={`${n} star${n === 1 ? '' : 's'}`} onClick={() => onChange(n)} className="p-1">
          <svg width="32" height="32" viewBox="0 0 24 24" aria-hidden="true" className={n <= value ? 'text-amber-500' : 'text-slate-300 dark:text-white/20'}><path fill="currentColor" d="m12 2.5 2.9 6 6.6.9-4.8 4.6 1.2 6.5L12 17.4 6.1 20.5l1.2-6.5L2.5 9.4l6.6-.9z" /></svg>
        </button>))}
    </div>
  );
}
