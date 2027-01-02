(function(global){
"use strict";
var BASE="/regulatory-landscape/data/";
var ALLOWED=["in_force","final_not_yet_effective","consultation","discussion_paper"];
function get(name){return fetch(BASE+name,{method:"GET",cache:"no-cache",credentials:"omit"}).then(function(r){if(!r.ok)throw new Error("Regulatory snapshot request failed: "+name+" ("+r.status+")");return r.json();});}
function load(){
return Promise.all([get("manifest.v1.json"),get("sources.v1.json"),get("controls.v1.json")]).then(function(data){
var manifest=data[0],register=data[1],contract=data[2];
if(manifest.schema_version!=="1.0.0"||register.schema_version!==manifest.schema_version||contract.schema_version!==manifest.schema_version)throw new Error("Unsupported regulatory contract schema.");
if(register.dataset_version!==manifest.dataset_version||contract.dataset_version!==manifest.dataset_version)throw new Error("Regulatory contract dataset versions do not match.");
if(!Array.isArray(register.sources)||!Array.isArray(contract.controls))throw new Error("Regulatory contract collections are invalid.");
var sourceMap=new Map();
register.sources.forEach(function(s){if(!s.source_id||sourceMap.has(s.source_id)||(s.status!==null&&!ALLOWED.includes(s.status))||(s.status===null&&!manifest.verification_state_labels[s.verification_state]))throw new Error("Duplicate source ID or invalid source/verification status.");sourceMap.set(s.source_id,s);});
var seen=new Set(),refs=new Map();
contract.controls.forEach(function(c){
if(!c.control_id||seen.has(c.control_id)||!ALLOWED.includes(c.status))throw new Error("Duplicate control ID or invalid control status.");if(!c.provision_ref||!c.requirement||c.human_review_required!==true||!Array.isArray(c.keywords)||!c.keywords.length)throw new Error("Incomplete or non-reviewable control record: "+c.control_id);
seen.add(c.control_id);
var s=sourceMap.get(c.source_id);
var provisionSpecificFuture=s&&s.status===null&&s.verification_state==="commencement_unconfirmed"&&c.status==="final_not_yet_effective"&&!!c.effective_date;if(!s||s.jurisdiction!==c.jurisdiction||(!ALLOWED.includes(s.status)&&!provisionSpecificFuture))throw new Error("Unresolved, unconfirmed or cross-jurisdiction source reference: "+c.control_id);
if(c.status==="final_not_yet_effective"&&!c.effective_date)throw new Error("Future control has no confirmed effective date: "+c.control_id);
if(!refs.has(c.source_id))refs.set(c.source_id,{sourceId:s.source_id,instrument:s.document_title,provisions:[c.provision_ref],provision:c.provision_ref,sourceVersion:manifest.dataset_version,sourceUrl:s.source_url,status:s.status,sourceStatusLabel:s.status?manifest.status_taxonomy[s.status].label:manifest.verification_state_labels[s.verification_state],sourceVerificationState:s.verification_state||"verified",controlStatuses:[c.status],verificationStatus:s.verification_note});else{var existing=refs.get(c.source_id);if(existing.provisions.indexOf(c.provision_ref)===-1)existing.provisions.push(c.provision_ref);if(existing.controlStatuses.indexOf(c.status)===-1)existing.controlStatuses.push(c.status);existing.provision=existing.provisions.join("; ");}
});
var rules=contract.controls.filter(function(c){return c.status==="in_force"||c.status==="final_not_yet_effective";}).map(function(c){
var s=sourceMap.get(c.source_id);
return {ruleId:c.control_id,category:c.jurisdiction+" · "+c.legal_character,description:c.requirement,keywords:c.keywords||[],patterns:[],signal:"Regulatory review signal — "+c.control_id,reviewPrompt:c.review_prompt+" Legal status: "+c.status+". "+(c.effective_date?"Effective: "+c.effective_date+". ":"")+"Source ID: "+c.source_id+"; provision: "+c.provision_ref+".",severity:"Review",enabled:true,sourceId:c.source_id,provisionRef:c.provision_ref,legalStatus:c.status,statusLabel:manifest.status_taxonomy[c.status].label,sourceStatusLabel:s.status?manifest.status_taxonomy[s.status].label:manifest.verification_state_labels[s.verification_state],effectiveDate:c.effective_date||null};
});
if(!rules.length)throw new Error("No applicable controls were available in the regulatory snapshot.");
return {schemaVersion:"1.0",packId:"uae-regulatory-landscape",packName:"UAE Regulatory Landscape — DIFC / ADGM / VARA",packVersion:manifest.dataset_version,jurisdiction:"DIFC / ADGM / VARA",sourceReferences:Array.from(refs.values()),rules:rules,contractMeta:{schemaVersion:manifest.schema_version,datasetVersion:manifest.dataset_version,lastVerified:manifest.last_verified,consultationItemsExcluded:true}};
});
}
global.AlfiQRegulatoryContractLoader={load:load};
})(window);