import { FaceDetector, FilesetResolver, ObjectDetector } from '@mediapipe/tasks-vision';
import { CameraImageMotion } from './camera-image-motion.mjs';

let detector;
let faceMode = false;
let motionCanvas;
let motionContext;
let lastMotionBox;
let missedFaces = 0;
const imageMotion = new CameraImageMotion();

function measureMotion(frame, box) {
  if (!box || typeof OffscreenCanvas !== 'function') return null;
  if (!motionCanvas) {
    motionCanvas = new OffscreenCanvas(96, 54);
    motionContext = motionCanvas.getContext('2d', { willReadFrequently: true });
  }
  if (!motionContext) return null;
  const { width, height } = motionCanvas;
  motionContext.drawImage(frame, 0, 0, width, height);
  const scaleX = width / frame.width;
  const scaleY = height / frame.height;
  return imageMotion.observe(motionContext.getImageData(0, 0, width, height), {
    x: (box.originX + box.width / 2) * scaleX,
    y: (box.originY + box.height / 2) * scaleY,
    width: box.width * scaleX,
    height: box.height * scaleY,
  });
}
self.onmessage = async ({ data }) => {
  try {
    if (data.type === 'init') {
      const vision = await FilesetResolver.forVisionTasks('/vendor/camera/wasm');
      faceMode = data.mode === 'face';
      detector = faceMode
        ? await FaceDetector.createFromOptions(vision, {
            baseOptions: { modelAssetPath: '/vendor/camera/face.tflite', delegate: 'CPU' },
            runningMode: 'IMAGE',
            minDetectionConfidence: 0.6,
          })
        : await ObjectDetector.createFromOptions(vision, {
            baseOptions: { modelAssetPath: '/vendor/camera/person.tflite', delegate: 'CPU' },
            runningMode: 'IMAGE',
            categoryAllowlist: ['person'],
            scoreThreshold: data.confidence,
            maxResults: 5,
          });
      self.postMessage({ type: 'ready', mode: faceMode ? 'face' : 'presence' });
    } else if (data.type === 'frame') {
      try {
        const { detections } = detector.detect(data.frame);
        if (faceMode) {
          const box = detections.length === 1 ? detections[0].boundingBox : null;
          let faceX = null;
          if (box && box.originX < data.frame.width && box.originX + box.width > 0) {
            const centerX = (box.originX + box.width / 2) / data.frame.width;
            faceX = Math.max(0, Math.min(1, centerX));
          }
          if (data.resetMotion || !data.motion) {
            imageMotion.reset();
            lastMotionBox = null;
            missedFaces = 0;
          }
          let motion = null;
          if (data.motion) {
            if (faceX !== null) {
              lastMotionBox = box;
              missedFaces = 0;
            } else missedFaces++;
            if (missedFaces <= 5) motion = measureMotion(data.frame, lastMotionBox);
          }
          const faceBox =
            faceX === null
              ? null
              : {
                  x: box.originX / data.frame.width,
                  y: box.originY / data.frame.height,
                  width: box.width / data.frame.width,
                  height: box.height / data.frame.height,
                };
          self.postMessage({
            type: 'result',
            faceX,
            faceBox,
            faceCount: detections.length,
            motion,
          });
        } else {
          self.postMessage({ type: 'result', present: detections.length > 0 });
        }
      } finally {
        data.frame.close();
      }
    }
  } catch {
    self.postMessage({ type: 'error' });
  }
};
