import { Building2, Camera, MapPinned } from 'lucide-react';
import site from './media/site-westbrook.webp';
import block from './media/design-block.webp';
import street from './media/present-street.webp';

const steps = [
  {
    title: 'Site',
    Icon: MapPinned,
    image: site,
    alt: 'Westbrook Local Area Plan urban form overlay and a selected Neighbourhood Flex area in City Prompt.',
    caption: 'Westbrook · Local Area Plan',
    text: 'Draw a site boundary and see what shapes development there.',
    items: [
      'Read policies and Local Area Plans on the map.',
      'Compare zoning with proposed land uses.',
      'Explore demographics, transit routes and stops.',
    ],
  },
  {
    title: 'Design',
    Icon: Building2,
    image: block,
    alt: 'The 3D model of Quay Garden Walk with brick buildings, planting beds and a cycle track.',
    caption: 'Quay Garden Walk · 3D model',
    text: 'Lay out a neighbourhood in 3D and fine-tune each block.',
    items: [
      'Browse the catalogue of buildings, parks and streets.',
      'Design buildings and parks, or import a 3D model.',
      'Edit street widths, sidewalks and bike lanes.',
    ],
  },
  {
    title: 'Present',
    Icon: Camera,
    image: street,
    alt: 'Documentary Street View render of the same walkway, buildings and cycle track at eye level.',
    caption: 'Quay Garden Walk · Street View render',
    text: 'Show how your proposal looks from above and at street level.',
    items: [
      'Render aerial and Street View images in a range of styles.',
      'Walk through the model or explore a 360° view.',
      'Compare before and after, or turn a render into a video.',
    ],
  },
];
export function Workflow() {
  return (
    <section tabIndex={-1} id="how" className="cp-workflow" aria-labelledby="workflow-title">
      <h2 id="workflow-title">How City Prompt works</h2>
      <div className="cp-steps">
        {steps.map(({ title, Icon, image, alt, caption, text, items }, i) => (
          <article id={title.toLowerCase()} key={title}>
            <figure>
              <div className="cp-picture">
                <img loading="lazy" src={image} alt={alt} />
              </div>
              <figcaption>{caption}</figcaption>
            </figure>
            <h3>
              <Icon size={24} strokeWidth={1.8} />
              {title}
              <small>0{i + 1}</small>
            </h3>
            <p>{text}</p>
            <ul>
              {items.map((item) => (
                <li key={item}>{item}</li>
              ))}
            </ul>
          </article>
        ))}
      </div>
    </section>
  );
}
