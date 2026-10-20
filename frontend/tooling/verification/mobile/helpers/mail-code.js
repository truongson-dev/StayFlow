/* global LOCALE, MAIL_URL, http, output */
// Maestro JavaScript: read only a new message for this fixture actor; do not log codes.
output.loginCode = null;
if (!Array.isArray(output.mailBefore)) throw new Error('Capture mailbox before requesting OTP');
const response = http.get(MAIL_URL + '/api/v1/messages');
if (response.status !== 200) throw new Error('Mail sink unavailable');
const inbox = JSON.parse(response.body);
if (!Array.isArray(inbox.messages)) throw new Error('Invalid mail listing');
const candidates = inbox.messages.filter(function (message) {
  return (
    output.mailBefore.indexOf(message.ID) === -1 &&
    Array.isArray(message.To) &&
    message.To.some(function (recipient) {
      return recipient.Address === 'anh.dang@annhien.diid.vn';
    })
  );
});
if (candidates.length !== 1) throw new Error('Expected exactly one new staff OTP message');
const detail = http.get(MAIL_URL + '/api/v1/message/' + encodeURIComponent(candidates[0].ID));
if (detail.status !== 200) throw new Error('Mail detail unavailable');
const body = JSON.parse(detail.body).Text;
if (LOCALE !== 'vi') throw new Error('Unsupported OTP locale');
const match = typeof body === 'string' && body.match(/^Mã xác minh: ([0-9]{6})\r?$/m);
if (!match) throw new Error('OTP email does not match requested language and six-digit contract');
output.loginCode = match[1];
