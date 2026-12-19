export const WAITERS = [
  { id: 'w1', username: 'waiter1', password: 'cafe123', name: 'Aarav Sharma' },
  { id: 'w2', username: 'waiter2', password: 'cafe123', name: 'Meera Joshi' },
  { id: 'w3', username: 'waiter3', password: 'cafe123', name: 'Rohan Patil' },
];

export const ZONES = [
  { id: 'z1', name: 'Zone 1', label: 'Window side', tables: ['T1', 'T2', 'T3', 'T4', 'T5'] },
  { id: 'z2', name: 'Zone 2', label: 'Garden patio', tables: ['T6', 'T7', 'T8', 'T9', 'T10'] },
  { id: 'z3', name: 'Zone 3', label: 'Upper deck', tables: ['T11', 'T12', 'T13', 'T14', 'T15'] },
];

export const ALL_TABLES = ZONES.flatMap((z) => z.tables.map((t) => ({ id: t, zoneId: z.id, seats: 2 + (parseInt(t.slice(1)) % 3) * 2 })));

export const CATEGORIES = {
  waiter: { label: 'Waiter Required', icon: 'Bell' },
  water: { label: 'Water Required', icon: 'Droplets' },
  cutlery: { label: 'Cutlery Required', icon: 'Utensils' },
  bill: { label: 'Bill Requested', icon: 'Receipt' },
  manager: { label: 'Manager Required', icon: 'UserCog' },
  food: { label: 'Food Assistance', icon: 'ChefHat' },
};

export const STATUS = { NEW: 'NEW', PROGRESS: 'IN PROGRESS', DONE: 'COMPLETED' };
