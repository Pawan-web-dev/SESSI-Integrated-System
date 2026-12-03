import { useEffect, useRef, useState } from 'react';
import { useAppDispatch } from '@/app/hooks';
import { ApplicationTimeline } from '@/components/shared/ApplicationTimeline';
import { Alert } from '@/components/ui/Alert';
import { Modal } from '@/components/ui/Modal';
import { errorMessage } from '@/services/api/errors';
import { openDocument } from '@/features/documents/documentViewerSlice';
import { adminDocumentUrl } from '@/services/api/files';
import type { ApplicationDetail, ApplicationStatus } from '@/services/api/types';
import { formatDateTime, formatFileSize } from '@/utils/format';
import { useApproveApplicationMutation, useGetApplicationQuery, usePostProgressMutation, useRejectApplicationMutation, useReturnApplicationMutation } from '../adminApi';

const BOX_CLASSES = 'max-w-[760px] max-h-[92vh] overflow-auto';
const CELL = 'p-2 border border-solid border-essi-line text-left align-middle text-[13px]';

interface ReviewApplicationModalProps {
  /** id of the application being reviewed; null = closed */
  applicationId: number | null;
  onClose: () => void;
  /** called after any change; `switchTo` closes the dialog and selects that tab */
  onChanged: (message: string, switchTo?: ApplicationStatus) => void;
}

