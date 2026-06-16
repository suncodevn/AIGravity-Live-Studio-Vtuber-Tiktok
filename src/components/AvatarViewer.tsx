import React, { useEffect, useRef, useState } from "react";
import * as THREE from "three";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import { VRMLoaderPlugin, VRM } from "@pixiv/three-vrm";
import "./AvatarViewer.css";

export interface GestureAngles {
  bobSpeed: number;
  bobAmp: number;
  swaySpeed: number;
  swayAmp: number;
  lookSpeed: number;
  lookAmp: number;
  nodSpeed: number;
  nodAmp: number;
  headPitch?: number;
  headYaw?: number;
  headRoll?: number;
  naturalLook?: number;
}

interface AvatarViewerProps {
  vrmFile: File | null;
  audioUrl: string | null;
  currentGesture: string | null;
  currentExpression: string;
  isGreenScreen: boolean;
  onAudioEnded?: () => void;
  cameraY: number;
  cameraZ: number;
  cameraLookAtY: number;
  cameraMotionEnabled: boolean;
  cameraMotionMode: string;
  cameraMotionStrength: number;
  cameraMotionSpeed: number;
  gesturePresets: Record<string, GestureAngles>;
  isTuningMode?: boolean;
  selectedTuneGesture?: string;
}

const damp = (current: number, target: number, speed: number, delta: number) => {
  return THREE.MathUtils.lerp(current, target, 1 - Math.exp(-speed * delta));
};

const smoothPulse = (value: number) => {
  return 0.5 - Math.cos(value * Math.PI * 2) * 0.5;
};

const resolveExpression = (expression: string, gestureName?: string | null) => {
  if (expression && expression !== "default") return expression;
  if (gestureName === "idle_sleepy" || gestureName === "idle_shy") return "sad";
  if (gestureName === "idle_curious") return "surprised";
  if (gestureName === "idle_confident" || gestureName === "idle_selling") return "relaxed";
  if (gestureName === "idle_happy" || gestureName === "idle_excited" || gestureName === "idle_heart" || gestureName === "idle_welcome") return "happy";
  return "default";
};

const expressionTargets = (expression: string) => {
  void expression;
  return { happy: 0, angry: 0, sad: 0, relaxed: 0, surprised: 0 };
};

const eyeExpressionTargets = (expression: string) => {
  switch (expression) {
    case "happy":
      return { blink: 0.1, yaw: 0, pitch: 0.01 };
    case "angry":
      return { blink: 0.06, yaw: 0, pitch: -0.035 };
    case "sad":
      return { blink: 0.08, yaw: -0.025, pitch: -0.06 };
    case "surprised":
      return { blink: -0.08, yaw: 0, pitch: 0.045 };
    case "relaxed":
      return { blink: 0.055, yaw: 0.018, pitch: -0.01 };
    default:
      return { blink: 0, yaw: 0, pitch: 0 };
  }
};

