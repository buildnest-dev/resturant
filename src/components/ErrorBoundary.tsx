import React from 'react';

interface ErrorBoundaryState {
  hasError: boolean;
  message: string;
}

export class ErrorBoundary extends React.Component<
  { children: React.ReactNode },
  ErrorBoundaryState
> {
  constructor(props: { children: React.ReactNode }) {
    super(props);
    this.state = { hasError: false, message: '' };
  }

  static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    return { hasError: true, message: error.message || 'Something went wrong.' };
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="min-h-screen bg-[#07292a] text-[#f5eedc] flex items-center justify-center p-6">
          <div className="max-w-md w-full bg-[#f6f1e7] text-[#172828] rounded-2xl p-6 text-center shadow-2xl">
            <h2 className="font-display text-2xl font-semibold">Unable to load view</h2>
            <p className="text-sm text-[#5a6a69] mt-2 break-words">{this.state.message}</p>
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="mt-5 px-5 py-2.5 rounded-lg bg-[#07292a] text-[#f5eedc] text-sm font-semibold cursor-pointer"
            >
              Reload app
            </button>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}
