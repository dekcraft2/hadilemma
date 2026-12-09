import { Component } from 'react';

/** Keeps one broken screen from blanking the whole app: shows a friendly fallback instead. */
export default class ErrorBoundary extends Component {
  constructor(props) {
    super(props);
    this.state = { error: null };
  }

  static getDerivedStateFromError(error) {
    return { error };
  }

  componentDidCatch(error, info) {
    console.error('[hadilemma] screen crashed', error, info?.componentStack);
  }

  render() {
    if (!this.state.error) return this.props.children;
    return (
      <div className="flex min-h-[60vh] flex-col items-center justify-center gap-4 p-6 text-center">
        <div className="text-6xl">🙈</div>
        <div className="font-display text-3xl font-black">אופס, המסך הזה נתקע</div>
        <p className="text-white/60">המשחק עצמו ממשיך. אפשר לרענן, וחוזרים בדיוק לאותו מקום.</p>
        <div className="flex gap-3">
          <button className="btn bg-agree px-6 py-3 text-xl text-ink" onClick={() => window.location.reload()}>🔄 רענון</button>
          {this.props.onSkip && (
            <button className="btn bg-white/10 px-6 py-3 text-xl" onClick={this.props.onSkip}>⏭ המשך לשלב הבא</button>
          )}
        </div>
      </div>
    );
  }
}
