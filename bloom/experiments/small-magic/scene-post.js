import * as THREE from './vendor/three.module.js';

// The scene is linear HDR here. Three r170 disables material tone mapping for
// ordinary render targets, so only the last screen pass applies ACES + sRGB.
const VERTEX = `
varying vec2 vUv;
void main() {
  vUv = position.xy * 0.5 + 0.5;
  gl_Position = vec4(position.xy, 0.0, 1.0);
}`;

const BLOOM_FRAGMENT = `
uniform sampler2D tInput;
uniform vec2 uStep;
uniform float uPrefilter;
uniform float uThreshold;
uniform float uKnee;
varying vec2 vUv;
vec3 sampleBright(vec2 uv) {
  vec3 c = max(texture2D(tInput, clamp(uv, vec2(0.0), vec2(1.0))).rgb, vec3(0.0));
  // Use luminance, not max(rgb), to preserve coloured edges without turning
  // ordinary pale paving and museum facades into a screen-filling light fog.
  if (uPrefilter > 0.5) {
    float luminance = dot(c, vec3(0.2126, 0.7152, 0.0722));
    float soft = clamp(luminance - uThreshold + uKnee, 0.0, 2.0 * uKnee);
    soft = soft * soft / (4.0 * uKnee + 0.0001);
    float contribution = max(soft, luminance - uThreshold) / max(luminance, 0.0001);
    c *= max(contribution, 0.0);
    // Very hot additive cores retain their silhouette rather than flooding the
    // low-resolution blur target with unbounded radiance.
    c = min(c, vec3(14.0));
  }
  return c;
}
void main() {
  vec3 c = sampleBright(vUv) * 0.2270270270;
  c += sampleBright(vUv + uStep * 1.3846153846) * 0.3162162162;
  c += sampleBright(vUv - uStep * 1.3846153846) * 0.3162162162;
  c += sampleBright(vUv + uStep * 3.2307692308) * 0.0702702703;
  c += sampleBright(vUv - uStep * 3.2307692308) * 0.0702702703;
  gl_FragColor = vec4(c, 1.0);
}`;

const COMPOSITE_FRAGMENT = `
uniform sampler2D tScene;
uniform sampler2D tDepth;
uniform sampler2D tBloomTight;
uniform sampler2D tBloomWide;
uniform vec4 uPulses[3];
uniform float uAspect;
uniform float uCharge;
uniform float uBloom;
uniform float uSolidBackground;
uniform vec3 uBackground;
varying vec2 vUv;
void main() {
  vec2 offset = vec2(0.0);
  float chroma = 0.0;
  float pulseEnergy = 0.0;
  for (int i = 0; i < 3; i++) {
    vec4 pulse = uPulses[i];
    vec2 d = (vUv - pulse.xy) * vec2(uAspect, 1.0);
    float distanceToCenter = length(d);
    float progress = clamp(pulse.z, 0.0, 1.0);
    float radius = 0.035 + progress * 0.62;
    float width = 0.021 + progress * 0.013;
    float ring = exp(-pow((distanceToCenter - radius) / width, 2.0));
    float envelope = sin(progress * 3.14159265) * pow(1.0 - progress, 0.55) * pulse.w;
    vec2 direction = d / max(distanceToCenter, 0.0001) / vec2(uAspect, 1.0);
    offset += direction * ring * envelope * 0.009;
    chroma += ring * envelope * 0.00125;
    pulseEnergy = max(pulseEnergy, envelope);
  }
  offset = clamp(offset, vec2(-0.012), vec2(0.012));
  vec2 uv = clamp(vUv + offset, vec2(0.001), vec2(0.999));
  vec4 sceneSample = texture2D(tScene, uv);
  vec3 c = sceneSample.rgb;
  if (chroma > 0.00001) {
    vec2 fringe = normalize(vUv - vec2(0.5) + vec2(0.0001)) * min(chroma, 0.002);
    c.r = texture2D(tScene, clamp(uv + fringe, vec2(0.001), vec2(0.999))).r;
    c.b = texture2D(tScene, clamp(uv - fringe, vec2(0.001), vec2(0.999))).b;
  }
  vec3 bloom = texture2D(tBloomTight, uv).rgb * 0.38 + texture2D(tBloomWide, uv).rgb * 0.62;
  c += bloom * uBloom * (1.0 + pulseEnergy * 0.12);
  gl_FragColor = vec4(c, sceneSample.a);
  #include <tonemapping_fragment>
  // A Color background is normally a clear colour in Three, not a tone-mapped
  // surface. Preserve that existing sky palette while retaining the mapped
  // contribution of particles and bloom in front of the clear depth.
  float sky = step(0.999999, texture2D(tDepth, uv).r) * uSolidBackground;
  vec3 mappedBackground = uBackground;
  #ifdef TONE_MAPPING
    mappedBackground = toneMapping(mappedBackground);
  #endif
  gl_FragColor.rgb = mix(gl_FragColor.rgb, uBackground + gl_FragColor.rgb - mappedBackground, sky);
  vec2 centered = (vUv - 0.5) * vec2(1.0, 0.82);
  float vignette = smoothstep(0.24, 0.65, length(centered));
  gl_FragColor.rgb *= 1.0 - vignette * uCharge * 0.14;
  gl_FragColor.rgb = max(gl_FragColor.rgb, vec3(0.0));
  #include <colorspace_fragment>
}`;

