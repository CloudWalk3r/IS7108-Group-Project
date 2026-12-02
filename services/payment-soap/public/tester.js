/**
 * Sends hand-written SOAP envelopes straight to the gateway, so the raw
 * XML request and response (including SOAP Faults) can be inspected.
 */
const NS = 'http://quickbite.lk/payment';
const HEADER = `  <soap:Header>
    <tns:AuthHeader>
      <tns:merchantId>QUICKBITE-001</tns:merchantId>
      <tns:apiKey>qb-merchant-key-2026</tns:apiKey>
    </tns:AuthHeader>
  </soap:Header>`;

const today = new Date().toISOString().slice(0, 10);
const nextYear = new Date().getFullYear() + 2;

const TEMPLATES = {
  ProcessPayment: `<tns:ProcessPaymentRequest>
      <tns:orderId>TEST-${Date.now()}</tns:orderId>
      <tns:amount>1500.00</tns:amount>
      <tns:currency>LKR</tns:currency>
      <tns:cardHolderName>Demo Customer</tns:cardHolderName>
      <tns:cardNumber>4111111111111111</tns:cardNumber>
      <tns:expiryMonth>12</tns:expiryMonth>
      <tns:expiryYear>${nextYear}</tns:expiryYear>
      <tns:cvv>123</tns:cvv>
    </tns:ProcessPaymentRequest>`,
  GetPaymentStatus: `<tns:GetPaymentStatusRequest>
      <tns:transactionId>TXN-REPLACE-ME</tns:transactionId>
    </tns:GetPaymentStatusRequest>`,
  RefundPayment: `<tns:RefundPaymentRequest>
      <tns:transactionId>TXN-REPLACE-ME</tns:transactionId>
      <tns:reason>Customer cancelled</tns:reason>
    </tns:RefundPaymentRequest>`,
  GetSettlementReport: `<tns:GetSettlementReportRequest>
      <tns:date>${today}</tns:date>
      <tns:currency>LKR</tns:currency>
    </tns:GetSettlementReportRequest>`,
};

function envelope(body) {
  return `<?xml version="1.0" encoding="utf-8"?>
<soap:Envelope xmlns:soap="http://schemas.xmlsoap.org/soap/envelope/" xmlns:tns="${NS}">
${HEADER}
  <soap:Body>
    ${body}
  </soap:Body>
</soap:Envelope>`;
}

function prettyXml(xml) {
  let indent = 0;
  return xml
    .replace(/>\s*</g, '><')
    .replace(/></g, '>\n<')
    .split('\n')
    .map((line) => {
      if (/^<\//.test(line)) indent = Math.max(0, indent - 1);
      const out = '  '.repeat(indent) + line;
      if (/^<[^!?/][^>]*[^/]>$/.test(line) && !/<\/[^>]+>$/.test(line)) indent++;
      return out;
    })
    .join('\n');
}

const select = document.getElementById('operation');
const request = document.getElementById('request');
select.innerHTML = Object.keys(TEMPLATES).map((op) => `<option>${op}</option>`).join('');

function loadTemplate() {
  request.value = envelope(TEMPLATES[select.value]);
  document.getElementById('action').textContent = `SOAPAction: ${NS}/${select.value}`;
}

async function send() {
  const status = document.getElementById('status');
  const response = document.getElementById('response');
  status.textContent = 'Sending...';
  const started = performance.now();
  try {
    const res = await fetch('/soap/payment', {
      method: 'POST',
      headers: { 'Content-Type': 'text/xml; charset=utf-8', SOAPAction: `"${NS}/${select.value}"` },
      body: request.value,
    });
    const text = await res.text();
    const isFault = text.includes(':Fault>');
    status.innerHTML = `<span class="${res.ok ? 'ok' : 'err'}">HTTP ${res.status}</span> &middot; ${Math.round(performance.now() - started)} ms${isFault ? ' &middot; <span class="err">SOAP Fault</span>' : ''}`;
    response.textContent = prettyXml(text);
  } catch (err) {
    status.innerHTML = `<span class="err">Request failed: ${err.message}</span>`;
  }
}

select.addEventListener('change', loadTemplate);
document.getElementById('load').addEventListener('click', loadTemplate);
document.getElementById('send').addEventListener('click', send);
loadTemplate();
