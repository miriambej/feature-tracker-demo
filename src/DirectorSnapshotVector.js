// Produces a true vector snapshot from the rendered Director Snapshot DOM.
// Unlike a PNG, the text and coloured table cells stay sharp at any zoom level.
const escapeXml = value => String(value ?? '').replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;').replace(/'/g,'&apos;');
const visibleColor = value => !value || value === 'transparent' || value === 'rgba(0, 0, 0, 0)' ? null : value;
const number = value => Number(value.toFixed(2));
export function snapshotVectorSvg(root) {
 if (!root) throw new Error('Snapshot is not available.');
 const base = root.getBoundingClientRect();
 if (!base.width || !base.height) throw new Error('Snapshot has no visible dimensions.');
 const width = Math.ceil(root.scrollWidth || base.width);
 const height = Math.ceil(root.scrollHeight || base.height);
 const output = [];
 const defs = [];
 const rel = element => {
   const box = element.getBoundingClientRect();
   return {x:number(box.left-base.left),y:number(box.top-base.top),w:number(box.width),h:number(box.height)};
 };
 const rectangle = (box, fill, stroke='none', sw=0) => {
   if(!box.w || !box.h || !fill) return;
   output.push(`<rect x="${box.x}" y="${box.y}" width="${box.w}" height="${box.h}" fill="${escapeXml(fill)}" stroke="${escapeXml(stroke)}" stroke-width="${sw}"/>`);
 };
 const label = (node, value, {align, weight, italic, clip, baseline}={}) => {
   const text = String(value ?? '').trim();
   if(!text) return;
   const b = rel(node), style = window.getComputedStyle(node);
   const font = parseFloat(style.fontSize) || 12;
   const leftInset=parseFloat(style.paddingLeft)||0, rightInset=parseFloat(style.paddingRight)||0;
   const x = align==='center' ? b.x+b.w/2 : align==='right' ? b.x+b.w-rightInset : b.x+leftInset;
   const y = baseline==='top' ? b.y+font : b.y+(b.h+font*.75)/2;
   // Stage outcomes retain their white foreground on red/dark-green cells.
   // All neutral headings, feature names and stage labels share charcoal.
   const isInverse = node.classList?.contains('ds-missed') || node.classList?.contains('ds-stretch');
   const color = isInverse ? (visibleColor(style.color)||'#ffffff') : '#263746';
   const anchor = align==='center'?'middle':align==='right'?'end':'start';
   let attr='';
   if(clip){const id='dsclip'+defs.length;defs.push(`<clipPath id="${id}"><rect x="${b.x+1}" y="${b.y}" width="${Math.max(0,b.w-2)}" height="${b.h}"/></clipPath>`);attr=` clip-path="url(#${id})"`;}
   output.push(`<text x="${number(x)}" y="${number(y)}" font-size="${number(font)}" font-family="Arial, Helvetica, sans-serif" font-weight="${weight||style.fontWeight||400}" fill="${escapeXml(color)}" text-anchor="${anchor}"${attr}>${escapeXml(text)}</text>`);
 };
 // Preserve the white presentation canvas and gridlines.
 rectangle({x:0,y:0,w:width,h:height},'#ffffff');
 root.querySelectorAll('.ds-table thead th,.ds-table tbody th,.ds-table tbody td,.ds-table tfoot th,.ds-table tfoot td').forEach(cell=>{
   const b=rel(cell),style=window.getComputedStyle(cell),background=visibleColor(style.backgroundColor);
   if(background)rectangle(b,background);
   if(cell.classList.contains('ds-completed-start')) output.push(`<rect x="${b.x}" y="${b.y}" width="3" height="${b.h}" fill="#56826c"/>`);
   output.push(`<line x1="${b.x}" y1="${number(b.y+b.h)}" x2="${number(b.x+b.w)}" y2="${number(b.y+b.h)}" stroke="#b7c1cb" stroke-width=".8"/>`);
   const btn=cell.querySelector('button');
   const content=btn?btn.textContent.replace(/^[▸▾]\s*/,''):cell.textContent;
   label(cell,content,{align:cell.matches('.ds-table tfoot th')?'right':cell.matches('.ds-table thead th:nth-child(n+3),.ds-table tfoot td')?'center':'left',weight:cell.tagName==='TH'&&cell.closest('thead')?700:style.fontWeight,clip:true});
 });
 const h3=root.querySelector('.ds-matrix h3');
 if(h3){label(h3,h3.textContent,{weight:700,clip:true});const b=rel(h3);output.push(`<line x1="${b.x}" x2="${number(b.x+b.w)}" y1="${number(b.y+b.h)}" y2="${number(b.y+b.h)}" stroke="#aaaaaa" stroke-width="1"/>`);}
 // Predictability is rendered in table footer to share the exact sprint column alignment.
 const summary=root.querySelector('.ds-summary');
 if(summary){
   summary.querySelectorAll('h3').forEach(el=>label(el,el.textContent,{weight:700,clip:true}));
   const total=summary.querySelector('.ds-total');
   if(total){rectangle(rel(total),'#ffffff','#b7c1cb',1);label(total,total.textContent,{align:'center',weight:700});}
   summary.querySelectorAll('.ds-outcomes td').forEach(el=>{
      const b=rel(el),sty=window.getComputedStyle(el);
      rectangle(b,visibleColor(sty.backgroundColor)||'#ffffff','#b7c1cb',.8);
      label(el,el.textContent,{align:el.cellIndex===1?'center':'left',weight:el.cellIndex===1?700:400,clip:true});
   });
 }
 return `<svg xmlns="http://www.w3.org/2000/svg" version="1.1" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}"><defs>${defs.join('')}</defs>${output.join('')}</svg>`;
}
export function downloadSnapshotSvg(root,quarter){
 const svg=snapshotVectorSvg(root);
 const blob=new Blob([svg],{type:'image/svg+xml;charset=utf-8'});
 const url=URL.createObjectURL(blob);
 const a=document.createElement('a');a.href=url;a.download='director-snapshot-'+quarter+'-vector.svg';document.body.appendChild(a);a.click();a.remove();
 setTimeout(()=>URL.revokeObjectURL(url),2000);
}
