import { useEffect, useRef, useState } from 'react';

interface SearchableSelectProps {
  id?: string;
  value: string;
  onChange: (value: string) => void;
  options: string[];
  /** shown on the closed field while nothing is chosen */
  placeholder: string;
  searchPlaceholder?: string;
  disabled?: boolean;
}

/** Form dropdown with a search box inside: type to narrow the list, click (or press Enter) to choose. */
export function SearchableSelect({ id, value, onChange, options, placeholder, searchPlaceholder = 'Search…', disabled = false }: SearchableSelectProps) {
  const [open, setOpen] = useState(false);
  const [term, setTerm] = useState('');
  const root = useRef<HTMLDivElement>(null);
  const shown = options.filter((o) => o.toLowerCase().includes(term.trim().toLowerCase()));

  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent) => {
      if (!root.current?.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener('mousedown', onDown);
    return () => document.removeEventListener('mousedown', onDown);
  }, [open]);

  const close = () => {
    setOpen(false);
    setTerm('');
  };
  const pick = (v: string) => {
    onChange(v);
    close();
  };

  return (
    <div ref={root} className="relative" onKeyDown={(e) => e.key === 'Escape' && close()}>
      <button
        id={id}
        type="button"
        disabled={disabled}
        aria-haspopup="listbox"
        aria-expanded={open}
        onClick={() => setOpen((o) => !o)}
        className="py-0 px-3 min-h-[44px] border border-solid border-essi-input rounded-md text-[14px] box-border w-full bg-white font-[inherit] text-left flex items-center justify-between gap-2 cursor-pointer disabled:cursor-not-allowed disabled:bg-[#f0f0f0]"
      >
        <span className={value ? 'truncate' : 'truncate text-[#757575]'}>{value || placeholder}</span>
        <svg width="16" height="16" viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" className="flex-none">
          <path d="M5 8l5 5 5-5" />
        </svg>
      </button>
      {open ? (
        <div className="absolute z-30 mt-1 w-full bg-white border border-solid border-essi-input rounded-md shadow-lg p-2 box-border">
          <input
            autoFocus
            type="search"
            value={term}
            onChange={(e) => setTerm(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') {
                e.preventDefault();
                if (shown.length) pick(shown[0]);
              }
            }}
            placeholder={searchPlaceholder}
            aria-label={searchPlaceholder}
            className="w-full min-h-[38px] px-3 mb-1 border border-solid border-essi-input rounded-md text-[14px] box-border font-[inherit]"
          />
          <ul role="listbox" className="list-none m-0 p-0 max-h-[240px] overflow-y-auto">
            {shown.map((o) => (
              <li key={o} role="option" aria-selected={o === value}>
                <button type="button" onClick={() => pick(o)} className={'w-full text-left px-3 py-2 rounded-md border-0 text-[14px] font-[inherit] cursor-pointer hover:bg-essi-mint ' + (o === value ? 'bg-essi-mint font-semibold' : 'bg-transparent')}>
                  {o}
                </button>
              </li>
            ))}
            {!shown.length ? <li className="px-3 py-2 text-[13px] text-[#757575]">No matches.</li> : null}
          </ul>
        </div>
      ) : null}
    </div>
  );
}
