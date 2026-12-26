import { useEffect, useState } from 'react';
import { ArrowRight, BadgeCheck, Clock3, PackageCheck, Sparkles, Truck, WashingMachine } from 'lucide-react';
import { Link } from 'react-router-dom';
import { api } from '../api.js';
import Brand from '../components/Brand.jsx';
import { useAuth } from '../auth.jsx';
import { SUPPORT_EMAIL } from '../api.js';
import { roleHomePath } from '../rolePaths.js';

const benefits = [
  { icon: PackageCheck, title: 'Care at every step', text: 'Follow your order through every service milestone.' },
  { icon: Clock3, title: 'Pickup on your time', text: 'Choose a pickup window that fits your schedule.' },
  { icon: BadgeCheck, title: 'Clear, itemized pricing', text: 'Review garment pricing before placing an order.' }
];

export default function Home() {
  const { user } = useAuth();
  const [services, setServices] = useState([]);
  const [prices, setPrices] = useState([]);
  const [loadError, setLoadError] = useState('');

  useEffect(() => {
    Promise.all([api('/api/services'), api('/api/garment-prices/details')])
      .then(([servicesResponse, pricesResponse]) => {
        setServices(Array.isArray(servicesResponse.data) ? servicesResponse.data : []);
        setPrices(Array.isArray(pricesResponse.data) ? pricesResponse.data : []);
      })
      .catch((error) => setLoadError(error.message));
  }, []);

  const bookPath = user ? roleHomePath(user.role) : '/login?next=/app';
  return (
    <div className="marketing-page">
      <header className="site-header">
        <div className="container nav-wrap">
          <Brand />
          <nav className="main-nav" aria-label="Main navigation">
            <a href="/">Home</a>
            <a href="#services">Services</a>
            <a href="#pricing">Pricing</a>
            <a href="#why-laundryco">About us</a>
            <a href="#contact">Contact</a>
          </nav>
          <div className="nav-actions">
            {user ? <Link className="button button-outline button-small" to={roleHomePath(user.role)}>My dashboard <ArrowRight size={15} /></Link> : <>
              <Link className="nav-login" to="/login">Log in</Link>
              <Link className="button button-primary button-small" to="/register">Get started <ArrowRight size={15} /></Link>
            </>}
          </div>
        </div>
      </header>

      <main>
        <section className="hero container">
          <div className="hero-copy">
            <div className="eyebrow"><span className="eyebrow-dot" /> LAUNDRY, ON YOUR TERMS</div>
            <h1>Fresh Clothes,<br /><span>Delivered to Your<br className="hero-title-break" /> Doorstep.</span></h1>
            <p className="hero-lede">Professional laundry care, picked up from your door and delivered back fresh. Your time is too good for laundry day.</p>
            <div className="hero-actions">
              <Link className="button button-primary button-large" to={bookPath}>Book a pickup <ArrowRight size={17} /></Link>
              <a className="button button-quiet button-large" href="#services">Explore services <span className="play-dot">↓</span></a>
            </div>
            <div className="hero-proof"><div className="proof-icon"><Sparkles size={16} /></div><span><strong>Thoughtful care,</strong> from pickup to doorstep.</span></div>
          </div>
          <div className="hero-art" aria-label="Laundry pickup and delivery illustration">
            <div className="art-orbit orbit-one" /><div className="art-orbit orbit-two" />
            <div className="art-sun" />
            <div className="laundry-card">
              <div className="washer-top"><span /><span /><span /></div>
              <div className="washer-window"><div className="washer-cloth cloth-one" /><div className="washer-cloth cloth-two" /><div className="washer-shine" /></div>
              <div className="washer-base"><span>LG-6 CARE</span><span className="washer-status"><i /> GENTLE CARE</span></div>
            </div>
            <div className="floating-card pickup-float"><span className="float-icon blue"><Truck size={18} /></span><span><strong>Doorstep pickup</strong><small>Choose a time that suits you</small></span><BadgeCheck size={17} className="float-check" /></div>
            <div className="floating-card fresh-float"><span className="float-icon mint"><Sparkles size={18} /></span><span><strong>Freshly cared for</strong><small>Every garment, considered</small></span></div>
            <div className="art-label">A little more room<br />in your day.</div>
          </div>
        </section>

        <section className="trust-strip">
          <div className="container trust-inner"><span>GOOD CARE, MADE SIMPLE</span><i /><span>Doorstep pickup</span><i /><span>Professional cleaning</span><i /><span>Order tracking</span><i /><span>Itemized invoices</span></div>
        </section>

        <section className="section container" id="services">
          <div className="section-heading">
            <div><div className="eyebrow">CARE THAT FITS YOUR LIFE</div><h2>Made for the way<br />you wear it.</h2></div>
            <p>From everyday essentials to pieces that need a little extra attention, find the right care for your wardrobe.</p>
          </div>
          {loadError ? <div className="inline-alert"><CircleAlertText /> Could not load live services: {loadError}. Make sure the MongoDB API is running.</div> : null}
          {!loadError && services.length === 0 ? <div className="empty-public">Services will appear here when the connected database has active services.</div> : null}
          <div className="service-grid" id="pricing">
            {services.slice(0, 5).map((service, index) => {
              const servicePrices = prices.filter((price) => price.service?._id === service._id || price.service?.id === service._id);
              const lowestPrice = servicePrices.length ? Math.min(...servicePrices.map((price) => Number(price.price))) : null;
              return <article className={`service-card service-card-${index + 1}`} key={service._id || service.id}>
                <div className="service-card-top"><span className="service-icon"><WashingMachine size={22} /></span><span className="service-number">0{index + 1}</span></div>
                <h3>{service.serviceName}</h3>
                <p>{service.description || 'Professional care, made simple.'}</p>
                <div className="service-card-foot"><span>{lowestPrice !== null ? <>From <strong>₹{lowestPrice}</strong> / item</> : 'View garment pricing'}</span><Link to={bookPath} aria-label={`Book ${service.serviceName}`}><ArrowRight size={17} /></Link></div>
              </article>;
            })}
          </div>
          <div className="section-end"><span>All rates are sourced live from the service database.</span><Link to={bookPath}>Start an order <ArrowRight size={15} /></Link></div>
        </section>

        <section className="how-section" id="how-it-works">
          <div className="container">
            <div className="center-heading"><div className="eyebrow">NO CHORE. JUST CLEAN.</div><h2>Four easy steps<br />to laundry freedom.</h2></div>
            <div className="steps-grid">
              {[
                ['01', 'Schedule a pickup', 'Choose a time window and tell us where to meet you.'],
                ['02', 'We collect your clothes', 'Your order is logged, itemized, and ready to track.'],
                ['03', 'Professional washing', 'Your garments move through their selected service.'],
                ['04', 'Freshness comes home', 'Follow your order through to delivery.']
              ].map(([number, title, text], index) => <article className="step-card" key={number}>
                <div className="step-number">{number}<span>{index === 0 ? <Clock3 size={19} /> : index === 1 ? <Truck size={19} /> : index === 2 ? <WashingMachine size={19} /> : <PackageCheck size={19} />}</span></div>
                <h3>{title}</h3><p>{text}</p>{index < 3 && <div className="step-connector" />}
              </article>)}
            </div>
          </div>
        </section>

        <section className="why-section container" id="why-laundryco">
          <div className="why-art"><div className="why-circle"><div className="why-cloth"><span /><span /><span /></div><div className="why-tag"><Sparkles size={15} /> MADE FRESH</div></div><div className="why-caption">A better kind<br />of laundry day.</div></div>
          <div className="why-copy"><div className="eyebrow">THE CARE YOU CAN COUNT ON</div><h2>Less laundry.<br /><span>More life.</span></h2><p>We take the busywork out of garment care. Schedule a pickup, choose the service that suits each piece, and keep up with every order from one simple dashboard.</p>
            <div className="benefit-list">{benefits.map(({ icon: Icon, title, text }) => <div className="benefit-row" key={title}><span><Icon size={18} /></span><div><strong>{title}</strong><p>{text}</p></div><BadgeCheck size={17} className="benefit-check" /></div>)}</div>
            <Link className="button button-primary" to={bookPath}>Let us handle laundry <ArrowRight size={16} /></Link>
          </div>
        </section>

        <section className="cta-band"><div className="container cta-inner"><div><span className="eyebrow eyebrow-light">YOUR NEXT LAUNDRY DAY, SORTED</span><h2>Make room for<br />what matters.</h2></div><Link className="button button-white button-large" to={bookPath}>Book your first pickup <ArrowRight size={17} /></Link><div className="cta-sparkle"><Sparkles size={70} /></div></div></section>
      </main>
      <footer className="site-footer" id="contact"><div className="container footer-main"><Brand /><div className="footer-note">Pickup. Care. Delivery.<br />A little more life in between.</div><div className="footer-links"><a href="#services">Services</a><a href="#how-it-works">How it works</a>{SUPPORT_EMAIL ? <a href={`mailto:${SUPPORT_EMAIL}`}>{SUPPORT_EMAIL}</a> : <span className="contact-unconfigured">Support contact not configured</span>}</div></div><div className="container footer-bottom"><span>© {new Date().getFullYear()} LG-6 Laundry Service</span><span>Made for fresher days.</span></div></footer>
    </div>
  );
}

function CircleAlertText() {
  return <span className="alert-symbol">!</span>;
}
