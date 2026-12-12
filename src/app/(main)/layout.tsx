import type { Metadata } from 'next';
import { Suspense } from 'react';
import { App } from './App';

export default function ({ children }) {
  return (
    <Suspense>
      <App>{children}</App>
    </Suspense>
  );
}

export const metadata: Metadata = {
  title: {
    template: '%s | PageScope',
    default: 'PageScope',
  },
  robots: {
    index: false,
    follow: false,
  },
};
