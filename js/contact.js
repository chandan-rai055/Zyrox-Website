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

      if (wa) {
        wa.addEventListener('click', function () {
          err.textContent = '';
          const name = f.name.value.trim();
          const phone = f.phone.value.trim();
          if (!name || !phone) {
            err.textContent = 'Please enter your name and phone number.';
            return;
          }
          const sv = [].map.call(document.querySelectorAll('#ct-services input:checked'), function (i) {
            return i.value;
          }).join(', ');

          const t = 'Hi Zyrox Media, I would like to enquire about your services.\n\n' +
            'Name: ' + name + '\nPhone: ' + phone +
            (f.email.value.trim() ? '\nEmail: ' + f.email.value.trim() : '') +
            (f.business.value.trim() ? '\nBusiness: ' + f.business.value.trim() : '') +
            (sv ? '\nServices: ' + sv : '') +
            (f.message.value.trim() ? '\nMessage: ' + f.message.value.trim() : '');

          window.open('https://wa.me/919455495623?text=' + encodeURIComponent(t), '_blank', 'noopener');
        });
      }

      f.addEventListener('submit', function (e) {
        e.preventDefault();
        err.textContent = '';
        const name = f.name.value.trim();
        const phone = f.phone.value.trim();
        const email = f.email.value.trim();

        if (!name || !phone) {
          err.textContent = 'Please enter your name and phone number.';
          return;
        }
        if (email && !/^\S+@\S+\.\S+$/.test(email)) {
          err.textContent = 'Please enter a valid email address.';
          return;
        }
        if (f.botcheck && f.botcheck.checked) return;

        const sv = [].map.call(document.querySelectorAll('#ct-services input:checked'), function (i) {
          return i.value;
        }).join(', ');

        const data = {
          access_key: f.access_key.value,
          subject: f.subject.value,
          from_name: f.from_name.value,
          name: name,
          phone: phone,
          email: email || 'Not provided',
          business: f.business.value.trim() || 'Not provided',
          services: sv || 'Not selected',
          message: f.message.value.trim() || 'Not provided'
        };

        if (email) data.replyto = email;

        btn.disabled = true;
        bt.textContent = 'Sending...';

        fetch('https://api.web3forms.com/submit', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
          body: JSON.stringify(data)
        })
          .then(function (r) { return r.json(); })
          .then(function (j) {
            if (j.success) {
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
            btn.disabled = false;
            bt.textContent = 'Send Message';
          });
      });
    });
