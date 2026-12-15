import {Tracks} from '../tracking.js'
import {Space,createObject,labels,pose} from '../space.js'
import {hand,pair} from './sequence.mjs'
import assert from 'node:assert/strict'
const s=new Space(()=>{});s.resize(900,720)
let t=10
const run=(h,n=10)=>{for(let i=0;i<n;i++)s.update(h,t+=25)}
run(pair(280,510,'grab'));run(pair(240,560,'grab'));run(pair(240,560,'open'))
assert.equal(s.objects.length,1)
const cube=s.objects[0];assert.equal(cube.v.length,8)
run([hand(400,300,'grab')]);run([hand(240,200,'grab')]);run([hand(240,200)])
assert.equal(cube.x,240.5)
const z=cube.v[0].z
run([hand(240,200,'spin')]);run([hand(265,250,'spin')]);run([hand(265,250)])
assert.notEqual(cube.v[0].z,z)
let v=cube.v[0],x=v.x,pt={x:cube.x+v.x/(1+v.z/840),y:cube.y+v.y/(1+v.z/840)}
run([hand(pt.x,pt.y,'corner')]);run([hand(pt.x+50,pt.y,'corner')]);run([])
assert.notEqual(x,v.x)
run(pair(480,760,'four'),30);run(pair(480,760,'open'))
run(pair(480,760,'six'),30);run(pair(480,760,'open'))
assert.deepEqual(s.objects.map(o=>o.v.length),[8,4,6])
function toggle(scene,side='Right'){
  const fist=hand(100,300)
  for(const i of [8,12,16,20])fist[i].y=410
  for(let i=0;i<32;i++)scene.update([fist],t+=25,[side])
  for(let i=0;i<8;i++)scene.update([hand(100,300)],t+=25,[side])
}
run(pair(400,425,'all'));run(pair(200,625,'all'))
assert(s.burst);assert.equal(s.objects.length,0)
console.log('PASS cube, move, rotate, deform, quad, prism, scatter')
const fresh=new Space(()=>{});fresh.resize(900,720)
t=3000
const step=(h,n=10)=>{for(let i=0;i<n;i++)fresh.update(h,t+=25)}
step([hand(100,300,'grab')]);step([hand(100,300)])
assert.equal(fresh.objects.length,0)
step(pair(230,540,'open'));step(pair(230,540,'grab'));step(pair(230,540,'open'))
const obj=fresh.objects[0];const size=()=>Math.hypot(...Object.values(obj.v[0]))
const before=size();step(pair(360,420,'grab'));step(pair(320,490,'grab'));step(pair(320,490,'open'))
assert(size()>before)
step(pair(380,410,'open'));step(pair(200,625,'open'))
assert(fresh.burst)
console.log('PASS empty pinch, resize, five-tip split')
const scene=new Space(()=>{});scene.resize(900,720)
const show=(h,n=10)=>{for(let i=0;i<n;i++)scene.update(h,t+=25,['Right','Left'])}
for(const x of [180,690]){
  show(pair(x-90,x+90,'grab'));show(pair(x-90,x+90,'open'))
}
assert.equal(scene.objects.length,2)
show([hand(450,400,'grab')]);show([hand(450,400)])
assert.equal(scene.objects.length,2)
const wave=(from,dx,dy=0)=>{
 show([],14)
 for(let i=0;i<7;i++)show([hand(from+i*dx,300+i*dy)],1)
}
wave(200,2);wave(200,2,35)
assert(scene.objects.every(o=>!o.speed))
wave(200,36)
assert(scene.objects.every(o=>o.speed>0))
const start=scene.objects[0].speed
scene.advance(t);scene.advance(t+=50)
assert(scene.objects[0].speed<start)
wave(600,-38)
assert(scene.objects.every(o=>o.speed<0))
for(let i=0;i<190;i++)scene.advance(t+=50)
assert(scene.objects.every(o=>o.speed===0))
toggle(scene);assert(!scene.menu)
toggle(scene);assert(scene.menu)
const item=scene.layout()[0]
const aim=hand(item.x+30,item.y),pinch=hand(item.x,item.y,'grab')
show([aim]);assert.equal(scene.choice,0)
show([pinch]);assert.equal(scene.objects.length,2)
show([aim]);show([pinch]);assert.equal(scene.objects.length,3)
const heart=scene.objects.at(-1)
assert.equal(heart.jewel,0)
const x0=heart.x
show([hand(650,300,'grab')],4)
assert(heart.x>x0)
const triple=hand(660,310,'corner')
show([triple],4);assert.equal(scene.action.type,'grab')
scene.update([hand(500,500,'grab')],t+=30,['Left'])
assert.equal(heart.x,660.5)
show([aim],8)
assert.equal(scene.action,null)
const tracks=new Tracks()
const left=hand(210,330),right=hand(590,230)
tracks.update([left,right],['Left','Right'],0)
const ids=tracks.update([right,left],['Right','Left'],20)
assert.equal(ids.length,2)
assert.equal(ids[0].side,'Left')
assert.equal(tracks.update([right,right],['Right','Right'],40).length,1)
for(let i=0;i<labels.length;i++){
 const shape=createObject(i,{x:200,y:300},94)
 assert(shape.v.every(p=>Number.isFinite(p.x+p.y+p.z)))
 assert(shape.faces.every(f=>f.every(j=>shape.v[j])))
}
const cup=hand(605,420)
for(const p of cup)p.world={x:0,y:0,z:0}
for(const [j,i] of [5,9,13,17].entries()){
 const x=j-1.5
 cup[i].world={x,y:0,z:-2}
 cup[i+1].world={x,y:-.2,z:-3}
 cup[i+3].world={x,y:-1,z:-3.6}
}
cup[0].side='Right'
assert(pose(cup,1).cup)
show([cup],12);assert(scene.floating===heart)
scene.advance(t);scene.advance(t+=60)
assert(heart.x<660&&heart.speed>0)
show([aim],10);assert.equal(scene.floating,null)
console.log('PASS double fist, hover, two pinches, drag, fixed owner, palm, nine meshes, duplicate rejection')

