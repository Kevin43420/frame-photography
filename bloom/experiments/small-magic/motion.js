// Rates are per second, so the same motion plays consistently at any frame rate.
export const damp = (value, target, rate, dt) => target + (value - target) * Math.exp(-rate * dt);
export const dampAngle = (value, target, rate, dt) => value + Math.atan2(Math.sin(target - value), Math.cos(target - value)) * (1 - Math.exp(-rate * dt));
export const smoothstep = t => { t = Math.max(0, Math.min(1, t)); return t * t * (3 - 2 * t); };
export function advanceVelocity(velocity, target, rate, dt) {
  const decay = Math.exp(-rate * dt);
  const displacement = target * dt + (velocity - target) * (1 - decay) / rate;
  return { velocity: target + (velocity - target) * decay, displacement };
}
