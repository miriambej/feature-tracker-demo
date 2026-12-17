import React, { useMemo, useState, useEffect } from 'react';
import './SprintReviewSummary.css';

export const SPRINT_REVIEW_MANUAL_KEY='feature-tracker-sprint-review-manual-v1';
const MANUAL_FIELDS=[
  ['onHold','On Hold'],['blocked','Blocked'],['notRequired','Not Required'],
  ['red','Red'],['amber','Amber'],['green','Green']
];
const safe=v=>String(v??'').replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;').replace(/'/g,'&apos;');
const normalized=v=>String(v??'').trim().toLowerCase().replace(/\s+/g,' ');
const categories=[
 ['requirement','Requirements'],
 ['build','Tech Feasibility and Build'],
 ['sit','SIT'],
 ['signoff','BA Sign off'],
 ['uat','Deployment and UAT'],
 ['support','Support'],
];
function stageCategory(input){
 const v=normalized(input);
 if(v.includes('support'))return 'support';
 if(v.includes('requirement'))return 'requirement';
 if(v.includes('tech feasibility')||v.includes('build')||v.includes('development'))return 'build';
 if(v.includes('sit'))return 'sit';
 if(v.includes('sign off')||v.includes('signoff'))return 'signoff';
 if(v.includes('deployment')||v.includes('deploy')||v.includes('uat')||v.includes('acceptance'))return 'uat';
 return null;
}
export function calculateSprintReviewSummary(rows,goalCount){
 const workspaces=new Set();
 const uniqueCategoryStages=new Set();
 for(const row of rows){
  const workspace=normalized(row.workspace);
  if(!workspace)continue;
  workspaces.add(workspace);
  const cat=stageCategory(row.stage);
  if(cat)uniqueCategoryStages.add(workspace+'||'+cat);
 }
 const stages=Object.fromEntries(categories.map(([key])=>[key,0]));
 for(const key of uniqueCategoryStages){
  const cat=key.split('||').at(-1);
  stages[cat]++;
 }
 return {inFlight:workspaces.size,goals:goalCount,stages};
}
function manualRead(){
 try{const saved=JSON.parse(localStorage.getItem(SPRINT_REVIEW_MANUAL_KEY)||'{}');return saved&&typeof saved==='object'&&!Array.isArray(saved)?saved:{}}catch{return {}}
}
const blankNumber=v=>v===''||v===undefined||v===null?'—':String(v);
function renderSvg({sprint,metrics,manual}){
 const W=300,left=214,right=W-left,start=0,step=27;
 const rows=[
  {label:'Total In-flight Features',value:metrics.inFlight},
  {label:'Goals',value:metrics.goals,bg:'#fff200',bold:true},
  ...categories.map(([key,label])=>({label,value:metrics.stages[key]})),
  {label:'On Hold',value:blankNumber(manual.onHold),bg:'#dedede'},
  {label:'Blocked',value:blankNumber(manual.blocked),bg:'#f7cda9'},
  {label:'Not Required',value:blankNumber(manual.notRequired)},
  {label:'Red',value:blankNumber(manual.red),bg:'#f8cbd3',labelColor:'#a52739'},
  {label:'Amber',value:blankNumber(manual.amber),bg:'#ffedac',labelColor:'#956800'},
  {label:'Green',value:blankNumber(manual.green),bg:'#c8ecd1',labelColor:'#177343'},
 ];
 const h=rows.length*step;
 let content=`<rect width="${W}" height="${h}" fill="#ffffff"/>`;
 rows.forEach((row,i)=>{
  const y=start+i*step;
  content+=`<rect x="0" y="${y}" width="${left}" height="${step}" fill="${row.bg||'#fff'}" stroke="#202020" stroke-width="1.4"/><rect x="${left}" y="${y}" width="${right}" height="${step}" fill="#fff" stroke="#202020" stroke-width="1.4"/>`;
  content+=`<text x="7" y="${y+20}" font-family="Arial,Helvetica,sans-serif" font-size="15" font-weight="${row.bold?700:400}" fill="${row.labelColor||'#333333'}">${safe(row.label)}</text>`;
  content+=`<text x="${left+right/2}" y="${y+20}" font-family="Arial,Helvetica,sans-serif" font-size="16" text-anchor="middle" font-weight="${row.bold?700:400}" fill="#20252a">${safe(row.value)}</text>`;
 });
 return `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${h}" viewBox="0 0 ${W} ${h}" role="img" aria-label="Sprint Review metrics table for ${safe(sprint)}">${content}</svg>`;

}
export default function SprintReviewSummary({sprint,reviewRows=[],goalCount=0,sprintPlanningMeta={}}){
 const [manualBySprint,setManualBySprint]=useState(manualRead);
 const [edit,setEdit]=useState(false);
 useEffect(()=>{
  const reload=()=>setManualBySprint(manualRead());
  window.addEventListener('sprint-review-manual-imported',reload);
  return()=>window.removeEventListener('sprint-review-manual-imported',reload);
 },[]);
 const manual=manualBySprint[sprint]||{};
 const metrics=useMemo(()=>calculateSprintReviewSummary(reviewRows,goalCount),[reviewRows,goalCount]);
 const svg=useMemo(()=>renderSvg({sprint,metrics,manual}),[sprint,metrics,manual]);
 const onChange=(key,value)=>{
  const v=value===''?'':Math.max(0,Math.floor(Number(value)||0));
  setManualBySprint(prev=>{
   const next={...prev,[sprint]:{...(prev[sprint]||{}),[key]:v}};
   try{localStorage.setItem(SPRINT_REVIEW_MANUAL_KEY,JSON.stringify(next))}catch{}
   return next;
  });
 };
 const download=()=>{
  const blob=new Blob([svg],{type:'image/svg+xml;charset=utf-8'});
  const url=URL.createObjectURL(blob),a=document.createElement('a');
  a.href=url;a.download='sprint-review-summary-'+String(sprint||'sprint').replace(/[^a-z0-9]/gi,'')+'.svg';
  document.body.appendChild(a);a.click();a.remove();
  setTimeout(()=>URL.revokeObjectURL(url),2500);
 };
 return <section className="srs-wrap" aria-label="Sprint review performance summary">
  <div className="srs-toolbar">
   <div><h2>Sprint review summary</h2><small>{sprint} · in-flight, stage counts and RAG</small></div>
   <div className="srs-actions"><button type="button" onClick={()=>setEdit(x=>!x)}>{edit?'Close inputs':'Edit manual figures'}</button><button type="button" onClick={download}>Download SVG</button></div>
  </div>
  <div className="srs-graphic" dangerouslySetInnerHTML={{__html:svg}}/>
  {edit&&<div className="srs-inputs">
   <p>These fields are saved separately for each sprint. Blank values appear as — until entered.</p>
   <div className="srs-input-grid">{MANUAL_FIELDS.map(([key,label])=><label key={key}>{label}<input type="number" min="0" step="1" inputMode="numeric" value={manual[key]??''} onChange={e=>onChange(key,e.target.value)} placeholder="—"/></label>)}
</div>
  </div>}
  <p className="srs-footnote">Automated stage counts deduplicate by workspace and category. A workspace can count in multiple categories.</p>
 </section>;
}
