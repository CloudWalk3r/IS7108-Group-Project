/**
 * Business rules of the simulated payment gateway.
 *
 * Test cards (any future expiry date, any 3-digit CVV):
 *   4111 1111 1111 1111  Visa        -> APPROVED
 *   5555 5555 5555 4444  Mastercard  -> APPROVED
 *   4000 0000 0000 0002  Visa        -> DECLINED (card declined by issuer)
 *   4000 0000 0000 9995  Visa        -> DECLINED (insufficient funds)
 * Any other number that passes the Luhn check is approved up to the card limit.
 */
const CARD_LIMIT = { LKR: 100000, USD: 500 };
const SUPPORTED_CURRENCIES = Object.keys(CARD_LIMIT);

const DECLINED_CARDS = {
  '4000000000000002': 'Card declined by issuer',
  '4000000000009995': 'Insufficient funds',
};

function digitsOnly(value) {
  return String(value || '').replace(/[\s-]/g, '');
}

/** Luhn (mod 10) checksum used by all major card networks. */
function passesLuhn(number) {
  let sum = 0;
  let double = false;
  for (let i = number.length - 1; i >= 0; i--) {
    let digit = Number(number[i]);
    if (double) {
      digit *= 2;
      if (digit > 9) digit -= 9;
    }
    sum += digit;
    double = !double;
  }
  return sum % 10 === 0;
}

function cardBrand(number) {
  if (/^4/.test(number)) return 'VISA';
  if (/^(5[1-5]|2[2-7])/.test(number)) return 'MASTERCARD';
  if (/^3[47]/.test(number)) return 'AMEX';
  return 'UNKNOWN';
}

function maskCard(number) {
  return `**** **** **** ${number.slice(-4)}`;
}

/** Returns { code, message } describing the first problem, or null when the request is well-formed. */
function validatePaymentRequest(args) {
  if (!args || typeof args !== 'object') return { code: 'INVALID_REQUEST', message: 'Request body is empty' };

  const required = ['orderId', 'amount', 'currency', 'cardHolderName', 'cardNumber', 'expiryMonth', 'expiryYear', 'cvv'];
  const missing = required.filter((field) => args[field] === undefined || args[field] === null || String(args[field]).trim() === '');
  if (missing.length) return { code: 'INVALID_REQUEST', message: `Missing field(s): ${missing.join(', ')}` };

  const amount = Number(args.amount);
  if (!Number.isFinite(amount) || amount <= 0) return { code: 'INVALID_AMOUNT', message: 'amount must be a positive number' };

  if (!SUPPORTED_CURRENCIES.includes(args.currency)) {
    return { code: 'UNSUPPORTED_CURRENCY', message: `currency must be one of ${SUPPORTED_CURRENCIES.join(', ')}` };
  }

  const card = digitsOnly(args.cardNumber);
  if (!/^\d{13,19}$/.test(card) || !passesLuhn(card)) return { code: 'INVALID_CARD', message: 'Card number is invalid' };

  if (!/^\d{3,4}$/.test(String(args.cvv))) return { code: 'INVALID_CVV', message: 'CVV must be 3 or 4 digits' };

  const month = Number(args.expiryMonth);
  const year = Number(args.expiryYear);
  if (!Number.isInteger(month) || month < 1 || month > 12 || !Number.isInteger(year)) {
    return { code: 'INVALID_EXPIRY', message: 'Expiry month/year is invalid' };
  }
  const now = new Date();
  const expired = year < now.getFullYear() || (year === now.getFullYear() && month < now.getMonth() + 1);
  if (expired) return { code: 'CARD_EXPIRED', message: 'Card has expired' };

  return null;
}

/** Decides whether a well-formed payment is approved. Declines are normal responses, not faults. */
function authorise(cardNumber, amount, currency) {
  if (DECLINED_CARDS[cardNumber]) return { approved: false, message: DECLINED_CARDS[cardNumber] };
  if (amount > CARD_LIMIT[currency]) return { approved: false, message: `Amount exceeds card limit of ${CARD_LIMIT[currency]} ${currency}` };
  return { approved: true, message: 'Payment approved' };
}

module.exports = { digitsOnly, passesLuhn, cardBrand, maskCard, validatePaymentRequest, authorise };
