    document.addEventListener('DOMContentLoaded', () => {
      // 1. Mobile Menu Toggle
      const mobileToggle = document.querySelector('.mobile-toggle');
      const mobileOverlay = document.querySelector('.mobile-menu-overlay');
      if (mobileToggle && mobileOverlay) {
        mobileToggle.addEventListener('click', () => {
          const isOpen = mobileToggle.classList.toggle('active');
          mobileOverlay.classList.toggle('open');
          mobileToggle.setAttribute('aria-expanded', isOpen);
          mobileOverlay.setAttribute('aria-hidden', !isOpen);
        });

        document.querySelectorAll('.mobile-nav-link').forEach(link => {
          link.addEventListener('click', () => {
            mobileToggle.classList.remove('active');
            mobileOverlay.classList.remove('open');
            mobileToggle.setAttribute('aria-expanded', 'false');
            mobileOverlay.setAttribute('aria-hidden', 'true');
          });
        });
      }

      // 2. Footer Back to top and Year
      const ftYr = document.getElementById('ft-yr');
      if (ftYr) ftYr.textContent = new Date().getFullYear();

      const topBtn = document.getElementById('ft-top');
      if (topBtn) {
        topBtn.addEventListener('click', () => {
          window.scrollTo({ top: 0, behavior: 'smooth' });
        });
      }

      // 3. Footer scroll reveal
      const footer = document.getElementById('sd-footer');
      if (footer) {
        if ('IntersectionObserver' in window) {
          new IntersectionObserver((entries, observer) => {
            if (entries[0].isIntersecting) {
              footer.classList.add('on');
              observer.disconnect();
            }
          }, { threshold: 0.1 }).observe(footer);
        } else {
          footer.classList.add('on');
        }
      }

      // 4. Contact Form & WhatsApp Logic
      const f = document.getElementById('ct-form');
      if (!f) return;
      const btn = document.getElementById('ct-btn');
      const bt = document.getElementById('ct-bt');
      const err = document.getElementById('ct-err');
      const card = document.getElementById('ct-card');
      const wa = document.getElementById('ct-wa');

      const ALLOWED_SERVICES = new Set([
        'Social Media Management',
        'Content Shoot & Editing',
        'Graphic Design',
        'Website Design & Development',
        'SEO',
        'Blogs',
        'Meta Ads',
        'Content Calendar & Tracking'
      ]);
      const SUBMIT_COOLDOWN_MS = 15000;
      let isSubmitting = false;
      let lastSubmitAt = 0;

      function cleanText(val, maxLen) {
        return String(val || '')
          .replace(/[\x00-\x08\x0B\x0C\x0E-\x1F\x7F]/g, '')
          .trim()
          .slice(0, maxLen);
      }

      function isValidPhone(phone) {
        if (!/^[+\d\s\-()]{7,20}$/.test(phone)) return false;
        const digits = phone.replace(/\D/g, '');
        return digits.length >= 7 && digits.length <= 15;
      }

      function isValidEmail(email) {
        return email.length <= 120 && /^[^\s@<>()[\]\\,;:'"]+@[^\s@<>()[\]\\,;:'"]+\.[^\s@<>()[\]\\,;:'"]{2,}$/.test(email);
      }

      function getSelectedServices() {
        return Array.from(document.querySelectorAll('#ct-services input:checked'))
          .map(function (i) { return i.value; })
          .filter(function (v) { return ALLOWED_SERVICES.has(v); })
          .join(', ');
      }

      if (wa) {
        wa.addEventListener('click', function () {
          err.textContent = '';
          const name = cleanText(f.name.value, 100);
          const phone = cleanText(f.phone.value, 20);
          const email = cleanText(f.email.value, 120);
          const business = cleanText(f.business.value, 120);
          const message = cleanText(f.message.value, 1500);

          if (name.length < 2 || !isValidPhone(phone)) {
            err.textContent = 'Please enter a valid name and phone number.';
            return;
          }
          if (email && !isValidEmail(email)) {
            err.textContent = 'Please enter a valid email address.';
            return;
          }

          const sv = getSelectedServices();
          const t = 'Hi Zyrox Media, I would like to enquire about your services.\n\n' +
            'Name: ' + name + '\nPhone: ' + phone +
            (email ? '\nEmail: ' + email : '') +
            (business ? '\nBusiness: ' + business : '') +
            (sv ? '\nServices: ' + sv : '') +
            (message ? '\nMessage: ' + message : '');

          window.open('https://wa.me/919455495623?text=' + encodeURIComponent(t), '_blank', 'noopener,noreferrer');
        });
      }

      f.addEventListener('submit', function (e) {
        e.preventDefault();
        if (isSubmitting) return;
        err.textContent = '';

        const now = Date.now();
        if (now - lastSubmitAt < SUBMIT_COOLDOWN_MS) {
          err.textContent = 'Please wait a few seconds before submitting again.';
          return;
        }

        const name = cleanText(f.name.value, 100);
        const phone = cleanText(f.phone.value, 20);
        const email = cleanText(f.email.value, 120);
        const business = cleanText(f.business.value, 120);
        const message = cleanText(f.message.value, 1500);

        if (name.length < 2 || !isValidPhone(phone)) {
          err.textContent = 'Please enter a valid name and phone number.';
          return;
        }
        if (email && !isValidEmail(email)) {
          err.textContent = 'Please enter a valid email address.';
          return;
        }
        if (f.botcheck && f.botcheck.checked) return;

        const sv = getSelectedServices();

        const data = {
          access_key: f.access_key.value,
          subject: 'New enquiry from Zyrox Media website',
          from_name: 'Zyrox Media Website',
          name: name,
          phone: phone,
          email: email || 'Not provided',
          business: business || 'Not provided',
          services: sv || 'Not selected',
          message: message || 'Not provided'
        };

        if (email) data.replyto = email;

        isSubmitting = true;
        lastSubmitAt = now;
        btn.disabled = true;
        bt.textContent = 'Sending...';

        const controller = typeof AbortController !== 'undefined' ? new AbortController() : null;
        const timeoutId = controller ? setTimeout(function () { controller.abort(); }, 12000) : null;

        fetch('https://api.web3forms.com/submit', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
          referrerPolicy: 'strict-origin-when-cross-origin',
          signal: controller ? controller.signal : undefined,
          body: JSON.stringify(data)
        })
          .then(function (r) {
            if (!r.ok) throw new Error('HTTP ' + r.status);
            return r.json();
          })
          .then(function (j) {
            if (j && j.success === true) {
              card.classList.add('sent');
              f.reset();
            } else {
              err.textContent = 'Something went wrong. Please try again or WhatsApp us.';
            }
          })
          .catch(function () {
            err.textContent = 'Network error. Please try again or WhatsApp us.';
          })
          .finally(function () {
            if (timeoutId) clearTimeout(timeoutId);
            isSubmitting = false;
            btn.disabled = false;
            bt.textContent = 'Send Message';
          });
      });
    });