/** Admin dialog: application details, progress updates, approve (issues the EIN) / reject. */
export function ReviewApplicationModal({ applicationId, onClose, onChanged }: ReviewApplicationModalProps) {
  const { data: application, isFetching } = useGetApplicationQuery(applicationId ?? 0, { skip: applicationId === null });
  const [postProgress, progress] = usePostProgressMutation();
  const [approveApplication, approving] = useApproveApplicationMutation();
  const [rejectApplication, rejecting] = useRejectApplicationMutation();
  const [returnApplication, returning] = useReturnApplicationMutation();
  const [showReject, setShowReject] = useState(false);
  const [showReturn, setShowReturn] = useState(false);
  /** documents to upload again: document type -> note for the company */
  const [flags, setFlags] = useState<Record<string, string>>({});
  const [reason, setReason] = useState('');
  const [error, setError] = useState('');
  const [stage, setStage] = useState('2');
  const [note, setNote] = useState('');
  const reasonRef = useRef<HTMLInputElement>(null);
  const busy = progress.isLoading || approving.isLoading || rejecting.isLoading || returning.isLoading;

  useEffect(() => {
    if (applicationId === null) return;
    setShowReject(false);
    setShowReturn(false);
    setFlags({});
    setError('');
    setReason('');
    setNote('');
  }, [applicationId]);

  useEffect(() => {
    if (application) setStage(application.stage >= 2 ? '3' : '2');
  }, [application]);

  if (applicationId === null || !application) {
    return (
      <Modal open={applicationId !== null} onClose={onClose} labelledBy="rv-t" boxClassName={BOX_CLASSES}>
        <h1 id="rv-t" className="text-[20px]">
          Review application
        </h1>
        <p className="sub">{isFetching ? 'Loading…' : 'Application not found.'}</p>
      </Modal>
    );
  }
  const id = application.id;
  const pending = application.status === 'pending';
  const waiting = application.status === 'correction';

  const run = async (work: () => Promise<void>) => {
    try {
      setError('');
      await work();
    } catch (err) {
      setError(errorMessage(err));
    }
  };

  const postUpdate = () =>
    run(async () => {
      await postProgress({ id, stage: +stage, note: note.trim() }).unwrap();
      setNote('');
      onChanged('Update posted for ' + application.employer_name + '. The applicant was notified by SMS and e-mail.');
    });

  const approve = () =>
    run(async () => {
      const a = await approveApplication(id).unwrap();
      onChanged('Approved ' + a.employer_name + '. Employer No. ' + a.employer_no + ' was issued and the applicant was notified by SMS and e-mail.', 'approved');
    });

  const reject = () => {
    if (!showReject) {
      setShowReject(true);
      setShowReturn(false);
      setError('');
      setTimeout(() => reasonRef.current?.focus(), 0);
      return;
    }
    if (reason.trim().length < 5) return setError('Enter a reason (at least 5 characters).');
    void run(async () => {
      await rejectApplication({ id, reason: reason.trim() }).unwrap();
      onChanged('Rejected ' + application.employer_name + ' for good. The applicant was notified.', 'rejected');
    });
  };

  /** Not a rejection: the same application goes back to the company with what to fix. */
  const sendBack = () => {
    if (!showReturn) {
      setShowReturn(true);
      setShowReject(false);
      setError('');
      setTimeout(() => reasonRef.current?.focus(), 0);
      return;
    }
    if (reason.trim().length < 5) return setError('Tell the company what to correct (at least 5 characters).');
    void run(async () => {
      await returnApplication({ id, reason: reason.trim(), documents: Object.entries(flags).map(([doc_type, n]) => ({ doc_type, note: n.trim() })) }).unwrap();
      onChanged('Sent ' + application.employer_name + ' back for correction. The applicant was notified and can fix it on the same application.', 'correction');
    });
  };

  return (
    <Modal open onClose={onClose} labelledBy="rv-t" boxClassName={BOX_CLASSES}>
      <h1 id="rv-t" className="text-[20px]">
        Review application
      </h1>
      <div id="rv-body">
        <ApplicationDetails application={application} />
        {waiting ? (
          <div className="mt-3 p-3 border border-solid border-[#e6cf8a] rounded-[10px] bg-[#fff8e1] text-[14px]" id="rv-waiting">
            <b>Waiting for the company to correct this application</b> (correction {application.correction?.round ?? '?'} of {application.correction?.max_rounds ?? '?'}).
            <div className="whitespace-pre-line mt-1">Reason sent: {application.correction?.reason || '-'}</div>
          </div>
        ) : null}
        <ApplicationDocuments
          application={application}
          selecting={showReturn}
          flags={flags}
          onToggle={(type) => setFlags((f) => (type in f ? Object.fromEntries(Object.entries(f).filter(([k]) => k !== type)) : { ...f, [type]: '' }))}
          onNote={(type, text) => setFlags((f) => ({ ...f, [type]: text }))}
        />
        {pending ? (
          <div className="mt-3.5 p-3 border border-solid border-essi-line rounded-[10px] bg-[#f6fbf8]">
            <b className="text-[14px]">Post a progress update</b>
            <div className="f mt-2">
              <select className="inp" id="rv-stage" value={stage} onChange={(e) => setStage(e.target.value)}>
                <option value="2">Documents verified</option>
                <option value="3">Directorate review / inspection completed</option>
              </select>
            </div>
            <div className="f">
              <input className="inp" id="rv-note" placeholder="Note for the applicant (optional)" value={note} onChange={(e) => setNote(e.target.value)} />
            </div>
            <button className="btn ghost min-h-[40px]" id="rv-post" type="button" disabled={busy} onClick={() => void postUpdate()}>
              Post update &amp; notify applicant
            </button>
          </div>
        ) : null}
        {application.status !== 'approved' ? <h3 className="text-[15px] mt-4 mx-0 mb-0 text-[#10331d]">Application progress</h3> : null}
        <ApplicationTimeline application={application} hideStages={application.status === 'approved'} />
      </div>
      <div id="rv-rej" style={{ display: showReject || showReturn ? undefined : 'none' }}>
        <div className="f mt-3">
          <label htmlFor="rv-reason">
            {showReturn ? 'What should the company correct?' : 'Reason for the final rejection'} <i>*</i>
          </label>
          <input
            ref={reasonRef}
            className="inp"
            id="rv-reason"
            placeholder={showReturn ? 'e.g. NTN and bank details are not visible' : 'e.g. The documents are not genuine'}
            value={reason}
            onChange={(e) => setReason(e.target.value)}
          />
          {showReturn ? <small className="text-ink-muted">Tick the documents that must be uploaded again in the table above. Everything else is kept.</small> : null}
          {showReject ? <small className="text-danger">A final rejection closes the application. Use “Send back for correction” when the problem can be fixed.</small> : null}
        </div>
      </div>
      <Alert kind="error" message={error} />
      <div className="row justify-end mt-4" id="rv-btns">
        <button className="btn ghost" onClick={onClose}>
          Close
        </button>
        {pending || waiting ? (
          <button className="btn bg-danger" disabled={busy} onClick={reject}>
            {showReject ? 'Confirm final rejection' : 'Reject (final)'}
          </button>
        ) : null}
        {pending ? (
          <>
            <button className="btn ghost" disabled={busy} onClick={sendBack}>
              {showReturn ? (returning.isLoading ? 'Sending…' : 'Confirm: send back') : 'Send back for correction'}
            </button>
            <button className="btn" disabled={busy} onClick={() => void approve()}>
              {approving.isLoading ? 'Approving…' : 'Approve & issue Employer No.'}
            </button>
          </>
        ) : null}
      </div>
    </Modal>
  );
}

