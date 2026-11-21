/**
 * <skill-box>: dependency-free, transparent WebGL cardboard box.
 * Click / Enter / Space to toggle. API: open(), close(), replay(), progress.
 * Attributes: src (closed-box image for the wall textures), speed (animation rate, default 1),
 * label-open / label-close (accessible names of the toggle), body-height (the body's height relative to
 * the original box, default 1; the walls then show the top part of the source image, so the sticker keeps its shape).
 * The camera and body never move; the four flaps rotate about real hinges.
 */
(() => {
  'use strict';
  const PI = Math.PI;
  const clamp = value => Math.max(0, Math.min(1, value));
  const ease = t => t * t * (3 - 2 * t);
  const stage = (t, start, end) => ease(clamp((t - start) / (end - start)));
  const add = (a, b) => a.map((v, i) => v + b[i]);
  const mul = (a, s) => a.map(v => v * s);
  const dot = (a, b) => a.reduce((s, v, i) => s + v * b[i], 0);

  class SkillBox extends HTMLElement {
    constructor() {
      super();
      this._progress = 0;
      this._target = 0;
      this._raf = 0;
      this._ready = false;
      this.attachShadow({ mode: 'open' });
      this.shadowRoot.innerHTML = `<style>
        :host { display:block; width:100%; aspect-ratio:1; position:relative; }
        button { display:block; width:100%; height:100%; padding:0; border:0;
          background:transparent; cursor:pointer; border-radius:28px;
          -webkit-tap-highlight-color:transparent; touch-action:manipulation; }
        button:focus-visible { outline:2px solid #9c7647; outline-offset:-12px; }
        canvas { display:block; width:100%; height:100%; }
        .error { position:absolute; inset:35% 10%; text-align:center;
          font:14px/1.7 system-ui; color:#665441; pointer-events:none; }
      </style><button type="button" aria-label="打开 skill 箱子" aria-expanded="false">
        <canvas aria-hidden="true"></canvas></button><span class="error" hidden></span>`;
      this._button = this.shadowRoot.querySelector('button');
      this._canvas = this.shadowRoot.querySelector('canvas');
      this._button.addEventListener('click', () => this.toggle());
      this._resize = new ResizeObserver(() => this.render());
    }

    connectedCallback() {
      this._resize.observe(this);
      this._button.setAttribute('aria-label', this.getAttribute('label-open') || '打开 skill 箱子');
      if (!this._initializing) this._initializing = this._init().catch(error => {
        const message = this.shadowRoot.querySelector('.error');
        message.textContent = '当前浏览器无法显示 3D 效果，请使用支持 WebGL 的浏览器。';
        message.hidden = false;
        this._button.disabled = true;
        console.error('SkillBox:', error);
      });
    }

    disconnectedCallback() {
      cancelAnimationFrame(this._raf);
      this._raf = 0;
      this._resize.disconnect();
    }

    get progress() { return this._progress; }
    set progress(value) {
      cancelAnimationFrame(this._raf);
      this._raf = 0;
      this._progress = clamp(Number(value) || 0);
      this._target = this._progress >= 0.5 ? 1 : 0;
      this.render();
      this._notify();
    }
    get isOpen() { return this._target === 1; }
    open() { this._animate(1); }
    close() { this._animate(0); }
    toggle() { this._animate(this._target === 1 ? 0 : 1); }
    replay() { this.progress = 0; this.open(); }

    _notify() {
      this._button.setAttribute('aria-expanded', String(this.isOpen));
      this._button.setAttribute('aria-label', this.isOpen ? (this.getAttribute('label-close') || '关闭 skill 箱子')
        : (this.getAttribute('label-open') || '打开 skill 箱子'));
      this.dispatchEvent(new CustomEvent('boxchange', { detail: {
        open: this.isOpen, progress: this._progress,
        animating: this._progress !== this._target,
      } }));
    }

    _animate(target) {
      cancelAnimationFrame(this._raf);
      this._target = target;
      const from = this._progress;
      const distance = Math.abs(target - from);
      if (!distance || matchMedia('(prefers-reduced-motion: reduce)').matches) {
        this._progress = target;
        this.render();
        this._notify();
        return;
      }
      // Interruption starts from the current position, without snapping.
      const start = performance.now();
      const duration = (target ? 1650 : 1450) * distance / (parseFloat(this.getAttribute('speed')) || 1);
      this._notify();
      const tick = now => {
        const t = clamp((now - start) / duration);
        this._progress = from + (target - from) * t;
        this.render();
        if (t < 1) this._raf = requestAnimationFrame(tick);
        else { this._raf = 0; this._notify(); }
      };
      this._raf = requestAnimationFrame(tick);
    }

    async _init() {
      const gl = this._canvas.getContext('webgl', {
        alpha:true, antialias:true, premultipliedAlpha:true,
        preserveDrawingBuffer:true,
      });
      if (!gl) throw new Error('WebGL unavailable');
      this._gl = gl;
      const compile = (type, source) => {
        const shader = gl.createShader(type);
        gl.shaderSource(shader, source);
        gl.compileShader(shader);
        if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(shader));
        return shader;
      };
      const program = gl.createProgram();
      gl.attachShader(program, compile(gl.VERTEX_SHADER, `
        attribute vec3 aPosition; attribute vec2 aUV;
        varying vec2 vUV;
        void main() { vUV=aUV; gl_Position=vec4(aPosition,1.0); }
      `));
      gl.attachShader(program, compile(gl.FRAGMENT_SHADER, `
        precision mediump float; varying vec2 vUV;
        uniform sampler2D uTexture; uniform float uShade;
        void main() {
          vec4 color=texture2D(uTexture,vUV);
          gl_FragColor=vec4(color.rgb*uShade,1.0);
        }
      `));
      gl.linkProgram(program);
      if (!gl.getProgramParameter(program, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(program));
      gl.useProgram(program);
      this._position = gl.getAttribLocation(program, 'aPosition');
      this._uv = gl.getAttribLocation(program, 'aUV');
      this._shade = gl.getUniformLocation(program, 'uShade');
      gl.uniform1i(gl.getUniformLocation(program, 'uTexture'), 0);
      this._buffer = gl.createBuffer();
      gl.bindBuffer(gl.ARRAY_BUFFER, this._buffer);
      gl.enableVertexAttribArray(this._position);
      gl.enableVertexAttribArray(this._uv);
      gl.vertexAttribPointer(this._position, 3, gl.FLOAT, false, 20, 0);
      gl.vertexAttribPointer(this._uv, 2, gl.FLOAT, false, 20, 12);
      gl.enable(gl.DEPTH_TEST);
      gl.depthFunc(gl.LEQUAL);
      gl.clearColor(0, 0, 0, 0);
      this._textures = {};
      this._k = Math.min(1, Math.max(.3, parseFloat(this.getAttribute('body-height')) || 1));
      this._makeMaterials();
      const source = this.getAttribute('src');
      if (source) {
        const image = new Image();
        image.src = source;
        try {
          await image.decode();
          // Sample the generated box's front and right walls into planar textures.
          const k = this._k, top = ([a, b, c, d]) => [a, b, b.map((v, i) => v + k * (c[i] - v)), a.map((v, i) => v + k * (d[i] - v))];
          this._textures.front = this._texture(this._unwrap(image,
            top([[116,350],[666,532],[645,1135],[116,960]])));
          this._textures.right = this._texture(this._unwrap(image,
            top([[690,522],[1135,273],[1135,921],[664,1143]])));
        } catch (error) {
          // The procedural material remains usable if an optional source is missing.
          console.warn('SkillBox uses its built-in material:', error.message);
        }
      }
      this._ready = true;
      this.render();
      this.dispatchEvent(new CustomEvent('boxready'));
    }

    _texture(canvas) {
      const gl = this._gl;
      const texture = gl.createTexture();
      gl.bindTexture(gl.TEXTURE_2D, texture);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, canvas);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
      return texture;
    }

    _unwrap(image, corners) {
      const source = document.createElement('canvas');
      source.width = image.naturalWidth;
      source.height = image.naturalHeight;
      const sourceContext = source.getContext('2d', { willReadFrequently:true });
      sourceContext.drawImage(image, 0, 0);
      const pixels = sourceContext.getImageData(0, 0, source.width, source.height).data;
      const canvas = document.createElement('canvas');
      canvas.width = canvas.height = 640;
      const context = canvas.getContext('2d');
      const output = context.createImageData(640, 640);
      const scaleX = source.width / 1254, scaleY = source.height / 1254;
      for (let y=0; y<640; y++) for (let x=0; x<640; x++) {
        const u=x/639, v=y/639;
        const sx=((1-u)*(1-v)*corners[0][0]+u*(1-v)*corners[1][0]+u*v*corners[2][0]+(1-u)*v*corners[3][0])*scaleX;
        const sy=((1-u)*(1-v)*corners[0][1]+u*(1-v)*corners[1][1]+u*v*corners[2][1]+(1-u)*v*corners[3][1])*scaleY;
        const ix=Math.min(source.width-2,Math.max(0,Math.floor(sx)));
        const iy=Math.min(source.height-2,Math.max(0,Math.floor(sy)));
        const dx=sx-ix, dy=sy-iy, target=(y*640+x)*4;
        for (let c=0;c<3;c++) {
          const at=(xx,yy)=>pixels[(yy*source.width+xx)*4+c];
          output.data[target+c]=at(ix,iy)*(1-dx)*(1-dy)+at(ix+1,iy)*dx*(1-dy)+at(ix,iy+1)*(1-dx)*dy+at(ix+1,iy+1)*dx*dy;
        }
        output.data[target+3]=255;
      }
      context.putImageData(output,0,0);
      return canvas;
    }

    _makeMaterials() {
      let seed=1847;
      const random=()=>((seed=(seed*1664525+1013904223)>>>0)/4294967296);
      const paper=(light, dark, sticker=false)=>{
        const c=document.createElement('canvas');c.width=c.height=640;
        const ctx=c.getContext('2d');
        const g=ctx.createLinearGradient(0,0,640,640);
        g.addColorStop(0,light);g.addColorStop(1,dark);
        ctx.fillStyle=g;ctx.fillRect(0,0,640,640);
        for(let i=0;i<11000;i++) {
          ctx.fillStyle=random()>.5?'rgba(255,246,218,.045)':'rgba(91,54,20,.035)';
          ctx.fillRect(random()*640,random()*640,.5+random(),2+random()*14);
        }
        if(sticker) {
          ctx.save();ctx.translate(196,211/this._k);ctx.scale(1,1/this._k);ctx.rotate(-.14);
          ctx.shadowColor='#765b3330';ctx.shadowBlur=8;ctx.shadowOffsetY=3;
          ctx.beginPath();ctx.ellipse(0,0,135,65,0,0,2*PI);
          ctx.fillStyle='#fffefa';ctx.fill();ctx.shadowColor='transparent';
          ctx.beginPath();ctx.ellipse(0,0,121,53,0,0,2*PI);
          ctx.strokeStyle='#141410';ctx.lineWidth=4;ctx.stroke();
          ctx.fillStyle='#141410';ctx.textAlign='center';ctx.textBaseline='middle';
          ctx.font='600 65px Arial';ctx.fillText('skill',0,2);ctx.restore();
        }
        return this._texture(c);
      };
      this._textures.front=paper('#eee1bf','#d4b17e',true);
      this._textures.right=paper('#e2cda5','#c79b65');
      this._textures.paper=paper('#e8d4af','#d2b181');
      this._textures.inner=paper('#be9864','#9d774a');
      this._textures.flapInner=paper('#e3c99f','#d0ae7d');
      const edge=document.createElement('canvas');edge.width=512;edge.height=32;
      const ec=edge.getContext('2d');ec.fillStyle='#d5bc91';ec.fillRect(0,0,512,32);
      ec.strokeStyle='#8b6a3e';ec.lineWidth=2;ec.beginPath();
      for(let x=0;x<=512;x++) {const y=16+11*Math.sin(x*PI/10);if(!x)ec.moveTo(x,y);else ec.lineTo(x,y);}
      ec.stroke();ec.strokeStyle='#f0dfbd';ec.lineWidth=4;
      ec.strokeRect(0,0,512,32);this._textures.edge=this._texture(edge);
    }

    render() {
      if (!this._ready || !this.isConnected) return;
      const gl=this._gl;
      const size=Math.max(1,Math.round(this.getBoundingClientRect().width*Math.min(devicePixelRatio||1,2)));
      if(this._canvas.width!==size||this._canvas.height!==size) this._canvas.width=this._canvas.height=size;
      gl.viewport(0,0,size,size);
      gl.clear(gl.COLOR_BUFFER_BIT|gl.DEPTH_BUFFER_BIT);
      const az=40*PI/180, el=24*PI/180;
      const camera=[Math.sin(az)*Math.cos(el),Math.sin(el),Math.cos(az)*Math.cos(el)];
      const project=([x,y,z])=>[
        (x*Math.cos(az)-z*Math.sin(az))*.415,
        (y*Math.cos(el)-(x*Math.sin(az)+z*Math.cos(az))*Math.sin(el))*.415-.12,
        -dot([x,y,z],camera)*.13,
      ];
      const quad=(points,material,shade=1)=>{
        const uv=[[0,0],[1,0],[1,1],[0,1]];
        const buffer=[];
        for(const i of [0,1,2,0,2,3])buffer.push(...project(points[i]),...uv[i]);
        gl.bindTexture(gl.TEXTURE_2D,this._textures[material]);
        gl.uniform1f(this._shade,shade);
        gl.bufferData(gl.ARRAY_BUFFER,new Float32Array(buffer),gl.DYNAMIC_DRAW);
        gl.drawArrays(gl.TRIANGLES,0,6);
      };
      const w=2.14,d=1.86,h=1.94*this._k,t=.022;
      const X=w/2,Z=d/2,Y=h/2,B=-h/2;
      // Outside walls remain stationary through the entire animation.
      quad([[-X,Y,Z],[X,Y,Z],[X,B,Z],[-X,B,Z]],'front');
      quad([[X,Y,Z],[X,Y,-Z],[X,B,-Z],[X,B,Z]],'right');
      quad([[X,Y,-Z],[-X,Y,-Z],[-X,B,-Z],[X,B,-Z]],'paper',.9);
      quad([[-X,Y,-Z],[-X,Y,Z],[-X,B,Z],[-X,B,-Z]],'paper',.94);
      const xi=X-t,zi=Z-t;
      quad([[-xi,Y,zi],[xi,Y,zi],[xi,B+t,zi],[-xi,B+t,zi]],'inner',.74);
      quad([[xi,Y,zi],[xi,Y,-zi],[xi,B+t,-zi],[xi,B+t,zi]],'inner',.9);
      quad([[xi,Y,-zi],[-xi,Y,-zi],[-xi,B+t,-zi],[xi,B+t,-zi]],'inner',.98);
      quad([[-xi,Y,-zi],[-xi,Y,zi],[-xi,B+t,zi],[-xi,B+t,-zi]],'inner',.87);
      quad([[-xi,B+t,-zi],[xi,B+t,-zi],[xi,B+t,zi],[-xi,B+t,zi]],'inner',.57);
      // Four narrow rim strips hide the gap between the inner and outer walls.
      quad([[-X,Y,Z],[X,Y,Z],[xi,Y,zi],[-xi,Y,zi]],'edge');
      quad([[X,Y,Z],[X,Y,-Z],[xi,Y,-zi],[xi,Y,zi]],'edge');
      quad([[X,Y,-Z],[-X,Y,-Z],[-xi,Y,-zi],[xi,Y,-zi]],'edge');
      quad([[-X,Y,-Z],[-X,Y,Z],[-xi,Y,zi],[-xi,Y,-zi]],'edge');

      const p=this._progress;
      const angles={front:stage(p,0,.72)*168*PI/180,back:stage(p,.035,.8)*148*PI/180,
        left:stage(p,.28,1)*133*PI/180,right:stage(p,.23,.96)*174*PI/180};
      const flap=(a,b,vector,normal)=>{
        const corners=[a,b,add(b,vector),add(a,vector)];
        const thickness=mul(normal,-.014);
        const underside=corners.map(point=>add(point,thickness));
        const facing=dot(normal,camera);
        // The two actual sides of the cardboard, with a thin corrugated edge.
        const shade=.91+.09*Math.max(0,dot(normal,[-.25,.9,.35]));
        quad(corners,'paper',shade);
        quad(underside,'flapInner',.96);
        for(let i=0;i<4;i++)quad([corners[i],corners[(i+1)%4],underside[(i+1)%4],underside[i]],'edge',facing>0?1:.94);
      };
      let a=angles.front;
      flap([-X,Y+.012,Z],[X,Y+.012,Z],[0,Z*Math.sin(a),-Z*Math.cos(a)],[0,Math.cos(a),Math.sin(a)]);
      a=angles.back;
      flap([X,Y+.008,-Z],[-X,Y+.008,-Z],[0,Z*Math.sin(a),Z*Math.cos(a)],[0,Math.cos(a),-Math.sin(a)]);
      a=angles.left;
      flap([-X,Y-.016,-Z],[-X,Y-.016,Z],[X*.86*Math.cos(a),X*.86*Math.sin(a),0],[-Math.sin(a),Math.cos(a),0]);
      a=angles.right;
      flap([X,Y-.012,Z],[X,Y-.012,-Z],[-X*.86*Math.cos(a),X*.86*Math.sin(a),0],[Math.sin(a),Math.cos(a),0]);
    }
  }
  if(!customElements.get('skill-box')) customElements.define('skill-box',SkillBox);
  window.SkillBox=SkillBox;
})();
