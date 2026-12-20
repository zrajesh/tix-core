let scriptLoaded = false;

export function loadRazorpayScript() {
  if (scriptLoaded && window.Razorpay) return Promise.resolve();

  return new Promise((resolve, reject) => {
    if (document.querySelector('script[src*="razorpay"]')) {
      scriptLoaded = true;
      resolve();
      return;
    }
    const script = document.createElement('script');
    script.src = 'https://checkout.razorpay.com/v1/checkout.js';
    script.onload = () => {
      scriptLoaded = true;
      resolve();
    };
    script.onerror = () => reject(new Error('Failed to load Razorpay SDK'));
    document.body.appendChild(script);
  });
}

// Local development: payment-service runs PAYMENT_GATEWAY=mock and returns keyId "mock".
// Skip the Razorpay popup and send a payment signed the way the mock gateway expects.
// The key is not a secret: the mock gateway moves no money.
const MOCK_SIGNING_KEY = 'tix-core-mock-gateway';

async function completeMockPayment(orderId, onSuccess) {
  const paymentId = `pay_mock_${crypto.randomUUID().replace(/-/g, '').slice(0, 14)}`;
  const enc = new TextEncoder();
  const key = await crypto.subtle.importKey('raw', enc.encode(MOCK_SIGNING_KEY), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  const sig = await crypto.subtle.sign('HMAC', key, enc.encode(`${orderId}|${paymentId}`));
  const signature = Array.from(new Uint8Array(sig)).map((b) => b.toString(16).padStart(2, '0')).join('');
  onSuccess({ razorpay_order_id: orderId, razorpay_payment_id: paymentId, razorpay_signature: signature });
}

export function openRazorpayCheckout({ keyId, orderId, amount, currency, bookingDescription, user, onSuccess, onDismiss, onFailure }) {
  if (keyId === 'mock') {
    completeMockPayment(orderId, onSuccess);
    return null;
  }

  const options = {
    key: keyId,
    amount,
    currency: currency || 'INR',
    order_id: orderId,
    name: 'RailGoo',
    description: bookingDescription || 'Train Ticket Booking',
    prefill: {
      name: user ? `${user.firstName || ''} ${user.lastName || ''}`.trim() : '',
      email: user?.email || '',
    },
    theme: { color: '#1a237e' },
    handler: (response) => onSuccess(response),
    modal: { ondismiss: onDismiss },
  };

  const rzp = new window.Razorpay(options);
  rzp.on('payment.failed', onFailure);
  rzp.open();
  return rzp;
}
