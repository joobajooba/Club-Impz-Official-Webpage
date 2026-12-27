import { useEffect, useRef, useState } from 'react';
import {
  Box3, CanvasTexture, Group, Mesh, MeshBasicMaterial, NeutralToneMapping, PerspectiveCamera, PlaneGeometry,
  PMREMGenerator, Scene, Spherical, Vector3, WebGLRenderer,
} from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import './ModelViewer.css';

const MODEL_HEIGHT = 2; // every model is scaled to this height, so they all fill the box the same way
const TURN = Math.PI / 16; // one arrow-key press
const TILT = [0.6, Math.PI / 2]; // from above, down to floor level
const START = new Spherical(1, 1.42, 0); // straight on, a touch from above
// The site's Reduce motion setting (static/site-settings.js), which starts from the device setting.
const motionReduced = () => document.documentElement.dataset.motion === 'reduce';

// Frees the graphics memory of a model that is no longer shown.
function dispose(object) {
  object.traverse(({ geometry, material, skeleton }) => {
    geometry?.dispose();
    skeleton?.dispose();
    if (!material) return;
    Object.values(material).forEach(value => {
      if (!value?.isTexture) return;
      value.image?.close?.();
      value.dispose();
    });
    material.dispose();
  });
}

// A soft round shadow under the feet.
function makeShadow() {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 128;
  const ctx = canvas.getContext('2d');
  const fade = ctx.createRadialGradient(64, 64, 0, 64, 64, 64);
  fade.addColorStop(0, 'rgba(0, 0, 0, 0.55)');
  fade.addColorStop(1, 'rgba(0, 0, 0, 0)');
  ctx.fillStyle = fade;
  ctx.fillRect(0, 0, 128, 128);
  const shadow = new Mesh(new PlaneGeometry(2.1, 1.3), new MeshBasicMaterial({ map: new CanvasTexture(canvas), transparent: true, depthWrite: false }));
  shadow.rotation.x = -Math.PI / 2;
  return shadow;
}

// Sets up the empty 3D scene inside `box`. Throws if the browser has no 3D graphics (WebGL).
function createStage(box) {
  const renderer = new WebGLRenderer({ antialias: true, alpha: true });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
  renderer.toneMapping = NeutralToneMapping;
  const canvas = renderer.domElement;
  canvas.tabIndex = 0;
  canvas.setAttribute('role', 'img');
  box.appendChild(canvas);

  const scene = new Scene();
  const lights = new PMREMGenerator(renderer);
  const room = new RoomEnvironment();
  const environment = lights.fromScene(room, 0.04);
  scene.environment = environment.texture;
  room.dispose();
  lights.dispose();

  const holder = new Group();
  const shadow = makeShadow();
  shadow.visible = false;
  scene.add(holder, shadow);

  const camera = new PerspectiveCamera(30, 1, 0.1, 50);
  const controls = new OrbitControls(camera, canvas);
  controls.target.set(0, MODEL_HEIGHT / 2, 0);
  controls.enableDamping = true;
  controls.enablePan = false;
  [controls.minPolarAngle, controls.maxPolarAngle] = TILT;
  canvas.style.touchAction = 'pan-y'; // a sideways swipe turns the Imp, an up/down swipe scrolls the page

  // Distance that fits the whole Imp, however wide or narrow the box is.
  let fit = 1;
  const moveTo = spherical => camera.position.setFromSpherical(spherical).add(controls.target);
  const resize = () => {
    const { clientWidth: width, clientHeight: height } = box;
    if (!width || !height) return;
    const zoom = camera.position.distanceTo(controls.target) / fit; // keep the visitor's zoom
    renderer.setSize(width, height);
    camera.aspect = width / height;
    camera.updateProjectionMatrix();
    fit = 4.9 / Math.min(1, camera.aspect * 1.1);
    controls.minDistance = fit * 0.45;
    controls.maxDistance = fit * 1.5;
    const view = new Spherical().setFromVector3(camera.position.clone().sub(controls.target));
    view.radius = fit * zoom;
    moveTo(view);
  };
  moveTo(START);
  const observer = new ResizeObserver(resize);
  observer.observe(box);
  resize();

  const onKey = event => {
    const view = new Spherical().setFromVector3(camera.position.clone().sub(controls.target));
    if (event.key === 'ArrowLeft') view.theta -= TURN;
    else if (event.key === 'ArrowRight') view.theta += TURN;
    else if (event.key === 'ArrowUp') view.phi = Math.max(TILT[0], view.phi - TURN);
    else if (event.key === 'ArrowDown') view.phi = Math.min(TILT[1], view.phi + TURN);
    else if (event.key === '+' || event.key === '=') view.radius *= 0.9;
    else if (event.key === '-') view.radius *= 1.1;
    else return;
    event.preventDefault();
    moveTo(view);
  };
  canvas.addEventListener('keydown', onKey);

  renderer.setAnimationLoop(() => {
    controls.update();
    renderer.render(scene, camera);
  });

  const clear = () => {
    holder.children.slice().forEach(child => { holder.remove(child); dispose(child); });
    shadow.visible = false;
  };
  return {
    controls,
    clear,
    describe: text => canvas.setAttribute('aria-label', text),
    show(model) {
      clear();
      const size = new Box3().setFromObject(model);
      const middle = size.getCenter(new Vector3());
      const scale = MODEL_HEIGHT / (size.max.y - size.min.y);
      model.scale.multiplyScalar(scale);
      model.position.sub(new Vector3(middle.x, size.min.y, middle.z)).multiplyScalar(scale);
      holder.add(model);
      shadow.visible = true;
      moveTo(new Spherical(fit, START.phi, START.theta)); // each Imp starts facing you
    },
    destroy() {
      renderer.setAnimationLoop(null);
      observer.disconnect();
      canvas.removeEventListener('keydown', onKey);
      controls.dispose();
      clear();
      dispose(shadow);
      environment.dispose();
      renderer.dispose();
      renderer.forceContextLoss(); // browsers allow only a few 3D contexts at once
      canvas.remove();
    },
  };
}