export const AvatarViewer: React.FC<AvatarViewerProps> = ({
  vrmFile,
  audioUrl,
  currentGesture,
  currentExpression,
  isGreenScreen,
  onAudioEnded,
  cameraY,
  cameraZ,
  cameraLookAtY = 1.0,
  cameraMotionEnabled,
  cameraMotionMode,
  cameraMotionStrength,
  cameraMotionSpeed,
  gesturePresets,
  isTuningMode = false,
  selectedTuneGesture = "wave_hand",
}) => {
  const containerRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const audioRef = useRef<HTMLAudioElement | null>(null);

  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // References for Three.js objects
  const sceneRef = useRef<THREE.Scene | null>(null);
  const cameraRef = useRef<THREE.PerspectiveCamera | null>(null);
  const rendererRef = useRef<THREE.WebGLRenderer | null>(null);
  const vrmRef = useRef<VRM | null>(null);
  const clockRef = useRef<THREE.Clock | null>(null);
 
  // References for natural gaze saccades
  const lastGazeTimeRef = useRef<number>(0);
  const nextGazeIntervalRef = useRef<number>(2.0);
  const targetGazeXRef = useRef<number>(0.0);
  const targetGazeYRef = useRef<number>(0.0);
  const currentGazeXRef = useRef<number>(0.0);
  const currentGazeYRef = useRef<number>(0.0);
  const gazeTargetRef = useRef<THREE.Object3D | null>(null);
  const lastBlinkTimeRef = useRef<number>(0);
  const nextBlinkIntervalRef = useRef<number>(2.2);
  const blinkValueRef = useRef<number>(0);
  const mouthOpenRef = useRef<number>(0);
  const mouthShapeRef = useRef({ aa: 0, ih: 0, ou: 0, oh: 0 });
  const targetMouthShapeRef = useRef({ aa: 0, ih: 0, ou: 0, oh: 0 });
  const energyRef = useRef<number>(0);
  const speechActivityRef = useRef<number>(0);
  const speechBeatRef = useRef<number>(0);
  const lastVoicedTimeRef = useRef<number>(0);
  const lastEnergyRef = useRef<number>(0);
  const nextVisemeTimeRef = useRef<number>(0);
  const visemeIndexRef = useRef<number>(0);
  const currentExpressionRef = useRef(currentExpression);
  const expressionWeightsRef = useRef<Record<string, number>>({});
  const eyeEmotionRef = useRef({ blink: 0, yaw: 0, pitch: 0 });
  const desiredEyeYawRef = useRef<number>(0);
  const desiredEyePitchRef = useRef<number>(0);
  const cameraMotionRef = useRef({
    enabled: cameraMotionEnabled,
    mode: cameraMotionMode,
    strength: cameraMotionStrength,
    speed: cameraMotionSpeed,
    baseY: cameraY,
    baseZ: cameraZ,
    baseLookAtY: cameraLookAtY,
  });

  // Web Audio API references for Lip-sync
  const audioContextRef = useRef<AudioContext | null>(null);
  const analyserRef = useRef<AnalyserNode | null>(null);
  const dataArrayRef = useRef<Uint8Array | null>(null);
  const waveformArrayRef = useRef<Uint8Array | null>(null);
  const animationFrameId = useRef<number | null>(null);

  // Active gesture tracking
  const activeGestureRef = useRef<{
    name: string;
    startTime: number;
    duration: number;
  } | null>(null);

  // Keep refs of gesture settings and tuner states to avoid React closure freeze in animate loop
  const gesturePresetsRef = useRef(gesturePresets);
  const isTuningModeRef = useRef(isTuningMode);
  const selectedTuneGestureRef = useRef(selectedTuneGesture);

  useEffect(() => {
    gesturePresetsRef.current = gesturePresets;
  }, [gesturePresets]);

  useEffect(() => {
    isTuningModeRef.current = isTuningMode;
  }, [isTuningMode]);

  useEffect(() => {
    selectedTuneGestureRef.current = selectedTuneGesture;
  }, [selectedTuneGesture]);

  useEffect(() => {
    currentExpressionRef.current = currentExpression;
  }, [currentExpression]);

  useEffect(() => {
    cameraMotionRef.current = {
      enabled: cameraMotionEnabled,
      mode: cameraMotionMode,
      strength: cameraMotionStrength,
      speed: cameraMotionSpeed,
      baseY: cameraY,
      baseZ: cameraZ,
      baseLookAtY: cameraLookAtY,
    };
  }, [cameraMotionEnabled, cameraMotionMode, cameraMotionStrength, cameraMotionSpeed, cameraY, cameraZ, cameraLookAtY]);

  // Set up Audio for Lip-Sync
  useEffect(() => {
    if (audioUrl) {
      if (!audioRef.current) {
        audioRef.current = new Audio();
        audioRef.current.crossOrigin = "anonymous";
        audioRef.current.onended = () => {
          if (onAudioEnded) onAudioEnded();
        };
      }
      audioRef.current.src = audioUrl;
      audioRef.current.play().then(() => {
        setupAudioAnalysis();
      }).catch((e) => {
        console.error("Failed to play audio:", e);
      });
    } else {
      if (audioRef.current) {
        audioRef.current.pause();
      }
    }
  }, [audioUrl]);

  // Set up Web Audio API Analysis
  const setupAudioAnalysis = () => {
    if (!audioRef.current) return;
    try {
      if (!audioContextRef.current) {
        audioContextRef.current = new (window.AudioContext || (window as any).webkitAudioContext)();
        const source = audioContextRef.current.createMediaElementSource(audioRef.current);
        analyserRef.current = audioContextRef.current.createAnalyser();
        analyserRef.current.smoothingTimeConstant = 0.72;
        analyserRef.current.fftSize = 256;
        analyserRef.current.fftSize = 128; // Nhỏ để tối ưu hiệu năng
        source.connect(analyserRef.current);
        analyserRef.current.connect(audioContextRef.current.destination);

        const bufferLength = analyserRef.current.frequencyBinCount;
        dataArrayRef.current = new Uint8Array(bufferLength);
        waveformArrayRef.current = new Uint8Array(bufferLength);
      }
      if (audioContextRef.current.state === "suspended") {
        audioContextRef.current.resume();
      }
    } catch (e) {
      console.warn("Audio Context setup failed (likely user interaction required):", e);
    }
  };

  // Cập nhật vị trí camera động khi thay đổi các slider Y, Z và tiêu điểm Y
  useEffect(() => {
    if (cameraRef.current) {
      cameraRef.current.position.set(0.0, cameraY, cameraZ);
      cameraRef.current.lookAt(new THREE.Vector3(0.0, cameraLookAtY, 0.0));
    }
  }, [cameraY, cameraZ, cameraLookAtY]);

  // Trigger gestures
  useEffect(() => {
    if (currentGesture && clockRef.current) {
      activeGestureRef.current = {
        name: currentGesture,
        startTime: clockRef.current.getElapsedTime(),
        duration: 6.0,
      };
    }
  }, [currentGesture]);

  // Initialize Three.js Scene
  useEffect(() => {
    if (!canvasRef.current || !containerRef.current) return;

    const width = containerRef.current.clientWidth;
    const height = containerRef.current.clientHeight;

    // 1. Scene setup
    const scene = new THREE.Scene();
    sceneRef.current = scene;

    const gazeTarget = new THREE.Object3D();
    gazeTarget.position.set(0.0, 1.35, 2.0);
    scene.add(gazeTarget);
    gazeTargetRef.current = gazeTarget;

    // 2. Camera setup
    const camera = new THREE.PerspectiveCamera(30, width / height, 0.1, 20.0);
    camera.position.set(0.0, cameraY, cameraZ);
    camera.lookAt(new THREE.Vector3(0.0, cameraLookAtY, 0.0));
    cameraRef.current = camera;

    // 3. Renderer setup
    const renderer = new THREE.WebGLRenderer({
      canvas: canvasRef.current,
      antialias: true,
      alpha: true,
      preserveDrawingBuffer: true // Cần thiết để FFMPEG quay màn hình canvas
    });
    renderer.setSize(width, height);
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    renderer.shadowMap.enabled = true;
    rendererRef.current = renderer;

    // 4. Lights setup
    const ambientLight = new THREE.AmbientLight(0xffffff, 1.5);
    scene.add(ambientLight);

    const dirLight = new THREE.DirectionalLight(0xffffff, 2.0);
    dirLight.position.set(1.0, 2.0, 2.0);
    scene.add(dirLight);

    const clock = new THREE.Clock();
    clockRef.current = clock;

    // Animation Loop
    const animate = () => {
      animationFrameId.current = requestAnimationFrame(animate);

      const delta = clock.getDelta();
      const time = clock.getElapsedTime();

      // Render VRM movements
      const vrm = vrmRef.current;
      if (vrm) {
        {
          const activeGestureName = isTuningModeRef.current
            ? selectedTuneGestureRef.current
            : (activeGestureRef.current && time - activeGestureRef.current.startTime < activeGestureRef.current.duration ? activeGestureRef.current.name : null);
          const presetName = activeGestureName || "idle_standard";
          const preset = gesturePresetsRef.current[presetName] || gesturePresetsRef.current.idle_standard;
          const speakingEnergy = speechActivityRef.current;
          const naturalAmp = preset?.naturalLook ?? 0.08;
          const bobSpeed = preset?.bobSpeed ?? 1.0;
          const bobAmp = preset?.bobAmp ?? 0.005;
          const swaySpeed = preset?.swaySpeed ?? 0.8;
          const swayAmp = preset?.swayAmp ?? 0.01;
          const lookSpeed = preset?.lookSpeed ?? 0.4;
          const lookAmp = preset?.lookAmp ?? 0.03;
          const nodSpeed = preset?.nodSpeed ?? 0.6;
          const nodAmp = preset?.nodAmp ?? 0.01;

          if (time - lastGazeTimeRef.current > nextGazeIntervalRef.current) {
            lastGazeTimeRef.current = time;
            if (Math.random() < 0.18) {
              targetGazeXRef.current = 0.0;
              targetGazeYRef.current = 0.0;
              nextGazeIntervalRef.current = 0.45 + Math.random() * 0.85;
            } else {
              targetGazeXRef.current = THREE.MathUtils.clamp((Math.random() - 0.5) * 3.6, -1.65, 1.65);
              targetGazeYRef.current = THREE.MathUtils.clamp((Math.random() - 0.5) * 1.6, -0.75, 0.75);
              nextGazeIntervalRef.current = 0.35 + Math.random() * 1.0;
            }
          }
          currentGazeXRef.current = damp(currentGazeXRef.current, targetGazeXRef.current, 18, delta);
          currentGazeYRef.current = damp(currentGazeYRef.current, targetGazeYRef.current, 18, delta);

          if (gazeTargetRef.current && cameraRef.current) {
            gazeTargetRef.current.position.set(
              cameraRef.current.position.x + currentGazeXRef.current * naturalAmp * 4.4,
              cameraRef.current.position.y + currentGazeYRef.current * naturalAmp * 2.0,
              cameraRef.current.position.z
            );
          }

          const spine = vrm.humanoid.getNormalizedBoneNode("spine");
          const hips = vrm.humanoid.getNormalizedBoneNode("hips");
          const chest = vrm.humanoid.getNormalizedBoneNode("chest");
          const neck = vrm.humanoid.getNormalizedBoneNode("neck");
          const head = vrm.humanoid.getNormalizedBoneNode("head");
          const rightUpperArm = vrm.humanoid.getNormalizedBoneNode("rightUpperArm");
          const rightLowerArm = vrm.humanoid.getNormalizedBoneNode("rightLowerArm");
          const leftUpperArm = vrm.humanoid.getNormalizedBoneNode("leftUpperArm");
          const leftLowerArm = vrm.humanoid.getNormalizedBoneNode("leftLowerArm");
          const rightHand = vrm.humanoid.getNormalizedBoneNode("rightHand");
          const leftHand = vrm.humanoid.getNormalizedBoneNode("leftHand");
          const leftUpperLeg = vrm.humanoid.getNormalizedBoneNode("leftUpperLeg");
          const leftLowerLeg = vrm.humanoid.getNormalizedBoneNode("leftLowerLeg");
          const leftFoot = vrm.humanoid.getNormalizedBoneNode("leftFoot");
          const rightUpperLeg = vrm.humanoid.getNormalizedBoneNode("rightUpperLeg");
          const rightLowerLeg = vrm.humanoid.getNormalizedBoneNode("rightLowerLeg");
          const rightFoot = vrm.humanoid.getNormalizedBoneNode("rightFoot");
          const leftEye = vrm.humanoid.getNormalizedBoneNode("leftEye");
          const rightEye = vrm.humanoid.getNormalizedBoneNode("rightEye");

          const breath = Math.sin(time * 1.15);
          const step = Math.sin(time * swaySpeed);
          const counterStep = Math.cos(time * swaySpeed);
          const speechBeat = speechBeatRef.current;
          const talkPulse = Math.max(speechBeat, speakingEnergy * (Math.sin(time * 4.6) * 0.5 + 0.5) * 0.38);
          const groundedBob = -Math.abs(Math.sin(time * bobSpeed)) * bobAmp;
          const weightShift = step * swayAmp * 0.32;
          const hipYaw = step * swayAmp * 0.85;
          const hipRoll = counterStep * swayAmp * 1.05;
          const kneeBend = Math.abs(groundedBob) * 9.5 + swayAmp * 0.38 + talkPulse * 0.018;

          if (vrm.expressionManager) {
            const resolvedExpression = resolveExpression(currentExpressionRef.current, activeGestureName);
            const targets = expressionTargets(resolvedExpression);
            eyeEmotionRef.current = eyeExpressionTargets(resolvedExpression);
            (["happy", "angry", "sad", "relaxed", "surprised"] as const).forEach((name) => {
              const current = expressionWeightsRef.current[name] ?? 0;
              const next = damp(current, targets[name], 10, delta);
              expressionWeightsRef.current[name] = next;
              vrm.expressionManager?.setValue(name, next);
            });

            if (time - lastBlinkTimeRef.current > nextBlinkIntervalRef.current) {
              lastBlinkTimeRef.current = time;
              nextBlinkIntervalRef.current = 2.0 + Math.random() * 3.5;
            }
            const blinkProgress = (time - lastBlinkTimeRef.current) / 0.16;
            const blinkBase = blinkProgress >= 0 && blinkProgress <= 1 ? Math.sin(blinkProgress * Math.PI) : 0;
            const blinkTarget = THREE.MathUtils.clamp(blinkBase + eyeEmotionRef.current.blink, 0, 1);
            blinkValueRef.current = damp(blinkValueRef.current, blinkTarget, 24, delta);
            vrm.expressionManager.setValue("blink", blinkValueRef.current);
          }

          if (vrm.expressionManager) {
            if (analyserRef.current && dataArrayRef.current && waveformArrayRef.current && audioRef.current && !audioRef.current.paused) {
              analyserRef.current.getByteFrequencyData(dataArrayRef.current);
              analyserRef.current.getByteTimeDomainData(waveformArrayRef.current);
              let lowSum = 0;
              let midSum = 0;
              let highSum = 0;
              let rmsSum = 0;
              const lowEnd = Math.max(1, Math.floor(dataArrayRef.current.length * 0.22));
              const midEnd = Math.max(lowEnd + 1, Math.floor(dataArrayRef.current.length * 0.58));
              for (let i = 0; i < dataArrayRef.current.length; i++) {
                if (i < lowEnd) {
                  lowSum += dataArrayRef.current[i];
                } else if (i < midEnd) {
                  midSum += dataArrayRef.current[i];
                } else {
                  highSum += dataArrayRef.current[i];
                }

                const centered = (waveformArrayRef.current[i] - 128) / 128;
                rmsSum += centered * centered;
              }
              const low = lowSum / lowEnd;
              const mid = midSum / (midEnd - lowEnd);
              const high = highSum / (dataArrayRef.current.length - midEnd);
              const rms = Math.sqrt(rmsSum / waveformArrayRef.current.length);
              const rawEnergy = THREE.MathUtils.clamp((low * 0.3 + mid * 0.38 + high * 0.12 - 8) / 92, 0.0, 0.52);
              const voiceGate = THREE.MathUtils.smoothstep(rawEnergy + rms * 1.2, 0.045, 0.18);
              const rawSpeechActivity = THREE.MathUtils.clamp((rawEnergy * 1.45 + rms * 2.25 - 0.045) * voiceGate, 0.0, 1.0);
              energyRef.current = damp(energyRef.current, rawEnergy, rawEnergy > energyRef.current ? 24 : 10, delta);
              speechActivityRef.current = damp(speechActivityRef.current, rawSpeechActivity, rawSpeechActivity > speechActivityRef.current ? 22 : 16, delta);
              const energyRise = energyRef.current - lastEnergyRef.current;
              lastEnergyRef.current = energyRef.current;
              const isVoiced = voiceGate > 0.35;
              if (isVoiced) lastVoicedTimeRef.current = time;
              const inPhrasePause = time - lastVoicedTimeRef.current > 0.11;
              const total = Math.max(1, low + mid + high);
              const lowRatio = low / total;
              const midRatio = mid / total;
              const highRatio = high / total;

              const shouldPickNewViseme =
                isVoiced &&
                energyRef.current > 0.035 &&
                (time >= nextVisemeTimeRef.current || energyRise > 0.024);
              speechBeatRef.current = damp(speechBeatRef.current, shouldPickNewViseme ? 1.0 : 0.0, shouldPickNewViseme ? 28 : 9, delta);

              if (shouldPickNewViseme) {
                const roundedBias = lowRatio + Math.sin(time * 2.3) * 0.08;
                const wideBias = highRatio + Math.sin(time * 3.1 + 0.6) * 0.08;
                const openBias = midRatio + Math.sin(time * 2.7 + 1.1) * 0.08;
                const closeBias = energyRise < -0.012 || smoothPulse(time * 5.2) > 0.93 ? 0.34 : 0.04;
                const scores = [
                  openBias,
                  wideBias,
                  roundedBias,
                  roundedBias * 0.72 + openBias * 0.28,
                  closeBias,
                ];
                let nextIndex = scores.indexOf(Math.max(...scores));
                if (nextIndex === visemeIndexRef.current && nextIndex !== 4) {
                  nextIndex = (nextIndex + 1 + Math.floor(time * 10) % 3) % 4;
                }
                visemeIndexRef.current = nextIndex;
                nextVisemeTimeRef.current = time + 0.07 + Math.min(0.12, energyRef.current * 0.18);
              } else if (inPhrasePause || speechActivityRef.current < 0.035) {
                visemeIndexRef.current = 4;
              }

              const openAmount = THREE.MathUtils.clamp(
                (speechActivityRef.current * 0.26 + energyRef.current * 0.34 + speechBeatRef.current * 0.06) * voiceGate,
                0.0,
                0.55
              );
              const visemeScale = visemeIndexRef.current === 4 ? 0.0 : openAmount;
              const targets = [
                { aa: visemeScale * 0.82, ih: 0, ou: 0, oh: visemeScale * 0.08 },
                { aa: visemeScale * 0.12, ih: visemeScale * 0.68, ou: 0, oh: 0 },
                { aa: 0, ih: 0, ou: visemeScale * 0.68, oh: visemeScale * 0.13 },
                { aa: visemeScale * 0.16, ih: 0, ou: visemeScale * 0.2, oh: visemeScale * 0.56 },
                { aa: 0, ih: 0, ou: 0, oh: 0 },
              ];
              targetMouthShapeRef.current = targets[visemeIndexRef.current];
              const mouthRelease = inPhrasePause ? 28 : 18;
              mouthOpenRef.current = damp(mouthOpenRef.current, openAmount, openAmount > mouthOpenRef.current ? 26 : mouthRelease, delta);
              mouthShapeRef.current.aa = damp(mouthShapeRef.current.aa, targetMouthShapeRef.current.aa, 28, delta);
              mouthShapeRef.current.ih = damp(mouthShapeRef.current.ih, targetMouthShapeRef.current.ih, 28, delta);
              mouthShapeRef.current.ou = damp(mouthShapeRef.current.ou, targetMouthShapeRef.current.ou, 28, delta);
              mouthShapeRef.current.oh = damp(mouthShapeRef.current.oh, targetMouthShapeRef.current.oh, 26, delta);
            } else {
              mouthOpenRef.current = damp(mouthOpenRef.current, 0.0, 14, delta);
              energyRef.current = damp(energyRef.current, 0.0, 10, delta);
              speechActivityRef.current = damp(speechActivityRef.current, 0.0, 8, delta);
              speechBeatRef.current = damp(speechBeatRef.current, 0.0, 10, delta);
              lastEnergyRef.current = energyRef.current;
              targetMouthShapeRef.current = { aa: 0, ih: 0, ou: 0, oh: 0 };
              mouthShapeRef.current.aa = damp(mouthShapeRef.current.aa, 0.0, 16, delta);
              mouthShapeRef.current.ih = damp(mouthShapeRef.current.ih, 0.0, 16, delta);
              mouthShapeRef.current.ou = damp(mouthShapeRef.current.ou, 0.0, 16, delta);
              mouthShapeRef.current.oh = damp(mouthShapeRef.current.oh, 0.0, 16, delta);
            }
            vrm.expressionManager.setValue("aa", mouthShapeRef.current.aa);
            vrm.expressionManager.setValue("ih", mouthShapeRef.current.ih);
            vrm.expressionManager.setValue("ou", mouthShapeRef.current.ou);
            vrm.expressionManager.setValue("oh", mouthShapeRef.current.oh);
          }

          if (hips) {
            hips.position.x = damp(hips.position.x, weightShift, 7, delta);
            hips.position.y = damp(hips.position.y, groundedBob - talkPulse * 0.006, 8, delta);
            hips.rotation.y = damp(hips.rotation.y, hipYaw + talkPulse * 0.008, 7, delta);
            hips.rotation.z = damp(hips.rotation.z, hipRoll + talkPulse * 0.006, 7, delta);
            hips.rotation.x = damp(hips.rotation.x, -kneeBend * 0.18 + talkPulse * 0.01, 7, delta);
          }

          if (leftUpperLeg) leftUpperLeg.rotation.x = damp(leftUpperLeg.rotation.x, kneeBend + step * swayAmp * 0.35 + talkPulse * 0.014, 9, delta);
          if (leftLowerLeg) leftLowerLeg.rotation.x = damp(leftLowerLeg.rotation.x, -kneeBend * 1.75 - talkPulse * 0.011, 9, delta);
          if (leftFoot) {
            leftFoot.rotation.x = damp(leftFoot.rotation.x, kneeBend * 0.7 - step * swayAmp * 0.22 + talkPulse * 0.006, 9, delta);
            leftFoot.rotation.z = damp(leftFoot.rotation.z, -hipRoll * 0.55, 9, delta);
          }
          if (rightUpperLeg) rightUpperLeg.rotation.x = damp(rightUpperLeg.rotation.x, kneeBend - step * swayAmp * 0.35 - talkPulse * 0.014, 9, delta);
          if (rightLowerLeg) rightLowerLeg.rotation.x = damp(rightLowerLeg.rotation.x, -kneeBend * 1.75 - talkPulse * 0.011, 9, delta);
          if (rightFoot) {
            rightFoot.rotation.x = damp(rightFoot.rotation.x, kneeBend * 0.7 + step * swayAmp * 0.22 + talkPulse * 0.006, 9, delta);
            rightFoot.rotation.z = damp(rightFoot.rotation.z, -hipRoll * 0.55, 9, delta);
          }

          const spineYaw = -hipYaw * 0.72 + Math.sin(time * lookSpeed) * lookAmp * 0.24;
          const spineRoll = -hipRoll * 0.9;
          const spinePitch = 0.02 + breath * 0.018 + talkPulse * 0.018;
          if (spine) {
            spine.rotation.x = damp(spine.rotation.x, spinePitch, 7, delta);
            spine.rotation.y = damp(spine.rotation.y, spineYaw, 7, delta);
            spine.rotation.z = damp(spine.rotation.z, spineRoll, 7, delta);
          }
          if (chest) {
            chest.rotation.x = damp(chest.rotation.x, -spinePitch * 0.25, 7, delta);
            chest.rotation.y = damp(chest.rotation.y, spineYaw * 0.45, 7, delta);
            chest.rotation.z = damp(chest.rotation.z, spineRoll * 0.35, 7, delta);
          }

          const talkHead = THREE.MathUtils.smoothstep(speakingEnergy, 0.04, 0.42);
          const idleHeadFollow = 0.14;
          const talkNod = (
            Math.sin(time * nodSpeed * 1.12) * nodAmp +
            speechBeat * 0.028
          ) * talkHead;
          const talkLook = (Math.sin(time * lookSpeed * 0.9) * lookAmp * 0.38 + speechBeat * 0.01) * talkHead;
          const talkTilt = (
            Math.cos(time * swaySpeed * 0.82) * swayAmp * 0.18 +
            speechBeat * 0.012
          ) * talkHead;
          const gazeHeadScale = idleHeadFollow + talkHead * 0.9;
          const headPitch = (preset?.headPitch ?? 0.0) * 0.72
            + currentGazeYRef.current * naturalAmp * gazeHeadScale
            + talkNod;
          const headYaw = (preset?.headYaw ?? 0.0) * 0.72
            + currentGazeXRef.current * naturalAmp * gazeHeadScale * 1.65
            + talkLook
            + Math.sin(time * 3.3 + 0.8) * 0.018 * talkHead;
          const headRoll = (preset?.headRoll ?? 0.0) * 0.68
            - spineRoll * 0.12
            + Math.cos(time * swaySpeed) * swayAmp * 0.05
            + talkTilt;
          if (neck) {
            neck.rotation.x = damp(neck.rotation.x, headPitch * 0.52, 11, delta);
            neck.rotation.y = damp(neck.rotation.y, headYaw * 0.52, 11, delta);
            neck.rotation.z = damp(neck.rotation.z, headRoll * 0.52, 11, delta);
          }
          if (head) {
            head.rotation.x = damp(head.rotation.x, headPitch * 0.72, 11, delta);
            head.rotation.y = damp(head.rotation.y, headYaw * 0.72, 11, delta);
            head.rotation.z = damp(head.rotation.z, headRoll * 0.72, 11, delta);
          }

          const armTalk = (speechBeat * 0.07) + speakingEnergy * Math.sin(time * 3.2) * 0.035;
          const armTalkLift = speechBeat * 0.026 + speakingEnergy * (Math.sin(time * 1.7) * 0.5 + 0.5) * 0.014;
          const armBreath = breath * 0.018;
          if (rightUpperArm) {
            rightUpperArm.rotation.z = damp(rightUpperArm.rotation.z, 1.34 + armBreath + armTalk * 0.22, 7, delta);
            rightUpperArm.rotation.x = damp(rightUpperArm.rotation.x, -0.04 + armTalkLift, 7, delta);
            rightUpperArm.rotation.y = damp(rightUpperArm.rotation.y, -0.04 + hipYaw * 0.08, 7, delta);
          }
          if (rightLowerArm) {
            rightLowerArm.rotation.x = damp(rightLowerArm.rotation.x, 0.02 + talkPulse * 0.018, 7, delta);
            rightLowerArm.rotation.y = damp(rightLowerArm.rotation.y, -0.08 - talkPulse * 0.035, 7, delta);
            rightLowerArm.rotation.z = damp(rightLowerArm.rotation.z, 0.04 + armTalk * 0.16, 7, delta);
          }
          if (leftUpperArm) {
            leftUpperArm.rotation.z = damp(leftUpperArm.rotation.z, -1.34 - armBreath + armTalk * 0.18, 7, delta);
            leftUpperArm.rotation.x = damp(leftUpperArm.rotation.x, -0.035 + armTalkLift * 0.75, 7, delta);
            leftUpperArm.rotation.y = damp(leftUpperArm.rotation.y, 0.04 + hipYaw * 0.08, 7, delta);
          }
          if (leftLowerArm) {
            leftLowerArm.rotation.x = damp(leftLowerArm.rotation.x, 0.015 + talkPulse * 0.014, 7, delta);
            leftLowerArm.rotation.y = damp(leftLowerArm.rotation.y, 0.08 + talkPulse * 0.03, 7, delta);
            leftLowerArm.rotation.z = damp(leftLowerArm.rotation.z, -0.04 + armTalk * 0.12, 7, delta);
          }
          if (rightHand) {
            rightHand.rotation.z = damp(rightHand.rotation.z, Math.sin(time * 1.9) * 0.025 + armTalk * 0.08, 7, delta);
            rightHand.rotation.x = damp(rightHand.rotation.x, speakingEnergy * 0.025, 7, delta);
          }
          if (leftHand) {
            leftHand.rotation.z = damp(leftHand.rotation.z, Math.sin(time * 1.7 + 1.2) * 0.025 - armTalk * 0.055, 7, delta);
            leftHand.rotation.x = damp(leftHand.rotation.x, speakingEnergy * 0.02, 7, delta);
          }

          const eyeYaw = THREE.MathUtils.clamp(
            currentGazeXRef.current * (0.34 + naturalAmp * 2.4) + eyeEmotionRef.current.yaw,
            -0.68,
            0.68
          );
          const eyePitch = THREE.MathUtils.clamp(
            currentGazeYRef.current * (0.22 + naturalAmp * 1.8) + eyeEmotionRef.current.pitch,
            -0.46,
            0.46
          );
          desiredEyeYawRef.current = eyeYaw;
          desiredEyePitchRef.current = eyePitch;
          if (leftEye && rightEye) {
            leftEye.rotation.y = damp(leftEye.rotation.y, eyeYaw, 14, delta);
            leftEye.rotation.x = damp(leftEye.rotation.x, eyePitch, 14, delta);
            rightEye.rotation.y = damp(rightEye.rotation.y, eyeYaw, 14, delta);
            rightEye.rotation.x = damp(rightEye.rotation.x, eyePitch, 14, delta);
          }

          if (vrm.expressionManager) {
            vrm.expressionManager.setValue("lookLeft", 0.0);
            vrm.expressionManager.setValue("lookRight", 0.0);
            vrm.expressionManager.setValue("lookUp", 0.0);
            vrm.expressionManager.setValue("lookDown", 0.0);
            if (eyeYaw > 0.01) {
              vrm.expressionManager.setValue("lookLeft", Math.min(1.0, eyeYaw * 3.2));
            } else if (eyeYaw < -0.01) {
              vrm.expressionManager.setValue("lookRight", Math.min(1.0, -eyeYaw * 3.2));
            }
            if (eyePitch > 0.01) {
              vrm.expressionManager.setValue("lookUp", Math.min(1.0, eyePitch * 3.0));
            } else if (eyePitch < -0.01) {
              vrm.expressionManager.setValue("lookDown", Math.min(1.0, -eyePitch * 3.0));
            }
          }
        }
        /*
        // Cập nhật nhìn ngó tự nhiên (Natural Glance)
        if (time - lastGazeTimeRef.current > nextGazeIntervalRef.current) {
          lastGazeTimeRef.current = time;
          if (Math.random() < 0.6) {
            // Nhìn thẳng camera
            targetGazeXRef.current = 0.0;
            targetGazeYRef.current = 0.0;
            nextGazeIntervalRef.current = 2.0 + Math.random() * 3.0;
          } else {
            // Liếc mắt ngẫu nhiên
            targetGazeXRef.current = (Math.random() - 0.5) * 1.5;
            targetGazeYRef.current = (Math.random() - 0.5) * 0.8;
            nextGazeIntervalRef.current = 1.0 + Math.random() * 1.5;
          }
        }
        currentGazeXRef.current = THREE.MathUtils.lerp(currentGazeXRef.current, targetGazeXRef.current, delta * 4);
        currentGazeYRef.current = THREE.MathUtils.lerp(currentGazeYRef.current, targetGazeYRef.current, delta * 4);

        if (gazeTargetRef.current && cameraRef.current) {
          const activeGestureName = isTuningModeRef.current 
            ? selectedTuneGestureRef.current 
            : (activeGestureRef.current && time - activeGestureRef.current.startTime < activeGestureRef.current.duration ? activeGestureRef.current.name : null);
          const presetName = activeGestureName || "idle_standard";
          const preset = gesturePresetsRef.current[presetName] || gesturePresetsRef.current.idle_standard;
          const naturalAmp = (preset && preset.naturalLook !== undefined) ? preset.naturalLook : 0.08;

          gazeTargetRef.current.position.set(
            cameraRef.current.position.x + currentGazeXRef.current * naturalAmp * 3.0,
            cameraRef.current.position.y + currentGazeYRef.current * naturalAmp * 1.5,
            cameraRef.current.position.z
          );
        }

        // A. Cử động thở nhẹ (Idle Animation)
        const spine = vrm.humanoid.getNormalizedBoneNode("spine");
        const hips = vrm.humanoid.getNormalizedBoneNode("hips");
        const rightUpperArm = vrm.humanoid.getNormalizedBoneNode("rightUpperArm");
        const rightLowerArm = vrm.humanoid.getNormalizedBoneNode("rightLowerArm");
        const leftUpperArm = vrm.humanoid.getNormalizedBoneNode("leftUpperArm");
        const leftLowerArm = vrm.humanoid.getNormalizedBoneNode("leftLowerArm");
        const rightHand = vrm.humanoid.getNormalizedBoneNode("rightHand");
        const leftHand = vrm.humanoid.getNormalizedBoneNode("leftHand");
        if (spine) {
          spine.rotation.z = Math.sin(time * 0.8) * 0.015;
          spine.rotation.x = (Math.sin(time * 0.4) + 1) * 0.008;
        }

        // B. Tự động chớp mắt ngẫu nhiên (Blinking)
        if (vrm.expressionManager) {
          const blinkTime = time % 5.0; // Mỗi 5s chớp 1 lần
          if (blinkTime > 4.7) {
            const progress = (blinkTime - 4.7) / 0.3; // 0.3s chớp mắt
            const blinkVal = Math.sin(progress * Math.PI);
            vrm.expressionManager.setValue("blink", blinkVal);
          } else {
            vrm.expressionManager.setValue("blink", 0.0);
          }
        }

        // C. Phân tích tiếng nói cho Lip-sync
        if (vrm.expressionManager) {
          if (analyserRef.current && dataArrayRef.current && audioRef.current && !audioRef.current.paused) {
            analyserRef.current.getByteFrequencyData(dataArrayRef.current);
            let sum = 0;
            for (let i = 0; i < dataArrayRef.current.length; i++) {
              sum += dataArrayRef.current[i];
            }
            const avg = sum / dataArrayRef.current.length;
            const mouthOpen = Math.min(1.0, avg / 65.0); // Ngưỡng mở miệng

            // Ánh xạ âm lượng để mở miệng ngẫu nhiên giữa aa (a), oh (o), ou (u) để sống động hơn
            vrm.expressionManager.setValue("aa", mouthOpen * 0.8);
            vrm.expressionManager.setValue("oh", mouthOpen * 0.2);
          } else {
            vrm.expressionManager.setValue("aa", 0.0);
            vrm.expressionManager.setValue("oh", 0.0);
          }
        }

        // D. Tư thế tay buông xuôi tự nhiên (Locked downward relaxed posture)
        const breathingSway = Math.sin(time * 1.5) * 0.015;

        if (rightUpperArm) {
          rightUpperArm.rotation.z = THREE.MathUtils.lerp(rightUpperArm.rotation.z, 1.25 + breathingSway, delta * 5);
          rightUpperArm.rotation.x = THREE.MathUtils.lerp(rightUpperArm.rotation.x, 0.1, delta * 5);
          rightUpperArm.rotation.y = THREE.MathUtils.lerp(rightUpperArm.rotation.y, 0.0, delta * 5);
        }
        if (rightLowerArm) {
          rightLowerArm.rotation.y = THREE.MathUtils.lerp(rightLowerArm.rotation.y, -0.15, delta * 5);
          rightLowerArm.rotation.z = THREE.MathUtils.lerp(rightLowerArm.rotation.z, 0.0, delta * 5);
        }
        if (rightHand) {
          rightHand.rotation.set(0.0, 0.0, 0.0);
        }
        if (leftUpperArm) {
          leftUpperArm.rotation.z = THREE.MathUtils.lerp(leftUpperArm.rotation.z, -1.25 - breathingSway, delta * 5);
          leftUpperArm.rotation.x = THREE.MathUtils.lerp(leftUpperArm.rotation.x, 0.1, delta * 5);
          leftUpperArm.rotation.y = THREE.MathUtils.lerp(leftUpperArm.rotation.y, 0.0, delta * 5);
        }
        if (leftLowerArm) {
          leftLowerArm.rotation.y = THREE.MathUtils.lerp(leftLowerArm.rotation.y, 0.15, delta * 5);
          leftLowerArm.rotation.z = THREE.MathUtils.lerp(leftLowerArm.rotation.z, 0.0, delta * 5);
        }
        if (leftHand) {
          leftHand.rotation.set(0.0, 0.0, 0.0);
        }

        // E. Áp dụng nhịp điệu cơ thể & đầu (Rhythm & Glancing)
        const gesture = activeGestureRef.current;
        const activeGestureName = isTuningModeRef.current 
          ? selectedTuneGestureRef.current 
          : (gesture && time - gesture.startTime < gesture.duration ? gesture.name : null);

        const presetName = activeGestureName || "idle_standard";
        const preset = gesturePresetsRef.current[presetName] || gesturePresetsRef.current.idle_standard;

        if (preset) {
          // 1. Nhún nhảy lên xuống (Bobbing - Bằng cách khuỵu gối để chân không rời đất)
          let dy = 0.0;
          if (hips) {
            // targetY chỉ nhận giá trị âm để hạ thấp trọng tâm, không làm nhân vật bay lên
            const targetY = preset.bobAmp ? -Math.abs(Math.sin(time * preset.bobSpeed) * preset.bobAmp) : 0.0;
            hips.position.y = THREE.MathUtils.lerp(hips.position.y, targetY, delta * 5);
            dy = -hips.position.y; // độ hạ thấp thực tế
          }

          // Cử động khuỵu đầu gối & bàn chân để đứng vững trên sàn nhà
          const leftUpperLeg = vrm.humanoid.getNormalizedBoneNode("leftUpperLeg");
          const leftLowerLeg = vrm.humanoid.getNormalizedBoneNode("leftLowerLeg");
          const leftFoot = vrm.humanoid.getNormalizedBoneNode("leftFoot");
          const rightUpperLeg = vrm.humanoid.getNormalizedBoneNode("rightUpperLeg");
          const rightLowerLeg = vrm.humanoid.getNormalizedBoneNode("rightLowerLeg");
          const rightFoot = vrm.humanoid.getNormalizedBoneNode("rightFoot");

          const bendAngle = dy * 6.0; // góc khuỵu chân tỉ lệ thuận với độ hạ hông

          if (leftUpperLeg) leftUpperLeg.rotation.x = THREE.MathUtils.lerp(leftUpperLeg.rotation.x, bendAngle, delta * 5);
          if (leftLowerLeg) leftLowerLeg.rotation.x = THREE.MathUtils.lerp(leftLowerLeg.rotation.x, -2.0 * bendAngle, delta * 5);
          if (leftFoot) leftFoot.rotation.x = THREE.MathUtils.lerp(leftFoot.rotation.x, bendAngle, delta * 5);

          if (rightUpperLeg) rightUpperLeg.rotation.x = THREE.MathUtils.lerp(rightUpperLeg.rotation.x, bendAngle, delta * 5);
          if (rightLowerLeg) rightLowerLeg.rotation.x = THREE.MathUtils.lerp(rightLowerLeg.rotation.x, -2.0 * bendAngle, delta * 5);
          if (rightFoot) rightFoot.rotation.x = THREE.MathUtils.lerp(rightFoot.rotation.x, bendAngle, delta * 5);

          // 2. Lắc lư hông & lưng trái phải (Swaying - Bằng cách xoay hông & bù trừ cột sống để giữ bàn chân cố định)
          if (hips) {
            const hipsRotZ = preset.swayAmp ? Math.cos(time * preset.swaySpeed) * preset.swayAmp : 0.0;
            const hipsRotY = preset.swayAmp ? Math.sin(time * preset.swaySpeed) * preset.swayAmp * 0.4 : 0.0;
            
            hips.rotation.z = THREE.MathUtils.lerp(hips.rotation.z, hipsRotZ, delta * 5);
            hips.rotation.y = THREE.MathUtils.lerp(hips.rotation.y, hipsRotY, delta * 5);
            hips.position.x = THREE.MathUtils.lerp(hips.position.x, 0.0, delta * 5); // Khóa tịnh tiến ngang để tránh trượt chân
          }
          if (spine) {
            const spineRotZ = preset.swayAmp ? -Math.cos(time * preset.swaySpeed) * preset.swayAmp * 0.8 : 0.0;
            const spineRotY = preset.swayAmp ? -Math.sin(time * preset.swaySpeed) * preset.swayAmp * 0.3 : 0.0;
            const lookRotY = preset.lookAmp ? Math.cos(time * preset.lookSpeed) * (preset.lookAmp * 0.2) : 0.0;
            
            spine.rotation.z = THREE.MathUtils.lerp(spine.rotation.z, spineRotZ, delta * 5);
            spine.rotation.y = THREE.MathUtils.lerp(spine.rotation.y, spineRotY + lookRotY, delta * 5);
          }

          // 3. Nhìn dáo dác & gật đầu gật gù (Nod & Look)
          const neck = vrm.humanoid.getNormalizedBoneNode("neck");
          const head = vrm.humanoid.getNormalizedBoneNode("head");
          if (neck || head) {
            // A. Nhịp xoay tuần hoàn (rhythms)
            const rhythmX = preset.nodAmp ? (Math.sin(time * preset.nodSpeed) + 0.5) * preset.nodAmp : 0.0;
            const rhythmY = preset.lookAmp ? Math.sin(time * preset.lookSpeed) * preset.lookAmp : 0.0;
            const rhythmZ = preset.swayAmp ? Math.cos(time * preset.swaySpeed) * (preset.swayAmp * 0.5) : 0.0;

            // B. Hằng số điều chỉnh tĩnh (static offsets)
            const pitchOffset = preset.headPitch !== undefined ? preset.headPitch : 0.0;
            const yawOffset = preset.headYaw !== undefined ? preset.headYaw : 0.0;
            const rollOffset = preset.headRoll !== undefined ? preset.headRoll : 0.0;

            // C. Nhìn ngó tự nhiên (natural glances) - Tăng tỷ lệ ngoảnh đầu rõ nét hơn
            const naturalAmp = preset.naturalLook !== undefined ? preset.naturalLook : 0.0;
            const naturalX = currentGazeYRef.current * naturalAmp * 0.8;
            const naturalY = currentGazeXRef.current * naturalAmp * 2.0;

            const targetRotX = pitchOffset + rhythmX + naturalX;
            const targetRotY = yawOffset + rhythmY + naturalY;
            const targetRotZ = rollOffset + rhythmZ;

            // Phân bổ góc xoay: 60% cho xương cổ (neck), 40% cho xương đầu (head) để tạo chuyển động ngoảnh tự nhiên và rõ ràng nhất
            if (neck) {
              neck.rotation.x = THREE.MathUtils.lerp(neck.rotation.x, targetRotX * 0.6, delta * 5);
              neck.rotation.y = THREE.MathUtils.lerp(neck.rotation.y, targetRotY * 0.6, delta * 5);
              neck.rotation.z = THREE.MathUtils.lerp(neck.rotation.z, targetRotZ * 0.6, delta * 5);
            }
            if (head) {
              head.rotation.x = THREE.MathUtils.lerp(head.rotation.x, targetRotX * 0.4, delta * 5);
              head.rotation.y = THREE.MathUtils.lerp(head.rotation.y, targetRotY * 0.4, delta * 5);
              head.rotation.z = THREE.MathUtils.lerp(head.rotation.z, targetRotZ * 0.4, delta * 5);
            }
          }

          // D. Tạo cử động mắt trực tiếp (Eye gaze motion) - Thử cả 2 phương thức xương và biểu cảm (blendshapes) để tương thích 100% các loại VRM
          const leftEye = vrm.humanoid.getNormalizedBoneNode("leftEye");
          const rightEye = vrm.humanoid.getNormalizedBoneNode("rightEye");
          const naturalAmp = preset.naturalLook !== undefined ? preset.naturalLook : 0.08;

          // Góc liếc mắt (Yaw & Pitch)
          const eyeYaw = currentGazeXRef.current * naturalAmp * 1.5;
          const eyePitch = currentGazeYRef.current * naturalAmp * 1.0;

          // Cách 1: Xoay xương mắt (cho model có xương mắt)
          if (leftEye && rightEye) {
            leftEye.rotation.y = THREE.MathUtils.lerp(leftEye.rotation.y, eyeYaw, delta * 8);
            leftEye.rotation.x = THREE.MathUtils.lerp(leftEye.rotation.x, eyePitch, delta * 8);
            rightEye.rotation.y = THREE.MathUtils.lerp(rightEye.rotation.y, eyeYaw, delta * 8);
            rightEye.rotation.x = THREE.MathUtils.lerp(rightEye.rotation.x, eyePitch, delta * 8);
          }

          // Cách 2: Điều chỉnh biểu cảm liếc (cho model dùng blendshape/expression mắt)
          if (vrm.expressionManager) {
            // Xoá các giá trị liếc cũ để không bị cộng dồn
            vrm.expressionManager.setValue("lookLeft", 0.0);
            vrm.expressionManager.setValue("lookRight", 0.0);
            vrm.expressionManager.setValue("lookUp", 0.0);
            vrm.expressionManager.setValue("lookDown", 0.0);

            // Gán giá trị biểu cảm liếc
            if (eyeYaw > 0) {
              vrm.expressionManager.setValue("lookLeft", Math.min(1.0, eyeYaw * 3.0));
            } else {
              vrm.expressionManager.setValue("lookRight", Math.min(1.0, -eyeYaw * 3.0));
            }

            if (eyePitch > 0) {
              vrm.expressionManager.setValue("lookUp", Math.min(1.0, eyePitch * 3.0));
            } else {
              vrm.expressionManager.setValue("lookDown", Math.min(1.0, -eyePitch * 3.0));
            }
          }
        }

        // Cập nhật chuyển động vào raw bone model
        */

        vrm.update(delta);

        const postLeftEye = vrm.humanoid.getNormalizedBoneNode("leftEye");
        const postRightEye = vrm.humanoid.getNormalizedBoneNode("rightEye");
        if (postLeftEye && postRightEye) {
          postLeftEye.rotation.y = desiredEyeYawRef.current;
          postLeftEye.rotation.x = desiredEyePitchRef.current;
          postRightEye.rotation.y = desiredEyeYawRef.current;
          postRightEye.rotation.x = desiredEyePitchRef.current;
        }
      }

      const motion = cameraMotionRef.current;
      if (cameraRef.current) {
        let camX = 0.0;
        let camY = motion.baseY;
        let camZ = motion.baseZ;
        let lookX = 0.0;
        let lookY = motion.baseLookAtY;
        const t = time * motion.speed;
        const s = motion.enabled ? motion.strength : 0.0;

        if (motion.enabled && s > 0) {
          switch (motion.mode) {
            case "float":
              camX += Math.sin(t * 0.75) * 0.035 * s;
              camY += Math.sin(t * 0.9) * 0.035 * s;
              lookY += Math.sin(t * 0.65 + 1.2) * 0.025 * s;
              break;
            case "push_in":
              camZ += Math.sin(t * 0.45) * 0.18 * s;
              camY += Math.sin(t * 0.3 + 0.8) * 0.02 * s;
              break;
            case "orbit":
              camX += Math.sin(t * 0.38) * 0.16 * s;
              camZ += Math.cos(t * 0.38) * 0.08 * s;
              lookX += Math.sin(t * 0.38) * 0.04 * s;
              break;
            case "handheld":
              camX += (Math.sin(t * 2.1) + Math.sin(t * 3.7) * 0.45) * 0.018 * s;
              camY += (Math.sin(t * 2.6 + 1.4) + Math.sin(t * 4.2) * 0.35) * 0.015 * s;
              lookX += Math.sin(t * 2.9 + 0.6) * 0.015 * s;
              lookY += Math.sin(t * 2.4) * 0.012 * s;
              break;
            case "showcase":
              camX += Math.sin(t * 0.5) * 0.08 * s;
              camY += Math.sin(t * 0.7) * 0.045 * s;
              camZ += Math.sin(t * 0.33 + 1.2) * 0.12 * s;
              lookY += Math.sin(t * 0.55 + 0.4) * 0.045 * s;
              break;
            default:
              break;
          }
        }

        cameraRef.current.position.set(camX, camY, Math.max(0.08, camZ));
        cameraRef.current.lookAt(new THREE.Vector3(lookX, lookY, 0.0));
      }

      renderer.render(scene, camera);
    };

    animate();

    // Resize Handler
    const handleResize = () => {
      if (!containerRef.current || !rendererRef.current || !cameraRef.current) return;
      const w = containerRef.current.clientWidth;
      const h = containerRef.current.clientHeight;
      cameraRef.current.aspect = w / h;
      cameraRef.current.updateProjectionMatrix();
      rendererRef.current.setSize(w, h);
    };

    const resizeObserver = new ResizeObserver(() => {
      handleResize();
    });
    if (containerRef.current) {
      resizeObserver.observe(containerRef.current);
    }

    window.addEventListener("resize", handleResize);

    return () => {
      window.removeEventListener("resize", handleResize);
      resizeObserver.disconnect();
      if (animationFrameId.current) {
        cancelAnimationFrame(animationFrameId.current);
      }
      if (rendererRef.current) {
        rendererRef.current.dispose();
      }
    };
  }, []);

  // Load VRM Model on file change
  useEffect(() => {
    if (!vrmFile || !sceneRef.current) return;

    setLoading(true);
    setError(null);

    // Xóa model cũ nếu có
    if (vrmRef.current) {
      sceneRef.current.remove(vrmRef.current.scene);
      vrmRef.current = null;
    }

    const loader = new GLTFLoader();
    loader.register((parser) => new VRMLoaderPlugin(parser));

    const objectUrl = URL.createObjectURL(vrmFile);

    loader.load(
      objectUrl,
      (gltf) => {
        const vrm: VRM = gltf.userData.vrm;
        vrmRef.current = vrm;

        // Vị trí chuẩn cho nhân vật ở giữa khung hình (hướng mặt về phía camera)
        vrm.scene.position.set(0.0, 0.0, 0.0);
        vrm.scene.rotation.y = 0.0; // Quay mặt về phía trước (hướng Z dương)
        sceneRef.current?.add(vrm.scene);

        // Gán target nhìn cho mắt của VRM
        if (gazeTargetRef.current && vrm.lookAt) {
          vrm.lookAt.target = gazeTargetRef.current;
        }

        // Cập nhật hướng ánh sáng chiếu chuẩn
        vrm.scene.traverse((obj) => {
          obj.frustumCulled = false;
        });

        console.log("VRM Model Loaded Successfully:", vrm);
        setLoading(false);
        URL.revokeObjectURL(objectUrl);
      },
      undefined,
      (err) => {
        console.error("Failed to load VRM model:", err);
        setError("Không thể tải file VRM. Vui lòng chọn file .vrm hợp lệ.");
        setLoading(false);
        URL.revokeObjectURL(objectUrl);
      }
    );
  }, [vrmFile]);

  return (
    <div
      ref={containerRef}
      className={`avatar-container ${isGreenScreen ? "green-screen" : "default-bg"}`}
    >
      <canvas ref={canvasRef} className="avatar-canvas" />

      {loading && (
        <div className="avatar-overlay">
          <div className="loader">Tải nhân vật 3D...</div>
        </div>
      )}

      {error && (
        <div className="avatar-overlay">
          <div className="error-msg">{error}</div>
        </div>
      )}

      {!vrmFile && !loading && (
        <div className="avatar-overlay select-prompt">
          <div className="prompt-content">
            <svg
              viewBox="0 0 24 24"
              width="48"
              height="48"
              fill="none"
              stroke="currentColor"
              strokeWidth="1.5"
            >
              <path
                strokeLinecap="round"
                strokeLinejoin="round"
                d="M15.75 6a3.75 3.75 0 1 1-7.5 0 3.75 3.75 0 0 1 7.5 0ZM4.501 20.118a7.5 7.5 0 0 1 14.998 0A17.933 17.933 0 0 1 12 21.75c-2.676 0-5.216-.584-7.499-1.632Z"
              />
            </svg>
            <p>Vui lòng chọn nhân vật ảo (.vrm)</p>
          </div>
        </div>
      )}
    </div>
  );
};
