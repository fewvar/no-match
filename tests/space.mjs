import {Space} from '../space.js'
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
let v=cube.v[0],x=v.x,pt={x:cube.x+v.x/(1+v.z/1900),y:cube.y+v.y/(1+v.z/1900)}
run([hand(pt.x,pt.y,'corner')]);run([hand(pt.x+50,pt.y,'corner')]);run([])
assert.notEqual(x,v.x)
run(pair(480,760,'four'),30);run(pair(480,760,'open'))
run(pair(480,760,'six'),30);run(pair(480,760,'open'))
assert.deepEqual(s.objects.map(o=>o.v.length),[8,4,6])
for(const [x,y] of [[100,550],[250,620],[330,500],[100,550]]){
 run([hand(x,y,'grab')]);run([hand(x,y)])
}
assert.equal(s.objects.at(-1).v.length,3)
run(pair(400,425,'all'));run(pair(200,625,'all'))
assert(s.burst);assert.equal(s.objects.length,0)
console.log('PASS cube, move, rotate, deform, quad, prism, custom triangle, scatter')
const fresh=new Space(()=>{});fresh.resize(900,720)
t=3000
const step=(h,n=10)=>{for(let i=0;i<n;i++)fresh.update(h,t+=25)}
step([hand(100,300,'grab')]);step([hand(100,300)])
assert.equal(fresh.draft.length,1)
const fist=hand(100,300);for(const i of [8,12,16,20])fist[i].y=410
step([fist],20);assert(!fresh.draft.length)
step(pair(230,540,'open'));step(pair(230,540,'grab'));step(pair(230,540,'open'))
const obj=fresh.objects[0];const size=()=>Math.hypot(...Object.values(obj.v[0]))
const before=size();step(pair(360,420,'grab'));step(pair(320,490,'grab'));step(pair(320,490,'open'))
assert(size()>before)
step(pair(380,410,'open'));step(pair(200,625,'open'))
assert(fresh.burst)
console.log('PASS cancel, resize, five-tip split')
