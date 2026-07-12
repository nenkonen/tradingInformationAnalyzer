(() => {
  let modalRoot;

  function ensureModalRoot() {
    if (modalRoot) return modalRoot;
    modalRoot = document.createElement('div');
    modalRoot.className = 'modal-overlay';
    modalRoot.hidden = true;
    modalRoot.innerHTML = `
      <div class="modal-box" role="dialog" aria-modal="true">
        <h3 class="modal-title"></h3>
        <div class="modal-body"></div>
        <p class="modal-error" hidden></p>
        <div class="modal-actions">
          <button type="button" class="text-button modal-cancel">Cancel</button>
          <button type="button" class="nav-button modal-ok">OK</button>
        </div>
      </div>
    `;
    document.body.appendChild(modalRoot);
    return modalRoot;
  }

  function buildField(field) {
    const wrap = document.createElement('label');
    wrap.className = 'modal-field';

    const labelSpan = document.createElement('span');
    labelSpan.textContent = field.label;
    wrap.appendChild(labelSpan);

    let input;
    if (field.type === 'select') {
      input = document.createElement('select');
      (field.options || []).forEach((opt) => {
        const optionEl = document.createElement('option');
        optionEl.value = opt;
        optionEl.textContent = opt;
        input.appendChild(optionEl);
      });
    } else {
      input = document.createElement('input');
      input.type = field.type || 'text';
      if (field.step != null) input.step = field.step;
      if (field.min != null) input.min = field.min;
    }
    input.name = field.name;
    wrap.appendChild(input);

    return { wrap, input };
  }

  window.openFormModal = function openFormModal({ title, fields, okLabel = 'OK' }) {
    const root = ensureModalRoot();
    const titleEl = root.querySelector('.modal-title');
    const bodyEl = root.querySelector('.modal-body');
    const errorEl = root.querySelector('.modal-error');
    const okBtn = root.querySelector('.modal-ok');
    const cancelBtn = root.querySelector('.modal-cancel');

    titleEl.textContent = title;
    bodyEl.innerHTML = '';
    errorEl.hidden = true;
    okBtn.textContent = okLabel;
    cancelBtn.textContent = 'Cancel';

    const inputs = {};
    fields.forEach((field) => {
      const { wrap, input } = buildField(field);
      bodyEl.appendChild(wrap);
      inputs[field.name] = input;
    });

    root.hidden = false;
    document.body.classList.add('modal-open');
    inputs[fields[0].name].focus();

    return new Promise((resolve) => {
      function cleanup() {
        root.hidden = true;
        document.body.classList.remove('modal-open');
        okBtn.removeEventListener('click', onOk);
        cancelBtn.removeEventListener('click', onCancel);
        root.removeEventListener('click', onOverlayClick);
        document.removeEventListener('keydown', onKeydown);
      }

      function onOk() {
        const values = {};
        let valid = true;
        fields.forEach((field) => {
          const raw = inputs[field.name].value;
          if (field.type === 'number') {
            const num = Number(raw);
            if (raw === '' || !Number.isFinite(num)) valid = false;
            values[field.name] = num;
          } else {
            values[field.name] = raw;
          }
        });
        if (!valid) {
          errorEl.textContent = 'Please enter a valid value.';
          errorEl.hidden = false;
          return;
        }
        cleanup();
        resolve(values);
      }

      function onCancel() {
        cleanup();
        resolve(null);
      }

      function onOverlayClick(e) {
        if (e.target === root) onCancel();
      }

      function onKeydown(e) {
        if (e.key === 'Escape') {
          onCancel();
        } else if (e.key === 'Enter' && e.target.tagName !== 'SELECT') {
          e.preventDefault();
          onOk();
        }
      }

      okBtn.addEventListener('click', onOk);
      cancelBtn.addEventListener('click', onCancel);
      root.addEventListener('click', onOverlayClick);
      document.addEventListener('keydown', onKeydown);
    });
  };

  window.openInfoModal = function openInfoModal({ title, rows, seeChartLabel = 'See Chart', closeLabel = 'Close' }) {
    const root = ensureModalRoot();
    const titleEl = root.querySelector('.modal-title');
    const bodyEl = root.querySelector('.modal-body');
    const errorEl = root.querySelector('.modal-error');
    const okBtn = root.querySelector('.modal-ok');
    const cancelBtn = root.querySelector('.modal-cancel');

    titleEl.textContent = title;
    bodyEl.innerHTML = '';
    errorEl.hidden = true;
    okBtn.textContent = seeChartLabel;
    cancelBtn.textContent = closeLabel;

    rows.forEach(({ label, value, className }) => {
      const rowEl = document.createElement('div');
      rowEl.className = 'modal-info-row';

      const labelEl = document.createElement('span');
      labelEl.className = 'modal-info-label';
      labelEl.textContent = label;
      rowEl.appendChild(labelEl);

      const valueEl = document.createElement('span');
      valueEl.className = 'modal-info-value' + (className ? ' ' + className : '');
      valueEl.textContent = value ?? '';
      rowEl.appendChild(valueEl);

      bodyEl.appendChild(rowEl);
    });

    root.hidden = false;
    document.body.classList.add('modal-open');

    return new Promise((resolve) => {
      function cleanup() {
        root.hidden = true;
        document.body.classList.remove('modal-open');
        okBtn.removeEventListener('click', onSeeChart);
        cancelBtn.removeEventListener('click', onClose);
        root.removeEventListener('click', onOverlayClick);
        document.removeEventListener('keydown', onKeydown);
      }

      function onSeeChart() {
        cleanup();
        resolve('chart');
      }

      function onClose() {
        cleanup();
        resolve(null);
      }

      function onOverlayClick(e) {
        if (e.target === root) onClose();
      }

      function onKeydown(e) {
        if (e.key === 'Escape') {
          onClose();
        } else if (e.key === 'Enter') {
          e.preventDefault();
          onSeeChart();
        }
      }

      okBtn.addEventListener('click', onSeeChart);
      cancelBtn.addEventListener('click', onClose);
      root.addEventListener('click', onOverlayClick);
      document.addEventListener('keydown', onKeydown);
    });
  };
})();
