/** 影子倒下时炸开的那一下（叠在影子身上，1.2 秒后由 BattleModal 摘掉） */
import { motion } from 'motion/react';

const PARTICLES = Array.from({ length: 16 }, (_, i) => ({
  id: i,
  angle: (i / 16) * 360,
  distance: 35 + (i % 5) * 18,
  size: 2 + (i % 3) * 1.5,
  color: (['#ef4444', '#f97316', '#fbbf24', '#ffffff'] as const)[i % 4],
  delay: (i % 7) * 0.03,
}));

export function DeathExplosion() {
  return (
    <div className="absolute inset-0 flex items-center justify-center pointer-events-none overflow-hidden">
      {[0, 0.15, 0.3].map((delay, i) => (
        <motion.div
          key={i}
          className="absolute rounded-full"
          style={{ border: `2px solid rgba(239,68,68,${0.8 - i * 0.2})` }}
          initial={{ width: 0, height: 0, opacity: 1 }}
          animate={{ width: 140 + i * 40, height: 140 + i * 40, opacity: 0 }}
          transition={{ duration: 0.55, delay, ease: 'easeOut' }}
        />
      ))}
      {PARTICLES.map(p => (
        <motion.div
          key={p.id}
          className="absolute rounded-full"
          style={{ width: p.size, height: p.size, background: p.color }}
          initial={{ x: 0, y: 0, opacity: 0, scale: 0 }}
          animate={{
            x: Math.cos((p.angle * Math.PI) / 180) * (p.distance * 0.55),
            y: Math.sin((p.angle * Math.PI) / 180) * (p.distance * 0.55),
            opacity: [0, 1, 0],
            scale: [0, 1.5, 0],
          }}
          transition={{ duration: 0.65, delay: p.delay * 0.5, ease: 'easeOut' }}
        />
      ))}
    </div>
  );
}
