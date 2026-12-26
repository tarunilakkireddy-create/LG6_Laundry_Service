import { Component } from 'react';
import { AlertTriangle, RefreshCw } from 'lucide-react';
import { Link } from 'react-router-dom';

export default class ErrorBoundary extends Component {
  state = { error: null };

  static getDerivedStateFromError(error) {
    return { error };
  }

  componentDidCatch(error, info) {
    console.error('Application render error:', error, info.componentStack);
  }

  render() {
    if (!this.state.error) return this.props.children;
    return (
      <main className="app-error-page" role="alert">
        <span className="app-error-icon"><AlertTriangle size={24} /></span>
        <p className="eyebrow">LG-6 LAUNDRY</p>
        <h1>We hit a snag.</h1>
        <p className="app-error-copy">This page could not be displayed. You can try again or return to the homepage.</p>
        <div className="app-error-actions">
          <button className="button button-primary" onClick={() => this.setState({ error: null })}>
            <RefreshCw size={15} /> Try again
          </button>
          <Link className="button button-outline" to="/">Go to homepage</Link>
        </div>
      </main>
    );
  }
}
