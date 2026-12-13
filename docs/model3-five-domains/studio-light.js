// The Blender studio is Z up. Keep the catalogue, cameras and picking in Three.js Y up.
const coords = `
vec3 blender(vec3 p){return vec3(p.x,-p.z,p.y);}`;

const film = `
uniform highp sampler3D curve;
uniform sampler2D atlas;
vec3 grade(vec3 rgb){
    vec3 x=clamp((log2(max(rgb,vec3(.00001526)))+16.)/24.,0.,1.);
    return texture(curve,(x*31.+.5)/32.).rgb;
}
vec3 sweep(vec2 coord){
    vec2 p=vec2(clamp(coord.x,.00131,.99869)*384./896.,coord.y);
    vec3 rgb=texture2D(atlas,p).rgb;
    return rgb*rgb;
}
`;

// Use one GLSL program for the road, X-ray, turntable and every surface
// finish. Three.js does not need separate fog, side or light permutations.
export const finishVertex = `
precision highp float;
uniform mat4 modelMatrix,viewMatrix,projectionMatrix;
uniform vec3 cameraPosition;
uniform bool isOrthographic;
in vec3 position,normal;
in vec2 uv;
#ifdef USE_INSTANCING
in mat4 instanceMatrix;
#endif
#define varying out
`+coords+`
uniform mat4 vehicle;
varying vec3 worldp,normalw,sight;
varying vec2 tex;
void main(){
    vec4 local=vec4(position,1.);
    #ifdef USE_INSTANCING
        local=instanceMatrix*local;
    #endif
    vec4 wp=modelMatrix*local;
    // Nodes use only translations, rotations and uniform scale. Instance arrays use translations.
    worldp=blender((vehicle*wp).xyz);
    normalw=normalize(blender(mat3(vehicle)*mat3(modelMatrix)*normal));
    vec3 viewRay=isOrthographic?vec3(viewMatrix[0].z,viewMatrix[1].z,viewMatrix[2].z):cameraPosition-wp.xyz;
    sight=blender(mat3(vehicle)*viewRay);
    tex=uv;
    gl_Position=projectionMatrix*viewMatrix*wp;
}`;

