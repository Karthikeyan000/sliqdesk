import { SdLogo } from './Icons';

interface LogoLoaderProps {
  label?: string;
  fullScreen?: boolean;
}

export function LogoLoader({ label = 'Loading...', fullScreen = false }: LogoLoaderProps) {
  return (
    <div
      className={fullScreen ? 'logo-loader logo-loader-fullscreen' : 'logo-loader'}
      role="status"
      aria-live="polite"
    >
      <div className="logo-loader-mark">
        <span className="logo-loader-ring" aria-hidden="true" />
        <SdLogo size={fullScreen ? 44 : 34} />
      </div>
      {label && <p className="logo-loader-label">{label}</p>}
    </div>
  );
}
