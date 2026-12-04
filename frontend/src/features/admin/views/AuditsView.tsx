/**
 * Admin: annual audits. Open the audit of a year for all (or one) establishments, review the four documents each company
 * uploads, enter the contribution that should have been paid, and settle any shortfall + penalty.
 */
import { useState, type FormEvent } from 'react';
import { useAppDispatch } from '@/app/hooks';
import { Alert } from '@/components/ui/Alert';
import { openDocument } from '@/features/documents/documentViewerSlice';
import { errorMessage } from '@/services/api/errors';
import { adminAuditDocumentUrl } from '@/services/api/files';
import { AuditDocCard } from '@/components/shared/AuditDocCard';
import type { AdminAudit, AdminAuditDetail, AuditDocType } from '@/services/api/types';
import { formatAmount, formatDate, formatDateTime } from '@/utils/format';
import {
  useAssessAuditMutation, useExtendAuditMutation, useGetAdminAuditQuery, useGetAdminAuditsQuery, useOpenAuditsMutation, useReturnAuditMutation, useSetAuditPopupMutation, useSetAuditsPopupMutation, useSettleAuditMutation,
} from '../adminApi';
import { Badge, BackButton, BTN, BTN_GHOST, Empty, Panel, TABLE, TD, TH } from '../components/ui';

const INPUT = 'min-h-[42px] px-3 border border-solid border-essi-input rounded-lg text-[14px] bg-white box-border';
const STATUSES = ['Documents Pending', 'Under Review', 'Payment Due', 'Compliant', 'Settled'] as const;
const DOC_ORDER: [AuditDocType, string][] = [['fbr', 'FBR report'], ['bank', 'Bank statement'], ['attendance', 'Attendance of workers'], ['secp', 'SECP certificate']];
const pkr = (n: number | null | undefined) => 'PKR ' + formatAmount(n ?? 0);

export function AuditsView() {
  const [openId, setOpenId] = useState<number | null>(null);
  if (openId !== null) return <AuditDetail id={openId} onBack={() => setOpenId(null)} />;
  return <AuditList onOpen={setOpenId} />;
}

function AuditList({ onOpen }: { onOpen: (id: number) => void }) {
  const [status, setStatus] = useState<string>('Under Review');
  const { data: rows = [], isFetching, error } = useGetAdminAuditsQuery(status || undefined, { pollingInterval: 60000 });
  return (
    <div className="flex flex-col gap-5">
      <OpenAudits />
      <PopupControl />
      <Panel title="Audits">
        <div className="flex gap-2 flex-wrap mb-4">
          {['', ...STATUSES].map((s) => (
            <button key={s || 'all'} className={`btn ${s === status ? '' : 'ghost'} min-h-[40px]`} onClick={() => setStatus(s)}>
              {s || 'All'}
            </button>
          ))}
        </div>
        <Alert kind="error" message={error ? errorMessage(error) : ''} />
        <div className="overflow-x-auto">
          <table className={TABLE}>
            <thead>
              <tr>{['Audit', 'Establishment', 'Year', 'Due', 'Status', 'Pop-up', 'Total due', ''].map((h) => <th key={h} className={TH}>{h}</th>)}</tr>
            </thead>
            <tbody>
              {rows.map((a: AdminAudit) => (
                <tr key={a.id}>
                  <td className={TD}><b>{a.ref}</b></td>
                  <td className={TD}>{a.employer_name}<br /><small className="text-ink-muted">{a.employer_no}</small></td>
                  <td className={TD}>{a.year}</td>
                  <td className={TD}>{formatDate(a.due_date)}</td>
                  <td className={TD}><Badge status={a.status} /></td>
                  <td className={TD}><PopupPill on={a.popup_enabled} /></td>
                  <td className={TD}>{a.total_due ? pkr(a.total_due) : '-'}</td>
                  <td className={TD}><button className={BTN_GHOST} onClick={() => onOpen(a.id)}>Open</button></td>
                </tr>
              ))}
            </tbody>
          </table>
          {!rows.length && !isFetching ? <Empty>No audits with this status.</Empty> : null}
        </div>
      </Panel>
    </div>
  );
}

