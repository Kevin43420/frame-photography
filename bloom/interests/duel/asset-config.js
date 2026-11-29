// Integration settings: local character forward is +Z, feet at Y=0 after normalization.
// All geometry must come from real GLBs. No fallback character is created.
const animationAliases=Object.fromEntries(['idle','walk','attack','guard','dodge','hit','victory'].map(name=>[name,name]));
const weaponSocket={followHand:true,position:[0.0089476388,0.0704340041,0.0136636505],quaternion:[-.7071067812,0,0,.7071067812]};
export const ASSETS = {
  fencing: {
    ivory: { url: './assets/fencer-ivory.glb', height: 1.82, forwardYaw: 0, animationAliases, weaponSocket },
    olive: { url: './assets/fencer-olive.glb', height: 1.82, forwardYaw: 0, animationAliases, weaponSocket },
  },
  boxing: {
    ivory: { url: './assets/boxer-ivory.glb', height: 1.82, forwardYaw: 0, animationAliases },
    olive: { url: './assets/boxer-olive.glb', height: 1.82, forwardYaw: 0, animationAliases },
  },
  sabre: {
    url: './assets/sabre.glb', length: 1.05, prepared:true,
    // Optional: rotation [x,y,z] and gripPosition [x,y,z], in normalized meters.
    // Without an override, longest axis is aligned to +Z and handle end estimated.
  },
};
