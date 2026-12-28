import React from 'react';
import { version } from '../../../package.json';

export default function Help() {
  return (
    <div>
      <h2>Help</h2>
      <ul className="kwt-help-list">
        <li>
          <b>How to use kwtSMS in monday.com</b><br />
          <a href="https://www.kwtsms.com/monday-guide.html" target="_blank" rel="noreferrer">www.kwtsms.com/monday-guide.html</a>
        </li>
        <li>
          <b>Sign up for a kwtSMS account</b><br />
          <a href="https://www.kwtsms.com/signup" target="_blank" rel="noreferrer">kwtsms.com/signup</a>
        </li>
        <li>
          <b>Sender ID registration</b><br />
          <a href="https://www.kwtsms.com/sender-id-help.html" target="_blank" rel="noreferrer">www.kwtsms.com/sender-id-help.html</a>
        </li>
        <li>
          <b>Support</b><br />
          <a href="https://www.kwtsms.com/support.html" target="_blank" rel="noreferrer">www.kwtsms.com/support.html</a>
        </li>
      </ul>
      <div style={{ marginTop: 'var(--s-5)', paddingTop: 'var(--s-3)', borderTop: '1px solid var(--c-border)', color: 'var(--c-ink-500)', fontSize: 12 }}>
        Version: {version}
      </div>
    </div>
  );
}
