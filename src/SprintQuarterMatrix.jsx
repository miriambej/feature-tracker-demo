import React, {useMemo, useRef, useState} from 'react';
import './SprintQuarterMatrix.css';

// Reusable view intended for integration into the newer Sprint Review tab.
// Source: imported local planning-kanban-data JSON; no data is embedded here.
const statusLabel = {achieved:'Achieved',not_achieved:'Not achieved',pending:'Pending'};
export function quarterMatrixModel({allocations=[],features=[],quarter='26Q2',showClosed=true}) {
 const sprints = [...new Set(allocations.map(a=>String(a.sprint||'')).filter(s=>new RegExp('^'+quarter+'S[0-9]+$').test(s)))].sort((a,b)=>Number(a.split('S').at(-1))-Number(b.split('S').at(-1)));
 const featureMap = new Map(features.map(f=>[String(f.id),f]));
 const groups = new Map();
 for(const a of allocations) {
  if(!sprints.includes(a.sprint)) continue;
  const featureId=String(a.featureId||a.featureIds?.[0]||'');
  const name=String(a.workspace || a.workspaceName || a.planningGroup || a.featureName || 'Unassigned');
  const key=name.toLowerCase();
  if(!groups.has(key)) groups.set(key,{name,items:new Map()});
  const g=groups.get(key);
  const childKey=featureId || String(a.featureName||a.planningGroup||a.id);
  if(!g.items.has(childKey))g.items.set(childKey,{name:featureMap.get(featureId)?.feature_name || a.featureName || 'Planning item',id:childKey,allocations:[]});
  g.items.get(childKey).allocations.push(a);
 }
 const rows=[...groups.values()].map(g=>({
  name:g.name,
  features:[...g.items.values()],
  bySprint:Object.fromEntries(sprints.map(s=>[s,g.items.size?g.items.size:0]))
 })).sort((a,b)=>a.name.localeCompare(b.name));
 return {sprints,rows};
}
export function outcomeSummary(items) {
 const actual=items.filter(x=>['achieved','not_achieved','pending'].includes(x.achievementStatus));
 if(actual.some(x=>x.achievementStatus==='not_achieved'))return 'not_achieved';
 if(actual.some(x=>x.achievementStatus==='pending'))return 'pending';
 if(actual.some(x=>x.achievementStatus==='achieved'))return 'achieved';
 return 'planned';
}
function cellLabel(items) {
 const stageCounts=new Map();
 items.forEach(a=>{const stage=String(a.stage||'Planned');stageCounts.set(stage,(stageCounts.get(stage)||0)+1);});
 return [...stageCounts.keys()].join(', ');
}
function tableText(table) {
 return Array.from(table.querySelectorAll('tr')).map(r=>Array.from(r.querySelectorAll('th,td')).map(c=>c.innerText.replace(/\\s+/g,' ').trim()).join('\\t')).join('\\n');
}
export default function SprintQuarterMatrix({allocations=[],features=[],quarter='26Q2',onNotice=()=>{}}){
 const {sprints,rows}=useMemo(()=>quarterMatrixModel({allocations,features,quarter}),[allocations,features,quarter]);
 const [expanded,setExpanded]=useState({});
 const tableRef=useRef(null);
 function toggle(key){setExpanded(prev=>({...prev,[key]:!prev[key]}));}
 async function copyTable(){
  const table=tableRef.current;
  if(!table)return;
  const html='<table>'+table.innerHTML+'</table>',plain=tableText(table);
  try{
   if(navigator.clipboard?.write && window.ClipboardItem){
    await navigator.clipboard.write([new ClipboardItem({'text/html':new Blob([html],{type:'text/html'}),'text/plain':new Blob([plain],{type:'text/plain'})})]);
   }else if(navigator.clipboard?.writeText){await navigator.clipboard.writeText(plain);}
   else throw new Error('Clipboard API not available');
   onNotice('Table copied; paste into PowerPoint, Word, or Excel.');
  }catch(e){onNotice('Copy blocked by browser. Use Download CSV instead.');}
 }
 function exportCsv(){
  const data=tableText(tableRef.current);
  const csv=data.split('\\n').map(r=>r.split('\\t').map(v=>'"'+v.replace(/"/g,'""')+'"').join(',')).join('\\r\\n');
  const url=URL.createObjectURL(new Blob([csv],{type:'text/csv;charset=utf-8'}));
  const a=document.createElement('a');a.href=url;a.download='sprint-matrix-'+quarter+'.csv';a.click();URL.revokeObjectURL(url);
 }
 function renderCell(items,summary=false){
  if(!items.length)return <td className="sqm-empty"/>;
  const outcome=outcomeSummary(items);
  const mixed=items.some(a=>a.achievementStatus==='not_achieved')&&items.some(a=>a.achievementStatus==='achieved');
  return <td className={'sqm-cell sqm-'+outcome} title={items.map(x=>[x.featureName,x.stage,x.achievementStatus].filter(Boolean).join(' — ')).join('\\n')}>
    <span>{cellLabel(items)}</span>{summary&&mixed&&<span className="sqm-mixed">Missed goal</span>}
    {items.some(a=>a.isUnplannedStretch)&&<span className="sqm-stretch">Stretch</span>}
   </td>;
 }
 return <section className="sqm-wrap">
  <div className="sqm-heading"><div><h3>Quarter delivery matrix — {quarter}</h3><small>Click a feature to reveal individual goals. Red always takes precedence over green when collapsed.</small></div>
  <div className="sqm-actions"><button type="button" onClick={copyTable}>Copy table</button><button type="button" onClick={exportCsv}>Download CSV</button></div></div>
  <div className="sqm-scroll"><table ref={tableRef} className="sqm-table"><thead><tr><th>Feature / goal</th>{sprints.map(s=><th key={s}>{s}</th>)}</tr></thead>
   <tbody>{rows.map(row=>{
    const all=row.features.flatMap(f=>f.allocations),isOpen=Boolean(expanded[row.name]);
    return <React.Fragment key={row.name}>
     <tr className="sqm-parent"><th scope="row"><button type="button" aria-expanded={isOpen} onClick={()=>toggle(row.name)}>{isOpen?'▾':'▸'} {row.name}</button><span className="sqm-count">{row.features.length} work item(s)</span></th>{sprints.map(s=> <React.Fragment key={s}>{renderCell(all.filter(a=>a.sprint===s),true)}</React.Fragment>)}</tr>
     {isOpen&&row.features.map(f=>{
      const opened=Boolean(expanded[row.name+'||'+f.id]);
      return <React.Fragment key={f.id}><tr className="sqm-feature"><th><button aria-expanded={opened} type="button" onClick={()=>toggle(row.name+'||'+f.id)}>{opened?'▾':'▸'} {f.name}</button></th>{sprints.map(s=><React.Fragment key={s}>{renderCell(f.allocations.filter(a=>a.sprint===s))}</React.Fragment>)}</tr>
       {opened&&f.allocations.map(a=><tr className="sqm-goal" key={a.id}><th><span>{a.owner ? a.owner+' · ':''}{a.stage||'Planned'}{a.isUnplannedStretch?' · Stretch':''}</span></th>{sprints.map(s=>s===a.sprint?<td key={s} className={'sqm-cell sqm-'+(a.achievementStatus||'planned')}>{a.stage||'Planned'}{a.achievementStatus?' · '+statusLabel[a.achievementStatus]:''}</td>:<td key={s}/>)}</tr>)}
      </React.Fragment>;
     })}
    </React.Fragment>;
   })}</tbody></table></div>
  <p className="sqm-hint">This is an overview, not the sprint achievement calculation. Continue using the existing Sprint Review KPI and denominator for the official percentage.</p>
 </section>;
}