// Shows one .glb model that can be turned and zoomed.
export default function ModelViewer({ file, alt }) {
  const box = useRef(null);
  const stage = useRef(null);
  const [status, setStatus] = useState('loading'); // loading | ready | error | unsupported
  const [spin, setSpin] = useState(() => !motionReduced());

  useEffect(() => { // switching Reduce motion on in Settings stops the spin straight away
    const watch = new MutationObserver(() => { if (motionReduced()) setSpin(false); });
    watch.observe(document.documentElement, { attributeFilter: ['data-motion'] });
    return () => watch.disconnect();
  }, []);

  useEffect(() => {
    try { stage.current = createStage(box.current); } catch { setStatus('unsupported'); return; }
    return () => { stage.current.destroy(); stage.current = null; };
  }, []);

  useEffect(() => {
    if (!stage.current) return;
    let gone = false; // the visitor may pick another Imp while this one is still loading
    setStatus('loading');
    stage.current.clear();
    stage.current.describe(`3D model: ${alt}. Use the arrow keys to turn it and plus or minus to zoom.`);
    new GLTFLoader().loadAsync(file).then(
      ({ scene }) => {
        if (gone) return dispose(scene);
        stage.current.show(scene);
        setStatus('ready');
      },
      () => { if (!gone) setStatus('error'); },
    );
    return () => { gone = true; };
  }, [file, alt]);

  useEffect(() => { if (stage.current) stage.current.controls.autoRotate = spin; }, [spin]);

  return (
    <div className="model-viewer" data-status={status}>
      <div className="model-viewer__canvas" ref={box} />
      <p className="model-viewer__status" role="status">
        {status === 'loading' && 'Loading 3D model…'}
        {status === 'error' && 'This 3D model could not be loaded. Please refresh the page.'}
        {status === 'unsupported' && '3D models need WebGL, which is switched off or missing in this browser.'}
      </p>
      {status === 'ready' && (
        <div className="model-viewer__bar">
          <p className="model-viewer__hint">Drag to turn, scroll or pinch to zoom</p>
          <button type="button" className="model-viewer__spin" onClick={() => setSpin(on => !on)}>{spin ? 'Stop spin' : 'Spin'}</button>
        </div>
      )}
    </div>
  );
}
