// Vector export for Current Sprint Commitments. Geometry is taken from the
// rendered table, so row spans and column widths stay aligned in PowerPoint.
const xml = value => String(value ?? '').replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;').replace(/'/g,'&apos;');
const round = n => Math.round(n*100)/100;
const fill = value => !value || value==='transparent' || value==='rgba(0, 0, 0, 0)' ? null : value;
function wrapWords(text, width, font){
 const canvas=document.createElement('canvas');
 const context=canvas.getContext('2d');
 if(!context)return [text];
 context.font=font;
 const words=String(text).trim().split(/\s+/).filter(Boolean);
 const lines=[];let line='';
 for(const word of words){
  const next=line?line+' '+word:word;
  if(line && context.measureText(next).width>width){lines.push(line);line=word;}else line=next;
 }
 if(line)lines.push(line);
 return lines.length?lines:[''];
}
export function downloadSprintCommitmentsSvg(table,sprint){
 if(!table)throw new Error('Commitment table not found');
 const tableBox=table.getBoundingClientRect();
 if(tableBox.width<1||tableBox.height<1)throw new Error('Commitment table has no size');
 const W=Math.ceil(tableBox.width),H=Math.ceil(tableBox.height);
 const parts=[`<rect width="${W}" height="${H}" fill="#ffffff"/>`];
 const getRect=el=>{const r=el.getBoundingClientRect();return {x:round(r.left-tableBox.left),y:round(r.top-tableBox.top),w:round(r.width),h:round(r.height)}};
 const paintText=(value,rect,style,{bold=false,center=false,top=false,indent=0,right=0}={})=>{
  const txt=String(value??'').trim();if(!txt)return;
  const size=parseFloat(style.fontSize)||10;
  const weight=bold?700:(style.fontWeight||400);
  const padLeft=parseFloat(style.paddingLeft)||0,padRight=parseFloat(style.paddingRight)||0;
  const left=rect.x+padLeft+indent,rightEdge=rect.x+rect.w-padRight-right;
  const font=`${weight} ${size}px Arial`;
  const lines=wrapWords(txt,Math.max(15,rightEdge-left),font);
  const lineHeight=Math.max(size*1.2,parseFloat(style.lineHeight)||size*1.2);
  const firstY=top?rect.y+(parseFloat(style.paddingTop)||3)+size:
    rect.y+(rect.h-lines.length*lineHeight)/2+size*.94;
  lines.forEach((line,i)=>parts.push(`<text x="${round(center?(left+rightEdge)/2:left)}" y="${round(firstY+i*lineHeight)}" font-family="Arial,Helvetica,sans-serif" font-size="${round(size)}" font-weight="${xml(weight)}" fill="${xml('#263746')}" text-anchor="${center?'middle':'start'}">${xml(line)}</text>`));
 };
 table.querySelectorAll('thead th,tbody td').forEach(cell=>{
  const r=getRect(cell),sty=window.getComputedStyle(cell);
  const bg=fill(sty.backgroundColor)||'#ffffff';
  parts.push(`<rect x="${r.x}" y="${r.y}" width="${r.w}" height="${r.h}" fill="${xml(bg)}" stroke="#b7c1cb" stroke-width="1"/>`);
  // Keep the vector text color consistent with the presentation palette.
  const isFeature=cell.classList.contains('sprint-review-workspace-name');
  const isPerson=cell.classList.contains('sprint-review-person-cell');
  if(isFeature){
   const strong=cell.querySelector('strong');
   if(strong)paintText(strong.textContent,r,window.getComputedStyle(strong),{bold:true,top:true,indent:7});
  }else if(isPerson){
   const span=cell.querySelector('span');
   const badge=cell.querySelector('.sprint-review-goal-number');
   const content=span?.textContent||'';
   const badgeR=badge?getRect(badge):null;
   paintText(content,r,sty,{right:badgeR?Math.max(0,r.x+r.w-badgeR.x)+2:0});
   if(badgeR){
    const bstyle=window.getComputedStyle(badge);
    parts.push(`<circle cx="${round(badgeR.x+badgeR.w/2)}" cy="${round(badgeR.y+badgeR.h/2)}" r="${round(Math.min(badgeR.w,badgeR.h)/2)}" fill="${xml(fill(bstyle.backgroundColor)||'#2f5da8')}"/>`);
    const size=Math.max(8,parseFloat(bstyle.fontSize)||8);
    parts.push(`<text x="${round(badgeR.x+badgeR.w/2)}" y="${round(badgeR.y+badgeR.h/2+size*.35)}" text-anchor="middle" font-family="Arial,Helvetica,sans-serif" font-size="${size}" font-weight="700" fill="#fff">${xml(badge.textContent)}</text>`);
   }
  }else paintText(cell.textContent,r,sty,{bold:cell.tagName==='TH'});
 });
 const svg=`<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}">${parts.join('')}</svg>`;
 const blob=new Blob([svg],{type:'image/svg+xml;charset=utf-8'}),url=URL.createObjectURL(blob);
 const a=document.createElement('a');
 a.href=url;a.download='current-sprint-commitments-'+String(sprint||'sprint').replace(/[^a-z0-9-]/gi,'')+'-vector.svg';
 document.body.appendChild(a);a.click();a.remove();
 setTimeout(()=>URL.revokeObjectURL(url),3000);
}
