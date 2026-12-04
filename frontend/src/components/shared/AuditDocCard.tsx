/**
 * Card for one annual-audit document, used by the employer upload pop-up / page and by the admin review screen.
 * Shows a coloured icon for the kind of document, the file (type, size, upload time) and a View button.
 * Without a file it is a dashed "not uploaded yet" card.
 */
import type { ReactNode } from 'react';
import fbrLogo from '@/assets/images/fbr-logo.png';
import secpLogo from '@/assets/images/secp-logo.png';
import type { AuditDocType } from '@/services/api/types';
import { formatDateTime, formatFileSize } from '@/utils/format';

const KIND: Record<AuditDocType, { icon: string; fg: string; bg: string }> = {
  fbr: { icon: 'M5 20V10M12 20V4M19 20v-7M3 20h18', fg: '#b45309', bg: '#fdf0dc' },
  bank: { icon: 'M3 10l9-6 9 6M5 10v8M9.5 10v8M14.5 10v8M19 10v8M3 20h18', fg: '#0b5fa8', bg: '#e4f0fb' },
  attendance: { icon: 'M4 6h16v14H4zM4 11h16M8 3v4M16 3v4M8 15h2M13 15h3', fg: '#6b3fa0', bg: '#f0e9f9' },
  secp: { icon: 'M6 3h12v18H6zM9 8h6M9 12h6M9 16h3M16 15l1.5 1.5L20 14', fg: '#067a35', bg: '#e3f2e8' },
};

/** Official logos shown instead of the icon (no bank logo: banks differ per company). */
const LOGO: Partial<Record<AuditDocType, string>> = { fbr: fbrLogo, secp: secpLogo };

export interface AuditDocCardFile {
  file_name: string;
  content_type?: string;
  size?: number;
  uploaded_at: string;
}

interface Props {
  type: AuditDocType;
  label: string;
  hint?: string;
  file?: AuditDocCardFile;
  required?: boolean;
  busy?: boolean;
  onView?: () => void;
  /** extra controls on the right, e.g. a Replace / Choose file button */
  action?: ReactNode;
}

const kindOf = (file: AuditDocCardFile) =>
  file.content_type === 'application/pdf' || /\.pdf$/i.test(file.file_name) ? 'PDF' : file.content_type?.startsWith('image/') || /\.(jpe?g|png)$/i.test(file.file_name) ? 'Image' : 'File';

export function AuditDocCard({ type, label, hint, file, required, busy, onView, action }: Props) {
  const k = KIND[type];
  return (
    <div
      className={
        'flex flex-col gap-3 rounded-xl p-4 bg-white transition-shadow ' +
        (file ? 'border border-solid border-[#dcebe1] shadow-[0_1px_3px_rgba(16,51,29,.07)] hover:shadow-[0_4px_14px_rgba(16,51,29,.12)]' : 'border border-dashed border-[#c9d8ce] bg-[#fafcfb]')
      }
    >
      <div className="flex items-start gap-3">
        {LOGO[type] ? (
          <span className="w-12 h-12 rounded-xl flex items-center justify-center flex-none bg-white border border-solid border-[#e3ece6] overflow-hidden">
            <img src={LOGO[type]} alt="" className={'w-full h-full object-contain ' + (file ? '' : 'grayscale opacity-60')} />
          </span>
        ) : (
          <span className="w-12 h-12 rounded-xl flex items-center justify-center flex-none" style={{ background: file ? k.bg : '#eef2ef', color: file ? k.fg : '#8aa095' }}>
            <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <path d={k.icon} />
            </svg>
          </span>
        )}
        <div className="min-w-0 flex-1">
          <div className="font-bold text-[14px] text-[#10331d] leading-tight">
            {label}
            {required && !file ? <span className="text-[#c00]"> *</span> : null}
          </div>
          {hint && !file ? <div className="mt-0.5 text-[12px] text-ink-muted">{hint}</div> : null}
        </div>
        <span className={'flex-none inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[12px] font-semibold ' + (busy ? 'bg-[#e8eefc] text-[#2b4c9a]' : file ? 'bg-[#e6f4ea] text-[#1d6b3a]' : 'bg-[#fff3e0] text-[#8a5300]')}>
          {busy ? 'Uploading…' : file ? (<><svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M5 12l5 5 9-10" /></svg>Uploaded</>) : 'Not uploaded'}
        </span>
      </div>

      {file ? (
        <div className="rounded-lg bg-[#f5faf7] border border-solid border-[#e3ece6] px-3 py-2.5">
          <div className="flex items-center gap-2 min-w-0">
            <span className="flex-none rounded px-1.5 py-px text-[10px] font-bold tracking-wide text-white" style={{ background: k.fg }}>{kindOf(file)}</span>
            <span className="truncate text-[13px] font-semibold text-[#17321f]" title={file.file_name}>{file.file_name}</span>
          </div>
          <div className="mt-1 text-[12px] text-ink-muted">
            {file.size ? formatFileSize(file.size) + ' · ' : ''}Uploaded {formatDateTime(file.uploaded_at)}
          </div>
        </div>
      ) : null}

      {file && onView || action ? (
        <div className="flex flex-wrap items-center gap-2">
          {file && onView ? (
            <button type="button" onClick={onView} className="inline-flex items-center gap-1.5 min-h-[36px] px-3.5 rounded-lg border-0 bg-essi-dark text-white font-semibold text-[13px] cursor-pointer">
              <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M2 12s4-7 10-7 10 7 10 7-4 7-10 7S2 12 2 12zM12 15a3 3 0 100-6 3 3 0 000 6z" /></svg>
              View
            </button>
          ) : null}
          {action}
        </div>
      ) : null}
    </div>
  );
}
