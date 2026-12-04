/**
 * Admin: annual audits. Open the audit of a year for all (or one) establishments, review the four documents each company
 * uploads, enter the contribution that should have been paid, and settle any shortfall + penalty.
 */
import { useEffect, useRef, useState, type FormEvent } from 'react';
import { useAppDispatch } from '@/app/hooks';
import { Alert } from '@/components/ui/Alert';
import { openDocument } from '@/features/documents/documentViewerSlice';
import { errorMessage } from '@/services/api/errors';
import { adminAuditDocumentUrl } from '@/services/api/files';
import { AuditDocCard } from '@/components/shared/AuditDocCard';
import type { AdminAudit, AdminAuditDetail, AuditDocType } from '@/services/api/types';
import { formatAmount, formatDate, formatDateTime } from '@/utils/format';
import {
  useAssessAuditMutation, useExtendAuditMutation, useExtendAuditsMutation, useGetAdminAuditQuery, useGetAdminAuditsQuery, useOpenAuditsMutation, useReturnAuditMutation, useSetAuditPopupMutation, useSetAuditsPopupMutation, useSettleAuditMutation,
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
      <OpenAudits onOpen={onOpen} />
      <PopupControl onOpen={onOpen} />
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

interface ChecklistRow {
  id: number;
  name: string;
  /** small grey line under the name */
  sub: string;
  status?: string;
  popup?: boolean;
  /** opens the full audit screen of this company */
  onOpen?: () => void;
}

/**
 * Company picker: a field that stays closed until it is clicked, then opens a checklist (search + select all).
 * `picked` holds the chosen row ids.
 */
function CompanyChecklist({ rows, picked, onPicked, empty }: { rows: ChecklistRow[]; picked: number[]; onPicked: (fn: (p: number[]) => number[]) => void; empty: string }) {
  const [open, setOpen] = useState(false);
  const [term, setTerm] = useState('');
  const root = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent) => {
      if (!root.current?.contains(e.target as Node)) setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && setOpen(false);
    document.addEventListener('mousedown', onDown);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onDown);
      document.removeEventListener('keydown', onKey);
    };
  }, [open]);

  const chosen = rows.filter((x) => picked.includes(x.id));
  const shown = rows.filter((x) => `${x.name} ${x.sub}`.toLowerCase().includes(term.trim().toLowerCase()));
  const allShownPicked = shown.length > 0 && shown.every((x) => picked.includes(x.id));
  const toggle = (id: number) => onPicked((p) => (p.includes(id) ? p.filter((x) => x !== id) : [...p, id]));
  const toggleShown = () => onPicked((p) => (allShownPicked ? p.filter((id) => !shown.some((x) => x.id === id)) : [...new Set([...p, ...shown.map((x) => x.id)])]));
  if (!rows.length) return <div className="text-[12px] text-ink-muted">{empty}</div>;

  const summary = !chosen.length ? 'Click to choose companies' : chosen.length <= 2 ? chosen.map((x) => x.name).join(', ') : `${chosen[0].name}, ${chosen[1].name} +${chosen.length - 2} more`;
  return (
    <div ref={root}>
      <button type="button" aria-expanded={open} onClick={() => setOpen((o) => !o)}
        className={INPUT + ' w-full flex items-center gap-2 text-left cursor-pointer ' + (open ? '!border-essi-green' : '')}>
        <span className={'flex-1 truncate ' + (chosen.length ? 'font-semibold text-[#17321f]' : 'text-ink-muted')}>{summary}</span>
        {chosen.length ? <span className="flex-none rounded-full bg-essi-dark text-white text-[12px] font-bold px-2 py-0.5">{chosen.length}</span> : null}
        <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" className={'flex-none transition-transform ' + (open ? 'rotate-180' : '')}><path d="M6 9l6 6 6-6" /></svg>
      </button>
      {open ? (
        <div className="mt-2 rounded-xl border border-solid border-[#dcebe1] bg-white p-3 shadow-[0_6px_18px_rgba(16,51,29,.12)]">
          <input className={INPUT + ' w-full'} placeholder="Search company…" aria-label="Search company" value={term} onChange={(e) => setTerm(e.target.value)} autoFocus />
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
                    <span className="block truncate font-semibold" title={x.name}>{x.name}</span>
                    <span className="block text-[12px] text-ink-muted">{x.sub}</span>
                  </span>
                  {x.status ? <Badge status={x.status} /> : null}
                  {x.popup !== undefined ? <PopupPill on={x.popup} /> : null}
                  {x.onOpen ? (
                    <button type="button" className={BTN_GHOST + ' !min-h-[32px] !px-3 !text-[12px] flex-none'} title={`Open the full audit of ${x.name}`} onClick={(e) => { e.preventDefault(); e.stopPropagation(); x.onOpen?.(); }}>
                      View
                    </button>
                  ) : null}
                </label>
              </li>
            ))}
            {!shown.length ? <li className="text-[13px] text-ink-muted px-1">No company matches “{term}”.</li> : null}
          </ul>
          <div className="mt-2 flex items-center justify-between">
            <button type="button" className="bg-transparent border-0 p-0 text-ink-muted underline cursor-pointer text-[12px]" onClick={() => onPicked(() => [])} disabled={!chosen.length}>Clear selection</button>
            <button type="button" className={BTN_GHOST + ' !min-h-[32px] !px-4 !text-[13px]'} onClick={() => setOpen(false)}>Done</button>
          </div>
        </div>
      ) : null}
    </div>
  );
}

