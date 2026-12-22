const SITE = 'https://veltrixwallet.net';
const EMAIL = 'support@veltrixwallet.net';

function esc(value) {
  return String(value ?? '').replace(/[&<>"']/g,
    c => ({
      '&':'&amp;',
      '<':'&lt;',
      '>':'&gt;',
      '"':'&quot;',
      "'":'&#39;'
    })[c]);
}

export function emailTemplate({
  title, message, code, details = {}
}) {
  const rows = Object.entries(details).map(
    ([key,value]) => `
    <tr>
      <td style="padding:9px;color:#666">
        ${esc(key)}
      </td>
      <td style="padding:9px;color:#111;font-weight:bold;overflow-wrap:anywhere">
        ${esc(value)}
      </td>
    </tr>`
  ).join('');

  return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="UTF-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>${esc(title)}</title>
</head>
<body style="margin:0;background:#eeeeee;font-family:Arial,sans-serif;color:#222">
<table role="presentation" width="100%" cellspacing="0" cellpadding="0">
<tr><td align="center" style="padding:20px 8px">
<table role="presentation" width="100%" cellspacing="0" cellpadding="0"
style="max-width:600px;background:#fff;border-radius:12px;overflow:hidden">

<tr><td align="center"
style="background:#101010;padding:32px 15px;border-bottom:3px solid #d4af37">
<img src="${SITE}/veltrix-email-logo.png"
alt="VELTRIX WALLET"
width="100" height="100"
style="display:block;margin:0 auto 12px;border:0;">
<div style="font-size:25px;font-weight:bold;color:#d4af37;letter-spacing:2px">
VELTRIX WALLET
</div>
<p style="font-size:10px;color:#d4af37;letter-spacing:1px">
ASSET SECURITY, FINANCIAL FREEDOM.
</p>
</td></tr>

<tr><td style="padding:30px 24px">
<h2 style="font-size:23px;color:#111">
${esc(title)}
</h2>
<p>Dear Valued Customer,</p>
<p style="line-height:1.8">
${esc(message)}
</p>

${code ? `
<div style="text-align:center;background:#faf6e9;border:1px solid #d4af37;border-radius:10px;padding:24px;margin:20px 0">
<div style="font-size:12px;color:#666">
YOUR VERIFICATION CODE
</div>
<div style="font-size:36px;font-weight:bold;letter-spacing:8px;color:#111;padding:15px 0">
${esc(code)}
</div>
<div style="font-size:12px;color:#666">
Valid for 10 minutes.
</div>
</div>` : ''}

${rows ? `
<table width="100%" cellspacing="0"
style="background:#f5f5f5;border-radius:8px;font-size:13px">
${rows}
</table>` : ''}

<p style="text-align:center;margin:30px 0">
<a href="${SITE}"
style="display:inline-block;background:#d4af37;color:#111;text-decoration:none;font-weight:bold;padding:15px 28px;border-radius:7px">
Visit VELTRIX WALLET
</a>
</p>

<p style="font-size:12px;line-height:1.8;color:#555">
For your security, never share your password,
verification code, private key or recovery phrase.
Always verify that you are visiting veltrixwallet.net.
</p>

<p>Kind regards,<br>
<strong>VELTRIX WALLET Team</strong></p>
</td></tr>

<tr><td align="center"
style="background:#101010;padding:25px;color:#d4af37">
<strong>STAY CONNECTED</strong>
<p style="font-size:13px;line-height:2.2">
<a style="color:#d4af37" href="${SITE}">Website</a>
&nbsp; | &nbsp;
<a style="color:#d4af37" href="https://wa.me/12767399089">WhatsApp</a>
&nbsp; | &nbsp;
<a style="color:#d4af37" href="https://t.me/VeltrixWalletSupport">Telegram</a>
</p>
<a style="color:#d4af37;font-size:13px" href="mailto:${EMAIL}">
${EMAIL}
</a>
<p style="font-size:11px;color:#aaa">
Global Online Support | 24/7 Request Reception
</p>
</td></tr>

<tr><td style="padding:24px;background:#f7f7f7;color:#666;font-size:11px;line-height:1.8">
<strong>Risk Warning</strong><br>
Digital assets involve financial risk.
Prices may fluctuate and you may lose invested capital.
This communication does not constitute financial advice.
<br><br>
<strong>Security Notice</strong><br>
Be aware of phishing websites and fraudulent messages.
Use only our official website and verified support channels.
<p style="text-align:center">
&copy; ${new Date().getUTCFullYear()} VELTRIX WALLET.
All Rights Reserved.
</p>
</td></tr>

</table>
</td></tr>
</table>
</body>
</html>`;
}

export async function sendVeltrixEmail(env,email,data) {
  if (!email || !env.BREVO_API_KEY) {
    throw new Error('Email configuration unavailable');
  }

  const text = [
    'VELTRIX WALLET',
    data.title,
    data.message,
    data.code ? 'Verification code: '+data.code : '',
    data.code ? 'Valid for 10 minutes.' : '',
    ...Object.entries(data.details || {}).map(
      ([k,v]) => k+': '+v
    ),
    'Never share your password or verification code.',
    SITE,
    EMAIL
  ].filter(Boolean).join('\n\n');

  const response = await fetch(
    'https://api.brevo.com/v3/smtp/email',
    {
      method:'POST',
      headers:{
        'api-key':env.BREVO_API_KEY,
        'Content-Type':'application/json'
      },
      body:JSON.stringify({
        sender:{
          name:'VELTRIX WALLET',
          email:EMAIL
        },
        to:[{email}],
        subject:'VELTRIX WALLET | '+data.title,
        htmlContent:emailTemplate(data),
        textContent:text
      }),
      signal:AbortSignal.timeout(10000)
    }
  );

  if (!response.ok) {
    console.error('Email delivery HTTP:',response.status);
    throw new Error('Email delivery failed');
  }
}

export async function safeNotice(env,email,data) {
  try {
    await sendVeltrixEmail(env,email,data);
  } catch {
    console.error('VELTRIX notification delivery failed');
  }
}