const clamp = THREE.MathUtils.clamp;

// Exported to verify timing and caps without requiring a WebGL context.
export function shockwaveEnvelope(progress, strength = 1) {
  const p = clamp(Number.isFinite(progress) ? progress : 0, 0, 1);
  return Math.sin(p * Math.PI) * (1 - p) ** .55 * clamp(Number.isFinite(strength) ? strength : 0, 0, 1.5);
}

export function createScenePost(renderer) {
  if (!renderer?.render || !renderer?.setRenderTarget) throw new TypeError('createScenePost requires a WebGLRenderer.');
  let disposed = false, quality = 'high', logicalWidth = 1, logicalHeight = 1, pixelRatio = 1;
  let width = 1, height = 1, charge = 0, chargeTarget = 0, time = 0, active = false, passes = 0;
  const pulses = [];
  const supported = !!(renderer.extensions?.has?.('EXT_color_buffer_float') || renderer.extensions?.has?.('EXT_color_buffer_half_float'));
  const size = new THREE.Vector2();
  const oldViewport = new THREE.Vector4(), oldScissor = new THREE.Vector4();
  const fullscreenScene = new THREE.Scene();
  const camera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute([-1,-1,0, 3,-1,0, -1,3,0], 3));
  const bloomUniforms = { tInput:{value:null}, uStep:{value:new THREE.Vector2()}, uPrefilter:{value:0}, uThreshold:{value:1.9}, uKnee:{value:.5} };
  const bloomMaterial = new THREE.ShaderMaterial({vertexShader:VERTEX, fragmentShader:BLOOM_FRAGMENT, uniforms:bloomUniforms, depthTest:false, depthWrite:false, blending:THREE.NoBlending, toneMapped:false});
  const displayUniforms = {
    tScene:{value:null},tDepth:{value:null},tBloomTight:{value:null},tBloomWide:{value:null},
    uPulses:{value:Array.from({length:3},()=>new THREE.Vector4(.5,.5,1,0))},
    uAspect:{value:1},uCharge:{value:0},uBloom:{value:.4},uSolidBackground:{value:0},uBackground:{value:new THREE.Color()},
  };
  const displayMaterial = new THREE.ShaderMaterial({vertexShader:VERTEX, fragmentShader:COMPOSITE_FRAGMENT, uniforms:displayUniforms, depthTest:false, depthWrite:false, blending:THREE.NoBlending, toneMapped:true});
  const quad = new THREE.Mesh(geometry, displayMaterial);quad.frustumCulled=false;fullscreenScene.add(quad);
  function target(name,depth=false) {
    const rt = new THREE.WebGLRenderTarget(1,1,{type:THREE.HalfFloatType,format:THREE.RGBAFormat,minFilter:THREE.LinearFilter,magFilter:THREE.LinearFilter,depthBuffer:depth,stencilBuffer:false,generateMipmaps:false});
    rt.texture.name=name;rt.texture.colorSpace=THREE.LinearSRGBColorSpace;
    if(depth){rt.depthTexture=new THREE.DepthTexture(1,1,THREE.UnsignedIntType);rt.depthTexture.name='Moon post scene depth';}
    return rt;
  }
  const sceneTarget = supported ? target('Moon linear HDR',true) : null;
  const halfA = supported ? target('Moon bloom half A') : null, halfB = supported ? target('Moon bloom half B') : null;
  const quarterA = supported ? target('Moon bloom quarter A') : null, quarterB = supported ? target('Moon bloom quarter B') : null;
  const targets = supported ? [sceneTarget,halfA,halfB,quarterA,quarterB] : [];
  if(supported){
    displayUniforms.tScene.value=sceneTarget.texture;displayUniforms.tDepth.value=sceneTarget.depthTexture;
    displayUniforms.tBloomTight.value=halfB.texture;displayUniforms.tBloomWide.value=quarterB.texture;
  }
  // Used in the reduced-quality composite when the blur chain is bypassed.
  const black = new THREE.DataTexture(new Uint8Array([0,0,0,255]),1,1,THREE.RGBAFormat);black.needsUpdate=true;

  function resize(w,h,ratio=renderer.getPixelRatio?.()||1) {
    if(disposed)return;
    logicalWidth=Math.max(1,Number.isFinite(w)?w:1);logicalHeight=Math.max(1,Number.isFinite(h)?h:1);
    pixelRatio=clamp(Number.isFinite(ratio)?ratio:1,.5,2);
    const maximum=Math.min(4096,renderer.capabilities?.maxTextureSize||4096),scale=Math.min(1,maximum/(logicalWidth*pixelRatio),maximum/(logicalHeight*pixelRatio));
    width=Math.max(1,Math.round(logicalWidth*pixelRatio*scale));height=Math.max(1,Math.round(logicalHeight*pixelRatio*scale));
    displayUniforms.uAspect.value=logicalWidth/logicalHeight;
    if(!supported)return;
    const samples=quality==='high'?Math.min(2,renderer.capabilities?.maxSamples||0):0;
    // Changing samples alone does not make RenderTarget.setSize reallocate.
    if(sceneTarget.samples!==samples){sceneTarget.samples=samples;sceneTarget.dispose();}
    sceneTarget.setSize(width,height);
    const divider=quality==='high'?2:4;
    halfA.setSize(Math.max(1,Math.ceil(width/divider)),Math.max(1,Math.ceil(height/divider)));
    halfB.setSize(halfA.width,halfA.height);
    quarterA.setSize(Math.max(1,Math.ceil(halfA.width/2)),Math.max(1,Math.ceil(halfA.height/2)));
    quarterB.setSize(quarterA.width,quarterA.height);
  }
  function setQuality(value) {
    if(disposed)return;const next=value==='low'?'low':'high';if(next===quality)return;
    quality=next;resize(logicalWidth,logicalHeight,pixelRatio);
  }
  function pulse({center,x,y,strength=1,duration=.75}={}) {
    if(disposed)return;
    const cx=center?.x??x??.5,cy=center?.y??y??.5;
    pulses.push({center:new THREE.Vector2(clamp(Number.isFinite(cx)?cx:.5,-.2,1.2),clamp(Number.isFinite(cy)?cy:.5,-.2,1.2)),strength:clamp(Number.isFinite(strength)?strength:1,0,1.5),duration:clamp(Number.isFinite(duration)?duration:.75,.2,1.8),age:0});
    if(pulses.length>3)pulses.shift();
  }
  function setCharge(value) { chargeTarget=clamp(Number.isFinite(value)?value:0,0,1); }
  function clear() { pulses.length=0;charge=chargeTarget=0;active=false; }
  function blur(input,output,x,y,prefilter=false) {
    bloomUniforms.tInput.value=input.texture;bloomUniforms.uStep.value.set(x/input.width,y/input.height);bloomUniforms.uPrefilter.value=prefilter?1:0;
    quad.material=bloomMaterial;renderer.setRenderTarget(output);renderer.render(fullscreenScene,camera);passes++;
  }
  function render(scene,viewCamera,dt=0) {
    if(disposed){renderer.render(scene,viewCamera);return;}
    const delta=Number.isFinite(dt)&&dt>0?Math.min(dt,.1):0;time+=delta;
    if(delta>0){
      charge=chargeTarget+(charge-chargeTarget)*Math.exp(-delta*(chargeTarget>charge?13:8));
      for(let i=pulses.length-1;i>=0;i--){pulses[i].age+=delta;if(pulses[i].age>=pulses[i].duration)pulses.splice(i,1);}
    }
    // A quiet frame takes exactly the original path. This preserves normal
    // sky/fog/architecture colours and avoids running full-screen FX all day.
    active=supported&&(charge>.001||chargeTarget>.001||pulses.length>0);passes=0;
    if(!active){renderer.render(scene,viewCamera);passes=1;return;}
    const previousTarget=renderer.getRenderTarget(),previousAutoClear=renderer.autoClear;
    const previousFace=renderer.getActiveCubeFace?.()||0,previousMip=renderer.getActiveMipmapLevel?.()||0;
    const previousScissorTest=renderer.getScissorTest?.()||false;
    renderer.getViewport?.(oldViewport);renderer.getScissor?.(oldScissor);
    renderer.autoClear=true;renderer.setScissorTest?.(false);
    try {
      renderer.setRenderTarget(sceneTarget);renderer.render(scene,viewCamera);passes++;
      if(quality==='high'){
        blur(sceneTarget,halfA,1.65,0,true);blur(halfA,halfB,0,1.45);
        blur(halfB,quarterA,2.1,0);blur(quarterA,quarterB,0,2.1);
        displayUniforms.tBloomTight.value=halfB.texture;displayUniforms.tBloomWide.value=quarterB.texture;
        displayUniforms.uBloom.value=.38+charge*.15;
      }else{
        // Quarter/eighth-resolution bloom remains practical on mobile while
        // keeping the scene itself at its requested drawing-buffer resolution.
        blur(sceneTarget,halfA,2.2,0,true);blur(halfA,halfB,0,2.2);
        displayUniforms.tBloomTight.value=halfB.texture;displayUniforms.tBloomWide.value=black;
        displayUniforms.uBloom.value=.42+charge*.12;
      }
      displayUniforms.uCharge.value=charge;
      displayUniforms.uSolidBackground.value=scene.background?.isColor?1:0;
      if(scene.background?.isColor)displayUniforms.uBackground.value.copy(scene.background);
      for(let i=0;i<3;i++){
        const p=pulses[i],u=displayUniforms.uPulses.value[i];
        if(p)u.set(p.center.x,p.center.y,p.age/p.duration,p.strength);else u.set(.5,.5,1,0);
      }
      quad.material=displayMaterial;
      renderer.setRenderTarget(previousTarget,previousFace,previousMip);
      if(renderer.getViewport)renderer.setViewport?.(oldViewport);
      if(renderer.getScissor)renderer.setScissor?.(oldScissor);
      renderer.setScissorTest?.(previousScissorTest);
      renderer.render(fullscreenScene,camera);passes++;
    } finally {
      renderer.setRenderTarget(previousTarget,previousFace,previousMip);
      if(renderer.getViewport)renderer.setViewport?.(oldViewport);
      if(renderer.getScissor)renderer.setScissor?.(oldScissor);
      renderer.setScissorTest?.(previousScissorTest);renderer.autoClear=previousAutoClear;
    }
  }
  function dispose() {
    if(disposed)return;clear();disposed=true;fullscreenScene.remove(quad);
    for(const rt of targets)rt.dispose();
    geometry.dispose();bloomMaterial.dispose();displayMaterial.dispose();black.dispose();
  }
  if(renderer.getSize){renderer.getSize(size);resize(size.x,size.y,renderer.getPixelRatio?.()||1);}
  return {render,resize,setQuality,pulse,setCharge,clear,dispose,
    get stats(){return {supported,quality,active,width,height,pixelRatio,targets:disposed?0:targets.length,pulses:pulses.length,charge,time,passes,disposed};},
  };
}