/**
 * Audit notification: show / hide the audit pop-up in company dashboards. A company sees one pop-up, so by default this works on
 * every audit year of the chosen companies; pick a single year to limit it.
 */
function PopupControl({ onOpen }: { onOpen: (id: number) => void }) {
  const [year, setYear] = useState(''); // '' = every year
  const [picked, setPicked] = useState<number[]>([]); // employer ids
  const [setPopupYear, yearState] = useSetAuditsPopupMutation();
  const [setPopup, oneState] = useSetAuditPopupMutation();
  const { data: all = [] } = useGetAdminAuditsQuery();
  const [msg, setMsg] = useState('');
  const [err, setErr] = useState('');

  const years = [...new Set(all.map((x) => x.year))].sort((p, q) => q - p);
  const inScope = all.filter((x) => !year || String(x.year) === year);
  // one row per company; "Showing" when any of its audits in scope has the pop-up on
  const companies = [...new Set(inScope.map((x) => x.employer_id))].map((id) => {
    const rows = inScope.filter((x) => x.employer_id === id);
    const waiting = rows.filter((x) => x.status === 'Documents Pending' || x.status === 'Payment Due');
    return { id, name: rows[0].employer_name, sub: `${rows[0].employer_no} · ${rows.length} audit${rows.length > 1 ? 's' : ''}${waiting.length ? ` · ${waiting.length} need action` : ''}`, popup: rows.some((x) => x.popup_enabled), rows };
  });
  const checklistRows: ChecklistRow[] = companies.map(({ id, name, sub, popup, rows }) => {
    const newest = [...rows].sort((p, q) => q.year - p.year);
    const target = newest.find((x) => x.status === 'Documents Pending' || x.status === 'Payment Due') ?? newest[0];
    return { id, name, sub, popup, onOpen: () => onOpen(target.id) };
  });
  const chosen = companies.filter((c) => picked.includes(c.id));
  const scopeText = year ? `the ${year} audit` : 'all audit years';

  const forAll = async (enabled: boolean) => {
    setMsg('');
    setErr('');
    try {
      const r = await setPopupYear({ ...(year ? { year: Number(year) } : {}), enabled }).unwrap();
      setMsg(r.updated ? `Pop-up turned ${enabled ? 'on' : 'off'} for ${r.updated} audit(s) (${year ? year : 'all years'}).` : `Nothing to change: the pop-up is already ${enabled ? 'on' : 'off'}.`);
    } catch (e) {
      setErr(errorMessage(e));
    }
  };
  const forSelected = async (enabled: boolean) => {
    if (!chosen.length) return;
    setMsg('');
    setErr('');
    try {
      const todo = chosen.flatMap((c) => c.rows).filter((x) => x.popup_enabled !== enabled);
      await Promise.all(todo.map((x) => setPopup({ id: x.id, enabled }).unwrap()));
      const who = chosen.length === 1 ? chosen[0].name : chosen.length + ' companies';
      setMsg(enabled ? `Pop-up sent to ${who}. It appears on their dashboard within 30 seconds.` : `Pop-up hidden for ${who}. It disappears from their dashboard within 30 seconds.`);
    } catch (e) {
      setErr(errorMessage(e));
    }
  };
  const busy = yearState.isLoading || oneState.isLoading;

  return (
    <Panel title="Audit notification">
      <p className="mt-0 mb-3 text-[13px] text-ink-muted">
        Control the audit pop-up in company dashboards. Companies can still open <b>Annual Audit</b> in their menu, upload documents and pay while the pop-up is hidden.
      </p>
      <label className="flex flex-col gap-1 text-[13px] w-[150px]">Audit year
        <select className={INPUT} value={year} onChange={(e) => { setYear(e.target.value); setPicked([]); }}>
          <option value="">All years</option>
          {years.map((y) => <option key={y} value={y}>{y}</option>)}
        </select>
      </label>

      <div className="mt-4 grid gap-4 lg:grid-cols-2">
        <div className="rounded-xl border border-solid border-[#e3ece6] bg-[#f9fbfa] p-4">
          <div className="font-bold text-[14px] text-[#10331d]">All companies</div>
          <p className="mt-1 mb-3 text-[12px] text-ink-muted">Applies to {scopeText} of every company.</p>
          <div className="flex flex-wrap gap-2.5">
            <button className={BTN_GHOST} disabled={busy} onClick={() => void forAll(false)}>Hide pop-up for all companies</button>
            <button className={BTN} disabled={busy} onClick={() => void forAll(true)}>Show pop-up for all companies</button>
          </div>
        </div>
        <div className="rounded-xl border border-solid border-[#e3ece6] bg-[#f9fbfa] p-4">
          <div className="font-bold text-[14px] text-[#10331d]">Selected companies</div>
          <p className="mt-1 mb-3 text-[12px] text-ink-muted">Tick the companies, then send or hide their pop-up together ({scopeText}).</p>
          <CompanyChecklist rows={checklistRows} picked={picked} onPicked={setPicked} empty="No audits yet. Open the annual audit first." />
          <div className="mt-3 flex flex-wrap items-center gap-2.5">
            <button className={BTN} disabled={busy || !chosen.length} onClick={() => void forSelected(true)}>
              {chosen.length > 1 ? `Send pop-up to ${chosen.length} companies` : 'Send pop-up'}
            </button>
            <button className={BTN_GHOST} disabled={busy || !chosen.length} onClick={() => void forSelected(false)}>Hide pop-up</button>
            {chosen.length ? <button type="button" className="bg-transparent border-0 p-0 text-ink-muted underline cursor-pointer text-[13px]" onClick={() => setPicked([])}>Clear selection</button> : null}
          </div>
        </div>
      </div>
      <div className="mt-3"><Alert kind="success" message={msg} /><Alert kind="error" message={err} /></div>
    </Panel>
  );
}

