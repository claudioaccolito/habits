// The method, as short cards. Texts live in i18n (learn.<id>.title/body/do).
import { plateauChart } from './charts.js';

export const PRINCIPLES = [
  { id: 'compound', icon: 'chart', route: 'insights', law: 0 },
  { id: 'systems', icon: 'layers', route: 'habits', law: 0 },
  { id: 'identity', icon: 'user', route: 'you', law: 0 },
  { id: 'loop', icon: 'infinity', route: 'new', law: 0 },
  { id: 'obvious', icon: 'eye', route: 'new', law: 1 },
  { id: 'environment', icon: 'pin', route: 'habits', law: 1 },
  { id: 'attractive', icon: 'heart', route: 'new', law: 2 },
  { id: 'easy', icon: 'zap', route: 'new', law: 3 },
  { id: 'satisfying', icon: 'gift', route: 'today', law: 4 },
  { id: 'nevermiss', icon: 'flame', route: 'today', law: 4 },
  { id: 'plateau', icon: 'sparkle', route: 'insights', law: 0, chart: plateauChart },
  { id: 'goldilocks', icon: 'target', route: 'insights', law: 0 },
  { id: 'scorecard', icon: 'clipboard', route: 'scorecard', law: 1 },
  { id: 'invert', icon: 'shield', route: 'new/break', law: 0 },
  { id: 'pact', icon: 'pen', route: 'habits', law: 4 },
  { id: 'review', icon: 'mirror', route: 'review', law: 0 },
];

export const LAWS = [
  { n: 1, key: 'obvious', icon: 'eye', color: '#22d3ee' },
  { n: 2, key: 'attractive', icon: 'heart', color: '#f472b6' },
  { n: 3, key: 'easy', icon: 'zap', color: '#fbbf24' },
  { n: 4, key: 'satisfying', icon: 'gift', color: '#34d399' },
];

export function principleOfTheDay(dayIndex) {
  return PRINCIPLES[dayIndex % PRINCIPLES.length];
}
