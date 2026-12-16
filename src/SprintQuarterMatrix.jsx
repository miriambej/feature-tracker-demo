import React, { useMemo, useRef, useState } from 'react';
import './SprintQuarterMatrix.css';

const STAGES = ['Requirement','Build','SIT','Deploy','BA Sign Off','UAT'];
function normalStage(value) {
 const raw=String(value||'').trim(), v=raw.toLowerCase();
 if(/requirement|feasibility/.test(v))return 'Requirement';
 if(/build|develop/.test(v))return 'Build';
 if(/sit|system integration/.test(v))return 'SIT';
 if(/deploy/.test(v))return 'Deploy';
 if(/sign.?off|business accept/.test(v))return 'BA Sign Off';
 if(/uat|user acceptance/.test(v))return 'UAT';
 return raw||'Other';
}
function stageRank(s){const i=STAGES.indexOf(s);return i<0?STAGES.length:i;}
function earliestStage(goals){return goals.length?[...goals].map(g=>normalStage(g.stage)).sort((a,b)=>stageRank(a)-stageRank(b)||a.localeCompare(b))[0]:'';}
function stagesFor(goals){return [...new Set(goals.map(g=>normalStage(g.stage)))].sort((a,b)=>stageRank(a)-stageRank(b)||a.localeCompare(b));}
const statusOrder = ['not_achieved', 'pending', 'achieved', 'planned'];
const statusText = { not_achieved:'Not achieved', pending:'Pending', achieved:'Achieved', planned:'Planned' };
const workspaceOf = a => a.planningGroup || a.workspace || a.workspaceName || 'Unknown';
const sprintOf = a => String(a.sprint || '').toUpperCase();
const isOutcome = a => ['achieved','not_achieved','pending'].includes(a.achievementStatus);
const keyOf = a => [String(a.featureId || a.featureIds?.[0] || a.featureName || '').toLowerCase(),String(a.stage || '').toLowerCase(),a.isUnplannedStretch?'stretch':'goal'].join('|');
const statusOf = items => statusOrder.find(x => items.some(a => (isOutcome(a) ? a.achievementStatus : 'planned') === x)) || 'planned';
export function buildQuarterMatrix({allocations=[], quarter='26Q2', featureCatalog=[]}) {
 const validSprints=Array.from({length:6},(_,i)=>quarter+'S'+(i+1));
 const catalog=new Map(featureCatalog.map(f=>[String(f.id),f]));
 const groups=new Map();
 allocations.forEach(a=>{
  const sprint=sprintOf(a);
  if(!validSprints.includes(sprint) || !isOutcome(a)) return;
  const workspace=workspaceOf(a), wk=workspace.toLowerCase();
  if(!groups.has(wk)) groups.set(wk,{workspace,children:new Map()});
  const g=groups.get(wk);
  const id=String(a.featureId||a.featureIds?.[0]||a.featureName||a.id);
  const featureName=a.visibleFeatureName||a.actualFeatureName||a.featureName||catalog.get(id)?.feature_name||'Planning item';
  if(!g.children.has(id))g.children.set(id,{id,name:featureName,goals:new Map()});
  const feature=g.children.get(id);
  const goalKey=sprint+'|'+keyOf(a);
  if(!feature.goals.has(goalKey)) feature.goals.set(goalKey,{sprint,name:featureName,stage:a.stage||'Goal',status:a.achievementStatus,stretch:!!a.isUnplannedStretch,people:new Set()});
  const goal=feature.goals.get(goalKey);
  goal.people.add(a.owner||'');
  // One missed goal cannot be overwritten by a successful allocation of the same goal.
  if(statusOrder.indexOf(a.achievementStatus)<statusOrder.indexOf(goal.status)) goal.status=a.achievementStatus;
 });
 const rows=[...groups.values()].map(g=>({workspace:g.workspace,features:[...g.children.values()].map(f=>({id:f.id,name:f.name,goals:[...f.goals.values()].map(x=>({...x,people:[...x.people].filter(Boolean).join(', ')}))}))})).sort((a,b)=>a.workspace.localeCompare(b.workspace));
 return {sprints:validSprints,rows};
}
function countStatuses(goals) {
 const counts={achieved:0,not_achieved:0,pending:0,stretch:0};
 for(const g of goals){if(g.stretch)counts.stretch++; if(g.status in counts)counts[g.status]++;}
 return counts;
}
function Cell({goals,compact=false}) {
 if(!goals.length)return <td className="sqm-empty"></td>;
 const status=statusOf(goals.map(g=>({achievementStatus:g.status})));
 const counts=countStatuses(goals);
 return <td className={'sqm-cell sqm-'+status} title={goals.map(g=>g.stage+' — '+statusText[g.status]+(g.stretch?' (stretch)':'')).join('\n')}>
  <span>{earliestStage(goals)}</span>
  {counts.not_achieved>0&&<strong className="sqm-alert">{counts.not_achieved} missed</strong>}
  {counts.stretch>0&&<small className="sqm-stretch">{counts.stretch} stretch</small>}
 </td>;
}
function csvCell(s){return '"'+String(s ?? '').replace(/"/g,'""')+'"';}
export default function SprintQuarterMatrix({allocations=[],features=[],quarter='26Q2'}) {
 const {sprints,rows}=useMemo(()=>buildQuarterMatrix({allocations,featureCatalog:features,quarter}),[allocations,features,quarter]);
 const [expanded,setExpanded]=useState({});
 const [notice,setNotice]=useState('');
 const tableRef=useRef(null);
 const toggle=k=>setExpanded(p=>({...p,[k]:!p[k]}));
 const allGoals=row=>row.features.flatMap(f=>f.goals);
 const workspaceStages=row=>stagesFor(allGoals(row));
 const stageGoals=(row,stage)=>allGoals(row).filter(g=>normalStage(g.stage)===stage);
 const tableRows=()=>{
  const lines=[['Feature / stage',...sprints]];
  for(const row of rows){
   lines.push([row.workspace,...sprints.map(s=>earliestStage(allGoals(row).filter(g=>g.sprint===s)))]);
   if(expanded[row.workspace])for(const stage of workspaceStages(row)){
    const gs=stageGoals(row,stage);
    lines.push(['  '+stage,...sprints.map(s=>gs.some(g=>g.sprint===s)?stage:'')]);
    if(expanded[row.workspace+'|'+stage])for(const g of gs)lines.push(['    '+g.name+(g.people?' · '+g.people:'')+(g.stretch?' · Stretch':''),...sprints.map(s=>s===g.sprint?statusText[g.status]:'')]);
   }
  }
  return lines;
 };
 async function copyTable(){
  const lines=tableRows(), plain=lines.map(r=>r.join('\t')).join('\n');
  const html='<table>'+lines.map((r,i)=>'<tr>'+r.map(c=>'<'+(i?'td':'th')+'>'+String(c).replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;')+'</'+(i?'td':'th')+'>').join('')+'</tr>').join('')+'</table>';
  try{
   if(navigator.clipboard?.write&&typeof ClipboardItem!=='undefined')await navigator.clipboard.write([new ClipboardItem({'text/html':new Blob([html],{type:'text/html'}),'text/plain':new Blob([plain],{type:'text/plain'})})]);
   else if(navigator.clipboard?.writeText)await navigator.clipboard.writeText(plain);
   else {const t=document.createElement('textarea');t.value=plain;t.style.position='fixed';t.style.left='-9999px';document.body.appendChild(t);t.select();const ok=document.execCommand('copy');t.remove();if(!ok)throw new Error('Copy unsupported');}
   setNotice('Copied table');
  }catch{setNotice('Clipboard unavailable. Download CSV instead.');}
 }
 function downloadCsv(){
  const csv=tableRows().map(r=>r.map(csvCell).join(',')).join('\r\n');
  const url=URL.createObjectURL(new Blob([csv],{type:'text/csv;charset=utf-8'}));
  const a=document.createElement('a');a.href=url;a.download='sprint-review-quarter-matrix-'+quarter+'.csv';document.body.appendChild(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),1000);
 }
 return <section className="sqm-wrap">
  <div className="sqm-heading"><div><h3>Quarterly goal outcomes — {quarter}</h3><small>Click a workspace to see its stages (Build, BA Sign Off, UAT, etc). Open a stage for individual goals. Cells show the earliest stage; missed outcomes remain red.</small></div>
   <div className="sqm-actions"><button type="button" onClick={copyTable}>Copy table</button><button type="button" onClick={downloadCsv}>Download CSV</button></div></div>
  {notice&&<p role="status" className="sqm-hint">{notice}</p>}
  <div className="sqm-scroll"><table ref={tableRef} className="sqm-table"><thead><tr><th>Feature / stage</th>{sprints.map(s=><th key={s}>{s}</th>)}</tr></thead>
   <tbody>{rows.map(row=>{
    const key=row.workspace,open=!!expanded[key];
    return <React.Fragment key={key}>
     <tr className="sqm-parent"><th><button type="button" aria-expanded={open} onClick={()=>toggle(key)}>{open?'▾':'▸'} {key}</button></th>{sprints.map(s=><Cell key={s} goals={allGoals(row).filter(g=>g.sprint===s)} compact/>)}</tr>
     {open&&workspaceStages(row).map(stage=>{
      const stageKey=key+'|'+stage,stageOpen=!!expanded[stageKey],goals=stageGoals(row,stage);
      return <React.Fragment key={stage}>
       <tr className="sqm-feature"><th><button type="button" aria-expanded={stageOpen} onClick={()=>toggle(stageKey)}>{stageOpen?'▾':'▸'} {stage}</button></th>{sprints.map(s=><Cell key={s} goals={goals.filter(g=>g.sprint===s)}/>)}</tr>
       {stageOpen&&goals.map((g,i)=><tr className="sqm-goal" key={g.sprint+'|'+g.name+'|'+i}><th>{g.name}{g.people?' · '+g.people:''}{g.stretch?' · Stretch':''}</th>{sprints.map(s=><td key={s} className={s===g.sprint?'sqm-cell sqm-'+g.status:'sqm-empty'}>{s===g.sprint?statusText[g.status]:''}</td>)}</tr>)}
      </React.Fragment>;
     })}
    </React.Fragment>;
   })}</tbody></table></div>
  <p className="sqm-hint">Shows outcomes explicitly recorded in the planning data. This matrix does not recalculate the official sprint achievement percentage.</p>
 </section>;
}
