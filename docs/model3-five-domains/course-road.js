import * as T from 'three';

// The actor positions and pavement use the same arc-length road function.
export function buildCourseRoad(run){
  const root=new T.Group(),at=run.road,materials=new Map();
  function material(tint){
    if(!materials.has(tint))materials.set(tint,new T.MeshBasicMaterial({color:tint,side:T.DoubleSide}));
    return materials.get(tint);
  }
  function strip(l,r,start,end,y,c){
    const pts=[],indices=[],count=Math.max(1,Math.ceil((end-start)/2));
    for(let i=0;i<=count;i++){
      for(const side of [l,r]){const p=at(start+(end-start)*i/count,side);pts.push(p.x,(p.y||0)+y,p.z);}
      const j=i*2;if(i)indices.push(j-2,j-1,j,j,j-1,j+1);
    }
    const mesh=new T.BufferGeometry();mesh.setAttribute('position',new T.Float32BufferAttribute(pts,3));mesh.setIndex(indices);
    root.add(new T.Mesh(mesh,material(c)));
  }
  function put(geo,c,s,l,y){
    const p=at(s,l),m=new T.Mesh(geo,material(c));m.position.set(p.x,(p.y||0)+y,p.z);m.rotation.y=p.yaw;root.add(m);return m;
  }
  function box(w,h,d,c,s,l,y){return put(new T.BoxGeometry(w,h,d),c,s,l,y);}
  // Low-contrast survey grid on the ground outside the road.
  const terrain=new T.Mesh(new T.PlaneGeometry(520,520),new T.ShaderMaterial({
    vertexShader:`varying vec3 p;
      void main(){p=(modelMatrix*vec4(position,1.)).xyz;gl_Position=projectionMatrix*viewMatrix*vec4(p,1.);}`,
    fragmentShader:`varying vec3 p;
      void main(){
        vec2 grid=abs(fract(p.xz/2.5-.5)-.5)/max(fwidth(p.xz/2.5),vec2(.0001));
        float line=1.-min(min(grid.x,grid.y),1.);
        float point=1.-smoothstep(.35,1.8,length(grid));
        float k=1.-smoothstep(20.,88.,distance(cameraPosition,p));
        vec3 c=vec3(.004,.009,.018)+k*(vec3(.003,.007,.011)+vec3(.016,.035,.052)*(line*.63+point*1.5));
        gl_FragColor=vec4(c,1.);
        #include <colorspace_fragment>
      }`
  }));
  terrain.rotation.x=-Math.PI/2;terrain.position.set(50,-.17,-16);root.add(terrain);
  const white=0xcad7e0;
  const spans=run.prop==='crossing'?[[-28,run.mark-2.35],[run.mark+2.35,158]]:[[-28,158]];
  strip(6.52,-2.92,-28,158,-.075,0x162838);
  strip(5.82,-2.22,-28,158,-.02,0x334454);
  for(const [start,end] of spans){
    for(const l of [-1.88,5.48]){
      const dir=Math.sign(l),rail=l+dir*.64;
      strip(l+.052,l-.052,start,end,.008,white);
      strip(rail+.13,rail-.13,start,end,.055,0x516e86);
      strip(rail+.035,rail-.035,start,end,.066,0x72bfd6);
      strip(rail+dir*.94,rail+dir*.90,start,end,-.08,0x254657);
    }
  }
  for(let s=-25;s<152;s+=7)strip(1.86,1.74,s,s+3,.012,white);
  const post=new T.BoxGeometry(.115,.55,.115),light=new T.BoxGeometry(.14,.13,.14);
  for(let s=-25;s<155;s+=6){
    if(run.prop==='crossing'&&Math.abs(s-run.mark)<3)continue;
    for(const l of [-2.52,6.12]){
      put(post,0x7891a6,s,l,.29);put(light,0x70e4fa,s,l,.61);
    }
  }
  function sign(s,l,text){
    const p=at(s,l),cv=document.createElement('canvas');cv.width=256;cv.height=112;
    const ctx=cv.getContext('2d'),texture=new T.CanvasTexture(cv);texture.colorSpace=T.SRGBColorSpace;
    const panel=new T.Sprite(new T.SpriteMaterial({map:texture,depthWrite:false}));
    panel.scale.set(2.4,1.05,1);panel.position.set(p.x,(p.y||0)+2.1,p.z);root.add(panel);box(.10,1.8,.10,0x758b98,s,l,.9);
    let last;
    function set(value){
      if(value===last)return;last=value;ctx.fillStyle='#143145';ctx.fillRect(0,0,256,112);
      ctx.fillStyle='#ecfcff';ctx.textAlign='center';ctx.textBaseline='middle';ctx.font='bold 49px sans-serif';ctx.fillText(value,128,57,246);texture.needsUpdate=true;
    }
    set(text);return set;
  }
  let update=()=>{};
  switch(run.prop){
    case 'signal':{
      strip(1.65,-1.72,5,5.32,.025,white);
      const lamp=put(new T.SphereGeometry(.40,16,12),0xde5053,run.mark,-2.8,2.5);
      box(.12,2.3,.12,0x546770,run.mark,-2.8,1.15);
      update=a=>{lamp.material=material(a.light?0x51df84:0xde5053);};break;
    }
    case 'stop':
      strip(1.74,-1.82,run.mark,run.mark+.36,.025,white);
      for(let l=-1.6;l<1.7;l+=.64)strip(l+.34,l,run.mark+1.1,run.mark+3.3,.025,white);
      sign(run.mark,-2.85,'停车线');break;
    case 'distance':for(let s=0;s<=110;s+=10){strip(-1.1,-1.68,s,s+.15,.025,white);sign(s,-3.0,s+' m');}break;
    case 'hill':sign(9,-2.8,'上坡');sign(37,-2.8,'13%');sign(65,-2.8,'平路');break;
    case 'landmark':for(const s of [18,45,69]){sign(s,-2.9,s+' m');strip(1.6,-1.7,s,s+.15,.025,0x85d4ec);}break;
    case 'works':
      sign(20,-2.9,'前方施工');
      for(let s=run.mark-11;s<run.mark+18;s+=2.5){const l=-1.8+.7*Math.min(1,(s-run.mark+11)/12);put(new T.ConeGeometry(.24,.8,10),0xfc892e,s,l,.40);}
      break;
    case 'screen':box(12,2.3,.22,0x8897a2,31,2,1.15);break;
    case 'crossing':{
      box(4.55,.055,48,0x334454,run.mark,0,.001);
      for(const l of [-13,16.6])for(const edge of [-2,2])box(.11,.016,21,white,run.mark+edge,l,.035);
      strip(1.7,-1.75,run.mark-5,run.mark-4.8,.035,white);sign(run.mark-6,-2.9,'让行');break;
    }
    case 'limit':{
      const set=sign(run.mark,-2.85,'40');update=a=>set(String(a.limit));break;
    }
  }
  // Draw the stationary markings, bollards and curbs in one pass.
  const vertices=[],colors=[],baked=new Set(),pt=new T.Vector3();
  for(const piece of root.children.slice()){
    if(!piece.isMesh||piece===terrain||piece.geometry.type==='SphereGeometry')continue;
    piece.updateMatrix();
    const {index,attributes}=piece.geometry,position=attributes.position;
    for(let i=0;i<(index?.count??position.count);i++){
      pt.fromBufferAttribute(position,index?index.getX(i):i).applyMatrix4(piece.matrix);
      vertices.push(pt.x,pt.y,pt.z);colors.push(...piece.material.color.toArray());
    }
    piece.removeFromParent();baked.add(piece.geometry);
  }
  for(const geometry of baked)geometry.dispose();
  const road=new T.BufferGeometry();
  road.setAttribute('position',new T.Float32BufferAttribute(vertices,3));
  road.setAttribute('color',new T.Float32BufferAttribute(colors,3));
  // Fine, world-locked road grain, filtered at a distance to avoid crawling in the camera inset.
  const pavement=new T.ShaderMaterial({
    vertexColors:true,toneMapped:false,side:T.DoubleSide,
    vertexShader:`varying vec3 pos,tint;
      void main(){
        tint=color;pos=(modelMatrix*vec4(position,1.)).xyz;
        gl_Position=projectionMatrix*viewMatrix*vec4(pos,1.);
      }`,
    fragmentShader:`varying vec3 pos,tint;
      float random2(vec2 p){
        vec3 r=fract(p.xyx*vec3(.1031,.103,.0973));r+=dot(r,r.yzx+33.33);
        return fract((r.x+r.y)*r.z);
      }
      float grain(vec2 p){
        vec2 u=floor(p),f=fract(p);f=f*f*(3.-2.*f);
        return mix(mix(random2(u),random2(u+vec2(1.,0.)),f.x),
          mix(random2(u+vec2(0.,1.)),random2(u+1.),f.x),f.y)-.5;
      }
      void main(){
        vec3 c=tint;
        float dist=distance(cameraPosition,pos);
        if(tint.b<.17&&tint.g>.019){
          float fade=1.-smoothstep(.009,.048,length(fwidth(pos.xz)));
          float chips=grain(pos.xz*46.)*.25+grain(pos.xz*19.)*.18;
          float body=grain(pos.xz*.77)*.12+grain(pos.xz*2.8)*.08;
          float shine=pow(1.-clamp(abs(cameraPosition.y-pos.y)/max(dist,.1),0.,1.),5.);
          c=tint*(.70+chips*fade+body)+shine*vec3(.026,.045,.072);
        }
        gl_FragColor=vec4(mix(c,vec3(.005,.012,.025),smoothstep(37.,108.,dist)),1.);
        #include <colorspace_fragment>
      }`
  });
  root.add(new T.Mesh(road,pavement));
  return {root,update,dispose(){
    const gs=new Set(),ms=new Set(materials.values());root.traverse(o=>{if(o.isMesh)gs.add(o.geometry);if(o.material)ms.add(o.material);});
    for(const g of gs)g.dispose();for(const m of ms){m.map?.dispose();m.dispose();}root.removeFromParent();
  }};
}
