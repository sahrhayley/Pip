import type { ReactNode } from 'react';

// Hayley's own icons. Drop a .webp anywhere under assets/icons and it is picked up by file name.
const files = import.meta.glob<string>('./assets/icons/**/*.webp', {
  eager: true,
  query: '?url',
  import: 'default',
});
const urls: Record<string, string> = {};
const groups: Record<string, string[]> = {};
for (const [path, url] of Object.entries(files)) {
  const parts = path.split('/');
  const name = parts[parts.length - 1].replace('.webp', '');
  urls[name] = url;
  // The folder above "webp" is the category; dashboard icons only offer star and rewards.
  const folder = parts[parts.length - 3];
  if (folder !== 'Dashboard-Icons') (groups[folder] ||= []).push('pip:' + name);
}
const title = (folder: string) => {
  const words = folder.replace(/-/g, ' ');
  return words[0].toUpperCase() + words.slice(1);
};
export const pipIconGroups = [
  { name: 'Basics', items: ['pip:star', 'pip:rewards'] },
  ...Object.keys(groups)
    .sort()
    .map((folder) => ({ name: title(folder), items: groups[folder].sort() })),
];
export const pipIconUrl = (name: string) => urls[name];
// Old default emojis show the matching Pip icon.
const defaults: Record<string, string> = { '⭐': 'star', '🌟': 'star', '🎁': 'rewards' };
export const pipIconLabel = (value: string) => value.replace('pip:', '').replace(/-/g, ' ');

/** A chore or reward icon: one of Hayley's ("pip:name"), or an emoji picked earlier. */
export function PipIcon({ value }: { value: string }) {
  const name = value.startsWith('pip:') ? value.slice(4) : defaults[value];
  const url = name ? urls[name] : undefined;
  return url ? <img className="pip-icon" src={url} alt="" draggable={false} /> : <>{value}</>;
}

/** Shows the star icon in place of the word "stars" after a number. */
export function starText(text: string): ReactNode {
  const parts = text.split(/(?<=\d) stars?\b/);
  if (parts.length === 1) return text;
  return parts.map((part, index) => (
    <span key={index}>
      {part}
      {index < parts.length - 1 && <img className="pip-star" src={urls.star} alt=" stars" />}
    </span>
  ));
}
