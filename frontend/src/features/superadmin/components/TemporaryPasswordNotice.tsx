import { useState } from 'react';
import type { StaffIssued } from '@/services/api/types';

/** Shown once after an account is created or its password reset: the temporary password cannot be seen again. */
export function TemporaryPasswordNotice({ issued, onDismiss }: { issued: StaffIssued; onDismiss: () => void }) {
  const [copied, setCopied] = useState(false);
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(issued.temporary_password);
      setCopied(true);
    } catch {
      /* clipboard blocked: the password is on screen to copy by hand */
    }
  };
  return (
    <div className="p-4 mb-4 rounded-xl border border-solid border-[#e6cf8a] bg-[#fff8e1]" role="status" id="temp-password">
      <b className="text-[15px]">Give these sign-in details to {issued.full_name}</b>
      <div className="text-[13px] text-[#6b5200] mt-1">The password is shown only now. {issued.full_name.split(' ')[0]} must choose their own password at the first sign-in.</div>
      <div className="grid gap-1 mt-3 text-[14px]">
        <div>
          Username: <span className="font-mono font-bold">{issued.username}</span>
        </div>
        <div>
          Temporary password: <span className="font-mono font-bold text-[16px]">{issued.temporary_password}</span>
        </div>
        <div>
          Portal: <span className="font-semibold">{issued.role === 'directorate' ? `Directorate portal (${issued.directorate_name ?? issued.directorate_code})` : 'Admin portal'}</span>
        </div>
      </div>
      <div className="flex gap-2 mt-3">
        <button type="button" className="btn ghost min-h-[38px]" onClick={() => void copy()}>
          {copied ? 'Copied' : 'Copy password'}
        </button>
        <button type="button" className="btn min-h-[38px]" onClick={onDismiss}>
          I have noted it
        </button>
      </div>
    </div>
  );
}
