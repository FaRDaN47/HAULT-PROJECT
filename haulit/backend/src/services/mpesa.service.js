const axios = require('axios');
const env = require('../config/env');
const logger = require('../utils/logger');

let cachedToken = null;
let cachedTokenExpiresAt = 0;

/**
 * OAuth token via client-credentials grant. Daraja tokens are valid ~1hr;
 * cached in-memory and refreshed a minute early to avoid edge-of-expiry
 * 401s. Fine for a single-instance deployment — move to a shared cache
 * (Redis) if you ever run this behind a load balancer with >1 instance.
 */
async function getAccessToken() {
  if (cachedToken && Date.now() < cachedTokenExpiresAt) return cachedToken;

  const credentials = Buffer.from(`${env.mpesa.consumerKey}:${env.mpesa.consumerSecret}`).toString('base64');
  const { data } = await axios.get(`${env.mpesa.baseUrl}/oauth/v1/generate?grant_type=client_credentials`, {
    headers: { Authorization: `Basic ${credentials}` },
  });

  cachedToken = data.access_token;
  cachedTokenExpiresAt = Date.now() + (Number(data.expires_in) - 60) * 1000;
  return cachedToken;
}

function timestampNow() {
  return new Date()
    .toISOString()
    .replace(/[^0-9]/g, '')
    .slice(0, 14); // YYYYMMDDHHmmss
}

function buildPassword(timestamp) {
  return Buffer.from(`${env.mpesa.shortcode}${env.mpesa.passkey}${timestamp}`).toString('base64');
}

/** Normalizes 07XXXXXXXX / +2547XXXXXXXX / 2547XXXXXXXX to the 2547XXXXXXXX format Daraja requires. */
function normalizePhone(phone) {
  const digits = phone.replace(/\D/g, '');
  if (digits.startsWith('254')) return digits;
  if (digits.startsWith('0')) return `254${digits.slice(1)}`;
  if (digits.startsWith('7') || digits.startsWith('1')) return `254${digits}`;
  return digits;
}

/**
 * Initiates an STK push ("Lipa na M-Pesa Online") prompt on the customer's
 * phone. Returns Daraja's immediate acknowledgement — the actual payment
 * result arrives later, asynchronously, at the callback URL.
 */
async function initiateSTKPush({ phoneNumber, amount, accountReference, transactionDesc }) {
  const token = await getAccessToken();
  const timestamp = timestampNow();
  const password = buildPassword(timestamp);
  const phone = normalizePhone(phoneNumber);

  const { data } = await axios.post(
    `${env.mpesa.baseUrl}/mpesa/stkpush/v1/processrequest`,
    {
      BusinessShortCode: env.mpesa.shortcode,
      Password: password,
      Timestamp: timestamp,
      TransactionType: 'CustomerPayBillOnline',
      Amount: Math.ceil(amount), // Daraja expects a whole-number amount
      PartyA: phone,
      PartyB: env.mpesa.shortcode,
      PhoneNumber: phone,
      CallBackURL: env.mpesa.callbackUrl,
      AccountReference: accountReference,
      TransactionDesc: transactionDesc,
    },
    { headers: { Authorization: `Bearer ${token}` } }
  );

  logger.info('STK push initiated', { checkoutRequestId: data.CheckoutRequestID });
  return data; // { MerchantRequestID, CheckoutRequestID, ResponseCode, ResponseDescription, CustomerMessage }
}

/**
 * Parses a Daraja STK callback body into a flat shape the controller can
 * use directly. Handles both the success shape (CallbackMetadata present)
 * and the failure shape (ResultCode != 0, no metadata).
 */
function parseCallback(body) {
  const callback = body?.Body?.stkCallback;
  if (!callback) throw new Error('Malformed M-Pesa callback payload');

  const base = {
    merchantRequestId: callback.MerchantRequestID,
    checkoutRequestId: callback.CheckoutRequestID,
    resultCode: callback.ResultCode,
    resultDesc: callback.ResultDesc,
  };

  if (callback.ResultCode !== 0) return base;

  const items = callback.CallbackMetadata?.Item || [];
  const find = (name) => items.find((i) => i.Name === name)?.Value;

  return {
    ...base,
    amount: find('Amount'),
    mpesaReceipt: find('MpesaReceiptNumber'),
    transactionDate: find('TransactionDate'),
    phoneNumber: find('PhoneNumber'),
  };
}

module.exports = { initiateSTKPush, parseCallback, normalizePhone };
