import { useEffect, useRef, useState } from 'react';
import { Navigate, useLocation, useNavigate } from 'react-router-dom';
import { ROUTES } from '@/app/routes';
import { PortalFooter } from '@/components/layout/PortalFooter';
import { PortalHeader } from '@/components/layout/PortalHeader';
import { PortalPage } from '@/components/layout/PortalPage';
import { Alert } from '@/components/ui/Alert';
import { errorMessage } from '@/services/api/errors';
import type { CorrectionFields, CorrectionOpen } from '@/services/api/types';
import {
  saveLastApplication, useCorrectionCodesMutation, useCorrectionOpenMutation, useCorrectionSubmitMutation, useCorrectionVerifyMutation,
  useUploadDocumentMutation,
} from '../registrationApi';

const FIELD_ROWS: [keyof CorrectionFields, string, string][] = [
  ['employer_name', 'Company name', 'text'], ['business_address', 'Business address', 'text'], ['secp_no', 'SECP certificate no.', 'text'],
  ['ntn', 'NTN', 'text'], ['srb_no', 'SRB registration no.', 'text'], ['gps', 'GPS location', 'text'],
  ['contact_person', 'Contact person', 'text'], ['designation', 'Designation', 'text'], ['contact_mobile', 'Contact mobile', 'text'],
  ['contact_email', 'Contact e-mail', 'email'], ['office_phone', 'Office phone (optional)', 'text'], ['expected_workers', 'Expected number of workers', 'number'],
  ['operations_started', 'Date operations started', 'date'],
];

