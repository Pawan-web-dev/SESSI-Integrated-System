/* Employer dashboard – Annual Audit > Audit & Documents: every audit ESSI opened for the company, with document upload and payment. */
import { useGetAuditsQuery } from '../../employerApi';
import type { ViewProps } from '@/types/view';
import { formatDate } from '@/utils/format';
import { AuditCard } from './AuditPanels';

export function AuditSection(_props: ViewProps) {
  const { data: audits = [], isLoading } = useGetAuditsQuery();
  return (
    <div className="mt-4">
      <div className="bg-essi-green text-white py-2.5 px-5 rounded-lg text-[16px] font-semibold">ANNUAL AUDIT</div>
      <div className="mt-3.5 bg-[#eef6fb] border border-solid border-[#b9d3f0] rounded-lg py-3 px-4 text-[14px] text-[#0b3d91]">
        Upload the FBR report, bank statement, attendance of workers and SECP certificate when SESSI opens your annual audit. If your contribution
        payments are correct nothing more is due; if not, the shortfall plus a penalty must be paid.
      </div>
      {isLoading ? <p className="text-ink-muted">Loading…</p> : null}
      {!isLoading && !audits.length ? (
        <div className="mt-3.5 bg-white border border-solid border-essi-line rounded-[10px] p-5 text-[14px] text-ink-muted">No annual audit has been opened for your establishment yet.</div>
      ) : null}
      {audits.map((a) => (
        <div key={a.id} className="mt-3.5 bg-white border border-solid border-essi-line rounded-[10px] p-5 max-w-[720px] text-[14px] text-ink">
          <AuditCard audit={a} />
          <div className="mt-3 text-[12px] text-ink-muted">Documents due by {formatDate(a.due_date)}</div>
        </div>
      ))}
    </div>
  );
}
