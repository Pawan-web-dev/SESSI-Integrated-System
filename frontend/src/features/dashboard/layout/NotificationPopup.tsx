/**
 * Pop-up for new notifications on the employer dashboard. Shows the newest unread notification (audit opened,
 * payment received, request decided …) at the top-right; "View" opens the inbox, the cross closes it.
 * The list is polled every minute by the dashboard, so a new notification appears without a reload.
 */
import { useState } from 'react';
import { useGetNotificationsQuery, useMarkNotificationReadMutation } from '../employerApi';
import type { ViewProps } from '@/types/view';

export function NotificationPopup({ v }: ViewProps) {
  const { data = [] } = useGetNotificationsQuery(undefined, { pollingInterval: 60000, refetchOnFocus: true });
  const [markRead] = useMarkNotificationReadMutation();
  const [dismissed, setDismissed] = useState<number[]>([]);
  const unread = data.filter((n) => !n.read_at);
  const latest = unread.find((n) => !dismissed.includes(n.id));
  if (!latest) return null;

  const close = () => setDismissed((d) => [...d, latest.id]);
  return (
    <div role="status" aria-live="polite" className="fixed top-20 right-4 z-[95] w-[min(360px,calc(100vw-32px))] rounded-xl border border-solid border-essi-line bg-white shadow-2xl border-l-4 border-l-essi-green p-4 text-[14px] text-ink">
      <div className="flex items-start gap-3">
        <div className="flex-1 min-w-0">
          <div className="font-bold text-essi-dark">{latest.subject}</div>
          <div className="mt-1 text-ink-soft [overflow-wrap:anywhere]">{latest.body.replace(/^ESSI Sindh:\s*/, '')}</div>
          <div className="mt-3 flex flex-wrap items-center gap-2">
            <button type="button" className="min-h-[36px] px-3.5 rounded-lg border-0 bg-essi-dark text-white font-semibold text-[13px] cursor-pointer"
              onClick={() => { markRead(latest.id); close(); v.goNotif(); }}>
              View
            </button>
            {unread.length > 1 ? <span className="text-[12px] text-ink-muted">+{unread.length - 1} more unread</span> : null}
          </div>
        </div>
        <button type="button" aria-label="Close notification" onClick={close} className="bg-transparent border-0 text-[20px] leading-none text-ink-muted cursor-pointer p-1">×</button>
      </div>
    </div>
  );
}
