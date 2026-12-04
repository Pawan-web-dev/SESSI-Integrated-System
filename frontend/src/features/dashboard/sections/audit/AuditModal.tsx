/**
 * Annual audit pop-up on the employer dashboard. It opens whenever an audit needs the company:
 *  - "Documents Pending": upload the four documents and submit;
 *  - "Payment Due": pay the shortfall + penalty.
 * "Remind me later" only hides it until the next screen or reload (the parent re-mounts it with a new key), so it keeps
 * coming back until the documents are sent / the amount is paid. Closing it leaves a reminder button at the bottom-right.
 */
import { useState } from 'react';
import { formatDate } from '@/utils/format';
import { useGetAuditsQuery } from '../../employerApi';
import { AuditCard } from './AuditPanels';

export function AuditModal({ onOpenPage }: { onOpenPage: () => void }) {
  const { data: audits = [] } = useGetAuditsQuery(undefined, { refetchOnFocus: true, pollingInterval: 60000 });
  const [open, setOpen] = useState(true);
  // ESSI can switch the pop-up off per company (the Annual Audit page is still there)
  const shown = audits.filter((a) => a.popup_enabled);
  const audit = shown.find((a) => a.status === 'Payment Due') ?? shown.find((a) => a.status === 'Documents Pending');
  if (!audit) return null;

  if (!open) {
    return (
      <button type="button" onClick={() => setOpen(true)} className="fixed bottom-4 right-4 z-[90] min-h-[44px] px-4 rounded-full border-0 bg-[#b45309] text-white font-semibold text-[14px] shadow-lg cursor-pointer">
        {audit.status === 'Payment Due' ? `Audit ${audit.year}: payment due` : `Annual audit ${audit.year}: documents due ${formatDate(audit.due_date)}`}
      </button>
    );
  }
  return (
    <div className="fixed inset-0 z-[100] bg-black/45 flex items-center justify-center p-4" onClick={(e) => e.target === e.currentTarget && setOpen(false)}>
      <div role="dialog" aria-modal="true" aria-labelledby="audit-t" className="bg-white rounded-[14px] w-full max-w-[640px] max-h-[92vh] overflow-auto p-6 shadow-2xl text-[14px] text-ink">
        <AuditCard audit={audit} onClose={() => setOpen(false)} />
        <button type="button" onClick={() => { setOpen(false); onOpenPage(); }} className="mt-3 bg-transparent border-0 p-0 text-essi-green font-semibold underline cursor-pointer text-[13px]">
          Open the Annual Audit page
        </button>
      </div>
    </div>
  );
}
