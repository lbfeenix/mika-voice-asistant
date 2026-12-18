(function (root) {
  'use strict';

  const {
    focal,
    guides,
    magneticLineOpacity,
    planetLimbRadius,
    planetRadius,
    defaultPlanetMatrix,
    ringPlanes,
    rotationMatrix,
    satelliteOpacity,
  } = root.JarvisMath;
  const planetConstants = `
const float FOCAL = ${focal};
const float PLANET_RADIUS = ${planetRadius};
const float PLANET_LIMB_DEPTH = PLANET_RADIUS * PLANET_RADIUS / FOCAL;
`;
  const cubePlane = ringPlanes.length - 1;
  // Only uniforms change during animation. Celestial positions update once per minute.
  const VERTEX = `#version 300 es
precision highp float;
precision highp int;
layout(location=0) in vec4 aStart;
layout(location=1) in vec4 aEnd;
layout(location=2) in vec4 aStyle;
layout(location=3) in vec4 aData;
uniform mat3 uRotation;
uniform mat3 uPlanet;
uniform mat3 uRingPlanes[${ringPlanes.length}];
uniform vec2 uViewport;
uniform vec2 uPan;
uniform float uScale;
uniform vec3 uSpaceOrigin;
uniform float uUnitsPerAu;
uniform bool uPerspectiveSky;
uniform vec3 uSkyShape;
uniform float uSatelliteBlend;
uniform float uPhase;
uniform float uMagneticOpacity;
uniform vec2 uAudio;
uniform uint uSeed;
out vec4 vColor;
out vec3 vWorld;
out vec2 vLocal;
out vec2 vLine;
flat out float vLineLength;
flat out float vLineRadius;
flat out int vKind;
${planetConstants}
const float TAU = 6.283185307179586;

float lightAt(float angle, float time) {
  return 0.42 + pow(max(0.0, cos(angle-time*0.85-0.4)),24.0)*1.65
    + pow(max(0.0, cos(angle+time*0.63-2.7)),12.0)*1.2
    + pow(max(0.0, cos(angle-time*0.47-4.8)),18.0)*1.45;
}
float noiseValue(int cell, int step, uint seed) {
  uint v = uint(cell+1)*0x9e3779b1u ^ uint(step+101)*0x85ebca6bu ^ seed;
  v = (v ^ (v >> 16))*0x7feb352du;
  v = (v ^ (v >> 15))*0x846ca68bu;
  return float(v ^ (v >> 16))/4294967295.0;
}
float noiseCell(int index, float time, uint seed, int sectors) {
  int cell = (index % sectors + sectors) % sectors;
  float clock = time*9.0 + noiseValue(cell,0,seed)*2.0;
  int step = int(floor(clock));
  float blend = clamp((fract(clock)-0.12)/0.36,0.0,1.0);
  return mix(noiseValue(cell,step,seed),noiseValue(cell,step+1,seed),blend)*2.0-1.0;
}
float angularNoise(float angle, float time, uint seed, int sectors) {
  float p = angle/TAU*float(sectors);
  int first = int(floor(p));
  return mix(noiseCell(first,time,seed,sectors),
    noiseCell(first+1,time,seed,sectors),fract(p));
}
float wave(float angle, float time, float ribbon, float voice) {
  float quiet = sin(angle*3.0+time*0.85+ribbon*0.6)*0.5
    + sin(angle*5.0-time*0.6+ribbon*0.95)*0.28
    + sin(angle*8.0+time*0.4+ribbon*0.35)*0.18;
  float speaking = sin(angle*29.0+time*0.85+ribbon*0.6)*0.5
    + sin(angle*47.0-time*0.6+ribbon*0.95)*0.28
    + sin(angle*73.0+time*0.4+ribbon*0.35)*0.18;
  return mix(quiet,speaking,voice);
}
vec3 ringPoint(vec4 p, out vec2 noise) {
  float angle=p.x, across=p.y, ribbon=p.z;
  float amount = p.w > 0.5 ? uAudio.y : uAudio.x;
  float time = p.w > 0.5 ? -uPhase*1.2 : uPhase;
  float agitation = pow(max(0.0,(amount-0.08)/0.92),0.75);
  float voice = min(1.0,agitation*4.0);
  noise = vec2(0.0);
  if (agitation > 0.0) {
    noise.x=angularNoise(angle,time*1.15,uSeed+uint(ribbon)*157u,79);
    noise.y=angularNoise(angle,-time*0.85,uSeed+uint(ribbon)*293u+7109u,53);
  }
  float width=0.012+sin(angle*4.0-time*0.3+ribbon)*0.003;
  float ripple=mix(sin(angle*15.0-time*1.1+ribbon*1.5+across),
    sin(angle*61.0-time*1.1+ribbon*1.5+across),voice)*(0.0008+amount*0.002);
  float tremble=noise.x*(1.0+across*0.5)+noise.y*across*0.3
    +sin(angle*31.0+time*26.0+ribbon*0.8-across*2.2)*0.12;
  float radius=(p.w > 0.5 ? 0.285 : 0.405)
    +(ribbon-1.0)*(0.012+agitation*0.016)
    +wave(angle,time,ribbon,voice)*(0.016+amount*0.034)
    +across*width+ripple+tremble*agitation*0.018;
  float z=(ribbon-1.0)*0.018
    +mix(sin(angle*3.0+time*0.7+ribbon*1.4),
      sin(angle*23.0+time*0.7+ribbon*1.4),voice)*(0.013+amount*0.025)
    +across*0.008*sin(angle*4.0-time*0.4+ribbon)
    +sin(angle*10.0-time+ribbon)*0.002
    +(noise.y*(1.0-across*0.4)+sin(angle*23.0+time*21.0+ribbon+across*1.8)*0.12)
      *agitation*0.018;
  return uRotation*(uRingPlanes[int(p.w)]*vec3(cos(angle)*radius,sin(angle)*radius,z));
}
vec3 cubePoint(vec4 p, out vec3 normal, out float angle) {
  angle=aData.w+uPhase*0.035;
  float c=cos(angle), s=sin(angle);
  mat3 local=mat3(c,s,0.0,-s,c,0.0,0.0,0.0,1.0);
  mat3 orientation=uRotation*uRingPlanes[${cubePlane}];
  normal=orientation*local*aData.xyz;
  return orientation*(local*(p.xyz*0.0075)+vec3(c*0.335,s*0.335,0.0));
}
vec3 pointAt(vec4 p, int kind, out vec4 color) {
  color=vec4(aData.xyz/255.0,aStyle.y);
  if (kind==0) {
    vec2 noise;
    vec3 point=ringPoint(p,noise);
    float amount=p.w>0.5 ? uAudio.y : uAudio.x;
    float time=p.w>0.5 ? -uPhase*1.2 : uPhase;
    float agitation=pow(max(0.0,(amount-0.08)/0.92),0.75);
    float fracture=clamp(0.45+noise.x*0.85+noise.y*0.35,0.0,1.0);
    float light=lightAt(p.x,time+p.z*0.6);
    color.rgb=(p.w>0.5 ? vec3(52,219,244) : vec3(24,200,230))/255.0;
    if (aStyle.w>0.5 && light>1.05) color.rgb=vec3(112,240,255)/255.0;
    color.a=(aStyle.y+amount*(aStyle.w>0.5 ? 0.2 : 0.1))*light
      *(0.78+clamp((point.z+0.45)/0.9,0.0,1.0)*0.32)
      *(1.0-agitation*fracture*fracture);
    if (aStyle.w< -0.5 && agitation*fracture>=0.48) color.a=0.0;
    return point;
  }
  if (kind==1) {
    float angle=p.x+uPhase*aData.w+p.w*0.7;
    color.a*=0.8+lightAt(angle,uPhase*0.4+p.w)*0.25;
    return uRotation*(uRingPlanes[int(p.w)+2]*vec3(cos(angle)*p.y,sin(angle)*p.y,p.z));
  }
  if (kind==2 || kind==8) {
    vec3 normal;
    float angle;
    vec3 point=cubePoint(p,normal,angle);
    vec3 center=uRotation*(uRingPlanes[${cubePlane}]*vec3(cos(angle)*0.335,sin(angle)*0.335,0.0));
    float shade=0.3+0.7*max(0.0,dot(normal,vec3(-0.4,-0.6,0.69)));
    float light=lightAt(angle,uPhase*0.7+1.9);
    if (kind==8) color=vec4(vec3(12,58.0+shade*48.0,77.0+shade*53.0)/255.0,
      (0.2+uAudio.y*0.1)*light);
    else color=vec4(vec3(74,213,244)/255.0,(0.16+uAudio.y*0.09)*light*shade);
    if (dot(normal,vec3(0,0,FOCAL)-center)<=0.0) color.a=0.0;
    return point;
  }
  if (kind==3) {
    float activity=aData.w>0.5 ? uAudio.x : uAudio.y;
    float angle=p.x+uPhase*aEnd.z;
    float radius=p.y+sin(uPhase*0.7+aEnd.x)*0.004+activity*0.012;
    float shimmer=0.65+0.35*sin(uPhase*aEnd.y+aEnd.x);
    color=vec4(vec3(90,222,248)/255.0,aStyle.y*shimmer
      *(0.75+lightAt(angle,aData.w>0.5 ? uPhase : -uPhase*1.2)*0.4+activity*0.4));
    int plane=aData.w>0.5 ? 0 : 1;
    return uRotation*(uRingPlanes[plane]*vec3(cos(angle)*radius,sin(angle)*radius,
      p.z+sin(uPhase*0.35+aEnd.x)*0.006));
  }
  if (kind==4 || kind==5) {
    vec3 point=uRotation*uPlanet*p.xyz*PLANET_RADIUS;
    bool front=point.z>=PLANET_LIMB_DEPTH;
    color.a=kind==5 ? (front ? 1.0 : 0.18) : (front ? 0.29 : 0.055);
    if (kind==5) color.rgb=(front ? vec3(156,243,255) : vec3(72,189,209))/255.0;
    return point;
  }
  if (kind==10 || kind==11) {
    if (kind==10) color.a*=uMagneticOpacity;
    return uRotation*uPlanet*p.xyz*PLANET_RADIUS;
  }
  if (kind==13 || (kind==12 && aStyle.w>0.5)) {
    vec3 position=uRotation*(p.xyz-uSpaceOrigin)*uUnitsPerAu;
    return vec3(position.xy,uPerspectiveSky ? position.z : 0.0);
  }
  if (kind==12) {
    vec3 star=uRotation*p.xyz;
    // Stars are directions at infinity. Their perspective depth is the forward component.
    if (uPerspectiveSky) star.z+=FOCAL;
    return star;
  }
  if (kind==14) return uRotation*uPlanet*p.xyz;
  return p.xyz;
}
vec2 project(vec3 point) {
  return point.xy*FOCAL/(FOCAL-point.z);
}
void main() {
  int kind=int(aStyle.x);
  vKind=kind;
  vLine=vec2(0);
  vLineLength=0.0;
  vLineRadius=0.0;
  // Two triangles form each line, particle, cube face or glow quad.
  int corner=gl_VertexID;
  vec2 uv=corner==0 ? vec2(0,0) : corner==1 ? vec2(1,0) : corner==2 ? vec2(0,1)
    : corner==3 ? vec2(0,1) : corner==4 ? vec2(1,0) : vec2(1,1);
  vec4 colorA, colorB;
  vec3 a=pointAt(aStart,kind,colorA);
  vec3 b=pointAt(aEnd,kind,colorB);
  if (kind==14) {
    a=mix(a,b,uSatelliteBlend);
    if (a.z>=FOCAL-0.05) {
      gl_Position=vec4(2.0,2.0,0.0,1.0);
      return;
    }
  }
  if ((kind==12 || kind==13) && uPerspectiveSky) {
    float limit=FOCAL-uSkyShape.x;
    if (a.z>limit && (kind==12 || b.z>limit)) {
      gl_Position=vec4(2.0,2.0,0.0,1.0);
      return;
    }
    if (kind==13) {
      if (a.z>limit) {
        a.xy=mix(a.xy,b.xy,(limit-a.z)/(b.z-a.z));
        a.z=limit;
      } else if (b.z>limit) {
        b.xy=mix(b.xy,a.xy,(limit-b.z)/(a.z-b.z));
        b.z=limit;
      }
    }
  }
  vec2 projected;
  if (kind==9) {
    projected=(uv-0.5)*1.2;
    vWorld=vec3(projected,0);
    vColor=vec4(1);
  } else if (kind==8) {
    vec4 p=vec4(aStart.xyz,0);
    // aStart/aEnd are opposite corners; the normal selects the face's fixed axis.
    vec3 delta=aEnd.xyz-aStart.xyz;
    if (abs(aData.x)>0.5) p.yz+=delta.yz*uv;
    else if (abs(aData.y)>0.5) p.xz+=delta.xz*uv;
    else p.xy+=delta.xy*uv;
    vWorld=pointAt(p,kind,vColor);
    projected=project(vWorld);
  } else if (kind==3) {
    vWorld=a;
    vColor=colorA;
    projected=project(a)+(uv-0.5)*aStyle.z*FOCAL/(FOCAL-a.z);
  } else if (kind==12 || kind==14) {
    vWorld=a;
    vColor=colorA;
    vLine=uv*2.0-1.0;
    float radius=aStyle.z;
    if (kind==12 && aStyle.w>0.5) {
      radius=uPerspectiveSky ? max(uSkyShape.y,radius*uScale*FOCAL/(FOCAL-a.z))
        : radius*clamp(uScale/420.0,0.3,2.4);
      vLineRadius=radius/uScale;
    }
    projected=project(a)+vLine*radius/uScale;
  } else {
    vec2 start=project(a), end=project(b);
    vec2 direction=end-start;
    float length=max(length(direction),0.000001);
    vec2 normal=vec2(-direction.y,direction.x)/length;
    float nominalWidth=aStyle.z;
    if (kind==5 && a.z<PLANET_LIMB_DEPTH) nominalWidth=0.0015;
    float width=nominalWidth==0.0 ? 1.0/uScale : nominalWidth;
    const float minimumLinePixels=0.65;
    width=max(width,minimumLinePixels/uScale);
    if (kind==4) width=min(width,0.85/uScale);
    if (kind==13) width=uSkyShape.z/uScale;
    if (kind==5 || kind==10 || kind==11) {
      // Keep map lines thin at high zoom and close segment joints with round caps.
      if (kind==5) width=min(width,(a.z<PLANET_LIMB_DEPTH ? 0.85 : 1.75)/uScale);
      else width=(kind==10 ? 1.15 : 0.9)/uScale;
      float radius=width*0.5;
      float padded=radius+1.0/uScale;
      vec2 tangent=length>0.000001 ? direction/length : vec2(1,0);
      normal=vec2(-tangent.y,tangent.x);
      vLine=vec2(mix(-padded,length+padded,uv.x),(uv.y-0.5)*2.0*padded);
      vLineLength=length;
      vLineRadius=radius;
      projected=start+tangent*vLine.x+normal*vLine.y;
    } else projected=mix(start,end,uv.x)+normal*(uv.y-0.5)*width;
    // Keep thin hologram lines sampled, but avoid adding light as they crowd together.
    const float referenceScale=600.0;
    float lineCoverage=1.0;
    if (kind==1) lineCoverage=min(1.0,uScale/referenceScale);
    else if (kind==0 || kind==2 || kind==4 || kind==5 || kind==6) {
      lineCoverage=min(1.0,max(nominalWidth,minimumLinePixels/referenceScale)/width);
    }
    vWorld=mix(a,b,uv.x);
    vColor=mix(colorA,colorB,uv.x);
    vColor.a*=lineCoverage;
  }
  vLocal=projected;
  vec2 clip=(projected*uScale+uPan)*2.0/uViewport;
  // Retain perspective-correct depth interpolation without a depth attachment.
  float w=kind==13 ? 1.0 : FOCAL-vWorld.z;
  gl_Position=vec4(clip.x*w,-clip.y*w,0.0,w);
}
`;

  const FRAGMENT = (smoothGlow) => `#version 300 es
precision highp float;
in vec4 vColor;
in vec3 vWorld;
in vec2 vLocal;
in vec2 vLine;
flat in float vLineLength;
flat in float vLineRadius;
flat in int vKind;
uniform float uGlow;
uniform float uVoice;
uniform bool uShowEarth;
out vec4 outColor;
${planetConstants}
void main() {
  vec4 color=vColor;
  if (vKind==12 || vKind==14) {
    float distance=length(vLine);
    color.a*=1.0-smoothstep(0.78,1.0,distance);
    if (vKind==12 && uShowEarth && vLineRadius==0.0 && length(vLocal)<${planetLimbRadius}) discard;
  }
  if (vKind==13 && uShowEarth && length(vLocal)<${planetLimbRadius}) discard;
  if (vKind==11 && vWorld.z<PLANET_LIMB_DEPTH) discard;
  if (vKind==5 || vKind==10 || vKind==11) {
    vec2 nearest=vec2(clamp(vLine.x,0.0,vLineLength),0);
    float distance=length(vLine-nearest)-vLineRadius;
    float feather=max(fwidth(distance),0.0000001);
    color.a*=1.0-smoothstep(-feather*0.5,feather*0.5,distance);
  }
  if (vKind==9) {
    float d=length(vLocal);
    float first=0.065*uGlow+0.18*uVoice;
    float middle=0.045*uGlow+0.1*uVoice;
    float t=clamp((d-0.1)/0.44,0.0,1.0);
    color=vec4(mix(vec3(0,130,158),vec3(0,139,170),min(1.0,t/0.65))/255.0,
      t<0.65 ? mix(first,middle,t/0.65) : mix(middle,0.0,(t-0.65)/0.35));
    if (${smoothGlow}) {
      float tail=clamp((1.0-t)/0.35,0.0,1.0);
      float alpha=clamp(color.a*tail*(2.0-tail),0.0,1.0);
      vec3 rgb=color.rgb*mix(1.0,0.9,t);
      // Share one threshold so the premultiplied channels stay at or below alpha.
      // The pattern is fixed to screen pixels and leaves transparent pixels at zero.
      float threshold=fract(52.9829189*fract(dot(floor(gl_FragCoord.xy),vec2(0.06711056,0.00583715))));
      outColor=floor(vec4(rgb*alpha,alpha)*255.0+threshold)/255.0;
      return;
    }
  } else if (uShowEarth && vKind!=4 && vKind!=5 && vKind!=6 && vKind!=11 && vKind!=13 &&
    (vKind!=12 || vLineRadius>0.0)) {
    // Analytic sphere occlusion replaces per-frame CPU depth buckets and clipping paths.
    vec3 ray=vec3(vLocal,-FOCAL);
    float aa=dot(ray,ray), bb=-2.0*FOCAL*FOCAL, cc=FOCAL*FOCAL-PLANET_RADIUS*PLANET_RADIUS;
    float discriminant=bb*bb-4.0*aa*cc;
    if (discriminant>0.0) {
      float t=(-bb-sqrt(discriminant))/(2.0*aa);
      float surface=FOCAL-FOCAL*t;
      if (vWorld.z<surface) discard;
    }
  }
  float alpha=clamp(color.a,0.0,1.0);
  outColor=vec4(color.rgb*alpha,alpha);
}
`;

  function columnMajor(values) {
    return [
      values[0],
      values[3],
      values[6],
      values[1],
      values[4],
      values[7],
      values[2],
      values[5],
      values[8],
    ];
  }

  class JarvisWebGL {
    static create(canvas, scene, { smoothGlow = true } = {}) {
      const gl = canvas.getContext('webgl2', {
        alpha: true,
        antialias: true,
        depth: false,
        stencil: false,
        preserveDrawingBuffer: false,
        premultipliedAlpha: true,
      });
      if (!gl) return null;
      return new JarvisWebGL(gl, scene, smoothGlow);
    }

    constructor(gl, scene, smoothGlow) {
      this.gl = gl;
      this.scene = scene;
      this.batches = [];
      this.shaders = [];
      this.program = null;
      this.vao = null;
      this.detailedCoastActive = false;
      try {
        const compile = (type, source) => {
          const shader = gl.createShader(type);
          this.shaders.push(shader);
          gl.shaderSource(shader, source);
          gl.compileShader(shader);
          if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS))
            throw new Error(gl.getShaderInfoLog(shader) || 'Could not compile Jarvis shader.');
          return shader;
        };
        this.program = gl.createProgram();
        gl.attachShader(this.program, compile(gl.VERTEX_SHADER, VERTEX));
        gl.attachShader(this.program, compile(gl.FRAGMENT_SHADER, FRAGMENT(smoothGlow)));
        gl.linkProgram(this.program);
        if (!gl.getProgramParameter(this.program, gl.LINK_STATUS))
          throw new Error(gl.getProgramInfoLog(this.program) || 'Could not link Jarvis shaders.');
        this.uniforms = Object.fromEntries(
          [
            'Rotation',
            'Planet',
            'Viewport',
            'Pan',
            'Scale',
            'SpaceOrigin',
            'UnitsPerAu',
            'PerspectiveSky',
            'SkyShape',
            'SatelliteBlend',
            'Phase',
            'Audio',
            'Seed',
            'Glow',
            'Voice',
            'ShowEarth',
            'MagneticOpacity',
          ].map((name) => [name, gl.getUniformLocation(this.program, `u${name}`)]),
        );
        gl.useProgram(this.program);
        gl.uniformMatrix3fv(
          gl.getUniformLocation(this.program, 'uRingPlanes[0]'),
          false,
          Float32Array.from(ringPlanes.flatMap(columnMajor)),
        );
        this.vao = gl.createVertexArray();
        this.build();
      } catch (error) {
        this.dispose();
        throw error;
      }
    }

    upload(values) {
      const gl = this.gl;
      const buffer = gl.createBuffer();
      const batch = { buffer, count: values.length / 16, bytes: values.length * 4 };
      this.batches.push(batch);
      gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
      const data = values instanceof Float32Array ? values : new Float32Array(values);
      gl.bufferData(gl.ARRAY_BUFFER, data, gl.STATIC_DRAW);
      return batch;
    }

    build() {
      const values = [];
      const add = (a, b, style, data = [0, 0, 0, 0]) => values.push(...a, ...b, ...style, ...data);
      const point = (p) => [...p, 0];
      add([0, 0, 0, 0], [0, 0, 0, 0], [9, 1, 0, 0]);
      this.glow = this.upload(values);
      values.length = 0;
      for (let row = 0; row < 14; row++) {
        for (let column = 0; column < 28; column++) {
          const a = this.scene.sphere[row][column];
          const b = this.scene.sphere[row + 1][column];
          const c = this.scene.sphere[row + 1][column + 1];
          for (const [start, end] of [
            [a, b],
            [b, c],
            [c, a],
          ])
            add(point(start), point(end), [4, 1, 0.0014, 0], [151, 239, 255, 0]);
        }
      }
      const limb = planetLimbRadius;
      for (let i = 0; i < 384; i++) {
        const a = (i / 384) * Math.PI * 2;
        const b = ((i + 1) / 384) * Math.PI * 2;
        add(
          [Math.cos(a) * limb, Math.sin(a) * limb, 0, 0],
          [Math.cos(b) * limb, Math.sin(b) * limb, 0, 0],
          [6, 1, 0.0027, 0],
          [190, 248, 255, 0],
        );
      }
      this.planet = this.upload(values);
      values.length = 0;
      guides.forEach(({ radius, depth, speed, alpha, interval, visible }, index) => {
        for (let i = 0; i < 192; i++) {
          if (i % interval >= visible) continue;
          add(
            [(i / 192) * Math.PI * 2, radius, depth, index],
            [((i + 1) / 192) * Math.PI * 2, radius, depth, index],
            [1, alpha, 0, 0],
            [105, 214, 245, speed],
          );
        }
      });
      for (const p of this.scene.particles)
        add(
          [p.angle, p.radius, p.depth, 0],
          [p.offset, p.flicker, p.speed, 0],
          [3, p.brightness, p.size, 0],
          [0, 0, 0, Number(p.outer)],
        );
      this.details = this.upload(values);
      values.length = 0;
      const faces = [
        [
          [-1, -1, -1],
          [1, 1, -1],
          [0, 0, -1],
        ],
        [
          [-1, -1, 1],
          [1, 1, 1],
          [0, 0, 1],
        ],
        [
          [-1, -1, -1],
          [1, -1, 1],
          [0, -1, 0],
        ],
        [
          [-1, 1, -1],
          [1, 1, 1],
          [0, 1, 0],
        ],
        [
          [-1, -1, -1],
          [-1, 1, 1],
          [-1, 0, 0],
        ],
        [
          [1, -1, -1],
          [1, 1, 1],
          [1, 0, 0],
        ],
      ];
      for (let i = 0; i < 96; i++) {
        for (const [a, b, normal] of faces) {
          const data = [...normal, (i / 96) * Math.PI * 2];
          add(point(a), point(b), [8, 1, 0, 0], data);
        }
      }
      this.faces = this.upload(values);
      values.length = 0;
      for (let i = 0; i < 96; i++) {
        for (const [a, b, normal] of faces) {
          const axes = normal.map((v, axis) => (v === 0 ? axis : -1)).filter((axis) => axis >= 0);
          const c = [...a],
            d = [...a];
          c[axes[0]] = b[axes[0]];
          d[axes[1]] = b[axes[1]];
          for (const [start, end] of [
            [a, c],
            [c, b],
            [b, d],
            [d, a],
          ])
            add(point(start), point(end), [2, 1, 0.0013, 0], [...normal, (i / 96) * Math.PI * 2]);
        }
      }
      this.edges = this.upload(values);
      values.length = 0;
      this.rings = [0, 1].map((ring) =>
        [false, true].map((speaking) => {
          const count = speaking ? 384 : 180;
          const steps = speaking ? 3 : ring ? 4 : 5;
          for (let ribbon = 0; ribbon < 3; ribbon++) {
            for (let layer = 0; layer < steps; layer++) {
              const across = layer / (steps - 1) - 0.5;
              const boundary = layer === 0 || layer === steps - 1;
              for (let i = 0; i < count; i++) {
                const angle = (i / count) * Math.PI * 2;
                const end = (((i + 1) % count) / count) * Math.PI * 2;
                const a = [angle, across, ribbon, ring];
                add(
                  a,
                  [end, across, ribbon, ring],
                  [0, boundary ? 0.78 : 0.28, boundary ? 0.0012 : 0.0008, Number(boundary)],
                );
                if (layer + 1 < steps && i % 2 === 0) {
                  const next = (layer + 1) / (steps - 1) - 0.5;
                  add(a, [angle, next, ribbon, ring], [0, 0.22, 0.0007, -1]);
                  add(a, [end, next, ribbon, ring], [0, 0.16, 0.0006, -1]);
                }
              }
            }
          }
          const batch = this.upload(values);
          values.length = 0;
          return batch;
        }),
      );
      this.setCoastlines(this.scene.coastlines);
    }

    setCoastlines(lines, detailed = null) {
      const style = [5, 1, 0.0034, 0, 156, 243, 255, 0];
      this.setLineBatch('coast', lines, style);
      this.setLineBatch('detailedCoast', detailed, style);
    }

    setMagneticLines(lines) {
      this.setLineBatch('magnetic', lines, [10, magneticLineOpacity, 0, 0, 132, 240, 178, 0]);
    }

    setBorders(lines) {
      this.setLineBatch('borders', lines, [11, 0.55, 0, 0, 112, 205, 225, 0]);
    }

    setLineBatch(key, geometry, style) {
      this.setBatch(key, geometry, (values) => {
        for (const line of geometry)
          for (let i = 1; i < line.length; i++)
            values.push(...line[i - 1], 0, ...line[i], 0, ...style);
      });
    }

    setPointBatch(key, points, color, bodies = false) {
      this.setBatch(key, points, (values) => {
        for (const { point, radius, opacity = 1, name } of points) {
          const tint = name === 'Sun' ? [220, 250, 255] : color;
          values.push(...point, 0, ...point, 0, 12, opacity, radius, Number(bodies), ...tint, 0);
        }
      });
    }

    setSatellites(points) {
      this.setBatch('satellites', points, () => {
        const values = new Float32Array((points.length / 6) * 16);
        const style = [14, satelliteOpacity, 0.85, 0, 170, 236, 255, 0];
        for (let offset = 0, vertex = 0; offset < points.length; offset += 6, vertex += 16) {
          values.set(points.subarray(offset, offset + 3), vertex);
          values.set(points.subarray(offset + 3, offset + 6), vertex + 4);
          values.set(style, vertex + 8);
        }
        return values;
      });
    }

    setBatch(key, geometry, fill) {
      const previous = this[key];
      if (geometry === (previous?.geometry ?? null)) return;
      if (previous) {
        this.gl.deleteBuffer(previous.buffer);
        this.batches.splice(this.batches.indexOf(previous), 1);
      }
      this[key] = null;
      if (!geometry) return;
      const values = [];
      this[key] = this.upload(fill(values) ?? values);
      this[key].geometry = geometry;
    }

    draw(batch) {
      if (!batch?.count) return;
      const gl = this.gl;
      gl.bindBuffer(gl.ARRAY_BUFFER, batch.buffer);
      for (let i = 0; i < 4; i++) {
        gl.enableVertexAttribArray(i);
        gl.vertexAttribPointer(i, 4, gl.FLOAT, false, 64, i * 16);
        gl.vertexAttribDivisor(i, 1);
      }
      gl.drawArraysInstanced(gl.TRIANGLES, 0, 6, batch.count);
    }

    render({
      width,
      height,
      ratio = 1,
      size,
      pan,
      phase,
      planetMatrix = defaultPlanetMatrix,
      rotation = { x: 0, y: 0, z: 0 },
      viewMatrix = rotationMatrix(rotation.x, rotation.y, rotation.z),
      inputLevel,
      outputLevel,
      glow,
      voice,
      astronomy = null,
      showEarth = !astronomy?.sunCentered,
      showEffects = true,
      showBorders = false,
      magneticOpacity = 0,
      satelliteFrame = null,
      astronomyMatrix = viewMatrix,
    }) {
      const gl = this.gl,
        u = this.uniforms;
      gl.viewport(0, 0, gl.canvas.width, gl.canvas.height);
      gl.clearColor(0, 0, 0, 0);
      gl.clear(gl.COLOR_BUFFER_BIT);
      gl.useProgram(this.program);
      gl.bindVertexArray(this.vao);
      gl.disable(gl.DEPTH_TEST);
      gl.enable(gl.BLEND);
      gl.uniform2f(u.Viewport, width, height);
      gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
      this.setSatellites(satelliteFrame?.points ?? null);
      if (astronomy) {
        const { minBodyRadius, nearDepth, orbitOpacity, orbitWidth } = root.JarvisAstronomy;
        const perspective = !astronomy.sunCentered;
        this.setPointBatch('stars', astronomy.stars, [145, 222, 255]);
        this.setLineBatch('orbits', astronomy.orbits, [13, orbitOpacity, 0, 0, 94, 205, 234, 0]);
        this.setPointBatch('bodies', astronomy.markers, [128, 231, 251], true);
        gl.uniformMatrix3fv(u.Rotation, false, columnMajor(astronomyMatrix));
        gl.uniform1i(u.PerspectiveSky, Number(perspective));
        gl.uniform3f(u.SkyShape, nearDepth, minBodyRadius, orbitWidth);
        gl.uniform1i(u.ShowEarth, Number(showEarth && perspective));
        gl.uniform2f(u.Pan, perspective ? (pan?.x ?? 0) : 0, perspective ? (pan?.y ?? 0) : 0);
        gl.uniform1f(u.Scale, perspective ? size : Math.min(width, height) * 0.94);
        this.draw(this.stars);
        gl.uniform2f(u.Pan, pan?.x ?? 0, pan?.y ?? 0);
        gl.uniform1f(u.Scale, size);
        gl.uniform3f(u.SpaceOrigin, ...astronomy.origin);
        gl.uniform1f(u.UnitsPerAu, astronomy.unitsPerAu);
        this.draw(this.orbits);
        this.draw(this.bodies);
      } else if (this.stars) {
        for (const key of ['stars', 'orbits', 'bodies']) this.setBatch(key, null);
      }
      gl.uniformMatrix3fv(u.Rotation, false, columnMajor(viewMatrix));
      gl.uniformMatrix3fv(u.Planet, false, columnMajor(planetMatrix));
      gl.uniform2f(u.Pan, pan?.x ?? 0, pan?.y ?? 0);
      gl.uniform1f(u.Scale, size);
      gl.uniform1f(u.Phase, phase);
      gl.uniform2f(u.Audio, inputLevel, outputLevel);
      gl.uniform1ui(u.Seed, this.scene.noiseSeed);
      gl.uniform1f(u.Glow, glow);
      gl.uniform1f(u.Voice, voice);
      gl.uniform1i(u.ShowEarth, Number(showEarth));
      gl.uniform1f(u.MagneticOpacity, magneticOpacity);
      if (showEffects) {
        this.draw(this.glow);
        this.draw(this.faces);
      }
      // Screen blending is commutative, so translucent light needs no CPU depth sort.
      gl.blendFuncSeparate(gl.ONE, gl.ONE_MINUS_SRC_COLOR, gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
      if (showEarth) {
        this.draw(this.planet);
        if (showBorders) this.draw(this.borders);
        // Use physical pixels and hysteresis to avoid flickering near the detail threshold.
        const planetDiameter = 2 * planetLimbRadius * size * ratio;
        this.detailedCoastActive = Boolean(
          this.detailedCoast && planetDiameter >= (this.detailedCoastActive ? 200 : 240),
        );
        this.draw(this.detailedCoastActive ? this.detailedCoast : this.coast);
      }
      if (magneticOpacity > 0) this.draw(this.magnetic);
      if (showEffects) {
        this.draw(this.details);
        this.draw(this.edges);
        this.draw(this.rings[0][Number(inputLevel > 0.08)]);
        this.draw(this.rings[1][Number(outputLevel > 0.08)]);
      }
      if (satelliteFrame) {
        gl.uniform1f(u.SatelliteBlend, satelliteFrame.blend);
        gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
        this.draw(this.satellites);
      }
      gl.bindVertexArray(null);
    }

    dispose() {
      const gl = this.gl;
      gl.bindVertexArray(null);
      gl.bindBuffer(gl.ARRAY_BUFFER, null);
      gl.useProgram(null);
      for (const batch of this.batches) gl.deleteBuffer(batch.buffer);
      this.batches.length = 0;
      if (this.vao) gl.deleteVertexArray(this.vao);
      if (this.program) gl.deleteProgram(this.program);
      for (const shader of this.shaders) gl.deleteShader(shader);
      this.shaders.length = 0;
      this.vao = this.program = null;
    }
  }

  root.JarvisWebGL = JarvisWebGL;
  if (typeof module !== 'undefined') module.exports = { JarvisWebGL, VERTEX, FRAGMENT };
})(typeof window === 'undefined' ? globalThis : window);
