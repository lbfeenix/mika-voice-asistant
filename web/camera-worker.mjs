import { FilesetResolver, ObjectDetector } from '@mediapipe/tasks-vision';

let detector;
self.onmessage = async ({ data }) => {
  try {
    if (data.type === 'init') {
      const vision = await FilesetResolver.forVisionTasks('/vendor/camera/wasm');
      detector = await ObjectDetector.createFromOptions(vision, {
        baseOptions: { modelAssetPath: '/vendor/camera/person.tflite', delegate: 'CPU' },
        runningMode: 'IMAGE',
        categoryAllowlist: ['person'],
        scoreThreshold: data.confidence,
        maxResults: 5,
      });
      self.postMessage({ type: 'ready' });
    } else if (data.type === 'frame') {
      try {
        const result = detector.detect(data.frame);
        self.postMessage({ type: 'result', present: result.detections.length > 0 });
      } finally {
        data.frame.close();
      }
    }
  } catch {
    self.postMessage({ type: 'error' });
  }
};
