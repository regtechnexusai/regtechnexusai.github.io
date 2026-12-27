(() => {
  'use strict';
  const root = document.getElementById('icms-obligation-register');
  if (!root) return;

  const AUTH_ORIGIN = 'https://auth-staging.regtechnexusai.com';
  const STORAGE_KEY = 'rtnai.icms.obligation-register.v1';
  const BACKUP_KEY = STORAGE_KEY + '.pre-server-sync';
  const seed = [
    {id:'icms-001',ref:'BRPD-2 Circular No. 03/2026',title:'Restructure organisation to the ICMS model',authority:'Bangladesh Bank · BRPD-2',issued:'2026-07-21',due:'2026-12-31',owner:'Head of Compliance',status:'In progress',priority:'High',evidence:'Draft organogram + HoIA/HoC charters',notes:'Three Lines of Defense; HoIA reporting and committee arrangements require verification against the official circular.'},
    {id:'icms-002',ref:'ICMS Guideline · Chapter 5',title:'Maintain the regulatory obligation inventory',authority:'Bangladesh Bank · ICMS',issued:'2026-07-21',due:'2027-01-31',owner:'Head of Compliance',status:'In progress',priority:'High',evidence:'This register',notes:'Maintain domestic and cross-border obligations with documented regulatory change management.'},
    {id:'icms-003',ref:'ICMS Guideline · Chapter 6',title:'Annual ICMS Health Report — production and approval',authority:'Bangladesh Bank · ICMS',issued:'2026-07-21',due:'2027-03-31',owner:'MIS & Monitoring',status:'Open',priority:'Medium',evidence:'',notes:'Confirm internal preparation, review, validation, approval and submission sequence against the official guideline.'},
    {id:'icms-004',ref:'ICMS Guideline · Chapter 6',title:'Monthly DCFCL and risk returns',authority:'Bangladesh Bank · ICMS',issued:'2026-07-21',due:'2026-12-05',owner:'Branch operations',status:'Evidence pending',priority:'Medium',evidence:'November checklist outstanding',notes:'Confirm the applicable return components and submission date from the official guideline and bank procedures.'},
    {id:'icms-005',ref:'ICMS Guideline · Chapter 7',title:'Shariah annual audit report',authority:'Bangladesh Bank · ICMS',issued:'2026-07-21',due:'2027-03-31',owner:'Shariah Audit',status:'Open',priority:'Medium',evidence:'',notes:'Applicable only to relevant Islamic banking operations; verify the reporting timeline and recipients.'},
    {id:'icms-006',ref:'ICMS Guideline · Chapter 4',title:'Risk-Based Audit Plan approval',authority:'Bangladesh Bank · ICMS',issued:'2026-07-21',due:'2027-09-30',owner:'Head of Internal Audit',status:'Open',priority:'Low',evidence:'',notes:'Confirm the planning and approval timetable against the official guideline.'}
  ];
  const clone = value => JSON.parse(JSON.stringify(value));
  const state = root.querySelector('[data-save-state]');
  const access = root.querySelector('[data-access-state]');
  const actions = root.querySelector('[data-register-actions]');
  const tableWrap = root.querySelector('.register-table-wrap');
  const table = root.querySelector('tbody');
  let records = [];
  let csrfToken = '';
  let unlocked = false;

  function message(text) {
    state.textContent = text;
  }
  function lock(text) {
    unlocked = false;
    actions.hidden = true;
    tableWrap.hidden = true;
    access.textContent = text;
    message('The ICMS Pro workspace is locked until server-side authorization succeeds.');
  }
  async function request(path, options = {}) {
    const response = await fetch(AUTH_ORIGIN + path, {
      credentials: 'include',
      cache: 'no-store',
      ...options,
      headers: { 'Accept': 'application/json', ...(options.headers || {}) }
    });
    let data = {};
    try { data = await response.json(); } catch {}
    if (!response.ok) {
      const error = new Error(data.error || 'The workspace request failed (' + response.status + ').');
      error.status = response.status;
      throw error;
    }
    return data;
  }
  async function getCsrf() {
    const data = await request('/api/csrf');
    if (!data.csrf_token) throw new Error('The session security token was not returned.');
    csrfToken = data.csrf_token;
    return csrfToken;
  }
  async function putRecord(record) {
    if (!csrfToken) await getCsrf();
    return request('/api/icms/workspace/obligations/' + encodeURIComponent(record.id), {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json', 'X-CSRF-Token': csrfToken },
      body: JSON.stringify(record)
    });
  }
  async function deleteRecord(id) {
    if (!csrfToken) await getCsrf();
    return request('/api/icms/workspace/obligations/' + encodeURIComponent(id), {
      method: 'DELETE',
      headers: { 'X-CSRF-Token': csrfToken }
    });
  }
  const cell = (value, label) => {
    const td = document.createElement('td');
    td.dataset.label = label;
    td.textContent = String(value ?? '');
    return td;
  };
  async function persist(index) {
    const record = records[index];
    message('Saving to the secure ICMS Pro workspace…');
    try {
      await putRecord(record);
      try { localStorage.setItem(STORAGE_KEY, JSON.stringify(records)); } catch {}
      message('Saved to your authenticated ICMS Pro workspace.');
    } catch (error) {
      message('Save failed: ' + error.message + ' Your last browser recovery backup has been retained.');
      throw error;
    }
  }
  function render() {
    table.replaceChildren();
    records.forEach((record, index) => {
      const tr = document.createElement('tr');
      tr.append(cell(record.ref, 'Reference'));
      tr.append(cell(record.title, 'Obligation / action'));
      tr.append(cell(record.owner, 'Owner'));
      tr.append(cell(record.due, 'Due date'));

      const statusTd = document.createElement('td');
      statusTd.dataset.label = 'Status';
      const select = document.createElement('select');
      select.setAttribute('aria-label', 'Status for ' + record.id);
      ['Open','In progress','Evidence pending','Under review','Closed','Overdue'].forEach(status => {
        const option = document.createElement('option');
        option.value = status;
        option.textContent = status;
        option.selected = record.status === status;
        select.append(option);
      });
      select.addEventListener('change', async () => {
        const previous = clone(records[index]);
        records[index].status = select.value;
        try { await persist(index); } catch { records[index] = previous; render(); }
      });
      statusTd.append(select);
      tr.append(statusTd);

      const evidenceTd = document.createElement('td');
      evidenceTd.dataset.label = 'Evidence / notes';
      const textarea = document.createElement('textarea');
      textarea.rows = 2;
      textarea.value = [record.evidence, record.notes].filter(Boolean).join('\n');
      textarea.setAttribute('aria-label', 'Evidence and notes for ' + record.id);
      textarea.addEventListener('change', async () => {
        const previous = clone(records[index]);
        const lines = textarea.value.split('\n');
        records[index].evidence = lines.shift() || '';
        records[index].notes = lines.join('\n');
        try { await persist(index); } catch { records[index] = previous; render(); }
      });
      evidenceTd.append(textarea);
      tr.append(evidenceTd);
      table.append(tr);
    });
    root.querySelector('[data-count]').textContent = records.length + ' records';
  }

  root.querySelector('[data-export]').addEventListener('click', () => {
    const cols = ['id','ref','title','authority','issued','due','owner','status','priority','evidence','notes'];
    const csv = [cols.join(','), ...records.map(record =>
      cols.map(key => '"' + String(record[key] ?? '').replace(/"/g, '""') + '"').join(',')
    )].join('\r\n');
    const url = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8' }));
    const anchor = document.createElement('a');
    anchor.href = url;
    anchor.download = 'icms-obligation-register.csv';
    anchor.click();
    URL.revokeObjectURL(url);
  });

  root.querySelector('[data-reset]').addEventListener('click', async () => {
    if (!confirm('Restore the original illustrative records? This will replace all records in your ICMS Pro workspace. Export a backup first if needed.')) return;
    const previous = clone(records);
    message('Restoring the sample register…');
    try {
      for (const record of previous) await deleteRecord(record.id);
      for (const record of seed) await putRecord(record);
      const result = await request('/api/icms/workspace/obligations');
      records = result.records || [];
      render();
      try { localStorage.setItem(STORAGE_KEY, JSON.stringify(records)); } catch {}
      message('Sample records restored in your secure ICMS Pro workspace.');
    } catch (error) {
      message('Restore was incomplete: ' + error.message + ' Reload the page to reconcile the server records.');
    }
  });

  root.querySelector('[data-add]').addEventListener('click', async () => {
    const id = 'icms-user-' + (crypto.randomUUID ? crypto.randomUUID() : Date.now());
    const record = { id, ref: 'User-added reference', title: 'New obligation or action — complete and verify',
      authority: 'User supplied', issued: '', due: '', owner: 'Unassigned', status: 'Open',
      priority: 'Medium', evidence: '', notes: 'Verify the source and applicability before reliance.' };
    records.push(record);
    render();
    try { await persist(records.length - 1); }
    catch { records.pop(); render(); }
  });

  async function initialise() {
    lock('Checking customer authentication and ICMS Pro subscription…');
    try {
      const me = await request('/api/me');
      if (me.authenticated !== true) {
        lock('Sign in to access the ICMS Pro workspace. Use the Log in control above, then return to this page.');
        return;
      }
      const entitlement = await request('/api/entitlements?product_key=icms_pro');
      if (entitlement.active !== true || entitlement.product_key !== 'icms_pro') {
        lock('An active ICMS Pro subscription is required. The public ICMS calculator remains available; see the Pro subscription page for access information.');
        return;
      }
      const remote = await request('/api/icms/workspace/obligations');
      const local = (() => {
        try {
          const value = JSON.parse(localStorage.getItem(STORAGE_KEY) || 'null');
          return Array.isArray(value) ? value : null;
        } catch { return null; }
      })();

      if ((remote.records || []).length === 0) {
        records = local && local.length ? local : clone(seed);
        if (local && local.length) {
          try { localStorage.setItem(BACKUP_KEY, JSON.stringify(local)); } catch {}
        }
        for (const record of records) await putRecord(record);
        const migrated = await request('/api/icms/workspace/obligations');
        records = migrated.records || [];
      } else {
        records = remote.records;
        if (local && local.length) {
          try { localStorage.setItem(BACKUP_KEY, JSON.stringify(local)); } catch {}
        }
      }
      unlocked = true;
      access.textContent = 'Authenticated ICMS Pro workspace · customer-owned records · server-side entitlement checked on every operation.';
      actions.hidden = false;
      tableWrap.hidden = false;
      render();
      message('Connected to your secure ICMS Pro workspace. Browser-local data is retained as a recovery backup.');
    } catch (error) {
      lock('Workspace access is unavailable or could not be verified. Access is denied until authentication, entitlement and dedicated workspace storage are all available. ' + error.message);
    }
  }
  initialise();
})();