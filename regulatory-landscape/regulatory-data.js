(function(){
"use strict";
var BASE="/regulatory-landscape/data/";
var ALLOWED=["in_force","final_not_yet_effective","consultation","discussion_paper"];
function node(tag,cls,text){var el=document.createElement(tag);if(cls)el.className=cls;if(text!==undefined)el.textContent=text;return el;}
function cell(row,value){var td=node("td");td.textContent=value||"—";row.appendChild(td);return td;}
function statusCell(row,status,manifest,verificationState){
var td=node("td"),meta=status===null?{label:manifest.verification_state_labels[verificationState]}:manifest.status_taxonomy[status];
if(!meta||!meta.label)throw new Error("Unknown legal/verification status: "+status);
td.appendChild(node("span","rnx-status "+(status===null?"rnx-status--unconfirmed":"rnx-status--"+status),meta.label));row.appendChild(td);return td;
}
function load(){
var meta=document.getElementById("uae-contract-meta");
var sourceBody=document.getElementById("uae-source-table-body");
var controlBody=document.getElementById("uae-control-table-body");
var sourceFilter=document.getElementById("uae-source-filter");
var sourceStatusFilter=document.getElementById("uae-source-status-filter");
var controlFilter=document.getElementById("uae-control-filter");
var controlStatusFilter=document.getElementById("uae-control-status-filter");
var sourceCount=document.getElementById("uae-source-count");
var controlCount=document.getElementById("uae-control-count");
if(!meta||!sourceBody||!controlBody||!sourceFilter||!sourceStatusFilter||!controlFilter||!controlStatusFilter)return;
Promise.all(["manifest.v1.json","sources.v1.json","controls.v1.json"].map(function(name){
return fetch(BASE+name,{method:"GET",cache:"no-cache",credentials:"omit"}).then(function(r){if(!r.ok)throw new Error("Unable to load "+name+" ("+r.status+")");return r.json();});
})).then(function(items){
var manifest=items[0],register=items[1],contract=items[2];
if(manifest.schema_version!=="1.0.0"||register.schema_version!==manifest.schema_version||contract.schema_version!==manifest.schema_version)throw new Error("Regulatory data schema mismatch.");
if(register.dataset_version!==manifest.dataset_version||contract.dataset_version!==manifest.dataset_version)throw new Error("Regulatory data version mismatch.");
if(!Array.isArray(register.sources)||!Array.isArray(contract.controls))throw new Error("Regulatory data collections are invalid.");
var sourceMap=new Map(),controlIds=new Set();
register.sources.forEach(function(s){if(!s.source_id||sourceMap.has(s.source_id)||!s.source_url||(s.status!==null&&!ALLOWED.includes(s.status))||(s.status===null&&!manifest.verification_state_labels[s.verification_state]))throw new Error("Duplicate source ID, missing URL or invalid legal/verification status.");sourceMap.set(s.source_id,s);});
contract.controls.forEach(function(c){
if(!c.control_id||controlIds.has(c.control_id)||!ALLOWED.includes(c.status))throw new Error("Duplicate control ID or invalid control status.");
controlIds.add(c.control_id);
var src=sourceMap.get(c.source_id);
if(!src||src.jurisdiction!==c.jurisdiction)throw new Error("Unresolved or cross-jurisdiction source reference: "+c.control_id);
if(!c.provision_ref||!c.requirement||c.human_review_required!==true)throw new Error("Incomplete control record: "+c.control_id);
if(c.status==="final_not_yet_effective"&&!c.effective_date)throw new Error("Future control missing effective date: "+c.control_id);
});
window.RegulatoryLandscapeData={manifest:manifest,sources:register.sources,controls:contract.controls};
meta.textContent="Dataset "+manifest.dataset_version+" · Schema "+manifest.schema_version+" · Last verified "+manifest.last_verified+" · Read-only public source and control snapshot";
function renderSources(){
var selected=sourceFilter.value,statusSelected=sourceStatusFilter.value;
var rows=register.sources.filter(function(s){
var jurisdictionMatch=selected==="ALL"||s.jurisdiction===selected;
var statusMatch=statusSelected==="ALL"||(statusSelected==="UNCONFIRMED"?s.status===null:s.status===statusSelected);
return jurisdictionMatch&&statusMatch;
});
sourceBody.replaceChildren();
rows.forEach(function(s){
var tr=node("tr");
var idCell=cell(tr,s.source_id);idCell.id="source-"+s.source_id;
cell(tr,s.jurisdiction+" · "+s.authority);
cell(tr,s.document_title);
statusCell(tr,s.status,manifest,s.verification_state);
cell(tr,["Published: "+(s.publication_date||"not stated"),"Effective: "+(s.effective_date||"not separately stated"),s.consultation_deadline?"Response deadline: "+s.consultation_deadline:""].filter(Boolean).join(" · "));
cell(tr,(s.provision_refs||[]).join("; "));
var td=node("td"),links=[{url:s.source_url,label:"Primary source"}];if(s.supporting_url)links.push({url:s.supporting_url,label:"Official supporting source"});(s.related_source_urls||[]).forEach(function(url){links.push({url:url,label:"Related official reference"});});var seenLinks=new Set();links.forEach(function(item){if(seenLinks.has(item.url))return;seenLinks.add(item.url);var a=node("a","",item.label+" ↗");a.href=item.url;a.target="_blank";a.rel="noopener noreferrer";a.style.display="block";td.appendChild(a);});tr.appendChild(td);
sourceBody.appendChild(tr);
});
if(sourceCount)sourceCount.textContent=rows.length+" source records";
}
function renderControls(){
var selected=controlFilter.value,statusSelected=controlStatusFilter.value;
var rows=contract.controls.filter(function(c){return (selected==="ALL"||c.jurisdiction===selected)&&(statusSelected==="ALL"||c.status===statusSelected);});
controlBody.replaceChildren();
rows.forEach(function(c){
var tr=node("tr"),src=sourceMap.get(c.source_id);
cell(tr,c.control_id);
cell(tr,c.jurisdiction);
cell(tr,c.requirement);
statusCell(tr,c.status,manifest);
cell(tr,c.effective_date||"In force; commencement date not separately stated");
var td=node("td"),a=node("a",""," "+c.source_id);a.href="#source-"+c.source_id;a.textContent=c.source_id;a.title=src.document_title;a.addEventListener("click",function(){if(sourceFilter.value!==c.jurisdiction){sourceFilter.value=c.jurisdiction;renderSources();}});td.appendChild(a);td.appendChild(document.createTextNode(" · "+c.provision_ref));tr.appendChild(td);
controlBody.appendChild(tr);
});
if(controlCount)controlCount.textContent=rows.length+" control records";
}
sourceFilter.addEventListener("change",renderSources);
sourceStatusFilter.addEventListener("change",renderSources);
controlFilter.addEventListener("change",renderControls);
controlStatusFilter.addEventListener("change",renderControls);
renderSources();renderControls();
}).catch(function(error){
meta.textContent="Regulatory source/control register unavailable: "+error.message+" — do not rely on incomplete data.";
sourceBody.replaceChildren();controlBody.replaceChildren();
var sr=node("tr"),st=node("td","", "The source register could not be validated. Verify primary sources directly.");st.colSpan=7;sr.appendChild(st);sourceBody.appendChild(sr);
var cr=node("tr"),ct=node("td","", "The control catalogue could not be validated. Do not use AlfiQ controls until the contract is repaired.");ct.colSpan=6;cr.appendChild(ct);controlBody.appendChild(cr);
if(sourceCount)sourceCount.textContent="Validation unavailable";if(controlCount)controlCount.textContent="Validation unavailable";
});
}
if(document.readyState==="loading")document.addEventListener("DOMContentLoaded",load,{once:true});else load();
})();