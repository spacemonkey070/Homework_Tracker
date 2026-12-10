// Run: node services/billing.test.js — Stripe webhook signature check
const crypto = require('crypto');
const assert = require('assert');
const { verifyStripeSignature } = require('./billing.js');

const secret = 'whsec_test123';
const body = Buffer.from('{"type":"checkout.session.completed"}');
const t = 1765300000;
const sign = (b, s = secret, time = t) => crypto.createHmac('sha256', s).update(time + '.' + b.toString()).digest('hex');

assert.strictEqual(verifyStripeSignature(body, `t=${t},v1=${sign(body)}`, secret, t), true);
assert.strictEqual(verifyStripeSignature(body, `t=${t},v1=deadbeef,v1=${sign(body)}`, secret, t), true); // during key rotation
assert.strictEqual(verifyStripeSignature(Buffer.from(body + ' '), `t=${t},v1=${sign(body)}`, secret, t), false); // body changed
assert.strictEqual(verifyStripeSignature(body, `t=${t},v1=${sign(body, 'whsec_other')}`, secret, t), false); // wrong secret
assert.strictEqual(verifyStripeSignature(body, `t=${t},v1=${sign(body)}`, secret, t + 301), false); // replayed later
assert.strictEqual(verifyStripeSignature(body, '', secret, t), false);
assert.strictEqual(verifyStripeSignature(body, `t=${t},v1=${sign(body)}`, '', t), false); // secret not configured
console.log('ok');
