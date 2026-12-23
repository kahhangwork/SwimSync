type Props<F extends string> = {
  value: F;
  options: readonly (readonly [F, string])[];
  onField: (field: F) => void;
  placeholder: string;
  search: string;
  onSearch: (search: string) => void;
};

export function SearchBy<F extends string>({ value, options, onField, placeholder, search, onSearch }: Props<F>) {
  return (
    <div className="flex h-9 overflow-hidden rounded-control border border-border-strong bg-surface focus-within:ring-2 focus-within:ring-primary">
      <select
        aria-label="Search by"
        value={value}
        onChange={(e) => onField(e.target.value as F)}
        className="border-r border-border-strong bg-ground px-2 text-body text-ink-secondary focus:outline-none"
      >
        {options.map(([key, label]) => <option key={key} value={key}>{label}</option>)}
      </select>
      <input
        type="text"
        aria-label={placeholder}
        placeholder={placeholder}
        value={search}
        onChange={(e) => onSearch(e.target.value)}
        className="w-44 px-3 text-body placeholder:text-ink-muted focus:outline-none"
      />
    </div>
  );
}