function OpenAudits({ onOpen }: { onOpen: (id: number) => void }) {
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
    <Panel title="Annual audit">
      <label className="flex flex-col gap-1 text-[13px] w-[110px]">Audit year
        <input className={INPUT} type="number" min={2000} max={2100} value={year} onChange={(e) => setYear(e.target.value)} required />
      </label>
      <div className="mt-4 grid gap-4 lg:grid-cols-2">
        <div className="rounded-xl border border-solid border-[#e3ece6] bg-[#f9fbfa] p-4">
          <div className="font-bold text-[14px] text-[#10331d]">Open annual audit</div>
          <p className="mt-1 mb-3 text-[12px] text-ink-muted">
            Companies see a pop-up on their dashboard asking for the FBR report, bank statement, attendance of workers and SECP certificate.
          </p>
          <form className="flex flex-wrap items-end gap-3" onSubmit={submit}>
            <label className="flex flex-col gap-1 text-[13px]">Documents due by
              <input className={INPUT} type="date" value={due} onChange={(e) => setDue(e.target.value)} required />
            </label>
            <button className={BTN} disabled={isLoading || !due || !year}>{isLoading ? 'Opening…' : 'Open for all establishments'}</button>
          </form>
          <div className="mt-3"><Alert kind="success" message={msg} /><Alert kind="error" message={err} /></div>
        </div>
        <ExtendDueDate year={year} onOpen={onOpen} />
      </div>
    </Panel>
  );
}

