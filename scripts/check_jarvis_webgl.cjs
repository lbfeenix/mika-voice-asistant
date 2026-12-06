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
    for (const name of ['jarvis-scene.js', 'jarvis-webgl.js'])
      await window.webContents.executeJavaScript(
        fs.readFileSync(path.join(root, 'web', name), 'utf8'),
      );
    const readCoastlines = (filename) =>
      JSON.parse(
        fs.readFileSync(path.join(root, 'web/assets/jarvis', filename), 'utf8'),
      ).coordinates.map((line) =>
        line.map(([longitude, latitude]) => {
          const lon = (longitude * Math.PI) / 180,
            lat = (latitude * Math.PI) / 180;
          return [Math.cos(lat) * Math.sin(lon), -Math.sin(lat), Math.cos(lat) * Math.cos(lon)];
        }),
      );
    const coastlines = readCoastlines('earth-coastlines.json');
    const detailedCoastlines = readCoastlines('earth-coastlines-detail.json');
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
        const options = { width:640,height:640,ratio:1,size,phase:0.8,spin:0.8,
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
      ['maximum-zoom', { x: 0, y: 0, z: 0 }, 0, 0, 4400],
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
    const lineWidths = await window.webContents.executeJavaScript(`(() => {
      const originalDraw=gpu.draw;
      const line=[[[-0.5,0,Math.sqrt(0.75)],[0.5,0,Math.sqrt(0.75)]]];
      gpu.setCoastlines(line,line);
      gpu.draw=function(batch) {
        if(batch===this.coast || batch===this.detailedCoast) originalDraw.call(this,batch);
      };
      const widths=[600,4400].map(size=>{
        gpu.render({width:640,height:640,size,phase:0,spin:0,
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
        gpu.render({width:640,height:640,ratio,size,phase:0.8,spin:0.8,
          rotation:{x:0,y:0,z:0},inputLevel:0,outputLevel:0,glow:1,voice:0});
        selections.push(gpu.detailedCoastActive);
      };
      checkDetail(600);
      checkDetail(800);
      checkDetail(700);
      checkDetail(600);
      checkDetail(400,2);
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
        phase:i/30,spin:i/30,rotation:{x:0,y:0,z:0},inputLevel:0,outputLevel:0,glow:1,voice:0});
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
    await window.webContents.executeJavaScript(`
      document.body.insertAdjacentHTML('beforeend',
        '<div id="avatarStage" style="position:fixed;left:0;top:0;width:500px;height:600px"></div>'+
        '<audio id="speechPlayer"></audio><input id="avatarEnabled" type="checkbox" checked>'+
        ${JSON.stringify(jarvisTemplate)});
      Object.defineProperty(document,'hidden',{value:false,configurable:true});
      window.IntersectionObserver=class { observe() {} };
      window.HlasResources={active:false};
      window.mapRequests=[];
      window.fetch=async(url)=>{
        mapRequests.push(url);
        return {ok:true,json:async()=>({type:'MultiLineString',coordinates:[[[0,0],[1,1]]]})};
      };
      window.nextFrame=null;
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
    ]);
    fs.mkdirSync(path.join(root, 'logs'), { recursive: true });
    fs.writeFileSync(
      path.join(root, 'logs', 'jarvis-webgl-result.json'),
      JSON.stringify({ results, lineWidths, lifecycle, controller }, null, 2),
    );
    console.log(JSON.stringify({ results, lifecycle, controller }, null, 2));
    app.exit(0);
  } catch (error) {
    console.error(error);
    app.exit(1);
  }
});