function PopupPill({ on }: { on: boolean }) {
  return (
    <span className={'inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-[12px] font-semibold whitespace-nowrap ' + (on ? 'bg-[#e6f4ea] text-[#1d6b3a]' : 'bg-[#f1f1f1] text-[#555]')}>
      <span className={'w-1.5 h-1.5 rounded-full ' + (on ? 'bg-[#1d6b3a]' : 'bg-[#999]')} />
      {on ? 'Showing' : 'Hidden'}
    </span>
  );
}

/** Audit notification: show / hide the audit pop-up on every company's dashboard (one audit year), or send it to one company. */
function PopupControl() {
  const [year, setYear] = useState(() => String(new Date().getFullYear() - 1));
  const [picked, setPicked] = useState<number[]>([]);
  const [term, setTerm] = useState('');
  const [setPopupYear, yearState] = useSetAuditsPopupMutation();
  const [setPopup, oneState] = useSetAuditPopupMutation();
  const [extend, extendState] = useExtendAuditMutation();
  const [newDue, setNewDue] = useState('');
  const { data: all = [] } = useGetAdminAuditsQuery();
  const [msg, setMsg] = useState('');
  const [err, setErr] = useState('');

  const yearAudits = all.filter((x) => String(x.year) === year);
  const chosen = yearAudits.filter((x) => picked.includes(x.id));
  const shown = yearAudits.filter((x) => `${x.employer_name} ${x.employer_no}`.toLowerCase().includes(term.trim().toLowerCase()));
  const allShownPicked = shown.length > 0 && shown.every((x) => picked.includes(x.id));
  const toggle = (id: number) => setPicked((p) => (p.includes(id) ? p.filter((x) => x !== id) : [...p, id]));
  const toggleShown = () => setPicked((p) => (allShownPicked ? p.filter((id) => !shown.some((x) => x.id === id)) : [...new Set([...p, ...shown.map((x) => x.id)])]));

  const forAll = async (enabled: boolean) => {
    setMsg('');
    setErr('');
    try {
      const r = await setPopupYear({ year: Number(year), enabled }).unwrap();
      setMsg(r.updated ? `Pop-up turned ${enabled ? 'on' : 'off'} for ${r.updated} company audit(s) of ${year}.` : `Nothing to change: all ${year} audits already have the pop-up ${enabled ? 'on' : 'off'}.`);
    } catch (e) {
      setErr(errorMessage(e));
    }
  };
  const forSelected = async (enabled: boolean) => {
    if (!chosen.length) return;
    setMsg('');
    setErr('');
    try {
      await Promise.all(chosen.map((x) => setPopup({ id: x.id, enabled }).unwrap()));
      setMsg(enabled
        ? `Pop-up sent to ${chosen.length === 1 ? chosen[0].employer_name : chosen.length + ' companies'}. It appears on their dashboard now.`
        : `Pop-up hidden for ${chosen.length === 1 ? chosen[0].employer_name : chosen.length + ' companies'}.`);
    } catch (e) {
      setErr(errorMessage(e));
    }
  };
  const extendSelected = async () => {
    if (!chosen.length || !newDue) return;
    setMsg('');
    setErr('');
    const results = await Promise.allSettled(chosen.map((x) => extend({ id: x.id, due_date: newDue }).unwrap()));
    const ok = results.filter((r) => r.status === 'fulfilled').length;
    const failed = results.find((r): r is PromiseRejectedResult => r.status === 'rejected');
    if (ok) setMsg(`Due date extended to ${formatDate(newDue)} for ${ok} company audit(s). They were notified.`);
    if (failed) setErr(`${results.length - ok} not changed: ${errorMessage(failed.reason)}`);
  };
  const busy = yearState.isLoading || oneState.isLoading || extendState.isLoading;

  return (
    <Panel title="Audit notification">
      <p className="mt-0 mb-3 text-[13px] text-ink-muted">
        Control the audit pop-up in company dashboards. Companies can still open <b>Annual Audit</b> in their menu, upload documents and pay while the pop-up is hidden.
      </p>
      <label className="flex flex-col gap-1 text-[13px] w-[110px]">Audit year
        <input className={INPUT} type="number" min={2000} max={2100} value={year} onChange={(e) => { setYear(e.target.value); setPicked([]); }} />
      </label>

      <div className="mt-4 grid gap-4 lg:grid-cols-2">
        <div className="rounded-xl border border-solid border-[#e3ece6] bg-[#f9fbfa] p-4">
          <div className="font-bold text-[14px] text-[#10331d]">All companies</div>
          <p className="mt-1 mb-3 text-[12px] text-ink-muted">Applies to every company's {year} audit.</p>
          <div className="flex flex-wrap gap-2.5">
            <button className={BTN_GHOST} disabled={busy || !year} onClick={() => void forAll(false)}>Hide pop-up for all companies</button>
            <button className={BTN} disabled={busy || !year} onClick={() => void forAll(true)}>Show pop-up for all companies</button>
          </div>
        </div>
        <div className="rounded-xl border border-solid border-[#e3ece6] bg-[#f9fbfa] p-4">
          <div className="font-bold text-[14px] text-[#10331d]">Selected companies</div>
          <p className="mt-1 mb-3 text-[12px] text-ink-muted">Tick the companies that have a {year} audit, then send or hide their pop-up together.</p>
          {yearAudits.length ? (
            <>
              <input className={INPUT + ' w-full'} placeholder="Search company…" aria-label="Search company" value={term} onChange={(e) => setTerm(e.target.value)} />
              <label className="mt-2 flex items-center gap-2 px-1 text-[13px] font-semibold cursor-pointer">
                <input type="checkbox" className="w-4 h-4" checked={allShownPicked} onChange={toggleShown} disabled={!shown.length} />
                Select all{term.trim() ? ' shown' : ''} ({shown.length})
                <span className="ml-auto font-normal text-ink-muted">{chosen.length} selected</span>
              </label>
              <ul className="mt-2 mb-0 pl-0 list-none flex flex-col gap-1.5 max-h-[260px] overflow-auto">
                {shown.map((x) => (
                  <li key={x.id}>
                    <label className={'flex items-center gap-2.5 rounded-lg border border-solid px-3 py-2 text-[13px] cursor-pointer ' + (picked.includes(x.id) ? 'bg-[#eaf6ee] border-[#9fd0ae]' : 'bg-white border-[#e3ece6]')}>
                      <input type="checkbox" className="w-4 h-4 flex-none" checked={picked.includes(x.id)} onChange={() => toggle(x.id)} />
                      <span className="min-w-0 flex-1">
                        <span className="block truncate font-semibold" title={x.employer_name}>{x.employer_name}</span>
                        <span className="block text-[12px] text-ink-muted">{x.employer_no}</span>
                      </span>
                      <Badge status={x.status} />
                      <PopupPill on={x.popup_enabled} />
                    </label>
                  </li>
                ))}
                {!shown.length ? <li className="text-[13px] text-ink-muted px-1">No company matches “{term}”.</li> : null}
              </ul>
            </>
          ) : <div className="text-[12px] text-ink-muted">No company has a {year} audit yet. Open the audit first.</div>}
          <div className="mt-3 flex flex-wrap items-center gap-2.5">
            <button className={BTN} disabled={busy || !chosen.length} onClick={() => void forSelected(true)}>
              {chosen.length > 1 ? `Send pop-up to ${chosen.length} companies` : 'Send pop-up'}
            </button>
            <button className={BTN_GHOST} disabled={busy || !chosen.length} onClick={() => void forSelected(false)}>Hide pop-up</button>
            {chosen.length ? <button type="button" className="bg-transparent border-0 p-0 text-ink-muted underline cursor-pointer text-[13px]" onClick={() => setPicked([])}>Clear selection</button> : null}
          </div>
          <div className="mt-4 pt-3 border-0 border-t border-solid border-[#e3ece6]">
            <div className="font-bold text-[13px] text-[#10331d]">Extend due date for the selected companies</div>
            <div className="mt-2 flex flex-wrap items-end gap-2.5">
              <label className="flex flex-col gap-1 text-[12px]">New due date
                <input className={INPUT} type="date" value={newDue} onChange={(e) => setNewDue(e.target.value)} />
              </label>
              <button className={BTN_GHOST} disabled={busy || !chosen.length || !newDue} onClick={() => void extendSelected()}>Extend date</button>
            </div>
            <div className="mt-1 text-[12px] text-ink-muted">Only audits still waiting for documents can be extended. Companies get an SMS and e-mail.</div>
          </div>
        </div>
      </div>
      <div className="mt-3"><Alert kind="success" message={msg} /><Alert kind="error" message={err} /></div>
    </Panel>
  );
}

