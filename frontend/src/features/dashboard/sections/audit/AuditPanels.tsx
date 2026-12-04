/** Annual audit panels shared by the pop-up and the Annual Audit page. */
import { useState } from 'react';
import { useAppDispatch } from '@/app/hooks';
import { AuditDocCard } from '@/components/shared/AuditDocCard';
import { Alert } from '@/components/ui/Alert';
import { openDocument } from '@/features/documents/documentViewerSlice';
import { employerAuditDocumentUrl } from '@/services/api/files';
import { errorMessage } from '@/services/api/errors';
import type { Audit, AuditDocType } from '@/services/api/types';
import { formatAmount, formatDate, formatDateTime } from '@/utils/format';
import { usePayAuditMutation, useSubmitAuditMutation, useUploadAuditDocumentMutation } from '../../employerApi';

const SLOTS: { type: AuditDocType; label: string; hint: string }[] = [
  { type: 'fbr', label: 'FBR report', hint: 'Income tax / sales tax return or FBR wage report for the year' },
  { type: 'bank', label: 'Bank statement', hint: 'Statement showing salary payments for the year' },
  { type: 'attendance', label: 'Attendance of workers', hint: 'Attendance register or muster roll for the year' },
  { type: 'secp', label: 'SECP certificate', hint: 'Current SECP certificate of incorporation' },
];
const ACCEPT = '.pdf,.jpg,.jpeg,.png,application/pdf,image/jpeg,image/png';
const BTN = 'inline-flex items-center justify-center gap-2 min-h-[44px] px-5 rounded-lg border-0 bg-essi-dark text-white font-semibold text-[14px] cursor-pointer disabled:opacity-60 disabled:cursor-not-allowed';
const BTN_GHOST = 'inline-flex items-center justify-center gap-2 min-h-[40px] px-4 rounded-lg border border-solid border-essi-green bg-white text-essi-green font-semibold text-[14px] cursor-pointer disabled:opacity-60 disabled:cursor-not-allowed';

export function Heading({ audit, title }: { audit: Audit; title: string }) {
  return (
    <>
      <h2 id="audit-t" className="m-0 text-[20px] text-essi-dark">{title}</h2>
      <div className="mt-1 text-[13px] text-ink-muted">{audit.ref} · Audit year {audit.year}</div>
    </>
  );
}

export function UploadDocuments({ audit, onClose }: { audit: Audit; onClose?: () => void }) {
  const dispatch = useAppDispatch();
  const [upload, { isLoading: uploading }] = useUploadAuditDocumentMutation();
  const [submit, { isLoading: submitting }] = useSubmitAuditMutation();
  const [error, setError] = useState('');
  const [busyType, setBusyType] = useState<AuditDocType | null>(null);
  const byType = new Map(audit.documents.map((d) => [d.doc_type, d]));
  const complete = audit.missing.length === 0;

  const pick = async (type: AuditDocType, file: File | undefined) => {
    if (!file) return;
    setError('');
    if (!/\.(pdf|jpe?g|png)$/i.test(file.name)) {
      setError('Upload a PDF, JPG or PNG file.');
      return;
    }
    setBusyType(type);
    try {
      await upload({ id: audit.id, doc_type: type, file }).unwrap();
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setBusyType(null);
    }
  };
  const send = async () => {
    setError('');
    try {
      await submit(audit.id).unwrap();
    } catch (e) {
      setError(errorMessage(e));
    }
  };

  return (
    <>
      <Heading audit={audit} title="Annual audit – upload your documents" />
      <p className="mt-3 mb-4 text-ink-soft">
        SESSI Sindh has opened the annual audit for {audit.year}. Upload all four documents by <b>{formatDate(audit.due_date)}</b>. We compare your
        records with the contributions you paid; if the payments are correct nothing more is due, otherwise the shortfall plus a penalty is charged.
      </p>
      {audit.remarks ? (
        <div className="mb-4 rounded-lg border border-solid border-[#f0c36d] bg-[#fff8e6] p-3 text-[#6b4500]">
          <b>SESSI sent this audit back:</b> {audit.remarks}
        </div>
      ) : null}
      <div className="grid gap-3 sm:grid-cols-2">
        {SLOTS.map((s) => {
          const doc = byType.get(s.type);
          return (
            <AuditDocCard key={s.type} type={s.type} label={s.label} hint={s.hint} file={doc} required busy={busyType === s.type}
              onView={doc ? () => void dispatch(openDocument({ path: employerAuditDocumentUrl(audit.id, doc.id), name: doc.file_name })) : undefined}
              action={
                <label className={BTN_GHOST + ' !min-h-[36px] !px-3.5 !text-[13px]' + (uploading ? ' opacity-60 pointer-events-none' : '')}>
                  {doc ? 'Replace' : 'Choose file'}
                  <input type="file" accept={ACCEPT} className="sr-only" disabled={uploading} aria-label={`${s.label} file`}
                    onChange={(e) => { void pick(s.type, e.target.files?.[0]); e.target.value = ''; }} />
                </label>
              } />
          );
        })}
      </div>
      <div className="mt-3"><Alert kind="error" message={error} /></div>
      <div className="mt-4 flex flex-wrap gap-2.5">
        <button type="button" className={BTN} disabled={!complete || uploading || submitting} onClick={() => void send()}>
          {submitting ? 'Submitting…' : 'Submit for audit'}
        </button>
        {onClose ? <button type="button" className={BTN_GHOST} onClick={onClose}>Remind me later</button> : null}
      </div>
      {!complete ? <p className="mt-2 mb-0 text-[12px] text-ink-muted">Still needed: {audit.missing.join(', ')}.</p> : null}
    </>
  );
}

