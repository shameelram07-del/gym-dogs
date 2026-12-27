// Illustrations of Shameel doing each exercise (made in ChatGPT, Dec 2026).
// Files live in public/images/exercises/<slug>.webp, and a short looping
// video at <slug>.mp4 where one exists. Only list files that are really there:
// a missing file on Azure Static Web Apps comes back as the dashboard page.
//
// Exercise names in the plan and the library don't match the file names
// exactly ("Dumbbell Curl" vs db-curl), so ALIAS maps the odd ones.

const IMAGES = new Set([
  'angled-leg-press', 'arnold-press', 'belt-squat', 'bird-dog', 'bulgarian-split-squat',
  'cable-curl-rope', 'cable-curl-straight-bar', 'cable-fly-high-to-low', 'cable-fly-low-to-high',
  'cable-kickback', 'cable-lat-pull-around', 'cable-lat-pulldown', 'cable-lateral-raise',
  'cable-overhead-tricep-extension', 'cable-pushdown-rope', 'cable-pushdown-straight-bar',
  'cable-seated-row', 'cable-single-arm-curl', 'cable-single-arm-row', 'db-lateral-raise',
  'dead-bug', 'nordic-curl', 'pallof-press', 'plank', 'side-plank',
  'incline-dumbbell-press', 'db-overhead-press', 'flat-db-press', 'db-hammer-curl', 'db-curl',
  'seated-calf-raise', 'leg-extension', 'rear-delt-fly-db', 'chest-dip', 'db-walking-lunges',
  'db-single-arm-row', 'face-pull',
]);

const VIDEOS = new Set([
  'bird-dog', 'cable-lateral-raise', 'db-lateral-raise', 'dead-bug', 'nordic-curl',
  'pallof-press', 'plank', 'side-plank',
  'incline-dumbbell-press', 'db-overhead-press', 'flat-db-press', 'db-hammer-curl', 'db-curl',
  'seated-calf-raise', 'chest-dip', 'db-single-arm-row', 'leg-extension', 'rear-delt-fly-db',
  'cable-kickback', 'db-walking-lunges', 'bulgarian-split-squat',
  'angled-leg-press', 'arnold-press', 'belt-squat', 'cable-curl-rope', 'cable-curl-straight-bar', 'cable-fly-high-to-low', 'cable-fly-low-to-high', 'cable-lat-pull-around', 'cable-lat-pulldown',
]);

const ALIAS = {
  'Incline DB Press': 'incline-dumbbell-press',
  'Incline Dumbbell Press': 'incline-dumbbell-press',
  'Machine Leg Extension': 'leg-extension',
  'Flat Dumbbell Press': 'flat-db-press',
  'Flat DB Press': 'flat-db-press',
  'Plate-Loaded Seated Chest Press': 'seated-chest-press',
  'Plate-Loaded Decline Chest Press': 'decline-chest-press',
  'Plate-Loaded Glute Drive': 'glute-drive',
  'Plate-Loaded Leg Extension': 'leg-extension',
  'Chest-Supported Row': 'plate-loaded-chest-supported-row',
  'Seated Calf Raise (Machine)': 'seated-calf-raise',
  'Seated Leg Curl (Machine)': 'seated-leg-curl',
  'Face Pull (Cable)': 'face-pull',
  'Pallof Press (Cable)': 'pallof-press',
  'Cable Fly (High to Low)': 'cable-fly-high-to-low',
  'Cable Fly (Low to High)': 'cable-fly-low-to-high',
};

export function artSlug(name) {
  if (!name) return '';
  if (ALIAS[name]) return ALIAS[name];
  return name.toLowerCase()
    .replace(/\bdumbbell\b/g, 'db')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/(^-|-$)/g, '');
}

/** { image, video } URLs for an exercise, or null when there's no picture yet. */
export function exerciseArt(name) {
  const slug = artSlug(name);
  if (!IMAGES.has(slug)) return null;
  const base = `/images/exercises/${slug}`;
  return { image: `${base}.webp`, video: VIDEOS.has(slug) ? `${base}.mp4` : null };
}
