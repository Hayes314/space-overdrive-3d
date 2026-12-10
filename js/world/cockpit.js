// First-person cockpit: a dark, minimal frame at the edges of the view.
import * as THREE from '../../vendor/three.module.js';
import { glowSprite } from '../core/assets.js';

const CYAN = 0x2fe0ff;
const MAGENTA = 0xff2d8a;

export class Cockpit {
  constructor(camera) {
    this.camera = camera;
    this.group = new THREE.Group();
    camera.add(this.group);

    const body = new THREE.MeshStandardMaterial({
      color: 0x070d16,
      metalness: 0.7,
      roughness: 0.45,
      emissive: 0x03080f,
      emissiveIntensity: 1,
    });
    const trim = new THREE.MeshBasicMaterial({ color: CYAN });
    const trimPink = new THREE.MeshBasicMaterial({ color: MAGENTA });
    this.trim = trim;

    // --- dashboard: a low dark wedge across the bottom -------------
    const dash = new THREE.Mesh(new THREE.BoxGeometry(8.4, 1.5, 2.2), body);
    dash.position.set(0, -1.92, -2.35);
    dash.rotation.x = -0.3;
    this.group.add(dash);

    const dashTop = new THREE.Mesh(new THREE.BoxGeometry(7.8, 0.42, 1.5), body);
    dashTop.position.set(0, -1.34, -2.62);
    dashTop.rotation.x = -0.24;
    this.group.add(dashTop);

    // edge light along the dash lip
    const lipMat = new THREE.MeshBasicMaterial({ color: CYAN, transparent: true, opacity: 0.55 });
    const lip = new THREE.Mesh(new THREE.BoxGeometry(7.6, 0.028, 0.05), lipMat);
    lip.position.set(0, -1.16, -2.72);
    lip.rotation.x = -0.24;
    this.group.add(lip);

    // instrument readouts on the dash
    const readoutColors = [CYAN, 0xffd166, MAGENTA];
    for (let i = 0; i < 3; i++) {
      const bar = new THREE.Mesh(
        new THREE.BoxGeometry(0.62, 0.018, 0.02),
        new THREE.MeshBasicMaterial({ color: readoutColors[i], transparent: true, opacity: 0.55 })
      );
      bar.position.set((i - 1) * 1.15, -1.245, -2.79);
      bar.rotation.x = -0.24;
      this.group.add(bar);
    }
    const consoleA = new THREE.Mesh(new THREE.BoxGeometry(1.9, 0.36, 0.5), body);
    consoleA.position.set(-1.7, -1.44, -2.92);
    consoleA.rotation.x = -0.24;
    this.group.add(consoleA);
    const consoleB = consoleA.clone();
    consoleB.position.x = 1.7;
    this.group.add(consoleB);

    // --- side rails: slim neon frame lines -----------------------
    this.rails = [];
    for (const s of [-1, 1]) {
      const lineMat = s < 0
        ? new THREE.MeshBasicMaterial({ color: CYAN, transparent: true, opacity: 0.42 })
        : new THREE.MeshBasicMaterial({ color: MAGENTA, transparent: true, opacity: 0.42 });
      const line = new THREE.Mesh(new THREE.BoxGeometry(0.012, 3.05, 0.012), lineMat);
      line.position.set(s * 2.93, -0.5, -2.14);
      line.rotation.z = s * 0.19;
      this.group.add(line);
      this.rails.push(line);
    }

    // --- gun pods in the lower corners ----------------------------
    this.pods = [];
    for (const s of [-1, 1]) {
      const pod = new THREE.Group();
      const barrel = new THREE.Mesh(new THREE.CylinderGeometry(0.085, 0.11, 1.3, 8), body);
      barrel.rotation.x = Math.PI / 2;
      barrel.position.z = -0.25;
      pod.add(barrel);
      const tip = new THREE.Mesh(new THREE.TorusGeometry(0.1, 0.018, 4, 12), trim);
      tip.position.z = -0.9;
      pod.add(tip);
      const flash = glowSprite(CYAN, 0.85, 0);
      flash.position.z = -1.05;
      pod.add(flash);
      pod.position.set(s * 1.75, -1.02, -2.05);
      pod.rotation.y = s * -0.06;
      pod.rotation.x = 0.06;
      this.group.add(pod);
      this.pods.push({ pod, flash, baseZ: pod.position.z, recoil: 0 });
    }

    this.time = 0;
    this.flashTimers = [0, 0];
  }

  /** Hide the tall side light-bars on narrow / touch screens. */
  setCompact(on) {
    for (const r of this.rails) r.visible = !on;
  }

  /** Local muzzle offsets used for spawning bolts. */
  static MUZZLES = [
    new THREE.Vector3(-1.75, -1.02, -3.1),
    new THREE.Vector3(1.75, -1.02, -3.1),
  ];

  fire(index) {
    const pod = this.pods[index % 2];
    if (!pod) return;
    pod.recoil = 1;
    pod.flash.material.opacity = 1;
    this.flashTimers[index % 2] = 0.08;
  }

  update(dt, speed01, boosting) {
    this.time += dt;
    const t = this.time;
    const vib = speed01 * 0.005;
    this.group.position.y = Math.sin(t * 1.4) * 0.004 + Math.sin(t * 37) * vib;
    this.group.position.x = Math.cos(t * 1.1) * 0.004;

    for (let i = 0; i < this.pods.length; i++) {
      const p = this.pods[i];
      p.recoil = Math.max(0, p.recoil - dt * 9);
      p.pod.position.z = p.baseZ + p.recoil * 0.14;
      if (this.flashTimers[i] > 0) {
        this.flashTimers[i] -= dt;
        if (this.flashTimers[i] <= 0) p.flash.material.opacity = 0;
      }
    }
    this.trim.color.setHSL(0.52 - speed01 * 0.05, 1, 0.5 + (boosting ? 0.22 : 0));
  }
}
