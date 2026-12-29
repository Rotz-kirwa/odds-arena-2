import { motion } from "framer-motion";
import { Flame } from "lucide-react";

export const StreakBadge = ({ streak }) => {
  const days = streak?.days ?? 0;
  if (days < 2) return null;
  return (
    <motion.div initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.5 }}
      className="streak-badge mt-6 inline-flex items-center gap-3 rounded-full pl-2 pr-5 py-2" data-testid="win-streak-badge">
      <span className="streak-flame grid place-items-center w-10 h-10 rounded-full"><Flame size={20} className="text-black" /></span>
      <span>
        <span className="block font-display font-black text-lg leading-none text-white" data-testid="win-streak-days">{days}-day win streak</span>
        <span className="block text-xs text-zinc-300 mt-1">Our 70%+ picks came out ahead {days} days running</span>
      </span>
    </motion.div>
  );
};
