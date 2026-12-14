import { useRef, useState } from 'react';
import { ArrowRight, Compass, Menu, MoveHorizontal, Orbit, ScanLine, X } from 'lucide-react';
import { Link, Navigate, useLocation } from 'react-router-dom';
import { useAuthStore } from '@/store';
import { CityPromptLogo } from '@/components/CityPromptLogo';
import { loginDestination } from '@/features/auth/returnTo';
import { Tour, credit } from './Tour';
import { Workflow } from './Workflow';
import './home.css';
import './tour.css';
import './atlas.css';

export function AtlasPage() {
  const location = useLocation();
  const destination = loginDestination(location);
  const authenticated = useAuthStore((state) => state.isAuthenticated);
  const signIn =
    destination === '/projects' ? '/login' : '/login?returnTo=' + encodeURIComponent(destination);
  const entry = authenticated ? destination : signIn;
  const [menu, setMenu] = useState(false);
  const [full, setFull] = useState(false);
  const menuToggle = useRef<HTMLButtonElement>(null);

  // Links shared before the dedicated sign-in page used this fragment.
  if (location.hash === '#studio') return <Navigate to={entry} replace />;

  return (
    <div id="top" className="cp-site cp-atlas">
      <header
        className="cp-header"
        onKeyDown={(event) => {
          if (menu && event.key === 'Escape') {
            setMenu(false);
            menuToggle.current?.focus();
          }
        }}
      >
        <CityPromptLogo className="cp-brand" href="#top" />
        <button
          ref={menuToggle}
          type="button"
          className="cp-menu"
          aria-controls="home-nav"
          aria-label={menu ? 'Close menu' : 'Open menu'}
          aria-expanded={menu}
          onClick={() => setMenu(!menu)}
        >
          {menu ? <X /> : <Menu />}
        </button>
        <nav id="home-nav" aria-label="Main" className={menu ? 'cp-nav cp-visible' : 'cp-nav'}>
          <a href="#how" onClick={() => setMenu(false)}>
            How it works
          </a>
          <button
            type="button"
            onClick={() => {
              setMenu(false);
              setFull(true);
            }}
          >
            <Orbit size={17} />
            360° tour
          </button>
        </nav>
        <Link className="cp-login" to={entry}>
          {authenticated ? 'Projects' : 'Sign in'} <ArrowRight size={17} />
        </Link>
      </header>
      <main>
        <h1 className="cp-visually-hidden">City Prompt · Explore, design and present a neighbourhood</h1>
        <section id="map" aria-label="Explore the riverfront">
          <Tour full={full} setFull={setFull} />
          <div className="cp-map-caption">
            <span>
              <MoveHorizontal size={16} />
              Drag to look around
            </span>
            <span>
              <Compass size={16} />
              Select a place to see its plan
            </span>
            <span>
              <ScanLine size={16} />
              Compare before and after
            </span>
          </div>
        </section>
        <Workflow />
        <section className="cp-end">
          <h2>Ready to design?</h2>
          <Link className="cp-primary" to={entry}>
            {authenticated ? 'Open your projects' : 'Open City Prompt'} <ArrowRight size={18} />
          </Link>
        </section>
      </main>
      <footer>
        <CityPromptLogo className="cp-brand" href="#top" />
        <div>
          Illustrative concepts. Existing imagery may predate recent construction.
          <br />
          3D map imagery © {credit}
        </div>
        <a href="#top">Back to top ↑</a>
      </footer>
    </div>
  );
}