function OpenAudits() {
  const [year, setYear] = useState(() => String(new Date().getFullYear() - 1)); // audit the year that just ended
  const [due, setDue] = useState('');
  const [openAudits, { isLoading }] = useOpenAuditsMutation();
  const [msg, setMsg] = useState('');
  const [err, setErr] = useState('');
  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setMsg('');
    setErr('');
    if (!window.confirm(`Open the ${year} annual audit for every approved establishment? Each one is notified by SMS / e-mail.`)) return;
    try {
      const r = await openAudits({ year: Number(year), due_date: due }).unwrap();
      setMsg(`${r.created} audit(s) opened` + (r.skipped ? `, ${r.skipped} already existed.` : '.'));
    } catch (error) {
      setErr(errorMessage(error));
    }
  };
  return (
    <Panel title="Open annual audit">
      <p className="mt-0 mb-3 text-[13px] text-ink-muted">
        Companies see a pop-up on their dashboard asking for the FBR report, bank statement, attendance of workers and SECP certificate.
      </p>
      <form className="flex flex-wrap items-end gap-3" onSubmit={submit}>
        <label className="flex flex-col gap-1 text-[13px]">Audit year
          <input className={INPUT + ' w-[110px]'} type="number" min={2000} max={2100} value={year} onChange={(e) => setYear(e.target.value)} required />
        </label>
        <label className="flex flex-col gap-1 text-[13px]">Documents due by
          <input className={INPUT} type="date" value={due} onChange={(e) => setDue(e.target.value)} required />
        </label>
        <button className={BTN} disabled={isLoading || !due || !year}>{isLoading ? 'Opening…' : 'Open for all establishments'}</button>
      </form>
      <div className="mt-3"><Alert kind="success" message={msg} /><Alert kind="error" message={err} /></div>
    </Panel>
  );
}

