const white='#fff5f3',pink='#ff2863'
const pad=n=>String(Math.round(n)).padStart(3,'0')
function random(seed){
  return ()=>((seed=Math.imul(seed,1664525)+1013904223>>>0)/4294967296)
}
export function overlay(c,W,H,points,time,beat,last,phase,inset,sample){
  const s=Math.min(W,H)/720,w=W/s,h=H/s,kick=Math.exp(-19*(time-last))
  const locked=points.filter(p=>p.locked),match=locked.length>0
  const age=time-last
  // Two short cuts per transient, then settle on the tracked features.
  const cut=age<.045?2:age<.098?1:0
  const seed=beat*127+cut*397
  const rank=p=>random((seed*337+p.id)*5939)()-.015*p.energy
  const count=cut?14:7+Math.floor(random(beat*899)()*3)
  const nodes=[...locked,...points.filter(p=>!p.locked).sort((a,b)=>rank(a)-rank(b))]
    .slice(0,Math.max(count,locked.length)).map(p=>({...p,x:Math.round(p.x*w),y:Math.round(p.y*h)}))
  c.save();c.scale(s,s)
  if(nodes.length&&kick>.065){
    const rand=random(seed*7187),colors=['#64ff24','#fc2082','#18c9ff','#fff5f3']
    const sx=sample.width/w,sy=sample.height/h
    for(let i=0;i<Math.round(9*kick);i++){
      const n=nodes[i%Math.min(3,nodes.length)]
      const width=80+rand()*245,x=n.x-width/2,y=n.y+rand()*148-74,dx=(rand()-.5)*140,b=3+rand()*21
      c.drawImage(sample,x*sx,y*sy,width*sx,b*sy,x+dx,y,width,b)
      c.globalAlpha=.2+.37*kick
      c.fillStyle=colors[i%4];c.fillRect(x+dx,y,width,b)
      c.globalAlpha=1
      c.fillStyle='#fff9'
      for(let j=0;j<20;j++)c.fillRect(x+dx+rand()*width,y+rand()*b,1+rand()*7,1.3)
    }
  }
  c.strokeStyle=c.fillStyle=white
  function line(a,b,x,y,width=1){
    c.lineWidth=width;c.beginPath();c.moveTo(a,b);c.lineTo(x,y);c.stroke()
  }
  function text(str,x,y,size=15,font='Mono'){
    c.font=(font==='Mono'?'':'700 ')+size+'px '+font+',monospace'
    c.strokeStyle='#0009';c.lineWidth=2;c.strokeText(str,x,y);c.fillText(str,x,y);c.strokeStyle=white
  }
  const r=random(seed*797)
  c.globalAlpha=(155+90*kick)/255
  nodes.forEach(({x,y},i)=>{
    if(!i)return
    for(const j of new Set([0,i-1,Math.floor(r()*i)]))line(x,y,nodes[j].x,nodes[j].y,j?1:1+kick)
  })
  c.globalAlpha=1
  nodes.forEach(({x,y,id,locked},i)=>{
    const rand=random(id*7169+seed*31),d=(i?8+22*rand():40+29*rand())*(1+.83*kick)
    c.lineWidth=1;c.strokeRect(x-d,y-d,2*d,2*d)
    for(const a of [-1,1])for(const b of [-1,1]){
      const u=x+a*d,v=y+b*d
      line(u,v,u-a*7,v,2);line(u,v,u,v-b*7,2)
    }
    c.beginPath();c.arc(x,y,2,0,Math.PI*2);c.fill()
    const n=1+Math.floor(rand()*3)
    for(let j=0;j<n;j++){
      const u=x+(rand()-.5)*128*(1+.4*kick),v=y+(rand()-.5)*128*(1+.4*kick)
      line(x,y,u,v);c.strokeRect(u-6,v-6,12,12)
    }
    if(cut&&i<6){
      const span=(i?58:145)*kick
      for(let j=0;j<3;j++){
        const a=x+(rand()-.5)*span*2,b=y+(rand()-.5)*span*2,L=8+rand()*30
        line(x,y,a,b,.85)
        c.strokeRect(a-L/2,b-L/2,L,L)
        line(a-L/2,b-L/2,a-L/2+6,b-L/2,2)
      }
      if(i<2){
        c.globalAlpha=.62
        line(x,y,x,i?0:h);line(x,y,i?w:0,y)
        c.globalAlpha=1
      }
    }
    if(!i||i%2||locked)text('x:'+pad(x)+'  y:'+pad(y),Math.max(6,Math.min(w-124,x-d)),Math.max(28,y-d-8))
  })
  const y=h*1078/1280,bar=y+Math.min(48,h*.04)
  c.textAlign='center'
  text(match?'MATCH FOUND':'NO MATCH',w/2,y,31,'Tall')
  c.strokeStyle=pink
  if(match)for(const d of [-1,1])line(w/2+96*d,y-10,w/2+117*d,y-10,4)
  for(let i=0;i<=40;i++){
    const x=w/2-150+7.5*i,l=i%5?5:10
    c.strokeStyle=white;line(x,bar-l,x,bar+l)
  }
  c.strokeStyle=pink
  const x=w/2-150+300*(match?1:phase)
  line(x,bar-14,x,bar+14,4)
  c.textAlign='left';text('SHOT '+pad(beat+1),26,inset+24,16)
  c.textAlign='right';text(pad(Math.floor(time))+':'+String(Math.floor(time%1*60)).padStart(2,'0'),w-26,inset+24,16)
  c.restore()
}
