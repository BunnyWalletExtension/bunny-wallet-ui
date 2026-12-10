import {
  ACESFilmicToneMapping, CircleGeometry, Color, CylinderGeometry, DirectionalLight, Group, MathUtils, Mesh,
  MeshStandardMaterial, OrthographicCamera, PMREMGenerator, Scene, ShaderMaterial, TorusGeometry, WebGLRenderer,
} from "three";
import { RoomEnvironment } from "three/addons/environments/RoomEnvironment.js";
import { RoundedBoxGeometry } from "three/addons/geometries/RoundedBoxGeometry.js";

const poses = [
  { yaw: .54, pitch: .11, roll: -.13, spread: .32, offset: -.18, scale: .94, color: "#5ad9ff" },
  { yaw: -.70, pitch: .38, roll: .15, spread: .83, offset: .23, scale: .90, color: "#a68bff" },
  { yaw: 1.07, pitch: .12, roll: -.07, spread: .48, offset: -.12, scale: .95, color: "#57e5cc" },
];

export function createVaultScene(canvas: HTMLCanvasElement) {
  const renderer = new WebGLRenderer({ canvas, alpha: true, antialias: true, powerPreference: "low-power" });
  renderer.setClearColor(0x000000, 0);
  renderer.toneMapping = ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.22;
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.6));

  const scene = new Scene();
  const camera = new OrthographicCamera(-3, 3, 3, -3, .1, 25);
  camera.position.set(0, 4.4, 8);
  camera.lookAt(0, 0, 0);
  const pmrem = new PMREMGenerator(renderer);
  const room = new RoomEnvironment();
  const environment = pmrem.fromScene(room, .06);
  scene.environment = environment.texture;
  scene.environmentIntensity = 1.08;
  room.dispose();
  pmrem.dispose();

  const key = new DirectionalLight(0xeef2ff, 3.4);
  key.position.set(2, 5, 4);
  const rim = new DirectionalLight(0x7774ff, 3.7);
  rim.position.set(-4, 2, -3);
  const fill = new DirectionalLight(0x4ddcff, 2.8);
  fill.position.set(4, -1, 0);
  const vault = new Group();
  scene.add(key, rim, fill, vault);

  const titanium = new MeshStandardMaterial({ color: 0x41465d, metalness: .91, roughness: .29 });
  const graphite = new MeshStandardMaterial({ color: 0x22273b, metalness: .80, roughness: .34 });
  const glass = new MeshStandardMaterial({ color: 0x162744, metalness: .38, roughness: .13, transparent: true, opacity: .78 });
  const lens = new MeshStandardMaterial({ color: 0x101c3a, metalness: .82, roughness: .12 });
  const trim = new MeshStandardMaterial({ color: 0xb1b8d4, metalness: .93, roughness: .18 });
  const accent = new MeshStandardMaterial({ color: 0x83cbff, emissive: 0x58ccff, emissiveIntensity: 1.2, metalness: .47, roughness: .27 });

  const makePlate = (material: MeshStandardMaterial, edge: MeshStandardMaterial, size: number, depth: number) => {
    const plate = new Group();
    plate.add(new Mesh(new RoundedBoxGeometry(size, depth, size, 4, .13), material));
    const inlay = new Mesh(new RoundedBoxGeometry(size + .018, .048, size + .018, 3, .023), edge);
    inlay.position.y = -depth * .29;
    plate.add(inlay);
    vault.add(plate);
    return plate;
  };
  const bottom = makePlate(graphite, titanium, 3.39, .34);
  const middle = makePlate(glass, accent, 3.49, .25);
  const top = makePlate(titanium, graphite, 3.32, .33);

  const addDisk = (radius: number, height: number, y: number, material: MeshStandardMaterial) => {
    const disk = new Mesh(new CylinderGeometry(radius, radius, height, 64), material);
    disk.position.y = y;
    top.add(disk);
  };
  const addRing = (radius: number, tube: number, y: number, material: MeshStandardMaterial) => {
    const ring = new Mesh(new TorusGeometry(radius, tube, 12, 80), material);
    ring.rotation.x = Math.PI / 2;
    ring.position.y = y;
    top.add(ring);
  };
  addDisk(1.21, .054, .183, graphite);
  addDisk(.88, .060, .206, lens);
  addRing(1.22, .041, .207, trim);
  addRing(1.08, .025, .215, graphite);
  addRing(.97, .023, .227, accent);
  addRing(.88, .042, .229, trim);
  addRing(.76, .015, .238, graphite);

  const opticalSurface = new ShaderMaterial({
    uniforms: { tint: { value: new Color(poses[0].color) } },
    vertexShader: `
      varying vec2 lensUV;
      void main() {
        lensUV = uv;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: `
      uniform vec3 tint;
      varying vec2 lensUV;
      void main() {
        vec2 p = lensUV * 2.0 - 1.0;
        float radius = length(p);
        float rim = exp(-pow((radius - 0.90) * 14.0, 2.0));
        float arc = rim * smoothstep(-0.6, 0.95, p.y - p.x * 0.25);
        vec2 reflection = (p - vec2(-0.15, 0.37)) * vec2(1.4, 4.7);
        float sheen = exp(-dot(reflection, reflection) * 3.5);
        vec3 darkGlass = vec3(0.004, 0.008, 0.027) + tint * (0.062 * (1.0 - radius));
        vec3 light = tint * (arc * 0.28 + rim * 0.05) + vec3(0.46, 0.62, 0.78) * sheen * 0.27;
        gl_FragColor = vec4(darkGlass + light, 1.0);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }
    `,
  });
  const opticalLens = new Mesh(new CircleGeometry(.749, 64), opticalSurface);
  opticalLens.rotation.x = -Math.PI / 2;
  opticalLens.position.y = .239;
  top.add(opticalLens);

  const screws = new CylinderGeometry(.065, .072, .027, 12);
  const marks = new RoundedBoxGeometry(.16, .022, .035, 2, .009);
  for (const x of [-1.31, 1.31]) {
    for (const z of [-1.31, 1.31]) {
      const screw = new Mesh(screws, trim);
      screw.position.set(x, .17, z);
      top.add(screw);
    }
  }
  for (let index = 0; index < 4; index++) {
    const mark = new Mesh(marks, index === 0 ? accent : graphite);
    mark.position.set(-.32 + index * .21, .178, 1.42);
    top.add(mark);
  }

  const tint = new Color();
  const colors = poses.map(({ color }) => new Color(color));

  return {
    resize(width: number, height: number) {
      const ratio = width / Math.max(height, 1);
      camera.left = -2.83 * Math.max(1, ratio);
      camera.right = -camera.left;
      camera.top = 2.83 * Math.max(1, 1 / ratio);
      camera.bottom = -camera.top;
      camera.updateProjectionMatrix();
      renderer.setSize(width, height, false);
    },
    draw(progress: number, pointerX: number, pointerY: number) {
      const start = Math.min(Math.floor(progress), poses.length - 2);
      const end = start + 1;
      const mix = MathUtils.smootherstep(progress, start, end);
      const from = poses[start], to = poses[end];
      const spread = MathUtils.lerp(from.spread, to.spread, mix);
      vault.rotation.set(
        MathUtils.lerp(from.pitch, to.pitch, mix) + pointerY * .12,
        MathUtils.lerp(from.yaw, to.yaw, mix) + pointerX * .19,
        MathUtils.lerp(from.roll, to.roll, mix),
      );
      vault.scale.setScalar(MathUtils.lerp(from.scale, to.scale, mix));
      vault.position.x = MathUtils.lerp(from.offset, to.offset, mix);
      bottom.position.y = -.33 - spread * .69;
      middle.position.y = -.04;
      top.position.y = .30 + spread * .73;
      middle.rotation.y = mix * .055;
      tint.copy(colors[start]).lerp(colors[end], mix);
      accent.emissive.copy(tint);
      accent.color.copy(tint);
      opticalSurface.uniforms.tint.value.copy(tint);
      fill.color.copy(tint);
      renderer.render(scene, camera);
    },
    dispose() {
      const geometries = new Set([screws, marks]);
      vault.traverse((object) => {
        if (object instanceof Mesh) geometries.add(object.geometry);
      });
      geometries.forEach((geometry) => geometry.dispose());
      [titanium, graphite, glass, lens, trim, accent, opticalSurface].forEach((material) => material.dispose());
      environment.dispose();
      renderer.dispose();
      renderer.forceContextLoss();
    },
  };
}
