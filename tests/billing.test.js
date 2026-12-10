// Run: node tests/billing.test.js   (or npm test for all)
const crypto = require('crypto');
const assert = require('assert');
const { verifyStripeSignature } = require('../services/billing.js');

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

// School emails for the free semester
const { EDU_EMAIL, eduEmailKey, claimEduSemester } = require('../services/billing.js');
['jo@ltu.edu', 'Jo.Smith@Mail.School.EDU', 'a+b@x.y.edu'].forEach(e => assert.ok(EDU_EMAIL.test(e), e));
['jo@gmail.com', 'jo@edu.com', 'jo@school.edu.evil.com', 'jo@.edu', 'edu', 'jo@school.education'].forEach(e => assert.ok(!EDU_EMAIL.test(e), e));
assert.strictEqual(eduEmailKey('Jo.Smith+hw@Mail.School.edu'), eduEmailKey('jo.smith@mail.school.edu')); // same inbox, one claim
assert.notStrictEqual(eduEmailKey('jo@ltu.edu'), eduEmailKey('jo2@ltu.edu'));
assert.match(eduEmailKey('jo@ltu.edu'), /^[0-9a-f]{64}$/); // only a hash is stored

(async () => {
  const user = (email, emailConfirmed) => ({ user: { id: '00000000-0000-4000-8000-000000000000', email, emailConfirmed } });
  await assert.rejects(claimEduSemester(user('jo@gmail.com', true)), { status: 400 });
  await assert.rejects(claimEduSemester(user('jo@ltu.edu', false)), { status: 400 });
  console.log('billing tests passed');
})();
