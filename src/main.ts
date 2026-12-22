// Point d'entrée provisoire : une scène au coucher du soleil pour vérifier que tout tourne.
import * as THREE from 'three';
import './ui/styles.css';

const canvas = document.getElementById('game') as HTMLCanvasElement;
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true });
renderer.setPixelRatio(Math.min(devicePixelRatio, 1.5));
const scene = new THREE.Scene();
scene.background = new THREE.Color('#f4a259');
const camera = new THREE.PerspectiveCamera(60, 1, 0.1, 200);
camera.position.set(0, 3.5, 5);
camera.lookAt(0, 0.5, 0);
scene.add(new THREE.HemisphereLight('#ffd7a8', '#6b4a3a', 1.2));
const cube = new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1), new THREE.MeshStandardMaterial({ color: '#ff7a1a' }));
cube.position.y = 0.5;
scene.add(cube);
function resize(): void {
  renderer.setSize(innerWidth, innerHeight, false);
  camera.aspect = innerWidth / innerHeight;
  camera.updateProjectionMatrix();
}
addEventListener('resize', resize);
resize();
renderer.setAnimationLoop((t) => {
  cube.rotation.y = t / 1000;
  renderer.render(scene, camera);
});
