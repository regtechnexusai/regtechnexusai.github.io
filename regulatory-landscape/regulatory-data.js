(function(){
"use strict";
var BASE="/regulatory-landscape/data/";
var ALLOWED=["in_force","final_not_yet_effective","consultation","discussion_paper"];
function node(tag,cls,text){var el=document.createElement(tag);if(cls)el.className=cls;if(text!==undefined)el.textContent=text;return el;}
function addCell(row,value){var td=node("td");td.textContent=value||"—";row.appendChild(td);return td;}
function load(){
var meta=document.getElementById("uae-contract-meta");
var body=document.getElementById("uae-source-table-body");
var filter=document.getElementById("uae-source-filter");
var count=document.getElementById("uae-source-count");
if(!meta||!body||!filter)return;
Promise.all(["manifest.v1.json","sources.v1.json"].map(function(name){
return fetch(BASE+name,{cache:"no-cache",credentials:"same-origin"}).then(function(r){if(!r.ok)throw new Error("Unable to load "+name+" ("+r.status+")");return r.json();});
})).then(function(items){
var manifest=items[0],register=items[1];
if(manifest.schema_version!=="1.0.0"||register.schema_version!==manifest.schema_version||register.dataset_version!==manifest.dataset_version)throw new Error("Regulatory data schema or version mismatch.");
if(!Array.isArray(register.sources))throw new Error("Source register is invalid.");
var ids=new Set();
register.sources.forEach(function(s){if(!s.source_id||ids.has(s.source_id)||!ALLOWED.includes(s.status))throw new Error("Duplicate source ID or invalid legal status.");ids.add(s.source_id);});
window.RegulatoryLandscapeData={manifest:manifest,sources:register.sources};
meta.textContent="Dataset "+manifest.dataset_version+" · Schema "+manifest.schema_version+" · Last verified "+manifest.last_verified+" · Read-only public source snapshot";
function render(){
var selected=filter.value;
var rows=register.sources.filter(function(s){return selected==="ALL"||s.jurisdiction===selected;});
body.replaceChildren();
rows.forEach(function(s){
var tr=node("tr");
var idCell=addCell(tr,s.source_id);
idCell.id="source-"+s.source_id;
addCell(tr,s.jurisdiction+" · "+s.authority);
addCell(tr,s.document_title);
var status=node("td");
var badge=node("span","rnx-status rnx-status--"+s.status,manifest.status_taxonomy[s.status].label);
status.appendChild(badge);tr.appendChild(status);
addCell(tr,["Published: "+(s.publication_date||"not stated"),"Effective: "+(s.effective_date||"not separately stated"),s.consultation_deadline?"Response deadline: "+s.consultation_deadline:""].filter(Boolean).join(" · "));
addCell(tr,(s.provision_refs||[]).join("; "));
var linkCell=node("td");var a=node("a","", "Open primary source ↗");a.href=s.source_url;a.target="_blank";a.rel="noopener noreferrer";linkCell.appendChild(a);tr.appendChild(linkCell);
body.appendChild(tr);
});
if(count)count.textContent=rows.length+" source records";
}
filter.addEventListener("change",render);
render();
}).catch(function(error){
meta.textContent="Regulatory source register unavailable: "+error.message+" — do not rely on cached or incomplete data.";
body.replaceChildren();
var tr=node("tr");var td=node("td");td.colSpan=7;td.textContent="The source register could not be validated. Please verify the primary sources directly.";tr.appendChild(td);body.appendChild(tr);
if(count)count.textContent="Validation unavailable";
});
}
if(document.readyState==="loading")document.addEventListener("DOMContentLoaded",load,{once:true});else load();
})();