export const finishFragment = `
precision highp float;
precision highp int;
#define varying in
#define texture2D texture
out vec4 resultColor;
`+film+`
varying vec3 worldp,normalw,sight;
varying vec2 tex;
uniform vec3 baseColor,signalTint;
uniform float roughness,metallic,amber,expose,screenFace,brake;
uniform float visibility,signalLevel,context,xray,macro;
uniform int mode;
uniform sampler2D screenMap;
uniform vec4 cards[50];
uniform int cardCount;
#define sat(x) clamp(x,0.,1.)
const vec3 cool=vec3(.82,.913,1.);
const vec3 warm=vec3(1.,.973,.945);
float p2(float x){return x*x;}
float p5(float x){return x*x*x*x*x;}
float softened(float x){x=sat(x);return x*x*x*(10.+x*(-15.+6.*x));}
float cardLight(vec2 hit,float blur,vec2 radius,vec2 size){
    vec2 g=min(vec2(2.6),max(vec2(.00003),blur*size));
    vec2 lo=radius-g;
    vec2 f=(1.+g-hit)/(1.+g-lo);
    float visibility=softened(f.x)*softened(f.y);
    return visibility/(1.+.7*dot(g,g));
}
// Both paint lobes see the same ray and light-card intersections. Trace once,
// then integrate only the different blur widths at each hit.
vec3 env(vec3 p,vec3 r,float blur,float extra,out vec3 secondary) {
    vec3 result=vec3(.032,.039,.051);
    // Sample the Blender sweep where the reflected ray reaches the studio floor or back wall.
    float down=smoothstep(.0,.32,-r.z);
    float tFloor=(p.z+.0015)/max(.0001,-r.z);
    float tBack=(7.8-p.y)/max(.0001,r.y);
    vec2 gnd=p.xy+r.xy*min(tFloor,20.);
    vec2 wall=p.xz+r.xz*min(tBack,20.);
    vec3 floorLight=sweep((gnd+vec2(16.,12.))/32.);
    vec3 wallLight=sweep((wall+vec2(16.,18.512389))/32.);
    float ambientMask=smoothstep(.85,1.38,max(abs(gnd.x)*.44,abs(gnd.y)));
    result=mix(result,floorLight*(.08+.69*ambientMask),down);
    float back=smoothstep(.09,.57,r.y)*smoothstep(-.85,.6,wall.y)*(1.-smoothstep(4.0,8.0,wall.y));
    result=mix(result,wallLight*.64,back);
    secondary=result;
    for(int i=0;i<cardCount;++i) {
        vec4 cen=cards[5*i];
        vec4 z=cards[5*i+1];
        vec4 X=cards[5*i+2];
        vec4 Y=cards[5*i+3];
        vec3 L=cards[5*i+4].rgb;
        float mu=dot(r,z.xyz);
        if(mu>=-.0002)continue;
        float depth=dot(cen.xyz-p,z.xyz)/mu;
        if(depth<.0)continue;
        vec3 hit=p+r*depth-cen.xyz;
        vec2 uv=abs(vec2(dot(hit,X.xyz),dot(hit,Y.xyz)));
        vec2 radius=vec2(cen.w,z.w),size=vec2(X.w,Y.w);
        result=mix(result,L,cardLight(uv,abs(blur*depth),radius,size));
        if(extra>0.)secondary=mix(secondary,L,cardLight(uv,extra*depth,radius,size));
    }
    return result;
}
float softLight(vec3 n,vec3 p,vec3 center,float gain,float width){
    vec3 h=center-p;
    float rr=dot(h,h);
    float dp=dot(n,normalize(h));
    float q=sat((dp+width)/(1.+width));
    return gain*q*q*(2.-q)/(rr+6.);
}
vec3 irradiance(vec3 p,vec3 n) {
    vec3 d=vec3(.074,.082,.095)+vec3(.12,.124,.13)*(.5+.5*n.z);
    d+=warm*softLight(n,p,vec3(-.5,.1,5.3),15.3,.46);
    d+=cool*softLight(n,p,vec3(-.5,-4.2,4.5),17.,.4);
    d+=cool*softLight(n,p,vec3(-1.5,3.,3.8),23.5,.24);
    d+=warm*softLight(n,p,vec3(5.,-1.35,3.15),11.7,.38);
    d+=cool*softLight(n,p,vec3(-4.8,.45,2.4),6.15,.25);
    return d;
}
void main(){
    vec3 p=worldp;
    vec3 v=normalize(sight);
    vec3 n=normalize(normalw);
    if(dot(n,v)<.0)n=-n;
    vec3 r=reflect(-v,n);
    float cosNV=sat(dot(n,v)), graz=p5(1.-cosNV);
    float working=mix(clamp(mix(tex.x,tex.y,expose),.0,1.),1.,expose*.35);
    float ao=mix(.136,1.,pow(working,.64));
    float ground=smoothstep(-.015,.255,p.z);
    ao*=mix(.60+.40*ground,1.,expose);
    vec3 base=baseColor;
    float metallicity=metallic;
    float rough=roughness;
    vec3 c=vec3(0.);
    float alpha=1.;
    vec3 second;
    float width=screenFace>0.?.057:mode==1?.022:mode>=2&&mode<=6?.018:mode==8?.02:rough*rough*1.47;
    vec3 primary=env(p,r,width,mode==1?.163:mode==9?.015:0.,second);
    if(mode==1){
        // Two specular lobes on the coloured ground coat and its dielectric clearcoat.
        vec3 sharp=primary;
        vec3 broad=second;
        vec3 e=irradiance(p,n);
        vec3 lacquer=mix(vec3(.31,.008,.012),vec3(.415,.014,.019),smoothstep(.18,.72,1.-cosNV));
        lacquer=mix(lacquer,vec3(.093,.002,.004),smoothstep(.72,1.,1.-cosNV));
        if(amber>.5)lacquer=vec3(.96,.29,.024)*(.88+.22*cosNV);
        float facing=.056+.62*graz;
        vec3 scatter=(.71*e+.74*broad+.124)*lacquer;
        vec3 softstrip=vec3(.19,.188,.175)*exp(-13.*p2(r.z-.31))*(1.-smoothstep(-1.,-.6,r.y));
        c=mix(scatter,sharp+softstrip,facing)*mix(.24,1.,ao);
        c+=.023*broad*ao;
        c+=.035*cool*ao*smoothstep(.56,.99,n.z)*(.28+.72*graz);
        c*=mix(.58,1.,smoothstep(.165,.62,p.z));
    } else if(mode>=2&&mode<=6){
        // Thin tinted glass and polycarbonate; transparent surfaces are rasterised back to front.
        vec3 film=primary;
        float F=.067+.56*graz;
        if(mode==2)alpha=.55;
        if(mode==3)alpha=.71;
        if(mode==4)alpha=.96;
        if(mode==5)alpha=.091;
        if(mode==6)alpha=.16;
        alpha=sat(alpha+(1.-alpha)*F);
        c=(vec3(.0038,.0061,.0081)*alpha+(F+.015)*film*vec3(.68,.76,.86))/alpha;
        if(mode==5)c*=.62;
        if(mode==6)c=vec3(.024,.001,.001)+c*.46;
    } else if(mode==7){
        c=vec3(2.44,2.97,3.5);
    } else if(mode==8){
        c=vec3(1.21,.006,.002)+.033*primary;
    } else {
        vec3 e=irradiance(p,n);
        vec3 s=primary;
        s=mix(s,e*.55,smoothstep(.22,.86,rough)*.86);
        vec3 f0=mix(vec3(.04),base,metallicity);
        vec3 F=f0+(max(vec3(1.-rough),f0)-f0)*graz;
        c=e*(1.-metallicity)*base*(1.-F)+F*s;
        c+=base*(.49*metallicity+.038)*e;
        if (mode==9) {c*=.57;c+=second*(.023+.48*graz);}
        if (mode==10) {c=(c*.56+base*.44)*.61;}
        if (mode==11) {c=(e*base*1.15+.022*s+.007)*(1.-.13*rough);}
        if (mode==12) {c=s*baseColor+.026*e;}
        if (mode==13) {c=base*(.73*e+.62*s)+.013*s;}
        c*=ao;
        if(mode==10)c*=vec3(.68,.865,.95);
    }
    if(screenFace>0.)c=texture2D(screenMap,tex).rgb*.92+.06*primary;
    if(mode==8)c=brake>.5?vec3(6.0,.035,.010)+c*.26:c*.48;
    if(macro>.5){
        // Broad, warm front strip and cool rim for the electronics table.
        vec3 key=normalize(vec3(.20,-.69,.42));
        float wrap=.5+.5*dot(n,key);
        float band=exp(-14.*p2(r.z-.16))*smoothstep(-.98,.32,-r.y);
        vec3 sheen=vec3(.72,.81,1.)*band+warm*.47*pow(max(dot(v,n),.0),8.);
        vec3 rim=vec3(.195,.23,.295)*pow(1.-cosNV,3.);
        c+=base*(.118+.28*wrap)+sheen*mix(vec3(.035),base*.37,metallic)+rim;
        c*=mix(.82,1.14,smoothstep(-.18,.61,worldp.x-.34*worldp.y-.55));
        c*=1.+.27*wrap;
    }
    // Colour cues retain the material's Fresnel response and relief.
    float lightness=dot(c,vec3(.25,.65,.10));
    if(signalLevel>0.)c=mix(c,signalTint*(.24+lightness*2.0)+c*.32,signalLevel);
    if(context>.5)c=mix(c,vec3(.62,.78,.93)*(.06+lightness),.62);
    if(xray>.5){
        float glint=pow(1.-cosNV,2.);
        c=mix(c,vec3(.125,.32,.50)*(.43+lightness+glint*1.8),.60);
        alpha=.46+glint*1.8;
    }
    resultColor=vec4(grade(c),clamp(alpha*visibility,0.,1.));
}
`;