function AuditDetail({ id, onBack }: { id: number; onBack: () => void }) {
  const { data: a, error } = useGetAdminAuditQuery(id);
  return (
    <div className="flex flex-col gap-5">
      <div><BackButton onClick={onBack}>All audits</BackButton></div>
      <Alert kind="error" message={error ? errorMessage(error) : ''} />
      {a ? <AuditBody a={a} /> : <p className="text-ink-muted">Loading…</p>}
    </div>
  );
}

function AuditBody({ a }: { a: AdminAuditDetail }) {
  const dispatch = useAppDispatch();
  const [assess, { isLoading: assessing }] = useAssessAuditMutation();
  const [sendBack, { isLoading: returning }] = useReturnAuditMutation();
  const [settle, { isLoading: settling }] = useSettleAuditMutation();
  const [setPopup, { isLoading: togglingPopup }] = useSetAuditPopupMutation();
  const [extend, { isLoading: extending }] = useExtendAuditMutation();
  const [newDue, setNewDue] = useState('');
  const [assessed, setAssessed] = useState(a.assessed_contribution != null ? String(a.assessed_contribution) : String(a.declared_contribution));
  const [remarks, setRemarks] = useState('');
  const [reference, setReference] = useState('');
  const [err, setErr] = useState('');
  const run = async (fn: () => Promise<unknown>) => {
    setErr('');
    try {
      await fn();
    } catch (e) {
      setErr(errorMessage(e));
    }
  };

  const assessedNum = Number(assessed);
  const shortfall = Number.isFinite(assessedNum) ? Math.max(0, assessedNum - a.paid_contribution_now) : 0;
  const penalty = Math.round(shortfall * a.penalty_rate);

  return (
    <>
      <Panel title={`${a.ref} · ${a.employer_name} · ${a.year}`} action={<Badge status={a.status} />}>
        <div className="mb-3 flex flex-wrap items-center gap-3 rounded-lg bg-[#f5faf7] border border-solid border-[#e3ece6] px-3.5 py-2.5">
          <span className="text-[13px] text-ink-muted">Pop-up on the company dashboard:</span>
          <PopupPill on={a.popup_enabled} />
          <button className={BTN_GHOST + ' !min-h-[34px] ml-auto'} disabled={togglingPopup} onClick={() => void run(() => setPopup({ id: a.id, enabled: !a.popup_enabled }).unwrap())}>
            {a.popup_enabled ? 'Hide pop-up' : 'Show pop-up'}
          </button>
        </div>
        <div className="grid gap-x-6 gap-y-1 text-[14px] sm:grid-cols-2">
          <div><span className="text-ink-muted">Employer No.:</span> {a.employer_no}</div>
          <div><span className="text-ink-muted">Documents due:</span> {formatDate(a.due_date)}</div>
          {a.status === 'Documents Pending' ? (
            <div className="sm:col-span-2 mt-2 flex flex-wrap items-end gap-2.5">
              <label className="flex flex-col gap-1 text-[12px]">Extend due date to
                <input className={INPUT} type="date" min={a.due_date} value={newDue} onChange={(e) => setNewDue(e.target.value)} />
              </label>
              <button className={BTN_GHOST} disabled={extending || !newDue} onClick={() => void run(async () => { await extend({ id: a.id, due_date: newDue }).unwrap(); setNewDue(''); })}>Extend date</button>
            </div>
          ) : null}
          <div><span className="text-ink-muted">Submitted:</span> {a.submitted_at ? formatDateTime(a.submitted_at) : '-'}</div>
          {a.remarks ? <div className="sm:col-span-2"><span className="text-ink-muted">Remarks:</span> {a.remarks}</div> : null}
        </div>
      </Panel>

      <Panel title="Documents" action={<span className="text-[13px] text-ink-muted">{a.documents.length} of 4 uploaded</span>}>
        <div className="grid gap-4 sm:grid-cols-2">
          {DOC_ORDER.map(([type, label]) => {
            const d = a.documents.find((x) => x.doc_type === type);
            return (
              <AuditDocCard key={type} type={type} label={label} file={d} required
                onView={d ? () => void dispatch(openDocument({ path: adminAuditDocumentUrl(a.id, d.id), name: d.file_name })) : undefined} />
            );
          })}
        </div>
      </Panel>

      <Panel title={`Contributions for ${a.year}`}>
        <table className={TABLE}>
          <thead><tr>{['Month', 'Declared', 'Payment'].map((h) => <th key={h} className={TH}>{h}</th>)}</tr></thead>
          <tbody>
            {a.months.map((m) => (
              <tr key={m.month}><td className={TD}>{m.month}</td><td className={TD}>{pkr(m.amount)}</td><td className={TD}><Badge status={m.paid ? 'Approved' : 'Pending'} /></td></tr>
            ))}
            <tr><td className={TD}><b>Total</b></td><td className={TD}><b>{pkr(a.declared_contribution)}</b></td><td className={TD}><b>{pkr(a.paid_contribution_now)} paid</b></td></tr>
          </tbody>
        </table>
        {!a.months.length ? <Empty>The company submitted no contributions for {a.year}.</Empty> : null}
      </Panel>

      {a.status === 'Under Review' ? (
        <Panel title="Assessment">
          <p className="mt-0 mb-3 text-[13px] text-ink-muted">
            After checking the documents, enter the contribution that should have been paid for {a.year}. If it is more than what was paid, the
            difference plus a {Math.round(a.penalty_rate * 100)}% penalty becomes due.
          </p>
          <div className="flex flex-wrap items-end gap-3">
            <label className="flex flex-col gap-1 text-[13px]">Contribution that should have been paid (PKR)
              <input className={INPUT + ' w-[240px]'} type="number" min={0} value={assessed} onChange={(e) => setAssessed(e.target.value)} />
            </label>
            <div className="text-[14px] pb-2.5">Paid: <b>{pkr(a.paid_contribution_now)}</b> · Shortfall: <b>{pkr(shortfall)}</b> · Penalty: <b>{pkr(penalty)}</b> · Total due: <b>{pkr(shortfall + penalty)}</b></div>
          </div>
          <label className="flex flex-col gap-1 text-[13px] mt-3">Remarks (shown to the company)
            <textarea className={INPUT + ' py-2 min-h-[80px]'} value={remarks} onChange={(e) => setRemarks(e.target.value)} maxLength={2000} />
          </label>
          <div className="mt-3 flex flex-wrap gap-2.5">
            <button className={BTN} disabled={assessing || assessed === '' || !Number.isFinite(assessedNum) || assessedNum < 0}
              onClick={() => void run(() => assess({ id: a.id, assessed_contribution: assessedNum, remarks }).unwrap())}>
              {assessing ? 'Saving…' : shortfall ? 'Record shortfall + penalty' : 'Mark compliant'}
            </button>
            <button className={BTN_GHOST} disabled={returning || remarks.trim().length < 3}
              title="Write what the company must fix in Remarks, then send the file back"
              onClick={() => void run(() => sendBack({ id: a.id, remarks: remarks.trim() }).unwrap())}>
              Send back to company
            </button>
          </div>
        </Panel>
      ) : null}

      {a.assessed_contribution != null ? (
        <Panel title="Result">
          <table className={TABLE}><tbody>
            {([['Assessed contribution', a.assessed_contribution], ['Paid', a.paid_contribution], ['Shortfall', a.shortfall], ['Penalty', a.penalty], ['Total due', a.total_due]] as [string, number | null][]).map(([l, v]) => (
              <tr key={l}><td className={TD}>{l}</td><td className={TD + ' text-right'}>{pkr(v)}</td></tr>
            ))}
          </tbody></table>
        </Panel>
      ) : null}

      {a.status === 'Payment Due' ? (
        <Panel title="Settle payment">
          <div className="flex flex-wrap items-end gap-3">
            <label className="flex flex-col gap-1 text-[13px]">Challan / bank reference of the payment received
              <input className={INPUT + ' w-[280px]'} value={reference} onChange={(e) => setReference(e.target.value)} maxLength={60} />
            </label>
            <button className={BTN} disabled={settling || reference.trim().length < 2} onClick={() => void run(() => settle({ id: a.id, reference: reference.trim() }).unwrap())}>
              Mark {pkr(a.total_due)} as received
            </button>
          </div>
        </Panel>
      ) : null}
      {a.status === 'Settled' ? <Alert kind="success" message={`Settled on ${formatDateTime(a.settled_at)} (ref. ${a.settlement_ref}).`} /> : null}
      <Alert kind="error" message={err} />
    </>
  );
}