/** The officer sent the application back: the company proves who it is, fixes only what was asked, and resubmits the SAME application. */
export function CorrectionPage() {
  const location = useLocation();
  const navigate = useNavigate();
  const given = location.state as { appNo?: string; cnic?: string } | null;
  const [codesMsg, setCodesMsg] = useState('');
  const [mobileCode, setMobileCode] = useState('');
  const [emailCode, setEmailCode] = useState('');
  const [token, setToken] = useState('');
  const [data, setData] = useState<CorrectionOpen | null>(null);
  const [fields, setFields] = useState<CorrectionFields | null>(null);
  /** document type -> uploaded file */
  const [uploads, setUploads] = useState<Record<string, { fileId: string; name: string }>>({});
  const [uploading, setUploading] = useState('');
  const [error, setError] = useState('');
  const [done, setDone] = useState(false);
  const [sendCodes, sending] = useCorrectionCodesMutation();
  const [verify, verifying] = useCorrectionVerifyMutation();
  const [open] = useCorrectionOpenMutation();
  const [submit, submitting] = useCorrectionSubmitMutation();
  const [upload] = useUploadDocumentMutation();
  const asked = useRef(false);

  const auth = { app_no: given?.appNo ?? '', cnic: given?.cnic ?? '' };

  const requestCodes = async () => {
    setError('');
    try {
      setCodesMsg((await sendCodes(auth).unwrap()).message);
    } catch (e) {
      setError(errorMessage(e));
    }
  };

  useEffect(() => {
    document.title = 'Correct your application | SESSI Sindh';
    if (given?.appNo && !asked.current) {
      asked.current = true;
      void requestCodes();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  if (!given?.appNo || !given.cnic) return <Navigate to={ROUTES.login} replace />;

  const verifyCodes = async () => {
    if (!/^\d{6}$/.test(mobileCode.trim()) || !/^\d{6}$/.test(emailCode.trim())) return setError('Enter the 6-digit code from the SMS and the one from the e-mail.');
    setError('');
    try {
      const { contact_token } = await verify({ ...auth, mobile_code: mobileCode.trim(), email_code: emailCode.trim() }).unwrap();
      const opened = await open({ ...auth, contact_token }).unwrap();
      setToken(contact_token);
      setData(opened);
      setFields(opened.fields);
    } catch (e) {
      setError(errorMessage(e));
    }
  };

  const pick = async (docType: string, file: File | undefined) => {
    if (!file) return;
    setError('');
    setUploading(docType);
    try {
      const res = await upload({ contactToken: token, docType, file }).unwrap();
      setUploads((u) => ({ ...u, [docType]: { fileId: res.file_id, name: res.file_name } }));
    } catch (e) {
      setError(`${file.name}: ${errorMessage(e)}`);
    } finally {
      setUploading('');
    }
  };

  const send = async () => {
    if (!data || !fields) return;
    const missing = data.documents.filter((d) => d.reupload_required && !uploads[d.doc_type]).map((d) => d.label);
    if (missing.length) return setError('Please upload again: ' + missing.join(', ') + '.');
    setError('');
    try {
      await submit({
        ...auth, contact_token: token, fields: { ...fields, office_phone: fields.office_phone || null, expected_workers: Number(fields.expected_workers) },
        documents: Object.fromEntries(Object.entries(uploads).map(([k, v]) => [k, v.fileId])),
      }).unwrap();
      saveLastApplication({ app_no: auth.app_no, cnic: auth.cnic });
      setDone(true);
    } catch (e) {
      setError(errorMessage(e));
    }
  };

  return (
    <PortalPage label="Correct your application">
      <PortalHeader subtitle="Employer Registration Portal" />
      <div className="wrap">
        <div className="card max-w-[900px] mx-auto">
          <h1 className="text-[22px]">Correct your application {auth.app_no}</h1>
          <Alert kind="error" message={error} />

          {done ? (
            <>
              <p className="sub">Thank you. Your corrections were sent and the application is back under review. It keeps the same Application No. ({auth.app_no}).</p>
              <button className="btn" onClick={() => navigate(ROUTES.applicationSubmitted)}>
                See my application status
              </button>
            </>
          ) : !data || !fields ? (
            <>
              <p className="sub">{codesMsg || (sending.isLoading ? 'Sending codes…' : 'We send a one-time code to the mobile number and e-mail registered on this application.')}</p>
              <div className="f">
                <label htmlFor="cr-m">Code from the SMS</label>
                <input className="inp" id="cr-m" inputMode="numeric" maxLength={6} value={mobileCode} onChange={(e) => setMobileCode(e.target.value)} />
              </div>
              <div className="f">
                <label htmlFor="cr-e">Code from the e-mail</label>
                <input className="inp" id="cr-e" inputMode="numeric" maxLength={6} value={emailCode} onChange={(e) => setEmailCode(e.target.value)} />
              </div>
              <div className="row">
                <button className="btn ghost" disabled={sending.isLoading} onClick={() => void requestCodes()}>
                  Send new codes
                </button>
                <button className="btn" disabled={verifying.isLoading} onClick={() => void verifyCodes()}>
                  {verifying.isLoading ? 'Checking…' : 'Continue'}
                </button>
              </div>
            </>
          ) : (
            <>
              <div className="mb-4 p-3.5 border border-solid border-[#e6cf8a] rounded-[10px] bg-[#fff8e1]" id="cr-reason">
                <b>What ESSI asked you to correct</b> (correction {data.correction.round} of {data.correction.max_rounds})
                <div className="whitespace-pre-line mt-1">{data.correction.reason}</div>
              </div>

              <h3 className="text-[16px] mt-3 mb-2">Details</h3>
              <div className="grid gap-3 md:grid-cols-2">
                {FIELD_ROWS.map(([key, label, type]) => (
                  <div className="f" key={key}>
                    <label htmlFor={'cr-' + key}>{label}</label>
                    <input
                      className="inp"
                      id={'cr-' + key}
                      type={type}
                      min={type === 'number' ? 1 : undefined}
                      value={String(fields[key] ?? '')}
                      onChange={(e) => setFields({ ...fields, [key]: e.target.value } as CorrectionFields)}
                    />
                  </div>
                ))}
              </div>

              <h3 className="text-[16px] mt-4 mb-2">Documents</h3>
              <p className="text-[13px] text-ink-muted">Only the documents marked in red must be uploaded again. The others are kept as they are.</p>
              <div className="grid gap-2">
                {data.documents.map((d) => {
                  const up = uploads[d.doc_type];
                  return (
                    <div key={d.doc_type} className="flex flex-wrap items-center gap-3 p-2.5 rounded-lg border border-solid" style={{ borderColor: d.reupload_required ? '#e0a4a4' : '#cfe4d5', background: d.reupload_required ? '#fdf4f4' : '#f7faf8' }}>
                      <div className="flex-1 min-w-[200px]">
                        <b>{d.label}</b>
                        {d.required ? <span className="text-danger"> *</span> : null}
                        <div className="text-[12px]" style={{ color: d.reupload_required ? '#b00020' : '#067a35' }}>
                          {up ? '✓ New file: ' + up.name : d.reupload_required ? 'Upload again' + (d.reupload_note ? ': ' + d.reupload_note : '') : '✓ Kept (' + (d.file_name ?? 'on file') + ')'}
                        </div>
                      </div>
                      <label className="btn ghost min-h-[36px] py-0 px-3 text-[13px] cursor-pointer">
                        {uploading === d.doc_type ? 'Uploading…' : up ? 'Replace' : d.reupload_required ? 'Choose file' : 'Replace (optional)'}
                        <input type="file" accept=".pdf,.jpg,.jpeg,.png" className="hidden" disabled={!!uploading} onChange={(e) => void pick(d.doc_type, e.target.files?.[0])} />
                      </label>
                    </div>
                  );
                })}
              </div>

              <div className="row justify-end mt-5">
                <button className="btn" disabled={submitting.isLoading || !!uploading} onClick={() => void send()}>
                  {submitting.isLoading ? 'Sending…' : 'Send corrections'}
                </button>
              </div>
            </>
          )}
        </div>
      </div>
      <PortalFooter />
    </PortalPage>
  );
}
