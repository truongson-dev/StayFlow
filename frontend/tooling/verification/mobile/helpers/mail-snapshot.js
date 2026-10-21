/* global MAIL_URL, http, output */
// Capture IDs before requesting an OTP. Never consume an old message after a retry.
const response = http.get(MAIL_URL + '/api/v1/messages');
if (response.status !== 200) throw new Error('Mail sink unavailable');
const inbox = JSON.parse(response.body);
if (!Array.isArray(inbox.messages)) throw new Error('Invalid mail listing');
output.mailBefore = inbox.messages.map(function (message) {
  return message.ID;
});
output.loginCode = null;
