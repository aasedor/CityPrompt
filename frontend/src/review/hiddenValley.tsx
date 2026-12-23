import { createRoot } from 'react-dom/client';
import StreetTour from '../features/hiddenValley/StreetTour';

// Standalone, read-only entry. No application router, auth, provider jobs or analytics.
createRoot(document.getElementById('root')!).render(<StreetTour />);