export const backdropVertex = coords + `
varying vec3 eye,ray;
varying vec2 frame;
void main(){
    eye=blender(cameraPosition);
    frame=uv;
    vec3 r=vec3(position.x/projectionMatrix[0][0],position.y/projectionMatrix[1][1],-1.);
    ray=blender(r*mat3(viewMatrix));
    gl_Position=vec4(position.xy,1.,1.);
}`;
export const backdropFragment = film + `
varying vec3 eye,ray;
varying vec2 frame;
uniform float fullCar,chassis,plates;
float hash(vec2 p){
    vec3 v=fract(vec3(p.xyx)*vec3(.1031,.103,.0973));
    v+=dot(v,v.yzx+33.33);
    return fract((v.x+v.y)*v.z);
}
float noise(vec2 p){
    vec2 i=floor(p),t=fract(p);t=t*t*(3.-2.*t);
    return mix(mix(hash(i),hash(i+vec2(1.,.0)),t.x),mix(hash(i+vec2(.0,1.)),hash(i+vec2(1.)),t.x),t.y);
}
void main(){
    // Intersect the photographic sweep used by the Blender scene: floor, three-metre radius and wall.
    vec3 d=normalize(ray);
    vec2 m=frame-.5;
    vec3 backdrop=mix(vec3(.061,.087,.125),vec3(.185,.229,.292),exp(-3.7*dot(m,m))+.2*m.y);
    if(plates>.5&&eye.z>.535&&d.z<-.0001){
        // The middle cooling plate and the two boards are suspended just above the table.
        vec2 point=(eye+d*(.535-eye.z)/d.z).xy-vec2(.73,-.375);
        vec2 left=point+vec2(.269,0.),right=point-vec2(.269,0.);
        left=mat2(.875,.485,-.485,.875)*left;
        right=mat2(-.139,-.990,.990,-.139)*right;
        vec2 q0=point*vec2(22.,6.),q1=left*vec2(19.,6.),q2=right*vec2(19.,6.);
        float shadow=exp(-dot(q0,q0))+exp(-dot(q1,q1))+exp(-dot(q2,q2));
        float pool=exp(-dot(point,point)*3.9);
        vec3 table=vec3(.095,.12,.149)*(.23+pool*1.45+.18*tanh(point.x*3.));
        backdrop=mix(backdrop,table*(1.-.72*shadow),smoothstep(.01,.12,-d.z));
    }
    if(fullCar<.001 || eye.z<=.001){
        gl_FragColor=vec4(grade(backdrop),1.);return;
    }
    float zFloor=-.0015;
    float t=(-eye.z+zFloor)/min(-.00001,d.z);
    vec3 hit=eye+t*d;
    vec3 fN=vec3(0.,0.,1.);
    if(d.y>.0001&&(hit.y>4.8 || d.z>=0.)){
        vec2 centre=vec2(4.8,2.9985);
        vec2 o=eye.yz-centre;
        vec2 v=d.yz;
        float a=dot(v,v),b=dot(o,v),c=dot(o,o)-9.;
        float tmax=(7.8-eye.y)/d.y;
        t=(-b+sqrt(max(0.,b*b-a*c)))/a;
        if ((eye.z+tmax*d.z)>2.9985 || t<0.) {
            t=tmax;
            fN=vec3(0.,-1.,0.);
        } else fN=normalize(vec3(0.,centre-(eye.yz+d.yz*t)));
        hit=eye+d*t;
    }
    // Muted grey seamless wall with cool silhouette light and a dim floor reflection.
    vec2 p=hit.xy;
    float fleck=(noise(p*1.52)-.5)*.091+(noise(p*4.13)-.5)*.037+(noise(p*14.)-.5)*.019+(noise(p*68.)-.5)*.012;
    float dist=length(p*vec2(.205,.20));
    float falloff=exp(-dist*dist*.5);
    float wash=exp(-pow(abs((p.x+4.61)*.242),2.0)-pow(abs((hit.z-1.29)*.6),2.0));
    float pool=exp(-dot((p-vec2(-1.4,1.8))*.265,(p-vec2(-1.4,1.8))*.265));
    vec3 grey=vec3(.77,.85,1.);
    float rim=.04+.22*falloff+.175*pool;
    vec3 L=grey*(.013+wash*.66+rim*.17);
    vec3 concrete=vec3(.903,.95,1.)*(rim+.115);
    vec3 lit=mix(L,concrete,smoothstep(.0,1.,fN.z));
    float arc=(hit.y<=4.8?hit.y:hit.z<2.9985?4.8+3.*atan(hit.y-4.8,2.9985-hit.z):9.512389+hit.z-2.9985);
    vec3 bake=sweep(vec2(hit.x+16.,arc+12.)/32.);
    lit=mix(lit*vec3(.78,.89,1.),bake*vec3(.984,.937,.89),.66)+.017*fN.z*grey;
    vec2 shadowUV=p/vec2(8.,6.)+.5;
    vec2 shadows=texture2D(atlas,vec2((384.+clamp(shadowUV.x,.001,.999)*512.)/896.,shadowUV.y)).rg;
    float occlusion=mix(shadows.r,shadows.g,chassis);
    float att=1.-smoothstep(.428,.5,max(abs(shadowUV.x-.5),abs(shadowUV.y-.5)));
    float shadow=1.-min(1.,pow(max(0.,occlusion),1.19)*1.016)*att;
    vec2 dp=abs(p)-vec2(1.4375,.792);
    dp*=vec2(6.6,6.5);
    float black=exp(-dot(dp,dp));
    lit*=1.+fleck;
    lit*=.027+.973*max(.0,shadow)*(1.-.77*black);
    if(d.y<=.0001)lit=mix(lit,backdrop,smoothstep(-.19,0.,d.z));
    float vignette=.952+.048*pow(max(.0,16.*frame.x*frame.y*(1.-frame.x)*(1.-frame.y)),.63);
    gl_FragColor=vec4(grade(mix(backdrop,lit,fullCar))*vignette,1.);
}
`;