show([cup],12)
assert.equal(scene.floating,heart)
const closed=hand(605,420)
for(const i of [8,12,16,20])closed[i].y=530
assert(pose(closed,1).fist)
show([closed],2)
assert.equal(scene.objects.length,3)
show([closed],12)
assert.equal(scene.objects.length,2)
assert(!scene.objects.includes(heart)&&!scene.burst&&!scene.first)
assert.equal(scene.dust.length,1)
show([aim]);show([closed])
assert(!scene.menu&&scene.first)
const sky=s.burst
const palm=pose(hand(210,330),'A')
sky.hands([palm],t+=1000)
sky.hands([pose(hand(250,330),'A')],t+=40)
assert(sky.yaw>0)
const grabs=x=>[pose(hand(x,300,'grab'),1),pose(hand(500,300,'grab'),2)]
sky.hands(grabs(200),t+=40)
sky.hands(grabs(100),t+=40)
assert(sky.zoom>1)
const target=sky.nodes.at(-1)
target.u=target.v=300
sky.visible=[target]
assert(!sky.tap(40,40,t))
assert(sky.tap(300,300,t))
assert.equal(sky.source,target)
assert(sky.nodes.every(n=>n===target||n.at>t&&n.at<sky.end&&n.parent.at<n.at))
assert(!sky.tap(300,300,t+25))
console.log('PASS single crush, separate menu, sky rotation, zoom, full chain')
const field=fresh.burst
const aimed=field.nodes[0]
aimed.u=270;aimed.v=300
field.visible=[aimed]
field.hands([pose(hand(300,300,'four'),1)],t+=1000)
assert.equal(field.focus,aimed)
field.hands([pose(hand(270,300,'grab'),1)],t+=40)
assert(!field.exploding)
field.hands([pose(hand(270,300,'grab'),1)],t+=100)
assert.equal(field.source,aimed)
const editor=new Space(()=>{})
editor.resize(720,1440)
const box=createObject(3,{x:360,y:720},132)
editor.objects=[box]
const gesture=(input,n)=>{for(let i=0;i<n;i++)editor.update(input,t+=25)}
gesture([hand(390,720,'four')],10)
assert(!editor.fx.selected)
gesture([hand(390,720,'four')],16)
assert.equal(editor.fx.selected.o,box)
const face=editor.fx.selected.first
const glitch=editor.fx.tiles[1]
gesture([hand(glitch.x+30,glitch.y,'four')],4)
gesture([hand(glitch.x,glitch.y,'grab')],5)
assert.equal(box.fx[face],1)
assert(!editor.action&&!editor.fx.selected)
gesture([hand(350,400)],4)
editor.tap(360,610)
const top=editor.fx.selected.first
assert.notEqual(top,face)
const blur=editor.fx.tiles[2]
editor.tap(blur.x,blur.y)
assert.equal(box.fx[top],2)
assert.equal(box.fx[face],1)
editor.tap(360,720)
const clear=editor.fx.tiles[0]
editor.tap(clear.x,clear.y)
assert.equal(box.fx[face],0)
assert.equal(box.fx[top],2)
editor.tap(360,610)
editor.tap(0,0)
assert.equal(box.fx[top],2)
editor.objects=[createObject(0,{x:360,y:720},120)]
editor.tap(360,740)
assert(editor.fx.selected.n>1)
editor.tap(glitch.x,editor.fx.tiles[1].y)
assert.equal(editor.objects[0].fx.filter(Boolean).length,editor.objects[0].faces.length/2)
console.log('PASS face dwell, pinch, independent effects, tap, reset, cancel, heart')

const {predict}=await import('../tracking.js')
const moving=new Tracks()
let meanError=0
for(let i=0;i<180;i++){
  const now=i*1000/60
  const path=ms=>360+115*Math.sin(ms*Math.PI/500)
  const h=hand(path(now),440)
  h[8].x+=2*Math.sin(i*8.6)
  const track=moving.update([h],['Right'],now)[0]
  if(i<10)continue
  const p=track.h[8],x=p.x
  const drawn=predict(p,1000/30,{})
  assert.equal(p.x,x)
  assert.equal(predict(p,180,{}).x,x)
  meanError+=Math.abs(drawn.x-path(now+1000/30)+30)
}
assert(meanError/170<9)
const crossing=new Tracks()
for(let i=0;i<25;i++){
  const a=hand(100+20*i,400),b=hand(580-20*i,480)
  const ordered=i%2===0
  const both=crossing.update(ordered?[a,b]:[b,a],ordered?['Right','Left']:['Left','Right'],i*17)
  if(i>0)assert.deepEqual(both.map(o=>o.id),[1,2])
}
console.log('PASS predicted trajectory, stale pose, crossing hand IDs')
