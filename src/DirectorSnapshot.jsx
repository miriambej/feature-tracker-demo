import React, { useMemo, useRef, useState } from 'react';
import html2canvas from 'html2canvas';
import './DirectorSnapshot.css';
import { downloadSnapshotSvg } from './DirectorSnapshotVector.js';

// Reuses the goal grouping and classification rules from SprintPlanning.jsx.
const clean = v => String(v||'').trim().replace(/\s+/g,' ');
const lower = v => clean(v).toLowerCase();
const sprintOf = v => clean(v).toUpperCase();
const STAGES=['Requirement','Tech Feasibility','Deployment','Build','Build Support','SIT Prep','SIT','SIT Support','BA Sign off prep','BA Sign off','BA sign off Support','SIT+BA Sign off Support','UAT Prep','UAT','UAT Dev Support'];
function stageName(stage) {
 const v=lower(stage);
 if(v==='requirement'||v==='tech feasibility')return 'Requirement';
 if(v.includes('deploy'))return 'Deployment';
 if(v.includes('build'))return 'Build';
 if(v.includes('sit')&&v.includes('ba')&&v.includes('sign'))return 'BA Sign off';
 if(v.includes('sit'))return 'SIT';
 if(v.includes('ba')&&v.includes('sign'))return 'BA Sign off';
 if(v.includes('uat'))return 'UAT';
 return clean(stage)||'Not set';
}
function stageRank(stage) {
 const idx=STAGES.findIndex(s=>lower(s)===lower(stage));
 return idx<0?STAGES.length:idx;
}
function earliestStage(rows) {
 return rows.length?[...rows].map(r=>stageName(r.stage)).sort((a,b)=>stageRank(a)-stageRank(b)||a.localeCompare(b))[0]:'';
}
function groupedGoalsForSprint(allocations,sprint,featureById,meta={}) {
 const map=new Map();
 allocations.filter(a=>sprintOf(a.sprint)===sprint).forEach(a=>{
  const linked=featureById.get(a.featureId);
  const name=clean(linked?.feature_name||a.actualFeatureName||a.featureName||a.planningGroup||a.workspaceName||'Planning item');
  const workspace=clean(linked?.workspace||a.planningGroup||a.workspace||a.workspaceName||'Unknown');
  const stage=stageName(a.stage||a.sourceStage);
  const key=[lower(name),lower(workspace),lower(stage)].join('||');
  if(!map.has(key))map.set(key,{key,name,workspace,stage,statuses:[],isGoal:false,isStretch:false});
  const g=map.get(key);
  g.statuses.push(a.achievementStatus||'pending');
  g.isGoal=g.isGoal||!!a.isStageComplete;
  g.isStretch=g.isStretch||!!a.isUnplannedStretch;
 });
 const overrides=meta?.classificationOverrides||{};
 const legacy=meta?.goalOverrides||{};
 return [...map.values()].map(g=>{
  const fallback=g.isGoal?'goal':g.isStretch?'stretch':'other';
  const classification=overrides[g.key]||(Object.prototype.hasOwnProperty.call(legacy,g.key)?legacy[g.key]?'goal':'other':fallback);
  const status=g.statuses.includes('not_achieved')?'not_achieved':g.statuses.every(s=>s==='achieved')?'achieved':'pending';
  return {...g,classification,status};
 });
}
const isClosedStatus=status=>['uat_done','closed','completed'].includes(lower(status).replace(/\s+/g,'_'));
// Same completed-feature criteria as Sprint Planning: complete group or standalone item at its final stage.
function completedFeatureNames({features,allocations,quarter,getFinalStage}) {
 if(typeof getFinalStage!=='function')return [];
 const completedById=new Map();
 features.forEach(f=>{
  const finalIndex=stageRank(getFinalStage(f));
  const achieved=allocations.filter(a=>a.featureId===f.id&&a.achievementStatus==='achieved'&&stageRank(a.stage)>=finalIndex)
   .map(a=>sprintOf(a.sprint)).filter(Boolean).sort();
  if(achieved.length)completedById.set(f.id,achieved[achieved.length-1]);
 });
 const byWorkspace=new Map();
 features.forEach(f=>{
  const name=clean(f.workspace||f.feature_name||'Unknown');
  if(!byWorkspace.has(name))byWorkspace.set(name,[]);
  byWorkspace.get(name).push(f);
 });
 const found=[];
 byWorkspace.forEach((items,name)=>{
  if(!items.every(f=>isClosedStatus(f.status)||completedById.has(f.id)))return;
  const sprints=items.map(f=>completedById.get(f.id)).filter(s=>s?.startsWith(quarter)).sort();
  if(sprints.length)found.push({name,sprint:sprints[sprints.length-1]});
 });
 const standalone=allocations.filter(a=>!a.featureId&&!a.featureIds?.length&&!a.matchedFeatureIds?.length);
 const byName=new Map();
 standalone.forEach(a=>{
  const name=clean(a.actualFeatureName||a.featureName||a.planningGroup||a.workspaceName||a.workspace||'Planning item');
  const key=lower(name);
  if(!byName.has(key))byName.set(key,{name,rows:[]});
  byName.get(key).rows.push(a);
 });
 byName.forEach(({name,rows})=>{
  const achieved=rows.filter(a=>a.achievementStatus==='achieved'&&sprintOf(a.sprint).startsWith(quarter));
  if(!achieved.length)return;
  const highest=Math.max(...achieved.map(a=>stageRank(stageName(a.stage||a.sourceStage))));
  const max=Math.max(...rows.map(a=>stageRank(stageName(a.stage||a.sourceStage))));
  if(highest<max)return;
  const sprints=achieved.filter(a=>stageRank(stageName(a.stage||a.sourceStage))>=max).map(a=>sprintOf(a.sprint)).sort();
  if(sprints.length)found.push({name,sprint:sprints[sprints.length-1]});
 });
 return found.filter((row,i)=>found.findIndex(r=>lower(r.name)===lower(row.name)&&r.sprint===row.sprint)===i);
}
function buildSnapshot({allocations=[],features=[],quarter='26Q2',selectedSprint='',sprintPlanningMeta={},completedFeatureClosures={},reportFeatures=[],getFinalStage}) {
 const allSprints=Array.from({length:6},(_,i)=>quarter+'S'+(i+1));
 // The matrix is a live six-sprint roadmap; the selected sprint controls only
 // which completed sprint is reported in the KPI summary.
 const sprints=allSprints;
 const visibleAllocations=allocations.filter(a=>sprints.includes(sprintOf(a.sprint)));
 const featureById=new Map(features.map(f=>[f.id,f]));
 const grouped=Object.fromEntries(sprints.map(s=>[s,groupedGoalsForSprint(visibleAllocations,s,featureById,sprintPlanningMeta[s])]));
 const latestSprint=[...sprints].reverse().find(s=>grouped[s].some(g=>g.status==='achieved'||g.status==='not_achieved'))||sprints[0];
 const reportingSprint=sprints.includes(selectedSprint)?selectedSprint:latestSprint;
 const stats=Object.fromEntries(sprints.map(s=>{
  const goals=grouped[s].filter(g=>g.classification==='goal');
  const achieved=goals.filter(g=>g.status==='achieved').length;
  const missed=goals.filter(g=>g.status==='not_achieved').length;
  // An unassessed sprint has no predictability result yet; do not report misleading 0%.
  const hasRecordedGoalOutcome=achieved>0||missed>0;
  return [s,{goals:goals.length,achieved,missed,stretch:grouped[s].filter(g=>g.classification==='stretch'&&g.status==='achieved').length,predictability:goals.length&&hasRecordedGoalOutcome?Math.round(100*achieved/goals.length):null}];
 }));
 const completed=completedFeatureNames({features:reportFeatures.length?reportFeatures:features,allocations:visibleAllocations,quarter,getFinalStage}).filter(r=>sprints.includes(r.sprint));
 const reportedCompletions=completedFeatureNames({
  features:reportFeatures.length?reportFeatures:features,
  allocations:visibleAllocations.filter(a=>sprintOf(a.sprint)<=reportingSprint),
  quarter,getFinalStage
 }).filter(r=>r.sprint<=reportingSprint);
 const completedNames=new Set(completed.map(r=>lower(r.name)));
 const map=new Map();
 visibleAllocations.forEach(a=>{
  const sprint=sprintOf(a.sprint);
  if(!sprints.includes(sprint))return;
  const linked=featureById.get(a.featureId);
  const workspace=clean(linked?.workspace||a.planningGroup||a.workspace||a.workspaceName||'Unknown');
  const key=lower(workspace);
  if(!map.has(key))map.set(key,{name:workspace,bySprint:new Map(),items:[]});
  const g=map.get(key);
  if(!g.bySprint.has(sprint))g.bySprint.set(sprint,[]);
  g.bySprint.get(sprint).push(a);
  g.items.push(a);
 });
 // Activity uses the latest sprint with any allocations (including in-progress work),
 // not the latest sprint with recorded outcomes.
 const activitySprint=[...sprints].reverse().find(sp=>visibleAllocations.some(a=>sprintOf(a.sprint)===sp))||sprints[0];
 const latestDone=activitySprint;
 const rows=[...map.values()].map(g=>{
  const related=features.filter(f=>lower(f.workspace||f.feature_name)===lower(g.name));
  const closureKey='group:'+lower(g.name);
  const hasClosure=!!completedFeatureClosures[closureKey];
  const recordedCompletion=completed.find(r=>lower(r.name)===lower(g.name));
  // Current state labels and completed timeline always reflect the latest planning
  // sprint; changing the KPI reporting sprint must not make S6 disappear.
  const isClosed=completedNames.has(lower(g.name))||
   (related.length>0&&related.every(f=>isClosedStatus(f.status)))||hasClosure;
  const currentRows=g.bySprint.get(latestDone)||[];
  const latestGoalRows=grouped[latestDone].filter(x=>lower(x.workspace)===lower(g.name));
  const onHold=!isClosed&&!currentRows.length;
  // A completed feature remains completed in subsequent sprint columns. Use the
  // last sprint containing work as the earliest reliable end-of-delivery boundary.
  // A recorded completion sprint can move this boundary later, never earlier.
  const completedRecord=recordedCompletion;
  const lastWorkSprint=[...g.bySprint.keys()].filter(s=>sprints.includes(s)).sort().at(-1);
  const completionSprint=isClosed?[lastWorkSprint,completedRecord?.sprint].filter(s=>sprints.includes(s)).sort().at(-1):null;
  const cells=sprints.map(s=>{
   const items=g.bySprint.get(s)||[];
   const sameWorkspaceGoals=grouped[s].filter(x=>lower(x.workspace)===lower(g.name));
   // Only fill empty future sprints: never obscure actual goal results or stages.
   if(!items.length)return isClosed&&completionSprint&&s>completionSprint
    ?{stage:'',tone:'completed',completionStart:sprints.indexOf(s)===sprints.indexOf(completionSprint)+1,detail:[]}
    :{stage:'',tone:''};
   // The label must describe the work that actually earned the highlighted outcome.
   // Never paint an unrelated earlier planning stage with a goal's achievement colour.
   const goals=sameWorkspaceGoals.filter(x=>x.classification==='goal');
   const missed=goals.filter(x=>x.status==='not_achieved');
   const stretch=sameWorkspaceGoals.filter(x=>x.classification==='stretch'&&x.status==='achieved');
   const achieved=goals.filter(x=>x.status==='achieved');
   const pending=goals.filter(x=>x.status==='pending');
   const selected=missed.length?missed:stretch.length?stretch:achieved.length?achieved:pending;
   const tone=missed.length?'missed':stretch.length?'stretch':achieved.length?'achieved':pending.length?'pending':'';
   return {
    stage:selected.length?earliestStage(selected):earliestStage(items),
    tone,
    detail:items,
    labelSource:selected.length?'goal':'planned',
   };
  });
  const featureBreakdown=new Map();
  g.items.forEach(a=>{
   const linked=featureById.get(a.featureId);
   const name=clean(linked?.feature_name||a.actualFeatureName||a.featureName||a.planningGroup||'Planning item');
   const key=lower(name),s=sprintOf(a.sprint);
   if(!featureBreakdown.has(key))featureBreakdown.set(key,{name,bySprint:new Map()});
   const f=featureBreakdown.get(key);
   if(!f.bySprint.has(s))f.bySprint.set(s,[]);
   f.bySprint.get(s).push(a);
  });
  const children=[...featureBreakdown.values()].sort((a,b)=>a.name.localeCompare(b.name));
  return {name:g.name,state:isClosed?'Closed':'Active',onHold,cells,children,closureKey,isClosed,latestGoalRows};
 }).sort((a,b)=>{
  const rank=r=>r.isClosed?2:r.onHold?1:0;
  return rank(a)-rank(b)||a.name.localeCompare(b.name);
 });
 // Closure records are the canonical manual signal; completed counts should never include active/on-hold groups.
 const completedCount=reportedCompletions.length;
 return {sprints,rows,stats,latestSprint,activitySprint,latestStats:stats[reportingSprint],completedCount,reportingSprint};
}
function copyFallbackText(text) {
 const t=document.createElement('textarea');t.value=text;t.style.cssText='position:fixed;left:-9999px;top:0;opacity:0';document.body.appendChild(t);t.select();const ok=document.execCommand('copy');t.remove();if(!ok)throw Error('Clipboard unavailable');
}
export default function DirectorSnapshot({allocations=[],features=[],reportFeatures=[],getFinalStage,quarter='26Q2',selectedSprint='',onSprintChange,sprintPlanningMeta={},completedFeatureClosures={}}){
 const result=useMemo(()=>buildSnapshot({allocations,features,reportFeatures,getFinalStage,quarter,selectedSprint,sprintPlanningMeta,completedFeatureClosures}),[allocations,features,reportFeatures,getFinalStage,quarter,selectedSprint,sprintPlanningMeta,completedFeatureClosures]);
 const [expanded,setExpanded]=useState({});
 const [notice,setNotice]=useState('');
 const capture=useRef(null);
 const toggle=key=>setExpanded(p=>({...p,[key]:!p[key]}));
 const cell=(v,key)=> <td key={key} className={'ds-cell '+(v.tone?'ds-'+v.tone:'')+(v.completionStart?' ds-completed-start':'')} title={v.tone==='completed'?'Closed — no further work planned':v.detail?.map(a=>clean(a.stage)+' — '+(a.achievementStatus||'pending')).join('\n')||''}>{v.stage}</td>;
 const board= <div className="ds-board" ref={capture}>
  <div className="ds-matrix">
   <table className="ds-table"><colgroup><col className="ds-state-width"/><col className="ds-feature-width"/>{result.sprints.map(s=><col key={s} className="ds-sprint-width"/>)}</colgroup>
    <thead><tr><th>State</th><th>Feature</th>{result.sprints.map(s=><th key={s}>{s}</th>)}</tr></thead>
    <tbody>{result.rows.map((r,i)=>{
     const section=r.isClosed?'Closed':r.onHold?'On hold':'Active';
     const prior=i?result.rows[i-1]:null;
     const priorSection=prior?(prior.isClosed?'Closed':prior.onHold?'On hold':'Active'):'';
     const first=i===0||priorSection!==section,open=!!expanded[r.name];
     return <React.Fragment key={r.name}>
      <tr className={'ds-main '+(r.onHold?'ds-on-hold ':'')+(i%2?'ds-alt':'')}>
       <td className="ds-state">{first?section:''}</td>
       <th scope="row"><button type="button" onClick={()=>toggle(r.name)} aria-expanded={open} title="Show individual features">{r.children.length>1?<span className="ds-arrow">{open?'▾':'▸'}</span>:<span className="ds-arrow ds-faint">▸</span>}{r.name}</button></th>
       {r.cells.map((v,j)=>cell(v,j))}
      </tr>
      {open&&r.children.map(f=><tr className="ds-child" key={f.name}>
       <td></td><th scope="row">{f.name}</th>
       {result.sprints.map(s=>{
        const a=f.bySprint.get(s)||[];
        const featureGroups=groupedGoalsForSprint(allocations,s,new Map(features.map(x=>[x.id,x])),sprintPlanningMeta[s])
         .filter(g=>lower(g.name)===lower(f.name)&&lower(g.workspace)===lower(r.name));
        const goalGroups=featureGroups.filter(g=>g.classification==='goal');
        const missed=goalGroups.filter(g=>g.status==='not_achieved');
        const stretch=featureGroups.filter(g=>g.classification==='stretch'&&g.status==='achieved');
        const achieved=goalGroups.filter(g=>g.status==='achieved');
        const pending=goalGroups.filter(g=>g.status==='pending');
        const highlighted=missed.length?missed:stretch.length?stretch:achieved.length?achieved:pending;
        const tone=missed.length?'missed':stretch.length?'stretch':achieved.length?'achieved':pending.length?'pending':'';
        return cell({stage:highlighted.length?earliestStage(highlighted):earliestStage(a),tone,detail:a},s);
       })}
      </tr>)}
     </React.Fragment>;
    })}</tbody>
    <tfoot><tr className="ds-predict-row"><th colSpan={2}>Predictability:</th>{result.sprints.map(s=><td key={s}>{result.stats[s].predictability==null?'':result.stats[s].predictability+'%'}</td>)}</tr></tfoot>
   </table>
  </div>
  <aside className="ds-summary">
   <h3>Features Completed in {quarter}</h3>
   <div className="ds-total">{result.completedCount}</div>
   <h3>Outcomes in {result.reportingSprint}</h3>
   <table className="ds-outcomes"><tbody>
     <tr><td>Goal committed and achieved</td><td className="ds-achieved">{result.latestStats.achieved}</td></tr>
     <tr><td>Stretch goal</td><td className="ds-stretch">{result.latestStats.stretch}</td></tr>
     <tr><td>Goal committed but not achieved</td><td className="ds-missed">{result.latestStats.missed}</td></tr>
   </tbody></table>
  </aside>
 </div>;
 async function copySnapshot(){
  setNotice('Preparing snapshot…');
  try{
   const canvas=await html2canvas(capture.current,{backgroundColor:'#ffffff',scale:3,logging:false,useCORS:true,scrollX:0,scrollY:-window.scrollY});
   const blob=await new Promise(resolve=>canvas.toBlob(resolve,'image/png'));
   if(!blob)throw Error('PNG could not be generated');
   if(navigator.clipboard?.write&&typeof ClipboardItem!=='undefined'){
    await navigator.clipboard.write([new ClipboardItem({'image/png':blob})]);
    setNotice('Entire snapshot copied — paste into PowerPoint.');
   }else{throw Error('Image clipboard not supported');}
  }catch(e){setNotice('Image copy is unavailable in this browser. Use Download PNG.');}
 }
 function downloadVector(){
  try{
   downloadSnapshotSvg(capture.current,result.reportingSprint);
   setNotice('Vector SVG downloaded — insert as a picture in PowerPoint for sharp text at any zoom.');
  }catch(error){setNotice('Could not export vector image: '+error.message);}
 }
 async function downloadPNG(){
  try{
   const canvas=await html2canvas(capture.current,{backgroundColor:'#fff',scale:4,logging:false,useCORS:true,scrollX:0,scrollY:-window.scrollY});
   const a=document.createElement('a');a.href=canvas.toDataURL('image/png');a.download='director-snapshot-'+result.reportingSprint+'-high-res.png';a.click();setNotice('High-resolution PNG downloaded.');
  }catch{setNotice('Could not capture the snapshot.');}
 }
 return <section className="ds-wrap">
  <div className="ds-toolbar"><div><h2>Director Snapshot</h2><span>Full {quarter} delivery view · reporting outcomes from {result.reportingSprint}</span></div>
  <div className="ds-buttons">
   <label className="ds-sprint-select">Results sprint <select aria-label="Director Snapshot results sprint" value={result.reportingSprint} onChange={e=>onSprintChange?.(e.target.value)}>{Array.from({length:6},(_,i)=>quarter+'S'+(i+1)).map(sp=><option key={sp} value={sp}>{sp}</option>)}</select></label><button type="button" onClick={copySnapshot}>Copy entire snapshot</button><button type="button" onClick={downloadPNG}>Download PNG</button><button type="button" onClick={downloadVector} title="Vector image: best clarity when inserted into PowerPoint">Download SVG (sharpest)</button></div></div>
  {notice&&<p role="status" className="ds-notice">{notice}</p>}
  <div className="ds-viewport">{board}</div>
 </section>;
}
