/*
FILE:      client/components/ConnectNotice.tsx
AUTHOR:    M Alhassoun
WHAT:      First-use notice: tells the user that kwtSMS is not connected yet, what to do, and where the guide is.
WHY:       without an account the send views showed an empty form and the send failed with no clear next step.
USAGE:     <ConnectNotice /> at the top of a view. Renders nothing when an account is connected or the check fails.
DEPENDS:   GET /api/settings (username is null when no account is connected), utils/adminText
*/
import React, { useEffect, useState } from 'react';
import { api } from '../api/client';
import { t, isArabic } from '../utils/adminText';

export default function ConnectNotice() {
  const [show, setShow] = useState(false);
  useEffect(() => {
    api<{ username: string | null }>('/api/settings')
      .then((s) => setShow(s.username === null))
      .catch(() => setShow(false));
  }, []);
  if (!show) return null;
  const ar = isArabic();
  return (
    <div className="kwt-alert kwt-alert--warn" role="status" dir={ar ? 'rtl' : undefined}>
      <b>{t('connectTitle')}</b>
      <div>{t('connectText')}</div>
      <a href={`https://www.kwtsms.com/${ar ? 'ar/' : ''}monday-guide.html`} target="_blank" rel="noreferrer" style={{ color: 'inherit', textDecoration: 'underline' }}>{t('guide')}</a>
    </div>
  );
}
