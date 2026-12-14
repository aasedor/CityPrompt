export interface AerialView {
  style: string;
  label: string;
  title: string;
  detail: string;
  source: string;
  image: string;
}

interface Review {
  project: string;
  views: AerialView[];
}

// Private classroom studies live in the development workspace. Do not import
// the image files into the production bundle or copy them to public/.
const files = import.meta.glob<Review>('./review/study.json', { eager: true, import: 'default' });

export function readStudy(study: Review | undefined, preview: boolean) {
  if (!preview || !study?.project || !Array.isArray(study.views)) return null;
  const valid = /^[a-z0-9-]+\.webp$/;
  const base = '/src/features/landing/review/';
  const views = study.views.filter(view => view.style && view.title && view.label
    && valid.test(view.image) && valid.test(view.source) && view.image !== view.source)
    .map(view => ({ ...view, image: base + view.image, source: base + view.source }));
  return views.length ? { project: study.project, views } : null;
}

export const aerialStudy = readStudy(files['./review/study.json'], import.meta.env.DEV && !import.meta.env.TEST);
