// VRM 1 normalized T-pose: left arm points +X, right arm -X.
// Lowering the arms therefore needs negative Z on the left, positive on the right.
export function waveAmount(seconds){
  if(seconds===null||seconds<0||seconds>=2.6)return 0;
  const ramp=Math.max(0,Math.min(1,seconds/.4,(2.6-seconds)/.4));
  return ramp*ramp*(3-2*ramp);
}
export function applyArmPose(bones, waveSeconds = null, side = 'right') {
  const set = (name, x=0, y=0, z=0) => bones[name]?.rotation.set(x, y, z);
  set('leftUpperArm', 0, 0, -1.28);
  set('rightUpperArm', 0, 0, 1.28);
  set('leftLowerArm', 0, 0, -.12);
  set('rightLowerArm', 0, 0, .12);
  set('rightHand');
  set('leftHand');
  if(waveSeconds === null || waveSeconds < 0 || waveSeconds >= 2.6)return;
  const amount = waveAmount(waveSeconds),sign=side==='left'?-1:1;
  // Bend the elbow in the front-facing XY plane; a large Y rotation
  // would swing the forearm behind the body instead of raising the hand.
  set(side+'UpperArm', 0, sign*.12*amount, sign*(1.28+(.25-1.28)*amount));
  set(side+'LowerArm', 0, 0, sign*(.12+(-1.95-.12)*amount));
  set(side+'Hand', 0, 0, sign*Math.sin(waveSeconds*12)*.3*amount);
}
