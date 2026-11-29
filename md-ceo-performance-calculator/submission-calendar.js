(() => {
  'use strict';
  const root=document.getElementById('mdceo-submission-calendar'); if(!root)return;
  const STORAGE_KEY='rtnai.mdceo.submission-calendar.v1';
  const periodSelect=document.getElementById('period-select');
  const customStart=document.getElementById('custom-start');
  const customEnd=document.getElementById('custom-end');
  const startInput=root.querySelector('[data-start]'), endInput=root.querySelector('[data-end]'), dueOutput=root.querySelector('[data-due]');
  const ownerInput=root.querySelector('[data-owner]'), statusInput=root.querySelector('[data-status]'), evidenceInput=root.querySelector('[data-evidence]');
  const dateOnly=d=>new Date(d+'T00:00:00Z');
  const addDays=(date,days)=>{const d=dateOnly(date);d.setUTCDate(d.getUTCDate()+days);return d.toISOString().slice(0,10);};
  const saved=(()=>{try{return JSON.parse(localStorage.getItem(STORAGE_KEY)||'{}');}catch{return {};}})();
  function currentPeriod(){
    if(periodSelect.value==='custom')return {start:customStart.value,end:customEnd.value};
    const parts=periodSelect.value.split('/');return {start:parts[0],end:parts[1]};
  }
  function update(){
    const p=currentPeriod();startInput.value=p.start||'';endInput.value=p.end||'';
    const due=p.end?addDays(p.end,15):'';
    dueOutput.textContent=due||'Set a valid period end date';
    const key=(p.start||'')+'/'+(p.end||'');
    const state=saved[key]||{};
    ownerInput.value=state.owner||'';statusInput.value=state.status||'Not started';evidenceInput.value=state.evidence||'';
    root.dataset.periodKey=key;
  }
  function persist(){
    const key=root.dataset.periodKey||'';saved[key]={owner:ownerInput.value,status:statusInput.value,evidence:evidenceInput.value};
    try{localStorage.setItem(STORAGE_KEY,JSON.stringify(saved));root.querySelector('[data-save-state]').textContent='Saved in this browser';}
    catch{root.querySelector('[data-save-state]').textContent='Browser storage unavailable — copy your notes';}
  }
  [ownerInput,statusInput,evidenceInput].forEach(el=>el.addEventListener('change',persist));
  [periodSelect,customStart,customEnd].forEach(el=>el.addEventListener('change',update));
  root.querySelector('[data-copy]').addEventListener('click',async()=>{
    const p=currentPeriod(),due=p.end?addDays(p.end,15):'Not set';
    const summary=['MD/CEO KPI submission tracker','Period: '+(p.start||'—')+' to '+(p.end||'—'),'Indicative submission date (15 calendar days after period end): '+due,'Owner: '+(ownerInput.value||'Unassigned'),'Status: '+statusInput.value,'Evidence: '+(evidenceInput.value||'—'),'Basis: user-supplied working assumption; verify the applicable circular and official template.'].join('\n');
    try{await navigator.clipboard.writeText(summary);root.querySelector('[data-save-state]').textContent='Summary copied';}
    catch{root.querySelector('[data-save-state]').textContent='Copy unavailable — select and copy the fields manually';}
  });
  update();
})();