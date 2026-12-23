/**
 * Tempo theme — login inline validation (assets/tempo-login.js)
 * Loaded by sections/main-customer-login.liquid only.
 * The OTP request/verify flow itself stays in plugin-account.js;
 * this only replaces native browser bubbles with in-page errors
 * (forms carry novalidate) and wires the "send a new code" resend.
 */
(function () {
  function showError(input, message) {
    var slot = input && input.id ? document.getElementById(input.id + 'Error') : null;
    if (slot) {
      slot.textContent = message || '';
      slot.classList.toggle('hidden', !message);
    }
    if (input) {
      if (message) input.setAttribute('aria-invalid', 'true');
      else input.removeAttribute('aria-invalid');
    }
    return !message;
  }

  function validIdentifier(value) {
    var v = String(value || '').trim();
    if (!v) return 'Please enter your email or phone number.';
    if (v.indexOf('@') !== -1) {
      return /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(v)
        ? ''
        : 'Please enter a valid email address.';
    }
    var digits = v.replace(/[^\d]/g, '');
    return digits.length >= 9 && digits.length <= 15
      ? ''
      : 'Please enter a valid phone number.';
  }

  function validCode(value) {
    var v = String(value || '').trim();
    if (!v) return 'Please enter the verification code.';
    return /^\d{4,8}$/.test(v) ? '' : 'The code is 4 to 8 digits.';
  }

  function init(root) {
    root.querySelectorAll('customer-login').forEach(function (el) {
      if (el._tempoLoginBound) return;
      el._tempoLoginBound = true;
      var reqForm = el.querySelector('[data-otp-request-form]');
      var verForm = el.querySelector('[data-otp-verify-form]');
      var idInput = el.querySelector('#LoginIdentifier');
      var codeInput = el.querySelector('#LoginOtpCode');

      // Capture phase: block invalid submits before plugin-account
      // sees them; valid submits fall through to the plugin.
      if (reqForm && idInput) {
        reqForm.addEventListener('submit', function (e) {
          if (!showError(idInput, validIdentifier(idInput.value))) {
            e.preventDefault();
            e.stopPropagation();
            idInput.focus();
          }
        }, true);
        idInput.addEventListener('input', function () { showError(idInput, ''); });
      }
      if (verForm && codeInput) {
        verForm.addEventListener('submit', function (e) {
          if (!showError(codeInput, validCode(codeInput.value))) {
            e.preventDefault();
            e.stopPropagation();
            codeInput.focus();
          }
        }, true);
        codeInput.addEventListener('input', function () { showError(codeInput, ''); });
      }

      var resend = el.querySelector('.tempo-login__resend');
      if (resend && reqForm && verForm && idInput) {
        resend.addEventListener('click', function () {
          var hidden = verForm.querySelector('input[name="identifier"]');
          if (hidden && hidden.value) idInput.value = hidden.value;
          resend.disabled = true;
          reqForm.requestSubmit
            ? reqForm.requestSubmit()
            : reqForm.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
          window.setTimeout(function () { resend.disabled = false; }, 30000);
        });
      }
    });
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', function () { init(document); });
  } else {
    init(document);
  }
})();
