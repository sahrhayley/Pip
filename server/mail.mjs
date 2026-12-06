// Email credentials and the trusted application URL stay on the server.
export function recoveryOptions(env) {
  const key = env.RESEND_API_KEY,
    from = env.RESET_EMAIL_FROM,
    origin = env.PASSWORD_RESET_ORIGIN || env.APP_ORIGIN;
  if (!key || !from || !origin) return {};
  const url = new URL(origin);
  if (
    url.username ||
    url.password ||
    url.pathname !== '/' ||
    url.search ||
    url.hash ||
    !(
      url.protocol === 'https:' ||
      (url.protocol === 'http:' && ['localhost', '127.0.0.1', '[::1]'].includes(url.hostname))
    )
  )
    throw new Error(
      'PASSWORD_RESET_ORIGIN must be an HTTPS origin or localhost for local testing.',
    );
  return {
    resetOrigin: url.origin,
    sendResetEmail: async (to, link) => {
      const response = await fetch('https://api.resend.com/emails', {
        method: 'POST',
        headers: { Authorization: 'Bearer ' + key, 'Content-Type': 'application/json' },
        body: JSON.stringify({
          from,
          to: [to],
          subject: 'Reset your Pip password',
          text:
            'A password reset was requested for your Pip parent account.\n\nOpen this link to choose a new password (expires in 30 minutes):\n' +
            link +
            '\n\nIf you did not request this, ignore this email. Your password will not change unless the link is used.',
        }),
        signal: AbortSignal.timeout(10000),
      });
      if (!response.ok) throw new Error('Email provider rejected password reset');
    },
  };
}