function ApplicationDetails({ application: a }: { application: ApplicationDetail }) {
  const rows: [string, string][] = [
    ['Application No.', a.app_no], ['Submitted', formatDateTime(a.submitted_at)], ['Company', a.employer_name], ['Business type', a.business_type],
    ['Industry', `${a.industry} (code ${a.industry_code})`], ['Address', `${a.address}, ${a.district}${a.division ? ', ' + a.division + ' Division' : ''}`], ['SECP / NTN / SRB', `${a.secp_no} / ${a.ntn} / ${a.srb_no}`],
    ['Applicant', a.applicant + (a.designation ? ` (${a.designation})` : '')], ['CNIC', a.cnic], ['Mobile / Email', `${a.mobile} / ${a.email}`],
    ['Expected workers', String(a.expected_workers ?? '-')], ['Directorate', `${a.directorate} (code ${a.directorate_code})`],
    [a.employer_no ? 'Employer No.' : 'Employer No. on approval', a.employer_no || a.employer_no_on_approval],
  ];
  return (
    <div className="kv grid-cols-[150px_1fr] max-w-none mt-3 mx-0 mb-0">
      {rows.map(([label, value]) => [
        <div key={label + 'l'}>{label}</div>,
        <div key={label + 'v'} className="whitespace-pre-line">
          {value}
        </div>,
      ])}
    </div>
  );
}

/** The files the applicant uploaded, each with a View button (shown in the document viewer). */
function ApplicationDocuments({ application: a, selecting, flags, onToggle, onNote }: {
  application: ApplicationDetail;
  selecting: boolean;
  flags: Record<string, string>;
  onToggle: (docType: string) => void;
  onNote: (docType: string, note: string) => void;
}) {
  const dispatch = useAppDispatch();
  const view = (documentId: number, name: string) => void dispatch(openDocument({ path: adminDocumentUrl(a.id, documentId), name }));
  return (
    <>
      <h3 className="text-[15px] mt-4 mx-0 mb-2 text-[#10331d]">Uploaded documents ({a.documents.length})</h3>
      {a.documents.length === 0 ? (
        <p className="text-ink-muted text-[13px]">No documents were uploaded with this application.</p>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full border-collapse" id="rv-docs">
            <thead>
              <tr className="bg-essi-mint">
                <th className={CELL}>Document</th>
                <th className={CELL}>File</th>
                <th className={CELL}>Size</th>
                <th className={CELL}>Uploaded</th>
                <th className={CELL}></th>
                {selecting ? <th className={CELL}>Upload again?</th> : null}
              </tr>
            </thead>
            <tbody>
              {a.documents.map((d) => (
                <tr key={d.doc_type}>
                  <td className={CELL}>
                    {d.label}
                    {d.required ? <span className="text-danger"> *</span> : null}
                    {d.reupload_required ? (
                      <div className="text-[12px] text-danger">Asked to upload again{d.reupload_note ? ': ' + d.reupload_note : ''}</div>
                    ) : null}
                  </td>
                  <td className={CELL + ' wrap-anywhere'}>{d.file_name || '-'}</td>
                  <td className={CELL + ' whitespace-nowrap'}>{d.size ? formatFileSize(d.size) : '-'}</td>
                  <td className={CELL + ' whitespace-nowrap'}>{d.uploaded_at ? formatDateTime(d.uploaded_at) : '-'}</td>
                  <td className={CELL}>
                    {d.has_file && d.id !== null ? (
                      <button type="button" className="btn ghost min-h-[34px] py-0 px-3 text-[13px]" onClick={() => view(d.id!, `${d.label} – ${d.file_name}`)}>
                        View
                      </button>
                    ) : (
                      <span className="text-ink-muted">No file</span>
                    )}
                  </td>
                  {selecting ? (
                    <td className={CELL}>
                      {d.has_file ? (
                        <>
                          <label className="flex items-center gap-1.5 cursor-pointer">
                            <input type="checkbox" checked={d.doc_type in flags} onChange={() => onToggle(d.doc_type)} />
                            Upload again
                          </label>
                          {d.doc_type in flags ? (
                            <input
                              className="inp mt-1.5 text-[13px]"
                              placeholder="What is wrong? (shown to the company)"
                              maxLength={300}
                              value={flags[d.doc_type]}
                              onChange={(e) => onNote(d.doc_type, e.target.value)}
                            />
                          ) : null}
                        </>
                      ) : null}
                    </td>
                  ) : null}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </>
  );
}
