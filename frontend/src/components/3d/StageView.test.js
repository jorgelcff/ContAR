import { describe, it, expect } from 'vitest';
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { StageView } from './StageView';

function open() {
  const camera = new THREE.PerspectiveCamera(45, 1.5, 0.1, 100);
  const controls = new OrbitControls(camera, null);
  controls.enableDamping = true;
  const told = [];
  const view = new StageView(camera, controls, (m) => told.push(m));
  const frame = () => { controls.update(); view.update(); };
  frame();
  return { camera, controls, view, told, frame };
}

describe('the view of the stage', () => {
  it('never goes under the floor, however it is turned or dragged', () => {
    const { camera, controls, frame } = open();
    camera.position.set(0.3, -6, 1);
    controls.target.set(0, -4, 0);
    for (let i = 0; i < 5; i++) frame();
    expect(camera.position.y).toBeGreaterThan(0.1);
  });
  it('keeps whoever is on stage within reach', () => {
    const { camera, controls, frame } = open();
    camera.position.x += 40;
    controls.target.x += 40;
    frame();
    expect(controls.target.x).toBeLessThanOrEqual(2.5);
  });
  it('says when it was moved, and goes all the way back', () => {
    const { camera, controls, view, told, frame } = open();
    const eye = camera.position.clone();
    view.aim(new THREE.Vector3(0.2, 1.5, 0));
    expect(camera.position).toEqual(eye);
    frame();
    camera.position.set(2, 2, 2);
    frame();
    expect(told).toEqual([true]);
    view.home();
    frame();
    expect(told).toEqual([true, false]);
    expect(camera.position.distanceTo(eye)).toBeLessThan(1e-6);
    expect(controls.target.toArray()).toEqual([0, 1, 0]);
  });
  it('locked, goes home and takes no more hands', () => {
    const { camera, controls, view, frame } = open();
    const eye = camera.position.clone();
    camera.position.set(2, 2, 2);
    frame();
    view.lock(true);
    frame();
    expect(camera.position.distanceTo(eye)).toBeLessThan(1e-6);
    expect(controls.enabled).toBe(false);
    view.lock(false);
    expect(controls.enabled).toBe(true);
  });
  it('finds a crop as if nothing had been dragged', () => {
    const { camera, controls, view, frame } = open();
    camera.position.x += 1;
    controls.target.x += 1;
    frame();
    expect(view.undragged().position.x).toBeCloseTo(0);
  });
});
