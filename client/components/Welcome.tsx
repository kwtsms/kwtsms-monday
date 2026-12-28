/*
FILE:      client/components/Welcome.tsx
AUTHOR:    M Alhassoun
WHAT:      Welcome page of the board view and the dashboard widget: what the app does, what you need, 3 steps with pictures.
WHY:       monday asks for a welcome page with first-use instructions before the main page of board views and widgets.
USAGE:     <Welcome><BoardView /></Welcome>. Shown only when no kwtSMS account is connected; after the login the user presses Start.
DEPENDS:   GET /api/settings (username is null when no account is connected), utils/adminText
*/
import React, { useCallback, useEffect, useState } from 'react';
import { api } from '../api/client';
import { t, isArabic } from '../utils/adminText';
import loginPic from '../assets/welcome-login.png';
import sendPic from '../assets/welcome-send.png';
import historyPic from '../assets/welcome-history.png';

export default function Welcome({ children }: { children: React.ReactElement }) {
  // null = not known yet, or the check failed: the view itself shows its own error
  const [connected, setConnected] = useState<boolean | null>(null);
  const [checked, setChecked] = useState(false);
  const [busy, setBusy] = useState(false);
  const [open, setOpen] = useState(false);

  const check = useCallback(async () => {
    setBusy(true);
    try {
      const s = await api<{ username: string | null }>('/api/settings');
      setConnected(s.username !== null);
      if (s.username === null) setOpen(true);
    } catch {
      setConnected(null);
    } finally {
      setChecked(true);
      setBusy(false);
    }
  }, []);
  useEffect(() => { void check(); }, [check]);

  if (!checked) return <div className="kwt-loading">Loading...</div>;
  if (connected === null || !open) return children;

  const ar = isArabic();
  const steps = [
    { pic: loginPic, title: t('step1Title'), text: t('step1Text') },
    { pic: sendPic, title: t('step2Title'), text: t('step2Text') },
    { pic: historyPic, title: t('step3Title'), text: t('step3Text') },
  ];
  return (
    <main className="kwt-welcome" dir={ar ? 'rtl' : undefined}>
      <h1>{t('welcomeTitle')}</h1>
      <p>{t('welcomeText')}</p>
      <h2>{t('needTitle')}</h2>
      <ul>
        <li>{t('needAccount')}</li>
        <li>{t('needPhone')}</li>
        <li>{t('needCredits')}</li>
      </ul>
      <ol className="kwt-welcome__steps">
        {steps.map((s) => (
          <li key={s.title} className="kwt-card">
            <h3>{s.title}</h3>
            <p>{s.text}</p>
            <img src={s.pic} alt={s.title} />
          </li>
        ))}
      </ol>
      {!connected && <p role="status">{t('notConnected')}</p>}
      <div className="kwt-welcome__actions">
        {connected ? (
          <button className="kwt-btn kwt-btn--primary" onClick={() => setOpen(false)}>{t('start')}</button>
        ) : (
          <button className="kwt-btn kwt-btn--primary" onClick={() => void check()} disabled={busy}>{t('checkAgain')}</button>
        )}
        <a href={`https://www.kwtsms.com/${ar ? 'ar/' : ''}monday-guide.html`} target="_blank" rel="noreferrer">{t('guide')}</a>
      </div>
    </main>
  );
}
