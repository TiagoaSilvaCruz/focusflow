"use client";

import * as THREE from "three";
import { useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";

type FocusCompanionProps = {
  pendingTasks: number;
  completedTasks: number;
  focusMinutes: number;
  onShowTasks: () => void;
};

function makeMaterial(color: number, roughness = 0.52) {
  return new THREE.MeshStandardMaterial({ color, roughness, metalness: 0.04 });
}

function addSphere(
  parent: THREE.Object3D,
  
  material: THREE.Material,
  position: [number, number, number],
  scale: [number, number, number],
  radius = 1,
) {
  const mesh = new THREE.Mesh(new THREE.SphereGeometry(radius, 28, 20), material);
  mesh.position.set(...position);
  mesh.scale.set(...scale);
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  parent.add(mesh);
  return mesh;
}

function createRobot(THREE: typeof import("three")) {
  const root = new THREE.Group();
  const bodyMaterial = makeMaterial(0x7889ef, 0.4);
  const headMaterial = makeMaterial(0xa6b1ff, 0.43);
  const lightMaterial = makeMaterial(0xf8f8ff, 0.28);
  const darkMaterial = makeMaterial(0x293354, 0.3);
  const pinkMaterial = makeMaterial(0xff9fbe, 0.42);
  const goldMaterial = makeMaterial(0xffd77a, 0.35);

  const body = new THREE.Mesh(new THREE.CapsuleGeometry(0.35, 0.4, 5, 14), bodyMaterial);
  body.position.y = 0.12;
  body.castShadow = true;
  root.add(body);

  const head = new THREE.Group();
  head.position.set(0, 0.88, 0);
  root.add(head);
  addSphere(head, headMaterial, [0, 0, 0], [1, 0.9, 0.8], 0.5);
  addSphere(head, bodyMaterial, [-0.48, -0.02, 0], [0.2, 0.26, 0.18]);
  addSphere(head, bodyMaterial, [0.48, -0.02, 0], [0.2, 0.26, 0.18]);
  addSphere(head, goldMaterial, [0, 0.49, 0], [0.06, 0.17, 0.06]);
  addSphere(head, pinkMaterial, [0, 0.63, 0], [0.11, 0.11, 0.11]);

  addSphere(head, darkMaterial, [0, -0.02, 0.36], [0.62, 0.47, 0.2]);
  const leftEye = addSphere(head, lightMaterial, [-0.16, 0.02, 0.535], [0.085, 0.12, 0.055]);
  const rightEye = addSphere(head, lightMaterial, [0.16, 0.02, 0.535], [0.085, 0.12, 0.055]);
  addSphere(head, bodyMaterial, [-0.16, 0, 0.58], [0.035, 0.055, 0.025]);
  addSphere(head, bodyMaterial, [0.16, 0, 0.58], [0.035, 0.055, 0.025]);
  const mouth = new THREE.Mesh(new THREE.TorusGeometry(0.075, 0.016, 8, 24, Math.PI), pinkMaterial);
  mouth.position.set(0, -0.2, 0.552);
  mouth.rotation.z = Math.PI;
  head.add(mouth);

  const leftArm = new THREE.Group();
  leftArm.position.set(-0.33, 0.29, 0);
  root.add(leftArm);
  const leftArmMesh = new THREE.Mesh(new THREE.CapsuleGeometry(0.095, 0.28, 4, 10), headMaterial);
  leftArmMesh.position.set(-0.14, -0.15, 0);
  leftArmMesh.rotation.z = 0.48;
  leftArmMesh.castShadow = true;
  leftArm.add(leftArmMesh);
  addSphere(leftArm, goldMaterial, [-0.23, -0.32, 0.02], [0.13, 0.13, 0.12]);

  const rightArm = new THREE.Group();
  rightArm.position.set(0.33, 0.29, 0);
  root.add(rightArm);
  const rightArmMesh = new THREE.Mesh(new THREE.CapsuleGeometry(0.095, 0.28, 4, 10), headMaterial);
  rightArmMesh.position.set(0.14, -0.15, 0);
  rightArmMesh.rotation.z = -0.48;
  rightArmMesh.castShadow = true;
  rightArm.add(rightArmMesh);
  addSphere(rightArm, goldMaterial, [0.23, -0.32, 0.02], [0.13, 0.13, 0.12]);

  const chestBadge = new THREE.Mesh(new THREE.TorusGeometry(0.13, 0.035, 10, 28), goldMaterial);
  chestBadge.position.set(0, 0.18, 0.345);
  root.add(chestBadge);
  addSphere(root, pinkMaterial, [0, 0.18, 0.39], [0.07, 0.07, 0.035]);

  for (const x of [-0.18, 0.18]) {
    const leg = new THREE.Mesh(new THREE.CapsuleGeometry(0.12, 0.21, 4, 10), darkMaterial);
    leg.position.set(x, -0.39, 0);
    leg.castShadow = true;
    root.add(leg);
  }

  const pedestal = new THREE.Mesh(
    new THREE.CylinderGeometry(0.5, 0.58, 0.1, 40),
    makeMaterial(0xdce2ff, 0.62),
  );
  pedestal.position.set(0, -0.61, 0);
  pedestal.receiveShadow = true;
  root.add(pedestal);

  return { root, head, leftArm, rightArm, leftEye, rightEye, mouth };
}

function subscribeToReducedMotion(onChange: () => void) {
  const mediaQuery = window.matchMedia("(prefers-reduced-motion: reduce)");
  mediaQuery.addEventListener("change", onChange);
  return () => mediaQuery.removeEventListener("change", onChange);
}

function getReducedMotionSnapshot() {
  return window.matchMedia("(prefers-reduced-motion: reduce)").matches;
}

function getReducedMotionServerSnapshot() {
  return false;
}

export default function FocusCompanion({
  pendingTasks,
  completedTasks,
  focusMinutes,
  onShowTasks,
}: FocusCompanionProps) {
  const canvasHost = useRef<HTMLDivElement>(null);
  const robotRef = useRef<ReturnType<typeof createRobot> | null>(null);
  const speakingUntil = useRef(0);
  const [collapsed, setCollapsed] = useState(false);
  const reducedMotion = useSyncExternalStore(
    subscribeToReducedMotion,
    getReducedMotionSnapshot,
    getReducedMotionServerSnapshot,
  );
  const [fallback, setFallback] = useState(false);
  const [speechIndex, setSpeechIndex] = useState(0);
  const [speech, setSpeech] = useState("Oi! Vamos dar um passo de cada vez?");

  const phrases = useMemo(() => {
    const lines = [
      pendingTasks > 0
        ? `Tem ${pendingTasks} ${pendingTasks === 1 ? "tarefa" : "tarefas"} esperando. Qual parece mais leve para começar?`
        : "Sua lista está em dia. Que tal registrar uma ideia nova?",
      completedTasks > 0
        ? `Você já concluiu ${completedTasks} ${completedTasks === 1 ? "tarefa" : "tarefas"} hoje. Isso merece um sorriso!`
        : "Tarefas pequenas também contam como progresso.",
      focusMinutes > 0
        ? `Você já dedicou ${focusMinutes} ${focusMinutes === 1 ? "minuto" : "minutos"} ao seu foco. Continue no seu ritmo.`
        : "Quando quiser, inicie o Pomodoro. Eu fico aqui na torcida!",
    ];
    return lines;
  }, [completedTasks, focusMinutes, pendingTasks]);

  useEffect(() => {
    const host = canvasHost.current;
    if (!host) return;

    let renderer: THREE.WebGLRenderer;
    try {
      renderer = new THREE.WebGLRenderer({ alpha: true, antialias: true, powerPreference: "low-power" });
    } catch (error) {
      console.warn("WebGL is unavailable; using the illustrated FocusFlow companion.", error);
      const fallbackFrame = window.requestAnimationFrame(() => {
        setFallback(true);
        setSpeech("Seu navegador não liberou o 3D, mas ainda posso ajudar por aqui.");
      });
      return () => window.cancelAnimationFrame(fallbackFrame);
    }

    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.5));
    renderer.setClearColor(0x000000, 0);
    host.appendChild(renderer.domElement);

    const scene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera(34, 1, 0.1, 50);
    camera.position.set(0, 0.38, 5.2);
    camera.lookAt(0, 0.23, 0);

    scene.add(new THREE.HemisphereLight(0xf6f7ff, 0x8e9be0, 2.1));
    const keyLight = new THREE.DirectionalLight(0xffffff, 3.1);
    keyLight.position.set(-3, 5, 6);
    scene.add(keyLight);
    const rimLight = new THREE.DirectionalLight(0xb9c7ff, 1.5);
    rimLight.position.set(4, 2, -3);
    scene.add(rimLight);

    const robot = createRobot(THREE);
    scene.add(robot.root);
    robotRef.current = robot;
    speakingUntil.current = Math.max(speakingUntil.current, performance.now() + 3200);

    const resizeObserver = new ResizeObserver(() => {
      if (!host.clientWidth || !host.clientHeight) return;
      renderer.setSize(host.clientWidth, host.clientHeight, false);
      camera.aspect = host.clientWidth / host.clientHeight;
      camera.updateProjectionMatrix();
    });
    resizeObserver.observe(host);

    let animationFrame = 0;
    let disposed = false;
    const animationStartedAt = performance.now();
    const animate = () => {
      if (disposed) return;
      animationFrame = window.requestAnimationFrame(animate);
      const time = (performance.now() - animationStartedAt) / 1000;
      const activeRobot = robotRef.current;
      if (activeRobot) {
        const now = performance.now();
        const motionScale = reducedMotion ? 0.4 : 1;
        const isSpeaking = now < speakingUntil.current;
        const idlePeriod = reducedMotion ? 16 : 12;
        const waveStart = reducedMotion ? 12 : 9.5;
        const waveDuration = reducedMotion ? 2 : 1.6;
        const idleTime = time % idlePeriod;
        const idleWave = idleTime > waveStart && idleTime < waveStart + waveDuration;
        const waveAmount = idleWave ? Math.sin(((idleTime - waveStart) / waveDuration) * Math.PI) : 0;
        activeRobot.root.position.y = -0.17 + Math.sin(time * 1.7) * 0.055 * motionScale;
        activeRobot.root.position.x = Math.sin(time * 0.43) * 0.035 * motionScale;
        activeRobot.root.rotation.y = Math.sin(time * 0.62) * 0.12 * motionScale;
        activeRobot.head.rotation.z = (
          Math.sin(time * 1.1) * 0.025 + (isSpeaking ? Math.sin(time * 5.2) * 0.035 : 0)
        ) * motionScale;
        activeRobot.head.rotation.x = (
          isSpeaking ? Math.sin(time * 4.5) * 0.045 : Math.sin(time * 0.8) * 0.018
        ) * motionScale;
        activeRobot.leftArm.rotation.z = (isSpeaking
          ? -0.38 + Math.sin(time * 6.2) * 0.32
          : Math.sin(time * 1.4) * 0.035) * motionScale;
        activeRobot.rightArm.rotation.z = (isSpeaking
          ? 0.18 + Math.sin(time * 5.1 + 1) * 0.18
          : -waveAmount * 0.9 + Math.sin(time * 1.2) * 0.025) * motionScale;
        activeRobot.mouth.scale.y = isSpeaking ? 0.45 + Math.abs(Math.sin(time * 11)) * 1.4 : 1;

        const blink = Math.sin(time * 0.9) > 0.995 ? 0.18 : 1;
        activeRobot.leftEye.scale.y = 0.12 * blink;
        activeRobot.rightEye.scale.y = 0.12 * blink;
      }
      renderer.render(scene, camera);
    };

    const handleContextLost = (event: Event) => {
      event.preventDefault();
      setFallback(true);
      setSpeech("A animação 3D foi pausada pelo navegador. Posso continuar ajudando por aqui.");
    };
    renderer.domElement.addEventListener("webglcontextlost", handleContextLost);
    animate();

    return () => {
      disposed = true;
      window.cancelAnimationFrame(animationFrame);
      resizeObserver.disconnect();
      renderer.domElement.removeEventListener("webglcontextlost", handleContextLost);
      scene.traverse((object) => {
        if (object instanceof THREE.Mesh) {
          object.geometry.dispose();
          const materials = Array.isArray(object.material) ? object.material : [object.material];
          materials.forEach((material) => material.dispose());
        }
      });
      renderer.dispose();
      renderer.domElement.remove();
      robotRef.current = null;
    };
  }, [reducedMotion]);

  function talkToCompanion() {
    const nextIndex = (speechIndex + 1) % phrases.length;
    setSpeechIndex(nextIndex);
    setSpeech(phrases[nextIndex]);
    speakingUntil.current = performance.now() + Math.min(9000, Math.max(3000, phrases[nextIndex].length * 65));
  }

  if (collapsed) {
    return (
      <button className="companion-reopen" onClick={() => setCollapsed(false)} aria-label="Abrir companheiro FocusFlow">
        <span aria-hidden="true">✦</span>
        <span>Companheiro</span>
      </button>
    );
  }

  return (
    <aside className="companion-panel" aria-label="Seu companheiro FocusFlow">
      <header className="companion-header">
        <div><span className="companion-status-dot" /> Seu companheiro</div>
        <button className="companion-minimize" onClick={() => setCollapsed(true)} aria-label="Recolher companheiro">−</button>
      </header>
      <div className="companion-content">
        <button className="companion-avatar-button" onClick={talkToCompanion} aria-label="Conversar com o robô companheiro">
          <div className="companion-scene" ref={canvasHost}>
            {fallback && <span className="companion-fallback" aria-hidden="true">🤖</span>}
          </div>
          <span className="companion-tap-hint">Toque no robô para conversar</span>
        </button>
        <div className="companion-speech">
          <p aria-live="polite">{speech}</p>
          <div className="companion-actions">
            <button onClick={talkToCompanion}>Me dá uma dica</button>
            <button onClick={onShowTasks}>Ver tarefas</button>
          </div>
        </div>
      </div>
      {reducedMotion && <span className="sr-only">Movimentos suaves conforme a preferência do seu dispositivo.</span>}
    </aside>
  );
}
