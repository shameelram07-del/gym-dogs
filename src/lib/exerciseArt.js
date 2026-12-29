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
  'cable-seated-row', 'cable-single-arm-curl', 'cable-single-arm-row', 'cable-straight-arm-pulldown',
  'calf-raise-on-leg-press', 'chest-dip', 'concentration-curl', 'db-curl', 'db-hammer-curl',
  'db-incline-curl', 'db-lateral-raise', 'db-overhead-extension', 'db-overhead-press',
  'db-single-arm-row', 'db-walking-lunges', 'dead-bug', 'decline-chest-press', 'face-pull',
  'flat-db-press', 'glute-coaster', 'glute-drive', 'incline-barbell-bench-press',
  'incline-dumbbell-press', 'leg-extension', 'machine-hip-abduction', 'machine-lateral-raise',
  'nordic-curl', 'pallof-press', 'plank', 'plate-loaded-chest-supported-row', 'plate-loaded-high-row',
  'plate-loaded-incline-chest-press', 'plate-loaded-lat-pulldown', 'plate-loaded-leg-curl',
  'plate-loaded-low-row', 'plate-loaded-preacher-curl', 'plate-loaded-seated-row',
  'plate-loaded-shoulder-press', 'rear-delt-fly-cable', 'rear-delt-fly-db', 'seated-calf-raise',
  'seated-chest-press', 'seated-leg-curl', 'side-plank', 'total-glute', 'triceps-press-machine',
]);

const VIDEOS = new Set([
  'angled-leg-press', 'arnold-press', 'belt-squat', 'bird-dog', 'bulgarian-split-squat',
  'cable-curl-rope', 'cable-curl-straight-bar', 'cable-fly-high-to-low', 'cable-fly-low-to-high',
  'cable-kickback', 'cable-lat-pull-around', 'cable-lat-pulldown', 'cable-lateral-raise',
  'cable-overhead-tricep-extension', 'cable-pushdown-rope', 'cable-pushdown-straight-bar',
  'cable-seated-row', 'cable-single-arm-curl', 'cable-single-arm-row', 'cable-straight-arm-pulldown',
  'calf-raise-on-leg-press', 'chest-dip', 'concentration-curl', 'db-curl', 'db-hammer-curl',
  'db-incline-curl', 'db-lateral-raise', 'db-overhead-extension', 'db-overhead-press',
  'db-single-arm-row', 'db-walking-lunges', 'dead-bug', 'decline-chest-press', 'face-pull',
  'flat-db-press', 'glute-coaster', 'glute-drive', 'incline-barbell-bench-press',
  'incline-dumbbell-press', 'leg-extension', 'machine-hip-abduction', 'machine-lateral-raise',
  'nordic-curl', 'pallof-press', 'plank', 'plate-loaded-chest-supported-row', 'plate-loaded-high-row',
  'plate-loaded-incline-chest-press', 'plate-loaded-lat-pulldown', 'plate-loaded-leg-curl',
  'plate-loaded-low-row', 'plate-loaded-preacher-curl', 'plate-loaded-seated-row',
  'plate-loaded-shoulder-press', 'rear-delt-fly-db', 'seated-calf-raise', 'seated-chest-press',
  'seated-leg-curl', 'side-plank', 'total-glute', 'triceps-press-machine',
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
  'Barbell Shoulder Press (Military Press)': 'barbell-shoulder-press',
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
