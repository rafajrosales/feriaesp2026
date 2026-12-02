import React, { Component, ErrorInfo, ReactNode } from 'react';
import { AlertTriangle, RefreshCw, ExternalLink } from 'lucide-react';
import { formatFirebaseErrorForUser } from '../services/firebase';

interface ErrorBoundaryProps {
  children: ReactNode;
}

interface ErrorBoundaryState {
  hasError: boolean;
  errorTitle: string;
  errorMessage: string;
  isQuota: boolean;
  upgradeUrl?: string;
}

export class ErrorBoundary extends Component<ErrorBoundaryProps, ErrorBoundaryState> {
  constructor(props: ErrorBoundaryProps) {
    super(props);
    this.state = {
      hasError: false,
      errorTitle: 'Aviso del Sistema CETis No. 7',
      errorMessage: '',
      isQuota: false
    };
  }

  static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    const formatted = formatFirebaseErrorForUser(error);
    return {
      hasError: true,
      errorTitle: formatted.isQuota ? formatted.title : 'Aviso del Sistema CETis No. 7',
      errorMessage: formatted.message || 'Ocurrió un error inesperado en la plataforma.',
      isQuota: formatted.isQuota,
      upgradeUrl: formatted.upgradeUrl
    };
  }

  componentDidCatch(error: Error, errorInfo: ErrorInfo) {
    console.error('ErrorBoundary capturó un error:', error, errorInfo);
  }

  handleReload = () => {
    this.setState({
      hasError: false,
      errorTitle: 'Aviso del Sistema CETis No. 7',
      errorMessage: '',
      isQuota: false,
      upgradeUrl: undefined
    });
    window.location.reload();
  };

  render() {
    if (this.state.hasError) {
      return (
        <div className="min-h-[100dvh] bg-stone-100 flex items-center justify-center p-4">
          <div className="max-w-md w-full bg-white rounded-2xl border border-stone-200 shadow-xl p-5 sm:p-6 text-center space-y-4">
            <div className="w-14 h-14 rounded-2xl bg-red-100 text-red-700 flex items-center justify-center mx-auto">
              <AlertTriangle className="w-7 h-7" />
            </div>
            <h2 className="text-base sm:text-lg font-bold text-stone-900">
              {this.state.errorTitle}
            </h2>
            <p className="text-xs sm:text-sm text-stone-600 leading-relaxed break-words">
              {this.state.errorMessage}
            </p>
            <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-center gap-2 pt-1">
              <button
                type="button"
                onClick={this.handleReload}
                className="min-h-[44px] px-4 py-2.5 bg-[#721B32] hover:bg-[#5b1528] text-white text-xs font-bold rounded-xl inline-flex items-center justify-center gap-2 cursor-pointer transition-colors"
              >
                <RefreshCw className="w-4 h-4" />
                <span>Recargar Plataforma</span>
              </button>
              {this.state.isQuota && this.state.upgradeUrl && (
                <a
                  href={this.state.upgradeUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="min-h-[44px] px-4 py-2.5 bg-amber-100 hover:bg-amber-200 text-amber-950 border border-amber-300 text-xs font-bold rounded-xl inline-flex items-center justify-center gap-1.5 transition-colors"
                >
                  <span>Revisar Cuota Firebase</span>
                  <ExternalLink className="w-3.5 h-3.5" />
                </a>
              )}
            </div>
          </div>
        </div>
      );
    }

    return this.props.children;
  }
}
