import { Component, type ReactNode } from 'react';
import { createRoot } from 'react-dom/client';
import { App } from './App.tsx';
import { start } from './link.ts';
import { loadDrafts } from './store.ts';
import './install.ts';
import './styles.css';
class Guard extends Component<{ children: ReactNode }, { bad: string }> {
  state = { bad: '' }; static getDerivedStateFromError(e: Error) { return { bad: e.message || 'Unknown problem' }; }
  render() { return this.state.bad ? <main className="signin"><form onSubmit={e => { e.preventDefault(); location.reload(); }}><h1>The app hit a problem</h1><p>Your unsaved text is kept in this browser. Reload to continue.</p><p className="hint mono">{this.state.bad}</p><button className="primary">Reload</button></form></main> : this.props.children; }
}
loadDrafts().finally(() => { createRoot(document.getElementById('root')!).render(<Guard><App /></Guard>); start(); });
if (import.meta.env.PROD && 'serviceWorker' in navigator) navigator.serviceWorker.register('/sw.js');
