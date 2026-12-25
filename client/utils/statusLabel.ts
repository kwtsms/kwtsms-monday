// The stored status 'Delivered' means that kwtSMS accepted the message; no delivery report is read, and a
// test message never reaches a phone. So the screens say Sent. The stored value stays the same.
export function statusLabel(status: string, testMode?: boolean): string {
  if (status !== 'Delivered') return status;
  return testMode ? 'Sent (test)' : 'Sent';
}
