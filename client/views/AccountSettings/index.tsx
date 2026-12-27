import React, { useCallback, useEffect, useState } from 'react';
import Connect from './Connect';
import GatewayDefaults from './GatewayDefaults';
import Templates from './Templates';
import Logs from './Logs';
import Notifications from './Notifications';
import Help from './Help';
// read-only screen for non-admins, Authorize banner when the account has no token. The server
// enforces; this only shows the state
import { api, contextIsAdmin } from '../../api/client';
import { t, isArabic } from '../../utils/adminText';

type Role = 'admin' | 'member' | 'unauthorized' | 'unknown';

function RoleBanner({ role, onCheck }: { role: Role; onCheck: () => void }) {
  const [admin, setAdmin] = useState(false);
  const [busy, setBusy] = useState(false);
  useEffect(() => { void contextIsAdmin().then(setAdmin); }, []);
  async function authorize() {
    setBusy(true);
    try {
      const r = await api<{ url: string }>('/api/settings/authorize-url', { method: 'POST' });
      window.open(r.url, '_blank', 'noopener');
    } finally {
      setBusy(false);
    }
  }
  const box = { padding: '10px 14px', marginBottom: 12, borderRadius: 8, border: '1px solid var(--c-border)', background: 'var(--c-notice-bg)', fontSize: 13 } as const;
  if (role === 'member') return <div style={box} role="status">{t('readOnly')}</div>;
  if (role !== 'unauthorized') return null;
  return (
    <div style={box} role="status">
      <div>{admin ? t('authorizeBanner') : t('askAdmin')}</div>
      <div style={{ display: 'flex', gap: 8, marginTop: 8 }}>
        {admin && (
          <button type="button" className="kwt-btn kwt-btn--primary kwt-btn--sm" onClick={authorize} disabled={busy}>
            {t('authorize')}
          </button>
        )}
        <button type="button" className="kwt-btn kwt-btn--ghost kwt-btn--sm" onClick={onCheck}>{t('checkAgain')}</button>
      </div>
    </div>
  );
}

export default function AccountSettings() {
  const [role, setRole] = useState<Role>('unknown');
  const [version, setVersion] = useState(0);
  const check = useCallback(() => {
    api<{ role: Role }>('/api/me/role').then((r) => setRole(r.role)).catch(() => setRole('unknown'));
  }, []);
  useEffect(check, [check]);
  const changed = useCallback(() => { setVersion((v) => v + 1); check(); }, [check]);
  const locked = role === 'member' || role === 'unauthorized';
  return (
    <div className="kwtsms-settings" dir={isArabic() ? 'rtl' : undefined}>
      <RoleBanner role={role} onCheck={check} />
      <nav className="kwtsms-anchors">
        <a href="#connect">Login</a>
        <a href="#defaults">Defaults</a>
        <a href="#templates">Templates</a>
        <a href="#logs">Logs</a>
        <a href="#notifications">Notifications</a>
        <a href="#help">Help</a>
      </nav>
      {/* fieldset disabled makes every input and button below read-only for non-admins */}
      <fieldset disabled={locked} style={{ border: 0, padding: 0, margin: 0, minWidth: 0 }}>
        <section id="connect"><Connect onChange={changed} /></section>
        <section id="defaults"><GatewayDefaults key={version} /></section>
        <section id="templates"><Templates /></section>
      </fieldset>
      <section id="logs"><Logs /></section>
      <fieldset disabled={locked} style={{ border: 0, padding: 0, margin: 0, minWidth: 0 }}>
        <section id="notifications"><Notifications /></section>
      </fieldset>
      <section id="help"><Help /></section>
    </div>
  );
}
