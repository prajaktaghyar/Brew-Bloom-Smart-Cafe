import { Bell, Droplets, Utensils, Receipt, UserCog, ChefHat, LayoutGrid, BellRing, Clock, CheckCheck, Circle } from 'lucide-react';
const MAP = { Bell, Droplets, Utensils, Receipt, UserCog, ChefHat, LayoutGrid, BellRing, Clock, CheckCheck };
export default function Icon({ name, size = 18 }) {
  const C = MAP[name] || Circle;
  return <C size={size} aria-hidden="true" />;
}
