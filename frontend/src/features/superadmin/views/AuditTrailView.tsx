/** Super admin: who did what and when (sign-ins, approvals, key changes ...). */
import { useState } from 'react';
import { Alert } from '@/components/ui/Alert';
import { useGetAuditTrailQuery } from '@/features/admin/adminApi';
import { errorMessage } from '@/services/api/errors';
import { formatDateTime } from '@/utils/format';
import { Empty, Panel, SearchBox, TABLE, TD, TH } from '@/features/admin/components/ui';

export function AuditTrailView() {
  const [q, setQ] = useState('');
  const { data, error, isFetching } = useGetAuditTrailQuery({ limit: 300 });
  const rows = (data ?? []).filter((r) => !q.trim() || `${r.actor} ${r.action} ${r.entity} ${r.entity_id}`.toLowerCase().includes(q.trim().toLowerCase()));
  return (
    <Panel title={`Audit trail (latest ${data?.length ?? 0})`}>
      <Alert kind="error" message={error ? errorMessage(error) : ''} />
      <div className="mb-4">
        <SearchBox value={q} onChange={setQ} placeholder="Search who, what or which record" />
      </div>
      {isFetching && !data ? <p className="text-ink-muted">Loading…</p> : null}
      {data && !rows.length ? <Empty>Nothing matches.</Empty> : null}
      {rows.length ? (
        <div className="overflow-x-auto">
          <table className={TABLE}>
            <thead>
              <tr>
                {['When', 'Who', 'What', 'Record', 'Details'].map((h) => (
                  <th key={h} className={TH}>
                    {h}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {rows.map((r, i) => (
                <tr key={i}>
                  <td className={TD + ' whitespace-nowrap'}>{formatDateTime(r.created_at)}</td>
                  <td className={TD + ' font-mono text-[13px]'}>{r.actor}</td>
                  <td className={TD}>{r.action}</td>
                  <td className={TD + ' text-[13px]'}>
                    {r.entity} {r.entity_id}
                  </td>
                  <td className={TD + ' text-[12px] text-ink-muted max-w-[320px] break-words'}>{r.details ? JSON.stringify(r.details) : ''}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : null}
    </Panel>
  );
}
