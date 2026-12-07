const scene = document.querySelector(".scene");
const glass = document.querySelector(".glass");
const themeButton = document.querySelector(".theme-button");
const canvas = document.querySelector(".optics");
const field = document.querySelector(".droplet-field");
const droplets = [...field.querySelectorAll(".droplet")];

function moveDroplet(droplet, x, y) {
  const bounds = field.getBoundingClientRect();
  const radius = droplet.offsetWidth / 2;
  const clamp = (value, size) => Math.max(radius, Math.min(size - radius, value));
  droplet.style.left = `${clamp(x, bounds.width) / bounds.width * 100}%`;
  droplet.style.top = `${clamp(y, bounds.height) / bounds.height * 100}%`;
  drawOptics?.();
}

const directions = {
  ArrowLeft: [-1, 0],
  ArrowRight: [1, 0],
  ArrowUp: [0, -1],
  ArrowDown: [0, 1],
};

for (const droplet of droplets) {
  let drag;
  droplet.addEventListener("pointerdown", (event) => {
    if (event.button !== 0 || drag) return;
    const bounds = droplet.getBoundingClientRect();
    drag = {
      id: event.pointerId,
      x: event.clientX - bounds.left - bounds.width / 2,
      y: event.clientY - bounds.top - bounds.height / 2,
    };
    droplet.setPointerCapture(event.pointerId);
  });

  droplet.addEventListener("pointermove", (event) => {
    if (drag?.id !== event.pointerId) return;
    const bounds = field.getBoundingClientRect();
    moveDroplet(droplet, event.clientX - bounds.left - drag.x,
      event.clientY - bounds.top - drag.y);
  });

  droplet.addEventListener("lostpointercapture", (event) => {
    if (drag?.id === event.pointerId) drag = undefined;
  });

  droplet.addEventListener("keydown", (event) => {
    const direction = directions[event.key];
    if (!direction) return;
    event.preventDefault();
    moveDroplet(droplet, droplet.offsetLeft + direction[0] * 8,
      droplet.offsetTop + direction[1] * 8);
  });
}

themeButton.addEventListener("click", () => {
  const isWarm = scene.classList.toggle("warm");
  themeButton.setAttribute("aria-pressed", String(isWarm));
  drawOptics?.();
});

