// Run with node scripts/check_jarvis_webgl.cjs.
// The hidden window exercises real WebGL, including shader compilation and context recovery.
const electron = require('electron');
if (typeof electron === 'string') {
  const { spawn } = require('node:child_process');
  const env = { ...process.env };
  delete env.ELECTRON_RUN_AS_NODE;
  const child = spawn(electron, [__filename], { env, windowsHide: true, stdio: 'inherit' });
  child.on('error', (error) => {
    console.error(error);
    process.exitCode = 1;
  });
  child.on('exit', (code) => {
    process.exitCode = code ?? 1;
  });
  return;
}
const { app, BrowserWindow } = electron;
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { readTemplates } = require('../tests/page-fixture.cjs');

const root = path.resolve(__dirname, '..');
const maximumZoomScale = 600 * 12;
const output = path.join(root, 'test-output', 'jarvis-webgl');
fs.mkdirSync(output, { recursive: true });
app.setPath('userData', path.join(output, 'profile'));

app.whenReady().then(async () => {
  const window = new BrowserWindow({
    width: 1320,
    height: 700,
    show: false,
    webPreferences: { backgroundThrottling: false },
  });
  try {
    await window.loadURL(
      'data:text/html,<body style="margin:0;display:flex;background:%23050c12;color:white">',
    );
    for (const name of ['jarvis-scene.js', 'jarvis-satellites.js', 'jarvis-webgl.js'])
      await window.webContents.executeJavaScript(
        fs.readFileSync(path.join(root, 'web', name), 'utf8'),
      );
    const readMap = (filename) =>
      JSON.parse(fs.readFileSync(path.join(root, 'web/assets/jarvis', filename), 'utf8'));
    const readCoastlines = (filename) =>
      readMap(filename).coordinates.map((line) =>
        line.map(([longitude, latitude]) => {
          const lon = (longitude * Math.PI) / 180,
            lat = (latitude * Math.PI) / 180;
          return [Math.cos(lat) * Math.sin(lon), -Math.sin(lat), Math.cos(lat) * Math.cos(lon)];
        }),
      );
    const coastlines = readCoastlines('earth-coastlines.json');
    const detailedCoastlines = readCoastlines('earth-coastlines-detail.json');
    const magneticLines = JSON.parse(
      fs.readFileSync(path.join(root, 'web/assets/jarvis/earth-magnetic-field.json'), 'utf8'),
    ).coordinates;
    await window.webContents.executeJavaScript(`
      window.scene = new JarvisScene(() => {
        window.seed = (Math.imul(window.seed || 42,1664525)+1013904223) >>> 0;
        return window.seed / 4294967296;
      });
      scene.setCoastlines(${JSON.stringify(coastlines)});
      window.canvas = document.createElement('canvas');
      canvas.width = canvas.height = 640;
      document.body.append(canvas);
      window.gpu = JarvisWebGL.create(canvas,scene);
      if (!gpu) throw new Error('WebGL2 is unavailable.');
      window.detailedCoastlines = ${JSON.stringify(detailedCoastlines)};
      gpu.setCoastlines(scene.coastlines, detailedCoastlines);
      window.reference = document.createElement('canvas');
      reference.width = reference.height = 640;
      document.body.append(reference);
      window.render = (rotation, inputLevel=0, outputLevel=0, size=600) => {
        const options = { width:640,height:640,ratio:1,size,phase:0.8,
          rotation,inputLevel,outputLevel,glow:1,voice:0 };
        gpu.render(options);
        const painter=reference.getContext('2d');
        painter.setTransform(1,0,0,1,0,0);
        painter.clearRect(0,0,640,640);
        painter.translate(320,320);
        painter.scale(600,600);
        scene.render(painter,{...options,pixelScale:600});
        const gl=gpu.gl;
        const pixels=new Uint8Array(640*640*4);
        gl.readPixels(0,0,640,640,gl.RGBA,gl.UNSIGNED_BYTE,pixels);
        let visible=0;
        for(let i=3;i<pixels.length;i+=4) if(pixels[i]>20) visible++;
        return {error:gl.getError(),visible,bytes:gpu.batches.reduce((sum,b)=>sum+b.bytes,0),
          buffers:gpu.batches.length,renderer:gl.getParameter(gl.RENDERER)};
      };
      void 0;
    `);
    const results = [];
    for (const [name, rotation, input, speech, size = 600] of [
      ['detail', { x: 0, y: 0, z: 0 }, 0, 0, 1100],
      ['front', { x: 0, y: 0, z: 0 }, 0, 0],
      ['maximum-zoom', { x: 0, y: 0, z: 0 }, 0, 0, maximumZoomScale],
      ['side', { x: 0.3, y: 1.3, z: 0.2 }, 0, 0],
      ['speech', { x: 0.2, y: 0.4, z: 0 }, 0.8, 0.7],
    ]) {
      const result = await window.webContents.executeJavaScript(
        `render(${JSON.stringify(rotation)},${input},${speech},${size})`,
      );
      assert.equal(result.error, 0, 'WebGL draws without errors');
      assert.ok(result.visible > 5000, 'The hologram contains visible geometry');
      assert.ok(result.bytes < 4 * 1024 * 1024, 'Static geometry stays below 4 MiB');
      results.push({ name, ...result });
      await window.webContents.executeJavaScript(
        'new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)))',
      );
      fs.writeFileSync(
        path.join(output, `${name}.png`),
        (await window.webContents.capturePage()).toPNG(),
      );
    }
    const glow = await window.webContents.executeJavaScript(`(() => {
      const sample = (renderer, voice, glow=1) => {
        const gl=renderer.gl, pixels=new Uint8Array(640*4);
        const originalDraw=renderer.draw;
        renderer.draw=function(batch) {
          if (batch===this.glow) originalDraw.call(this,batch);
        };
        // Measure the shader's own dithering separately from driver dithering.
        const driverDither=gl.isEnabled(gl.DITHER);
        gl.disable(gl.DITHER);
        renderer.render({width:640,height:640,size:600,phase:0,inputLevel:0,outputLevel:0,
          showEarth:false,glow,voice});
        renderer.draw=originalDraw;
        if (driverDither) gl.enable(gl.DITHER);
        gl.readPixels(0,320,640,1,gl.RGBA,gl.UNSIGNED_BYTE,pixels);
        return pixels;
      };
      const oldCanvas=document.createElement('canvas');
      oldCanvas.width=oldCanvas.height=640;
      const old=JarvisWebGL.create(oldCanvas,scene,{smoothGlow:false});
      const original=sample(old,0);
      old.dispose();
      const improved=sample(gpu,0), repeated=sample(gpu,0), speech=sample(gpu,1);
      const alpha=(pixels,x)=>pixels[4*x+3];
      const alphaChanges=(pixels)=>{
        let count=0;
        for(let x=421;x<585;x++) count+=Number(alpha(pixels,x)!==alpha(pixels,x-1));
        return count;
      };
      return {
        originalChanges:alphaChanges(original), improvedChanges:alphaChanges(improved),
        stable:improved.every((value,index)=>value===repeated[index]),
        premultiplied:improved.every((value,index)=>value<=improved[index|3]),
        transparentEdge:improved.slice(636*4).every(value=>value===0),
        silentGlow:alpha(improved,320), originalGlow:alpha(original,320),
        speechGlow:alpha(speech,320),
        zeroGlow:sample(gpu,0,0).every(value=>value===0), error:gpu.gl.getError(),
      };
    })()`);
    assert.equal(glow.error, 0);
    assert.ok(glow.improvedChanges > glow.originalChanges, 'Dithering breaks up flat alpha bands');
    assert.ok(glow.stable, 'Dithering stays stable across identical frames');
    assert.ok(glow.premultiplied && glow.transparentEdge && glow.zeroGlow);
    assert.ok(Math.abs(glow.silentGlow - glow.originalGlow) <= 1);
    assert.ok(glow.speechGlow > glow.silentGlow, 'Speech still brightens the glow');
    const scaleBrightness = await window.webContents.executeJavaScript(`(() => {
      const gl=gpu.gl;
      const pixels=new Uint8Array(640*640*4);
      const blueEnergy=(size)=>{
        gpu.render({width:640,height:640,size,phase:0.8,inputLevel:0,outputLevel:0,glow:1,voice:0});
        gl.readPixels(0,0,640,640,gl.RGBA,gl.UNSIGNED_BYTE,pixels);
        let sum=0;
        for(let i=2;i<pixels.length;i+=4) sum+=pixels[i];
        return sum/(size*size);
      };
      return {window:blueEnergy(600),companion:blueEnergy(300),error:gl.getError()};
    })()`);
    assert.equal(scaleBrightness.error, 0);
    const brightnessRatio = scaleBrightness.companion / scaleBrightness.window;
    assert.ok(brightnessRatio >= 0.85 && brightnessRatio <= 1.15, 'Resizing preserves brightness');
    for (const name of ['vendor/astronomy.browser.min.js', 'jarvis-astronomy.js']) {
      await window.webContents.executeJavaScript(
        fs.readFileSync(path.join(root, 'web', name), 'utf8'),
      );
    }
    const starCatalog = JSON.parse(
      fs.readFileSync(path.join(root, 'web/assets/jarvis/bright-stars.json'), 'utf8'),
    );
    const solar = await window.webContents.executeJavaScript(`(() => {
      const model = new JarvisAstronomy.JarvisAstronomy(Astronomy, ${JSON.stringify(starCatalog.stars)});
      const time = Date.UTC(2026, 11, 7);
      const gl = gpu.gl;
      const draw = gl.drawArraysInstanced.bind(gl);
      let draws = 0;
      gl.drawArraysInstanced = (...args) => { draws++; draw(...args); };
      const options = { width: 640, height: 640, size: 600, rotation: { x: 0.52, y: 0, z: 0 },
        phase: 0, inputLevel: 0, outputLevel: 0, glow: 1, voice: 0 };
      gpu.render({ ...options, astronomy: model.at(time), showEffects: false });
      const stars = gpu.stars;
      const orbits = gpu.orbits;
      const bodies = gpu.bodies;
      const pixels = new Uint8Array(640 * 640 * 4);
      gl.readPixels(0, 0, 640, 640, gl.RGBA, gl.UNSIGNED_BYTE, pixels);
      const visible = pixels.filter((value, index) => index % 4 === 3 && value > 20).length;
      const initialDraws = draws;
      draws = 0;
      gpu.render({ ...options, astronomy: model.at(time + 60_000) });
      const sunEffectDraws = draws;
      const reused = gpu.stars === stars && gpu.orbits !== orbits && gpu.bodies !== bodies;
      const currentOrbits = gpu.orbits;
      const bytes = stars.bytes + orbits.bytes + bodies.bytes;
      draws = 0;
      const earthView = model.at(time + 60_000, false);
      gpu.render({ ...options, astronomy: earthView });
      const earthDraws = draws;
      const earthReused = gpu.stars === stars && gpu.orbits === currentOrbits;
      const aim = JarvisMath.rotationMatrix(-1.48, -0.15, 0);
      const sun = earthView.markers.find(body => body.name === 'Sun');
      const [x, y] = JarvisAstronomy.projectBody(sun.point, aim, options.size, earthView);
      const pixel = new Uint8Array(4);
      gpu.render({ ...options, viewMatrix: aim, astronomy: earthView });
      gl.readPixels(Math.round(320 + x), Math.round(320 - y), 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, pixel);
      const sunAlpha = pixel[3];
      draws = 0;
      gpu.render(options);
      const globeDraws = draws;
      const released = !gpu.stars && !gpu.orbits && !gpu.bodies;
      draws = 0;
      gpu.render({ ...options, showEarth: false });
      const effectDraws = draws;
      gl.drawArraysInstanced = draw;
      return { initialDraws, sunEffectDraws, effectDraws, earthDraws, globeDraws, visible, reused, earthReused, released, bytes, sunAlpha,
        error: gl.getError() };
    })()`);
    assert.equal(solar.error, 0);
    assert.equal(solar.initialDraws, 3);
    assert.ok(solar.effectDraws > 0);
    assert.equal(solar.sunEffectDraws, solar.initialDraws + solar.effectDraws);
    assert.equal(solar.earthDraws, solar.globeDraws + 3);
    assert.ok(solar.earthReused);
    assert.ok(solar.sunAlpha > 220, 'The physically projected solar disk is visible in WebGL');
    assert.ok(solar.visible > 1000 && solar.reused && solar.released);
    const satellites = await window.webContents.executeJavaScript(`(() => {
      const gl = gpu.gl;
      const points = new Float32Array([
        0.22, 0, 0, 0.26, 0, 0,
        0.3, 0, 0, 0.3, 0, 0,
        0.4, 0, 0, 0.4, 0, 0,
        0, 0, -0.3, 0, 0, -0.3,
      ]);
      const satelliteFrame = { points, blend: 0.5 };
      const identity = JarvisMath.rotationMatrix(0, 0, 0);
      const options = { width:640, height:640, size:600, planetMatrix:identity,
        showEarth:false, showEffects:false, satelliteFrame, phase:0, inputLevel:0, outputLevel:0 };
      const pointAlpha = (x, y) => {
        const pixel = new Uint8Array(4);
        gl.readPixels(x, 639-y, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, pixel);
        return pixel[3];
      };
      gpu.render(options);
      const batch = gpu.satellites;
      const bright = pointAlpha(464, 320);
      const leo = pointAlpha(500, 320);
      const meo = pointAlpha(560, 320);
      const rear = pointAlpha(320, 320);
      gpu.render({ ...options, showEarth:true });
      const occluded = pointAlpha(320, 320);
      const reused = gpu.satellites === batch;
      gpu.render({ ...options, showEarth:true, satelliteFrame:null });
      const earth = pointAlpha(320, 320);
      const painter = reference.getContext('2d');
      painter.setTransform(1,0,0,1,0,0);
      painter.clearRect(0,0,640,640);
      painter.translate(320,320);
      painter.scale(600,600);
      JarvisSatellites.paintSatellites(painter, satelliteFrame, identity, 600, true);
      return { bright, leo, meo, rear, occluded, earth, reused, released: !gpu.satellites,
        canvasBright: painter.getImageData(464,320,1,1).data[3],
        canvasLeo: painter.getImageData(500,320,1,1).data[3],
        canvasMeo: painter.getImageData(560,320,1,1).data[3],
        canvasOccluded: painter.getImageData(320,320,1,1).data[3], error:gl.getError() };
    })()`);
    assert.equal(satellites.error, 0);
    assert.ok(satellites.bright > 15 && satellites.rear > 15);
    assert.equal(satellites.occluded, satellites.earth);
    assert.ok(satellites.canvasBright > 15 && satellites.canvasOccluded === 0);
    for (const [geo, leo, meo] of [
      [satellites.bright, satellites.leo, satellites.meo],
      [satellites.canvasBright, satellites.canvasLeo, satellites.canvasMeo],
    ]) {
      assert.ok(
        Math.max(geo, leo, meo) - Math.min(geo, leo, meo) <= 2,
        'Satellite opacity is uniform',
      );
    }
    assert.ok(satellites.reused && satellites.released);
    const magnetic = await window.webContents.executeJavaScript(`(() => {
      const gl=gpu.gl;
      const lines=${JSON.stringify(magneticLines)};
      const bufferData=gl.bufferData.bind(gl), draw=gl.drawArraysInstanced.bind(gl);
      let uploads=0, draws=0;
      gl.bufferData=(...args)=>{uploads++; return bufferData(...args);};
      gl.drawArraysInstanced=(...args)=>{draws++; return draw(...args);};
      gpu.setMagneticLines(lines);
      gpu.setMagneticLines(lines);
      const options={width:640,height:640,size:600,phase:0,
        rotation:{x:0,y:0,z:0},inputLevel:0,outputLevel:0,glow:1,voice:0,
        showEarth:false,showEffects:false,magneticOpacity:1};
      gpu.render(options);
      const pixels=new Uint8Array(640*640*4);
      gl.readPixels(0,0,640,640,gl.RGBA,gl.UNSIGNED_BYTE,pixels);
      const visible=pixels.some((value, index)=>index%4===3 && value>10);
      const shownDraws=draws;
      draws=0;
      gpu.render({...options,magneticOpacity:0});
      const hiddenDraws=draws;
      const bytes=gpu.magnetic.bytes;
      gpu.setMagneticLines(null);
      gl.bufferData=bufferData;
      gl.drawArraysInstanced=draw;
      return {uploads,shownDraws,hiddenDraws,bytes,visible,error:gl.getError()};
    })()`);
    assert.equal(magnetic.error, 0);
    assert.equal(magnetic.uploads, 1, 'Magnetic lines upload only once per graphics context');
    assert.equal(magnetic.shownDraws, 1, 'All magnetic lines use a single draw call');
    assert.equal(magnetic.hiddenDraws, 0, 'Hidden layers do not make draw calls');
    assert.ok(magnetic.visible && magnetic.bytes < 128 * 1024);
    const lineWidths = await window.webContents.executeJavaScript(`(() => {
      const originalDraw=gpu.draw;
      const line=[[[-0.5,0,Math.sqrt(0.75)],[0.5,0,Math.sqrt(0.75)]]];
      gpu.setCoastlines(line,line);
      gpu.draw=function(batch) {
        if(batch===this.coast || batch===this.detailedCoast) originalDraw.call(this,batch);
      };
      const widths=[600,${maximumZoomScale}].map(size=>{
        gpu.render({width:640,height:640,size,phase:0,
          rotation:{x:0,y:0,z:0},inputLevel:0,outputLevel:0,glow:0,voice:0});
        const gl=gpu.gl, pixels=new Uint8Array(640*4);
        gl.readPixels(320,0,1,640,gl.RGBA,gl.UNSIGNED_BYTE,pixels);
        let covered=0;
        for(let i=3;i<pixels.length;i+=4) if(pixels[i]>64) covered++;
        return covered;
      });
      gpu.draw=originalDraw;
      gpu.setCoastlines(scene.coastlines,detailedCoastlines);
      return widths;
    })()`);
    assert.ok(
      lineWidths.every((width) => width >= 1 && width <= 3),
      'Coastlines stay thin at ordinary and maximum zoom',
    );
    const lifecycle = await window.webContents.executeJavaScript(`(async () => {
      const gl=gpu.gl;
      const selections=[];
      const bufferData=gl.bufferData.bind(gl);
      let uploads=0;
      gl.bufferData=(...args)=>{uploads++; return bufferData(...args);};
      const checkDetail=(size,ratio=1)=>{
        gpu.render({width:640,height:640,ratio,size,phase:0.8,
          rotation:{x:0,y:0,z:0},inputLevel:0,outputLevel:0,glow:1,voice:0});
        selections.push(gpu.detailedCoastActive);
      };
      checkDetail(600);
      checkDetail(1050);
      checkDetail(920);
      checkDetail(820);
      checkDetail(525,2);
      for(let i=0;i<60;i++) checkDetail(i%2 ? 600 : 1100);
      if(uploads!==0) throw new Error('Zoom uploaded geometry again.');
      gl.bufferData=bufferData;
      const buffers=gpu.batches.map(b=>b.buffer), program=gpu.program;
      const initial=gpu.batches.reduce((sum,b)=>sum+b.bytes,0);
      gpu.setCoastlines(scene.coastlines.slice(),detailedCoastlines.slice());
      const replaced=gpu.batches.reduce((sum,b)=>sum+b.bytes,0);
      gpu.dispose();
      if(buffers.some(b=>gl.isBuffer(b)) || gl.isProgram(program))
        throw new Error('GPU resources were not released.');
      const extension=gl.getExtension('WEBGL_lose_context');
      await new Promise((resolve,reject)=>{
        canvas.addEventListener('webglcontextlost',event=>{
          event.preventDefault();
          setTimeout(()=>extension.restoreContext(),0);
        },{once:true});
        canvas.addEventListener('webglcontextrestored',resolve,{once:true});
        extension.loseContext();
        setTimeout(()=>reject(new Error('Context restoration timed out.')),10000);
      });
      gpu=JarvisWebGL.create(canvas,scene);
      gpu.setCoastlines(scene.coastlines,detailedCoastlines);
      const restored=render({x:0,y:0,z:0});
      // Any CPU geometry rebuild in the animation path fails this benchmark.
      scene.buildFrame=()=>{throw new Error('CPU geometry rebuilt during GPU rendering.');};
      const start=performance.now();
      for(let i=0;i<300;i++) gpu.render({width:640,height:640,ratio:1,size:600,
        phase:i/30,rotation:{x:0,y:0,z:0},inputLevel:0,outputLevel:0,glow:1,voice:0});
      const elapsed=performance.now()-start;
      gpu.dispose();
      return {initial,replaced,restored,selections:selections.slice(0,5),uploads,
        detailBytes:gpu.detailedCoast.bytes,cpuSubmissionMsPerFrame:elapsed/300};
    })()`);
    assert.equal(
      lifecycle.initial,
      lifecycle.replaced,
      'Replacing coastlines does not grow buffers',
    );
    assert.equal(lifecycle.restored.error, 0);
    assert.deepEqual(lifecycle.selections, [false, true, true, false, true]);
    const jarvisTemplate = readTemplates('jarvisDisplayTemplate');
    const globeMaps = Object.fromEntries(
      ['earth-coastlines.json', 'earth-coastlines-detail.json', 'earth-magnetic-field.json'].map(
        (name) => ['/assets/jarvis/' + name, readMap(name)],
      ),
    );
    await window.webContents.executeJavaScript(`
      document.body.insertAdjacentHTML('beforeend',
        '<div id="avatarStage" style="position:fixed;left:0;top:0;width:500px;height:600px"></div>'+
        '<audio id="speechPlayer"></audio><input id="avatarEnabled" type="checkbox" checked>'+
        '<input id="jarvisShowSolarSystem" type="checkbox" checked hidden>'+
        '<input id="jarvisSunCentered" type="checkbox" hidden>'+
        ${JSON.stringify(jarvisTemplate)});
      Object.defineProperty(document,'hidden',{value:false,configurable:true});
      window.IntersectionObserver=class { observe() {} };
      window.HlasResources={active:false};
      window.JarvisSatellites=undefined;
      window.mapRequests=[];
      const globeMaps=${JSON.stringify(globeMaps)};
      window.fetch=async(url)=>{
        if(url.endsWith('bright-stars.json'))
          return {ok:true,json:async()=>(${JSON.stringify(starCatalog)})};
        mapRequests.push(url);
        return {ok: Boolean(globeMaps[url]), json:async()=>globeMaps[url]};
      };
      window.nextFrame=null;
      window.captureFrame=requestAnimationFrame.bind(window);
      window.requestAnimationFrame=callback=>{window.nextFrame=callback;return 1;};
      window.cancelAnimationFrame=()=>{window.nextFrame=null;};
      window.driverCreations=0;
      const createGpu=JarvisWebGL.create;
      JarvisWebGL.create=(canvas,scene)=>{
        window.driverCreations++;
        window.driverGpu=createGpu(canvas,scene);
        return window.driverGpu;
      };
      JarvisScene.prototype.buildFrame=()=>{throw new Error('Controller rebuilt CPU geometry.');};
      void 0;
    `);
    await window.webContents.executeJavaScript(
      fs.readFileSync(path.join(root, 'web/jarvis.js'), 'utf8'),
    );
    const controller = await window.webContents.executeJavaScript(`(async()=>{
      const tick=now=>{
        if(!window.nextFrame) throw new Error('Controller did not schedule animation.');
        const callback=window.nextFrame;
        window.nextFrame=null;
        callback(performance.now()+now);
      };
      HlasJarvis.setActive(true);
      await new Promise(resolve=>setTimeout(resolve,0));
      tick(1000);
      const canvas=document.getElementById('jarvisAvatar');
      if(canvas.width!==Math.round(500*Math.min(devicePixelRatio||1,2)))
        throw new Error('Controller did not size its drawing buffer: '+canvas.width);
      HlasJarvis.setActive(false);
      if(canvas.width!==1 || window.nextFrame) throw new Error('Controller did not suspend.');
      HlasJarvis.setActive(true);
      tick(1100);
      for(let i=0;i<2;i++) {
        const lost=new Promise(resolve=>canvas.addEventListener('webglcontextlost',resolve,{once:true}));
        HlasResources.active=true;
        window.dispatchEvent(new Event('hlas:resource-state'));
        await lost;
        if(window.nextFrame) throw new Error('Resource saving left animation running.');
        const restored=new Promise((resolve,reject)=>{
          canvas.addEventListener('webglcontextrestored',resolve,{once:true});
          setTimeout(()=>reject(new Error('Controller context restoration timed out.')),10000);
        });
        HlasResources.active=false;
        window.dispatchEvent(new Event('hlas:resource-state'));
        await restored;
        tick(1200+i*100);
      }
      const error=driverGpu.gl.getError();
      const creations=window.driverCreations;
      if(!driverGpu.detailedCoast) throw new Error('Detailed coastline was not restored.');
      HlasJarvis.setActive(false);
      return {error,creations,mapRequests};
    })()`);
    assert.equal(controller.error, 0);
    assert.equal(controller.creations, 4);
    assert.deepEqual(controller.mapRequests.sort(), [
      '/assets/jarvis/earth-coastlines-detail.json',
      '/assets/jarvis/earth-coastlines.json',
      '/assets/jarvis/earth-magnetic-field.json',
    ]);
    await window.webContents.insertCSS(
      fs.readFileSync(path.join(root, 'web/styles/style.css'), 'utf8'),
    );
    await window.webContents.executeJavaScript(`(async () => {
      canvas.hidden = reference.hidden = true;
      const stage = document.getElementById('avatarStage');
      stage.style.width = '780px';
      stage.style.height = '660px';
      document.getElementById('avatarEnabled').style.display = 'none';
      Date.now = () => Date.UTC(2026, 11, 7);
      HlasJarvis.setActive(true);
      nextFrame(performance.now() + 1000);
      await new Promise(resolve => setTimeout(resolve, 0));
      nextFrame(performance.now() + 1100);
      const labels = document.getElementById('jarvisAstronomyLabels');
      const sun = [...labels.children].find(label => label.textContent === 'Sun');
      if (labels.hidden || !labels.textContent.includes('Moon') || !sun ||
          sun.style.visibility !== 'hidden' || driverGpu.gl.getError())
        throw new Error('The close camera did not keep off-screen bodies out of the picture.');
      await new Promise(resolve => captureFrame(() => captureFrame(resolve)));
    })()`);
    fs.writeFileSync(
      path.join(output, 'earth-with-stars-and-planets.png'),
      (await window.webContents.capturePage({ x: 0, y: 0, width: 780, height: 660 })).toPNG(),
    );
    await window.webContents.executeJavaScript(`(async () => {
      const globe = document.getElementById('jarvisAvatar');
      for (let i = 0; i < 20; i++) globe.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowUp' }));
      globe.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowLeft' }));
      globe.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowLeft' }));
      nextFrame(performance.now() + 1200);
      const labels = document.getElementById('jarvisAstronomyLabels');
      const visible = [...labels.children]
        .filter(label => label.style.visibility !== 'hidden').map(label => label.textContent);
      if (!visible.includes('Sun') || driverGpu.gl.getError())
        throw new Error('The Sun did not appear when the camera turned toward it.');
      await new Promise(resolve => captureFrame(() => captureFrame(resolve)));
    })()`);
    fs.writeFileSync(
      path.join(output, 'earth-true-scale-sun.png'),
      (await window.webContents.capturePage({ x: 0, y: 0, width: 780, height: 660 })).toPNG(),
    );
    await window.webContents.executeJavaScript(`(async () => {
      const solarSystem = document.getElementById('jarvisShowSolarSystem');
      const labels = document.getElementById('jarvisAstronomyLabels');
      solarSystem.checked = false;
      solarSystem.dispatchEvent(new Event('change'));
      nextFrame(performance.now() + 1300);
      if (!labels.hidden || driverGpu.bodies)
        throw new Error('The solar system setting did not hide the bodies and labels.');
      solarSystem.checked = true;
      solarSystem.dispatchEvent(new Event('change'));
      const sun = document.getElementById('jarvisSunCentered');
      sun.checked = true;
      sun.dispatchEvent(new Event('change'));
      nextFrame(performance.now() + 1400);
      if (labels.hidden || !labels.textContent.includes('Earth') || driverGpu.gl.getError())
        throw new Error('The rendered Sun-centered view is incomplete.');
      await new Promise(resolve => captureFrame(() => captureFrame(resolve)));
    })()`);
    fs.writeFileSync(
      path.join(output, 'solar-system.png'),
      (await window.webContents.capturePage({ x: 0, y: 0, width: 780, height: 660 })).toPNG(),
    );
    const summary = JSON.stringify(
      {
        results,
        glow,
        scaleBrightness,
        solar,
        magnetic,
        lineWidths,
        lifecycle,
        controller,
      },
      null,
      2,
    );
    fs.mkdirSync(path.join(root, 'logs'), { recursive: true });
    fs.writeFileSync(path.join(root, 'logs', 'jarvis-webgl-result.json'), summary);
    console.log(summary);
    app.exit(0);
  } catch (error) {
    console.error(error);
    app.exit(1);
  }
});