export function PaymentDue({ audit, onClose }: { audit: Audit; onClose?: () => void }) {
  const [pay, { isLoading }] = usePayAuditMutation();
  const [error, setError] = useState('');
  const payNow = async () => {
    setError('');
    try {
      await pay(audit.id).unwrap();
    } catch (e) {
      setError(errorMessage(e));
    }
  };
  const rows: [string, number | null, boolean?][] = [
    ['Contribution due for the year (audit finding)', audit.assessed_contribution],
    ['Contribution paid', audit.paid_contribution],
    ['Shortfall', audit.shortfall],
    ['Penalty', audit.penalty],
    ['Total to pay', audit.total_due, true],
  ];
  return (
    <>
      <Heading audit={audit} title="Annual audit – payment due" />
      <p className="mt-3 mb-4 text-ink-soft">
        The audit found that the contribution paid for {audit.year} is less than required. Please pay the shortfall and the penalty. This reminder
        stays until the amount is paid.
      </p>
      <table className="w-full border-collapse">
        <tbody>
          {rows.map(([label, value, strong]) => (
            <tr key={label}>
              <td className={'p-2.5 border border-solid border-essi-line ' + (strong ? 'font-bold bg-essi-mint' : '')}>{label}</td>
              <td className={'p-2.5 border border-solid border-essi-line text-right ' + (strong ? 'font-bold bg-essi-mint' : '')}>PKR {formatAmount(value ?? 0)}</td>
            </tr>
          ))}
        </tbody>
      </table>
      {audit.remarks ? <p className="mt-3 mb-0"><b>Auditor's remarks:</b> {audit.remarks}</p> : null}
      <div className="mt-3"><Alert kind="error" message={error} /></div>
      <div className="mt-4 flex flex-wrap gap-2.5">
        <button type="button" className={BTN} disabled={isLoading} onClick={() => void payNow()}>{isLoading ? 'Processing…' : 'Pay PKR ' + formatAmount(audit.total_due ?? 0) + ' now'}</button>
        {onClose ? <button type="button" className={BTN_GHOST} onClick={onClose}>Pay later</button> : null}
      </div>
    </>
  );
}


/** The right panel for the audit's status. */
export function AuditCard({ audit, onClose }: { audit: Audit; onClose?: () => void }) {
  if (audit.status === 'Documents Pending') return <UploadDocuments audit={audit} onClose={onClose} />;
  if (audit.status === 'Payment Due') return <PaymentDue audit={audit} onClose={onClose} />;
  return <Summary audit={audit} />;
}

function Summary({ audit }: { audit: Audit }) {
  const text: Record<string, string> = {
    'Under Review': 'Your documents were received on ' + formatDateTime(audit.submitted_at) + '. An ESSI auditor is checking them and your contribution payments.',
    Compliant: 'The audit is complete. Your contribution payments are correct and nothing more is due.',
    Settled: 'The audit shortfall and penalty were paid on ' + formatDateTime(audit.settled_at) + (audit.settlement_ref ? ' (ref. ' + audit.settlement_ref + ')' : '') + '. The audit is closed.',
  };
  return (
    <>
      <Heading audit={audit} title={'Annual audit ' + audit.year + ' – ' + audit.status} />
      <p className="mt-3 mb-0 text-ink-soft">{text[audit.status]}</p>
      {audit.total_due ? <p className="mt-2 mb-0">Shortfall PKR {formatAmount(audit.shortfall ?? 0)} + penalty PKR {formatAmount(audit.penalty ?? 0)} = <b>PKR {formatAmount(audit.total_due)}</b></p> : null}
      {audit.remarks ? <p className="mt-2 mb-0"><b>Auditor's remarks:</b> {audit.remarks}</p> : null}
    </>
  );
}