/** Extend the documents due date for all companies of the year, or only for the ticked ones. */
function ExtendDueDate({ year, onOpen }: { year: string; onOpen: (id: number) => void }) {
  const { data: all = [] } = useGetAdminAuditsQuery();
  const [extend, { isLoading }] = useExtendAuditsMutation();
  const [scope, setScope] = useState<'all' | 'selected'>('all');
  const [picked, setPicked] = useState<number[]>([]);
  const [newDue, setNewDue] = useState('');
  const [msg, setMsg] = useState('');
  const [err, setErr] = useState('');
  // only audits still waiting for documents can get more time
  const pending = all.filter((x) => String(x.year) === year && x.status === 'Documents Pending');
  const ids = pending.filter((x) => picked.includes(x.id)).map((x) => x.id);
  const count = scope === 'all' ? pending.length : ids.length;

  const submit = async () => {
    setMsg('');
    setErr('');
    const who = scope === 'all' ? `all ${pending.length} companies still waiting for documents` : `${ids.length} selected company audit(s)`;
    if (!window.confirm(`Extend the due date to ${formatDate(newDue)} for ${who}? Each company is notified by SMS / e-mail.`)) return;
    try {
      const r = await extend({ year: Number(year), due_date: newDue, ...(scope === 'selected' ? { audit_ids: ids } : {}) }).unwrap();
      setMsg(`Due date extended to ${formatDate(newDue)} for ${r.updated} company audit(s).` + (r.skipped ? ` ${r.skipped} skipped (already submitted or already later).` : ''));
      setPicked([]);
    } catch (e) {
      setErr(errorMessage(e));
    }
  };

  return (
    <div className="rounded-xl border border-solid border-[#e3ece6] bg-[#f9fbfa] p-4">
      <div className="font-bold text-[14px] text-[#10331d]">Extend due date</div>
      <p className="mt-1 mb-3 text-[12px] text-ink-muted">Give companies more time to upload their {year} audit documents. Companies that already submitted are not changed.</p>
      <div className="flex flex-wrap gap-4 text-[13px] font-semibold">
        <label className="flex items-center gap-2 cursor-pointer"><input type="radio" name="extend-scope" checked={scope === 'all'} onChange={() => setScope('all')} />All companies ({pending.length})</label>
        <label className="flex items-center gap-2 cursor-pointer"><input type="radio" name="extend-scope" checked={scope === 'selected'} onChange={() => setScope('selected')} />Selected companies</label>
      </div>
      {scope === 'selected' ? (
        <div className="mt-3">
          <CompanyChecklist rows={pending.map((x) => ({ id: x.id, name: x.employer_name, sub: `${x.employer_no} · due ${formatDate(x.due_date)}`, status: x.status, onOpen: () => onOpen(x.id) }))} picked={picked} onPicked={setPicked} empty={`No company with a ${year} audit is waiting for documents.`} />
        </div>
      ) : null}
      <div className="mt-3 flex flex-wrap items-end gap-2.5">
        <label className="flex flex-col gap-1 text-[12px]">New due date
          <input className={INPUT} type="date" value={newDue} onChange={(e) => setNewDue(e.target.value)} />
        </label>
        <button className={BTN} disabled={isLoading || !newDue || !count} onClick={() => void submit()}>
          {isLoading ? 'Extending…' : count > 1 ? `Extend date for ${count} companies` : 'Extend date'}
        </button>
      </div>
      <div className="mt-3"><Alert kind="success" message={msg} /><Alert kind="error" message={err} /></div>
    </div>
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
