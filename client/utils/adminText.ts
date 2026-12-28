/*
FILE:      client/utils/adminText.ts
AUTHOR:    M Alhassoun
WHAT:      English and Arabic texts for the admin check (read-only banner, Authorize, first-use notice, the two 403 codes, 503).
WHY:       non-admins and not-yet-authorized accounts must see a plain reason, not "HTTP 403".
USAGE:     t('readOnly'); adminErrorText(error) returns a text for a known error body, else null; isArabic() for dir.
DEPENDS:   none (language from the browser; monday passes the user's language to the iframe)
*/
const TEXTS = {
  readOnly: ['Only account admins can change kwtSMS settings.', 'فقط مشرفو الحساب يمكنهم تغيير إعدادات kwtSMS.'],
  authorizeBanner: [
    'An account admin must authorize kwtSMS once, so the app can confirm who is an admin.',
    'يجب أن يفوّض مشرف الحساب kwtSMS مرة واحدة ليتمكن التطبيق من التحقق من المشرفين.',
  ],
  authorize: ['Authorize', 'تفويض'],
  askAdmin: ['Ask your account admin to authorize kwtSMS.', 'اطلب من مشرف حسابك تفويض kwtSMS.'],
  connectTitle: ['Connect your kwtSMS account to send SMS', 'سجل الدخول إلى حساب kwtSMS لإرسال الرسائل'],
  connectText: [
    'An account admin opens the kwtSMS workspace view and logs in with the API username and API password.',
    'يفتح مشرف الحساب صفحة kwtSMS في مساحة العمل ويسجل الدخول باسم المستخدم وكلمة السر لبوابة الإرسال.',
  ],
  guide: ['How to use kwtSMS in monday.com', 'طريقة استخدام kwtSMS في monday.com'],
  welcomeTitle: ['Welcome to kwtSMS', 'مرحباً بك في kwtSMS'],
  welcomeText: [
    'Send SMS from your monday.com boards, to one item or to many, and see the result of each message.',
    'أرسل رسائل SMS من لوحات monday.com، لعنصر واحد أو لعدة عناصر، وتابع نتيجة كل رسالة.',
  ],
  needTitle: ['What you need', 'ما تحتاجه'],
  needAccount: ['A kwtSMS account with API access.', 'حساب kwtSMS مع تفعيل بوابة الإرسال (API).'],
  needPhone: ['A phone column on your board.', 'عمود هاتف في اللوحة.'],
  needCredits: [
    'Credits in your kwtSMS account. A test message uses credits too; delete it from the Queue and they come back.',
    'رصيد في حساب kwtSMS. الرسالة التجريبية تستخدم من الرصيد أيضاً؛ احذفها من طابور الإرسال فتعود النقاط.',
  ],
  step1Title: ['1. Log in', '1. سجل الدخول'],
  step1Text: [
    'An account admin opens the kwtSMS workspace view and logs in with the API username and API password.',
    'يفتح مشرف الحساب صفحة kwtSMS في مساحة العمل ويسجل الدخول باسم المستخدم وكلمة السر لبوابة الإرسال.',
  ],
  step2Title: ['2. Send an SMS', '2. أرسل رسالة SMS'],
  step2Text: [
    'Open an item, choose the phone number, write the message and press Send SMS.',
    'افتح عنصراً، واختر رقم الهاتف، واكتب الرسالة، ثم اضغط Send SMS.',
  ],
  step3Title: ['3. See the result', '3. تابع النتيجة'],
  step3Text: [
    'The history of the item shows each message and its status.',
    'يعرض سجل العنصر كل رسالة وحالتها.',
  ],
  start: ['Start', 'ابدأ'],
  notConnected: ['No kwtSMS account is connected yet.', 'لم يتم تسجيل الدخول إلى حساب kwtSMS بعد.'],
  checkAgain: ['Check again', 'تحقق مرة أخرى'],
  'admin-required': ['Only account admins can do this.', 'هذا الإجراء لمشرفي الحساب فقط.'],
  'monday-authorize-required': ['An account admin must authorize kwtSMS first.', 'يجب أن يفوّض مشرف الحساب kwtSMS أولاً.'],
  'admin-check-unavailable': ['Could not check your permissions. Try again in a moment.', 'تعذر التحقق من صلاحياتك. حاول مرة أخرى بعد قليل.'],
} as const;
export type TextKey = keyof typeof TEXTS;

export function isArabic(): boolean {
  return typeof navigator !== 'undefined' && /^ar/i.test(navigator.language || '');
}
export function t(k: TextKey): string {
  return TEXTS[k][isArabic() ? 1 : 0];
}

/** Plain text for an ApiError that carries one of the admin-check codes, else null. */
export function adminErrorText(e: unknown): string | null {
  const m = (e as { serverMessage?: string } | null)?.serverMessage;
  if (!m) return null;
  for (const k of ['admin-required', 'monday-authorize-required', 'admin-check-unavailable'] as const) {
    if (m.includes(`"${k}"`)) return t(k);
  }
  return null;
}
