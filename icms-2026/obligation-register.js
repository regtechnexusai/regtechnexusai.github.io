(() => {
  'use strict';
  const root = document.getElementById('icms-obligation-register');
  if (!root) return;
  const STORAGE_KEY = 'rtnai.icms.obligation-register.v1';
  const seed = [
    {id:'icms-001',ref:'BRPD-2 Circular No. 03/2026',title:'Restructure organisation to the ICMS model',authority:'Bangladesh Bank · BRPD-2',issued:'2026-07-21',due:'2026-12-31',owner:'Head of Compliance',status:'In progress',priority:'High',evidence:'Draft organogram + HoIA/HoC charters',notes:'Three Lines of Defense; HoIA reporting and committee arrangements require verification against the official circular.'},
    {id:'icms-002',ref:'ICMS Guideline · Chapter 5',title:'Maintain the regulatory obligation inventory',authority:'Bangladesh Bank · ICMS',issued:'2026-07-21',due:'2027-01-31',owner:'Head of Compliance',status:'In progress',priority:'High',evidence:'This register',notes:'Maintain domestic and cross-border obligations with documented regulatory change management.'},
    {id:'icms-003',ref:'ICMS Guideline · Chapter 6',title:'Annual ICMS Health Report — production and approval',authority:'Bangladesh Bank · ICMS',issued:'2026-07-21',due:'2027-03-31',owner:'MIS & Monitoring',status:'Open',priority:'Medium',evidence:'',notes:'Confirm internal preparation, review, validation, approval and submission sequence against the official guideline.'},
    {id:'icms-004',ref:'ICMS Guideline · Chapter 6',title:'Monthly DCFCL and risk returns',authority:'Bangladesh Bank · ICMS',issued:'2026-07-21',due:'2026-12-05',owner:'Branch operations',status:'Evidence pending',priority:'Medium',evidence:'November checklist outstanding',notes:'Confirm the applicable return components and submission date from the official guideline and bank procedures.'},
    {id:'icms-005',ref:'ICMS Guideline · Chapter 7',title:'Shariah annual audit report',authority:'Bangladesh Bank · ICMS',issued:'2026-07-21',due:'2027-03-31',owner:'Shariah Audit',status:'Open',priority:'Medium',evidence:'',notes:'Applicable only to relevant Islamic banking operations; verify the reporting timeline and recipients.'},
    {id:'icms-006',ref:'ICMS Guideline · Chapter 4',title:'Risk-Based Audit Plan approval',authority:'Bangladesh Bank · ICMS',issued:'2026-07-21',due:'2027-09-30',owner:'Head of Internal Audit',status:'Open',priority:'Low',evidence:'',notes:'Confirm the planning and approval timetable against the official guideline.'}
  ];
  const clone = value => JSON.parse(JSON.stringify(value));
  let records;
  try {
    const saved = JSON.parse(localStorage.getItem(STORAGE_KEY) || 'null');
    records = Array.isArray(saved) ? saved : clone(seed);
  } catch { records = clone(seed); }
  const table = root.querySelector('tbody');
  const esc = value => String(value ?? '');
  const save = () => { try { localStorage.setItem(STORAGE_KEY, JSON.stringify(records)); root.querySelector('[data-save-state]').textContent = 'Saved in this browser'; } catch { root.querySelector('[data-save-state]').textContent = 'Browser storage unavailable — export your register'; } };
  const cell = (value, label) => { const td=document.createElement('td'); td.dataset.label=label; td.textContent=esc(value); return td; };
  function render() {
    table.replaceChildren();
    records.forEach((record,index) => {
      const tr=document.createElement('tr');
      tr.append(cell(record.ref,'Reference'));
      tr.append(cell(record.title,'Obligation / action'));
      tr.append(cell(record.owner,'Owner'));
      tr.append(cell(record.due,'Due date'));
      const statusTd=document.createElement('td'); statusTd.dataset.label='Status';
      const select=document.createElement('select'); select.setAttribute('aria-label','Status for '+record.id);
      ['Open','In progress','Evidence pending','Under review','Closed','Overdue'].forEach(status=>{const option=document.createElement('option');option.value=status;option.textContent=status;option.selected=record.status===status;select.append(option);});
      select.addEventListener('change',()=>{records[index].status=select.value;save();}); statusTd.append(select); tr.append(statusTd);
      const evidenceTd=document.createElement('td'); evidenceTd.dataset.label='Evidence / notes';
      const textarea=document.createElement('textarea'); textarea.rows=2; textarea.value=[record.evidence,record.notes].filter(Boolean).join('\n'); textarea.setAttribute('aria-label','Evidence and notes for '+record.id);
      textarea.addEventListener('change',()=>{const lines=textarea.value.split('\n');records[index].evidence=lines.shift()||'';records[index].notes=lines.join('\n');save();}); evidenceTd.append(textarea);tr.append(evidenceTd);
      table.append(tr);
    });
    root.querySelector('[data-count]').textContent=records.length+' records';
  }
  root.querySelector('[data-export]').addEventListener('click',()=>{
    const cols=['id','ref','title','authority','issued','due','owner','status','priority','evidence','notes'];
    const csv=[cols.join(','),...records.map(r=>cols.map(k=>'"'+String(r[k]??'').replace(/"/g,'""')+'"').join(','))].join('\r\n');
    const url=URL.createObjectURL(new Blob([csv],{type:'text/csv;charset=utf-8'}));const a=document.createElement('a');a.href=url;a.download='icms-obligation-register.csv';a.click();URL.revokeObjectURL(url);
  });
  root.querySelector('[data-reset]').addEventListener('click',()=>{if(!confirm('Restore the original illustrative records? Your browser-local edits will be replaced.'))return;records=clone(seed);save();render();});
  root.querySelector('[data-add]').addEventListener('click',()=>{records.push({id:'icms-user-'+Date.now(),ref:'User-added reference',title:'New obligation or action — complete and verify',authority:'User supplied',issued:'',due:'',owner:'Unassigned',status:'Open',priority:'Medium',evidence:'',notes:'Verify the source and applicability before reliance.'});save();render();});
  render();
})();