function createOptics() {
  const gl = canvas.getContext("webgl", { alpha: false, antialias: false });
  if (!gl) return;

  const program = gl.createProgram();
  const shaders = [
    [gl.VERTEX_SHADER, `
      attribute vec2 position;
      void main() { gl_Position = vec4(position, 0.0, 1.0); }
    `],
    [gl.FRAGMENT_SHADER, `
      precision mediump float;
      uniform vec2 viewport;
      uniform vec4 card;
      uniform float pixelRatio;
      uniform float radius;
      uniform float warmth;
      uniform vec3 droplets[2];

      vec3 backdrop(vec2 point) {
        vec2 p = (point - viewport * 0.5) / min(viewport.x, 900.0);
        vec3 ink = mix(vec3(.035, .046, .12), vec3(.10, .04, .08), warmth);
        vec3 blue = mix(vec3(.24, .35, .82), vec3(.8, .25, .36), warmth);
        vec3 pink = mix(vec3(.73, .45, 1.), vec3(1., .65, .35), warmth);
        vec3 color = ink + blue * .30 * exp(-3. * length(p - vec2(.25, .15)));
        vec2 q = mat2(.82, .57, -.57, .82) * (p - vec2(.05, .02));
        float angle = atan(q.y * 1.8, q.x);
        float ribbon = length(vec2(q.x, q.y * 1.9)) - .39;
        float width = .062 + .025 * sin(angle * 2.);
        float band = 1. - smoothstep(width - .012, width + .005, abs(ribbon));
        vec3 silk = mix(blue * .55, pink, .5 + .5 * cos(angle * 1.5 - ribbon * 27.));
        float seam = exp(-abs(ribbon - width * .62) * 150.);
        color += (silk * .68 + pink * seam * .36) * band;
        color += pink * .16 * exp(-abs(abs(ribbon) - width) * 90.);
        return color;
      }

      float roundedBox(vec2 p, vec2 halfSize) {
        vec2 q = abs(p) - halfSize + radius;
        return length(max(q, 0.)) + min(max(q.x, q.y), 0.) - radius;
      }

      float dropShape(vec2 point) {
        float first = length(point - droplets[0].xy) - droplets[0].z;
        float second = length(point - droplets[1].xy) - droplets[1].z;
        float bridge = max(10. - abs(first - second), 0.) / 10.;
        return min(first, second) - bridge * bridge * 2.5;
      }

      void main() {
        vec2 point = vec2(gl_FragCoord.x, viewport.y * pixelRatio - gl_FragCoord.y)
          / pixelRatio;
        vec2 halfSize = card.zw * .5;
        vec2 p = point - card.xy - halfSize;
        float distance = roundedBox(p, halfSize);
        vec3 color = backdrop(point);

        if (distance < 1.) {
          vec2 corner = max(abs(p) - halfSize + radius, 0.) * sign(p);
          vec2 normal = corner / max(length(corner), .01);
          float depth = max(-distance, 0.);
          float bend = 25. * exp(-depth / 7.);
          vec2 samplePoint = point - normal * bend + p * .025;
          vec3 glassColor = backdrop(samplePoint);
          glassColor.r = backdrop(samplePoint - normal * bend * .12).r;
          glassColor.b = backdrop(samplePoint + normal * bend * .12).b;

          float light = clamp(dot(normal, vec2(-.45, -.89)), 0., 1.);
          float rim = exp(-abs(depth - .6) * 1.4);
          float innerRim = exp(-abs(depth - 3.5) * .8);
          glassColor = glassColor * .78 + vec3(.048, .044, .066);
          glassColor += vec3(.72, .80, 1.) * (rim * (.15 + light * .57)
            + innerRim * (.04 + light * .10));
          color = mix(color, glassColor, 1. - smoothstep(-.6, .6, distance));
        }

        float drop = dropShape(point);
        if (drop < 5. && distance < 0.) {
          vec2 slope = vec2(dropShape(point + vec2(1., 0.)) - drop,
            dropShape(point + vec2(0., 1.)) - drop);
          vec2 edge = slope / max(length(slope), .01);
          float depth = max(-drop, 0.);
          float rim = exp(-abs(depth - 1.) * .65);
          float highlight = pow(max(dot(edge, vec2(-.6, -.8)), 0.), 4.);
          vec3 lens = backdrop(point - edge * (5. + 10. * exp(-depth / 5.)));
          lens = lens * .88 + vec3(.085, .096, .145);
          lens += vec3(.75, .85, 1.) * rim * (.18 + highlight * .65);
          color *= 1. - .22 * exp(-drop * .6) * smoothstep(0., 1., drop);
          color = mix(color, lens, 1. - smoothstep(-.7, .7, drop));
        }

        gl_FragColor = vec4(color, 1.);
      }
    `],
  ];

  for (const [type, source] of shaders) {
    const shader = gl.createShader(type);
    gl.shaderSource(shader, source);
    gl.compileShader(shader);
    if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) return;
    gl.attachShader(program, shader);
    gl.deleteShader(shader);
  }

  gl.linkProgram(program);
  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) return;

  gl.useProgram(program);
  gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
  const position = gl.getAttribLocation(program, "position");
  gl.enableVertexAttribArray(position);
  gl.vertexAttribPointer(position, 2, gl.FLOAT, false, 0, 0);

  const viewport = gl.getUniformLocation(program, "viewport");
  const card = gl.getUniformLocation(program, "card");
  const pixelRatio = gl.getUniformLocation(program, "pixelRatio");
  const radius = gl.getUniformLocation(program, "radius");
  const warmth = gl.getUniformLocation(program, "warmth");
  const dropUniform = gl.getUniformLocation(program, "droplets[0]");

  function draw() {
    if (gl.isContextLost()) return;
    const frame = scene.getBoundingClientRect();
    const bounds = glass.getBoundingClientRect();
    const scale = Math.min(devicePixelRatio, 1.5);
    const width = Math.round(frame.width * scale);
    const height = Math.round(frame.height * scale);
    if (canvas.width !== width) canvas.width = width;
    if (canvas.height !== height) canvas.height = height;
    gl.viewport(0, 0, canvas.width, canvas.height);
    gl.uniform2f(viewport, canvas.width / scale, canvas.height / scale);
    gl.uniform4f(card, bounds.left - frame.left, bounds.top - frame.top,
      bounds.width, bounds.height);
    gl.uniform1f(pixelRatio, scale);
    gl.uniform1f(radius, parseFloat(getComputedStyle(glass).borderTopLeftRadius));
    gl.uniform1f(warmth, Number(scene.classList.contains("warm")));
    gl.uniform3fv(dropUniform, droplets.flatMap((droplet) => {
      const area = droplet.getBoundingClientRect();
      const radius = area.width / 2;
      return [area.left - frame.left + radius, area.top - frame.top + radius, radius];
    }));
    gl.drawArrays(gl.TRIANGLES, 0, 3);
  }

  canvas.addEventListener("webglcontextlost", () => scene.classList.remove("optics-ready"));
  const observer = new ResizeObserver(draw);
  observer.observe(scene);
  observer.observe(glass);
  draw();
  scene.classList.add("optics-ready");
  return draw;
}

const drawOptics = createOptics();
