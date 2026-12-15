const vertex=`
attribute vec3 pos,normal;
attribute float effect;
varying mediump float fx;
uniform vec2 viewport,center;
uniform mat3 rotation;
uniform float size,focal; uniform mediump float line;
varying mediump vec3 N;
void main(){
  vec3 p=rotation*pos*size;
  float w=1.0+p.z/focal;
  vec2 xy=(center*2.0/viewport-1.0)*w+2.0*p.xy/viewport;
  gl_Position=vec4(xy.x,-xy.y,p.z/focal-line*.00025,w);
  N=rotation*normal;fx=effect;
}`
const fragment=`
precision mediump float;
varying mediump vec3 N;
uniform vec4 tint;
uniform sampler2D cameraTex;
uniform vec2 pixels;
uniform float tick;
varying mediump float fx;
vec3 cameraAt(vec2 uv){return texture2D(cameraTex,uv).rgb;}
vec3 filterFace(vec2 uv){
  if(fx<1.5){
    float band=floor(uv.y*pixels.y/13.);
    float k=fract(sin(dot(vec2(band,mod(tick,120.)),vec2(4.3,1.71)))*378.);
    uv.x+=step(.71,k)*(k-.85)*.64;
    vec2 shift=vec2(5./pixels.x,0.);
    return vec3(cameraAt(uv+shift).r,cameraAt(uv).g,cameraAt(uv-shift).b);
  }
  if(fx<2.5){
    vec3 sum=vec3(0.);
    for(int i=-2;i<=2;i++)for(int j=-2;j<=2;j++){
      vec2 d=vec2(float(i),float(j));
      sum+=cameraAt(uv+d*3.5/pixels)*(3.-abs(d.x))*(3.-abs(d.y));
    }
    return sum/81.;
  }
  if(fx<3.5)return cameraAt((floor(uv*pixels/15.)+.5)*15./pixels);
  vec3 col=cameraAt(uv);
  if(fx<4.5)return 1.-col;
  return vec3(dot(col,vec3(.299,.587,.114)));
}
uniform float line,heart;
void main(){
  if(fx>.5){
    vec2 uv=gl_FragCoord.xy/pixels;
    gl_FragColor=vec4(filterFace(vec2(uv.x,1.-uv.y)),1.);
    return;
  }
  vec3 n=normalize(N);
  float l=max(0.,dot(n,normalize(vec3(-.44,-.72,-.58))));
  vec3 rgb=tint.rgb*(.43+.75*l);
  if(heart>.5){
    float gloss=pow(max(0.,dot(n,normalize(vec3(-.24,-.46,-.86)))),32.);
    float rim=pow(1.-abs(n.z),3.);
    rgb=vec3(.48,.004,.035)+vec3(.64,.042,.054)*l+vec3(.76,.52,.45)*gloss+vec3(.45,.065,.09)*rim;
  }
  if(line>.5)rgb=tint.rgb;
  gl_FragColor=vec4(rgb,tint.a);
}`
function geometry(o){
  const tri=[],lines=[],v=o.v,smooth=o.jewel===0
  const normals=smooth?v.map(()=>[0,0,0]):null
  const faces=o.faces.map(f=>{
    const a=v[f[0]],b=v[f[1]],c=v[f[2]]
    const x=b.x-a.x,y=b.y-a.y,z=b.z-a.z,u=c.x-a.x,w=c.y-a.y,h=c.z-a.z
    const n=[y*h-z*w,z*u-x*h,x*w-y*u]
    if(smooth)for(const i of f)for(let k=0;k<3;k++)normals[i][k]+=n[k]
    return n
  })
  if(smooth)for(const n of normals){
    const len=Math.hypot(...n)||1
    for(let i=0;i<3;i++)n[i]/=len
  }
  o.faces.forEach((f,i)=>{
    for(let j=2;j<f.length;j++)for(const k of [f[0],f[j-1],f[j]]){
      const p=v[k];tri.push(p.x,p.y,p.z,...(smooth?normals[k]:faces[i]),o.fx?.[i]||0)
    }
  })
  if(!smooth)for(const edge of o.edges)for(const i of edge){
    const p=v[i];lines.push(p.x,p.y,p.z,0,0,-1,0)
  }
  return new Float32Array(tri.concat(lines))
}
const identity=[1,0,0,0,1,0,0,0,1]
export function renderer(canvas){
  const g=canvas.getContext('webgl',{antialias:true,preserveDrawingBuffer:true,alpha:true})
  if(!g)return null
  const program=g.createProgram()
  for(const [type,src] of [[g.VERTEX_SHADER,vertex],[g.FRAGMENT_SHADER,fragment]]){
    const shader=g.createShader(type)
    g.shaderSource(shader,src);g.compileShader(shader)
    if(!g.getShaderParameter(shader,g.COMPILE_STATUS))throw Error(g.getShaderInfoLog(shader))
    g.attachShader(program,shader);g.deleteShader(shader)
  }
  g.linkProgram(program)
  if(!g.getProgramParameter(program,g.LINK_STATUS))throw Error(g.getProgramInfoLog(program))
  g.useProgram(program)
  const u={}
  for(const s of ['viewport','center','rotation','size','focal','line','tint','heart','pixels','tick'])u[s]=g.getUniformLocation(program,s)
  const pos=g.getAttribLocation(program,'pos'),normal=g.getAttribLocation(program,'normal')
  const effect=g.getAttribLocation(program,'effect')
  g.enableVertexAttribArray(effect)
  g.bindTexture(g.TEXTURE_2D,g.createTexture())
  for(const param of [g.TEXTURE_WRAP_S,g.TEXTURE_WRAP_T])g.texParameteri(g.TEXTURE_2D,param,g.CLAMP_TO_EDGE)
  g.texParameteri(g.TEXTURE_2D,g.TEXTURE_MIN_FILTER,g.LINEAR)
  g.texImage2D(g.TEXTURE_2D,0,g.RGBA,1,1,0,g.RGBA,g.UNSIGNED_BYTE,null)
  g.enableVertexAttribArray(pos);g.enableVertexAttribArray(normal)
  g.enable(g.BLEND);g.blendFuncSeparate(g.SRC_ALPHA,g.ONE_MINUS_SRC_ALPHA,g.ONE,g.ONE_MINUS_SRC_ALPHA)
  g.depthFunc(g.LEQUAL)
  const cache=new Map()
  return (list,w,h,texture,time)=>{
    if(texture)g.texImage2D(g.TEXTURE_2D,0,g.RGBA,g.RGBA,g.UNSIGNED_BYTE,texture)
    g.uniform2f(u.pixels,w,h);g.uniform1f(u.tick,Math.floor(time/83)%120)
    if(g.isContextLost())return false
    if(canvas.width!==w||canvas.height!==h){canvas.width=w;canvas.height=h}
    canvas.hidden=!list.length
    g.viewport(0,0,w,h);g.uniform2f(u.viewport,w,h)
    g.clear(g.COLOR_BUFFER_BIT|g.DEPTH_BUFFER_BIT)
    for(const [o,item] of cache)if(!list.includes(o)){g.deleteBuffer(item.buffer);cache.delete(o)}
    for(const o of list){
      let item=cache.get(o)
      if(!item){item={buffer:g.createBuffer()};cache.set(o,item)}
      g.bindBuffer(g.ARRAY_BUFFER,item.buffer)
      if(!item.count||o.changed){
        o.matrix=identity.slice()
        const data=geometry(o)
        g.bufferData(g.ARRAY_BUFFER,data,g.STATIC_DRAW)
        item.count=data.length/7;item.lines=o.jewel===0?0:o.edges.length*2
        o.changed=false
      }
      g.vertexAttribPointer(pos,3,g.FLOAT,false,28,0)
      g.vertexAttribPointer(normal,3,g.FLOAT,false,28,12)
      g.vertexAttribPointer(effect,1,g.FLOAT,false,28,24)
      g.uniform2f(u.center,o.x,o.y)
      g.uniformMatrix3fv(u.rotation,false,o.matrix||identity)
      g.uniform1f(u.size,o.size||1)
      g.uniform1f(u.focal,o.focal||840)
      g.uniform1f(u.heart,o.jewel===0?1:0)
      g.uniform1f(u.line,0)
      g.enable(g.DEPTH_TEST)
      if(o.solid)g.enable(g.CULL_FACE)
      else g.disable(g.CULL_FACE)
      const tint=o.jewel===1?[1,.71,.12,1]:o.jewel===2?[.73,.34,1,1]:
        o.jewel===0?[1,0,0,1]:o.active?[.39,1,.55,.44]:[.32,.86,1,.34]
      g.uniform4fv(u.tint,tint)
      g.drawArrays(g.TRIANGLES,0,item.count-item.lines)
      if(item.lines){
        g.uniform1f(u.line,1)
        g.uniform4fv(u.tint,o.active?[.7,1,.56,1]:o.jewel!==undefined?[1,.94,1,.45]:[.75,.97,1,.96])
        g.drawArrays(g.LINES,item.count-item.lines,item.lines)
      }
    }
    return true
  }
}
