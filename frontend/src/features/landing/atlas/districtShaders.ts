// The district study uses vertex paint and metre-scale facade coordinates.
export const facade = {
  vertexShader: `varying vec3 rgb; varying vec3 p;
#ifdef PRINT
attribute vec3 surface;
varying vec3 styleUV;
#endif
void main(){
#ifdef PRINT
styleUV=surface;
#endif
vec4 q=vec4(position,1.);
#ifdef USE_INSTANCING
q=instanceMatrix*q;rgb=instanceColor;
#else
rgb=color;
#endif
p=(modelMatrix*q).xyz;gl_Position=projectionMatrix*viewMatrix*vec4(p,1.);}`,
  fragmentShader: `varying vec3 rgb; varying vec3 p;uniform float fog;uniform vec3 sun;uniform mat4 lightVP;uniform sampler2D shadeMap;
#ifdef PRINT
varying vec3 styleUV;
float inkhash(vec2 a){
 vec3 b=fract(vec3(a.xyx)*vec3(.1031,.1030,.0973));
 b+=dot(b,b.yzx+33.33);
 return fract((b.x+b.y)*b.z);
}
float stroke(float u,float w,float px){
 return (1.-smoothstep(w,w+px,min(fract(u),1.-fract(u))))*(1.-smoothstep(.24,.65,px));
}
vec3 printFacade(vec3 colour){
 vec2 coord=styleUV.xy;
 float k=styleUV.z;
 vec2 px=clamp(fwidth(coord)*.63,.003,1.);
 if(k<.5)return colour;
 float h=inkhash(floor(coord));
 if(k>10.5){
  vec2 p1=coord*vec2(1.,1.);
  vec2 f=abs(fract(p1)-.5);
  vec2 b=abs(fract(p1+vec2(.5))-.5);
  float seam=min(max(f.y*.75+f.x*.5,f.x),max(b.y*.75+b.x*.5,b.x));
  float band=smoothstep(.26,.314,seam);
  vec3 blue=mix(vec3(.26,.426,.47),vec3(.62,.71,.73),h*.75);
  vec3 enamel=vec3(.884,.855,.765);
  float c=step(.62,inkhash(floor(coord*vec2(.33,.76))));
  vec3 glass=mix(blue,enamel*.895,c*.92);
  vec3 panel=mix(glass,enamel,band);
  if(coord.y<.88)panel=mix(vec3(.694,.404,.188),blue,smoothstep(.11,.22,abs(fract(coord.x/2.)-.5)));
  return mix(panel,mix(blue,enamel,.48),smoothstep(.06,.20,px.x));
 }
 if(k>9.5){
  vec3 glazing=mix(vec3(.226,.405,.46),vec3(.42,.596,.648),h*.55+.29);
  float w=stroke(coord.x,.025,px.x)+stroke(coord.y,.027,px.y);
  float r=coord.y/6.,u=coord.x/7.75,p=px.x/7.75+px.y/12.;
  float d=max(stroke(u-r*.5,.016,p),stroke(u+r*.5,.016,p));
  float grid=max(d,stroke(r,.019,px.y/6.));
  return mix(glazing*(1.-w*.14),vec3(.74,.786,.784),grid*.94);
 }
 if(k>5.5){
  vec2 v=k<6.5?coord*vec2(2.,3.):coord;
  vec2 size=k<6.5?px*vec2(2.,3.):px;
  if(k<6.5)v.x+=mod(floor(v.y),2.)*.5;
  float seam=max(stroke(v.x,.015,size.x),stroke(v.y,.018,size.y));
  float wash=(inkhash(floor(v))-.5)*.055*(1.-smoothstep(.19,.82,size.y));
  return colour*(1.+wash-.17*seam);
 }
 bool tower=k>2.5&&k<3.5,home=k<1.5,garage=k>3.5&&k<4.5,shed=k>4.5;
 vec2 opening=garage?vec2(.394,.362):tower?vec2(.445,.387):home?vec2(.228,.262):shed?vec2(.366,.175):vec2(.291,.323);
 vec2 local=fract(coord)-vec2(.5,garage?.39:shed?.667:.534);
 bool entry=coord.y<1.&&coord.x<1.&&!tower&&!garage&&!shed;
 if(entry){local.y=fract(coord.y)-.37;opening=vec2(.195,.35);}
 vec2 d=abs(local)-opening;
 vec2 edges=1.-smoothstep(-px,px,d);
 float pane=edges.x*edges.y;
 float frame=stroke(local.x,.016,px.x);
 vec3 glass=mix(vec3(.205,.291,.302),vec3(.54,.694,.72),h*.69+.11);
 if(tower)glass=mix(glass,colour*.87,.21);
 if(h>.936&&!shed)glass=vec3(.823,.68,.432);
 if(garage)glass=mix(colour*.74,colour*.88,step(.14,fract(coord.y*6.)));
 if(entry)glass=colour*vec3(.54,.50,.48);
 vec3 finish=mix(colour,glass,pane);
 finish=mix(finish,colour*.79,pane*frame*.8);
 float sill=(1.-smoothstep(.014,px.y+.014,abs(local.y+opening.y)))*edges.x;
 finish*=1.-sill*.24*(1.-smoothstep(.1,.35,px.y));
 float band=stroke(coord.y,.026,px.y);
 finish=mix(finish,tower?vec3(.83,.781,.65):colour*.69,band*.77);
 float course=stroke(coord.y*(home?11.:16.),.053,px.y*(home?11.:16.));
 return finish*(1.-course*(1.-pane)*.14);
}
#endif
float shadowAt(vec3 loc){
 vec3 q=(lightVP*vec4(loc,1.)).xyz*.5+.5;
 if(any(greaterThan(abs(q.xy-.5),vec2(.498))))return 0.;
 vec2 pt=1./vec2(textureSize(shadeMap,0));
 float a=0.;
 for(int i=-1;i<=1;i++)for(int j=-1;j<=1;j++)a+=smoothstep(.00014,.00038,q.z-textureLod(shadeMap,q.xy+vec2(i,j)*pt*.72,0.).r);
 return a/9.;
}
void main(){vec3 n=normalize(cross(dFdx(p),dFdy(p)));float l=dot(n,sun);
float shade=.818+.157*max(0.,l)+.068*max(0.,n.z);
vec3 tint=rgb;
#ifdef PRINT
tint=printFacade(rgb);
#endif
#ifdef ROOFLINES
// Very light standing seams across the large arena roofs.
if(n.z>.80&&p.z>12.4){
 float u=abs(fract((p.x+.065*p.y)/3.65)-.5),px=clamp(fwidth(p.x)/4.1,.002,.98);
 float s=(1.-smoothstep(.009,.01+px,u))*(1.-smoothstep(.16,.65,px));
 tint*=1.-.116*s;
}
#endif
vec3 c=mix(tint,vec3(1.,.973,.875),.09)*shade;
c=mix(c,vec3(.976,.954,.894),fog);
c*=1.-vec3(.208,.18,.15)*shadowAt(p);
gl_FragColor=vec4(c,1.);}`,
};
// Depth and colour edges in screen pixels. Each side has its own depth buffer.
export const pen = {
  vertexShader: `varying vec2 v;
 void main(){v=uv;gl_Position=vec4(position.xy,0.,1.);}`,
  fragmentShader: `varying vec2 v;
 uniform sampler2D tex,dep;
 uniform vec2 pixel;
 uniform float scale;
 float depth(vec2 p){return texture2D(dep,p).r*7400.;}
 void main(){
  vec3 c=texture2D(tex,v).rgb;
  vec2 X=vec2(pixel.x,0.),Y=vec2(0.,pixel.y);
  float z=depth(v);
  float d=abs(2.*z-depth(v+X)-depth(v-X))+abs(2.*z-depth(v+Y)-depth(v-Y));
  float edge=smoothstep(.46,2.4,d/max(.22,scale));
  vec3 h=texture2D(tex,v+X).rgb+texture2D(tex,v-X).rgb+texture2D(tex,v+Y).rgb+texture2D(tex,v-Y).rgb;
  float chroma=smoothstep(.35,1.18,length(c*4.-h));
  vec3 color=mix(c,vec3(.19,.19,.15),max(chroma*.55,edge)*.33);
  gl_FragColor=vec4(color,1.);
 }`,
};
