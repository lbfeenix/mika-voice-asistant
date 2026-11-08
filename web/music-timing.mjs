export const MUSIC_TIMING_DEFAULTS=Object.freeze({hold:10,fade:6,attack:.3,release:.5});
export const MUSIC_TIMING_LIMITS=Object.freeze({hold:[0,60],fade:[.1,30],attack:[.1,5],release:[.1,5]});

export function musicTiming(values={}){
  return Object.fromEntries(Object.entries(MUSIC_TIMING_DEFAULTS).map(([key,fallback])=>{
    const value=values?.[key],[min,max]=MUSIC_TIMING_LIMITS[key];
    return [key,Number.isFinite(value)&&value>=min&&value<=max?value:fallback];
  }));
}
